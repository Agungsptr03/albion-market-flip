# Albion Flip v2 — Agent Instructions

## Project context

Albion Flip v2 adalah aplikasi Next.js dan TypeScript untuk:

- Market arbitrage scanner Albion Online
- Refining calculator
- Fishing calculator
- Trending detector
- Market alerts

Master roadmap dan hasil audit tersedia di:

- `docs/MASTER-PLAN.md`

Baca master plan sebelum mengerjakan sprint, tetapi kerjakan hanya sprint yang diminta pengguna.

## Required workflow

Sebelum mengubah kode:

1. Baca file yang relevan.
2. Periksa `git status`.
3. Jalankan baseline command yang relevan.
4. Jelaskan rencana singkat.
5. Tambahkan regression test untuk bug yang diperbaiki.

Setelah mengubah kode:

1. Jalankan `npm run typecheck`.
2. Jalankan `npm run lint`.
3. Jalankan `npm run test`.
4. Jalankan `npm run build`.
5. Review `git diff`.
6. Laporkan file yang berubah dan hasil command secara jujur.

## Restrictions

- Kerjakan hanya sprint yang diminta.
- Jangan melanjutkan sprint berikutnya secara otomatis.
- Jangan melakukan rewrite besar di luar scope.
- Jangan mengarang formula atau aturan Albion Online.
- Jika aturan game belum terverifikasi, tandai sebagai assumption.
- Jangan menelan error database atau provider.
- Jangan memasukkan secret ke source, log, fixture, atau commit.
- Jangan mengubah `.env.local`.
- Jangan mengedit file generated kecuali memang diperlukan.
- Jangan mengklaim test/build berhasil jika belum dijalankan.

## Code standards

- Gunakan TypeScript strict.
- Pisahkan domain logic dari UI dan route handler.
- Formula penting harus memiliki unit test.
- API input harus divalidasi.
- Perubahan database harus menggunakan migration.
- Hindari dependency baru kecuali ada alasan yang jelas.
- Pertahankan UI dan pesan pengguna dalam bahasa Indonesia.