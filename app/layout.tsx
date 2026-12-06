import type { Metadata } from "next"
import { Inter, JetBrains_Mono } from "next/font/google"
import "./globals.css"
import { Nav } from "./components/Nav"
import { PreferencesProvider } from "./context/PreferencesContext"

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
})

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
})

export const metadata: Metadata = {
  title: "Albion Flip - Analitik Arbitrase Pasar & Refining",
  description:
    "Instrumen analitik arbitrase antar-kota Albion Online dengan kalkulasi pajak, kapasitas muatan, refining, valuasi perikanan, dan deteksi momentum pasar.",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="id" className={`dark ${sans.variable} ${mono.variable}`}>
      <body className="flex min-h-screen flex-col bg-[#090A0D] font-sans text-[#EDEDEF] antialiased">
        <PreferencesProvider>
          <Nav />
          <div className="flex-1">{children}</div>
          <footer className="mt-14 border-t border-white/[0.06] py-5 text-xs text-[#5E6573]">
            <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 px-4">
              <span>
                Data harga komunitas: Albion Online Data Project. Verifikasi order di dalam game sebelum transaksi besar.
              </span>
              <span>Agung Andhika Saputra</span>
            </div>
          </footer>
        </PreferencesProvider>
      </body>
    </html>
  )
}