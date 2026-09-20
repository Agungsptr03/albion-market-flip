# Albion Flip v2 — Dokumentasi Teknis & Panduan Komprehensif

Sistem analitik arbitrase pasar, optimasi refining, valuasi perikanan, dan deteksi momentum komoditas *real-time* untuk **Albion Online**. Mengintegrasikan data agregasi terdistribusi dari *Albion Online Data Project* (AODP).

---

## 1. Arsitektur Sistem

```
+-------------------------------------------------------------+
|                      Client Browser                         |
|   Next.js App Router (React 18 + TailwindCSS + Hooks)       |
+------------------------------+------------------------------+
                               | Fetch / SWR / Polling (10s cd)
                               v
+-------------------------------------------------------------+
|                     Next.js API Layer                       |
|   Route Handlers (/api/scan, /api/refine, /api/alerts, ...) |
+---------------+------------------------------+--------------+
                |                              |
                v                              v
+-------------------------------+  +--------------------------+
|      In-Memory Subsystem      |  |     Supabase (PostgreSQL)|
| - Rate Limiter (Token Bucket) |  | - Alerts & Alert Logs    |
| - Sliding Window Request Quota|  | - Flip Snapshots         |
| - TTL Cache (Prices & History)|  | - Row Level Security     |
+---------------+---------------+  +--------------------------+
                |
                v Client Engine (lib/albion/client.ts)
+-------------------------------------------------------------+
|       Albion Online Data Project (AODP) API Endpoints       |
|   (west.albion-online-data.com / east / europe)            |
+-------------------------------------------------------------+
```

---

## 2. Formulasi Matematika & Logika Bisnis

### 2.1 Struktur Pajak & Biaya Transaksi
Didefinisikan di `lib/constants.ts`:
- **Sales Tax (Premium)**: $T_p = 4\% = 0.04$
- **Sales Tax (Non-Premium)**: $T_n = 8\% = 0.08$
- **Market Setup Fee (Sell Order)**: $S = 2.5\% = 0.025$

$$\text{Pajak Efektif} = \begin{cases} T_p & \text{jika } \text{premium} \\ T_n & \text{jika non-premium} \end{cases}$$

### 2.2 Model Arbitrase & Eksekusi Jual
1. **Mode Jual Instan (Instant Flip)**:
   Menjual langsung ke Buy Order tertinggi yang tersedia di kota tujuan.
   $$\text{Profit}_{\text{instan}} = P_{\text{buy\_dst}} \times (1 - \text{Pajak}) - P_{\text{sell\_src}}$$

2. **Mode Sell Order (Order Flip)**:
   Memasang Sell Order kompetitif di kota tujuan:
   $$\text{Profit}_{\text{order}} = P_{\text{sell\_dst}} \times (1 - \text{Pajak} - S) - P_{\text{sell\_src}}$$

3. **Biaya Transport & Risiko**:
   $$\text{Biaya Transport} = W_{\text{item}} \times C_{\text{transport\_kg}} + C_{\text{flat\_item}}$$
   $$\text{Biaya Risiko} = P_{\text{sell\_src}} \times R_{\text{pct}}$$
   $$\text{Net Margin} = \max(\text{Profit}_{\text{instan}}, \text{Profit}_{\text{order}}) - \text{Biaya Transport} - \text{Biaya Risiko}$$

4. **Titik Impas (Break-Even Pricing)**:
   - Impas Order: $BE_{\text{order}} = \frac{P_{\text{sell\_src}} + \text{Biaya Transport} + \text{Biaya Risiko}}{1 - \text{Pajak} - S}$
   - Impas Instan: $BE_{\text{instan}} = \frac{P_{\text{sell\_src}} + \text{Biaya Transport} + \text{Biaya Risiko}}{1 - \text{Pajak}}$

5. **Playbook Pricing (Undercut & Overbid)**:
   - Rekomendasi Sell Order: $P_{\text{rec\_sell}} = \max(P_{\text{pesaing\_sell}} - 1, BE_{\text{order}} \times 1.02)$
   - Rekomendasi Buy Order (kota asal): $P_{\text{rec\_buy}} = \min(P_{\text{pesaing\_buy}} + 1, P_{\text{max\_buy\_price}})$

### 2.3 Algoritma Skor Peluang (Opportunity Scoring)
Peluang diurutkan menggunakan skor multi-faktor:

$$\text{Score} = \text{ProfitPerHour} \times K_{\text{freshness}} \times K_{\text{volume}} \times K_{\text{anomaly}}$$

Di mana:
- $\text{ProfitPerHour} = \frac{\text{TotalProfit}}{\max(0.5, \frac{\text{SuggestedQty}}{\text{DailyVolume}} \times 24)}$
- $K_{\text{freshness}} = \frac{1}{1 + \frac{\max(0, \text{BuyAgeHours} + \text{SellAgeHours})}{12}}$
- $K_{\text{volume}} = \begin{cases} \min(1.0, \frac{\text{DailyVolume}}{100}) & \text{jika } \text{DailyVolume} > 0 \\ 0.15 & \text{jika } 0 \end{cases}$
- $K_{\text{anomaly}} = \begin{cases} 0.4 & \text{jika margin} > 200\% \\ 1.0 & \text{normal} \end{cases}$

