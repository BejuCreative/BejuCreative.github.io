/* BEJÚ founder CRM, redesign round 2 (SIMAS 12-19, the "Halden Build" reel, docs/CRM-GLOSSARY.md).
   The business screens. Each answers one question (its page subtitle):
     ?p=overview            Today       what needs doing now
     ?p=jobs                Jobs        where every job is, by stage (New lead → … → Renewal due)
     ?p=job&id=…            a job       one lead / order / renewal, with its emails, stage log and payments
     ?p=clientlist          Clients     who we work for, and who needs something
     ?p=client&c=<uuid>     a client    obligations, orders, deliveries, payments, emails
     ?p=money               Money       what came in, what is unpaid, MRR against $10k a month
     ?p=calendar            Calendar    calls, posting slots and delivery dates, next 14 days
   ONE snapshot (snap) is read once a minute and ONE function (BEJU_METRICS.ops in metrics.js) turns it into every number, so the same
   number is the same everywhere. Each number carries data-m="key"; tests/crm-numbers.check.cjs fails if two screens disagree.
   EDITS (12-19, SIMAS "CRUD"): founders create / edit / archive real rows inline (small Edit / Save links, no pop-ups). Writes go through
   RLS (clients, tasks) or the crm_* RPCs (payments, orders, obligations, leads), which re-check founder + 2-step and validate on the
   server (Beju Dashboard sql/crm_crud_1219.sql). Every founder write lands in audit_log (Activity log). "Archive" / "Void" / "Cancel" are
   soft and come with Undo; nothing is hard-deleted. Nothing here sends anything to anyone.
   No inline styles (CSP): bar widths are hb-wNN classes. Loads after hub.js, before side.js. */
