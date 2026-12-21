// deno test supabase/functions/missed-money-audit/math_test.ts  (pure math: no Claude, no YouTube, no network)
import { deepStrictEqual as eq, strictEqual as is, throws } from "node:assert";
import { clean, cleanLoose, fallbackNote, firstSentence, hotSlackText, lintNote, money, reach, round, safeEqual, score, total, weekly } from "./math.ts";

const base = { sells: "coaching", price: "2k-5k", posting: "weekly+", leads: "0-5", destination: "website", typical_views: "" };

Deno.test("round() buckets", () => {
  is(round(0), 0); is(round(-5), 0); is(round(NaN), 0);
  is(round(10), 50); is(round(260), 250); is(round(4321), 4300); is(round(24480), 24500); is(round(102816), 103000);
});

Deno.test("v1 money: worked example, close 15–25% (20k median × 4/mo, $2k–5k, website)", () => {
  const m = money(80000, base);
  is(m.monthly_views, 80000); is(m.price_mid, 3000); is(m.leak_factor, 0.85);
  eq(m.low, { possible_leads: 480, missed_leads: 408, calls: 32.6, clients: 4.9, money: 14500 });
  is(m.high.money, 73500);
});

Deno.test("reach: assumption path (2 Shorts in 90 days), conservative rates", () => {
  const m = money(80000, base);
  const r = reach({ shortsLast90d: 2, ownShortsMedian: null, longViewsPerVideo: 20000 }, base, m);
  is(r.shorts_per_month_now, 0.7); is(r.extra_shorts_per_month, 29.3); is(r.plan_per_month, 30); is(r.shorts_known, true);
  eq(r.views_per_short, { low: 1000, high: 3000, source: "assumption" });
  eq(r.extra_monthly_views, { low: 29300, high: 87900 });
  eq(r.low, { possible_leads: 44, calls: 3.5, clients: 0.53, money: 1600 });
  eq(r.high, { possible_leads: 351.6, calls: 42.2, clients: 10.55, money: 31500 });
  is(r.capped, false);
  eq(total(m, r), { low: 16000, high: 105000 });
});

Deno.test("reach: own Shorts → median low, high = min(p75, 3× median)", () => {
  const a = reach({ shortsLast90d: 30, ownShortsMedian: 1200, ownShortsP75: 2000, longViewsPerVideo: 20000 }, base);
  eq(a.views_per_short, { low: 1200, high: 2000, source: "your_shorts" });
  is(a.extra_shorts_per_month, 20);
  const b = reach({ shortsLast90d: 30, ownShortsMedian: 1000, ownShortsP75: 9000, longViewsPerVideo: 20000 }, base);
  is(b.views_per_short.high, 3000);
});

Deno.test("reach: floor 200 and high ≤ 3× low on assumption", () => {
  const tiny = reach({ shortsLast90d: 0, ownShortsMedian: null, longViewsPerVideo: 300 }, base);
  eq(tiny.views_per_short, { low: 200, high: 200, source: "assumption" });
  const mid = reach({ shortsLast90d: 0, ownShortsMedian: null, longViewsPerVideo: 2000 }, base); // 5% → 200 floor, 15% = 300
  eq(mid.views_per_short, { low: 200, high: 300, source: "assumption" });
});

Deno.test("reach: capped at Leak 1 money", () => {
  const m = money(2000, base); // small long-video audience, many extra Shorts views
  const r = reach({ shortsLast90d: 0, ownShortsMedian: 50000, ownShortsP75: 80000, longViewsPerVideo: 1000 }, base, m);
  is(r.capped, true);
  is(r.low.money, m.low.money); is(r.high.money, m.high.money);
});

Deno.test("reach: already at or above plan → no extra; no channel → shorts unknown", () => {
  const full = reach({ shortsLast90d: 120, ownShortsMedian: 900, longViewsPerVideo: 5000 }, base);
  is(full.extra_shorts_per_month, 0); is(full.low.money, 0); is(full.high.money, 0);
  const none = reach({ shortsLast90d: null, ownShortsMedian: null, longViewsPerVideo: 4000 }, base);
  is(none.shorts_known, false); is(none.shorts_last_90d, null); is(none.extra_shorts_per_month, 30);
  eq(none.views_per_short, { low: 200, high: 600, source: "assumption" });
});

