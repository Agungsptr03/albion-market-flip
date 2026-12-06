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

describe("arbitrage - topic 1: premium vs non-premium tax", () => {
  it("non-premium: instant profit = buyPrice 1000, dstBuy 1200 -> 104", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Lymhurst", sell_price_min: 1000 }),
      row({ item_id: "T4_BAG", city: "Bridgewatch", buy_price_max: 1200 }),
    ]
    const results = findOpportunities(rows, { premium: false })
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].instant_profit).toBe(104)
  })

  it("premium: instant profit = buyPrice 1000, dstBuy 1200 -> 152", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Lymhurst", sell_price_min: 1000 }),
      row({ item_id: "T4_BAG", city: "Bridgewatch", buy_price_max: 1200 }),
    ]
    const results = findOpportunities(rows, { premium: true })
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].instant_profit).toBe(152)
  })
})

describe("arbitrage - topic 2: instant vs order mode selection", () => {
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
    expect(opp.instant_profit).toBe(604)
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
    expect(opp.instant_profit).toBe(420)
    expect(opp.order_profit).toBe(395)
    expect(opp.best_mode).toBe("instant")
  })
})

describe("arbitrage - topic 3: Black Market constraints", () => {
  it("excludes Black Market as buy city", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Black Market", sell_price_min: 1000 }),
      row({ item_id: "T4_BAG", city: "Bridgewatch", buy_price_max: 2000 }),
    ]
    const results = findOpportunities(rows, { premium: false })
    expect(results.filter((o) => o.buy_city === "Black Market")).toHaveLength(0)
  })

  it("blocks plain and enchanted raw resources from selling to Black Market", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_ORE", city: "Lymhurst", sell_price_min: 100 }),
      row({ item_id: "T4_ORE", city: "Black Market", buy_price_max: 500 }),
      row({ item_id: "T4_ORE_LEVEL1@1", city: "Lymhurst", sell_price_min: 200 }),
      row({ item_id: "T4_ORE_LEVEL1@1", city: "Black Market", buy_price_max: 900 }),
    ]
    const results = findOpportunities(rows, { premium: false })
    expect(results.filter((o) => o.sell_city === "Black Market")).toHaveLength(0)
  })

  it("allows gear item T4_BAG to sell to Black Market", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T4_BAG", city: "Lymhurst", sell_price_min: 1000 }),
      row({ item_id: "T4_BAG", city: "Black Market", buy_price_max: 2000 }),
    ]
    const results = findOpportunities(rows, { premium: false })
    expect(results.filter((o) => o.sell_city === "Black Market").length).toBeGreaterThan(0)
  })
})

describe("arbitrage - topic 4: price suggestion invariants", () => {
  it("undercuts competing sell order without dropping below break-even", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T5_BAG", city: "Thetford", sell_price_min: 10_000, buy_price_max: 9_200 }),
      row({ item_id: "T5_BAG", city: "Caerleon", sell_price_min: 14_500, buy_price_max: 11_000 }),
    ]
    const [opp] = findOpportunities(rows, { premium: true, minProfit: 500 })
    expect(opp.suggested_sell_order_price).toBeLessThan(opp.competing_sell_price)
    expect(opp.suggested_sell_order_price).toBeGreaterThanOrEqual(opp.break_even_sell_price)
    expect(opp.suggested_buy_order_price).toBeGreaterThan(opp.competing_buy_price)
    expect(opp.suggested_buy_order_price).toBeLessThanOrEqual(opp.max_buy_price)
  })

  it("disables buy order suggestion (0) when competing buy exceeds max_buy_price", () => {
    const rows: MarketRow[] = [
      row({ item_id: "T5_BAG", city: "Thetford", sell_price_min: 10_000, buy_price_max: 12_800 }),
      row({ item_id: "T5_BAG", city: "Caerleon", sell_price_min: 13_500 }),
    ]
    const [opp] = findOpportunities(rows, { premium: true, minProfit: 500 })
    expect(opp.suggested_buy_order_price).toBe(0)
  })
})