import { createClient, type SupabaseClient } from "@supabase/supabase-js"

/**
 * Klien Supabase khusus sisi server.
 *
 * Memakai service role key sehingga MELEWATI Row Level Security.
 * Jangan pernah mengimpor file ini dari komponen client ("use client").
 *
 * Kalau environment variable belum diisi, fungsi mengembalikan null dan
 * aplikasi tetap jalan tanpa fitur riwayat/alert.
 */

let cached: SupabaseClient | null = null

function readEnv(): { url: string; key: string } | null {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? ""
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? ""

  if (!url || !key) return null
  return { url, key }
}

/** true kalau Supabase sudah dikonfigurasi. */
export function hasSupabase(): boolean {
  return readEnv() !== null
}

/** Ambil klien Supabase, atau null kalau belum dikonfigurasi. */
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
    },
  })

  return cached
}
