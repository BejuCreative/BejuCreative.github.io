// sample-order (12-20, /sample/ v2): the handoffs for one SAMPLE quiz order. The page posts the same JSON to brief-intake
// (Hub's function: CRM briefs row + CRM bell, unchanged) and to HERE. This function does everything else, once per email per day:
//   1) funnel_events "sample_ordered" (dedupe key = the once-a-day guard for steps 2-5)
//   2) Samples row: CRM pipeline insert first, then the Samples sheet append (same as samples/pipeline_write.pipeline_insert;
//      ops-sync copies sheet -> pipeline every 10 min, so the sheet copy keeps it). Skipped when the lead already has a row
//      (a cold yes already has one; the brief is joined from briefs).
//   3) GHL webhook (GHL_SAMPLE_WEBHOOK; skipped while unset) with tags sample_inbound|sample_cold, hot, founder_review
//   4) Slack alert in #claude-sync for hot orders and founder reviews (same channel + token as the audit's hot alert)
// Rules (tier, auto-accept, owner, row shape) live in logic.ts. Public endpoint: origin check, size cap, no secrets in.
// An email ending in @example.test runs dry: returns what it would do, writes nothing (deploy checks).
// Secrets from env only: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN, TEAM_SHEET_ID,
// SLACK_TOKEN (optional), GHL_SAMPLE_WEBHOOK (optional).
import { COLS, grade, owner, parse, samplesRow, slackText, tags } from "./logic.ts";

const ORIGIN = /^https:\/\/(www\.)?bejucreative\.digital$|^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
const SLACK_CHANNEL = "C0C5UD86XFX";
const env = (k: string) => Deno.env.get(k) ?? "";
const cors = (o: string) => ({ "Access-Control-Allow-Origin": ORIGIN.test(o) ? o : "https://bejucreative.digital",
  "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Vary": "Origin" });

function sb(path: string, init: RequestInit = {}) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`,
    "Content-Type": "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(10000) });
}
async function googleToken() {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), refresh_token: env("GOOGLE_REFRESH_TOKEN"), grant_type: "refresh_token" }) });
  if (!r.ok) throw new Error("google token " + r.status);
  return (await r.json()).access_token as string;
}
async function slack(text: string) {
  const t = env("SLACK_TOKEN"); if (!t) return "skipped";
  const r = await fetch("https://slack.com/api/chat.postMessage", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({ channel: SLACK_CHANNEL, text, unfurl_links: false, unfurl_media: false }), signal: AbortSignal.timeout(8000) }).catch(() => null);
  const d = r ? await r.json().catch(() => ({})) : {};
  return d.ok ? "ok" : "failed";
}

Deno.serve(async (req) => {
  const o = req.headers.get("origin") ?? "", H = { ...cors(o), "Content-Type": "application/json" };
  const out = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: H });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(o) });
  if (req.method !== "POST") return out({ ok: false }, 405);
  if (!ORIGIN.test(o)) return out({ ok: false, error: "origin" }, 403);
  const raw = await req.text(); if (raw.length > 12000) return out({ ok: false, error: "too_big" }, 413);
  let a: Record<string, unknown>; try { a = JSON.parse(raw); } catch { return out({ ok: false, error: "json" }, 400); }
  if (String(a.website ?? "").trim()) return out({ ok: true });                 // honeypot
  const ord = parse(a); if (!ord) return out({ ok: false, error: "email" }, 400);
  const g = grade(ord), tg = tags(ord, g), dry = ord.email.endsWith("@example.test");
  const local = /^http:\/\/(localhost|127\.0\.0\.1)/.test(o);                 // local page = test: dry as well

  // owner: push_ledger side for this email, else Benas
  const lr = await sb(`push_ledger?select=side&email=eq.${encodeURIComponent(ord.email)}&limit=1`).catch(() => null);
  const side = lr && lr.ok ? ((await lr.json())[0]?.side ?? null) : null;
  const own = owner(side);
  const now = new Date(), row = samplesRow(ord, g, own, now);
  const ghlPayload = { first_name: ord.name, email: ord.email, phone_or_ig: ord.ig_or_phone, channel_url: ord.channel_url, channel_name: ord.channel_name,
    subscribers: ord.subscribers || "", tier: g.tier, founder_review: g.review, tags: tg, src: ord.mode === "cold" ? "cold" : ord.mode === "audit" ? "audit" : "sample",
    lead_keyword: String(a.kw ?? "").slice(0, 40), video: ord.video, style: ord.style, cta: ord.cta, owner: own,
    audit_id: String(a.audit_id ?? "").slice(0, 80), sells: ord.sells_keys.join(","), revenue: ord.revenue_key };
  if (dry || local) return out({ ok: true, dry: true, tier: g.tier, review: g.review, owner: own, tags: tg, samples_row: row, ghl: ghlPayload,
    slack: g.tier === "hot" || g.review ? slackText(ord, g, own) : null });

  // 1) once a day per email: the dedupe row decides whether steps 2-4 run
  const day = now.toISOString().slice(0, 10);
  const fe = await sb("funnel_events?on_conflict=dedupe_key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ email: ord.email, event: "sample_ordered", stage: g.review ? "review" : "ordered", source: ord.mode, tier: g.tier,
      data: { tags: tg, owner: own, subscribers: ord.subscribers, audit_id: a.audit_id ?? null }, dedupe_key: `sample_ordered|${ord.email}|${day}` }) }).catch(() => null);
  const fresh = fe && fe.ok ? ((await fe.json().catch(() => [])) as unknown[]).length > 0 : true;   // table error: still hand off
  if (!fresh) return out({ ok: true, dup: true });

  const done: Record<string, string> = {};
  // 2) Samples row (skip when the lead already has one)
  try {
    const ex = await sb(`pipeline?select=email,status&email=eq.${encodeURIComponent(ord.email)}&limit=1`);
    const have = ex.ok ? ((await ex.json()) as unknown[]).length > 0 : false;
    if (have) done.samples = "exists";
    else {
      const ins = await sb("pipeline", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ email: ord.email, name: row.Name,
        show: row["Show / channel"], owner: own, inbox: row.Inbox, status: row.Status, yes_at: now.toISOString(),
        due_at: new Date(now.getTime() + 864e5).toISOString(), next_action: row["Next action"], notes: row.Notes, source: "sample-quiz" }) });
      done.samples = ins.ok ? "crm" : "crm_failed";
      try {
        const tok = await googleToken();
        const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${env("TEAM_SHEET_ID")}/values/${encodeURIComponent("'Samples'!A:Q")}:append?valueInputOption=RAW`,
          { method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
            body: JSON.stringify({ values: [COLS.map(c => (row as Record<string, string>)[c] ?? "")] }), signal: AbortSignal.timeout(10000) });
        done.samples += r.ok ? "+sheet" : "+sheet_failed";
      } catch { done.samples += "+sheet_failed"; }
    }
  } catch { done.samples = "failed"; }
  // 3) GHL
  const hook = env("GHL_SAMPLE_WEBHOOK");
  if (hook) {
    const r = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ghlPayload), signal: AbortSignal.timeout(10000) }).catch(() => null);
    done.ghl = r?.ok ? "ok" : "failed";
  } else done.ghl = "skipped";
  // 4) Slack: hot orders and founder reviews
  done.slack = g.tier === "hot" || g.review ? await slack(slackText(ord, g, own)) : "none";
  if (Object.values(done).some(v => /failed/.test(v))) console.error("sample-order", ord.email.replace(/^(.).*@/, "$1***@"), JSON.stringify(done));
  return out({ ok: true, tier: g.tier, review: g.review });
});
