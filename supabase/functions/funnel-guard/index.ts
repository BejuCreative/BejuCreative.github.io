// funnel-guard (12-21): two cloud-only jobs for the inbound funnel, run by pg_cron every 15 min. No Mac in the chain.
//   POST {action:"paid"}   -> new paid Stripe charges since `since_min` (default 60) -> GHL tag "bj-paid" on the payer
//                             (add-only, never removes tags). Dedupe per charge via funnel_events.dedupe_key, so the
//                             overlapping look-back never tags twice. {dry:true} lists what it WOULD tag and writes nothing.
//   POST {action:"health"} -> pings audit / sample-order / playbook-optin + one cheap GHL GET. Any failure -> one Slack line
//                             in #claude-sync, at most 1 per check per hour (funnel_events dedupe_key health|check|hour).
// Auth: header x-cron-secret = CRON_SECRET (pg_cron) or AUDIT_CRON_SECRET (the other inbound crons). Secrets from env only: CRON_SECRET, STRIPE_SECRET_KEY, GHL_BEJU_TOKEN,
// GHL_BEJU_LOCATION, SLACK_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Changes no Stripe settings (read-only list call).
const env = (k: string) => Deno.env.get(k) ?? "";
const SLACK_CHANNEL = "C0C5UD86XFX";
const FN = "https://zfnpvcrnujxlycmqukqs.supabase.co/functions/v1";
const SITE = "https://bejucreative.digital";
const GHL = "https://services.leadconnectorhq.com";

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}
function sb(path: string, init: RequestInit = {}) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`,
    "Content-Type": "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(10000) });
}
// Claims a dedupe key: true = first time (row written), false = already there.
async function claim(key: string, row: Record<string, unknown>): Promise<boolean> {
  const r = await sb("funnel_events", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...row, dedupe_key: key }) });
  return r.ok;   // 409 on the unique index = seen before
}
async function slack(text: string) {
  const t = env("SLACK_TOKEN"); if (!t) return "skipped";
  const r = await fetch("https://slack.com/api/chat.postMessage", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({ channel: SLACK_CHANNEL, text, unfurl_links: false, unfurl_media: false }), signal: AbortSignal.timeout(8000) }).catch(() => null);
  return (r ? await r.json().catch(() => ({})) : {}).ok ? "ok" : "failed";
}
const ghlH = () => ({ Authorization: `Bearer ${env("GHL_BEJU_TOKEN")}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" });

