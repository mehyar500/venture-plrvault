// GET /api/free-sample — free sampler download, no email needed.
// Rate-limited to 1 claim/day/IP (as the page copy promises), logged in
// free_claims (brand 'plrvault'), then redirects to the sampler ZIP asset.
import { LIMITS, json, sha256Hex, clientIp } from "../_shared/free.js";

const SAMPLE_PATH = "/free/plr-vault-sampler-e972fe5123db62a954d636eb60f79e1f.zip";

export async function onRequestGet(context) {
  const { request, env } = context;
  if (env.LEADS_DB) {
    const ipHash = await sha256Hex(clientIp(request));
    const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
    const row = await env.LEADS_DB.prepare(
      `SELECT COUNT(*) AS n FROM free_claims WHERE brand='plrvault' AND ip=? AND claimed_at>=?`
    ).bind(ipHash, dayStart.toISOString()).first();
    if ((row?.n ?? 0) >= LIMITS.samplerPerIpPerDay) {
      return json({ ok: false, error: "rate_limited", limit: "sampler_per_ip_day", max: LIMITS.samplerPerIpPerDay }, 429);
    }
    await env.LEADS_DB.prepare(
      `INSERT INTO free_claims (brand, ip) VALUES ('plrvault', ?)`
    ).bind(ipHash).run();
  }
  return Response.redirect(new URL(SAMPLE_PATH, request.url).toString(), 302);
}

export async function onRequest(context) {
  if (context.request.method !== "GET") return json({ ok: false, error: "method_not_allowed" }, 405);
  return onRequestGet(context);
}