(() => {
"use strict";
const CFG = window.BEJU_CRM || {}, TZ = CFG.timezone || "Europe/Vilnius", GOAL = +CFG.monthlyGoal || 10000, DAY = 864e5;
const M = () => window.BEJU_METRICS;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = t => t ? +new Date(t) : 0;
const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const usd = v => "$" + nf.format(Math.round(+v || 0));
const lc = s => String(s || "").trim().toLowerCase();
const hrs = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} d`;
const age = t => t ? hrs(Math.abs(Date.now() - t) / 36e5) : "";
const ago = t => { if (!t) return "never"; const h = (Date.now() - ms(t)) / 36e5; return h < 0 ? "in " + hrs(-h) : h < 0.02 ? "just now" : hrs(h) + " ago"; };
const vDate = t => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const hm = t => t ? new Date(t).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "";
const dmy = t => t ? new Date(t).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" }) : "—";
const dayName = t => new Date(t).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const safe = u => /^https:\/\//i.test(u || "") ? u : "";
const must = r => { if (r.error) throw r.error; return r.data; };
const w5 = p => "hb-w" + Math.max(0, Math.min(100, Math.round((+p || 0) / 5) * 5));
const initials = s => { const w = String(s || "?").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/); return ((w[0] || "?")[0] + ((w[1] || w[0] || "")[w[1] ? 0 : 1] || "")).toUpperCase(); };
function vStart(ymd) {   // the UTC instant of Vilnius midnight on ymd
  const g = new Date(ymd + "T00:00:00Z"), p = {};
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(g).forEach(x => p[x.type] = x.value);
  return +g - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - +g);
}
const addD = (ymd, n) => new Date(Date.parse(ymd + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);

/* ---------- small view pieces (the reel's parts: tinted icon circle, big number, tiny caption; outline "Open"; black pill) ---------- */
const ic = (n, cls = "") => `<svg class="ic${cls ? " " + cls : ""}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const go = (p, label, extra = "", cls = "rl-open") => `<a class="${cls}" href="?p=${esc(p)}${extra ? "&amp;" + esc(extra) : ""}" data-hb-p="${esc(p)}"${extra ? ` data-hb-x="${esc(extra)}"` : ""}>${label}</a>`;
const pill = (href, label, icon, ext) => `<a class="rl-pill" href="${esc(href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ""}>${icon ? ic(icon) : ""}${esc(label)}</a>`;
const pillGo = (p, label, icon, extra = "") => `<a class="rl-pill" href="?p=${esc(p)}${extra ? "&amp;" + esc(extra) : ""}" data-hb-p="${esc(p)}"${extra ? ` data-hb-x="${esc(extra)}"` : ""}>${icon ? ic(icon) : ""}${esc(label)}</a>`;
const num = (key, text) => `<b class="rl-kv" data-m="${esc(key)}">${text}</b>`;
const kpi = (icon, tone, key, text, cap, opt = {}) => `<${opt.href ? `a href="${esc(opt.href)}" data-hb-p="${esc(opt.p)}"${opt.x ? ` data-hb-x="${esc(opt.x)}"` : ""}` : "div"} class="rl-kpi${opt.cls ? " " + opt.cls : ""}"><span class="rl-ico t-${tone}">${ic(icon)}</span>${num(key, text)}<small class="rl-kc">${cap}</small>${opt.bar != null ? `<span class="rl-bar"><i class="${w5(opt.bar)}"></i></span>` : ""}</${opt.href ? "a" : "div"}>`;
const kpiLink = (p, x = "") => ({ href: `?p=${p}${x ? "&" + x : ""}`, p, x });
const card = (title, body, right = "", cls = "") => `<section class="rl-card${cls ? " " + cls : ""}"><header class="rl-ch"><h2>${title}</h2>${right}</header>${body}</section>`;
const empty = t => `<p class="rl-empty">${esc(t)}</p>`;
const chip = (t, c = "") => `<span class="rl-chip${c ? " " + c : ""}">${esc(t)}</span>`;
const back = (p, label) => `<a class="rl-back" href="?p=${esc(p)}" data-hb-p="${esc(p)}">${ic("back")}${esc(label)}</a>`;
const STAGE_ICON = { new: ["mail", "blue"], replied: ["reply", "violet"], sample: ["video", "orange"], offer: ["send", "amber"], paid: ["cash", "green"], production: ["film", "teal"], delivered: ["check", "green"], renewal: ["refresh", "red"] };

/* ---------- ONE snapshot for every business screen (60 s) ---------- */
let SNAP = null, SNAP_AT = 0, SNAP_P = null;
const repliesReady = () => { const r = window.BEJU_CRM_REPLIES; return r && r.d && Array.isArray(r.d.replyWaitAll) ? r : null; };
const waitReplies = () => repliesReady() ? Promise.resolve() : new Promise(res => { const f = () => { if (repliesReady()) { removeEventListener("beju-crm:data", f); res(); } }; addEventListener("beju-crm:data", f); setTimeout(() => { removeEventListener("beju-crm:data", f); res(); }, 9000); });
async function readSnap(A) {
  const sb = A.sb(), now = Date.now(), d30 = new Date(now - 30 * DAY).toISOString(), from = new Date(vStart(vDate(now)) - DAY).toISOString();
  const [clients, orders, payments, retainers, scopes, oblOpen, oblRecent, calls, leadStage, pipeline, approvals, drafts, fathom, inboxDay, push] = await Promise.all([
    A.all("clients", "id,name,emails,show,drive_folder,notes,plan,ghl_contact_id,archived_at"),
    A.all("order_progress", "id,client_id,client,kind,status,bought,delivered,left_to_deliver,opened_at,period_end,last_delivery_at,expected_by_now,folder", q => q.neq("status", "legacy")),
    A.all("payments", "id,client_id,email,payer_name,amount,currency,package,paid_at,refunded,note,source,voided_at"),
    A.all("retainers", "id,email,name,amount,currency,interval,status,started_at,current_period_end,cancel_at_period_end,invoices_paid"),
    A.all("scopes", "slug,client,email,offer,amount,currency,monthly,sent_at,paid_at,status,url"),
    A.all("obligations", "id,client_id,kind,title,due_at,owner,status,done_at,note,proof", q => q.eq("status", "open")),
    A.all("obligations", "id,client_id,kind,title,due_at,owner,status,done_at,note,proof", q => q.in("status", ["done", "missed", "waived"]).gte("updated_at", d30)),
    A.all("calls", "uid,name,email,title,start_at,end_at,status,meet_url", q => q.gte("start_at", from)),
    A.all("lead_stage", "email,name,owner,stage,stage_since,last_contact_at", q => q.in("stage", ["replied", "engaged", "proposal", "committed"])),
    A.all("pipeline", "email,name,show,owner,status,yes_at,delivered_at,stage_changed_at,updated_at,drive_link,fu_stage"),
    A.all("approvals", "*", q => q.in("status", ["pending", "held"])).catch(() => null),
    A.all("drafts_waiting", "*").catch(() => null),
    A.all("fathom_followups", "id,lead_name,lead_email,slot_start,slot_text,meeting_title,approval_id,action", q => q.eq("action", "card")).catch(() => null),
    A.all("inbox_daily", "email,new_leads,sent", q => q.eq("day", vDate(now))).catch(() => null),
    sb.rpc("crm_push_counts").then(r => r.error ? null : r.data, () => null),   // 12-19: push_ledger counts, both founders (no emails)
  ]);
  await waitReplies();
  const R = repliesReady(), AP = window.BEJU_APPROVALS;
  const goes = approvals && AP ? AP.queue({ approvals, drafts, pipeline: (R && R.raw && R.raw.pipeline) || [] }).items.filter(x => x.status !== "held") : null;
  return { clients: clients.filter(c => !c.archived_at), archived: clients.filter(c => c.archived_at), orders, payments, retainers, scopes, inboxDay, push, fathom, obligations: oblOpen.concat(oblRecent), calls, leadStage, pipeline, goes,
    replies: R ? R.d.replyWaitAll.map(x => ({ email: x.email, name: x.name, due: x.due, detail: x.detail, owner: x.owner })) : null, at: now };
}
function snap(A, fresh) {
  if (!fresh && SNAP && Date.now() - SNAP_AT < 60000) return Promise.resolve(SNAP);
  if (SNAP_P) return SNAP_P;
  SNAP_P = readSnap(A).then(s => { SNAP = s; SNAP_AT = Date.now(); return s; }).finally(() => { SNAP_P = null; });
  return SNAP_P;
}
function model(S) {
  const now = Date.now(), t = vDate(now);
  const o = M().ops({ ...S, replies: S.replies || [], goes: S.goes || [] }, now, { dayOf: vDate, startToday: vStart(t), endToday: vStart(addD(t, 1)), goal: GOAL });
  o.repliesKnown = Array.isArray(S.replies); o.goesKnown = Array.isArray(S.goes); o.at = S.at; o.S = S;
  return o;
}
window.BEJU_OPS = { snap, model, readSnap };   // the check script and the menu meter read the same

/* ================= Today ================= */
function viewToday(S, A) {
  const o = model(S), now = Date.now(), t0 = vDate(now), endToday = vStart(addD(t0, 1)), D = (window.BEJU_CRM_REPLIES || {}).d || null;
  const firstReply = o.waiting.slice().sort((a, b) => ms(a.due) - ms(b.due))[0];
  const primary = firstReply ? pillGo("job", `Answer ${cut(firstReply.name || firstReply.email, 24)}`, "reply", "id=" + encodeURIComponent("lead:" + lc(firstReply.email)))
    : o.late.length ? pillGo("obligations", "Open what is late", "alert") : pillGo("jobs", "Open the jobs board", "board");

  /* 1. leads emailed today: Instantly's per-inbox count of NEW leads emailed today, split by the inbox's side (simas@/simon@ vs ben@/benas@) */
  const side = e => { const l = lc(e).split("@")[0]; return /^(simas|simon)/.test(l) ? "Simas" : /^(ben|benas)/.test(l) ? "Benas" : "Other"; };
  const byS = { Simas: 0, Benas: 0, Other: 0 }; (S.inboxDay || []).forEach(r => { byS[side(r.email)] += +r.new_leads || 0; });
  const emailed = byS.Simas + byS.Benas + byS.Other;
  const t1 = `<div class="rl-kpi rl-big"><span class="rl-ico t-n">${ic("send")}</span><small class="rl-kl">Leads emailed today</small>${S.inboxDay ? num("out.today", nf.format(emailed)) : num("out.today", "—")}
    <small class="rl-kc">Simas ${nf.format(byS.Simas)} · Benas ${nf.format(byS.Benas)}${byS.Other ? ` · other inboxes ${nf.format(byS.Other)}` : ""}</small>${D && D.goOut != null ? `<small class="rl-kc">Planned today: ${nf.format(D.goOut)}${D.target ? ` of ${nf.format(D.target)}` : ""}</small>` : ""}</div>`;
  /* 2. new leads: pushed into campaigns today (lead_adds), and every lead loaded so far (campaign totals, same as the old home) */
  /* 12-19: ONE source, push_ledger (every lead email pushed to Instantly, with the founder's side). Side unknown = "not yet attributed". */
  /* 12-19b: source = push_ledger_daily (hub view). Sides simas / benas; anything else = "unknown" (pusher not proven yet). A side with 0 shows "—". Keys feed the numbers check. */
  const P = S.push, sv = (k, v) => `<span data-m="${k}">${v ? nf.format(v) : "—"}</span>`, split = (x, w) => `Simas ${sv(`leads.${w}.simas`, x.simas)} · Benas ${sv(`leads.${w}.benas`, x.benas)} · unknown ${sv(`leads.${w}.unknown`, x.unattributed)}`;
  const t2 = `<div class="rl-kpi rl-big"><span class="rl-ico t-n">${ic("users")}</span><small class="rl-kl">New leads today</small>${num("leads.today", P ? nf.format(P.today.all) : "—")}
    ${P ? `<small class="rl-kc">${split(P.today, "today")}</small>` : ""}<small class="rl-kc">New leads total: <b data-m="leads.total">${P ? nf.format(P.total.all) : "—"}</b></small>${P ? `<small class="rl-kc">${split(P.total, "total")}</small>` : `<small class="rl-kc">Push ledger not read.</small>`}</div>`;
  /* 3. calls today, each opens the lead */
  const callsToday = o.cal.filter(c => c.kind === "call" && c.at >= vStart(t0) && c.at < endToday).sort((a, b) => a.at - b.at);
  const t3 = `<div class="rl-kpi rl-big"><span class="rl-ico t-n">${ic("phone")}</span><small class="rl-kl">Calls booked today</small>${num("calls.today", nf.format(callsToday.length))}
    ${callsToday.length ? `<ul class="rl-mini">${callsToday.slice(0, 4).map(c => `<li>${c.email ? go("job", `${esc(hm(c.at))} ${esc(cut(c.title, 28))}`, "id=" + encodeURIComponent("lead:" + lc(c.email)), "rl-link") : `${esc(hm(c.at))} ${esc(cut(c.title, 28))}`}</li>`).join("")}</ul>` : `<small class="rl-kc">No calls today</small>`}</div>`;
  /* 4. important today: one line each, most urgent first */
  const imp = [];
  o.late.filter(x => x.kind !== "renewal").forEach(x => imp.push({ at: ms(x.due_at), late: true, t: `${cname(o, x.client_id)}: ${x.title}`, w: `late ${age(ms(x.due_at))}`, id: "obl:" + x.id }));
  o.videosDue.concat(o.postsDue).filter(x => ms(x.due_at) >= now).forEach(x => imp.push({ at: ms(x.due_at), t: `${cname(o, x.client_id)}: ${x.title}`, w: `today ${hm(x.due_at)}`, id: "obl:" + x.id }));
  o.renewals.filter(c => ms(c.due_at) < now + 7 * DAY).forEach(c => { const due = ms(c.due_at); imp.push({ at: due, late: due < now, t: `${cname(o, c.client_id)} renews`, w: due < now ? `late ${age(due)}` : `in ${age(due)}`, id: "obl:" + c.id }); });
  o.money.pastDue.forEach(r => imp.push({ at: ms(r.current_period_end) || now - DAY, late: true, t: `${r.name || r.email}: retainer charge failed`, w: usd(M().monthlyOf(r)), p: "money" }));
  o.money.unpaid.forEach(sc => imp.push({ at: ms(sc.sent_at), late: now - ms(sc.sent_at) > 7 * DAY, t: `${sc.client || sc.email}: offer not paid`, w: `${money(sc)} · ${age(ms(sc.sent_at))}`, id: sc.email ? "lead:" + lc(sc.email) : "", p: sc.email ? "" : "money" }));
  /* 12-19: a follow-up call agreed in a Fathom call (fathom_followups -> a card in Needs your OK). One plain line each; it opens the card, which has the Book link. */
  const ffBy = new Map((S.fathom || []).filter(f => f.approval_id).map(f => [String(f.approval_id), f]));
  const ffGoes = o.goes.filter(g => ffBy.has(String(g.approvalId))), otherGoes = o.goes.filter(g => !ffBy.has(String(g.approvalId)));
  ffGoes.forEach(g => { const f = ffBy.get(String(g.approvalId)), at = f.slot_start ? ms(f.slot_start) : 0;
    const when = at ? new Date(at).toLocaleString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", "") : (f.slot_text || "time not clear");
    imp.push({ at: 1, late: true, t: `${f.lead_name || f.lead_email || "A lead"} agreed a call ${when}: book it`, w: "Needs your OK", p: "approvals", x: "id=" + encodeURIComponent(String(g.approvalId)) }); });
  if (otherGoes.length) imp.push({ at: Math.min(...otherGoes.map(g => ms(g.at))), late: true, t: `${otherGoes.length} approval${otherGoes.length === 1 ? "" : "s"} waiting for a founder`, w: `oldest ${age(Math.min(...otherGoes.map(g => ms(g.at))))}`, p: "approvals", key: "goes.waiting", n: otherGoes.length });
  if (D && D.sampDue && D.sampDue.n) imp.push({ at: now - DAY, late: !!D.sampDue.late, t: `${D.sampDue.n} free sample${D.sampDue.n === 1 ? "" : "s"} to send`, w: D.sampDue.late ? `${D.sampDue.late} over a day old` : "today", p: "samples" });
  imp.sort((a, b) => (b.late ? 1 : 0) - (a.late ? 1 : 0) || a.at - b.at);
  const impLine = r => `<li class="${r.late ? "late" : ""}">${r.id ? `<a href="?p=job&amp;id=${esc(encodeURIComponent(r.id))}" data-hb-p="job" data-hb-x="id=${esc(encodeURIComponent(r.id))}">` : r.x ? `<a href="?p=${esc(r.p)}&amp;${esc(r.x)}" data-hb-p="${esc(r.p)}" data-hb-x="${esc(r.x)}">` : `<a href="?p=${esc(r.p)}" data-hb-p="${esc(r.p)}">`}<b>${esc(cut(r.t, 60))}</b><em>${esc(r.w)}</em></a></li>`;
  const t4 = `<div class="rl-kpi rl-big rl-imp"><span class="rl-ico t-${imp.some(r => r.late) ? "red" : "n"}">${ic("alert")}</span><small class="rl-kl">Important today</small>
    ${imp.length ? `<ul class="rl-mini">${imp.slice(0, 6).map(impLine).join("")}</ul>${imp.length > 6 ? `<small class="rl-kc">${imp.length - 6} more: ${go("calendar", "Calendar", "", "rl-link")} · ${go("money", "Money", "", "rl-link")} · ${go("samples", "Samples", "", "rl-link")}</small>` : ""}` : `<small class="rl-kc">Nothing urgent today.</small>`}</div>`;

  /* below: replies waiting, hot leads + follow-ups, in production, money */
  const leadRow = (email, name, sub, when, late) => `<li class="rl-row"><span class="rl-rb"><b>${esc(cut(name || email, 60))}</b>${sub ? `<small>${esc(cut(sub, 110))}</small>` : ""}</span><span class="rl-when${late ? " late" : ""}">${esc(when)}</span>${go("job", "Open", "id=" + encodeURIComponent("lead:" + lc(email)))}</li>`;
  const replies = card(`Replies waiting on us <i class="rl-cnt" data-m="replies.waiting">${o.repliesKnown ? o.n["replies.waiting"] : "—"}</i>`, !o.repliesKnown ? empty("Replies not read yet.")
    : o.waiting.length ? `<ul class="rl-rows">${o.waiting.slice().sort((a, b) => ms(a.due) - ms(b.due)).slice(0, 8).map(r => leadRow(r.email, r.name, r.detail, `waiting ${age(ms(r.due))}`, true)).join("")}</ul>` : empty("Nobody is waiting for a reply."));
  const hot = D && Array.isArray(D.hot) ? D.hot : null, fu = D && D.att ? D.att.overdue || [] : null;
  const hotCard = card(`Hot leads <i class="rl-cnt" data-m="leads.hot">${hot ? hot.length : "—"}</i>`, !hot ? empty("Not read yet.")
    : `${hot.length ? `<ul class="rl-rows">${hot.slice(0, 5).map(h => { const p = h.p || h; return leadRow(p.email, p.name, [p.status && p.status.toLowerCase(), p.owner].filter(Boolean).join(" · "), p.last_reply_at ? ago(p.last_reply_at) : ""); }).join("")}</ul>` : empty("No hot leads.")}
      ${fu ? `<p class="rl-foot"><b data-m="fu.overdue">${nf.format(fu.length)}</b> follow-ups are past their date.${D.close && D.close.med ? ` A deal takes about ${nf.format(D.close.med)} emails to close.` : ""} ${go("contacts", "All leads", "", "rl-link")}</p>` : ""}`, go("jobs", "Jobs board", "", "rl-link"));
  const prod = o.byStage.production || [];
  const prodCard = card(`In production <i class="rl-cnt" data-m="jobs.production">${prod.length}</i>`, prod.length ? `<ul class="rl-rows">${prod.slice(0, 6).map(c => `<li class="rl-row"><span class="rl-rb"><b>${esc(c.title)}</b><small>${nf.format(c.delivered || 0)}${c.bought != null ? " of " + nf.format(c.bought) : ""} delivered${c.behind ? ` · ${c.behind} behind` : ""}</small>${c.bought ? `<span class="rl-bar"><i class="${w5(100 * (c.delivered || 0) / c.bought)}"></i></span>` : ""}</span>${go("job", "Open", "id=" + encodeURIComponent(c.id))}</li>`).join("")}</ul>` : empty("No order in production."), go("jobs", "All jobs", "stage=production", "rl-link"));
  return `<div class="rl-wrap">
    <div class="rl-hello"><p>${esc(dayName(now))}</p>${primary}</div>
    <div class="rl-kpis rl-k4 rl-top4">${t1}${t2}${t3}${t4}</div>
    ${runCard(A)}
    <div class="rl-two">
      <div class="rl-col2">${replies}${hotCard}</div>
      <div class="rl-col2">${goalCard(o)}${srcCard(A)}${prodCard}</div>
    </div>
  </div>`;
}
function goalCard(o) {
  const m = o.money, pct = m.mrr != null ? 100 * m.mrr / GOAL : 0;
  return card("Monthly goal", m.mrr == null ? empty("Retainers could not be read.") : `<div class="rl-goal"><span class="rl-kc">Monthly recurring</span>${num("money.mrr", usd(m.mrr))}<small class="rl-kc">of $${Math.round(GOAL / 1000)}k a month · ${Math.round(pct)}%</small>
    <small class="rl-kc">Paid this month: ${num("money.month", usd(m.month))}${m.monthOther && m.monthOther.length ? ` + ${m.monthOther.length} in other currencies` : ""}</small>
    <span class="rl-bar big"><i class="${w5(pct)}"></i></span><p class="rl-foot">${usd(Math.max(0, GOAL - m.mrr))} a month still to find. ${m.live.length} live retainer${m.live.length === 1 ? "" : "s"}${m.ending.length ? `, ${m.ending.length} ending` : ""}.</p></div>`, go("money", "Money", "", "rl-link"), "rl-goalc");
}
/* 12-19: the whole email, not the 60-char preview. The quoted older mail under "On ... wrote:" is cut, since it is already in the list. */
const mailText = t => { const b = String(t.body || t.snippet || "").replace(/\r/g, ""); const q = b.search(/\n\s*(On .{4,200}wrote:|-{2,} ?Original Message|From: .+\nSent: )/i);
  return (q > 0 ? b.slice(0, q) : b).split("\n").filter(l => !/^\s*>/.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim() || "(empty)"; };
/* 12-19 Simas: "a square to see what is running right now", per founder: HQ, middleman, autopilot, video editor, scraper.
   Reads ai_jobs (the table every AI tab writes its status to, the same one Supervisor reads). Refreshes every 30 s while Today is open.
   No row for a tab = "Nothing reported", never a guess. */
const RUN_LANES = { simas: ["hub", "middleman", "autopilot", "video", "scraper", "build"], benas: ["hq", "middleman", "autopilot", "video"] };
const RUN_NAME = { hub: "HQ", hq: "HQ", middleman: "Middleman", autopilot: "Autopilot", video: "Video editor", scraper: "Scraper", build: "Build tabs" };
let RUN_T = 0;
function runCard(A) {
  clearTimeout(RUN_T); setTimeout(() => runPaint(A), 0);
  return card(`Running now`, `<div class="rl-run" id="rl-run"><p class="rl-empty">Reading what the AIs are doing…</p></div>`, `<span class="rl-kc" id="rl-run-at"></span>`, "rl-runc");
}
async function runPaint(A) {
  const box = document.getElementById("rl-run"); if (!box) return;
  if (document.hidden) { clearTimeout(RUN_T); RUN_T = setTimeout(() => runPaint(A), 30000); return; }
  const since = new Date(Date.now() - DAY).toISOString();
  let rows;
  try { const r = await A.sb().from("ai_jobs").select("side,lane,title,status,updated_at,last_line").or(`status.in.(queued,running),updated_at.gte.${since}`).order("updated_at", { ascending: false }).limit(300); rows = must(r); }
  catch (e) { if (document.getElementById("rl-run")) box.innerHTML = empty("Could not read the AI status just now. Trying again in 30 s."); rows = null; }
  if (rows) {
    const now = Date.now(), lane = (side, l) => rows.filter(j => (j.side || "simas") === side && (j.lane || "other") === l);
    const col = side => { const ls = RUN_LANES[side].concat([...new Set(rows.filter(j => (j.side || "simas") === side).map(j => j.lane || "other"))].filter(l => !RUN_LANES[side].includes(l)));
      return `<div class="rl-runcol"><h3>${side === "simas" ? "Simas" : "Benas"}</h3><ul class="rl-rows">${ls.map(l => {
        const js = lane(side, l), live = js.filter(j => j.status === "running"), run = live.filter(j => (now - ms(j.updated_at)) / 36e5 <= 2), quiet = live.filter(j => !run.includes(j)), q = js.filter(j => j.status === "queued"), bad = js.filter(j => j.status === "failed"), last = js[0];
        const st = run.length ? ["Working", "g"] : quiet.length ? [`Quiet ${ago(quiet[0].updated_at).replace(" ago", "")}`, ""] : bad.length && last && last.status === "failed" ? ["Failed", "r"] : q.length ? ["Queued", ""] : ["Idle", ""];
        const nm = j => j.title && j.title !== RUN_NAME[l] && j.title.toLowerCase() !== l ? j.title : "";
        const what = run.length ? run.map(nm).filter(Boolean).join(", ") : quiet.length ? `Started, no update since: ${quiet.map(nm).filter(Boolean).join(", ") || RUN_NAME[l] || l}` : q.length ? `${q.length} waiting: ${q.slice(0, 3).map(j => j.title).join(", ")}` : last ? `Last: ${last.title} (${last.status})` : "Nothing reported in 24 h";
        const sub = run[0] && run[0].last_line && !/\/Users\/|transcript:|\.jsonl|https?:\/\//i.test(run[0].last_line) ? run[0].last_line : "";
        return `<li class="rl-row"><span class="rl-rb"><b>${esc(RUN_NAME[l] || l)} <i class="rl-st ${st[1]}">${st[0]}</i></b>${what ? `<small>${esc(cut(what, 140))}</small>` : ""}${sub ? `<small>${esc(cut(sub, 140))}</small>` : ""}</span><span class="rl-when">${last ? esc(ago(last.updated_at)) : ""}</span></li>`; }).join("")}</ul></div>`; };
    const b2 = document.getElementById("rl-run"); if (!b2) return;
    b2.innerHTML = col("simas") + col("benas");
    const at = document.getElementById("rl-run-at"); if (at) at.textContent = "updated " + hm(now) + " · every 30 s";
  }
  clearTimeout(RUN_T); RUN_T = setTimeout(() => runPaint(A), 30000);
}
/* 12-19 Simas (CloseCRM "Lead sources" donut): every lead we pushed, by audience (the Instantly campaign), with who replied and who paid.
   crm_lead_sources(): founders only, counts only. Neutral shades: one accent, no category colours. */
function srcCard(A) {
  setTimeout(() => srcPaint(A), 0);
  return card("Lead sources", `<div id="rl-src"><p class="rl-empty">Reading lead sources…</p></div>`, `<span class="rl-kc">by audience · all time</span>`, "rl-srcc");
}
async function srcPaint(A) {
  const L = await A.sb().rpc("crm_lead_sources").then(r => r.error ? null : r.data, () => null), box = document.getElementById("rl-src"); if (!box) return;
  if (!Array.isArray(L) || !L.length) { box.innerHTML = empty("Lead sources not read yet."); return; }
  const tot = L.reduce((a, x) => a + x.leads, 0) || 1, R = 15.915, C = 100; let off = 0;
  const arcs = L.map((x, i) => { const pc = 100 * x.leads / tot, a = `<circle r="${R}" cx="21" cy="21" fill="none" class="rl-s${i % 7}" stroke-width="6" stroke-dasharray="${Math.max(0, pc - .6).toFixed(2)} ${(C - Math.max(0, pc - .6)).toFixed(2)}" stroke-dashoffset="${(25 - off).toFixed(2)}"></circle>`; off += pc; return a; }).join("");
  box.innerHTML = `<div class="rl-src"><svg viewBox="0 0 42 42" class="rl-donut" role="img" aria-label="Lead sources by audience">${arcs}<text x="21" y="20.5" text-anchor="middle" class="rl-dn">${nf.format(tot)}</text><text x="21" y="25.5" text-anchor="middle" class="rl-dl2">leads</text></svg>
    <ul class="rl-srcl">${L.map((x, i) => `<li><i class="rl-s${i % 7}"></i><b>${esc(x.name)}</b><span>${Math.round(100 * x.leads / tot)}%</span><small>${nf.format(x.leads)} leads · ${nf.format(x.replied)} replied · ${nf.format(x.paid)} paid</small></li>`).join("")}</ul></div>
    <p class="rl-foot">Every lead came from cold email. Referrals and inbound are not tracked yet.</p>`;
}
const cname = (o, id) => { const c = (o.S.clients || []).find(x => x.id === id); return c ? c.name : "Client"; };

/* ================= Jobs ================= */
const CAP = 30;
function cardHtml(c) {
  const sub = c.stage === "new" ? "Wrote to us, waiting on us" : c.stage === "replied" ? (c.leadStage === "engaged" ? "Buying step: call or hot reply" : "Replied to us") : c.stage === "sample" ? `Sample · ${c.sampleStatus.toLowerCase()}` : c.stage === "offer" ? (c.scope ? `${c.scope.offer || "Offer"} · ${usd(c.scope.amount)}` : "Price or plan sent")
    : c.stage === "renewal" ? cut(c.what, 60) : c.left != null || c.bought != null ? `${c.delivered}${c.bought != null ? "/" + c.bought : ""} delivered${c.paused ? " · paused" : ""}` : c.kind || "";
  const prog = (c.stage === "production" || c.stage === "paid" || c.stage === "delivered") && c.bought ? `<span class="rl-bar"><i class="${w5(100 * c.delivered / c.bought)}"></i></span>` : "";
  const when = c.stage === "renewal" ? (c.late ? `late ${age(c.due)}` : `due in ${age(c.due)}`) : c.at ? `${age(c.at)} ago` : "";
  return `<a class="rl-job" href="?p=job&amp;id=${esc(encodeURIComponent(c.id))}" data-hb-p="job" data-hb-x="id=${esc(encodeURIComponent(c.id))}"><b>${esc(cut(c.title, 40))}</b><small>${esc(sub)}</small>${prog}<span class="rl-jf">${c.waiting ? chip("waiting on us", "r") : ""}${c.behind ? chip(`${c.behind} behind`, "o") : ""}${c.owner ? chip(c.owner) : ""}<em>${esc(when)}</em></span></a>`;
}
function viewJobs(S) {
  const o = model(S), one = new URLSearchParams(location.search).get("stage");
  const ST = M().STAGES.filter(([k]) => !one || k === one);
  const col = ([k, label]) => { const L = o.byStage[k];
    return `<section class="rl-col${one ? " one" : ""}"><header><span class="rl-sq t-${STAGE_ICON[k][1]}">${ic(STAGE_ICON[k][0])}</span><h2>${esc(label)}</h2><i class="rl-cnt" data-m="jobs.${k}">${L.length}</i></header>
      <div class="rl-cards">${L.length ? L.slice(0, one ? 500 : CAP).map(cardHtml).join("") : `<p class="rl-empty">${k === "new" && !o.repliesKnown ? "Replies not read yet." : "Nothing here."}</p>`}
      ${!one && L.length > CAP ? go("jobs", `All ${L.length}`, "stage=" + k, "rl-link") : ""}</div></section>`; };
  return `<div class="rl-wrap">${one ? `<div class="rl-bk">${back("jobs", "All stages")}</div>` : ""}
    <div class="rl-board${one ? " one" : ""}">${ST.map(col).join("")}</div>
    ${one ? "" : `<section class="rl-card rl-addlead"><header class="rl-ch"><h2>Add a lead by hand</h2>${edLink("leadnew", "Add a lead")}</header>${edForm("leadnew", "leadNew", {}, fld("Email", inp("email", "", "type=email data-req autocomplete=off")) + fld("Name", inp("name", "", "data-req maxlength=200 autocomplete=off"))
      + fld("Show / channel", inp("show", "", "maxlength=300")) + fld("Owner", sel("owner", [["", "Nobody yet"], ["Simas", "Simas"], ["Benas", "Benas"]], "")) + fld("Note", area("note", "", "maxlength=2000"), true)
      + `<p class="rl-kc wide">A hand-added lead starts with no sample and no follow-ups: nothing is sent until you set its stage.</p>`, "Add lead")}</section>`}
    <p class="rl-foot">A lead sits in its furthest stage; a client's order is its own card. Leads quiet for 30 days and orders delivered more than 30 days ago leave the board. Read ${esc(ago(o.at))}.</p>
  </div>`;
}

/* ================= a job ================= */
async function loadJob(A, peekId) {
  const S = await snap(A), id = peekId || new URLSearchParams(location.search).get("id") || "", m = /^(lead|order|obl):(.+)$/.exec(id);
  const x = { S, id, kind: m ? m[1] : "", key: m ? m[2] : "" };
  if (x.kind === "lead") {
    const sb = A.sb();
    const [thr, log] = await Promise.all([
      sb.from("threads").select("at,direction,subject,snippet,body,inbox").eq("lead_email", x.key).order("at", { ascending: false }).limit(30),
      sb.from("stage_log").select("from_status,to_status,actor,at").eq("lead_email", x.key).order("at", { ascending: false }).limit(20)]);
    x.thr = must(thr); x.log = must(log);
    const fl = await sb.from("lead_flags").select("lost_reason,lost_note,note").eq("email", x.key).maybeSingle();
    x.flag = fl.error ? null : fl.data || {};
  }
  return x;
}
function stepper(stage) {
  const i = M().STAGES.findIndex(s => s[0] === stage);
  return `<ol class="rl-steps">${M().STAGES.map(([k, l], j) => `<li class="${j < i ? "done" : j === i ? "on" : ""}"><i></i><span>${esc(l)}</span></li>`).join("")}</ol>`;
}
function viewJob(x) {
  const o = model(x.S), c = o.cards.find(k => k.id === x.id);
  const head = `<div class="rl-bk">${back("jobs", "Jobs")}</div>`;
  const ob = x.kind === "obl" ? (x.S.obligations || []).find(k => String(k.id) === x.key) : null;
  if (ob && (!c || ob.status !== "open" || ob.kind !== "renewal")) return viewObligation(x, ob, head);
  if (!c && x.kind === "lead") {   /* 12-19 review: a client, a quiet lead or a hand-added lead still gets its emails and edit card */
    const p = (x.S.pipeline || []).find(r => lc(r.email) === x.key);
    const thr = x.thr.map(t => `<li class="rl-msg ${t.direction === "out" ? "out" : "in"}"><span class="rl-mt">${esc(t.direction === "out" ? "We wrote" : "They wrote")} · ${esc(dmy(t.at))} ${esc(hm(t.at))}</span><b>${esc(cut(t.subject || "(no subject)", 100))}</b><p>${esc(mailText(t))}</p></li>`).join("");
    return `<div class="rl-wrap">${head}<p class="rl-empty">Not on the Jobs board now (a client, quiet for 30 days, or just added).</p>
      <div class="rl-two"><div class="rl-col2">${card("Emails", thr ? `<ol class="rl-thread">${thr}</ol>` : empty("No emails stored for this lead."))}</div>
      <div class="rl-col2">${card("Facts", `<dl class="rl-dl"><div><dt>Email</dt><dd>${esc(x.key)}</dd></div>${p && p.owner ? `<div><dt>Owner</dt><dd>${esc(p.owner)}</dd></div>` : ""}</dl>`)}${leadEditCard(x, p)}</div></div></div>`;
  }
  if (!c) return `<div class="rl-wrap">${head}${card("Not on the board", empty("This job is not on the board now: it moved on, went quiet for 30 days, or the link is old."))}</div>`;
  const label = M().STAGES.find(s => s[0] === c.stage)[1];
  let body = "", side = "";
  if (x.kind === "lead") {
    const p = (x.S.pipeline || []).find(r => lc(r.email) === x.key), drive = p && safe(p.drive_link);
    const thr = x.thr.map(t => `<li class="rl-msg ${t.direction === "out" ? "out" : "in"}"><span class="rl-mt">${esc(t.direction === "out" ? "We wrote" : "They wrote")} · ${esc(dmy(t.at))} ${esc(hm(t.at))}</span><b>${esc(cut(t.subject || "(no subject)", 100))}</b><p>${esc(mailText(t))}</p></li>`).join("");
    body = card("Emails", thr ? `<ol class="rl-thread">${thr}</ol>` : empty("No emails stored for this lead."));
    side = card("Facts", `<dl class="rl-dl"><div><dt>Email</dt><dd>${esc(x.key)}</dd></div>${c.owner ? `<div><dt>Owner</dt><dd>${esc(c.owner)}</dd></div>` : ""}${c.sampleStatus ? `<div><dt>Sample</dt><dd>${esc(c.sampleStatus.toLowerCase())}</dd></div>` : ""}${c.scope ? `<div><dt>Offer</dt><dd>${esc(c.scope.offer || "")} · ${usd(c.scope.amount)} · sent ${esc(dmy(c.scope.sent_at))}</dd></div>` : ""}${c.waiting ? `<div><dt>Waiting on us</dt><dd>${esc(age(c.waiting))}</dd></div>` : ""}</dl>
      ${drive || (c.scope && safe(c.scope.url)) ? `<p class="rl-links">${drive ? `<a class="rl-open" href="${esc(drive)}" target="_blank" rel="noopener noreferrer">Sample video</a>` : ""}${c.scope && safe(c.scope.url) ? `<a class="rl-open" href="${esc(safe(c.scope.url))}" target="_blank" rel="noopener noreferrer">Scope page</a>` : ""}</p>` : ""}`)
      + leadEditCard(x, p)
      + card("Stage log", x.log.length ? `<ul class="rl-log">${x.log.map(l => `<li><span>${esc(dmy(l.at))}</span>${esc((l.from_status || "—") + " → " + l.to_status)}${l.actor ? ` <small>${esc(l.actor)}</small>` : ""}</li>`).join("")}</ul>` : empty("No stage changes logged."));
  } else {
    const cl = (x.S.clients || []).find(k => k.id === c.clientId), r = x.kind === "order" ? (x.S.orders || []).find(k => String(k.id) === x.key) : null;
    const obl = (x.S.obligations || []).filter(k => k.client_id === c.clientId && k.status === "open").sort((a, b) => ms(a.due_at) - ms(b.due_at));
    body = (r ? card("Order", `<div class="rl-ord"><span class="rl-kc">${esc(r.kind || "order")}${r.status === "paused" ? " · paused" : ""}</span><b class="rl-kv">${nf.format(+r.delivered || 0)}${r.bought != null ? " / " + nf.format(r.bought) : ""}</b><small class="rl-kc">videos delivered${r.left_to_deliver != null ? ` · ${nf.format(r.left_to_deliver)} left` : ""}${r.expected_by_now != null ? ` · ${nf.format(r.expected_by_now)} expected by now` : ""}</small>${r.bought ? `<span class="rl-bar big"><i class="${w5(100 * (+r.delivered || 0) / r.bought)}"></i></span>` : ""}
      <dl class="rl-dl"><div><dt>Opened</dt><dd>${esc(dmy(r.opened_at))}</dd></div><div><dt>Period ends</dt><dd>${esc(dmy(r.period_end))}</dd></div><div><dt>Last delivery</dt><dd>${r.last_delivery_at ? esc(dmy(r.last_delivery_at)) : "none yet"}</dd></div></dl></div>
      ${edForm("ord" + r.id, "orderEdit", { id: r.id, st: r.status, end: dIn(r.period_end), n: r.bought ?? "" }, fld("Status", sel("status", ORD_ST, r.status)) + fld("Videos bought", inp("shorts", r.bought ?? "", "type=number min=0 max=1000 inputmode=numeric"))
        + fld("Period ends", inp("period_end", dIn(r.period_end), "type=date")) + fld("Note", area("note", "", 'maxlength=2000 placeholder="Leave empty to keep the old note"'), true))}`,
      `<span class="rl-acts">${edLink("ord" + r.id, "Edit")}${r.status !== "canceled" ? sure("orderCancel", { id: r.id, was: r.status }, "Cancel order", "Cancel this order?") : ""}</span>`) : card("Renewal", `<p class="rl-lead">${esc(c.what || "")}</p><p class="rl-kc">${c.late ? `late ${esc(age(c.due))}` : `due ${esc(dmy(c.due))}`}</p>${ob ? oblForm(ob) : ""}`, ob ? edLink("obl" + ob.id, "Close") : ""))
      + card("Open obligations for this client", obl.length ? `<ul class="rl-rows">${obl.map(k => `<li class="rl-row"><span class="rl-when${ms(k.due_at) < Date.now() ? " late" : ""}">${esc(dmy(k.due_at))}</span><span class="rl-rb"><b>${esc(k.title)}</b><small>${esc(k.kind.replace(/_/g, " "))}${k.owner ? " · " + esc(k.owner) : ""}</small></span></li>`).join("")}</ul>` : empty("Nothing open."));
    side = card("Client", cl ? `<p class="rl-lead">${esc(cl.name)}</p>${cl.show ? `<p class="rl-kc">${esc(cl.show)}</p>` : ""}<p class="rl-links">${go("client", "Client page", "c=" + cl.id)}${r && safe(r.folder) ? `<a class="rl-open" href="${esc(safe(r.folder))}" target="_blank" rel="noopener noreferrer">Order folder</a>` : ""}</p>` : empty("No client row linked."));
  }
  return `<div class="rl-wrap">${head}
    <div class="rl-jh"><span class="rl-sq big t-${STAGE_ICON[c.stage][1]}">${ic(STAGE_ICON[c.stage][0])}</span><div><h2>${esc(label)}</h2><p>${esc(c.stage === "renewal" ? (c.late ? "late " + age(c.due) : "due " + dmy(c.due)) : c.at ? "last move " + age(c.at) + " ago" : "")}</p></div></div>
    ${stepper(c.stage)}
    <div class="rl-two">${`<div class="rl-col2">${body}</div>`}<div class="rl-col2">${side}</div></div>
  </div>`;
}

function leadEditCard(x, p) {
  const f = x.flag || {}, fu = p ? p.fu_stage || "" : null;
  const view = `<dl class="rl-dl" data-ed-view="lead"><div><dt>Follow-up stage</dt><dd>${esc((FU.find(k => k[0] === (fu || "")) || ["", fu || "—"])[1])}</dd></div><div><dt>Lost</dt><dd>${f.lost_reason ? esc((LOST.find(k => k[0] === f.lost_reason) || [0, f.lost_reason])[1]) + (f.lost_note ? " · " + esc(f.lost_note) : "") : "no"}</dd></div><div class="wide"><dt>Our note</dt><dd>${esc(f.note || "—")}</dd></div></dl>`;
  const form = edForm("lead", "leadEdit", { email: x.key, fu: fu || "", lost: f.lost_reason || "" },
    (fu === null ? `<p class="rl-kc wide">This lead is not in the Samples list, so it has no follow-up stage. Lost reason and note still save.</p>` : fld("Follow-up stage", sel("fu_stage", FU, fu)))
    + fld("Lost reason", sel("lost_reason", LOST, f.lost_reason || "")) + fld("Why lost (short)", inp("lost_note", f.lost_note, "maxlength=500"), true)
    + fld("Our note", area("note", f.note, "maxlength=2000"), true)
    + `<p class="rl-kc wide">A follow-up stage restarts that stage's follow-up clock today, the same as crm.py set_stage. "Stop follow-ups" stops them.</p>`);
  return card("Lead", x.flag === null ? empty("Lead flags could not be read.") : view + form, x.flag === null ? "" : edLink("lead"));
}
function viewObligation(x, ob, head) {
  const cl = (x.S.clients || []).find(k => k.id === ob.client_id), now = Date.now(), late = ob.status === "open" && ms(ob.due_at) < now;
  return `<div class="rl-wrap">${head}
    <div class="rl-jh"><span class="rl-sq big t-${late ? "red" : "n"}">${ic(ob.kind === "video" ? "video" : ob.kind === "posting_day" ? "send" : ob.kind === "renewal" ? "refresh" : "flag")}</span><div><h2>${esc(ob.title)}</h2><p>${esc(ob.kind.replace(/_/g, " "))} · ${ob.status === "open" ? (late ? "late " + age(ms(ob.due_at)) : "due " + dmy(ob.due_at)) : ob.status}</p></div></div>
    <div class="rl-two"><div class="rl-col2">${card("Obligation", `<dl class="rl-dl"><div><dt>Due</dt><dd>${esc(dmy(ob.due_at))} ${esc(hm(ob.due_at))}</dd></div><div><dt>Owner</dt><dd>${esc(ob.owner || "—")}</dd></div><div><dt>Status</dt><dd>${esc(ob.status)}</dd></div>${ob.proof ? `<div class="wide"><dt>Proof</dt><dd>${esc(ob.proof)}</dd></div>` : ""}${ob.note ? `<div class="wide"><dt>Notes</dt><dd>${esc(ob.note)}</dd></div>` : ""}</dl>${ob.status === "open" ? oblForm(ob) : ""}`,
      ob.status === "open" ? edLink("obl" + ob.id, "Close") : chip(ob.status, ob.status === "missed" ? "r" : "g"))}</div>
    <div class="rl-col2">${card("Client", cl ? `<p class="rl-lead">${esc(cl.name)}</p><p class="rl-links">${go("client", "Client page", "c=" + cl.id)}</p>` : empty("No client row linked."))}</div></div>
  </div>`;
}

/* ================= Clients ================= */
let CL_Q = "";
function viewClients(S) {
  const o = model(S);
  const row = c => `<a class="rl-crow" href="?p=client&amp;c=${esc(c.id)}" data-hb-p="client" data-hb-x="c=${esc(c.id)}" data-q="${esc(lc(c.name + " " + c.show + " " + c.emails.join(" ")))}">
    <span class="rl-av">${esc(initials(c.name))}</span><span class="rl-rb"><b>${esc(c.name)}</b><small>${esc(c.show || c.emails[0] || "")}</small></span>
    <span class="rl-cc"><small>Videos left</small><b>${c.orders ? nf.format(c.left) : "—"}</b></span><span class="rl-cc"><small>Monthly</small><b>${c.monthly ? usd(c.monthly) : "—"}</b></span>
    <span class="rl-cc"><small>Next due</small><b>${c.next ? esc(dmy(c.next.due_at)) : "—"}</b></span><span class="rl-cc"><small>Last paid</small><b>${c.lastPaid ? esc(dmy(c.lastPaid)) : "—"}</b></span>
    ${c.late ? chip(`${c.late} late`, "r") : `<span class="rl-cc"></span>`}</a>`;
  /* 12-19 SIMAS: Clients second sidebar. Plan = their open orders (monthly / pack or custom); owner = the founder on the client's lead record (pipeline). */
  const sec = new URLSearchParams(location.search).get("s") || "", ords = S.orders || [], ownerBy = {};
  (S.pipeline || []).forEach(k => { const e = lc(k.email); if (e && /^(Simas|Benas)$/.test(k.owner || "") && !ownerBy[e]) ownerBy[e] = k.owner; });
  o.clients.forEach(c => { const op = ords.filter(r => r.client_id === c.id && (r.status === "open" || r.status === "paused"));
    c.plan = c.monthly || op.some(r => r.kind === "monthly") ? "monthly" : op.length ? "pack" : "past";
    c.owner = c.emails.map(e => ownerBy[lc(e)]).find(Boolean) || ""; });
  const me = (window.BEJU_CRM_API && ME && ME.who) || "", mine = (localStorage.getItem("beju-cl-mine") === "1") && /^(Simas|Benas)$/.test(me);
  const pool = o.clients.filter(c => (!mine || c.owner === me) && (sec === "late" ? c.late : /^(monthly|pack|past)$/.test(sec) ? c.plan === sec : true));
  const late = pool.filter(c => c.late), active = pool.filter(c => !c.late && (c.orders || c.monthly || (c.next && ms(c.next.due_at)))), rest = pool.filter(c => !late.includes(c) && !active.includes(c));
  const arch = S.archived || [];
  return `<div class="rl-wrap">
    <div class="rl-hello"><p>${nf.format(pool.length)} ${sec ? esc({ monthly: "on a monthly plan", pack: "on a pack", past: "past", late: "with something late" }[sec] || "") + " " : ""}client${pool.length === 1 ? "" : "s"}${mine ? ` · ${esc(me)}'s` : ""}</p>
      <span class="rl-acts">${/^(Simas|Benas)$/.test(me) ? `<span class="rl-seg" role="group" aria-label="Whose clients"><button type="button" data-clmine="0" aria-pressed="${!mine}">Both</button><button type="button" data-clmine="1" aria-pressed="${mine}">Mine</button></span>` : ""}<button type="button" class="rl-pill" data-ed-open="clnew">${ic("plus")}New client</button></span></div>
    ${`<section class="rl-card" data-keep-if-open>${edForm("clnew", "clientNew", {}, clientFields({}), "Add client")}</section>`}
    <div class="rl-kpis rl-k3">
      ${kpi("flag", "red", "clients.late", nf.format(o.n["clients.late"]), `late obligations · ${late.length} client${late.length === 1 ? "" : "s"}`, kpiLink("obligations"))}
      ${kpi("film", "teal", "clients.left", nf.format(o.n["clients.left"]), "videos left on open orders")}
      ${kpi("cash", "green", "money.mrr", o.money.mrr == null ? "—" : usd(o.money.mrr), "MRR from live retainers", kpiLink("money"))}
    </div>
    <label class="rl-find"><span class="sr">Find a client</span>${ic("search")}<input type="search" id="rl-cq" placeholder="Find a client by name, show or email" value="${esc(CL_Q)}" autocomplete="off" spellcheck="false"></label>
    ${sec === "deliver" ? card("Retainers & deliveries", `<div class="hb-scroll"><table class="hb-tbl"><thead><tr><th>Client</th><th>Owner</th><th>Plan</th><th>Videos left</th><th>Next due</th><th>Late</th><th>Renews</th><th>Last paid</th></tr></thead><tbody>${o.clients.filter(c => (!mine || c.owner === me) && c.plan !== "past").sort((a, b) => (b.late - a.late) || ms((a.next || {}).due_at) - ms((b.next || {}).due_at)).map(c => { const rt = (o.money.live || []).find(r => c.emails.includes(lc(r.email)));
      return `<tr><td><a href="?p=client&amp;c=${esc(c.id)}" data-hb-p="client" data-hb-x="c=${esc(c.id)}"><b>${esc(c.name)}</b></a></td><td>${esc(c.owner || "—")}</td><td>${c.plan === "monthly" ? "Monthly" : "Pack"}</td><td>${c.orders ? nf.format(c.left) : "—"}</td><td>${c.next ? esc(dmy(c.next.due_at)) : "—"}</td><td>${c.late ? chip(`${c.late} late`, "r") : "—"}</td><td>${rt ? esc(dmy(rt.current_period_end)) : "—"}</td><td>${c.lastPaid ? esc(dmy(c.lastPaid)) : "—"}</td></tr>`; }).join("")}</tbody></table></div>`) : ""}
    ${sec !== "deliver" && late.length ? card("Needs something", `<div class="rl-clist">${late.map(row).join("")}</div>`) : ""}
    ${sec === "deliver" ? "" : card("Working with now", active.length ? `<div class="rl-clist">${active.map(row).join("")}</div>` : empty("No open orders or retainers."))}
    ${sec !== "deliver" && rest.length ? card("Past clients", `<div class="rl-clist">${rest.map(row).join("")}</div>`) : ""}
    ${arch.length ? card("Archived", `<ul class="rl-rows">${arch.map(c => `<li class="rl-row dim"><span class="rl-rb"><b>${esc(c.name)}</b><small>archived ${esc(dmy(c.archived_at))}</small></span><button type="button" class="rl-link" data-ed-now="clientRestore" data-id="${esc(c.id)}">Restore</button></li>`).join("")}</ul>`) : ""}
    <p class="rl-foot">Late = an open obligation past its date. Videos left = bought − delivered on open orders. ${go("clients", "Classic client board", "", "rl-link")}</p>
  </div>`;
}
function wireClients(A) {
  const inp = A.el.querySelector("#rl-cq"); if (!inp) return;
  const f = () => { CL_Q = inp.value.trim(); const q = lc(CL_Q); A.el.querySelectorAll(".rl-crow").forEach(r => { r.hidden = !!q && !r.dataset.q.includes(q); }); };
  inp.addEventListener("input", f); if (CL_Q) f();
}

/* ================= a client ================= */
async function loadClient(A) {
  const S = await snap(A), id = new URLSearchParams(location.search).get("c") || "", c = (S.clients || []).find(x => x.id === id);
  if (!c) return { S, id, c: null };
  const sb = A.sb(), em = (c.emails || []).map(lc).filter(Boolean);
  const [dl, thr] = await Promise.all([
    sb.from("deliveries").select("title,kind,link,delivered_at").eq("client_id", id).order("delivered_at", { ascending: false }).limit(20),
    em.length ? sb.from("threads").select("lead_email,at,direction,subject,snippet,body").in("lead_email", em).order("at", { ascending: false }).limit(20) : Promise.resolve({ data: [] })]);
  return { S, id, c, dl: must(dl), thr: must(thr) };
}
function viewClient(x) {
  const head = `<div class="rl-bk">${back("clientlist", "Clients")}</div>`;
  if (!x.c) return `<div class="rl-wrap">${head}${card("Client not found", empty("No client with this link."))}</div>`;
  const o = model(x.S), c = o.clients.find(k => k.id === x.id), now = Date.now();
  const ords = (x.S.orders || []).filter(r => r.client_id === x.id && (r.status === "open" || r.status === "paused"));
  const obl = (x.S.obligations || []).filter(k => k.client_id === x.id).sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || ms(a.due_at) - ms(b.due_at));
  const pays = (x.S.payments || []).filter(p => p.client_id === x.id || (!p.client_id && c.emails.includes(lc(p.email)))).sort((a, b) => ms(b.paid_at) - ms(a.paid_at));
  const drive = safe(x.c.drive_folder);
  const job = r => o.cards.find(k => k.id === "order:" + r.id);
  return `<div class="rl-wrap">${head}
    <div class="rl-hello"><div class="rl-who"><span class="rl-av big">${esc(initials(c.name))}</span><div><h2>${esc(x.c.show || "Client")}</h2><p>${esc(c.emails.join(" · "))}</p></div></div>${drive ? pill(drive, "Open Drive folder", "link", true) : ""}</div>
    ${card("Details", `<dl class="rl-dl" data-ed-view="cl"><div><dt>Plan</dt><dd>${esc(x.c.plan || "—")}</dd></div><div><dt>Drive folder</dt><dd>${esc(x.c.drive_folder || "—")}</dd></div><div><dt>GHL contact</dt><dd>${esc(x.c.ghl_contact_id || "—")}</dd></div><div class="wide"><dt>Notes</dt><dd>${esc(x.c.notes || "—")}</dd></div></dl>${edForm("cl", "clientEdit", { id: x.id }, clientFields(x.c))}`,
      `<span class="rl-acts">${edLink("cl")}${sure("clientArchive", { id: x.id }, "Archive", "Archive this client?")}</span>`)}
    <div class="rl-kpis rl-k4">
      ${kpi("film", "teal", "client.left", nf.format(c.left), "videos left on open orders")}
      ${kpi("flag", "red", "client.late", nf.format(c.late), "obligations late")}
      ${kpi("refresh", "violet", "client.monthly", c.monthly ? usd(c.monthly) : "—", "a month (live retainer)")}
      ${kpi("cash", "green", "client.paid", usd(c.paid), `paid in total${c.lastPaid ? ` · last ${esc(dmy(c.lastPaid))}` : ""}`)}
    </div>
    <div class="rl-two">
      <div class="rl-col2">
        ${card("Obligations", obl.length ? `<ul class="rl-rows">${obl.slice(0, 40).map(k => `<li class="rl-row${k.status !== "open" ? " dim" : ""}"><span class="rl-when${k.status === "open" && ms(k.due_at) < now ? " late" : ""}">${k.due_at ? esc(dmy(k.due_at)) : "no date"}</span><span class="rl-rb"><b>${esc(k.title)}</b><small>${esc(k.kind.replace(/_/g, " "))}${k.owner ? " · " + esc(k.owner) : ""}${k.note ? " · " + esc(cut(k.note, 80)) : ""}</small>${k.status === "open" ? oblForm(k) : ""}</span><span class="rl-acts">${k.status === "open" ? (ms(k.due_at) < now ? chip("late", "r") : chip("open")) + edLink("obl" + k.id, "Close") : chip(k.status, k.status === "missed" ? "r" : "g")}</span></li>`).join("")}</ul>` : empty("No obligations."))}
        ${card("Emails", x.thr.length ? `<ol class="rl-thread">${x.thr.map(t => `<li class="rl-msg ${t.direction === "out" ? "out" : "in"}"><span class="rl-mt">${esc(t.direction === "out" ? "We wrote" : "They wrote")} · ${esc(dmy(t.at))}</span><b>${esc(cut(t.subject || "(no subject)", 100))}</b><p>${esc(mailText(t))}</p></li>`).join("")}</ol>` : empty("No emails stored for this client."))}
      </div>
      <div class="rl-col2">
        ${card("Open orders", `${ords.length ? `<ul class="rl-rows">${ords.map(r => `<li class="rl-row"><span class="rl-rb"><b>${esc(r.kind || "order")}${r.status === "paused" ? " · paused" : ""}</b><small>${nf.format(+r.delivered || 0)}${r.bought != null ? " / " + nf.format(r.bought) : ""} delivered · ends ${esc(dmy(r.period_end))}</small>${r.bought ? `<span class="rl-bar"><i class="${w5(100 * (+r.delivered || 0) / r.bought)}"></i></span>` : ""}</span>${go("job", "Open", "id=" + encodeURIComponent("order:" + r.id))}</li>`).join("")}</ul>` : empty("No open orders.")}
          ${edForm("ordnew", "orderNew", { client: x.id }, fld("Kind", sel("kind", [["pack", "Pack"], ["monthly", "Monthly"], ["long", "Long form"], ["custom", "Custom"], ["referral", "Referral"]], "pack"))
            + fld("Videos bought", inp("shorts", "", "type=number min=0 max=1000 inputmode=numeric")) + fld("Period ends", inp("period_end", addD(vDate(Date.now()), 30), "type=date")) + fld("Note", area("note", "", "maxlength=2000"), true), "Add order")}`,
          edLink("ordnew", "Add order"))}
        ${card("Deliveries", x.dl.length ? `<ul class="rl-rows">${x.dl.map(d => `<li class="rl-row"><span class="rl-when">${esc(dmy(d.delivered_at))}</span><span class="rl-rb"><b>${esc(cut(d.title || "Video", 70))}</b><small>${esc(d.kind || "")}</small></span>${safe(d.link) ? `<a class="rl-open" href="${esc(safe(d.link))}" target="_blank" rel="noopener noreferrer">Watch</a>` : ""}</li>`).join("")}</ul>` : empty("No deliveries logged."))}
        ${card("Payments", `${pays.length ? `<ul class="rl-rows">${pays.map(payRow).join("")}</ul>` : empty("No payments.")}${payForm(x.S, x.id)}`, edLink("paynew", "Add a bank / PayPal payment"))}
      </div>
    </div>
  </div>`;
}
const money = p => p.currency && lc(p.currency) !== "usd" ? p.currency.toUpperCase() + " " + nf.format(+p.amount || 0) : usd(p.amount);

/* ================= Money ================= */
/* canonical Stripe links (memory: stripe-and-payments, "current ladder"; one link per offer). Public buy links, the same ones in our emails. */
/* 12-19 Simas: every ACTIVE Stripe payment link (crm_panels 'stripe_links', written by scripts/crm_stripe_links.py from the Stripe API), searchable, monthly first */
const SL_NAME = n => String(n || "").replace(/^BEJÚ Creative\s*·\s*/, "");
async function moneyExtras(A) {
  const sl = document.getElementById("rl-sl"); if (!sl) return;
  const r = await A.sb().from("crm_panels").select("data,updated_at").eq("id", "stripe_links").maybeSingle().then(x => x.error ? null : x.data, () => null);
  const L = r && Array.isArray(r.data) ? r.data : null;
  const row = l => `<li class="rl-row" data-q="${esc((SL_NAME(l.name) + " " + (l.interval ? "monthly month" : "one-time once") + " " + l.amount).toLowerCase())}"><span class="rl-rb"><b>${esc(SL_NAME(l.name))}</b><small>${esc((l.currency || "usd").toUpperCase() === "USD" ? usd(l.amount) : money({ amount: l.amount, currency: l.currency }))}${l.interval ? ` a ${l.every > 1 ? l.every + " " : ""}${esc(l.interval)}${l.every > 1 ? "s" : ""}` : " one-time"}</small></span><a class="rl-open" href="${esc(safe(l.url) || "#")}" target="_blank" rel="noopener noreferrer">Link</a></li>`;
  const grp = (t, a) => a.length ? `<h3 class="rl-slh">${t} <i class="rl-cnt">${a.length}</i></h3><ul class="rl-rows">${a.map(row).join("")}</ul>` : "";
  sl.innerHTML = !L ? empty("Stripe links not read yet.") : grp("Monthly", L.filter(l => l.interval)) + grp("One-time", L.filter(l => !l.interval));
  const n = document.getElementById("rl-sl-n"); if (n && L) n.textContent = `${L.length} live · from Stripe ${r.updated_at ? ago(r.updated_at) : ""}`;
  const q = document.getElementById("rl-sl-q");
  if (q) q.oninput = () => { const w = q.value.toLowerCase().split(/\s+/).filter(Boolean); sl.querySelectorAll("li[data-q]").forEach(li => { li.hidden = !w.every(x => li.dataset.q.includes(x)); }); };
  /* expenses: the Expenses page's own month board (EUR) */
  const ex = document.getElementById("rl-exp"), X = window.BEJU_EXPENSES; if (!ex) return;
  let B = null; try { B = X ? X.month(await X.load()) : null; } catch (e) { B = null; }
  const box = document.getElementById("rl-exp"); if (!box) return;
  if (!B) { box.innerHTML = empty("Expenses not read yet."); return; }
  const eur = v => v == null ? "—" : "€" + nf.format(Math.round(v));
  const due = B.items.filter(i => !i.paid && !i.unpriced).sort((a, b) => String(a.due).localeCompare(String(b.due))).slice(0, 6);
  box.innerHTML = `<div class="rl-kpis rl-k3 rl-expk"><div><small class="rl-kl">This month</small><b class="rl-kv">${eur(B.total)}</b></div><div><small class="rl-kl">Paid</small><b class="rl-kv">${eur(B.paid)}</b></div><div><small class="rl-kl">Still to pay</small><b class="rl-kv">${eur(B.toPay)}</b></div></div>
    ${due.length ? `<ul class="rl-rows">${due.map(i => `<li class="rl-row"><span class="rl-when${i.late ? " late" : ""}">${esc(i.due ? dmy(i.due + "T12:00:00Z") : "")}</span><span class="rl-rb"><b>${esc(i.vendor)}</b><small>${esc(cut(i.item || "", 60))}${i.payer ? " · " + esc(i.payer) : ""}</small></span><span class="rl-when">${eur(i.eur)}</span></li>`).join("")}</ul>` : empty("Every bill this month is paid.")}
    <p class="rl-foot">EUR, same numbers as the Expenses page. ${B.profit != null ? `Money in minus paid bills: <b>${eur(B.profit)}</b> (${esc(B.inHow || "")}).` : ""} Tick paid bills and add new ones on ${go("expenses", "Expenses", "", "rl-link")}.</p>`;
}
function viewMoney(S, A) {
  if (A) setTimeout(() => moneyExtras(A), 0);
  const o = model(S), m = o.money, now = Date.now(), pct = m.mrr != null ? 100 * m.mrr / GOAL : 0;
  const unpaidRow = s => `<li class="rl-row"><span class="rl-when${now - ms(s.sent_at) > 7 * DAY ? " late" : ""}">${esc(dmy(s.sent_at))}</span><span class="rl-rb"><b>${esc(s.client || s.email)} · ${esc(money(s))}</b><small>${esc(s.offer || "")}${s.monthly ? " · monthly" : ""} · sent ${esc(age(ms(s.sent_at)))} ago</small></span>${safe(s.url) ? `<a class="rl-open" href="${esc(safe(s.url))}" target="_blank" rel="noopener noreferrer">Scope</a>` : ""}${s.email ? go("job", "Open", "id=" + encodeURIComponent("lead:" + lc(s.email))) : ""}</li>`;
  const retRow = r => `<li class="rl-row"><span class="rl-when">${esc(dmy(r.current_period_end))}</span><span class="rl-rb"><b>${esc(r.name || r.email)}</b><small>${usd(M().monthlyOf(r))} a month${r.status === "past_due" ? " · payment failed" : ""} · next charge ${esc(dmy(r.current_period_end))}</small></span>${r.status === "past_due" ? chip("past due", "r") : ""}</li>`;
  const s = new URLSearchParams(location.search).get("s") || "";   // 12-19 section menu (?p=money&s=unpaid|retainers|paid|links)
  const C = { unpaid: card("Unpaid", m.unpaid.length || m.pastDue.length ? `<ul class="rl-rows">${m.pastDue.map(retRow).join("")}${m.unpaid.map(unpaidRow).join("")}</ul>` : empty("Nothing unpaid.")),
    ren: card("Renewals in 14 days", o.renewals.length ? `<ul class="rl-rows">${o.byStage.renewal.map(c => `<li class="rl-row"><span class="rl-when${c.late ? " late" : ""}">${esc(dmy(c.due))}</span><span class="rl-rb"><b>${esc(c.title)}</b><small>${esc(c.what || "")}</small></span>${go("job", "Open", "id=" + encodeURIComponent(c.id))}</li>`).join("")}</ul>` : empty("No renewal due in 14 days."), `<i class="rl-cnt" data-m="renewals.due">${o.renewals.length}</i>`),
    paid: card("Paid in the last 30 days", `${m.recent.length ? `<ul class="rl-rows">${m.recent.map(payRow).join("")}</ul>` : empty("No payments in 30 days.")}${payForm(S)}`, edLink("paynew", "Add a bank / PayPal payment")),
    ret: card("Live retainers", m.live.length ? `<ul class="rl-rows">${m.live.sort((a, b) => ms(a.current_period_end) - ms(b.current_period_end)).map(retRow).join("")}</ul>${m.ending.length ? `<p class="rl-foot">Ending at period end (not in MRR): ${m.ending.map(r => esc(r.name || r.email)).join(", ")}.</p>` : ""}` : empty("No live retainers.")),
    exp: card("Expenses this month", `<div id="rl-exp"><p class="rl-empty">Reading expenses…</p></div>`, go("expenses", "Open Expenses", "", "rl-link")),
    links: card("Stripe links", `<input class="rl-find" id="rl-sl-q" type="search" placeholder="Find a link: 40 Shorts, monthly, Dawn…" aria-label="Find a Stripe link"><div id="rl-sl"><p class="rl-empty">Reading Stripe links…</p></div>`, `<span class="rl-kc" id="rl-sl-n"></span>`) };
  const two = `<div class="rl-two"><div class="rl-col2">${C.unpaid}${C.ren}${C.paid}</div><div class="rl-col2">${C.ret}${C.exp}${C.links}</div></div>`;
  return `<div class="rl-wrap">
    <div class="rl-hello"><div><h2>${m.mrr == null ? "—" : usd(m.mrr)} <span class="rl-of">of ${usd(GOAL)} a month</span></h2><p>MRR from live retainers. ${usd(Math.max(0, GOAL - (m.mrr || 0)))} a month to the goal.</p></div>${pill("https://dashboard.stripe.com/payments", "Open Stripe", "link", true)}</div>
    <div class="rl-ov"${s ? " hidden" : ""}>
    ${monthsChart(o)}
    <div class="rl-kpis rl-k4">
      ${kpi("cash", "green", "money.mrr", m.mrr == null ? "—" : usd(m.mrr), `MRR · ${Math.round(pct)}% of the goal`)}
      ${kpi("chart", "blue", "money.month", usd(m.month), `paid this month · ${m.monthN} payment${m.monthN === 1 ? "" : "s"}${m.monthOther.length ? ` · plus ${esc(m.monthOther.map(money).join(", "))}` : ""}`)}
      ${kpi("send", "amber", "money.unpaid", usd(m.unpaidUsd), `offers sent, not paid · ${m.unpaid.length}`)}
      ${kpi("alert", "red", "money.overdue", usd(m.overdueUsd + m.pastDueUsd), `overdue · offers older than 7 days${m.pastDue.length ? " + failed retainer charges" : ""}`)}
    </div>
    </div>
    ${s === "unpaid" ? C.unpaid : s === "retainers" ? C.ret + C.ren : s === "paid" ? C.paid : s === "links" ? C.links : two}
    <p class="rl-foot">USD. Paid this month uses the Vilnius calendar month and leaves refunds out (same rule as Finance). Unpaid = scope pages sent and not paid. Stripe payments are read-only here (refund in Stripe); bank / PayPal payments can be added and voided. Read ${esc(ago(o.at))}. ${go("expenses", "Finance (costs)", "", "rl-link")}</p>
  </div>`;
}

/* paid per month, last 6 Vilnius months (USD, refunds out), against the $10k goal: the reel's bar-chart card */
function monthsChart(o) {
  const now = Date.now(), t = vDate(now), M6 = []; let y = t.slice(0, 7);
  for (let i = 0; i < 6; i++) { M6.unshift(y); const d = new Date(y + "-15T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); y = d.toISOString().slice(0, 7); }
  const pays = (o.S.payments || []).filter(p => !p.refunded && (!p.currency || lc(p.currency) === "usd")), by = {};
  pays.forEach(p => { const k = vDate(p.paid_at).slice(0, 7); by[k] = (by[k] || 0) + (+p.amount || 0); });
  const top = Math.max(1, ...M6.map(k => by[k] || 0)) * 1.12;
  const h5 = v => "rl-h" + Math.max(0, Math.min(100, Math.round(100 * v / top / 5) * 5));
  return card("Paid per month", `<div class="rl-chart">${M6.map(k => `<div class="rl-bc${k === t.slice(0, 7) ? " now" : ""}"><span class="rl-bv"><b>${by[k] ? usd(by[k]) : "$0"}</b><i class="${h5(by[k] || 0)}"></i></span><small>${esc(new Date(k + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }))}</small></div>`).join("")}</div>`, `<span class="rl-kc">USD · refunds out · goal ${usd(GOAL)} a month</span>`);
}

/* ================= Calendar ================= */
const CAL_KIND = { call: ["phone", "green", "Call"], post: ["send", "violet", "Post"], video: ["video", "orange", "Video due"], renewal: ["refresh", "red", "Renewal"] };
function viewCalendar(S) {
  const o = model(S), now = Date.now(), t0 = vDate(now), end = vStart(addD(t0, 14));
  const s = new URLSearchParams(location.search).get("s") || "", want = { calls: ["call"], due: ["video", "post"], renewals: ["renewal"] }[s];   // 12-19 section menu
  if (want) o.cal = o.cal.filter(e => want.includes(e.kind));
  const late = o.cal.filter(e => e.late), next = o.cal.filter(e => !e.late && e.at < end && (e.kind !== "call" || (e.end || e.at) > now - 36e5));
  const days = {}; next.forEach(e => (days[vDate(e.at)] = days[vDate(e.at)] || []).push(e));
  const row = e => { const k = CAL_KIND[e.kind];
    const link = e.kind === "call" ? (safe(e.url) ? `<a class="rl-open" href="${esc(safe(e.url))}" target="_blank" rel="noopener noreferrer">Join</a>` : "") : e.clientId ? go("client", "Open", "c=" + e.clientId) : "";
    const pid = e.kind === "call" ? (e.email ? "lead:" + e.email : "") : e.id ? "obl:" + e.id : "";
    return `<li class="rl-row${pid ? " rl-pk" : ""}"${pid ? ` data-peek="${esc(pid)}" tabindex="0" role="button" aria-label="Details: ${esc(e.title)}"` : ""}><span class="rl-when${e.late ? " late" : ""}">${e.late ? `late ${esc(age(e.at))}` : esc(hm(e.at))}</span><span class="rl-sq t-${k[1]}">${ic(k[0])}</span><span class="rl-rb"><b>${esc(e.title)}</b><small>${esc(k[2])} · ${esc(cut(e.sub, 100))}</small></span>${link}</li>`; };
  const strip = Array.from({ length: 14 }, (_, i) => addD(t0, i)).map(d => { const L = days[d] || []; return `<li class="${d === t0 ? "on" : ""}"><small>${esc(new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }))}</small><b>${+d.slice(8)}</b><span>${L.filter(e => e.kind === "call").length ? `<i class="d-call"></i>` : ""}${L.filter(e => e.kind === "post").length ? `<i class="d-post"></i>` : ""}${L.filter(e => e.kind === "video").length ? `<i class="d-video"></i>` : ""}${L.filter(e => e.kind === "renewal").length ? `<i class="d-renewal"></i>` : ""}</span></li>`; }).join("");
  const todayEnd = vStart(addD(t0, 1));
  return `<div class="rl-wrap">
    <div class="rl-hello"><div><h2>Next 14 days</h2><p>${esc(dayName(now))} to ${esc(dmy(end - DAY))}</p></div>${pill("https://app.cal.com/bookings/upcoming", "Open cal.com", "link", true)}</div>
    <div class="rl-kpis rl-k4">
      ${kpi("phone", "green", "cal.calls", nf.format(next.filter(e => e.kind === "call").length), "calls booked")}
      ${kpi("video", "orange", "due.videos", nf.format(o.n["due.videos"]), "videos due today or late")}
      ${kpi("send", "violet", "due.posts", nf.format(o.n["due.posts"]), "posts due today or late")}
      ${kpi("refresh", "n", "renewals.due", nf.format(o.n["renewals.due"]), "renewals in 14 days")}
    </div>
    <ol class="rl-strip">${strip}</ol>
    ${late.length ? card("Late", `<ul class="rl-rows">${late.map(row).join("")}</ul>`, "", "rl-late") : ""}
    ${Object.keys(days).sort().map(d => card(esc(d === t0 ? "Today" : d === addD(t0, 1) ? "Tomorrow" : dayName(vStart(d) + 12 * 36e5)), `<ul class="rl-rows">${days[d].map(row).join("")}</ul>`)).join("") || card("Next 14 days", empty("Nothing booked or due."))}
    <p class="rl-foot">Calls from cal.com (calls table). Posting slots, video dates and renewals from obligations. Video and post counts above are today's plus late ones (due before ${esc(hm(todayEnd))} tonight), the same as on Today.</p>
  </div>`;
}

/* ================= edits (create / edit / archive, inline) ================= */
/* An edit block = a read view [data-ed-view=K] + a hidden form [data-ed=ACTION][data-ed-k=K]. "Edit" shows the form (and marks it
   data-keep so the 60 s refresh never wipes a half-typed form), "Cancel" hides it, Save runs ACT[ACTION] and re-reads the page.
   Destructive links (Archive, Void, Cancel order) ask once inline ("Archive? Yes / No") and then offer Undo in a toast. */
const FU = [["", "No follow-up stage"], ["sample_sent", "Sample sent, no reply"], ["thinking", "Thinking / not now"], ["asked_price", "Price sent, quiet"],
  ["said_yes", "Said yes, not paid yet"], ["parked", "Cadence finished (parked)"], ["none", "Stop follow-ups"]];
const LOST = [["", "Not lost"], ["price", "Price"], ["timing", "Timing"], ["no_budget", "No budget"], ["not_a_fit", "Not a fit"], ["has_editor", "Has an editor"],
  ["no_reply", "No reply"], ["hard_no", "Hard no"], ["went_elsewhere", "Went elsewhere"], ["other", "Other"]];
const ORD_ST = [["open", "Open"], ["paused", "Paused"], ["complete", "Complete"], ["canceled", "Canceled"]];
const opts = (L, v) => L.map(([k, l]) => `<option value="${esc(k)}"${String(v ?? "") === k ? " selected" : ""}>${esc(l)}</option>`).join("");
const fld = (label, html, wide) => `<label class="rl-f${wide ? " wide" : ""}"><span>${esc(label)}</span>${html}</label>`;
const inp = (name, v, extra = "") => `<input name="${name}" value="${esc(v ?? "")}" ${extra}>`;
const area = (name, v, extra = "") => `<textarea name="${name}" rows="3" ${extra}>${esc(v ?? "")}</textarea>`;
const sel = (name, L, v) => `<select name="${name}">${opts(L, v)}</select>`;
const edLink = (k, label = "Edit") => `<button type="button" class="rl-link" data-ed-open="${esc(k)}">${esc(label)}</button>`;
const edForm = (k, action, data, inner, save = "Save") => `<form class="rl-form" data-ed="${esc(action)}" data-ed-k="${esc(k)}"${Object.entries(data).map(([a, v]) => ` data-${a}="${esc(v)}"`).join("")} hidden novalidate>
  <div class="rl-fg">${inner}</div><p class="rl-fa"><button type="submit" class="rl-link strong">${esc(save)}</button><button type="button" class="rl-link" data-ed-close="${esc(k)}">Cancel</button><span class="rl-ferr" role="alert" hidden></span></p></form>`;
const sure = (action, data, label, ask) => `<span class="rl-sure"><button type="button" class="rl-link" data-sure>${esc(label)}</button><span hidden>${esc(ask)} <button type="button" class="rl-link strong" data-ed-now="${esc(action)}"${Object.entries(data).map(([a, v]) => ` data-${a}="${esc(v)}"`).join("")}>Yes</button><button type="button" class="rl-link" data-sure-no>No</button></span></span>`;
const dIn = t => t ? vDate(t) : "";                       // a timestamp -> yyyy-mm-dd (Vilnius) for <input type=date>
const dOut = d => d ? new Date(vStart(d) + 12 * 36e5).toISOString() : null;   // yyyy-mm-dd -> noon Vilnius
const emailsIn = v => String(v || "").split(/[\s,;]+/).map(lc).filter(Boolean);

let A_ = null;
const rpc = async (fn, args) => must(await A_.sb().rpc(fn, args));
const tbl = async q => { const d = must(await q); if (Array.isArray(d) && !d.length) throw new Error("not allowed: sign in again with 2-step"); return d; };
/* each action: (form data, dataset) -> { msg, undo?: () => Promise } */
const ACT = {
  async clientNew(f) {
    const [r] = await tbl(A_.sb().from("clients").insert({ name: f.name, emails: emailsIn(f.emails), show: f.show || null, plan: f.plan || null, notes: f.notes || null,
      drive_folder: f.drive_folder || null, ghl_contact_id: f.ghl_contact_id || null, source: "CRM" }).select("id"));
    return { msg: `Client ${f.name} added`, go: ["client", { c: r.id }] };
  },
  async clientEdit(f, d) {
    await tbl(A_.sb().from("clients").update({ name: f.name, emails: emailsIn(f.emails), show: f.show || null, plan: f.plan || null, notes: f.notes || null,
      drive_folder: f.drive_folder || null, ghl_contact_id: f.ghl_contact_id || null }).eq("id", d.id).select("id"));
    return { msg: "Client saved" };
  },
  async clientArchive(f, d) {
    const set = v => tbl(A_.sb().from("clients").update({ archived_at: v }).eq("id", d.id).select("id"));
    await set(new Date().toISOString());
    return { msg: "Client archived", go: ["clientlist", {}], undo: async () => { await set(null); return ["client", { c: d.id }]; } };
  },
  async clientRestore(f, d) { await tbl(A_.sb().from("clients").update({ archived_at: null }).eq("id", d.id).select("id")); return { msg: "Client restored" }; },
  async orderNew(f, d) {
    const r = await rpc("crm_order_add", { p_client: d.client, p_kind: f.kind, p_shorts: f.shorts ? +f.shorts : null, p_period_end: dOut(f.period_end), p_note: f.note || null });
    return { msg: "Order added", go: ["job", { id: "order:" + r.id }] };
  },
  async orderEdit(f, d) {
    await rpc("crm_order_set", { p_id: +d.id, p_status: f.status && f.status !== d.st ? f.status : null, p_period_end: f.period_end && f.period_end !== d.end ? dOut(f.period_end) : null,
      p_shorts: f.shorts && f.shorts !== d.n ? +f.shorts : null, p_note: f.note ? f.note : null });
    return { msg: "Order saved" };
  },
  async orderCancel(f, d) {
    await rpc("crm_order_set", { p_id: +d.id, p_status: "canceled" });
    return { msg: "Order canceled", undo: async () => { await rpc("crm_order_set", { p_id: +d.id, p_status: d.was || "open" }); } };
  },
  async oblClose(f, d) {
    await rpc("crm_obligation_close", { p_id: +d.id, p_status: f.status || null, p_proof: f.proof || null, p_note: f.note || null });
    return { msg: f.status ? `Obligation ${f.status}` : "Note saved" };
  },
  async payNew(f) {
    await rpc("crm_payment_add", { p_client: f.client, p_amount: +f.amount, p_currency: f.currency, p_method: f.method, p_paid_at: dOut(f.paid_at), p_package: f.package || null, p_note: f.note || null });
    return { msg: "Payment added" };
  },
  async payNote(f, d) { await rpc("crm_payment_note", { p_id: d.id, p_note: f.note || "" }); return { msg: "Note saved" }; },
  async payVoid(f, d) {
    await rpc("crm_payment_void", { p_id: d.id, p_undo: false });
    return { msg: "Payment voided", undo: async () => { await rpc("crm_payment_void", { p_id: d.id, p_undo: true }); } };
  },
  async leadEdit(f, d) {
    const was = d.lost || "";
    await rpc("crm_lead_set", { p_email: d.email, p_fu_stage: f.fu_stage && f.fu_stage !== d.fu ? f.fu_stage : null,
      p_lost_reason: f.lost_reason || null, p_lost_note: f.lost_note || null, p_note: f.note ?? null, p_clear_lost: !f.lost_reason && !!was });
    return { msg: "Lead saved" };
  },
  async leadNew(f) {
    await rpc("crm_lead_add", { p_email: f.email, p_name: f.name, p_show: f.show || null, p_owner: f.owner || null, p_note: f.note || null });
    return { msg: `Lead ${f.name} added`, go: ["job", { id: "lead:" + lc(f.email) }] };
  },
};
const here = () => { const q = new URLSearchParams(location.search); return [q.get("p") || "overview", Object.fromEntries([...q].filter(([k]) => k !== "p"))]; };
const reload = to => { SNAP = null; const [p, x] = to || here(); window.BEJU_CRM_PAGE ? window.BEJU_CRM_PAGE(p, x) : location.reload(); };
window.BEJU_UNDO = (msg, undo, to) => undoToast(msg, undo && (async () => { await undo(); return to; }));
function undoToast(msg, undo) {
  const box = document.getElementById("toasts"); if (!box) return;
  const el = document.createElement("div"); el.className = "toast rl-undo";
  el.innerHTML = `<div><b>${esc(msg)}</b></div>${undo ? '<button type="button" class="rl-link strong">Undo</button>' : ""}`;
  if (undo) el.querySelector("button").addEventListener("click", async () => {
    el.remove();
    try { const to = await undo(); reload(to); } catch (e) { const b = document.getElementById("toasts"); if (b) { const x = document.createElement("div"); x.className = "toast"; x.textContent = "Undo failed: " + errText(e); b.append(x); setTimeout(() => x.remove(), 6000); } }
  });
  box.append(el); setTimeout(() => el.remove(), undo ? 9000 : 4200);
}
const errText = e => { const m = String((e && (e.message || e.details)) || e || ""); return /row-level security|permission denied|founders only|not allowed/i.test(m) ? "Only a founder signed in with 2-step can change this." : m.replace(/^.*?ERROR:\s*/, ""); };
async function run(action, f, d, errEl, btn) {
  if (btn) btn.disabled = true;
  try {
    const r = await ACT[action](f, d);
    undoToast(r.msg, r.undo); reload(r.go);
  } catch (e) {
    if (errEl) { errEl.textContent = errText(e); errEl.hidden = false; } else if (A_) A_.toast(errText(e));
    if (btn) btn.disabled = false;
  }
}
function wireEdits(A) {
  A_ = A; const el = A.el; if (!el || el.dataset.edWired) return; el.dataset.edWired = "1";   // PAGE_EL is reused: one listener set for every page
  el.addEventListener("click", ev => {
    const t = ev.target.closest("button"); if (!t || !el.contains(t)) return;
    if (t.dataset.edOpen) { const f = el.querySelector(`form[data-ed-k="${CSS.escape(t.dataset.edOpen)}"]`), v = el.querySelector(`[data-ed-view="${CSS.escape(t.dataset.edOpen)}"]`);
      if (f) { f.hidden = false; f.setAttribute("data-keep", ""); t.hidden = true; if (v) v.hidden = true; const i = f.querySelector("input,select,textarea"); if (i) i.focus(); } return; }
    if (t.dataset.edClose) { const k = t.dataset.edClose, f = el.querySelector(`form[data-ed-k="${CSS.escape(k)}"]`), v = el.querySelector(`[data-ed-view="${CSS.escape(k)}"]`), o = el.querySelector(`[data-ed-open="${CSS.escape(k)}"]`);
      if (f) { f.hidden = true; f.removeAttribute("data-keep"); f.reset(); } if (v) v.hidden = false; if (o) o.hidden = false; return; }
    if (t.hasAttribute("data-sure")) { t.hidden = true; t.nextElementSibling.hidden = false; t.parentElement.setAttribute("data-keep", ""); return; }
    if (t.hasAttribute("data-sure-no")) { const w = t.closest(".rl-sure"); w.firstElementChild.hidden = false; t.parentElement.hidden = true; w.removeAttribute("data-keep"); return; }
    if (t.dataset.edNow) { run(t.dataset.edNow, {}, { ...t.dataset }, null, t); }
  });
  el.addEventListener("submit", ev => {
    const f = ev.target.closest("form[data-ed]"); if (!f) return; ev.preventDefault();
    const data = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()])), err = f.querySelector(".rl-ferr");
    const need = [...f.querySelectorAll("[data-req]")].find(i => !i.value.trim());
    if (need) { err.textContent = `${need.closest("label").firstElementChild.textContent} is needed.`; err.hidden = false; need.focus(); return; }
    run(f.dataset.ed, data, { ...f.dataset }, err, f.querySelector("button[type=submit]"));
  });
}
/* the forms */
const clientFields = c => fld("Name", inp("name", c.name, "data-req maxlength=300 autocomplete=off")) + fld("Show / channel", inp("show", c.show, "maxlength=300"))
  + fld("Emails (comma between)", inp("emails", (c.emails || []).join(", "), 'type=text inputmode=email autocomplete=off'), true) + fld("Plan", inp("plan", c.plan, 'maxlength=200 placeholder="e.g. 30 Shorts a month"'))
  + fld("Drive folder", inp("drive_folder", c.drive_folder, "maxlength=300")) + fld("GHL contact id", inp("ghl_contact_id", c.ghl_contact_id, "maxlength=80 autocomplete=off"))
  + fld("Notes", area("notes", c.notes, "maxlength=8000"), true);
