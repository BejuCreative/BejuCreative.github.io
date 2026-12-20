// Missed Money Audit (AUDIT keyword) — Supabase Edge Function.
// POST {action:"audit", link, answers} -> report (money range + math, 3 leaks, 5 Short ideas)
// POST {action:"lead", first_name, email, audit_id, ...} -> forwards the lead to GHL (+ CRM table if present)
// Secrets from env only: ANTHROPIC_API_KEY, YOUTUBE_API_KEY, GHL_AUDIT_WEBHOOK (optional),
// SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (auto-set inside Supabase; optional locally).
// Deploy with --no-verify-jwt (public page). Cost controls (Benas 12-19): one Claude call per audit on
// claude-sonnet-5-5, max_tokens capped, cached system prompt, hard daily cap, per-IP cap, 24 h result cache.
import Anthropic from "npm:@anthropic-ai/sdk@^1";

const MODEL = "claude-sonnet-5-5";
const DAILY_CAP = Number(Deno.env.get("AUDIT_DAILY_CAP") ?? "100"); // NEW audits per UTC day, all visitors
const PER_IP_PER_HOUR = Number(Deno.env.get("AUDIT_PER_IP_HOUR") ?? "4");
const CACHE_MS = 24 * 3600e3;
const ALLOWED_ORIGINS = ["https://bejucreative.digital", "https://www.bejucreative.digital", "http://localhost:8765", "http://127.0.0.1:8765"];

// ---------- money model (all math lives here, never in the model) ----------
// Shown to the visitor as written (the rates are our working assumptions, labelled as such, not industry statistics):
//   monthly_views  = typical views of their recent long videos (median, videos older than 7 days) × long videos per month (last 90 days)
//   possible_leads = monthly_views × CAPTURE   (viewers who leave an email when there is a clear next step)
//   missed_leads   = possible_leads × LEAK   (LEAK = share of that still missed today, from "where do viewers go")
//   (leads they already get are NOT subtracted: those come from every channel, not only these videos)
//   missed_calls   = missed_leads × BOOK
//   new_clients    = missed_calls × CLOSE
//   missed_money   = new_clients × the middle of their price range
// Low end = every LOW rate, high end = every HIGH rate.
const A = { captureLow: 0.006, captureHigh: 0.012, bookLow: 0.08, bookHigh: 0.12, closeLow: 0.25, closeHigh: 0.35 };
const PRICE: Record<string, { mid: number; label: string }> = {
  "under500": { mid: 300, label: "under $500" },
  "500-2k": { mid: 1000, label: "$500–$2,000" },
  "2k-5k": { mid: 3000, label: "$2,000–$5,000" },
  "5k+": { mid: 6000, label: "$5,000+" },
  "none": { mid: 0, label: "no offer yet" },
};
const LEAK: Record<string, { f: number; label: string }> = {
  "nowhere": { f: 1.0, label: "nowhere in particular" },
  "website": { f: 0.85, label: "my website" },
  "dm": { f: 0.7, label: "my DMs" },
  "booking": { f: 0.6, label: "a booking link" },
  "email": { f: 0.4, label: "an email list or freebie" },
};
const LEADS_NOW: Record<string, number> = { "0-5": 2, "5-20": 12, "20-50": 35, "50+": 60, "unsure": 5 };
const FREQ_FALLBACK: Record<string, number> = { "weekly+": 6, "2-3mo": 2.5, "monthly": 1, "rarely": 0.5 };
const POSTING_LABEL: Record<string, string> = { "weekly+": "every week or more", "2-3mo": "two or three times a month", "monthly": "about once a month", "rarely": "rarely, or paused" };
const LEADS_LABEL: Record<string, string> = { "0-5": "0 to 5 a month", "5-20": "5 to 20 a month", "20-50": "20 to 50 a month", "50+": "more than 50 a month", "unsure": "not sure" };
const SELLS_LABEL: Record<string, string> = { coaching: "coaching", course: "a course or program", consulting: "consulting or done-for-you", membership: "a membership or community", product: "a product", nothing: "nothing yet" };
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

