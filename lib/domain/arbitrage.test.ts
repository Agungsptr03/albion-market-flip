import { describe, it, expect } from "vitest"
import { findOpportunities } from "@/lib/domain/arbitrage"
import type { MarketRow } from "@/lib/albion/client"

const FRESH = new Date(Date.now() - 60_000).toISOString()

function row(overrides: Partial<MarketRow> & { item_id: string; city: string }): MarketRow {
  return {
    quality: 1,
    sell_price_min: 0,
    sell_price_min_date: FRESH,
    buy_price_max: 0,
    buy_price_max_date: FRESH,
    ...overrides,
  }
}

describe("arbitrage — topic 1: premium vs non-premium tax", () => {
  it("non-premium: instant profit = buyPrice 1000, dstBuy 1200 → 104", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Lymhurst", sell_price_min: 1000 }),
      row({ item_id: "T4_BAG", city: "Bridgewatch", buy_price_max: 1200 }),
    ]
    const results = findOpportunities(rows, { premium: false })
    expect(results.length).toBeGreaterThan(0)
    const opp = results[0]
    expect(opp.instant_profit).toBe(104)
  })

  it("premium: instant profit = buyPrice 1000, dstBuy 1200 → 152", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Lymhurst", sell_price_min: 1000 }),
      row({ item_id: "T4_BAG", city: "Bridgewatch", buy_price_max: 1200 }),
    ]
    const results = findOpportunities(rows, { premium: true })
    expect(results.length).toBeGreaterThan(0)
    const opp = results[0]
    expect(opp.instant_profit).toBe(152)
  })
})

describe("arbitrage — topic 2: instant vs order mode selection", () => {
  it("order wins: dstBuy 1200, dstSell 1300, buyPrice 500, non-premium", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Lymhurst", sell_price_min: 500 }),
      row({
        item_id: "T4_BAG",
        city: "Bridgewatch",
        buy_price_max: 1200,
        sell_price_min: 1300,
      }),
    ]
    const results = findOpportunities(rows, { premium: false })
    expect(results.length).toBeGreaterThan(0)
    const opp = results[0]
    // instant = 1200*0.92 - 500 = 604
    expect(opp.instant_profit).toBe(604)
    // order = 1300*0.895 - 500 = 663.5 → rounded 664
    expect(opp.order_profit).toBe(664)
    expect(opp.best_mode).toBe("order")
  })

  it("instant wins: dstBuy 1000, dstSell 1000, buyPrice 500, non-premium", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Lymhurst", sell_price_min: 500 }),
      row({
        item_id: "T4_BAG",
        city: "Bridgewatch",
        buy_price_max: 1000,
        sell_price_min: 1000,
      }),
    ]
    const results = findOpportunities(rows, { premium: false })
    expect(results.length).toBeGreaterThan(0)
    const opp = results[0]
    // instant = 1000*0.92 - 500 = 420
    expect(opp.instant_profit).toBe(420)
    // order = 1000*0.895 - 500 = 395
    expect(opp.order_profit).toBe(395)
    expect(opp.best_mode).toBe("instant")
  })
})

describe("arbitrage — topic 3: Black Market cannot be a buy city", () => {
  it("row with city=Black Market as source is excluded", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Black Market", sell_price_min: 1000 }),
      row({ item_id: "T4_BAG", city: "Bridgewatch", buy_price_max: 2000 }),
    ]
    const results = findOpportunities(rows, { premium: false })
    const buyFromBlackMarket = results.filter((o) => o.buy_city === "Black Market")
    expect(buyFromBlackMarket).toHaveLength(0)
  })
})

describe("arbitrage — topic 4: Black Market as sell city — eligibility filter", () => {
  it("raw resource T4_ORE is blocked from selling to Black Market", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_ORE", city: "Lymhurst", sell_price_min: 100 }),
      row({ item_id: "T4_ORE", city: "Black Market", buy_price_max: 500 }),
    ]
    const results = findOpportunities(rows, { premium: false })
    const toBlackMarket = results.filter((o) => o.sell_city === "Black Market")
    expect(toBlackMarket).toHaveLength(0)
  })

  it("gear item T4_BAG is eligible to sell to Black Market", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Lymhurst", sell_price_min: 1000 }),
      row({ item_id: "T4_BAG", city: "Black Market", buy_price_max: 2000 }),
    ]
    const results = findOpportunities(rows, { premium: false })
    const toBlackMarket = results.filter((o) => o.sell_city === "Black Market")
    expect(toBlackMarket.length).toBeGreaterThan(0)
  })
})
