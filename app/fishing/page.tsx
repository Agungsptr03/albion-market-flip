"use client"

import { useCallback, useEffect, useState } from "react"
import { full, money } from "@/lib/format"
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

type StrategyRow = {
  strategy: "raw" | "chop" | "sauce1"
  output_item: string
  output_name: string
  output_price: number
  output_city: string
  fish_per_output: number
  seaweed_per_output: number
  seaweed_cost_per_output: number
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
  best: "raw" | "chop" | "sauce1"
  advantage_vs_raw: number
  verdict: string
  warnings: string[]
}

const STRATEGY_LABEL: Record<string, string> = {
  raw: "Jual mentah",
  chop: "Cincang chops",
  sauce1: "Fish sauce",
}

const TIER_PRESETS: Record<string, number[]> = {
  "4-8": [4, 5, 6, 7, 8],
  "3-8": [3, 4, 5, 6, 7, 8],
  "5-8": [5, 6, 7, 8],
  "7-8": [7, 8],
}

export default function FishingPage() {
  const { region, demoMode } = usePreferences()

  const [tierKey, setTierKey] = useState<string>("4-8")
  const [habitat, setHabitat] = useState<"all" | "freshwater" | "saltwater">("all")
  const [premium, setPremium] = useState(true)
  const [instant, setInstant] = useState(false)
  const [spec, setSpec] = useState(25)
  const [fishPerHour, setFishPerHour] = useState(250)
  const [filterOpen, setFilterOpen] = useState(false)

  const [bait, setBait] = useState(0)
  const [rrr, setRrr] = useState(0.152)
  const [stationFee, setStationFee] = useState(0)

  const [rows, setRows] = useState<FishingRow[]>([])
  const [fallbackReason, setFallbackReason] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [updatedAt, setUpdatedAt] = useState("")

  const run = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const tiers = TIER_PRESETS[tierKey] ?? [4, 5, 6, 7, 8]
      const params = new URLSearchParams({
        region,
        demo: demoMode ? "1" : "0",
        tiers: tiers.join(","),
        habitat,
        premium: String(premium),
        instant: String(instant),
        spec: String(spec),
        fishPerHour: String(fishPerHour),
        bait: String(bait),
        rrr: String(rrr),
        stationFee: String(stationFee),
      })
      const res = await fetch(`/api/fishing?${params}`, { cache: "no-store" })
      const data = await res.json()
      if (!data.ok) {
        setError(data.error ?? "Gagal memuat valuasi perikanan")
        setRows([])
      } else {
        setRows(data.results ?? [])
        setFallbackReason((data.fallback_reason as string | null) ?? null)
        setUpdatedAt(data.updated_at ?? "")
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data")
    } finally {
      setLoading(false)
    }
  }, [region, demoMode, tierKey, habitat, premium, instant, spec, fishPerHour, bait, rrr, stationFee])

  useEffect(() => {
    void run()
  }, [run])

  const bestRow = rows
    .slice()
    .sort((a, b) => {
      const av = a.strategies.find((s) => s.strategy === a.best)?.silver_per_hour ?? 0
      const bv = b.strategies.find((s) => s.strategy === b.best)?.silver_per_hour ?? 0
      return bv - av
    })[0]

  const bestStrategy = bestRow?.strategies.find((s) => s.strategy === bestRow.best)

  return (
    <main className="mx-auto max-w-[1320px] px-4 pt-7 pb-10">
      <PageHeader
        title="Valuasi Perikanan"
        subtitle="Nilai bersih per satu ekor ikan antara jual mentah, cincang Chopped Fish, atau olah Basic Fish Sauce."
        updatedAt={updatedAt}
        loading={loading}
        onRefresh={() => void run()}
        actionLabel="Hitung ulang"
      />

      <FallbackNotice reason={fallbackReason} />
      {error ? <ErrorBanner message={error} /> : null}

      <MetricStrip
        items={[
          {
            label: "Tier tertinggi",
            value: bestRow ? `T${bestRow.tier} ${bestRow.raw_name}` : "-",
            sub: bestStrategy ? `${bestStrategy.output_city}` : "belum ada data",
            mono: false,
          },
          {
            label: "Strategi optimal",
            value: bestRow ? STRATEGY_LABEL[bestRow.best] : "-",
            sub: bestStrategy ? `${full(bestStrategy.net_per_fish)} silver / ekor` : "-",
            mono: false,
          },
          {
            label: "Estimasi per jam",
            value: bestStrategy ? money(bestStrategy.silver_per_hour) : "-",
            sub: `asumsi ${fishPerHour} tangkapan/jam`,
            tone: bestStrategy ? "positive" : "default",
          },
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented">
            {(["all", "freshwater", "saltwater"] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHabitat(h)}
                className={`segmented-item${habitat === h ? " active" : ""}`}
              >
                {h === "all" ? "Semua Perairan" : h === "freshwater" ? "Air Tawar" : "Air Laut"}
              </button>
            ))}
          </div>

          <select
            aria-label="Pilih rentang tier ikan"
            value={tierKey}
            onChange={(e) => setTierKey(e.target.value)}
            className="select-clean"
          >
            <option value="4-8">Tier T4 - T8</option>
            <option value="3-8">Semua T3 - T8</option>
            <option value="5-8">Tier T5 - T8</option>
            <option value="7-8">Hanya T7 - T8</option>
          </select>

          <select
            aria-label="Pilih level spesialisasi Cook"
            value={spec}
            onChange={(e) => setSpec(Number(e.target.value))}
            className="select-clean"
          >
            <option value={0}>Spec Cook 0 (Pemula)</option>
            <option value={25}>Spec Cook 25</option>
            <option value={50}>Spec Cook 50</option>
            <option value={100}>Spec Cook 100</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setFilterOpen(true)}
          className="btn-ghost"
        >
          Parameter
        </button>
      </div>

      {rows.length === 0 && !loading ? (
        <Empty text="Data ikan belum tersedia untuk saringan ini." />
      ) : (
        <>
          <div className="surface-panel hidden overflow-x-auto md:block">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="th">Ikan</th>
                  <th className="th text-right">Jual Mentah</th>
                  <th className="th text-right">Cincang Chops</th>
                  <th className="th text-right">Olah Fish Sauce</th>
                  <th className="th">Rekomendasi</th>
                  <th className="th text-right">Estimasi / Jam</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {rows.map((row) => {
                  const rawS = row.strategies.find((s) => s.strategy === "raw")
                  const chopS = row.strategies.find((s) => s.strategy === "chop")
                  const sauceS = row.strategies.find((s) => s.strategy === "sauce1")
                  const bestS = row.strategies.find((s) => s.strategy === row.best) ?? rawS

                  return (
                    <tr
                      key={row.tier}
                      className="group transition hover:bg-white/[0.025]"
                    >
                      <td className="td">
                        <div className="flex items-center gap-3">
                          <ItemIcon id={row.raw_item} size={28} />
                          <div>
                            <div className="flex items-center gap-1.5 font-medium text-[#EDEDEF]">
                              <span>{row.raw_name}</span>
                              <CopyButton text={row.raw_name} />
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#5E6573]">
                              Tier {row.tier} · {row.verdict}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div
                          className={
                            row.best === "raw" ? "font-medium text-[#34D399]" : "text-[#EDEDEF]"
                          }
                        >
                          {rawS ? full(rawS.net_per_fish) : "-"}
                        </div>
                        <div className="mt-0.5 font-sans text-[11px] text-[#5E6573]">
                          {rawS ? `${rawS.output_city}` : "-"}
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div
                          className={
                            row.best === "chop" ? "font-medium text-[#34D399]" : "text-[#8F96A3]"
                          }
                        >
                          {chopS ? full(chopS.net_per_fish) : "-"}
                        </div>
                        <div className="mt-0.5 font-sans text-[11px] text-[#5E6573]">
                          {chopS ? `chops @ ${full(chopS.output_price)}` : "-"}
                        </div>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        {sauceS && !sauceS.unavailable ? (
                          <>
                            <div
                              className={
                                row.best === "sauce1"
                                  ? "font-medium text-[#34D399]"
                                  : "text-[#8F96A3]"
                              }
                            >
                              {full(sauceS.net_per_fish)}
                            </div>
                            <div className="mt-0.5 font-sans text-[11px] text-[#5E6573]">
                              seaweed {full(sauceS.seaweed_cost_per_output)}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="text-[#5E6573]">
                              {sauceS ? full(sauceS.net_per_fish) : "-"}
                            </div>
                            <div className="mt-0.5 font-sans text-[11px] text-[#5E6573]">
                              butuh Spec lebih tinggi
                            </div>
                          </>
                        )}
                      </td>

                      <td className="td">
                        <span className="inline-flex items-center gap-2 text-xs text-[#EDEDEF]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                          <span>{STRATEGY_LABEL[row.best]}</span>
                        </span>
                      </td>

                      <td className="td text-right font-mono tabular-nums">
                        <div className="font-semibold text-[#EDEDEF]">
                          {bestS ? money(bestS.silver_per_hour) : "-"}
                        </div>
                        <div className="mt-0.5 font-sans text-[11px] text-[#5E6573]">
                          {fishPerHour} ekor/jam
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="grid gap-2.5 md:hidden">
            {rows.map((row) => {
              const rawS = row.strategies.find((s) => s.strategy === "raw")
              const chopS = row.strategies.find((s) => s.strategy === "chop")
              const sauceS = row.strategies.find((s) => s.strategy === "sauce1")
              const bestS = row.strategies.find((s) => s.strategy === row.best) ?? rawS

              return (
                <div key={row.tier} className="surface-panel p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ItemIcon id={row.raw_item} size={32} />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#EDEDEF]">
                          T{row.tier} {row.raw_name}
                        </div>
                        <div className="text-xs text-[#34D399]">
                          {STRATEGY_LABEL[row.best]}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono text-sm font-semibold tabular-nums text-[#EDEDEF]">
                      {bestS ? money(bestS.silver_per_hour) : "-"}/jam
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 border-t border-white/[0.06] pt-2.5 text-xs">
                    <div>
                      <div className="text-[11px] text-[#5E6573]">Mentah</div>
                      <div className="font-mono tabular-nums text-[#EDEDEF]">
                        {rawS ? full(rawS.net_per_fish) : "-"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5E6573]">Chops</div>
                      <div className="font-mono tabular-nums text-[#8F96A3]">
                        {chopS ? full(chopS.net_per_fish) : "-"}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-[#5E6573]">Sauce</div>
                      <div className="font-mono tabular-nums text-[#8F96A3]">
                        {sauceS && !sauceS.unavailable ? full(sauceS.net_per_fish) : "Terkunci"}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      <Drawer open={filterOpen} onClose={() => setFilterOpen(false)} title="Parameter Perikanan">
        <div className="space-y-1">
          <Field label={`Tangkapan rata-rata: ${fishPerHour} ekor/jam`}>
            <input
              type="range"
              min={30}
              max={600}
              step={10}
              value={fishPerHour}
              onChange={(e) => setFishPerHour(Number(e.target.value))}
              className="w-full accent-[#EDEDEF]"
            />
          </Field>

          <Field label="Biaya umpan per ekor (silver)">
            <input
              type="number"
              value={bait}
              min={0}
              onChange={(e) => setBait(Number(e.target.value))}
              className="input"
            />
          </Field>

          <Field
            label="Return rate crafting"
            hint="0.152 dasar, 0.367 kota bonus, 0.435 dengan Focus"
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

          <Field label="Biaya stasiun / 100 nutrition">
            <input
              type="number"
              value={stationFee}
              min={0}
              onChange={(e) => setStationFee(Number(e.target.value))}
              className="input"
            />
          </Field>

          <Toggle label="Akun Premium (pajak 4%)" checked={premium} onChange={setPremium} />
          <Toggle label="Jual instan ke Buy Order" checked={instant} onChange={setInstant} />
        </div>
      </Drawer>
    </main>
  )
}