"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

const LINKS = [
  { href: "/", label: "Flip", icon: "\u{1FA99}" },
  { href: "/trending", label: "Trending", icon: "\u{1F525}" },
  { href: "/refine", label: "Refining", icon: "\u2692\uFE0F" },
  { href: "/fishing", label: "Pemancing", icon: "\u{1F3A3}" },
]

export function Nav() {
  const pathname = usePathname()

  return (
    <nav className="sticky top-0 z-30 border-b border-neutral-800 bg-neutral-950/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center gap-1 px-4 py-2">
        <span className="mr-4 text-sm font-semibold tracking-tight">
          Albion Flip
        </span>
        {LINKS.map((link) => {
          const active = pathname === link.href
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${
                active
                  ? "bg-amber-500 font-medium text-neutral-950"
                  : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
              }`}
            >
              <span className="mr-1">{link.icon}</span>
              {link.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