const oblForm = k => edForm("obl" + k.id, "oblClose", { id: k.id }, fld("Close as", sel("status", [["", "Keep open (note only)"], ...(k.kind === "posting_day" ? [] : [["done", "Done"]]), ["waived", "Waived"], ["missed", "Missed"]], ""))
  + fld(k.kind === "video" ? "Proof (sent message link or id, not a bare Drive link)" : "Proof (link or message id)", inp("proof", "", "maxlength=500 autocomplete=off"), true)
  + fld("Note (needed to waive or miss)", area("note", "", "maxlength=1000"), true)
  + (k.kind === "posting_day" ? `<p class="rl-kc wide">A posting slot closes with its live post link (obligations script or GHL). Here you can waive it or mark it missed.</p>` : ""), "Save");
const payForm = (S, client) => edForm("paynew", "payNew", {}, fld("Client", `<select name="client" data-req>${client ? "" : '<option value="">Pick a client</option>'}${(S.clients || []).slice().sort((a, b) => a.name.localeCompare(b.name)).filter(c => !client || c.id === client).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select>`)
  + fld("Amount", inp("amount", "", 'type=number min=0.01 step=0.01 inputmode=decimal data-req')) + fld("Currency", sel("currency", [["usd", "USD"], ["eur", "EUR"], ["gbp", "GBP"]], "usd"))
  + fld("Paid by", sel("method", [["bank", "Bank transfer"], ["paypal", "PayPal"], ["cash", "Cash"], ["other", "Other"]], "bank")) + fld("Paid on", inp("paid_at", vDate(Date.now()), "type=date data-req"))
  + fld("What for (package)", inp("package", "", 'maxlength=80 placeholder="e.g. 15 Shorts pack"')) + fld("Note", area("note", "", "maxlength=2000"), true), "Add payment");
