import { NextResponse } from "next/server"
import {
  CITIES,
  SCAN_COOLDOWN_MS,
  STARTER_ITEMS,
  enchantOf,
} from "@/lib/constants"
import { fetchHistory, fetchPrices, newStats } from "@/lib/albion/client"
import { aodpLimiter } from "@/lib/limiter"
import { buildLiquidityMap, findOpportunities } from "@/lib/domain/arbitrage"
import { getServiceSupabase } from "@/lib/supabase/server"
import * as v from "@/lib/validate"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const maxDuration = 60

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)

  const region = v.region(searchParams.get("region"))
  const requestedItems = v.itemList(searchParams.get("items"), STARTER_ITEMS)
  const cities = v.cityList(searchParams.get("cities"))
  // QUALITY (1-5) dan ENCHANT (0-4) adalah dua filter yang berbeda.
  const qualities = v.qualityList(searchParams.get("qualities"))
  const enchants = v.enchantList(searchParams.get("enchants"))

  // Saring daftar item berdasarkan tingkat enchant yang diminta.
  const filteredItems = requestedItems.filter((id) => enchants.includes(enchantOf(id)))
  const items = filteredItems.length ? filteredItems : requestedItems

  const premium = v.bool(searchParams.get("premium"))
  const minProfit = v.num(searchParams.get("minProfit"), 1000, 0, 10_000_000)
  const minMarginPct = v.num(searchParams.get("minMargin"), 0, 0, 1000)
  const maxBuyAgeHours = v.num(searchParams.get("maxBuyAge"), 12, 0.25, 168)
  const maxSellAgeHours = v.num(searchParams.get("maxSellAge"), 24, 0.25, 168)
  const transportCostPerKg = v.num(searchParams.get("transportPerKg"), 0, 0, 100_000)
  const transportCostPerItem = v.num(searchParams.get("transport"), 0, 0, 1_000_000)
  const riskPct = v.num(searchParams.get("risk"), 0, 0, 100) / 100
  const capital = v.num(searchParams.get("capital"), 0, 0, 1_000_000_000)
  const minDailyVolume = v.num(searchParams.get("minVolume"), 0, 0, 100_000)
  const withLiquidity = v.bool(searchParams.get("liquidity"), true)
  const persist = v.bool(searchParams.get("persist"))
  const limit = v.num(searchParams.get("limit"), 300, 1, 1000)

  const stats = newStats()

  try {
    // Harga dan riwayat diambil bersamaan; keduanya sudah punya cache sendiri.
    const [priceResult, historyResult] = await Promise.all([
      fetchPrices(items, cities, qualities, region, stats),
      withLiquidity
        ? fetchHistory(items, cities, qualities, region, 7, stats)
        : Promise.resolve({ rows: [], stats, partialErrors: [] as string[] }),
    ])

    const liquidity = buildLiquidityMap(historyResult.rows)

    const opportunities = findOpportunities(priceResult.rows, {
      premium,
      minProfit,
      minMarginPct,
      maxBuyAgeHours,
      maxSellAgeHours,
      transportCostPerKg,
      transportCostPerItem,
      riskPct,
      capital,
      minDailyVolume,
      buyCities: cities,
      sellCities: cities,
      liquidity,
    })

    const top = opportunities.slice(0, limit)

    if (persist) {
      await persistOpportunities(region, top)
    }

    return NextResponse.json({
      ok: true,
      region,
      qualities,
      enchants,
      scanned_rows: priceResult.rows.length,
      count: opportunities.length,
      updated_at: new Date().toISOString(),
      /** klien memakai ini untuk mengatur cooldown tombol scan */
      next_scan_after_ms: SCAN_COOLDOWN_MS,
      diagnostics: {
        requests: stats.requests,
        cache_hits: stats.cacheHits,
        retries: stats.retries,
        failures: stats.failures,
        duration_ms: stats.durationMs,
        api_quota: aodpLimiter.snapshot(),
        partial_errors: [
          ...priceResult.partialErrors,
          ...historyResult.partialErrors,
        ].slice(0, 10),
      },
      opportunities: top,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal mengambil data"
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}

/**
 * Versi lama melakukan delete() lalu insert(), sehingga ada jeda di mana tabel
 * kosong dan pembaca publik melihat nol peluang. Sekarang: tandai satu scan_id,
 * insert dulu, baru hapus batch lama.
 */
async function persistOpportunities(
  region: string,
  opportunities: ReturnType<typeof findOpportunities>,
): Promise<void> {
  const supabase = getServiceSupabase()
  if (!supabase || !opportunities.length) return

  const scanId = `${region}-${Date.now()}`
  const computedAt = new Date().toISOString()

  const payload = opportunities.slice(0, 500).map((o) => ({
    scan_id: scanId,
    region,
    item_id: o.item,
    quality: o.quality,
    enchant: o.enchant,
    buy_city: o.buy_city,
    buy_price: o.buy_price,
    buy_age_h: o.buy_age_h,
    sell_city: o.sell_city,
    instant_profit: o.instant_profit,
    order_profit: o.order_profit,
    best_profit: o.best_profit,
    best_mode: o.best_mode,
    margin_pct: o.margin_pct,
    sell_age_h: o.sell_age_h,
    daily_volume: o.daily_volume,
    profit_per_hour: o.profit_per_hour,
    score: o.score,
    flags: o.flags,
    computed_at: computedAt,
  }))

  const { error } = await supabase.from("opportunities").insert(payload)
  if (error) return

  // Baru bersihkan hasil scan sebelumnya setelah data baru aman tersimpan.
  await supabase
    .from("opportunities")
    .delete()
    .eq("region", region)
    .neq("scan_id", scanId)
}
