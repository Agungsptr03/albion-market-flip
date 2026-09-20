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
import { itemName } from "@/lib/items/catalog"
import { duration, freshness, freshnessTone, full, money, pct, timeAgo } from "@/lib/format"
import { useScan } from "./hooks/useScan"
import { Empty, ErrorBanner, Field, Flag, ItemIcon, SummaryCard, Toggle } from "./components/ui"

type PresetInfo = { key: string; label: string; description: string; count: number }

export default function DashboardPage() {
  // --- filter dasar ---
  const [premium, setPremium] = useState(true)
  const [minProfit, setMinProfit] = useState(1000)
  const [minMargin, setMinMargin] = useState(0)
  const [maxBuyAge, setMaxBuyAge] = useState(12)
  const [maxSellAge, setMaxSellAge] = useState(24)
  // QUALITY (1 Normal .. 5 Masterpiece) dan ENCHANT (0 polos .. 4) berbeda.
  const [qualities, setQualities] = useState<number[]>([1])
  const [enchants, setEnchants] = useState<number[]>([0])
  const [cities, setCities] = useState<string[]>([...CITIES])

  // --- modal & risiko ---
  const [capital, setCapital] = useState(2_000_000)
  const [minVolume, setMinVolume] = useState(20)
  const [transportPerKg, setTransportPerKg] = useState(0)
  const [risk, setRisk] = useState(0)
  const [mount, setMount] = useState<keyof typeof MOUNTS>("ox_t5")

  // --- item & preset ---
  const [preset, setPreset] = useState("resource")
  const [presets, setPresets] = useState<PresetInfo[]>([])
  const [items, setItems] = useState<string>("")

  // --- tampilan ---
  const [watchlist, setWatchlist] = useState<string[]>([])
  const [onlyWatchlist, setOnlyWatchlist] = useState(false)
  const [hideRisky, setHideRisky] = useState(true)
  const [selected, setSelected] = useState<Opportunity | null>(null)
  const [showDiagnostics, setShowDiagnostics] = useState(false)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("albion.watchlist")
      if (raw) setWatchlist(JSON.parse(raw) as string[])
      const savedPreset = window.localStorage.getItem("albion.preset")
      if (savedPreset) setPreset(savedPreset)
    } catch {
      /* abaikan */
    }
  }, [])

  // Ambil daftar preset dan isi item saat preset berubah.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch(
          `/api/items?preset=${preset}&enchants=${enchants.join(",")}`,
        )
        const json = await res.json()
        if (!cancelled && json.ok) setItems((json.items as string[]).join(","))

        const listRes = await fetch("/api/items?limit=1")
        const listJson = await listRes.json()
        if (!cancelled && listJson.ok) setPresets(listJson.presets as PresetInfo[])
      } catch {
        /* abaikan */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [preset, enchants])

  const params = useMemo(
    () => ({
      region: "east",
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
    [items, cities, qualities, enchants, premium, minProfit, minMargin, maxBuyAge, maxSellAge, transportPerKg, risk, capital, minVolume],
  )

  const { rows, loading, error, updatedAt, diagnostics, cooldownMs, canScan, scan } = useScan(
    params,
    30_000,
  )

  const toggleWatch = (item: string) => {
    setWatchlist((prev) => {
      const next = prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
      window.localStorage.setItem("albion.watchlist", JSON.stringify(next))
      return next
    })
  }

  const toggleQuality = (value: number) => {
    setQualities((prev) =>
      prev.includes(value)
        ? prev.filter((q) => q !== value).length
          ? prev.filter((q) => q !== value)
          : prev
        : [...prev, value].sort((a, b) => a - b),
    )
  }

  const toggleEnchant = (value: number) => {
    setEnchants((prev) =>
      prev.includes(value)
        ? prev.filter((e) => e !== value).length
          ? prev.filter((e) => e !== value)
          : prev
        : [...prev, value].sort((a, b) => a - b),
    )
  }

  const toggleCity = (city: string) => {
    setCities((prev) => (prev.includes(city) ? prev.filter((c) => c !== city) : [...prev, city]))
  }

  const choosePreset = (key: string) => {
    setPreset(key)
    window.localStorage.setItem("albion.preset", key)
  }

  const visible = useMemo(() => {
    let list = rows
    if (onlyWatchlist) list = list.filter((r) => watchlist.includes(r.item))
    if (hideRisky) {
      list = list.filter(
        (r) => !r.flags.includes("margin-tidak-wajar") && !r.flags.includes("harga-terlalu-murah"),
      )
    }
    return list
  }, [rows, onlyWatchlist, watchlist, hideRisky])

  const best = visible[0]
  const totalPotensi = visible.slice(0, 10).reduce((sum, r) => sum + r.total_profit, 0)

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Peluang Flip <span className="text-neutral-500">/ East</span>
          </h1>
          <p className="text-sm text-neutral-400">
            Diurutkan berdasarkan profit per jam, bukan profit per item.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-500">{timeAgo(updatedAt)}</span>
          <button onClick={scan} disabled={!canScan} className="btn-primary">
            {loading
              ? "Memindai..."
              : cooldownMs > 0
                ? `Tunggu ${Math.ceil(cooldownMs / 1000)}s`
                : "Scan sekarang"}
          </button>
        </div>
      </header>

      {error ? <ErrorBanner message={error} /> : null}

      <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          label="Peluang lolos filter"
          value={String(visible.length)}
          hint={`dari ${rows.length} hasil scan`}
        />
        <SummaryCard
          label="Rute terbaik"
          value={best ? `${best.buy_city} -> ${best.sell_city}` : "-"}
          hint={best ? itemName(best.item) : "belum ada"}
        />
        <SummaryCard
          label="Profit per jam terbaik"
          value={best ? money(best.profit_per_hour) : "-"}
          tone="good"
          hint={best ? `margin ${pct(best.margin_pct)}` : "setelah pajak & transport"}
        />
        <SummaryCard
          label="Potensi 10 rute teratas"
          value={money(totalPotensi)}
          hint={`dengan modal ${money(capital)}`}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <aside className="h-fit lg:sticky lg:top-16">
          <div className="card">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-400">
              Preset strategi
            </h2>
            <div className="mb-4 flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  key={p.key}
                  onClick={() => choosePreset(p.key)}
                  title={`${p.description} (${p.count} item)`}
                  className={`chip border px-2 py-1 ${
                    preset === p.key
                      ? "border-amber-500 bg-amber-500/10 text-amber-400"
                      : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-400">
              Filter
            </h2>

            <Field label={`Modal tersedia: ${money(capital)}`} hint="menentukan saran jumlah beli">
              <input
                type="range"
                min={100_000}
                max={100_000_000}
                step={100_000}
                value={capital}
                onChange={(e) => setCapital(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </Field>

            <Field label={`Untung minimum per unit: ${money(minProfit)}`}>
              <input
                type="range"
                min={0}
                max={200_000}
                step={500}
                value={minProfit}
                onChange={(e) => setMinProfit(Number(e.target.value))}
                className="w-full accent-amber-500"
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
                className="w-full accent-amber-500"
              />
            </Field>

            <Field
              label={`Volume harian minimum: ${minVolume}/hari`}
              hint="filter paling penting untuk menghindari item mati"
            >
              <input
                type="range"
                min={0}
                max={500}
                step={5}
                value={minVolume}
                onChange={(e) => setMinVolume(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={`Umur harga beli: ${maxBuyAge}j`}>
                <input
                  type="range"
                  min={1}
                  max={72}
                  value={maxBuyAge}
                  onChange={(e) => setMaxBuyAge(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </Field>
              <Field label={`Umur harga jual: ${maxSellAge}j`}>
                <input
                  type="range"
                  min={1}
                  max={72}
                  value={maxSellAge}
                  onChange={(e) => setMaxSellAge(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </Field>
            </div>

            <Field label="Mount transport" hint={`kapasitas ${full(MOUNTS[mount].capacity)} kg`}>
              <select
                value={mount}
                onChange={(e) => setMount(e.target.value as keyof typeof MOUNTS)}
                className="input"
              >
                {Object.entries(MOUNTS).map(([key, m]) => (
                  <option key={key} value={key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field label={`Biaya transport: ${money(transportPerKg)}/kg`}>
              <input
                type="range"
                min={0}
                max={5000}
                step={50}
                value={transportPerKg}
                onChange={(e) => setTransportPerKg(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </Field>

            <Field label={`Risiko kehilangan: ${risk}%`} hint="naikkan kalau lewat red/black zone">
              <input
                type="range"
                min={0}
                max={50}
                value={risk}
                onChange={(e) => setRisk(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </Field>

            <div className="mb-4">
              <span className="mb-1 block text-xs font-medium text-neutral-400">
                Quality (mutu item)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUALITY_LEVELS.map((q) => (
                  <button
                    key={q.value}
                    onClick={() => toggleQuality(q.value)}
                    title={`Quality ${q.value} - ${q.label}`}
                    className={`chip border px-2 py-1 ${
                      qualities.includes(q.value)
                        ? "border-amber-500 bg-amber-500/10 text-amber-400"
                        : "border-neutral-700 text-neutral-500"
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              <span className="mt-1 block text-[11px] text-neutral-600">
                Normal sampai Masterpiece. Berbeda dengan enchantment.
              </span>
            </div>

            <div className="mb-4">
              <span className="mb-1 block text-xs font-medium text-neutral-400">
                Enchantment (tingkat enchant)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ENCHANT_LEVELS.map((e) => (
                  <button
                    key={e.value}
                    onClick={() => toggleEnchant(e.value)}
                    title={`Enchant ${e.value}`}
                    className={`chip border px-2.5 py-1 ${
                      enchants.includes(e.value)
                        ? "border-sky-500 bg-sky-500/10 text-sky-400"
                        : "border-neutral-700 text-neutral-500"
                    }`}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
              <span className="mt-1 block text-[11px] text-neutral-600">
                Notasi in-game 0-4 (.1 sampai .4). 0 berarti item polos.
              </span>
            </div>

            <div className="mb-4">
              <span className="mb-2 block text-xs font-medium text-neutral-400">Kota</span>
              <div className="flex flex-wrap gap-1.5">
                {CITIES.map((city) => (
                  <button
                    key={city}
                    onClick={() => toggleCity(city)}
                    className={`chip border px-2 py-1 ${
                      cities.includes(city)
                        ? "border-amber-500 bg-amber-500/10 text-amber-400"
                        : "border-neutral-700 text-neutral-500"
                    }`}
                  >
                    {city}
                  </button>
                ))}
              </div>
            </div>

            <Toggle label="Punya Premium (pajak 4%)" checked={premium} onChange={setPremium} />
            <Toggle label="Hanya watchlist" checked={onlyWatchlist} onChange={setOnlyWatchlist} />
            <Toggle label="Sembunyikan hasil mencurigakan" checked={hideRisky} onChange={setHideRisky} />
          </div>

          {diagnostics ? (
            <div className="card mt-4 text-xs text-neutral-500">
              <button
                onClick={() => setShowDiagnostics((v) => !v)}
                className="mb-2 text-neutral-400 hover:text-neutral-200"
              >
                {showDiagnostics ? "Sembunyikan" : "Tampilkan"} diagnostik API
              </button>
              {showDiagnostics ? (
                <div className="space-y-1">
                  <div>Request: {diagnostics.requests} | cache hit: {diagnostics.cache_hits}</div>
                  <div>Retry: {diagnostics.retries} | gagal: {diagnostics.failures}</div>
                  <div>Durasi: {duration(diagnostics.duration_ms)}</div>
                  <div>
                    Kuota: {diagnostics.api_quota.usedLastMinute}/{diagnostics.api_quota.limitPerMinute} per menit
                  </div>
                  {diagnostics.partial_errors.length ? (
                    <div className="text-amber-500">
                      {diagnostics.partial_errors.length} chunk gagal (hasil tetap ditampilkan)
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </aside>

        <section>
          {visible.length === 0 && !loading ? (
            <Empty text="Belum ada peluang yang lolos filter. Coba turunkan untung minimum atau volume minimum." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-neutral-800">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="th">Item</th>
                    <th className="th">Rute</th>
                    <th className="th">Mode</th>
                    <th className="th text-right">Beli</th>
                    <th className="th text-right">Saran harga</th>
                    <th className="th text-right">Bersih/unit</th>
                    <th className="th text-right">Margin</th>
                    <th className="th text-right">Volume</th>
                    <th className="th text-right">Saran qty</th>
                    <th className="th text-right">Total</th>
                    <th className="th text-right">Per jam</th>
                    <th className="th">Data</th>
                    <th className="th"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800">
                  {visible.map((row, index) => (
                    <tr
                      key={`${row.item}-${row.quality}-${row.buy_city}-${row.sell_city}-${index}`}
                      onClick={() => setSelected(row)}
                      className="cursor-pointer bg-neutral-900/30 hover:bg-neutral-800/60"
                    >
                      <td className="td">
                        <div className="flex items-center gap-2">
                          <ItemIcon id={row.item} size={28} />
                          <div>
                            <div className="font-medium">{itemName(row.item)}</div>
                            <div className="flex flex-wrap items-center gap-1 text-[11px] text-neutral-500">
                              <span className="chip bg-neutral-700/40 text-neutral-300">
                                {qualityShort(row.quality)}
                              </span>
                              <span className="chip bg-sky-500/15 text-sky-400">
                                ench {row.enchant}
                              </span>
                              <span>{row.item}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="td text-neutral-300">
                        {row.buy_city} <span className="text-neutral-600">-&gt;</span> {row.sell_city}
                      </td>
                      <td className="td">
                        <span
                          className={`chip ${
                            row.best_mode === "instant"
                              ? "bg-sky-500/15 text-sky-400"
                              : "bg-violet-500/15 text-violet-400"
                          }`}
                        >
                          {row.best_mode === "instant" ? "instan" : "order"}
                        </span>
                      </td>
                      <td className="td text-right text-neutral-300">{full(row.buy_price)}</td>
                      <td className="td text-right text-[11px] leading-tight">
                        <div className="text-sky-400">
                          beli order {full(row.suggested_buy_order_price)}
                        </div>
                        <div className="text-violet-400">
                          {row.best_mode === "order"
                            ? `sell order ${full(row.suggested_sell_order_price)}`
                            : `jual instan ${full(row.sell_ref_price)}`}
                        </div>
                      </td>
                      <td className="td text-right font-medium text-emerald-400">
                        {full(row.net_after_transport)}
                      </td>
                      <td className="td text-right">{pct(row.margin_pct)}</td>
                      <td className="td text-right text-neutral-400">{full(row.daily_volume)}</td>
                      <td className="td text-right text-neutral-300">{full(row.suggested_qty)}</td>
                      <td className="td text-right font-semibold text-amber-400">
                        {money(row.total_profit)}
                      </td>
                      <td className="td text-right text-neutral-300">{money(row.profit_per_hour)}</td>
                      <td className="td">
                        <span className={`chip ${freshnessTone(row.buy_age_h)}`}>
                          {freshness(row.buy_age_h)}
                        </span>
                        {row.flags.length ? (
                          <div className="mt-1">
                            {row.flags.slice(0, 2).map((f) => (
                              <Flag key={f} name={f} />
                            ))}
                          </div>
                        ) : null}
                      </td>
                      <td className="td">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleWatch(row.item)
                          }}
                          className="text-lg leading-none"
                          title="Tambah ke watchlist"
                        >
                          {watchlist.includes(row.item) ? "\u2605" : "\u2606"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {selected ? (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="card max-h-[85vh] w-full max-w-lg overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start gap-3">
              <ItemIcon id={selected.item} size={56} />
              <div>
                <h3 className="text-lg font-semibold">{itemName(selected.item)}</h3>
                <p className="text-xs text-neutral-500">
                  {selected.item} - {selected.weight} kg/unit
                </p>
                <p className="mt-1 text-xs">
                  <span className="chip bg-neutral-700/40 text-neutral-300">
                    Quality {selected.quality}: {qualityLabel(selected.quality)}
                  </span>{" "}
                  <span className="chip bg-sky-500/15 text-sky-400">
                    Enchant {selected.enchant} ({enchantLabel(selected.enchant)})
                  </span>
                </p>
              </div>
            </div>

            <dl className="space-y-2 text-sm">
              <Row label="Beli di" value={`${selected.buy_city} @ ${full(selected.buy_price)}`} />
              <Row
                label="Jual di"
                value={`${selected.sell_city} @ ${full(selected.sell_ref_price)} (${
                  selected.best_mode === "instant" ? "jual instan ke buy order" : "pasang sell order"
                })`}
              />
              <Row label="Profit instan" value={full(selected.instant_profit)} />
              <Row label="Profit sell order" value={full(selected.order_profit)} />
              <Row label="Biaya transport" value={full(selected.transport_cost)} />
              <Row
                label="Bersih per unit"
                value={full(selected.net_after_transport)}
                tone="text-emerald-400"
              />
              <Row label="Margin" value={pct(selected.margin_pct)} />
              <Row label="Volume harian" value={`${full(selected.daily_volume)} unit`} />
              <Row label="Saran beli" value={`${full(selected.suggested_qty)} unit`} />
              <Row
                label="Total profit"
                value={full(selected.total_profit)}
                tone="text-amber-400 font-semibold"
              />
              <Row label="Profit per jam" value={full(selected.profit_per_hour)} />
              <Row
                label="Harga vs rata-rata"
                value={selected.price_vs_avg ? `${selected.price_vs_avg.toFixed(2)}x` : "-"}
              />
              <Row label="Umur data beli" value={freshness(selected.buy_age_h)} />
              <Row label="Umur data jual" value={freshness(selected.sell_age_h)} />
            </dl>

            <div className="mt-5 rounded-xl border border-neutral-800 bg-neutral-900/60 p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
                Saran harga eksekusi
              </h4>
              <dl className="space-y-2 text-sm">
                <Row
                  label={`Pasang buy order di ${selected.buy_city}`}
                  value={full(selected.suggested_buy_order_price)}
                  tone="text-sky-400 font-semibold"
                />
                <Row
                  label="Buy order tertinggi sekarang"
                  value={full(selected.competing_buy_price)}
                />
                <Row label="Harga beli instan" value={full(selected.buy_price)} />
                <Row
                  label="Harga beli maksimum agar tetap untung"
                  value={full(selected.max_buy_price)}
                />
                <Row
                  label={`Pasang sell order di ${selected.sell_city}`}
                  value={full(selected.suggested_sell_order_price)}
                  tone="text-violet-400 font-semibold"
                />
                <Row
                  label="Sell order termurah sekarang"
                  value={full(selected.competing_sell_price)}
                />
                <Row
                  label="Impas mode sell order"
                  value={full(selected.break_even_sell_price)}
                  tone="text-amber-400"
                />
                <Row
                  label="Impas mode jual instan"
                  value={full(selected.break_even_instant_price)}
                  tone="text-amber-400"
                />
              </dl>

              <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs text-neutral-400">
                {selected.playbook.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>

            {selected.flags.length ? (
              <div className="mt-4">
                {selected.flags.map((f) => (
                  <Flag key={f} name={f} />
                ))}
              </div>
            ) : null}

            <button onClick={() => setSelected(null)} className="btn-ghost mt-5 w-full">
              Tutup
            </button>
          </div>
        </div>
      ) : null}
    </main>
  )
}

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-neutral-800 pb-1.5">
      <dt className="text-neutral-500">{label}</dt>
      <dd className={`text-right ${tone ?? "text-neutral-200"}`}>{value}</dd>
    </div>
  )
}
