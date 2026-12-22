/* BEJÚ founder CRM: Deals page (?p=deals). BENAS 12-21: "make the CRM run like a professional sales team's CRM, go all out".
   One pipeline board (Replied → Engaged → Proposal → Committed), one owner and one next step per deal, a data-health strip,
   a fix list, and reports (conversion by source / segment / week, forecast by owner, lost reasons).
   Data: public.deal_board (crm_deals_pro1.sql): lead_stage + owner from the inbox they wrote to (marked "auto") + next step
   (touches, pipeline) + days quiet + source / segment from push_ledger, lead_campaigns and forms. Values marked "est." are the
   stage default, not a quote. The only write: a founder sets or finishes a next step = a planned touch (source 'deals'),
   the same touches table the lead drawer uses. Nothing here sends, books or changes a campaign.
   Sections: ?s= (board | fix | reports), owner ?o=Benas|Simas, phone column ?c=<stage>, fix filter ?f=<key>, report period ?w=30|90|all.
   Registered through window.BEJU_SIDE_PAGES (loads before side.js). CSP: no inline styles. */
(() => {
"use strict";
const TZ = (window.BEJU_CRM || {}).timezone || "Europe/Vilnius";
const OPEN = [["replied", "Replied"], ["engaged", "Engaged"], ["proposal", "Proposal"], ["committed", "Committed"]];
const STAGE = Object.fromEntries([...OPEN, ["won", "Won"], ["parked", "Parked"], ["lost", "Lost"]]);
const OWNERS = ["Benas", "Simas"];
const FIX = [["no_owner", "No owner"], ["no_next", "No next step"], ["late", "Next step late"], ["quiet", "Gone quiet"], ["lost_why", "Lost, no reason"], ["est", "Value is a guess"]];
const DAY = 864e5;
const q = () => new URLSearchParams(location.search);
const num = n => new Intl.NumberFormat("en-US").format(Math.round(n || 0));
const pct = (a, b) => b ? `${Math.round(100 * a / b)}%` : "—";
const vKey = d => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };
/* "YYYY-MM-DD" + hour in Vilnius -> Date (UTC+2 in winter, +3 in summer) */
function vAt(day, h) {
  const [y, m, d] = day.split("-").map(Number), hh = String(h).padStart(2, "0");
  for (const off of [2, 3]) { const t = new Date(Date.UTC(y, m - 1, d, h - off)); if (vKey(t) === `${day} ${hh}:00`) return t; }
  return new Date(Date.UTC(y, m - 1, d, h - 2));
}
const dayLbl = iso => { if (!iso) return ""; const k = vKey(new Date(iso)).slice(0, 10), t = vKey(new Date()).slice(0, 10), tm = vKey(new Date(Date.now() + DAY)).slice(0, 10), ye = vKey(new Date(Date.now() - DAY)).slice(0, 10);
  if (k === t) return "today"; if (k === tm) return "tomorrow"; if (k === ye) return "yesterday";
  return new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" }); };
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
const snoozed = r => r.snoozed_until && new Date(r.snoozed_until) > new Date();
const issues = r => {
  const out = [];
  if (r.is_open && !r.owner) out.push("no_owner");
  if (r.no_next) out.push("no_next");
  if (r.late) out.push("late");
  if (r.gone_quiet) out.push("quiet");
  if (r.stage === "lost" && !r.lost_reason) out.push("lost_why");
  if (r.is_open && r.value_src === "est") out.push("est");
  return out;
};

async function load(A) {
  const [rows, me, clients, pays] = await Promise.all([A.all("deal_board", "*"), A.me().catch(() => null), A.all("clients", "id,name,emails").catch(() => null),
    A.all("payments", "id,client_id,email,amount,currency,refunded,voided_at,paid_at").catch(() => null)]);
  return { rows: onePer(rows || [], clients, pays), split: !clients, guess: !!clients && !(pays && pays.length), me: me && me.who, at: new Date().toISOString() };
}
/* 12-22 (Hub): deal_board has one row per email, so a client who writes from two addresses was won twice and paid twice. Here a client's WON rows
   count as one, with every address, and paid = that client's payments, each once. Display only: no row changes, and an open deal of a won client
   (upgrade, renewal) stays its own card. Clients not read = the rows as they are; payments
   not read = the highest total of the client's rows. The page says both. */
function onePer(rows, clients, pays) {
  if (!clients) return rows;
  const lc = x => String(x || "").toLowerCase(), byE = new Map(), G = new Map(), paid = {};
  clients.forEach(c => (c.emails || []).forEach(e => byE.set(lc(e), c)));
  const own = new Set(rows.filter(r => r.stage === "won" && !byE.has(lc(r.email))).map(r => lc(r.email)));   // a won row of no client already holds its payer's money
  const PAY = (pays || []).filter(p => p.client_id && (p.currency || "usd").toLowerCase() === "usd" && !p.refunded && !p.voided_at && !own.has(lc(p.email)));
  PAY.forEach(p => { paid[p.client_id] = (paid[p.client_id] || 0) + (+p.amount || 0); });
  rows.forEach(r => { const c = r.stage === "won" && byE.get(lc(r.email)); if (c) G.set(c.id, [...(G.get(c.id) || []), r]); });
  const min = a => a.filter(Boolean).sort((x, y) => new Date(x) - new Date(y))[0] || null, seen = new Set();
  /* 12-22 (Hub): a client who paid but has no won row (someone else paid for them, from an email that is another client's) gets a won line from
     the payments themselves, so the paid total matches Money. Tapping it opens the payer. */
  const extra = clients.filter(c => paid[c.id] > 0 && !G.has(c.id)).flatMap(c => {
    const P = PAY.filter(p => p.client_id === c.id), usd = paid[c.id], at = min(P.map(p => p.paid_at)), em = lc((c.emails || [])[0] || (P.find(p => p.email) || {}).email);
    return [{ email: em, name: c.name, stage: "won", is_open: false, probability: 1, value_usd: usd, value_src: "est", paid_usd: usd, emails: [...new Set([em, ...(c.emails || []).map(lc)])].filter(Boolean), owner: null, source_channel: "unknown", segment: "Unknown",
      entered_at: null, first_paid_at: at, days_quiet: null, reached_engaged: false, reached_proposal: false }]; });   // no first reply on record: never a made-up start date or a 0-day sale
  return rows.concat(extra).flatMap(r => {
    const c = r.stage === "won" && !extra.includes(r) && byE.get(lc(r.email)); if (!c) return [r];
    if (seen.has(c.id)) return []; seen.add(c.id);
    const S = [...G.get(c.id)].sort((a, b) => !!b.next_step - !!a.next_step || !!b.owner - !!a.owner || !!b.name - !!a.name), m = S[0], quo = S.find(x => x.value_src !== "est"), own = S.find(x => x.owner && x.owner_src === "set") || S.find(x => x.owner);
    const src = S.filter(x => x.source_channel && x.source_channel !== "unknown").sort((a, b) => new Date(a.entered_at || 9e15) - new Date(b.entered_at || 9e15))[0];   // the first known source, never the email with the next step by chance
    const quiet = S.map(x => x.days_quiet).filter(x => x != null);
    return [{ ...m, ...(quo ? { value_usd: quo.value_usd, value_src: quo.value_src, monthly: quo.monthly, value_known: quo.value_known } : {}), ...(own ? { owner: own.owner, owner_src: own.owner_src } : {}), ...(src ? { source_channel: src.source_channel, segment: src.segment } : {}),
      name: m.name || c.name, paid_usd: pays && pays.length ? paid[c.id] || 0 : Math.max(...S.map(x => +x.paid_usd || 0)),
      emails: [...new Set([m.email, ...(c.emails || [])].map(lc))], entered_at: min(S.map(x => x.entered_at)), first_paid_at: min(S.map(x => x.first_paid_at)), days_quiet: quiet.length ? Math.min(...quiet) : null,
      reached_engaged: S.some(x => x.reached_engaged), reached_proposal: S.some(x => x.reached_proposal) }];
  });
}

/* ---------- pieces ---------- */
function seg(A, items, cur, key, keep) {
  const esc = A.esc;
  return `<nav class="dl-segs" aria-label="${esc(key)}">${items.map(([v, l]) => {
    const x = new URLSearchParams(keep); if (v) x.set(key, v); else x.delete(key);
    const xs = x.toString(), on = (cur || "") === v;
    return `<a href="?p=deals${xs ? "&amp;" + esc(xs) : ""}" data-hb-p="deals" data-hb-x="${esc(xs)}" class="dl-seg${on ? " on" : ""}"${on ? ' aria-current="true"' : ""}>${esc(l)}</a>`; }).join("")}</nav>`;
}
function ownerChip(A, r) {
  if (!r.owner) return `<span class="dl-chip risk">No owner</span>`;
  const auto = r.owner_src && r.owner_src !== "set";
  return `<span class="dl-chip${auto ? " auto" : ""}"${auto ? ` title="${A.esc(r.owner_src === "inbox" ? "Auto: the side whose inbox they wrote to" : "Auto: the side that pushed this lead")}"` : ""}>${A.esc(r.owner)}${auto ? " · auto" : ""}</span>`;
}
/* 12-22 (Benas's side): a real quote is solid; a number without a quote is grey. The stage default ("est.") and a number we expect but did not
   quote yet (value_known) both count as estimates, and a total never adds them to the quotes. */
const isEst = r => r.value_src === "est";
const money = (A, r) => { const v = `${A.usd(r.value_usd || 0)}${r.monthly ? " / month" : ""}`;
  return !isEst(r) ? `<span class="dl-quo">${v} quoted</span>` : r.value_known ? `<span class="dl-est" title="We expect this, but have not quoted it yet">${v} expected</span>` : `<span class="dl-est" title="Stage default: no quote yet">est. ${v}</span>`; };
const split = (S, f = r => +r.value_usd || 0) => S.reduce((t, r) => { t[isEst(r) ? "est" : "quo"] += f(r); return t; }, { quo: 0, est: 0 });
const wtdOf = r => (+r.value_usd || 0) * (+r.probability || 0);
function card(A, r) {
  const esc = A.esc, nm = r.name || r.email, nx = r.next_step;
  const nextCls = !nx ? " none" : r.late ? " late" : "";
  const quiet = r.days_quiet == null ? "No touch logged" : r.days_quiet === 0 ? "Touched today" : `Quiet ${r.days_quiet} d`;
  return `<li class="dl-card${r.late || r.no_next ? " warn" : ""}"><button type="button" class="dl-open" data-dl-lead="${esc(r.email)}" aria-label="Open ${esc(nm)}">
    <span class="dl-top"><b>${esc(nm)}</b><span class="dl-v">${money(A, r)}</span></span>
    <span class="dl-meta">${ownerChip(A, r)}<span class="dl-chip seg">${esc(r.segment || "Unknown")}</span></span>
    <span class="dl-next${nextCls}">${nx ? `${esc(nx.length > 110 ? nx.slice(0, 108) + "…" : nx)}${r.next_at ? ` <i>· ${esc(dayLbl(r.next_at))}</i>` : ""}` : "No next step"}</span>
    <span class="dl-q${r.gone_quiet ? " quiet" : ""}">${esc(quiet)}${r.gone_quiet ? ` · limit ${r.max_quiet_days} d` : ""}</span></button>
    <button type="button" class="dl-set" data-dl-set="${esc(r.email)}" data-dl-name="${esc(nm)}"${r.next_touch_id ? ` data-dl-touch="${r.next_touch_id}"` : ""}>${r.next_touch_id ? "Next step · done / change" : "Set next step"}</button></li>`;
}

/* ---------- sections ---------- */
function kpis(A, all, rows) {
  const open = rows.filter(r => r.is_open && !snoozed(r)), now = Date.now();
  const pipe = split(open), wtd = split(open, wtdOf);
  const won30 = all.filter(r => r.stage === "won" && r.first_paid_at && now - new Date(r.first_paid_at) <= 30 * DAY);
  const won30usd = won30.reduce((s, r) => s + (+r.paid_usd || 0), 0);
  const closed90 = all.filter(r => !r.is_open && r.entered_at && now - new Date(r.entered_at) <= 90 * DAY), w90 = closed90.filter(r => r.stage === "won").length;
  const t = (l, v, s, tone) => `<div class="dl-kpi"${tone ? ` data-tone="${tone}"` : ""}><span>${l}</span><b>${v}</b><small>${s}</small></div>`;
  return `<section class="dl-kpis">${t("Open deals", num(open.length), `${A.usd(pipe.quo)} quoted · est. ${A.usd(pipe.est)} not quoted`)}${t("Weighted forecast, quoted", A.usd(wtd.quo), `value × stage chance · est. ${A.usd(wtd.est)} not quoted`)}
    ${t("Won, last 30 days", num(won30.length), `${A.usd(won30usd)} paid by them so far`, "ok")}${t("Win rate", pct(w90, closed90.length), `closed deals that started in 90 days (${w90} of ${closed90.length})`)}</section>`;
}
function health(A, rows) {
  const c = Object.fromEntries(FIX.map(([k]) => [k, 0]));
  rows.filter(r => !(r.is_open && snoozed(r))).forEach(r => issues(r).forEach(k => { c[k]++; }));
  const open = rows.filter(r => r.is_open && !snoozed(r)).length, zz = rows.filter(r => r.is_open && snoozed(r)).length;
  return `<section class="dl-health" aria-label="Data health"><span class="dl-hl">Data health</span>${FIX.map(([k, l]) => {
    const n = c[k], tone = !n ? "ok" : k === "est" || k === "lost_why" ? "watch" : "risk";
    return `<a href="?p=deals&amp;s=fix&amp;f=${k}" data-hb-p="deals" data-hb-x="s=fix&f=${k}" class="dl-h" data-tone="${tone}"><b>${n}</b>${A.esc(l)}</a>`; }).join("")}
    <small class="dl-mut">${open} open deals${zz ? ` (${zz} snoozed, not counted)` : ""}</small></section>`;
}
function board(A, rows, Q) {
  const esc = A.esc, col = OPEN.some(([k]) => k === Q.get("c")) ? Q.get("c") : null;
  const open = rows.filter(r => r.is_open), zz = open.filter(snoozed), act = open.filter(r => !snoozed(r));
  const sortK = r => (r.late ? 0 : r.no_next ? 1 : 2) * 1e13 + (r.next_at ? new Date(r.next_at).getTime() : 9e12);
  const first = col || (OPEN.find(([k]) => act.some(r => r.stage === k)) || OPEN[0])[0];
  const keep = new URLSearchParams(Q); keep.delete("p");
  const tabs = `<nav class="dl-tabs" aria-label="Stage">${OPEN.map(([k, l]) => { const n = act.filter(r => r.stage === k).length, x = new URLSearchParams(keep); x.set("c", k);
    return `<a href="?p=deals&amp;${esc(x.toString())}" data-hb-p="deals" data-hb-x="${esc(x.toString())}" class="dl-tab${k === first ? " on" : ""}"${k === first ? ' aria-current="true"' : ""}>${esc(l)} <i>${n}</i></a>`; }).join("")}</nav>`;
  const cols = OPEN.map(([k, l]) => {
    const R = act.filter(r => r.stage === k).sort((a, b) => sortK(a) - sortK(b));
    const v = split(R), p = R[0] ? Math.round(100 * (+R[0].probability || 0)) : null;
    return `<section class="dl-col${k === first ? " on" : ""}" data-stage="${k}"><header><h2>${esc(l)} <span class="dl-n">${R.length}</span></h2><small title="Quoted values · estimates (no quote yet) · chance to close at this stage">${[v.quo ? `<b class="dl-quo">${A.usd(v.quo)} quoted</b>` : "", v.est ? `est. ${A.usd(v.est)}` : ""].filter(Boolean).join(" · ") || A.usd(0)}${p != null ? ` · ${p}%` : ""}</small></header>
      ${R.length ? `<ul class="dl-list">${R.map(r => card(A, r)).join("")}</ul>` : `<p class="dl-mut dl-empty">No deals here.</p>`}</section>`; }).join("");
  return `${tabs}<div class="dl-board">${cols}</div>${zz.length ? `<p class="dl-mut dl-foot">${zz.length} snoozed deal${zz.length > 1 ? "s" : ""} hidden until the snooze ends: ${zz.map(r => esc(r.name || r.email)).slice(0, 8).join(", ")}${zz.length > 8 ? "…" : ""}.</p>` : ""}`;
}
function fixList(A, rows, Q) {
  const esc = A.esc, f = FIX.some(([k]) => k === Q.get("f")) ? Q.get("f") : null;
  const R = rows.filter(r => { const i = issues(r); return f ? i.includes(f) : i.some(k => k !== "est" && k !== "lost_why"); })
    .sort((a, b) => (a.ord - b.ord) || ((b.days_quiet || 0) - (a.days_quiet || 0)));
  const keep = new URLSearchParams(Q); keep.delete("p");
  const chips = seg(A, [["", "All problems"], ...FIX], f || "", "f", keep);
  const lbl = Object.fromEntries(FIX);
  const row = r => `<li><button type="button" class="dl-open dl-row" data-dl-lead="${esc(r.email)}"><span class="dl-who"><b>${esc(r.name || r.email)}</b><small>${esc(STAGE[r.stage] || r.stage)} · ${esc(r.segment || "Unknown")}${r.inbox ? ` · ${esc(r.inbox)}` : ""}</small></span>
      <span class="dl-iss">${issues(r).filter(k => !f || k === f || k !== "est").map(k => `<span class="dl-chip ${k === "est" || k === "lost_why" ? "watch" : "risk"}">${esc(lbl[k])}</span>`).join("")}</span>
      <span class="dl-c">${ownerChip(A, r)}<small>${r.next_step ? esc(r.next_step.slice(0, 70)) + (r.next_at ? ` · ${esc(dayLbl(r.next_at))}` : "") : "no next step"}${r.days_quiet != null ? ` · quiet ${r.days_quiet} d` : ""}</small></span></button>
      ${r.is_open ? `<button type="button" class="dl-set" data-dl-set="${esc(r.email)}" data-dl-name="${esc(r.name || r.email)}"${r.next_touch_id ? ` data-dl-touch="${r.next_touch_id}"` : ""}>Set next step</button>` : ""}</li>`;
  return `<section class="ds-card dl-sec"><div class="dl-hd"><h2>Fix list <span class="dl-n">${R.length}</span></h2>${chips}</div>
    <p class="dl-mut">${f === "lost_why" ? "Open the lead and pick a lost reason in its profile." : f === "est" ? "No quote on file: the board shows an estimate, apart from the quotes." : "Every open deal needs an owner and a dated next step. Quiet = no email or call either way for longer than the stage allows."}</p>
    ${R.length ? `<ul class="dl-rows">${R.map(row).join("")}</ul>` : `<p class="dl-mut">Nothing to fix here.</p>`}</section>`;
}
function reports(A, all, Q) {
  const esc = A.esc, W = ["30", "90", "all"].includes(Q.get("w")) ? Q.get("w") : "90", now = Date.now();
  const R = all.filter(r => W === "all" || (r.entered_at && now - new Date(r.entered_at) <= +W * DAY));
  const keep = new URLSearchParams(Q); keep.delete("p");
  const days = r => r.first_paid_at && r.entered_at ? Math.max(0, (new Date(r.first_paid_at) - new Date(r.entered_at)) / DAY) : null;
  const line = (label, S, sub) => { const won = S.filter(r => r.stage === "won"), closed = S.filter(r => !r.is_open), md = median(won.map(days).filter(x => x != null));
    return `<tr${sub ? ' class="sub"' : ""}><td>${label}</td><td>${S.length}</td><td>${pct(S.filter(r => r.reached_engaged).length, S.length)}</td><td>${pct(S.filter(r => r.reached_proposal).length, S.length)}</td><td>${won.length}</td><td>${pct(won.length, closed.length)}</td><td>${A.usd(won.reduce((s, r) => s + (+r.paid_usd || 0), 0))}</td><td>${md == null ? "—" : `${Math.round(md)} d`}</td></tr>`; };
  const head = `<thead><tr><th>Group</th><th>Deals</th><th>Engaged</th><th>Proposal</th><th>Won</th><th>Win rate</th><th>Paid to date</th><th>Days to pay</th></tr></thead>`;
  const CH = { cold_email: "Cold email", inbound: "Inbound", referral: "Referral", unknown: "Unknown source" };
  const bySrc = Object.keys(CH).map(ch => { const S = R.filter(r => r.source_channel === ch); if (!S.length) return "";
    const segs = [...new Set(S.map(r => r.segment || "Unknown"))].map(s => [s, S.filter(r => (r.segment || "Unknown") === s)]).sort((a, b) => b[1].length - a[1].length);
    return line(`<b>${esc(CH[ch])}</b>`, S) + (segs.length > 1 || (segs[0] && segs[0][0] !== CH[ch]) ? segs.map(([s, X]) => line(esc(s), X, true)).join("") : ""); }).join("");
  /* weekly cohorts: the week the deal started (first reply), Monday-based in Vilnius, last 8 weeks */
  const wk = iso => { const k = vKey(new Date(iso)).slice(0, 10), d = new Date(k + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const weeks = []; { const d = new Date(wk(new Date().toISOString()) + "T12:00:00Z"); for (let i = 0; i < 8; i++) { weeks.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() - 7); } }
  const byWeek = weeks.map(w => line(new Date(w + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }), all.filter(r => r.entered_at && wk(r.entered_at) === w))).join("");
  /* forecast by owner (open deals, snoozed out) */
  const open = all.filter(r => r.is_open && !snoozed(r));
  const fo = [...OWNERS, null].map(o => { const S = open.filter(r => (r.owner || null) === o); if (!S.length) return "";
    const v = split(S), w = split(S, wtdOf);
    return `<tr><td>${o ? esc(o) : "No owner"}</td><td>${S.length}</td><td>${A.usd(v.quo)}</td><td class="dl-est">est. ${A.usd(v.est)}</td><td>${A.usd(w.quo)}</td><td class="dl-est">est. ${A.usd(w.est)}</td><td>${S.filter(r => r.late).length}</td><td>${S.filter(r => r.gone_quiet).length}</td><td>${S.filter(r => r.no_next).length}</td></tr>`; }).join("");
  const lost = R.filter(r => r.stage === "lost"), lr = {}; lost.forEach(r => { const k = r.lost_reason || "no reason given"; lr[k] = (lr[k] || 0) + 1; });
  const lostRows = Object.entries(lr).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<tr><td>${esc(k.replace(/_/g, " "))}</td><td>${n}</td><td>${pct(n, lost.length)}</td></tr>`).join("");
  const est = open.filter(r => r.value_src === "est").length;
  const wonR = R.filter(r => r.stage === "won").sort((a, b) => (+b.paid_usd || 0) - (+a.paid_usd || 0));
  const wonRows = wonR.map(r => `<li><button type="button" class="dl-open dl-row" data-dl-lead="${esc(r.email)}"><span class="dl-who"><b>${esc(r.name || r.email)}</b><small class="dl-em">${esc((r.emails || [r.email]).join(" · "))}</small></span>
      <span class="dl-c"><b>${A.usd(r.paid_usd || 0)} paid</b><small>${r.next_step ? esc(r.next_step.slice(0, 70)) + (r.next_at ? ` · ${esc(dayLbl(r.next_at))}` : "") : "no next step"}</small></span></button></li>`).join("");
  return `<div class="dl-rep">
    <section class="ds-card dl-sec"><div class="dl-hd"><h2>Conversion by source and segment</h2>${seg(A, [["30", "30 days"], ["90", "90 days"], ["all", "All time"]], W, "w", keep)}</div>
      <div class="dl-tw"><table class="dl-t">${head}<tbody>${bySrc || `<tr><td colspan="8">No deals in this period.</td></tr>`}</tbody></table></div>
      <p class="dl-mut">Deals that started (first reply) in the period. Engaged = sample yes or delivered, a call, or an offer. Proposal = a price, plan or scope in writing. Win rate = won ÷ closed (won, parked, lost). Stage history is rebuilt from evidence, so a lost deal counts the furthest step we can prove.</p></section>
    <section class="ds-card dl-sec"><div class="dl-hd"><h2>Weekly cohorts</h2><small class="dl-mut">by the week the deal started</small></div>
      <div class="dl-tw"><table class="dl-t">${head.replace("Group", "Week of")}<tbody>${byWeek}</tbody></table></div></section>
    <section class="ds-card dl-sec"><div class="dl-hd"><h2>Won clients <span class="dl-n">${wonR.length}</span></h2><small class="dl-mut">one line per client, with every email they use</small></div>
      ${wonRows ? `<ul class="dl-rows">${wonRows}</ul>` : `<p class="dl-mut">None in this period.</p>`}</section>
    <div class="dl-2">
    <section class="ds-card dl-sec"><div class="dl-hd"><h2>Forecast by owner</h2></div>
      <div class="dl-tw"><table class="dl-t dl-t2"><thead><tr><th>Owner</th><th>Open</th><th>Quoted</th><th>Not quoted</th><th>Weighted, quoted</th><th>Weighted, not quoted</th><th>Late</th><th>Quiet</th><th>No step</th></tr></thead><tbody>${fo}</tbody></table></div>
      <p class="dl-mut">${est} of ${open.length} open deals have no quote, so they count as estimates, apart from the quotes. Weighted = value × the stage's chance.</p></section>
    <section class="ds-card dl-sec"><div class="dl-hd"><h2>Lost reasons</h2><small class="dl-mut">${lost.length} lost in the period</small></div>
      <div class="dl-tw"><table class="dl-t dl-t2"><thead><tr><th>Reason</th><th>Deals</th><th>Share</th></tr></thead><tbody>${lostRows || `<tr><td colspan="3">None.</td></tr>`}</tbody></table></div></section>
    </div></div>`;
}

function view(d, A) {
  const esc = A.esc;
  if (!d) return `<p class="dl-mut">No data.</p>`;
  const Q = q(), S = ["board", "fix", "reports"].includes(Q.get("s")) ? Q.get("s") : "board";
  const O = OWNERS.includes(Q.get("o")) ? Q.get("o") : "";
  const all = d.rows, rows = O ? all.filter(r => r.owner === O) : all;
  const keep = new URLSearchParams(Q); keep.delete("p");
  const owners = seg(A, [["", "Everyone"], ...OWNERS.map(o => [o, o === d.me ? `${o} (me)` : o])], O, "o", keep);
  const secs = seg(A, [["", "Board"], ["fix", "Fix list"], ["reports", "Reports"]], S === "board" ? "" : S, "s", (() => { const k = new URLSearchParams(keep); k.delete("f"); k.delete("c"); return k; })());
  const body = S === "fix" ? fixList(A, rows, Q) : S === "reports" ? reports(A, rows, Q) : board(A, rows, Q);
  return `<div class="dl" data-s="${S}"><div class="dl-bar">${secs}${owners}</div>${kpis(A, all.filter(r => !O || r.owner === O), rows)}${health(A, rows)}${body}
    <p class="dl-mut dl-foot">${d.split ? "Clients could not be read: a client with two emails may count twice. " : d.guess ? "Payments could not be read: paid totals come from the deal rows. " : ""}One row per lead who replied, paid or booked; a won client with several emails is one. Stage comes from evidence (payments, offers, samples, calls). "auto" owner = the side whose inbox they wrote to. Tap a deal to open its profile.</p></div>
    <dialog class="dl-dlg" id="dl-dlg" aria-labelledby="dl-dlg-h"><form method="dialog" class="dl-form"><h3 id="dl-dlg-h">Next step</h3><p class="dl-mut" id="dl-dlg-who"></p>
      <label>What happens next<input name="step" maxlength="200" autocomplete="off" required placeholder="e.g. Send FU2 with a fresh detail"></label>
      <label>When<input name="day" type="date" required></label>
      <p class="dl-err" hidden></p>
      <div class="dl-btns"><button type="button" class="act" data-dl-done hidden>Mark current step done</button><span></span><button type="button" class="act" data-dl-cancel>Cancel</button><button type="submit" class="act pri">Save</button></div></form></dialog>`;
}

/* ---------- the one write: a planned touch (source 'deals') ---------- */
async function saveNext(A, email, step, day) {
  const sb = A.sb(), me = await A.me().catch(() => null), actor = (me && me.who !== "Both" && me.who) || (me && me.name) || "founder";
  const at = vAt(day, 9).toISOString();
  /* insert first, then close this lead's older Deals-page steps as canceled (kept as history): a failed insert leaves the old step in place */
  const r = await sb.from("touches").insert({ lead_email: email, kind: "other", direction: "internal", at: new Date().toISOString(), summary: step, status: "planned", scheduled_at: at, actor, source: "deals" }).select("id");
  if (r.error) throw r.error;
  const id = r.data && r.data[0] && r.data[0].id;
  let c = sb.from("touches").update({ status: "canceled" }).eq("lead_email", email).eq("source", "deals").eq("status", "planned");
  if (id) c = c.neq("id", id);
  const cr = await c; if (cr.error) throw cr.error;
}
async function doneNext(A, id) {
  const r = await A.sb().from("touches").update({ status: "done" }).eq("id", id).eq("source", "deals").eq("status", "planned");
  if (r.error) throw r.error;
}

const shut = dlg => { if (!dlg) return; delete dlg.dataset.keep; if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); };   // keep flag off first: the refresh right after must repaint
function wire(A) {
  const el = A.el; if (!el || el.dataset.dlWired) return; el.dataset.dlWired = "1";
  const refresh = () => { const b = el.querySelector(".sp-upd"); if (b) b.click(); };
  el.addEventListener("click", ev => {
    if (!ev.target.closest || !ev.target.closest(".dl, .dl-dlg")) return;
    const open = ev.target.closest("[data-dl-lead]");
    if (open) { ev.preventDefault(); if (window.BEJU_CRM_LEAD) window.BEJU_CRM_LEAD(open.dataset.dlLead); return; }
    const set = ev.target.closest("[data-dl-set]");
    if (set) {
      const dlg = el.querySelector("#dl-dlg"); if (!dlg) return;
      const f = dlg.querySelector("form"); f.reset(); f.dataset.email = set.dataset.dlSet; f.dataset.touch = set.dataset.dlTouch || "";
      dlg.querySelector("#dl-dlg-who").textContent = set.dataset.dlName || set.dataset.dlSet;
      f.elements.day.value = vKey(new Date(Date.now() + DAY)).slice(0, 10);
      f.querySelector("[data-dl-done]").hidden = !set.dataset.dlTouch; f.querySelector(".dl-err").hidden = true;
      dlg.dataset.keep = "1";   // side.js held(): a background refresh never wipes an open form
      if (!dlg.dataset.dlClose) { dlg.dataset.dlClose = "1"; dlg.addEventListener("close", () => { delete dlg.dataset.keep; }); }
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
      return;
    }
    if (ev.target.closest("[data-dl-cancel]")) { shut(el.querySelector("#dl-dlg")); return; }
    const done = ev.target.closest("[data-dl-done]");
    if (done) {
      const dlg = el.querySelector("#dl-dlg"), f = dlg.querySelector("form"), id = +f.dataset.touch; if (!id) return;
      done.disabled = true;
      doneNext(A, id).then(() => { shut(dlg); A.toast("Next step marked done"); refresh(); })
        .catch(e => { const er = f.querySelector(".dl-err"); er.hidden = false; er.textContent = `Couldn't save: ${String(e && e.message || e).slice(0, 140)}`; })
        .finally(() => { done.disabled = false; });
    }
  });
  el.addEventListener("submit", ev => {
    const f = ev.target.closest && ev.target.closest(".dl-form"); if (!f) return;
    ev.preventDefault();
    const step = String(f.elements.step.value || "").trim(), day = String(f.elements.day.value || ""), er = f.querySelector(".dl-err"), go = f.querySelector('button[type="submit"]');
    if (!step || !/^\d{4}-\d{2}-\d{2}$/.test(day)) { er.hidden = false; er.textContent = "Write the step and pick a day."; return; }
    go.disabled = true; er.hidden = true;
    saveNext(A, f.dataset.email, step, day).then(() => { shut(f.closest("dialog")); A.toast("Next step saved"); refresh(); })
      .catch(e => { er.hidden = false; er.textContent = `Couldn't save: ${String(e && e.message || e).slice(0, 140)}`; })
      .finally(() => { go.disabled = false; });
  });
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).deals = {
  title: "Deals", head: ["Deals <em class=\"sf\">pipeline</em>", "Every open deal with one owner and one dated next step. Board, fix list and reports."],
  src: d => d ? ["Live CRM data", null] : null, load, view, wire,
  _t: { issues, vAt, vKey, onePer }   // for tests
};
})();
