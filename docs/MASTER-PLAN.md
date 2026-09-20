Anda adalah Principal Full-Stack Engineer, Quantitative Product Engineer, QA Engineer, dan Security Reviewer.

Tugas Anda adalah melanjutkan dan menstabilkan project “Albion Flip v2”, aplikasi Next.js untuk market scanner, arbitrage, refining calculator, trending detection, fishing calculator, dan market alerts Albion Online.

Jangan langsung melakukan rewrite besar. Audit source terlebih dahulu, tulis rencana, buat regression test, lalu implementasikan secara bertahap.

TUJUAN UTAMA

1. Membuat perhitungan ekonomi akurat, transparan, dan dapat diuji.
2. Memastikan rekomendasi tidak menggunakan kombinasi kota atau asumsi yang mustahil.
3. Memperbaiki Supabase persistence.
4. Membuat build, lint, test, dan deployment reproducible.
5. Mencegah rekomendasi harga melewati break-even atau max-buy.
6. Menambahkan reliability, security, observability, dan data-confidence.
7. Mempertahankan UI berbahasa Indonesia.
8. Jangan mengklaim data “live” bila masih snapshot/polling.

STACK SAAT INI

- Next.js 14 App Router
- React 18
- TypeScript strict
- Tailwind CSS
- Supabase
- Albion Online Data Project HTTP API
- Vercel deployment
- Domain modules:
  - lib/domain/arbitrage.ts
  - lib/domain/refining.ts
  - lib/domain/fishing.ts
  - lib/domain/momentum.ts
  - lib/domain/alerts.ts

ATURAN KERJA

1. Jalankan dan catat:
   - npm ci
   - npm run typecheck
   - npm run lint
   - npm run test
   - npm run build

2. Bila script/dependency belum tersedia, perbaiki package.json.
3. Tambahkan ESLint yang kompatibel.
4. Tambahkan Vitest atau test runner setara.
5. Jangan menghapus fitur yang ada tanpa alasan dan migration note.
6. Jangan memasukkan secret ke source, fixture, log, screenshot, atau client bundle.
7. Semua perubahan database harus berupa migration versioned.
8. Semua formula penting harus memiliki unit test dengan nilai input/output eksplisit.
9. Semua API route harus memiliki schema validation.
10. Jangan menelan error database atau provider tanpa logging terstruktur.
11. Jika aturan Albion belum terverifikasi, tandai sebagai assumption dan jangan mengarang angka.

SPRINT 1 — REPRODUCIBLE QUALITY GATE

Implementasikan:

- ESLint dependency dan config yang kompatibel.
- Script:
  - test
  - test:unit
  - test:integration
  - test:e2e bila memungkinkan
- CI workflow yang menjalankan typecheck, lint, test, dan build.
- Pastikan node_modules dan .next tidak disimpan atau dikirim sebagai source artifact.
- Gunakan npm ci dari lockfile.
- Audit dependency version dan lakukan upgrade aman secara terpisah, bukan bersamaan dengan perubahan formula.

Acceptance criteria:

- npm ci berhasil pada environment bersih.
- typecheck, lint, test, dan build semuanya exit code 0.
- Tidak ada build yang bergantung pada binary platform dari komputer developer.

SPRINT 2 — PERBAIKI SUPABASE PERSISTENCE

Masalah yang harus diperbaiki:

- Kode mengirim instant_profit, order_profit, best_profit, enchant, dan computed_at.
- Schema lama tidak memiliki sebagian kolom tersebut.
- Schema lama mewajibkan sell_price dan profit tetapi kode tidak mengirimnya.
- scan_id bertipe UUID tetapi kode membuat string “region-timestamp”.
- Error insert saat ini dapat diabaikan.

Buat migration yang menetapkan model final opportunities. Minimal pertimbangkan:

- id
- scan_id UUID
- region
- item_id
- quality
- enchant
- buy_city
- sell_city
- buy_price
- sell_ref_price
- instant_profit
- order_profit
- best_profit
- best_mode
- transport_cost
- risk_cost
- net_profit
- margin_pct
- daily_volume
- suggested_qty
- total_profit
- profit_per_hour
- score
- flags
- buy_age_h
- sell_age_h
- computed_at
- created_at

Gunakan crypto.randomUUID() untuk scan_id.

Perbarui view v_top_opportunities agar memakai kolom final.

Tambahkan integration test:

1. Insert satu scan.
2. Query scan berdasarkan UUID.
3. Pastikan seluruh angka tersimpan.
4. Insert scan baru.
5. Cleanup scan lama hanya setelah insert baru berhasil.
6. Simulasikan insert gagal dan pastikan scan lama tidak terhapus.
7. API harus melaporkan persistence status/error secara aman.

SPRINT 3 — PRICE SAFETY INVARIANTS

Refactor price suggestion.

Buat fungsi eksplisit:

- floorToTick
- ceilToTick
- suggestedBuyOrder
- suggestedSellOrder
- breakEvenOrderPrice
- breakEvenInstantPrice
- maxSafeBuyPrice

