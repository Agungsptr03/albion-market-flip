export const API_HOSTS = {
  west: "https://west.albion-online-data.com",
  east: "https://east.albion-online-data.com",
  europe: "https://europe.albion-online-data.com",
} as const

export type Region = keyof typeof API_HOSTS

export const REGIONS: ReadonlyArray<{ value: Region; label: string }> = [
  { value: "east", label: "Asia (East)" },
  { value: "west", label: "Americas (West)" },
  { value: "europe", label: "Europe" },
]

export const DEFAULT_REGION: Region = "east"

export const ROYAL_CITIES = [
  "Bridgewatch",
  "Lymhurst",
  "Martlock",
  "Thetford",
  "Fort Sterling",
] as const

export const CITIES = [
  "Caerleon",
  ...ROYAL_CITIES,
  "Black Market",
] as const

/**
 * Black Market hanya memiliki BUY ORDER (NPC). Tidak ada sell order publik,
 * sehingga mode "order" dimatikan untuk kota ini.
 */
export const INSTANT_ONLY_CITIES = new Set<string>(["Black Market"])

/**
 * Black Market hanya menerima gear (weapon/armor/offhand/cape/bag), bukan
 * resource mentah atau refined. Dipakai untuk menyaring rute tidak valid.
 */
export const BLACK_MARKET_BLOCKED_SUFFIX = [
  "_ORE",
  "_HIDE",
  "_FIBER",
  "_WOOD",
  "_ROCK",
  "_METALBAR",
  "_LEATHER",
  "_CLOTH",
  "_PLANKS",
  "_STONEBLOCK",
]

/** Model pajak pasar Albion. */
export const TAX = {
  premium: 0.04,
  normal: 0.08,
  setupFee: 0.025,
} as const

/**
 * Rate limit publik Albion Online Data Project.
 * Dikalibrasi agar aman di lingkungan serverless Vercel (mencegah 504 timeout):
 * timeout 6.5 detik dengan maksimal 2 retry sehingga gagal cepat ke snapshot fallback.
 */
export const AODP_LIMITS = {
  concurrency: 6,
  perMinute: 150,
  perFiveMinutes: 250,
  maxQueue: 40,
  maxRetries: 2,
  baseBackoffMs: 500,
  timeoutMs: 6_500,
} as const

/** TTL cache server-side (ms). Data AODP jarang berubah < 60 detik. */
export const CACHE_TTL = {
  prices: 45_000,
  history: 15 * 60_000,
} as const

/** Cooldown minimum antar scan manual per klien (ms). */
export const SCAN_COOLDOWN_MS = 10_000

/**
 * Berat item (kg per unit) untuk menghitung biaya transport berbasis muatan.
 */
export const ITEM_WEIGHT: Record<string, number> = {
  ORE: 1.5,
  HIDE: 1.5,
  FIBER: 1.5,
  WOOD: 1.5,
  ROCK: 1.5,
  METALBAR: 3,
  LEATHER: 3,
  CLOTH: 3,
  PLANKS: 3,
  STONEBLOCK: 3,
  BAG: 4,
  CAPE: 2,
}

export const DEFAULT_ITEM_WEIGHT = 5

/** Kapasitas muatan kasar per mount (kg), untuk estimasi biaya per trip. */
export const MOUNTS = {
  ox_t5: { label: "Transport Ox T5", capacity: 1600 },
  ox_t6: { label: "Transport Ox T6", capacity: 2400 },
  ox_t7: { label: "Transport Ox T7", capacity: 3200 },
  ox_t8: { label: "Transport Ox T8", capacity: 4000 },
  horse_t5: { label: "Armored Horse T5", capacity: 900 },
} as const

export type MountKey = keyof typeof MOUNTS

