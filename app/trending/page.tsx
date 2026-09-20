"use client"

import { useCallback, useEffect, useState } from "react"
import { CITIES } from "@/lib/constants"
import { itemName } from "@/lib/items/catalog"
import { full, pct, timeAgo } from "@/lib/format"
import { Empty, ErrorBanner, Field, ItemIcon, SummaryCard, Toggle } from "../components/ui"

type TrendSignal = {
  item: string
  city: string
  quality: number
  latest_price: number
  avg_price: number
  price_change_pct: number
  volume_change_pct: number
  latest_volume: number
  avg_volume: number
  z_score: number
  hype_score: number
  verdict: string
}

const VERDICT_TONE: Record<string, string> = {
  "hype-kuat": "bg-red-500/15 text-red-400",
  "hype-tipis": "bg-amber-500/15 text-amber-400",
  "pump-tanpa-volume": "bg-neutral-700/40 text-neutral-400",
  anjlok: "bg-sky-500/15 text-sky-400",
  normal: "bg-neutral-700/40 text-neutral-400",
}

const VERDICT_LABEL: Record<string, string> = {
  "hype-kuat": "Hype kuat",
  "hype-tipis": "Hype tipis",
  "pump-tanpa-volume": "Pump kosong",
  anjlok: "Anjlok",
  normal: "Normal",
}

