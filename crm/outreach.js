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
/* 12-19 round 4: design system (DS.md). One headline, one number, at most one short muted line; long text behind (i). */
const IC = n => window.BEJU_ICON ? window.BEJU_ICON(n) : "";
const LG = (n, s = 16) => window.BEJU_LOGO ? window.BEJU_LOGO(n, s, false) : "";
const hl = (A, o) => `<div class="ds-card ds-headline" data-tone="${o.tone || "info"}"${o.tilt === false ? "" : " data-tilt=\"3\""}><span class="ds-hl-label"><i class="ds-ico" data-tone="${o.tone || "info"}">${IC(o.icon)}</i><span>${A.esc(o.label)}</span>${o.logo ? `<span class="r4-lg">${o.logo}</span>` : ""}</span>
  <b class="ds-hl-num${o.num === "—" ? " ds-missing" : ""}"${o.key ? ` data-count="${o.key}"` : ""}>${o.num}</b><span class="ds-hl-foot">${o.sub ? `<span class="ds-hl-sub">${o.sub}</span>` : ""}</span></div>`;
const info = (A, ps) => `<details class="ds-drop is-right r4-info"><summary aria-label="How this is counted"><i class="r4-i" aria-hidden="true">i</i></summary><div class="ds-drop-pop">${ps.map(p => `<p>${p}</p>`).join("")}</div></details>`;
const card = (title, body, right = "", cls = "", icon = "chart", tone = "info") => `<section class="ds-card${cls ? " " + cls : ""}"><header class="ds-card-h"><i class="ds-ico" data-tone="${tone}">${icon.startsWith("<") ? icon : IC(icon)}</i><h2>${title}</h2>${right}</header>${body}</section>`;
const empty = (A, t) => `<div class="ds-empty"><i class="ds-ico lg" data-tone="neutral">${IC("search")}</i><b>${A.esc(t)}</b></div>`;
const ok = r => r && !r.error ? r.data : null;
/* a wide table's side-scroller: a named region that takes keyboard focus, so arrow keys can scroll it (r5 #35) */
const scr = (A, label, html) => `<div class="r4-scroll" tabindex="0" role="region" aria-label="${A.esc(label)}">${html}</div>`;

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
  /* r3 #32: sends and positives Instantly counted per inbox but not per campaign (or for a campaign not in campaign_live) */
  const cS = C.reduce((a, c) => a + c.s7, 0), cP = C.reduce((a, c) => a + c.p7, 0), cR = C.reduce((a, c) => a + c.r7, 0);
  const un = Array.isArray(x.ib) && Array.isArray(x.cd) && Array.isArray(x.cl) ? { s7: Math.max(0, wk.all - cS), r7: Math.max(0, wk.rep - cR), p7: Math.max(0, posAll - cP) } : null;
  const inst = x.sync.find(s => s.name === "instantly"), tg = x.sync.find(s => s.name === "new_lead_target");
  const M = window.BEJU_METRICS, target = M && M.parseTarget ? M.parseTarget(tg).value : (tg && parseInt(String(tg.detail || ""), 10) > 0 ? parseInt(tg.detail, 10) : null);
  /* r4 #15: positives / replies of campaigns not listed (stopped, nothing sent in 7 d) get their own row, so the campaign table adds up too */
  const hid = C.filter(c => !shown.includes(c)), old = { s7: hid.reduce((a, c) => a + c.s7, 0), r7: hid.reduce((a, c) => a + c.r7, 0), p7: hid.reduce((a, c) => a + c.p7, 0) };
  return { days, byDay, today: byDay[x.sd], wk, posAll, un, old, shown, hidden: C.length - shown.length, aud, inst, tg, target };
}
function viewOverview(x, A) {
  const { esc, dLabel } = A, o = overviewModel(x), T = o.today, P = x.push, ibOk = Array.isArray(x.ib), ilOk = Array.isArray(x.il);
  const tgBad = o.tg && o.tg.ok === false;
  const heads = `<div class="ds-hrow" data-stagger>
    ${hl(A, { icon: "send", tone: "info", label: `Sent ${dLabel(x.sd)} (US)`, num: ibOk ? N(T.all) : "—", key: "ot.sent", sub: ibOk ? `${N(o.wk.all)} in 7 days` : "Instantly numbers not read" })}
    ${hl(A, { icon: "mail", tone: "accent", label: "Replies, 7 d", num: ibOk ? N(o.wk.rep) : "—", key: "ot.rep", sub: ilOk ? `${N(o.posAll)} positive` : "Positive replies not read" })}
    ${hl(A, { icon: "users", tone: tgBad ? "watch" : "teal", label: "Pushed today", num: P ? N(P.today.all) : "—", key: "ot.push", sub: tgBad ? `<span class="r4-bad">Target job failed</span>` : o.target ? `${pct(P ? P.today.all : 0, o.target)} of ${N(o.target)} target` : "No target set" })}
    ${hl(A, { icon: "star", tone: "ok", label: "Positive per 100 sent", num: ibOk && ilOk ? per100(o.posAll, o.wk.all) : "—", key: "ot.p100", sub: "last 7 days" })}
  </div>`;
  /* lead funnel per side: scraped -> pushed -> emailed (rpc crm_push_counts -> funnel, view lead_funnel_daily) */
  const F = P && P.funnel && P.funnel.today ? P.funnel : null;
  const sides = F ? ["simas", "benas", "unknown"].filter(k => k !== "unknown" || ["scraped", "pushed", "emailed"].some(m => +((F.today[k] || {})[m]) > 0)) : [];
  const SN = { simas: "Simas", benas: "Benas", unknown: "Not known" };
  const fRow = k => { const t = F.today[k] || {}; return `<tr><td><span class="r4-name"><i class="r4-side" data-s="${k === "unknown" ? "unknown" : SN[k]}">${SN[k][0]}</i><span>${SN[k]}</span></span></td><td>${N(+t.scraped || 0)}</td><td>${N(+t.pushed || 0)}</td><td>${N(+t.emailed || 0)}</td></tr>`; };
  const sum = m => sides.reduce((a, k) => a + (+((F.today[k] || {})[m]) || 0), 0);
  const funnel = F ? scr(A, "Lead funnel today, scrolls sideways", `<table class="r4-tbl r4-fun"><thead><tr><th>Side</th><th>${IC("search")}Scraped</th><th>${LG("instantly", 14)}Pushed</th><th>${IC("send")}Leads emailed</th></tr></thead><tbody>${sides.map(fRow).join("")}<tr class="r4-tot"><td>Both</td><td>${N(sum("scraped"))}</td><td>${N(sum("pushed"))}</td><td>${N(sum("emailed"))}</td></tr></tbody></table>`)
    : empty(A, P ? "No scraped / emailed numbers yet today" : "Push ledger not read");
  const dayRow = d => { const b = o.byDay[d]; return `<tr><td>${esc(dLabel(d))}${d === x.sd ? ` <small class="r4-us">US day</small>` : ""}</td><td>${N(b.Simas)}</td><td>${N(b.Benas)}</td><td>${N(b.Other)}</td><td><b>${N(b.all)}</b></td><td>${N(b.rep)}</td></tr>`; };
  const days = ibOk ? scr(A, "Sent per day, scrolls sideways", `<table class="r4-tbl"><thead><tr><th>Day</th><th><i class="r4-side" data-s="Simas">S</i></th><th><i class="r4-side" data-s="Benas">B</i></th><th>Other</th><th>All sent</th><th>Replies</th></tr></thead><tbody>${o.days.slice().reverse().map(dayRow).join("")}</tbody></table>`) : empty(A, "Instantly numbers not read");
  const rate = (n, d) => `<span class="${d < FEW ? "few" : ""}">${per100(n, d)}</span>`;
  /* the sends no campaign row holds, so the rows add up to "Sent, 7 d" (r3 #32). n = 5: the audience table, 4: the campaign table (with replies) */
  const U = o.un, unRow = n => U && (U.s7 > 0 || U.p7 > 0) ? `<tr class="r4-un"><td><span class="r4-name"><i class="ds-dot" data-tone="neutral"></i><span>Unmatched sends</span></span></td><td>${N(U.s7)}</td>${n === 4 ? `<td class="ds-hide-phone">${N(U.r7)}</td>` : ""}<td>${N(U.p7)}</td><td>${rate(U.p7, U.s7)}</td>${n === 5 ? `<td class="ds-hide-phone">—</td>` : ""}</tr>` : "";
  const audT = o.aud.length ? scr(A, "Positive replies by audience, scrolls sideways", `<table class="r4-tbl"><thead><tr><th>Audience</th><th>Sent, 7 d</th><th>Positive, 7 d</th><th>Per 100 sent, 7 d</th><th class="ds-hide-phone">Per 100 sent, all time</th></tr></thead><tbody>${o.aud.map(a => `<tr><td><span class="r4-name"><i class="ds-dot" data-tone="${a.on ? "ok" : "neutral"}"></i><span>${esc(a.name)}</span></span></td><td>${N(a.s7)}</td><td>${N(a.p7)}</td><td>${rate(a.p7, a.s7)}</td><td class="ds-hide-phone">${rate(a.pAll, a.sAll)}</td></tr>`).join("")}${unRow(5)}</tbody></table>`) : empty(A, "Campaign totals not read");
  const campT = o.shown.length ? scr(A, "Campaigns, last 7 days, scrolls sideways", `<table class="r4-tbl"><thead><tr><th>Campaign</th><th>Sent, 7 d</th><th class="ds-hide-phone">Replies, 7 d</th><th>Positive, 7 d</th><th>Per 100 sent, 7 d</th></tr></thead><tbody>${o.shown.map(c => `<tr><td><span class="r4-name"><i class="ds-dot" data-tone="${c.on ? "ok" : "neutral"}"></i><span>${esc(c.name)}</span></span></td><td>${N(c.s7)}</td><td class="ds-hide-phone">${N(c.r7)}</td><td>${N(c.p7)}</td><td>${rate(c.p7, c.s7)}</td></tr>`).join("")}${o.old.r7 > 0 || o.old.p7 > 0 ? `<tr class="r4-un"><td><span class="r4-name"><i class="ds-dot" data-tone="neutral"></i><span>Older campaigns, not sending</span></span></td><td>${N(o.old.s7)}</td><td class="ds-hide-phone">${N(o.old.r7)}</td><td>${N(o.old.p7)}</td><td>${rate(o.old.p7, o.old.s7)}</td></tr>` : ""}${unRow(4)}</tbody></table>`) : empty(A, Array.isArray(x.cl) ? "No campaign is sending" : "Campaign totals not read");
  const tg = o.tg;
  const why = info(A, [`Emails and replies come from Instantly, per inbox${o.inst ? `, synced ${esc(ago(o.inst.ran_at))}` : ""}. The side is the inbox name: simas@ and simon@ are Simas, ben@ and benas@ are Benas. Days are Instantly days (US Central).`,
    `Positive = a reply marked interested in Instantly, counted on the day it was marked. Grey rates have under ${FEW} emails behind them.`,
    `Sent counts every email, follow-ups too. The lead funnel counts leads: Leads emailed = leads who got an email. "Unmatched sends" = sends and positives Instantly gave per inbox but not per campaign; "Older campaigns" = replies to campaigns that no longer send. So the tables add up to the 7-day total.`,
    `Leads pushed: the push ledger, same as Today. It counts every push, so an email pushed twice counts twice; Lead sources counts each email once. Target: ${tg ? `the target job, ran ${esc(ago(tg.ran_at))}${tg.ok === false ? ", last run failed" : ""}` : "not written yet"}.`]);
  return `<div class="ds-page r4-pg r4-ot">
    ${heads}
    <div class="r4-two">
      ${card("Lead funnel today", funnel, `<span class="r4-kc">${P ? `${N(P.total.all)} pushes, with repeats` : ""}</span>`, "", "journey", "teal")}
      ${card("Sent per day", days, why, "", LG("instantly", 18), "neutral")}
    </div>
    ${card("Positive replies by audience", audT, `<a class="r4-kc" href="?p=sources" data-hb-p="sources">Lead sources</a>`, "", "users", "pink")}
    ${card(`Campaigns, last 7 days <span class="ds-count">${N(o.shown.length)}</span>`, campT, `<a class="r4-kc" href="?p=email" data-hb-p="email">All ${N(o.shown.length + o.hidden)}</a>${info(A, ["Positive, 7 d = replies marked interested in the last 7 days. The email they answered can be older, so a row can show positives with 0 sent or 0 replies this week."])}`, "", "send", "accent")}
  </div>`;
}

