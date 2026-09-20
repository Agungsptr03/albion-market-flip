import { NextResponse } from "next/server"
import { fetchHistory, fetchPrices, newStats } from "@/lib/albion/client"
import { buildLiquidityMap, findOpportunities } from "@/lib/domain/arbitrage"
import { analyzeTrends } from "@/lib/domain/momentum"
import {
  buildDiscordPayload,
  isOnCooldown,
  matchOpportunities,
  plainTextSummary,
  sendWebhook,
  type AlertRow,
} from "@/lib/domain/alerts"
import { getServiceSupabase } from "@/lib/supabase/server"
import { CITIES, STARTER_ITEMS, type Region } from "@/lib/constants"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/**
 * Cron: evaluasi semua alert aktif, kirim notifikasi, simpan riwayat harga
 * dan sinyal tren.
 *
 * Dipanggil oleh Vercel Cron (otomatis mengirim header Authorization) atau
 * manual dengan ?secret=<CRON_SECRET>.
 */
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false

  const header = request.headers.get("authorization") ?? ""
  if (header === `Bearer ${secret}`) return true

  return new URL(request.url).searchParams.get("secret") === secret
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Tidak diizinkan" }, { status: 401 })
  }

  const supabase = getServiceSupabase()
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Supabase belum dikonfigurasi" },
      { status: 503 },
    )
  }

  const { data: alertRows, error } = await supabase
    .from("alerts")
    .select("*")
    .eq("enabled", true)

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }

  const alerts = (alertRows ?? []) as AlertRow[]
  const active = alerts.filter((a) => !isOnCooldown(a))

  if (!active.length) {
    return NextResponse.json({ ok: true, evaluated: 0, sent: 0, note: "semua alert masih cooldown" })
  }

  const stats = newStats()
  const results: Array<Record<string, unknown>> = []
  let sent = 0

  // Kelompokkan per region supaya tidak fetch berulang.
  const byRegion = new Map<string, AlertRow[]>()
  for (const alert of active) {
    const list = byRegion.get(alert.region) ?? []
    list.push(alert)
    byRegion.set(alert.region, list)
  }

  for (const [region, group] of byRegion) {
    const items = [
      ...new Set(group.flatMap((a) => (a.item_ids?.length ? a.item_ids : STARTER_ITEMS))),
    ].slice(0, 400)

    const [priceResult, historyResult] = await Promise.all([
      fetchPrices(items, [...CITIES], [1], region as Region, stats),
      fetchHistory(items, [...CITIES], [1], region as Region, 7, stats),
    ])

    const liquidity = buildLiquidityMap(historyResult.rows)
    const opportunities = findOpportunities(priceResult.rows, {
      premium: true,
      minProfit: 1,
      maxBuyAgeHours: 6,
      maxSellAgeHours: 12,
      buyCities: [...CITIES],
      sellCities: [...CITIES],
      liquidity,
    })

    // Simpan riwayat harga untuk analisis tren jangka panjang.
    const historyPayload = historyResult.rows.flatMap((row) =>
      (row.data ?? []).slice(-3).map((point) => ({
        region,
        item_id: row.item_id,
        city: row.location,
        quality: row.quality ?? 1,
        avg_price: point.avg_price,
        item_count: point.item_count,
        bucket: point.timestamp,
      })),
    )
    if (historyPayload.length) {
      await supabase
        .from("price_history")
        .upsert(historyPayload.slice(0, 2000), {
          onConflict: "region,item_id,city,quality,bucket",
          ignoreDuplicates: true,
        })
    }

    // Simpan sinyal tren.
    const signals = analyzeTrends(historyResult.rows, { minAvgVolume: 10, minAbsChangePct: 10 })
    if (signals.length) {
      await supabase.from("trend_signals").insert(
        signals.slice(0, 200).map((s) => ({
          region,
          item_id: s.item,
          city: s.city,
          quality: s.quality,
          latest_price: s.latest_price,
          avg_price: s.avg_price,
          price_change_pct: s.price_change_pct,
          volume_change_pct: s.volume_change_pct,
          z_score: s.z_score,
          hype_score: s.hype_score,
          verdict: s.verdict,
        })),
      )
    }

    for (const alert of group) {
      const matches = matchOpportunities(alert, opportunities)
      if (!matches.length) {
        results.push({ alert: alert.label, matches: 0, sent: false })
        continue
      }

      const payload = buildDiscordPayload(alert, matches, process.env.NEXT_PUBLIC_APP_URL)
      const delivery = await sendWebhook(alert, payload, plainTextSummary(alert, matches))

      if (delivery.ok) {
        sent++
        await supabase
          .from("alerts")
          .update({ last_fired_at: new Date().toISOString() })
          .eq("id", alert.id)

        await supabase.from("alert_log").insert({
          alert_id: alert.id,
          item_id: matches[0].item,
          payload: { count: matches.length, top: matches.slice(0, 5) },
        })
      }

      results.push({
        alert: alert.label,
        matches: matches.length,
        sent: delivery.ok,
        error: delivery.error,
      })
    }
  }

  return NextResponse.json({
    ok: true,
    evaluated: active.length,
    sent,
    diagnostics: { requests: stats.requests, cache_hits: stats.cacheHits, duration_ms: stats.durationMs },
    results,
  })
}
