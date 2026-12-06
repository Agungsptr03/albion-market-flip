import { AODP_LIMITS, API_HOSTS, CACHE_TTL, type Region } from "@/lib/constants"
import { cache } from "@/lib/cache"
import { aodpLimiter, mapWithConcurrency, sleep } from "@/lib/limiter"
import { buildSnapshotHistory, buildSnapshotPrices } from "@/lib/albion/snapshot"

export type DataSource = "live" | "supabase" | "snapshot"

export type MarketRow = {
  item_id: string
  city: string
  quality: number
  sell_price_min: number
  sell_price_min_date: string
  sell_price_max?: number
  buy_price_max: number
  buy_price_max_date: string
  buy_price_min?: number
}

export type HistoryPoint = {
  item_count: number
  avg_price: number
  timestamp: string
}

export type HistoryRow = {
  item_id: string
  location: string
  quality: number
  data: HistoryPoint[]
}

export type FetchStats = {
  requests: number
  cacheHits: number
  retries: number
  failures: number
  durationMs: number
}

export type FetchControl = {
  forceSnapshot?: boolean
  allowSnapshotFallback?: boolean
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

class AodpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = "AodpError"
  }
}

async function fetchJson<T>(url: string, stats: FetchStats): Promise<T> {
  let attempt = 0

  for (;;) {
    const release = await aodpLimiter.acquire()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), AODP_LIMITS.timeoutMs)

    try {
      stats.requests++
      const res = await fetch(url, {
        headers: {
          "User-Agent": "albion-flip-web/2.0 (+https://github.com/Agungsptr03/albion-market-flip)",
          Accept: "application/json",
        },
        cache: "no-store",
        signal: controller.signal,
      })

      if (res.status === 429 || res.status >= 500) {
        throw new AodpError(`AODP merespons ${res.status}`, res.status)
      }
      if (!res.ok) {
        throw new AodpError(`AODP menolak permintaan (${res.status})`, res.status)
      }

      return (await res.json()) as T
    } catch (error) {
      const status = error instanceof AodpError ? error.status : undefined
      const retryable =
        status === 429 ||
        (status !== undefined && status >= 500) ||
        (error instanceof Error && error.name === "AbortError") ||
        error instanceof TypeError

      if (!retryable || attempt >= AODP_LIMITS.maxRetries) {
        stats.failures++
        throw error instanceof Error ? error : new Error(String(error))
      }

      attempt++
      stats.retries++
      const backoff = AODP_LIMITS.baseBackoffMs * 2 ** (attempt - 1) + Math.random() * 300
      await sleep(backoff)
    } finally {
      clearTimeout(timer)
      release()
    }
  }
}

export function newStats(): FetchStats {
  return { requests: 0, cacheHits: 0, retries: 0, failures: 0, durationMs: 0 }
}

function isEnvSnapshotForced(): boolean {
  return process.env.FORCE_SNAPSHOT_MODE === "true" || process.env.FORCE_SNAPSHOT_MODE === "1"
}

export async function fetchPrices(
  items: string[],
  cities: string[],
  qualities: number[],
  region: Region,
  stats: FetchStats = newStats(),
  control: FetchControl = {},
): Promise<{
  rows: MarketRow[]
  stats: FetchStats
  partialErrors: string[]
  source: DataSource
  fallbackReason: string | null
}> {
  const started = Date.now()
  const forceSnapshot = Boolean(control.forceSnapshot) || isEnvSnapshotForced()
  const allowFallback = control.allowSnapshotFallback ?? true

  if (forceSnapshot) {
    const rows = buildSnapshotPrices(items, cities, qualities, region)
    stats.durationMs += Date.now() - started
    return {
      rows,
      stats,
      partialErrors: [],
      source: "snapshot",
      fallbackReason: "Mode demo snapshot diaktifkan",
    }
  }

  const host = API_HOSTS[region]
  const groups = chunk([...items].sort(), 40)
  const partialErrors: string[] = []

  const sortedCities = [...cities].sort().join(",")
  const sortedQualities = [...qualities].sort().join(",")

  const batches = await mapWithConcurrency(
    groups,
    AODP_LIMITS.concurrency,
    async (group) => {
      const key = `prices:${region}:${group.join(",")}:${sortedCities}:${sortedQualities}`
      if (cache.ttlLeft(key) > 0) stats.cacheHits++

      try {
        return await cache.remember<MarketRow[]>(key, CACHE_TTL.prices, () => {
          const qs = new URLSearchParams({
            locations: sortedCities,
            qualities: sortedQualities,
          })
          const path = `/api/v2/stats/prices/${encodeURIComponent(group.join(","))}`
          return fetchJson<MarketRow[]>(`${host}${path}?${qs}`, stats)
        })
      } catch (error) {
        partialErrors.push(
          `${group[0]}..${group[group.length - 1]}: ${
            error instanceof Error ? error.message : "gagal"
          }`,
        )
        return [] as MarketRow[]
      }
    },
  )

  const liveRows = batches.flat()
  stats.durationMs += Date.now() - started

  if (liveRows.length === 0 && partialErrors.length > 0 && allowFallback) {
    return {
      rows: buildSnapshotPrices(items, cities, qualities, region),
      stats,
      partialErrors,
      source: "snapshot",
      fallbackReason:
        "API publik AODP sedang lambat atau tidak merespons, menampilkan data snapshot cadangan",
    }
  }

  return {
    rows: liveRows,
    stats,
    partialErrors,
    source: "live",
    fallbackReason: null,
  }
}

