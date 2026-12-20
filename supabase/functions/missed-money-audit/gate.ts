// v6 (Benas 12-20): before the email unlock the visitor gets only the LOW end of the range.
// The high end (and anything that could carry it: bridge, math, reach, Short ideas, quotes) is sent only after the
// email (lead action) or on a share link whose run already has a lead.

// Every "high end" figure in a report (money and lead counts).
export function highs(r: any): number[] {
  const out = [r?.total?.high, r?.math?.high?.money, r?.reach?.high?.money,
    r?.math?.high?.missed_leads, r?.reach?.high?.possible_leads,
    Math.round((r?.math?.high?.missed_leads ?? 0) + (r?.reach?.high?.possible_leads ?? 0))];
  return out.map(Number).filter((n) => Number.isFinite(n) && n >= 10);
}

// Replace any number in the text that is (within 3%) one of the high figures. "$24,500", "24.5k", "24500" all count.
export function scrub(text: string, hs: number[]) {
  return String(text ?? "").replace(/\$?\d[\d,]*(?:\.\d+)?\s?[kK]?\b/g, (s) => {
    const k = /k$/i.test(s.trim());
    const v = Number(s.replace(/[$,\skK]/g, "")) * (k ? 1000 : 1);
    return hs.some((h) => Math.abs(v - h) <= h * 0.03) ? "████" : s;
  });
}

// The headline number before unlock: low end only, plus its kind (dollars, leads, or no number).
export function top(r: any) {
  const v2 = r?.version === 2 && r?.reach && r?.total;
  const m = r?.math ?? {};
  if (!r?.no_price) {
    const hi = v2 ? r.total.high : m.high?.money;
    if (hi > 0) return { kind: "usd", low: v2 ? r.total.low : m.low.money };
  }
  const x = v2 ? r.reach : null;
  const hi = Math.round((m.high?.missed_leads ?? 0) + (x ? x.high.possible_leads : 0));
  if (hi > 0) return { kind: "leads", low: Math.round((m.low?.missed_leads ?? 0) + (x ? x.low.possible_leads : 0)) };
  return { kind: "none", low: 0 };
}

// What the gate screen needs, nothing more.
export function preview(r: any) {
  const hs = highs(r);
  return {
    id: r.id, created: r.created, version: r.version, no_price: r.no_price, cta: r.cta, locked: true,
    channel: r.channel, top: top(r),
    headline_leak: scrub(r.headline_leak, hs),
    leaks: (r.leaks ?? []).slice(0, 3).map((l: any) => ({ title: scrub(l.title, hs), evidence: scrub(l.evidence, hs) })),
    shorts: (r.shorts ?? []).slice(0, 5).map((s: any) => ({ video_id: s.video_id ?? null })),
  };
}
