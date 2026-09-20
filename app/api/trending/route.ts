import { NextResponse } from "next/server"
import { CITIES, STARTER_ITEMS } from "@/lib/constants"
import { fetchHistory, fetchHourlyHistory, newStats } from "@/lib/albion/client"
import { analyzeTrends, findDips } from "@/lib/domain/momentum"
import * as v from "@/lib/validate"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const maxDuration = 60

/**
 * GET /api/trending
 * Mengembalikan item yang sedang "booming/hype", plus item yang harganya anjlok
 * (kandidat borong murah).
 *
 * scale=24 -> tren harian (default), scale=1 -> momentum per jam.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)

  const region = v.region(searchParams.get("region"))
  const items = v.itemList(searchParams.get("items"), STARTER_ITEMS)
  const cities = v.cityList(searchParams.get("cities"))
  const qualities = v.qualityList(searchParams.get("qualities"))
  const scale = v.num(searchParams.get("scale"), 24, 1, 24)
  const days = v.num(searchParams.get("days"), scale === 1 ? 2 : 7, 1, 30)
  const minAvgVolume = v.num(searchParams.get("minVolume"), 5, 0, 100_000)
  const minChange = v.num(searchParams.get("minChange"), 8, 0, 1000)
  const limit = v.num(searchParams.get("limit"), 50, 1, 300)

  const stats = newStats()

  try {
    const rows =
      scale === 1
        ? await fetchHourlyHistory(items, cities, region, days, stats)
        : (await fetchHistory(items, cities, qualities, region, days, stats)).rows

    const signals = analyzeTrends(rows, {
      minAvgVolume,
      minAbsChangePct: minChange,
    })

    return NextResponse.json({
      ok: true,
      region,
      scale_hours: scale,
      window_days: days,
      updated_at: new Date().toISOString(),
      diagnostics: {
        requests: stats.requests,
        cache_hits: stats.cacheHits,
        retries: stats.retries,
        duration_ms: stats.durationMs,
      },
      hype: signals.filter((s) => s.hype_score > 0).slice(0, limit),
      dips: findDips(signals, Math.min(limit, 30)),
      warnings: signals
        .filter((s) => s.verdict === "pump-tanpa-volume")
        .slice(0, 20),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal mengambil tren"
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
