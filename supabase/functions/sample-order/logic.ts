// Pure rules for sample-order (unit-tested in logic_test.ts). Change the business rules HERE.

export const HOT_REV = ["10-50k", "50k+"];                 // same hot rule as the audit (revenue $10k+/mo)
export const AUTO_SUBS = 5000;                            // Benas 12-20: auto-accept = sells something AND 5k+ subscribers
export type Mode = "inbound" | "audit" | "cold";

export interface Order {
  email: string; name: string; mode: Mode; revenue_key: string; sells_keys: string[]; subscribers: number;
  channel_name: string; channel_url: string; video: string; style: string; cta: string; ig_or_phone: string;
}

const s = (v: unknown, n = 300) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
// links must be plain http(s) URLs; anything else (javascript:, data:, text) is dropped
const url = (v: unknown, n = 300) => { const x = s(v, n); return /^https?:\/\/[^\s]+$/i.test(x) ? x : ""; };
export const MIN_FILL_MS = 6000;                          // a person needs more than 6 s for even the shortest (cold) flow
export const MAX_BODY = 12000;

// Bot checks on the raw body: honeypot filled, or the page sent its elapsed time and it is too fast. Old cached pages send
// no "ms": those pass (the per-IP and per-email limits still apply). Returns the reason, or "" for a person.
export function botReason(a: Record<string, unknown>): string {
  if (s(a.website) || s(a.website_url)) return "honeypot";
  const ms = Number(a.ms);
  if (a.ms !== undefined && a.ms !== "" && Number.isFinite(ms) && ms < MIN_FILL_MS) return "too_fast";
  return "";
}

// Slack mrkdwn: user text can't ping (<!channel>), link or format
export const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[*_~`]/g, "");
const REV_KEYS = ["under2k", "2-10k", "10-50k", "50k+", "na"];
const SELL_KEYS = ["coaching", "course", "consulting", "membership", "product", "nothing"];

export function parse(a: Record<string, unknown>): Order | null {
  const email = s(a.email, 200).toLowerCase();
  if (email.length > 160 || !/^[^\s@"'(),;:]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return null;
  const mode = (["inbound", "audit", "cold"].includes(s(a.mode)) ? s(a.mode) : "inbound") as Mode;
  const sells = String(a.sells_keys ?? "").split(",").map(x => x.trim()).filter(x => SELL_KEYS.includes(x));
  const subs = Number(a.subscribers); const rk = s(a.revenue_key, 10);
  return { email, mode, name: s(a.name, 60), revenue_key: REV_KEYS.includes(rk) ? rk : "", sells_keys: sells,
    subscribers: Number.isFinite(subs) && subs > 0 ? Math.round(subs) : 0, channel_name: s(a.channel_name, 120),
    channel_url: url(a.channel_url), video: url(a.video) || s(a.video, 120), style: s(a.style, 60), cta: s(a.cta, 80), ig_or_phone: s(a.ig_or_phone, 80) };
}

// Inbound/audit: auto-accept only when they sell something and have 5k+ subscribers. Everyone else is still accepted on the
// page (never told no) and flagged for a founder, case by case. Cold leads were already screened before the cold email.
export function grade(o: Order) {
  const hot = HOT_REV.includes(o.revenue_key);
  const sells = o.sells_keys.some(k => k !== "nothing");
  const review = o.mode !== "cold" && !(sells && o.subscribers >= AUTO_SUBS);
  return { tier: hot ? "hot" : o.mode === "cold" ? "cold" : "warm", review };
}

// Owner: the side that already owns the lead in push_ledger wins; otherwise Benas (inbound is Benas's side, HQ 12-20).
export function owner(ledgerSide: string | null | undefined) { return String(ledgerSide ?? "").toLowerCase() === "simas" ? "Simas" : "Benas"; }

export function tags(o: Order, g: { tier: string; review: boolean }) {
  return [o.mode === "cold" ? "sample_cold" : "sample_inbound", ...(o.mode === "audit" ? ["sample_from_audit"] : []),
    ...(g.tier === "hot" ? ["hot"] : []), ...(g.review ? ["founder_review"] : [])];
}

// Vilnius "YYYY-MM-DD HH:MM", the Samples sheet's time format
export function vilnius(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vilnius", hourCycle: "h23", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// The Samples row, in the sheet's column names (pipeline_write.pipeline_insert shape)
export function samplesRow(o: Order, g: { tier: string; review: boolean }, own: string, now: Date) {
  const show = (o.channel_name || o.channel_url || "").slice(0, 80) + (o.subscribers ? ` (YouTube, ${o.subscribers >= 1000 ? Math.round(o.subscribers / 1000) + "k" : o.subscribers})` : "");
  const next = g.review
    ? `FOUNDER REVIEW (${o.sells_keys.join("+") || "no offer"}, ${o.subscribers || "?"} subs): build or reply kindly; page promised a reply within 24 h`
    : `SAMPLE QUIZ ${o.mode} · ${g.tier}${g.tier === "hot" ? " · offer the call" : ""} · build within 24 h`;
  return {
    "Lead email": o.email, "Name": o.name, "Show / channel": show, "Owner": own, "Inbox": "hello@bejucreative.digital",
    "Yes at": vilnius(now), "Due at": vilnius(new Date(now.getTime() + 24 * 3600e3)), "Status": g.review ? "QUALIFY" : "YES",
    "Builder": "", "Drive link": "", "Public at": "", "Delivered at": "", "Last reply at": "", "Next action": next, "Next action at": "", "Paid at": "",
    "Notes": `sample quiz v2 · ${o.mode} · tags ${tags(o, g).join(",")}${o.ig_or_phone ? " · reach " + o.ig_or_phone : ""}`,
  };
}
export const COLS = ["Lead email", "Name", "Show / channel", "Owner", "Inbox", "Yes at", "Due at", "Status", "Builder", "Drive link",
  "Public at", "Delivered at", "Last reply at", "Next action", "Next action at", "Paid at", "Notes"];

export function slackText(o: Order, g: { tier: string; review: boolean }, own: string) {
  const head = g.tier === "hot" ? ":fire: HOT sample order" : ":eyes: Sample order needs a founder review";
  return [`${head} (${o.mode}) · owner ${own}`,
    `${esc(o.name) || "?"} · ${esc(o.email)}${o.ig_or_phone ? " · " + esc(o.ig_or_phone) : ""}`,
    `${esc(o.channel_name || o.channel_url) || "no channel"}${o.subscribers ? " · " + o.subscribers.toLocaleString("en-US") + " subs" : ""}`,
    `sells ${o.sells_keys.join(", ") || "?"} · revenue ${o.revenue_key || "?"} · style ${esc(o.style) || "?"} · CTA ${esc(o.cta) || "?"}`,
    g.review ? "Page told them: our team reviews every request and replies within 24 hours." : "Page offered the 15-min call. Build within 24 h.",
  ].join("\n");
}
