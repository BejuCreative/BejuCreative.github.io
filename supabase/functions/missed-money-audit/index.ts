// Missed Money Audit (AUDIT keyword) — Supabase Edge Function.
// POST {action:"audit", link, answers} -> report (money range + math, 3 leaks, 5 Short ideas)
//   v2: + reach (people who never find them: Shorts volume), total range, bridge sentence. report.version = 2.
// POST {action:"channel", link} -> cheap channel check for the quiz (no Claude)
// POST {action:"lead", first_name, email, audit_id, ...} -> forwards the lead to GHL (+ CRM table), Slack alert on hot leads
// POST {action:"report", id} -> reopen a saved report (v1 or v2)
// POST {action:"rescan", email|audit_id} + header x-cron-secret -> weekly re-check for the local cron (no Claude)
// Secrets from env only: ANTHROPIC_API_KEY, YOUTUBE_API_KEY, GHL_AUDIT_WEBHOOK (optional), SLACK_TOKEN (optional),
// AUDIT_CRON_SECRET (rescan; rescan is off when unset),
// SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (auto-set inside Supabase; optional locally).
// Deploy with --no-verify-jwt (public page). Cost controls (Benas 12-19): one Claude call per audit on
// claude-sonnet-5-5, max_tokens capped, cached system prompt, hard daily cap, per-IP cap, 24 h result cache.
import Anthropic from "npm:@anthropic-ai/sdk@^1";
import { clean, cleanLoose, fallbackNote, FREQ_FALLBACK, fmt, hotSlackText, lintNote, isoDurSec, LEADS_LABEL, LEAK, median, pct, money, POSTING_LABEL, PRICE, reach, safeEqual, score, SELLS_LABEL, sellsText, REVENUE_LABEL, EDITOR_LABEL, total, weekly } from "./math.ts";

const MODEL = "claude-sonnet-5-5";
const DAILY_CAP = Number(Deno.env.get("AUDIT_DAILY_CAP") ?? "100"); // NEW audits per UTC day, all visitors
const PER_IP_PER_HOUR = Number(Deno.env.get("AUDIT_PER_IP_HOUR") ?? "4");
const CACHE_MS = 24 * 3600e3;
const ALLOWED_ORIGINS = ["https://bejucreative.digital", "https://www.bejucreative.digital", "http://localhost:8765", "http://127.0.0.1:8765"];

// ---------- money model: see math.ts (all numbers live there, never in the model) ----------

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
  const shorts = vids.filter((v: any) => v.seconds <= 180);
  const settledShorts = shorts.filter((v: any) => now - Date.parse(v.published) > 3 * 864e5).slice(0, 15);
  const last7 = vids.filter((v: any) => now - Date.parse(v.published) < 7 * 864e5);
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
    // v2: their own Shorts views count only with at least 3 Shorts older than 3 days
    shorts_median_views: settledShorts.length >= 3 ? median(settledShorts.map((v: any) => v.views)) : null,
    shorts_p75_views: settledShorts.length >= 3 ? Math.round(pct(settledShorts.map((v: any) => v.views), 0.75)) : null,
    shorts_last_7d: last7.filter((v: any) => v.seconds <= 180).length,
    long_last_7d: last7.filter((v: any) => v.seconds > 180).length,
    views_last_7d: last7.reduce((n: number, v: any) => n + v.views, 0),
  };
}

