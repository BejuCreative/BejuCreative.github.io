// playbook-optin — Supabase Edge Function. Deploy with --no-verify-jwt.
// The email gate of The 2027 Coach Playbook (bejucreative.digital/playbook/).
// POST {first_name, email, consent, consent_text, fill_ms, website(honeypot), src, kw, vid, utm_*, sid, test}
//  → one funnel_events row per email (event "optin", source "playbook", dedupe_key playbook:<email>)
//  → GHL (our sub-account): upsert the contact, then ADD the tag "playbook_2027" (never replaces existing tags).
//    Simas's side enrols that tag into the nurture; this function sends no email itself. Contacts already tagged
//    bj-optin (BJ 04 sends them the playbook) get no new tag, so they never get it twice.
//  → {ok:true, pdf} so the page unlocks at once. Bots and repeats get the same answer and change nothing.
// Hardening: origin whitelist (CORS), 4 KB body cap, honeypot + minimum fill time, per-IP rate limit, dedupe per email,
// no secrets or upstream errors in responses. Secrets from env only: GHL_BEJU_TOKEN, GHL_BEJU_LOCATION (optional),
// SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (auto-set).
import { clean, dedupeKey, originOk } from "./logic.ts";

const PDF = "/playbook/The-2027-Coach-Playbook.pdf";
const MAX_BODY = 4 * 1024;
const PER_IP_HOUR = Number(Deno.env.get("PLAYBOOK_PER_IP_HOUR") ?? "8");
const GHL = "https://services.leadconnectorhq.com";
const hits = new Map<string, number[]>();

const cors = (origin: string | null): Record<string, string> => {
  const base = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
  return originOk(origin) ? { ...base, "Access-Control-Allow-Origin": origin! } : base;
};
const json = (body: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sb(path: string, init: RequestInit = {}) {
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  try {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...init, signal: AbortSignal.timeout(8000),
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal", ...(init.headers ?? {}) } });
    return r.ok ? r : null;
  } catch { return null; }
}

async function ghl(first: string, email: string): Promise<string> {
  const tok = Deno.env.get("GHL_BEJU_TOKEN"), loc = Deno.env.get("GHL_BEJU_LOCATION");
  if (!tok || !loc) return "skipped";
  const h = { Authorization: `Bearer ${tok}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json", "User-Agent": "beju-playbook/1.0" };
  try {
    const up = await fetch(`${GHL}/contacts/upsert`, { method: "POST", headers: h, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ locationId: loc, email, firstName: first, source: "Playbook 2027" }) });
    if (!up.ok) return `upsert_${up.status}`;
    const contact = (await up.json().catch(() => ({})))?.contact;
    const id = contact?.id;
    if (!id) return "no_id";
    // Simas's BJ 04 already sends the playbook to bj-optin contacts: no new tag, so no second send
    if (Array.isArray(contact.tags) && contact.tags.some((t: string) => String(t).toLowerCase() === "bj-optin")) return "skip_bj_optin";
    const tg = await fetch(`${GHL}/contacts/${id}/tags`, { method: "POST", headers: h, signal: AbortSignal.timeout(10000), body: JSON.stringify({ tags: ["playbook_2027"] }) });
    return tg.ok ? "ok" : `tag_${tg.status}`;
  } catch { return "failed"; }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const h = cors(origin);
  if (req.method === "OPTIONS") return new Response(null, { status: originOk(origin) ? 204 : 403, headers: h });
  if (req.method !== "POST") return json({ error: "method" }, 405, h);
  if (!originOk(origin)) return json({ error: "origin" }, 403, h);
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_BODY) return json({ error: "too_big" }, 413, h);
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY) return json({ error: "too_big" }, 413, h);
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return json({ error: "bad_json" }, 400, h); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "bad_json" }, 400, h);

  const c = clean(body);
  if (!c.ok && c.reason === "bot") return json({ ok: true, pdf: PDF }, 200, h);
  if (!c.ok) return json({ error: "bad_contact" }, 400, h);

  const ip = await sha(req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local");
  const now = Date.now();
  const mine = (hits.get(ip) ?? []).filter((t) => t > now - 3600e3);
  if (mine.length >= PER_IP_HOUR) return json({ error: "slow" }, 429, h);
  mine.push(now); hits.set(ip, mine);

  const key = dedupeKey(c.email) + (c.test ? ":test" : "");
  const seen = await sb(`funnel_events?select=id&dedupe_key=eq.${encodeURIComponent(key)}&limit=1`);
  const rows = seen ? await seen.json().catch(() => []) : [];
  if (Array.isArray(rows) && rows.length) return json({ ok: true, pdf: PDF, repeat: true }, 200, h);

  const ghlStatus = await ghl(c.first, c.email);
  await sb("funnel_events?on_conflict=dedupe_key", { method: "POST", headers: { Prefer: "return=minimal,resolution=ignore-duplicates" },
    body: JSON.stringify({ email: c.email, event: "optin", source: c.test ? "playbook_test" : "playbook", dedupe_key: key,
      data: { magnet: "playbook_2027", first_name: c.first, consent: c.consent, consent_text: c.consentText, consent_at: new Date().toISOString(),
        ghl: ghlStatus, ip_hash: ip, ...c.attr } }) });
  return json({ ok: true, pdf: PDF }, 200, h);
});