Deno.test("price none: money 0 but views still shown", () => {
  const a = { ...base, price: "none" };
  const r = reach({ shortsLast90d: 3, ownShortsMedian: null, longViewsPerVideo: 10000 }, a, money(40000, a));
  is(r.low.money, 0); is(r.high.money, 0); is(r.capped, false); eq(r.extra_monthly_views, { low: 14500, high: 43500 });
  eq(total(money(40000, a), r), { low: 0, high: 0 });
});

Deno.test("weekly scaling", () => {
  eq(weekly({ low: 27000, high: 147500 }), { low: 6200, high: 34000 });
  eq(weekly({ low: 0, high: 0 }), { low: 0, high: 0 });
});

Deno.test("score tiers", () => {
  const s = (price: string, v: number) => score({ price, monthlyViews: v, shortsPerMonth: 0.7, leads: "0-5", destination: "website", hasChannel: true });
  is(s("2k-5k", 80000).tier, "hot"); is(s("5k+", 10000).tier, "hot");
  is(s("2k-5k", 9999).tier, "warm"); is(s("under500", 2000).tier, "warm");
  is(s("500-2k", 1999).tier, "cold"); is(s("none", 900000).tier, "cold");
  const hot = s("5k+", 80000);
  is(hot.score, 100); // 40 + 30 + 10 + 10 + 5 + 5
  is(hot.reasons.length >= 5, true);
});

Deno.test("validation", () => {
  eq(clean({ ...base, typical_views: "1500" }).typical_views, "1500");
  is(clean(base).sells, "coaching");
  throws(() => clean({ ...base, price: "1m" }), /bad_price/);
  throws(() => clean({ ...base, typical_views: 1e9 }), /bad_views/);
  throws(() => clean(null), /bad_answers/);
  throws(() => clean([1]), /bad_answers/);
  eq(cleanLoose({ price: "5k+", destination: "<script>", extra: "x", typical_views: -4 }), { price: "5k+" });
  eq(cleanLoose("nope"), {});
});

Deno.test("safeEqual", () => {
  is(safeEqual("abc123", "abc123"), true);
  is(safeEqual("abc123", "abc124"), false);
  is(safeEqual("abc", "abc123"), false);
  is(safeEqual("", ""), false);
});

const goodNote = { subject: "Your channel and what stood out", body: "Hey Sam, {FOUNDER} here from BEJÚ. I just read your audit for Sam Talks. You posted 2 Shorts in the last 90 days. If it helps, I'd be glad to show you what we'd fix first. Here's my calendar: {BOOKING_LINK}" };
const data = JSON.stringify({ evidence: "You posted 2 Shorts in the last 90 days.", range: "$27,000–$147,500" });

Deno.test("lintNote: clean draft passes", () => { eq(lintNote(goodNote, data), []); });

Deno.test("lintNote: banned words, !, AI, placeholders, length, numbers", () => {
  for (const w of ["free", "clips", "a clip", "guarantee", "viral", "a deal", "our offer", "I promise", "the algorithm", "our AI"]) {
    is(lintNote({ ...goodNote, body: goodNote.body.replace("You posted", `${w} you posted`) }, data).includes("banned_word"), true, w);
  }
  is(lintNote({ ...goodNote, subject: "Loved it!" }, data).includes("banned_word"), true);
  is(lintNote({ ...goodNote, body: "Offering help. {FOUNDER} {BOOKING_LINK}" }, data).includes("banned_word"), true);
  eq(lintNote({ ...goodNote, body: goodNote.body.replace("{BOOKING_LINK}", "cal.com/x") }, data), ["placeholders"]);
  eq(lintNote({ ...goodNote, body: goodNote.body + " word".repeat(40) }, data), ["too_long"]);
  eq(lintNote({ ...goodNote, body: goodNote.body.replace("2 Shorts", "12 Shorts") }, data), ["number"]);
  eq(lintNote({ ...goodNote, body: goodNote.body.replace("90 days.", "90 days, about $27,000 a month.") }, data), []);
  eq(lintNote({ subject: "", body: "" }, data).includes("empty"), true);
  is(lintNote({ ...goodNote, body: goodNote.body.replace("audit", "audit, which is free") }, data).includes("banned_word"), true);
  is(lintNote({ ...goodNote, body: goodNote.body.replace("audit", "dealership") }, data).length, 0); // whole words only
});

