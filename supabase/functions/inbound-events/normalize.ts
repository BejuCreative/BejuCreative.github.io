// inbound-events: pure helpers (no network). Unit-tested in normalize_test.ts.
// GHL sends many payload shapes (workflow "Webhook" action, "Custom Webhook" action, marketplace events).
// We read them liberally and reduce each one to a single funnel event.

export const EVENTS = [
  "optin", "engaged", "sample_ordered", "sample_delivered", "call_booked", "call_rescheduled",
  "call_cancelled", "showed", "no_show", "proposal_sent", "won", "lost", "sample_abandoned",
] as const;
export type FunnelEvent = typeof EVENTS[number] | "unknown";

// Pipeline "BJ Inbound" stage per event (INBOUND_SYSTEM_v1 §1). Cancel / reschedule do not move the pipeline.
export const STAGE: Partial<Record<FunnelEvent, string>> = {
  optin: "New lead", engaged: "Engaged", sample_ordered: "Sample ordered", sample_delivered: "Sample delivered",
  call_booked: "Call booked", call_rescheduled: "Call booked", showed: "Showed", no_show: "No-show",
  proposal_sent: "Proposal sent", won: "Won", lost: "Lost",
};

const key = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/[\s\-.]+/g, "_");

// Free-text aliases → event. Keys are already passed through key().
const ALIAS: Record<string, FunnelEvent> = {
  optin: "optin", opt_in: "optin", new_lead: "optin", lead: "optin", new: "optin", bj_optin: "optin",
  engaged: "engaged", clicked: "engaged", replied: "engaged", bj_warm: "engaged",
  sample_ordered: "sample_ordered", ordered: "sample_ordered", sample: "sample_ordered", bj_ordered: "sample_ordered",
  sample_delivered: "sample_delivered", delivered: "sample_delivered", sample_abandoned: "sample_abandoned",
  call_booked: "call_booked", booked: "call_booked", booking: "call_booked", appointment_booked: "call_booked",
  confirmed: "call_booked", appointmentcreate: "call_booked",
  call_rescheduled: "call_rescheduled", rescheduled: "call_rescheduled", reschedule: "call_rescheduled",
  call_cancelled: "call_cancelled", call_canceled: "call_cancelled", cancelled: "call_cancelled", canceled: "call_cancelled",
  appointmentdelete: "call_cancelled",
  showed: "showed", show: "showed", attended: "showed",
  no_show: "no_show", noshow: "no_show",
  proposal_sent: "proposal_sent", proposal: "proposal_sent", scope_sent: "proposal_sent",
  won: "won", closed_won: "won", paid: "won",
  lost: "lost", closed_lost: "lost", not_a_fit: "lost", abandoned: "lost", abandon: "lost",
};
// Appointment statuses GHL uses: new, confirmed, booked, cancelled, showed, noshow, invalid (+ "rescheduled" on some shapes).
const APPT: Record<string, FunnelEvent> = {
  new: "call_booked", booked: "call_booked", confirmed: "call_booked", cancelled: "call_cancelled", canceled: "call_cancelled",
  showed: "showed", noshow: "no_show", no_show: "no_show", rescheduled: "call_rescheduled",
};
export function toEvent(s: unknown): FunnelEvent | null {
  const k = key(s);
  if (!k) return null;
  return ALIAS[k] ?? ((EVENTS as readonly string[]).includes(k) ? k as FunnelEvent : null);
}

// GHL leaves "{{contact.x}}" in place when a merge field is missing, or sends "". Both mean "not set".
export function val(v: unknown): string {
  if (v === null || v === undefined || typeof v === "object") return "";
  const s = String(v).trim();
  return !s || /^\{\{.*\}\}$/.test(s) || s === "null" || s === "undefined" ? "" : s.slice(0, 300);
}
const obj = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, any> : {});
const first = (...v: unknown[]) => { for (const x of v) { const s = val(x); if (s) return s; } return ""; };

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// "2026-12-21T13:30:00" + "Europe/Vilnius" → UTC ISO. Strings with Z / an offset are taken as is.
export function toUtcIso(s: string, tz?: string): string | null {
  if (!s) return null;
  const t = s.trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(t) || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(t)) {
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  const asUtc = Date.parse(t.replace(" ", "T") + "Z");
  if (!Number.isFinite(asUtc)) return null;
  if (!tz) return new Date(asUtc).toISOString();
  try {
    // offset of tz at that moment: format the UTC instant in tz, read it back as if UTC, take the difference
    const off = (ms: number) => {
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
      return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms;
    };
    let guess = asUtc - off(asUtc);
    guess = asUtc - off(guess); // second pass settles DST edges
    return new Date(guess).toISOString();
  } catch {
    return new Date(asUtc).toISOString(); // unknown time zone: treat as UTC
  }
}

