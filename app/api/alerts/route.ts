import { NextResponse } from "next/server"
import { getServiceSupabase } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

/**
 * CRUD alert. Dilindungi ADMIN_TOKEN karena berisi webhook URL.
 * Kirim header: Authorization: Bearer <ADMIN_TOKEN>
 */
function authorized(request: Request): boolean {
  const token = process.env.ADMIN_TOKEN
  if (!token) return false
  const header = request.headers.get("authorization") ?? ""
  return header === `Bearer ${token}`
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

  const payload = {
    label: String(body.label ?? "Alert tanpa nama").slice(0, 100),
    region: String(body.region ?? "east"),
    item_ids: Array.isArray(body.item_ids) ? (body.item_ids as string[]).slice(0, 400) : [],
    min_profit: Number(body.min_profit ?? 5000),
    min_margin_pct: Number(body.min_margin_pct ?? 0),
    min_daily_volume: Number(body.min_daily_volume ?? 20),
    webhook_url: body.webhook_url ? String(body.webhook_url) : null,
    channel: ["discord", "telegram", "generic"].includes(String(body.channel))
      ? String(body.channel)
      : "discord",
    cooldown_minutes: Number(body.cooldown_minutes ?? 30),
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

  const id = new URL(request.url).searchParams.get("id")
  if (!id) return NextResponse.json({ ok: false, error: "Parameter id wajib" }, { status: 400 })

  const { error } = await supabase.from("alerts").delete().eq("id", Number(id))
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, deleted: Number(id) })
}
