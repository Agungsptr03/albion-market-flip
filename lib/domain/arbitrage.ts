import {
  INSTANT_ONLY_CITIES,
  TAX,
  enchantOf,
  isBlackMarketEligible,
  itemWeight,
  tidyPrice,
} from "@/lib/constants"
import type { HistoryRow, MarketRow } from "@/lib/albion/client"

export type { MarketRow }

export type LiquidityInfo = {
  /** rata-rata unit terjual per hari di kota tujuan */
  avg_daily_volume: number
  /** rata-rata harga historis, untuk mendeteksi harga anomali */
  avg_price: number
  /** jumlah hari yang punya transaksi (0-7) */
  active_days: number
}

export type Opportunity = {
  item: string
  /** QUALITY item: 1 Normal .. 5 Masterpiece */
  quality: number
  /** ENCHANT item: 0 polos .. 4 (notasi in-game, bukan 1-5) */
  enchant: number
  buy_city: string
  buy_price: number
  buy_age_h: number | null
  sell_city: string
  sell_ref_price: number
  instant_profit: number
  order_profit: number
  best_profit: number
  best_mode: "instant" | "order"
  net_after_transport: number
  margin_pct: number
  sell_age_h: number | null
  // --- tambahan v2 ---
  /** berat total per unit (kg) */
  weight: number
  /** biaya transport yang benar-benar dibebankan per unit */
  transport_cost: number
  /** unit/hari yang realistis terserap pasar tujuan */
  daily_volume: number
  /** unit yang disarankan dibeli dengan modal & likuiditas saat ini */
  suggested_qty: number
  /** total profit untuk suggested_qty */
  total_profit: number
  /** estimasi profit per jam bila order terserap merata */
  profit_per_hour: number
  /** rasio harga beli terhadap rata-rata historis (>1.3 = kemahalan) */
  price_vs_avg: number | null
  /** skor gabungan untuk pengurutan default */
  score: number
  /** peringatan otomatis: data basi, volume tipis, harga anomali, dst. */
  flags: string[]

  // --- saran harga eksekusi ---
  /** harga sell order yang disarankan di kota tujuan (undercut tipis) */
  suggested_sell_order_price: number
  /** harga buy order yang disarankan di kota asal (overbid tipis) */
  suggested_buy_order_price: number
  /** harga jual terendah yang masih balik modal (mode sell order) */
  break_even_sell_price: number
  /** harga jual terendah yang masih balik modal (mode jual instan) */
  break_even_instant_price: number
  /** harga beli tertinggi yang masih untung dengan harga jual sekarang */
  max_buy_price: number
  /** sell order termurah yang sedang terpasang di kota tujuan */
  competing_sell_price: number
  /** buy order tertinggi yang sedang terpasang di kota asal */
  competing_buy_price: number
  /** penjelasan singkat langkah eksekusi, siap ditampilkan apa adanya */
  playbook: string[]
}

export type ComputeOptions = {
  premium?: boolean
  /** umur maksimum data harga BELI (jam) */
  maxBuyAgeHours?: number
  /** umur maksimum data harga JUAL (jam) */
  maxSellAgeHours?: number
  minProfit?: number
  /** margin minimum dalam persen */
  minMarginPct?: number
  /** modal yang tersedia (silver) */
  capital?: number
  /** biaya transport per kg, dikali berat item */
  transportCostPerKg?: number
  /** biaya transport flat per unit (kompatibilitas versi lama) */
  transportCostPerItem?: number
  /** persentase risiko kehilangan barang, mis. 0.05 = 5% */
  riskPct?: number
  /** volume harian minimum di kota tujuan */
  minDailyVolume?: number
  buyCities?: string[]
  sellCities?: string[]
  liquidity?: Map<string, LiquidityInfo>
}

