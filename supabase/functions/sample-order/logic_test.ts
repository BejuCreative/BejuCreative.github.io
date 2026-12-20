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
