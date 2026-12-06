/**
 * Modul perikanan.
 *
 * Menjawab satu pertanyaan: setelah dapat ikan mentah, lebih untung mana -
 * (a) langsung dijual mentah,
 * (b) dicincang jadi Chopped Fish (T1_FISHCHOPS),
 * (c) diolah jadi Fish Sauce (level 1/2/3).
 *
 * Mekanik asli Albion Online:
 * - Semua ikan mentah tier berapapun dicincang menjadi T1_FISHCHOPS.
 *   Ikan tier tinggi menghasilkan lebih banyak chopped fish per ekor.
 * - Basic Fish Sauce (T1_FISHSAUCE_LEVEL1): 15 T1_FISHCHOPS + 1 T1_SEAWEED.
 * - Fancy Fish Sauce (T1_FISHSAUCE_LEVEL2): 45 T1_FISHCHOPS + 3 T1_SEAWEED.
 * - Special Fish Sauce (T1_FISHSAUCE_LEVEL3): 135 T1_FISHCHOPS + 9 T1_SEAWEED.
 */

import { TAX } from "@/lib/constants"

export const CHOPPED_FISH_ID = "T1_FISHCHOPS"
export const SEAWEED_ID = "T1_SEAWEED"
export const SAUCE_LEVEL1_ID = "T1_FISHSAUCE_LEVEL1"
export const SAUCE_LEVEL2_ID = "T1_FISHSAUCE_LEVEL2"
export const SAUCE_LEVEL3_ID = "T1_FISHSAUCE_LEVEL3"

/** Hasil cincang per 1 ikan mentah, menurut tier ikan. */
export const CHOP_YIELD_BY_TIER: Record<number, number> = {
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 6,
  6: 8,
  7: 10,
  8: 14,
}

/** Resep fish sauce resmi: chops + seaweed per 1 sauce. */
export const SAUCE_RECIPES = {
  [SAUCE_LEVEL1_ID]: { name: "Basic Fish Sauce", chops: 15, seaweed: 1 },
  [SAUCE_LEVEL2_ID]: { name: "Fancy Fish Sauce", chops: 45, seaweed: 3 },
  [SAUCE_LEVEL3_ID]: { name: "Special Fish Sauce", chops: 135, seaweed: 9 },
} as const

export type SauceLevelId = keyof typeof SAUCE_RECIPES

/** Nama resmi dari ao-bin-dumps, kalau sudah di-sync. */
let officialNames: Record<string, string> = {}
try {
  officialNames = require("../items/names.generated.json") as Record<string, string>
} catch {
  officialNames = {}
}

export type FishItem = {
  id: string
  name: string
  tier: number
  enchant: number
  habitat: string
  /** ikan langka / spesial (kraken, eel, snapper, crab, dsb.) */
  rare: boolean
}

const RAW_FISH_RE = /^T(\d)_FISH_([A-Z0-9_]+?)(?:@(\d))?$/

const RARE_HINTS = [
  "kraken",
  "eel",
  "snapper",
  "crab",
  "rare",
  "giant",
  "elder",
  "ancient",
  "wondrous",
]

function habitatOf(id: string, name: string): string {
  const haystack = `${id} ${name}`.toLowerCase()
  if (haystack.includes("saltwater") || haystack.includes("ocean")) return "saltwater"
  if (haystack.includes("freshwater") || haystack.includes("river")) return "freshwater"
  return "lainnya"
}

function isRareFish(id: string, name: string): boolean {
  const haystack = `${id} ${name}`.toLowerCase()
  return RARE_HINTS.some((h) => haystack.includes(h))
}

/**
 * Cari semua ikan mentah dari daftar nama resmi.
 * Chopped fish dan fish sauce adalah item T1 tetap, bukan hasil pencarian.
 */
export function discoverFish(): {
  raw: FishItem[]
  synced: boolean
} {
  const raw: FishItem[] = []

  for (const [id, name] of Object.entries(officialNames)) {
    if (id.includes("QUESTITEM") || id.includes("TROPHY")) continue

    const match = RAW_FISH_RE.exec(id)
    if (match && !id.includes("FISHSAUCE") && !id.includes("FISHCHOPS")) {
      raw.push({
        id,
        name,
        tier: Number(match[1]),
        enchant: Number(match[3] ?? 0),
        habitat: habitatOf(id, name),
        rare: isRareFish(id, name),
      })
    }
  }

  raw.sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id))

  return {
    raw,
    synced: Object.keys(officialNames).length > 50,
  }
}

export const FISHING_DEFAULTS = {
  returnRateBase: 0.152,
  returnRateBonusCity: 0.367,
  returnRateFocus: 0.435,
  returnRateFocusBonusCity: 0.539,
  fishPerHour: 250,
  baitCostPerFish: 0,
} as const

export type Strategy = "raw" | "chop" | "sauce1"

