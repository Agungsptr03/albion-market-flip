#!/usr/bin/env node
/**
 * Unduh nama item resmi dari ao-bin-dumps dan tulis ke
 * lib/items/names.generated.json.
 *
 * Jalankan: npm run items:sync
 * Butuh koneksi internet. Kalau file hasilnya tidak ada, aplikasi tetap
 * jalan memakai nama yang dibangkitkan otomatis.
 */

import { writeFile, mkdir } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SOURCE =
  "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.json"

const here = dirname(fileURLToPath(import.meta.url))
const target = resolve(here, "..", "lib", "items", "names.generated.json")

console.log("Mengunduh", SOURCE)

const res = await fetch(SOURCE)
if (!res.ok) {
  console.error("Gagal mengunduh:", res.status, res.statusText)
  process.exit(1)
}

const raw = await res.json()
const names = {}

for (const entry of raw) {
  const id = entry?.UniqueName
  if (!id) continue
  const localized = entry?.LocalizedNames
  const name =
    localized?.["EN-US"] ??
    localized?.["ID-ID"] ??
    (typeof localized === "object" && localized ? Object.values(localized)[0] : null)
  if (typeof name === "string" && name.length) names[id] = name
}

await mkdir(dirname(target), { recursive: true })
await writeFile(target, JSON.stringify(names), "utf8")

console.log(`Selesai. ${Object.keys(names).length} nama item disimpan ke ${target}`)
