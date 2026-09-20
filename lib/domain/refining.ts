import { TAX } from "@/lib/constants"

/**
 * Kalkulator refining Albion Online.
 *
 * Resep standar refining (T4 ke atas):
 *   1 refined = N raw (tier ini) + 1 refined tier di bawahnya
 * T2/T3 hanya butuh raw.
 *
 * Return Rate (RRR) dibuat sebagai input, bukan konstanta, supaya tetap akurat
 * ketika Sandbox mengubah angkanya lewat patch. Nilai umum yang bisa dipakai
 * sebagai titik awal ada di RRR_PRESETS — verifikasi di dalam game sebelum
 * dipakai untuk keputusan modal besar.
 */

export type RefiningLine = "metalbar" | "planks" | "leather" | "cloth" | "stoneblock"

export const RAW_OF_LINE: Record<RefiningLine, string> = {
  metalbar: "ORE",
  planks: "WOOD",
  leather: "HIDE",
  cloth: "FIBER",
  stoneblock: "ROCK",
}

export const REFINED_OF_LINE: Record<RefiningLine, string> = {
  metalbar: "METALBAR",
  planks: "PLANKS",
  leather: "LEATHER",
  cloth: "CLOTH",
  stoneblock: "STONEBLOCK",
}

/** Kota dengan bonus refining per jalur. */
export const REFINING_BONUS_CITY: Record<RefiningLine, string> = {
  metalbar: "Thetford",
  planks: "Fort Sterling",
  leather: "Martlock",
  cloth: "Lymhurst",
  stoneblock: "Bridgewatch",
}

/**
 * Preset return rate. SESUAIKAN dengan patch terbaru — ini hanya titik awal
 * agar UI punya default yang masuk akal.
 */
export const RRR_PRESETS = {
  base: 0.152,
  bonusCity: 0.367,
  baseWithFocus: 0.435,
  bonusCityWithFocus: 0.539,
} as const

/** Jumlah raw yang dibutuhkan per 1 refined, per tier. */
export function rawPerRefined(tier: number): number {
  if (tier <= 3) return 1
  return 2
}

/** Apakah resep tier ini butuh refined tier di bawahnya. */
export function needsLowerRefined(tier: number): boolean {
  return tier >= 4
}

export type RefineInput = {
  tier: number
  enchant?: number
  line: RefiningLine
  /** harga beli 1 raw material tier ini */
  rawPrice: number
  /** harga beli 1 refined tier di bawahnya (0 kalau tidak dipakai) */
  lowerRefinedPrice: number
  /** harga jual refined hasil (sell order termurah / buy order tertinggi) */
  refinedSellPrice: number
  /** return rate 0..1 */
  returnRate: number
  /** biaya station per 100 nutrition; 0 kalau punya island sendiri */
  stationFeePer100Nutrition?: number
  /** item value untuk perhitungan usage fee */
  itemValue?: number
  /** true kalau jual instan ke buy order (kena sales tax saja) */
  sellInstant?: boolean
  premium?: boolean
  /** jumlah craft yang direncanakan */
  quantity?: number
  /** focus point yang dipakai per craft (untuk metrik profit/focus) */
  focusPerCraft?: number
}

export type RefineResult = {
  tier: number
  line: RefiningLine
  raw_needed: number
  lower_refined_needed: number
  /** biaya material sebelum memperhitungkan return rate */
  gross_material_cost: number
  /** biaya efektif setelah material kembali */
  effective_material_cost: number
  usage_fee: number
  sell_net: number
  profit_per_craft: number
  margin_pct: number
  quantity: number
  total_profit: number
  total_capital_needed: number
  profit_per_focus: number | null
  break_even_refined_price: number
  /** harga raw maksimum agar tetap untung */
  max_raw_price: number
}

