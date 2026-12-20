// deno test supabase/functions/inbound-events/normalize_test.ts  (pure: no network, no Claude)
import { deepStrictEqual as eq, strictEqual as is, ok } from "node:assert";
import { briefNumbers, cleanTrack, trackOriginOk, dueWindow, fallbackBrief, isDue, normalize, renderMd, safeEqual, slackText, toUtcIso, unknownNumbers } from "./normalize.ts";

// GHL workflow "Webhook" action after "Appointment status: booked" trigger (contact fields flat, calendar object).
const apptBooked = {
  contact_id: "c123", first_name: "Maria", last_name: "Lopez", full_name: "Maria Lopez", email: "Maria.Lopez@Example.com ",
  phone: "+15550001111", tags: "bj-optin, bj-kw-audit", lead_keyword: "audit", tier: "hot", src: "audit",
  calendar: { id: "calABC", calendarName: "BJ | Growth plan call", appointmentId: "appt789", startTime: "2026-12-21T15:30:00", endTime: "2026-12-21T15:45:00",
    selectedTimezone: "Europe/Vilnius", status: "booked", appoinmentStatus: "confirmed", address: "https://meet.google.com/abc-defg-hij" },
  location: { id: "loc1", name: "BEJÚ" }, workflow: { id: "wf10", name: "BJ 10 Booking confirmed" }, triggerData: {}, customData: {},
};

Deno.test("appointment booked (workflow webhook): email lowercased, start converted from Vilnius to UTC", () => {
  const n = normalize(apptBooked);
  is(n.email, "maria.lopez@example.com");
  is(n.event, "call_booked"); is(n.stage, "Call booked");
  is(n.appointment_id, "appt789"); // never calendar.id
  is(n.starts_at, "2026-12-21T13:30:00.000Z"); // Vilnius is UTC+2 in December
  is(n.source, "audit"); is(n.tier, "hot"); is(n.contact_id, "c123"); is(n.first_name, "Maria");
  is(n.data.meet_link, "https://meet.google.com/abc-defg-hij");
  ok(!("phone" in n.data), "no phone in stored data");
  is(n.dedupe_key, "call_booked|maria.lopez@example.com|appt789|2026-12-21T13:30:00.000Z");
});

Deno.test("BJ 10 and BJ 16 firing on the same booking share one dedupe key", () => {
  const bj16 = { ...apptBooked, workflow: { name: "BJ 16 Event mirror" }, customData: { event: "call_booked" } };
  is(normalize(bj16).dedupe_key, normalize(apptBooked).dedupe_key);
});

Deno.test("appointment no-show / showed / cancelled from calendar status", () => {
  is(normalize({ ...apptBooked, calendar: { ...apptBooked.calendar, status: "noshow", appoinmentStatus: "noshow" } }).event, "no_show");
  is(normalize({ ...apptBooked, calendar: { ...apptBooked.calendar, status: "showed", appoinmentStatus: "showed" } }).event, "showed");
  is(normalize({ ...apptBooked, calendar: { ...apptBooked.calendar, status: "cancelled", appoinmentStatus: "cancelled" } }).event, "call_cancelled");
  is(normalize({ ...apptBooked, calendar: { ...apptBooked.calendar, status: "new", appoinmentStatus: "new" } }).event, "call_booked");
});

Deno.test("marketplace AppointmentCreate / AppointmentUpdate shape (body.type + body.appointment)", () => {
  const n = normalize({ type: "AppointmentCreate", locationId: "loc1", appointment: { id: "a1", contactId: "c9", calendarId: "calX", startTime: "2026-12-22T10:00:00+00:00", appointmentStatus: "confirmed", email: "x@y.co" } });
  is(n.event, "call_booked"); is(n.appointment_id, "a1"); is(n.starts_at, "2026-12-22T10:00:00.000Z"); is(n.contact_id, "c9"); is(n.email, "x@y.co");
  const u = normalize({ type: "AppointmentUpdate", appointment: { id: "a1", contactId: "c9", startTime: "2026-12-23T10:00:00Z", appointmentStatus: "confirmed" } });
  is(u.event, "call_booked"); // confirmed status wins; the new start re-arms the brief
  const r = normalize({ type: "AppointmentUpdate", appointment: { id: "a1", contactId: "c9", startTime: "2026-12-23T10:00:00Z" } });
  is(r.event, "call_rescheduled");
});

