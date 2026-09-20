/**
 * Katalog item.
 *
 * Secara default katalog dibangkitkan secara programatik (resource, refined,
 * bag, cape, dan gear umum T2-T8 dengan enchant 0-4). Ini sudah cukup untuk
 * flipping harian tanpa perlu file eksternal.
 *
 * Untuk nama resmi ("Adept's Bag", dst.), jalankan: npm run items:sync
 * Script itu mengunduh items.json dari ao-bin-dumps dan menulis
 * lib/items/names.generated.json. Kalau file itu ada, nama resmi dipakai.
 */

import { itemIconUrl } from "@/lib/constants"

export type ItemCategory =
  | "raw"
  | "refined"
  | "bag"
  | "cape"
  | "weapon"
  | "armor"
  | "food"
  | "other"

export type CatalogItem = {
  id: string
  name: string
  category: ItemCategory
  tier: number
  enchant: number
  icon: string
}

const TIER_NAME: Record<number, string> = {
  1: "Beginner",
  2: "Novice",
  3: "Journeyman",
  4: "Adept",
  5: "Expert",
  6: "Master",
  7: "Grandmaster",
  8: "Elder",
}

const RAW: Array<[string, string]> = [
  ["ORE", "Ore"],
  ["WOOD", "Logs"],
  ["HIDE", "Hide"],
  ["FIBER", "Fiber"],
  ["ROCK", "Stone"],
]

const REFINED: Array<[string, string]> = [
  ["METALBAR", "Metal Bar"],
  ["PLANKS", "Planks"],
  ["LEATHER", "Leather"],
  ["CLOTH", "Cloth"],
  ["STONEBLOCK", "Stone Block"],
]

const ARMOR: Array<[string, string]> = [
  ["HEAD_CLOTH_SET1", "Scholar Cowl"],
  ["ARMOR_CLOTH_SET1", "Scholar Robe"],
  ["SHOES_CLOTH_SET1", "Scholar Sandals"],
  ["HEAD_LEATHER_SET1", "Mercenary Hood"],
  ["ARMOR_LEATHER_SET1", "Mercenary Jacket"],
  ["SHOES_LEATHER_SET1", "Mercenary Shoes"],
  ["HEAD_PLATE_SET1", "Soldier Helmet"],
  ["ARMOR_PLATE_SET1", "Soldier Armor"],
  ["SHOES_PLATE_SET1", "Soldier Boots"],
]

const WEAPON: Array<[string, string]> = [
  ["MAIN_SWORD", "Broadsword"],
  ["2H_CLAYMORE", "Claymore"],
  ["MAIN_AXE", "Battleaxe"],
  ["2H_AXE", "Greataxe"],
  ["MAIN_MACE", "Mace"],
  ["2H_HAMMER", "Great Hammer"],
  ["MAIN_SPEAR", "Spear"],
  ["2H_BOW", "Bow"],
  ["2H_CROSSBOW", "Crossbow"],
  ["MAIN_FIRESTAFF", "Fire Staff"],
  ["MAIN_FROSTSTAFF", "Frost Staff"],
  ["MAIN_ARCANESTAFF", "Arcane Staff"],
  ["MAIN_HOLYSTAFF", "Holy Staff"],
  ["MAIN_NATURESTAFF", "Nature Staff"],
  ["MAIN_CURSEDSTAFF", "Cursed Staff"],
  ["MAIN_DAGGER", "Dagger"],
  ["2H_QUARTERSTAFF", "Quarterstaff"],
]

const FOOD: Array<[string, string]> = [
  ["MEAL_SOUP", "Soup"],
  ["MEAL_SALAD", "Salad"],
  ["MEAL_PIE", "Pie"],
  ["MEAL_OMELETTE", "Omelette"],
  ["MEAL_STEW", "Stew"],
  ["MEAL_SANDWICH", "Sandwich"],
]

/** Nama resmi dari ao-bin-dumps, kalau sudah di-sync. */
let officialNames: Record<string, string> = {}
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  officialNames = require("./names.generated.json") as Record<string, string>
} catch {
  officialNames = {}
}

function build(
  base: string,
  label: string,
  category: ItemCategory,
  tier: number,
  enchant: number,
): CatalogItem {
  const id = enchant > 0 ? `T${tier}_${base}@${enchant}` : `T${tier}_${base}`
  const tierName = TIER_NAME[tier] ?? `T${tier}`
  const suffix = enchant > 0 ? `.${enchant}` : ""
  return {
    id,
    name: officialNames[id] ?? `${tierName}'s ${label}${suffix}`,
    category,
    tier,
    enchant,
    icon: itemIconUrl(id),
  }
}

