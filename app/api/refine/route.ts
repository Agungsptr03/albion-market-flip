import { NextResponse } from "next/server"
import { fetchPrices, newStats } from "@/lib/albion/client"
import {
  RRR_PRESETS,
  REFINING_BONUS_CITY,
  computeRefine,
  itemIdFor,
  needsLowerRefined,
  requiredItemsFor,
  type RefiningLine,
} from "@/lib/domain/refining"
import { ROYAL_CITIES } from "@/lib/constants"
import { ageHours } from "@/lib/domain/arbitrage"
import { checkRateLimitIp } from "@/lib/security"
import * as v from "@/lib/validate"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const maxDuration = 60

const LINES: RefiningLine[] = [
  "metalbar",
  "planks",
  "leather",
  "cloth",
  "stoneblock",
]

const MAX_ROW_AGE_HOURS = 24

/**
 * Kumpulkan harga per item lintas kota. Buy book = sell_price_min termurah
 * (harga beli instan pemain). Sell book = harga jual terbaik, TANPA Black
 * Market, TANPA row basi, dan outlier ekstrem dibatasi terhadap kota
 * terbaik kedua agar margin tidak menggelembung.
 */
function buildBooks(rows: Awaited<ReturnType<typeof fetchPrices>>["rows"]) {
  const buyCandidates = new Map<string, { price: number; city: string; age: number | null }[]>()
  const sellCandidates = new Map<string, { price: number; city: string; age: number | null }[]>()

  for (const row of rows) {
    if (row.city === "Black Market") continue

    const sellAge = ageHours(row.sell_price_min_date)
    if (sellAge != null && sellAge > MAX_ROW_AGE_HOURS) continue

    if (row.sell_price_min > 0) {
      const list = buyCandidates.get(row.item_id) ?? []
      list.push({ price: row.sell_price_min, city: row.city, age: sellAge })
      buyCandidates.set(row.item_id, list)
    }
  }

  const buyBook = new Map<string, { price: number; city: string; stale: boolean }>()
  for (const [itemId, list] of buyCandidates) {
    list.sort((a, b) => a.price - b.price)
    const cheapest = list[0]
    if (cheapest) {
      buyBook.set(itemId, { price: cheapest.price, city: cheapest.city, stale: false })
    }
  }

  // Sell book butuh juga buy_price_max untuk mode instant; kedua mode
  // memakai row yang sama, jadi kumpulkan dari rows yang sudah bersih.
  const sellRaw = new Map<string, { price: number; city: string; age: number | null; instant: number }[]>()
  for (const row of rows) {
    if (row.city === "Black Market") continue
    const sellAge = ageHours(row.sell_price_min_date)
    const buyAge = ageHours(row.buy_price_max_date)
    const ageFresh = Math.min(
      sellAge != null && sellAge >= 0 ? sellAge : 0,
      buyAge != null && buyAge >= 0 ? buyAge : 0,
    )
    if (ageFresh > MAX_ROW_AGE_HOURS) continue

    const orderPrice = row.sell_price_min
    if (orderPrice > 0) {
      const list = sellRaw.get(row.item_id) ?? []
      list.push({ price: orderPrice, city: row.city, age: sellAge, instant: row.buy_price_max })
      sellRaw.set(row.item_id, list)
    }
  }

  const sellBook = new Map<string, { price: number; city: string; stale: boolean }>()
  for (const [itemId, list] of sellRaw) {
    list.sort((a, b) => b.price - a.price)
    const top = list[0]
    const second = list[1]
    if (!top) continue

    // Batasi outlier: kalau harga teratas > 3x kota terbaik kedua, pakai
    // kota kedua (atau bat di 3x) supaya margin realistis.
    let price = top.price
    let city = top.city
    if (second && top.price > second.price * 3) {
      price = second.price
      city = second.city
    }
    sellBook.set(itemId, { price, city, stale: false })
  }

  return { buyBook, sellBook }
}