Deno.test("opportunity stage changed (workflow webhook, GHL's 'pipleline_stage' typo)", () => {
  const n = normalize({ contact_id: "c5", email: "lead@site.io", first_name: "Sam", opportunity_name: "Sam - audit", status: "open",
    pipleline_stage: "Sample delivered", pipeline_name: "BJ Inbound", lead_value: "0", workflow: { name: "BJ 16 Event mirror" } });
  is(n.event, "sample_delivered"); is(n.stage, "Sample delivered"); is(n.data.pipeline_stage, "Sample delivered");
  is(normalize({ email: "lead@site.io", pipleline_stage: "Proposal sent" }).event, "proposal_sent");
  is(normalize({ email: "lead@site.io", pipleline_stage: "No-show" }).event, "no_show");
  is(normalize({ type: "OpportunityStatusUpdate", status: "won", contactId: "c5", email: "lead@site.io" }).event, "won");
  is(normalize({ email: "lead@site.io", opportunity: { status: "lost", pipelineStageName: "Showed" } }).event, "lost");
});

Deno.test("contact tag added: tag that fired, else unknown (tags list alone is not an event)", () => {
  is(normalize({ email: "a@b.com", tags: "bj-optin, bj-ordered", triggerData: { tag: "bj-ordered" } }).event, "sample_ordered");
  is(normalize({ email: "a@b.com", tags: "bj-optin, bj-hot" }).event, "unknown");
});

Deno.test("custom webhook with customData wins over everything; unresolved merge fields ignored", () => {
  const n = normalize({ contact: { id: "c7", email: "ignored@x.com", first_name: "Lee" }, calendar: { status: "cancelled" },
    customData: { event: "Opt-In", email: "Lee@Coach.com", lead_keyword: "ENGINE", tier: "cool", src: "{{contact.src}}", appointment_id: "{{appointment.id}}" } });
  is(n.event, "optin"); is(n.email, "lee@coach.com"); is(n.source, "engine"); is(n.tier, "cold");
  is(n.appointment_id, null); is(n.first_name, "Lee"); is(n.stage, "New lead");
  is(normalize({ customData: { event: "sample ordered", email: "a@b.com" } }).event, "sample_ordered");
  is(normalize({ customData: { event: "closed won", email: "a@b.com" } }).event, "won");
  is(normalize({ customData: { event: "bogus", email: "a@b.com" } }).event, "unknown");
});

Deno.test("bad or missing email is dropped, contact id kept", () => {
  const n = normalize({ contact_id: "c1", email: "not-an-email" });
  is(n.email, ""); is(n.contact_id, "c1");
});

Deno.test("toUtcIso: offsets, Z, zones, DST, junk", () => {
  is(toUtcIso("2026-07-01T12:00:00", "Europe/Vilnius"), "2026-07-01T09:00:00.000Z"); // summer UTC+3
  is(toUtcIso("2026-12-21 09:00:00", "America/New_York"), "2026-12-21T14:00:00.000Z");
  is(toUtcIso("2026-12-21T09:00:00-05:00"), "2026-12-21T14:00:00.000Z");
  is(toUtcIso("2026-12-21T09:00:00", "Not/AZone"), "2026-12-21T09:00:00.000Z");
  is(toUtcIso("soon"), null); is(toUtcIso(""), null);
});

Deno.test("post window: 45–75 min ahead, not posted, not cancelled", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  eq(dueWindow(now), { from: "2026-12-21T12:45:00.000Z", to: "2026-12-21T13:15:00.000Z" });
  const at = (m: number) => new Date(now.getTime() + m * 60e3).toISOString();
  is(isDue({ starts_at: at(60), posted_at: null }, now), true);
  is(isDue({ starts_at: at(45), posted_at: null }, now), true);
  is(isDue({ starts_at: at(75), posted_at: null }, now), true);
  is(isDue({ starts_at: at(44), posted_at: null }, now), false);
  is(isDue({ starts_at: at(76), posted_at: null }, now), false);
  is(isDue({ starts_at: at(60), posted_at: now.toISOString() }, now), false);
  is(isDue({ starts_at: at(60), posted_at: null, cancelled_at: now.toISOString() }, now), false);
  is(isDue({ starts_at: null, posted_at: null }, now), false);
  // every call is caught by a 15-min cron: some run lands inside each 30-min window
  for (let m = 0; m < 15; m++) {
    const start = new Date(now.getTime() + (60 + m) * 60e3).toISOString();
    ok([0, 15, 30].some((k) => isDue({ starts_at: start, posted_at: null }, new Date(now.getTime() + k * 60e3))), `start +${60 + m}`);
  }
});