function buildAll(): CatalogItem[] {
  const items: CatalogItem[] = []
  const tiers = [2, 3, 4, 5, 6, 7, 8]
  const enchants = [0, 1, 2, 3, 4]

  for (const tier of tiers) {
    for (const enchant of enchants) {
      if (enchant > 0 && tier < 4) continue

      for (const [base, label] of RAW) items.push(build(base, label, "raw", tier, enchant))
      for (const [base, label] of REFINED) items.push(build(base, label, "refined", tier, enchant))
      for (const [base, label] of ARMOR) items.push(build(base, label, "armor", tier, enchant))
      for (const [base, label] of WEAPON) items.push(build(base, label, "weapon", tier, enchant))

      if (enchant === 0 || tier >= 4) {
        items.push(build("BAG", "Bag", "bag", tier, enchant))
        items.push(build("CAPE", "Cape", "cape", tier, enchant))
      }
    }

    if (tier >= 3) {
      for (const [base, label] of FOOD) items.push(build(base, label, "food", tier, 0))
    }
  }

  return items
}

let cachedCatalog: CatalogItem[] | null = null
let cachedIndex: Map<string, CatalogItem> | null = null

export function catalog(): CatalogItem[] {
  if (!cachedCatalog) cachedCatalog = buildAll()
  return cachedCatalog
}

export function itemIndex(): Map<string, CatalogItem> {
  if (!cachedIndex) cachedIndex = new Map(catalog().map((i) => [i.id, i]))
  return cachedIndex
}

/** Nama tampil untuk sebuah item id; fallback ke id mentah yang dirapikan. */
export function itemName(id: string): string {
  const found = itemIndex().get(id)
  if (found) return found.name
  if (officialNames[id]) return officialNames[id]

  const match = /^T(\d)_(.+?)(?:@(\d))?$/.exec(id)
  if (!match) return id
  const tier = Number(match[1])
  const pretty = match[2].replace(/_/g, " ").toLowerCase()
  const suffix = match[3] ? `.${match[3]}` : ""
  return `${TIER_NAME[tier] ?? `T${tier}`}'s ${pretty}${suffix}`
}

export function searchCatalog(
  query: string,
  opts: { category?: ItemCategory; tier?: number; limit?: number } = {},
): CatalogItem[] {
  const { category, tier, limit = 60 } = opts
  const q = query.trim().toLowerCase()

  return catalog()
    .filter((item) => {
      if (category && item.category !== category) return false
      if (tier && item.tier !== tier) return false
      if (!q) return true
      return item.id.toLowerCase().includes(q) || item.name.toLowerCase().includes(q)
    })
    .slice(0, limit)
}

function idsOf(
  categories: ItemCategory[],
  tiers: number[],
  enchants: number[],
): string[] {
  return catalog()
    .filter(
      (i) =>
        categories.includes(i.category) &&
        tiers.includes(i.tier) &&
        enchants.includes(i.enchant),
    )
    .map((i) => i.id)
}

/** Preset strategi siap pakai untuk tombol cepat di UI. */
export const PRESETS: Record<
  string,
  { label: string; description: string; items: () => string[] }
> = {
  resource: {
    label: "Resource flipper",
    description: "Raw + refined T4-T6. Paling likuid, modal ramah.",
    items: () => idsOf(["raw", "refined"], [4, 5, 6], [0]),
  },
  refined_high: {
    label: "Refined T7-T8",
    description: "Margin per unit besar, butuh modal tebal.",
    items: () => idsOf(["refined"], [7, 8], [0]),
  },
  enchanted: {
    label: "Resource enchant",
    description: "Raw & refined .1-.2, sering timpang antar kota.",
    items: () => idsOf(["raw", "refined"], [4, 5, 6], [1, 2]),
  },
  gear_bm: {
    label: "Black Market gear",
    description: "Senjata & armor T4-T6 untuk dijual ke Black Market.",
    items: () => idsOf(["weapon", "armor"], [4, 5, 6], [0, 1]),
  },
  bag_cape: {
    label: "Bag & cape",
    description: "Item kecil dan ringan, cocok untuk modal tipis.",
    items: () => idsOf(["bag", "cape"], [4, 5, 6, 7], [0]),
  },
}
