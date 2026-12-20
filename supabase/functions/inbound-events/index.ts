// inbound-events — Supabase Edge Function (INBOUND_SYSTEM_v1 §2, §4). Deploy with --no-verify-jwt.
// 1) GHL webhooks (BJ 10 booking, BJ 16 event mirror, any other BJ workflow):
//    POST <url>?s=<INBOUND_EVENTS_SECRET>  (or header x-beju-secret). Body = GHL webhook JSON, read liberally (normalize.ts).
//    → funnel_events row. On call_booked / call_rescheduled → call-prep brief (Claude) in call_briefs (+ CRM calls.prep_md if one row matches).
//    Always 200 for a valid secret (GHL retries anything else); 401 for a bad one.
// 2) POST {action:"post_due"} + header x-cron-secret = AUDIT_CRON_SECRET (local cron every 15 min):
//    posts briefs for calls starting in 45–75 min to Slack, once each.
// 3) POST {action:"track", event, page, sid, ...} from our own site only (origin whitelist, no secret, text/plain beacons, always 204):
//    first-party page analytics → page_events (ip_hash only). sample_abandon with an email → funnel_events "sample_abandoned".
// Secrets from env only: INBOUND_EVENTS_SECRET, AUDIT_CRON_SECRET, ANTHROPIC_API_KEY, SLACK_TOKEN (optional),
// SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (auto-set inside Supabase). Tables: supabase/inbound1.sql.
import Anthropic from "npm:@anthropic-ai/sdk@^1";
import {
  briefNumbers, cleanTrack, trackOriginOk, fallbackBrief, normalize, renderMd, safeEqual, slackText, unknownNumbers, dueWindow, type Brief,
} from "./normalize.ts";

const MODEL = "claude-sonnet-5-5";
const MAX_BODY = 50 * 1024;
const MAX_TRACK_BODY = 4 * 1024;
const TRACK_PER_IP_HOUR = Number(Deno.env.get("TRACK_PER_IP_HOUR") ?? "120");
const SLACK_CHANNEL = "C0C5UD86XFX";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const background = (p: Promise<unknown>) => {
  const safe = p.catch((e) => console.error("background", String((e as Error)?.message ?? e)));
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(safe); // reply to GHL now, brief after
};

// ---------- storage (same helper as missed-money-audit) ----------
async function sb(path: string, init: RequestInit = {}) {
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  try {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...init, signal: AbortSignal.timeout(8000), headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal", ...(init.headers ?? {}) } });
    return r.ok ? r : null;
  } catch { return null; }
}
const rows = async (r: Response | null) => (r ? await r.json().catch(() => []) : []);

async function slack(text: string) {
  const token = Deno.env.get("SLACK_TOKEN");
  if (!token) return false;
  try {
    const r = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST", signal: AbortSignal.timeout(6000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ channel: SLACK_CHANNEL, text, unfurl_links: false, unfurl_media: false }),
    });
    const j = await r.json().catch(() => ({}));
    return !!j.ok;
  } catch { return false; }
}

// ---------- call-prep brief ----------
const SYSTEM = `You write a one-page call-prep brief for a founder of BEJÚ Creative, a short-form video and growth agency for coaches, creators and experts.
The founder reads it on a phone 1 hour before a 15-minute call. You get JSON with what we know about the lead: their audit (channel numbers, money estimate, leaks), their sample order form, and their funnel history.

Rules:
- Use only facts in the data. Never invent numbers, names, results or quotes. If something is unknown, say "unknown" or leave it out.
- Do not restate the money numbers; the founder sees them next to your text. Refer to them in words ("the reach gap is the bigger number").
- Plain English, short sentences, no hype, no emoji, no exclamation marks.
- "who": one line: who they are and what they sell, from the data.
- "levers": 2 to 3 short phrases naming what drives their estimate (for example "few Shorts", "no next step after videos").
- "leaks": exactly 3 if the audit has leaks, one line each, most costly first; else at most 3 from the sample form, or none.
- "pitch": what to offer. The ladder: 5 Shorts $150; 15 Shorts a month $300; 30 Shorts a month $500 including auto-posting. Pick one rung and say why in one line. Systems (lead capture, email, booking, follow-up) are discussed on the call only: never give a price for systems.
- "objection": the most likely objection given the data, and a one-line answer. No guarantees, no refunds, no discounts.
- "questions": exactly 3 questions to ask on the call that fill the biggest gaps in the data.
- Never mention AI or models. Never use the words clip, clips, guarantee, viral.`;

