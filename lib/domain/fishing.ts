/**
 * Modul pemancing.
 *
 * Menjawab satu pertanyaan: setelah dapat ikan mentah, lebih untung mana —
 * (a) langsung dijual mentah,
 * (b) dipotong dulu jadi fillet,
 * (c) diolah jadi fish sauce.
 *
 * PENTING soal ID item:
 * Nama & ID ikan di Albion berbeda-beda per biome, jadi daftar ikan TIDAK
 * ditulis manual di sini. Modul ini menemukan sendiri semua ID yang cocok
 * dari lib/items/names.generated.json (hasil `npm run items:sync`). Kalau file
 * itu belum ada, `discoverFish()` mengembalikan daftar kosong dan UI akan
 * menyuruh kamu menjalankan sync dulu. Ini disengaja: lebih baik kosong
 * daripada menampilkan angka dari ID yang salah tebak.
 */

import { TAX } from "@/lib/constants"

/** Nama resmi dari ao-bin-dumps, kalau sudah di-sync. */
let officialNames: Record<string, string> = {}
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  officialNames = require("../items/names.generated.json") as Record<string, string>
} catch {
  officialNames = {}
}

export type FishKind = "raw" | "fillet" | "sauce"

export type FishItem = {
  id: string
  name: string
  tier: number
  enchant: number
  kind: FishKind
  /** freshwater / saltwater / tidak diketahui */
  habitat: string
}

const RAW_FISH_RE = /^T(\d)_FISH_([A-Z0-9_]+?)(?:@(\d))?$/
const SAUCE_RE = /^T(\d)_FISHSAUCE(?:_[A-Z0-9_]+)?(?:@(\d))?$/
const FILLET_RE = /^T(\d)_FILLET(?:_[A-Z0-9_]+)?(?:@(\d))?$/

function habitatOf(id: string, name: string): string {
  const haystack = `${id} ${name}`.toLowerCase()
  if (haystack.includes("saltwater") || haystack.includes("ocean")) return "saltwater"
  if (haystack.includes("freshwater") || haystack.includes("river")) return "freshwater"
  return "lainnya"
}

/**
 * Cari semua item ikan, fillet, dan sauce dari daftar nama resmi.
 * Mengembalikan daftar kosong kalau `npm run items:sync` belum dijalankan.
 */
export function discoverFish(): {
  raw: FishItem[]
  fillet: FishItem[]
  sauce: FishItem[]
  synced: boolean
} {
  const raw: FishItem[] = []
  const fillet: FishItem[] = []
  const sauce: FishItem[] = []

  for (const [id, name] of Object.entries(officialNames)) {
    // Buang item non-market seperti trophy dan quest.
    if (id.includes("QUESTITEM") || id.includes("TROPHY")) continue

    let match = SAUCE_RE.exec(id)
    if (match) {
      sauce.push({
        id,
        name,
        tier: Number(match[1]),
        enchant: Number(match[2] ?? 0),
        kind: "sauce",
        habitat: "-",
      })
      continue
    }

    match = FILLET_RE.exec(id)
    if (match) {
      fillet.push({
        id,
        name,
        tier: Number(match[1]),
        enchant: Number(match[2] ?? 0),
        kind: "fillet",
        habitat: "-",
      })
      continue
    }

    match = RAW_FISH_RE.exec(id)
    if (match && !id.includes("FISHSAUCE")) {
      raw.push({
        id,
        name,
        tier: Number(match[1]),
        enchant: Number(match[3] ?? 0),
        kind: "raw",
        habitat: habitatOf(id, name),
      })
    }
  }

  const byTier = (a: FishItem, b: FishItem) => a.tier - b.tier || a.id.localeCompare(b.id)
  raw.sort(byTier)
  fillet.sort(byTier)
  sauce.sort(byTier)

  return {
    raw,
    fillet,
    sauce,
    synced: Object.keys(officialNames).length > 50,
  }
}

// =====================================================================
// Resep
// ---------------------------------------------------------------------
// Angka di bawah ini ADALAH INPUT, bukan kebenaran mutlak. SBI beberapa
// kali mengubah resep lewat patch, dan jumlah ikan per craft berbeda antar
// tier. Semua bisa ditimpa lewat query param di /api/fishing.
// =====================================================================

export const FISHING_DEFAULTS = {
  /** ikan mentah yang dibutuhkan untuk 1 fish sauce */
  fishPerSauce: 5,
  /** ikan mentah yang dibutuhkan untuk 1 fillet */
  fishPerFillet: 1,
  /** return rate crafting di kota tanpa bonus, tanpa focus */
  returnRateBase: 0.152,
  /** return rate di kota bonus cooking (Martlock untuk Cook) */
  returnRateBonusCity: 0.367,
  /** return rate dengan focus, tanpa bonus kota */
  returnRateFocus: 0.435,
  /** return rate dengan focus di kota bonus */
  returnRateFocusBonusCity: 0.539,
  /** ikan per jam yang realistis untuk pemancing aktif */
  fishPerHour: 250,
  /** biaya umpan rata-rata per ikan (silver) */
  baitCostPerFish: 0,
} as const

export type Strategy = "raw" | "fillet" | "sauce"

