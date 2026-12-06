"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { CITIES } from "@/lib/constants"
import { PRESETS, itemName } from "@/lib/items/catalog"
import { full, pct } from "@/lib/format"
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

const VERDICT_LABEL: Record<string, string> = {
  "hype-kuat": "Permintaan kuat",
  "hype-tipis": "Naik wajar",
  "pump-tanpa-volume": "Order tipis",
  anjlok: "Diskon likuid",
  normal: "Normal",
}

const VERDICT_DOT: Record<string, string> = {
  "hype-kuat": "bg-[#34D399]",
  "hype-tipis": "bg-[#EDEDEF]",
  "pump-tanpa-volume": "bg-[#FBBF24]",
  anjlok: "bg-[#60A5FA]",
  normal: "bg-[#5E6573]",
}

export default function TrendingPage() {
  const { region, demoMode } = usePreferences()

  const [scale, setScale] = useState(24)
  const [days, setDays] = useState(7)
  const [minVolume, setMinVolume] = useState(10)
  const [minChange, setMinChange] = useState(10)
  const [preset, setPreset] = useState("resource")
  const [items, setItems] = useState<string>(() => PRESETS["resource"].items().join(","))
  const [hidePump, setHidePump] = useState(true)
  const [tab, setTab] = useState<"hype" | "dips">("hype")
  const [searchQuery, setSearchQuery] = useState("")
  const [filterOpen, setFilterOpen] = useState(false)

  const [hype, setHype] = useState<TrendSignal[]>([])
  const [dips, setDips] = useState<TrendSignal[]>([])
  const [fallbackReason, setFallbackReason] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch(`/api/items?preset=${preset}`)
        const json = await res.json()
        if (!cancelled && json.ok) setItems((json.items as string[]).join(","))
      } catch {
        // Abaikan
      }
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
        region,
        demo: demoMode ? "1" : "0",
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
      if (!json.ok) throw new Error(json.error ?? "Gagal memuat momentum pasar")
      setHype(json.hype as TrendSignal[])
      setDips(json.dips as TrendSignal[])
      setFallbackReason((json.fallback_reason as string | null) ?? null)
      setUpdatedAt(json.updated_at as string)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan")
    } finally {
      setLoading(false)
    }
  }, [region, demoMode, items, scale, days, minVolume, minChange])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const base = tab === "hype" ? hype : dips
    const clean =
      hidePump && tab === "hype"
        ? base.filter((s) => s.verdict !== "pump-tanpa-volume")
        : base
    const q = searchQuery.trim().toLowerCase()
    if (!q) return clean
    return clean.filter(
      (s) =>
        s.item.toLowerCase().includes(q) ||
        itemName(s.item).toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q),
    )
  }, [tab, hype, dips, hidePump, searchQuery])

  const strongest = filtered[0]
  const kuatCount = hype.filter((s) => s.verdict === "hype-kuat").length

  return (
    <main className="mx-auto max-w-[1320px] px-4 pt-7 pb-10">
      <PageHeader
        title="Momentum Pasar"
        subtitle="Memisahkan lonjakan permintaan nyata dari kenaikan semu ber-volume tipis."
        updatedAt={updatedAt}
        loading={loading}
        onRefresh={() => void load()}
        actionLabel="Perbarui"
      />

      <FallbackNotice reason={fallbackReason} />
      {error ? <ErrorBanner message={error} /> : null}

      <MetricStrip
        items={[
          {
            label: "Sinyal naik",
            value: String(hype.length),
            sub: `${kuatCount} terkonfirmasi volume kuat`,
          },
          {
            label: "Pergerakan utama",
            value: strongest ? itemName(strongest.item) : "-",
            sub: strongest
              ? `${strongest.city} (${strongest.price_change_pct >= 0 ? "+" : ""}${pct(strongest.price_change_pct)})`
              : "belum ada sinyal",
            mono: false,
          },
          {
            label: "Diskon likuid",
            value: String(dips.length),
            sub: "harga turun tajam, transaksi aktif",
          },
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented">
            <button
              type="button"
              onClick={() => setTab("hype")}
              className={`segmented-item${tab === "hype" ? " active" : ""}`}
            >
              Sedang Naik ({hype.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("dips")}
              className={`segmented-item${tab === "dips" ? " active" : ""}`}
            >
              Sedang Anjlok ({dips.length})
            </button>
          </div>

          <select
            aria-label="Pilih kelompok item"
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            className="select-clean"
          >
            <option value="resource">Resource T4-T6</option>
            <option value="refined_high">Refined T7-T8</option>
            <option value="enchanted">Resource Enchant</option>
            <option value="gear_bm">Gear Black Market</option>
            <option value="bag_cape">Bag &amp; Cape</option>
          </select>

          <select
            aria-label="Pilih resolusi waktu"
            value={scale}
            onChange={(e) => {
              const next = Number(e.target.value)
              setScale(next)
              setDays(next === 1 ? 2 : 7)
            }}
            className="select-clean"
          >
            <option value={24}>Harian (7 hari)</option>
            <option value={1}>Per jam (48 jam)</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari item atau kota..."
            className="input w-44 sm:w-52"
          />
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            className="btn-ghost"
          >
            Filter
          </button>
        </div>
      </div>

      {filtered.length === 0 && !loading ? (
        <Empty text="Belum ada sinyal pada ambang ini. Buka Filter untuk menurunkan deviasi harga minimum." />
      ) : (
        <>
          <div className="surface-panel hidden overflow-x-auto md:block">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="th">Item</th>
                  <th className="th">Kota</th>
                  <th className="th text-right">Harga Pasar</th>
                  <th className="th text-right">Perubahan</th>
                  <th className="th">Indikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((s, i) => {
                  const name = itemName(s.item)
                  return (
                    <tr
                      key={`${s.item}-${s.city}-${i}`}
                      className="group transition hover:bg-white/[0.025]"
                    >
                      <td className="td">
                        <div className="flex items-center gap-3">
                          <ItemIcon id={s.item} size={28} />
                          <div>
                            <div className="flex items-center gap-1.5 font-medium text-[#EDEDEF]">
                              <span>{name}</span>
                              <CopyButton text={name} />
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#5E6573]">
                              Vol rata-rata {full(s.avg_volume)}/hari · Z {s.z_score.toFixed(1)}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="td text-[#8F96A3]">{s.city}</td>

                      <td className="td text-right font-mono tabular-nums">
                        <div className="text-[#EDEDEF]">{full(s.latest_price)}</div>
                        <div className="mt-0.5 text-[11px] text-[#5E6573]">
                          rata-rata {full(s.avg_price)}
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div
                          className={`font-medium ${
                            s.price_change_pct >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                          }`}
                        >
                          {s.price_change_pct >= 0 ? "+" : ""}
                          {pct(s.price_change_pct)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5E6573]">
                          vol {s.volume_change_pct >= 0 ? "+" : ""}
                          {pct(s.volume_change_pct)}
                        </div>
                      </td>

                      <td className="td">
                        <span className="inline-flex items-center gap-2 text-xs text-[#8F96A3]">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              VERDICT_DOT[s.verdict] ?? "bg-[#5E6573]"
                            }`}
                          />
                          <span>{VERDICT_LABEL[s.verdict] ?? s.verdict}</span>
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="grid gap-2.5 md:hidden">
            {filtered.map((s, i) => {
              const name = itemName(s.item)
              return (
                <div key={`${s.item}-${s.city}-${i}`} className="surface-panel p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ItemIcon id={s.item} size={32} />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#EDEDEF]">
                          {name}
                        </div>
                        <div className="text-xs text-[#8F96A3]">{s.city}</div>
                      </div>
                    </div>
                    <div
                      className={`shrink-0 text-right font-mono text-sm font-semibold tabular-nums ${
                        s.price_change_pct >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                      }`}
                    >
                      {s.price_change_pct >= 0 ? "+" : ""}
                      {pct(s.price_change_pct)}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs text-[#8F96A3]">
                    <span className="font-mono tabular-nums text-[#EDEDEF]">
                      Harga {full(s.latest_price)}
                    </span>
                    <span>{VERDICT_LABEL[s.verdict] ?? s.verdict}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      <Drawer open={filterOpen} onClose={() => setFilterOpen(false)} title="Parameter Momentum">
        <div className="space-y-1">
          <Field label={`Volume rata-rata min: ${minVolume}/hari`}>
            <input
              type="range"
              min={0}
              max={200}
              value={minVolume}
              onChange={(e) => setMinVolume(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field label={`Deviasi harga min: ${minChange}%`}>
            <input
              type="range"
              min={0}
              max={100}
              value={minChange}
              onChange={(e) => setMinChange(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field label={`Rentang historis: ${days} hari`}>
            <input
              type="range"
              min={2}
              max={30}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Toggle
            label="Sembunyikan kenaikan ber-volume tipis"
            checked={hidePump}
            onChange={setHidePump}
          />
        </div>
      </Drawer>
    </main>
  )
}