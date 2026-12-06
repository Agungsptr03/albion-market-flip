"use client"

import { useCallback, useEffect, useState } from "react"
import { CITIES, ENCHANT_LEVELS } from "@/lib/constants"
import { itemName } from "@/lib/items/catalog"
import { full, money, pct } from "@/lib/format"
import { usePreferences } from "../context/PreferencesContext"
import {
  CopyButton,
  Drawer,
  Empty,
  ErrorBanner,
  FallbackNotice,
  Field,
  ItemIcon,
  MetricStrip,
  PageHeader,
  Toggle,
} from "../components/ui"

type RefineRow = {
  tier: number
  line: string
  raw_item: string
  refined_item: string
  lower_item: string | null
  raw_price: number
  raw_city: string
  lower_price: number
  refined_price: number
  refined_city: string
  raw_needed: number
  lower_refined_needed: number
  gross_material_cost: number
  effective_material_cost: number
  usage_fee: number
  profit_per_craft: number
  margin_pct: number
  total_profit: number
  total_capital_needed: number
  profit_per_focus: number | null
  break_even_refined_price: number
  max_raw_price: number
  return_rate: number
  recommended_city: string
}

const ALL_LINES = ["metalbar", "planks", "leather", "cloth", "stoneblock"] as const

const LINE_TABS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "metalbar", label: "Metal Bar" },
  { key: "planks", label: "Planks" },
  { key: "leather", label: "Leather" },
  { key: "cloth", label: "Cloth" },
  { key: "stoneblock", label: "Stone" },
]

const TIER_PRESETS: Record<string, number[]> = {
  "4-8": [4, 5, 6, 7, 8],
  "2-8": [2, 3, 4, 5, 6, 7, 8],
  "4": [4],
  "5": [5],
  "6": [6],
  "7": [7],
  "8": [8],
}

