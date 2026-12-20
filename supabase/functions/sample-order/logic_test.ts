import { assertEquals } from "jsr:@std/assert@1";
import { grade, owner, parse, samplesRow, tags, vilnius } from "./logic.ts";

const base = { email: "A@B.co", name: "Ann", mode: "inbound", revenue_key: "2-10k", sells_keys: "coaching,course", subscribers: "12000" };

Deno.test("parse lowercases email, rejects bad email", () => {
  assertEquals(parse(base)!.email, "a@b.co");
  assertEquals(parse({ ...base, email: "nope" }), null);
});
Deno.test("auto-accept: sells + 5k subs", () => assertEquals(grade(parse(base)!), { tier: "warm", review: false }));
Deno.test("review: under 5k subs", () => assertEquals(grade(parse({ ...base, subscribers: "4999" })!).review, true));
Deno.test("review: sells nothing", () => assertEquals(grade(parse({ ...base, sells_keys: "nothing" })!).review, true));
Deno.test("review: no channel data", () => assertEquals(grade(parse({ ...base, subscribers: "" })!).review, true));
Deno.test("cold never flagged", () => assertEquals(grade(parse({ ...base, mode: "cold", sells_keys: "", subscribers: "" })!), { tier: "cold", review: false }));
Deno.test("hot = $10k+", () => {
  assertEquals(grade(parse({ ...base, revenue_key: "10-50k" })!).tier, "hot");
  assertEquals(grade(parse({ ...base, revenue_key: "50k+" })!).tier, "hot");
  assertEquals(grade(parse({ ...base, revenue_key: "na" })!).tier, "warm");
});
Deno.test("owner from ledger", () => { assertEquals(owner("simas"), "Simas"); assertEquals(owner(null), "Benas"); assertEquals(owner("benas"), "Benas"); });
Deno.test("tags", () => {
  const o = parse({ ...base, mode: "audit", revenue_key: "50k+", subscribers: "10" })!;
  assertEquals(tags(o, grade(o)), ["sample_inbound", "sample_from_audit", "hot", "founder_review"]);
});
Deno.test("vilnius time + row status", () => {
  assertEquals(vilnius(new Date("2026-12-20T20:05:00Z")), "2026-12-20 22:05");
  const o = parse({ ...base, subscribers: "100" })!, g = grade(o);
  const r = samplesRow(o, g, "Benas", new Date("2026-12-20T20:05:00Z"));
  assertEquals([r.Status, r["Due at"], r.Owner], ["QUALIFY", "2026-12-21 22:05", "Benas"]);
});
import { botReason, esc, slackText } from "./logic.ts";
Deno.test("bots: honeypot and too fast; no ms passes", () => {
  assertEquals(botReason({ website: "x" }), "honeypot");
  assertEquals(botReason({ ms: 1200 }), "too_fast");
  assertEquals(botReason({ ms: 45000 }), "");
  assertEquals(botReason({}), "");
});
Deno.test("links: only http(s) kept", () => {
  assertEquals(parse({ ...base, channel_url: "javascript:alert(1)" })!.channel_url, "");
  assertEquals(parse({ ...base, channel_url: "https://youtube.com/@a" })!.channel_url, "https://youtube.com/@a");
});
Deno.test("email: rejects junk and long", () => {
  assertEquals(parse({ ...base, email: "a@b" }), null);
  assertEquals(parse({ ...base, email: "x".repeat(170) + "@b.co" }), null);
  assertEquals(parse({ ...base, email: "<a>@b.co" }), null);
});
Deno.test("slack text can't ping or link", () => {
  const o = parse({ ...base, name: "<!channel> hi", revenue_key: "50k+" })!;
  const t = slackText(o, grade(o), "Benas");
  assertEquals(t.includes("<!channel>"), false);
  assertEquals(esc("a<b>&"), "a&lt;b&gt;&amp;");
});
