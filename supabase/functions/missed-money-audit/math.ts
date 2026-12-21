// Missed Money Audit: all numbers live here (never in the model). Pure functions, unit-tested in math_test.ts.
// The rates are OUR working assumptions, shown to the visitor as such. They are not industry statistics.

// ---------- Leak 1 (v1): views they already get that never turn into leads ----------
//   monthly_views  = typical views of their recent long videos (median, videos older than 7 days) × long videos per month (last 90 days)
//   possible_leads = monthly_views × CAPTURE   (viewers who leave an email when there is a clear next step)
//   missed_leads   = possible_leads × LEAK   (LEAK = share of that still missed today, from "where do viewers go")
//   (leads they already get are NOT subtracted: those come from every channel, not only these videos)
//   missed_calls   = missed_leads × BOOK
//   new_clients    = missed_calls × CLOSE
//   missed_money   = new_clients × the middle of their price range
// Low end = every LOW rate, high end = every HIGH rate.
export const A = { captureLow: 0.006, captureHigh: 0.012, bookLow: 0.08, bookHigh: 0.12, closeLow: 0.15, closeHigh: 0.25 }; // 12-20 Benas: close rate lowered from 25–35% to 15–25%

// ---------- Leak 2 (v2): people who never find them, because they post too few Shorts ----------
//   shorts_per_month_now   = their Shorts in the last 90 days ÷ 3
//   extra_shorts_per_month = max(0, 30 − shorts_per_month_now)          (30 = our 30-a-month plan)
//   views_per_short        = their own Shorts (≥3 Shorts older than 3 days): low = median, high = min(p75, 3 × median)
//                            else LOW 5% / HIGH 15% of their typical long-video views, at least 200, high ≤ 3 × low
//   extra_monthly_views    = extra_shorts_per_month × views_per_short
//   then capture × book × close × price, without the leak factor (new viewers get a next step from us).
//   Shorts viewers convert worse than long-video viewers, so Shorts have their own, lower capture rates.
//   Cap: reach money never exceeds Leak 1 money on the same side (low ≤ low, high ≤ high); capped = true when it bites.
export const R = { planPerMonth: 30, shortShareLow: 0.05, shortShareHigh: 0.15, shortFloor: 200, maxHighOverLow: 3, minOwnShorts: 3, shortsCaptureLow: 0.0015, shortsCaptureHigh: 0.004 };

export const PRICE: Record<string, { mid: number; label: string }> = {
  "under500": { mid: 300, label: "under $500" },
  "500-2k": { mid: 1000, label: "$500–$2,000" },
  "2k-5k": { mid: 3000, label: "$2,000–$5,000" },
  "5k+": { mid: 6000, label: "$5,000+" },
  "none": { mid: 0, label: "no offer yet" },
};
export const LEAK: Record<string, { f: number; label: string }> = {
  "nowhere": { f: 1.0, label: "nowhere in particular" },
  "website": { f: 0.85, label: "my website" },
  "dm": { f: 0.7, label: "my DMs" },
  "booking": { f: 0.6, label: "a booking link" },
  "email": { f: 0.4, label: "an email list or freebie" },
};
export const LEADS_NOW: Record<string, number> = { "0-5": 2, "5-20": 12, "20-50": 35, "50+": 60, "unsure": 5 };
export const FREQ_FALLBACK: Record<string, number> = { "weekly+": 6, "2-3mo": 2.5, "monthly": 1, "rarely": 0.5 };
export const POSTING_LABEL: Record<string, string> = { "weekly+": "every week or more", "2-3mo": "two or three times a month", "monthly": "about once a month", "rarely": "rarely, or paused" };
// v5 (12-20): two qualifying questions. Optional for older clients and the rescan path. Revenue is never shown in the report.
export const REVENUE_LABEL: Record<string, string> = { "under2k": "under $2k a month", "2-10k": "$2k–$10k a month", "10-50k": "$10k–$50k a month", "50k+": "$50k+ a month", "na": "rather not say" };
export const EDITOR_LABEL: Record<string, string> = { self: "handles their content themselves", freelancer: "has a freelancer helping with content", team: "has an in-house content team", agency: "works with an agency", none: "has nobody handling content yet" };
export const LEADS_LABEL: Record<string, string> = { "0-5": "0 to 5 a month", "5-20": "5 to 20 a month", "20-50": "20 to 50 a month", "50+": "more than 50 a month", "unsure": "not sure" };
export const SELLS_LABEL: Record<string, string> = { coaching: "coaching", course: "a course or program", consulting: "consulting or done-for-you", membership: "a membership or community", service: "a service", product: "a product", nothing: "nothing yet" };

