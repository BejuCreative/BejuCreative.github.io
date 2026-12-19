/* outreach.js: 12-19 swarm build. The Outreach area: ?p=outreach (Overview) and ?p=sources (Lead sources). Email campaigns stay on ?p=email.
   Read-only. Same tables as the Email campaigns page (side.js loadEmail) and Today (ops.js), so the numbers match:
   - inbox_daily (Instantly, per inbox per day): emails sent, new leads emailed, replies. Side = the inbox name (simas@/simon@ = Simas, ben@/benas@ = Benas), same rule as Today.
   - campaign_daily + interested_leads: sends and positive replies per campaign per day (positives counted from interested_leads, like side.js fixOpp).
   - campaign_live: all-time totals per campaign.
   - rpc crm_push_counts: leads pushed into campaigns (push_ledger), per founder. sync_status 'new_lead_target': today's lead target.
   - rpc crm_lead_sources: every pushed lead by audience, with who replied and who paid (founders only, counts only).
   "Today" = Instantly's sending day (US Central time), the day these tables are keyed by. No number = "—", never a guess.
   Registered through window.BEJU_SIDE_PAGES, so this file loads before side.js. CSP: no inline styles. */
(() => {
"use strict";
const P = (window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {});
const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const N = v => v == null || !isFinite(v) ? "—" : nf.format(v);
const SEND_TZ = "America/Chicago";
const sParts = new Intl.DateTimeFormat("en-GB", { timeZone: SEND_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const sendDay = t => { const p = Object.fromEntries(sParts.formatToParts(new Date(t)).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ago = t => { if (!t) return "—"; const m = Math.max(0, Math.round((Date.now() - new Date(t)) / 6e4)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
/* side of an inbox: same rule as Today (ops.js) and the Supervisor (hub.js) */
const sideOf = e => { const l = String(e || "").toLowerCase().split("@")[0]; return /^(simas|simon)/.test(l) ? "Simas" : /^(ben|benas)/.test(l) ? "Benas" : "Other"; };
/* audience of a campaign: the same rules, in the same order, as the crm_lead_sources() SQL */
const audOf = n => { const s = String(n || ""); return /coach/i.test(s) ? "Coaches" : /podcast/i.test(s) ? "Podcasters" : /(edu|youtub|how-to)/i.test(s) ? "Edu & YouTubers" : /(course|expert)/i.test(s) ? "Course creators & experts" : /seller/i.test(s) ? "Pro sellers" : /(agency|operator)/i.test(s) ? "Agencies & operators" : "Other campaigns"; };
const cName = n => String(n || "").replace(/ — test\b/, " (test)").replace(/^TEST — /, "Test: ").replace(/ — V1 Batch 1$/, "").replace(/ \(\d\d-\d\d\)$/, "").replace(/^ARM (T\d) — /, "$1 · ").replace(/ — /g, " · ");
const per100 = (n, d) => d > 0 ? (100 * n / d).toFixed(1) : "—";
const pct = (n, d) => d > 0 ? Math.round(100 * n / d) + "%" : "—";
const FEW = 200;   // under this many emails sent, a rate is shown grey: too few sends to trust
const kpi = (A, icon, label, val, cap) => `<div class="rl-kpi"><span class="rl-ico t-n">${A.ic(icon)}</span><small class="rl-kl">${A.esc(label)}</small><b class="rl-kv">${val}</b>${cap.map(c => `<small class="rl-kc">${c}</small>`).join("")}</div>`;
const card = (title, body, right = "", cls = "") => `<section class="rl-card${cls ? " " + cls : ""}"><header class="rl-ch"><h2>${title}</h2>${right}</header>${body}</section>`;
const empty = (A, t) => `<p class="rl-empty">${A.esc(t)}</p>`;
const ok = r => r && !r.error ? r.data : null;

/* ================= Overview ================= */
async function loadOverview(A) {
  const sb = A.sb(), sd = sendDay(Date.now()), d0 = addDays(sd, -6);
  const soft = p => p.then(ok, () => null);
  const [ib, cd, il, cl, push, sync] = await Promise.all([
    A.all("inbox_daily", "email,day,sent,new_leads,replies", q => q.gte("day", d0)).catch(() => null),
    A.all("campaign_daily", "campaign_id,day,sent,new_leads,replies", q => q.gte("day", d0)).catch(() => null),
    A.all("interested_leads", "campaign_id,interest_changed_at,last_reply_at,created_at").catch(() => null),
    A.all("campaign_live", "campaign_id,name,status,emails_sent,new_contacted,replies,opportunities,updated_at").catch(() => null),
    soft(sb.rpc("crm_push_counts")),
    soft(sb.from("sync_status").select("name,ran_at,ok,detail,max_age_min").in("name", ["new_lead_target", "instantly", "lead_adds"]))]);
  return { sd, d0, ib, cd, il, cl, push, sync: sync || [], at: Date.now() };
}
function overviewModel(x) {
  const days = []; for (let i = 6; i >= 0; i--) days.push(addDays(x.sd, -i));
  const byDay = Object.fromEntries(days.map(d => [d, { Simas: 0, Benas: 0, Other: 0, all: 0, nl: 0, rep: 0, repS: { Simas: 0, Benas: 0, Other: 0 } }]));
  (x.ib || []).forEach(r => { const b = byDay[r.day]; if (!b) return; const s = sideOf(r.email), n = +r.sent || 0; b[s] += n; b.all += n; b.nl += +r.new_leads || 0; b.rep += +r.replies || 0; b.repS[s] += +r.replies || 0; });
  const wk = { Simas: 0, Benas: 0, Other: 0, all: 0, rep: 0, repS: { Simas: 0, Benas: 0, Other: 0 } };
  days.forEach(d => { const b = byDay[d]; ["Simas", "Benas", "Other", "all", "rep"].forEach(k => { wk[k] += b[k]; }); ["Simas", "Benas", "Other"].forEach(k => { wk.repS[k] += b.repS[k]; }); });
  /* positives per campaign in the 7 days: interested_leads, dated by when the interest was set (same as side.js fixOpp) */
  const pos = {}; let posAll = 0;
  (x.il || []).forEach(r => { const t = r.interest_changed_at || r.last_reply_at || r.created_at; if (!t || !r.campaign_id) return; const d = sendDay(t); if (d < x.d0 || d > x.sd) return; pos[r.campaign_id] = (pos[r.campaign_id] || 0) + 1; posAll++; });
  const sent7 = {}, rep7 = {}; (x.cd || []).forEach(r => { if (r.day < x.d0 || r.day > x.sd) return; sent7[r.campaign_id] = (sent7[r.campaign_id] || 0) + (+r.sent || 0); rep7[r.campaign_id] = (rep7[r.campaign_id] || 0) + (+r.replies || 0); });
  const C = (x.cl || []).map(c => ({ id: c.campaign_id, name: cName(c.name), aud: audOf(c.name), on: c.status === 1, s7: sent7[c.campaign_id] || 0, r7: rep7[c.campaign_id] || 0, p7: pos[c.campaign_id] || 0, sAll: +c.emails_sent || 0, pAll: +c.opportunities || 0 }));
  const shown = C.filter(c => c.on || c.s7 > 0).sort((a, b) => b.s7 - a.s7 || b.sAll - a.sAll);
  const AU = {}; C.forEach(c => { const a = (AU[c.aud] = AU[c.aud] || { name: c.aud, s7: 0, r7: 0, p7: 0, sAll: 0, pAll: 0, n: 0, on: 0 }); a.s7 += c.s7; a.r7 += c.r7; a.p7 += c.p7; a.sAll += c.sAll; a.pAll += c.pAll; a.n++; a.on += c.on ? 1 : 0; });
  const aud = Object.values(AU).sort((a, b) => b.sAll - a.sAll);
  const inst = x.sync.find(s => s.name === "instantly"), tg = x.sync.find(s => s.name === "new_lead_target");
  const M = window.BEJU_METRICS, target = M && M.parseTarget ? M.parseTarget(tg).value : (tg && parseInt(String(tg.detail || ""), 10) > 0 ? parseInt(tg.detail, 10) : null);
  return { days, byDay, today: byDay[x.sd], wk, posAll, shown, hidden: C.length - shown.length, aud, inst, tg, target };
}
function viewOverview(x, A) {
  const { esc, dLabel } = A, o = overviewModel(x), T = o.today, P = x.push, ibOk = Array.isArray(x.ib);
  const split = (b, k = "") => `Simas ${N(b.Simas)} · Benas ${N(b.Benas)}${b.Other ? ` · other inboxes ${N(b.Other)}` : ""}${k}`;
  const k1 = kpi(A, "send", "Emails sent today", ibOk ? N(T.all) : "—", ibOk ? [split(T), `${N(T.nl)} were first emails to new leads`] : ["Inbox numbers not read."]);
  const k2 = kpi(A, "chart", "Emails sent, 7 days", ibOk ? N(o.wk.all) : "—", ibOk ? [split(o.wk)] : ["Inbox numbers not read."]);
  const k3 = kpi(A, "reply", "Replies, 7 days", ibOk ? N(o.wk.rep) : "—", [ibOk ? `Simas ${N(o.wk.repS.Simas)} · Benas ${N(o.wk.repS.Benas)}${o.wk.repS.Other ? ` · other ${N(o.wk.repS.Other)}` : ""}` : "Inbox numbers not read.",
    Array.isArray(x.il) ? `${N(o.posAll)} positive · ${per100(o.posAll, o.wk.all)} per 100 sent` : "Positive replies not read."]);
  const k4 = kpi(A, "users", "Leads pushed today", P ? N(P.today.all) : "—", [P ? `Simas ${N(P.today.simas)} · Benas ${N(P.today.benas)}${P.today.unattributed ? ` · unknown ${N(P.today.unattributed)}` : ""}` : "Push ledger not read.",
    o.target ? `Target ${N(o.target)} a day${P ? ` · ${pct(P.today.all, o.target)} of it` : ""}` : "Target unknown: the target job has not written it.",
    ...(o.tg && o.tg.ok === false ? [`<span class="ot-bad">Target job: last run FAILED · ran ${A.esc(ago(o.tg.ran_at))}</span>`] : [])]);
  const dayRow = d => { const b = o.byDay[d]; return `<tr><td><b>${esc(d === x.sd ? "Today" : dLabel(d))}</b></td><td>${N(b.Simas)}</td><td>${N(b.Benas)}</td><td>${N(b.Other)}</td><td><b>${N(b.all)}</b></td><td>${N(b.nl)}</td><td>${N(b.rep)}</td></tr>`; };
  const days = ibOk ? `<div class="hb-scroll"><table class="hb-tbl ot-tbl"><thead><tr><th>Day</th><th>Simas</th><th>Benas</th><th>Other</th><th>All sent</th><th>New leads</th><th>Replies</th></tr></thead><tbody>${o.days.slice().reverse().map(dayRow).join("")}</tbody></table></div>` : empty(A, "Inbox numbers not read.");
  const rate = (n, d) => `<span class="ot-rate${d < FEW ? " few" : ""}"${d < FEW ? ` title="Under ${FEW} emails sent: too few to trust"` : ""}>${per100(n, d)}</span>`;
  const audT = o.aud.length ? `<div class="hb-scroll"><table class="hb-tbl ot-tbl"><thead><tr><th>Audience</th><th>Sent, 7 d</th><th>Positive, 7 d</th><th>Per 100, 7 d</th><th>Sent, all time</th><th>Positive, all time</th><th>Per 100, all time</th></tr></thead><tbody>${o.aud.map(a => `<tr><td><b>${esc(a.name)}</b><small>${N(a.n)} campaign${a.n === 1 ? "" : "s"}, ${N(a.on)} sending</small></td><td>${N(a.s7)}</td><td>${N(a.p7)}</td><td>${rate(a.p7, a.s7)}</td><td>${N(a.sAll)}</td><td>${N(a.pAll)}</td><td>${rate(a.pAll, a.sAll)}</td></tr>`).join("")}</tbody></table></div>` : empty(A, "Campaign totals not read.");
  const campT = o.shown.length ? `<div class="hb-scroll"><table class="hb-tbl ot-tbl"><thead><tr><th>Campaign</th><th>Sent, 7 d</th><th>Replies, 7 d</th><th>Positive, 7 d</th><th>Per 100, 7 d</th><th>Per 100, all time</th></tr></thead><tbody>${o.shown.map(c => `<tr><td><b>${esc(c.name)}</b><small>${esc(c.aud)}${c.on ? "" : " · not sending now"}</small></td><td>${N(c.s7)}</td><td>${N(c.r7)}</td><td>${N(c.p7)}</td><td>${rate(c.p7, c.s7)}</td><td>${rate(c.pAll, c.sAll)}</td></tr>`).join("")}</tbody></table></div>${o.hidden ? `<p class="rl-foot">${N(o.hidden)} paused or finished campaigns with no sends in 7 days are not shown. <a href="?p=email" data-hb-p="email">All campaigns</a></p>` : ""}` : empty(A, Array.isArray(x.cl) ? "No campaign is sending." : "Campaign totals not read.");
  const tg = o.tg;
  return `<div class="rl-wrap ot-wrap">
    <div class="rl-kpis rl-k4">${k1}${k2}${k3}${k4}</div>
    ${card("Sent per day, by side", days, `<span class="rl-kc">last 7 days · Instantly day (US Central)</span>`)}
    ${card("Positive replies per 100 sent, by audience", audT, `<a class="rl-kc" href="?p=sources" data-hb-p="sources">Lead sources</a>`)}
    ${card("Positive replies per 100 sent, by campaign", campT, `<a class="rl-kc" href="?p=email" data-hb-p="email">Email campaigns</a>`)}
    <p class="rl-foot">Emails and replies: Instantly, per inbox (side = inbox name: simas@ and simon@ are Simas, ben@ and benas@ are Benas)${o.inst ? `, synced ${esc(ago(o.inst.ran_at))}` : ""}. Positive = a reply marked interested in Instantly: the 7-day columns count interested leads by the day they were marked, the all-time columns use Instantly's campaign totals. Grey rates have under ${FEW} emails behind them. Leads pushed: the push ledger, same as Today. Target: ${tg ? `the target job, ran ${esc(ago(tg.ran_at))}${tg.ok === false ? ", last run FAILED" : ""}` : "not written yet"}.</p>
  </div>`;
}

/* ================= Lead sources ================= */
async function loadSources(A) {
  const L = await A.sb().rpc("crm_lead_sources").then(ok, () => null);
  return { L: Array.isArray(L) ? L : null, at: Date.now() };
}
function viewSources(x, A) {
  const { esc } = A, L = x.L;
  if (!L) return `<div class="rl-wrap">${card("Lead sources", empty(A, "Lead sources could not be read. Sign in again, then retry."))}</div>`;
  if (!L.length) return `<div class="rl-wrap">${card("Lead sources", empty(A, "No pushed leads yet."))}</div>`;
  const tot = L.reduce((a, r) => ({ leads: a.leads + (+r.leads || 0), replied: a.replied + (+r.replied || 0), paid: a.paid + (+r.paid || 0) }), { leads: 0, replied: 0, paid: 0 });
  const R = 15.915, C = 100; let off = 0;
  const arcs = L.map((r, i) => { const pc = 100 * r.leads / (tot.leads || 1), len = Math.max(0, pc - .6), a = `<circle r="${R}" cx="21" cy="21" fill="none" class="rl-s${i % 7}" stroke-width="6" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(25 - off).toFixed(2)}"></circle>`; off += pc; return a; }).join("");
  const donut = `<div class="rl-src ot-src"><svg viewBox="0 0 42 42" class="rl-donut ot-donut" role="img" aria-label="Pushed leads by audience">${arcs}<text x="21" y="20.5" text-anchor="middle" class="rl-dn">${nf.format(tot.leads)}</text><text x="21" y="25.5" text-anchor="middle" class="rl-dl2">leads</text></svg>
    <ul class="rl-srcl">${L.map((r, i) => `<li><i class="rl-s${i % 7}"></i><b>${esc(r.name)}</b><span>${pct(r.leads, tot.leads)}</span><small>${N(r.leads)} leads · ${N(r.replied)} replied · ${N(r.paid)} paid</small></li>`).join("")}</ul></div>`;
  const best = L.filter(r => r.leads >= 300 && r.paid > 0).sort((a, b) => b.paid / b.leads - a.paid / a.leads)[0];
  const row = (r, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><td><b>${esc(r.name)}</b></td><td>${N(r.leads)}</td><td>${pct(r.leads, tot.leads)}</td><td>${N(r.replied)}</td><td>${per100(r.replied, r.leads)}</td><td>${N(r.paid)}</td><td>${per100(10 * r.paid, r.leads)}</td><td>${r.paid ? N(Math.round(r.leads / r.paid)) : "—"}</td><td>${r.replied ? pct(r.paid, r.replied) : "—"}</td></tr>`;
  const table = `<div class="hb-scroll"><table class="hb-tbl ot-tbl"><thead><tr><th>Audience</th><th>Leads</th><th>Share</th><th>Replied</th><th>Replied per 100</th><th>Paid</th><th>Paid per 1,000</th><th>Leads per payer</th><th>Replied → paid</th></tr></thead><tbody>${L.map(r => row(r)).join("")}${row({ name: "All audiences", ...tot }, "ot-tot")}</tbody></table></div>`;
  return `<div class="rl-wrap ot-wrap">
    <div class="rl-kpis rl-k4">
      ${kpi(A, "users", "Leads pushed, all time", N(tot.leads), [`${N(L.length)} audiences`])}
      ${kpi(A, "reply", "Replied", N(tot.replied), [`${per100(tot.replied, tot.leads)} per 100 leads`])}
      ${kpi(A, "cash", "Became clients", N(tot.paid), [`${per100(10 * tot.paid, tot.leads)} per 1,000 leads`])}
      ${kpi(A, "star", "Best audience", best ? esc(best.name) : "—", [best ? `${N(Math.round(best.leads / best.paid))} leads per payer (audiences with 300+ leads)` : "No audience with 300+ leads has a payer yet."])}
    </div>
    ${card("Leads by audience", donut, `<span class="rl-kc">all time</span>`, "ot-srcc")}
    ${card("Reply and paid rates by audience", table)}
    <p class="rl-foot">Leads = every lead email pushed into a campaign, counted once, in the audience of its first campaign. Replied = sent a reply that needed an answer (auto-replies do not count). Paid = that email is on a client. Every lead came from cold email; referrals and inbound are not tracked yet. Read ${esc(ago(x.at))}.</p>
  </div>`;
}

P.outreach = { title: "Outreach", head: ["Outreach", "Emails sent, replies and leads pushed, by founder. Positive replies per 100 sent, by audience and campaign."],
  src: d => d && d.sync ? (s => s ? ["Instantly + push ledger", s.ran_at] : ["Instantly + push ledger", null])(d.sync.find(r => r.name === "instantly")) : null,
  load: loadOverview, view: viewOverview };
P.sources = { title: "Lead sources", head: ["Lead sources", "Every lead we pushed, by audience: how many replied and how many paid."],
  src: d => d ? ["Push ledger, replies, clients", null] : null,
  load: loadSources, view: viewSources };
})();
