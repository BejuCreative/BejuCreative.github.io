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
const initials = s => { const w0 = String(s || "?").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/), t = w0.filter(x => !/^(dr|mr|mrs|ms|miss|mx|prof|sir|dame)$/i.test(x)), w = t.length ? t : w0;   /* r10 #27: "Dr. Ann Smith" = AS, as on Clients */ return ((w[0] || "?")[0] + ((w[1] || w[0] || "")[w[1] ? 0 : 1] || "")).toUpperCase(); };
function vStart(ymd) {   // the UTC instant of Vilnius midnight on ymd
  const g = new Date(ymd + "T00:00:00Z"), p = {};
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(g).forEach(x => p[x.type] = x.value);
  return +g - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - +g);
}
const usDay = t => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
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
/* 12-22 HUB: the build state beside "videos left" (metrics.js buildState), its date and its source under it */
const bsTxt = rows => { const b = window.BEJU_METRICS.buildState(rows); return esc(b.txt + (b.on ? " · " + b.on : "")); };
const bsLine = rows => { const b = window.BEJU_METRICS.buildState(rows); return `<small class="rl-kc">${chip(b.txt + (b.on ? " · " + b.on : ""), { risk: "r", watch: "o", ok: "g" }[b.tone])} ${esc(b.src || "No state yet: read the client's emails before you build")}</small>`; };
const back = (p, label) => `<a class="rl-back" href="?p=${esc(p)}" data-hb-p="${esc(p)}">${ic("back")}${esc(label)}</a>`;
const STAGE_ICON = { new: ["mail", "blue"], replied: ["reply", "violet"], sample: ["video", "orange"], offer: ["send", "amber"], paid: ["cash", "green"], production: ["film", "teal"], delivered: ["check", "green"], renewal: ["refresh", "red"] };

/* ---------- ONE snapshot for every business screen (60 s) ---------- */
let SNAP = null, SNAP_AT = 0, SNAP_P = null, SNAP_GEN = 0;   // SNAP_GEN: bumped by drop() / reload, so a read started before a change is never reused or cached
const repliesReady = () => { const r = window.BEJU_CRM_REPLIES; return r && r.d && Array.isArray(r.d.replyWaitAll) ? r : null; };
const waitReplies = () => repliesReady() ? Promise.resolve() : new Promise(res => { const f = () => { if (repliesReady()) { removeEventListener("beju-crm:data", f); res(); } }; addEventListener("beju-crm:data", f); setTimeout(() => { removeEventListener("beju-crm:data", f); res(); }, 9000); });
async function readSnap(A) {
  const sb = A.sb(), now = Date.now(), d30 = new Date(now - 30 * DAY).toISOString(), from = new Date(vStart(vDate(now)) - DAY).toISOString();
  const [clients, orders, payments, retainers, scopes, oblOpen, oblRecent, calls, leadStage, pipeline, approvals, drafts, fathom, inboxDay, push, owed, scopeItems, fxCalls, promises, callTasks, calls15, syncOut, readyLeads, fresh, noResult] = await Promise.all([
    A.all("clients", "id,name,emails,show,drive_folder,notes,plan,ghl_contact_id,archived_at"),
    A.all("order_progress", "id,client_id,client,kind,status,bought,delivered,left_to_deliver,made_not_sent,opened_at,period_end,last_delivery_at,expected_by_now,folder,build_state,build_state_on,build_state_src", q => q.neq("status", "legacy")),
    A.all("payments", "id,client_id,email,payer_name,amount,currency,package,paid_at,refunded,note,source,voided_at"),
    A.all("retainers", "id,email,name,amount,currency,interval,interval_count,status,started_at,current_period_end,cancel_at_period_end,invoices_paid,monthly_usd"),
    A.all("scopes", "slug,client,email,offer,amount,currency,monthly,sent_at,paid_at,status,url"),
    A.all("obligations", "id,client_id,kind,title,due_at,owner,status,done_at,note,proof", q => q.eq("status", "open")),
    A.all("obligations", "id,client_id,kind,title,due_at,owner,status,done_at,note,proof", q => q.in("status", ["done", "missed", "waived"]).gte("updated_at", d30)),
    A.all("calls", "uid,name,email,title,start_at,end_at,status,meet_url", q => q.gte("start_at", from)),
    A.all("lead_stage", "email,name,owner,stage,stage_since,last_contact_at", q => q.in("stage", ["replied", "engaged", "proposal", "committed"])),
    A.all("pipeline", "email,name,show,owner,status,yes_at,delivered_at,stage_changed_at,updated_at,drive_link,fu_stage"),
    A.all("approvals", "*", q => q.in("status", ["pending", "held"])).catch(() => null),
    A.all("drafts_waiting", "*").catch(() => null),
    A.all("fathom_followups", "id,lead_name,lead_email,slot_start,slot_text,meeting_title,approval_id,action", q => q.eq("action", "card_failed")).catch(() => null),   // Astra 12-20 #13: the writer never writes "card"; a FAILED card is the one nobody else shows
    A.all("inbox_daily", "email,new_leads,sent,replies", q => q.eq("day", usDay(now))).catch(() => null),   // 12-20: Instantly's sending day (US Central), same as Outreach
    sb.rpc("crm_push_counts").then(r => r.error ? null : r.data, () => null),   // 12-19: push_ledger counts, both founders (no emails)
    sb.rpc("crm_client_owed").then(r => r.error ? null : r.data, () => null),   // 12-19 r4: one owed rule (videos owed this paid period)
    A.all("scope_items", "id,client_id,area,title,detail,due_at,status").catch(() => null),   // 12-20: what we promised each client (Hub fills it, read-only here)
    A.all("fathom_calls", "recording_id,title,start_at,end_at,emails,client_id,lead_email,action_items,share_url", q => q.gte("start_at", new Date(now - 14 * DAY).toISOString())).catch(() => null),   // 12-20 Hub: said on a call -> must be in the CRM
    A.all("promises", "id,lead_email,promise,status,owner,due_at", q => q.or(`status.eq.open,created_at.gte.${new Date(now - 60 * DAY).toISOString()}`)).catch(() => null),
    A.all("call_tasks", "id,touch_id,lead_email,text,owner,due_at", q => q.is("done_at", null)).catch(() => null),   // 12-20 action queue: open call tasks
    A.all("calls", "uid,email,start_at,status", q => q.gte("start_at", new Date(now - 15 * DAY).toISOString())).catch(() => null),
    A.all("sync_status", "name,ran_at,ok,detail", q => q.in("name", ["new_lead_target", "instantly"])).catch(() => null),
    sb.rpc("crm_ready_leads").then(r => r.error || !r.data || Array.isArray(r.data) || !("all" in r.data) ? null : r.data, () => null),   // 12-20 Simas: leads ready to push today
    window.BEJU_FRESH ? Promise.race([sb.rpc("crm_fresh_shorts").then(r => r.error || !Array.isArray(r.data) ? null : r.data, () => null), new Promise(res => setTimeout(res, 15000, null))]) : null,   // 12-22 Hub: got a Short in the last 24 hours (fresh.js)
    window.BEJU_CALLS_OPEN ? window.BEJU_CALLS_OPEN(A) : null,   // 12-22 Simas: people who had a call and have no written result (calls.js)
  ]);
  await waitReplies();
  const R = repliesReady(), AP = window.BEJU_APPROVALS;
  const goes = approvals && AP ? AP.queue({ approvals, drafts, pipeline: (R && R.raw && R.raw.pipeline) || [] }).items.filter(x => x.status !== "held") : null;
  return { clients: clients.filter(c => !c.archived_at), archived: clients.filter(c => c.archived_at), orders, payments, retainers, scopes, scopeItems, fxCalls, promises, calls15, callTasks, readyLeads, noResult, fresh, syncOut, oblRecent, inboxDay, push, owed, fathom, obligations: oblOpen.concat(oblRecent), calls, leadStage, pipeline, goes,
    replies: R ? R.d.replyWaitAll.map(x => ({ email: x.email, name: x.name, due: x.due, detail: x.detail, owner: x.owner })) : null, at: now };
}
function snap(A, fresh) {
  if (!fresh && SNAP && Date.now() - SNAP_AT < 60000) return Promise.resolve(SNAP);
  if (SNAP_P && SNAP_P.gen === SNAP_GEN) return SNAP_P;   // a read started since the last drop() is new enough to share
  const gen = SNAP_GEN, p = readSnap(A).then(s => { if (gen === SNAP_GEN) { SNAP = s; SNAP_AT = Date.now(); } return s; }).finally(() => { if (SNAP_P === p) SNAP_P = null; });
  p.gen = gen; SNAP_P = p;
  return p;
}
function model(S) {
  const now = Date.now(), t = vDate(now);
  const o = M().ops({ ...S, replies: S.replies || [], goes: S.goes || [] }, now, { dayOf: vDate, startToday: vStart(t), endToday: vStart(addD(t, 1)), goal: GOAL });
  o.repliesKnown = Array.isArray(S.replies); o.goesKnown = Array.isArray(S.goes); o.at = S.at; o.S = S;
  return o;
}
window.BEJU_OPS = { snap, model, readSnap, drop() { SNAP = null; SNAP_AT = 0; SNAP_GEN++; TD_JAT = 0; TD_GEN++; } };   // r4 fix: drop() = the next read is fresh (side.js on a forced refresh)   // the check script and the menu meter read the same

/* ================= Today ================= */
/* r4 (Simas 12-19, docs/CRM-ROUND4-PLAN.md): four headlines and one list, nothing else. Lead funnel numbers live on Outreach.
   1 Cash in this month (USD payments, Vilnius month: data-m money.month, same as Money); the goal % is MRR vs $10k, same as Money
   2 Calls today (booked + Fathom 'held'; calls agreed on a call but not booked sit apart in an outlined chip, not counted)
   3 Videos due today (video obligations due before tonight, late ones red; data-m due.videos, same as Calendar). Logos = platforms of
     today's GHL scheduled posts, only when GHL says so.
   4 Need attention (crm_client_journey: any health flag or mood 'risk'; lost clients left out). r7: the same rule as Clients > Need attention
     (clients4.js inStage 'attn'), so the card and the tab it opens show the same clients. Avatars open the client panel.
   Below: ONE "Today" list (calls, calls to book, videos and posts due, replies waiting, approvals), late first. */
let TD_J = null, TD_JAT = 0, TD_JP = null, TD_GEN = 0, TD_RING = false;
const tdHash = s => { let h = 0; for (const ch of String(s || "")) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h) % 8; };
const tdIcon = n => (window.BEJU_ICON ? window.BEJU_ICON(n) : "");
const tdLogo = (n, sz = 16) => (window.BEJU_LOGO ? window.BEJU_LOGO(n, sz) : "");
function tdJourney(A) {   // crm_client_journey, cached 60 s; null = not read (the card says so, never a guess)
  if (TD_J && Date.now() - TD_JAT < 60000) return Promise.resolve(TD_J);
  if (TD_JP && TD_JP.gen === TD_GEN) return TD_JP;   // r7: a read started before drop() is not shared, and never stamps the cache fresh
  /* r9 #0: the same guard as clients4.js load (r8 #16): a video obligation marked done inside the client's period is a delivery, so
     "nothing_sent" goes when the latest one is in the period. Same read (kind video, status done, last 400 days); if it fails the flags stay. */
  const since = new Date(Date.now() - 400 * 864e5).toISOString();
  const obd = A.all("obligations", "client_id,done_at", q => q.eq("kind", "video").eq("status", "done").gte("done_at", since)).then(r => r, () => null);
  /* r11: late or missed posting slots get the same red "N posts late" flag as clients4.js load (r11 #10), so Today and Clients count one set */
  const opd = A.all("obligations", "client_id,due_at,status", q => q.eq("kind", "posting_day").in("status", ["open", "missed"]).lt("due_at", new Date().toISOString())).then(r => r, () => null);
  const gen = TD_GEN, p = Promise.all([A.sb().rpc("crm_client_journey").then(r => r.error || !Array.isArray(r.data) ? null : r.data, () => null), obd, opd])
    .then(([d, ob, op]) => { if (!d) return null; const last = {}, pl = {}, s30 = Date.now() - 30 * 864e5;
      (ob || []).forEach(o => { if (o.client_id && o.done_at && !(last[o.client_id] >= o.done_at)) last[o.client_id] = o.done_at; });
      (op || []).forEach(o => { if (!o.client_id || !o.due_at) return; if (o.status === "open" || (o.status === "missed" && +new Date(o.due_at) >= s30)) pl[o.client_id] = (pl[o.client_id] || 0) + 1; });
      return d.map(c => { const ld = last[c.id], ps = (c.videos || {}).period_start, pn = pl[c.id];
        let f = c.health_flags || [];
        if (ld && ps && +new Date(ld) >= +new Date(ps)) f = f.filter(x => x.key !== "nothing_sent");
        if (pn && c.stage !== "lost") f = f.concat({ key: "posts_late", text: `${pn} ${pn === 1 ? "post" : "posts"} late`, level: "red" });
        return f === c.health_flags ? c : { ...c, health_flags: f }; }); })
    .then(d => { if (d && gen === TD_GEN) { TD_J = d; TD_JAT = Date.now(); } return d || TD_J; }).finally(() => { if (TD_JP === p) TD_JP = null; });
  p.gen = gen; TD_JP = p;
  return p;
}
function tdPosts(A) {   // today's GHL scheduled posts (platforms per post); null = not read
  const t = vDate(Date.now()), a = new Date(vStart(t)).toISOString(), b = new Date(vStart(addD(t, 1))).toISOString();
  return A.all("ghl_scheduled_posts", "client_id,kind,platforms,status,scheduled_at", q => q.gte("scheduled_at", a).lt("scheduled_at", b)).catch(() => null);
}
const tdAvatar = (id, name, href, p, x, ini) => `<a class="ds-avatar" data-c="${tdHash(id || name)}" href="${esc(href)}" data-hb-p="${esc(p)}" data-hb-x="${esc(x)}" title="${esc(name)}" aria-label="${esc(name)}">${esc(ini || initials(name))}</a>`;
const tdAvatars = (list, max = 4) => list.length ? `<span class="ds-avatars td-avs">${list.slice(0, max).join("")}${list.length > max ? `<span class="ds-avatar ds-more">+${list.length - max}</span>` : ""}</span>` : "";
const tdPlat = posts => { const s = new Set(); (posts || []).forEach(p => (p.platforms || []).forEach(x => s.add(lc(x)))); return ["instagram", "tiktok", "youtube", "facebook", "linkedin", "x"].filter(x => s.has(x)); };
function tdRisk(J) {
  if (!Array.isArray(J)) return null;
  const F = c => c.health_flags || [], risk = c => !!(c.mood && c.mood.mood === "risk"), red = c => risk(c) || F(c).some(f => f.level === "red");
  return J.filter(c => c.stage !== "lost" && (F(c).length > 0 || risk(c)))
    .map(c => { const f = risk(c) ? null : (F(c).find(f => f.level === "red") || F(c)[0] || {});
      return { id: c.id, name: c.name, ini: c.initials || "", red: red(c), key: f ? f.key || f.text || "" : "risk", why: f ? f.text || "" : (c.mood.reason || "Marked at risk") }; })
    .sort((a, b) => (b.red ? 1 : 0) - (a.red ? 1 : 0));   // red and at-risk first, so the avatars lead with the worst
}
function tdRiskCard(J) {
  const R = tdRisk(J);
  /* the whole card opens Clients > Need attention (the same set); the avatars still open each client */
  const head = `<span class="ds-hl-label"><i class="ds-ico" data-tone="risk">${tdIcon("alert")}</i><a class="td-cover" href="?p=clients&amp;s=attn" data-hb-p="clients" data-hb-x="s=attn" title="Any flag or an at-risk mood. The same list as Need attention on Clients.">Need attention</a></span>`;
  const sec = `class="ds-card ds-headline is-link td-risk" id="td-risk"`;
  if (J === undefined) return `<section ${sec} aria-busy="true">${head}<span class="ds-skel ds-skel-num"></span><span class="ds-skel ds-skel-line w60"></span></section>`;
  if (!R) return `<section ${sec}>${head}<b class="ds-hl-num ds-missing">—</b><span class="ds-hl-foot"><span class="ds-hl-sub">Client journey not read</span></span></section>`;
  const why = c => `${c.name}: ${c.why || "flagged"}`;
  const avs = R.map(c => tdAvatar(c.id, why(c), `?p=clients&c=${encodeURIComponent(c.id)}`, "clients", "c=" + encodeURIComponent(c.id), c.ini));
  /* r8: one short line, grouped by reason (flag key), biggest group first; the full list stays in the title */
  const TDW = { no_contact: "no contact", late: "with late videos", nothing_sent: "nothing delivered", size_mismatch: "order size mismatch", sub_ended: "subscription ended", risk: "at-risk mood" };
  const grp = new Map(); R.forEach(c => { const k = c.key || c.why || "flagged"; const g = grp.get(k) || grp.set(k, { n: 0, text: c.why || "flagged" }).get(k); g.n++; });
  const GS = [...grp.entries()].sort((a, b) => b[1].n - a[1].n), TOPN = GS.length ? GS[0][1].n : 0;
  const G = GS.map(([k, g]) => g.n > 1 ? `${g.n} ${TDW[k] || g.text}` : g.text);
  /* r11 #14: the foot is one short line (top reason + how many others); every client and reason stays in the title */
  const sub = !R.length ? "No flags, no at-risk mood" : G[0] + (R.length > TOPN ? ` · +${R.length - TOPN} other${R.length - TOPN === 1 ? "" : "s"}` : "");
  /* r10 #20: the avatars sit in the label row (as the ring does on Cash), so the foot is one line and the 9 shares the other cards' baseline */
  const headAv = head.replace(/<\/span>$/, () => `${tdAvatars(avs, 2)}</span>`);
  return `<section ${sec} data-tone="${!R.length ? "ok" : R.some(c => c.red) ? "risk" : "watch"}">${headAv}<b class="ds-hl-num" data-count="td.risk">${nf.format(R.length)}</b>
    <span class="ds-hl-foot"><span class="ds-hl-sub td-why" title="${esc(R.length ? R.map(why).join(" · ") : sub)}">${esc(sub)}</span></span></section>`;
}
function tdPaintRisk(A) {
  const gen = TD_GEN;   // r8: a read from before a drop() never paints; join the newer read instead
  tdJourney(A).then(J => { if (gen !== TD_GEN) { tdPaintRisk(A); return; } const box = document.getElementById("td-risk"); if (!box) return;   // skeleton -> reveal; a background refresh swaps quietly
    const busy = box.hasAttribute("aria-busy"), html = tdRiskCard(J || null); if (!busy && box.outerHTML === html) return;
    box.outerHTML = html; const nb = document.getElementById("td-risk"); if (busy && nb && window.BEJU_MOTION) window.BEJU_MOTION.reveal(nb); });
}
/* 12-20 (SIMAS via Hub): what we PROMISED each client (public.scope_items), grouped client -> area, read-only.
   Open = not started / in progress / waiting; live = delivered; dropped never counts. An open item past its date says "overdue: check"
   (many rows are stale; never read as missed). Areas use the Funnel page's names (funnel.js AREAS). */
