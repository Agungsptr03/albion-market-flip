import { describe, it, expect } from "vitest"
import { num, qualityList, enchantList } from "@/lib/validate"

describe("validate — topic 6: numeric input validation", () => {
  it("null input returns fallback", () => {
    expect(num(null, 10)).toBe(10)
  })

  it("empty string returns fallback", () => {
    expect(num("", 10)).toBe(10)
  })

  it("non-numeric string returns fallback", () => {
    expect(num("abc", 10)).toBe(10)
  })

  it("NaN string returns fallback", () => {
    expect(num("NaN", 10)).toBe(10)
  })

  it("value above max is clamped to max", () => {
    expect(num("5", 10, 0, 3)).toBe(3)
  })

  it("value below min is clamped to min", () => {
    expect(num("-5", 10, 0, 3)).toBe(0)
  })

  it("valid numeric string within range is returned as-is", () => {
    expect(num("2", 10, 0, 3)).toBe(2)
  })
})

describe("validate — topic 6: quality list validation", () => {
  it("null returns default [1]", () => {
    expect(qualityList(null)).toEqual([1])
  })

  it("quality 0 is out of range, returns [1]", () => {
    expect(qualityList("0")).toEqual([1])
  })

  it("quality 6 is out of range, returns [1]", () => {
    expect(qualityList("6")).toEqual([1])
  })

  it("valid quality values pass through", () => {
    expect(qualityList("2,4")).toEqual([2, 4])
  })

  it("mixed valid/invalid: only valid pass", () => {
    expect(qualityList("0,3,6")).toEqual([3])
  })
})

describe("validate — topic 6: enchantment list validation", () => {
  it("null returns default [0]", () => {
    expect(enchantList(null)).toEqual([0])
  })

  it("enchant 5 is out of range, returns [0]", () => {
    expect(enchantList("5")).toEqual([0])
  })

  it("valid enchant values pass through", () => {
    expect(enchantList("1,3")).toEqual([1, 3])
  })

  it("enchant 0 is valid (unenchanted)", () => {
    expect(enchantList("0")).toEqual([0])
  })

  it("enchant 4 is valid (max)", () => {
    expect(enchantList("4")).toEqual([4])
  })

  it("duplicates are deduplicated", () => {
    expect(enchantList("2,2,3")).toEqual([2, 3])
  })
})