export type Normalized = {
  email: string; event: FunnelEvent; stage: string | null; source: string | null; tier: string | null;
  contact_id: string | null; appointment_id: string | null; starts_at: string | null; first_name: string;
  data: Record<string, unknown>; dedupe_key: string;
};

export function normalize(body: any): Normalized {
  const b = obj(body), cd = obj(b.customData ?? b.custom_data), c = obj(b.contact);
  const cal = obj(b.calendar), ap = obj(b.appointment), opp = obj(b.opportunity), trig = obj(b.triggerData);
  const email = first(cd.email, b.email, c.email, ap.email, b.contact_email).toLowerCase();

  const apptStatus = key(first(ap.appointmentStatus, ap.appoinmentStatus, ap.status, cal.appointmentStatus, cal.appoinmentStatus, cal.status));
  const oppStatus = key(first(opp.status, b.opportunity_status, b.type === "OpportunityStatusUpdate" ? b.status : ""));
  const stageName = first(opp.pipelineStageName, opp.stage_name, opp.stageName, b.pipleline_stage, b.pipeline_stage, b.pipelineStageName, b.stage_name);
  const tag = first(cd.tag, trig.tag, b.tag, b.tag_added, b.tagAdded);

  // 1) what our workflow said explicitly (customData.event) — Simas's side sets this on every webhook
  // 2) GHL marketplace event type  3) appointment status  4) opportunity status / stage  5) the tag that fired
  let event: FunnelEvent | null = toEvent(cd.event) ?? toEvent(b.event) ?? toEvent(cd.type);
  if (!event && val(b.type)) {
    const t = key(b.type);
    if (t === "appointmentcreate") event = "call_booked";
    else if (t === "appointmentdelete") event = "call_cancelled";
    else if (t === "appointmentupdate") event = APPT[apptStatus] ?? "call_rescheduled";
    else if (t === "opportunitystatusupdate") event = toEvent(oppStatus);
    else if (t === "opportunitystageupdate" || t === "opportunitycreate") event = toEvent(stageName) ?? (t === "opportunitycreate" ? "optin" : null);
    else event = toEvent(b.type);
  }
  if (!event && apptStatus) event = APPT[apptStatus] ?? null;
  if (!event && (oppStatus === "won" || oppStatus === "lost" || oppStatus === "abandoned")) event = toEvent(oppStatus);
  if (!event && stageName) event = toEvent(stageName);
  if (!event && tag) event = toEvent(tag);
  const ev: FunnelEvent = event ?? "unknown";

  const appointment_id = first(cd.appointment_id, ap.id, ap.appointmentId, cal.appointmentId, cal.appointment_id, b.appointment_id) || null; // never calendar.id: on GHL workflow shapes that can be the calendar, shared by every booking
  const tz = first(cd.timezone, ap.selectedTimezone, cal.selectedTimezone, ap.timezone, cal.timezone, b.timezone);
  const starts_at = toUtcIso(first(cd.start_time, cd.starts_at, ap.startTime, ap.start_time, cal.startTime, cal.start_time, b.startTime), tz || undefined);
  const tierRaw = key(first(cd.tier, b.tier, c.tier));
  const tier = tierRaw === "cool" ? "cold" : ["hot", "warm", "cold"].includes(tierRaw) ? tierRaw : null;
  const source = first(cd.lead_keyword, b.lead_keyword, c.lead_keyword, cd.src, b.src, c.src).toLowerCase() || null;
  const contact_id = first(b.contact_id, c.id, cd.contact_id, b.contactId, ap.contactId) || null;
  const stage = STAGE[ev] ?? (stageName || null);
  const first_name = first(cd.first_name, b.first_name, c.first_name, c.firstName, b.firstName, first(b.full_name, c.name).split(/\s+/)[0]);

  const data: Record<string, unknown> = Object.fromEntries(Object.entries({
    starts_at, timezone: tz, appointment_status: apptStatus, calendar: first(cal.calendarName, cal.title, ap.calendarName),
    meet_link: first(cd.meet_link, cal.address, ap.address, ap.meetingLocation),
    pipeline_stage: stageName, opportunity_status: oppStatus, opportunity_value: first(opp.monetaryValue, b.lead_value),
    workflow: first(obj(b.workflow).name, b.workflow_name), ghl_type: first(b.type), tag,
    first_name, raw_event: first(cd.event, b.event),
  }).filter(([, v]) => v !== "" && v !== null && v !== undefined));

  // Booking events dedupe per appointment + start (BJ 10 and BJ 16 both fire); others per contact + event + 10-min bucket.
  const who = email || contact_id || "-";
  const bucket = Math.floor(Date.now() / 600e3);
  const dedupe_key = ev.startsWith("call_") || ev === "showed" || ev === "no_show"
    ? `${ev}|${who}|${appointment_id ?? "-"}|${starts_at ?? bucket}`
    : `${ev}|${who}|${stage ?? "-"}|${bucket}`;

  return { email: EMAIL_RE.test(email) ? email : "", event: ev, stage, source, tier, contact_id, appointment_id, starts_at, first_name, data, dedupe_key };
}

