import { NextResponse } from "next/server"
import { STARTER_ITEMS } from "@/lib/constants"
import { fetchHistory, fetchHourlyHistory, newStats } from "@/lib/albion/client"
import { analyzeTrends, findDips } from "@/lib/domain/momentum"
import { checkRateLimitIp } from "@/lib/security"
import * as v from "@/lib/validate"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const maxDuration = 60

export async function GET(request: Request) {
  const rate = checkRateLimitIp(request, "trending", 30)
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: `Terlalu banyak permintaan. Coba lagi dalam ${rate.retryAfterSec} detik.` },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } },
    )
  }

  const { searchParams } = new URL(request.url)
  const forceSnapshot =
    searchParams.get("mode") === "snapshot" || v.bool(searchParams.get("demo"))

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
    const historyData =
      scale === 1
        ? await fetchHourlyHistory(items, cities, region, days, stats, {
            forceSnapshot,
            allowSnapshotFallback: true,
          })
        : await fetchHistory(items, cities, qualities, region, days, stats, {
            forceSnapshot,
            allowSnapshotFallback: true,
          })

    const signals = analyzeTrends(historyData.rows, {
      minAvgVolume,
      minAbsChangePct: minChange,
    })

    return NextResponse.json(
      {
        ok: true,
        region,
        data_source: historyData.source,
        fallback_reason: historyData.fallbackReason,
        scale_hours: scale,
        window_days: days,
        updated_at: new Date().toISOString(),
        diagnostics: {
          requests: stats.requests,
          cache_hits: stats.cacheHits,
          retries: stats.retries,
          duration_ms: stats.durationMs,
        },
        hype: signals
          .filter(
            (s) =>
              s.hype_score > 0 &&
              s.price_change_pct > 0 &&
              s.verdict !== "normal" &&
              s.verdict !== "anjlok",
          )
          .slice(0, limit),
        dips: findDips(signals, Math.min(limit, 30)),
        warnings: signals
          .filter((s) => s.verdict === "pump-tanpa-volume")
          .slice(0, 20),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=45, stale-while-revalidate=120",
        },
      },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal mengambil tren"
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}