/* ================= Lead sources ================= */
async function loadSources(A) {
  const sb = A.sb(), [L, push] = await Promise.all([sb.rpc("crm_lead_sources").then(ok, () => null), sb.rpc("crm_push_counts").then(ok, () => null)]);
  return { L: Array.isArray(L) ? L : null, pushes: push && push.total ? +push.total.all : null, at: Date.now() };
}
function viewSources(x, A) {
  const { esc } = A, L = x.L;
  if (!L) return `<div class="ds-page">${card("Lead sources", empty(A, "Lead sources could not be read. Sign in again, then retry."), "", "", "users", "pink")}</div>`;
  if (!L.length) return `<div class="ds-page">${card("Lead sources", empty(A, "No pushed leads yet"), "", "", "users", "pink")}</div>`;
  const tot = L.reduce((a, r) => ({ leads: a.leads + (+r.leads || 0), replied: a.replied + (+r.replied || 0), paid: a.paid + (+r.paid || 0) }), { leads: 0, replied: 0, paid: 0 });
  const R = 15.915, C = 100; let off = 0;
  const arcs = L.map((r, i) => { const pc = 100 * r.leads / (tot.leads || 1), len = Math.max(0, pc - .6), a = `<circle r="${R}" cx="21" cy="21" fill="none" class="rl-s${i % 7}" stroke-width="6" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(25 - off).toFixed(2)}"></circle>`; off += pc; return a; }).join("");
  const donut = `<div class="rl-src ot-src"><svg viewBox="0 0 42 42" class="rl-donut ot-donut" role="img" aria-label="Pushed leads by audience">${arcs}<text x="21" y="20.5" text-anchor="middle" class="rl-dn">${nf.format(tot.leads)}</text><text x="21" y="25.5" text-anchor="middle" class="rl-dl2">leads</text></svg>
    <ul class="rl-srcl">${L.map((r, i) => `<li><i class="rl-s${i % 7}"></i><b>${esc(r.name)}</b><span>${pct(r.leads, tot.leads)}</span></li>`).join("")}</ul></div>`;
  const best = L.filter(r => r.leads >= 300 && r.paid > 0).sort((a, b) => b.paid / b.leads - a.paid / a.leads)[0];
  const row = (r, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><td>${esc(r.name)}</td><td>${N(r.leads)}</td><td>${N(r.replied)}</td><td>${per100(r.replied, r.leads)}</td><td><b>${N(r.paid)}</b></td><td>${r.paid ? N(Math.round(r.leads / r.paid)) : "—"}</td></tr>`;
  const table = scr(A, "Reply and paid rates, scrolls sideways", `<table class="r4-tbl"><thead><tr><th>Audience</th><th>Leads</th><th>Replied</th><th>Per 100 leads</th><th>Paid</th><th>Leads per payer</th></tr></thead><tbody>${L.map(r => row(r)).join("")}${row({ name: "All audiences", ...tot }, "r4-tot")}</tbody></table>`);
  const why = info(A, [`Leads = every lead email pushed into a campaign, counted once, in the audience of its first campaign.${x.pushes != null ? ` The push ledger on Outreach counts every push (${N(x.pushes)}), so it is higher when an email was pushed more than once.` : ""}`, "Replied = sent a reply that needed an answer (auto-replies do not count). Paid = that email is on a client.", `Every lead came from cold email; referrals and inbound are not tracked yet. Read ${esc(ago(x.at))}.`]);
  return `<div class="ds-page r4-pg r4-ot">
    <div class="ds-hrow" data-stagger>
      ${hl(A, { icon: "users", tone: "teal", label: "Leads pushed", num: N(tot.leads), key: "src.leads", sub: "each email once, all time" })}
      ${hl(A, { icon: "mail", tone: "accent", label: "Replied", num: N(tot.replied), key: "src.rep", sub: `${per100(tot.replied, tot.leads)} per 100 leads` })}
      ${hl(A, { icon: "money", tone: "money", label: "Became clients", num: N(tot.paid), key: "src.paid", sub: `${per100(10 * tot.paid, tot.leads)} per 1,000 leads` })}
      ${hl(A, { icon: "star", tone: "ok", label: "Best audience", num: best ? `<span class="r4-hl-txt">${esc(best.name)}</span>` : "—", sub: best ? `${N(Math.round(best.leads / best.paid))} leads per payer` : "No audience with 300+ leads has paid yet" })}
    </div>
    ${card("Reply and paid rates", table, why, "", "chart", "money")}
    ${card("Leads by audience", donut, `<span class="r4-kc">all time</span>`, "ot-srcc", "users", "pink")}
  </div>`;
}

P.outreach = { title: "Outreach", head: ["Outreach", "Emails, replies and leads, by side."],
  src: d => d && d.sync ? (s => s ? ["Instantly + push ledger", s.ran_at] : ["Instantly + push ledger", null])(d.sync.find(r => r.name === "instantly")) : null,
  load: loadOverview, view: viewOverview };
P.sources = { title: "Lead sources", head: ["Lead sources", "Which audiences reply and pay."],
  src: d => d ? ["Push ledger, replies, clients", null] : null,
  load: loadSources, view: viewSources };
})();
