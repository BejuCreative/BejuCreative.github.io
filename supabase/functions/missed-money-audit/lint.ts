// v6 (Benas 12-20 "no AI slop, data must check out"): checks on the model's text before anyone sees it.
// lint() returns a list of problems; the caller asks the model once to fix them, then hard-cleans what is left.

export const BANNED = ["in today's world", "unlock", "game-changer", "game changer", "leverage", "elevate", "seamless", "delve",
  "landscape", "empower", "supercharge", "harness", "robust", "journey", "unleash", "skyrocket", "crucial", "it's not just",
  "not just about", "the power of", "take it to the next level", "every single", "in the world of", "watched", "listened", "we noticed", "free", "clip", "viral", "guarantee"];

export const sentences = (t: string) => String(t ?? "").split(/(?<=[.?!])\s+/).map((s) => s.trim()).filter(Boolean);
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const nums = (t: string) => (String(t ?? "").match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.0+$/, ""));

// Every number the model may use = a number that appears in the data it was given (plus 30 Shorts a month, 90 days).
export function allowedNumbers(data: unknown) {
  const s = new Set(nums(JSON.stringify(data)));
  for (const n of ["30", "90"]) s.add(n);
  return s;
}

export function lint(out: any, allowed: Set<string>, titles: Set<string>) {
  const p: string[] = [];
  const texts: [string, string][] = [["headline_leak", out.headline_leak], ["bridge", out.bridge]];
  (out.leaks ?? []).forEach((l: any, i: number) => { texts.push([`leak ${i + 1} title`, l.title], [`leak ${i + 1} evidence`, l.evidence], [`leak ${i + 1} what_good_looks_like`, l.what_good_looks_like]); });
  (out.shorts ?? []).forEach((s: any, i: number) => { texts.push([`short ${i + 1} moment`, s.moment], [`short ${i + 1} hook`, s.hook], [`short ${i + 1} title`, s.title]); });
  for (const [k, t] of texts) {
    const low = String(t ?? "").toLowerCase();
    for (const b of BANNED) if (new RegExp(`\\b${b.replace(/[-']/g, ".")}s?\\b`).test(low)) p.push(`${k}: uses the banned word "${b}"`);
    if (/[—–]/.test(String(t ?? ""))) p.push(`${k}: uses a dash; write two sentences instead`);
    if (/\w+, [\w' ]+, and [\w' ]+/i.test(String(t ?? ""))) p.push(`${k}: a list of three ("x, y, and z"); name one or two things`);
    for (const s of sentences(t)) if (words(s) >= 20) p.push(`${k}: sentence has ${words(s)} words; keep under 20`);
    if (!k.includes("short")) for (const n of nums(t)) if (!allowed.has(n)) p.push(`${k}: the number ${n} is not in the data; use only numbers from the data`);
  }
  // no repeated sentence shapes: two leaks must not open the same way
  const open = (t: string, n: number) => String(t ?? "").toLowerCase().split(/\s+/).slice(0, n).join(" ");
  const L = out.leaks ?? [];
  for (const [f, n] of [["evidence", 2], ["what_good_looks_like", 1]] as const) {
    const seen = new Map<string, number>();
    L.forEach((l: any, i: number) => { const o = open(l[f], n); if (seen.has(o)) p.push(`leak ${seen.get(o)! + 1} and leak ${i + 1} ${f} both open with "${o}"; vary them`); else seen.set(o, i); });
  }
  // the same pet adjective in two "what good looks like" lines reads like a template
  for (const w of ["steady", "consistent", "strong", "powerful", "reliable", "predictable", "seamless", "effortless"]) {
    const hit = L.map((l: any, i: number) => new RegExp(`\\b${w}`, "i").test(l.what_good_looks_like ?? "") ? i + 1 : 0).filter(Boolean);
    if (hit.length >= 2) p.push(`leaks ${hit.join(" and ")} what_good_looks_like both use "${w}"; use different words`);
  }
  (out.shorts ?? []).forEach((s: any, i: number) => { if (!titles.has(s.from_video)) p.push(`short ${i + 1}: from_video is not an exact title from recent_videos`); });
  return p;
}