const payRow = p => { const manual = /^manual_/.test(p.id);
  return `<li class="rl-row${p.refunded ? " dim" : ""}"><span class="rl-when">${esc(dmy(p.paid_at))}</span><span class="rl-rb"><b>${esc(p.payer_name || p.email || "")} · ${esc(money(p))}</b><small data-ed-view="pay${esc(p.id)}">${esc([p.package, manual ? (p.source || "manual").replace("manual:", "manual · ") : "Stripe", p.note].filter(Boolean).join(" · "))}</small>${edForm("pay" + p.id, "payNote", { id: p.id }, fld("Note", area("note", p.note, "maxlength=2000"), true))}</span>
    <span class="rl-acts">${p.voided_at ? chip("voided", "r") : p.refunded ? chip("refunded", "r") : ""}${edLink("pay" + p.id, "Note")}${manual && !p.voided_at ? sure("payVoid", { id: p.id }, "Void", "Void this payment?") : ""}${manual && p.voided_at ? `<button type="button" class="rl-link" data-ed-now="payUnvoid" data-id="${esc(p.id)}">Restore</button>` : ""}</span></li>`; };
ACT.payUnvoid = async (f, d) => { await rpc("crm_payment_void", { p_id: d.id, p_undo: true }); return { msg: "Payment restored" }; };