// Brief posting window: calls starting 45–75 minutes from now (the cron runs every 15 min, so each call is hit once or twice).
export const WINDOW = { fromMin: 45, toMin: 75 };
export function dueWindow(now: Date) {
  return { from: new Date(now.getTime() + WINDOW.fromMin * 60e3).toISOString(), to: new Date(now.getTime() + WINDOW.toMin * 60e3).toISOString() };
}
export function isDue(row: { starts_at: string | null; posted_at: string | null; cancelled_at?: string | null }, now: Date) {
  if (!row.starts_at || row.posted_at || row.cancelled_at) return false;
  const t = Date.parse(row.starts_at);
  if (!Number.isFinite(t)) return false;
  const w = dueWindow(now);
  return t >= Date.parse(w.from) && t <= Date.parse(w.to);
}

export function safeEqual(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0 && x.length > 0;
}

// ---------- call-prep brief: numbers come from code, words from Claude ----------
export const money = (v: unknown) => { const n = Math.round(Number(v) || 0); return "$" + n.toLocaleString("en-US"); };

// Every number in the brief is computed here from stored data, never by the model.
export function briefNumbers(ctx: any) {
  const a = ctx?.audit, r = a?.report ?? {}, s = ctx?.sample;
  const low = Number(a?.total_low ?? r?.total?.low ?? 0), high = Number(a?.total_high ?? r?.total?.high ?? 0);
  const out: Record<string, string> = {};
  if (a) {
    out.total_range = high > 0 ? `${money(low)} to ${money(high)} a month (our estimate)` : "no estimate (no offer price given)";
    if (r?.math?.low?.money !== undefined) out.views_not_turning_into_leads = `${money(r.math.low.money)} to ${money(r.math.high.money)} a month`;
    if (r?.reach?.low?.money !== undefined) out.people_who_never_find_them = `${money(r.reach.low.money)} to ${money(r.reach.high.money)} a month`;
    if (r?.channel?.subscribers !== undefined && r?.channel?.subscribers !== null) out.subscribers = Number(r.channel.subscribers).toLocaleString("en-US");
    if (r?.reach?.shorts_known) out.shorts_last_90_days = String(r.reach.shorts_last_90d);
    if (r?.channel?.long_last_90d !== undefined) out.long_videos_last_90_days = String(r.channel.long_last_90d);
    if (r?.math?.views_per_video) out.typical_views_per_long_video = Number(r.math.views_per_video).toLocaleString("en-US");
    if (r?.math?.price_label) out.offer_price = String(r.math.price_label);
    if (a.tier) out.tier = String(a.tier);
  }
  if (s?.post_freq) out.sample_form_posting = String(s.post_freq);
  return out;
}

// Numbers in model text that are not in the data or the ladder: flagged so the founder double-checks them.
export function unknownNumbers(text: string, allowedSource: string) {
  const norm = (x: string) => x.replace(/[$,]/g, "");
  const allowed = new Set((allowedSource.match(/\d[\d,]*(\.\d+)?/g) ?? []).map(norm));
  for (const n of ["1", "2", "3", "5", "15", "30", "150", "300", "500", "90"]) allowed.add(n);
  return [...new Set((text.match(/\d[\d,]*(\.\d+)?/g) ?? []).map(norm))].filter((n) => !allowed.has(n));
}

export type Brief = {
  who: string; levers: string[]; leaks: string[]; pitch: string;
  objection: { likely: string; answer: string }; questions: string[];
};

