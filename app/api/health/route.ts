import { NextResponse } from "next/server"
import { aodpLimiter } from "@/lib/limiter"
import { cache } from "@/lib/cache"
import { hasSupabase } from "@/lib/supabase/server"
import { catalog } from "@/lib/items/catalog"

export const dynamic = "force-dynamic"

/** GET /api/health - cek konfigurasi & kuota tanpa memanggil API Albion. */
export async function GET() {
  return NextResponse.json({
    ok: true,
    time: new Date().toISOString(),
    supabase: hasSupabase(),
    discord_webhook: Boolean(process.env.DISCORD_WEBHOOK_URL),
    cron_secret: Boolean(process.env.CRON_SECRET),
    catalog_size: catalog().length,
    cache_entries: cache.size,
    api_quota: aodpLimiter.snapshot(),
  })
}