### 2.4 Formula Refining & Resource Return Rate (RRR)
Kalkulasi biaya per 1 unit output refined:
- **Biaya Bahan Baku Efektif**:
  $$\text{Cost}_{\text{raw\_eff}} = (\text{Cost}_{\text{primary}} + \text{Cost}_{\text{secondary\_refined}}) \times (1 - RRR)$$
- **Biaya Stasiun (Nutrition / Station Fee)**:
  $$\text{Fee}_{\text{station}} = \text{ItemValue} \times 0.1125 \times \frac{\text{StationFee}}{100}$$
- **Total Biaya Produksi**:
  $$\text{Cost}_{\text{total}} = \text{Cost}_{\text{raw\_eff}} + \text{Fee}_{\text{station}}$$

Preset RRR bawaan:
- Default / Non-Bonus: `15.2%` ($0.152$)
- Kota Spesialis / Bonus: `36.7%` ($0.367$)
- Non-Bonus + Focus: `43.5%` ($0.435$)
- Kota Bonus + Focus: `53.9%` ($0.539$)

### 2.5 Logika Valuasi Perikanan (`/fishing`)
Membandingkan 3 alur konversi dari 1 unit ikan mentah:
1. **Raw Direct**: Jual mentah langsung (instan / order) dikurangi pajak.
2. **Fillet**: Konversi ke fillet dengan faktor $RRR$, biaya potong, dan yield fillet per ikan.
3. **Fish Sauce**: Konversi ke saus berdasarkan rasio tier rumput laut & ikan, diproteksi syarat level spesialisasi *Cook* (jika Cook spec = 0, tier > 3 dinonaktifkan).

---

## 3. Spesifikasi API Internal

### 3.1 `GET /api/scan`
Menjalankan pencarian arbitrase berbasis konfigurasi query.

**Query Parameters:**
| Parameter | Tipe | Default | Deskripsi |
|---|---|---|---|
| `region` | `string` | `"east"` | Region server: `west`, `east`, `europe`. |
| `preset` | `string` | `"all"` | ID preset item (lihat `/api/items`). |
| `items` | `string` | `""` | Daftar ID item dipisah koma (jika tanpa preset). |
| `premium` | `boolean` | `false` | Status premium (pajak 4% vs 8%). |
| `minProfit` | `number` | `1000` | Ambang batas profit minimal (silver). |
| `minMargin` | `number` | `5` | Ambang batas margin minimal (%). |
| `capital` | `number` | `0` | Modal kerja untuk perhitungan `suggested_qty`. |
| `maxBuyAge` | `number` | `12` | Batas usia data harga beli (jam). |
| `maxSellAge`| `number` | `24` | Batas usia data harga jual (jam). |
| `costPerKg` | `number` | `0` | Biaya logistik per kilogram berat barang. |
| `riskPct` | `number` | `0` | Toleransi risiko kerugian rute berbahaya (0.0 - 1.0). |
| `buyCities` | `string` | `""` | Filter kota asal beli (dipisah koma). |
| `sellCities`| `string` | `""` | Filter kota tujuan jual (dipisah koma). |

**Contoh Response:**
```json
{
  "success": true,
  "count": 42,
  "timestamp": "2026-09-10T12:00:00.000Z",
  "data": [
    {
      "item": "T6_MAIN_AXE",
      "quality": 1,
      "enchant": 0,
      "buy_city": "Thetford",
      "buy_price": 45000,
      "buy_age_h": 1.2,
      "sell_city": "Caerleon",
      "sell_ref_price": 62000,
      "instant_profit": 12080,
      "order_profit": 14520,
      "best_profit": 14520,
      "best_mode": "order",
      "net_after_transport": 14220,
      "margin_pct": 31.6,
      "weight": 5,
      "daily_volume": 68,
      "suggested_qty": 17,
      "total_profit": 241740,
      "profit_per_hour": 40290,
      "score": 32840.5,
      "flags": [],
      "suggested_sell_order_price": 61999,
      "suggested_buy_order_price": 42001,
      "break_even_sell_price": 48376,
      "playbook": [
        "Pasang BUY ORDER di Thetford seharga 42.001...",
        "Pasang SELL ORDER di Caerleon seharga 61.999..."
      ]
    }
  ]
}
```

### 3.2 `GET /api/refine`
Menghitung kalkulasi profit refining untuk seluruh rantai tier dan resource.

### 3.3 `GET /api/trending`
Menganalisis momentum item menggunakan variasi volume 24 jam terhadap moving average 7 hari.

### 3.4 `GET /api/health`
Menampilkan diagnostik konektivitas, latensi upstream AODP, sisa kuota rate limit in-memory, serta status Supabase.