// Slack mrkdwn (single *bold*). Kept short: one screen on a phone.
export function renderMd(first_name: string, numbers: Record<string, string>, b: Brief, flags: string[] = []) {
  const L: string[] = [];
  L.push(`*Who:* ${b.who}`);
  const n = Object.entries(numbers).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`);
  if (n.length) L.push(`*Numbers:* ${n.join(" · ")}`);
  if (b.levers?.length) L.push(`*Levers:* ${b.levers.join(" · ")}`);
  if (b.leaks?.length) L.push(`*Top leaks:*\n${b.leaks.map((x, i) => `${i + 1}. ${x}`).join("\n")}`);
  L.push(`*Pitch:* ${b.pitch}`);
  L.push(`*Likely objection:* ${b.objection?.likely ?? "-"}\n*Answer:* ${b.objection?.answer ?? "-"}`);
  if (b.questions?.length) L.push(`*Ask:*\n${b.questions.map((x) => `• ${x}`).join("\n")}`);
  if (flags.length) L.push(`_Check: ${flags.join("; ")}_`);
  return L.join("\n");
}

// Same brief without Claude, for leads with no audit and no sample form (nothing to reason about; saves the call).
export function fallbackBrief(first_name: string, events: { event: string }[]): Brief {
  const seen = [...new Set(events.map((e) => e.event))].join(", ") || "none";
  return {
    who: `${first_name || "This lead"} booked a call. No audit or sample form on file (events so far: ${seen}).`,
    levers: [], leaks: [],
    pitch: "Find out what they sell first. Then the ladder: 5 Shorts $150, 15 a month $300, or 30 a month $500 incl. auto-posting. Systems: talk scope on the call, no price.",
    objection: { likely: "Not sure what they need yet.", answer: "Offer to look at their channel together and pick the one result they want in 90 days." },
    questions: ["What do you sell, and at what price?", "Where do viewers go after a video today?", "What result would make the next 90 days a win?"],
  };
}

export function slackText(first_name: string, starts_at: string, md: string) {
  const d = new Date(starts_at);
  const utc = d.toISOString().slice(11, 16);
  const vil = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vilnius", hour: "2-digit", minute: "2-digit" }).format(d);
  return `[CALL PREP] ${first_name || "Lead"} · ${utc} UTC (${vil} Vilnius)\n${md}`;
}

// ---------- first-party page analytics (action "track"; public, no secret) ----------
export const TRACK_EVENTS = [
  "page_view", "quiz_start", "quiz_view", "quiz_answer", "quiz_step", "quiz_done", "gate_view", "lead_submit", "report_view", "pdf_click",
  "book_click", "sample_click", "sample_start", "sample_step", "sample_submit", "sample_abandon",
  "playbook_view", "playbook_unlock", "playbook_chapter", "playbook_score", "playbook_cta", "playbook_pdf",
] as const;
const short = (v: unknown, n: number) => val(v).slice(0, n) || null;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
// Returns the page_events row (without ip_hash) or null when the event is not on the whitelist.
export function cleanTrack(b: any) {
  const event = String(b?.event ?? "");
  if (!(TRACK_EVENTS as readonly string[]).includes(event)) return null;
  const id = (v: unknown) => { const s = val(v); return ID_RE.test(s) ? s : null; };
  const emailRaw = val(b.email).toLowerCase();
  let page = short(b.page, 200);
  if (page) page = page.split("#")[0].replace(/([?&])(email|e|name|phone)=[^&]*/gi, "$1").slice(0, 200); // never store PII from a URL
  return {
    event, page, sid: id(b.sid), cid: id(b.cid), email: EMAIL_RE.test(emailRaw) && emailRaw.length <= 200 ? emailRaw : null,
    audit_id: id(b.audit_id), src: short(b.src, 40)?.toLowerCase() ?? null, kw: short(b.kw, 40)?.toLowerCase() ?? null, vid: id(b.vid),
    utm_source: short(b.utm_source, 80), utm_medium: short(b.utm_medium, 80), utm_campaign: short(b.utm_campaign, 120), ref: short(val(b.ref).split(/[?#]/)[0], 200), // referrer without its query string
    step: short(b.step, 40),
    shared: b.shared === true, reopen: b.reopen === true, test: b.test === true,
  };
}

// track origins: the live site, plus any localhost / 127.0.0.1 port (the page marks those rows test:true).
export function trackOriginOk(origin: string | null) {
  if (!origin) return false;
  return /^https:\/\/(www\.)?bejucreative\.digital$/.test(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin);
}
