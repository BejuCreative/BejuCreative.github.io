// deno test supabase/functions/missed-money-audit/math_test.ts  (pure math: no Claude, no YouTube, no network)
import { deepStrictEqual as eq, strictEqual as is, throws } from "node:assert";
import { clean, cleanLoose, money, reach, round, safeEqual, score, total, weekly } from "./math.ts";

const base = { sells: "coaching", price: "2k-5k", posting: "weekly+", leads: "0-5", destination: "website", typical_views: "" };

Deno.test("round() buckets", () => {
  is(round(0), 0); is(round(-5), 0); is(round(NaN), 0);
  is(round(10), 50); is(round(260), 250); is(round(4321), 4300); is(round(24480), 24500); is(round(102816), 103000);
});

Deno.test("v1 money: worked example (20k median × 4/mo, $2k–5k, website)", () => {
  const m = money(80000, base);
  is(m.monthly_views, 80000); is(m.price_mid, 3000); is(m.leak_factor, 0.85);
  eq(m.low, { possible_leads: 480, missed_leads: 408, calls: 32.6, clients: 8.16, money: 24500 });
  is(m.high.money, 103000);
});

Deno.test("reach: assumption path (2 Shorts in 90 days)", () => {
  const r = reach({ shortsLast90d: 2, ownShortsMedian: null, longViewsPerVideo: 20000 }, base);
  is(r.shorts_per_month_now, 0.7); is(r.extra_shorts_per_month, 29.3); is(r.plan_per_month, 30);
  eq(r.views_per_short, { low: 2000, high: 6000, source: "assumption" });
  eq(r.extra_monthly_views, { low: 58600, high: 175800 });
  is(r.low.money, 21000); is(r.high.money, 266000);
  eq(total(money(80000, base), r), { low: 45500, high: 369000 });
});

Deno.test("reach: own Shorts median wins, floor 200 on assumption", () => {
  const own = reach({ shortsLast90d: 30, ownShortsMedian: 1200, longViewsPerVideo: 20000 }, base);
  eq(own.views_per_short, { low: 1200, high: 1200, source: "your_shorts" });
  is(own.extra_shorts_per_month, 20);
  const tiny = reach({ shortsLast90d: 0, ownShortsMedian: null, longViewsPerVideo: 300 }, base);
  eq(tiny.views_per_short, { low: 200, high: 200, source: "assumption" });
});

Deno.test("reach: already at or above plan → no extra; no channel → shorts unknown", () => {
  const full = reach({ shortsLast90d: 120, ownShortsMedian: 900, longViewsPerVideo: 5000 }, base);
  is(full.extra_shorts_per_month, 0); is(full.low.money, 0); is(full.high.money, 0);
  const none = reach({ shortsLast90d: null, ownShortsMedian: null, longViewsPerVideo: 4000 }, base);
  is(none.shorts_known, false); is(none.shorts_last_90d, null); is(none.extra_shorts_per_month, 30);
  eq(none.views_per_short, { low: 400, high: 1200, source: "assumption" });
});

Deno.test("price none: money 0 but views still shown", () => {
  const a = { ...base, price: "none" };
  const r = reach({ shortsLast90d: 3, ownShortsMedian: null, longViewsPerVideo: 10000 }, a);
  is(r.low.money, 0); is(r.high.money, 0); eq(r.extra_monthly_views, { low: 29000, high: 87000 });
  eq(total(money(40000, a), r), { low: 0, high: 0 });
});

Deno.test("weekly scaling", () => {
  eq(weekly({ low: 45500, high: 369000 }), { low: 10500, high: 85000 });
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
