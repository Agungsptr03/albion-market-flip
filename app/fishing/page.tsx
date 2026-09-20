"use client"

import { useCallback, useEffect, useState } from "react"
import { full, money, timeAgo } from "@/lib/format"
import { Empty, ErrorBanner, Field, ItemIcon, SummaryCard, Toggle } from "../components/ui"

type StrategyRow = {
  strategy: "raw" | "fillet" | "sauce"
  output_item: string
  output_name: string
  output_price: number
  output_city: string
  fish_per_output: number
  revenue_per_output: number
  cost_per_output: number
  net_per_fish: number
  silver_per_hour: number
  unavailable: boolean
  reason?: string
}

type FishingRow = {
  tier: number
  raw_item: string
  raw_name: string
  strategies: StrategyRow[]
  best: "raw" | "fillet" | "sauce"
  advantage_vs_raw: number
  verdict: string
  warnings: string[]
}

const STRATEGY_LABEL: Record<string, string> = {
  raw: "Jual mentah",
  fillet: "Potong jadi fillet",
  sauce: "Olah jadi fish sauce",
}

const STRATEGY_TONE: Record<string, string> = {
  raw: "bg-sky-500/15 text-sky-400",
  fillet: "bg-amber-500/15 text-amber-400",
  sauce: "bg-violet-500/15 text-violet-400",
}

const TIERS = [3, 4, 5, 6, 7, 8]

