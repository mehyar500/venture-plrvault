// POST /api/plrvault/free — FREE_MODE capture gate for the full PLR Vault.
// Validates email + consent, screens inputs for injection patterns, enforces
// per-IP / per-email / global daily caps (counted in free_claims, brand
// 'plrvault-free'), records the capture in subscribers_global (brand
// 'plrvault', source-tagged via status flow) and free_claims, then mints a
// one-person download token (plrvault_free_tokens) for /api/plrvault/download.
import { FREE_MODE, LIMITS, looksLikeInjection, json, sha256Hex, clientIp, validEmail } from "../../_shared/free.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!FREE_MODE) return json({ ok: false, error: "free_mode_off" }, 404);
  if (!env.LEADS_DB) return json({ ok: false, error: "db_unavailable" }, 503);

  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "bad_json" }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  const name = String(body.name || "").trim();
  const consent = body.consent === true;

  // Injection screen: user-supplied text is data only; canned probes are rejected inert.
  if (looksLikeInjection(email) || looksLikeInjection(name)) {
    return json({ ok: false, error: "input_rejected" }, 400);
  }
  if (!validEmail(email)) return json({ ok: false, error: "invalid_email" }, 400);
  if (name.length > 80) return json({ ok: false, error: "input_rejected" }, 400);
  if (!consent) return json({ ok: false, error: "consent_required" }, 400);

  const db = env.LEADS_DB;
  const ipHash = await sha256Hex(clientIp(request));
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  const since = dayStart.toISOString();

  const counts = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM free_claims WHERE brand='plrvault-free' AND ip=? AND claimed_at>=?) AS ip_n,
       (SELECT COUNT(*) FROM free_claims WHERE brand='plrvault-free' AND claimed_at>=?) AS global_n`
  ).bind(ipHash, since, since).first();

  const emailClaims = await db.prepare(
    `SELECT COUNT(*) AS n FROM plrvault_free_tokens WHERE email=? AND created_at>=?`
  ).bind(email, since).first();

  if ((counts?.ip_n ?? 0) >= LIMITS.perIpPerDay) {
    return json({ ok: false, error: "rate_limited", limit: "per_ip_day", max: LIMITS.perIpPerDay }, 429);
  }
  if ((emailClaims?.n ?? 0) >= LIMITS.perEmailPerDay) {
    return json({ ok: false, error: "rate_limited", limit: "per_email_day", max: LIMITS.perEmailPerDay }, 429);
  }
  if ((counts?.global_n ?? 0) >= LIMITS.globalPerDay) {
    return json({ ok: false, error: "rate_limited", limit: "global_day", max: LIMITS.globalPerDay }, 429);
  }

  const tokenBytes = new Uint8Array(24);
  crypto.getRandomValues(tokenBytes);
  const token = Array.from(tokenBytes).map((b) => b.toString(16).padStart(2, "0")).join("");

  await db.batch([
    db.prepare(`INSERT INTO free_claims (brand, ip) VALUES ('plrvault-free', ?)`).bind(ipHash),
    db.prepare(
      `INSERT INTO subscribers_global (email, brand, status) VALUES (?, 'plrvault', 'subscribed')
       ON CONFLICT(email, brand) DO UPDATE SET status='subscribed', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`
    ).bind(email),
    db.prepare(`INSERT INTO plrvault_free_tokens (token, email) VALUES (?, ?)`).bind(token, email),
  ]);

  return json({ ok: true, free: true, download_url: `/api/plrvault/download?t=${token}` });
}

export async function onRequest(context) {
  if (context.request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  return onRequestPost(context);
}