// ---------- Claude: 3 leaks + 5 Short ideas (one call) ----------
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["headline_leak", "leaks", "shorts", "bridge"],
  properties: {
    headline_leak: { type: "string" },
    bridge: { type: "string" },
    leaks: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "evidence", "what_good_looks_like"],
      properties: { title: { type: "string" }, evidence: { type: "string" }, what_good_looks_like: { type: "string" } } } },
    shorts: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "from_video", "moment", "hook"],
      properties: { title: { type: "string" }, from_video: { type: "string" }, moment: { type: "string" }, hook: { type: "string" } } } },
  },
};
const SYSTEM = `You write the personal part of a "Missed Money Audit" for a creator who sells something (a course, coaching, a product or a service) and publishes long videos or podcasts on YouTube.
You receive their channel facts, their answers to a short quiz, and a money estimate that was already calculated in code. Never recalculate, change or add numbers. Only quote numbers that appear in the data.
The estimate has two parts. "views_not_turning_into_leads": the views they already get that never become leads. "people_who_never_find_you": the extra viewers they would reach with 30 good Shorts a month instead of what they post now. The idea behind the audit: good Shorts bring the views, and a clear next step turns views into money.

Return exactly 3 leaks and exactly 5 Short ideas.

Leaks = the three biggest reasons their viewers do not become leads or clients, most costly first.
- Each leak must rest on a concrete fact from THEIR data or answers. Good evidence: "Only 2 of your last 10 long videos have a link in the description." "You posted 3 long videos and no Shorts in the last 90 days." "After a video, you said viewers go nowhere in particular."
- "title": 3 to 7 words, plain, no colon.
- "evidence": the fact, one or two sentences, addressed to them ("you", "your").
- "what_good_looks_like": the result the top creators in their niche get, written as an outcome. Show WHAT is missing, never HOW to fix it: no steps, no instructions, no tools, no tactics. One sentence.
- Be respectful. Never belittle their audience, views or effort.
- If "channel" is null, you have no data about their uploads. Base every leak on their answers only, and never claim anything about their videos, Shorts, links or descriptions.
- You only know whether a description contains a link, not where it goes. Never claim what a link leads to.
- When "reach.shorts_known" is true and they post fewer than 30 Shorts a month, one of the three leaks must be about Shorts volume or quality, quoting their real count (e.g. "You posted 2 Shorts in the last 90 days."). When "reach.shorts_known" is false, never claim how many Shorts they post.
- Typical leak areas (pick what their data supports): no next step after a video; no way to capture an email; long videos only, so new people never find them; posting too rarely to stay in front of buyers; no follow-up for people who raised their hand; an offer that viewers never hear about.

"headline_leak": one sentence to them naming the single biggest leak.

"bridge": one sentence, at most 30 words, on why more good Shorts plus a clear next step means more money for them. Use only numbers from the data (their Shorts now, 30 Shorts a month, the extra views or the money range). No promises, no guarantees.

Short ideas = five vertical Shorts we would make from their own recent long videos.
- "from_video": copy one title from recent_videos EXACTLY, character for character. Prefer long videos (is_short false) and ones with more views. Use five different videos when at least five long videos exist; repeat a video only when there are fewer, and then pick clearly different moments.
- "moment": the kind of moment to pull from that video, inferred only from its title and topic. You have not watched it, so never claim what they said. Write it like "The moment you explain why…" or "Your answer to…".
- "hook": the first line on screen, at most 9 words, specific to that topic, no clickbait.
- "title": the Short's title, at most 8 words.

Voice: plain, warm, direct and confident, like a sharp strategist talking to a peer. Sentences under 20 words. No hype, no exclamation marks, no emoji, no jargon.
Never mention AI, models, tools or algorithms. Never use the words free, clip, clips, cut, guarantee, viral. Never invent statistics, percentages, benchmarks or client results. No medical, legal or financial advice. English only.
Never say "plan", "our plan" or "a plan of 30". Say "30 Shorts a month" or "posting daily" instead.`;

