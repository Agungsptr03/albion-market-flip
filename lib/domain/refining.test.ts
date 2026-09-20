import { describe, it, expect } from "vitest"
import { computeRefine } from "@/lib/domain/refining"

describe("refining — topic 5: basic arithmetic", () => {
  it("T3 metalbar: no lower refined, non-premium, sell order", () => {
    const result = computeRefine({
      tier: 3,
      line: "metalbar",
      rawPrice: 200,
      lowerRefinedPrice: 0,
      refinedSellPrice: 500,
      returnRate: 0.152,
      premium: false,
      sellInstant: false,
    })
    // rawQty = 1, lowerQty = 0 (tier <= 3)
    // grossMaterialCost = 200*1 + 0*0 = 200
    expect(result.raw_needed).toBe(1)
    expect(result.lower_refined_needed).toBe(0)
    expect(result.gross_material_cost).toBe(200)
    // effectiveMaterialCost = 200 * (1 - 0.152) = 169.6 → rounded 170
    expect(result.effective_material_cost).toBe(170)
    // taxTotal = 0.08 + 0.025 = 0.105, sellNet = 500 * 0.895 = 447.5 → rounded 448
    expect(result.sell_net).toBe(448)
    // profitPerCraft = 447.5 - 169.6 = 277.9 → rounded 278
    expect(result.profit_per_craft).toBe(278)
  })

  it("T4 planks: needs lower refined, premium, sell instant", () => {
    const result = computeRefine({
      tier: 4,
      line: "planks",
      rawPrice: 300,
      lowerRefinedPrice: 400,
      refinedSellPrice: 1500,
      returnRate: 0.367,
      premium: true,
      sellInstant: true,
    })
    // rawQty = 2, lowerQty = 1 (tier >= 4)
    expect(result.raw_needed).toBe(2)
    expect(result.lower_refined_needed).toBe(1)
    // grossMaterialCost = 300*2 + 400*1 = 1000
    expect(result.gross_material_cost).toBe(1000)
    // effectiveMaterialCost = 1000 * (1 - 0.367) = 633 → rounded 633
    expect(result.effective_material_cost).toBe(633)
    // taxTotal = 0.04 (instant, premium), sellNet = 1500 * 0.96 = 1440
    expect(result.sell_net).toBe(1440)
    // profitPerCraft = 1440 - 633 = 807
    expect(result.profit_per_craft).toBe(807)
  })
})
