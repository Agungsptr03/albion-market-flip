import { NextResponse } from "next/server"
import { fetchPrices, newStats } from "@/lib/albion/client"
import {
  FISHING_DEFAULTS,
  computeFishing,
  discoverFish,
  type FishItem,
} from "@/lib/domain/fishing"
import * as v from "@/lib/validate"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const maxDuration = 60

type Book = Map<string, { price: number; city: string }>

function bestOf(book: Book, items: FishItem[], tier: number) {
  let best: { id: string; name: string; price: number; city: string } | null = null
  for (const item of items) {
    if (item.tier !== tier || item.enchant !== 0) continue
    const entry = book.get(item.id)
    if (!entry || entry.price <= 0) continue
    if (!best || entry.price > best.price) {
      best = { id: item.id, name: item.name, price: entry.price, city: entry.city }
    }
  }
  return best
}

/**
 * GET /api/fishing
 * Membandingkan tiga strategi untuk hasil pancingan: jual mentah,
 * potong jadi fillet, atau olah jadi fish sauce.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)

  const region = v.region(searchParams.get("region"))
  const cities = v.cityList(searchParams.get("cities"))
  const premium = v.bool(searchParams.get("premium"), true)
  const sellInstant = v.bool(searchParams.get("instant"))
  const stationFee = v.num(searchParams.get("stationFee"), 0, 0, 5000)
  const cookSpecLevel = v.num(searchParams.get("spec"), 0, 0, 100)
  const fishPerHour = v.num(searchParams.get("fishPerHour"), FISHING_DEFAULTS.fishPerHour, 1, 5000)
  const baitCostPerFish = v.num(searchParams.get("bait"), 0, 0, 100000)
  const fishPerSauce = v.num(searchParams.get("fishPerSauce"), FISHING_DEFAULTS.fishPerSauce, 1, 50)
  const fishPerFillet = v.num(searchParams.get("fishPerFillet"), FISHING_DEFAULTS.fishPerFillet, 1, 50)
  const returnRate = v.num(searchParams.get("rrr"), FISHING_DEFAULTS.returnRateBase, 0, 0.95)
  const habitat = (searchParams.get("habitat") ?? "all").toLowerCase()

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
        "Daftar ikan belum tersedia. Jalankan `npm run items:sync` untuk mengunduh ID item resmi dari ao-bin-dumps, lalu muat ulang halaman ini.",
      results: [],
    })
  }

  const rawPool = catalog.raw.filter((f) => habitat === "all" || f.habitat === habitat)

  const items = [
    ...new Set(
      [...rawPool, ...catalog.fillet, ...catalog.sauce]
        .filter((f) => tiers.includes(f.tier) && f.enchant === 0)
        .map((f) => f.id),
    ),
  ].slice(0, 400)

  const stats = newStats()

  try {
    const { rows, partialErrors } = await fetchPrices(items, cities, [1], region, stats)

    const book: Book = new Map()
    for (const row of rows) {
      const price = sellInstant ? row.buy_price_max : row.sell_price_min
      if (price <= 0) continue
      const current = book.get(row.item_id)
      if (!current || price > current.price) {
        book.set(row.item_id, { price, city: row.city })
      }
    }

    const results = tiers
      .map((tier) => {
        const rawFish = bestOf(book, rawPool, tier)
        if (!rawFish) return null
        return computeFishing({
          tier,
          rawFish,
          filletItem: bestOf(book, catalog.fillet, tier),
          sauceItem: bestOf(book, catalog.sauce, tier),
          premium,
          sellInstant,
          fishPerSauce,
          fishPerFillet,
          returnRate,
          stationFeePer100Nutrition: stationFee,
          fishPerHour,
          baitCostPerFish,
          cookSpecLevel,
        })
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)

    results.sort((a, b) => b.tier - a.tier)

    return NextResponse.json({
      ok: true,
      synced: true,
      region,
      updated_at: new Date().toISOString(),
      assumptions: {
        fish_per_sauce: fishPerSauce,
        fish_per_fillet: fishPerFillet,
        return_rate: returnRate,
        cook_spec_level: cookSpecLevel,
        fish_per_hour: fishPerHour,
        bait_cost_per_fish: baitCostPerFish,
        note:
          "Jumlah ikan per craft dan return rate adalah input yang bisa kamu ubah. Cek resep asli di dalam game sebelum crafting massal.",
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
    })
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
