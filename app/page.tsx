"use client"

import { useEffect, useMemo, useState } from "react"
import {
  CITIES,
  ENCHANT_LEVELS,
  MOUNTS,
  QUALITY_LEVELS,
  enchantLabel,
  qualityLabel,
  qualityShort,
} from "@/lib/constants"
import type { Opportunity } from "@/lib/domain/arbitrage"
import { PRESETS, itemName } from "@/lib/items/catalog"
import { duration, freshness, full, money, pct } from "@/lib/format"
import { usePreferences } from "./context/PreferencesContext"
import { useScan } from "./hooks/useScan"
import {
  CopyButton,
  Drawer,
  Empty,
  ErrorBanner,
  FallbackNotice,
  Field,
  Flag,
  ItemIcon,
  MetricStrip,
  PageHeader,
  Toggle,
} from "./components/ui"

type PresetInfo = { key: string; label: string; description: string; count: number }
type SortKey = "score" | "profit_per_hour" | "total_profit" | "margin_pct" | "daily_volume"

const PRESET_SHORT: Record<string, string> = {
  resource: "Resource",
  refined_high: "Refined T7-T8",
  enchanted: "Enchant",
  gear_bm: "Black Market",
  bag_cape: "Bag & Cape",
}

const CAPITAL_OPTIONS = [
  { label: "Modal 500 rb", value: 500_000 },
  { label: "Modal 2 jt", value: 2_000_000 },
  { label: "Modal 10 jt", value: 10_000_000 },
  { label: "Modal 25 jt", value: 25_000_000 },
  { label: "Modal 50 jt", value: 50_000_000 },
]

function sanitizeCsvCell(val: string | number): string {
  const str = String(val)
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str
  return `"${safe.replace(/"/g, '""')}"`
}