/* ================= register ================= */
let ME = null;
const P = (window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {});
const page = (title, head, load, view, wire) => ({ title, head, src: () => null, load: async A => { ME = ME || await A.me().catch(() => null); return load(A); }, view: (d, A) => view(d, A), wire: A => { wireEdits(A); if (wire) wire(A); } });
/* Today's title is the greeting (the reel's "Good afternoon, James"); side.js reads head[0] when it draws the header */
const hello = () => { const h = +new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date()); return `${h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${esc((ME && ME.name ? ME.name.split(/\s+/)[0] : "") || "founders")}`; };
P.overview = page("Today", ["Today", "What needs doing now?"], A => snap(A, true), viewToday);
const loadToday = P.overview.load; P.overview.load = async A => { const d = await loadToday(A); P.overview.head[0] = hello(); return d; };
P.jobs = page("Jobs", ["Jobs", "Where is every job, from new lead to renewal?"], A => snap(A, true), viewJobs);
P.job = page("Job", ["Job", "Where is this job, and what happened so far?"], async A => { const x = await loadJob(A), c = model(x.S).cards.find(k => k.id === x.id); const ob = x.kind === "obl" ? (x.S.obligations || []).find(k => String(k.id) === x.key) : null; P.job.head[0] = c ? esc(c.title) : ob ? esc(cname(model(x.S), ob.client_id)) : "Job"; return x; }, viewJob);
P.clientlist = page("Clients", ["Clients", "Who do we work for, and who needs something?"], A => snap(A, true), viewClients, wireClients);
P.client = page("Client", ["Client", "What do we owe this client, and what have they paid?"], async A => { const x = await loadClient(A); P.client.head[0] = x.c ? esc(x.c.name) : "Client"; return x; }, viewClient);
P.money = page("Money", ["Money", "What came in, what is unpaid, and how far are we from $10k a month?"], A => snap(A, true), viewMoney);
P.calendar = page("Calendar", ["Calendar", "What is booked or due in the next 14 days?"], A => snap(A, true), viewCalendar);