export default function FishingPage() {
  const [tiers, setTiers] = useState<number[]>([4, 5, 6, 7, 8])
  const [habitat, setHabitat] = useState<"all" | "freshwater" | "saltwater">("all")
  const [premium, setPremium] = useState(true)
  const [instant, setInstant] = useState(false)
  const [spec, setSpec] = useState(0)
  const [fishPerHour, setFishPerHour] = useState(250)
  const [bait, setBait] = useState(0)
  const [fishPerSauce, setFishPerSauce] = useState(5)
  const [fishPerFillet, setFishPerFillet] = useState(1)
  const [rrr, setRrr] = useState(0.152)
  const [stationFee, setStationFee] = useState(0)

  const [rows, setRows] = useState<FishingRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [updatedAt, setUpdatedAt] = useState("")

  const run = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const params = new URLSearchParams({
        tiers: tiers.join(","),
        habitat,
        premium: String(premium),
        instant: String(instant),
        spec: String(spec),
        fishPerHour: String(fishPerHour),
        bait: String(bait),
        fishPerSauce: String(fishPerSauce),
        fishPerFillet: String(fishPerFillet),
        rrr: String(rrr),
        stationFee: String(stationFee),
      })
      const res = await fetch(`/api/fishing?${params}`)
      const data = await res.json()
      if (!data.ok) {
        setError(data.error ?? "Gagal memuat data")
        setRows([])
      } else {
        setRows(data.results ?? [])
        setUpdatedAt(data.updated_at ?? "")
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data")
    } finally {
      setLoading(false)
    }
  }, [
    tiers,
    habitat,
    premium,
    instant,
    spec,
    fishPerHour,
    bait,
    fishPerSauce,
    fishPerFillet,
    rrr,
    stationFee,
  ])

  useEffect(() => {
    void run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const bestRow = rows
    .slice()
    .sort((a, b) => {
      const av = a.strategies.find((s) => s.strategy === a.best)?.silver_per_hour ?? 0
      const bv = b.strategies.find((s) => s.strategy === b.best)?.silver_per_hour ?? 0
      return bv - av
    })[0]

  const bestStrategy = bestRow?.strategies.find((s) => s.strategy === bestRow.best)

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-6">
      <header className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">Pemancing</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Jual ikan mentah, potong jadi fillet, atau olah jadi fish sauce? Semua
          dibandingkan dalam satu satuan yang sama: silver bersih per satu ikan.
        </p>
      </header>

      {error ? <ErrorBanner message={error} /> : null}

      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <aside className="card h-fit">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-400">
            Tier
          </h2>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {TIERS.map((t) => (
              <button
                key={t}
                onClick={() =>
                  setTiers((prev) =>
                    prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t].sort(),
                  )
                }
                className={`chip border px-2.5 py-1 ${
                  tiers.includes(t)
                    ? "border-amber-500 bg-amber-500/10 text-amber-400"
                    : "border-neutral-700 text-neutral-500"
                }`}
              >
                T{t}
              </button>
            ))}
          </div>

          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-400">
            Perairan
          </h2>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {(["all", "freshwater", "saltwater"] as const).map((h) => (
              <button
                key={h}
                onClick={() => setHabitat(h)}
                className={`chip border px-2.5 py-1 ${
                  habitat === h
                    ? "border-sky-500 bg-sky-500/10 text-sky-400"
                    : "border-neutral-700 text-neutral-500"
                }`}
              >
                {h === "all" ? "Semua" : h === "freshwater" ? "Air tawar" : "Air laut"}
              </button>
            ))}
          </div>

          <Toggle label="Punya Premium (pajak 4%)" checked={premium} onChange={setPremium} />
          <Toggle
            label="Jual instan ke buy order"
            checked={instant}
            onChange={setInstant}
          />

          <Field
            label="Level spesialisasi Cook (0-100)"
            hint="0 = belum unlock. Tier tinggi otomatis ditandai tidak bisa di-craft."
          >
            <input
              type="number"
              value={spec}
              min={0}
              max={100}
              onChange={(e) => setSpec(Number(e.target.value))}
              className="input"
            />
          </Field>

          <Field label="Ikan per jam" hint="Dipakai untuk estimasi silver per jam.">
            <input
              type="number"
              value={fishPerHour}
              min={1}
              onChange={(e) => setFishPerHour(Number(e.target.value))}
              className="input"
            />
          </Field>

          <Field label="Biaya umpan per ikan" hint="Isi 0 kalau umpan bikin sendiri.">
            <input
              type="number"
              value={bait}
              min={0}
              onChange={(e) => setBait(Number(e.target.value))}
              className="input"
            />
          </Field>

          <Field label="Ikan per 1 fish sauce" hint="Cek resep asli di dalam game.">
            <input
              type="number"
              value={fishPerSauce}
              min={1}
              onChange={(e) => setFishPerSauce(Number(e.target.value))}
              className="input"
            />
          </Field>

          <Field label="Ikan per 1 fillet">
            <input
              type="number"
              value={fishPerFillet}
              min={1}
              onChange={(e) => setFishPerFillet(Number(e.target.value))}
              className="input"
            />
          </Field>

          <Field
            label="Return rate crafting"
            hint="0.152 biasa, 0.367 kota bonus, 0.435 focus, 0.539 focus + kota bonus."
          >
            <input
              type="number"
              step="0.001"
              value={rrr}
              min={0}
              max={0.95}
              onChange={(e) => setRrr(Number(e.target.value))}
              className="input"
            />
          </Field>

          <Field label="Biaya station per 100 nutrition" hint="0 kalau pakai island sendiri.">
            <input
              type="number"
              value={stationFee}
              min={0}
              onChange={(e) => setStationFee(Number(e.target.value))}
              className="input"
            />
          </Field>

          <button onClick={run} disabled={loading} className="btn-primary w-full">
            {loading ? "Menghitung..." : "Hitung ulang"}
          </button>
        </aside>

        <section>
          {bestRow && bestStrategy ? (
            <div className="mb-5 grid gap-3 sm:grid-cols-3">
              <SummaryCard
                label="Tier terbaik sekarang"
                value={`T${bestRow.tier}`}
                hint={bestRow.raw_name}
              />
              <SummaryCard
                label="Strategi terbaik"
                value={STRATEGY_LABEL[bestRow.best]}
                tone="good"
                hint={`${full(bestStrategy.net_per_fish)} silver per ikan`}
              />
              <SummaryCard
                label="Estimasi per jam"
                value={money(bestStrategy.silver_per_hour)}
                hint={`pada ${fishPerHour} ikan per jam`}
              />
            </div>
          ) : null}

          {rows.length === 0 && !loading ? (
            <Empty text="Belum ada data. Kalau ini muncul terus, jalankan npm run items:sync dulu supaya daftar ID ikan terisi." />
          ) : null}

          <div className="space-y-4">
            {rows.map((row) => (
              <div key={row.tier} className="card">
                <div className="mb-3 flex items-start gap-3">
                  <ItemIcon id={row.raw_item} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        T{row.tier} - {row.raw_name}
                      </span>
                      <span className={`chip ${STRATEGY_TONE[row.best]}`}>
                        {STRATEGY_LABEL[row.best]}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-neutral-400">{row.verdict}</p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-neutral-800 text-left text-xs uppercase tracking-wide text-neutral-500">
                        <th className="th">Strategi</th>
                        <th className="th">Item dijual</th>
                        <th className="th text-right">Harga pasar</th>
                        <th className="th">Kota</th>
                        <th className="th text-right">Ikan / output</th>
                        <th className="th text-right">Bersih per ikan</th>
                        <th className="th text-right">Silver / jam</th>
                      </tr>
                    </thead>
                    <tbody>
                      {row.strategies.map((s) => {
                        const isBest = s.strategy === row.best
                        return (
                          <tr
                            key={s.strategy}
                            className={`border-b border-neutral-900 ${
                              s.unavailable ? "opacity-45" : ""
                            } ${isBest ? "bg-emerald-500/5" : ""}`}
                          >
                            <td className="td">
                              <span className={`chip ${STRATEGY_TONE[s.strategy]}`}>
                                {STRATEGY_LABEL[s.strategy]}
                              </span>
                            </td>
                            <td className="td text-xs text-neutral-400">
                              {s.output_name}
                              {s.reason ? (
                                <div className="text-[11px] text-amber-500">{s.reason}</div>
                              ) : null}
                            </td>
                            <td className="td text-right">{full(s.output_price)}</td>
                            <td className="td text-xs text-neutral-400">{s.output_city}</td>
                            <td className="td text-right">{s.fish_per_output}</td>
                            <td
                              className={`td text-right font-medium ${
                                isBest ? "text-emerald-400" : "text-neutral-200"
                              }`}
                            >
                              {full(s.net_per_fish)}
                            </td>
                            <td className="td text-right text-neutral-400">
                              {money(s.silver_per_hour)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {row.warnings.length ? (
                  <ul className="mt-3 space-y-1 text-[11px] text-amber-500/90">
                    {row.warnings.map((w, i) => (
                      <li key={i}>- {w}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>

          {updatedAt ? (
            <p className="mt-4 text-xs text-neutral-600">
              Data pasar diperbarui {timeAgo(updatedAt)}.
            </p>
          ) : null}
        </section>
      </div>
    </main>
  )
}