const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["who", "levers", "leaks", "pitch", "objection", "questions"],
  properties: {
    who: { type: "string" },
    levers: { type: "array", items: { type: "string" } },
    leaks: { type: "array", items: { type: "string" } },
    pitch: { type: "string" },
    objection: { type: "object", additionalProperties: false, required: ["likely", "answer"], properties: { likely: { type: "string" }, answer: { type: "string" } } },
    questions: { type: "array", items: { type: "string" } },
  },
};

async function claudeBrief(data: unknown): Promise<{ brief: Brief; usage: any }> {
  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), maxRetries: 1, timeout: 60_000 });
  const res: any = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 1500,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `Lead data:\n${JSON.stringify(data, null, 1)}` }],
  } as any);
  if (res.stop_reason === "refusal") throw new Error("refusal");
  if (res.stop_reason === "max_tokens") throw new Error("truncated");
  const b = JSON.parse(res.content.find((x: any) => x.type === "text")?.text ?? "{}");
  const brief: Brief = {
    who: String(b.who ?? "").slice(0, 300), levers: (b.levers ?? []).slice(0, 3).map(String), leaks: (b.leaks ?? []).slice(0, 3).map(String),
    pitch: String(b.pitch ?? "").slice(0, 400), objection: { likely: String(b.objection?.likely ?? ""), answer: String(b.objection?.answer ?? "") },
    questions: (b.questions ?? []).slice(0, 3).map(String),
  };
  return { brief, usage: res.usage };
}

// What the model sees: trimmed, no email, no phone.
function briefInput(ctx: any, first_name: string, numbers: Record<string, string>) {
  const rep = ctx?.audit?.report ?? null;
  const s = ctx?.sample ?? null;
  return {
    first_name: first_name || null,
    numbers,
    audit: rep ? {
      channel: rep.channel ? { name: rep.channel.name, subscribers: rep.channel.subscribers, latest_videos: (rep.channel.latest ?? []).map((v: any) => v.title) } : null,
      answers: ctx.audit.answers ?? null, headline_leak: rep.headline_leak ?? null,
      leaks: (rep.leaks ?? []).map((l: any) => ({ title: l.title, evidence: l.evidence })), score_tier: ctx.audit.tier ?? null,
    } : null,
    sample_form: s ? { sells: s.sells, posting: s.post_freq, needs: s.needs, cta: s.cta, captions: s.captions, busyness_1_to_10: s.busyness, brand_notes: s.brand, dream_short: s.dream_short, found_us: s.found_us, channel: s.channel, submitted: String(s.submitted_at ?? "").slice(0, 10) } : null,
    funnel_history: (ctx?.events ?? []).map((e: any) => ({ at: String(e.at).slice(0, 16), event: e.event, source: e.source, tier: e.tier })),
  };
}