export async function fetchHistory(
  items: string[],
  cities: string[],
  qualities: number[],
  region: Region,
  days = 7,
  stats: FetchStats = newStats(),
  control: FetchControl = {},
): Promise<{
  rows: HistoryRow[]
  stats: FetchStats
  partialErrors: string[]
  source: DataSource
  fallbackReason: string | null
}> {
  const started = Date.now()
  const forceSnapshot = Boolean(control.forceSnapshot) || isEnvSnapshotForced()
  const allowFallback = control.allowSnapshotFallback ?? true

  if (forceSnapshot) {
    const rows = buildSnapshotHistory(items, cities, qualities, region, days, 24)
    stats.durationMs += Date.now() - started
    return {
      rows,
      stats,
      partialErrors: [],
      source: "snapshot",
      fallbackReason: "Mode demo snapshot diaktifkan",
    }
  }

  const host = API_HOSTS[region]
  const groups = chunk([...items].sort(), 20)
  const partialErrors: string[] = []

  const sortedCities = [...cities].sort().join(",")
  const sortedQualities = [...qualities].sort().join(",")
  const date = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)

  const batches = await mapWithConcurrency(
    groups,
    AODP_LIMITS.concurrency,
    async (group) => {
      const key = `history:${region}:${group.join(",")}:${sortedCities}:${sortedQualities}:${date}`
      if (cache.ttlLeft(key) > 0) stats.cacheHits++

      try {
        return await cache.remember<HistoryRow[]>(key, CACHE_TTL.history, () => {
          const qs = new URLSearchParams({
            locations: sortedCities,
            qualities: sortedQualities,
            date,
            "time-scale": "24",
          })
          const path = `/api/v2/stats/history/${encodeURIComponent(group.join(","))}`
          return fetchJson<HistoryRow[]>(`${host}${path}?${qs}`, stats)
        })
      } catch (error) {
        partialErrors.push(
          `history ${group[0]}: ${error instanceof Error ? error.message : "gagal"}`,
        )
        return [] as HistoryRow[]
      }
    },
  )

  const liveRows = batches.flat()
  stats.durationMs += Date.now() - started

  if (liveRows.length === 0 && partialErrors.length > 0 && allowFallback) {
    return {
      rows: buildSnapshotHistory(items, cities, qualities, region, days, 24),
      stats,
      partialErrors,
      source: "snapshot",
      fallbackReason:
        "API riwayat AODP sedang tidak merespons, menampilkan data snapshot cadangan",
    }
  }

  return {
    rows: liveRows,
    stats,
    partialErrors,
    source: "live",
    fallbackReason: null,
  }
}

export async function fetchHourlyHistory(
  items: string[],
  cities: string[],
  region: Region,
  days = 2,
  stats: FetchStats = newStats(),
  control: FetchControl = {},
): Promise<{
  rows: HistoryRow[]
  source: DataSource
  fallbackReason: string | null
}> {
  const started = Date.now()
  const forceSnapshot = Boolean(control.forceSnapshot) || isEnvSnapshotForced()
  const allowFallback = control.allowSnapshotFallback ?? true

  if (forceSnapshot) {
    const rows = buildSnapshotHistory(items, cities, [1], region, days, 1)
    stats.durationMs += Date.now() - started
    return {
      rows,
      source: "snapshot",
      fallbackReason: "Mode demo snapshot diaktifkan",
    }
  }

  const host = API_HOSTS[region]
  const groups = chunk([...items].sort(), 20)
  const date = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
  const sortedCities = [...cities].sort().join(",")
  let errorCount = 0

  const batches = await mapWithConcurrency(
    groups,
    AODP_LIMITS.concurrency,
    async (group) => {
      const key = `hourly:${region}:${group.join(",")}:${sortedCities}:${date}`
      if (cache.ttlLeft(key) > 0) stats.cacheHits++

      try {
        return await cache.remember<HistoryRow[]>(key, CACHE_TTL.prices * 4, () => {
          const qs = new URLSearchParams({
            locations: sortedCities,
            date,
            "time-scale": "1",
          })
          const path = `/api/v2/stats/history/${encodeURIComponent(group.join(","))}`
          return fetchJson<HistoryRow[]>(`${host}${path}?${qs}`, stats)
        })
      } catch {
        errorCount++
        return [] as HistoryRow[]
      }
    },
  )

  const liveRows = batches.flat()
  stats.durationMs += Date.now() - started

  if (liveRows.length === 0 && errorCount > 0 && allowFallback) {
    return {
      rows: buildSnapshotHistory(items, cities, [1], region, days, 1),
      source: "snapshot",
      fallbackReason:
        "API riwayat per jam AODP sedang tidak merespons, menampilkan data snapshot cadangan",
    }
  }

  return { rows: liveRows, source: "live", fallbackReason: null }
}