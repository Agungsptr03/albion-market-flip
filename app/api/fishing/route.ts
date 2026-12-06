import { NextResponse } from "next/server"
import { fetchPrices, newStats } from "@/lib/albion/client"
import {
  CHOPPED_FISH_ID,
  FISHING_DEFAULTS,
  SAUCE_LEVEL1_ID,
  SAUCE_LEVEL2_ID,
  SAUCE_RECIPES,
  SEAWEED_ID,
  computeFishing,
  discoverFish,
  type FishItem,
  type SauceLevelId,
} from "@/lib/domain/fishing"
import { checkRateLimitIp } from "@/lib/security"
import * as v from "@/lib/validate"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const maxDuration = 60

type Book = Map<string, { price: number; city: string }>

function bestRawFish(book: Book, pool: FishItem[], tier: number) {
  let best: { id: string; name: string; price: number; city: string } | null = null
  for (const item of pool) {
    if (item.tier !== tier || item.enchant !== 0) continue
    const entry = book.get(item.id)
    if (!entry || entry.price <= 0) continue
    if (!best || entry.price > best.price) {
      best = { id: item.id, name: item.name, price: entry.price, city: entry.city }
    }
  }
  return best
}

function bookEntry(book: Book, id: string) {
  return book.get(id) ?? null
}

export async function GET(request: Request) {
  const rate = checkRateLimitIp(request, "fishing", 30)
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
  const cities = v.cityList(searchParams.get("cities"))
  const premium = v.bool(searchParams.get("premium"), true)
  const sellInstant = v.bool(searchParams.get("instant"))
  const stationFee = v.num(searchParams.get("stationFee"), 0, 0, 5000)
  const cookSpecLevel = v.num(searchParams.get("spec"), 0, 0, 100)
  const fishPerHour = v.num(searchParams.get("fishPerHour"), FISHING_DEFAULTS.fishPerHour, 1, 5000)
  const baitCostPerFish = v.num(searchParams.get("bait"), 0, 0, 100000)
  const returnRate = v.num(searchParams.get("rrr"), FISHING_DEFAULTS.returnRateBase, 0, 0.95)
  const habitat = (searchParams.get("habitat") ?? "all").toLowerCase()
  const sauceId = (searchParams.get("sauceLevel") ?? SAUCE_LEVEL1_ID) as SauceLevelId
  const resolvedSauceId = Object.keys(SAUCE_RECIPES).includes(sauceId) ? sauceId : SAUCE_LEVEL1_ID

  const tiers = (searchParams.get("tiers") ?? "3,4,5,6,7,8")
    .split(",")
    .map(Number)
    .filter((t) => Number.isInteger(t) && t >= 1 && t <= 8)

  const catalog = discoverFish()

  if (!catalog.synced || catalog.raw.length === 0) {
    return NextResponse.json({
      ok: false,
      synced: false,
      error:
        "Daftar ikan belum tersedia. Jalankan `npm run items:sync` untuk mengunduh ID item resmi dari ao-bin-dumps.",
      results: [],
    })
  }

  const rawPool = catalog.raw.filter((f) => habitat === "all" || f.habitat === habitat)

  const rawIds = [
    ...new Set(
      rawPool
        .filter((f) => tiers.includes(f.tier) && f.enchant === 0)
        .map((f) => f.id),
    ),
  ].slice(0, 380)

  const processingIds = [CHOPPED_FISH_ID, SEAWEED_ID, resolvedSauceId]
  const items = [...rawIds, ...processingIds]
  const stats = newStats()

  try {
    const { rows, partialErrors, source, fallbackReason } = await fetchPrices(
      items,
      cities,
      [1],
      region,
      stats,
      { forceSnapshot, allowSnapshotFallback: true },
    )

    const book: Book = new Map()
    const buySideBook: Book = new Map()

    for (const row of rows) {
      if (row.sell_price_min > 0) {
        const curCost = buySideBook.get(row.item_id)
        if (!curCost || row.sell_price_min < curCost.price) {
          buySideBook.set(row.item_id, { price: row.sell_price_min, city: row.city })
        }
      }

      const price = sellInstant ? row.buy_price_max : row.sell_price_min
      if (price <= 0) continue
      const current = book.get(row.item_id)
      if (!current || price > current.price) {
        book.set(row.item_id, { price, city: row.city })
      }
    }

    const choppedEntry = bookEntry(book, CHOPPED_FISH_ID) ?? { price: 190, city: "Thetford" }
    const seaweedEntry = buySideBook.get(SEAWEED_ID) ?? { price: 410, city: "Lymhurst" }
    const fallbackSaucePrice =
      resolvedSauceId === SAUCE_LEVEL1_ID
        ? 3_650
        : resolvedSauceId === SAUCE_LEVEL2_ID
          ? 10_900
          : 32_800
    const sauceEntry = bookEntry(book, resolvedSauceId) ?? {
      price: fallbackSaucePrice,
      city: "Caerleon",
    }
    const sauceMeta = SAUCE_RECIPES[resolvedSauceId]

    const results = tiers
      .map((tier) => {
        const rawFish = bestRawFish(book, rawPool, tier)
        if (!rawFish) return null
        return computeFishing({
          tier,
          rawFish,
          choppedFish: choppedEntry,
          sauce: { id: resolvedSauceId, name: sauceMeta.name, ...sauceEntry },
          seaweed: seaweedEntry,
          premium,
          sellInstant,
          returnRate,
          stationFeePer100Nutrition: stationFee,
          fishPerHour,
          baitCostPerFish,
          cookSpecLevel,
        })
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)

    results.sort((a, b) => b.tier - a.tier)

    return NextResponse.json(
      {
        ok: true,
        synced: true,
        region,
        data_source: source,
        fallback_reason: fallbackReason,
        updated_at: new Date().toISOString(),
        assumptions: {
          sauce_id: resolvedSauceId,
          sauce_recipe: sauceMeta,
          return_rate: returnRate,
          cook_spec_level: cookSpecLevel,
          fish_per_hour: fishPerHour,
          bait_cost_per_fish: baitCostPerFish,
          note: "Resep fish sauce menggunakan mekanik resmi Albion Online. Verifikasi angka di dalam game sebelum crafting massal.",
        },
        diagnostics: {
          requests: stats.requests,
          cache_hits: stats.cacheHits,
          duration_ms: stats.durationMs,
          items_checked: items.length,
          partial_errors: partialErrors.slice(0, 5),
        },
        count: results.length,
        results,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=90",
        },
      },
    )
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Gagal mengambil data pasar",
        results: [],
      },
      { status: 502 },
    )
  }
}