const inflight = new Set<string>();
async function buildBrief(email: string, appointmentId: string, startsAt: string, first_name: string) {
  if (inflight.has(appointmentId)) return { skipped: "inflight" };
  inflight.add(appointmentId);
  try {
    // Already built for this appointment (BJ 10 + BJ 16 both fire; reschedules keep the id): move the time, re-arm the post.
    const ex = (await rows(await sb(`call_briefs?select=id,starts_at,brief_md&appointment_id=eq.${encodeURIComponent(appointmentId)}&limit=1`)))[0];
    if (ex?.brief_md) {
      const moved = Date.parse(ex.starts_at) !== Date.parse(startsAt);
      await sb(`call_briefs?id=eq.${ex.id}`, { method: "PATCH", body: JSON.stringify(moved ? { starts_at: startsAt, posted_at: null, cancelled_at: null } : { cancelled_at: null }) });
      return { reused: true, moved };
    }
    const r = await sb("rpc/inbound_context", { method: "POST", body: JSON.stringify({ p_email: email }) });
    const ctx = r ? await r.json().catch(() => ({})) : {};
    const name = first_name || String(ctx?.lead?.first_name ?? "");
    const numbers = briefNumbers(ctx);
    let brief: Brief, usage: any = null, flags: string[] = [];
    if (!ctx?.audit && !ctx?.sample) {
      brief = fallbackBrief(name, ctx?.events ?? []);
      flags.push("no audit or sample form on file");
    } else {
      const input = briefInput(ctx, name, numbers);
      ({ brief, usage } = await claudeBrief(input));
      const odd = unknownNumbers(JSON.stringify(brief), JSON.stringify(input));
      if (odd.length) flags.push(`numbers not in our data: ${odd.slice(0, 5).join(", ")}`);
    }
    const md = renderMd(name, numbers, brief, flags);
    await sb("call_briefs?on_conflict=appointment_id", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ email, appointment_id: appointmentId, starts_at: startsAt, brief: { first_name: name, numbers, ...brief, flags, usage }, brief_md: md, posted_at: null, cancelled_at: null }),
    });
    // CRM calls row: only if exactly one row matches and it has no prep yet (SQL function inbound_attach_prep).
    const a = await sb("rpc/inbound_attach_prep", { method: "POST", body: JSON.stringify({ p_email: email, p_start: startsAt, p_md: md }) });
    return { built: true, crm_calls_updated: a ? Number(await a.json().catch(() => 0)) : 0 };
  } finally { inflight.delete(appointmentId); }
}

// ---------- action handlers ----------
const json = (body: unknown, status: number, h: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });

async function readCapped(req: Request, cap: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > cap) return null;
  const raw = await req.text();
  return raw.length > cap ? null : raw;
}

async function postDue() {
  const w = dueWindow(new Date());
  const due = await rows(await sb(`call_briefs?select=id,appointment_id,starts_at,brief,brief_md&posted_at=is.null&cancelled_at=is.null&starts_at=gte.${encodeURIComponent(w.from)}&starts_at=lte.${encodeURIComponent(w.to)}&order=starts_at.asc&limit=20`));
  let posted = 0, failed = 0;
  for (const b of due) {
    // claim first (posted_at is null → now), so two overlapping cron runs never post the same brief twice
    const now = new Date().toISOString();
    const claim = await rows(await sb(`call_briefs?id=eq.${b.id}&posted_at=is.null`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ posted_at: now }) }));
    if (!claim.length) continue;
    const ok = await slack(slackText(String(b.brief?.first_name ?? ""), b.starts_at, String(b.brief_md ?? "")));
    if (ok) posted++;
    else { failed++; await sb(`call_briefs?id=eq.${b.id}`, { method: "PATCH", body: JSON.stringify({ posted_at: null }) }); } // retry next run
  }
  return { due: due.length, posted, failed };
}

