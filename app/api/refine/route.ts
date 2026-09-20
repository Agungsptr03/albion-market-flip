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

/**
 * GET /api/refine
 * Menghitung profit refining untuk semua jalur & tier yang diminta,
 * memakai harga pasar terkini di kota yang dipilih.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)

  const region = v.region(searchParams.get("region"))
  const cities = v.cityList(searchParams.get("cities"))
  const premium = v.bool(searchParams.get("premium"))
  const focus = v.bool(searchParams.get("focus"))
  const useBonusCity = v.bool(searchParams.get("bonusCity"), true)
  const stationFee = v.num(searchParams.get("stationFee"), 0, 0, 5000)
  const quantity = v.num(searchParams.get("qty"), 100, 1, 1_000_000)
  const sellInstant = v.bool(searchParams.get("instant"))
  const focusPerCraft = v.num(searchParams.get("focusPerCraft"), 0, 0, 10_000)
  // ENCHANT 0-4 (notasi in-game). Refining enchant memakai raw enchant
  // dengan tingkat yang sama.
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
    const { rows, partialErrors } = await fetchPrices(
      items,
      cities,
      [1],
      region,
      stats,
    )

    // Harga beli termurah lintas kota & harga jual terbaik lintas kota.
    const buyBook = new Map<string, { price: number; city: string }>()
    const sellBook = new Map<string, { price: number; city: string }>()

    for (const row of rows) {
      if (row.sell_price_min > 0) {
        const current = buyBook.get(row.item_id)
        if (!current || row.sell_price_min < current.price) {
          buyBook.set(row.item_id, { price: row.sell_price_min, city: row.city })
        }
        const sellRef = sellBook.get(row.item_id)
        if (!sellRef || row.sell_price_min > sellRef.price) {
          sellBook.set(row.item_id, { price: row.sell_price_min, city: row.city })
        }
      }
      if (sellInstant && row.buy_price_max > 0) {
        const sellRef = sellBook.get(row.item_id)
        if (!sellRef || row.buy_price_max > sellRef.price) {
          sellBook.set(row.item_id, { price: row.buy_price_max, city: row.city })
        }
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
        const lower = lowerId ? buyBook.get(lowerId) : { price: 0, city: "-" }

        if (!raw || !refined || !lower) continue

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
          lowerRefinedPrice: lower.price,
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
          lower_price: lower.price,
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

    return NextResponse.json({
      ok: true,
      region,
      updated_at: new Date().toISOString(),
      assumptions: {
        return_rate_presets: RRR_PRESETS,
        note:
          "Return rate adalah input, bukan konstanta. Verifikasi angkanya di dalam game sebelum memakai modal besar.",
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
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal menghitung refining"
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