export type StrategyResult = {
  strategy: Strategy
  output_item: string
  output_name: string
  output_price: number
  output_city: string
  /** ikan mentah yang dikonsumsi untuk 1 unit output */
  fish_per_output: number
  /** bahan tambahan (seaweed) yang dibeli per output */
  seaweed_per_output: number
  seaweed_cost_per_output: number
  revenue_per_output: number
  cost_per_output: number
  net_per_fish: number
  silver_per_hour: number
  unavailable: boolean
  reason?: string
}

export type FishingInput = {
  tier: number
  rawFish: { id: string; name: string; price: number; city: string } | null
  choppedFish: { price: number; city: string } | null
  sauce: { id: SauceLevelId; name: string; price: number; city: string } | null
  seaweed: { price: number; city: string } | null
  premium?: boolean
  sellInstant?: boolean
  returnRate?: number
  stationFeePer100Nutrition?: number
  fishPerHour?: number
  baitCostPerFish?: number
  cookSpecLevel?: number
}

export type FishingResult = {
  tier: number
  raw_item: string
  raw_name: string
  strategies: StrategyResult[]
  best: Strategy
  advantage_vs_raw: number
  verdict: string
  warnings: string[]
}

export function canCraft(tier: number, specLevel: number): boolean {
  if (specLevel <= 0) return tier <= 3
  if (specLevel < 20) return tier <= 5
  if (specLevel < 50) return tier <= 7
  return true
}

function netRevenue(price: number, premium: boolean, instant: boolean): number {
  const salesTax = premium ? TAX.premium : TAX.normal
  const fee = instant ? 0 : TAX.setupFee
  return price * (1 - salesTax - fee)
}

export function chopYield(tier: number): number {
  return CHOP_YIELD_BY_TIER[tier] ?? Math.max(1, tier)
}