function round(n: number) {
  if (n <= 0) return 0;
  if (n < 1000) return Math.max(50, Math.round(n / 50) * 50);
  if (n < 10000) return Math.round(n / 100) * 100;
  return Math.round(n / 500) * 500;
}
function money(monthlyViews: number, answers: Record<string, string>) {
  const price = PRICE[answers.price]?.mid ?? 0;
  const leak = LEAK[answers.destination]?.f ?? 1;
  const now = LEADS_NOW[answers.leads] ?? 5;
  const side = (cap: number, book: number, close: number) => {
    const possible = monthlyViews * cap;
    const missedLeads = possible * leak;
    const calls = missedLeads * book;
    const clients = calls * close;
    return { possible_leads: +possible.toFixed(1), missed_leads: +missedLeads.toFixed(1), calls: +calls.toFixed(1), clients: +clients.toFixed(2), money: round(clients * price) };
  };
  return { monthly_views: Math.round(monthlyViews), price_mid: price, leak_factor: leak, leads_now: now, low: side(A.captureLow, A.bookLow, A.closeLow), high: side(A.captureHigh, A.bookHigh, A.closeHigh), assumptions: A };
}

// ---------- YouTube (cheap calls only: channels, playlistItems, videos — 1 unit each; never search) ----------
const YT = "https://www.googleapis.com/youtube/v3";
async function yt(path: string, params: Record<string, string>) {
  const u = new URL(`${YT}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set("key", Deno.env.get("YOUTUBE_API_KEY") ?? "");
  const r = await fetch(u, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`youtube ${path} ${r.status}`);
  return await r.json();
}
async function channelFromVideo(id: string) {
  if (!id) return null;
  const d = await yt("videos", { part: "snippet", id: id.slice(0, 11) });
  return d.items?.[0]?.snippet?.channelId ?? null;
}
async function resolveChannelId(link: string): Promise<string | null> {
  let u: URL;
  const raw = link.trim();
  if (/^@[\w.-]+$/.test(raw)) { const d = await yt("channels", { part: "id", forHandle: raw }); return d.items?.[0]?.id ?? null; }
  try { u = new URL(raw.startsWith("http") ? raw : `https://${raw}`); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  if (host === "youtu.be") return await channelFromVideo(u.pathname.slice(1));
  if (!host.endsWith("youtube.com")) return null;
  const p = u.pathname.split("/").filter(Boolean);
  if (u.searchParams.get("v")) return await channelFromVideo(u.searchParams.get("v")!);
  if (p[0] === "shorts" || p[0] === "live") return await channelFromVideo(p[1]);
  if (p[0] === "channel" && p[1]?.startsWith("UC")) return p[1];
  const handle = p[0]?.startsWith("@") ? p[0] : (p[0] === "c" && p[1]) ? `@${p[1]}` : null;
  if (handle) { const d = await yt("channels", { part: "id", forHandle: decodeURIComponent(handle) }); return d.items?.[0]?.id ?? null; }
  if (p[0] === "user" && p[1]) { const d = await yt("channels", { part: "id", forUsername: p[1] }); return d.items?.[0]?.id ?? null; }
  return null;
}
const isoDurSec = (s: string) => { const m = s?.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + (+(m[4] ?? 0)) : 0; };
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };

async function channelData(channelId: string) {
  const ch = await yt("channels", { part: "snippet,statistics,contentDetails", id: channelId });
  const c = ch.items?.[0];
  if (!c) return null;
  const uploads = c.contentDetails?.relatedPlaylists?.uploads;
  const pl = await yt("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "30" });
  const ids = (pl.items ?? []).map((i: any) => i.contentDetails.videoId).join(",");
  const vd = ids ? await yt("videos", { part: "snippet,statistics,contentDetails", id: ids }) : { items: [] };
  const vids = (vd.items ?? []).map((v: any) => ({
    id: v.id as string,
    title: v.snippet.title as string,
    published: v.snippet.publishedAt as string,
    views: Number(v.statistics?.viewCount ?? 0),
    seconds: isoDurSec(v.contentDetails?.duration),
    live: v.snippet.liveBroadcastContent !== "none",
    has_link: /https?:\/\//.test(v.snippet.description ?? ""),
  })).filter((v: any) => !v.live).sort((a: any, b: any) => Date.parse(b.published) - Date.parse(a.published));
  const now = Date.now();
  const long = vids.filter((v: any) => v.seconds > 180);
  const last90 = vids.filter((v: any) => now - Date.parse(v.published) < 90 * 864e5);
  const settled = long.filter((v: any) => now - Date.parse(v.published) > 7 * 864e5).slice(0, 12);
  const recentLong = long.slice(0, 10);
  return {
    id: channelId,
    name: c.snippet.title as string,
    avatar: (c.snippet.thumbnails?.medium?.url ?? c.snippet.thumbnails?.default?.url ?? null) as string | null,
    handle: (c.snippet.customUrl ?? null) as string | null,
    description: (c.snippet.description ?? "").slice(0, 600),
    subscribers: Number(c.statistics?.subscriberCount ?? 0),
    videos: vids.slice(0, 20),
    long_last_90d: last90.filter((v: any) => v.seconds > 180).length,
    shorts_last_90d: last90.filter((v: any) => v.seconds <= 180).length,
    last_upload: vids[0]?.published ?? null,
    median_long_views: median(settled.map((v: any) => v.views)),
    long_with_link: recentLong.filter((v: any) => v.has_link).length,
    long_checked: recentLong.length,
  };
}

// ---------- Claude: 3 leaks + 5 Short ideas (one call) ----------
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["headline_leak", "leaks", "shorts"],
  properties: {
    headline_leak: { type: "string" },
    leaks: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "evidence", "what_good_looks_like"],
      properties: { title: { type: "string" }, evidence: { type: "string" }, what_good_looks_like: { type: "string" } } } },
    shorts: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "from_video", "moment", "hook"],
      properties: { title: { type: "string" }, from_video: { type: "string" }, moment: { type: "string" }, hook: { type: "string" } } } },
  },
};
const SYSTEM = `You write the personal part of a "Missed Money Audit" for a coach or expert who publishes long videos or podcasts on YouTube.
You receive their channel facts, their answers to a short quiz, and a money estimate that was already calculated in code. Never recalculate, change or add numbers. Only quote numbers that appear in the data.

Return exactly 3 leaks and exactly 5 Short ideas.

Leaks = the three biggest reasons their viewers do not become leads or clients, most costly first.
- Each leak must rest on a concrete fact from THEIR data or answers. Good evidence: "Only 2 of your last 10 long videos have a link in the description." "You posted 3 long videos and no Shorts in the last 90 days." "After a video, you said viewers go nowhere in particular."
- "title": 3 to 7 words, plain, no colon.
- "evidence": the fact, one or two sentences, addressed to them ("you", "your").
- "what_good_looks_like": the result the top coaches in their space get, written as an outcome. Show WHAT is missing, never HOW to fix it: no steps, no instructions, no tools, no tactics. One sentence.
- Be respectful. Never belittle their audience, views or effort.
- If "channel" is null, you have no data about their uploads. Base every leak on their answers only, and never claim anything about their videos, Shorts, links or descriptions.
- You only know whether a description contains a link, not where it goes. Never claim what a link leads to.
- Typical leak areas (pick what their data supports): no next step after a video; no way to capture an email; long videos only, so new people never find them; posting too rarely to stay in front of buyers; no follow-up for people who raised their hand; an offer that viewers never hear about.

"headline_leak": one sentence to them naming the single biggest leak.

Short ideas = five vertical Shorts we would make from their own recent long videos.
- "from_video": copy one title from recent_videos EXACTLY, character for character. Prefer long videos (is_short false) and ones with more views. Use five different videos when at least five long videos exist; repeat a video only when there are fewer, and then pick clearly different moments.
- "moment": the kind of moment to pull from that video, inferred only from its title and topic. You have not watched it, so never claim what they said. Write it like "The moment you explain why…" or "Your answer to…".
- "hook": the first line on screen, at most 9 words, specific to that topic, no clickbait.
- "title": the Short's title, at most 8 words.

Voice: plain, warm, direct and confident, like a sharp strategist talking to a peer. Sentences under 20 words. No hype, no exclamation marks, no emoji, no jargon.
Never mention AI, models, tools or algorithms. Never use the words free, clip, clips, cut, guarantee, viral. Never invent statistics, percentages, benchmarks or client results. No medical, legal or financial advice. English only.`;