### 3.5 `GET/POST/DELETE /api/alerts`
CRUD alert otomatis (Memerlukan header `Authorization: Bearer <ADMIN_TOKEN>`).

### 3.6 `GET /api/cron/alerts`
Trigger evaluasi aturan alert dan dispatch notifikasi ke Discord/Telegram (Memerlukan query parameter `?secret=<CRON_SECRET>`).

---

## 4. Rate Limiting, Resiliensi & Caching

### 4.1 Kuota Upstream AODP
Dikelola di `lib/limiter.ts` menggunakan model sliding window:
- **Konkurensi Maksimum**: 6 request simultan.
- **Limit Jendela Pendek**: 150 request / 60 detik.
- **Limit Jendela Panjang**: 250 request / 300 detik.
- **Mekanisme Retry**: 4 kali percobaan dengan Exponential Backoff + Jitter ($BaseBackoff = 600\text{ms}$).

### 4.2 Caching Strategy (`lib/cache.ts`)
In-memory dual-layer cache dengan auto-eviction:
- `prices`: TTL 45.000 ms (45 detik).
- `history`: TTL 900.000 ms (15 menit).

---

## 5. Skema Basis Data (Supabase PostgreSQL)

Definisi tabel dari `lib/supabase/schema.sql`:

```sql
-- Tabel konfigurasi alert pengguna
CREATE TABLE alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label TEXT NOT NULL,
    item_ids TEXT[] DEFAULT NULL,
    min_profit INT DEFAULT 5000,
    min_margin_pct NUMERIC(5, 2) DEFAULT 10.0,
    min_daily_volume INT DEFAULT 20,
    buy_cities TEXT[] DEFAULT NULL,
    sell_cities TEXT[] DEFAULT NULL,
    webhook_url TEXT DEFAULT NULL,
    cooldown_minutes INT DEFAULT 60,
    last_triggered_at TIMESTAMPTZ DEFAULT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Log audit dispatch notifikasi
CREATE TABLE alert_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    alert_id UUID REFERENCES alerts(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    buy_city TEXT NOT NULL,
    sell_city TEXT NOT NULL,
    profit INT NOT NULL,
    margin_pct NUMERIC(5, 2) NOT NULL,
    payload JSONB,
    sent_at TIMESTAMPTZ DEFAULT now()
);

-- Snapshot berkala untuk analisis histori harga
CREATE TABLE flip_snapshots (
    id BIGSERIAL PRIMARY KEY,
    scanned_at TIMESTAMPTZ DEFAULT now(),
    region TEXT NOT NULL,
    opportunity_count INT NOT NULL,
    top_opportunities JSONB NOT NULL
);

-- Indexes optimasi
CREATE INDEX idx_alerts_active ON alerts(is_active) WHERE is_active = true;
CREATE INDEX idx_alert_logs_alert_id ON alert_logs(alert_id);
CREATE INDEX idx_snapshots_region_time ON flip_snapshots(region, scanned_at DESC);
```

---

## 6. Aturan Khusus Game (Domain Rules)

1. **Black Market Constraints**:
   - Hanya menerima tipe *equipment/gear* (armor, senjata, off-hand, cape, bag).
   - Seluruh resource mentah dan refined diblokir otomatis (`BLACK_MARKET_BLOCKED_SUFFIX`).
   - Black Market hanya melayani **Buy Order** (NPC), mode sell order dimatikan secara absolut (`INSTANT_ONLY_CITIES`).
2. **Quality vs Enchantment**:
   - **Quality** (1: Normal s/d 5: Masterpiece) tidak mengubah item ID.
   - **Enchantment** (0 s/d 4) direpresentasikan dengan sufiks `@1`, `@2`, `@3`, `@4` pada ID item.
3. **Spec Level 0 Protection**:
   - Jika level spesialisasi Destiny Board belum dicapai, rute pemrosesan tier tinggi otomatis dieliminasi agar rekomendasi tetap dapat dieksekusi.

---

## 7. Prosedur Deployment & Orkestrasi

### Variabel Lingkungan (`.env.local`)
```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJh...
CRON_SECRET=32_character_random_hex_string
ADMIN_TOKEN=32_character_random_hex_string
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
TELEGRAM_CHAT_ID=
NEXT_PUBLIC_APP_URL=https://your-domain.vercel.app
```

### Script CLI
```bash
# Sinkronisasi metadata resmi item dari ao-bin-dumps
npm run items:sync

# Audit TypeScript
npm run typecheck

# Build bundle Next.js produksi
npm run build
```

### Orkestrasi Cron Job
- **Vercel Hobby**: Terjadwal pada `0 6 * * *` (1x/hari).
- **Vercel Pro / External Runner (Cron-job.org / GitHub Actions)**: Disarankan interval 5–10 menit ke endpoint:
  ```http
  GET https://<domain>/api/cron/alerts?secret=<CRON_SECRET>
  ```
