"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { REGIONS, type Region } from "@/lib/constants"
import { usePreferences } from "../context/PreferencesContext"

const LINKS = [
  { href: "/", label: "Arbitrase" },
  { href: "/trending", label: "Momentum" },
  { href: "/refine", label: "Refining" },
  { href: "/fishing", label: "Perikanan" },
]

export function Nav() {
  const pathname = usePathname()
  const { region, setRegion, demoMode, setDemoMode } = usePreferences()

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#090A0D]/95 backdrop-blur-md">
      <div className="mx-auto max-w-[1320px] px-4">
        <div className="flex h-11 items-center justify-between gap-3 sm:h-12">
          <div className="flex h-full items-center gap-6">
            <Link
              href="/"
              className="shrink-0 text-[13px] font-semibold tracking-tight text-[#EDEDEF]"
            >
              Albion Flip
            </Link>

            <nav className="hidden h-full items-center gap-1 sm:flex">
              {LINKS.map((link) => {
                const active = pathname === link.href
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`relative flex h-full shrink-0 items-center px-2.5 text-[13px] transition ${
                      active
                        ? "font-medium text-[#EDEDEF] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2px] after:bg-[#EDEDEF]"
                        : "text-[#8F96A3] hover:text-[#EDEDEF]"
                    }`}
                  >
                    {link.label}
                  </Link>
                )
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <select
              aria-label="Pilih server region Albion"
              value={region}
              onChange={(e) => setRegion(e.target.value as Region)}
              className="select-clean h-7 px-2 text-[11px]"
            >
              {REGIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setDemoMode(!demoMode)}
              title={
                demoMode
                  ? "Mode Snapshot aktif. Klik untuk kembali ke Live AODP."
                  : "Terhubung ke Live AODP. Klik untuk beralih ke Mode Snapshot."
              }
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#0E1015] px-2.5 text-[11px] font-medium text-[#8F96A3] transition hover:border-white/15 hover:text-[#EDEDEF]"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  demoMode ? "bg-[#FBBF24]" : "bg-[#34D399]"
                }`}
              />
              <span>{demoMode ? "Snapshot" : "Live AODP"}</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Navigasi utama mobile"
          className="-mx-4 flex h-10 items-center justify-around border-t border-white/[0.06] px-2 sm:hidden"
        >
          {LINKS.map((link) => {
            const active = pathname === link.href
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`relative flex h-full items-center px-2 text-xs transition ${
                  active
                    ? "font-medium text-[#EDEDEF] after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:bg-[#EDEDEF]"
                    : "text-[#8F96A3]"
                }`}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>
      </div>
    </header>
  )
}