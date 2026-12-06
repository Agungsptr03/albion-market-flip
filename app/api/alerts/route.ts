import { NextResponse } from "next/server"
import { API_HOSTS } from "@/lib/constants"
import { timingSafeBearerCheck, validateWebhookUrl } from "@/lib/security"
import { getServiceSupabase } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

function authorized(request: Request): boolean {
  return timingSafeBearerCheck(
    request.headers.get("authorization"),
    process.env.ADMIN_TOKEN,
  )
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Tidak diizinkan" }, { status: 401 })
  }
  const supabase = getServiceSupabase()
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase belum dikonfigurasi" }, { status: 503 })
  }

  const { data, error } = await supabase
    .from("alerts")
    .select("*")
    .order("created_at", { ascending: false })

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, count: data?.length ?? 0, alerts: data })
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Tidak diizinkan" }, { status: 401 })
  }
  const supabase = getServiceSupabase()
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase belum dikonfigurasi" }, { status: 503 })
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid" }, { status: 400 })
  }

  let webhookUrl: string | null = null
  if (body.webhook_url !== undefined && body.webhook_url !== null && String(body.webhook_url).trim() !== "") {
    const check = validateWebhookUrl(String(body.webhook_url))
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400 })
    }
    webhookUrl = check.url
  }

  const rawRegion = String(body.region ?? "east").toLowerCase()
  const region = rawRegion in API_HOSTS ? rawRegion : "east"

  const rawItems = Array.isArray(body.item_ids)
    ? body.item_ids
        .map((id) => String(id).trim().toUpperCase())
        .filter((id) => /^[A-Z0-9_@]{3,64}$/.test(id))
        .slice(0, 400)
    : []

  const payload = {
    label: String(body.label ?? "Alert tanpa nama").trim().slice(0, 100) || "Alert tanpa nama",
    region,
    item_ids: rawItems,
    min_profit: Math.round(clampFinite(body.min_profit, 5000, 0, 100_000_000)),
    min_margin_pct: clampFinite(body.min_margin_pct, 0, 0, 1000),
    min_daily_volume: Math.round(clampFinite(body.min_daily_volume, 20, 0, 1_000_000)),
    webhook_url: webhookUrl,
    channel: ["discord", "telegram", "generic"].includes(String(body.channel))
      ? String(body.channel)
      : "discord",
    cooldown_minutes: Math.round(clampFinite(body.cooldown_minutes, 30, 5, 10_080)),
    enabled: body.enabled !== false,
  }

  const { data, error } = await supabase.from("alerts").insert(payload).select().single()
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, alert: data })
}

export async function DELETE(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Tidak diizinkan" }, { status: 401 })
  }
  const supabase = getServiceSupabase()
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase belum dikonfigurasi" }, { status: 503 })
  }

  const idRaw = new URL(request.url).searchParams.get("id")
  const id = Number(idRaw)
  if (!idRaw || !Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ ok: false, error: "Parameter id numerik wajib diisi" }, { status: 400 })
  }

  const { error } = await supabase.from("alerts").delete().eq("id", id)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, deleted: id })
}