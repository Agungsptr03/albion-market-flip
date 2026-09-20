import { API_HOSTS, CITIES, DEFAULT_REGION, type Region } from "@/lib/constants"

/**
 * Validasi query param tanpa dependency tambahan.
 * Versi lama memakai Number() langsung, sehingga `minProfit=abc` menghasilkan
 * NaN dan menyaring semua hasil secara diam-diam.
 */

export function num(
  raw: string | null,
  fallback: number,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
): number {
  if (raw == null || raw.trim() === "") return fallback
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

export function bool(raw: string | null, fallback = false): boolean {
  if (raw == null) return fallback
  return raw === "1" || raw.toLowerCase() === "true"
}

export function list(raw: string | null, fallback: string[]): string[] {
  if (!raw) return fallback
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  return parts.length ? parts : fallback
}

export function region(raw: string | null): Region {
  return raw && raw in API_HOSTS ? (raw as Region) : DEFAULT_REGION
}

export function cityList(raw: string | null): string[] {
  const valid = new Set<string>(CITIES)
  const parsed = list(raw, [...CITIES]).filter((c) => valid.has(c))
  return parsed.length ? parsed : [...CITIES]
}

/**
 * QUALITY: 1 Normal, 2 Good, 3 Outstanding, 4 Excellent, 5 Masterpiece.
 * Ini BUKAN enchant.
 */
export function qualityList(raw: string | null): number[] {
  const parsed = list(raw, ["1"])
    .map(Number)
    .filter((q) => Number.isInteger(q) && q >= 1 && q <= 5)
  return parsed.length ? parsed : [1]
}

/**
 * ENCHANT: 0 polos s/d 4, mengikuti notasi in-game.
 * Ini BUKAN quality.
 */
export function enchantList(raw: string | null): number[] {
  const parsed = list(raw, ["0"])
    .map(Number)
    .filter((e) => Number.isInteger(e) && e >= 0 && e <= 4)
  return parsed.length ? [...new Set(parsed)].sort((a, b) => a - b) : [0]
}

/** Batasi jumlah item agar satu scan tidak meledakkan kuota API. */
export function itemList(raw: string | null, fallback: string[], max = 400): string[] {
  const parsed = list(raw, fallback)
    .map((s) => s.toUpperCase())
    .filter((s) => /^[A-Z0-9_@]+$/.test(s))
  return (parsed.length ? parsed : fallback).slice(0, max)
}