export type StrategyResult = {
  strategy: Strategy
  /** item yang benar-benar dijual */
  output_item: string
  output_name: string
  /** harga pasar item yang dijual */
  output_price: number
  /** kota dengan harga jual terbaik */
  output_city: string
  /** berapa ikan mentah dipakai untuk 1 output */
  fish_per_output: number
  /** pendapatan bersih setelah pajak, per 1 output */
  revenue_per_output: number
  /** biaya olah per output (station fee, dsb.) */
  cost_per_output: number
  /** hasil bersih per SATU ikan mentah - ini angka pembanding utama */
  net_per_fish: number
  /** estimasi silver per jam memancing */
  silver_per_hour: number
  /** true kalau strategi ini tidak bisa dipakai (item tidak ada di pasar) */
  unavailable: boolean
  reason?: string
}

export type FishingInput = {
  tier: number
  rawFish: { id: string; name: string; price: number; city: string } | null
  filletItem: { id: string; name: string; price: number; city: string } | null
  sauceItem: { id: string; name: string; price: number; city: string } | null
  premium?: boolean
  /** true = jual instan ke buy order (tanpa setup fee) */
  sellInstant?: boolean
  fishPerSauce?: number
  fishPerFillet?: number
  returnRate?: number
  /** biaya station per 100 nutrition; 0 kalau pakai island sendiri */
  stationFeePer100Nutrition?: number
  fishPerHour?: number
  baitCostPerFish?: number
  /**
   * Tingkat spesialisasi Cook di destiny board (0-100).
   * 0 berarti belum unlock sama sekali - lihat catatan di canCraft().
   */
  cookSpecLevel?: number
}

export type FishingResult = {
  tier: number
  raw_item: string
  raw_name: string
  strategies: StrategyResult[]
  best: Strategy
  /** selisih silver per ikan antara strategi terbaik dan jual mentah */
  advantage_vs_raw: number
  verdict: string
  warnings: string[]
}

/**
 * Aturan destiny board: tier yang bisa di-craft dibatasi level spesialisasi.
 * Tanpa spec sama sekali kamu masih bisa craft tier rendah, tapi tidak
 * mendapat bonus kualitas dan fame-nya kecil.
 */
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

export function computeFishing(input: FishingInput): FishingResult {
  const {
    tier,
    rawFish,
    filletItem,
    sauceItem,
    premium = true,
    sellInstant = false,
    fishPerSauce = FISHING_DEFAULTS.fishPerSauce,
    fishPerFillet = FISHING_DEFAULTS.fishPerFillet,
    returnRate = FISHING_DEFAULTS.returnRateBase,
    stationFeePer100Nutrition = 0,
    fishPerHour = FISHING_DEFAULTS.fishPerHour,
    baitCostPerFish = 0,
    cookSpecLevel = 0,
  } = input

  const warnings: string[] = []
  const strategies: StrategyResult[] = []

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
    revenue_per_output: Math.round(rawNet + baitCostPerFish),
    cost_per_output: Math.round(baitCostPerFish),
    net_per_fish: Math.round(rawNet),
    silver_per_hour: Math.round(rawNet * fishPerHour),
    unavailable: rawPrice <= 0,
    reason: rawPrice <= 0 ? "tidak ada penawaran di pasar" : undefined,
  })

  // ---- Fungsi bantu untuk strategi olahan -----------------------------
  const buildCraftStrategy = (
    strategy: Strategy,
    item: { id: string; name: string; price: number; city: string } | null,
    fishPerOutput: number,
  ): StrategyResult => {
    const price = item?.price ?? 0
    const craftable = canCraft(tier, cookSpecLevel)

    if (price <= 0 || !item) {
      return {
        strategy,
        output_item: item?.id ?? "-",
        output_name: item?.name ?? (strategy === "sauce" ? "Fish Sauce" : "Fillet"),
        output_price: 0,
        output_city: "-",
        fish_per_output: fishPerOutput,
        revenue_per_output: 0,
        cost_per_output: 0,
        net_per_fish: 0,
        silver_per_hour: 0,
        unavailable: true,
        reason: "tidak ada penawaran di pasar untuk tier ini",
      }
    }

    // Return rate mengembalikan sebagian ikan, jadi kebutuhan ikan efektif
    // per output berkurang.
    const effectiveFish = fishPerOutput * (1 - returnRate)
    const usageFee = price * 0.1125 * (stationFeePer100Nutrition / 100)
    const revenue = netRevenue(price, premium, sellInstant)
    const baitCost = effectiveFish * baitCostPerFish
    const netPerOutput = revenue - usageFee - baitCost
    const netPerFish = effectiveFish > 0 ? netPerOutput / effectiveFish : 0

    return {
      strategy,
      output_item: item.id,
      output_name: item.name,
      output_price: price,
      output_city: item.city,
      fish_per_output: fishPerOutput,
      revenue_per_output: Math.round(revenue),
      cost_per_output: Math.round(usageFee + baitCost),
      net_per_fish: Math.round(netPerFish),
      silver_per_hour: Math.round(netPerFish * fishPerHour),
      unavailable: !craftable,
      reason: !craftable
        ? `destiny board belum cukup untuk craft T${tier} (spec Cook ${cookSpecLevel})`
        : undefined,
    }
  }

  strategies.push(buildCraftStrategy("fillet", filletItem, fishPerFillet))
  strategies.push(buildCraftStrategy("sauce", sauceItem, fishPerSauce))

  // ---- Pilih pemenang --------------------------------------------------
  const usable = strategies.filter((s) => !s.unavailable && s.net_per_fish > 0)
  const winner =
    usable.sort((a, b) => b.net_per_fish - a.net_per_fish)[0] ?? strategies[0]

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
    const pctGain = rawStrategy.net_per_fish > 0
      ? (advantage / rawStrategy.net_per_fish) * 100
      : 100
    const label = winner.strategy === "sauce" ? "fish sauce" : "fillet"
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
