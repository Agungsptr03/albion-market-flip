# Albion Flip: Market Arbitrage, Refining, & Momentum Analytics

Aplikasi analitik pasar lintas kota untuk **Albion Online** berbasis **Next.js 14 (App Router)**, **TypeScript (strict)**, **Tailwind CSS**, dan **Supabase PostgreSQL**. Mengolah data pasar dari *Albion Online Data Project* (AODP) menjadi rekomendasi rute arbitrase, kalkulasi *Resource Return Rate* (RRR) refining, valuasi hasil perikanan, serta deteksi momentum komoditas.

## Sorotan Rekayasa & Arsitektur

1. **Arsitektur Resiliensi 3-Lapis (24/7 Live Demo Ready)**
   - **Lapis 1 (Live AODP API):** Mengambil harga dan histori 7 hari dari server `east`, `west`, atau `europe` dengan *in-memory TTL cache* dan *single-flight deduplication*.
   - **Lapis 2 (Supabase Snapshot Cache):** Menyimpan hasil pemindaian terbaru secara atomik (*insert-before-cleanup*) dengan batas waktu koneksi ketat (`3.5s` timeout) agar aplikasi tidak membeku ketika instance database *free tier* sedang *paused*.
   - **Lapis 3 (Deterministic Biome Snapshot):** Jika API eksternal mengalami *rate limit* atau gangguan jaringan, sistem beralih otomatis ke generator snapshot berbasis spesialisasi biome kota Albion sehingga seluruh fitur kalkulasi tetap dapat diuji kapan saja.

2. **Akurasi Domain Ekonomi Game**
   - Membedakan secara tegas **Quality** (`1` Normal s/d `5` Masterpiece) dan **Enchantment** (`.0` polos s/d `.4`, termasuk format `_LEVEL1@1` untuk resource).
   - Mematuhi aturan **Black Market** (hanya menerima *equipment/gear* dan hanya melayani *instant sell* ke Buy Order NPC).
   - Menghitung pajak efektif (Premium `4%` vs Non-Premium `8%` + *setup fee* `2.5%`), kapasitas angkut *mount* (`kg` dan estimasi jumlah perjalanan), *break-even price*, serta batas maksimum harga *Buy Order* aman.

3. **Praktik Keamanan Defensif (AppSec)**
   - **Anti-SSRF pada Webhook:** Memvalidasi protokol wajib `HTTPS` serta memblokir *localhost*, alamat IP privat (`RFC1918`), *link-local*, dan endpoint *cloud metadata* (`169.254.169.254`).
   - **Timing-Safe Bearer Auth:** Endpoint `/api/alerts` dan `/api/cron/alerts` memverifikasi token pada header `Authorization` menggunakan `crypto.timingSafeEqual` berbasis hash SHA-256 (tanpa membocorkan secret di URL query string).
   - **Rate Limiting Berlapis:** Pembatas *sliding-window* per IP klien pada endpoint publik serta *concurrency & quota gate* (`150 req/menit`, `250 req/5 menit`) ke server AODP.
   - **HTTP Security Headers & Sanitasi CSV:** Konfigurasi `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, serta sanitasi sel ekspor CSV terhadap *formula injection*.

## Modul Halaman & API

| Rute | Fungsi Utama |
| --- | --- |
| `/` | Scanner arbitrase lintas kota dengan filter bertahap, kalkulasi kapasitas mount, panduan eksekusi, dan ekspor CSV. |
| `/trending` | Detektor momentum harga & volume (membedakan kenaikan permintaan nyata vs *pump* tanpa volume). |
| `/refine` | Kalkulator profit refining T2-T8 semua jalur material dengan preset kota bonus, Focus, *station fee*, dan plafon harga beli bahan mentah. |
| `/fishing` | Perbandingan silver bersih per ekor ikan antara jual mentah, potong *fillet*, atau olah *fish sauce*. |
| `GET /api/health` | Status diagnostik kuota upstream, entri cache, dan konektivitas persistensi. |
| `GET/POST/DELETE /api/alerts` | Manajemen aturan notifikasi pasar (membutuhkan `Authorization: Bearer <ADMIN_TOKEN>`). |
| `GET /api/cron/alerts` | Evaluasi berkala alert aktif dan pengiriman webhook Discord/Telegram (membutuhkan `Authorization: Bearer <CRON_SECRET>`). |

## Menjalankan Secara Lokal

```bash
npm install
cp .env.local.example .env.local
npm run dev