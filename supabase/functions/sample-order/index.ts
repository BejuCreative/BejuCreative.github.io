// sample-order (12-20, /sample/ v2): the handoffs for one SAMPLE quiz order. The page posts the same JSON to brief-intake
// (Hub's function: CRM briefs row + CRM bell, unchanged) and to HERE. This function does everything else, once per email per day:
//   1) funnel_events "sample_ordered" (dedupe key = the once-a-day guard for steps 2-5)
//   2) Samples row: CRM pipeline insert first, then the Samples sheet append (same as samples/pipeline_write.pipeline_insert;
//      ops-sync copies sheet -> pipeline every 10 min, so the sheet copy keeps it). Skipped when the lead already has a row
//      (a cold yes already has one; the brief is joined from briefs).
//   3) GHL: the webhook GHL_SAMPLE_WEBHOOK when set; otherwise straight API (GHL_BEJU_TOKEN/LOCATION): contact + tags
//      sample_inbound|sample_cold, sample_from_audit, hot, founder_review + BJ Inbound deal at "Sample ordered" + internal note
//   4) Slack alert in #claude-sync for hot orders and founder reviews (same channel + token as the audit's hot alert)
// Rules (tier, auto-accept, owner, row shape, bot checks) live in logic.ts. Public endpoint, hardened 12-21: origin allow-list
// (CORS), JSON only, 12 KB cap, honeypot + fill-time check (bots get ok and nothing runs), 12 req/min burst + 4 orders/h per IP
// (hashed), once a day per email, links must be http(s), Slack text escaped. Responses never carry secrets or the webhook URL.
// An email ending in @example.test runs dry: returns what it would do, writes nothing (deploy checks).
// Secrets from env only: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN, TEAM_SHEET_ID,
// SLACK_TOKEN (optional), GHL_SAMPLE_WEBHOOK (optional), GHL_BEJU_TOKEN + GHL_BEJU_LOCATION (optional).
import { botReason, COLS, grade, MAX_BODY, owner, parse, samplesRow, slackText, tags } from "./logic.ts";

