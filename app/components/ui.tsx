"use client"

import { useState, type ReactNode } from "react"
import { itemIconUrl } from "@/lib/constants"
import { timeAgo } from "@/lib/format"

export type MetricItem = {
  label: string
  value: string
  sub?: string
  tone?: "default" | "positive"
  mono?: boolean
}

export function PageHeader({
  title,
  subtitle,
  updatedAt,
  loading,
  cooldownMs = 0,
  onRefresh,
  actionLabel = "Perbarui",
}: {
  title: string
  subtitle: string
  updatedAt?: string | null
  loading?: boolean
  cooldownMs?: number
  onRefresh: () => void
  actionLabel?: string
}) {
  const disabled = Boolean(loading) || cooldownMs > 0

  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[#EDEDEF] sm:text-xl">
          {title}
        </h1>
        <p className="mt-0.5 text-xs text-[#8F96A3]">{subtitle}</p>
      </div>

      <div className="flex items-center gap-3">
        {updatedAt ? (
          <span className="text-[11px] text-[#5E6573]">{timeAgo(updatedAt)}</span>
        ) : null}
        <button
          type="button"
          onClick={onRefresh}
          disabled={disabled}
          className="btn-ghost h-8 px-3 text-xs"
        >
          {loading
            ? "Memuat..."
            : cooldownMs > 0
              ? `Tunggu ${Math.ceil(cooldownMs / 1000)}d`
              : actionLabel}
        </button>
      </div>
    </div>
  )
}

export function MetricStrip({ items }: { items: MetricItem[] }) {
  const gridCols =
    items.length === 3 ? "sm:grid-cols-3" : "grid-cols-2 lg:grid-cols-4"

  return (
    <section
      className={`surface-panel mb-5 grid divide-y divide-white/[0.07] sm:divide-x sm:divide-y-0 ${gridCols}`}
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0 px-4 py-3">
          <div className="text-[11px] text-[#8F96A3]">{item.label}</div>
          <div
            className={`mt-1 truncate text-base font-semibold tracking-tight ${
              item.mono !== false ? "font-mono tabular-nums" : "font-sans"
            } ${item.tone === "positive" ? "text-[#34D399]" : "text-[#EDEDEF]"}`}
          >
            {item.value}
          </div>
          {item.sub ? (
            <div className="mt-0.5 truncate text-[11px] text-[#5E6573]">
              {item.sub}
            </div>
          ) : null}
        </div>
      ))}
    </section>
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
    <label className="mb-3.5 block">
      <span className="mb-1.5 block text-xs font-medium text-[#8F96A3]">
        {label}
      </span>
      {children}
      {hint ? (
        <span className="mt-1 block text-[11px] leading-snug text-[#5E6573]">
          {hint}
        </span>
      ) : null}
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
    <label className="mb-2 flex cursor-pointer select-none items-center justify-between gap-2 rounded-md border border-white/[0.07] bg-[#090A0D] px-3 py-2 text-xs text-[#8F96A3] transition hover:border-white/15 hover:text-[#EDEDEF]">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 rounded accent-[#EDEDEF]"
      />
    </label>
  )
}

export function Flag({ name }: { name: string }) {
  return (
    <span className="chip mr-1 border border-white/[0.08] bg-white/[0.03] text-[#8F96A3]">
      {name}
    </span>
  )
}

export function ItemIcon({ id, size = 28 }: { id: string; size?: number }) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex shrink-0 items-center justify-center rounded border border-white/[0.07] bg-[#14171F] font-mono text-[10px] text-[#8F96A3]"
      >
        {id.slice(0, 2)}
      </div>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={itemIconUrl(id, size * 2)}
      alt={id}
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className="shrink-0 rounded bg-[#14171F] object-contain"
    />
  )
}

export function FallbackNotice({ reason }: { reason?: string | null }) {
  if (!reason) return null
  return (
    <div className="mb-4 flex items-center gap-2 rounded-md border border-[#FBBF24]/20 bg-[#FBBF24]/[0.04] px-3 py-2 text-xs text-[#8F96A3]">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#FBBF24]" />
      <span>{reason}</span>
    </div>
  )
}

export function CopyButton({
  text,
  label,
}: {
  text: string
  label?: string
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch {
      // Abaikan bila clipboard dibatasi
    }
  }

  if (label) {
    return (
      <button
        type="button"
        onClick={(e) => void handleCopy(e)}
        className="inline-flex items-center gap-1 rounded border border-white/[0.1] bg-[#14171F] px-2 py-0.5 text-[11px] font-medium text-[#8F96A3] transition hover:border-white/20 hover:text-[#EDEDEF]"
      >
        {copied ? "Tersalin" : label}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={(e) => void handleCopy(e)}
      title={`Salin "${text}"`}
      aria-label={`Salin ${text}`}
      className="inline-flex h-5 w-5 items-center justify-center rounded text-[#5E6573] opacity-0 transition hover:bg-white/[0.06] hover:text-[#EDEDEF] focus:opacity-100 group-hover:opacity-100"
    >
      {copied ? (
        <svg className="h-3.5 w-3.5 text-[#34D399]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      ) : (
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path strokeLinecap="round" d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
        </svg>
      )}
    </button>
  )
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mb-4 rounded-md border border-[#F87171]/25 bg-[#F87171]/[0.05] px-3.5 py-2.5 text-xs text-[#F87171]">
      {message}
    </div>
  )
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="surface-panel px-6 py-12 text-center text-xs text-[#8F96A3]">
      {text}
    </div>
  )
}

export function Drawer({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="h-full w-full max-w-md overflow-y-auto border-l border-white/[0.08] bg-[#0E1015] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between border-b border-white/[0.07] pb-3.5">
          <span className="text-sm font-semibold text-[#EDEDEF]">{title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className="rounded p-1 text-[#8F96A3] transition hover:bg-white/[0.06] hover:text-[#EDEDEF]"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}