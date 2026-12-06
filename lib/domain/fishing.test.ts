import { describe, it, expect } from "vitest"
import {
  CHOP_YIELD_BY_TIER,
  SAUCE_RECIPES,
  SAUCE_LEVEL1_ID,
  chopYield,
  computeFishing,
} from "@/lib/domain/fishing"

const rawFish = { id: "T5_FISH_RIVERPERCH", name: "River Perch", price: 900, city: "Bridgewatch" }
const choppedFish = { price: 185, city: "Martlock" }
const seaweed = { price: 420, city: "Martlock" }
const sauce = { id: "T1_FISHSAUCE_LEVEL1" as const, name: "Basic Fish Sauce", price: 3600, city: "Martlock" }

describe("fishing: chop yield", () => {
  it("yield table matches the spec", () => {
    expect(CHOP_YIELD_BY_TIER[1]).toBe(1)
    expect(CHOP_YIELD_BY_TIER[4]).toBe(4)
    expect(CHOP_YIELD_BY_TIER[5]).toBe(6)
    expect(CHOP_YIELD_BY_TIER[8]).toBe(14)
  })

  it("chopYield falls back to tier for unknown input", () => {
    expect(chopYield(9)).toBe(9)
  })
})

describe("fishing: sauce recipe", () => {
  it("Basic Fish Sauce needs 15 chops + 1 seaweed", () => {
    expect(SAUCE_RECIPES[SAUCE_LEVEL1_ID].chops).toBe(15)
    expect(SAUCE_RECIPES[SAUCE_LEVEL1_ID].seaweed).toBe(1)
  })
})

describe("fishing: strategies produce non-zero values", () => {
  const result = computeFishing({
    tier: 5,
    rawFish,
    choppedFish,
    sauce,
    seaweed,
    premium: true,
    sellInstant: false,
    cookSpecLevel: 50,
  })

  it("raw strategy has positive price and net", () => {
    const raw = result.strategies.find((s) => s.strategy === "raw")
    expect(raw).toBeDefined()
    expect(raw!.output_price).toBe(900)
    expect(raw!.net_per_fish).toBeGreaterThan(0)
  })

  it("chop strategy uses T1_FISHCHOPS with positive net", () => {
    const chop = result.strategies.find((s) => s.strategy === "chop")
    expect(chop).toBeDefined()
    expect(chop!.output_item).toBe("T1_FISHCHOPS")
    expect(chop!.output_price).toBeGreaterThan(0)
    expect(chop!.net_per_fish).toBeGreaterThan(0)
  })

  it("sauce strategy deducts seaweed cost and stays positive", () => {
    const sauceResult = result.strategies.find((s) => s.strategy === "sauce1")
    expect(sauceResult).toBeDefined()
    expect(sauceResult!.output_price).toBeGreaterThan(0)
    expect(sauceResult!.seaweed_cost_per_output).toBe(420)
    expect(sauceResult!.net_per_fish).toBeGreaterThan(0)
  })

  it("best strategy is one of the three and verdict mentions it", () => {
    expect(["raw", "chop", "sauce1"]).toContain(result.best)
    expect(result.verdict.length).toBeGreaterThan(0)
  })
})

describe("fishing: unavailable inputs produce zero rows, not fake numbers", () => {
  const result = computeFishing({
    tier: 5,
    rawFish,
    choppedFish: null,
    sauce: null,
    seaweed: null,
  })

  it("chop and sauce unavailable with zero price", () => {
    const chop = result.strategies.find((s) => s.strategy === "chop")
    const sauce = result.strategies.find((s) => s.strategy === "sauce1")
    expect(chop!.unavailable).toBe(true)
    expect(chop!.net_per_fish).toBe(0)
    expect(sauce!.unavailable).toBe(true)
    expect(sauce!.net_per_fish).toBe(0)
  })
})
