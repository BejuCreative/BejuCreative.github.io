import { assertEquals as eq } from "jsr:@std/assert@1";
import { verifyQuote, norm, forModel, type Transcript } from "./captions.ts";
import { preview, scrub } from "./gate.ts";
import { lint, allowedNumbers } from "./lint.ts";

const tr: Transcript = { id: "x", kind: "auto", segs: [
  { t: 0, text: "[Music] hey guys welcome back" }, { t: 4, text: "so the biggest mistake new copywriters make" },
  { t: 9, text: "is they write for themselves not the reader" }, { t: 75, text: "and that's why nobody buys" } ] };

Deno.test("v6 quote gate: verbatim across segments passes with the right second", () => {
  eq(verifyQuote(tr, "The biggest mistake new copywriters make is they write for themselves."), 4);
  eq(verifyQuote(tr, "they write for themselves, not the reader. And that's why"), 9);
});
Deno.test("v6 quote gate: changed, joined or short quotes fail", () => {
  eq(verifyQuote(tr, "The biggest mistake new writers make is they write for themselves."), null);
  eq(verifyQuote(tr, "welcome back so the biggest mistake nobody buys"), null);
  eq(verifyQuote(tr, "nobody buys"), null);
  eq(verifyQuote(undefined, "the biggest mistake new copywriters make is"), null);
  eq(verifyQuote(tr, "mistake new copywriters make is they wri"), null); // partial word
});
Deno.test("v6 captions: norm + model text markers", () => {
  eq(norm("It’s  THE [Music] best—ever!"), "it's the best ever");
  eq(forModel(tr).startsWith("[0:00]"), true);
  eq(forModel(tr).includes("[1:15]"), true);
});

const full = { id: "i", created: "c", version: 2, no_price: false, cta: "sample", channel: { name: "A" },
  headline_leak: "You could add $24,500 a month.", bridge: "From $4,000 to $24,500 a month.",
  math: { low: { money: 2800, missed_leads: 10 }, high: { money: 14000, missed_leads: 40 } },
  reach: { low: { money: 1200, possible_leads: 5 }, high: { money: 10500, possible_leads: 60 } },
  total: { low: 4000, high: 24500 },
  leaks: [{ title: "t", evidence: "about 24.5k a month", what_good_looks_like: "w" }, { title: "t2", evidence: "you post 4 videos", what_good_looks_like: "w" }],
  shorts: [{ video_id: "v1", quote: "secret line", hook: "h", title: "t", moment: "m", from_video: "f" }] };

Deno.test("v6 gate: preview carries the low end only, never the high end", () => {
  const p: any = preview(full);
  const s = JSON.stringify(p);
  for (const hi of ["24,500", "24500", "24.5k", "14000", "14,000", "10500", "secret line"]) eq(s.includes(hi), false, hi);
  eq(p.top, { kind: "usd", low: 4000 });
  eq(p.bridge, undefined); eq(p.math, undefined); eq(p.total, undefined);
  eq(p.leaks[1].evidence, "you post 4 videos");
  eq(p.shorts, [{ video_id: "v1" }]);
});
Deno.test("v6 gate: scrub leaves other numbers alone", () => {
  eq(scrub("2 of 10 videos and $4,000", [24500]), "2 of 10 videos and $4,000");
});

Deno.test("v6 lint: catches slop, dashes, invented numbers, long sentences, same openings, bad titles", () => {
  const allowed = allowedNumbers({ a: "2 of 10", b: "4,000" });
  const out = { headline_leak: "Unlock growth — fast.", bridge: "You lose 4,000 and 37 more.",
    leaks: [{ title: "A", evidence: "You posted 2 videos.", what_good_looks_like: "Top creators get calls." },
            { title: "B", evidence: "You posted no links in any of the long videos you have shared on your channel recently at all this past season.", what_good_looks_like: "Top creators get leads." },
            { title: "C", evidence: "Your offer is hidden.", what_good_looks_like: "Buyers know it." }],
    shorts: [{ from_video: "Nope", moment: "m", hook: "h", title: "t" }] };
  const p = lint(out, allowed, new Set(["Real title"])).join("\n");
  for (const k of ["unlock", "dash", "number 37", "words; keep under 20", "both open with \"you posted\"", "both open with \"top\"", "exact title"]) eq(p.includes(k), true, k);
  eq(p.includes("number 4000"), false);
  eq(lint({ ...out, headline_leak: "You work with a freelancer.", bridge: "", leaks: [], shorts: [] }, allowed, new Set()).length, 0);
});

Deno.test("v6 lint: same pet adjective across leaks is flagged", () => {
  const out = { headline_leak: "", bridge: "", shorts: [],
    leaks: [{ title: "A", evidence: "One.", what_good_looks_like: "A steady flow." }, { title: "B", evidence: "Two.", what_good_looks_like: "Buyers see a steady rhythm." }, { title: "C", evidence: "Three.", what_good_looks_like: "Calls." }] };
  eq(lint(out, new Set(), new Set()).some((p) => p.includes('"steady"')), true);
});