async function claudeInsights(ch: any, answers: Record<string, string>, m: any, rc: any, tot: { low: number; high: number }, link: string) {
  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), maxRetries: 1, timeout: 90_000 });
  const data = {
    channel: ch ? { name: ch.name, subscribers: ch.subscribers, about: ch.description, long_videos_last_90_days: ch.long_last_90d, shorts_last_90_days: ch.shorts_last_90d,
      last_upload: ch.last_upload?.slice(0, 10), typical_views_per_long_video: fmt(ch.median_long_views),
      recent_long_videos_with_a_link_in_description: `${ch.long_with_link} of ${ch.long_checked}` } : { note: "No YouTube channel data. Use only their answers.", link },
    recent_videos: (ch?.videos ?? []).slice(0, 15).map((v: any) => ({ title: v.title, views: fmt(v.views), published: v.published.slice(0, 10), is_short: v.seconds <= 180 })),
    answers: { sells: sellsText(answers), ...(answers.editor ? { who_handles_their_content: EDITOR_LABEL[answers.editor] } : {}), offer_price: PRICE[answers.price]?.label, publishes_long_videos: POSTING_LABEL[answers.posting], new_leads_now: LEADS_LABEL[answers.leads], after_a_video_viewers_go_to: LEAK[answers.destination]?.label },
    reach: { shorts_known: rc.shorts_known, shorts_last_90_days: rc.shorts_last_90d, shorts_per_month_now: rc.shorts_per_month_now, plan_shorts_per_month: rc.plan_per_month,
      extra_shorts_per_month: rc.extra_shorts_per_month,
      views_per_short: rc.views_per_short.source === "your_shorts" ? `${fmt(rc.views_per_short.low)} (median of their own Shorts)` : `${fmt(rc.views_per_short.low)} to ${fmt(rc.views_per_short.high)} (our working assumption)`,
      extra_monthly_views: `${fmt(rc.extra_monthly_views.low)} to ${fmt(rc.extra_monthly_views.high)}` },
    estimate: answers.price === "none"
      ? { monthly_views: fmt(m.monthly_views), missed_per_month: "no offer yet" }
      : { monthly_views: fmt(m.monthly_views), views_not_turning_into_leads: `$${fmt(m.low.money)} to $${fmt(m.high.money)} a month`,
        people_who_never_find_you: `$${fmt(rc.low.money)} to $${fmt(rc.high.money)} a month`, total_missed_per_month: `$${fmt(tot.low)} to $${fmt(tot.high)}` },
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
  out.bridge = String(out.bridge ?? "").trim().slice(0, 400);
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

function cors(origin: string | null): Record<string, string> {
  const base = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Vary": "Origin" };
  return origin && ALLOWED_ORIGINS.includes(origin) ? { ...base, "Access-Control-Allow-Origin": origin } : base;
}
const json = (body: unknown, status: number, h: Record<string, string>) => new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });
const MAX_BODY = 20 * 1024;
const SLACK_CHANNEL = "C0C5UD86XFX";
const slackSent = new Set<string>();

// Insert with the v2 columns; if the v2 migration is not applied yet, retry with the v1 columns only (never lose a row).
async function insert(table: string, row: Record<string, unknown>, v2Keys: string[]) {
  const ok = await sb(table, { method: "POST", body: JSON.stringify(row) });
  if (ok) return true;
  const v1 = Object.fromEntries(Object.entries(row).filter(([k]) => !v2Keys.includes(k)));
  return !!(await sb(table, { method: "POST", body: JSON.stringify(v1) }));
}
async function runById(id: string) {
  if (!UUID.test(id)) return null;
  const r = await sb(`audit_runs?select=id,link,answers,report,score,tier&id=eq.${id}&limit=1`);
  const rows = r ? await r.json().catch(() => []) : [];
  if (rows[0]) return rows[0];
  const r2 = await sb(`audit_runs?select=id,link,answers,report&id=eq.${id}&limit=1`); // before the v2 migration
  const rows2 = r2 ? await r2.json().catch(() => []) : [];
  return rows2[0] ?? (memReports.get(id) ? { id, report: memReports.get(id) } : null);
}
async function slackHot(text: string) {
  const token = Deno.env.get("SLACK_TOKEN");
  if (!token) return;
  try {
    await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST", signal: AbortSignal.timeout(6000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ channel: SLACK_CHANNEL, text, unfurl_links: false, unfurl_media: false }),
    });
  } catch { /* never block the lead */ }
}
// ---------- hot lead: one short Claude call drafts a personal note; the founder sends it from their own inbox ----------
const NOTE_SCHEMA = { type: "object", additionalProperties: false, required: ["subject", "body"], properties: { subject: { type: "string" }, body: { type: "string" } } };
const NOTE_SYSTEM = `You draft a short personal email that a founder of BEJÚ (a team that makes Shorts for creators who sell) will send by hand to someone who just read their Missed Money Audit.
Return JSON {subject, body}. The body must follow this template exactly, filling only the bracketed line:
"Hey {first}, {FOUNDER} here from BEJÚ. I just read your audit for {channel}. [ONE specific line from their report, in plain words.] If it helps, I'd be glad to show you what we'd fix first. Here's my calendar: {BOOKING_LINK}"
Replace {first} and {channel} with the data. Keep {FOUNDER} and {BOOKING_LINK} exactly as written, braces included.
The bracketed line: one sentence naming the single most important thing from their report, addressed to them ("you", "your"). Plain words, no jargon.
Subject: 3 to 7 words, lower-key, no colon.
Rules: body under 70 words. No numbers other than ones in the data. Never mention AI, audit tools, models or algorithms. Never use the words free, clip, clips, guarantee, viral, deal, offer, promise. No exclamation marks, no emoji. Warm, plain, peer tone. English only.`;