export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const r1 = (n: number) => Math.round(n * 10) / 10;

export function round(n: number) {
  if (!(n > 0)) return 0;
  if (n < 1000) return Math.max(50, Math.round(n / 50) * 50);
  if (n < 10000) return Math.round(n / 100) * 100;
  return Math.round(n / 500) * 500;
}
export const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); if (!s.length) return 0; const i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
export const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
export const isoDurSec = (s: string) => { const m = s?.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + (+(m[4] ?? 0)) : 0; };

export function money(monthlyViews: number, answers: Record<string, string>) {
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

export type ReachInput = {
  shortsLast90d: number | null;        // null = we could not read their channel
  ownShortsMedian: number | null;      // median views of their Shorts, only when ≥3 Shorts older than 3 days
  ownShortsP75?: number | null;        // 75th percentile of the same Shorts
  longViewsPerVideo: number;           // median long-video views, or their typical_views answer
};
export function reach(inp: ReachInput, answers: Record<string, string>, cap?: { low: { money: number }; high: { money: number } }) {
  const price = PRICE[answers.price]?.mid ?? 0;
  const known = inp.shortsLast90d !== null && inp.shortsLast90d !== undefined;
  const last90 = known ? Math.max(0, Math.round(inp.shortsLast90d as number)) : null;
  const perMonth = r1((last90 ?? 0) / 3);
  const extra = r1(Math.max(0, R.planPerMonth - perMonth));
  const own = inp.ownShortsMedian && inp.ownShortsMedian > 0 ? Math.round(inp.ownShortsMedian) : 0;
  let vps: { low: number; high: number; source: "your_shorts" | "assumption" };
  if (own) {
    vps = { low: own, high: Math.max(own, Math.min(Math.round(inp.ownShortsP75 || own), R.maxHighOverLow * own)), source: "your_shorts" };
  } else {
    const low = Math.max(R.shortFloor, Math.round(inp.longViewsPerVideo * R.shortShareLow));
    vps = { low, high: Math.min(R.maxHighOverLow * low, Math.max(R.shortFloor, Math.round(inp.longViewsPerVideo * R.shortShareHigh))), source: "assumption" };
  }
  const views = { low: Math.round(extra * vps.low), high: Math.round(extra * vps.high) };
  const side = (v: number, cap: number, book: number, close: number) => {
    const leads = v * cap, calls = leads * book, clients = calls * close;
    return { possible_leads: +leads.toFixed(1), calls: +calls.toFixed(1), clients: +clients.toFixed(2), money: round(clients * price) };
  };
  const lo = side(views.low, R.shortsCaptureLow, A.bookLow, A.closeLow), hi = side(views.high, R.shortsCaptureHigh, A.bookHigh, A.closeHigh);
  let capped = false;
  if (cap && lo.money > cap.low.money) { lo.money = cap.low.money; capped = true; }
  if (cap && hi.money > cap.high.money) { hi.money = cap.high.money; capped = true; }
  return {
    shorts_last_90d: last90, shorts_known: known, capped, shorts_per_month_now: perMonth, plan_per_month: R.planPerMonth, extra_shorts_per_month: extra,
    views_per_short: vps, extra_monthly_views: views,
    low: lo, high: hi,
    assumptions: { shorts_capture_low: R.shortsCaptureLow, shorts_capture_high: R.shortsCaptureHigh, book_low: A.bookLow, book_high: A.bookHigh, close_low: A.closeLow, close_high: A.closeHigh,
      short_share_of_long_low: R.shortShareLow, short_share_of_long_high: R.shortShareHigh, floor_views_per_short: R.shortFloor, plan_per_month: R.planPerMonth, label: "our working assumptions" },
  };
}

export function total(m: { low: { money: number }; high: { money: number } }, rc: { low: { money: number }; high: { money: number } }) {
  return { low: round(m.low.money + rc.low.money), high: round(m.high.money + rc.high.money) };
}
// Same math scaled to one week (a month = 52/12 weeks).
export const weekly = (t: { low: number; high: number }) => ({ low: round(t.low * 12 / 52), high: round(t.high * 12 / 52) });

// ---------- lead scoring (server side only; never shown to the visitor) ----------
export function score(i: { price: string; monthlyViews: number; shortsPerMonth: number; leads: string; destination: string; hasChannel: boolean; revenue?: string }) {
  const reasons: string[] = [];
  let pts = 0;
  const pricePts: Record<string, number> = { "5k+": 40, "2k-5k": 30, "500-2k": 15, "under500": 5, "none": 0 };
  pts += pricePts[i.price] ?? 0; reasons.push(`price ${PRICE[i.price]?.label ?? "unknown"}`);
  const v = i.monthlyViews || 0;
  if (v >= 50000) { pts += 30; reasons.push(`${fmt(v)} monthly views (50k+)`); }
  else if (v >= 10000) { pts += 20; reasons.push(`${fmt(v)} monthly views (10k+)`); }
  else if (v >= 2000) { pts += 10; reasons.push(`${fmt(v)} monthly views (2k+)`); }
  else reasons.push(`${fmt(v)} monthly views (under 2k)`);
  if (i.shortsPerMonth < 10) { pts += 10; reasons.push(`${i.shortsPerMonth} Shorts a month: room to grow`); }
  if (i.leads === "0-5" || i.leads === "unsure") { pts += 10; reasons.push("few or unknown leads now"); }
  if (i.destination === "nowhere" || i.destination === "website") { pts += 5; reasons.push(`viewers go to ${LEAK[i.destination].label}`); }
  if (i.hasChannel) { pts += 5; reasons.push("channel read"); }
  // v5: self-reported revenue. $10k+/mo is a buyer whatever the channel size; "rather not say" falls back to the channel rules.
  const rev = i.revenue ?? "";
  if (rev === "10-50k" || rev === "50k+") { pts += 20; reasons.push(`revenue ${REVENUE_LABEL[rev]}`); }
  else if (rev === "2-10k") { pts += 10; reasons.push(`revenue ${REVENUE_LABEL[rev]}`); }
  else if (rev === "under2k") reasons.push(`revenue ${REVENUE_LABEL[rev]}`);
  const tier = rev === "10-50k" || rev === "50k+" ? "hot"
    : (i.price === "2k-5k" || i.price === "5k+") && v >= 10000 ? "hot" : (i.price !== "none" && v >= 2000) ? "warm" : "cold";
  return { score: Math.min(100, pts), tier, reasons };
}

// ---------- validation ----------
export const OPTIONAL: Record<string, string[]> = { revenue: Object.keys(REVENUE_LABEL), editor: Object.keys(EDITOR_LABEL) };
// "What do you sell?" is multi-select from v5: an array (or "a,b") of known keys, deduped, max 6; "nothing" only on its own.
export function sellsList(x: unknown): string[] {
  const raw = Array.isArray(x) ? x : typeof x === "string" ? x.split(",") : [];
  const out = [...new Set(raw.map((v) => String(v).trim()).filter((v) => v in SELLS_LABEL))].slice(0, 6);
  return out.length > 1 ? out.filter((v) => v !== "nothing") : out;
}
export const sellsText = (a: Record<string, string>) => (a.sells_all ? a.sells_all.split(",") : [a.sells]).map((k) => SELLS_LABEL[k]).filter(Boolean).join(", ");
export const ENUMS: Record<string, string[]> = { sells: Object.keys(SELLS_LABEL), price: Object.keys(PRICE), posting: Object.keys(FREQ_FALLBACK), leads: Object.keys(LEADS_NOW), destination: Object.keys(LEAK) };
export function clean(a: any) {
  if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error("bad_answers");
  const out: Record<string, string> = {};
  const multi = sellsList(a.sells);
  if (Array.isArray(a.sells) || String(a.sells ?? "").includes(",")) { if (!multi.length) throw new Error("bad_sells"); a = { ...a, sells: multi[0] }; }
  for (const [k, list] of Object.entries(ENUMS)) { const v = String(a[k] ?? ""); if (!list.includes(v)) throw new Error(`bad_${k}`); out[k] = v; }
  if (multi.length > 1) out.sells_all = multi.join(",");
  for (const [k, list] of Object.entries(OPTIONAL)) { const v = String(a[k] ?? ""); if (v && !list.includes(v)) throw new Error(`bad_${k}`); if (v) out[k] = v; }
  const views = Math.round(Number(a.typical_views ?? 0));
  if (!(views >= 0 && views <= 5e7)) throw new Error("bad_views");
  out.typical_views = views ? String(views) : "";
  return out;
}
// Lenient version for the lead hand-off: keeps only known keys with allowed values, never throws.
export function cleanLoose(a: any) {
  const out: Record<string, string> = {};
  if (!a || typeof a !== "object" || Array.isArray(a)) return out;
  const multi = sellsList(a.sells);
  if (multi.length) a = { ...a, sells: multi[0] };
  for (const [k, list] of Object.entries(ENUMS)) { const v = String(a[k] ?? ""); if (list.includes(v)) out[k] = v; }
  if (multi.length > 1) out.sells_all = multi.join(",");
  else if (a.sells_all) { const m = sellsList(a.sells_all); if (m.length > 1) out.sells_all = m.join(","); }
  for (const [k, list] of Object.entries(OPTIONAL)) { const v = String(a[k] ?? ""); if (list.includes(v)) out[k] = v; }
  const views = Math.round(Number(a.typical_views ?? 0));
  if (views > 0 && views <= 5e7) out.typical_views = String(views);
  return out;
}
export function safeEqual(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0 && x.length > 0;
}

// ---------- hot-lead draft note (founder sends it from their own inbox; never auto-sent) ----------
// Words the note must never use (Benas/Simas copy bans) + AI/tool talk. Checked in code on every draft.
export const NOTE_BANNED = /\b(free|clips?|guarantee[sd]?|guaranteeing|viral|deals?|offers?|offering|promise[sd]?|promising|algorithms?|chatgpt|claude|artificial intelligence)\b|\bAI\b|!/i;
export const NOTE_MAX_WORDS = 70;
export const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
// Returns the problems with a draft; empty list = OK. Every number in the note must appear in `allowed` (the data we gave the model).
export function lintNote(d: { subject?: unknown; body?: unknown }, allowed = "") {
  const subject = String(d?.subject ?? "").trim(), body = String(d?.body ?? "").trim(), bad: string[] = [];
  if (!subject || !body) bad.push("empty");
  if (NOTE_BANNED.test(subject) || NOTE_BANNED.test(body)) bad.push("banned_word");
  if (words(body) > NOTE_MAX_WORDS) bad.push("too_long");
  if (!body.includes("{FOUNDER}") || !body.includes("{BOOKING_LINK}")) bad.push("placeholders");
  const have = new Set((allowed.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]/g, "")));
  for (const n of `${subject} ${body}`.match(/\d[\d,.]*/g) ?? []) if (!have.has(n.replace(/[,.]+$/, "").replace(/[,.]/g, ""))) { bad.push("number"); break; }
  return bad;
}
export function firstSentence(s: unknown) {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return (t.match(/^.*?[.?](?=\s|$)/)?.[0] ?? t).trim();
}
// Static note, used when Claude fails or its draft fails the lint. The report line is used only if it is short and clean.
export function fallbackNote(first: string, channel: string, headline: unknown) {
  let line = firstSentence(headline);
  if (line && !/[.?]$/.test(line)) line += ".";
  if (!line || words(line) > 28 || NOTE_BANNED.test(line)) line = "One part of it stood out to me.";
  const ch = channel || "your channel";
  return {
    subject: `Your audit for ${ch}`,
    body: `Hey ${first}, {FOUNDER} here from BEJÚ. I just read your audit for ${ch}. ${line} If it helps, I'd be glad to show you what we'd fix first. Here's my calendar: {BOOKING_LINK}`,
  };
}
const slackEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Hot-lead Slack alert. Email as code text so Slack never turns it into a link.
export function hotSlackText(i: { first: string; channel: string; price: string; range: string; reportUrl: string; email: string; note: { subject: string; body: string }; revenue?: string; editor?: string; contact?: string }) {
  const quote = (s: string) => slackEsc(s).split("\n").map((l) => `> ${l}`).join("\n");
  const qual = [i.revenue ? `Revenue: ${slackEsc(i.revenue)}` : "", i.editor ? `Editing: ${slackEsc(i.editor)}` : ""].filter(Boolean).join(" · ");
  return [
    `[AUDIT] HOT lead: ${slackEsc(i.first)} · ${slackEsc(i.channel || "channel")} · ${slackEsc(i.price || "?")} · ${i.range}/mo`,
    i.reportUrl || "(no report link)",
    `Email: \`${i.email.replace(/`/g, "")}\``,
    ...(qual ? [qual] : []),
    ...(i.contact ? [`IG / phone: \`${i.contact.replace(/`/g, "")}\``] : []),
    "Draft note (founder sends from own inbox):",
    quote(`Subject: ${i.note.subject}`),
    ">",
    quote(i.note.body),
  ].join("\n");
}

// 12-21 HQ: short money for email copy (GHL total_low_fmt/total_high_fmt). Under $10k: "$4,200"; under $1M: "$42.5k"
// (one decimal only under $100k, trailing .0 dropped) or "$420k"; $1M and up: "$2.3M". Raw totals stay as they are.
export function moneyShort(n: number): string {
  const v = Math.max(0, Math.round(Number(n) || 0));
  const trim = (x: number, d: number) => String(Number(x.toFixed(d)));
  if (v < 10000) return "$" + v.toLocaleString("en-US");
  const k = v / 1000;
  if (k < 100 && Number(k.toFixed(1)) < 100) return "$" + trim(k, 1) + "k";
  if (Math.round(k) < 1000) return "$" + Math.round(k) + "k";
  return "$" + trim(v / 1e6, 1) + "M";
}