Deno.test("safeEqual", () => {
  is(safeEqual("abc", "abc"), true); is(safeEqual("abc", "abd"), false); is(safeEqual("", ""), false); is(safeEqual("abc", "abcd"), false);
});

const ctx = {
  audit: { tier: "hot", total_low: 4300, total_high: 18500, answers: { price: "2k-5k" },
    report: { total: { low: 4300, high: 18500 }, math: { low: { money: 3100 }, high: { money: 12000 }, views_per_video: 20000, price_label: "$2,000–$5,000" },
      reach: { shorts_known: true, shorts_last_90d: 2, low: { money: 1200 }, high: { money: 6500 } }, channel: { subscribers: 15400, long_last_90d: 12 } } },
  sample: null, events: [],
};

Deno.test("brief numbers come from stored data only", () => {
  const n = briefNumbers(ctx);
  is(n.total_range, "$4,300 to $18,500 a month (our estimate)");
  is(n.views_not_turning_into_leads, "$3,100 to $12,000 a month");
  is(n.people_who_never_find_them, "$1,200 to $6,500 a month");
  is(n.shorts_last_90_days, "2"); is(n.subscribers, "15,400"); is(n.tier, "hot");
  eq(briefNumbers({ audit: null, sample: null }), {});
});

Deno.test("unknownNumbers flags numbers the model made up", () => {
  const src = JSON.stringify({ n: "$4,300 to $18,500", shorts: 2 });
  eq(unknownNumbers("Range $4,300 to $18,500, 2 Shorts. Pitch 30 a month $500.", src), []);
  eq(unknownNumbers("They could make $50,000 and grow 40%.", src), ["50000", "40"]);
});

Deno.test("render: Slack text with name, UTC and Vilnius time", () => {
  const md = renderMd("Maria", briefNumbers(ctx), { who: "Coach", levers: ["few Shorts"], leaks: ["a", "b", "c"], pitch: "30 a month", objection: { likely: "price", answer: "start with 5" }, questions: ["q1", "q2", "q3"] }, ["check x"]);
  ok(md.includes("*Top leaks:*\n1. a\n2. b\n3. c")); ok(md.includes("_Check: check x_"));
  const t = slackText("Maria", "2026-12-21T13:30:00.000Z", md);
  ok(t.startsWith("[CALL PREP] Maria · 13:30 UTC (15:30 Vilnius)\n*Who:* Coach"));
  ok(fallbackBrief("", []).pitch.includes("no price"));
});

Deno.test("track: whitelist, PII stripped, ids validated", () => {
  is(cleanTrack({ event: "evil_event" }), null);
  is(cleanTrack({}), null);
  const r = cleanTrack({ action: "track", event: "quiz_start", page: "/audit/?vid=abc&email=me@x.com#top", sid: "s_123", cid: "bad id!", email: "Me@X.com",
    kw: "AUDIT", vid: "dQw4w9WgXcQ", utm_source: "youtube", ref: "https://www.youtube.com/watch?v=abc&list=1" })!;
  is(r.event, "quiz_start"); is(r.page, "/audit/?vid=abc&"); is(r.sid, "s_123"); is(r.cid, null); is(r.email, "me@x.com");
  is(r.kw, "audit"); is(r.vid, "dQw4w9WgXcQ"); is(r.utm_source, "youtube"); is(r.ref, "https://www.youtube.com/watch");
  is(cleanTrack({ event: "sample_abandon", email: "nope" })!.email, null);
  ok(!("ip" in r));
});

Deno.test("track: beacon extras (shared, reopen, test) and origins", () => {
  const r = cleanTrack({ action: "track", event: "report_view", shared: true, reopen: "yes", test: true, step: "price" })!;
  is(r.shared, true); is(r.reopen, false); is(r.test, true); is(r.step, "price");
  is(cleanTrack({ event: "page_view" })!.test, false);
  for (const o of ["https://bejucreative.digital", "https://www.bejucreative.digital", "http://localhost:8765", "http://localhost:3000", "http://127.0.0.1:9000", "http://localhost"]) is(trackOriginOk(o), true, o);
  for (const o of [null, "", "https://evil.com", "https://bejucreative.digital.evil.com", "http://bejucreative.digital", "https://x.bejucreative.digital", "http://localhost.evil.com"]) is(trackOriginOk(o), false, String(o));
});
