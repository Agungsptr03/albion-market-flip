import { NextResponse } from "next/server"
import { aodpLimiter } from "@/lib/limiter"
import { cache } from "@/lib/cache"
import { probeSupabaseStatus } from "@/lib/supabase/server"
import { catalog } from "@/lib/items/catalog"

export const dynamic = "force-dynamic"

export async function GET() {
  const supabaseStatus = await probeSupabaseStatus()

  return NextResponse.json({
    ok: true,
    time: new Date().toISOString(),
    persistence: supabaseStatus,
    fallback_ready: true,
    catalog_size: catalog().length,
    cache_entries: cache.size,
    api_quota: aodpLimiter.snapshot(),
  })
}