/* ---------- menu: plan meter (MRR vs goal), signed-in founder in the top bar ---------- */
function meter() {
  const r = window.BEJU_CRM_REPLIES, raw = r && r.raw, box = document.getElementById("rl-meter"); if (!box) return;
  const m = raw && Array.isArray(raw.retainers) ? M().mrr(raw.retainers) : null; if (!m) return;
  const pct = 100 * m.mrr / GOAL;
  box.innerHTML = `<span class="rl-mh"><b>Monthly recurring</b><small><span data-m="money.mrr">${usd(m.mrr)}</span> of $${Math.round(GOAL / 1000)}k</small></span><span class="rl-bar"><i class="${w5(pct)}"></i></span>`;
  box.hidden = false;
}
addEventListener("beju-crm:data", meter);
async function who() {
  const sb = window.BEJU_CRM_SB, el = document.getElementById("rl-me"); if (!sb || !el || el.dataset.done) return;
  try {
    const { data } = await sb.auth.getSession(); const u = data && data.session && data.session.user; if (!u) return;
    const { data: p } = await sb.from("profiles").select("name,email").eq("id", u.id).maybeSingle();
    const name = (p && p.name) || u.email || ""; el.dataset.done = "1";
    el.innerHTML = `<span class="rl-av">${esc(initials(name))}</span><span class="rl-mn"><b>${esc(name)}</b><small>Co-founder</small></span>`;
    el.hidden = false;
  } catch (e) { /* the name is extra: never break the page */ }
}
addEventListener("beju-crm:data", who);

