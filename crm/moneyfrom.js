/* BEJÚ founder CRM: "Where the money comes from" (?p=moneyfrom) and the path block on every client and payment.
   SIMAS 12-22 (via the Hub): "we get a payment, you know exactly which campaign, which A/B testing, which funnel, where did you watch,
   which video, how did you sign up". Reads the view public.payer_path (one row per paying client; every step is proven, likely or
   unknown, with its proof), campaign_live (leads emailed) and crm_panels ab_tests (sends per arm). READ-ONLY.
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
const armLabel = code => { const [t, ...a] = String(code).split(" "), g = TEST[t]; return g ? `${g[0]}: ${g[1][a.join(" ")] || a.join(" ")}` : String(code); };
const val = s => s.step === "arm" && s.status !== "unknown" ? s.value.split(" · ").map(armLabel).join(" · ") : s.value;

/* ---------- the path ---------- */
let P = null, PAT = 0;   // one read for 5 minutes; a failed read is not kept
const paths = () => { if (!P || Date.now() - PAT > 3e5) { PAT = Date.now(); P = window.BEJU_CRM_API.all("payer_path", "*").then(r => new Map(r.map(x => [x.client_id, x]))); P.catch(() => { P = null; }); } return P; };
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
const table = (title, what, list, note, L = list.some(g => g.leads != null)) => `<section class="ds-card"><header class="ds-card-h"><h2>${esc(title)}</h2></header><div class="mfm-tw"><table class="mfm-t"><thead><tr><th scope="col">${esc(what)}</th><th scope="col">Payers</th><th scope="col">First money</th><th scope="col">Repeat money</th><th scope="col">Total</th>${L ? `<th scope="col">Leads emailed</th><th scope="col">Per 1,000 leads</th>` : ""}</tr></thead><tbody>${list.map(g => row(g, L)).join("")}</tbody></table></div>${note ? `<p class="mfm-n">${esc(note)}</p>` : ""}</section>`;
function view(d) {
  const T = tables(d), R = T.R, first = R.reduce((a, r) => a + +r.first_amount, 0), rep = R.reduce((a, r) => a + +r.repeat_total, 0), known = R.filter(r => r.stats.source === "proven"), kUsd = known.reduce((a, r) => a + +r.total, 0);
  const kpi = (l, v, s) => `<div class="ds-card mfm-k"><span>${esc(l)}</span><b>${v}</b><small>${esc(s)}</small></div>`;
  return `<div class="mfm ds-page">
    <div class="mfm-ks">${kpi("All money", usd(first + rep), `${R.length} paying clients`)}${kpi("First money", usd(first), "the first payment of each client")}${kpi("Repeat money", usd(rep), "every later payment")}${kpi("Source is proven", usd(kUsd), `${known.length} of ${R.length} clients`)}</div>
    ${table("By campaign", "Campaign", T.campaign, "Leads emailed = new leads each campaign has contacted so far. Campaigns with 100 or more leads and no payer show too. Under 100 leads there is no per-1,000 number. With 1 payer, that number says little.")}
    ${table("By A/B arm", "Arm", T.arm, "A group counts only if it was set before the first email went out. Compare groups inside one test, never across tests. A client can be in two tests at once, so these rows do not add up to all money. With 1 to 5 payers, a difference can be luck. In the lead type test, the split rule is not checked. “At least” = our records miss some first emails from 20 November to 6 December, so there is no per-1,000 number. The SCREEN1 test is not here yet.")}
    ${table("By source", "Source", T.source)}
    <div class="mfm-3">${table("By lead list", "List", T.lead_list, "Only leads with a list tag in Instantly can be split.")}${table("By video", "Video", T.video, "Video tracking started on 20 December.")}${table("By page", "Page", T.page, "Page tracking started on 20 December. Older rows come from form or email records.")}</div>
    <section class="ds-card"><header class="ds-card-h"><h2>Every paying client</h2><span class="ds-count">${R.length}</span></header><ul class="mfm-l">${[...R].sort((a, b) => new Date(b.first_paid_at) - new Date(a.first_paid_at)).map(r => `<li><div class="mfm-w"><a href="?p=client&amp;c=${esc(r.client_id)}" data-hb-p="client" data-hb-x="c=${esc(r.client_id)}"><b>${esc(r.name)}</b></a><small>${esc(r.vals.source)}${r.stats.source === "likely" ? " (likely)" : ""}${r.stats.campaign !== "unknown" ? " · " + esc(r.vals.campaign) : ""}${R.filter(x => x.vals.source === `Referral from ${r.name}`).map(x => ` · brought ${esc(x.name)}, ${usd(x.total)}`).join("")}</small></div><span class="mfm-a"><b>${usd(r.total)}</b><small>${r.payments} payment${r.payments === 1 ? "" : "s"} · first ${esc(day(r.first_paid_at, true))}</small></span>${block(r.client_id)}</li>`).join("")}</ul></section>
  </div>`;
}
async function load(A) {
  P = null;
  const [m, camps, arms] = await Promise.all([paths(), A.all("campaign_live", "campaign_id,name,new_contacted"), A.all("cold_test_arms", "experiment,arm,emailed,first_at,complete")]);
  return { paths: [...m.values()], camps, arms };
}
(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).moneyfrom = {
  title: "Where the money comes from", head: ["Where the money comes from", "Every payment, back to the campaign, email, page and video that brought it."],
  load, view, _t: { tables, pathHtml }   // for tests
};
})();
