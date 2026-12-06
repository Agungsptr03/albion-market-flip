import { describe, it, expect } from "vitest"
import {
  checkRateLimitIp,
  timingSafeBearerCheck,
  validateWebhookUrl,
} from "@/lib/security"

describe("security - timingSafeBearerCheck", () => {
  it("accepts matching Bearer token", () => {
    expect(timingSafeBearerCheck("Bearer super-secret-token-123", "super-secret-token-123")).toBe(
      true,
    )
  })

  it("rejects wrong token, missing Bearer prefix, or empty secret", () => {
    expect(timingSafeBearerCheck("Bearer wrong-token", "super-secret-token-123")).toBe(false)
    expect(timingSafeBearerCheck("super-secret-token-123", "super-secret-token-123")).toBe(false)
    expect(timingSafeBearerCheck("Bearer anything", "")).toBe(false)
    expect(timingSafeBearerCheck(null, "super-secret-token-123")).toBe(false)
  })
})

describe("security - validateWebhookUrl SSRF protection", () => {
  it("allows valid HTTPS Discord/Telegram webhook URLs", () => {
    const res = validateWebhookUrl("https://discord.com/api/webhooks/123456/abcdef")
    expect(res.ok).toBe(true)
  })

  it("blocks plain HTTP URLs", () => {
    const res = validateWebhookUrl("http://discord.com/api/webhooks/123/abc")
    expect(res.ok).toBe(false)
  })

  it("blocks localhost, private RFC1918 IPs, and cloud metadata IPs", () => {
    expect(validateWebhookUrl("https://localhost:3000/hook").ok).toBe(false)
    expect(validateWebhookUrl("https://127.0.0.1/hook").ok).toBe(false)
    expect(validateWebhookUrl("https://10.0.0.5/hook").ok).toBe(false)
    expect(validateWebhookUrl("https://192.168.1.10/hook").ok).toBe(false)
    expect(validateWebhookUrl("https://172.20.0.2/hook").ok).toBe(false)
    expect(validateWebhookUrl("https://169.254.169.254/latest/meta-data").ok).toBe(false)
    expect(validateWebhookUrl("https://[::1]/hook").ok).toBe(false)
  })
})

describe("security - checkRateLimitIp", () => {
  it("enforces per-minute limit per IP and bucket", () => {
    const makeReq = () =>
      new Request("http://localhost/api/scan", {
        headers: { "x-forwarded-for": "203.0.113.77" },
      })

    expect(checkRateLimitIp(makeReq(), "test-bucket", 2).allowed).toBe(true)
    expect(checkRateLimitIp(makeReq(), "test-bucket", 2).allowed).toBe(true)
    const blocked = checkRateLimitIp(makeReq(), "test-bucket", 2)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1)
  })
})