async function claudeInsights(ch: any, answers: Record<string, string>, m: any, link: string) {
  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), maxRetries: 1, timeout: 90_000 });
  const data = {
    channel: ch ? { name: ch.name, subscribers: ch.subscribers, about: ch.description, long_videos_last_90_days: ch.long_last_90d, shorts_last_90_days: ch.shorts_last_90d,
      last_upload: ch.last_upload?.slice(0, 10), typical_views_per_long_video: fmt(ch.median_long_views),
      recent_long_videos_with_a_link_in_description: `${ch.long_with_link} of ${ch.long_checked}` } : { note: "No YouTube channel data. Use only their answers.", link },
    recent_videos: (ch?.videos ?? []).slice(0, 15).map((v: any) => ({ title: v.title, views: fmt(v.views), published: v.published.slice(0, 10), is_short: v.seconds <= 180 })),
    answers: { sells: SELLS_LABEL[answers.sells], offer_price: PRICE[answers.price]?.label, publishes_long_videos: POSTING_LABEL[answers.posting], new_leads_now: LEADS_LABEL[answers.leads], after_a_video_viewers_go_to: LEAK[answers.destination]?.label },
    estimate: { monthly_views: fmt(m.monthly_views), missed_per_month: answers.price === "none" ? "no offer yet" : `$${fmt(m.low.money)} to $${fmt(m.high.money)}` },
  };
  const res: any = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 5000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `Audit data:\n${JSON.stringify(data, null, 1)}` }],
  } as any);
  if (res.stop_reason === "refusal") throw new Error("refusal");
  if (res.stop_reason === "max_tokens") throw new Error("truncated");
  const out = JSON.parse(res.content.find((b: any) => b.type === "text")?.text ?? "{}");
  const titles = new Set((ch?.videos ?? []).map((v: any) => v.title));
  const byTitle = new Map((ch?.videos ?? []).map((v: any) => [v.title, v.id]));
  out.shorts = (out.shorts ?? []).filter((s: any) => !ch || titles.has(s.from_video)).slice(0, 5)
    .map((s: any) => ({ ...s, video_id: byTitle.get(s.from_video) ?? null }));
  out.leaks = (out.leaks ?? []).slice(0, 3);
  if (out.leaks.length < 3) throw new Error("bad_output");
  // Magnet rule (Simas 12-19): show WHAT leaks, never HOW; every fix line ends on "we build this for you".
  for (const l of out.leaks) l.what_good_looks_like = `${String(l.what_good_looks_like ?? "").trim().replace(/\s*we build this for you\.?$/i, "")} ${FIX_END}`.trim();
  return { ...out, usage: res.usage };
}

// ---------- storage, limits and the 24 h cache ----------
async function sb(path: string, init: RequestInit = {}) {
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  try {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...init, signal: AbortSignal.timeout(8000), headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal", ...(init.headers ?? {}) } });
    return r.ok ? r : null;
  } catch { return null; }
}
const memHits = new Map<string, number[]>();
const memCache = new Map<string, { t: number; report: any }>();
const memReports = new Map<string, any>(); // local-only fallback when no database is set
const REPORT_BASE = Deno.env.get("AUDIT_REPORT_BASE") ?? "https://bejucreative.digital/audit/";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FIX_END = "We build this for you.";
let memDay = "", memCount = 0;

async function cached(key: string) {
  const m = memCache.get(key);
  if (m && Date.now() - m.t < CACHE_MS) return m.report;
  const since = new Date(Date.now() - CACHE_MS).toISOString();
  const r = await sb(`audit_runs?select=report&cache_key=eq.${key}&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=1`);
  const rows = r ? await r.json() : [];
  return rows[0]?.report ?? null;
}
async function limitReason(ipHash: string): Promise<string | null> {
  const day = new Date().toISOString().slice(0, 10);
  const r = await sb(`audit_runs?select=ip_hash,created_at&created_at=gte.${day}T00:00:00Z&limit=${DAILY_CAP + 1}`);
  if (r) {
    const rows = await r.json();
    if (rows.length >= DAILY_CAP) return "busy";
    const since = Date.now() - 3600e3;
    if (rows.filter((x: any) => x.ip_hash === ipHash && Date.parse(x.created_at) >= since).length >= PER_IP_PER_HOUR) return "slow";
    return null;
  }
  if (memDay !== day) { memDay = day; memCount = 0; }
  if (memCount >= DAILY_CAP) return "busy";
  const hits = (memHits.get(ipHash) ?? []).filter((t) => t > Date.now() - 3600e3);
  if (hits.length >= PER_IP_PER_HOUR) return "slow";
  hits.push(Date.now()); memHits.set(ipHash, hits); memCount++;
  return null;
}
async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s + "|beju-audit"));
  return [...new Uint8Array(b)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}

