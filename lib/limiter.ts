import { AODP_LIMITS } from "@/lib/constants"

class RateLimiter {
  private minuteHits: number[] = []
  private fiveMinHits: number[] = []
  private active = 0
  private queue: Array<() => void> = []

  constructor(
    private readonly concurrency: number,
    private readonly perMinute: number,
    private readonly perFiveMinutes: number,
    private readonly maxQueue: number = 40,
  ) {}

  private prune(now: number) {
    this.minuteHits = this.minuteHits.filter((t) => now - t < 60_000)
    this.fiveMinHits = this.fiveMinHits.filter((t) => now - t < 300_000)
  }

  private waitMs(now: number): number {
    this.prune(now)
    const waits: number[] = []
    if (this.minuteHits.length >= this.perMinute) {
      waits.push(60_000 - (now - this.minuteHits[0]))
    }
    if (this.fiveMinHits.length >= this.perFiveMinutes) {
      waits.push(300_000 - (now - this.fiveMinHits[0]))
    }
    return waits.length ? Math.max(...waits) : 0
  }

  async acquire(): Promise<() => void> {
    if (this.active >= this.concurrency) {
      if (this.queue.length >= this.maxQueue) {
        throw new Error("Antrean kuota upstream penuh, beralih ke fallback")
      }
      await new Promise<void>((resolve) => this.queue.push(resolve))
    }
    this.active++

    for (;;) {
      const wait = this.waitMs(Date.now())
      if (wait <= 0) break
      await sleep(Math.min(wait, 2_000))
    }

    const now = Date.now()
    this.minuteHits.push(now)
    this.fiveMinHits.push(now)

    let released = false
    return () => {
      if (released) return
      released = true
      this.active--
      const next = this.queue.shift()
      if (next) next()
    }
  }

  snapshot() {
    this.prune(Date.now())
    return {
      active: this.active,
      queued: this.queue.length,
      usedLastMinute: this.minuteHits.length,
      limitPerMinute: this.perMinute,
      usedLastFiveMinutes: this.fiveMinHits.length,
      limitPerFiveMinutes: this.perFiveMinutes,
    }
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const globalLimiterRef = globalThis as unknown as { __albionLimiter?: RateLimiter }

export const aodpLimiter: RateLimiter =
  globalLimiterRef.__albionLimiter ??
  new RateLimiter(
    AODP_LIMITS.concurrency,
    AODP_LIMITS.perMinute,
    AODP_LIMITS.perFiveMinutes,
    AODP_LIMITS.maxQueue,
  )

globalLimiterRef.__albionLimiter = aodpLimiter

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor++
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  })

  await Promise.all(runners)
  return results
}