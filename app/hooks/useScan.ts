"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { Opportunity } from "@/lib/domain/arbitrage"

export type ScanParams = Record<string, string | number | boolean>

export type Diagnostics = {
  requests: number
  cache_hits: number
  retries: number
  failures: number
  duration_ms: number
  api_quota: {
    usedLastMinute: number
    limitPerMinute: number
    usedLastFiveMinutes: number
    limitPerFiveMinutes: number
    active: number
    queued: number
  }
  partial_errors: string[]
}

/**
 * Hook scan dengan cooldown, auto-refresh adaptif, dan pembatalan request.
 *
 * Perbaikan dibanding versi lama (setInterval polos):
 * - klik beruntun tidak menumpuk request (AbortController + cooldown)
 * - polling berhenti saat tab tidak terlihat, lanjut lagi saat kembali aktif
 * - interval melar otomatis kalau server sedang error (backoff)
 */
export function useScan(params: ScanParams, refreshMs = 30_000) {
  const [rows, setRows] = useState<Opportunity[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const cooldownUntil = useRef(0)
  const failStreak = useRef(0)
  const paramsRef = useRef(params)
  paramsRef.current = params

  const load = useCallback(async (force = false) => {
    const now = Date.now()
    if (!force && now < cooldownUntil.current) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setLoading(true)
    setError(null)

    try {
      const qs = new URLSearchParams(
        Object.entries(paramsRef.current).map(([k, val]) => [
          k,
          typeof val === "boolean" ? (val ? "1" : "0") : String(val),
        ]),
      )
      const res = await fetch(`/api/scan?${qs}`, {
        cache: "no-store",
        signal: controller.signal,
      })
      const json = await res.json()
      if (!json.ok) throw new Error(json.error ?? "Gagal memuat data")

      setRows(json.opportunities as Opportunity[])
      setUpdatedAt(json.updated_at as string)
      setDiagnostics(json.diagnostics as Diagnostics)
      failStreak.current = 0

      const cd = Number(json.next_scan_after_ms ?? 10_000)
      cooldownUntil.current = Date.now() + cd
      setCooldown(cd)
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return
      failStreak.current = Math.min(failStreak.current + 1, 5)
      setError(e instanceof Error ? e.message : "Terjadi kesalahan")
    } finally {
      setLoading(false)
    }
  }, [])

  // Hitung mundur cooldown untuk label tombol.
  useEffect(() => {
    if (cooldown <= 0) return
    const id = setInterval(() => {
      const left = Math.max(0, cooldownUntil.current - Date.now())
      setCooldown(left)
      if (left === 0) clearInterval(id)
    }, 250)
    return () => clearInterval(id)
  }, [cooldown])

  // Auto refresh: berhenti saat tab disembunyikan, backoff saat error beruntun.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>

    const tick = () => {
      const delay = refreshMs * 2 ** failStreak.current
      timer = setTimeout(async () => {
        if (document.visibilityState === "visible") await load()
        tick()
      }, delay)
    }

    void load(true)
    tick()

    const onVisible = () => {
      if (document.visibilityState === "visible") void load()
    }
    document.addEventListener("visibilitychange", onVisible)

    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisible)
      abortRef.current?.abort()
    }
  }, [load, refreshMs])

  return {
    rows,
    loading,
    error,
    updatedAt,
    diagnostics,
    cooldownMs: cooldown,
    canScan: cooldown <= 0 && !loading,
    scan: () => load(true),
  }
}