export function computeFishing(input: FishingInput): FishingResult {
  const {
    tier,
    rawFish,
    choppedFish,
    sauce,
    seaweed,
    premium = true,
    sellInstant = false,
    returnRate = FISHING_DEFAULTS.returnRateBase,
    stationFeePer100Nutrition = 0,
    fishPerHour = FISHING_DEFAULTS.fishPerHour,
    baitCostPerFish = 0,
    cookSpecLevel = 0,
  } = input

  const warnings: string[] = []
  const strategies: StrategyResult[] = []
  const chopOut = chopYield(tier)
  const recipe = sauce ? SAUCE_RECIPES[sauce.id] : null

  // ---- Strategi A: jual ikan mentah -----------------------------------
  const rawPrice = rawFish?.price ?? 0
  const rawNet = rawPrice > 0 ? netRevenue(rawPrice, premium, sellInstant) - baitCostPerFish : 0

  strategies.push({
    strategy: "raw",
    output_item: rawFish?.id ?? "-",
    output_name: rawFish?.name ?? "Ikan mentah",
    output_price: rawPrice,
    output_city: rawFish?.city ?? "-",
    fish_per_output: 1,
    seaweed_per_output: 0,
    seaweed_cost_per_output: 0,
    revenue_per_output: Math.round(rawNet + baitCostPerFish),
    cost_per_output: Math.round(baitCostPerFish),
    net_per_fish: Math.round(rawNet),
    silver_per_hour: Math.round(rawNet * fishPerHour),
    unavailable: rawPrice <= 0,
    reason: rawPrice <= 0 ? "tidak ada penawaran di pasar" : undefined,
  })

  // ---- Strategi B: cincang jadi T1_FISHCHOPS --------------------------
  {
    const chopPrice = choppedFish?.price ?? 0
    if (chopPrice > 0) {
      // return rate mengembalikan sebagian ikan, jadi ikan efektif per
      // 1 hasil cincang berkurang. Revenue dihitung untuk 1 ikan.
      const effectiveChop = chopOut * (1 - returnRate)
      const revenue = netRevenue(chopPrice, premium, sellInstant) * chopOut
      const usageFee = chopPrice * 0.1125 * (stationFeePer100Nutrition / 100) * chopOut
      const netPerFish = revenue - usageFee - baitCostPerFish
      strategies.push({
        strategy: "chop",
        output_item: CHOPPED_FISH_ID,
        output_name: "Chopped Fish",
        output_price: chopPrice,
        output_city: choppedFish?.city ?? "-",
        fish_per_output: 1 / chopOut,
        seaweed_per_output: 0,
        seaweed_cost_per_output: 0,
        revenue_per_output: Math.round(revenue / chopOut),
        cost_per_output: Math.round((usageFee + baitCostPerFish) / chopOut),
        net_per_fish: Math.round(netPerFish),
        silver_per_hour: Math.round(netPerFish * fishPerHour),
        unavailable: false,
      })
    } else {
      strategies.push({
        strategy: "chop",
        output_item: CHOPPED_FISH_ID,
        output_name: "Chopped Fish",
        output_price: 0,
        output_city: "-",
        fish_per_output: 1 / chopOut,
        seaweed_per_output: 0,
        seaweed_cost_per_output: 0,
        revenue_per_output: 0,
        cost_per_output: 0,
        net_per_fish: 0,
        silver_per_hour: 0,
        unavailable: true,
        reason: "pasar Chopped Fish kosong",
      })
    }
  }

  // ---- Strategi C: olah Basic Fish Sauce -------------------------------
  {
    const saucePrice = sauce?.price ?? 0
    const seaweedPrice = seaweed?.price ?? 0
    const recipeOk = recipe && saucePrice > 0 && seaweedPrice >= 0

    if (recipeOk && recipe) {
      const craftable = canCraft(tier, cookSpecLevel)
      // ikan mentah yang dibutuhkan untuk 1 batch sauce
      const fishNeeded = recipe.chops / chopOut
      const effectiveFish = fishNeeded * (1 - returnRate)
      const seaweedCost = recipe.seaweed * seaweedPrice
      const revenue = netRevenue(saucePrice, premium, sellInstant)
      const usageFee = saucePrice * 0.1125 * (stationFeePer100Nutrition / 100)
      const baitCost = effectiveFish * baitCostPerFish
      const netPerOutput = revenue - seaweedCost - usageFee - baitCost
      const netPerFish = effectiveFish > 0 ? netPerOutput / effectiveFish : 0

      strategies.push({
        strategy: "sauce1",
        output_item: sauce?.id ?? SAUCE_LEVEL1_ID,
        output_name: recipe.name,
        output_price: saucePrice,
        output_city: sauce?.city ?? "-",
        fish_per_output: fishNeeded,
        seaweed_per_output: recipe.seaweed,
        seaweed_cost_per_output: Math.round(seaweedCost),
        revenue_per_output: Math.round(revenue),
        cost_per_output: Math.round(seaweedCost + usageFee + baitCost),
        net_per_fish: Math.round(netPerFish),
        silver_per_hour: Math.round(netPerFish * fishPerHour),
        unavailable: !craftable,
        reason: !craftable
          ? `destiny board belum cukup untuk craft T${tier} (spec Cook ${cookSpecLevel})`
          : undefined,
      })
    } else {
      strategies.push({
        strategy: "sauce1",
        output_item: sauce?.id ?? SAUCE_LEVEL1_ID,
        output_name: recipe?.name ?? "Basic Fish Sauce",
        output_price: 0,
        output_city: "-",
        fish_per_output: recipe ? recipe.chops / chopOut : 15 / chopOut,
        seaweed_per_output: recipe?.seaweed ?? 1,
        seaweed_cost_per_output: 0,
        revenue_per_output: 0,
        cost_per_output: 0,
        net_per_fish: 0,
        silver_per_hour: 0,
        unavailable: true,
        reason: "pasar fish sauce atau seaweed kosong",
      })
    }
  }

  // ---- Pilih pemenang --------------------------------------------------
  const usable = strategies.filter((s) => !s.unavailable && s.net_per_fish > 0)
  const winner = usable.sort((a, b) => b.net_per_fish - a.net_per_fish)[0] ?? strategies[0]

  const rawStrategy = strategies[0]
  const advantage = Math.round(winner.net_per_fish - rawStrategy.net_per_fish)

  if (cookSpecLevel <= 0) {
    warnings.push(
      "Spec Cook kamu 0. Tier tinggi tidak bisa di-craft, dan tanpa spec tidak ada bonus kualitas maupun fame crafting yang berarti.",
    )
  }
  if (!strategies[2].unavailable && strategies[2].net_per_fish > 0) {
    warnings.push(
      "Fish sauce butuh waktu craft dan modal tertahan. Kalau selisihnya tipis, jual mentah biasanya lebih baik karena langsung cair.",
    )
  }

  let verdict: string
  if (winner.strategy === "raw") {
    verdict = "Jual mentah saja. Olahan tidak menutupi biaya dan waktu."
  } else if (advantage <= 0) {
    verdict = "Jual mentah saja. Tidak ada keuntungan dari mengolah."
  } else {
    const pctGain = rawStrategy.net_per_fish > 0 ? (advantage / rawStrategy.net_per_fish) * 100 : 100
    const label = winner.strategy === "sauce1" ? "fish sauce" : "chopped fish"
    verdict =
      pctGain < 15
        ? `Sedikit lebih untung diolah jadi ${label} (+${pctGain.toFixed(0)}%), tapi bedanya tipis. Jual mentah kalau mau cepat cair.`
        : `Olah jadi ${label}. Lebih untung ${advantage.toLocaleString("id-ID")} silver per ikan (+${pctGain.toFixed(0)}%).`
  }

  return {
    tier,
    raw_item: rawFish?.id ?? "-",
    raw_name: rawFish?.name ?? `Ikan T${tier}`,
    strategies,
    best: winner.strategy,
    advantage_vs_raw: advantage,
    verdict,
    warnings,
  }
}
