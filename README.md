# Albion Flip v2

Dashboard arbitrase pasar Albion Online: cari peluang beli murah di satu kota
dan jual mahal di kota lain, hitung profit refining, dan deteksi item yang
sedang hype.

## Fitur

| Halaman | Fungsi |
| --- | --- |
| `/` | Scanner peluang flip. Cooldown 10 detik (dulu 2 menit), auto refresh 30 detik, saran jumlah beli berdasar modal, profit per jam, deteksi data basi. |
| `/trending` | Detektor item hype. Membandingkan harga + volume, membedakan hype nyata dan pump kosong. |
| `/refine` | Kalkulator refining semua jalur & tier, dengan return rate, focus, kota bonus, station fee, dan harga raw maksimum. |

### API

| Endpoint | Keterangan |
| --- | --- |
| `GET /api/scan` | Cari peluang arbitrase. |
| `GET /api/trending` | Analisis momentum harga & volume. |
| `GET /api/refine` | Kalkulasi profit refining. |
| `GET /api/items` | Katalog item + preset strategi. |
| `GET /api/health` | Cek konfigurasi & sisa kuota API. |
| `GET/POST/DELETE /api/alerts` | Kelola alert (butuh `ADMIN_TOKEN`). |
| `GET /api/cron/alerts` | Evaluasi alert & kirim notifikasi (butuh `CRON_SECRET`). |

## Menjalankan secara lokal

```bash
npm install
cp .env.local.example .env.local   # isi seperlunya
npm run dev
```

Buka http://localhost:3000

Aplikasi tetap jalan tanpa Supabase; hanya fitur riwayat dan alert yang mati.

## Perintah

```bash
npm run dev         # server pengembangan
npm run build       # build produksi
npm run start       # jalankan hasil build
npm run typecheck   # cek TypeScript
npm run items:sync  # unduh nama item resmi dari ao-bin-dumps
```

## Cara kerja perhitungan

- **Pajak**: Premium 4%, non-Premium 8%, ditambah setup fee 2,5% untuk sell order.
- **Profit instan**: `buy_max_kota_tujuan x (1 - pajak) - harga_beli`.
- **Profit sell order**: `sell_min_kota_tujuan x (1 - pajak - setup_fee) - harga_beli`.
- **Transport**: `berat_per_unit x biaya_per_kg`.
- **Refining**: `biaya_efektif = biaya_kotor x (1 - return_rate)`, ditambah usage fee
  `nilai_item x 0,1125 x (station_fee / 100)`.
- **Skor**: gabungan profit per jam, likuiditas, kesegaran data, dan besar margin.

Semua angka adalah estimasi berdasarkan data Albion Online Data Project yang
dikumpulkan dari pemain. **Selalu verifikasi harga di dalam game sebelum
membeli dalam jumlah besar.**

## Struktur

```
app/
  page.tsx              dashboard flip
  trending/page.tsx     detektor hype
  refine/page.tsx       kalkulator refining
  components/           Nav + komponen UI bersama
  hooks/useScan.ts      state scan + cooldown + auto refresh
  api/                  scan, trending, refine, items, alerts, cron, health
lib/
  constants.ts          kota, pajak, berat, mount, limit API
  limiter.ts            rate limiter + retry + backoff
  cache.ts              cache in-memory dengan TTL
  albion/client.ts      klien API AODP
  domain/arbitrage.ts   mesin pencari peluang
  domain/refining.ts    mesin kalkulasi refining
  domain/momentum.ts    analisis tren
  domain/alerts.ts      evaluasi & pengiriman notifikasi
  items/catalog.ts      katalog item + preset
  supabase/schema.sql   skema database
scripts/fetch-items.mjs sinkronisasi nama item
```

Langkah setup manual ada di `MANUAL-CHECKLIST.md`.


## Pemancing (/fishing)

Menjawab pertanyaan klasik pemancing: hasil pancingan mau diapakan?

Tiga strategi dibandingkan dalam satu satuan yang sama, yaitu **silver bersih per satu ikan mentah**:

1. Jual ikan mentah langsung
2. Potong jadi fillet
3. Olah jadi fish sauce

Semua sudah memperhitungkan pajak (Premium 4% / non-Premium 8%), setup fee 2,5% kalau pasang sell order, station fee, biaya umpan, dan return rate crafting (material yang kembali membuat kebutuhan ikan efektif berkurang).

Input penting:

| Param | Arti | Default |
|---|---|---|
| `tiers` | tier ikan yang dicek | 3-8 |
| `habitat` | `all`, `freshwater`, `saltwater` | all |
| `spec` | level spesialisasi Cook di destiny board (0-100) | 0 |
| `fishPerHour` | ikan per jam memancing, untuk estimasi silver/jam | 250 |
| `bait` | biaya umpan per ikan | 0 |
| `fishPerSauce` | ikan yang dibutuhkan untuk 1 sauce | 5 |
| `fishPerFillet` | ikan yang dibutuhkan untuk 1 fillet | 1 |
| `rrr` | return rate crafting | 0.152 |
| `stationFee` | biaya station per 100 nutrition | 0 |

**Soal spec Cook 0:** kalau `spec` diisi 0, strategi crafting untuk tier di atas 3 otomatis ditandai tidak bisa dipakai dan diberi peringatan, jadi rekomendasi yang muncul realistis dengan kondisi destiny board kamu sekarang.

**Wajib dijalankan sekali:** `npm run items:sync`. ID ikan di Albion berbeda-beda per biome, jadi daftar ikan tidak ditulis manual di kode. Modul ini menemukan sendiri semua ID ikan, fillet, dan sauce dari `lib/items/names.generated.json` hasil sync. Tanpa sync, halaman Pemancing akan bilang datanya belum tersedia.

## Quality vs Enchantment

Dua hal yang berbeda dan sering tertukar:

- **Quality** (1-5): Normal, Good, Outstanding, Excellent, Masterpiece. Hasil dari crafting, tidak mengubah item ID.
- **Enchantment** (0-4): tingkat enchant sesuai notasi in-game, tampil sebagai sufiks `@1` sampai `@4` pada item ID. Enchant 0 berarti item polos tanpa sufiks.

Di UI, quality memakai chip abu-abu dan enchant memakai chip biru supaya tidak tertukar.