export function parseTs(s?: string | null): number | null {
  if (!s) return null
  const clean = s.replace(/\.\d+$/, "")
  const iso = /(Z|[+-]\d{2}:\d{2})$/.test(clean) ? clean : `${clean}Z`
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

export function ageHours(s?: string | null): number | null {
  const t = parseTs(s)
  if (t == null) return null
  return (Date.now() - t) / 3_600_000
}

export function liquidityKey(item: string, city: string, quality: number): string {
  return `${item}::${city}::${quality}`
}

/** Ubah respons /stats/history menjadi peta likuiditas per (item, kota, kualitas). */
export function buildLiquidityMap(rows: HistoryRow[]): Map<string, LiquidityInfo> {
  const map = new Map<string, LiquidityInfo>()

  for (const row of rows) {
    const points = row.data ?? []
    if (!points.length) continue

    const totalCount = points.reduce((sum, p) => sum + (p.item_count ?? 0), 0)
    const weighted = points.reduce(
      (sum, p) => sum + (p.avg_price ?? 0) * (p.item_count ?? 0),
      0,
    )
    const activeDays = points.filter((p) => (p.item_count ?? 0) > 0).length
    const days = Math.max(1, points.length)

    map.set(liquidityKey(row.item_id, row.location, row.quality ?? 1), {
      avg_daily_volume: totalCount / days,
      avg_price: totalCount > 0 ? weighted / totalCount : 0,
      active_days: activeDays,
    })
  }

  return map
}

function round(n: number): number {
  return Math.round(n)
}

export function findOpportunities(
  rows: MarketRow[],
  opts: ComputeOptions = {},
): Opportunity[] {
  const {
    premium = false,
    maxBuyAgeHours = 12,
    maxSellAgeHours = 24,
    minProfit = 1,
    minMarginPct = 0,
    capital = 0,
    transportCostPerKg = 0,
    transportCostPerItem = 0,
    riskPct = 0,
    minDailyVolume = 0,
    buyCities,
    sellCities,
    liquidity,
  } = opts

  const salesTax = premium ? TAX.premium : TAX.normal

  const grouped = new Map<string, MarketRow[]>()
  for (const r of rows) {
    const key = `${r.item_id}::${r.quality ?? 1}`
    const list = grouped.get(key)
    if (list) list.push(r)
    else grouped.set(key, [r])
  }

  const results: Opportunity[] = []

  for (const [key, entries] of grouped) {
    const [item, qualityRaw] = key.split("::")
    const quality = Number(qualityRaw)
    const weight = itemWeight(item)

    for (const src of entries) {
      const buyPrice = src.sell_price_min ?? 0
      if (buyPrice <= 0) continue
      if (buyCities && !buyCities.includes(src.city)) continue
      // Black Market tidak menjual apa pun; tidak bisa jadi kota beli.
      if (INSTANT_ONLY_CITIES.has(src.city)) continue

      const buyAge = ageHours(src.sell_price_min_date)
      if (maxBuyAgeHours && buyAge != null && buyAge > maxBuyAgeHours) continue

      for (const dst of entries) {
        if (dst.city === src.city) continue
        if (sellCities && !sellCities.includes(dst.city)) continue

        const isInstantOnly = INSTANT_ONLY_CITIES.has(dst.city)
        if (isInstantOnly && !isBlackMarketEligible(item)) continue

        const flags: string[] = []

        // Opsi A: jual instan ke buy order tertinggi.
        const dstBuy = dst.buy_price_max ?? 0
        const dstBuyAge = ageHours(dst.buy_price_max_date)
        const instantValid =
          dstBuy > 0 &&
          (dstBuyAge == null || !maxSellAgeHours || dstBuyAge <= maxSellAgeHours)
        const instantProfit = instantValid
          ? dstBuy * (1 - salesTax) - buyPrice
          : Number.NEGATIVE_INFINITY

        // Opsi B: pasang sell order (tidak berlaku di Black Market).
        const dstSell = dst.sell_price_min ?? 0
        const dstSellAge = ageHours(dst.sell_price_min_date)
        const orderValid =
          !isInstantOnly &&
          dstSell > 0 &&
          (dstSellAge == null || !maxSellAgeHours || dstSellAge <= maxSellAgeHours)
        const orderProfit = orderValid
          ? dstSell * (1 - salesTax - TAX.setupFee) - buyPrice
          : Number.NEGATIVE_INFINITY

        if (!Number.isFinite(instantProfit) && !Number.isFinite(orderProfit)) continue

        const bestMode: "instant" | "order" =
          orderProfit > instantProfit ? "order" : "instant"
        const bestProfit = Math.max(instantProfit, orderProfit)
        if (!Number.isFinite(bestProfit)) continue

        const transportCost =
          transportCostPerItem > 0
            ? transportCostPerItem
            : transportCostPerKg * weight
        const risk = buyPrice * riskPct
        const net = bestProfit - transportCost - risk
        if (net < minProfit) continue

        const marginPct = buyPrice ? (net / buyPrice) * 100 : 0
        if (marginPct < minMarginPct) continue

        const liq = liquidity?.get(liquidityKey(item, dst.city, quality))
        const dailyVolume = liq?.avg_daily_volume ?? 0
        if (minDailyVolume > 0 && dailyVolume < minDailyVolume) continue

        // Berapa unit yang masuk akal dibeli: dibatasi modal DAN daya serap pasar.
        const affordable = capital > 0 ? Math.floor(capital / buyPrice) : 0
        // Asumsi konservatif: kita hanya sanggup mengambil 25% volume harian.
        const absorbable = dailyVolume > 0 ? Math.floor(dailyVolume * 0.25) : 0
        const suggestedQty =
          affordable > 0 && absorbable > 0
            ? Math.max(1, Math.min(affordable, absorbable))
            : affordable || absorbable || 1

        const totalProfit = net * suggestedQty
        // Estimasi jam yang dibutuhkan agar order terserap.
        const hoursToFill =
          dailyVolume > 0 ? Math.max(0.5, (suggestedQty / dailyVolume) * 24) : 24
        const profitPerHour = totalProfit / hoursToFill

        const priceVsAvg =
          liq && liq.avg_price > 0 ? buyPrice / liq.avg_price : null

        const ages = [dstBuyAge, dstSellAge].filter(
          (a): a is number => a != null,
        )
        const sellAge = ages.length ? Math.min(...ages) : null

        if (dailyVolume > 0 && dailyVolume < 20) flags.push("volume-tipis")
        if (dailyVolume === 0) flags.push("tanpa-data-volume")
        if (buyAge != null && buyAge > 6) flags.push("harga-beli-basi")
        if (sellAge != null && sellAge > 6) flags.push("harga-jual-basi")
        if (marginPct > 200) flags.push("margin-tidak-wajar")
        if (priceVsAvg != null && priceVsAvg < 0.5) flags.push("harga-terlalu-murah")
        if (isInstantOnly) flags.push("black-market")

        // Skor: profit per jam yang dikoreksi kepercayaan data.
        const freshnessPenalty =
          1 / (1 + Math.max(0, (buyAge ?? 0) + (sellAge ?? 0)) / 12)
        const volumeConfidence = dailyVolume > 0 ? Math.min(1, dailyVolume / 100) : 0.15
        const anomalyPenalty = flags.includes("margin-tidak-wajar") ? 0.4 : 1
        const score = profitPerHour * freshnessPenalty * volumeConfidence * anomalyPenalty

        // ---- Saran harga eksekusi -------------------------------------
        // Biaya total yang harus tertutup oleh harga jual.
        const costBase = buyPrice + transportCost + risk

        // Batas bawah harga jual agar tidak rugi.
        const breakEvenOrder = costBase / (1 - salesTax - TAX.setupFee)
        const breakEvenInstant = costBase / (1 - salesTax)

        // Sell order: pasang 1 tick di bawah penawaran termurah yang ada,
        // tapi jangan pernah di bawah titik impas.
        const competingSell = dstSell > 0 ? dstSell : 0
        const undercut = competingSell > 0 ? competingSell - 1 : breakEvenOrder * 1.1
        const suggestedSellOrder =
          orderValid && undercut > breakEvenOrder
            ? tidyPrice(undercut)
            : tidyPrice(Math.max(breakEvenOrder * 1.02, undercut))

        // Buy order di kota asal: naikkan 1 tick di atas buy order tertinggi
        // yang sedang antre, dengan plafon harga yang masih untung.
        const competingBuy = src.buy_price_max ?? 0
        const sellRevenue =
          bestMode === "order"
            ? dstSell * (1 - salesTax - TAX.setupFee)
            : dstBuy * (1 - salesTax)
        // Harga beli tertinggi yang masih menyisakan minProfit.
        const maxBuyPrice = Math.max(
          0,
          sellRevenue - transportCost - buyPrice * riskPct - minProfit,
        )
        const overbid = competingBuy > 0 ? competingBuy + 1 : buyPrice * 0.9
        const suggestedBuyOrder = tidyPrice(Math.min(Math.max(overbid, 1), maxBuyPrice))

        const playbook: string[] = []
        if (suggestedBuyOrder > 0) {
          playbook.push(
            `Pasang BUY ORDER di ${src.city} seharga ${Math.round(suggestedBuyOrder).toLocaleString("id-ID")} (order tertinggi sekarang ${Math.round(competingBuy).toLocaleString("id-ID")}). Beli instan di ${Math.round(buyPrice).toLocaleString("id-ID")} kalau tidak mau menunggu.`,
          )
        } else {
          playbook.push(
            `Beli instan di ${src.city} seharga ${Math.round(buyPrice).toLocaleString("id-ID")}. Buy order tidak disarankan karena marginnya habis.`,
          )
        }
        if (bestMode === "order") {
          playbook.push(
            `Pasang SELL ORDER di ${dst.city} seharga ${Math.round(suggestedSellOrder).toLocaleString("id-ID")} (pesaing termurah ${Math.round(competingSell).toLocaleString("id-ID")}). Jangan turun di bawah ${Math.round(breakEvenOrder).toLocaleString("id-ID")} atau rugi.`,
          )
        } else {
          playbook.push(
            `Jual INSTAN ke buy order di ${dst.city} seharga ${Math.round(dstBuy).toLocaleString("id-ID")}. Titik impas ada di ${Math.round(breakEvenInstant).toLocaleString("id-ID")}.`,
          )
        }

        results.push({
          item,
          quality,
          enchant: enchantOf(item),
          buy_city: src.city,
          buy_price: buyPrice,
          buy_age_h: buyAge,
          sell_city: dst.city,
          sell_ref_price: bestMode === "order" ? dstSell : dstBuy,
          instant_profit: round(Number.isFinite(instantProfit) ? instantProfit : 0),
          order_profit: round(Number.isFinite(orderProfit) ? orderProfit : 0),
          best_profit: round(bestProfit),
          best_mode: bestMode,
          net_after_transport: round(net),
          margin_pct: marginPct,
          sell_age_h: sellAge,
          weight,
          transport_cost: round(transportCost),
          daily_volume: Math.round(dailyVolume),
          suggested_qty: suggestedQty,
          total_profit: round(totalProfit),
          profit_per_hour: round(profitPerHour),
          price_vs_avg: priceVsAvg,
          score: round(score),
          flags,
          suggested_sell_order_price: round(suggestedSellOrder),
          suggested_buy_order_price: round(suggestedBuyOrder),
          break_even_sell_price: round(breakEvenOrder),
          break_even_instant_price: round(breakEvenInstant),
          max_buy_price: round(maxBuyPrice),
          competing_sell_price: round(competingSell),
          competing_buy_price: round(competingBuy),
          playbook,
        })
      }
    }
  }

  results.sort((a, b) => b.score - a.score || b.total_profit - a.total_profit)
  return results
}
