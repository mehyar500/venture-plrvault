// GET /api/plrvault/download?t=<token> — serves the full vault ZIP to a
// token minted by the free capture gate. The ZIP itself lives at an
// unlinked asset path; this function is the only intended door.
import { json } from "../../_shared/free.js";

const ZIP_PATH = "/vault-assets/plr-vault-2caf019f2c3a400d9f62c070fff0e8f4.zip";
const MAX_DOWNLOADS_PER_TOKEN = 10;

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.LEADS_DB) return json({ ok: false, error: "db_unavailable" }, 503);
  const token = new URL(request.url).searchParams.get("t") || "";
  if (!/^[a-f0-9]{48}$/.test(token)) return json({ ok: false, error: "invalid_token" }, 403);

  const row = await env.LEADS_DB.prepare(
    `SELECT email, downloads FROM plrvault_free_tokens WHERE token=?`
  ).bind(token).first();
  if (!row) return json({ ok: false, error: "invalid_token" }, 403);
  if (row.downloads >= MAX_DOWNLOADS_PER_TOKEN) {
    return json({ ok: false, error: "rate_limited", limit: "per_token_downloads", max: MAX_DOWNLOADS_PER_TOKEN }, 429);
  }

  const assetUrl = new URL(ZIP_PATH, request.url);
  const assetResp = await env.ASSETS.fetch(assetUrl);
  if (!assetResp.ok) return json({ ok: false, error: "asset_missing" }, 502);

  await env.LEADS_DB.prepare(
    `UPDATE plrvault_free_tokens SET downloads = downloads + 1 WHERE token=?`
  ).bind(token).run();

  const headers = new Headers(assetResp.headers);
  headers.set("content-type", "application/zip");
  headers.set("content-disposition", 'attachment; filename="plr-vault.zip"');
  headers.set("cache-control", "no-store");
  return new Response(assetResp.body, { status: 200, headers });
}

export async function onRequest(context) {
  if (context.request.method !== "GET") return json({ ok: false, error: "method_not_allowed" }, 405);
  return onRequestGet(context);
}
