"use client"

import type { ReactNode } from "react"
import { itemIconUrl } from "@/lib/constants"

export function SummaryCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string
  value: string
  hint?: string
  tone?: "default" | "good" | "warn"
}) {
  const toneClass =
    tone === "good"
      ? "text-emerald-400"
      : tone === "warn"
        ? "text-amber-400"
        : "text-neutral-100"

  return (
    <div className="card">
      <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${toneClass}`}>{value}</div>
      {hint ? <div className="mt-1 text-xs text-neutral-500">{hint}</div> : null}
    </div>
  )
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string
  children: ReactNode
  hint?: string
}) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-xs font-medium text-neutral-400">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-neutral-600">{hint}</span> : null}
    </label>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label className="mb-3 flex cursor-pointer items-center gap-2 text-sm text-neutral-300">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-amber-500"
      />
      {label}
    </label>
  )
}

const FLAG_TONE: Record<string, string> = {
  "volume-tipis": "bg-amber-500/15 text-amber-400",
  "tanpa-data-volume": "bg-neutral-700/40 text-neutral-400",
  "harga-beli-basi": "bg-orange-500/15 text-orange-400",
  "harga-jual-basi": "bg-orange-500/15 text-orange-400",
  "margin-tidak-wajar": "bg-red-500/15 text-red-400",
  "harga-terlalu-murah": "bg-red-500/15 text-red-400",
  "black-market": "bg-purple-500/15 text-purple-400",
}

export function Flag({ name }: { name: string }) {
  return (
    <span className={`chip mr-1 ${FLAG_TONE[name] ?? "bg-neutral-700/40 text-neutral-300"}`}>
      {name}
    </span>
  )
}

export function ItemIcon({ id, size = 32 }: { id: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={itemIconUrl(id, size * 2)}
      alt={id}
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 rounded bg-neutral-800"
    />
  )
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mb-4 rounded-xl border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-300">
      {message}
    </div>
  )
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-neutral-800 px-6 py-16 text-center text-sm text-neutral-500">
      {text}
    </div>
  )
}