async function ipHash(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|beju-track"));
  return [...new Uint8Array(b)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}
const memTrack = new Map<string, number[]>();
async function trackLimited(h: string) {
  const since = new Date(Date.now() - 3600e3).toISOString();
  const r = await sb(`page_events?select=id&ip_hash=eq.${h}&at=gte.${encodeURIComponent(since)}&limit=${TRACK_PER_IP_HOUR}`);
  if (r) return (await rows(r)).length >= TRACK_PER_IP_HOUR;
  const hits = (memTrack.get(h) ?? []).filter((t) => t > Date.now() - 3600e3);
  if (hits.length >= TRACK_PER_IP_HOUR) return true;
  hits.push(Date.now()); memTrack.set(h, hits);
  return false;
}

// Beacons: JSON as text/plain (no preflight), no auth, often fetch keepalive no-cors. Always 204 at once; the write runs after.
async function track(req: Request, origin: string | null) {
  const h = cors(origin);
  const done = new Response(null, { status: 204, headers: h });
  if (!trackOriginOk(origin)) return done;
  const raw = await readCapped(req, MAX_TRACK_BODY).catch(() => null);
  if (raw === null) return done;
  let body: any;
  try { body = JSON.parse(raw); } catch { return done; }
  if (body?.action !== "track") return done;
  const row = cleanTrack(body);
  if (!row) return done; // unknown event: dropped
  const ih = await ipHash(req);
  const write = (async () => {
    if (await trackLimited(ih)) return;
    await sb("page_events", { method: "POST", body: JSON.stringify({ ...row, ip_hash: ih }) });
    if (row.event === "sample_abandon" && row.email && !row.test) {
      const bucket = new Date().toISOString().slice(0, 10);
      await sb("funnel_events?on_conflict=dedupe_key", {
        method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
        body: JSON.stringify({ email: row.email, event: "sample_abandoned", stage: null, source: row.kw ?? row.src, data: { page: row.page, step: row.step, vid: row.vid, audit_id: row.audit_id }, dedupe_key: `sample_abandoned|${row.email}|${bucket}` }),
      });
    }
  })();
  if (typeof EdgeRuntime !== "undefined") background(write); else await write.catch(() => {}); // local run: write inline
  return done;
}

function cors(origin: string | null): Record<string, string> {
  const base = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Vary": "Origin" };
  return trackOriginOk(origin) ? { ...base, "Access-Control-Allow-Origin": origin! } : base;
}

async function ghl(req: Request, url: URL) {
  const secret = Deno.env.get("INBOUND_EVENTS_SECRET") ?? "";
  const given = req.headers.get("x-beju-secret") ?? url.searchParams.get("s") ?? "";
  if (!secret || !safeEqual(given, secret)) return json({ error: "unauthorized" }, 401);
  // From here on: always 200, or GHL keeps retrying.
  try {
    const raw = await readCapped(req, MAX_BODY);
    if (raw === null) return json({ ok: false, error: "too_big" }, 200);
    let body: any;
    try { body = JSON.parse(raw); } catch { return json({ ok: false, error: "bad_json" }, 200); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: "bad_json" }, 200);
    const n = normalize(body);
    if (!n.email && !n.contact_id) return json({ ok: false, error: "no_contact" }, 200);
    const stored = await sb("funnel_events?on_conflict=dedupe_key", {
      method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ email: n.email || null, event: n.event, stage: n.stage, source: n.source, tier: n.tier, contact_id: n.contact_id, appointment_id: n.appointment_id, data: n.data, dedupe_key: n.dedupe_key }),
    });
    let brief = "none";
    if ((n.event === "call_booked" || n.event === "call_rescheduled") && n.email && n.starts_at) {
      const apptId = n.appointment_id ?? `noid|${n.email}|${n.starts_at}`;
      background(buildBrief(n.email, apptId, n.starts_at, n.first_name));
      brief = "queued";
    } else if (n.event === "call_cancelled" && n.appointment_id) {
      await sb(`call_briefs?appointment_id=eq.${encodeURIComponent(n.appointment_id)}`, { method: "PATCH", body: JSON.stringify({ cancelled_at: new Date().toISOString() }) });
    }
    return json({ ok: true, event: n.event, stored: !!stored, brief }, 200);
  } catch (e) {
    console.error("inbound error", String((e as Error)?.message ?? e));
    return json({ ok: false, error: "server" }, 200);
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  // Browser calls (track) carry an Origin header and no secret; GHL and the cron never send Origin.
  if (origin && !req.headers.get("x-beju-secret") && !url.searchParams.get("s") && req.headers.get("x-cron-secret") === null) return track(req, origin);

  if (req.headers.get("x-cron-secret") !== null) {
    const secret = Deno.env.get("AUDIT_CRON_SECRET") ?? "";
    if (!secret || !safeEqual(req.headers.get("x-cron-secret") ?? "", secret)) return json({ error: "unauthorized" }, 401);
    const raw = await readCapped(req, 1024);
    let body: any = null;
    try { body = JSON.parse(raw ?? ""); } catch { /* falls through */ }
    if (body?.action !== "post_due") return json({ error: "action" }, 400);
    return json(await postDue(), 200);
  }
  return ghl(req, url);
});
