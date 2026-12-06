import { describe, it, expect } from "vitest"
import { analyzeTrends } from "@/lib/domain/momentum"
import type { HistoryRow } from "@/lib/albion/client"

function makeRow(prices: number[], volumes: number[]): HistoryRow {
  const points = prices.map((avg_price, i) => ({
    avg_price,
    item_count: volumes[i],
    timestamp: new Date(Date.now() - (prices.length - i) * 86_400_000).toISOString(),
  }))
  return { item_id: "T4_BAG", location: "Bridgewatch", quality: 1, data: points }
}

describe("momentum — topic 7: trend classification", () => {
  it("hype-kuat: price +20%, volume +30%", () => {
    // baseline (4 points): price=1000, volume=100
    // latest: price=1200 (+20%), volume=130 (+30%)
    const row = makeRow([1000, 1000, 1000, 1000, 1200], [100, 100, 100, 100, 130])
    const signals = analyzeTrends([row], { minAvgVolume: 5, minAbsChangePct: 8 })
    expect(signals.length).toBe(1)
    expect(signals[0].verdict).toBe("hype-kuat")
    expect(signals[0].hype_score).toBeGreaterThan(0)
    expect(signals[0].price_change_pct).toBeCloseTo(20, 1)
    expect(signals[0].volume_change_pct).toBeCloseTo(30, 1)
  })

  it("hype-tipis: price +10%, volume +10%", () => {
    // baseline: price=1000, volume=100; latest: price=1100 (+10%), volume=110 (+10%)
    const row = makeRow([1000, 1000, 1000, 1000, 1100], [100, 100, 100, 100, 110])
    const signals = analyzeTrends([row], { minAvgVolume: 5, minAbsChangePct: 8 })
    expect(signals.length).toBe(1)
    expect(signals[0].verdict).toBe("hype-tipis")
  })

  it("pump-tanpa-volume: price +20%, volume -20%", () => {
    // baseline: price=1000, volume=100; latest: price=1200 (+20%), volume=80 (-20%)
    const row = makeRow([1000, 1000, 1000, 1000, 1200], [100, 100, 100, 100, 80])
    const signals = analyzeTrends([row], { minAvgVolume: 5, minAbsChangePct: 8 })
    expect(signals.length).toBe(1)
    expect(signals[0].verdict).toBe("pump-tanpa-volume")
  })

  it("row with fewer than 4 points is skipped", () => {
    const row = makeRow([1000, 1200], [100, 130])
    const signals = analyzeTrends([row])
    expect(signals).toHaveLength(0)
  })

  it("regression: negative price change NEVER appears in hype list", () => {
    // -6.9% price change with +200% volume spike - verdict must be normal or anjlok, never hype
    const row = makeRow([1000, 1000, 1000, 1000, 931], [100, 100, 100, 100, 300])
    const signals = analyzeTrends([row], { minAvgVolume: 5, minAbsChangePct: 5 })
    // If a signal appears, it must NOT be hype-kuat or hype-tipis
    for (const s of signals) {
      expect(s.verdict).not.toBe("hype-kuat")
      expect(s.verdict).not.toBe("hype-tipis")
      expect(s.price_change_pct).toBeLessThan(0)
    }
    // Simulating the trending route hype filter: price_change_pct > 0 is required
    const hypeFiltered = signals.filter(
      (s) =>
        s.hype_score > 0 &&
        s.price_change_pct > 0 &&
        s.verdict !== "normal" &&
        s.verdict !== "anjlok",
    )
    expect(hypeFiltered).toHaveLength(0)
  })
})