async function draftNote(first: string, channel: string, rep: any, range: string) {
  const top = rep?.leaks?.[0];
  const data = { first, channel: channel || "your channel", headline_leak: String(rep?.headline_leak ?? "").slice(0, 400),
    top_leak: top ? { title: String(top.title ?? ""), evidence: String(top.evidence ?? "") } : null, total_missed_per_month: range };
  const fallback = fallbackNote(first, channel, rep?.headline_leak);
  if (!Deno.env.get("ANTHROPIC_API_KEY") || !rep) return { ...fallback, source: "fallback" };
  try {
    const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), maxRetries: 0, timeout: 10_000 });
    const res: any = await client.messages.create({
      model: MODEL, max_tokens: 300,
      output_config: { effort: "low", format: { type: "json_schema", schema: NOTE_SCHEMA } },
      system: NOTE_SYSTEM,
      messages: [{ role: "user", content: `Report data:\n${JSON.stringify(data, null, 1)}` }],
    } as any);
    if (res.stop_reason !== "end_turn") throw new Error(String(res.stop_reason));
    const out = JSON.parse(res.content.find((b: any) => b.type === "text")?.text ?? "{}");
    const note = { subject: String(out.subject ?? "").trim(), body: String(out.body ?? "").trim() };
    const bad = lintNote(note, JSON.stringify(data));
    if (bad.length) { console.error("note lint", bad.join(",")); return { ...fallback, source: "fallback" }; }
    return { ...note, source: "claude" };
  } catch (e) {
    console.error("note error", String((e as Error)?.message ?? e));
    return { ...fallback, source: "fallback" };
  }
}
// Runs after the lead is saved and GHL is posted. Never blocks the response: EdgeRuntime.waitUntil when the runtime has it,
// else awaited with a 12 s cap.
async function afterResponse(task: Promise<unknown>) {
  const safe = task.catch((e) => console.error("hot alert", String((e as Error)?.message ?? e)));
  const er = (globalThis as any).EdgeRuntime;
  if (typeof er?.waitUntil === "function") { er.waitUntil(safe); return; }
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([safe, new Promise((r) => { t = setTimeout(r, 12_000); })]);
  clearTimeout(t);
}