/**
 * Rumus:
 *   biaya_kotor    = raw_price * raw_qty + lower_price * lower_qty
 *   biaya_efektif  = biaya_kotor * (1 - RRR)      // material kembali dipakai ulang
 *   usage_fee      = item_value * 0.1125 * (fee/100) * nutrition_factor
 *   pendapatan     = harga_jual * (1 - pajak)
 *   profit         = pendapatan - biaya_efektif - usage_fee
 */
export function computeRefine(input: RefineInput): RefineResult {
  const {
    tier,
    line,
    rawPrice,
    lowerRefinedPrice,
    refinedSellPrice,
    returnRate,
    stationFeePer100Nutrition = 0,
    itemValue = 0,
    sellInstant = false,
    premium = false,
    quantity = 1,
    focusPerCraft = 0,
  } = input

  const rawQty = rawPerRefined(tier)
  const lowerQty = needsLowerRefined(tier) ? 1 : 0

  const grossMaterialCost = rawPrice * rawQty + lowerRefinedPrice * lowerQty
  const rrr = Math.min(Math.max(returnRate, 0), 0.95)
  const effectiveMaterialCost = grossMaterialCost * (1 - rrr)

  // Usage fee Albion ≈ itemValue * 0.1125 * (fee/100), fee dalam silver per 100 nutrition.
  const usageFee = (itemValue * 0.1125 * stationFeePer100Nutrition) / 100

  const salesTax = premium ? TAX.premium : TAX.normal
  const taxTotal = sellInstant ? salesTax : salesTax + TAX.setupFee
  const sellNet = refinedSellPrice * (1 - taxTotal)

  const profitPerCraft = sellNet - effectiveMaterialCost - usageFee
  const marginPct = effectiveMaterialCost
    ? (profitPerCraft / effectiveMaterialCost) * 100
    : 0

  const breakEvenRefinedPrice =
    (effectiveMaterialCost + usageFee) / Math.max(1e-9, 1 - taxTotal)

  // Harga raw maksimum agar profit = 0 (dengan lower refined price tetap).
  const maxRawPrice =
    rawQty > 0
      ? ((sellNet - usageFee) / Math.max(1e-9, 1 - rrr) -
          lowerRefinedPrice * lowerQty) /
        rawQty
      : 0

  return {
    tier,
    line,
    raw_needed: rawQty,
    lower_refined_needed: lowerQty,
    gross_material_cost: Math.round(grossMaterialCost),
    effective_material_cost: Math.round(effectiveMaterialCost),
    usage_fee: Math.round(usageFee),
    sell_net: Math.round(sellNet),
    profit_per_craft: Math.round(profitPerCraft),
    margin_pct: marginPct,
    quantity,
    total_profit: Math.round(profitPerCraft * quantity),
    total_capital_needed: Math.round(grossMaterialCost * quantity),
    profit_per_focus:
      focusPerCraft > 0 ? Math.round(profitPerCraft / focusPerCraft) : null,
    break_even_refined_price: Math.round(breakEvenRefinedPrice),
    max_raw_price: Math.round(maxRawPrice),
  }
}

export function itemIdFor(kind: "raw" | "refined", line: RefiningLine, tier: number, enchant = 0): string {
  const base = kind === "raw" ? RAW_OF_LINE[line] : REFINED_OF_LINE[line]
  const id = `T${tier}_${base}`
  return enchant > 0 ? `${id}_LEVEL${enchant}@${enchant}` : id
}

/** Semua item yang perlu diambil harganya untuk satu baris kalkulasi. */
export function requiredItemsFor(line: RefiningLine, tiers: number[], enchant = 0): string[] {
  const ids = new Set<string>()
  for (const tier of tiers) {
    ids.add(itemIdFor("raw", line, tier, enchant))
    ids.add(itemIdFor("refined", line, tier, enchant))
    if (needsLowerRefined(tier)) {
      ids.add(itemIdFor("refined", line, tier - 1, enchant))
    }
  }
  return [...ids]
}