export default function RefinePage() {
  const { region, demoMode } = usePreferences()

  const [lineKey, setLineKey] = useState<string>("all")
  const [tierKey, setTierKey] = useState<string>("4-8")
  const [enchant, setEnchant] = useState(0)
  const [qty, setQty] = useState(200)
  const [premium, setPremium] = useState(true)
  const [focus, setFocus] = useState(false)
  const [bonusCity, setBonusCity] = useState(true)
  const [instant, setInstant] = useState(false)
  const [onlyProfitable, setOnlyProfitable] = useState(true)
  const [filterOpen, setFilterOpen] = useState(false)

  const [customRrr, setCustomRrr] = useState("")
  const [stationFee, setStationFee] = useState(0)
  const [focusPerCraft, setFocusPerCraft] = useState(0)

  const [rows, setRows] = useState<RefineRow[]>([])
  const [fallbackReason, setFallbackReason] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const activeLines = lineKey === "all" ? [...ALL_LINES] : [lineKey]
      const activeTiers = TIER_PRESETS[tierKey] ?? [4, 5, 6, 7, 8]

      const qs = new URLSearchParams({
        region,
        demo: demoMode ? "1" : "0",
        cities: CITIES.join(","),
        lines: activeLines.join(","),
        tiers: activeTiers.join(","),
        premium: premium ? "1" : "0",
        focus: focus ? "1" : "0",
        bonusCity: bonusCity ? "1" : "0",
        stationFee: String(stationFee),
        qty: String(qty),
        instant: instant ? "1" : "0",
        focusPerCraft: String(focusPerCraft),
        enchant: String(enchant),
      })
      if (customRrr.trim()) qs.set("rrr", customRrr.trim())

      const res = await fetch(`/api/refine?${qs}`, { cache: "no-store" })
      const json = await res.json()
      if (!json.ok) throw new Error(json.error ?? "Gagal menghitung refining")
      setRows(json.results as RefineRow[])
      setFallbackReason((json.fallback_reason as string | null) ?? null)
      setUpdatedAt(json.updated_at as string)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan")
    } finally {
      setLoading(false)
    }
  }, [
    region,
    demoMode,
    lineKey,
    tierKey,
    premium,
    focus,
    bonusCity,
    stationFee,
    qty,
    instant,
    focusPerCraft,
    customRrr,
    enchant,
  ])

  useEffect(() => {
    void load()
  }, [load])

  const visible = onlyProfitable ? rows.filter((r) => r.profit_per_craft > 0) : rows
  const best = visible[0]

  return (
    <main className="mx-auto max-w-[1320px] px-4 pt-7 pb-10">
      <PageHeader
        title="Kalkulator Refining"
        subtitle="Bahan mentah termurah lintas kota dibandingkan harga olahan setelah Resource Return Rate dan pajak."
        updatedAt={updatedAt}
        loading={loading}
        onRefresh={() => void load()}
        actionLabel="Hitung ulang"
      />

      <FallbackNotice reason={fallbackReason} />
      {error ? <ErrorBanner message={error} /> : null}

      <MetricStrip
        items={[
          {
            label: "Resep positif",
            value: String(visible.length),
            sub: `dari ${rows.length} kombinasi`,
          },
          {
            label: "Margin terbaik",
            value: best ? itemName(best.refined_item) : "-",
            sub: best ? `+${full(best.profit_per_craft)}/craft (${pct(best.margin_pct)})` : "belum ada",
            mono: false,
          },
          {
            label: `Estimasi (${full(qty)}x craft)`,
            value: best ? money(best.total_profit) : "-",
            sub: best ? `modal bahan ${money(best.total_capital_needed)}` : "setelah RRR",
            tone: best ? "positive" : "default",
          },
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented overflow-x-auto">
            {LINE_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setLineKey(t.key)}
                className={`segmented-item whitespace-nowrap${
                  lineKey === t.key ? " active" : ""
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Pilih rentang tier"
            value={tierKey}
            onChange={(e) => setTierKey(e.target.value)}
            className="select-clean"
          >
            <option value="4-8">Tier T4 - T8</option>
            <option value="2-8">Semua T2 - T8</option>
            <option value="4">Hanya T4</option>
            <option value="5">Hanya T5</option>
            <option value="6">Hanya T6</option>
            <option value="7">Hanya T7</option>
            <option value="8">Hanya T8</option>
          </select>

          <select
            aria-label="Pilih tingkat enchantment"
            value={enchant}
            onChange={(e) => setEnchant(Number(e.target.value))}
            className="select-clean"
          >
            {ENCHANT_LEVELS.map((e) => (
              <option key={e.value} value={e.value}>
                Enchant {e.short}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setBonusCity((v) => !v)}
            className={`btn-ghost ${bonusCity ? "border-white/25 bg-[#14171F]" : "text-[#8F96A3]"}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                bonusCity ? "bg-[#34D399]" : "bg-[#5E6573]"
              }`}
            />
            <span>Kota Bonus</span>
          </button>

          <button
            type="button"
            onClick={() => setFocus((v) => !v)}
            className={`btn-ghost ${focus ? "border-white/25 bg-[#14171F]" : "text-[#8F96A3]"}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                focus ? "bg-[#34D399]" : "bg-[#5E6573]"
              }`}
            />
            <span>Focus</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            className="btn-ghost"
          >
            Parameter
          </button>
        </div>
      </div>

      {visible.length === 0 && !loading ? (
        <Empty text="Tidak ada resep positif pada parameter ini. Aktifkan Kota Bonus, Focus, atau ubah Parameter." />
      ) : (
        <>
          <div className="surface-panel hidden overflow-x-auto md:block">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="th">Hasil Olahan</th>
                  <th className="th">Resep Bahan</th>
                  <th className="th text-right">Beli Bahan</th>
                  <th className="th text-right">Harga Jual</th>
                  <th className="th text-right">Profit / Craft</th>
                  <th className="th text-right">Total ({full(qty)}x)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {visible.map((r, i) => {
                  const outName = itemName(r.refined_item)
                  return (
                    <tr
                      key={`${r.refined_item}-${i}`}
                      className="group transition hover:bg-white/[0.025]"
                    >
                      <td className="td">
                        <div className="flex items-center gap-3">
                          <ItemIcon id={r.refined_item} size={28} />
                          <div>
                            <div className="flex items-center gap-1.5 font-medium text-[#EDEDEF]">
                              <span>{outName}</span>
                              <CopyButton text={outName} />
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#5E6573]">
                              Bonus {r.recommended_city} · RRR {(r.return_rate * 100).toFixed(1)}%
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="td text-xs text-[#8F96A3]">
                        <div>
                          {r.raw_needed}x {itemName(r.raw_item)}
                        </div>
                        {r.lower_refined_needed > 0 && r.lower_item ? (
                          <div className="mt-0.5 text-[11px] text-[#5E6573]">
                            + 1x {itemName(r.lower_item)}
                          </div>
                        ) : null}
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div className="text-[#EDEDEF]">{full(r.effective_material_cost)}</div>
                        <div className="mt-0.5 font-sans text-[11px] text-[#5E6573]">
                          raw {full(r.raw_price)} · {r.raw_city}
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div className="text-[#EDEDEF]">{full(r.refined_price)}</div>
                        <div className="mt-0.5 font-sans text-[11px] text-[#5E6573]">
                          {r.refined_city}
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div
                          className={`font-medium ${
                            r.profit_per_craft >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                          }`}
                        >
                          {r.profit_per_craft >= 0 ? "+" : ""}
                          {full(r.profit_per_craft)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5E6573]">
                          {pct(r.margin_pct)}
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div className="font-semibold text-[#EDEDEF]">
                          {money(r.total_profit)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5E6573]">
                          batas raw {full(r.max_raw_price)}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="grid gap-2.5 md:hidden">
            {visible.map((r, i) => {
              const outName = itemName(r.refined_item)
              return (
                <div key={`${r.refined_item}-${i}`} className="surface-panel p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ItemIcon id={r.refined_item} size={32} />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#EDEDEF]">
                          {outName}
                        </div>
                        <div className="text-xs text-[#8F96A3]">
                          Bonus {r.recommended_city}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`shrink-0 text-right font-mono text-sm font-semibold tabular-nums ${
                        r.profit_per_craft >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                      }`}
                    >
                      {r.profit_per_craft >= 0 ? "+" : ""}
                      {full(r.profit_per_craft)}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 border-t border-white/[0.06] pt-2.5 text-xs">
                    <div>
                      <div className="text-[11px] text-[#5E6573]">Biaya efektif</div>
                      <div className="font-mono tabular-nums text-[#EDEDEF]">
                        {full(r.effective_material_cost)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5E6573]">Jual</div>
                      <div className="font-mono tabular-nums text-[#EDEDEF]">
                        {full(r.refined_price)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-[#5E6573]">Total</div>
                      <div className="font-mono font-medium tabular-nums text-[#EDEDEF]">
                        {money(r.total_profit)}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      <p className="mt-3 text-[11px] text-[#5E6573]">
        Angka batas raw adalah harga beli maksimum bahan mentah agar produksi impas. Black Market dan order lebih dari 24 jam dikecualikan otomatis.
      </p>

      <Drawer open={filterOpen} onClose={() => setFilterOpen(false)} title="Parameter Refining">
        <div className="space-y-1">
          <Field label={`Target produksi: ${full(qty)} craft`}>
            <input
              type="range"
              min={10}
              max={5000}
              step={10}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field label={`Station fee: ${stationFee} / 100 nutrition`}>
            <input
              type="range"
              min={0}
              max={1000}
              step={10}
              value={stationFee}
              onChange={(e) => setStationFee(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field label={`Focus per craft: ${focusPerCraft}`}>
            <input
              type="range"
              min={0}
              max={500}
              step={5}
              value={focusPerCraft}
              onChange={(e) => setFocusPerCraft(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field
            label="Return rate manual (opsional)"
            hint="Kosongkan untuk memakai preset otomatis"
          >
            <input
              value={customRrr}
              onChange={(e) => setCustomRrr(e.target.value)}
              placeholder="contoh: 0.367"
              className="input"
            />
          </Field>

          <Toggle label="Akun Premium (pajak 4%)" checked={premium} onChange={setPremium} />
          <Toggle label="Jual instan ke Buy Order" checked={instant} onChange={setInstant} />
          <Toggle
            label="Hanya tampilkan resep positif"
            checked={onlyProfitable}
            onChange={setOnlyProfitable}
          />
        </div>
      </Drawer>
    </main>
  )
}