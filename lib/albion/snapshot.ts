import {
  INSTANT_ONLY_CITIES,
  enchantOf,
  isBlackMarketEligible,
  type Region,
} from "@/lib/constants"
import type { HistoryPoint, HistoryRow, MarketRow } from "@/lib/albion/client"

const TIER_BASE: Record<number, number> = {
  1: 65,
  2: 145,
  3: 320,
  4: 780,
  5: 2_250,
  6: 6_500,
  7: 18_800,
  8: 54_000,
}

const ENCHANT_MULT = [1, 1.85, 3.4, 6.8, 13.5] as const
const QUALITY_MULT = [1, 1, 1.06, 1.14, 1.28, 1.55] as const

const REGION_FACTOR: Record<Region, number> = {
  east: 1.0,
  west: 1.08,
  europe: 0.96,
}

function hashSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function unitFloat(seed: string): number {
  return (hashSeed(seed) % 10_000) / 10_000
}

function parseTier(itemId: string): number {
  const m = /^T(\d)_/.exec(itemId)
  const t = m ? Number(m[1]) : 4
  return t >= 1 && t <= 8 ? t : 4
}

const FISH_PROCESSING_SNAPSHOT: Record<string, [number, number]> = {
  T1_FISHCHOPS: [160, 210],
  T1_SEAWEED: [380, 460],
  T1_FISHSAUCE_LEVEL1: [3300, 3900],
  T1_FISHSAUCE_LEVEL2: [10200, 11800],
  T1_FISHSAUCE_LEVEL3: [31000, 35500],
}

function categoryMultiplier(itemId: string): number {
  const clean = itemId.replace(/@\d$/, "").replace(/_LEVEL\d$/, "")
  if (
    clean.endsWith("_ORE") ||
    clean.endsWith("_WOOD") ||
    clean.endsWith("_HIDE") ||
    clean.endsWith("_FIBER") ||
    clean.endsWith("_ROCK")
  ) {
    return 0.54
  }
  if (
    clean.endsWith("_METALBAR") ||
    clean.endsWith("_PLANKS") ||
    clean.endsWith("_LEATHER") ||
    clean.endsWith("_CLOTH") ||
    clean.endsWith("_STONEBLOCK")
  ) {
    return 1.96
  }
  if (clean.includes("_FISHSAUCE")) return 2.75
  if (clean.includes("_FILLET")) return 0.56
  if (clean.includes("_FISH_")) return 0.44
  if (clean.endsWith("_BAG") || clean.endsWith("_CAPE")) return 4.1
  if (clean.includes("_MEAL_")) return 2.9
  return 5.4
}

/**
 * Simulasi pasokan biome kota Albion supaya rute arbitrase dan refining
 * pada mode snapshot tetap mencerminkan spesialisasi kota yang logis.
 */
function cityBiomeFactor(itemId: string, city: string): number {
  const clean = itemId.replace(/@\d$/, "").replace(/_LEVEL\d$/, "")

  if (city === "Black Market") return 1.31
  if (city === "Caerleon") {
    if (clean.includes("_FISH") || clean.includes("_MEAL_")) return 1.15
    return 1.17
  }

  if (clean.endsWith("_ORE") && city === "Fort Sterling") return 0.82
  if (clean.endsWith("_METALBAR") && city === "Thetford") return 0.91
  if (clean.endsWith("_WOOD") && city === "Lymhurst") return 0.82
  if (clean.endsWith("_PLANKS") && city === "Fort Sterling") return 0.91
  if (clean.endsWith("_HIDE") && city === "Bridgewatch") return 0.82
  if (clean.endsWith("_LEATHER") && city === "Martlock") return 0.91
  if (clean.endsWith("_FIBER") && city === "Thetford") return 0.82
  if (clean.endsWith("_CLOTH") && city === "Lymhurst") return 0.91
  if (clean.endsWith("_ROCK") && city === "Martlock") return 0.82
  if (clean.endsWith("_STONEBLOCK") && city === "Bridgewatch") return 0.91

  return 1.03
}

function baseMarketValue(
  itemId: string,
  city: string,
  quality: number,
  region: Region,
): number {
  const pinned = FISH_PROCESSING_SNAPSHOT[itemId.replace(/@\d$/, "")]
  if (pinned) {
    const [lo, hi] = pinned
    const jitter = 0.9 + unitFloat(`pin:${region}:${itemId}:${city}`) * 0.2
    return Math.round(Math.min(hi, Math.max(lo, lo * jitter)) )
  }

  const tier = parseTier(itemId)
  const enchant = enchantOf(itemId)
  const base = TIER_BASE[tier] ?? 780
  const enchMult = ENCHANT_MULT[enchant] ?? 1
  const qualMult = QUALITY_MULT[quality] ?? 1
  const catMult = categoryMultiplier(itemId)
  const cityMult = cityBiomeFactor(itemId, city)
  const jitter = 0.92 + unitFloat(`price:${region}:${itemId}:${city}:${quality}`) * 0.2

  return Math.max(
    12,
    Math.round(base * enchMult * qualMult * catMult * cityMult * REGION_FACTOR[region] * jitter),
  )
}

