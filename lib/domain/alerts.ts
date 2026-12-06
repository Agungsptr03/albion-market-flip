import type { Opportunity } from "@/lib/domain/arbitrage"
import type { TrendSignal } from "@/lib/domain/momentum"
import { itemName } from "@/lib/items/catalog"
import { full, pct } from "@/lib/format"
import { validateWebhookUrl } from "@/lib/security"

const WEBHOOK_TIMEOUT_MS = 5_000

export type AlertRow = {
  id: number
  label: string
  region: string
  item_ids: string[]
  min_profit: number
  min_margin_pct: number
  min_daily_volume: number
  webhook_url: string | null
  channel: "discord" | "telegram" | "generic"
  cooldown_minutes: number
  last_fired_at: string | null
  enabled: boolean
}

export function isOnCooldown(alert: AlertRow): boolean {
  if (!alert.last_fired_at) return false
  const last = Date.parse(alert.last_fired_at)
  if (Number.isNaN(last)) return false
  return Date.now() - last < alert.cooldown_minutes * 60_000
}

export function matchOpportunities(
  alert: AlertRow,
  opportunities: Opportunity[],
): Opportunity[] {
  const watch = new Set(alert.item_ids ?? [])
  return opportunities.filter((o) => {
    if (watch.size > 0 && !watch.has(o.item)) return false
    if (o.net_after_transport < alert.min_profit) return false
    if (o.margin_pct < alert.min_margin_pct) return false
    if (alert.min_daily_volume > 0 && o.daily_volume < alert.min_daily_volume) return false
    if (o.flags.includes("margin-tidak-wajar")) return false
    return true
  })
}

function opportunityLine(o: Opportunity): string {
  const mode = o.best_mode === "instant" ? "jual instan" : "sell order"
  return [
    `**${itemName(o.item)}** (Q${o.quality})`,
    `${o.buy_city} -> ${o.sell_city} | ${mode}`,
    `beli ${full(o.buy_price)} | bersih ${full(o.net_after_transport)}/unit | margin ${pct(o.margin_pct)}`,
    `volume ${full(o.daily_volume)}/hari | saran ${full(o.suggested_qty)} unit = ${full(o.total_profit)}`,
  ].join("\n")
}

export function buildDiscordPayload(
  alert: AlertRow,
  matches: Opportunity[],
  appUrl?: string,
): unknown {
  const top = matches.slice(0, 5)
  return {
    username: "Albion Flip",
    embeds: [
      {
        title: `${alert.label} - ${matches.length} peluang`,
        url: appUrl,
        color: 0xf59e0b,
        description: top.map(opportunityLine).join("\n\n").slice(0, 3800),
        footer: {
          text: `region ${alert.region} - min profit ${full(alert.min_profit)} - ${new Date().toLocaleString("id-ID")}`,
        },
      },
    ],
  }
}

export function buildTrendPayload(
  signals: TrendSignal[],
  appUrl?: string,
): unknown {
  const top = signals.slice(0, 8)
  return {
    username: "Albion Flip",
    embeds: [
      {
        title: `Item sedang hype (${top.length})`,
        url: appUrl,
        color: 0xef4444,
        description: top
          .map(
            (s) =>
              `**${itemName(s.item)}** @ ${s.city}: harga ${pct(s.price_change_pct)}, volume ${pct(s.volume_change_pct)} (${s.verdict})`,
          )
          .join("\n")
          .slice(0, 3800),
      },
    ],
  }
}

export async function sendWebhook(
  alert: AlertRow,
  payload: unknown,
  plainText: string,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const rawUrl = alert.webhook_url ?? process.env.DISCORD_WEBHOOK_URL ?? null
  if (!rawUrl) return { ok: false, error: "webhook_url kosong" }

  const valid = validateWebhookUrl(rawUrl)
  if (!valid.ok) return { ok: false, error: valid.error }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS)

  try {
    let body: string
    if (alert.channel === "telegram") {
      const chatId = process.env.TELEGRAM_CHAT_ID
      if (!chatId) return { ok: false, error: "TELEGRAM_CHAT_ID belum diatur" }
      body = JSON.stringify({
        chat_id: chatId,
        text: plainText.slice(0, 4000),
      })
    } else {
      body = JSON.stringify(payload)
    }

    const res = await fetch(valid.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: controller.signal,
    })

    if (!res.ok) {
      const errText = (await res.text()).slice(0, 200)
      return { ok: false, status: res.status, error: errText || `HTTP ${res.status}` }
    }
    return { ok: true, status: res.status }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message.slice(0, 200) : "gagal kirim",
    }
  } finally {
    clearTimeout(timer)
  }
}

export function plainTextSummary(alert: AlertRow, matches: Opportunity[]): string {
  return (
    `${alert.label} - ${matches.length} peluang\n\n` +
    matches.slice(0, 5).map(opportunityLine).join("\n\n")
  )
}