import type { Metadata } from "next"
import "./globals.css"
import { Nav } from "./components/Nav"

export const metadata: Metadata = {
  title: "Albion Flip - Pencari Peluang Arbitrase",
  description:
    "Cari peluang beli murah di satu kota dan jual mahal di kota lain, plus kalkulator refining dan detektor item hype.",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="id" className="dark">
      <body className="min-h-screen bg-neutral-950 text-neutral-100 antialiased">
        <Nav />
        {children}
      </body>
    </html>
  )
}