export function buildSnapshotPrices(
  items: string[],
  cities: string[],
  qualities: number[],
  region: Region,
): MarketRow[] {
  const now = Date.now()
  const rows: MarketRow[] = []

  for (const itemId of items) {
    for (const quality of qualities) {
      for (const city of cities) {
        const isBm = INSTANT_ONLY_CITIES.has(city)
        if (isBm && !isBlackMarketEligible(itemId)) continue

        const fair = baseMarketValue(itemId, city, quality, region)
        const sellAgeMs =
          Math.round((0.35 + unitFloat(`sage:${itemId}:${city}:${quality}`) * 3.8) * 3_600_000)
        const buyAgeMs =
          Math.round((0.25 + unitFloat(`bage:${itemId}:${city}:${quality}`) * 3.2) * 3_600_000)

        const sellDate = new Date(now - sellAgeMs).toISOString()
        const buyDate = new Date(now - buyAgeMs).toISOString()

        if (isBm) {
          rows.push({
            item_id: itemId,
            city,
            quality,
            sell_price_min: 0,
            sell_price_min_date: sellDate,
            buy_price_max: Math.max(20, Math.round(fair * 1.04)),
            buy_price_max_date: buyDate,
          })
          continue
        }

        const spread = 0.84 + unitFloat(`spread:${itemId}:${city}:${quality}`) * 0.1
        const sellMin = Math.max(15, fair)
        const buyMax = Math.max(10, Math.round(sellMin * spread))

        rows.push({
          item_id: itemId,
          city,
          quality,
          sell_price_min: sellMin,
          sell_price_min_date: sellDate,
          sell_price_max: Math.round(sellMin * 1.12),
          buy_price_max: buyMax,
          buy_price_max_date: buyDate,
          buy_price_min: Math.max(5, Math.round(buyMax * 0.9)),
        })
      }
    }
  }

  return rows
}

export function buildSnapshotHistory(
  items: string[],
  cities: string[],
  qualities: number[],
  region: Region,
  days = 7,
  scaleHours: 1 | 24 = 24,
): HistoryRow[] {
  const now = Date.now()
  const stepMs = scaleHours * 3_600_000
  const bucketCount =
    scaleHours === 1 ? Math.min(48, Math.max(8, days * 12)) : Math.max(5, Math.min(30, days))
  const rows: HistoryRow[] = []

  for (const itemId of items) {
    const tier = parseTier(itemId)
    const enchant = enchantOf(itemId)

    for (const quality of qualities) {
      for (const city of cities) {
        if (INSTANT_ONLY_CITIES.has(city) && !isBlackMarketEligible(itemId)) continue

        const anchorPrice = baseMarketValue(itemId, city, quality, region)
        const baseVol = Math.max(
          8,
          Math.round(
            (260 / Math.max(1, tier - 2)) *
              (enchant > 0 ? 0.45 : 1) *
              (0.65 + unitFloat(`vol:${itemId}:${city}`) * 0.9),
          ),
        )

        const profileBucket = hashSeed(`trend:${region}:${itemId}:${city}`) % 10
        const data: HistoryPoint[] = []

        for (let i = 0; i < bucketCount; i++) {
          const isLatest = i === bucketCount - 1
          const wave = 0.97 + unitFloat(`pt:${itemId}:${city}:${i}`) * 0.06
          let priceMult = wave
          let volMult = 0.9 + unitFloat(`vpt:${itemId}:${city}:${i}`) * 0.2

          if (isLatest) {
            if (profileBucket <= 1) {
              priceMult = 1.24
              volMult = 1.38
            } else if (profileBucket === 2) {
              priceMult = 1.12
              volMult = 1.15
            } else if (profileBucket === 3) {
              priceMult = 1.22
              volMult = 0.72
            } else if (profileBucket === 4) {
              priceMult = 0.8
              volMult = 1.25
            }
          }

          data.push({
            avg_price: Math.max(10, Math.round(anchorPrice * priceMult)),
            item_count: Math.max(1, Math.round(baseVol * volMult)),
            timestamp: new Date(now - (bucketCount - 1 - i) * stepMs).toISOString(),
          })
        }

        rows.push({
          item_id: itemId,
          location: city,
          quality,
          data,
        })
      }
    }
  }

  return rows
}