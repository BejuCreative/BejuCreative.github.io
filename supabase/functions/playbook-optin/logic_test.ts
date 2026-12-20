import { assertEquals } from "jsr:@std/assert@1";
import { clean, dedupeKey, originOk } from "./logic.ts";

const good = { first_name: "Test", email: "Bejusipe+PlaybookTest@gmail.com ", consent: true, consent_text: "One email with the PDF.", fill_ms: 8000 };

Deno.test("valid body is cleaned", () => {
  const r = clean(good);
  assertEquals(r.ok, true);
  if (r.ok) { assertEquals(r.email, "bejusipe+playbooktest@gmail.com"); assertEquals(r.first, "Test"); assertEquals(r.consent, true); }
});
Deno.test("honeypot = bot", () => assertEquals(clean({ ...good, website: "x.com" }), { ok: false, reason: "bot" }));
Deno.test("too fast = bot", () => assertEquals(clean({ ...good, fill_ms: 900 }), { ok: false, reason: "bot" }));
Deno.test("missing timing = bot", () => assertEquals(clean({ ...good, fill_ms: undefined }), { ok: false, reason: "bot" }));
Deno.test("bad email", () => assertEquals(clean({ ...good, email: "nope@x" }).ok, false));
Deno.test("no name", () => assertEquals(clean({ ...good, first_name: "  " }).ok, false));
Deno.test("long email rejected", () => assertEquals(clean({ ...good, email: "a".repeat(195) + "@x.com" }).ok, false));
Deno.test("name stripped of markup", () => { const r = clean({ ...good, first_name: "<b>Ann</b>" }); if (r.ok) assertEquals(r.first, "bAnn/b"); });
Deno.test("attribution is token-only", () => {
  const r = clean({ ...good, src: "IG<script>", utm_source: "insta gram" });
  if (r.ok) { assertEquals(r.attr.src, "igscript"); assertEquals(r.attr.utm_source, "instagram"); }
});
Deno.test("origins", () => {
  assertEquals(originOk("https://bejucreative.digital"), true);
  assertEquals(originOk("https://www.bejucreative.digital"), true);
  assertEquals(originOk("http://localhost:8765"), true);
  assertEquals(originOk("https://evil.digital"), false);
  assertEquals(originOk("https://bejucreative.digital.evil.com"), false);
  assertEquals(originOk(null), false);
});
Deno.test("dedupe key", () => assertEquals(dedupeKey("a@b.co"), "playbook:a@b.co"));
