import { createHash, timingSafeEqual } from "node:crypto"

/**
 * Verifikasi header Authorization: Bearer <secret> secara timing-safe.
 * Kedua nilai di-hash ke SHA-256 (32 byte) terlebih dahulu agar panjang
 * secret asli tidak bocor lewat selisih waktu eksekusi.
 */
export function timingSafeBearerCheck(
  authHeader: string | null | undefined,
  expectedSecret: string | undefined,
): boolean {
  if (!expectedSecret || expectedSecret.trim().length === 0) return false
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false

  const provided = authHeader.slice("Bearer ".length).trim()
  if (!provided) return false

  const hashA = createHash("sha256").update(provided).digest()
  const hashB = createHash("sha256").update(expectedSecret.trim()).digest()
  return timingSafeEqual(hashA, hashB)
}

function isPrivateOrReservedIpv4(host: string): boolean {
  const parts = host.split(".")
  if (parts.length !== 4) return false
  const octets = parts.map((p) => Number(p))
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false

  const [a, b] = octets
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  if (a >= 224) return true // multicast & reserved
  return false
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "metadata.google.internal"
  ) {
    return true
  }

  // IPv6 loopback, link-local, dan unique local address
  if (
    lower === "::1" ||
    lower === "::" ||
    lower.startsWith("fe80:") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("::ffff:")
  ) {
    return true
  }

  // Cegah representasi IP numerik tunggal atau oktal/hex seperti 2130706433 / 0x7f000001
  if (/^(0x[0-9a-f]+|\d+)$/i.test(lower)) return true

  return isPrivateOrReservedIpv4(lower)
}

/**
 * Validasi URL webhook keluar untuk mencegah Server-Side Request Forgery (SSRF).
 */
export function validateWebhookUrl(
  rawUrl: string,
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed.length > 512) {
    return { ok: false, error: "URL webhook kosong atau melebihi batas panjang" }
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: "Format URL webhook tidak valid" }
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Webhook wajib menggunakan protokol HTTPS" }
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "URL webhook tidak boleh memuat kredensial" }
  }

  if (isBlockedHostname(parsed.hostname)) {
    return { ok: false, error: "Host tujuan webhook tidak diizinkan" }
  }

  return { ok: true, url: parsed.toString() }
}

type IpWindow = { hits: number[]; updatedAt: number }

const globalIpRef = globalThis as unknown as {
  __albionIpLimiter?: Map<string, IpWindow>
}

const ipStore: Map<string, IpWindow> =
  globalIpRef.__albionIpLimiter ?? new Map<string, IpWindow>()
globalIpRef.__albionIpLimiter = ipStore

export function extractClientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim()
  if (realIp) return realIp.slice(0, 64)

  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first.slice(0, 64)
  }

  return "anonymous"
}

/**
 * Pembatas request berbasis IP per bucket endpoint (jendela 60 detik).
 */
export function checkRateLimitIp(
  request: Request,
  bucket: string,
  limitPerMinute = 30,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now()
  const windowMs = 60_000
  const key = `${bucket}:${extractClientIp(request)}`

  // Bersihkan entri kedaluwarsa bila tabel membesar
  if (ipStore.size > 2_000) {
    for (const [k, v] of ipStore.entries()) {
      if (now - v.updatedAt > windowMs) ipStore.delete(k)
    }
  }

  const entry = ipStore.get(key) ?? { hits: [], updatedAt: now }
  entry.hits = entry.hits.filter((ts) => now - ts < windowMs)
  entry.updatedAt = now

  if (entry.hits.length >= limitPerMinute) {
    const oldest = entry.hits[0] ?? now
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000))
    ipStore.set(key, entry)
    return { allowed: false, retryAfterSec }
  }

  entry.hits.push(now)
  ipStore.set(key, entry)
  return { allowed: true, retryAfterSec: 0 }
}