export default function DashboardPage() {
  const { region, demoMode } = usePreferences()

  const [premium, setPremium] = useState(true)
  const [capital, setCapital] = useState(2_000_000)
  const [minProfit, setMinProfit] = useState(25)
  const [minVolume, setMinVolume] = useState(15)
  const [mount, setMount] = useState<keyof typeof MOUNTS>("ox_t5")
  const [capSingleTrip, setCapSingleTrip] = useState(false)
  const [minMargin, setMinMargin] = useState(4)
  const [maxBuyAge, setMaxBuyAge] = useState(12)
  const [maxSellAge, setMaxSellAge] = useState(24)
  const [qualities, setQualities] = useState<number[]>([1])
  const [enchants, setEnchants] = useState<number[]>([0])
  const [cities, setCities] = useState<string[]>([...CITIES])
  const [transportPerKg, setTransportPerKg] = useState(0)
  const [risk, setRisk] = useState(0)

  const [preset, setPreset] = useState("resource")
  const [presets, setPresets] = useState<PresetInfo[]>([])
  const [items, setItems] = useState<string>(() => PRESETS["resource"].items().join(","))

  const [searchQuery, setSearchQuery] = useState("")
  const [sortBy, setSortBy] = useState<SortKey>("score")
  const [watchlist, setWatchlist] = useState<string[]>([])
  const [onlyWatchlist, setOnlyWatchlist] = useState(false)
  const [hideRisky, setHideRisky] = useState(true)
  const [selected, setSelected] = useState<Opportunity | null>(null)
  const [filterOpen, setFilterOpen] = useState(false)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("albion.watchlist")
      if (raw) setWatchlist(JSON.parse(raw) as string[])
      const savedPreset = window.localStorage.getItem("albion.preset")
      if (savedPreset && PRESETS[savedPreset]) setPreset(savedPreset)
    } catch {
      // Abaikan
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [itemRes, listRes] = await Promise.all([
          fetch(`/api/items?preset=${preset}&enchants=${enchants.join(",")}`),
          fetch("/api/items?limit=1"),
        ])
        const json = await itemRes.json()
        if (!cancelled && json.ok) setItems((json.items as string[]).join(","))
        const listJson = await listRes.json()
        if (!cancelled && listJson.ok) setPresets(listJson.presets as PresetInfo[])
      } catch {
        // Abaikan
      }
    })()
    return () => {
      cancelled = true
    }
  }, [preset, enchants])

  const params = useMemo(
    () => ({
      region,
      demo: demoMode,
      items,
      cities: cities.join(","),
      qualities: qualities.join(","),
      enchants: enchants.join(","),
      premium,
      minProfit,
      minMargin,
      maxBuyAge,
      maxSellAge,
      transportPerKg,
      risk,
      capital,
      minVolume,
      limit: 300,
    }),
    [
      region,
      demoMode,
      items,
      cities,
      qualities,
      enchants,
      premium,
      minProfit,
      minMargin,
      maxBuyAge,
      maxSellAge,
      transportPerKg,
      risk,
      capital,
      minVolume,
    ],
  )

  const {
    rows,
    loading,
    error,
    updatedAt,
    diagnostics,
    fallbackReason,
    cooldownMs,
    scan,
  } = useScan(params, 45_000)

  const mountCapacity = MOUNTS[mount].capacity

  const calcQtyAndProfit = useMemo(() => {
    return (row: Opportunity) => {
      const maxSingleTrip = Math.max(1, Math.floor(mountCapacity / Math.max(0.1, row.weight)))
      const qty = capSingleTrip ? Math.min(row.suggested_qty, maxSingleTrip) : row.suggested_qty
      const totalProfit = row.net_after_transport * qty
      const loadKg = Math.round(qty * row.weight)
      const trips = Math.max(1, Math.ceil(loadKg / mountCapacity))
      return { qty, totalProfit, loadKg, trips }
    }
  }, [mountCapacity, capSingleTrip])

  const toggleWatch = (item: string) => {
    setWatchlist((prev) => {
      const next = prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
      try {
        window.localStorage.setItem("albion.watchlist", JSON.stringify(next))
      } catch {
        // Abaikan
      }
      return next
    })
  }

  const toggleQuality = (value: number) =>
    setQualities((prev) =>
      prev.includes(value)
        ? prev.filter((q) => q !== value).length
          ? prev.filter((q) => q !== value)
          : prev
        : [...prev, value].sort((a, b) => a - b),
    )

  const toggleEnchant = (value: number) =>
    setEnchants((prev) =>
      prev.includes(value)
        ? prev.filter((e) => e !== value).length
          ? prev.filter((e) => e !== value)
          : prev
        : [...prev, value].sort((a, b) => a - b),
    )

  const toggleCity = (city: string) =>
    setCities((prev) =>
      prev.includes(city)
        ? prev.length > 2
          ? prev.filter((c) => c !== city)
          : prev
        : [...prev, city],
    )

  const choosePreset = (key: string) => {
    setPreset(key)
    try {
      window.localStorage.setItem("albion.preset", key)
    } catch {
      // Abaikan
    }
  }

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    let list = rows
    if (onlyWatchlist) list = list.filter((r) => watchlist.includes(r.item))
    if (hideRisky) {
      list = list.filter(
        (r) => !r.flags.includes("margin-tidak-wajar") && !r.flags.includes("harga-terlalu-murah"),
      )
    }
    if (q) {
      list = list.filter(
        (r) =>
          r.item.toLowerCase().includes(q) ||
          itemName(r.item).toLowerCase().includes(q) ||
          r.buy_city.toLowerCase().includes(q) ||
          r.sell_city.toLowerCase().includes(q),
      )
    }
    const sorted = [...list]
    sorted.sort((a, b) => {
      if (sortBy === "total_profit") {
        return calcQtyAndProfit(b).totalProfit - calcQtyAndProfit(a).totalProfit
      }
      return b[sortBy] - a[sortBy]
    })
    return sorted
  }, [rows, onlyWatchlist, watchlist, hideRisky, searchQuery, sortBy, calcQtyAndProfit])

  const exportCsv = () => {
    if (!visible.length) return
    const headers = [
      "Item ID",
      "Nama Item",
      "Quality",
      "Enchant",
      "Kota Beli",
      "Harga Beli",
      "Kota Jual",
      "Mode Jual",
      "Bersih per Unit",
      "Margin (%)",
      "Volume Harian",
      "Saran Qty",
      "Beban (kg)",
      "Total Profit",
      "Profit per Jam",
    ]
    const csvRows = visible.map((r) => {
      const m = calcQtyAndProfit(r)
      return [
        r.item,
        itemName(r.item),
        qualityLabel(r.quality),
        r.enchant,
        r.buy_city,
        r.buy_price,
        r.sell_city,
        r.best_mode,
        r.net_after_transport,
        r.margin_pct.toFixed(1),
        r.daily_volume,
        m.qty,
        m.loadKg,
        m.totalProfit,
        r.profit_per_hour,
      ]
        .map(sanitizeCsvCell)
        .join(",")
    })
    const blob = new Blob([[headers.map(sanitizeCsvCell).join(","), ...csvRows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `albion-flip-${region}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const best = visible[0]
  const totalPotensi = visible
    .slice(0, 10)
    .reduce((sum, r) => sum + calcQtyAndProfit(r).totalProfit, 0)

  const activeFilterCount = [
    minProfit > 25,
    minVolume > 15,
    minMargin > 4,
    maxBuyAge < 12,
    maxSellAge < 24,
    qualities.length !== 1 || qualities[0] !== 1,
    enchants.length !== 1 || enchants[0] !== 0,
    cities.length !== CITIES.length,
    transportPerKg > 0,
    risk > 0,
    onlyWatchlist,
  ].filter(Boolean).length

  const presetOptions = presets.length
    ? presets
    : Object.entries(PRESETS).map(([key, p]) => ({
        key,
        label: p.label,
        description: p.description,
        count: 0,
      }))

  return (
    <main className="mx-auto max-w-[1320px] px-4 pt-7 pb-10">
      <PageHeader
        title="Arbitrase Pasar"
        subtitle="Selisih beli dan jual lintas kota setelah pajak, setup fee, dan kapasitas angkut."
        updatedAt={updatedAt}
        loading={loading}
        cooldownMs={cooldownMs}
        onRefresh={scan}
        actionLabel="Pindai ulang"
      />

      <FallbackNotice reason={fallbackReason} />
      {error ? <ErrorBanner message={error} /> : null}

      <MetricStrip
        items={[
          {
            label: "Rute tersedia",
            value: String(visible.length),
            sub: `dari ${rows.length} hasil pindai`,
          },
          {
            label: "Rute teratas",
            value: best ? `${best.buy_city} -> ${best.sell_city}` : "-",
            sub: best ? itemName(best.item) : "belum ada rute",
            mono: false,
          },
          {
            label: "Estimasi per jam",
            value: best ? money(best.profit_per_hour) : "-",
            sub: best ? `margin bersih ${pct(best.margin_pct)}` : "setelah pajak",
            tone: best ? "positive" : "default",
          },
          {
            label: "Potensi 10 rute",
            value: money(totalPotensi),
            sub: `alokasi ${money(capital)}`,
          },
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <div className="segmented max-w-full overflow-x-auto">
            {presetOptions.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => choosePreset(p.key)}
                title={p.description}
                className={`segmented-item whitespace-nowrap${
                  preset === p.key ? " active" : ""
                }`}
              >
                {PRESET_SHORT[p.key] ?? p.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Pilih alokasi modal kerja"
            value={capital}
            onChange={(e) => setCapital(Number(e.target.value))}
            className="select-clean"
          >
            {CAPITAL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari item atau kota..."
            className="input w-40 sm:w-48"
          />

          <select
            aria-label="Urutkan tabel"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="select-clean"
          >
            <option value="score">Skor tertinggi</option>
            <option value="profit_per_hour">Profit / jam</option>
            <option value="total_profit">Total profit</option>
            <option value="margin_pct">Margin</option>
            <option value="daily_volume">Volume harian</option>
          </select>

          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            className="btn-ghost"
          >
            <span>Filter</span>
            {activeFilterCount > 0 ? (
              <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-[#EDEDEF]">
                {activeFilterCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={exportCsv}
            disabled={visible.length === 0}
            title="Unduh hasil tabel ke CSV"
            className="btn-ghost px-2.5"
          >
            CSV
          </button>
        </div>
      </div>

      {visible.length === 0 && !loading ? (
        <Empty text="Tidak ada rute yang memenuhi saringan saat ini. Buka Filter untuk melonggarkan batas untung atau volume." />
      ) : (
        <>
          <div className="surface-panel hidden overflow-x-auto md:block">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="th">Item</th>
                  <th className="th">Rute Pasar</th>
                  <th className="th text-right">Harga Beli</th>
                  <th className="th text-right">Kuantitas</th>
                  <th className="th text-right">Bersih / Unit</th>
                  <th className="th text-right">Total Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {visible.map((row, index) => {
                  const m = calcQtyAndProfit(row)
                  const watched = watchlist.includes(row.item)
                  const name = itemName(row.item)
                  return (
                    <tr
                      key={`${row.item}-${row.quality}-${row.buy_city}-${row.sell_city}-${index}`}
                      onClick={() => setSelected(row)}
                      className="group cursor-pointer transition hover:bg-white/[0.025]"
                    >
                      <td className="td">
                        <div className="flex items-center gap-3">
                          <ItemIcon id={row.item} size={28} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-medium text-[#EDEDEF]">
                              <span className="truncate">{name}</span>
                              <CopyButton text={name} />
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#5E6573]">
                              {qualityShort(row.quality)}
                              {row.enchant > 0 ? ` · Enchant .${row.enchant}` : ""}
                              {` · Vol ${full(row.daily_volume)}/hr`}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="td">
                        <div className="text-[13px] text-[#EDEDEF]">
                          <span>{row.buy_city}</span>
                          <span className="mx-1.5 text-[#5E6573]">-&gt;</span>
                          <span>{row.sell_city}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5E6573]">
                          {row.best_mode === "instant" ? "Jual instan" : "Sell order"}
                          {` · ${freshness(row.buy_age_h)}`}
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums text-[#8F96A3]">
                        {full(row.buy_price)}
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div className="text-[#EDEDEF]">{full(m.qty)} unit</div>
                        <div className="mt-0.5 font-sans text-[11px] text-[#5E6573]">
                          {full(m.loadKg)} kg · {m.trips}x jalan
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div className="font-medium text-[#34D399]">
                          +{full(row.net_after_transport)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5E6573]">
                          {pct(row.margin_pct)}
                        </div>
                      </td>

                      <td className="td text-right">
                        <div className="flex items-center justify-end gap-3">
                          <div>
                            <div className="font-mono font-semibold tabular-nums text-[#EDEDEF]">
                              {money(m.totalProfit)}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#5E6573]">
                              {money(row.profit_per_hour)}/jam
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleWatch(row.item)
                            }}
                            aria-label="Simpan ke daftar pantau"
                            className={`rounded p-1 transition ${
                              watched
                                ? "text-[#EDEDEF]"
                                : "text-[#5E6573] opacity-0 hover:text-[#EDEDEF] focus:opacity-100 group-hover:opacity-100"
                            }`}
                          >
                            <svg
                              className="h-3.5 w-3.5"
                              viewBox="0 0 24 24"
                              fill={watched ? "currentColor" : "none"}
                              stroke="currentColor"
                              strokeWidth="1.6"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M11.48 3.5a.56.56 0 011.04 0l2.12 5.11a.56.56 0 00.47.35l5.52.44c.5.04.7.66.32.99l-4.2 3.6a.56.56 0 00-.18.56l1.28 5.38c.11.49-.42.87-.84.61l-4.73-2.88a.56.56 0 00-.58 0l-4.73 2.88c-.42.26-.95-.12-.84-.61l1.28-5.38a.56.56 0 00-.18-.56l-4.2-3.6c-.38-.33-.18-.95.32-.99l5.52-.44a.56.56 0 00.47-.35l2.12-5.11z"
                              />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="grid gap-2.5 md:hidden">
            {visible.map((row, index) => {
              const m = calcQtyAndProfit(row)
              const name = itemName(row.item)
              return (
                <div
                  key={`${row.item}-${row.quality}-${row.buy_city}-${row.sell_city}-${index}`}
                  onClick={() => setSelected(row)}
                  className="surface-panel cursor-pointer p-3.5 transition hover:border-white/15"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ItemIcon id={row.item} size={32} />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#EDEDEF]">
                          {name}
                        </div>
                        <div className="text-xs text-[#8F96A3]">
                          {row.buy_city} -&gt; {row.sell_city}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-sm font-semibold text-[#34D399]">
                        +{full(row.net_after_transport)}
                      </div>
                      <div className="text-[11px] text-[#5E6573]">
                        {pct(row.margin_pct)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 border-t border-white/[0.06] pt-2.5 text-xs">
                    <div>
                      <div className="text-[11px] text-[#5E6573]">Beli</div>
                      <div className="font-mono tabular-nums text-[#EDEDEF]">
                        {full(row.buy_price)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5E6573]">Kuantitas</div>
                      <div className="font-mono tabular-nums text-[#EDEDEF]">
                        {full(m.qty)} unit
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-[#5E6573]">Total</div>
                      <div className="font-mono font-medium tabular-nums text-[#EDEDEF]">
                        {money(m.totalProfit)}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {diagnostics ? (
        <p className="mt-3 text-[11px] text-[#5E6573]">
          Respon {duration(diagnostics.duration_ms)} · Cache {diagnostics.cache_hits} hit · Kuota AODP{" "}
          {diagnostics.api_quota.usedLastMinute}/{diagnostics.api_quota.limitPerMinute} req/mnt
        </p>
      ) : null}

      <Drawer
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter & Parameter Rute"
      >
        <div className="space-y-1">
          <Field label="Mount pengangkut">
            <select
              value={mount}
              onChange={(e) => setMount(e.target.value as keyof typeof MOUNTS)}
              className="select-clean w-full"
            >
              {Object.entries(MOUNTS).map(([key, m]) => (
                <option key={key} value={key}>
                  {m.label} ({full(m.capacity)} kg)
                </option>
              ))}
            </select>
          </Field>

          <Field label={`Untung bersih min / unit: ${money(minProfit)}`}>
            <input
              type="range"
              min={0}
              max={50_000}
              step={25}
              value={minProfit}
              onChange={(e) => setMinProfit(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field label={`Volume pasar min: ${minVolume}/hari`}>
            <input
              type="range"
              min={0}
              max={300}
              step={5}
              value={minVolume}
              onChange={(e) => setMinVolume(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field label={`Margin minimum: ${minMargin}%`}>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={minMargin}
              onChange={(e) => setMinMargin(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={`Umur data beli: ${maxBuyAge}j`}>
              <input
                type="range"
                min={1}
                max={72}
                value={maxBuyAge}
                onChange={(e) => setMaxBuyAge(Number(e.target.value))}
                className="w-full accent-[#EDEDEF]"
              />
            </Field>
            <Field label={`Umur data jual: ${maxSellAge}j`}>
              <input
                type="range"
                min={1}
                max={72}
                value={maxSellAge}
                onChange={(e) => setMaxSellAge(Number(e.target.value))}
                className="w-full accent-[#EDEDEF]"
              />
            </Field>
          </div>

          <Field label={`Biaya kurir: ${money(transportPerKg)}/kg`}>
            <input
              type="range"
              min={0}
              max={5000}
              step={50}
              value={transportPerKg}
              onChange={(e) => setTransportPerKg(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field label={`Cadangan risiko rute: ${risk}%`} hint="Naikkan bila melewati Red Zone">
            <input
              type="range"
              min={0}
              max={50}
              value={risk}
              onChange={(e) => setRisk(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <div className="mb-3">
            <span className="mb-1.5 block text-xs font-medium text-[#8F96A3]">Quality</span>
            <div className="flex flex-wrap gap-1">
              {QUALITY_LEVELS.map((q) => (
                <button
                  key={q.value}
                  type="button"
                  onClick={() => toggleQuality(q.value)}
                  className={`chip border transition ${
                    qualities.includes(q.value)
                      ? "border-white/30 bg-white/10 text-[#EDEDEF]"
                      : "border-white/[0.07] text-[#5E6573] hover:text-[#8F96A3]"
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-3">
            <span className="mb-1.5 block text-xs font-medium text-[#8F96A3]">Enchantment</span>
            <div className="flex flex-wrap gap-1">
              {ENCHANT_LEVELS.map((e) => (
                <button
                  key={e.value}
                  type="button"
                  onClick={() => toggleEnchant(e.value)}
                  className={`chip border transition ${
                    enchants.includes(e.value)
                      ? "border-white/30 bg-white/10 text-[#EDEDEF]"
                      : "border-white/[0.07] text-[#5E6573] hover:text-[#8F96A3]"
                  }`}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4">
            <span className="mb-1.5 block text-xs font-medium text-[#8F96A3]">Kota Aktif</span>
            <div className="flex flex-wrap gap-1">
              {CITIES.map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => toggleCity(city)}
                  className={`chip border transition ${
                    cities.includes(city)
                      ? "border-white/30 bg-white/10 text-[#EDEDEF]"
                      : "border-white/[0.07] text-[#5E6573] hover:text-[#8F96A3]"
                  }`}
                >
                  {city}
                </button>
              ))}
            </div>
          </div>

          <Toggle label="Akun Premium (pajak 4%)" checked={premium} onChange={setPremium} />
          <Toggle
            label="Batasi saran beli 1x muatan mount"
            checked={capSingleTrip}
            onChange={setCapSingleTrip}
          />
          <Toggle
            label="Sembunyikan anomali harga ekstrem"
            checked={hideRisky}
            onChange={setHideRisky}
          />
          <Toggle label="Hanya daftar pantau" checked={onlyWatchlist} onChange={setOnlyWatchlist} />
        </div>
      </Drawer>

      <Drawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title="Rincian Eksekusi Rute"
      >
        {selected ? (
          <div>
            <div className="mb-5 flex items-start gap-3">
              <ItemIcon id={selected.item} size={44} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-[#EDEDEF]">
                    {itemName(selected.item)}
                  </h3>
                  <CopyButton text={itemName(selected.item)} label="Salin nama" />
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-[#5E6573]">
                  {selected.item} · {selected.weight} kg/unit
                </p>
                <p className="mt-1 text-xs text-[#8F96A3]">
                  Quality {qualityLabel(selected.quality)} · Enchant {enchantLabel(selected.enchant)}
                </p>
              </div>
            </div>

            {(() => {
              const m = calcQtyAndProfit(selected)
              return (
                <dl className="space-y-2 text-xs">
                  <DetailRow
                    label="Kota beli"
                    value={`${selected.buy_city} @ ${full(selected.buy_price)}`}
                  />
                  <DetailRow
                    label="Kota jual"
                    value={`${selected.sell_city} @ ${full(selected.sell_ref_price)}`}
                  />
                  <DetailRow
                    label="Metode jual"
                    value={selected.best_mode === "instant" ? "Jual instan (Buy Order)" : "Pasang Sell Order"}
                  />
                  <DetailRow
                    label="Bersih per unit"
                    value={`+${full(selected.net_after_transport)} (${pct(selected.margin_pct)})`}
                    tone="text-[#34D399] font-medium"
                  />
                  <DetailRow
                    label="Volume tujuan"
                    value={`${full(selected.daily_volume)} unit/hari`}
                  />
                  <DetailRow
                    label={`Saran muatan (${MOUNTS[mount].label})`}
                    value={`${full(m.qty)} unit (${full(m.loadKg)} kg · ${m.trips}x)`}
                  />
                  <DetailRow
                    label="Total profit rute"
                    value={full(m.totalProfit)}
                    tone="text-[#EDEDEF] font-semibold"
                  />
                  <DetailRow
                    label="Estimasi per jam"
                    value={full(selected.profit_per_hour)}
                  />
                  <DetailRow
                    label="Umur data beli / jual"
                    value={`${freshness(selected.buy_age_h)} / ${freshness(selected.sell_age_h)}`}
                  />
                </dl>
              )
            })()}

            <div className="mt-5 rounded-md border border-white/[0.07] bg-[#090A0D] p-3.5">
              <h4 className="mb-2.5 text-xs font-medium text-[#EDEDEF]">
                Batas Aman & Langkah Eksekusi
              </h4>
              <dl className="space-y-1.5 text-xs">
                <DetailRow
                  label={`Saran Buy Order (${selected.buy_city})`}
                  value={
                    selected.suggested_buy_order_price > 0
                      ? full(selected.suggested_buy_order_price)
                      : "Beli instan langsung"
                  }
                />
                <DetailRow label="Batas beli maksimum" value={full(selected.max_buy_price)} />
                <DetailRow
                  label={`Saran Sell Order (${selected.sell_city})`}
                  value={full(selected.suggested_sell_order_price)}
                />
                <DetailRow label="Titik impas Sell Order" value={full(selected.break_even_sell_price)} />
                <DetailRow label="Titik impas Jual Instan" value={full(selected.break_even_instant_price)} />
              </dl>

              <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[#8F96A3]">
                {selected.playbook.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>

            {selected.flags.length ? (
              <div className="mt-4 flex flex-wrap gap-1">
                {selected.flags.map((f) => (
                  <Flag key={f} name={f} />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </main>
  )
}

function DetailRow({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: string
}) {
  return (
    <div className="flex justify-between gap-4 border-b border-white/[0.05] pb-1.5">
      <dt className="text-[#8F96A3]">{label}</dt>
      <dd className={`text-right font-mono tabular-nums ${tone ?? "text-[#EDEDEF]"}`}>
        {value}
      </dd>
    </div>
  )
}