/** Starter pack: item likuid yang sering memiliki selisih harga antar kota. */
export const STARTER_ITEMS: string[] = [
  "T4_BAG", "T5_BAG", "T6_BAG",
  "T4_CAPE", "T5_CAPE", "T6_CAPE",
  "T4_METALBAR", "T5_METALBAR", "T6_METALBAR",
  "T4_PLANKS", "T5_PLANKS", "T6_PLANKS",
  "T4_LEATHER", "T5_LEATHER", "T6_LEATHER",
  "T4_CLOTH", "T5_CLOTH", "T6_CLOTH",
  "T4_ORE", "T5_ORE", "T6_ORE",
  "T4_HIDE", "T5_HIDE", "T6_HIDE",
  "T4_FIBER", "T5_FIBER", "T6_FIBER",
  "T4_WOOD", "T5_WOOD", "T6_WOOD",
]

/** Ikon resmi Albion untuk ditampilkan di tabel. */
export function itemIconUrl(itemId: string, size = 64): string {
  return "https://render.albiononline.com/v1/item/" + encodeURIComponent(itemId) + ".png?size=" + size
}

function stripEnchantSuffix(itemId: string): string {
  return itemId.replace(/@\d$/, "").replace(/_LEVEL\d$/, "")
}

export function itemWeight(itemId: string): number {
  const base = stripEnchantSuffix(itemId).replace(/^T\d_/, "")
  for (const [key, weight] of Object.entries(ITEM_WEIGHT)) {
    if (base === key || base.endsWith(key)) return weight
  }
  return DEFAULT_ITEM_WEIGHT
}

export function isBlackMarketEligible(itemId: string): boolean {
  const clean = stripEnchantSuffix(itemId)
  if (clean.includes("_FISH") || clean.includes("_FILLET") || clean.includes("_MEAL_")) {
    return false
  }
  return !BLACK_MARKET_BLOCKED_SUFFIX.some((s) => clean.endsWith(s))
}

/** Tingkat QUALITY sesuai kode API Albion (1-5). */
export const QUALITY_LEVELS = [
  { value: 1, label: "Normal", short: "Normal" },
  { value: 2, label: "Good", short: "Good" },
  { value: 3, label: "Outstanding", short: "Outst." },
  { value: 4, label: "Excellent", short: "Excel." },
  { value: 5, label: "Masterpiece", short: "Master." },
] as const

export function qualityLabel(quality: number): string {
  return QUALITY_LEVELS.find((q) => q.value === quality)?.label ?? `Q${quality}`
}

export function qualityShort(quality: number): string {
  return QUALITY_LEVELS.find((q) => q.value === quality)?.short ?? `Q${quality}`
}

/** Tingkat ENCHANT sesuai notasi in-game (0-4). */
export const ENCHANT_LEVELS = [
  { value: 0, label: "0 (polos)", short: ".0" },
  { value: 1, label: "1", short: ".1" },
  { value: 2, label: "2", short: ".2" },
  { value: 3, label: "3", short: ".3" },
  { value: 4, label: "4", short: ".4" },
] as const

/** Baca tingkat enchant (0-4) dari sebuah item id. */
export function enchantOf(itemId: string): number {
  const match = /@(\d)$/.exec(itemId)
  if (!match) return 0
  const level = Number(match[1])
  return level >= 0 && level <= 4 ? level : 0
}

/** Label enchant untuk tampilan: ".0" s/d ".4". */
export function enchantLabel(level: number): string {
  return ENCHANT_LEVELS.find((e) => e.value === level)?.short ?? `.${level}`
}

export function priceStep(price: number): number {
  if (price < 1_000) return 1
  if (price < 100_000) return 10
  return 100
}

/** Pembulatan ke bawah mengikuti step harga agar tidak melewati batas maksimum. */
export function floorPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0
  const step = priceStep(price)
  return Math.floor(price / step) * step
}

/** Pembulatan ke atas mengikuti step harga agar tidak jatuh di bawah titik impas. */
export function ceilPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0
  const step = priceStep(price)
  return Math.ceil(price / step) * step
}

/** Pembulatan terdekat untuk tampilan umum. */
export function tidyPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0
  const step = priceStep(price)
  return Math.round(price / step) * step
}