// ---------- validation ----------
const ENUMS: Record<string, string[]> = { sells: ["coaching", "course", "consulting", "membership", "service", "product", "nothing"], price: Object.keys(PRICE), posting: Object.keys(FREQ_FALLBACK), leads: Object.keys(LEADS_NOW), destination: Object.keys(LEAK) };
function clean(a: any) {
  const out: Record<string, string> = {};
  for (const [k, list] of Object.entries(ENUMS)) { const v = String(a?.[k] ?? ""); if (!list.includes(v)) throw new Error(`bad_${k}`); out[k] = v; }
  const views = Math.round(Number(a?.typical_views ?? 0));
  if (!(views >= 0 && views <= 5e7)) throw new Error("bad_views");
  out.typical_views = views ? String(views) : "";
  return out;
}
function cors(origin: string | null) {
  const o = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Vary": "Origin" };
}
const json = (body: unknown, status: number, h: Record<string, string>) => new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  if (req.method !== "POST") return json({ error: "method" }, 405, h);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400, h); }
  if (body?.website) return json({ ok: true }, 200, h); // honeypot field
  const ipHash = await sha(req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local");

  try {
    if (body.action === "audit") {
      const link = String(body.link ?? "").trim().slice(0, 300);
      const answers = clean(body.answers);
      const cid = link ? await resolveChannelId(link).catch(() => null) : null;
      if (!cid && !answers.typical_views) return json({ error: "need_views" }, 422, h);

      const cacheKey = await sha(JSON.stringify([cid ?? link.toLowerCase(), answers]));
      const hit = await cached(cacheKey);
      if (hit) return json({ report: hit, cached: true }, 200, h); // repeat runs cost nothing and skip the limits

      const why = await limitReason(ipHash);
      if (why) return json({ error: why }, 429, h);

      const ch = cid ? await channelData(cid).catch(() => null) : null;
      let perVideo = ch?.median_long_views || 0, perMonth = ch ? ch.long_last_90d / 3 : 0, source = "channel";
      if (!perVideo || !perMonth) {
        perVideo = perVideo || Number(answers.typical_views || 0);
        perMonth = perMonth || FREQ_FALLBACK[answers.posting];
        source = ch ? "mixed" : "answers";
        if (!perVideo) return json({ error: "need_views" }, 422, h);
      }
      const m = money(perVideo * perMonth, answers);
      const ins = await claudeInsights(ch, answers, m, link);
      const id = crypto.randomUUID();
      const report = {
        id, created: new Date().toISOString(),
        channel: ch ? { name: ch.name, avatar: ch.avatar, handle: ch.handle, subscribers: ch.subscribers, long_last_90d: ch.long_last_90d, shorts_last_90d: ch.shorts_last_90d,
          videos_read: ch.videos.length, latest: ch.videos.slice(0, 3).map((v: any) => ({ id: v.id, title: v.title })) } : null,
        math: { source, views_per_video: Math.round(perVideo), videos_per_month: Math.round(perMonth * 10) / 10, price_label: PRICE[answers.price].label, ...m },
        no_price: answers.price === "none",
        headline_leak: ins.headline_leak, leaks: ins.leaks, shorts: ins.shorts,
      };
      memCache.set(cacheKey, { t: Date.now(), report }); memReports.set(id, report);
      const u = ins.usage ?? {};
      await sb("audit_runs", { method: "POST", body: JSON.stringify({ id, cache_key: cacheKey, ip_hash: ipHash, link, answers, channel_name: ch?.name ?? null, low: m.low.money, high: m.high.money, report, input_tokens: u.input_tokens, output_tokens: u.output_tokens, cache_read_tokens: u.cache_read_input_tokens ?? 0 }) });
      return json({ report, usage: { in: u.input_tokens, out: u.output_tokens, cache_read: u.cache_read_input_tokens ?? 0, cache_write: u.cache_creation_input_tokens ?? 0 } }, 200, h);
    }

    if (body.action === "channel") { // cheap link check for the quiz (3 YouTube units, no Claude)
      const link = String(body.link ?? "").trim().slice(0, 300);
      const hits = (memHits.get("ch:" + ipHash) ?? []).filter((t) => t > Date.now() - 3600e3);
      if (hits.length >= 30) return json({ error: "slow" }, 429, h);
      hits.push(Date.now()); memHits.set("ch:" + ipHash, hits);
      const cid = link ? await resolveChannelId(link).catch(() => null) : null;
      if (!cid) return json({ error: "not_found" }, 404, h);
      const ch = await channelData(cid).catch(() => null);
      if (!ch) return json({ error: "not_found" }, 404, h);
      return json({ channel: { name: ch.name, avatar: ch.avatar, handle: ch.handle, subscribers: ch.subscribers, videos_read: ch.videos.length,
        long_last_90d: ch.long_last_90d, latest: ch.videos.slice(0, 3).map((v: any) => ({ id: v.id, title: v.title })) } }, 200, h);
    }

    if (body.action === "lead") {
      const email = String(body.email ?? "").trim().toLowerCase().slice(0, 200);
      const first = String(body.first_name ?? "").trim().slice(0, 60);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !first) return json({ error: "bad_contact" }, 400, h);
      const auditId = String(body.audit_id ?? "").toLowerCase();
      const reportUrl = UUID.test(auditId) ? `${REPORT_BASE}?r=${auditId}` : "";
      const channelUrl = String(body.link ?? "").trim().slice(0, 300);
      const answers = body.answers && typeof body.answers === "object" ? body.answers : {};
      const videoId = String(body.video_id ?? "").replace(/[^\w-]/g, "").slice(0, 40);
      const keyword = String(body.keyword ?? "").replace(/[^\w-]/g, "").slice(0, 40).toLowerCase() || "audit";
      // GHL handover contract (agreed with Simas's side 12-19): exactly these seven fields. 12-20: GHL field is lead_keyword (keyword clashes with a built-in).
      const ghlPayload = { first_name: first, email, channel_url: channelUrl, answers, report_url: reportUrl, video_id: videoId, lead_keyword: keyword };
      const hook = Deno.env.get("GHL_AUDIT_WEBHOOK");
      let ghl = "skipped";
      if (hook) {
        const r = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ghlPayload), signal: AbortSignal.timeout(10000) }).catch(() => null);
        ghl = r?.ok ? "ok" : "failed";
      }
      await sb("audit_leads", { method: "POST", body: JSON.stringify({ first_name: first, email, audit_id: UUID.test(auditId) ? auditId : null, link: channelUrl, answers,
        low: Number(body.low) || null, high: Number(body.high) || null, headline_leak: String(body.headline_leak ?? "").slice(0, 400), report_url: reportUrl,
        video_id: videoId, keyword, source: "audit", tags: ["audit", "magnet:audit"], ghl_status: ghl }) });
      return json({ ok: true, report_url: reportUrl }, 200, h);
    }

    if (body.action === "report") { // reopen a saved report from its share link (random id, no email in the URL)
      const id = String(body.id ?? "").toLowerCase();
      if (!UUID.test(id)) return json({ error: "not_found" }, 404, h);
      let report = memReports.get(id) ?? null;
      if (!report) {
        const r = await sb(`audit_runs?select=report&id=eq.${id}&limit=1`);
        const rows = r ? await r.json() : [];
        report = rows[0]?.report ?? null;
      }
      return report ? json({ report }, 200, h) : json({ error: "not_found" }, 404, h);
    }
    return json({ error: "action" }, 400, h);
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error("audit error", msg);
    return json({ error: msg.startsWith("bad") ? msg : "server" }, msg.startsWith("bad") ? 400 : 500, h);
  }
});
