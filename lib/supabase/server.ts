import { createClient, type SupabaseClient } from "@supabase/supabase-js"

const SUPABASE_TIMEOUT_MS = 3_500

let cached: SupabaseClient | null = null
let healthCache: { status: "connected" | "unreachable"; checkedAt: number } | null = null

function readEnv(): { url: string; key: string } | null {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? ""
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? ""

  if (!url || !key) return null
  return { url, key }
}

export function hasSupabase(): boolean {
  return readEnv() !== null
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS)

  try {
    return await fetch(input, {
      ...init,
      signal: init?.signal ?? controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}

export function getServiceSupabase(): SupabaseClient | null {
  if (cached) return cached

  const env = readEnv()
  if (!env) return null

  cached = createClient(env.url, env.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: { "x-application-name": "albion-flip-v2" },
      fetch: fetchWithTimeout,
    },
  })

  return cached
}

/**
 * Cek status aktual Supabase (mendeteksi apakah instance free tier sedang paused)
 * dengan hasil di-cache selama 60 detik agar ringan.
 */
export async function probeSupabaseStatus(): Promise<
  "connected" | "unreachable" | "unconfigured"
> {
  const supabase = getServiceSupabase()
  if (!supabase) return "unconfigured"

  const now = Date.now()
  if (healthCache && now - healthCache.checkedAt < 60_000) {
    return healthCache.status
  }

  try {
    const { error } = await supabase.from("opportunities").select("id").limit(1)
    const status = error ? "unreachable" : "connected"
    healthCache = { status, checkedAt: now }
    return status
  } catch {
    healthCache = { status: "unreachable", checkedAt: now }
    return "unreachable"
  }
}