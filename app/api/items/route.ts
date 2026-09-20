import { NextResponse } from "next/server"
import { PRESETS, searchCatalog, type ItemCategory } from "@/lib/items/catalog"
import { enchantOf } from "@/lib/constants"
import * as v from "@/lib/validate"

export const dynamic = "force-dynamic"

const CATEGORIES: ItemCategory[] = [
  "raw",
  "refined",
  "bag",
  "cape",
  "weapon",
  "armor",
  "food",
  "other",
]

/** GET /api/items?q=bar&category=refined&tier=5 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)

  const q = searchParams.get("q") ?? ""
  const rawCategory = searchParams.get("category")
  const category = CATEGORIES.includes(rawCategory as ItemCategory)
    ? (rawCategory as ItemCategory)
    : undefined
  const tier = searchParams.get("tier")
    ? v.num(searchParams.get("tier"), 0, 1, 8)
    : undefined
  const limit = v.num(searchParams.get("limit"), 60, 1, 500)

  // Filter ENCHANT (0-4). Kosong = semua tingkat.
  const enchantParam = searchParams.get("enchants")
  const enchants = enchantParam
    ? enchantParam
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 4)
    : null

  const preset = searchParams.get("preset")
  if (preset && PRESETS[preset]) {
    const all = PRESETS[preset].items()
    const items = enchants && enchants.length
      ? all.filter((id) => enchants.includes(enchantOf(id)))
      : all
    return NextResponse.json({
      ok: true,
      preset,
      label: PRESETS[preset].label,
      count: items.length,
      items,
    })
  }

  const results = searchCatalog(q, { category, tier: tier || undefined, limit })

  return NextResponse.json({
    ok: true,
    count: results.length,
    categories: CATEGORIES,
    presets: Object.entries(PRESETS).map(([key, p]) => ({
      key,
      label: p.label,
      description: p.description,
      count: p.items().length,
    })),
    results,
  })
}