// Build every number for one channel + answers (used by audit and rescan).
function numbers(ch: any, answers: Record<string, string>) {
  let perVideo = ch?.median_long_views || 0, perMonth = ch ? ch.long_last_90d / 3 : 0, source = "channel";
  if (!perVideo || !perMonth) {
    perVideo = perVideo || Number(answers.typical_views || 0);
    perMonth = perMonth || FREQ_FALLBACK[answers.posting];
    source = ch ? "mixed" : "answers";
  }
  if (!perVideo) return null;
  const m = money(perVideo * perMonth, answers);
  const rc = reach({ shortsLast90d: ch ? ch.shorts_last_90d : null, ownShortsMedian: ch?.shorts_median_views ?? null, ownShortsP75: ch?.shorts_p75_views ?? null, longViewsPerVideo: perVideo }, answers, m);
  return { perVideo, perMonth, source, m, rc, tot: total(m, rc) };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const h = cors(origin);
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "origin" }, 403, h);
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  if (req.method !== "POST") return json({ error: "method" }, 405, h);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "too_big" }, 413, h);
  let body: any;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: "too_big" }, 413, h);
    body = JSON.parse(raw);
  } catch { return json({ error: "bad_json" }, 400, h); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "bad_json" }, 400, h);
  if (body.website) return json({ ok: true }, 200, h); // honeypot field
  const ipHash = await sha(req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local");

  try {
    if (body.action === "audit") {
      const link = String(body.link ?? "").trim().slice(0, 300);
      const answers = clean(body.answers);
      const cid = link ? await resolveChannelId(link).catch(() => null) : null;
      if (!cid && !answers.typical_views) return json({ error: "need_views" }, 422, h);

      const cacheKey = await sha(JSON.stringify(["v3", cid ?? link.toLowerCase(), answers]));
      const hit = await cached(cacheKey);
      if (hit) return json({ report: hit, cached: true }, 200, h); // repeat runs cost nothing and skip the limits

      const why = await limitReason(ipHash);
      if (why) return json({ error: why }, 429, h);

      const ch = cid ? await channelData(cid).catch(() => null) : null;
      const n = numbers(ch, answers);
      if (!n) return json({ error: "need_views" }, 422, h);
      const { perVideo, perMonth, source, m, rc, tot } = n;
      const ins = await claudeInsights(ch, answers, m, rc, tot, link);
      const id = crypto.randomUUID();
      const report = {
        id, created: new Date().toISOString(),
        channel: ch ? { id: ch.id, name: ch.name, avatar: ch.avatar, handle: ch.handle, subscribers: ch.subscribers, long_last_90d: ch.long_last_90d, shorts_last_90d: ch.shorts_last_90d,
          videos_read: ch.videos.length, latest: ch.videos.slice(0, 3).map((v: any) => ({ id: v.id, title: v.title, short: v.seconds <= 180 })), latest_long: ch.videos.filter((v: any) => v.seconds > 180).slice(0, 3).map((v: any) => ({ id: v.id, title: v.title })) } : null,
        math: { source, views_per_video: Math.round(perVideo), videos_per_month: Math.round(perMonth * 10) / 10, price_label: PRICE[answers.price].label, ...m },
        no_price: answers.price === "none",
        headline_leak: ins.headline_leak, leaks: ins.leaks, shorts: ins.shorts,
        bridge: ins.bridge, reach: rc, total: tot, version: 2,
        // v5: which button leads on the report ($10k+/mo revenue → call first). A flag only: revenue itself never goes in the report.
        cta: answers.revenue === "10-50k" || answers.revenue === "50k+" ? "call" : "sample",
      };
      // server-side only: never part of the report the visitor sees
      const sc = score({ price: answers.price, monthlyViews: m.monthly_views, shortsPerMonth: rc.shorts_per_month_now, leads: answers.leads, destination: answers.destination, hasChannel: !!ch, revenue: answers.revenue });
      memCache.set(cacheKey, { t: Date.now(), report }); memReports.set(id, report);
      const u = ins.usage ?? {};
      await insert("audit_runs", { id, cache_key: cacheKey, ip_hash: ipHash, link, answers, channel_name: ch?.name ?? null, low: m.low.money, high: m.high.money, report,
        input_tokens: u.input_tokens, output_tokens: u.output_tokens, cache_read_tokens: u.cache_read_input_tokens ?? 0,
        score: sc.score, tier: sc.tier, score_reasons: sc.reasons, reach: rc, total_low: tot.low, total_high: tot.high }, ["score", "tier", "score_reasons", "reach", "total_low", "total_high"]);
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
        long_last_90d: ch.long_last_90d, shorts_last_90d: ch.shorts_last_90d, latest: ch.videos.slice(0, 3).map((v: any) => ({ id: v.id, title: v.title, short: v.seconds <= 180 })), latest_long: ch.videos.filter((v: any) => v.seconds > 180).slice(0, 3).map((v: any) => ({ id: v.id, title: v.title })) } }, 200, h);
    }

    if (body.action === "lead") {
      const email = String(body.email ?? "").trim().toLowerCase().slice(0, 200);
      const first = String(body.first_name ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 60);
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email) || !first) return json({ error: "bad_contact" }, 400, h);
      const hits = (memHits.get("lead:" + ipHash) ?? []).filter((t) => t > Date.now() - 3600e3);
      if (hits.length >= 10) return json({ error: "slow" }, 429, h);
      hits.push(Date.now()); memHits.set("lead:" + ipHash, hits);
      const auditId = String(body.audit_id ?? "").toLowerCase().slice(0, 40);
      const okId = UUID.test(auditId);
      const reportUrl = okId ? `${REPORT_BASE}?r=${auditId}` : "";
      const channelUrl = String(body.link ?? "").replace(/[\u0000-\u001f\u007f\s<>"]/g, "").slice(0, 300);
      const answers = cleanLoose(body.answers);
      // v5: optional Instagram handle or phone from the email gate (free text, kept short and plain)
      const contact = String(body.ig_or_phone ?? "").replace(/[\u0000-\u001f\u007f<>"`]/g, "").trim().slice(0, 60);
      const videoId = String(body.video_id ?? "").replace(/[^\w-]/g, "").slice(0, 40);
      const keyword = String(body.keyword ?? "").replace(/[^\w-]/g, "").slice(0, 40).toLowerCase() || "audit";
      // Consent record for GHL (Simas's side emails nobody without it): the page sends the exact gate wording it showed.
      const consent = body.consent === true;
      const consentText = String(body.consent_text ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 300);
      const consentAt = new Date().toISOString();

      // Trust the stored run (not the browser) for the numbers and the tier.
      const run = okId ? await runById(auditId) : null;
      const rep = run?.report ?? null;
      const runAnswers = run?.answers && typeof run.answers === "object" ? cleanLoose(run.answers) : answers;
      const monthlyViews = Number(rep?.math?.monthly_views ?? 0) || (Number(runAnswers.typical_views || 0) * (FREQ_FALLBACK[runAnswers.posting] ?? 0));
      const sc = run?.tier ? { score: Number(run.score) || 0, tier: String(run.tier) }
        : score({ price: runAnswers.price ?? "none", monthlyViews, shortsPerMonth: Number(rep?.reach?.shorts_per_month_now ?? 0), leads: runAnswers.leads ?? "", destination: runAnswers.destination ?? "", hasChannel: !!rep?.channel, revenue: runAnswers.revenue });
      const totLow = Number(rep?.total?.low ?? rep?.math?.low?.money ?? body.low) || 0;
      const totHigh = Number(rep?.total?.high ?? rep?.math?.high?.money ?? body.high) || 0;
      const channelName = String(rep?.channel?.name ?? "").slice(0, 120);

      // GHL handover contract (agreed with Simas's side 12-19): the seven v1 fields stay exactly as they were
      // (12-20: lead_keyword, not keyword). v2 adds tier ("hot"/"warm"/"cold"), total_low, total_high, channel_name, src ("audit"). Flat payload.
      const ghlPayload = { first_name: first, email, channel_url: channelUrl, answers, report_url: reportUrl, video_id: videoId, lead_keyword: keyword,
        tier: sc.tier, total_low: totLow, total_high: totHigh, channel_name: channelName, src: "audit",
        // v5 (12-20): qualifying answers + optional IG/phone, flat for GHL custom fields
        revenue: REVENUE_LABEL[runAnswers.revenue ?? ""] ?? "", editor: EDITOR_LABEL[runAnswers.editor ?? ""] ?? "", sells_all: sellsText(runAnswers), ig_or_phone: contact,
        consent, consent_text: consentText, consent_at: consentAt };
      const hook = Deno.env.get("GHL_AUDIT_WEBHOOK");
      let ghl = "skipped";
      if (hook) {
        const r = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ghlPayload), signal: AbortSignal.timeout(10000) }).catch(() => null);
        ghl = r?.ok ? "ok" : "failed";
      }
      // Hot alert dedupe across instances: an earlier hot row for this email in the last 24 h means skip.
      // Checked before this lead is stored; POST body so the email never lands in a URL.
      let alertHot = sc.tier === "hot" && !slackSent.has(okId ? auditId : email);
      if (alertHot) {
        const r = await sb("rpc/audit_hot_recent", { method: "POST", body: JSON.stringify({ p_email: email }) });
        if (r && (await r.json().catch(() => false)) === true) alertHot = false;
      }
      await insert("audit_leads", { first_name: first, email, audit_id: okId ? auditId : null, link: channelUrl, answers: contact ? { ...answers, ig_or_phone: contact } : answers,
        low: Number(rep?.math?.low?.money ?? body.low) || null, high: Number(rep?.math?.high?.money ?? body.high) || null,
        headline_leak: String(rep?.headline_leak ?? body.headline_leak ?? "").slice(0, 400), report_url: reportUrl,
        video_id: videoId, keyword, source: "audit", tags: ["audit", "magnet:audit", `tier:${sc.tier}`], ghl_status: ghl,
        score: sc.score, tier: sc.tier, total_low: totLow || null, total_high: totHigh || null }, ["score", "tier", "total_low", "total_high"]);

      if (alertHot) {
        slackSent.add(okId ? auditId : email);
        const range = totHigh ? `$${fmt(totLow)}–$${fmt(totHigh)}` : "n/a";
        const price = PRICE[runAnswers.price ?? ""]?.label ?? "?";
        await afterResponse((async () => {
          const note = await draftNote(first, channelName, rep, range);
          await slackHot(hotSlackText({ first, channel: channelName, price, range, reportUrl, email, note,
            revenue: REVENUE_LABEL[runAnswers.revenue ?? ""], editor: EDITOR_LABEL[runAnswers.editor ?? ""], contact }));
        })());
      }
      return json({ ok: true, report_url: reportUrl }, 200, h);
    }

    if (body.action === "report") { // reopen a saved report from its share link (random id, no email in the URL); v1 reports have no reach/total
      const id = String(body.id ?? "").toLowerCase().slice(0, 40);
      if (!UUID.test(id)) return json({ error: "not_found" }, 404, h);
      let report = memReports.get(id) ?? null;
      if (!report) {
        const r = await sb(`audit_runs?select=report&id=eq.${id}&limit=1`);
        const rows = r ? await r.json() : [];
        report = rows[0]?.report ?? null;
      }
      return report ? json({ report }, 200, h) : json({ error: "not_found" }, 404, h);
    }

    if (body.action === "rescan") { // weekly re-check for the local cron; YouTube only, no Claude
      const secret = Deno.env.get("AUDIT_CRON_SECRET") ?? "";
      if (!secret || !safeEqual(req.headers.get("x-cron-secret") ?? "", secret)) return json({ error: "unauthorized" }, 401, h);
      const auditIdIn = String(body.audit_id ?? "").toLowerCase().slice(0, 40);
      const email = String(body.email ?? "").trim().toLowerCase().slice(0, 200);
      let auditId = UUID.test(auditIdIn) ? auditIdIn : "", link = "", answers: Record<string, string> = {};
      if (!auditId && email) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: "bad_email" }, 400, h);
        // POST body, so the email never lands in a URL or access log
        const r = await sb("rpc/audit_latest_for_email", { method: "POST", body: JSON.stringify({ p_email: email }) });
        const rows = r ? await r.json().catch(() => []) : [];
        const row = Array.isArray(rows) ? rows[0] : rows;
        if (!row) return json({ error: "not_found" }, 404, h);
        auditId = UUID.test(String(row.audit_id ?? "")) ? String(row.audit_id) : "";
        link = String(row.link ?? ""); answers = cleanLoose(row.answers);
      }
      if (!auditId && !link) return json({ error: "not_found" }, 404, h);
      const run = auditId ? await runById(auditId) : null;
      if (run) { link = String(run.link ?? link); if (run.answers) answers = cleanLoose(run.answers); }
      if (!answers.price) answers.price = "none";
      const cid = link ? await resolveChannelId(link).catch(() => null) : (run?.report?.channel?.id ?? null);
      const ch = cid ? await channelData(cid).catch(() => null) : null;
      if (!ch) return json({ error: "channel_unreadable" }, 422, h);
      const n = numbers(ch, answers);
      const week = n ? weekly(n.tot) : { low: 0, high: 0 };
      const out = { shorts_last_7d: ch.shorts_last_7d, long_last_7d: ch.long_last_7d, views_last_7d: ch.views_last_7d, missed_estimate_this_week: week };
      await sb("audit_rescans", { method: "POST", body: JSON.stringify({ audit_id: auditId || null, email: email || null, channel_id: ch.id, channel_name: ch.name,
        shorts_last_7d: ch.shorts_last_7d, long_last_7d: ch.long_last_7d, views_last_7d: ch.views_last_7d, missed_low: week.low, missed_high: week.high,
        data: { shorts_last_90d: ch.shorts_last_90d, long_last_90d: ch.long_last_90d, median_long_views: ch.median_long_views, shorts_median_views: ch.shorts_median_views, total_month: n?.tot ?? null } }) });
      return json(out, 200, h);
    }
    return json({ error: "action" }, 400, h);
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error("audit error", msg);
    return json({ error: /^bad_[a-z_]+$/.test(msg) ? msg : "server" }, /^bad_[a-z_]+$/.test(msg) ? 400 : 500, h);
  }
});