Deno.test("fallbackNote: uses the first sentence of headline_leak, passes its own lint", () => {
  is(firstSentence("You have no next step. Viewers leave."), "You have no next step.");
  const n = fallbackNote("Sam", "Sam Talks", "Your viewers have nowhere to go after a video. That costs leads.");
  is(n.body, "Hey Sam, {FOUNDER} here from BEJÚ. I just read your audit for Sam Talks. Your viewers have nowhere to go after a video. If it helps, I'd be glad to show you what we'd fix first. Here's my calendar: {BOOKING_LINK}");
  eq(lintNote(n), []);
  // banned word, too long or missing headline → neutral line
  const neutral = "One part of it stood out to me.";
  is(fallbackNote("Sam", "Sam Talks", "Your offer never reaches viewers.").body.includes(neutral), true);
  is(fallbackNote("Sam", "Sam Talks", "word ".repeat(40)).body.includes(neutral), true);
  is(fallbackNote("Sam", "", null).body.includes("your audit for your channel. " + neutral), true);
  eq(lintNote(fallbackNote("Sam", "", null)), []);
});

Deno.test("hotSlackText: format, email not linked, Slack escaping", () => {
  const t = hotSlackText({ first: "Sam", channel: "Q&A <Live>", price: "$2,000–$5,000", range: "$27,000–$147,500", reportUrl: "https://x/audit/?r=1", email: "sam@x.com", note: { subject: "Hi", body: "Line one\nLine two" } });
  const l = t.split("\n");
  is(l[0], "[AUDIT] HOT lead: Sam · Q&amp;A &lt;Live&gt; · $2,000–$5,000 · $27,000–$147,500/mo");
  is(l[1], "https://x/audit/?r=1"); is(l[2], "Email: `sam@x.com`");
  is(l[3], "Draft note (founder sends from own inbox):");
  eq(l.slice(4), ["> Subject: Hi", ">", "> Line one", "> Line two"]);
  is(/mailto|<[^>]*@/.test(t), false);
});

Deno.test("v5: multi-select sells, optional revenue/editor, revenue tier", () => {
  const a = clean({ ...base, sells: ["course", "coaching", "bogus"], revenue: "10-50k", editor: "self" });
  is(a.sells, "course"); is(a.sells_all, "course,coaching"); is(a.revenue, "10-50k"); is(a.editor, "self");
  is(clean(base).revenue, undefined); // older clients: still valid
  throws(() => clean({ ...base, revenue: "lots" }));
  throws(() => clean({ ...base, sells: [] }));
  is(cleanLoose({ ...base, sells: "product,membership", revenue: "na" }).sells_all, "product,membership");
  const s = { price: "under500", monthlyViews: 500, shortsPerMonth: 0, leads: "0-5", destination: "nowhere", hasChannel: true };
  is(score({ ...s, revenue: "50k+" }).tier, "hot");
  is(score({ ...s, revenue: "na" }).tier, "cold");
  is(score(s).tier, "cold");
});

Deno.test("moneyShort: email-friendly totals", async () => {
  const { moneyShort } = await import("./math.ts");
  is(moneyShort(4200), "$4,200");
  is(moneyShort(42500), "$42.5k");
  is(moneyShort(42000), "$42k");
  is(moneyShort(420000), "$420k");
  is(moneyShort(2298500), "$2.3M");
  is(moneyShort(999999), "$1M");
});
