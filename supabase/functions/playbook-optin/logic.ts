// Pure helpers for playbook-optin (tested in logic_test.ts). No I/O here.
export const EMAIL_RE = /^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]{2,}$/;
export const ORIGINS = ["https://bejucreative.digital", "https://www.bejucreative.digital"];
export const MIN_FILL_MS = 2500; // a human needs longer than this to read the gate and type two fields

export function originOk(origin: string | null): boolean {
  if (!origin) return false;
  return ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin);
}

const plain = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>"`]/g, "").trim().slice(0, n);
const token = (v: unknown, n: number) => String(v ?? "").replace(/[^\w.:\/+-]/g, "").slice(0, n);

export type Clean = {
  ok: true; first: string; email: string; consent: boolean; consentText: string; test: boolean;
  attr: Record<string, string>;
} | { ok: false; reason: "bad_contact" | "bot" };

// Validate one opt-in body. Bots (honeypot filled, or the form sent faster than a person can) get reason "bot":
// the caller answers them with a normal-looking success and stores nothing.
export function clean(b: Record<string, unknown>): Clean {
  if (plain(b.website, 200)) return { ok: false, reason: "bot" };
  const ms = Number(b.fill_ms);
  if (!Number.isFinite(ms) || ms < MIN_FILL_MS) return { ok: false, reason: "bot" };
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 201);
  const first = plain(b.first_name, 60);
  if (email.length > 200 || !EMAIL_RE.test(email) || !first) return { ok: false, reason: "bad_contact" };
  const attr: Record<string, string> = {};
  for (const k of ["src", "kw", "vid", "cid", "utm_source", "utm_medium", "utm_campaign", "ref", "sid"]) {
    const v = token(b[k], k === "ref" ? 200 : 100);
    if (v) attr[k] = k === "src" || k === "kw" ? v.toLowerCase() : v;
  }
  return { ok: true, first, email, consent: b.consent === true, consentText: plain(b.consent_text, 300), test: b.test === true, attr };
}

// One row per email, ever: a repeat opt-in never re-tags in GHL and never double counts.
export const dedupeKey = (email: string) => `playbook:${email}`;