const PER_IP_HOUR = 4;                                    // real orders per IP per hour (an office or a family can share one)
const BURST = new Map<string, number[]>();                // per-isolate burst guard: 12 requests a minute per IP
function burst(ip: string) {
  const now = Date.now(), t = (BURST.get(ip) ?? []).filter(x => now - x < 60000); t.push(now); BURST.set(ip, t);
  if (BURST.size > 5000) BURST.clear();
  return t.length > 12;
}
async function sha(x: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x + "|beju-sample"));
  return [...new Uint8Array(b)].slice(0, 16).map(v => v.toString(16).padStart(2, "0")).join("");
}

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
// GHL without a workflow (12-21): the contact, its tags, the "BJ Inbound" deal at "Sample ordered" and an internal note, straight
// through the API with the location token the playbook already uses. Sends nothing to the lead: no workflow is triggered here
// (every BJ workflow is a draft today; if Simas's side later adds a tag-triggered one, that is their send, under their rules).
const GHL = "https://services.leadconnectorhq.com";
const BJ_INBOUND = "71WQ60QyI04ZTf0PUEP4", SAMPLE_ORDERED = "30e699ef-5397-42b0-a5ee-7338dd3b70e7";
async function ghlApi(o: { email: string; name: string; tags: string[]; title: string; note: string; ig: string }): Promise<string> {
  const tok = env("GHL_BEJU_TOKEN"), loc = env("GHL_BEJU_LOCATION");
  if (!tok || !loc) return "skipped";
  const h = { Authorization: `Bearer ${tok}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json", "User-Agent": "beju-sample/1.0" };
  const call = (path: string, body: unknown) => fetch(GHL + path, { method: "POST", headers: h, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  try {
    const up = await call("/contacts/upsert", { locationId: loc, email: o.email, firstName: o.name || undefined, source: "Sample quiz" });
    if (!up.ok) return `upsert_${up.status}`;
    const id = (await up.json().catch(() => ({})))?.contact?.id as string | undefined;
    if (!id) return "no_id";
    const steps = await Promise.all([
      call(`/contacts/${id}/tags`, { tags: o.tags }),                                   // adds; never removes the contact's other tags
      call("/opportunities/upsert", { locationId: loc, pipelineId: BJ_INBOUND, pipelineStageId: SAMPLE_ORDERED, contactId: id, name: o.title, status: "open" }),
      call(`/contacts/${id}/notes`, { body: o.note }),
    ].map(p => p.then(r => r.ok, () => false)));
    return steps.every(Boolean) ? "ok" : "partial_" + steps.map(x => x ? 1 : 0).join("");
  } catch { return "failed"; }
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
  if (!/^(application\/json|text\/plain)/i.test(req.headers.get("content-type") ?? "")) return out({ ok: false, error: "type" }, 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return out({ ok: false, error: "too_big" }, 413);
  const raw = await req.text(); if (raw.length > MAX_BODY) return out({ ok: false, error: "too_big" }, 413);
  let a: Record<string, unknown>; try { a = JSON.parse(raw); } catch { return out({ ok: false, error: "json" }, 400); }
  if (!a || typeof a !== "object" || Array.isArray(a)) return out({ ok: false, error: "json" }, 400);
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (burst(ip)) return out({ ok: false, error: "slow" }, 429);
  const bot = botReason(a);
  if (bot) { console.log("sample-order drop", bot); return out({ ok: true }); }   // bots get a normal answer and nothing runs
  const ord = parse(a); if (!ord) return out({ ok: false, error: "email" }, 400);
  const ipH = await sha(ip);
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

  // 0) per-IP limit over the last hour (stored orders carry the IP hash, never the IP)
  const since = new Date(now.getTime() - 3600e3).toISOString();
  const rl = await sb(`funnel_events?select=email&event=eq.sample_ordered&data->>ip_h=eq.${ipH}&at=gte.${encodeURIComponent(since)}&limit=${PER_IP_HOUR}`).catch(() => null);
  if (rl && rl.ok && ((await rl.json().catch(() => [])) as unknown[]).length >= PER_IP_HOUR) return out({ ok: false, error: "slow" }, 429);

  // 1) once a day per email: the dedupe row decides whether steps 2-4 run
  const day = now.toISOString().slice(0, 10);
  const dkey = `sample_ordered|${ord.email}|${day}`;
  const feData: Record<string, unknown> = { tags: tg, owner: own, subscribers: ord.subscribers, audit_id: String(a.audit_id ?? "").slice(0, 80) || null, ip_h: ipH };
  const fe = await sb("funnel_events?on_conflict=dedupe_key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ email: ord.email, event: "sample_ordered", stage: g.review ? "review" : "ordered", source: ord.mode, tier: g.tier,
      data: feData, dedupe_key: dkey }) }).catch(() => null);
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
      done.samples = ins.ok ? "crm" : "crm_failed:" + ins.status;
      try {
        const tok = await googleToken();
        const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${env("TEAM_SHEET_ID")}/values/${encodeURIComponent("'Samples'!A:Q")}:append?valueInputOption=RAW`,
          { method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
            body: JSON.stringify({ values: [COLS.map(c => (row as Record<string, string>)[c] ?? "")] }), signal: AbortSignal.timeout(10000) });
        done.samples += r.ok ? "+sheet" : "+sheet_failed";
      } catch { done.samples += "+sheet_failed"; }
    }
  } catch (e) { done.samples = "failed:" + String(e).slice(0, 80); }
  // 3) GHL
  const hook = env("GHL_SAMPLE_WEBHOOK");
  if (hook) {
    const r = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ghlPayload), signal: AbortSignal.timeout(10000) }).catch(() => null);
    done.ghl = r?.ok ? "ok" : "failed";
  } else {
    const r = await ghlApi({ email: ord.email, name: ord.name, tags: tg, ig: ord.ig_or_phone,
      title: `Sample · ${(ord.channel_name || ord.name || ord.email).slice(0, 60)}`,
      note: [`Sample quiz order (${ord.mode}) · tier ${g.tier}${g.review ? " · FOUNDER REVIEW" : ""} · owner ${own}`,
        `Channel: ${ord.channel_name || ord.channel_url || "?"}${ord.subscribers ? " (" + ord.subscribers + " subs)" : ""}`,
        `Video: ${ord.video || "team picks"} · style ${ord.style || "?"} · CTA ${ord.cta || "?"}`,
        `Sells: ${ord.sells_keys.join(", ") || "?"} · revenue ${ord.revenue_key || "?"}${ord.ig_or_phone ? " · reach " + ord.ig_or_phone : ""}`].join("\n") });
    done.ghl = r.startsWith("partial") || r.startsWith("upsert") || r === "no_id" ? r + "_failed" : r;
  }
  // 4) Slack: hot orders and founder reviews
  done.slack = g.tier === "hot" || g.review ? await slack(slackText(ord, g, own)) : "none";
  // 12-21: each step's outcome is kept on the order's funnel row, so a missing Samples row can be traced without function logs
  await sb(`funnel_events?dedupe_key=eq.${encodeURIComponent(dkey)}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ data: { ...feData, done } }) }).catch(() => null);
  if (Object.values(done).some(v => /failed/.test(v))) console.error("sample-order", ord.email.replace(/^(.).*@/, "$1***@"), JSON.stringify(done));
  return out({ ok: true, tier: g.tier, review: g.review });
});
