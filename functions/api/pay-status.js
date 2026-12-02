// GET /api/pay-status?token=... — same-origin proxy to the centralized
// billing status endpoint (mehyar.us/api/pay/status). Kept for legacy paid
// orders and FREE_MODE reversal; the free flow does not use it.
export async function onRequestGet(context) {
  const token = new URL(context.request.url).searchParams.get("token") || "";
  const resp = await fetch("https://mehyar.us/api/pay/status?token=" + encodeURIComponent(token), {
    headers: { accept: "application/json" },
  });
  return new Response(await resp.text(), {
    status: resp.status,
    headers: { "content-type": resp.headers.get("content-type") || "application/json", "cache-control": "no-store" },
  });
}
