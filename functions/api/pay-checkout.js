// POST /api/pay-checkout — same-origin proxy to the centralized billing
// endpoint (mehyar.us/api/pay/checkout). Kept intact behind the FREE_MODE
// flip: the paid path still exists for reversal; the free UI simply no
// longer routes buyers here. Nothing Stripe-side is deleted.
export async function onRequestPost(context) {
  const body = await context.request.text();
  const resp = await fetch("https://mehyar.us/api/pay/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
  return new Response(await resp.text(), {
    status: resp.status,
    headers: { "content-type": resp.headers.get("content-type") || "application/json", "cache-control": "no-store" },
  });
}