/* ================= Inbox (12-19 SIMAS: "an inbox like Instantly, under People") =================
   Read-only. Every lead conversation from public.threads (full bodies), newest first. Left: filters with counts. Middle: conversations.
   Right: the whole conversation. Replies still go out through the autopilot / middleman; a waiting draft or approval links to Needs your OK. */
const IB_F = [["all", "All conversations"], ["waiting", "They wrote last"], ["ok", "Needs your OK"], ["simas", "Simas"], ["benas", "Benas"]];
const ibSide = (c, inbox) => c && /^(simas|benas)$/i.test(c.owner || "") ? c.owner.toLowerCase() : (/^(simas|simon)/.test(lc(inbox).split("@")[0]) ? "simas" : /^(ben|benas)/.test(lc(inbox).split("@")[0]) ? "benas" : "");
async function loadInbox(A) {
  const sb = A.sb();
  const [S, th, dr, ap] = await Promise.all([snap(A),
    sb.from("threads").select("lead_email,at,direction,subject,snippet,inbox").order("at", { ascending: false }).limit(2500),
    sb.from("drafts").select("id,lead_email,status,created_at").is("sent_at", null).not("status", "in", "(rejected,sent,cancelled)").then(r => r, () => ({ data: [] })),
    sb.from("approvals").select("id,lead_email,title,status").not("status", "in", "(done,cancelled)").then(r => r, () => ({ data: [] }))]);
  if (th.error) throw th.error;
  const o = model(S), byEm = {}; o.cards.forEach(c => { if (c.email && !byEm[c.email]) byEm[c.email] = c; });
  const okBy = {}; (ap.data || []).forEach(a => { if (a.lead_email) okBy[lc(a.lead_email)] = { aid: a.id, title: a.title }; });
  (dr.data || []).forEach(d => { const k = lc(d.lead_email); if (k && !okBy[k]) okBy[k] = { draft: true }; });
  const conv = new Map();
  (th.data || []).forEach(m => { const k = lc(m.lead_email); if (!k) return; let c = conv.get(k);
    if (!c) { c = { email: k, last: m, n: 0, inbox: m.inbox }; conv.set(k, c); } c.n++; });
  const list = [...conv.values()].map(c => { const card = byEm[c.email];
    return { ...c, name: (card && card.title) || c.email, side: ibSide(card, c.inbox), waiting: c.last.direction === "in", ok: okBy[c.email] || null, stage: card ? card.stage : "" }; });
  return { list, at: new Date().toISOString() };
}
function viewInbox(d) {
  const P = new URLSearchParams(location.search), f = IB_F.some(([k]) => k === P.get("f")) ? P.get("f") : "all", sel = lc(P.get("t") || "");
  const pick = { all: () => true, waiting: c => c.waiting, ok: c => !!c.ok, simas: c => c.side === "simas", benas: c => c.side === "benas" };
  const L = d.list.filter(pick[f]);
  const fl = IB_F.map(([k, l]) => `<li><a href="?p=inbox${k === "all" ? "" : "&amp;f=" + k}" data-hb-p="inbox"${k === "all" ? "" : ` data-hb-x="f=${k}"`}${k === f ? ' aria-current="page"' : ""}><span>${esc(l)}</span><i class="ssub-n">${nf.format(d.list.filter(pick[k]).length)}</i></a></li>`).join("");
  const row = c => `<li><a class="ib-row${c.email === sel ? " on" : ""}${c.waiting ? " in" : ""}" href="?p=inbox&amp;t=${esc(encodeURIComponent(c.email))}" data-ib="${esc(c.email)}">
      <span class="ib-av">${esc((c.name.replace(/[^A-Za-z]/g, "")[0] || "?").toUpperCase())}</span>
      <span class="ib-rb"><span class="ib-r1"><b>${esc(cut(c.name, 34))}</b><time>${esc(age(ms(c.last.at)))}</time></span>
      <span class="ib-sub">${esc(cut(c.last.subject || "(no subject)", 48))}</span>
      ${c.last.snippet ? `<span class="ib-sn">${c.last.direction === "out" ? "You: " : ""}${esc(cut(String(c.last.snippet).replace(/\s+/g, " "), 90))}</span>` : ""}
      <span class="ib-tags">${c.waiting ? `<i class="ib-tag w">They wrote last</i>` : ""}${c.ok ? `<i class="ib-tag k">${c.ok.draft ? "Draft ready" : "Needs your OK"}</i>` : ""}${c.side ? `<i class="ib-tag">${c.side === "simas" ? "Simas" : "Benas"}</i>` : ""}</span></span></a></li>`;
  return `<div class="ib">
    <nav class="ssub ib-f" aria-label="Inbox filters"><div class="ssub-c"><b class="ssub-h">Inbox</b><ul>${fl}</ul><p class="ib-note">Read-only. Replies still go out through the autopilot and middleman.</p></div></nav>
    <section class="ib-list" aria-label="Conversations"><input class="rl-find" id="ib-q" type="search" placeholder="Find a name, email or subject" aria-label="Find a conversation">
      <ul id="ib-ul">${L.length ? L.slice(0, 400).map(row).join("") : `<li class="rl-empty">Nothing here.</li>`}</ul>
      <p class="rl-foot">${nf.format(L.length)} conversations${L.length > 400 ? ", newest 400 shown" : ""}. From the threads table, read ${esc(age(ms(d.at)))}.</p></section>
    <section class="ib-conv" id="ib-conv" aria-live="polite">${sel ? `<p class="rl-empty">Reading…</p>` : `<p class="rl-empty">Pick a conversation.</p>`}</section>
  </div>`;
}
async function ibOpen(A, email, d) {
  const box = document.getElementById("ib-conv"); if (!box || !email) return;
  box.innerHTML = `<p class="rl-empty">Reading…</p>`;
  const r = await A.sb().from("threads").select("at,direction,subject,snippet,body,inbox").eq("lead_email", email).order("at", { ascending: true }).limit(60);
  if (document.getElementById("ib-conv") !== box) return;
  if (r.error) { box.innerHTML = `<p class="rl-empty">Couldn't read this conversation.</p>`; return; }
  const c = d && d.list.find(x => x.email === email), M = r.data || [];
  box.innerHTML = `<header class="ib-ch"><div><h2>${esc(cut((M[M.length - 1] || {}).subject || "(no subject)", 90))}</h2><small>${esc(c ? c.name : email)} · ${esc(email)}${c && c.inbox ? ` · via ${esc(c.inbox)}` : ""}</small></div>
      <div class="rl-acts">${c && c.ok && c.ok.aid ? go("approvals", "Open in Needs your OK", "id=" + c.ok.aid, "rl-pill") : ""}<a class="rl-link" href="?p=job&amp;id=${esc(encodeURIComponent("lead:" + email))}" data-hb-p="job" data-hb-x="id=${esc(encodeURIComponent("lead:" + email))}">Open job</a></div></header>
    <ol class="ib-msgs">${M.map(m => `<li class="ib-m ${m.direction === "out" ? "out" : "in"}"><div class="ib-mh"><b>${m.direction === "out" ? esc("Us · " + (m.inbox || "")) : esc(c ? c.name : email)}</b><time>${esc(dmy(m.at))} ${esc(hm(ms(m.at)))}</time></div><p>${esc(mailText(m))}</p></li>`).join("") || `<li class="rl-empty">No messages.</li>`}</ol>`;
  box.scrollTop = box.scrollHeight;
}
function wireInbox(A) {
  const root = document.querySelector(".ib"); if (!root) return;
  const d = CACHE_IB; const sel = new URLSearchParams(location.search).get("t"); if (sel) ibOpen(A, lc(sel), d);
  root.addEventListener("click", ev => { const a = ev.target.closest("a[data-ib]"); if (!a || ev.metaKey || ev.ctrlKey) return; ev.preventDefault(); ev.stopPropagation();
    root.querySelectorAll(".ib-row.on").forEach(x => x.classList.remove("on")); a.classList.add("on");
    const u = new URL(location.href); u.searchParams.set("t", a.dataset.ib); history.replaceState(history.state, "", u); ibOpen(A, a.dataset.ib, d); });
  const q = document.getElementById("ib-q");
  q && q.addEventListener("input", () => { const v = lc(q.value.trim()); root.querySelectorAll("#ib-ul > li").forEach(li => { li.hidden = !!v && !lc(li.textContent).includes(v) && !lc(li.querySelector("[data-ib]")?.dataset.ib || "").includes(v); }); });
}
let CACHE_IB = null;
P.inbox = page("Inbox", ["Inbox", "Every lead conversation, newest first. Read-only: replies go out through the autopilot and middleman."], async A => (CACHE_IB = await loadInbox(A)), viewInbox, wireInbox);

