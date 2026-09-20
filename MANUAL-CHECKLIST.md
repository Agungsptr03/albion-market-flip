# Yang Harus Kamu Kerjakan Sendiri

Semua kode sudah jadi. Hal-hal di bawah ini tidak bisa saya lakukan dari sini
karena butuh akun, kredensial, atau koneksi internet milikmu.

---

## WAJIB (tanpa ini aplikasi tidak jalan)

### 1. Install dependency
```bash
cd albion-flip-v2
npm install
```
Saya tidak bisa menjalankan `npm install` karena sandbox tidak punya internet,
jadi folder `node_modules` belum ada.

### 2. Jalankan dan cek build
```bash
npm run typecheck
npm run dev
```
Buka http://localhost:3000. Kalau ada error TypeScript yang tersisa, kirimkan
pesan errornya ke saya.

---

## SANGAT DISARANKAN

### 3. Ambil nama item resmi
```bash
npm run items:sync
```
Mengunduh `items.json` dari ao-bin-dumps sehingga nama item tampil resmi
("Adept's Metal Bar") alih-alih nama yang dibangkitkan otomatis. Butuh internet.
Aplikasi tetap jalan tanpa langkah ini.

### 4. Verifikasi angka Return Rate refining
Buka `lib/constants.ts`, bagian `RRR_PRESETS`:

| Kondisi | Nilai dipakai |
| --- | --- |
| Tanpa bonus, tanpa focus | 15,2% |
| Kota bonus, tanpa focus | 36,7% |
| Tanpa bonus, pakai focus | 43,5% |
| Kota bonus + focus | 53,9% |

SBI beberapa kali mengubah angka ini lewat patch. Cek langsung di refining
station dalam game, lalu sesuaikan angkanya. Kamu juga bisa mengisi kolom
"Return rate manual" di halaman `/refine` tanpa mengubah kode.

---

## OPSIONAL: riwayat & notifikasi

### 5. Buat project Supabase
1. Daftar di https://supabase.com, buat project baru (free tier cukup).
2. Buka **SQL Editor > New query**.
3. Salin seluruh isi `lib/supabase/schema.sql`, tempel, klik **Run**.
4. Buka **Project Settings > API**, salin:
   - `Project URL` -> `NEXT_PUBLIC_SUPABASE_URL`
   - `service_role` secret -> `SUPABASE_SERVICE_ROLE_KEY`

> Jangan pernah menaruh service role key di kode frontend. Kunci ini hanya
> dipakai di route server.

### 6. Buat Discord webhook
1. Server Discord > **Server Settings > Integrations > Webhooks > New Webhook**.
2. Pilih channel, klik **Copy Webhook URL**.
3. Tempel ke `DISCORD_WEBHOOK_URL` di `.env.local`.

Untuk Telegram: buat bot lewat @BotFather, lalu pakai
`https://api.telegram.org/bot<TOKEN>/sendMessage` sebagai `webhook_url` alert
dan isi `TELEGRAM_CHAT_ID`.

### 7. Isi file .env.local
```bash
cp .env.local.example .env.local
```
Lalu isi minimal:
```
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
CRON_SECRET=<acak 32+ karakter>
ADMIN_TOKEN=<acak 32+ karakter>
DISCORD_WEBHOOK_URL=...
```
Cara cepat membuat string acak:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 8. Buat alert pertama
Setelah `npm run dev` jalan:
```bash
curl -X POST http://localhost:3000/api/alerts \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"label":"Resource untung besar","min_profit":20000,"min_daily_volume":50,"cooldown_minutes":30}'
```
Uji pengirimannya:
```bash
curl "http://localhost:3000/api/cron/alerts?secret=$CRON_SECRET"
```

---

## OPSIONAL: deploy

### 9. Deploy ke Vercel
1. Push folder ini ke GitHub.
2. https://vercel.com > **Add New > Project** > pilih repo.
3. Buka **Settings > Environment Variables**, masukkan semua isi `.env.local`
   (untuk Production dan Preview).
4. Deploy.

### 10. Soal jadwal cron
`vercel.json` diatur ke `0 6 * * *` (sekali sehari pukul 06.00 UTC = 13.00 WIB)
karena **Vercel Hobby hanya mengizinkan 1 cron per hari**.

- Kalau kamu upgrade ke **Vercel Pro**, ubah jadi `*/10 * * * *` (tiap 10 menit).
- Alternatif gratis: pakai https://cron-job.org atau GitHub Actions untuk
  memanggil `https://<domain-kamu>/api/cron/alerts?secret=<CRON_SECRET>`
  setiap 5-10 menit.

### 11. Batas API Albion Online Data
AODP membatasi sekitar 180 request/menit dan 300 per 5 menit. Aplikasi sudah
menahan diri di 150/menit dan 250/5 menit. Kalau kamu memakai banyak alert atau
preset item yang besar, pantau `/api/health` untuk melihat sisa kuota.

---

## Yang belum dikerjakan (fase berikutnya, kalau kamu mau)

1. **Worker realtime NATS** - langganan `marketorders.deduped` di
   `public.albion-online-data.com` untuk harga detik-per-detik. Butuh proses
   yang hidup terus (Railway / Fly.io / VPS), tidak bisa di Vercel serverless.
2. **Streaming SSE ke browser** supaya tabel berubah tanpa refresh.
3. **Virtualized table** kalau daftar peluang sudah ribuan baris.
4. **Grafik sparkline harga 7 hari** di modal detail item.
5. **Halaman UI untuk mengelola alert** (sekarang lewat API saja).

Bilang saja kalau mau saya lanjutkan salah satunya.
