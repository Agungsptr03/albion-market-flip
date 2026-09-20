import type { HistoryRow } from "@/lib/albion/client"

/**
 * Deteksi item "booming/hype": harga dan/atau volume yang menyimpang jauh
 * dari kebiasaannya beberapa hari terakhir.
 */

export type TrendSignal = {
  item: string
  city: string
  quality: number
  latest_price: number
  avg_price: number
  /** perubahan harga vs rata-rata periode (persen) */
  price_change_pct: number
  /** perubahan volume vs rata-rata periode (persen) */
  volume_change_pct: number
  latest_volume: number
  avg_volume: number
  /** seberapa abnormal harga saat ini dalam satuan standar deviasi */
  z_score: number
  /** skor gabungan harga + volume, makin tinggi makin "hype" */
  hype_score: number
  verdict:
    | "hype-kuat"
    | "hype-tipis"
    | "pump-tanpa-volume"
    | "anjlok"
    | "normal"
}

function mean(values: number[]): number {
  if (!values.length) return 0
  return values.reduce((a, b) => a + b, 0) / values.length
}

function stdev(values: number[]): number {
  if (values.length < 2) return 0
  const m = mean(values)
  const variance =
    values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1)
  return Math.sqrt(variance)
}

export function analyzeTrends(
  rows: HistoryRow[],
  opts: { minAvgVolume?: number; minAbsChangePct?: number } = {},
): TrendSignal[] {
  const { minAvgVolume = 5, minAbsChangePct = 8 } = opts
  const signals: TrendSignal[] = []

  for (const row of rows) {
    const points = (row.data ?? []).filter((p) => (p.avg_price ?? 0) > 0)
    if (points.length < 4) continue

    const sorted = [...points].sort(
      (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp),
    )
    const latest = sorted[sorted.length - 1]
    const baseline = sorted.slice(0, -1)

    const prices = baseline.map((p) => p.avg_price)
    const volumes = baseline.map((p) => p.item_count ?? 0)

    const avgPrice = mean(prices)
    const avgVolume = mean(volumes)
    if (avgPrice <= 0 || avgVolume < minAvgVolume) continue

    const sd = stdev(prices)
    const priceChangePct = ((latest.avg_price - avgPrice) / avgPrice) * 100
    const volumeChangePct = avgVolume
      ? (((latest.item_count ?? 0) - avgVolume) / avgVolume) * 100
      : 0
    const zScore = sd > 0 ? (latest.avg_price - avgPrice) / sd : 0

    if (Math.abs(priceChangePct) < minAbsChangePct && Math.abs(zScore) < 2) continue

    // Harga naik + volume naik = permintaan nyata.
    // Harga naik + volume turun = order tipis / manipulasi, jangan dikejar.
    let verdict: TrendSignal["verdict"] = "normal"
    if (priceChangePct > 15 && volumeChangePct > 20) verdict = "hype-kuat"
    else if (priceChangePct > 8 && volumeChangePct > 0) verdict = "hype-tipis"
    else if (priceChangePct > 15 && volumeChangePct <= 0) verdict = "pump-tanpa-volume"
    else if (priceChangePct < -15) verdict = "anjlok"

    const volumeConfidence = Math.min(1, avgVolume / 50)
    const hypeScore =
      (priceChangePct * 0.6 + volumeChangePct * 0.4) *
      volumeConfidence *
      (verdict === "pump-tanpa-volume" ? 0.35 : 1)

    signals.push({
      item: row.item_id,
      city: row.location,
      quality: row.quality ?? 1,
      latest_price: Math.round(latest.avg_price),
      avg_price: Math.round(avgPrice),
      price_change_pct: Number(priceChangePct.toFixed(2)),
      volume_change_pct: Number(volumeChangePct.toFixed(2)),
      latest_volume: latest.item_count ?? 0,
      avg_volume: Math.round(avgVolume),
      z_score: Number(zScore.toFixed(2)),
      hype_score: Number(hypeScore.toFixed(2)),
      verdict,
    })
  }

  signals.sort((a, b) => b.hype_score - a.hype_score)
  return signals
}

/** Item yang harganya jatuh tajam = kandidat borong murah. */
export function findDips(signals: TrendSignal[], limit = 20): TrendSignal[] {
  return [...signals]
    .filter((s) => s.price_change_pct < -10 && s.avg_volume >= 20)
    .sort((a, b) => a.price_change_pct - b.price_change_pct)
    .slice(0, limit)
}