Invariant wajib:

- suggested_buy_order_price <= max_buy_price
- suggested_buy_order_price > competing_buy_price jika buy order direkomendasikan
- suggested_sell_order_price >= break_even_sell_price
- suggested_sell_order_price < competing_sell_price jika undercut memungkinkan
- Tidak ada suggested price negatif, NaN, atau Infinity
- Rounding tidak boleh membatalkan overbid/undercut
- Jika invariant tidak bisa dipenuhi, jangan berikan rekomendasi order; berikan alasan

Jika risk reserve adalah persentase dari purchase price, gunakan rumus yang menyelesaikan unknown buy price, bukan memakai buyPrice lama.

Tambahkan property-based atau table-driven tests untuk:

- Harga < 1.000
- 1.000–100.000
- >100.000
- Margin sangat tipis
- Risk 0–100%
- Competitor tepat di break-even
- Missing buy/sell order
- Black Market

SPRINT 4 — LIQUIDITY DAN CONFIDENCE

Perbaiki buildLiquidityMap:

- Window harus memiliki jumlah hari kalender yang jelas.
- Missing day dihitung volume nol.
- Jangan hanya membagi dengan jumlah active data points.
- Hitung:
  - avg_daily_volume
  - median_daily_volume
  - active_days
  - observed_days
  - requested_days
  - volume_p25
  - volume_p75
  - weighted_avg_price
  - confidence

Confidence harus mempertimbangkan:

- Freshness buy side
- Freshness sell side
- Jumlah observed days
- Active day ratio
- Volume
- Harga anomali
- Partial API errors

Tampilkan confidence sebagai High/Medium/Low beserta alasan, bukan hanya angka tanpa penjelasan.

SPRINT 5 — ROUTE-BASED REFINING ENGINE

Jangan lagi mencampur harga terbaik dari empat kota tanpa biaya.

Model final:

- Raw source city
- Lower-refined source city
- Refining city
- Sell city
- Market action per leg:
  - instant buy
  - buy order
  - instant sell
  - sell order
- Transport cost
- Travel time
- Risk reserve
- Station fee
- Return rate
- Focus usage
- Sales tax
- Setup fee
- Data freshness

Buat tipe RefineRoutePlan.

Setiap hasil harus menjelaskan:

- Beli bahan apa, berapa unit, dan di kota mana
- Transport ke kota mana
- Refine di kota mana
- Mengapa bonus kota berlaku
- Jual di kota mana dan menggunakan metode apa
- Gross cost
- Effective material consumption
- Station fee
- Transport/risk cost
- Net revenue
- Net profit
- Profit per unit
- Profit per hour
- Profit per focus
- Capital required
- Break-even output price
- Max raw price
- Confidence dan warning

PENTING:

- Jangan memakai market price sebagai Albion Item Value.
- Tambahkan item metadata resmi:
  - item value
  - nutrition requirement
  - recipe input/output quantities
- Jika metadata tidak tersedia, hasil harus ditandai incomplete.
- Return-rate preset harus configurable dan memiliki last-verified metadata.
- Pisahkan “cash needed upfront” dari “expected material consumed”.

SPRINT 6 — REBUILD FISHING DOMAIN MODEL

Anggap implementasi fishing saat ini experimental.

Jangan mengasumsikan ID Tn_FILLET atau fish sauce per tier.

Bangun fishing recipe catalog dari data resmi/fixture terverifikasi.

Modelkan:

- Raw fish species
- Habitat/biome
- Tier
- Chopped fish output
- Chopped fish quantity
- Fish sauce level
- Recipe inputs
- Recipe output quantity
- Item Value
- Nutrition usage
- Destiny board unlock requirement
- Spec effect yang benar
- Return rate
- Focus
- Market city dan action
- Crafting time jika tersedia

Hasil harus per spesies ikan, bukan hanya satu ikan terbaik per tier.

Strategi minimal:

1. Jual raw fish.
2. Process menjadi chopped fish.
3. Process menjadi fish sauce bila resep memang cocok.
4. Opsi menggunakan hasil untuk food bila metadata recipe tersedia.

Jangan memakai cookSpecLevel sebagai aturan unlock tier tanpa sumber data yang terverifikasi.

Tambahkan warning yang membedakan:

- Recipe tidak tersedia
- Market price tidak tersedia
- Destiny unlock tidak terpenuhi
- Metadata belum terverifikasi
- Data market basi

SPRINT 7 — API SECURITY DAN RELIABILITY

Tambahkan schema validation menggunakan Zod atau validator setara untuk seluruh route.

Khusus alerts:

- Region hanya west/east/europe.
- Item ID dinormalisasi dan divalidasi.
- Semua threshold finite dan memiliki batas.
- Cooldown memiliki min/max.
- Channel enum tervalidasi.
- Webhook harus HTTPS.
- Cegah localhost, private IP, link-local, dan cloud metadata URL untuk mengurangi SSRF.
- Jangan menerima CRON_SECRET melalui query string; header Authorization saja.
- Telegram chat ID harus dapat disimpan per alert atau destination.
- Buat adapter Discord, Telegram, dan Generic yang terpisah.
- Escape Markdown Telegram.
- Tambahkan timeout dan retry terbatas untuk webhook.
- Batasi panjang error response provider.