export async function GET(request: Request) {
  const rate = checkRateLimitIp(request, "refine", 30)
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
  const premium = v.bool(searchParams.get("premium"))
  const focus = v.bool(searchParams.get("focus"))
  const useBonusCity = v.bool(searchParams.get("bonusCity"), true)
  const stationFee = v.num(searchParams.get("stationFee"), 0, 0, 5000)
  const quantity = v.num(searchParams.get("qty"), 100, 1, 1_000_000)
  const sellInstant = v.bool(searchParams.get("instant"))
  const focusPerCraft = v.num(searchParams.get("focusPerCraft"), 0, 0, 10_000)
  const enchant = v.enchantList(searchParams.get("enchant"))[0] ?? 0

  const customRrr = searchParams.get("rrr")
  const tiers = (searchParams.get("tiers") ?? "4,5,6,7,8")
    .split(",")
    .map(Number)
    .filter((t) => Number.isInteger(t) && t >= 2 && t <= 8)

  const requestedLines = (searchParams.get("lines") ?? LINES.join(","))
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is RefiningLine => (LINES as string[]).includes(s))

  const lines = requestedLines.length ? requestedLines : LINES
  const stats = newStats()

  try {
    const items = [
      ...new Set(lines.flatMap((line) => requiredItemsFor(line, tiers, enchant))),
    ]
    const { rows, partialErrors, source, fallbackReason } = await fetchPrices(
      items,
      cities,
      [1],
      region,
      stats,
      { forceSnapshot, allowSnapshotFallback: true },
    )

    const { buyBook, sellBook } = buildBooks(rows)

    // Mode instant: harga jual diambil dari buy_price_max per kota.
    if (sellInstant) {
      const instantMap = new Map<string, { price: number; city: string }>()
      for (const row of rows) {
        if (row.city === "Black Market") continue
        const age = ageHours(row.buy_price_max_date)
        if (age != null && age > MAX_ROW_AGE_HOURS) continue
        if (row.buy_price_max <= 0) continue
        const current = instantMap.get(row.item_id)
        if (!current || row.buy_price_max > current.price) {
          instantMap.set(row.item_id, { price: row.buy_price_max, city: row.city })
        }
      }
      for (const [id, entry] of instantMap) {
        sellBook.set(id, { price: entry.price, city: entry.city, stale: false })
      }
    }

    const results = []

    for (const line of lines) {
      for (const tier of tiers) {
        const rawId = itemIdFor("raw", line, tier, enchant)
        const refinedId = itemIdFor("refined", line, tier, enchant)
        const lowerId = needsLowerRefined(tier)
          ? itemIdFor("refined", line, tier - 1, enchant)
          : null

        const raw = buyBook.get(rawId)
        const refined = sellBook.get(refinedId)
        const lower = lowerId ? buyBook.get(lowerId) : undefined

        if (!raw || !refined) continue
        if (lowerId && !lower) continue

        const returnRate = customRrr
          ? v.num(customRrr, RRR_PRESETS.base, 0, 0.95)
          : useBonusCity
            ? focus
              ? RRR_PRESETS.bonusCityWithFocus
              : RRR_PRESETS.bonusCity
            : focus
              ? RRR_PRESETS.baseWithFocus
              : RRR_PRESETS.base

        const result = computeRefine({
          tier,
          enchant,
          line,
          rawPrice: raw.price,
          lowerRefinedPrice: lower?.price ?? 0,
          refinedSellPrice: refined.price,
          returnRate,
          stationFeePer100Nutrition: stationFee,
          itemValue: refined.price,
          sellInstant,
          premium,
          quantity,
          focusPerCraft,
        })

        results.push({
          ...result,
          raw_item: rawId,
          refined_item: refinedId,
          lower_item: lowerId,
          raw_price: raw.price,
          raw_city: raw.city,
          lower_price: lower?.price ?? 0,
          refined_price: refined.price,
          refined_city: refined.city,
          enchant,
          return_rate: returnRate,
          recommended_city: REFINING_BONUS_CITY[line],
          royal_cities: [...ROYAL_CITIES],
        })
      }
    }

    results.sort((a, b) => b.total_profit - a.total_profit)

    return NextResponse.json(
      {
        ok: true,
        region,
        data_source: source,
        fallback_reason: fallbackReason,
        updated_at: new Date().toISOString(),
        assumptions: {
          return_rate_presets: RRR_PRESETS,
          note:
            "Return rate adalah input estimasi. Black Market dan data basi lebih dari 24 jam dikecualikan dari perhitungan.",
          premium,
          focus,
          enchant,
          station_fee_per_100_nutrition: stationFee,
        },
        diagnostics: {
          requests: stats.requests,
          cache_hits: stats.cacheHits,
          duration_ms: stats.durationMs,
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
    const message =
      error instanceof Error ? error.message : "Gagal menghitung refining"
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