const SC_AREA = { setup: "Setup & calls", websites: "Websites", lead_magnets: "Lead magnets & emails", posting: "Posting", shorts: "Shorts", seo: "SEO & GEO",
  reports: "Reports & calls", other: "Other", asks: "Asked",
  funnel: "Funnel", calls: "Calls", book_animation: "Book animation", gift_house: "Gift House", videos: "Videos" };   // 12-20: Hub widened scope_items_area_check
const SC_OPEN = new Set(["not_started", "in_progress", "waiting_client", "waiting_founder"]);
function scopeAreas(items) {
  const g = new Map(); (items || []).filter(i => i.status !== "dropped").forEach(i => { const k = i.area || "other"; (g.get(k) || g.set(k, []).get(k)).push(i); });
  return [...g.entries()].map(([area, L]) => { const open = L.filter(i => SC_OPEN.has(i.status)), dues = open.map(i => ms(i.due_at)).filter(Boolean).sort((a, b) => a - b);
    return { area, name: SC_AREA[area] || "Other", open: open.length, total: L.length, next: dues[0] || 0 }; })
    .sort((a, b) => (b.open ? 1 : 0) - (a.open ? 1 : 0) || (a.next || 9e15) - (b.next || 9e15) || a.name.localeCompare(b.name));
}
const scopeDue = (t, now) => !t ? "no date" : t < now ? "overdue: check" : "next " + dmy(t);
const SC_STL = { not_started: "not started", in_progress: "in progress", waiting_client: "waiting on client", waiting_founder: "waiting on a founder", live: "delivered" };
/* one area's items (dropped hidden): open first by due date, then delivered */
const scopeItemsOf = (L, area) => L.filter(i => i.status !== "dropped" && (i.area || "other") === area)
  .sort((a, b) => (SC_OPEN.has(a.status) ? 0 : 1) - (SC_OPEN.has(b.status) ? 0 : 1) || (ms(a.due_at) || 9e15) - (ms(b.due_at) || 9e15));
const scopeItemLi = (i, now) => `<li class="sc-it${SC_OPEN.has(i.status) ? "" : " sc-done"}"><span>${esc(cut(i.title, 90))}</span><small>${esc(SC_STL[i.status] || i.status)}${i.due_at ? ` · ${SC_OPEN.has(i.status) && ms(i.due_at) < now ? "overdue: check" : "due " + dmy(ms(i.due_at))}` : ""}</small></li>`;
/* 12-20 Hub (meeting -> commitment): every Fathom next step on OUR side must match a scope item, promise, obligation or a later
   calls row within 24 h of the meeting, or it is red on Today (the exact Judy miss). Word match, 14 days of meetings. pure: Fathom "next steps" on OUR side -> matched to a scope item / promise / obligation / calls row, or not */
const OURS = /beju|simas|benas/i, CALLISH = /\b(call|calls|meeting|meet|zoom|session|sync|check-in|catch[- ]up)\b/i;
const STOP = new Set("with from that this then than them they their your yours ours what when will would should could have each also into onto over after before about send make create build draft update fix add review share finalize confirm schedule set setup prepare plan finish complete check follow followup follow-up start ready done next week weekly today tomorrow judy client clients beju simas benas video videos short shorts".split(" "));
const words = s => [...new Set(String(s || "").toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOP.has(w)))];
const hit = (iw, t) => { const tw = new Set(words(t)), n = iw.filter(w => tw.has(w)).length; return n >= 2 || (n >= 1 && iw.length <= 2); };
function fxCommitments(fx, X, now) {
  const out = [];
  for (const m of fx || []) {
    if (!m.client_id && !m.lead_email) continue;                       // internal meeting: nothing promised to a client
    const at = Date.parse(m.end_at || m.start_at), ems = new Set((m.emails || []).concat(m.lead_email || []).map(e => String(e).toLowerCase()));
    const cl = (X.clients || []).find(c => c.id === m.client_id); if (cl) (cl.emails || []).forEach(e => ems.add(String(e).toLowerCase()));
    const txt = [].concat((X.scope || []).filter(i => m.client_id && i.client_id === m.client_id && i.status !== "dropped").map(i => i.title + " " + (i.detail || "")),
      (X.obl || []).filter(o => m.client_id && o.client_id === m.client_id).map(o => o.title),
      (X.promises || []).filter(p => ems.has(String(p.lead_email || "").toLowerCase())).map(p => p.promise));
    const callAfter = (X.calls || []).some(c => ems.has(String(c.email || "").toLowerCase()) && Date.parse(c.start_at) > at);
    for (const a of Array.isArray(m.action_items) ? m.action_items : []) {
      if (!a || a.done || !OURS.test(a.who || "")) continue;
      const iw = words(a.text), call = CALLISH.test(a.text || "");
      const ok = (call && callAfter) || (iw.length && txt.some(t => hit(iw, t)));
      if (!ok) out.push({ rec: m.recording_id, client_id: m.client_id, email: m.lead_email, title: m.title, at, text: a.text, link: a.at || m.share_url, call, late: now - at > 864e5 });
    }
  }
  return out.sort((a, b) => b.late - a.late || a.at - b.at);
}