/* ================= Claude tabs per founder + the scraper (12-19 SIMAS: "see Simas's and Benas's Claudes, what each tab is doing;
   the scraper is very important, track its progress"). public.ai_jobs: each tab reports itself with
   scripts/ai_jobs_sync.py set <id> <lane> <status> "title" ["last line"] [--side benas]. No row = "not reporting", never a guess. ================= */
const AJ_OK = l => l && !/\/Users\/|transcript:|\.jsonl|https?:\/\//i.test(l);
async function loadClaudes(A) {
  const sb = A.sb(), since = new Date(Date.now() - 7 * DAY).toISOString();
  const [j, st, pc] = await Promise.all([
    sb.from("ai_jobs").select("id,side,lane,title,status,started_at,updated_at,last_line").or(`status.in.(queued,running),updated_at.gte.${since}`).order("updated_at", { ascending: false }).limit(500),
    sb.from("sync_status").select("name,ran_at,ok,detail").in("name", ["new_lead_target", "lead_adds"]).then(r => r, () => ({ data: [] })),
    sb.rpc("crm_push_counts").then(r => r.error ? null : r.data, () => null)]);
  return { jobs: must(j), sync: st.data || [], push: pc, at: new Date().toISOString() };
}
function viewClaudes(d) {
  const s = new URLSearchParams(location.search).get("s") || "simas", now = Date.now();
  const stOf = j => j.status === "running" ? ((now - ms(j.updated_at)) / 36e5 <= 2 ? ["Working", "g"] : ["Quiet " + ago(j.updated_at).replace(" ago", ""), ""]) : j.status === "failed" ? ["Failed", "r"] : j.status === "queued" ? ["Queued", ""] : ["Done", ""];
  const row = j => { const st = stOf(j); return `<li class="rl-row"><span class="rl-rb"><b>${esc(cut(j.title || j.id, 90))} <i class="rl-st ${st[1]}">${esc(st[0])}</i></b>${AJ_OK(j.last_line) ? `<small>${esc(cut(j.last_line, 180))}</small>` : ""}</span><span class="rl-when">${esc(ago(j.updated_at))}</span></li>`; };
  const ord = { running: 0, queued: 1, failed: 2, done: 3 };
  if (s === "scraper") {
    const J = d.jobs.filter(j => j.lane === "scraper"), live = J.find(j => j.status === "running"), last = J[0];
    const tgt = d.sync.find(x => x.name === "new_lead_target"), P = d.push;
    const state = live ? stOf(live)[0] : last ? `Last report ${ago(last.updated_at)}` : "Not reporting";
    return `<div class="rl-wrap">
      <div class="rl-hello"><div><h2>Scraper</h2><p>Finds new leads, checks they fit, and hands them over to be pushed into campaigns.</p></div></div>
      <div class="rl-kpis rl-k4">
        ${kpi("bolt", live ? "green" : "n", "scraper.state", esc(state), live ? esc(cut(live.title || "", 60)) : "no scraper run is open")}
        ${kpi("chart", "n", "scraper.progress", AJ_OK((live || last || {}).last_line) ? esc(cut((live || last).last_line, 40)) : "—", "scraped · fit · new, not sent yet (from the scraper's own report)")}
        ${kpi("users", "n", "leads.today", P ? nf.format(P.today.all) : "—", P ? `pushed into campaigns today · Simas ${P.today.simas ? nf.format(P.today.simas) : "—"} · Benas ${P.today.benas ? nf.format(P.today.benas) : "—"}` : "push ledger not read")}
        ${kpi("flag", tgt && tgt.ok === false ? "red" : "n", "scraper.target", tgt && /^\d+/.test(String(tgt.detail || "")) ? nf.format(+String(tgt.detail).match(/^\d+/)[0]) : "—", tgt ? `today's lead target (${esc(cut(String(tgt.detail || ""), 60))}) · ${tgt.ok === false ? "last run FAILED" : "OK"} · ${esc(ago(tgt.ran_at))}` : "target job has not run")}
      </div>
      ${card("Scraper runs, last 7 days", J.length ? `<ul class="rl-rows">${J.map(row).join("")}</ul>` : empty("The scraper has not reported any run. It reports once its tab calls the job reporter (see below)."))}
      <p class="rl-foot">Progress comes from the scraper tab itself: it calls scripts/ai_jobs_sync.py set scraper:&lt;run&gt; scraper running "title" "scraped N · fit N · new unsent N" as it goes. Pushed today = the push ledger (same as Today). Nothing here is estimated.</p>
    </div>`;
  }
  const J = d.jobs.filter(j => (j.side || "simas") === s && j.lane !== "scraper"), who = s === "benas" ? "Benas" : "Simas";
  const lanes = [...new Set(RUN_LANES[s].filter(l => l !== "scraper").concat(J.map(j => j.lane || "other")))];
  const run = J.filter(j => j.status === "running" && (now - ms(j.updated_at)) / 36e5 <= 2).length, fail = J.filter(j => j.status === "failed" && now - ms(j.updated_at) < DAY).length;
  return `<div class="rl-wrap">
    <div class="rl-hello"><div><h2>${who}'s Claude</h2><p>What each of ${who}'s Claude tabs is doing. Last 7 days, newest first.</p></div></div>
    <div class="rl-kpis rl-k4">${kpi("bolt", run ? "green" : "n", "ai." + s + ".run", nf.format(run), "working now (update in the last 2 h)")}${kpi("alert", fail ? "red" : "n", "ai." + s + ".fail", nf.format(fail), "failed in 24 h")}${kpi("check", "n", "ai." + s + ".done", nf.format(J.filter(j => j.status === "done").length), "done in 7 days")}${kpi("refresh", "n", "ai." + s + ".q", nf.format(J.filter(j => j.status === "queued").length), "queued")}</div>
    ${J.length ? lanes.map(l => { const L = J.filter(j => (j.lane || "other") === l).sort((a, b) => ord[a.status] - ord[b.status] || ms(b.updated_at) - ms(a.updated_at));
      return card(esc(RUN_NAME[l] || l), L.length ? `<ul class="rl-rows">${L.slice(0, 25).map(row).join("")}</ul>${L.length > 25 ? `<p class="rl-foot">${L.length - 25} older not shown.</p>` : ""}` : empty("Nothing reported in 7 days.")); }).join("")
      : card(`${who}'s tabs`, empty(`${who}'s Claude tabs do not report yet. Each tab needs to call the job reporter when it starts, every few steps, and when it ends (scripts/ai_jobs_sync.py set … --side ${s}).`))}
    <p class="rl-foot">From public.ai_jobs, read ${esc(ago(d.at))}. A tab with no row is "not reporting", never a guess. Paths and links in status lines are hidden.</p>
  </div>`;
}
P.claudes = page("Claude tabs", ["Claude tabs", "What each founder's Claude tabs and the scraper are doing."], loadClaudes, viewClaudes);

/* ================= Brief forms (12-19 SIMAS: "the forms they fill after a positive reply") =================
   public.form_leads_v2: one row per brief form, with how far that lead got (form, sample, scope, paid, lost). */
const FORM_ST = [["form", "Form only"], ["sample", "Sample"], ["scope", "Scope sent"], ["paid", "Paid"], ["lost", "Lost"]];
async function loadForms(A) { return { rows: await A.all("form_leads_v2", "email,lead_email,submitted_at,name,channel,post_freq,needs,owner,stage,value_usd,verdict,paid_usd,scope_url"), at: new Date().toISOString() }; }
function viewForms(d) {
  const s = new URLSearchParams(location.search).get("s") || "", L = d.rows.filter(r => !s || r.stage === s).sort((a, b) => ms(b.submitted_at) - ms(a.submitted_at));
  const n30 = d.rows.filter(r => Date.now() - ms(r.submitted_at) < 30 * DAY).length, lbl = Object.fromEntries(FORM_ST);
  const tr = r => { const em = lc(r.lead_email || r.email); return `<tr><td>${esc(dmy(r.submitted_at))}</td><td><a href="?p=job&amp;id=${esc(encodeURIComponent("lead:" + em))}" data-hb-p="job" data-hb-x="id=${esc(encodeURIComponent("lead:" + em))}"><b>${esc(r.name || em)}</b></a><small class="rl-kc">${esc(em)}</small></td><td>${esc(r.owner || "—")}</td><td>${r.channel && safe(r.channel) ? `<a href="${esc(safe(r.channel))}" target="_blank" rel="noopener noreferrer">channel</a>` : esc(cut(r.channel || "—", 30))}</td><td>${esc(cut(r.post_freq || "—", 30))}</td><td><i class="rl-st${r.stage === "paid" ? " g" : r.stage === "lost" ? " r" : ""}">${esc(lbl[r.stage] || r.stage || "—")}</i></td><td>${r.paid_usd ? usd(r.paid_usd) + " paid" : r.value_usd ? usd(r.value_usd) + " a month (est.)" : "—"}</td></tr>`; };
  return `<div class="rl-wrap">
    <div class="rl-kpis rl-k4">${kpi("send", "n", "forms.all", nf.format(d.rows.length), "brief forms, all time")}${kpi("refresh", "n", "forms.30", nf.format(n30), "in the last 30 days")}${kpi("cash", "green", "forms.paid", nf.format(d.rows.filter(r => r.stage === "paid").length), "became paying")}${kpi("alert", "amber", "forms.open", nf.format(d.rows.filter(r => r.stage === "form" || r.stage === "sample" || r.stage === "scope").length), "still open: form, sample or scope")}</div>
    ${card(s ? esc(lbl[s] || s) : "Every brief form", L.length ? `<div class="hb-scroll"><table class="hb-tbl"><thead><tr><th>Sent</th><th>Who</th><th>Owner</th><th>Channel</th><th>Posts</th><th>Where now</th><th>Value</th></tr></thead><tbody>${L.map(tr).join("")}</tbody></table></div>` : empty("No forms here."))}
    <p class="rl-foot">From public.form_leads_v2 (the brief form a lead fills after a positive reply), read ${esc(ago(d.at))}. Value a month is our price ladder by how often they post, an estimate; paid is real.</p>
  </div>`;
}
P.forms = page("Brief forms", ["Brief <em class=\"sf\">forms</em>", "Who filled in the brief after a positive reply, and how far each one got."], loadForms, viewForms);

/* 12-19: Clients "Both / Mine" chip (each founder's choice, kept in this browser) */
document.addEventListener("click", ev => { const b = ev.target.closest("[data-clmine]"); if (!b) return;
  localStorage.setItem("beju-cl-mine", b.dataset.clmine); const sec = new URLSearchParams(location.search).get("s");
  window.BEJU_CRM_PAGE && window.BEJU_CRM_PAGE("clientlist", sec ? { s: sec } : {}); });

/* 12-19 SIMAS (CloseCRM right panel): on Jobs and Calendar a click opens the job's details on the right; the page stays.
   Cmd/Ctrl-click or "Open full page" still opens ?p=job&id=… . Edits happen on the full page (forms are hidden in the panel). */
(() => {
  let pan = null, seq = 0;
  const close = () => { if (!pan) return; pan.remove(); pan = null; document.removeEventListener("keydown", onKey, true); };
  const onKey = ev => { if (ev.key === "Escape") { ev.stopPropagation(); close(); } };
  async function open(id, from) {
    const A = window.BEJU_CRM_API; if (!A) return false;
    close(); const my = ++seq;
    pan = document.createElement("aside"); pan.className = "rl-peek"; pan.setAttribute("role", "dialog"); pan.setAttribute("aria-label", "Details");
    const full = `?p=job&id=${encodeURIComponent(id)}`;
    pan.innerHTML = `<header class="rl-pkh"><a class="rl-pill" href="${esc(full)}" data-hb-p="job" data-hb-x="id=${esc(encodeURIComponent(id))}">Open full page</a><button type="button" class="rl-pkx" aria-label="Close">×</button></header><div class="rl-pkb"><p class="rl-empty">Reading…</p></div>`;
    document.body.appendChild(pan); document.addEventListener("keydown", onKey, true);
    pan.querySelector(".rl-pkx").addEventListener("click", () => { close(); from?.focus?.(); });
    pan.querySelector("a[data-hb-p]").addEventListener("click", () => close());
    pan.querySelector(".rl-pkx").focus();
    try { const x = await loadJob(A, id); if (my !== seq || !pan) return true;
      const c = model(x.S).cards.find(k => k.id === x.id), ob = x.kind === "obl" ? (x.S.obligations || []).find(k => String(k.id) === x.key) : null;
      pan.querySelector(".rl-pkb").innerHTML = `<h2 class="rl-pkt">${esc(c ? c.title : ob ? cname(model(x.S), ob.client_id) : id)}</h2>${viewJob(x)}`;
    } catch (e) { if (pan) pan.querySelector(".rl-pkb").innerHTML = `<p class="rl-empty">Couldn't read this job. ${esc(String(e && e.message || e).slice(0, 120))}</p>`; }
    return true;
  }
  const pg = () => new URLSearchParams(location.search).get("p");
  const hit = ev => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return null;
    if (pg() !== "jobs" && pg() !== "calendar") return null;
    if (ev.target.closest(".rl-peek")) return null;
    const a = ev.target.closest("a.rl-job[data-hb-x]"); if (a) return [new URLSearchParams(a.dataset.hbX).get("id") || "", a];
    if (ev.target.closest("a, button, input, select, textarea")) return null;
    const r = ev.target.closest("[data-peek]"); return r ? [r.dataset.peek, r] : null; };
  document.addEventListener("click", ev => { const h = hit(ev); if (!h || !h[0]) return; ev.preventDefault(); ev.stopImmediatePropagation(); open(h[0], h[1]); }, true);
  document.addEventListener("keydown", ev => { if (ev.key !== "Enter" && ev.key !== " ") return; const r = ev.target.closest?.("[data-peek]"); if (!r || (pg() !== "calendar" && pg() !== "jobs")) return; ev.preventDefault(); open(r.dataset.peek, r); });
  addEventListener("popstate", close);
  window.BEJU_PEEK_CLOSE = close;
})();
})();
