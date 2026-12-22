/* BEJÚ founder CRM: "Where the money comes from" (?p=moneyfrom) and the path block on every client and payment.
   SIMAS 12-22 (via the Hub): "we get a payment, you know exactly which campaign, which A/B testing, which funnel, where did you watch,
   which video, how did you sign up". Reads the view public.payer_path (one row per paying client; every step is proven, likely or
   unknown, with its proof), campaign_live (leads emailed), cold_test_arms (leads per test group) and payments. READ-ONLY.
   Live: a realtime channel on payments, plus a read every minute while the page is open.
   A path block is <details class="mfp" data-mfp="<client id>">: it loads when it opens. Loads before side.js. CSP: no inline styles. */
(() => {
"use strict";
const TZ = (window.BEJU_CRM || {}).timezone || "Europe/Vilnius";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = new Intl.NumberFormat("en-US"), usd = v => (v < 0 ? "-$" : "$") + new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.abs(+v || 0));
const day = (iso, y) => iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", ...(y ? { year: "numeric" } : {}) }) : "";
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const LABEL = { source: "Source", campaign: "Campaign", lead_list: "Lead list", arm: "A/B arm", email: "First email", page: "Page", video: "Video", signup: "Signed up", free_short: "Free Short", price: "First price in writing", call: "Call" };
const ST = { proven: ["ok", "Proven"], likely: ["watch", "Likely"], unknown: ["none", "Unknown"] };
const st = s => ST[s] ? s : "unknown";

/* test groups: table experiment_assignments (scripts/test_groups.py). [test, { group: what the lead saw }]; an unknown code shows as it is */
const TEST = {
  COLD_SUBJECT_1003: ["Subject test, October", { A: "“2x your views or you don't pay”", B: "“Question for {name}”", C: "“{name}?”" }],
  COLD_PACKAGE_1031: ["Subject and text test, 1 November", { A: "version A", B: "version B" }],
  COLD_LEADTYPE_1105: ["Lead type test, 5 November", { T1: "T1", T2: "T2", CTRL: "control" }],
  COLD_MICRO1_1118: ["Short email test, 18 November", { MICRO1: "short email", CHAMP: "old winner" }],
  COLD_SUBJECT_1119: ["Subject test, 19 November", { name: "their name", topic: "the topic", ts: "a timestamp", es_name: "their name (Spanish)", es_ts: "a timestamp (Spanish)" }],
  COLD_SUBJECT_1128: ["Subject test, 28 November", { q: "“question about {topic}”", topic: "the topic", ts: "a timestamp" }],
  COLD_TEXT_1119: ["Email text test, 19 November", { A: "text A", B: "text B" }],
  COLD_TEXT_V5EDU: ["Email text test, v5 Edu", { A: "text A", B: "text B" }],
  COLD_TEXT_V5COACH: ["Email text test, v5 Coaches", { A: "text A", CUR: "question first" }] };
const armLabel = code => { const [t, ...a] = String(code).split(" "), g = TEST[t], n = /^COLD_(IDEAS|FIRSTLINE)_1228_R(\d+)$/.exec(t); if (n) return `${n[1] === "IDEAS" ? "Ideas test" : "First line test"}, round ${n[2]}: version ${a.join(" ")}`; return g ? `${g[0]}: ${g[1][a.join(" ")] || a.join(" ")}` : String(code); };
const val = s => s.step === "arm" && s.status !== "unknown" ? s.value.split(" · ").map(armLabel).join(" · ") : s.value;

/* ---------- the path ---------- */
let P = null, PAT = 0;   // one read for 5 minutes; a failed read is not kept
const paths = () => { if (!P || Date.now() - PAT > 3e5) { PAT = Date.now(); P = window.BEJU_CRM_API.all("payer_path", "*").then(r => new Map(r.map(x => [x.client_id, x]))); P.catch(() => { P = null; }); } return P; };
/* LIVE: its own realtime channel on payments. A payment drops the saved paths, so an open page and every path block read again */
let CH = null, CHT = null;
function live(onPay) {
  if (CH) return;
  try { const ch = CH = window.BEJU_CRM_API.sb().channel("mf-live-payments");
    ch.on("postgres_changes", { event: "*", schema: "public", table: "payments" }, () => { clearTimeout(CHT); CHT = setTimeout(() => { P = null; onPay(); }, 1200); });
    ch.on("system", {}, m => { if (m && m.extension === "postgres_changes" && m.status === "error" && CH === ch) { try { window.BEJU_CRM_API.sb().removeChannel(ch); } catch {} CH = null; } });
    ch.subscribe(); } catch { CH = null; }
}
const chip = (s, label) => `<li class="mfp-s is-${st(s.status)}"><small>${esc(label)}${s.at ? ` · ${esc(day(s.at))}` : ""}</small><b>${esc(cut(val(s), 44))}</b></li>`;
function pathHtml(r, pay) {
  const last = pay ? { value: `${usd(pay.usd)}`, at: pay.at, status: "proven" } : { value: `${usd(r.first_amount)}`, at: r.first_paid_at, status: "proven" };
  const rep = pay && new Date(pay.at) > new Date(r.first_paid_at);
  const lab = rep ? "Repeat payment" : "First payment";
  return `${r.client_id !== r.person_id ? `<p class="mfp-n">Same person as ${esc(r.person_name)}, so this is their path.</p>` : ""}<ol class="mfp-line" aria-label="Path to the payment">${r.steps.map(s => chip(s, LABEL[s.step] || s.step)).join("")}${chip(last, lab)}</ol>
    ${rep ? `<p class="mfp-n">A repeat payment counts for the source that brought the first one (${esc(day(r.first_paid_at, true))}).</p>` : ""}
    <ul class="mfp-pf">${r.steps.map(s => `<li><span class="mfp-t">${esc(LABEL[s.step] || s.step)}</span><span><b>${esc(val(s))}</b><small>${esc(s.proof)}</small></span><span class="mfp-e"><i class="mfp-st is-${st(s.status)}">${ST[st(s.status)][1]}</i><small>${s.at ? esc(day(s.at, true)) : ""}</small></span></li>`).join("")}</ul>`;
}
/* the block other pages place: BEJU_PATH.block(clientId, payment or null, open) */
const block = (cid, p, open) => cid ? `<details class="mfp" data-mfp="${esc(cid)}"${p ? ` data-at="${esc(p.paid_at)}" data-usd="${esc(p.amount)}"` : ""}${open ? " open" : ""}><summary>${p ? "How this payment came" : "How this client came to us"}</summary><div class="mfp-b"><p class="mfp-n">Reading…</p></div></details>` : "";
document.addEventListener("toggle", ev => {
  const d = ev.target; if (!d || !d.matches || !d.matches("details.mfp[data-mfp]") || !d.open || d.dataset.done) return;
  const b = d.querySelector(".mfp-b"); d.dataset.done = "1";
  paths().then(m => { const r = m.get(d.dataset.mfp); b.innerHTML = r ? pathHtml(r, d.dataset.at ? { at: d.dataset.at, usd: d.dataset.usd } : null) : `<p class="mfp-n">No payment from this client yet, so there is no path.</p>`; })
    .catch(() => { delete d.dataset.done; b.innerHTML = `<p class="mfp-n">Couldn't read the path. Close and open it to try again.</p>`; });
}, true);
window.BEJU_PATH = { block };

/* ---------- the screen ---------- */
const people = rows => rows.filter(r => r.client_id === r.person_id);   // two client rows of one person count once
/* group the payers by a step; keys(r) gives [key, label, status] rows, leads(key) the leads emailed or null */
function group(rows, keys, leads) {
  const m = new Map();
  rows.forEach(r => keys(r).forEach(([k, label, status]) => { const g = m.get(k) || { k, label, status, n: 0, first: 0, rep: 0 }; g.n++; g.first += +r.first_amount || 0; g.rep += +r.repeat_total || 0; m.set(k, g); }));
  return [...m.values()].map(g => { const l = leads ? leads(g.k) : null, tot = g.first + g.rep; return { ...g, tot, leads: l, per: l >= 100 ? 1000 * tot / l : null }; })
    .sort((a, b) => (a.status === "unknown") - (b.status === "unknown") || b.tot - a.tot);
}
const byStep = step => r => [[r.vals[step] + "|" + r.stats[step], r.vals[step], r.stats[step]]];
function tables(d) {
  const R = people(d.paths), camp = new Map(d.camps.map(c => [c.campaign_id, c])), all = d.camps.reduce((a, c) => a + (+c.new_contacted || 0), 0);
  const campaign = group(R, r => [[r.campaign_id || "none", r.vals.campaign, r.stats.campaign]], k => camp.has(k) ? +camp.get(k).new_contacted || 0 : null);
  d.camps.filter(c => +c.new_contacted >= 100 && !campaign.some(g => g.k === c.campaign_id)).forEach(c => campaign.push({ k: c.campaign_id, label: c.name, status: "proven", n: 0, first: 0, rep: 0, tot: 0, leads: +c.new_contacted, per: 0 }));
  campaign.sort((a, b) => (a.status === "unknown") - (b.status === "unknown") || b.tot - a.tot || (b.leads || 0) - (a.leads || 0));
  const arms = new Map(d.arms.map(a => [`${a.experiment} ${a.arm}`, a]));
  const arm = group(R, r => r.stats.arm === "unknown" ? [["none", "Not in a test, or no proven date", "unknown"]] : r.vals.arm.split(" · ").map(a => [a, armLabel(a), r.stats.arm]), k => arms.has(k) ? +arms.get(k).emailed : null);
  const won = new Set(arm.map(g => g.k));   // every group of every test shows, so a losing group is not hidden
  arms.forEach((a, k) => { if (+a.emailed && !won.has(k)) arm.push({ k, label: armLabel(k), status: "proven", n: 0, first: 0, rep: 0, tot: 0, leads: +a.emailed, per: +a.emailed >= 100 ? 0 : null }); });
  arm.forEach(g => { const a = arms.get(g.k); if (a && a.complete === false) { g.least = true; g.per = null; } });   // part of the first emails is missing in our records
  const start = g => { const a = arms.get(g.k); return a ? Math.min(...d.arms.filter(x => x.experiment === a.experiment).map(x => +new Date(x.first_at))) : 0; };
  arm.sort((a, b) => (a.status === "unknown") - (b.status === "unknown") || start(b) - start(a) || (a.k < b.k ? -1 : 1));
  return { R, all, campaign,
    source: group(R, byStep("source"), k => /^Cold email\|/.test(k) ? all : null),
    arm,
    lead_list: group(R, byStep("lead_list")), video: group(R, byStep("video")), page: group(R, byStep("page")) };
}
const row = (g, L) => `<tr${g.status === "unknown" ? ' class="un"' : ""}><td>${esc(g.label)}${g.status === "likely" ? ' <i class="mfp-st is-likely">Likely</i>' : ""}</td><td>${nf.format(g.n)}</td><td>${usd(g.first)}</td><td>${usd(g.rep)}</td><td><b>${usd(g.tot)}</b></td>${L ? `<td>${g.leads == null ? "—" : (g.least ? "at least " : "") + nf.format(g.leads)}</td><td>${g.per == null ? "—" : usd(g.per)}</td>` : ""}</tr>`;
const bigTable = (what, list, note, L) => `<div class="mfm-tw"><table class="mfm-t"><thead><tr><th scope="col">${esc(what)}</th><th scope="col">Payers</th><th scope="col">First money</th><th scope="col">Repeat money</th><th scope="col">Total</th>${L ? `<th scope="col">Leads emailed</th><th scope="col">Per 1,000 leads</th>` : ""}</tr></thead><tbody>${list.map(g => row(g, L)).join("") || `<tr><td colspan="7">No money in this period.</td></tr>`}</tbody></table></div>${note ? `<p class="mfm-n">${esc(note)}</p>` : ""}`;

/* ---------- period, filter, live state ---------- */
const S = { range: "all", tab: "campaign", pick: null, q: "", w: 1040, hot: null, open: new Set() };
const RANGES = [["all", "All time"], ["90", "90 days"], ["30", "30 days"], ["month", "This month"]];
const vday = t => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
const inRange = (t, now = Date.now()) => S.range === "all" ? true : S.range === "month" ? vday(t).slice(0, 7) === vday(now).slice(0, 7) : now - new Date(t) <= +S.range * 864e5;
/* the paths with only the money of the chosen period; the first payment stays "first" in every period */
function scoped(d) {
  if (S.range === "all") return d.paths;
  const who = new Map(d.paths.map(r => [r.client_id, r.person_id])), first = new Map(people(d.paths).map(r => [r.person_id, +new Date(r.first_paid_at)])), sum = new Map(), used = new Set();
  [...d.pays].sort((a, b) => new Date(a.paid_at) - new Date(b.paid_at) || (a.id < b.id ? -1 : 1)).forEach(p => {
    const id = who.get(p.client_id); if (!id || p.refunded || p.voided_at) return;
    const isFirst = !used.has(id) && +new Date(p.paid_at) === first.get(id); if (isFirst) used.add(id);
    if (!inRange(p.paid_at)) return;
    const g = sum.get(id) || { f: 0, r: 0, n: 0 }; g.n++; g[isFirst ? "f" : "r"] += +p.amount || 0; sum.set(id, g); });
  return d.paths.filter(r => sum.has(r.person_id)).map(r => { const g = sum.get(r.person_id); return { ...r, first_amount: g.f, repeat_total: g.r, total: g.f + g.r, payments: g.n }; });
}
const srcOf = r => r.stats.source === "unknown" ? "Not known" : r.vals.source, campOf = r => r.stats.campaign === "unknown" ? "No campaign" : r.vals.campaign;
const TOP = 9, pct = x => x > 0 && x < .01 ? "<1%" : Math.round(100 * x) + "%";
const hits = r => !S.pick || (S.pick.col === "s" ? srcOf(r) === S.pick.name : S.pick.col === "c" ? campOf(r) === S.pick.name : S.pick.name === "rest" ? (S.pick.ids || []).includes(r.person_id) : r.person_id === S.pick.name);

/* ---------- the flow: source -> campaign -> client. Band width = money (true scale); a small node still gets room for its name ---------- */
function flow(R, W) {
  const small = W < 640, cols = small ? ["s", "c"] : ["s", "c", "p"], tot = R.reduce((a, r) => a + +r.total, 0);
  if (!tot) return `<p class="mfm-n">No money in this period.</p>`;
  const by = [...R].sort((a, b) => b.total - a.total), rest = by.length > TOP + 1 ? by.slice(TOP) : [], restIds = new Set(rest.map(r => r.person_id));
  const at = { s: r => [srcOf(r), srcOf(r)], c: r => [campOf(r), campOf(r)], p: r => restIds.has(r.person_id) ? ["rest", `${rest.length} smaller clients`] : [r.person_id, r.name] };
  const k = 300 / tot, nw = 10, pad = 8, slot = 34, N = {};
  cols.forEach(c => { const m = new Map(); by.forEach(r => { const [id, label] = at[c](r), g = m.get(id) || { id, label, col: c, v: 0, n: 0 }; g.v += +r.total; g.n++; m.set(id, g); });
    N[c] = [...m.values()].sort((a, b) => (a.id === "rest") - (b.id === "rest") || b.v - a.v); let y = 0; N[c].forEach(g => { const h = g.v * k; g.room = Math.max(slot, h); g.h = Math.max(2, h); g.y = y + (g.room - g.h) / 2; g.o = g.i = g.y; y += g.room + pad; }); N[c].H = y - pad; });
  const H = Math.max(...cols.map(c => N[c].H)), lw = small ? 118 : 190, X = small ? { s: 0, c: W - nw - lw } : { s: 0, c: (W - nw - lw) / 2, p: W - nw - lw };
  cols.forEach(c => { const dy = (H - N[c].H) / 2; N[c].forEach(g => { g.y += dy; g.o += dy; g.i += dy; }); });
  let bands = "";
  for (let i = 0; i < cols.length - 1; i++) { const [a, b] = [cols[i], cols[i + 1]], m = new Map();
    by.forEach(r => { const A = N[a].find(g => g.id === at[a](r)[0]), B = N[b].find(g => g.id === at[b](r)[0]), key = N[a].indexOf(A) * 1e3 + N[b].indexOf(B), l = m.get(key) || { key, A, B, v: 0, who: [] }; l.v += +r.total; l.who.push(r); m.set(key, l); });
    [...m.values()].sort((x, y) => x.key - y.key).forEach(l => { const w = Math.max(1, l.v * k), y0 = l.A.o + w / 2, y1 = l.B.i + w / 2; l.A.o += l.v * k; l.B.i += l.v * k;
      const x0 = X[a] + nw, x1 = X[b], xm = x0 + (x1 - x0) * .55, on = l.who.some(hits), hot = S.hot && l.who.some(r => r.person_id === S.hot);
      bands += `<path class="mff-b${l.A.id === "Not known" ? " un" : ""}${S.pick && !on ? " off" : ""}${hot ? " hot" : ""}" d="M${x0} ${y0.toFixed(1)}C${xm.toFixed(1)} ${y0.toFixed(1)} ${xm.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}" stroke-width="${w.toFixed(1)}"><title>${esc(l.A.label)} → ${esc(l.B.label)}: ${usd(l.v)}</title></path>`; }); }
  const max = small ? 16 : 27;
  const nodes = cols.map(c => N[c].map(g => { const on = !S.pick || by.some(r => at[c](r)[0] === g.id && hits(r)), sel = S.pick && S.pick.col === c && S.pick.name === g.id;
    return `<g class="mff-n${g.id === "Not known" ? " un" : ""}${on ? "" : " off"}${sel ? " sel" : ""}" role="button" tabindex="0" aria-pressed="${!!sel}" aria-label="${esc(g.label)}, ${usd(g.v)}, ${g.n} client${g.n === 1 ? "" : "s"}" data-mf-pick="${c}" data-name="${esc(g.id)}" data-label="${esc(g.label)}"${g.id === "rest" ? ` data-ids="${esc([...restIds].join(","))}"` : ""}>
      <rect class="hit" x="${X[c].toFixed(1)}" y="${(g.y + g.h / 2 - g.room / 2).toFixed(1)}" width="${nw + lw}" height="${g.room.toFixed(1)}"/><rect class="mff-bar" x="${X[c].toFixed(1)}" y="${g.y.toFixed(1)}" width="${nw}" height="${g.h.toFixed(1)}" rx="${Math.min(3, g.h / 2).toFixed(1)}"/>
      <text x="${(X[c] + nw + 8).toFixed(1)}" y="${(g.y + g.h / 2 - 3).toFixed(1)}">${esc(cut(g.label, max))}</text><text class="v" x="${(X[c] + nw + 8).toFixed(1)}" y="${(g.y + g.h / 2 + 12).toFixed(1)}">${usd(g.v)} · ${esc(pct(g.v / tot))}</text><title>${esc(g.label)}: ${usd(g.v)} from ${g.n} client${g.n === 1 ? "" : "s"}</title></g>`; }).join("")).join("");
  return `<div class="mff-h${small ? " two" : ""}"><span>Where they came from</span><span>Campaign</span>${small ? "" : "<span>Client</span>"}</div><svg class="mff" viewBox="0 0 ${W} ${H.toFixed(0)}" role="group" aria-label="Money from source to campaign${small ? "" : " to client"}">${bands}${nodes}</svg>`;
}

/* ---------- how much of the path we can prove ---------- */
const STEPS = ["source", "campaign", "arm", "email", "page", "video", "signup", "free_short", "price", "call"];
function known(R) {
  const n = R.length || 1;
  return `<ul class="mfk">${STEPS.map(k => { const c = { proven: 0, likely: 0, unknown: 0 }; R.forEach(r => { const x = r.steps.find(y => y.step === k); c[st(x && x.status)]++; }); let x = 0;
    const seg = ["proven", "likely", "unknown"].map(z => { const w = 200 * c[z] / n, o = w ? `<rect class="${z}" x="${x.toFixed(1)}" y="0" width="${Math.max(1, w - 2).toFixed(1)}" height="8" rx="2"/>` : ""; x += w; return o; }).join("");
    return `<li><span>${esc(LABEL[k])}</span><svg viewBox="0 0 200 8" preserveAspectRatio="none" aria-hidden="true">${seg}</svg><small>${c.proven} proven${c.likely ? ` · ${c.likely} likely` : ""}${c.unknown ? ` · ${c.unknown} not known` : ""}</small></li>`; }).join("")}</ul>`;
}

/* ---------- cold tests from 28 December: what people did within 21 days of our first email (view cold_test_results) ---------- */
function results(res) {
  const T = new Map(); (res || []).forEach(x => { if (!T.has(x.experiment)) T.set(x.experiment, []); T.get(x.experiment).push(x); });
  const sum = (l, k) => l.reduce((a, x) => a + (+x[k] || 0), 0), n = v => v == null ? "—" : nf.format(v);
  return [...T].filter(([, l]) => sum(l, "emailed")).sort((a, b) => b[0].localeCompare(a[0], "en", { numeric: true })).map(([exp, l]) => {
    const sent = sum(l, "emailed"), done = sum(l, "done"), un = sum(l, "unmarked"), full = l.map(x => x.full_at).filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0], title = armLabel(exp + " ").replace(/: version\s*$/, "");
    return `<h3 class="mfr-h">${esc(title)}</h3><p class="mfm-n">${done < sent ? `<b>Too early to pick a winner.</b> ${nf.format(done)} of ${nf.format(sent)} leads have had their full 21 days. Leads emailed so far finish on ${esc(day(full, true))}.` : `All ${nf.format(sent)} emailed leads have had their full 21 days.`}${un ? ` <b>${nf.format(un)} ${un === 1 ? "reply is" : "replies are"} not marked yet</b>, so the numbers can still go up.` : ""}</p>
      <div class="mfm-tw"><table class="mfm-t"><thead><tr>${["Version", "Emailed", "Wants it", "Answered our question", "Wants a Short", "Buying step", "Paid", "Not marked yet"].map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${l.sort((a, b) => (a.arm < b.arm ? -1 : 1)).map(x => `<tr><td>${esc(x.arm)}${x.name ? `: ${esc(x.name)}` : ""}</td><td>${n(x.emailed)}</td><td>${n(x.wants_it)}</td><td>${n(x.real_answer)}</td><td>${n(x.wants_short)}</td><td><b>${n(x.buying_step)}</b></td><td>${n(x.paid)}</td><td>${n(x.unmarked)}</td></tr>`).join("")}</tbody></table></div>`; }).join("");
}

