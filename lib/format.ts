/** Pemformat angka & waktu untuk tampilan. Semua dalam bahasa Indonesia. */

const FULL = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 })

/** Angka penuh dengan pemisah ribuan: 1.234.567 */
export function full(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-"
  return FULL.format(Math.round(value))
}

/** Angka ringkas: 1,2 jt / 45,3 rb */
export function money(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-"
  const abs = Math.abs(value)
  const sign = value < 0 ? "-" : ""

  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)} M`
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)} jt`
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)} rb`
  return `${sign}${Math.round(abs)}`
}

/** Persentase: 12,4% */
export function pct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-"
  return `${value.toFixed(1)}%`
}

/** Umur data dalam jam menjadi label yang mudah dibaca. */
export function freshness(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours)) return "tidak diketahui"
  if (hours < 1) return `${Math.round(hours * 60)} menit`
  if (hours < 24) return `${hours.toFixed(1)} jam`
  return `${Math.floor(hours / 24)} hari`
}

/** Warna chip untuk umur data. */
export function freshnessTone(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours)) return "bg-neutral-700/40 text-neutral-400"
  if (hours <= 2) return "bg-emerald-500/15 text-emerald-400"
  if (hours <= 8) return "bg-lime-500/15 text-lime-400"
  if (hours <= 24) return "bg-amber-500/15 text-amber-400"
  return "bg-red-500/15 text-red-400"
}

/** "Diperbarui 3 menit lalu" dari sebuah timestamp ISO. */
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "belum pernah diperbarui"
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return "belum pernah diperbarui"

  const seconds = Math.max(0, Math.round((Date.now() - ts) / 1000))
  if (seconds < 10) return "baru saja diperbarui"
  if (seconds < 60) return `diperbarui ${seconds} detik lalu`
  if (seconds < 3600) return `diperbarui ${Math.round(seconds / 60)} menit lalu`
  if (seconds < 86400) return `diperbarui ${Math.round(seconds / 3600)} jam lalu`
  return `diperbarui ${Math.round(seconds / 86400)} hari lalu`
}

/** Durasi milidetik menjadi "1,2 detik". */
export function duration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "-"
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(1)} detik`
}