function fxCard(S, now) {
  if (!Array.isArray(S.fxCalls)) return "";
  const L = fxCommitments(S.fxCalls, { clients: S.clients, scope: S.scopeItems, obl: [...(S.obligations || []), ...(S.oblRecent || [])], promises: S.promises, calls: S.calls15 }, now);
  if (!L.length) return "";
  const red = L.filter(x => x.late).length;
  const li = x => { const id = x.client_id ? encodeURIComponent(x.client_id) : "", href = id ? `?p=clients&c=${id}` : "?p=calendar";
    return `<li class="ds-row${x.late ? " sc-late" : ""}"><a class="ds-row-a" href="${esc(href)}" data-hb-p="${id ? "clients" : "calendar"}" data-hb-x="${id ? esc("c=" + id) : ""}">
      <span class="ds-row-main"><b>${esc(cut(x.text, 140))}</b><small>${esc((x.client_id ? cname({ S }, x.client_id) : x.email || "A lead") + " · said on a call " + dmy(x.at) + (x.call ? " · a call, none booked after it" : ""))}</small></span>
      <span class="ds-row-end">${x.late ? "not in the CRM after 24 h" : "log by " + dmy(x.at + DAY)}</span></a></li>`; };
  return `<section class="ds-card td-list" id="td-fx"><header class="ds-card-h"><i class="ds-ico" data-tone="${red ? "risk" : "info"}">${tdIcon("phone")}</i><h2>Said on a call, not in the CRM</h2>
    <span class="ds-card-sub">${nf.format(L.length)} next step${L.length === 1 ? "" : "s"} (${nf.format(red)} over 24 h) · add each as a scope item, promise or call</span></header>
    <ul class="ds-list">${L.slice(0, 25).map(li).join("")}</ul>${L.length > 25 ? `<p class="td-note">+${nf.format(L.length - 25)} more</p>` : ""}</section>`;
}
function scopeCard(S, now) {
  if (!Array.isArray(S.scopeItems)) return `<section class="ds-card td-list"><header class="ds-card-h"><i class="ds-ico" data-tone="info">${tdIcon("check")}</i><h2>Promised to clients</h2></header><p class="td-note">Promised items could not be read.</p></section>`;
  const by = new Map(); S.scopeItems.forEach(i => { if (i.client_id) (by.get(i.client_id) || by.set(i.client_id, []).get(i.client_id)).push(i); });
  const rows = [...by.entries()].map(([cid, L]) => { const A = scopeAreas(L), open = A.reduce((a, x) => a + x.open, 0), next = A.filter(x => x.open && x.next).map(x => x.next).sort((a, b) => a - b)[0] || 0;
    return { cid, name: cname({ S }, cid), A, L, open, total: A.reduce((a, x) => a + x.total, 0), next }; }).filter(r => r.total)
    .sort((a, b) => (b.open ? 1 : 0) - (a.open ? 1 : 0) || (a.next || 9e15) - (b.next || 9e15));
  /* Astra 12-20 #1: a PAYING client (open order) with no promised items must show, never vanish from this card */
  const live = new Set((S.clients || []).map(c => c.id)), have = new Set(rows.map(r => r.cid));
  const none = [...new Set((S.orders || []).filter(o => o.status === "open" && o.client_id && live.has(o.client_id) && !have.has(o.client_id) && (!o.period_end || ms(o.period_end) >= now - 7 * DAY)).map(o => o.client_id))];
  const li = r => `<li><a class="ds-row" href="?p=clients&amp;c=${esc(encodeURIComponent(r.cid))}" data-hb-p="clients" data-hb-x="c=${esc(encodeURIComponent(r.cid))}"><i class="ds-ico" data-tone="${r.next && r.next < now ? "watch" : "info"}">${tdIcon("check")}</i>
    <span class="ds-row-main"><span class="ds-row-t">${esc(r.name)} · ${nf.format(r.open)} open of ${nf.format(r.total)}</span><span class="ds-row-s">${esc(r.A.map(x => `${x.name} ${x.open}/${x.total}`).join(" · "))}</span></span>
    <span class="ds-row-end">${esc(scopeDue(r.next, now))}</span></a>
    <details class="sc-det"><summary>Show items</summary>${r.A.map(x => `<div class="sc-grp"><b>${esc(x.name)} · ${nf.format(x.open)} open of ${nf.format(x.total)} · ${esc(x.open ? scopeDue(x.next, now) : "all delivered")}</b><ul>${scopeItemsOf(r.L, x.area).map(i => scopeItemLi(i, now)).join("")}</ul></div>`).join("")}</details></li>`;
  return `<section class="ds-card td-list" id="td-scope"><header class="ds-card-h"><i class="ds-ico" data-tone="info">${tdIcon("check")}</i><h2>Promised to clients <span class="ds-count">${nf.format(rows.length)}</span></h2></header>
    ${rows.length ? `<ul class="ds-list">${rows.map(li).join("")}</ul>` : `<div class="ds-empty"><b>No promised items logged yet</b></div>`}
    ${none.length ? `<p class="td-note">Paying, but nothing promised is logged: ${none.map(id => `<a href="?p=clients&amp;c=${esc(encodeURIComponent(id))}" data-hb-p="clients" data-hb-x="c=${esc(encodeURIComponent(id))}">${esc(cname({ S }, id))}</a>`).join(", ")}</p>` : ""}</section>`;
}
/* the client page: the same groups for one client, with the open items' titles */
function scopeClientCard(S, cid, now) {
  if (!Array.isArray(S.scopeItems)) return card("Promised in the scope", empty("Promised items could not be read."));
  const L = S.scopeItems.filter(i => i.client_id === cid), A = scopeAreas(L);
  if (!A.length) return card("Promised in the scope", empty("No promised items logged for this client yet."));
  return card("Promised in the scope", `<ul class="rl-rows">${A.map(x => `<li class="rl-row"><span class="rl-when${x.open && x.next && x.next < now ? " late" : ""}">${esc(x.open ? scopeDue(x.next, now) : "all delivered")}</span><span class="rl-rb"><b>${esc(x.name)} · ${nf.format(x.open)} open of ${nf.format(x.total)}</b><ul class="sc-items">${scopeItemsOf(L, x.area).map(i => scopeItemLi(i, now)).join("")}</ul></span></li>`).join("")}</ul>`);
}
function viewToday(D, A) {
  const S = D.S || D, o = model(S), now = Date.now(), t0 = vDate(now), start = vStart(t0), endToday = vStart(addD(t0, 1));
  /* 1. money this month */
  /* r6: the goal % is MRR vs the goal, the same number as Money and the menu meter; the big number is cash in this month */
  const m = o.money, pct = m.mrr != null ? Math.max(0, Math.min(100, 100 * m.mrr / GOAL)) : 0, other = (m.monthOther || []).length, anim = !TD_RING; TD_RING = true;
  const ring = `<svg class="td-ring${anim ? " is-anim" : ""}" viewBox="0 0 42 42" aria-hidden="true"><circle class="td-ring-bg" cx="21" cy="21" r="17" pathLength="100"></circle><circle class="td-ring-fg" cx="21" cy="21" r="17" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="${(100 - pct).toFixed(1)}" transform="rotate(-90 21 21)"></circle></svg>`;
  const c1 = `<a class="ds-card ds-headline td-money" href="?p=money" data-hb-p="money" data-tone="money" data-tilt="3">
    <span class="ds-hl-label"><i class="ds-ico" data-tone="money">${tdIcon("money")}</i><span>Cash in this month</span>${ring}</span>
    <b class="ds-hl-num" data-count="td.money" data-m="money.month">${usd(m.month)}</b>
    <span class="ds-hl-foot"><span class="ds-hl-sub">${m.mrr != null ? `MRR <span data-m="money.mrr">${usd(m.mrr)}</span> · ${Math.round(100 * m.mrr / GOAL)}% of $${Math.round(GOAL / 1000)}k` : "MRR —"}${other ? ` · ${other} non-USD not counted` : ""}${(m.mrrOther || []).length ? ` · ${m.mrrOther.length} non-USD retainer${m.mrrOther.length === 1 ? "" : "s"} not in MRR` : ""}</span></span></a>`;
  /* 2. calls today */
  const calls = o.cal.filter(c => c.kind === "call" && c.at >= start && c.at < endToday).sort((a, b) => a.at - b.at);
  const agreed = o.cal.filter(c => c.kind === "agreed" && c.at >= start && c.at < endToday).sort((a, b) => a.at - b.at);
  const leadX = e => "id=" + encodeURIComponent("lead:" + lc(e));
  /* r6: a call with a client opens the client panel; anyone else opens their lead job */
  const cliBy = {}; (o.clients || []).forEach(c => (c.emails || []).forEach(e => { if (e && !cliBy[lc(e)]) cliBy[lc(e)] = c.id; }));
  const callGo = c => { const id = c.email && cliBy[lc(c.email)];
    return id ? { href: `?p=clients&c=${encodeURIComponent(id)}`, p: "clients", x: "c=" + encodeURIComponent(id) } : c.email ? { href: `?p=job&id=${encodeURIComponent("lead:" + lc(c.email))}`, p: "job", x: leadX(c.email) } : null; };
  const callAv = calls.map(c => { const g = callGo(c); return g ? tdAvatar(c.email, c.title, g.href, g.p, g.x) : `<span class="ds-avatar" data-c="${tdHash(c.title)}" title="${esc(c.title)}">${esc(initials(c.title))}</span>`; });
  const nextC = calls.find(c => (c.end || c.at + 30 * 6e4) > now);
  const c2 = `<section class="ds-card ds-headline is-link td-calls" data-tone="info">
    <span class="ds-hl-label"><i class="ds-ico" data-tone="info">${tdIcon("phone")}</i><a class="td-cover" href="?p=calendar&amp;v=agenda" data-hb-p="calendar" data-hb-x="v=agenda">Calls today</a></span>
    <b class="ds-hl-num" data-count="td.calls" data-m="calls.today">${nf.format(calls.length)}</b>
    <span class="ds-hl-foot">${tdAvatars(callAv)}${agreed.length ? `<a class="ds-pill td-agreed" href="?p=calendar" data-hb-p="calendar" title="Agreed on a call, no invite yet. Not counted."><span data-m="calls.agreed.today">${nf.format(agreed.length)}</span> to book</a>` : ""}${o.S && o.S.noResult ? `<a class="ds-pill td-agreed" href="?p=calls" data-hb-p="calls" title="They had a call in the last 40 days and nobody wrote how it went">${nf.format(o.S.noResult)} need${o.S.noResult === 1 ? "s" : ""} a result</a>` : ""}<span class="ds-hl-sub">${calls.length ? (nextC ? `Next ${esc(hm(nextC.at))} ${esc(cut(nextC.title, 18))}` : "All done") : "No calls booked"}</span></span></section>`;
  /* 3. videos due today */
  /* r7: the card counts videos and posts across clients, so it opens Obligations (every open one, late first), never one client's panel */
  const vids = o.videosDue, vLate = vids.filter(x => ms(x.due_at) < now).length, plats = tdPlat(D.posts);
  /* r10 #14: k=video asks Obligations for video rows only (old ?p=obligations still works) */
  const vGo = vids.length ? `href="?p=obligations&amp;k=video" data-hb-p="obligations" data-hb-x="k=video"` : o.n["due.posts"] ? `href="?p=obligations" data-hb-p="obligations"` : `href="?p=calendar&amp;v=agenda" data-hb-p="calendar" data-hb-x="v=agenda"`;
  const c3 = `<a class="ds-card ds-headline td-vids" ${vGo}${vLate ? ' data-tone="risk"' : ""} data-tilt="3">
    <span class="ds-hl-label"><i class="ds-ico" data-tone="${vLate ? "risk" : "pink"}">${tdIcon("video")}</i><span>Videos due</span></span>
    <b class="ds-hl-num"><span data-count="td.vids" data-m="due.videos">${nf.format(vids.length)}</span></b>
    <span class="ds-hl-foot">${plats.length ? `<span class="ds-logos">${plats.map(p => tdLogo(p)).join("")}</span>` : ""}<span class="ds-hl-sub">${vLate ? `<span class="r4-bad">${nf.format(vLate)} late</span> · ` : ""}<span data-m="due.posts">${nf.format(o.n["due.posts"])}</span> posts due</span></span></a>`;
  /* 4. clients at risk: painted from the cached journey, else a skeleton that reveals */
  /* 4. 12-20 SIMAS: "Need attention" became leads ready to send: scraped and claimed (push_ledger status scraped), not yet pushed
     to Instantly. crm_ready_leads(); null = not read, shown as "—", never a guess. Need attention still lives on Clients. */
  const RL = S.readyLeads, rlOld = RL && RL.oldest ? ms(RL.oldest) : 0;
  /* 12-22 Hub: one line per side, sorted by the mark at the start of push_ledger.note (READY / FIX / OUT); no mark = not sorted yet. */
  const RS = RL && RL.sides, rlSum = f => ["simas", "benas"].reduce((n, k) => n + (+(RS[k] || {})[f] || 0), 0), rlTodo = RS ? rlSum("todo") : 0;
  const rlN = RL ? { all: RS ? rlSum("ready") : +RL.all || 0, s: RS ? +(RS.simas || {}).ready || 0 : +RL.simas || 0, b: RS ? +(RS.benas || {}).ready || 0 : +RL.benas || 0 } : null;
  const rlLine = k => { const x = RS[k] || {}, why = kind => { const w = (x.why || []).filter(r => r.k === kind), more = w.slice(3).reduce((n, r) => n + (+r.n || 0), 0);
      return w.length ? ` <span class="rl-why">(${w.slice(0, 3).map(r => `${nf.format(+r.n || 0)} ${esc(r.t)}`).join("; ")}${more ? `; ${nf.format(more)} other` : ""})</span>` : ""; };
    return `<p class="td-note rl-line" data-rl="${k}"><b>${k === "simas" ? "Simas" : "Benas"}:</b> <b>${nf.format(+x.ready || 0)}</b> ready to push · <b>${nf.format(+x.fix || 0)}</b> need a fix${why("fix")} · <b>${nf.format(+x.out || 0)}</b> stay out${why("out")}${+x.todo ? ` · <b>${nf.format(+x.todo)}</b> not sorted yet` : ""}</p>`; };
  const c4 = `<a class="ds-card ds-headline td-ready" href="?p=outreach" data-hb-p="outreach" data-tone="ok" data-tilt="3">
    <span class="ds-hl-label"><i class="ds-ico" data-tone="ok">${tdIcon("send")}</i><span>Leads ready to send</span></span>
    <b class="ds-hl-num"><span data-count="td.ready" data-m="leads.ready">${RL ? nf.format(rlN.all) : "—"}</span></b>
    <span class="ds-hl-foot"><span class="ds-hl-sub">${RL ? `Simas ${nf.format(rlN.s)} · Benas ${nf.format(rlN.b)}${rlTodo ? ` · ${nf.format(rlTodo)} not sorted yet` : rlOld ? ` · oldest ${esc(age(rlOld))}` : ""}` : "Not read yet"}</span></span></a>`;

  /* 12-20 SIMAS (bento Today): the one long list became tiles, one per kind of work. Every task, promise and promised item has
     Done (✓) and Remove (✕), so nothing sits in the list forever. Done: call task done_at, promise 'kept', scope item 'live'.
     Remove: call task closed as dismissed, promise 'void', scope item 'dropped'. Each tile shows 6 rows, the rest under "Show more". */
  const T = { todo: [], calls: [], deliver: [], replies: [], scope: [] };
  const lateW = at => `late ${age(at)}`;
  calls.forEach(c => { const g = callGo(c) || { href: "", p: "job", x: "" }; T.calls.push({ at: c.at, ico: ["phone", "info"], t: c.title, s: c.held ? "Call · Fathom" : "Call", end: hm(c.at), done: (c.end || c.at + 30 * 6e4) < now,
    href: g.href, p: g.p, x: g.x }); });
  agreed.forEach(c => T.calls.push({ at: c.at, ico: ["calendar", "watch"], t: c.title, s: "Agreed on a call · book it", end: hm(c.at), book: bookUrl(c) }));
  (S.fathom || []).forEach(f => T.calls.push({ at: ms(f.slot_start) || now, late: true, ico: ["phone", "risk"], t: `${f.lead_name || f.lead_email || "A lead"}: agreed call, card FAILED`,
    s: f.slot_text ? `Agreed in a Fathom call · ${f.slot_text}` : "Agreed in a Fathom call · no exact time", end: "", href: "?p=calendar", p: "calendar", x: "" }));   // Astra 12-20 #13
  const group = (list, kind) => { const g = new Map(); list.forEach(x => { const k = x.client_id || "?"; (g.get(k) || g.set(k, []).get(k)).push(x); }); return [...g.entries()].map(([cid, L]) => {
    const late = L.filter(x => ms(x.due_at) < now), first = ms(L[0].due_at), posts = kind === "post" ? (D.posts || []).filter(p => p.client_id === cid) : [];
    const word = kind === "post" ? (L.length === 1 ? "post" : "posts") : (L.length === 1 ? "video" : "videos");
    return { at: first, late: !!late.length, ico: kind === "post" ? ["send", "teal"] : ["video", "pink"], logos: tdPlat(posts), t: cname(o, cid), s: late.length ? `${late.length} ${kind === "post" ? (late.length === 1 ? "post" : "posts") : (late.length === 1 ? "video" : "videos")} late${L.length > late.length ? ` · ${L.length - late.length} due today` : ""}` : `${L.length} ${word}${kind === "post" ? " to post" : " to send"}`,
      end: late.length ? lateW(ms(late[0].due_at)) : hm(first), href: cid !== "?" ? `?p=clients&c=${encodeURIComponent(cid)}` : "", p: "clients", x: cid !== "?" ? "c=" + encodeURIComponent(cid) : "" }; }); };
  group(o.videosDue, "video").forEach(r => T.deliver.push(r));
  group(o.postsDue, "post").forEach(r => T.deliver.push(r));
  o.waiting.forEach(r => T.replies.push({ at: ms(r.due), late: true, logo: "gmail", t: r.name || r.email, s: "Reply waiting on us", end: `${age(ms(r.due))}`,
    href: `?p=job&id=${encodeURIComponent("lead:" + lc(r.email))}`, p: "job", x: leadX(r.email) }));
  if (o.goes.length) T.todo.push({ at: Math.min(...o.goes.map(g => ms(g.at) || now)), late: true, ico: ["check", "accent"], t: `${o.goes.length} ${o.goes.length === 1 ? "approval" : "approvals"} waiting`, s: "Needs a founder's OK", end: "", href: "?p=approvals", p: "approvals", x: "" });
  const ownerOf = w => /^(Simas|Benas|Both)$/.test(w || "") ? w : "";
  const emName = e => { const c = (S.clients || []).find(x => (x.emails || []).map(lc).includes(lc(e))); return c ? c.name : e || "A lead"; };
  const leadGo = e => e ? { href: `?p=job&id=${encodeURIComponent("lead:" + lc(e))}`, p: "job", x: leadX(e) } : { href: "", p: "job", x: "" };
  (S.callTasks || []).forEach(t => { const due = ms(t.due_at), g = leadGo(t.lead_email);
    T.todo.push({ at: due || now, late: !!due && due < now, ico: ["check", "info"], owner: ownerOf(t.owner), act: ["task", t.id], t: t.text, s: `Call task · ${emName(t.lead_email)} · ${ownerOf(t.owner) || "no owner"}${due ? "" : " · no date"}`,
      end: due ? (due < now ? `late ${age(due)}` : dmy(due)) : "", ...g }); });
  (S.promises || []).filter(p => p.status === "open").forEach(p => { const due = ms(p.due_at), g = leadGo(p.lead_email);
    T.todo.push({ at: due || now, late: !!due && due < now, ico: ["mail", "watch"], owner: ownerOf(p.owner), act: ["promise", p.id], t: p.promise, s: `Promise · ${emName(p.lead_email)} · ${ownerOf(p.owner) || "no owner"}${due ? "" : " · no date"}`,
      end: due ? (due < now ? `late ${age(due)}` : dmy(due)) : "", ...g }); });
  if (Array.isArray(S.scopeItems)) S.scopeItems.filter(i => SC_OPEN.has(i.status) && i.due_at && ms(i.due_at) < now + 2 * DAY).forEach(i => { const due = ms(i.due_at);
    T.scope.push({ at: due, late: due < now, ico: ["star", "accent"], owner: "", act: ["scope", i.id], t: i.title, s: `${cname(o, i.client_id)} · ${SC_AREA[i.area] || i.area || "other"}`,
      end: due < now ? `late ${age(due)}` : dmy(due), href: `?p=clients&c=${encodeURIComponent(i.client_id)}`, p: "clients", x: "c=" + encodeURIComponent(i.client_id) }); });
  let fxN = 0;
  if (Array.isArray(S.fxCalls)) { const fx = fxCommitments(S.fxCalls, { clients: S.clients, scope: S.scopeItems, obl: [...(S.obligations || []), ...(S.oblRecent || [])], promises: S.promises, calls: S.calls15 }, now).filter(x => x.late);
    fxN = fx.length; if (fx.length) T.todo.push({ at: Math.min(...fx.map(x => x.at)), late: true, ico: ["phone", "risk"], owner: "", t: `${fx.length} call next ${fx.length === 1 ? "step" : "steps"} not in the CRM`, s: "Said on a call over 24 h ago · open the list below", end: "", href: "#td-fx", p: "", x: "" }); }
  const me = (ME && ME.who) || "", mine = localStorage.getItem("beju-td-mine") === "1" && /^(Simas|Benas)$/.test(me);
  const notMine = r => r.owner && r.owner !== me && r.owner !== "Both";
  let hidden = 0;
  Object.keys(T).forEach(k => { if (mine) { hidden += T[k].filter(notMine).length; T[k] = T[k].filter(r => !notMine(r)); }
    T[k].sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || (b.late ? 1 : 0) - (a.late ? 1 : 0) || a.at - b.at); });
  const lead = r => r.logo ? `<i class="ds-ico td-lg">${tdLogo(r.logo, 18)}</i>` : `<i class="ds-ico" data-tone="${r.late && r.ico[0] !== "check" ? "risk" : r.ico[1]}">${tdIcon(r.ico[0])}</i>`;
  const rowEnd = r => `${r.logos && r.logos.length ? `<span class="ds-logos ds-hide-phone">${r.logos.map(p => tdLogo(p, 15)).join("")}</span>` : ""}${r.book ? `<a class="ds-btn sm" href="${esc(safe(r.book))}" target="_blank" rel="noopener noreferrer">Book</a>` : ""}${r.end ? `<span class="ds-pill" data-tone="${r.late ? "risk" : r.done ? "neutral" : "info"}">${esc(r.end)}</span>` : ""}`;
  const acts = r => r.act ? `<span class="bt-acts"><button type="button" class="bt-act is-ok" data-tdact="done" data-k="${esc(r.act[0])}" data-id="${esc(r.act[1])}" title="Done" aria-label="Done: ${esc(cut(r.t, 40))}">${tdIcon("check")}</button><button type="button" class="bt-act" data-tdact="drop" data-k="${esc(r.act[0])}" data-id="${esc(r.act[1])}" title="Remove, not needed" aria-label="Remove: ${esc(cut(r.t, 40))}">${tdIcon("x")}</button></span>` : "";
  const row = r => { const inner = `${lead(r)}<span class="ds-row-main"><span class="ds-row-t">${esc(cut(r.t, 70))}</span>${r.s ? `<span class="ds-row-s">${esc(r.s)}</span>` : ""}</span><span class="ds-row-end">${rowEnd(r)}</span>`;
    return `<li${r.act ? ' class="bt-li"' : ""}>${r.href && !r.book ? `<a class="ds-row${r.done ? " td-done" : ""}" href="${esc(r.href)}" data-hb-p="${esc(r.p)}"${r.x ? ` data-hb-x="${esc(r.x)}"` : ""}>${inner}</a>` : `<div class="ds-row">${inner}</div>`}${acts(r)}</li>`; };
  const SHOW = 6;
  const tile = (k, icon, tone, title, cls, head = "", note = "") => { const L = T[k], late = L.filter(r => r.late).length;
    return `<section class="ds-card bt-tile ${cls}" id="bt-${k}"><header class="ds-card-h"><i class="ds-ico" data-tone="${late ? "risk" : tone}">${tdIcon(icon)}</i><h2>${title} <span class="ds-count" data-bt-n>${nf.format(L.length)}</span></h2>${late ? `<span class="ds-pill bt-late" data-tone="risk">${nf.format(late)} late</span>` : ""}${head}</header>${note}
      ${L.length ? `<ul class="ds-list"${anim ? " data-stagger" : ""}>${L.slice(0, SHOW).map(row).join("")}</ul>${L.length > SHOW ? `<details class="bt-more"><summary>Show ${nf.format(L.length - SHOW)} more</summary><ul class="ds-list">${L.slice(SHOW).map(row).join("")}</ul></details>` : ""}`
        : `<p class="bt-empty">${tdIcon("check")}<span>Nothing here</span></p>`}</section>`; };
  const mineSeg = /^(Simas|Benas)$/.test(me) ? `<span class="rl-seg td-mine" role="group" aria-label="Whose tasks"><button type="button" data-tdmine="0" aria-pressed="${!mine}">Both</button><button type="button" data-tdmine="1" aria-pressed="${mine}">Mine</button></span>` : "";
  const notes = `${hidden ? `<p class="td-note">${nf.format(hidden)} of the other founder's ${hidden === 1 ? "item is" : "items are"} hidden (Mine).</p>` : ""}${!o.goesKnown ? `<p class="td-note">Approvals not read yet.</p>` : ""}`;
  /* 12-20 SIMAS: Outreach today on Today. Sent / new leads / replies = inbox_daily for Instantly's sending day (US Central, same as
     Outreach). Pushed = push ledger today, vs the target job. Scraped = lead funnel today. Ready = crm_ready_leads. Unread = "—". */
  const IB = Array.isArray(S.inboxDay) ? S.inboxDay : null, sideOf = e => { const l = lc(e).split("@")[0]; return /^(simas|simon)/.test(l) ? "S" : /^(ben|benas)/.test(l) ? "B" : "O"; };
  const ib = IB ? IB.reduce((a, r) => { const k = sideOf(r.email), n = +r.sent || 0; a.all += n; a[k] += n; a.nl += +r.new_leads || 0; a.rep += +r.replies || 0; return a; }, { all: 0, S: 0, B: 0, O: 0, nl: 0, rep: 0 }) : null;
  const PU = S.push && S.push.today ? S.push : null, FU = PU && PU.funnel && PU.funnel.today ? PU.funnel.today : null;
  const tgRow = (S.syncOut || []).find(x => x.name === "new_lead_target"), insRow = (S.syncOut || []).find(x => x.name === "instantly");
  const tgN = M() && M().parseTarget && tgRow ? M().parseTarget(tgRow).value : null;
  const scr = FU ? ["simas", "benas", "unknown"].reduce((a, k) => a + (+((FU[k] || {}).scraped) || 0), 0) : null;
  const st = (lab, v, sub, tone = "") => `<div class="bt-stat"${tone ? ` data-tone="${tone}"` : ""}><small>${lab}</small><b>${v}</b><span>${sub}</span></div>`;
  const outTile = `<section class="ds-card bt-tile" id="bt-out"><header class="ds-card-h"><i class="ds-ico" data-tone="info">${tdLogo("instantly", 18) || tdIcon("send")}</i><h2>Outreach today</h2><a class="bt-hlink" href="?p=outreach" data-hb-p="outreach">Outreach</a></header>
    <div class="bt-stats">
      ${st("Emails sent", ib ? nf.format(ib.all) : "—", ib ? `Simas ${nf.format(ib.S)} · Benas ${nf.format(ib.B)}${ib.O ? ` · other ${nf.format(ib.O)}` : ""}` : "Instantly not read")}
      ${st("New leads emailed", ib ? nf.format(ib.nl) : "—", "first email today")}
      ${st("Replies", ib ? nf.format(ib.rep) : "—", "today")}
      ${st("Leads pushed", PU ? nf.format(+PU.today.all || 0) : "—", PU ? (tgN ? `${Math.round(100 * (+PU.today.all || 0) / tgN)}% of ${nf.format(tgN)} target` : "no target set") : "ledger not read", tgRow && tgRow.ok === false ? "watch" : "")}
      ${st("Scraped", scr == null ? "—" : nf.format(scr), "today")}
      ${st("Ready to send", RL ? nf.format(rlN.all) : "—", RS ? "checked, not pushed" : "scraped, not pushed")}
    </div>
    ${RS ? rlLine("simas") + rlLine("benas") : ""}
    <p class="td-note bt-foot">US sending day ${esc(usDay(now))}${insRow ? ` · Instantly synced ${esc(ago(insRow.ran_at))}${insRow.ok === false ? " (partial)" : ""}` : ""}</p></section>`;
  const bento = `<div class="bt-grid" id="td-list">
    ${outTile}
    ${tile("todo", "bolt", "accent", "To do", "bt-big", mineSeg, notes)}
    ${tile("calls", "phone", "info", "Calls", "bt-side")}
    ${tile("deliver", "video", "pink", "Deliver today", "bt-third")}
    ${tile("scope", "star", "accent", "Promised, due in 2 days", "bt-third")}
    ${tile("replies", "mail", "info", "Replies waiting", "bt-third", "", !o.repliesKnown ? `<p class="td-note">Replies not read yet.</p>` : "")}
  </div>`;
  const fx = fxCard(S, now), sc = scopeCard(S, now);
  return `<div class="ds-page td-page"><div class="ds-hrow td-hrow">${c1}${c2}${c3}${c4}</div>${window.BEJU_FRESH ? window.BEJU_FRESH.draw(S.fresh, me) : ""}${bento}${fx ? `<details class="bt-fold" id="td-fx-fold"${fxN ? " open" : ""}><summary>Said on calls, not in the CRM</summary>${fx}</details>` : ""}<details class="bt-fold"><summary>Everything promised, by client</summary>${sc}</details></div>`;
}
/* 12-19: the whole email, not the 60-char preview. The quoted older mail under "On ... wrote:" is cut, since it is already in the list. */
const mailText = t => { const b = String(t.body || t.snippet || "").replace(/\r/g, ""); const q = b.search(/\n\s*(On .{4,200}wrote:|-{2,} ?Original Message|From: .+\nSent: )/i);
  return (q > 0 ? b.slice(0, q) : b).split("\n").filter(l => !/^\s*>/.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim() || "(empty)"; };
/* cal.com booking link, prefilled with the lead and the agreed day (cal.com reads name, email and date from the URL) */
const bookUrl = c => { const u = new URL("https://cal.com/beju-creative/15min-call"); if (c.title) u.searchParams.set("name", c.title); if (c.email) u.searchParams.set("email", c.email); u.searchParams.set("date", new Date(c.at).toLocaleDateString("en-CA", { timeZone: "Europe/Vilnius" })); return u.href; };
window.BEJU_BOOK_URL = bookUrl;
const RUN_LANES = { simas: ["hub", "middleman", "autopilot", "video", "scraper", "build"], benas: ["hq", "middleman", "autopilot", "video"] };   // the AI ops page below reads these
const RUN_NAME = { hub: "HQ", hq: "HQ", middleman: "Middleman", autopilot: "Autopilot", video: "Video editor", scraper: "Scraper", build: "Build tabs" };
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
/* r7: say what a count counts where another page shows a different number for the same word (Free samples, Journey board) */
const JOB_WHAT = { sample: "Leads, not clients: sample asked for, in the works or sent. Active in the last 30 days." };
/* r7: on a phone the board scrolls sideways; open it on the first stage that has cards, not on an empty one */
function wireJobs() {
  const b = document.querySelector(".rl-board:not(.one)"); if (!b || !matchMedia("(max-width:600px)").matches || b.scrollWidth <= b.clientWidth) return;
  const c = [...b.querySelectorAll(".rl-col")].find(x => x.querySelector(".rl-job"));
  if (c && c !== b.firstElementChild) b.scrollLeft = c.offsetLeft - b.firstElementChild.offsetLeft;
}
function viewJobs(S) {
  const o = model(S), one = new URLSearchParams(location.search).get("stage");
  const ST = M().STAGES.filter(([k]) => !one || k === one);
  const col = ([k, label]) => { const L = o.byStage[k];
    return `<section class="rl-col${one ? " one" : ""}"><header><span class="rl-sq t-${STAGE_ICON[k][1]}">${ic(STAGE_ICON[k][0])}</span><h2>${esc(label)}</h2><i class="rl-cnt" data-m="jobs.${k}"${JOB_WHAT[k] ? ` title="${esc(JOB_WHAT[k])}"` : ""}>${L.length}</i></header>
      ${JOB_WHAT[k] ? `<p class="rl-kc">${esc(JOB_WHAT[k])}</p>` : ""}<div class="rl-cards">${L.length ? L.slice(0, one ? 500 : CAP).map(cardHtml).join("") : `<p class="rl-empty">${k === "new" && !o.repliesKnown ? "Replies not read yet." : "Nothing here."}</p>`}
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
    const obl = (x.S.obligations || []).filter(k => k.client_id === c.clientId && k.status === "open").sort((a, b) => (ms(a.due_at) || 9e15) - (ms(b.due_at) || 9e15));
    body = (r ? card("Order", `<div class="rl-ord"><span class="rl-kc">${esc(r.kind || "order")}${r.status === "paused" ? " · paused" : ""}</span><b class="rl-kv">${nf.format(+r.delivered || 0)}${r.bought != null ? " / " + nf.format(r.bought) : ""}</b><small class="rl-kc">videos delivered${r.left_to_deliver != null ? ` · ${nf.format(r.left_to_deliver)} left` : ""}${r.expected_by_now != null ? ` · ${nf.format(r.expected_by_now)} expected by now` : ""}</small>${r.bought ? `<span class="rl-bar big"><i class="${w5(100 * (+r.delivered || 0) / r.bought)}"></i></span>` : ""}${r.left_to_deliver > 0 ? bsLine([r]) : ""}
      <dl class="rl-dl"><div><dt>Opened</dt><dd>${esc(dmy(r.opened_at))}</dd></div><div><dt>Period ends</dt><dd>${esc(dmy(r.period_end))}</dd></div><div><dt>Last delivery</dt><dd>${r.last_delivery_at ? esc(dmy(r.last_delivery_at)) : "none yet"}</dd></div></dl></div>
      ${edForm("ord" + r.id, "orderEdit", { id: r.id, st: r.status, end: dIn(r.period_end), n: r.bought ?? "" }, fld("Status", sel("status", ORD_ST, r.status)) + fld("Videos bought", inp("shorts", r.bought ?? "", "type=number min=0 max=1000 inputmode=numeric"))
        + fld("Period ends", inp("period_end", dIn(r.period_end), "type=date")) + fld("Note", area("note", "", 'maxlength=2000 placeholder="Leave empty to keep the old note"'), true))}`,
      `<span class="rl-acts">${edLink("ord" + r.id, "Edit")}${r.status !== "canceled" ? sure("orderCancel", { id: r.id, was: r.status }, "Cancel order", "Cancel this order?") : ""}</span>`) : card("Renewal", `<p class="rl-lead">${esc(c.what || "")}</p><p class="rl-kc">${c.late ? `late ${esc(age(c.due))}` : `due ${esc(dmy(c.due))}`}</p>${ob ? oblForm(ob) : ""}`, ob ? edLink("obl" + ob.id, "Close") : ""))
      + card("Open obligations for this client", obl.length ? `<ul class="rl-rows">${obl.map(k => `<li class="rl-row"><span class="rl-when${k.due_at && ms(k.due_at) < Date.now() ? " late" : ""}">${k.due_at ? esc(dmy(k.due_at)) : "no date"}</span><span class="rl-rb"><b>${esc(k.title)}</b><small>${esc(k.kind.replace(/_/g, " "))}${k.owner ? " · " + esc(k.owner) : ""}</small></span></li>`).join("")}</ul>` : empty("Nothing open."));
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
  const cl = (x.S.clients || []).find(k => k.id === ob.client_id), now = Date.now(), late = ob.status === "open" && !!ob.due_at && ms(ob.due_at) < now;
  return `<div class="rl-wrap">${head}
    <div class="rl-jh"><span class="rl-sq big t-${late ? "red" : "n"}">${ic(ob.kind === "video" ? "video" : ob.kind === "posting_day" ? "send" : ob.kind === "renewal" ? "refresh" : "flag")}</span><div><h2>${esc(ob.title)}</h2><p>${esc(ob.kind.replace(/_/g, " "))} · ${ob.status === "open" ? (late ? "late " + age(ms(ob.due_at)) : "due " + dmy(ob.due_at)) : ob.status}</p></div></div>
    <div class="rl-two"><div class="rl-col2">${card("Obligation", `<dl class="rl-dl"><div><dt>Due</dt><dd>${ob.due_at ? `${esc(dmy(ob.due_at))} ${esc(hm(ob.due_at))}` : "no date"}</dd></div><div><dt>Owner</dt><dd>${esc(ob.owner || "—")}</dd></div><div><dt>Status</dt><dd>${esc(ob.status)}</dd></div>${ob.proof ? `<div class="wide"><dt>Proof</dt><dd>${esc(ob.proof)}</dd></div>` : ""}${ob.note ? `<div class="wide"><dt>Notes</dt><dd>${esc(ob.note)}</dd></div>` : ""}</dl>${ob.status === "open" ? oblForm(ob) : ""}`,
      ob.status === "open" ? edLink("obl" + ob.id, "Close") : chip(ob.status, ob.status === "missed" ? "r" : "g"))}</div>
    <div class="rl-col2">${card("Client", cl ? `<p class="rl-lead">${esc(cl.name)}</p><p class="rl-links">${go("client", "Client page", "c=" + cl.id)}</p>` : empty("No client row linked."))}</div></div>
  </div>`;
}

/* ================= Clients ================= */
let CL_Q = "", CL_PAST = false;   /* 12-19 wave 2: Past clients folded by default; the open state survives a re-render */
function viewClients(S) {
  const o = model(S);
  const row = c => `<a class="rl-crow" href="?p=client&amp;c=${esc(c.id)}" data-hb-p="client" data-hb-x="c=${esc(c.id)}" data-q="${esc(lc(c.name + " " + c.show + " " + c.emails.join(" ")))}">
    <span class="rl-av">${esc(initials(c.name))}</span><span class="rl-rb"><b>${esc(c.name)}</b><small>${esc(c.show || c.emails[0] || "")}</small>${c.left > 0 || c.leftEnded > 0 ? `<small>${esc(M().leftTxt(c.left || c.leftEnded, c.left ? c.made : 0))} · ${bsTxt((S.orders || []).filter(r => r.client_id === c.id))}</small>` : ""}</span>
    <span class="rl-cc"><small>Left to deliver</small><b>${c.leftKnown ? nf.format(c.left) : "—"}</b></span><span class="rl-cc"><small>Monthly</small><b>${c.monthly ? usd(c.monthly) : "—"}</b></span>
    <span class="rl-cc"><small>Next due</small><b>${c.next ? esc(dmy(c.next.due_at)) : "—"}</b></span><span class="rl-cc"><small>Last paid</small><b>${c.lastPaid ? esc(dmy(c.lastPaid)) : "—"}</b></span>
    ${c.late ? chip(`${c.late} late`, "r") : `<span class="rl-cc"></span>`}${c.plan === "pack" ? packBar(c) : ""}</a>`;
  /* 12-19 wave 2 (Pack): one small bar per client, videos done / bought on open orders (order_progress). Unknown size = "—", no bar. */
  const packBar = c => `<span class="cl2-pb"><small>${c.bought ? `${nf.format(c.done)} / ${nf.format(c.bought)} done` : c.orders ? `${nf.format(c.done)} / ? done` : "—"}</small>${c.bought ? `<span class="rl-bar"><i class="${w5(100 * c.done / c.bought)}"></i></span>` : ""}</span>`;
  /* 12-19 SIMAS: Clients second sidebar. Plan = their open orders (monthly / pack or custom); owner = the founder on the client's lead record (pipeline). */
  const sec = new URLSearchParams(location.search).get("s") || "", ords = S.orders || [], ownerBy = {};
  (S.pipeline || []).forEach(k => { const e = lc(k.email); if (e && /^(Simas|Benas)$/.test(k.owner || "") && !ownerBy[e]) ownerBy[e] = k.owner; });
  o.clients.forEach(c => { const op = ords.filter(r => r.client_id === c.id && (r.status === "open" || r.status === "paused"));
    c.plan = c.monthly || op.some(r => r.kind === "monthly") ? "monthly" : op.length ? "pack" : "past";
    c.done = op.reduce((n, r) => n + (+r.delivered || 0), 0); c.bought = op.length && op.every(r => r.bought != null) ? op.reduce((n, r) => n + (+r.bought || 0), 0) : null;
    c.owner = c.emails.map(e => ownerBy[lc(e)]).find(Boolean) || ""; });
  const me = (window.BEJU_CRM_API && ME && ME.who) || "", mine = (localStorage.getItem("beju-cl-mine") === "1") && /^(Simas|Benas)$/.test(me);
  const pool = o.clients.filter(c => (!mine || c.owner === me) && (sec === "late" ? c.late : /^(monthly|pack|past)$/.test(sec) ? c.plan === sec : true));
  const late = pool.filter(c => c.late);
  /* 12-20 SIMAS: three groups. Retainers on top, then packs still being delivered, then clients who paid and got everything.
     A pack with an unknown size ("?") stays with the open packs, never counted as finished. Late clients sort first in each group. */
  const lateFirst = L => L.sort((a, b) => (b.late || 0) - (a.late || 0) || ms((a.next || {}).due_at || 9e15) - ms((b.next || {}).due_at || 9e15) || a.name.localeCompare(b.name));
  const retainers = lateFirst(pool.filter(c => c.plan === "monthly"));
  const packsOpen = lateFirst(pool.filter(c => c.plan === "pack" && (c.bought == null || c.done < c.bought || c.late)));
  const rest = pool.filter(c => !retainers.includes(c) && !packsOpen.includes(c)).sort((a, b) => ms(b.lastPaid) - ms(a.lastPaid) || a.name.localeCompare(b.name));
  const arch = S.archived || [];
  /* r8: with Mine on, the tiles count only the pool (own keys, so they never clash with the all-clients numbers on other pages) */
  const sumP = f => pool.reduce((n, c) => n + (+f(c) || 0), 0), mk = k => mine ? k + ".mine" : k;
  const tLate = mine ? sumP(c => c.late) : o.n["clients.late"], tLeft = o.n["clients.left"] == null ? null : mine ? sumP(c => c.left) : o.n["clients.left"],
    tEnded = !o.n["clients.left.ended"] ? 0 : mine ? sumP(c => c.leftEnded) : o.n["clients.left.ended"], tMrr = o.money.mrr == null ? null : mine ? sumP(c => c.monthly) : o.money.mrr;
  const mrrKpi = kpi("cash", "green", mk("money.mrr"), tMrr == null ? "—" : usd(tMrr), mine ? `MRR from ${esc(me)}'s live retainers` : "MRR from live retainers", kpiLink("money"));
  return `<div class="rl-wrap">
    <div class="rl-hello"><p>${nf.format(pool.length)} ${sec ? esc({ monthly: "on a monthly plan", pack: "on a pack", past: "past", late: "with something late" }[sec] || "") + " " : ""}client${pool.length === 1 ? "" : "s"}${mine ? ` · ${esc(me)}'s` : ""}</p>
      <span class="rl-acts">${/^(Simas|Benas)$/.test(me) ? `<span class="rl-seg" role="group" aria-label="Whose clients"><button type="button" data-clmine="0" aria-pressed="${!mine}">Both</button><button type="button" data-clmine="1" aria-pressed="${mine}">Mine</button></span>` : ""}<button type="button" class="rl-pill" data-ed-open="clnew">${ic("plus")}New client</button></span></div>
    ${`<section class="rl-card" data-keep-if-open>${edForm("clnew", "clientNew", {}, clientFields({}), "Add client")}</section>`}
    ${!sec ? `<div class="rl-kpis rl-k3">
      ${kpi("flag", "red", mk("clients.late"), nf.format(tLate), `late obligations · ${late.length} client${late.length === 1 ? "" : "s"}`, kpiLink("obligations"))}
      ${kpi("film", "teal", mk("clients.left"), tLeft == null ? "—" : nf.format(tLeft), tEnded ? `videos left to deliver · <b data-m="${mk("clients.left.ended")}">${nf.format(tEnded)}</b> more from ended months` : "videos left to deliver")}
      ${mrrKpi}
    </div>` : sec === "monthly" ? `<div class="rl-kpis cl2-k1">${mrrKpi}</div>` : ""}
    <label class="rl-find"><span class="sr">Find a client</span>${ic("search")}<input type="search" id="rl-cq" placeholder="Find a client by name, show or email" value="${esc(CL_Q)}" autocomplete="off" spellcheck="false"></label>
    ${sec === "deliver" ? card("Retainers & deliveries", `<div class="hb-scroll"><table class="hb-tbl"><thead><tr><th>Client</th><th>Owner</th><th>Plan</th><th>Videos left</th><th>Next due</th><th>Late</th><th>Renews</th><th>Last paid</th></tr></thead><tbody>${o.clients.filter(c => (!mine || c.owner === me) && c.plan !== "past").sort((a, b) => (b.late - a.late) || ms((a.next || {}).due_at) - ms((b.next || {}).due_at)).map(c => { const rt = (o.money.live || []).find(r => c.emails.includes(lc(r.email)));
      return `<tr><td><a href="?p=client&amp;c=${esc(c.id)}" data-hb-p="client" data-hb-x="c=${esc(c.id)}"><b>${esc(c.name)}</b></a></td><td>${esc(c.owner || "—")}</td><td>${c.plan === "monthly" ? "Monthly" : "Pack"}</td><td>${c.leftKnown ? nf.format(c.left) : "—"}${c.left > 0 && c.made > 0 ? `<small class="rl-kc">${nf.format(c.made)} made, not sent</small>` : ""}${c.left > 0 || c.leftEnded > 0 ? bsLine(ords.filter(r => r.client_id === c.id)) : ""}</td><td>${c.next ? esc(dmy(c.next.due_at)) : "—"}</td><td>${c.late ? chip(`${c.late} late`, "r") : "—"}</td><td>${rt ? esc(dmy(rt.current_period_end)) : "—"}</td><td>${c.lastPaid ? esc(dmy(c.lastPaid)) : "—"}</td></tr>`; }).join("")}</tbody></table></div>`) : ""}
    ${sec === "deliver" ? "" : `${retainers.length || !sec ? card(`Retainers <i class="rl-cnt">${nf.format(retainers.length)}</i>`, retainers.length ? `<div class="rl-clist">${retainers.map(row).join("")}</div>` : empty("No live retainers.")) : ""}
    ${packsOpen.length || !sec ? card(`Packs in progress <i class="rl-cnt">${nf.format(packsOpen.length)}</i>`, packsOpen.length ? `<div class="rl-clist">${packsOpen.map(row).join("")}</div>` : empty("No packs being delivered.")) : ""}
    ${rest.length ? `<details class="rl-card cl2-past" id="cl2-past"${CL_PAST || sec === "past" || CL_Q ? " open" : ""}><summary class="rl-ch"><h2>Paid, everything delivered <i class="rl-cnt">${nf.format(rest.length)}</i></h2><span class="rl-link cl2-show" aria-hidden="true"></span></summary><div class="rl-clist">${rest.map(row).join("")}</div></details>` : ""}`}
    ${arch.length ? card("Archived", `<ul class="rl-rows">${arch.map(c => `<li class="rl-row dim"><span class="rl-rb"><b>${esc(c.name)}</b><small>archived ${esc(dmy(c.archived_at))}</small></span><button type="button" class="rl-link" data-ed-now="clientRestore" data-id="${esc(c.id)}">Restore</button></li>`).join("")}</ul>`) : ""}
    <p class="rl-foot">Late = an open obligation past its date. Left to deliver = bought − sent on open orders (a finished video that waits is "made, not sent")${sec === "pack" ? ". Bars = videos delivered / bought on open orders (order_progress); ? = size not set" : ""}. ${go("clients", "Classic client board", "", "rl-link")}</p>
  </div>`;
}
function wireClients(A) {
  const inp = A.el.querySelector("#rl-cq"); if (!inp) return;
  const past = A.el.querySelector("#cl2-past"), auto = () => !!CL_Q || new URLSearchParams(location.search).get("s") === "past";
  if (past) past.addEventListener("toggle", () => { if (!auto()) CL_PAST = past.open; });
  const f = () => { CL_Q = inp.value.trim(); const q = lc(CL_Q); A.el.querySelectorAll(".rl-crow").forEach(r => { r.hidden = !!q && !r.dataset.q.includes(q); });
    if (past) past.open = auto() || CL_PAST; };   // a search opens the fold so matches never hide inside it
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
  const obl = (x.S.obligations || []).filter(k => k.client_id === x.id).sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || (ms(a.due_at) || 9e15) - (ms(b.due_at) || 9e15));
  const pays = (x.S.payments || []).filter(p => p.client_id === x.id || (!p.client_id && c.emails.includes(lc(p.email)))).sort((a, b) => ms(b.paid_at) - ms(a.paid_at));
  const drive = safe(x.c.drive_folder);
  const job = r => o.cards.find(k => k.id === "order:" + r.id);
  return `<div class="rl-wrap">${head}
    <div class="rl-hello"><div class="rl-who"><span class="rl-av big">${esc(initials(c.name))}</span><div><h2>${esc(x.c.show || "Client")}</h2><p>${esc(c.emails.join(" · "))}</p></div></div>${drive ? pill(drive, "Open Drive folder", "link", true) : ""}</div>
    ${card("Details", `<dl class="rl-dl" data-ed-view="cl"><div><dt>Plan</dt><dd>${esc(x.c.plan || "—")}</dd></div><div><dt>Drive folder</dt><dd>${esc(x.c.drive_folder || "—")}</dd></div><div><dt>GHL contact</dt><dd>${esc(x.c.ghl_contact_id || "—")}</dd></div><div class="wide"><dt>Notes</dt><dd>${esc(x.c.notes || "—")}</dd></div></dl>${edForm("cl", "clientEdit", { id: x.id }, clientFields(x.c))}`,
      `<span class="rl-acts">${edLink("cl")}${sure("clientArchive", { id: x.id }, "Archive", "Archive this client?")}</span>`)}
    <div class="rl-kpis rl-k4">
      ${kpi("film", "teal", "client.left", c.leftKnown ? nf.format(c.left) : "—", c.leftEnded ? `videos left to deliver · ${nf.format(c.leftEnded)} more from an ended month` : c.leftUnknown ? "videos left to deliver · an order has no size" : `videos left to deliver${c.left > 0 && c.made > 0 ? ` · ${nf.format(c.made)} made, not sent` : ""}${c.left > 0 ? " · " + bsTxt((x.S.orders || []).filter(r => r.client_id === x.id)) : ""}`)}
      ${kpi("flag", "red", "client.late", nf.format(c.late), "obligations late")}
      ${kpi("refresh", "violet", "client.monthly", c.monthly ? usd(c.monthly) : "—", "a month (live retainer)")}
      ${kpi("cash", "green", "client.paid", usd(c.paid), `paid in total${c.lastPaid ? ` · last ${esc(dmy(c.lastPaid))}` : ""}`)}
    </div>
    ${scopeClientCard(x.S, x.id, now)}
    ${pays.length && window.BEJU_PATH ? card("Where this client came from", window.BEJU_PATH.block(x.id, null, true)) : ""}
    <div class="rl-two">
      <div class="rl-col2">
        ${card("Obligations", obl.length ? `<ul class="rl-rows">${obl.slice(0, 40).map(k => `<li class="rl-row${k.status !== "open" ? " dim" : ""}"><span class="rl-when${k.status === "open" && k.due_at && ms(k.due_at) < now ? " late" : ""}">${k.due_at ? esc(dmy(k.due_at)) : "no date"}</span><span class="rl-rb"><b>${esc(k.title)}</b><small>${esc(k.kind.replace(/_/g, " "))}${k.owner ? " · " + esc(k.owner) : ""}${k.note ? " · " + esc(cut(k.note, 80)) : ""}</small>${k.status === "open" ? oblForm(k) : ""}</span><span class="rl-acts">${k.status === "open" ? (ms(k.due_at) < now ? chip("late", "r") : chip("open")) + edLink("obl" + k.id, "Close") : chip(k.status, k.status === "missed" ? "r" : "g")}</span></li>`).join("")}</ul>` : empty("No obligations."))}
        ${card("Emails", x.thr.length ? `<ol class="rl-thread">${x.thr.map(t => `<li class="rl-msg ${t.direction === "out" ? "out" : "in"}"><span class="rl-mt">${esc(t.direction === "out" ? "We wrote" : "They wrote")} · ${esc(dmy(t.at))}</span><b>${esc(cut(t.subject || "(no subject)", 100))}</b><p>${esc(mailText(t))}</p></li>`).join("")}</ol>` : empty("No emails stored for this client."))}
      </div>
      <div class="rl-col2">
        ${card("Open orders", `${ords.length ? `<ul class="rl-rows">${ords.map(r => `<li class="rl-row"><span class="rl-rb"><b>${esc(r.kind || "order")}${r.status === "paused" ? " · paused" : ""}</b><small>${nf.format(+r.delivered || 0)}${r.bought != null ? " / " + nf.format(r.bought) : ""} delivered · ends ${esc(dmy(r.period_end))}</small>${r.left_to_deliver > 0 ? bsLine([r]) : ""}${r.bought ? `<span class="rl-bar"><i class="${w5(100 * (+r.delivered || 0) / r.bought)}"></i></span>` : ""}</span>${go("job", "Open", "id=" + encodeURIComponent("order:" + r.id))}</li>`).join("")}</ul>` : empty("No open orders.")}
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
/* 12-19 wave 2 (Simas: main offers on top, the rest folded). Main offer = a link on our public Plans page or in a standard scope template
   (SL_STD: the buy links in plans/index.html + scope/template-*, read 12-19), or a link whose package was paid 2+ times (payments, live).
   The rest, folded: Client-specific = made for one client (no "BEJÚ Creative ·" prefix, a name in brackets, "Project", or a client's name
   in the link name or package); then Large ($1,000 or more a bill) and Small. */
const SL_STD = new Set(["00w14n56O2gkflQ92G5EY17", "00w8wP9n47AEgpU7YC5EY0S", "6oU3cv9n48EI6Pka6K5EY0T", "6oU7sL56O2gk2z4en05EY0U", "14AaEX0QydZ2flQgv85EY1a", "9B614nbvc6wA6Pk2Ei5EY14", "bJe6oHfLsdZ22z42Ei5EY19", "fZudR9czg4os5Lg7YC5EY15"]);
const SL_STOP = new Set(["podcast", "coaching", "consultancy", "difference", "duplicate", "merged", "best", "minute", "wine", "same", "page", "media", "sales", "video", "growth", "content"]);
/* 12-19 SIMAS: group by what the link sells (monthly plans, packs, engines = beyond editing, ...), not by size.
   First match wins: one client's link > multi-month up front > podcast & long-form > engines > monthly Shorts plans > packs > other. */
const SL_TYPES = [["monthly", "Monthly Shorts plans"], ["pack", "Shorts packs (one-time)"], ["engine", "Engines & growth (beyond editing)"],
  ["pod", "Podcast & long-form"], ["multi", "Multi-month, paid up front"], ["other", "Other"], ["client", "Made for one client"]];
function slGroups(L, S) {
  const paid = {}; ((S && S.payments) || []).filter(p => !p.refunded && !p.voided_at && p.package).forEach(p => { paid[p.package] = (paid[p.package] || 0) + 1; });
  const who = new Set(); ((S && S.clients) || []).forEach(c => String(c.name || "").split(/[^A-Za-z]+/).forEach(w => { if (w.length >= 4 && !SL_STOP.has(lc(w))) who.add(lc(w)); }));
  const G = Object.fromEntries(SL_TYPES.map(([k]) => [k, []]));
  L.forEach(l => { const nm = String(l.name || ""), br = /\(([^)]*)\)/.exec(nm), ws = lc(nm + " " + (l.package || "")).split(/[^a-z]+/);
    l.paidN = paid[l.package] || 0; l.std = SL_STD.has(String(l.url || "").split("/").pop());
    const gen = /^(shorts?|months?|monthly|plan|episodes?|podcast|package|ads|management|growth|engine|leads?|magnet|test|work|highlights|ready|holiday|paid|front|partnership|term|meta|linkedin|posting|automated|system|acquisition|dates|everything|setup|light|edit|intro|trailer|thumbnails?|videos?|pack|full|business|sales|content|daily|weekday|instagram|done|first|days|creatives|launch|banner|page|build|founding|client|campaign|cold|email|book|awards|submission|special|rate)$/;
    const k = !l.std && ((br && !/rate|monthly|one time|up front|setup included|trailer|2 a month|linkedin|key-parts|up to|^1$/i.test(br[1])) || /\bproject\b/i.test(nm) || ws.some(w => who.has(w) && !gen.test(w)) || /^(NXTVB|Elevate Media)\b/i.test(nm)) ? "client"
      : /x 3 months|3-month|3 months|90 days/i.test(nm) ? "multi"
      : /podcast|episode|long|trailer|highlights|gracie/i.test(nm) ? "pod"
      : /engine|growth|lead|sales|acquisition|ads|machine|instagram|launch|cold email|fill (your|every)|creatives|magnet|partnership/i.test(nm) ? "engine"
      : l.interval && /short|plan|daily|reels/i.test(nm) ? "monthly"
      : !l.interval && /short|pack|video/i.test(nm) ? "pack" : "other";
    G[k].push(l); });
  const by = (a, b) => (!!b.interval - !!a.interval) || (+a.amount - +b.amount);
  Object.values(G).forEach(a => a.sort(by));
  return G;
}
async function moneyExtras(A, S) {
  const sl = document.getElementById("rl-sl");
  if (sl) {
  const r = await A.sb().from("crm_panels").select("data,updated_at").eq("id", "stripe_links").maybeSingle().then(x => x.error ? null : x.data, () => null);
  const L = r && Array.isArray(r.data) ? r.data : null;
  const row = l => `<li class="rl-row" data-q="${esc((SL_NAME(l.name) + " " + (l.interval ? "monthly month" : "one-time once") + " " + l.amount).toLowerCase())}"><span class="rl-rb"><b>${esc(SL_NAME(l.name))}</b><small>${esc((l.currency || "usd").toUpperCase() === "USD" ? usd(l.amount) : money({ amount: l.amount, currency: l.currency }))}${l.interval ? ` a ${l.every > 1 ? l.every + " " : ""}${esc(l.interval)}${l.every > 1 ? "s" : ""}` : " one-time"}${l.paidN ? ` · paid ${l.paidN}×` : ""}</small></span><a class="rl-open" href="${esc(safe(l.url) || "#")}" target="_blank" rel="noopener noreferrer">Link</a></li>`;
  const G = L ? slGroups(L, S) : null;
  const fold = (t, a) => a.length ? `<details class="mw-slg"><summary>${t} <i class="rl-cnt">${a.length}</i></summary><ul class="rl-rows">${a.map(row).join("")}</ul></details>` : "";
  const grp = (k, t) => G[k].length ? `<details class="mw-slg"${k === "monthly" || k === "pack" ? " open" : ""}><summary>${t} <i class="rl-cnt">${G[k].length}</i></summary><ul class="rl-rows">${G[k].map(row).join("")}</ul></details>` : "";
  sl.innerHTML = !L ? empty("Stripe links not read yet.") : `${SL_TYPES.map(([k, t]) => grp(k, t)).join("")}
    <p class="rl-foot">Grouped by what the link sells. "Made for one client" = a client's name, project or custom deal in the link. Within a group: monthly first, then by price.</p>`;
  const n = document.getElementById("rl-sl-n"); if (n && L) n.textContent = `${L.length} live · from Stripe ${r.updated_at ? ago(r.updated_at) : ""}`;
  const q = document.getElementById("rl-sl-q");
  if (q) q.oninput = () => { const w = q.value.toLowerCase().split(/\s+/).filter(Boolean); sl.querySelectorAll("li[data-q]").forEach(li => { li.hidden = !w.every(x => li.dataset.q.includes(x)); });
    sl.querySelectorAll("details.mw-slg").forEach(d => { const hit = !!d.querySelector("li[data-q]:not([hidden])"); d.open = !!w.length && hit; d.hidden = !!w.length && !hit; }); };
  }
  /* expenses: the Expenses page's own month board (EUR) */
  const X = window.BEJU_EXPENSES; if (!document.getElementById("rl-exp") && !document.getElementById("rl-mio")) return;
  let B = null, T = null; try { const x0 = X ? await X.load() : null; B = x0 ? X.month(x0) : null; T = x0 && X.trend ? X.trend(x0) : null; } catch (e) { B = null; }
  const eur = v => v == null ? "—" : "€" + nf.format(Math.round(v));
  moneyCharts(B, T, eur);
  const box = document.getElementById("rl-exp"); if (!box) return;
  if (!B) { box.innerHTML = empty("Expenses not read yet."); return; }
  const due = B.items.filter(i => !i.paid && !i.unpriced).sort((a, b) => String(a.due).localeCompare(String(b.due))).slice(0, 6);
  box.innerHTML = `<div class="rl-kpis rl-k3 rl-expk"><div><small class="rl-kl">This month</small><b class="rl-kv">${eur(B.total)}</b></div><div><small class="rl-kl">Paid</small><b class="rl-kv">${eur(B.paid)}</b></div><div><small class="rl-kl">Still to pay</small><b class="rl-kv">${eur(B.toPay)}</b></div></div>
    ${due.length ? `<ul class="rl-rows">${due.map(i => `<li class="rl-row"><span class="rl-when${i.late ? " late" : ""}">${esc(i.due ? dmy(i.due + "T12:00:00Z") : "")}</span><span class="rl-rb"><b>${esc(i.vendor)}</b><small>${esc(cut(i.item || "", 60))}${i.payer ? " · " + esc(i.payer) : ""}</small></span><span class="rl-when rl-amt">${eur(i.eur)}</span></li>`).join("")}</ul>` : empty("Every bill this month is paid.")}
    <p class="rl-foot">EUR, same numbers as the Expenses page. ${B.profit != null ? `Money in minus paid bills: <b>${eur(B.profit)}</b> (${esc(B.inHow || "")}).` : ""} Tick paid bills and add new ones on ${go("expenses", "Expenses", "", "rl-link")}.</p>`;
}
/* 12-19 wave 2: two more Money graphs, same data as the Expenses page (BEJU_EXPENSES). Real numbers only; no data = "—". */
function moneyCharts(B, T, eur) {
  const cat = document.getElementById("rl-mcat");
  if (cat) { if (!B || !B.entOk) cat.innerHTML = empty("No data: expenses could not be read.");
    else { const by = {}; B.items.filter(i => !i.unpriced && +i.eur > 0).forEach(i => { by[i.cat || "Other"] = (by[i.cat || "Other"] || 0) + i.eur; });
      const L = Object.entries(by).sort((a, b) => b[1] - a[1]), top = L.length ? L[0][1] : 1, tot = L.reduce((a, [, v]) => a + v, 0);
      cat.innerHTML = L.length ? `<ul class="mw-cats">${L.map(([c, v]) => `<li><span class="mw-cn">${esc(c)}</span><span class="mw-cb"><i class="${w5(100 * v / top)}"></i></span><b>${eur(v)}</b><small>${Math.round(100 * v / Math.max(1, tot))}%</small></li>`).join("")}</ul>
        <p class="rl-foot">${eur(tot)} in bills this month (paid and still to pay)${B.missing.length ? `, ${B.missing.length} without a price left out` : ""}. Same bills as ${go("expenses", "Expenses", "", "rl-link")}.</p>` : empty("No bills this month yet."); } }
  const io = document.getElementById("rl-mio");
  if (io) { if (!T) io.innerHTML = empty("No data: expenses could not be read.");
    else { const M = T.months, top = Math.max(1, ...M.map(m => Math.max(+m.inEur || 0, +m.out || 0))) * 1.1, h = v => "rl-h" + Math.max(0, Math.min(100, Math.round(100 * v / top / 5) * 5)), cur = M[M.length - 1].ym;
      io.innerHTML = `<div class="mw-io">${M.map(m => { const net = m.inEur != null && m.out != null ? m.inEur - m.out : null;
        return `<div class="mw-ic${m.ym === cur ? " now" : ""}" title="${esc(`in ${eur(m.inEur)}, out ${eur(m.out)}`)}"><span class="mw-iv"><i class="in ${m.inEur != null ? h(m.inEur) : "rl-h0"}"></i><i class="out ${m.out != null ? h(m.out) : "rl-h0"}"></i></span><b>${eur(m.inEur)}</b><small class="mw-io-o">out ${eur(m.out)}</small><small class="mw-io-n${net != null && net < 0 ? " neg" : ""}">${net == null ? "—" : (net < 0 ? "−" : "+") + eur(Math.abs(net))}</small><small>${esc(new Date(m.ym + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }))}</small></div>`; }).join("")}</div>
        <div class="mw-leg"><span><i class="in"></i>in (Stripe, after refunds)</span><span><i class="out"></i>out (spend logged in the Finance sheet)</span></div>
        <p class="rl-foot">EUR. Last column = this month so far. In = the Expenses page's "Money in" rule. Out = rows logged in the Finance sheet, by their date${B && B.total != null && M[M.length - 1].out != null && eur(B.total) !== eur(M[M.length - 1].out) ? `. So this month's ${eur(M[M.length - 1].out)} differs from the ${eur(B.total)} in Expenses this month, which also counts repeat bills, Stripe fees and bills still to pay (paid ${eur(B.paid)} + to pay ${eur(B.toPay)})` : ""}. Tracked from ${esc(new Date(T.first + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }))}; earlier months show "—".</p>`; } }
}
/* 12-19 round 4 (r4-pages): design-system pieces for Money / Inbox / Forms / Claude tabs. One headline, one number, one short line. */
const pgI = n => window.BEJU_ICON ? window.BEJU_ICON(n) : "";
const pgL = (n, sz = 16) => window.BEJU_LOGO ? window.BEJU_LOGO(n, sz, false) : "";
const pgHl = o => `<${o.href ? `a href="${esc(o.href)}" data-hb-p="${esc(o.p)}"${o.x ? ` data-hb-x="${esc(o.x)}"` : ""}` : "div"} class="ds-card ds-headline" data-tone="${o.tone || "info"}" data-tilt="3"><span class="ds-hl-label"><i class="ds-ico" data-tone="${o.tone || "info"}">${pgI(o.icon)}</i><span>${esc(o.label)}</span></span>
  <b class="ds-hl-num${o.text === "—" ? " ds-missing" : ""}" data-count="pg.${esc(o.key)}"${o.m === false ? "" : ` data-m="${esc(o.key)}"`}>${o.text}</b><span class="ds-hl-foot">${o.bar != null ? `<span class="ds-bar" data-tone="${o.tone || "info"}" data-pct="${Math.max(0, Math.min(100, Math.round(o.bar)))}"><i></i></span>` : ""}${o.sub ? `<span class="ds-hl-sub">${o.sub}</span>` : ""}</span></${o.href ? "a" : "div"}>`;
const pgInfo = ps => `<details class="ds-drop is-right r4-info"><summary aria-label="How this is counted"><i class="r4-i" aria-hidden="true">i</i></summary><div class="ds-drop-pop">${ps.map(t => `<p>${t}</p>`).join("")}</div></details>`;
const pgHash = k => { let h = 0; for (const ch of String(k || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 8; };
const pgSide = w => `<i class="r4-side" data-s="${w === "Benas" ? "Benas" : "Simas"}">${w === "Benas" ? "B" : "S"}</i>`;
const pgCard = (title, body, right = "", icon = "chart", tone = "info", cls = "") => `<section class="ds-card${cls ? " " + cls : ""}"><header class="ds-card-h"><i class="ds-ico" data-tone="${tone}">${icon.startsWith("<") ? icon : pgI(icon)}</i><h2>${title}</h2>${right}</header>${body}</section>`;
function viewMoney(S, A) {
  if (A) setTimeout(() => moneyExtras(A, S), 0);
  const o = model(S), m = o.money, now = Date.now(), pct = m.mrr != null ? 100 * m.mrr / GOAL : 0;
  const unpaidRow = s => `<li class="rl-row"><span class="rl-when${now - ms(s.sent_at) > 7 * DAY ? " late" : ""}">${esc(dmy(s.sent_at))}</span><span class="rl-rb"><b>${esc(s.client || s.email)} · ${esc(money(s))}</b><small>sent ${esc(age(ms(s.sent_at)))} ago${s.monthly ? " · monthly" : ""}</small></span>${safe(s.url) ? `<a class="rl-open" href="${esc(safe(s.url))}" target="_blank" rel="noopener noreferrer">Scope</a>` : ""}${s.email ? go("job", "Open", "id=" + encodeURIComponent("lead:" + lc(s.email))) : ""}</li>`;
  const retRow = r => `<li class="rl-row"><span class="rl-when">${esc(dmy(r.current_period_end))}</span><span class="rl-rb"><b>${esc(r.name || r.email)}</b><small>${esc(money({ amount: Math.round(M().monthlyOf(r)), currency: r.currency }))} a month${r.status === "past_due" ? " · payment failed" : ""}</small></span>${r.status === "past_due" ? chip("past due", "r") : ""}</li>`;
  const s = new URLSearchParams(location.search).get("s") || "";   // 12-19 section menu (?p=money&s=unpaid|retainers|paid|links)
  const C = { unpaid: pgCard("Unpaid", m.unpaid.length || m.pastDue.length ? `<ul class="rl-rows">${m.pastDue.map(retRow).join("")}${m.unpaid.map(unpaidRow).join("")}</ul>` : empty("Nothing unpaid."), "", "alert", "risk"),
    ren: pgCard(`Renewals in 14 days <span class="ds-count" data-m="renewals.due">${o.renewals.length}</span>`, o.renewals.length ? `<ul class="rl-rows">${o.byStage.renewal.map(c => `<li class="rl-row"><span class="rl-when${c.late ? " late" : ""}">${esc(dmy(c.due))}</span><span class="rl-rb"><b>${esc(c.title)}</b></span>${go("job", "Open", "id=" + encodeURIComponent(c.id))}</li>`).join("")}</ul>` : empty("No renewal due in 14 days."), "", "renew", "watch"),
    paid: pgCard("Paid, last 30 days", `${m.recent.length ? `<ul class="rl-rows r4-pays">${m.recent.map(payRow).join("")}</ul>` : empty("No payments in 30 days.")}${payForm(S)}`, edLink("paynew", "Add bank / PayPal"), pgL("stripe", 18), "money"),
    ret: pgCard(`Live retainers <span class="ds-count">${m.live.length}</span>`, m.live.length ? `<ul class="rl-rows">${m.live.sort((a, b) => ms(a.current_period_end) - ms(b.current_period_end)).map(retRow).join("")}</ul>${m.ending.length ? `<p class="r4-kc">Ending, not in MRR: ${m.ending.map(r => esc(r.name || r.email)).join(", ")}</p>` : ""}${(m.mrrOther || []).length ? `<p class="r4-kc">Not USD, not in MRR: ${m.mrrOther.map(r => esc(r.name || r.email)).join(", ")}</p>` : ""}` : empty("No live retainers."), "", "renew", "ok"),
    exp: pgCard("Expenses this month", `<div id="rl-exp"><p class="rl-empty">Reading expenses…</p></div>`, go("expenses", "Open", "", "r4-kc"), "money", "orange"),
    links: pgCard("Stripe links", `<label class="ds-field r4-find">${pgI("search")}<input id="rl-sl-q" type="search" placeholder="Find a link: 40 Shorts, monthly, a name…" aria-label="Find a Stripe link"></label><div id="rl-sl"><p class="rl-empty">Reading Stripe links…</p></div>`, `<span class="r4-kc" id="rl-sl-n"></span>`, pgL("stripe", 18), "money") };
  const two = `<div class="rl-two"><div class="rl-col2">${C.unpaid}${C.ren}${C.paid}</div><div class="rl-col2">${C.ret}${C.exp}${C.links}</div></div>`;
  const over = m.overdueUsd + m.pastDueUsd;
  const why = pgInfo(["USD. MRR = live Stripe retainers. Paid this month uses the Vilnius calendar month and leaves refunds out (same rule as Finance). All-time revenue = every payment, refunds and voided ones out.",
    "Unpaid = scope pages sent and not paid. Overdue = sent more than 7 days ago, plus failed retainer charges.",
    `Stripe payments are read-only here (refund in Stripe); bank / PayPal payments can be added and voided. Read ${esc(ago(o.at))}.`]);
  return `<div class="ds-page r4-pg r4-money">
    <div class="ds-hrow" data-stagger>
      ${pgHl({ icon: "renew", tone: "money", key: "money.mrr", label: "Monthly recurring", text: m.mrr == null ? "—" : usd(m.mrr), bar: pct, sub: `${Math.round(pct)}% of ${usd(GOAL)}`, href: "?p=money&s=retainers", p: "money", x: "s=retainers" })}
      ${pgHl({ icon: "money", tone: "ok", key: "money.month", label: "Paid this month", text: usd(m.month), sub: `${m.monthN} payment${m.monthN === 1 ? "" : "s"}${m.monthOther.length ? ` + ${esc(m.monthOther.map(money).join(", "))}` : ""}`, href: "?p=money&s=paid", p: "money", x: "s=paid" })}
      ${pgHl({ icon: "chart", tone: "info", key: "money.alltime", label: "All-time revenue", text: usd(m.allTime), sub: `${m.allN} payments${m.allSince ? ` since ${esc(dmy(m.allSince))}` : ""}${m.allOther.length ? ` + ${esc(m.allOther.map(money).join(", "))}` : ""}`, href: "?p=money&s=paid", p: "money", x: "s=paid" })}
      ${pgHl({ icon: "send", tone: over > 0 ? "risk" : "watch", key: "money.unpaid", label: "Unpaid", text: usd(m.unpaidUsd), sub: over > 0 ? `<span class="r4-bad"><span data-m="money.overdue">${usd(over)}</span> overdue</span>` : `<span data-m="money.overdue">${usd(0)}</span> overdue`, href: "?p=money&s=unpaid", p: "money", x: "s=unpaid" })}
      ${pgHl({ icon: "calendar", tone: "watch", key: "renewals.due", label: "Renewals, 14 days", text: nf.format(o.renewals.length), sub: o.renewals.length ? `next ${esc(dmy(o.byStage.renewal.slice().sort((a, b) => ms(a.due) - ms(b.due))[0].due))}` : "none due", href: "?p=clients&s=renewals", p: "clients", x: "s=renewals" })}
    </div>
    <div class="rl-ov"${s ? " hidden" : ""}>
    ${monthsChart(o, why)}
    <div class="mw-grid">${pgCard("Expenses by category", `<div id="rl-mcat"><p class="rl-empty">Reading expenses…</p></div>`, `<span class="r4-kc">this month · EUR</span>`, "chart", "orange")}${pgCard("Money in vs out", `<div id="rl-mio"><p class="rl-empty">Reading expenses…</p></div>`, `<span class="r4-kc">6 months · EUR</span>`, "arrow", "money")}</div>
    </div>
    ${s === "unpaid" ? C.unpaid : s === "retainers" ? C.ret + C.ren : s === "paid" ? C.paid : s === "links" ? C.links : two}
  </div>`;
}

/* paid per month, last 6 Vilnius months (USD, refunds out), against the $10k goal: the reel's bar-chart card */
function monthsChart(o, extra = "") {
  const now = Date.now(), t = vDate(now), M6 = []; let y = t.slice(0, 7);
  for (let i = 0; i < 6; i++) { M6.unshift(y); const d = new Date(y + "-15T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); y = d.toISOString().slice(0, 7); }
  const pays = (o.S.payments || []).filter(p => !p.refunded && (!p.currency || lc(p.currency) === "usd")), by = {};
  pays.forEach(p => { const k = vDate(p.paid_at).slice(0, 7); by[k] = (by[k] || 0) + (+p.amount || 0); });
  const top = Math.max(1, ...M6.map(k => by[k] || 0)) * 1.12;
  const h5 = v => "rl-h" + Math.max(0, Math.min(100, Math.round(100 * v / top / 5) * 5));
  return pgCard("Paid per month", `<div class="rl-chart">${M6.map(k => `<div class="rl-bc${k === t.slice(0, 7) ? " now" : ""}"><span class="rl-bv"><b>${by[k] ? usd(by[k]) : "$0"}</b><i class="${h5(by[k] || 0)}"></i></span><small>${esc(new Date(k + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }))}</small></div>`).join("")}</div>`, `<a class="r4-stripe" href="https://dashboard.stripe.com/payments" target="_blank" rel="noopener noreferrer">${window.BEJU_LOGO ? window.BEJU_LOGO("stripe", 16, false) : ""}Open Stripe</a>${extra}`, "chart", "money");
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
const reload = to => { SNAP = null; SNAP_GEN++; const [p, x] = to || here(); window.BEJU_CRM_PAGE ? window.BEJU_CRM_PAGE(p, x) : location.reload(); };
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
  return `<li class="rl-row${p.refunded ? " dim" : ""}"><span class="rl-when">${esc(dmy(p.paid_at))}</span><span class="rl-rb"><b>${esc(p.payer_name || p.email || "")} · ${esc(money(p))}</b><small data-ed-view="pay${esc(p.id)}" class="r4-paysrc">${manual ? esc((p.source || "manual").replace("manual:", "").replace(/^paypal$/i, "")) + (/paypal/i.test(p.source || "") ? pgL("paypal", 14) : "") : pgL("stripe", 14)}${p.note ? `<span>${esc(cut(p.note, 80))}</span>` : ""}</small>${edForm("pay" + p.id, "payNote", { id: p.id }, fld("Note", area("note", p.note, "maxlength=2000"), true))}${p.voided_at || p.refunded || !window.BEJU_PATH ? "" : window.BEJU_PATH.block(p.client_id, p)}</span>
    <span class="rl-acts">${p.voided_at ? chip("voided", "r") : p.refunded ? chip("refunded", "r") : ""}${edLink("pay" + p.id, "Note")}${manual && !p.voided_at ? sure("payVoid", { id: p.id }, "Void", "Void this payment?") : ""}${manual && p.voided_at ? `<button type="button" class="rl-link" data-ed-now="payUnvoid" data-id="${esc(p.id)}">Restore</button>` : ""}</span></li>`; };
ACT.payUnvoid = async (f, d) => { await rpc("crm_payment_void", { p_id: d.id, p_undo: true }); return { msg: "Payment restored" }; };

/* ================= register ================= */
let ME = null;
const P = (window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {});
const page = (title, head, load, view, wire) => ({ title, head, src: () => null, load: async A => { ME = ME || await A.me().catch(() => null); return load(A); }, view: (d, A) => view(d, A), wire: A => { wireEdits(A); if (wire) wire(A); } });
/* Today's title is the greeting (the reel's "Good afternoon, James"); side.js reads head[0] when it draws the header */
const hello = () => { const h = +new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date()); return `${h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${esc((ME && ME.name ? ME.name.split(/\s+/)[0] : "") || "founders")}`; };
P.overview = page("Today", ["Today", ""], A => { tdJourney(A); return Promise.all([snap(A, true), tdPosts(A)]).then(([S, posts]) => ({ S, posts })); }, viewToday);
const loadToday = P.overview.load; P.overview.load = async A => { const d = await loadToday(A); P.overview.head[0] = hello(); P.overview.head[1] = dayName(Date.now()); return d; };
P.jobs = page("Jobs", ["Jobs", "Where is every job, from new lead to renewal?"], A => snap(A, true), viewJobs, wireJobs);
P.job = page("Job", ["Job", "Where is this job, and what happened so far?"], async A => { const x = await loadJob(A), c = model(x.S).cards.find(k => k.id === x.id); const ob = x.kind === "obl" ? (x.S.obligations || []).find(k => String(k.id) === x.key) : null; P.job.head[0] = c ? esc(c.title) : ob ? esc(cname(model(x.S), ob.client_id)) : "Job"; return x; }, viewJob);
P.clientlist = page("Clients", ["Clients", "Who do we work for, and who needs something?"], A => snap(A, true), viewClients, wireClients);
P.client = page("Client", ["Client", "What do we owe this client, and what have they paid?"], async A => { const x = await loadClient(A); P.client.head[0] = x.c ? esc(x.c.name) : "Client"; return x; }, viewClient);
P.money = page("Money", ["Money", "Money in, unpaid, and the $10k goal."], A => snap(A, true), viewMoney);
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
/* r7: status (?f=) and side (?side=) are two filters that AND together, so Benas can see his own leads who wrote last.
   Old ?f=simas / ?f=benas links still work: they set the side. */
/* r9 #2: "No side" = threads no owner rule places (e.g. the shared bejusipe@ inbox with no lead record), so the three sides add up to Both. */
const IB_F = [["all", "All conversations"], ["waiting", "They wrote last"], ["ok", "Needs your OK"]], IB_S = [["", "Both sides"], ["simas", "Simas"], ["benas", "Benas"], ["none", "No side"]];
/* r8: no card owner = the inbox's owner. Same map as crm.js ownerOfInbox (team/editor/studio = Simas, hello/official/info = Benas), plus the old prefix tests.
   r9 #2: between the two, the founder on the lead's pipeline record (po), the same owner Clients uses. */
const ibSide = (c, inbox, po) => { if (c && /^(simas|benas)$/i.test(c.owner || "")) return c.owner.toLowerCase();
  if (/^(simas|benas)$/i.test(po || "")) return po.toLowerCase();
  const ib = lc(inbox), lp = ib.split("@")[0];
  return /^(simas|simon|team|editor|studio)@/i.test(ib) || /^(simas|simon)/.test(lp) ? "simas" : /^(ben|benas|hello|official|info)@/i.test(ib) || /^(ben|benas)/.test(lp) ? "benas" : ""; };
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
  const pOwn = {}; (S.pipeline || []).forEach(k => { const e = lc(k.email); if (e && /^(Simas|Benas)$/.test(k.owner || "") && !pOwn[e]) pOwn[e] = k.owner; });
  /* r9 #10: threads carry no auto-reply flag, so "They wrote last" uses Home's own rule (crm.js autoText via BEJU_CRM_REPLIES.auto) on the
     last message's subject, then its snippet (each on its own, so a pitch quoted in the snippet cannot hide an auto-reply subject). Out-of-office and "thanks for contacting us" drop out; All conversations still lists them. */
  const R = window.BEJU_CRM_REPLIES, isAuto = m => !!(R && typeof R.auto === "function" && (R.auto(m.subject || "") || R.auto(m.snippet || "")));
  const conv = new Map();
  (th.data || []).forEach(m => { const k = lc(m.lead_email); if (!k) return; let c = conv.get(k);
    if (!c) { c = { email: k, last: m, n: 0, inbox: m.inbox }; conv.set(k, c); } c.n++; });
  const list = [...conv.values()].map(c => { const card = byEm[c.email];
    return { ...c, name: (card && card.title) || c.email, side: ibSide(card, c.inbox, pOwn[c.email]), waiting: c.last.direction === "in" && !isAuto(c.last), auto: c.last.direction === "in" && isAuto(c.last), ok: okBy[c.email] || null, stage: card ? card.stage : "" }; });
  return { list, at: new Date().toISOString() };
}
function viewInbox(d) {
  const P = new URLSearchParams(location.search), f0 = P.get("f"), sel = lc(P.get("t") || "");
  const f = IB_F.some(([k]) => k === f0) ? f0 : "all", sd = /^(simas|benas|none)$/.test(P.get("side") || "") ? P.get("side") : /^(simas|benas)$/.test(f0 || "") ? f0 : "";
  const pick = { all: () => true, waiting: c => c.waiting, ok: c => !!c.ok }, side = k => c => !k || (k === "none" ? !c.side : c.side === k);
  const L = d.list.filter(c => pick[f](c) && side(sd)(c)), nAuto = d.list.filter(c => c.auto && side(sd)(c)).length;
  const qx = (ff, ss) => [ff !== "all" ? "f=" + ff : "", ss ? "side=" + ss : ""].filter(Boolean).join("&");
  const li = (x, l, on, n) => `<li><a href="?p=inbox${x ? "&amp;" + esc(x) : ""}" data-hb-p="inbox"${x ? ` data-hb-x="${esc(x)}"` : ""}${on ? ' aria-current="page"' : ""}><span>${esc(l)}</span><i class="ssub-n">${nf.format(n)}</i></a></li>`;
  const fl = IB_F.map(([k, l]) => li(qx(k, sd), l, k === f, d.list.filter(c => pick[k](c) && side(sd)(c)).length)).join("")
    + `</ul><b class="ssub-h">Side</b><ul>` + IB_S.map(([k, l]) => li(qx(f, k), l, k === sd, d.list.filter(c => pick[f](c) && side(k)(c)).length)).join("");
  const row = c => `<li><a class="ib-row r4-ibr${c.email === sel ? " on" : ""}${c.waiting ? " in" : ""}" href="?p=inbox&amp;t=${esc(encodeURIComponent(c.email))}" data-ib="${esc(c.email)}">
      <span class="ds-avatar" data-c="${pgHash(c.email)}">${esc((c.name.replace(/[^A-Za-z]/g, "")[0] || "?").toUpperCase())}</span>
      <span class="ib-rb"><span class="ib-r1"><b>${esc(cut(c.name, 34))}</b>${c.side ? `<i class="r4-side" data-s="${c.side === "simas" ? "Simas" : "Benas"}" title="${c.side === "simas" ? "Simas" : "Benas"}">${c.side === "simas" ? "S" : "B"}</i>` : ""}<time>${esc(age(ms(c.last.at)))}</time></span>
      <span class="ib-sub">${esc(cut(c.last.subject || "(no subject)", 60))}</span>
      <span class="ib-tags">${c.waiting ? `<span class="ds-pill" data-tone="info">${pgI("mail")}They wrote</span>` : ""}${c.ok ? `<span class="ds-pill" data-tone="watch">${pgI("flag")}${c.ok.draft ? "Draft ready" : "Needs OK"}</span>` : ""}</span></span></a></li>`;
  return `<div class="ib">
    <nav class="ssub ib-f" aria-label="Inbox filters"><div class="ssub-c"><b class="ssub-h">Inbox</b><ul>${fl}</ul></div></nav>
    <section class="ib-list" aria-label="Conversations"><label class="ds-field r4-find">${pgI("search")}<input id="ib-q" type="search" placeholder="Find a name, email or subject" aria-label="Find a conversation"></label>
      <ul id="ib-ul">${L.length ? L.slice(0, 400).map(row).join("") : `<li class="rl-empty">Nothing here.</li>`}</ul>
      <p class="rl-foot">${nf.format(L.length)} conversations${L.length > 400 ? ", newest 400 shown" : ""}${f === "waiting" && nAuto ? `, ${nf.format(nAuto)} auto-replies left out (out of office, "thanks for contacting us")` : ""}. From the threads table, read ${esc(age(ms(d.at)))}.</p></section>
    <section class="ib-conv" id="ib-conv" aria-live="polite">${sel ? `<p class="rl-empty">Reading…</p>` : `<div class="ds-empty"><i class="ds-ico lg" data-tone="info">${pgI("mail")}</i><b>Pick a conversation</b></div>`}</section>
  </div>`;
}
const IB_MAX = 200;
/* r6: on a phone the reader sits under the list (one column) and does not scroll on its own: bring it into view, newest message first */
const ibStacked = () => { const l = document.querySelector(".ib .ib-list"), b = document.getElementById("ib-conv"); return !!(l && b) && b.getBoundingClientRect().top >= l.getBoundingClientRect().bottom - 1; };
const ibShow = () => { if (ibStacked()) document.getElementById("ib-conv")?.scrollIntoView({ block: "start" }); };
let IB_SHOWN = "";   // the ?t= already scrolled to: a background repaint of the same thread never moves the page
async function ibOpen(A, email, d, go) {
  const box = document.getElementById("ib-conv"); if (!box || !email) return;
  box.innerHTML = `<p class="rl-empty">Reading…</p>`; const tok = box.dataset.ib = String(+(box.dataset.ib || 0) + 1);
  /* Astra H6: the NEWEST 200 messages (descending, then shown oldest first), not the oldest 60. M1: a slower earlier click never paints over a newer one. */
  const r = await A.sb().from("threads").select("msg_id,at,direction,subject,snippet,body,inbox").eq("lead_email", email).order("at", { ascending: false }).order("msg_id", { ascending: false }).limit(IB_MAX);
  if (document.getElementById("ib-conv") !== box || box.dataset.ib !== tok) return;
  if (r.error) { box.innerHTML = `<p class="rl-empty">Couldn't read this conversation.</p>`; return; }
  const c = d && d.list.find(x => x.email === email), M = (r.data || []).slice().reverse(), phone = ibStacked(), shown = phone ? M.slice().reverse() : M;
  box.innerHTML = `<header class="ib-ch"><div><h2>${esc(cut((M[M.length - 1] || {}).subject || "(no subject)", 90))}</h2><small>${esc(c ? c.name : email)} · ${esc(email)}${c && c.inbox ? ` · via ${esc(c.inbox)}` : ""}</small></div>
      <div class="rl-acts">${c && c.ok && c.ok.aid ? go("approvals", "Open in Needs your OK", "id=" + c.ok.aid, "rl-pill") : ""}<a class="rl-link" href="?p=job&amp;id=${esc(encodeURIComponent("lead:" + email))}" data-hb-p="job" data-hb-x="id=${esc(encodeURIComponent("lead:" + email))}">Open job</a></div></header>
    ${phone && M.length > 1 ? `<p class="rl-foot">Newest message first.</p>` : ""}<ol class="ib-msgs">${shown.map(m => `<li class="ib-m ${m.direction === "out" ? "out" : "in"}"><div class="ib-mh"><b>${m.direction === "out" ? esc("Us · " + (m.inbox || "")) : esc(c ? c.name : email)}</b><time>${esc(dmy(m.at))} ${esc(hm(ms(m.at)))}</time></div><p>${esc(mailText(m))}</p></li>`).join("") || `<li class="rl-empty">No messages.</li>`}</ol>`;
  if (M.length >= IB_MAX) box.insertAdjacentHTML("afterbegin", `<p class="rl-foot">Newest ${IB_MAX} messages shown; older ones are in the mailbox.</p>`);
  if (!phone) box.scrollTop = box.scrollHeight; else if (go) ibShow();
}
function wireInbox(A) {
  const root = document.querySelector(".ib"); if (!root) return;
  const d = CACHE_IB; const sel = new URLSearchParams(location.search).get("t"); if (sel) { ibOpen(A, lc(sel), d, IB_SHOWN !== lc(sel)); IB_SHOWN = lc(sel); }
  root.addEventListener("click", ev => { const a = ev.target.closest("a[data-ib]"); if (!a || ev.metaKey || ev.ctrlKey) return; ev.preventDefault(); ev.stopPropagation();
    root.querySelectorAll(".ib-row.on").forEach(x => x.classList.remove("on")); a.classList.add("on");
    const u = new URL(location.href); u.searchParams.set("t", a.dataset.ib); history.replaceState(history.state, "", u); IB_SHOWN = a.dataset.ib; ibOpen(A, a.dataset.ib, d, true); ibShow(); });
  const q = document.getElementById("ib-q");
  q && q.addEventListener("input", () => { const v = lc(q.value.trim()); root.querySelectorAll("#ib-ul > li").forEach(li => { li.hidden = !!v && !lc(li.textContent).includes(v) && !lc(li.querySelector("[data-ib]")?.dataset.ib || "").includes(v); }); });
}
let CACHE_IB = null;
P.inbox = page("Inbox", ["Inbox", "Lead emails, newest first. Read-only."], async A => (CACHE_IB = await loadInbox(A)), viewInbox, wireInbox);

/* ================= Claude tabs per founder + the scraper (12-19 SIMAS: "see Simas's and Benas's Claudes, what each tab is doing;
   the scraper is very important, track its progress"). public.ai_jobs: each tab reports itself with
   scripts/ai_jobs_sync.py set <id> <lane> <status> "title" ["last line"] [--side benas]. No row = "not reporting", never a guess. ================= */
const AJ_OK = l => l && !/\/Users\/|transcript:|\.jsonl|https?:\/\//i.test(l);
/* 12-19 wave 2 (AI ops): small per-day bar chart. SVG attributes only (CSP: no style attributes); colours in w2.css (.w2-b0/1/2).
   rows = [{ day: "YYYY-MM-DD", parts: [n, n, …] }], names = one label per part. Stacked bars, the tallest day = full height. */
function dayBars(rows, names, aria, cls = "") {
  const tot = r => r.parts.reduce((a, b) => a + b, 0), max = Math.max(1, ...rows.map(tot)), W = 100 / rows.length, sum = names.map((_, k) => rows.reduce((a, r) => a + r.parts[k], 0));
  const bars = rows.map((r, i) => { let y = 60; return `<g><title>${esc(dmy(r.day + "T12:00:00Z"))}: ${names.map((n, k) => `${n} ${nf.format(r.parts[k])}`).join(", ")}</title><rect class="w2-bh" x="${(i * W).toFixed(2)}" y="0" width="${W.toFixed(2)}" height="60"></rect>${r.parts.map((v, k) => { if (!v) return ""; const h = Math.max(1.5, 58 * v / max); y -= h; return `<rect class="w2-b${k}" x="${(i * W + W * .2).toFixed(2)}" y="${y.toFixed(2)}" width="${(W * .6).toFixed(2)}" height="${h.toFixed(2)}" rx="1"></rect>`; }).join("")}</g>`; }).join("");
  return `<figure class="w2-ch${cls ? " " + cls : ""}"><div class="w2-chl">${names.map((n, k) => `<span class="w2-lg"><i class="w2-k${k}"></i>${esc(n)} <b>${nf.format(sum[k])}</b></span>`).join("")}<span class="w2-max">top day ${nf.format(max)}</span></div>
    <svg class="w2-svg" viewBox="0 0 100 60" preserveAspectRatio="none" role="img" aria-label="${esc(aria)}">${bars}</svg>
    <div class="w2-dx"><span>${esc(dmy(rows[0].day + "T12:00:00Z"))}</span><span>today</span></div></figure>`;
}
async function loadClaudes(A) {
  const sb = A.sb(), since = new Date(Date.now() - 7 * DAY).toISOString();
  const [j, st, pc, pd] = await Promise.all([
    sb.from("ai_jobs").select("id,side,lane,title,status,started_at,updated_at,last_line").or(`status.in.(queued,running),updated_at.gte.${since}`).order("updated_at", { ascending: false }).limit(500),
    sb.from("sync_status").select("name,ran_at,ok,detail").in("name", ["new_lead_target", "lead_adds"]).then(r => r, () => ({ data: [] })),
    sb.rpc("crm_push_counts").then(r => r.error ? null : r.data, () => null),
    sb.rpc("crm_push_daily", { p_days: 14 }).then(r => r.error ? null : r.data, () => null)]);   // 12-19 wave 2: pushed per day, 14 days
  return { jobs: must(j), sync: st.data || [], push: pc, daily: Array.isArray(pd) ? pd : null, at: new Date().toISOString() };
}
function viewClaudes(d) {
  const s = new URLSearchParams(location.search).get("s") || "simas", now = Date.now();
  const stOf = j => j.status === "running" ? ((now - ms(j.updated_at)) / 36e5 <= 2 ? ["Working", "g"] : ["Quiet " + ago(j.updated_at).replace(" ago", ""), ""]) : j.status === "failed" ? ["Failed", "r"] : j.status === "queued" ? ["Queued", ""] : ["Done", ""];
  const row = j => { const st = stOf(j); return `<li class="rl-row"><span class="rl-rb"><b>${esc(cut(j.title || j.id, 90))} <i class="rl-st ${st[1]}">${esc(st[0])}</i></b>${AJ_OK(j.last_line) ? `<small>${esc(cut(j.last_line, 180))}</small>` : ""}</span><span class="rl-when">${esc(ago(j.updated_at))}</span></li>`; };
  const ord = { running: 0, queued: 1, failed: 2, done: 3 };
  const days = n => Array.from({ length: n }, (_, i) => addD(vDate(now), i - n + 1));   // Vilnius days, oldest first
  const rowsFold = L => { const top = L.filter(j => j.status !== "done"), dn = L.filter(j => j.status === "done");   // 12-19 wave 2: done jobs fold away
    return `${top.length ? `<ul class="rl-rows">${top.slice(0, 15).map(row).join("")}</ul>` : ""}${dn.length ? `<details class="w2-fold"><summary>${nf.format(dn.length)} done</summary><ul class="rl-rows">${dn.slice(0, 25).map(row).join("")}</ul></details>` : ""}`; };
  if (s === "scraper") {
    const J = d.jobs.filter(j => j.lane === "scraper"), live = J.find(j => j.status === "running"), last = J[0];
    const tgt = d.sync.find(x => x.name === "new_lead_target"), P = d.push;
    const D = d.daily && d.daily.length ? d.daily : null, pushed = D ? D.reduce((a, r) => a + (+r.simas || 0) + (+r.benas || 0) + (+r.other || 0), 0) : 0;
    const chart = !D ? empty("Push ledger not read.") : !pushed ? empty("No lead pushed in 14 days.")
      : dayBars(D.map(r => ({ day: String(r.day).slice(0, 10), parts: [+r.simas || 0, +r.benas || 0, +r.other || 0] })), ["Simas", "Benas", "Not attributed"], "Leads pushed into campaigns per day, last 14 days");
    const tN = tgt && /^\d+/.test(String(tgt.detail || "")) ? +String(tgt.detail).match(/^\d+/)[0] : null;
    return `<div class="ds-page r4-pg">
      <div class="ds-hrow" data-stagger>
        ${pgHl({ icon: "bolt", tone: live ? "ok" : "neutral", key: "scraper.state", m: false, label: "Scraper", text: `<span class="r4-hl-txt">${esc(live ? stOf(live)[0] : last ? "Idle" : "Not reporting")}</span>`, sub: live ? esc(cut(live.title || "", 50)) : last ? `last report ${esc(ago(last.updated_at))}` : "no run in 7 days" })}
        ${pgHl({ icon: "users", tone: "teal", key: "leads.today", label: "Pushed today", text: P ? nf.format(P.today.all) : "—", sub: P ? `${pgSide("Simas")} ${nf.format(P.today.simas || 0)} · ${pgSide("Benas")} ${nf.format(P.today.benas || 0)}` : "Push ledger not read" })}
        ${pgHl({ icon: "flag", tone: "watch", key: "scraper.target", m: false, label: "Target today", text: tN != null ? nf.format(tN) : "—", sub: tgt ? (tgt.ok === false ? `<span class="r4-bad">Target job failed</span>` : `set ${esc(ago(tgt.ran_at))}`) : "Target job has not run" })}
        ${pgHl({ icon: "chart", tone: "info", key: "scraper.14d", m: false, label: "Pushed, 14 days", text: D ? nf.format(pushed) : "—", sub: AJ_OK((live || last || {}).last_line) ? esc(cut((live || last).last_line, 48)) : "" })}
      </div>
      ${card("Leads pushed per day", chart, `<span class="w2-sub">last 14 days</span>`)}
      ${card("Scraper runs", J.length ? rowsFold(J) : empty("No scraper run reported in 7 days."), `<span class="w2-sub">last 7 days</span>`)}
    </div>`;
  }
  const J = d.jobs.filter(j => (j.side || "simas") === s && j.lane !== "scraper"), who = s === "benas" ? "Benas" : "Simas";
  const lanes = [...new Set(RUN_LANES[s].filter(l => l !== "scraper").concat(J.map(j => j.lane || "other")))];
  const run = J.filter(j => j.status === "running" && (now - ms(j.updated_at)) / 36e5 <= 2).length, fail = J.filter(j => j.status === "failed" && now - ms(j.updated_at) < DAY).length;
  const D7 = days(7).map(day => ({ day, parts: ["done", "failed"].map(st => J.filter(j => j.status === st && vDate(j.updated_at) === day).length) }));
  const nr = n => J.length ? nf.format(n) : "—";   // r7: no report from this side = unknown, never a 0
  const jobsChart = D7.some(r => r.parts[0] + r.parts[1]) ? card("Jobs per day", dayBars(D7, ["Done", "Failed"], `${who}'s Claude jobs per day, last 7 days: done and failed`, "w2-fail"), `<span class="w2-sub">last 7 days</span>`) : "";
  return `<div class="ds-page r4-pg">
    <div class="ds-hrow" data-stagger>
      ${pgHl({ icon: "bolt", tone: run ? "ok" : "neutral", key: "ai." + s + ".run", m: false, label: "Working now", text: nr(run), sub: `${pgSide(who)} ${esc(who)}'s tabs` })}
      ${pgHl({ icon: "alert", tone: fail ? "risk" : "neutral", key: "ai." + s + ".fail", m: false, label: "Failed, 24 h", text: nr(fail) })}
      ${pgHl({ icon: "check", tone: J.length ? "ok" : "neutral", key: "ai." + s + ".done", m: false, label: "Done, 7 days", text: nr(J.filter(j => j.status === "done").length) })}
      ${pgHl({ icon: "clock", tone: J.length ? "watch" : "neutral", key: "ai." + s + ".q", m: false, label: "Queued", text: nr(J.filter(j => j.status === "queued").length) })}
    </div>
    ${jobsChart}
    ${J.length ? lanes.map(l => { const L = J.filter(j => (j.lane || "other") === l).sort((a, b) => ord[a.status] - ord[b.status] || ms(b.updated_at) - ms(a.updated_at));
      return L.length ? card(esc(RUN_NAME[l] || l), rowsFold(L)) : ""; }).join("") + (lanes.some(l => !J.some(j => (j.lane || "other") === l)) ? `<p class="rl-foot">No report in 7 days from: ${esc(lanes.filter(l => !J.some(j => (j.lane || "other") === l)).map(l => RUN_NAME[l] || l).join(", "))}.</p>` : "")
      : card(`${who}'s tabs`, empty(`${who}'s tabs have not reported in 7 days.`))}
  </div>`;
}
P.claudes = page("Claude tabs", ["Claude tabs", "What each Claude tab is doing."], loadClaudes, viewClaudes);

/* ================= Brief forms (12-19 SIMAS: "the forms they fill after a positive reply"; r3: "one section, recent fills with phone
   numbers, open one to see the conversation with them") =================
   public.form_leads_v2: one row per brief form, with how far that lead got (form, sample, scope, paid, lost). Same layout as the Inbox:
   stage filters with counts on the left (?s= keeps working), the fills newest first, and the email threads with that person on the right. */
const FORM_ST = [["form", "Form only"], ["sample", "Sample"], ["scope", "Scope sent"], ["paid", "Paid"], ["lost", "Lost"]];
async function loadForms(A) { return { rows: await A.all("form_leads_v2", "email,lead_email,submitted_at,name,phone,has_phone,channel,post_freq,needs,sells,owner,stage,value_usd,verdict,paid_usd,scope_url,emails"), at: new Date().toISOString() }; }
const fmKey = r => lc(r.lead_email || r.email);
const fmPhone = r => r.has_phone && String(r.phone || "").trim() ? String(r.phone).trim() : "";
function viewForms(d) {
  const Q = new URLSearchParams(location.search), lbl = Object.fromEntries(FORM_ST), s = lbl[Q.get("s")] ? Q.get("s") : "", sel = lc(Q.get("t") || "");
  const all = d.rows.slice().sort((a, b) => ms(b.submitted_at) - ms(a.submitted_at)), L = all.filter(r => !s || r.stage === s);
  const fl = [["", "All forms"], ...FORM_ST].map(([k, l]) => `<li><a href="?p=forms${k ? "&amp;s=" + k : ""}" data-hb-p="forms"${k ? ` data-hb-x="s=${k}"` : ""}${k === s ? ' aria-current="page"' : ""}><span>${esc(l)}</span><i class="ssub-n">${nf.format(k ? all.filter(r => r.stage === k).length : all.length)}</i></a></li>`).join("");
  const FT = { form: "neutral", sample: "orange", scope: "watch", paid: "ok", lost: "risk" };
  const row = r => { const k = fmKey(r), ph = fmPhone(r); return `<li><a class="ib-row r4-ibr${k === sel ? " on" : ""}" href="?p=forms${s ? "&amp;s=" + s : ""}&amp;t=${esc(encodeURIComponent(k))}" data-fm="${esc(k)}">
      <span class="ds-avatar" data-c="${pgHash(k)}">${esc((String(r.name || k).replace(/[^A-Za-z]/g, "")[0] || "?").toUpperCase())}</span>
      <span class="ib-rb"><span class="ib-r1"><b>${esc(cut(r.name || k, 34))}</b>${/^(simas|benas)$/i.test(r.owner || "") ? `<i class="r4-side" data-s="${/simas/i.test(r.owner) ? "Simas" : "Benas"}" title="${esc(r.owner)}">${/simas/i.test(r.owner) ? "S" : "B"}</i>` : ""}<time>${esc(dmy(r.submitted_at))}</time></span>
      <span class="ib-sub">${ph ? `${pgI("phone")} ${esc(ph)}` : esc(k)}</span>
      <span class="ib-tags"><span class="ds-pill" data-tone="${FT[r.stage] || "neutral"}">${esc(lbl[r.stage] || r.stage || "—")}</span></span></span></a></li>`; };
  return `<div class="ib fm">
    <nav class="ssub ib-f" aria-label="Brief form filters"><div class="ssub-c"><b class="ssub-h">Brief forms</b><ul>${fl}</ul></div></nav>
    <section class="ib-list" aria-label="Brief forms"><label class="ds-field r4-find">${pgI("search")}<input id="fm-q" type="search" placeholder="Find a name, email or phone" aria-label="Find a brief form"></label>
      <ul id="fm-ul">${L.length ? L.map(row).join("") : `<li class="rl-empty">No forms here.</li>`}</ul>
      <p class="rl-foot">${nf.format(L.length)} form${L.length === 1 ? "" : "s"}, newest first. From public.form_leads_v2, read ${esc(age(ms(d.at)))} ago.</p></section>
    <section class="ib-conv" id="fm-conv" aria-live="polite">${sel ? `<p class="rl-empty">Reading…</p>` : `<div class="ds-empty"><i class="ds-ico lg" data-tone="teal">${pgI("edit")}</i><b>Pick a form</b></div>`}</section>
  </div>`;
}
async function fmOpen(A, key, d) {
  const box = document.getElementById("fm-conv"), r = d && d.rows.filter(x => fmKey(x) === key).sort((a, b) => ms(b.submitted_at) - ms(a.submitted_at))[0];
  if (!box || !r) { if (box) box.innerHTML = `<p class="rl-empty">This form is not in the list.</p>`; return; }
  const lbl = Object.fromEntries(FORM_ST), ph = fmPhone(r), ems = [...new Set([key, lc(r.email), ...(r.emails || []).map(lc)].filter(Boolean))];
  const kv = (t, v) => v ? `<div><dt>${esc(t)}</dt><dd>${v}</dd></div>` : "";
  const head = `<header class="ib-ch"><div><h2>${esc(r.name || key)}</h2><small>Brief form · ${esc(dmy(r.submitted_at))} ${esc(hm(ms(r.submitted_at)))} · ${esc(lbl[r.stage] || r.stage || "—")}</small></div>
      <div class="rl-acts"><a class="rl-link" href="?p=job&amp;id=${esc(encodeURIComponent("lead:" + key))}" data-hb-p="job" data-hb-x="id=${esc(encodeURIComponent("lead:" + key))}">Open job</a></div></header>
    <dl class="rl-dl fm-dl">${kv("Email", esc(ems.join(", ")))}${kv("Phone", ph ? esc(ph) : "—")}${kv("Channel", r.channel ? (safe(r.channel) ? `<a href="${esc(safe(r.channel))}" target="_blank" rel="noopener noreferrer">${esc(cut(r.channel, 60))}</a>` : esc(cut(r.channel, 60))) : "")}${kv("Posts", esc(r.post_freq || ""))}${kv("Sells", esc(cut(r.sells || "", 200)))}${kv("Owner", esc(r.owner || ""))}${kv("Value", r.paid_usd ? usd(r.paid_usd) + " paid" : r.value_usd ? usd(r.value_usd) + " a month (est.)" : "")}${r.scope_url && safe(r.scope_url) ? kv("Scope", `<a href="${esc(safe(r.scope_url))}" target="_blank" rel="noopener noreferrer">open the scope</a>`) : ""}<div class="wide"><dt>What they asked</dt><dd>${esc(r.needs || "—")}</dd></div></dl>`;
  box.innerHTML = head + `<p class="rl-empty">Reading the emails…</p>`;
  const t = await A.sb().from("threads").select("at,direction,subject,snippet,body,inbox,lead_email").in("lead_email", ems).order("at", { ascending: true }).limit(80);
  if (document.getElementById("fm-conv") !== box || box.dataset.k !== key) return;
  const M = t.error ? null : t.data || [];
  box.innerHTML = head + (M == null ? `<p class="rl-empty">Couldn't read the emails.</p>` : `<h3 class="fm-h">Emails with them <small>${nf.format(M.length)}</small></h3><ol class="ib-msgs">${M.map(m => `<li class="ib-m ${m.direction === "out" ? "out" : "in"}"><div class="ib-mh"><b>${m.direction === "out" ? esc("Us · " + (m.inbox || "")) : esc(r.name || key)}</b><time>${esc(dmy(m.at))} ${esc(hm(ms(m.at)))}</time></div>${m.subject ? `<b class="fm-sj">${esc(cut(m.subject, 120))}</b>` : ""}<p>${esc(mailText(m))}</p></li>`).join("") || `<li class="rl-empty">No emails with this person in the threads table.</li>`}</ol>`);
}
function wireForms(A) {
  const root = document.querySelector(".ib.fm"), d = CACHE_FM; if (!root) return;
  const open = k => { const box = document.getElementById("fm-conv"); if (box) box.dataset.k = k; fmOpen(A, k, d).catch(() => { if (box) box.innerHTML = `<p class="rl-empty">Couldn't read this form.</p>`; }); };
  const sel = new URLSearchParams(location.search).get("t"); if (sel) open(lc(sel));
  root.addEventListener("click", ev => { const a = ev.target.closest("a[data-fm]"); if (!a || ev.metaKey || ev.ctrlKey) return; ev.preventDefault(); ev.stopPropagation();
    root.querySelectorAll(".ib-row.on").forEach(x => x.classList.remove("on")); a.classList.add("on");
    const u = new URL(location.href); u.searchParams.set("t", a.dataset.fm); history.replaceState(history.state, "", u); open(a.dataset.fm);
    if (matchMedia("(max-width:760px)").matches) document.getElementById("fm-conv")?.scrollIntoView({ block: "start" }); });
  const q = document.getElementById("fm-q");
  q && q.addEventListener("input", () => { const v = lc(q.value.trim()); root.querySelectorAll("#fm-ul > li").forEach(li => { li.hidden = !!v && !lc(li.textContent).includes(v); }); });
}
let CACHE_FM = null;
P.forms = page("Brief forms", ["Brief <em class=\"sf\">forms</em>", "Who filled in the brief, newest first."], async A => (CACHE_FM = await loadForms(A)), viewForms, wireForms);

/* 12-20 SIMAS (bento Today): Done / Remove on a task, promise or promised item. One row update, then the row leaves. */
document.addEventListener("click", async ev => { const b = ev.target.closest("[data-tdact]"); if (!b) return; ev.preventDefault();
  const A = window.BEJU_CRM_API, li = b.closest("li"), k = b.dataset.k, id = +b.dataset.id, ok = b.dataset.tdact === "done", at = new Date().toISOString();
  const who = (ME && ME.who) || "Founder";
  const W = { task: ["call_tasks", { done_at: at, done_by: ok ? who : who + " (removed)" }], promise: ["promises", { status: ok ? "kept" : "void", closed_at: at }],
    scope: ["scope_items", ok ? { status: "live", done_at: at } : { status: "dropped" }] }[k];
  if (!A || !W || !id || !li) return;
  li.classList.add("bt-going"); li.querySelectorAll("button").forEach(x => { x.disabled = true; });
  try { const r = await A.sb().from(W[0]).update(W[1]).eq("id", id).select("id"); if (r.error) throw r.error; if (!(r.data || []).length) throw new Error("this login may not edit it");
    if (SNAP) { if (k === "task") SNAP.callTasks = (SNAP.callTasks || []).filter(x => x.id !== id);
      const L = k === "promise" ? SNAP.promises : k === "scope" ? SNAP.scopeItems : null; (L || []).forEach(x => { if (x.id === id) Object.assign(x, W[1]); }); }
    const tile = li.closest(".bt-tile"); li.remove();
    if (tile) { const n = tile.querySelector("[data-bt-n]"); if (n) n.textContent = nf.format(tile.querySelectorAll(".ds-list > li").length); }
  } catch (e) { li.classList.remove("bt-going"); li.querySelectorAll("button").forEach(x => { x.disabled = false; });
    li.insertAdjacentHTML("beforeend", `<small class="bt-err">Not saved: ${esc(cut(e.message || String(e), 80))}</small>`); }
});
/* 12-20: Today "Both / Mine" chip (action queue owner filter, kept in this browser) */
document.addEventListener("click", ev => { const b = ev.target.closest("[data-tdmine]"); if (!b) return;
  localStorage.setItem("beju-td-mine", b.dataset.tdmine); window.BEJU_CRM_PAGE && window.BEJU_CRM_PAGE("overview", {}); });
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