/* ---------- the answer in words: counted from the same rows ---------- */
function answer(R) {
  const tot = R.reduce((a, r) => a + +r.total, 0); if (!tot) return "No money in this period.";
  const top = (L, f) => { const m = new Map(); L.forEach(r => { const g = m.get(f(r)) || { v: 0, n: 0 }; g.v += +r.total; g.n++; m.set(f(r), g); }); return [...m].sort((a, b) => b[1].v - a[1].v)[0]; };
  const best = (f, step) => { const k = R.filter(r => r.stats[step] !== "unknown"); return k.length ? top(k, f) : null; }, so = best(srcOf, "source"), ca = best(campOf, "campaign"), un = R.filter(r => r.stats.source === "unknown").reduce((a, r) => a + +r.total, 0), pc = v => pct(v / tot), many = n => `${n} client${n === 1 ? "" : "s"}`, big = [...R].sort((a, b) => b.total - a.total)[0];
  if (S.pick) return `<b>${esc(S.pick.label)}</b>: ${usd(tot)} from ${many(R.length)}.${R.length > 1 ? ` The biggest is <b>${esc(big.name)}</b> with ${usd(big.total)}.` : ""}`;
  return [so && `<b>${esc(so[0])}</b> brought ${esc(pc(so[1].v))} of the money (${usd(so[1].v)}, ${many(so[1].n)}).`, ca && `The top campaign is <b>${esc(ca[0])}</b> with ${usd(ca[1].v)} from ${many(ca[1].n)}.`,
    `The biggest client, <b>${esc(big.name)}</b>, is ${esc(pc(+big.total))} of ${S.range === "all" ? "all money" : "the money in this period"}.`, un && un / tot >= .1 && `For ${usd(un)} we do not know the source.`].filter(Boolean).join(" ");
}