export default function TrendingPage() {
  const [scale, setScale] = useState(24)
  const [days, setDays] = useState(7)
  const [minVolume, setMinVolume] = useState(10)
  const [minChange, setMinChange] = useState(10)
  const [preset, setPreset] = useState("resource")
  const [items, setItems] = useState("")
  const [hidePump, setHidePump] = useState(true)
  const [tab, setTab] = useState<"hype" | "dips">("hype")

  const [hype, setHype] = useState<TrendSignal[]>([])
  const [dips, setDips] = useState<TrendSignal[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const res = await fetch(`/api/items?preset=${preset}`)
      const json = await res.json()
      if (!cancelled && json.ok) setItems((json.items as string[]).join(","))
    })()
    return () => {
      cancelled = true
    }
  }, [preset])

  const load = useCallback(async () => {
    if (!items) return
    setLoading(true)
    setError(null)
    try {
      const qs = new URLSearchParams({
        region: "east",
        items,
        cities: CITIES.join(","),
        scale: String(scale),
        days: String(days),
        minVolume: String(minVolume),
        minChange: String(minChange),
        limit: "80",
      })
      const res = await fetch(`/api/trending?${qs}`, { cache: "no-store" })
      const json = await res.json()
      if (!json.ok) throw new Error(json.error ?? "Gagal memuat tren")
      setHype(json.hype as TrendSignal[])
      setDips(json.dips as TrendSignal[])
      setUpdatedAt(json.updated_at as string)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan")
    } finally {
      setLoading(false)
    }
  }, [items, scale, days, minVolume, minChange])

  useEffect(() => {
    void load()
  }, [load])

  const list = tab === "hype" ? hype : dips
  const filtered = hidePump && tab === "hype"
    ? list.filter((s) => s.verdict !== "pump-tanpa-volume")
    : list

  const strongest = filtered[0]
  const kuatCount = hype.filter((s) => s.verdict === "hype-kuat").length

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Item Sedang Hype</h1>
          <p className="text-sm text-neutral-400">
            Harga naik <em>dan</em> volume naik = permintaan nyata. Harga naik tapi volume turun = order tipis.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-500">{timeAgo(updatedAt)}</span>
          <button onClick={() => void load()} disabled={loading} className="btn-primary">
            {loading ? "Menganalisis..." : "Perbarui"}
          </button>
        </div>
      </header>

      {error ? <ErrorBanner message={error} /> : null}

      <section className="mb-6 grid gap-3 sm:grid-cols-3">
        <SummaryCard label="Sinyal hype" value={String(hype.length)} hint={`${kuatCount} tergolong kuat`} />
        <SummaryCard
          label="Paling panas"
          value={strongest ? itemName(strongest.item) : "-"}
          tone="warn"
          hint={strongest ? `${strongest.city} - ${pct(strongest.price_change_pct)}` : "belum ada"}
        />
        <SummaryCard label="Item anjlok" value={String(dips.length)} hint="kandidat borong murah" />
      </section>

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <aside className="card h-fit lg:sticky lg:top-16">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-400">
            Pengaturan
          </h2>

          <Field label="Skala waktu">
            <select
              value={scale}
              onChange={(e) => {
                const next = Number(e.target.value)
                setScale(next)
                setDays(next === 1 ? 2 : 7)
              }}
              className="input"
            >
              <option value={24}>Harian (tren beberapa hari)</option>
              <option value={1}>Per jam (momentum cepat)</option>
            </select>
          </Field>

          <Field label={`Jendela analisis: ${days} hari`}>
            <input
              type="range"
              min={2}
              max={30}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </Field>

          <Field label={`Volume rata-rata minimum: ${minVolume}`} hint="buang item mati">
            <input
              type="range"
              min={0}
              max={200}
              value={minVolume}
              onChange={(e) => setMinVolume(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </Field>

          <Field label={`Perubahan minimum: ${minChange}%`}>
            <input
              type="range"
              min={0}
              max={100}
              value={minChange}
              onChange={(e) => setMinChange(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </Field>

          <Field label="Kelompok item">
            <select value={preset} onChange={(e) => setPreset(e.target.value)} className="input">
              <option value="resource">Resource T4-T6</option>
              <option value="refined_high">Refined T7-T8</option>
              <option value="enchanted">Resource enchant</option>
              <option value="gear_bm">Gear Black Market</option>
              <option value="bag_cape">Bag &amp; cape</option>
            </select>
          </Field>

          <Toggle label="Sembunyikan pump tanpa volume" checked={hidePump} onChange={setHidePump} />
        </aside>

        <section>
          <div className="mb-4 flex gap-2">
            <button
              onClick={() => setTab("hype")}
              className={tab === "hype" ? "btn-primary" : "btn-ghost"}
            >
              Naik ({hype.length})
            </button>
            <button
              onClick={() => setTab("dips")}
              className={tab === "dips" ? "btn-primary" : "btn-ghost"}
            >
              Anjlok ({dips.length})
            </button>
          </div>

          {filtered.length === 0 && !loading ? (
            <Empty text="Belum ada sinyal. Turunkan perubahan minimum atau volume minimum." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-neutral-800">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="th">Item</th>
                    <th className="th">Kota</th>
                    <th className="th text-right">Harga kini</th>
                    <th className="th text-right">Rata-rata</th>
                    <th className="th text-right">Perubahan harga</th>
                    <th className="th text-right">Perubahan volume</th>
                    <th className="th text-right">Z-score</th>
                    <th className="th">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800">
                  {filtered.map((s, i) => (
                    <tr key={`${s.item}-${s.city}-${i}`} className="bg-neutral-900/30 hover:bg-neutral-800/60">
                      <td className="td">
                        <div className="flex items-center gap-2">
                          <ItemIcon id={s.item} size={28} />
                          <div>
                            <div className="font-medium">{itemName(s.item)}</div>
                            <div className="text-[11px] text-neutral-500">{s.item}</div>
                          </div>
                        </div>
                      </td>
                      <td className="td text-neutral-300">{s.city}</td>
                      <td className="td text-right">{full(s.latest_price)}</td>
                      <td className="td text-right text-neutral-500">{full(s.avg_price)}</td>
                      <td
                        className={`td text-right font-medium ${
                          s.price_change_pct >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {s.price_change_pct >= 0 ? "+" : ""}
                        {pct(s.price_change_pct)}
                      </td>
                      <td
                        className={`td text-right ${
                          s.volume_change_pct >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {s.volume_change_pct >= 0 ? "+" : ""}
                        {pct(s.volume_change_pct)}
                      </td>
                      <td className="td text-right text-neutral-400">{s.z_score.toFixed(2)}</td>
                      <td className="td">
                        <span className={`chip ${VERDICT_TONE[s.verdict] ?? ""}`}>
                          {VERDICT_LABEL[s.verdict] ?? s.verdict}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