async function tagPaid(email: string): Promise<string> {
  const loc = env("GHL_BEJU_LOCATION"); if (!env("GHL_BEJU_TOKEN") || !loc) return "skipped";
  const up = await fetch(GHL + "/contacts/upsert", { method: "POST", headers: ghlH(), body: JSON.stringify({ locationId: loc, email, source: "Stripe payment" }), signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (!up?.ok) return `upsert_${up?.status ?? "err"}`;
  const id = (await up.json().catch(() => ({})))?.contact?.id;
  if (!id) return "no_id";
  const t = await fetch(`${GHL}/contacts/${id}/tags`, { method: "POST", headers: ghlH(), body: JSON.stringify({ tags: ["bj-paid"] }), signal: AbortSignal.timeout(10000) }).catch(() => null);
  return t?.ok ? "ok" : `tag_${t?.status ?? "err"}`;
}

async function paid(dry: boolean, sinceMin: number) {
  const key = env("STRIPE_SECRET_KEY"); if (!key) return { ok: false, error: "no_stripe_key" };
  const since = Math.floor(Date.now() / 1000) - sinceMin * 60;
  const q = new URLSearchParams({ "created[gte]": String(since), limit: "100" }); q.append("expand[]", "data.customer");
  const r = await fetch(`https://api.stripe.com/v1/charges?${q}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) return { ok: false, error: `stripe_${r.status}` };
  const list = (await r.json()).data ?? [];
  const out: { charge: string; email: string; amount: number; result: string }[] = [];
  for (const c of list) {
    if (!c.paid || c.status !== "succeeded" || c.refunded) continue;
    const email = String(c.billing_details?.email || c.receipt_email || (typeof c.customer === "object" ? c.customer?.email : "") || "").trim().toLowerCase();
    if (!email) { out.push({ charge: c.id, email: "", amount: c.amount, result: "no_email" }); continue; }
    if (dry) { out.push({ charge: c.id, email, amount: c.amount, result: "would_tag" }); continue; }
    const first = await claim(`bj_paid|${c.id}`, { email, event: "won", source: "stripe", data: { charge: c.id, amount: c.amount, currency: c.currency, tag: "bj-paid" } });
    if (!first) { out.push({ charge: c.id, email, amount: c.amount, result: "seen" }); continue; }
    out.push({ charge: c.id, email, amount: c.amount, result: await tagPaid(email) });
  }
  return { ok: true, dry, since_min: sinceMin, checked: list.length, results: out };
}

async function health() {
  const go = async (name: string, f: () => Promise<boolean | string>) => {
    try { const v = await f(); return { name, ok: v === true, info: v === true ? "" : String(v) }; }
    catch (e) { return { name, ok: false, info: String((e as Error).message ?? e).slice(0, 80) }; }
  };
  const post = (fn: string, body: unknown) => fetch(`${FN}/${fn}`, { method: "POST", headers: { Origin: SITE, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const opt = (fn: string) => fetch(`${FN}/${fn}`, { method: "OPTIONS", headers: { Origin: SITE, "Access-Control-Request-Method": "POST" }, signal: AbortSignal.timeout(15000) });
  const checks = await Promise.all([
    go("audit", async () => { const r = await post("missed-money-audit", { action: "report", id: "00000000-0000-4000-8000-000000000000" }); await r.body?.cancel(); return r.status < 500 || `status_${r.status}`; }),
    go("sample-order", async () => { const r = await post("sample-order", { email: "health@example.test", mode: "inbound", name: "Health" });
      const d = await r.json().catch(() => ({})); return (r.ok && d.dry === true) || `status_${r.status}`; }),
    go("playbook-optin", async () => { const r = await opt("playbook-optin"); await r.body?.cancel(); return r.status === 204 || `status_${r.status}`; }),
    go("ghl-token", async () => { const r = await fetch(`${GHL}/locations/${env("GHL_BEJU_LOCATION")}`, { headers: ghlH(), signal: AbortSignal.timeout(10000) }); await r.body?.cancel(); return r.ok || `status_${r.status}`; }),
  ]);
  const hour = new Date().toISOString().slice(0, 13);
  const alerts: string[] = [];
  for (const c of checks.filter(c => !c.ok)) {
    if (await claim(`health|${c.name}|${hour}`, { event: "health_alert", source: "funnel-guard", data: { check: c.name, info: c.info } }))
      alerts.push(`${c.name} (${c.info})`);
  }
  if (alerts.length) await slack(`[Funnel health] FAILING: ${alerts.join(" · ")}. Leads may be lost until fixed. (funnel-guard, every 15 min; 1 alert/hour per check)`);
  return { ok: true, checks, alerted: alerts };
}

Deno.serve(async (req) => {
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
  if (req.method !== "POST") return json({ ok: false }, 405);
  const cs = req.headers.get("x-cron-secret") ?? "";
  if (!safeEqual(cs, env("CRON_SECRET")) && !safeEqual(cs, env("AUDIT_CRON_SECRET"))) return json({ ok: false, error: "unauthorized" }, 401);
  const a = await req.json().catch(() => ({}));
  if (a.action === "paid") return json(await paid(a.dry === true, Math.min(Math.max(Number(a.since_min) || 60, 5), a.dry === true ? 43200 : 1440)));
  if (a.action === "health") return json(await health());
  return json({ ok: false, error: "action" }, 400);
});