const TABS = [["campaign", "Campaign", "", "Leads emailed = new leads each campaign has contacted so far. Campaigns with 100 or more leads and no payer show too. Under 100 leads there is no per-1,000 number. With 1 payer, that number says little."],
  ["arm", "A/B test", "A group counts only if it was set before the first email went out. Compare groups inside one test, never across tests. A client can be in two tests at once, so these rows do not add up to all money. With 1 to 5 payers, a difference can be luck. In the lead type test, the split rule is not checked. The SCREEN1 test is not here yet.", "“At least” = our records miss some first emails from 20 November to 6 December, so there is no per-1,000 number."], ["source", "Source", "", "Leads emailed = all new leads our campaigns have contacted so far."], ["lead_list", "Lead list", "Only leads with a list tag in Instantly can be split."], ["page", "Page", "Page tracking started on 20 December. Older rows come from form or email records."], ["video", "Video", "Video tracking started on 20 December. No payer since then has a recorded video yet, unless a row shows one."]];
let D0 = null;
function liveHtml(d) {
  const last = [...d.pays].filter(p => !p.refunded && !p.voided_at).sort((a, b) => new Date(b.paid_at) - new Date(a.paid_at))[0], lastR = last && d.paths.find(r => r.client_id === last.client_id);
  return `<p class="mfm-live${d.stale ? " off" : ""}"><i></i><b>${d.stale ? "Not live" : "Live"}</b> ${last ? `Last payment: ${usd(last.amount)}, ${esc(day(last.paid_at, true))}${lastR ? `, ${esc(lastR.name)}` : ""}` : ""}<small> · read at ${esc(new Date(d.at).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }))}</small></p>`;
}
const warnHtml = d => d.stale ? `<p class="mfm-warn" role="alert">Could not read new numbers just now. These are from ${esc(new Date(d.at).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }))}. Trying again every minute.</p>` : "";
const seg = (list, cur, attr, label) => `<div class="mfs" role="group" aria-label="${label}">${list.map(([k, l]) => `<button type="button" ${attr}="${k}" aria-pressed="${k === cur}">${esc(l)}</button>`).join("")}</div>`;
function view(d) {
  D0 = d;
  const paths = scoped(d), T = tables({ ...d, paths }), R = T.R, F = R.filter(hits), sum = (l, k) => l.reduce((a, r) => a + (+r[k] || 0), 0), first = sum(F, "first_amount"), rep = sum(F, "repeat_total"), prov = F.filter(r => r.stats.source === "proven"), all = S.range === "all";
  const kpi = (l, v, s) => `<div class="ds-card mfm-k"><span>${esc(l)}</span><b>${v}</b><small>${esc(s)}</small></div>`;
  const cur = TABS.find(t => t[0] === S.tab), TP = S.pick || !all ? tables({ ...d, paths: paths.filter(r => F.some(x => x.person_id === r.person_id)), camps: all && !S.pick ? d.camps : [], arms: all && !S.pick ? d.arms : [] }) : T;
  const q = S.q.trim().toLowerCase(), list = F.filter(r => !q || [r.name, r.vals.source, r.vals.campaign, r.vals.arm, r.vals.signup].some(x => String(x || "").toLowerCase().includes(q)));
  const when = r => all ? new Date(r.first_paid_at) : 0;
  return `<div class="mfm ds-page">
    <div class="mfm-top"><div data-mf-live>${liveHtml(d)}</div>${seg(RANGES, S.range, "data-mf-range", "Period")}</div>
    <div data-mf-warn>${warnHtml(d)}</div>
    <p class="mfm-ans">${answer(F)}</p>
    ${S.pick ? `<p class="mfm-pick">Showing only <b>${esc(S.pick.label)}</b> <button type="button" data-mf-clear>Show everything</button></p>` : ""}
    <div class="mfm-ks">${kpi("All money", usd(first + rep), `${F.length} paying client${F.length === 1 ? "" : "s"}`)}${kpi("First money", usd(first), "the first payment of each client")}${kpi("Repeat money", usd(rep), "every later payment")}${kpi("Source is proven", usd(sum(prov, "total")), `${prov.length} of ${F.length} clients`)}</div>
    <section class="ds-card"><header class="ds-card-h"><h2>Follow the money</h2></header><p class="mfm-n">A thicker band is more money. Tap a name to see only that money on the whole page.</p><div data-mf-flow>${flow(R, S.w)}</div></section>
    <section class="ds-card"><header class="ds-card-h"><h2>Compare</h2>${seg(TABS.map(t => [t[0], t[1]]), S.tab, "data-mf-tab", "Compare by")}</header>${bigTable(cur[1], TP[S.tab], [cur[2], cur[3] && (all && !S.pick ? cur[3] : "To see leads emailed, choose All time and no filter.")].filter(Boolean).join(" "), all && !S.pick && TP[S.tab].some(g => g.leads != null))}</section>
    ${all && !S.pick && (d.res === null || results(d.res)) ? `<section class="ds-card"><header class="ds-card-h"><h2>Email test results</h2></header>${d.res === null ? `<p class="mfm-n">Could not read the test results just now. The rest of the page is right.</p>` : `${results(d.res)}<p class="mfm-n">“Not marked yet” counts replies. Every other number counts people, once each. The columns overlap, so do not add them up. Wants it = a clear yes to what that version offered. Buying step = asked a price, said yes to a plan, booked a call or paid. For a few calls we do not know the booking day, so we use the day of the call. A dash means we do not count answers for that version. Compare versions inside one round only.</p>`}</section>` : ""}
    <section class="ds-card"><header class="ds-card-h"><h2>How much we can prove</h2></header><p class="mfm-n">Each bar is ${F.length} client${F.length === 1 ? "" : "s"}. Page and video tracking started on 20 December. Older clients have a page only if a form or an email shows it, and no video. “No call found” counts as not known.</p>${known(F)}</section>
    <section class="ds-card"><header class="ds-card-h"><h2>Every paying client</h2><span class="ds-count" data-mf-n>${list.length}</span><input class="mfm-q" type="search" data-mf-q placeholder="Find a client, campaign or test" aria-label="Find a client, campaign or test" value="${esc(S.q)}"></header><ul class="mfm-l">${list.sort((a, b) => when(b) - when(a) || b.total - a.total).map(r => `<li${S.hot === r.person_id ? ' class="hot"' : ""}><div class="mfm-w"><a href="?p=client&amp;c=${esc(r.client_id)}" data-hb-p="client" data-hb-x="c=${esc(r.client_id)}"><b>${esc(r.name)}</b></a><small>${esc(r.vals.source)}${r.stats.source === "likely" ? " (likely)" : ""}${r.stats.campaign !== "unknown" ? " · " + esc(r.vals.campaign) : ""}${R.filter(x => x.vals.source === `Referral from ${r.name}`).map(x => ` · brought ${esc(x.name)}, ${usd(x.total)}`).join("")}</small></div><span class="mfm-a"><b>${usd(r.total)}</b><small>${r.payments} payment${r.payments === 1 ? "" : "s"} · first ${esc(day(r.first_paid_at, true))}</small></span>${block(r.client_id)}</li>`).join("") || `<li>Nothing matches.</li>`}</ul></section>
  </div>`;
}
async function load(A) {
  P = null;
  const [m, camps, arms, pays, res] = await Promise.all([paths(), A.all("campaign_live", "campaign_id,name,new_contacted"), A.all("cold_test_arms", "experiment,arm,emailed,first_at,complete"), A.all("payments", "id,client_id,amount,paid_at,refunded,voided_at"), A.all("cold_test_results", "experiment,arm,name,leads,emailed,done,wants_it,real_answer,wants_short,buying_step,paid,replies,unmarked,first_email_at,full_at").catch(() => null)]);
  return { paths: [...m.values()], camps, arms, pays, res, at: Date.now() };
}
/* nothing new: only the read time and the "not live" state change, so nobody loses their place */
function paintLive() {
  const el = root(); if (!el || !D0) return;
  [["[data-mf-live]", liveHtml(D0)], ["[data-mf-warn]", warnHtml(D0)]].forEach(([q, h]) => { const b = el.querySelector(q); if (b && b.dataset.was !== h) { b.dataset.was = h; b.innerHTML = h; } });
}
const reopen = n => n && n.querySelectorAll("details.mfp").forEach(x => { if (S.open.has(x.dataset.mfp)) x.open = true; });
/* repaint in place: keeps the open paths, the cursor in the search box and the scroll position */
const root = () => { const e = window.BEJU_CRM_API && window.BEJU_CRM_API.el; return e && e.querySelector(".mfm"); };
function paint() {
  const el = root(); if (!el || !D0) return;
  const a = document.activeElement, q = a && a.matches && a.matches("[data-mf-q]") ? a.selectionStart : null;
  const key = a && el.contains(a) && q == null ? ["data-mf-range", "data-mf-tab"].filter(k => a.hasAttribute(k)).map(k => `[${k}="${a.getAttribute(k)}"]`)[0] || (a.dataset.mfPick ? `[data-mf-pick="${a.dataset.mfPick}"][data-name="${CSS.escape(a.dataset.name)}"]` : a.matches("summary") && a.closest("details.mfp") ? `details.mfp[data-mfp="${CSS.escape(a.closest("details.mfp").dataset.mfp)}"] > summary` : a.dataset.hbX ? `a[data-hb-x="${CSS.escape(a.dataset.hbX)}"]` : null) : null;
  const box = document.createElement("div"); box.innerHTML = view(D0); el.replaceWith(box.firstElementChild);
  const n = root(); reopen(n);
  if (q != null) { const i = n.querySelector("[data-mf-q]"); i.focus(); i.setSelectionRange(q, q); } else if (key) { const b = n.querySelector(key); if (b) b.focus({ preventScroll: true }); }
}
let BUSY = false, LAST_TRY = 0, HOT_T = null;
const sig = d => d ? JSON.stringify([vday(d.at), d.paths, d.camps, d.arms, d.pays, d.res]) : "", due = () => !document.hidden && root() && D0 && Date.now() - Math.max(LAST_TRY, D0.at) > 55000;
async function reread() {
  if (BUSY || !root()) return; BUSY = true; LAST_TRY = Date.now(); let same = false;
  const seen = new Set((D0 ? D0.pays : []).map(p => p.id));
  try { const d = await load(window.BEJU_CRM_API), fresh = d.pays.filter(p => !seen.has(p.id) && !p.refunded && !p.voided_at).sort((a, b) => new Date(b.paid_at) - new Date(a.paid_at))[0], r = fresh && d.paths.find(x => x.client_id === fresh.client_id);
    same = sig(d) === sig(D0); D0 = d;
    if (r && Date.now() - new Date(fresh.paid_at) < 3 * 864e5) { S.hot = r.person_id; clearTimeout(HOT_T); HOT_T = setTimeout(() => { S.hot = null; paint(); }, 12000); }   // crm.js shows the toast
  } catch { same = true; if (D0) D0.stale = true; } finally { BUSY = false; if (same) paintLive(); else paint(); }
}
let TICK = null;
function wire(A) {
  live(() => reread());
  if (!TICK) TICK = setInterval(() => { if (due()) reread(); }, 15000);   // safety net when realtime is down
  const el = A.el; size(); reopen(root());
  if (!el || el.dataset.mfOn) return; el.dataset.mfOn = "1";
  const pick = n => { const p = { col: n.dataset.mfPick, name: n.dataset.name, label: n.dataset.label, ids: (n.dataset.ids || "").split(",") }; S.pick = S.pick && S.pick.col === p.col && S.pick.name === p.name ? null : p; paint(); };
  el.addEventListener("click", ev => { const t = ev.target.closest("[data-mf-range],[data-mf-tab],[data-mf-clear],[data-mf-pick]"); if (!t || !root()) return;
    if (t.dataset.mfRange) { S.range = t.dataset.mfRange; if (S.pick && S.pick.name === "rest") S.pick = null; paint(); } else if (t.dataset.mfTab) { S.tab = t.dataset.mfTab; paint(); } else if (t.dataset.mfPick) pick(t); else { S.pick = null; paint(); } });
  el.addEventListener("toggle", ev => { const t = ev.target; if (t.matches && t.matches("details.mfp") && root()) S.open[t.open ? "add" : "delete"](t.dataset.mfp); }, true);
  el.addEventListener("keydown", ev => { const t = ev.target.closest && ev.target.closest("[data-mf-pick]"); if (t && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); pick(t); } });
  el.addEventListener("input", ev => { if (ev.target.matches("[data-mf-q]")) { S.q = ev.target.value; paint(); } });
}
function size() { const b = root() && root().querySelector("[data-mf-flow]"), w = b && Math.round(b.clientWidth); if (w && Math.abs(w - S.w) > 8) { S.w = w; b.innerHTML = flow(people(scoped(D0)), w); } }
let RT = null; window.addEventListener("resize", () => { clearTimeout(RT); RT = setTimeout(size, 150); });
document.addEventListener("visibilitychange", () => { if (due()) reread(); });
(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).moneyfrom = {
  title: "Where the money comes from", head: ["Where the money comes from", "Every payment, back to the campaign, email, page and video that brought it."],
  load, view, wire, _t: { tables, pathHtml, S, scoped, flow, known, answer, results }   // for tests
};
})();
