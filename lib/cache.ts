type Entry<T> = { value: T; expiresAt: number }

/**
 * Cache in-memory sederhana dengan TTL + single-flight dedupe.
 * Cocok untuk 1 instance server. Kalau nanti multi-instance (Vercel),
 * ganti backend-nya ke Upstash Redis dengan antarmuka yang sama.
 */
class TtlCache {
  private store = new Map<string, Entry<unknown>>()
  private inflight = new Map<string, Promise<unknown>>()

  get<T>(key: string): T | undefined {
    const hit = this.store.get(key)
    if (!hit) return undefined
    if (Date.now() > hit.expiresAt) {
      this.store.delete(key)
      return undefined
    }
    return hit.value as T
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs })
  }

  /**
   * Ambil dari cache, atau jalankan loader. Kalau ada beberapa request
   * bersamaan untuk key yang sama, hanya satu yang benar-benar fetch.
   */
  async remember<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    const cached = this.get<T>(key)
    if (cached !== undefined) return cached

    const running = this.inflight.get(key)
    if (running) return running as Promise<T>

    const promise = loader()
      .then((value) => {
        this.set(key, value, ttlMs)
        return value
      })
      .finally(() => {
        this.inflight.delete(key)
      })

    this.inflight.set(key, promise)
    return promise
  }

  /** Sisa umur cache dalam ms (untuk menghitung cooldown di UI). */
  ttlLeft(key: string): number {
    const hit = this.store.get(key)
    if (!hit) return 0
    return Math.max(0, hit.expiresAt - Date.now())
  }

  clear(prefix?: string): void {
    if (!prefix) {
      this.store.clear()
      return
    }
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) this.store.delete(key)
    }
  }

  get size(): number {
    return this.store.size
  }
}

const globalRef = globalThis as unknown as { __albionCache?: TtlCache }

export const cache: TtlCache = globalRef.__albionCache ?? new TtlCache()
globalRef.__albionCache = cache
