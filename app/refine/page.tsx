"use client"

import { useCallback, useEffect, useState } from "react"
import { CITIES, ENCHANT_LEVELS } from "@/lib/constants"
import { itemName } from "@/lib/items/catalog"
import { full, money, pct, timeAgo } from "@/lib/format"
import { Empty, ErrorBanner, Field, ItemIcon, SummaryCard, Toggle } from "../components/ui"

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

const LINE_LABEL: Record<string, string> = {
  metalbar: "Metal Bar (Thetford)",
  planks: "Planks (Fort Sterling)",
  leather: "Leather (Martlock)",
  cloth: "Cloth (Lymhurst)",
  stoneblock: "Stone Block (Bridgewatch)",
}

export default function RefinePage() {
  const [lines, setLines] = useState<string[]>(["metalbar", "planks", "leather", "cloth"])
  const [tiers, setTiers] = useState<number[]>([4, 5, 6, 7, 8])
  const [premium, setPremium] = useState(true)
  const [focus, setFocus] = useState(false)
  const [bonusCity, setBonusCity] = useState(true)
  const [customRrr, setCustomRrr] = useState("")
  const [stationFee, setStationFee] = useState(0)
  const [qty, setQty] = useState(100)
  const [instant, setInstant] = useState(false)
  const [focusPerCraft, setFocusPerCraft] = useState(0)
  const [onlyProfitable, setOnlyProfitable] = useState(true)
  // ENCHANT 0-4 (in-game). Refining enchant memakai raw enchant setingkat.
  const [enchant, setEnchant] = useState(0)

  const [rows, setRows] = useState<RefineRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [note, setNote] = useState<string>("")

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const qs = new URLSearchParams({
        region: "east",
        cities: CITIES.join(","),
        lines: lines.join(","),
        tiers: tiers.join(","),
        premium: premium ? "1" : "0",
        focus: focus ? "1" : "0",
        bonusCity: bonusCity ? "1" : "0",
        stationFee: String(stationFee),
        qty: String(qty),
        instant: instant ? "1" : "0",
        focusPerCraft: String(focusPerCraft),
        enchant: String(enchant),
      })
      if (customRrr) qs.set("rrr", customRrr)

      const res = await fetch(`/api/refine?${qs}`, { cache: "no-store" })
      const json = await res.json()
      if (!json.ok) throw new Error(json.error ?? "Gagal menghitung")
      setRows(json.results as RefineRow[])
      setUpdatedAt(json.updated_at as string)
      setNote(json.assumptions?.note ?? "")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan")
    } finally {
      setLoading(false)
    }
  }, [lines, tiers, premium, focus, bonusCity, stationFee, qty, instant, focusPerCraft, customRrr, enchant])

  useEffect(() => {
    void load()
  }, [load])

  const toggleLine = (line: string) =>
    setLines((prev) => (prev.includes(line) ? prev.filter((l) => l !== line) : [...prev, line]))

  const toggleTier = (tier: number) =>
    setTiers((prev) => (prev.includes(tier) ? prev.filter((t) => t !== tier) : [...prev, tier]))

  const visible = onlyProfitable ? rows.filter((r) => r.profit_per_craft > 0) : rows
  const best = visible[0]

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Kalkulator Refining</h1>
          <p className="text-sm text-neutral-400">
            Harga raw termurah lintas kota vs harga refined tertinggi, setelah return rate dan pajak.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-500">{timeAgo(updatedAt)}</span>
          <button onClick={() => void load()} disabled={loading} className="btn-primary">
            {loading ? "Menghitung..." : "Hitung ulang"}
          </button>
        </div>
      </header>

      {error ? <ErrorBanner message={error} /> : null}

      <section className="mb-6 grid gap-3 sm:grid-cols-3">
        <SummaryCard label="Resep menguntungkan" value={String(visible.length)} hint={`dari ${rows.length} kombinasi`} />
        <SummaryCard
          label="Terbaik"
          value={best ? itemName(best.refined_item) : "-"}
          tone="good"
          hint={best ? `${full(best.profit_per_craft)}/craft - margin ${pct(best.margin_pct)}` : "belum ada"}
        />
        <SummaryCard
          label="Total profit"
          value={best ? money(best.total_profit) : "-"}
          hint={best ? `modal ${money(best.total_capital_needed)} untuk ${full(qty)} craft` : ""}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <aside className="card h-fit lg:sticky lg:top-16">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-400">Jalur</h2>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {Object.entries(LINE_LABEL).map(([key, label]) => (
              <button
                key={key}
                onClick={() => toggleLine(key)}
                className={`chip border px-2 py-1 ${
                  lines.includes(key)
                    ? "border-amber-500 bg-amber-500/10 text-amber-400"
                    : "border-neutral-700 text-neutral-500"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-400">Tier</h2>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {[2, 3, 4, 5, 6, 7, 8].map((tier) => (
              <button
                key={tier}
                onClick={() => toggleTier(tier)}
                className={`chip border px-2.5 py-1 ${
                  tiers.includes(tier)
                    ? "border-amber-500 bg-amber-500/10 text-amber-400"
                    : "border-neutral-700 text-neutral-500"
                }`}
              >
                T{tier}
              </button>
            ))}
          </div>

          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-400">
            Enchantment
          </h2>
          <div className="mb-1 flex flex-wrap gap-1.5">
            {ENCHANT_LEVELS.map((e) => (
              <button
                key={e.value}
                onClick={() => setEnchant(e.value)}
                className={`chip border px-2.5 py-1 ${
                  enchant === e.value
                    ? "border-sky-500 bg-sky-500/10 text-sky-400"
                    : "border-neutral-700 text-neutral-500"
                }`}
              >
                {e.label}
              </button>
            ))}
          </div>
          <p className="mb-4 text-[11px] text-neutral-600">
            Notasi in-game 0-4. Enchant berbeda dengan quality; refining memakai raw
            material dengan tingkat enchant yang sama.
          </p>

          <Toggle label="Punya Premium (pajak 4%)" checked={premium} onChange={setPremium} />
          <Toggle label="Pakai Focus" checked={focus} onChange={setFocus} />
          <Toggle label="Refine di kota bonus" checked={bonusCity} onChange={setBonusCity} />
          <Toggle label="Jual instan ke buy order" checked={instant} onChange={setInstant} />
          <Toggle label="Hanya yang untung" checked={onlyProfitable} onChange={setOnlyProfitable} />

          <Field
            label="Return rate manual (0-0.95)"
            hint="kosongkan untuk memakai preset. WAJIB diverifikasi di game."
          >
            <input
              value={customRrr}
              onChange={(e) => setCustomRrr(e.target.value)}
              placeholder="contoh: 0.367"
              className="input"
            />
          </Field>

          <Field label={`Station fee: ${stationFee} /100 nutrition`} hint="0 kalau pakai island sendiri">
            <input
              type="range"
              min={0}
              max={1000}
              step={10}
              value={stationFee}
              onChange={(e) => setStationFee(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </Field>

          <Field label={`Jumlah craft: ${full(qty)}`}>
            <input
              type="range"
              min={1}
              max={5000}
              step={10}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </Field>

          <Field label={`Focus per craft: ${focusPerCraft}`} hint="untuk metrik profit per focus point">
            <input
              type="range"
              min={0}
              max={500}
              step={5}
              value={focusPerCraft}
              onChange={(e) => setFocusPerCraft(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </Field>
        </aside>

        <section>
          {note ? (
            <div className="mb-4 rounded-xl border border-amber-900/60 bg-amber-950/20 px-4 py-3 text-xs text-amber-300">
              {note}
            </div>
          ) : null}

          {visible.length === 0 && !loading ? (
            <Empty text="Tidak ada resep yang untung dengan pengaturan ini. Coba aktifkan Focus atau kota bonus." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-neutral-800">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="th">Hasil</th>
                    <th className="th">Resep</th>
                    <th className="th text-right">Raw</th>
                    <th className="th text-right">Biaya efektif</th>
                    <th className="th text-right">Jual</th>
                    <th className="th text-right">Profit/craft</th>
                    <th className="th text-right">Margin</th>
                    <th className="th text-right">Total</th>
                    <th className="th text-right">Per focus</th>
                    <th className="th text-right">Harga raw maks</th>
                    <th className="th text-right">RRR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800">
                  {visible.map((r, i) => (
                    <tr key={`${r.refined_item}-${i}`} className="bg-neutral-900/30 hover:bg-neutral-800/60">
                      <td className="td">
                        <div className="flex items-center gap-2">
                          <ItemIcon id={r.refined_item} size={28} />
                          <div>
                            <div className="font-medium">{itemName(r.refined_item)}</div>
                            <div className="text-[11px] text-neutral-500">
                              refine di {r.recommended_city}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="td text-[11px] text-neutral-400">
                        {r.raw_needed}x {itemName(r.raw_item)}
                        {r.lower_refined_needed > 0 && r.lower_item ? (
                          <>
                            <br />+ 1x {itemName(r.lower_item)}
                          </>
                        ) : null}
                      </td>
                      <td className="td text-right">
                        {full(r.raw_price)}
                        <div className="text-[11px] text-neutral-600">{r.raw_city}</div>
                      </td>
                      <td className="td text-right text-neutral-300">{full(r.effective_material_cost)}</td>
                      <td className="td text-right">
                        {full(r.refined_price)}
                        <div className="text-[11px] text-neutral-600">{r.refined_city}</div>
                      </td>
                      <td
                        className={`td text-right font-medium ${
                          r.profit_per_craft > 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {full(r.profit_per_craft)}
                      </td>
                      <td className="td text-right">{pct(r.margin_pct)}</td>
                      <td className="td text-right font-semibold text-amber-400">{money(r.total_profit)}</td>
                      <td className="td text-right text-neutral-400">
                        {r.profit_per_focus != null ? full(r.profit_per_focus) : "-"}
                      </td>
                      <td className="td text-right text-sky-400">{full(r.max_raw_price)}</td>
                      <td className="td text-right text-neutral-500">{(r.return_rate * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="mt-3 text-xs text-neutral-600">
            Kolom <span className="text-sky-400">Harga raw maks</span> adalah harga tertinggi yang masih
            untung. Pakai angka itu saat memasang buy order untuk raw material.
          </p>
        </section>
      </div>
    </main>
  )
}