Tambahkan distributed rate limiting untuk endpoint publik.

Tambahkan request-cost budget berdasarkan jumlah item × kota × quality × history request.

Saat partial error:

- Jangan mengembalikan ok=true tanpa status degraded.
- Bedakan success, degraded, dan failed.
- Jika semua batch gagal, return 502/503 yang sesuai.

SPRINT 8 — CRON DAN ALERT IDEMPOTENCY

Perbaiki race condition duplicate alert:

- Atomic claim atau advisory lock.
- Idempotency key berdasarkan alert_id + opportunity fingerprint + time bucket.
- Update cooldown secara atomik.
- Simpan delivery attempt dan delivery result.
- Retry hanya pada error retryable.
- Jangan mengirim dua notifikasi identik karena concurrent invocation.

Jangan memotong item watchlist secara diam-diam saat melebihi 400 item.

Batch per region dan chunk secara eksplisit. Jika sebagian tidak dievaluasi, hasil cron harus menyebutkannya.

Simpan dan periksa error untuk:

- price_history upsert
- trend_signals insert
- alert update
- alert_log insert
- cleanup job

SPRINT 9 — CACHE, RATE LIMIT, DAN OBSERVABILITY

Pisahkan stats fetchPrices dan fetchHistory, lalu agregasikan tanpa data race.

Tambahkan structured logging dengan:

- request_id
- operation
- region
- item_count
- batch_count
- provider requests
- cache hits
- retries
- partial failures
- duration
- persistence status

Jangan log token, webhook URL, query secret, atau service-role key.

Untuk production multi-instance:

- Gunakan Redis/Upstash untuk cache/rate limit bila tersedia.
- In-memory cache hanya boleh menjadi fallback development.
- Health endpoint jangan membuka informasi sensitif berlebihan.
- Tambahkan readiness dan provider-degraded status.

SPRINT 10 — PRODUCT FEATURES

Setelah bug P0/P1 selesai, tambahkan:

1. Saved scanner presets.
2. Watchlist.
3. Alert management UI.
4. Item detail dengan price history.
5. Route planner.
6. Capital allocation optimizer.
7. Scenario analysis:
   - optimistic
   - base
   - pessimistic
8. Execution checklist:
   - verify in game
   - buy quantity
   - transport route
   - max safe buy
   - minimum safe sell
9. Export CSV.
10. Mobile card view.
11. Shareable filter URL.
12. Backtest rekomendasi menggunakan historical snapshots.

DATA MODEL DAN UX

Setiap rekomendasi harus menunjukkan:

- Sumber harga
- Timestamp dan umur data
- Quality
- Enchantment
- Kota beli
- Kota proses bila ada
- Kota jual
- Market action
- Tax/setup fee
- Transport/risk cost
- Profit bersih
- Margin
- Estimated fill time
- Confidence
- Warning
- Asumsi formula

Jangan menyembunyikan asumsi di tooltip saja.

TEST MATRIX WAJIB

Unit tests:

- Tax premium/non-premium
- Instant vs order
- Black Market restrictions
- Fresh/stale timestamps
- Missing price side
- Missing history days
- Quality 1–5
- Enchant 0–4
- Break-even rounding
- Risk-adjusted max buy
- Refining T2–T8
- Focus/no focus
- Bonus/no bonus
- Fishing recipe mapping
- Trend with zero standard deviation
- Pump without volume
- Negative price/NaN/Infinity input

Integration tests:

- AODP fixture parsing
- Partial batch failure
- Cache single-flight
- Rate-limit response
- Supabase insert/query/cleanup
- Alert idempotency
- Webhook adapters

E2E tests:

- Dashboard scan
- Filter state reflected in URL
- Refining calculation
- Fishing unavailable/incomplete state
- Trending result
- Alert CRUD
- Mobile viewport
- Empty, error, degraded, and loading states

DELIVERABLE SETIAP SPRINT

1. Ringkasan masalah.
2. File yang berubah.
3. Migration bila ada.
4. Test yang ditambahkan.
5. Command yang dijalankan.
6. Hasil typecheck/lint/test/build.
7. Screenshot UI bila berubah.
8. Assumption yang masih perlu diverifikasi.
9. Risiko dan rollback plan.
10. Jangan menyatakan selesai bila acceptance criteria belum terpenuhi.

URUTAN IMPLEMENTASI

Kerjakan berurutan:

1. Quality gate
2. Supabase persistence
3. Price safety
4. Liquidity/confidence
5. Refining route model
6. Fishing recipe model
7. API security
8. Alert idempotency
9. Observability/cache
10. Product features

Setelah menyelesaikan satu sprint, berhenti dan laporkan hasil sebelum memulai sprint besar berikutnya. Hindari satu pull request raksasa.