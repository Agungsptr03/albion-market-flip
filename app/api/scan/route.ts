import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import {
  SCAN_COOLDOWN_MS,
  STARTER_ITEMS,
  enchantOf,
} from "@/lib/constants"
import {
  fetchHistory,
  fetchPrices,
  newStats,
  type DataSource,
} from "@/lib/albion/client"
import { buildSnapshotHistory, buildSnapshotPrices } from "@/lib/albion/snapshot"
import { aodpLimiter } from "@/lib/limiter"
import {
  buildLiquidityMap,
  findOpportunities,
  type Opportunity,
} from "@/lib/domain/arbitrage"
import { checkRateLimitIp } from "@/lib/security"
import { getServiceSupabase } from "@/lib/supabase/server"
import * as v from "@/lib/validate"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const maxDuration = 60

export async function GET(request: Request) {
  const rate = checkRateLimitIp(request, "scan", 30)
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: `Terlalu banyak permintaan. Coba lagi dalam ${rate.retryAfterSec} detik.` },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } },
    )
  }

  const { searchParams } = new URL(request.url)
  const forceSnapshot =
    searchParams.get("mode") === "snapshot" || v.bool(searchParams.get("demo"))

  const region = v.region(searchParams.get("region"))
  const requestedItems = v.itemList(searchParams.get("items"), STARTER_ITEMS)
  const cities = v.cityList(searchParams.get("cities"))
  const qualities = v.qualityList(searchParams.get("qualities"))
  const enchants = v.enchantList(searchParams.get("enchants"))

  const filteredItems = requestedItems.filter((id) => enchants.includes(enchantOf(id)))
  const items = filteredItems.length ? filteredItems : requestedItems

  const premium = v.bool(searchParams.get("premium"))
  const minProfit = v.num(searchParams.get("minProfit"), 25, 0, 10_000_000)
  const minMarginPct = v.num(searchParams.get("minMargin"), 3, 0, 1000)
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
    const [priceResult, historyResult] = await Promise.all([
      fetchPrices(items, cities, qualities, region, stats, {
        forceSnapshot,
        allowSnapshotFallback: false,
      }),
      withLiquidity
        ? fetchHistory(items, cities, qualities, region, 7, stats, {
            forceSnapshot,
            allowSnapshotFallback: false,
          })
        : Promise.resolve({
            rows: [],
            stats,
            partialErrors: [] as string[],
            source: (forceSnapshot ? "snapshot" : "live") as DataSource,
            fallbackReason: null,
          }),
    ])

    let dataSource: DataSource = priceResult.source
    let fallbackReason: string | null = priceResult.fallbackReason
    let opportunities: Opportunity[] = []
    let scannedRows = priceResult.rows.length
    let updatedAt = new Date().toISOString()

    if (priceResult.rows.length > 0) {
      const liquidityRows =
        historyResult.rows.length > 0
          ? historyResult.rows
          : withLiquidity
            ? buildSnapshotHistory(items, cities, qualities, region, 7, 24)
            : []

      const liquidity = buildLiquidityMap(liquidityRows)
      opportunities = findOpportunities(priceResult.rows, {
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

      if (opportunities.length === 0) {
        const relaxed = findOpportunities(priceResult.rows, {
          premium,
          minProfit: Math.min(minProfit, 10),
          minMarginPct: Math.min(minMarginPct, 2),
          maxBuyAgeHours: Math.max(maxBuyAgeHours, 72),
          maxSellAgeHours: Math.max(maxSellAgeHours, 72),
          transportCostPerKg,
          transportCostPerItem,
          riskPct,
          capital,
          minDailyVolume: 0,
          buyCities: cities,
          sellCities: cities,
          liquidity,
        })
        if (relaxed.length > 0) {
          opportunities = relaxed.map((o) => ({
            ...o,
            flags: [...o.flags, "data-pasar-sepi"],
          }))
          fallbackReason =
            "Menampilkan rute dengan batas umur data diperlonggar karena order aktif sedang tipis."
        }
      }

      if (dataSource === "live" && (persist || opportunities.length > 0)) {
        void persistOpportunities(region, opportunities.slice(0, 200))
      }
    }

    if (opportunities.length === 0) {
      const cachedDb = await readSupabaseOpportunities(region, limit)
      if (cachedDb && cachedDb.opportunities.length > 0) {
        dataSource = "supabase"
        fallbackReason =
          "Menampilkan snapshot rute terakhir dari database karena data pasar aktif sedang kosong."
        opportunities = cachedDb.opportunities
        scannedRows = cachedDb.opportunities.length
        updatedAt = cachedDb.computedAt
      } else {
        dataSource = "snapshot"
        fallbackReason = forceSnapshot
          ? "Mode Snapshot aktif."
          : "Order pasar live untuk kelompok ini sedang kosong, menampilkan simulasi snapshot pasar."
        const snapPrices = buildSnapshotPrices(items, cities, qualities, region)
        const snapHistory = withLiquidity
          ? buildSnapshotHistory(items, cities, qualities, region, 7, 24)
          : []
        scannedRows = snapPrices.length
        opportunities = findOpportunities(snapPrices, {
          premium,
          minProfit: Math.min(minProfit, 25),
          minMarginPct: Math.min(minMarginPct, 3),
          maxBuyAgeHours: 48,
          maxSellAgeHours: 48,
          transportCostPerKg,
          transportCostPerItem,
          riskPct,
          capital,
          minDailyVolume: 0,
          buyCities: cities,
          sellCities: cities,
          liquidity: buildLiquidityMap(snapHistory),
        })
      }
    }

    const top = opportunities.slice(0, limit)

    return NextResponse.json(
      {
        ok: true,
        region,
        data_source: dataSource,
        fallback_reason: fallbackReason,
        qualities,
        enchants,
        scanned_rows: scannedRows,
        count: opportunities.length,
        updated_at: updatedAt,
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
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=90",
        },
      },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal mengambil data"
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}

async function persistOpportunities(
  region: string,
  opportunities: Opportunity[],
): Promise<void> {
  try {
    const supabase = getServiceSupabase()
    if (!supabase || !opportunities.length) return

    const scanId = randomUUID()
    const computedAt = new Date().toISOString()

    const payload = opportunities.slice(0, 200).map((o) => ({
      scan_id: scanId,
      region,
      item_id: o.item,
      quality: o.quality,
      enchant: o.enchant,
      buy_city: o.buy_city,
      sell_city: o.sell_city,
      buy_price: o.buy_price,
      sell_price: o.sell_ref_price,
      instant_profit: o.instant_profit,
      order_profit: o.order_profit,
      best_profit: o.best_profit,
      profit: o.net_after_transport,
      margin_pct: o.margin_pct,
      best_mode: o.best_mode,
      transport_cost: o.transport_cost,
      daily_volume: o.daily_volume,
      suggested_qty: o.suggested_qty,
      total_profit: o.total_profit,
      profit_per_hour: o.profit_per_hour,
      score: o.score,
      flags: o.flags,
      buy_age_h: o.buy_age_h,
      sell_age_h: o.sell_age_h,
      detail: o,
      computed_at: computedAt,
    }))

    const { error } = await supabase.from("opportunities").insert(payload)
    if (error) return

    await supabase
      .from("opportunities")
      .delete()
      .eq("region", region)
      .neq("scan_id", scanId)
  } catch {
    // Abaikan kegagalan simpan bila Supabase sedang paused
  }
}

async function readSupabaseOpportunities(
  region: string,
  limit: number,
): Promise<{ opportunities: Opportunity[]; computedAt: string } | null> {
  try {
    const supabase = getServiceSupabase()
    if (!supabase) return null

    const { data, error } = await supabase
      .from("opportunities")
      .select("detail, computed_at")
      .eq("region", region)
      .not("detail", "is", null)
      .order("score", { ascending: false })
      .limit(limit)

    if (error || !data || data.length === 0) return null

    const opportunities = data
      .map((row) => row.detail as Opportunity | null)
      .filter((item): item is Opportunity => item !== null && typeof item.item === "string")

    if (!opportunities.length) return null
    return {
      opportunities,
      computedAt: String(data[0].computed_at ?? new Date().toISOString()),
    }
  } catch {
    return null
  }
}