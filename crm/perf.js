/* BEJÚ founder CRM: Client performance (?p=perf), v4. SIMAS 11-23: "very hard to read … go all out so it's easy for us to see, great
   visuals, easy tracking, everything understandable". A VISUAL tracker: numbers, rings, sparklines, thumbnails; almost no sentences.
   1. Overview (top): Shorts made vs plan · posted by clients · views on our Shorts · best Short · one sync line (the data refreshes every hour, SIMAS 12-19).
   2. Client list (left, scrolls; a sideways scroller on phones): initials, "18 / 60 made · 4 posted", a thin bar, one attention dot.
   3. Client: 4 stat tiles, then tabs Our videos | Channel | Report.
      Our videos = ONLY Shorts we delivered that are posted + linked (cards, by views); the rest is one collapsed strip of pills.
                   Open link checks ("is this post ours?") are resolved in the backend, not here: only a count in the sync tooltip.
      Channel    = followers + total views lines, share donut (30 d), their top posts. Under 3 days of history: a "building" state.
      Report     = the v3 weekly report (../report/render.js, Edit / Hold / Send / Past reports): same rpc report_send + drafts approve flow.
   Data (founders read): v_perf_clients, v_perf_plan (docs/perf_1123/v4_views.sql), v_perf_our_videos, v_perf_share, v_perf_channel,
   perf_health, client_accounts, client_post_stats, client_posts, link_suggestions (count only), report_clients, client_reports,
   v_perf_reads (11-25: per client + platform, posts tracked, last read, source; docs/perf_1125/sources_1125.sql),
   v_perf_post_deltas + v_perf_client_deltas (the small ▲ +N change numbers; a NULL or a missing view shows nothing, never a 0).
   Rules: a stale platform (sync failed or > 26 h old) is never added into a total; every number has an "as of" tooltip; never
   "our Shorts brought N subscribers". CSP: no inline styles (CSSOM only), inline SVG charts, no libraries. */
(() => {
"use strict";
let A = null, D = null, SEL = null, TAB = "videos", CHP = null, HERO_DONE = false, WAIT_OPEN = false;
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
let RAIL = store.get("beju-crm-perf-rail") === "1";   // the client list as a slim rail (avatars only); remembered on this device
let VIEW = null, EDIT = false, MAIL = null, PAST = false, ADJ = false;   // ADJ = an unsent "For Claude" note is being typed   // report tab state
const CH = {};   // channel tab cache: client key -> { series, top } | "load" | "err"
const R = () => window.BEJU_REPORT, X = () => window.BEJU_CRM_SAMPLES || {};
const TZ = (window.BEJU_CRM || {}).timezone || "Europe/Vilnius";
const PL = { youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok" }, PORD = ["youtube", "instagram", "tiktok"], PIC = { youtube: "yt", instagram: "ig", tiktok: "tt" };
const plN = p => PL[p] || p || "";
const STALE_H = 26, SYNC_EVERY_H = 1, MIN_DAYS = 3, GOAL_DAYS = 7;
const nf = new Intl.NumberFormat("en-US");
const int = v => v == null || !isFinite(+v) ? "–" : nf.format(Math.round(+v));
const xtra = c => c.hasPlan && c.planMade > c.planTotal ? ` (+${int(c.planMade - c.planTotal)} extra)` : "";   // SIMAS 12-20: building past the plan shows as +extra, a founder decides per batch
const kf = v => { if (v == null || !isFinite(+v)) return "–"; const a = Math.abs(+v); return a >= 1e6 ? (a / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : a >= 1e4 ? Math.round(a / 1e3) + "k" : a >= 1e3 ? (a / 1e3).toFixed(1).replace(/\.0$/, "") + "k" : String(Math.round(a)); };
const fAt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const at = t => t ? fAt.format(new Date(t)) : "never";
const hrs = t => t ? (Date.now() - new Date(t)) / 36e5 : Infinity;
const daysAgo = s => s ? (Date.now() - new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + "T23:59:59Z" : s)) / 864e5 : Infinity;
const dur = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} d`;
const motion = () => !matchMedia("(prefers-reduced-motion: reduce)").matches && document.documentElement.dataset.motion !== "calm";
const health = p => (D.health || []).find(h => h.platform === p) || null;
const stale = p => { const h = health(p); return !h || !h.ok || hrs(h.last_ok_at) > STALE_H; };
const staleTip = p => { const h = health(p); return `${plN(p)}: old data${h && h.last_day ? `, last read ${A.dLabel(h.last_day)}` : ""}. Not in any total.`; };
const missing = e => e && (e.code === "PGRST202" || e.code === "42883" || e.code === "42P01" || e.code === "PGRST205" || /could not find|does not exist/i.test(e.message || ""));
const refused = e => e && (e.code === "42501" || /row-level security|permission denied/i.test(e.message || ""));
const ytOk = id => /^[\w-]{6,20}$/.test(id || "");
const safeUrl = u => { try { const x = new URL(String(u || "")); return x.protocol === "https:" ? x.href : ""; } catch (e) { return ""; } };
const shortNo = l => { const m = /short\s*(\d+)/i.exec(l || ""); return m ? +m[1] : 1e9; };
const planName = s => { const m = /^short_(\d+)$/i.exec(s || ""); return m ? `${m[1]} Shorts pack` : /^pack$/i.test(s || "") ? "Pack" : s || ""; };
/* 11-25 (SIMAS: track Instagram + TikTok too, every number exact): each number says where it was read (source) and when (read_at).
   A number we can't read is "—" with the reason, never a 0. Counts are exact; only followers that the platform itself rounds keep its
   rounding (YouTube from 1,000, Instagram's public page from 10,000), shown the platform's way ("21.5K") and gains on them get "≈". */
const SRC = { api: { youtube: "YouTube API", instagram: "Instagram API" }, public: { tiktok: "TikTok public page", instagram: "Instagram public page", youtube: "YouTube public page" } };
const srcN = (p, s) => (SRC[s] || {})[p] || (s === "manual" ? "Imported file" : "Source unknown");
const ago = t => t ? `${dur(hrs(t))} ago` : "never";
const na = why => `<span class="pf-na" role="img" title="${A.esc(why)}" aria-label="${A.esc("No number: " + why)}">—</span>`;
const why = (p, k) => k === "views" ? (p.platform === "instagram" ? "Instagram gives views for Reels only" : "Not read yet")
  : k === "likes" ? (p.platform === "youtube" ? "The channel hides likes on this video" : `${plN(p.platform)} didn't give likes for this post`)
  : "Comments are turned off on this post";
const num = (p, k) => p[k] == null ? na(why(p, k)) : A.esc(int(p[k]));
const rounded = a => !!a && a.followers != null && (a.followers_rounded != null ? !!a.followers_rounded : a.platform === "youtube" && +a.followers >= 1000);
const sig3 = v => { const a = Math.abs(+v), [d, s] = a >= 1e6 ? [1e6, "M"] : [1e3, "K"], x = a / d; return (x >= 100 ? Math.round(x) : x >= 10 ? +x.toFixed(1) : +x.toFixed(2)) + s; };
const folTxt = (a, v) => (v = v === undefined ? a && a.followers : v) == null ? "—" : rounded(a) ? sig3(v) : int(v);
const folTip = a => !a ? "" : `${srcN(a.platform, a.source)}, read ${at(a.updated_at)}.${rounded(a) ? ` ${plN(a.platform)} shows this number rounded; the exact count is not public.` : " Exact count."}`;
const empty = (icon, title, sub) => `<div class="pf-empty"><span class="pf-empty-i">${A.ic(icon)}</span><b>${A.esc(title)}</b>${sub ? `<span>${A.esc(sub)}</span>` : ""}</div>`;

/* ---------------- load ---------------- */
/* r4 fix (Simas 12-19 "Performance is empty on live"): RLS returns NO rows (not an error) when the token is not a 2-step founder one,
   e.g. an access token that expired while the tab slept. Refresh the session once and read again; if it is still empty, say exactly why. */
async function load(api, again) {
  try { return await load1(api); } catch (e) {
    if (again || !e || !e.emptyRead) throw e;
    const sb = api.sb(); let ses = null;
    try { ses = (await sb.auth.getSession()).data.session; } catch (x) {}
    if (!ses) throw new Error("You are signed out. Reload the page and sign in again.");
    try { await sb.auth.refreshSession(); } catch (x) {}
    try { return await load1(api); } catch (e2) {
      if (!e2 || !e2.emptyRead || e2.readErr) throw e2;   // a read error keeps its own message (table + code)
      let aal = null; try { aal = JSON.parse(atob(String((await sb.auth.getSession()).data.session.access_token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal; } catch (x) {}
      throw new Error(aal !== "aal2" ? "This sign-in has no 2-step code, so the database shows nothing. Sign out, sign in again with your 2-step code, then press Try again."
        : "The database sent back no performance rows for this account. Press Try again; if it stays empty, the perf sync has not run (check Integrations).");
    }
  }
}
/* 12-22: the Shorts a draft report names as ours without proof (report_send refuses them too; this only says it before the click). */
let UNP = {};
async function readUnproven() { UNP = {}; try { const { data } = await A.sb().rpc("reports_unproven"); (data || []).forEach(r => { if (r.missing) UNP[r.id] = r.missing; }); } catch (e) {} }
async function load1(api) {
  A = api;
  const ERRS = {};   // r4: each read's own error, shown when the main list can't be read (never a guess)
  const q = (t, mod, cols) => api.all(t, cols || "*", mod).catch(e => { ERRS[t] = String((e && (e.code || e.message)) || "read failed"); return null; });   // null = can't be read → that block shows a calm empty state
  const [cl, plan, vids, hl, acc, share, sug, rc, cr, pd, cd, reads, items, ords, cls, gp, no] = await Promise.all([q("v_perf_clients"), q("v_perf_plan"), q("v_perf_our_videos"), q("perf_health"),
    q("client_accounts", null, "email,platform,handle,url,followers,posts_count,updated_at,source,followers_rounded"), q("v_perf_share"),
    q("link_suggestions", x => x.eq("status", "open"), "id,client_email,delivery_id"), q("report_clients", x => x.eq("active", true)),
    q("client_reports", x => x.neq("status", "internal").order("week", { ascending: false })), q("v_perf_post_deltas"), q("v_perf_client_deltas"), q("v_perf_reads"),
    q("client_items", null, "id,client_id,client_name,batch_key,title,status,kind,sent_at,approved_at,status_at"), q("order_progress", x => x.eq("status", "open").order("opened_at"), "id,client_id,kind,status,bought,folder,opened_at,period_end,delivered,made"), q("clients", null, "id,emails"), q("ghl_published", null, "platform,post_id,client_email,parent_id,client_item_id,file_name,title,url,published_at"), q("our_posts", x => x.eq("unlinked", true).eq("linked_by", "founder"), "platform,post_id")]);
  await readUnproven();
  if (!cl) throw Object.assign(new Error(`The performance data can't be read (v_perf_clients: ${ERRS.v_perf_clients || "unknown error"}). Press Try again.`), { emptyRead: true, readErr: true });   // r4: an expired token also lands here: load() refreshes it and reads once more
  /* 12-19: every read came back empty with no error = the database does not see a founder (wrong account, or signed in without the
     2-step code: is_admin() needs it). Say so; never show a calm page of zeros. */
  if (!cl.length && ![vids, hl, acc, rc].some(r => r && r.length)) throw Object.assign(new Error("No performance data came back. Sign out, sign in again with your 2-step code, then retry."), { emptyRead: true });
  const get = (t, cols, k, ids, mod) => ids.length ? (mod || (x => x))(api.sb().from(t).select(cols).in(k, ids)).then(r => r.data || [], () => []) : [];
  /* 12-21 SIMAS ("way more than 22 on Judy's IG, the counts are wrong"): posts published through a client's GHL are ours for certain
     (GHL's post id = the platform's id). Their views come from the same client_posts rows the channel reads fill. */
  const NO = new Set((no || []).map(r => r.platform + "|" + r.post_id));   // 12-22: a founder said "not ours": final
  const G = (gp || []).filter(g => PL[g.platform] && !NO.has(g.platform + "|" + g.post_id) && /\.(mp4|mov|webm)$/i.test(g.file_name || ""));
  const gIds = [...new Set(G.map(g => g.post_id))];
  const ours = [...new Set((vids || []).map(v => v.post_id).filter(Boolean).concat(gIds))], d14 = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  const [stats, titles] = await Promise.all([get("client_post_stats", "platform,post_id,day,views", "post_id", ours, x => x.gte("day", d14).order("day").limit(5000)),
    get("client_posts", "platform,post_id,title,views,likes,comments,shares,posted_at,removed,updated_at,source", "post_id", ours)]);   // 12-19: the Short's real title on its channel (short_label stays the fallback)
  return model({ cl, plan, vids: vids || [], health: hl || [], acc: acc || [], share: share || [], sug: sug || [], rc, cr, stats, titles, pd, cd, reads: reads || [], items, ords: ords || [], ordsOk: !!(ords && cls), cls: cls || [], ghl: G });
}
/* 12-06 audit: "made" = the Clients page's count (clientboard.js orderDone / madeOf: Shorts sent or approved, versions folded, booklets and
   retired items out). Plan = the newest open monthly order (its size, its Shorts), else the open packs with a size. null = not readable. */
function shared(x, email) {
  const CB = window.BEJU_CLIENT_BOARD; if (!x.items || !CB || !CB.madeOf) return null;
  const c = x.cls.find(r => (r.emails || []).some(e => A.lc(e) === email)); if (!c) return null;
  const its = x.items.filter(i => String(i.client_id) === String(c.id)), os = x.ords.filter(o => String(o.client_id) === String(c.id));
  const done = o => { const n = CB.orderDone(x.items, o); return n == null ? +(o.made ?? o.delivered) || 0 : n; };
  const mo = os.filter(o => o.kind === "monthly" && o.bought != null).pop(), pk = os.filter(o => o.kind !== "monthly" && o.bought != null);
  const plan = mo ? { made: done(mo), total: +mo.bought, cycle: true } : pk.length ? { made: pk.reduce((a, o) => a + Math.min(done(o), +o.bought), 0), total: pk.reduce((a, o) => a + +o.bought, 0) } : null;
  return { made: CB.madeOf(its), plan };
}

const weekEnd = r => (r.data && r.data.week_end) || r.week;
const CHIP = { none: ["No open order", ""], due: ["Due", "r"], draft: ["Draft ready", "b"], held: ["Held", "o"], sending: ["Sending", "b"], sent: ["Sent this week", "g"] };
const chip = s => `<span class="chip ${CHIP[s][1]}">${CHIP[s][0]}</span>`;

/* change numbers: the week when the view has it, else the day; null = unknown = show nothing. Sums skip nulls and stay null when all are. */
const pickD = (r, k) => !r ? null : r[k + "_d7"] != null ? [+r[k + "_d7"], "this week"] : r[k + "_d1"] != null ? [+r[k + "_d1"], "today"] : null;
function sumD(rows, k) { const w = rows.filter(r => r[k + "_d7"] != null), d = rows.filter(r => r[k + "_d1"] != null);
  return w.length ? [w.reduce((a, r) => a + +r[k + "_d7"], 0), "this week"] : d.length ? [d.reduce((a, r) => a + +r[k + "_d1"], 0), "today"] : null; }
function model(x) {
  D = x;   // health() / stale() read D
  const lc = A.lc, days = [...new Set(x.stats.map(s => s.day))].sort().slice(-14), S = new Map();
  x.stats.forEach(s => { const k = s.platform + "|" + s.post_id; (S.get(k) || S.set(k, []).get(k)).push(s); });
  /* 12-19: views per day for one post = today's count minus yesterday's (the counts are totals). A missing day is a gap, never a 0. */
  const TT = new Map((x.titles || []).filter(t => t.title).map(t => [t.platform + "|" + t.post_id, t.title]));
  const lastDay = x.stats.reduce((m, s) => s.day > m ? s.day : m, ""), cal = lastDay ? Array.from({ length: 15 }, (_, i) => new Date(Date.parse(lastDay + "T00:00:00Z") - (14 - i) * 864e5).toISOString().slice(0, 10)) : [];
  const daily = p => { const m = new Map((S.get(p.platform + "|" + p.post_id) || []).filter(r => r.views != null).map(r => [r.day, +r.views]));
    return cal.slice(1).map((d, i) => ({ d, v: m.has(d) && m.has(cal[i]) ? m.get(d) - m.get(cal[i]) : null })); };
  /* one views line for a set of posts: per day, each post's latest known count (a post already live keeps its first count backwards, so a
     newly read post never draws a fake jump) */
  const series = posts => days.length < 2 ? [] : days.map(d => posts.reduce((a, p) => { const st = S.get(p.platform + "|" + p.post_id) || []; let v = null;
    for (const r of st) { if (r.day <= d) v = +r.views || 0; else break; }
    if (v == null && st.length && p.posted_at && String(p.posted_at).slice(0, 10) <= d) v = +st[0].views || 0;
    return a + (v || 0); }, 0));
  const reps = (x.cr || []).map(r => ({ ...r, key: lc(r.email) }));
  const keys = [...new Set([...x.cl.map(c => lc(c.client_email)), ...(x.rc || []).map(c => lc(c.email))])];
  const clients = keys.map(key => {
    const c = x.cl.find(r => lc(r.client_email) === key) || {}, rc = (x.rc || []).find(r => lc(r.email) === key) || null, P = (x.plan || []).find(r => lc(r.client_email) === key) || null;
    const V = x.vids.filter(v => lc(v.client_email) === key), byDel = new Map();
    const seen = new Set(V.filter(v => v.post_id).map(v => v.platform + "|" + v.post_id)), CP = new Map((x.titles || []).map(t => [t.platform + "|" + t.post_id, t]));
    const GP = (x.ghl || []).filter(g => lc(g.client_email) === key), gKey = new Map();   // GHL Short (parent) -> the delivery it is linked to, if any
    GP.forEach(g => { const v = V.find(v => v.platform === g.platform && v.post_id === g.post_id); if (v) gKey.set(g.parent_id, v.delivery_id); });
    GP.filter(g => !seen.has(g.platform + "|" + g.post_id)).forEach(g => { const t = CP.get(g.platform + "|" + g.post_id) || {};
      V.push({ client_email: key, delivery_id: gKey.get(g.parent_id) || "ghl:" + g.parent_id, short_label: g.title || "Short", delivered_at: null, platform: g.platform, post_id: g.post_id,
        url: g.url, posted_at: t.posted_at || g.published_at, views: t.views != null ? t.views : null, likes: t.likes, comments: t.comments, shares: t.shares, removed: !!t.removed,
        as_of: t.updated_at ? String(t.updated_at).slice(0, 10) : null, read_at: t.updated_at || null, source: t.source || null, linked_by: "ghl" }); });
    V.forEach(v => { const d = byDel.get(v.delivery_id) || byDel.set(v.delivery_id, { label: v.short_label || "Short", delivered_at: v.delivered_at, posts: [] }).get(v.delivery_id); if (v.post_id) d.posts.push(v); });
    const posts = V.filter(v => v.post_id).sort((a, b) => (+b.views || 0) - (+a.views || 0));
    posts.forEach(p => { p.daily = daily(p); p.title = TT.get(p.platform + "|" + p.post_id) || ""; p.dx = (x.pd || []).find(r => r.platform === p.platform && r.post_id === p.post_id) || null; });
    const CD = (x.cd || []).filter(r => lc(r.client_email) === key), cdOf = p => CD.find(r => r.platform === p) || null;
    /* 12-21: a GHL client's Shorts go out through GHL, so the Drive delivery scan's "not posted" list can't be trusted for them (their
       GHL upload is not always tied to the Drive file): no waiting list; GHL's scheduled queue is on the Calendar. */
    /* 12-22: a post the machine only matched by length is "not confirmed": listed, never counted, and its Short is not called "not posted" */
    const unsure = [...new Map(V.filter(v => v.unconfirmed_url).map(v => [v.unconfirmed_url, { label: v.short_label || "Short", url: v.unconfirmed_url, del: v.delivery_id }])).values()], uDel = new Set(unsure.map(u => u.del));
    const waiting = GP.length ? [] : [...byDel].filter(([k, d]) => !d.posts.length && !uDel.has(k)).map(([, d]) => d).sort((a, b) => shortNo(a.label) - shortNo(b.label) || String(a.label).localeCompare(String(b.label)));
    const SH = shared(x, key), made = SH ? SH.made : P ? +P.made || 0 : byDel.size, posted = [...byDel.values()].filter(d => d.posts.length).length;
    const hasPlan = SH ? !!(SH.plan && SH.plan.total > 0) : !!(P && +P.plan_total > 0), fresh = posts.filter(p => !stale(p.platform));
    const viewsBy = PORD.map(p => ({ p, n: posts.filter(v => v.platform === p).length, views: posts.filter(v => v.platform === p).reduce((a, v) => a + (+v.views || 0), 0), stale: stale(p) })).filter(r => r.n);
    /* 12-22 (manager): a client without an open order gets no weekly report, so its unsent drafts are not shown. They stay in the
       database and come back with the next open order. An order list that couldn't be read hides nothing. */
    const cid = (x.cls.find(k => (k.emails || []).some(e => lc(e) === key)) || {}).id, noOrder = !!(x.ordsOk && cid && !x.ords.some(o => String(o.client_id) === String(cid)));
    const mine = reps.filter(r => r.key === key), all = noOrder ? mine.filter(r => r.status !== "draft") : mine, hid = mine.length - all.length, cur = all.find(r => R() && R().isV1(r.data) && daysAgo(weekEnd(r)) <= 8) || null;
    const st = !cur ? (noOrder ? "none" : "due") : cur.status === "sent" ? "sent" : cur.status === "held" ? "held" : cur.status === "sending" ? "sending" : "draft";
    return { key, email: c.client_email || (rc && rc.email) || key, name: (rc && rc.name) || c.client_name || (cur && cur.data.client && cur.data.client.name) || key,
      kind: c.kind || "", mrr: +c.mrr_usd || 0, plan: planName(c.plan_label), started: c.started_at || null, flag: c.flag || null, oldest: +c.oldest_unposted_days || 0, proof: c.proof_line || "",
      made, board: !!SH, posted, hasPlan, planMade: hasPlan ? (SH ? SH.plan.made : +P.plan_made || 0) : made, planTotal: hasPlan ? (SH ? SH.plan.total : +P.plan_total) : null, basis: SH && SH.plan ? (SH.plan.cycle ? "cycle" : "orders") : P ? P.plan_basis : null,
      posts, waiting, unsure, viewsBy, views: fresh.reduce((a, v) => a + (+v.views || 0), 0), spark: series(fresh), cdOf, dViews: x.cd ? sumD(CD.filter(r => !stale(r.platform) && +r.our_views > 0), "our_views") : undefined, asOf: posts.map(p => p.as_of).filter(Boolean).sort().pop() || null,
      acc: PORD.map(p => x.acc.find(a => lc(a.email) === key && a.platform === p)).filter(Boolean), reads: (x.reads || []).filter(r => lc(r.client_email) === key), share: x.share.filter(s => lc(s.client_email) === key),
      checking: new Set(x.sug.filter(s => lc(s.client_email) === key).map(s => s.delivery_id)).size, isRep: !!rc, reason: rc ? rc.reason : "", inbox: rc ? rc.inbox : "", all, hid, cur, st };
  }).sort((a, b) => b.mrr - a.mrr || b.posted - a.posted || b.made - a.made || String(a.name).localeCompare(String(b.name)));
  const withPlan = clients.filter(c => c.hasPlan), allPosts = clients.flatMap(c => c.posts.map(p => ({ ...p, client: c }))), fresh = allPosts.filter(p => !stale(p.platform));
  const ok = x.health.filter(h => h.ok && h.last_ok_at).map(h => h.last_ok_at).sort().pop() || null;
  const nx = ok ? new Date(Math.ceil(Date.now() / (SYNC_EVERY_H * 36e5)) * SYNC_EVERY_H * 36e5) : null;   // pg_cron runs at 00/06/12/18 UTC (11-25: was "last + 6 h", wrong after a manual run)
  const over = { planMade: withPlan.reduce((a, c) => a + c.planMade, 0), planTotal: withPlan.reduce((a, c) => a + c.planTotal, 0), made: clients.reduce((a, c) => a + c.made, 0), posted: clients.reduce((a, c) => a + c.posted, 0),
    posting: clients.filter(c => c.posted).length, dViews: x.cd ? sumD(x.cd.filter(r => !stale(r.platform) && +r.our_views > 0), "our_views") : undefined, views: fresh.reduce((a, p) => a + (+p.views || 0), 0), spark: series(fresh),
    viewsBy: PORD.map(p => ({ p, n: allPosts.filter(v => v.platform === p).length, views: allPosts.filter(v => v.platform === p).reduce((a, v) => a + (+v.views || 0), 0), stale: stale(p) })).filter(r => r.n),
    checking: new Set(x.sug.map(s => s.delivery_id)).size, best: fresh.slice().sort((a, b) => (+b.views || 0) - (+a.views || 0))[0] || null, last: ok, next: nx, days };
  return { ...x, clients, over, days };
}

/* ---------------- small visuals ---------------- */
const cnt = (v, cls = "") => `<span class="pf-n ${cls}" data-n="${Math.round(+v || 0)}">${int(v)}</span>`;
const ring = (frac, cls = "") => `<svg class="pf-ring ${cls}" viewBox="0 0 40 40" aria-hidden="true"><circle class="t" cx="20" cy="20" r="16" pathLength="100"/><circle class="v" cx="20" cy="20" r="16" pathLength="100" data-v="p:${Math.round(100 * Math.max(0, Math.min(1, frac || 0)))}"/></svg>`;
const bar = (frac, cls = "") => `<span class="pf-bar ${cls}" aria-hidden="true"><i data-v="w:${(100 * Math.max(0, Math.min(1, frac || 0))).toFixed(1)}%"></i></span>`;
const pIcon = (p, isStale) => `<span class="pf-pi pf-pi-${A.esc(p)}${isStale ? " st" : ""}"${isStale ? ` title="${A.esc(staleTip(p))}"` : ""}>${A.ic(PIC[p] || "play")}</span>`;
function spark(vals, cls = "") {
  if (!vals || vals.length < 2) return `<span class="pf-sp pf-sp0 ${cls}" title="The views line shows after 2 days of data" aria-hidden="true"></span>`;
  const mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn, n = vals.length, pts = vals.map((v, i) => [(100 * i / (n - 1)).toFixed(2), (r ? 25 - 22 * (v - mn) / r : 14).toFixed(2)]);
  const line = pts.map((p, i) => (i ? "L" : "M") + p[0] + "," + p[1]).join(" "), gain = vals[n - 1] - vals[0];
  return `<span class="pf-sp ${cls}" title="${A.esc(`Views, ${A.dLabel(D.days[0])} – ${A.dLabel(D.days[D.days.length - 1])}: ${gain >= 0 ? "+" : ""}${int(gain)}`)}"><svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="${line} L100,28 L0,28 Z"/><path class="l" pathLength="1" d="${line}"/></svg></span>`;
}
/* 12-19: views per day as small bars (SVG attributes, no inline style). A gap day draws a short dashed tick, never a 0 bar. */
function bars(rows) {
  const got = (rows || []).filter(r => r.v != null);
  if (!got.length) return `<span class="pf-bars pf-bars0" title="Views per day show after 2 days of data" aria-hidden="true"></span>`;
  const mx = Math.max(1, ...got.map(r => r.v)), n = rows.length, w = 100 / n, top = got.reduce((a, r) => r.v > a.v ? r : a, got[0]);
  const tip = `Views per day, last ${n} days. Most: ${int(top.v)} on ${A.dLabel(top.d)}. ${A.dLabel(rows[n - 1].d)}${rows[n - 1].d === new Date().toISOString().slice(0, 10) ? " so far" : ""}: ${rows[n - 1].v == null ? "not read" : int(rows[n - 1].v)}.`;
  return `<span class="pf-bars" role="img" title="${A.esc(tip)}" aria-label="${A.esc(tip)}"><svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">${rows.map((r, i) => {
    const x = (i * w + w * 0.15).toFixed(2), bw = (w * 0.7).toFixed(2);
    if (r.v == null) return `<rect class="gap" x="${x}" y="22.5" width="${bw}" height="1.5"/>`;
    const h = Math.max(r.v > 0 ? 1.5 : 0.75, 22 * Math.max(0, r.v) / mx);
    return `<rect class="${i === n - 1 ? "now" : ""}" x="${x}" y="${(24 - h).toFixed(2)}" width="${bw}" height="${h.toFixed(2)}"><title>${A.esc(`${A.dLabel(r.d)}: ${r.v >= 0 ? "+" : "−"}${int(Math.abs(r.v))}`)}</title></rect>`; }).join("")}</svg></span>`;
}
/* 12-19: posting rhythm from our Shorts' post dates: best Short, last post, weeks in a row with a post (this week counts once it has one).
   Delivered vs posted is the Posted tile above, so it is not repeated here. */
function rhythm(c) {
  const { esc, ic } = A, ds = c.posts.map(p => p.posted_at).filter(Boolean).map(t => new Date(t)).sort((a, b) => b - a);
  if (!c.posts.length) return "";
  const wk = t => { const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
  const weeks = new Set(ds.map(wk)), w0 = new Date(wk(new Date()) + "T00:00:00Z");
  let s = 0, i = weeks.has(w0.toISOString().slice(0, 10)) ? 0 : 1;
  for (;; i++) { const k = new Date(w0 - i * 7 * 864e5).toISOString().slice(0, 10); if (!weeks.has(k)) break; s++; }
  const lastS = c.posts.map(p => p.posted_at).filter(Boolean).sort().pop() || null, best = c.posts.find(p => p.views != null && !stale(p.platform)) || null, last = ds[0] || null, lastD = last ? Math.floor(daysAgo(last.toISOString())) : null;
  const ch = (icon, label, val, sub, tip) => `<span class="pf-rh2" role="listitem" title="${esc(tip)}">${ic(icon)}<span><small>${label}</small><b>${val}</b>${sub ? `<em>${sub}</em>` : ""}</span></span>`;
  return `<div class="pf-rhy" role="list" aria-label="Posting">${[
    best ? ch("star", "Best Short", esc(int(best.views)) + " views", esc(best.title || best.short_label || "Short"), `${best.title || best.short_label || "Short"} on ${plN(best.platform)}. ${best.as_of ? "As of " + A.dLabel(best.as_of) : ""}`) : ch("star", "Best Short", "—", "", "No fresh views number yet"),
    ch("clock", "Last post", last ? esc(A.dLabel(A.dayOf(lastS))) : "—", last ? esc(lastD < 1 ? "today" : `${lastD} d ago`) : "", "The newest of our Shorts on their channels"),
    ch("check", "Posting streak", `${s} ${s === 1 ? "week" : "weeks"}`, s ? "in a row" : "", "Weeks in a row with at least one of our Shorts posted. This week counts once it has a post.")
  ].join("")}</div>`;
}
/* "▲ +1,240 this week": absolute, never a %. d = [n, "this week" | "today"] | null (nothing shown) | undefined (the view isn't there yet) */
function dx(d, long, approx) {   // approx = the change of a rounded count (YouTube / Instagram followers): shown with "≈"
  if (!d || !isFinite(d[0])) return "";
  const n = d[0], cls = n > 0 ? "up" : n < 0 ? "dn" : "", ap = approx ? "≈ " : "";
  return `<span class="pf-dx ${cls}" title="${A.esc(`${ap}${n > 0 ? "+" : n < 0 ? "−" : ""}${int(Math.abs(n))} ${d[1]}${approx ? " (from rounded counts)" : ""}`)}">${ap}${n > 0 ? "▲ +" : n < 0 ? "▼ −" : "± "}${A.esc(int(Math.abs(n)))}${long ? `<small>${d[1]}</small>` : ""}</span>`;
}
const gainOf = vals => vals && vals.length > 1 ? vals[vals.length - 1] - vals[0] : null;
function thumb(platform, postId, cls = "") {
  return platform === "youtube" && ytOk(postId) ? `<span class="pf-th ${cls}"><img src="https://i.ytimg.com/vi/${encodeURIComponent(postId)}/mqdefault.jpg" alt="" loading="lazy" width="320" height="180"></span>`
    : `<span class="pf-th pf-th0 pf-th-${A.esc(platform || "x")} ${cls}">${A.ic(PIC[platform] || "play")}</span>`;
}

/* where a platform's numbers come from, and its state (hero chips + the client's Tracking row) */
const IG_PAUSED = "Meta blocked our Instagram API app, so Instagram post numbers are paused. Followers still come from the public page. Needs Simas: appeal the block or set up a new Meta app.";
function srcTip(p) {
  const h = health(p); if (!h) return `${plN(p)}: not read yet.`;
  if (p === "instagram" && !h.ok) return `Instagram: ${IG_PAUSED}${h.last_day ? ` Post numbers last read ${A.dLabel(h.last_day)}.` : ""}`;
  if (stale(p)) return staleTip(p);
  return `${plN(p)}: ${p === "youtube" ? "YouTube API (official), every hour" : p === "tiktok" ? "TikTok public page, read by the Mac scan (best effort, no official access)" : srcN(p, "api")}. Last good read ${at(h.last_ok_at)}.`;
}
const readLine = (p, bad) => { const t = p.read_at, old = bad || hrs(t) > STALE_H, s = srcN(p.platform, p.source);
  return `<small class="pf-rd${old ? " old" : ""}" title="${A.esc(`${s}. Read ${at(t)}.${bad ? " " + staleTip(p.platform) : old ? " Old data." : ""}`)}">${A.esc(s)} · ${A.esc(t ? ago(t) : "not read yet")}</small>`; };
/* the client's Tracking row: one chip per platform, so "no number" is never mistaken for "0" */
function trackHTML(c) {
  const { esc } = A;
  return `<div class="pf-trk" role="list" aria-label="Tracking">${PORD.map(p => {
    const a = c.acc.find(x => x.platform === p), r = c.reads.find(x => x.platform === p), h = health(p);
    let cls = "", txt, tip;
    if (!a && !r) { txt = "Not tracked"; tip = `${plN(p)}: not tracked. No ${plN(p)} account on file for this client.`; }
    else if (p === "instagram" && h && !h.ok) { cls = "r"; txt = "Paused · needs Simas"; tip = `Instagram: ${IG_PAUSED}${r && r.last_read_at ? ` Post numbers last read ${at(r.last_read_at)}.` : ""}${a ? ` Followers read ${ago(a.updated_at)}.` : ""}`; }
    else { const t = [a && a.updated_at, r && r.last_read_at].filter(Boolean).sort().pop(), old = stale(p) || hrs(t) > STALE_H;
      cls = old ? "r" : "g"; txt = old ? `Old data · ${ago(t)}` : `Live · ${ago(t)}`;
      tip = `${plN(p)}: ${srcN(p, (r && r.source) || (a && a.source))}. Last read ${at(t)}.${r ? ` ${int(r.posts)} posts tracked.` : " Followers only, no posts read yet."}${p === "tiktok" ? " Best effort: TikTok's public page, no official access yet." : ""}`; }
    return `<span class="pf-trc ${cls}" role="listitem" tabindex="0" title="${esc(tip)}" aria-label="${esc(tip)}">${pIcon(p)}<b>${esc(plN(p))}</b><small>${esc(txt)}</small></span>`; }).join("")}</div>`;
}

/* ---------------- 1. overview ---------------- */
function heroHTML() {
  const { esc, ic } = A, O = D.over, B = O.best, pct = O.planTotal ? Math.round(100 * O.planMade / O.planTotal) : null;
  const sinceH = hrs(O.last), toH = O.next ? (O.next - Date.now()) / 36e5 : null, cyc = isFinite(sinceH) ? Math.min(1, sinceH / SYNC_EVERY_H) : 0;
  const dots = PORD.map(p => { const h = health(p); if (!h) return ""; const bad = stale(p), tip = srcTip(p);
    return `<span class="pf-hs ${bad ? "r" : "g"}" tabindex="0" title="${esc(tip)}" aria-label="${esc(tip)}">${pIcon(p)}<small>${esc(bad ? (p === "instagram" && !h.ok ? "paused" : "old") : dur(hrs(h.last_ok_at)))}</small></span>`; }).join("");
  const sync = `<span class="pf-sync" title="${esc(`Numbers update every ${SYNC_EVERY_H} hours. Last update: ${at(O.last)}.${O.checking ? ` ${O.checking} ${O.checking === 1 ? "link" : "links"} being checked.` : ""}`)}">${ring(cyc, "pf-cyc")}<span>${O.last ? `Channels checked ${esc(dur(sinceH))} ago` : "Channels not checked yet"}${toH == null ? "" : toH > 0 ? ` · next sync in ${esc(dur(toH))}` : " · next sync due"}</span><span class="pf-pds">${dots}</span></span>`;
  const asof = `As of ${at(O.last)}`;
  const tMade = `<div class="pf-t" title="${esc(`${asof}. Finished Shorts we delivered on current plans and orders. ${int(O.made)} delivered in total, all time.`)}">
      <span class="pf-tl">${ic("video")}Shorts made</span><div class="pf-tr"><b class="pf-big">${cnt(O.planMade)}<i>/ ${int(O.planTotal)}</i></b><span class="pf-rw">${ring(pct / 100)}<em>${pct == null ? "–" : pct + "%"}</em></span></div>
      <small class="pf-ts"><span class="pf-lg">of current plans${D.clients.every(c => c.board) ? " · client board" : ""}</span><span class="pf-sm">${D.clients.every(c => c.board) ? "client board" : "of current plans"}</span></small></div>`;
  const tPost = `<div class="pf-t" title="${esc(`${asof}. Delivered Shorts we found on the clients' channels, out of all Shorts delivered, all time. ${int(O.posting)} of ${int(D.clients.length)} paying clients post.`)}">
      <span class="pf-tl">${ic("send")}Posted by clients</span><b class="pf-big">${cnt(O.posted)}<i>/ ${int(O.made)}</i></b>${bar(O.made ? O.posted / O.made : 0)}
      <small class="pf-ts"><span class="pf-lg">on channels, all time</span><span class="pf-sm">on their channels</span></small></div>`;
  const g = gainOf(O.spark);
  const tViews = `<div class="pf-t pf-t-v" title="${esc(`${asof}. Views on the Shorts we made, per platform. A platform with old data is not added in.`)}">
      <span class="pf-tl">${ic("eye")}<span class="pf-lg">Views on our Shorts</span><span class="pf-sm">Our views</span></span><b class="pf-big">${cnt(O.views)}</b>${spark(O.spark, "pf-sp-h")}
      <span class="pf-pcs">${O.viewsBy.map(v => `<span class="pf-pc${v.stale ? " st" : ""}"${v.stale ? ` title="${esc(staleTip(v.p))}"` : ""}>${pIcon(v.p)}${esc(int(v.views))}${v.stale ? `<i class="pf-pd r"></i>` : ""}</span>`).join("")}${O.dViews !== undefined ? dx(O.dViews, true) : g ? `<span class="pf-dx up">▲ +${esc(int(g))}<small>in ${D.days.length} d</small></span>` : ""}</span></div>`;
  const tBest = B ? `<a class="pf-t pf-t-b" href="?p=perf&amp;k=${encodeURIComponent(B.client.key)}" data-pf-c="${esc(B.client.key)}" title="${esc(`${asof}. Open ${B.client.name}.`)}">
      <span class="pf-tl">${ic("star")}Best Short</span><span class="pf-bb">${thumb(B.platform, B.post_id)}<span class="pf-bt"><b class="pf-big">${cnt(B.views)}</b>${dx(pickD(B.dx, "views"), true)}<small class="pf-ts">${esc(B.short_label || "Short")} · ${esc(B.client.name)}</small></span></span></a>`
    : `<div class="pf-t pf-t-b"><span class="pf-tl">${ic("star")}Best Short</span>${empty("star", "No posted Short yet")}</div>`;
  return `<section class="hero pf-hero" aria-labelledby="pf-h1"><header class="pf-hh"><h1 id="pf-h1">Client <em class="sf">performance</em></h1>${sync}</header>
    <div class="pf-tiles">${tMade}${tPost}${tViews}${tBest}</div></section>`;
}

/* ---------------- 2. client list ---------------- */
function row(c) {
  const { esc, initials } = A, dot = c.flag === "rescue" && c.waiting.length ? ["r", `${c.waiting.length} not posted yet · oldest ${c.oldest} d`] : c.proof || c.flag === "upsell" || c.flag === "proof" ? ["g", c.proof || "Doing better than their usual Shorts"] : null;
  return `<a class="pf-item" href="?p=perf&amp;k=${encodeURIComponent(c.key)}" data-pf-c="${esc(c.key)}" title="${esc(`${c.name} · ${c.hasPlan ? `${int(c.planMade)} / ${int(c.planTotal)}` : int(c.made)} made (${c.board ? "client board, " : ""}${c.basis === "cycle" ? "this paid cycle" : c.basis === "month" ? "this month" : c.basis === "orders" ? "Shorts bought" : "all time"}) · ${int(c.posted)} posted (found on their channels, all time)`)}"${SEL === c.key ? ' aria-current="true"' : ""}>
    <span class="av">${esc(initials(c.name))}</span>
    <span class="grow"><span class="t">${esc(c.name)}</span><span class="s">${c.hasPlan ? `${int(c.planMade)} / ${int(c.planTotal)}${xtra(c)}` : int(c.made)} made · ${int(c.posted)} posted</span>${bar(c.hasPlan ? c.planMade / c.planTotal : c.made ? 1 : 0, c.hasPlan ? "" : "z")}</span>
    ${dot ? `<i class="pf-pd ${dot[0]}" role="img" aria-label="${esc(dot[1])}" title="${esc(dot[1])}"></i>` : ""}</a>`;
}

/* ---------------- 3. client ---------------- */
const TABS = [["videos", "Our videos", "video"], ["channel", "Channel", "chart"], ["report", "Report", "mail"]];
function detail(c) {
  const { esc, ic, initials } = A;
  if (!c) return empty("users", "No clients yet");
  const asof = c.asOf ? `As of ${A.dLabel(c.asOf)}` : "No numbers yet", g = gainOf(c.spark);
  const head = `<header class="pf-ch"><span class="av pf-av">${esc(initials(c.name))}</span><div class="pf-cn"><h2>${esc(c.name)}</h2><div class="pf-chips">${c.plan ? `<span class="chip">${esc(c.plan)}</span>` : ""}${c.mrr ? `<span class="chip g">${esc(A.usd(c.mrr))} / mo</span>` : ""}${c.flag === "rescue" && c.waiting.length ? `<span class="chip r" title="${esc(`${c.waiting.length} delivered Shorts are not on their channels yet`)}">${ic("clock")}Oldest waits ${c.oldest} d</span>` : ""}${c.proof ? `<span class="chip pf-proof" title="${esc(c.proof)}">${ic("star")}Proof</span>` : ""}</div></div></header>`;
  const sMade = `<div class="pf-t" title="${esc(`${asof}. ${c.board ? "From the client board: f" : "F"}inished, delivered Shorts only. The Clients panel counts its own billing period, so its numbers can differ.${c.basis === "month" ? ` ${int(c.made)} delivered in total, all time.` : ""}`)}"><span class="pf-tl">${ic("video")}Made</span>
      <div class="pf-tr"><b class="pf-big">${cnt(c.planMade)}${c.hasPlan ? `<i>/ ${int(c.planTotal)}${xtra(c)}</i>` : ""}</b>${c.hasPlan ? `<span class="pf-rw">${ring(c.planMade / c.planTotal)}<em>${Math.round(100 * c.planMade / c.planTotal)}%</em></span>` : ""}</div>
      <small class="pf-ts">${c.basis === "cycle" ? `this paid cycle · ${int(c.made)} all time` : c.basis === "month" ? `this month · ${int(c.made)} all time` : c.basis === "orders" ? "of Shorts bought" : "all time"}${c.board ? `<span class="pf-lg"> · client board</span>` : ""}</small></div>`;
  const sPost = `<div class="pf-t" title="${esc(`${asof}. Delivered Shorts we found on their channels.`)}"><span class="pf-tl">${ic("send")}Posted</span><b class="pf-big">${cnt(c.posted)}<i>/ ${int(c.made)}</i></b>${bar(c.made ? c.posted / c.made : 0)}
      <small class="pf-ts"><span class="pf-lg">on their channels · </span>${c.waiting.length ? `${int(c.waiting.length)} not posted yet` : c.unsure.length ? `${int(c.unsure.length)} not confirmed` : c.made ? "all posted" : "nothing delivered"}</small></div>`;
  const sViews = `<div class="pf-t pf-t-v" title="${esc(`${asof}. Views on the Shorts we made. A platform with old data is not added in.`)}"><span class="pf-tl">${ic("eye")}<span class="pf-lg">Views on our Shorts</span><span class="pf-sm">Our views</span></span><b class="pf-big">${c.posts.length ? cnt(c.views) : "–"}</b>${c.posts.length ? spark(c.spark, "pf-sp-h") : ""}
      <span class="pf-pcs">${c.viewsBy.map(v => `<span class="pf-pc${v.stale ? " st" : ""}"${v.stale ? ` title="${esc(staleTip(v.p))}"` : ""}>${pIcon(v.p)}${esc(int(v.views))}${v.stale ? `<i class="pf-pd r"></i>` : ""}</span>`).join("")}${c.dViews !== undefined ? dx(c.dViews, true) : g ? `<span class="pf-dx up">▲ +${esc(int(g))}<small>in ${D.days.length} d</small></span>` : ""}${c.posts.length ? "" : `<small class="pf-ts">no posted Short yet</small>`}</span></div>`;
  const sFol = `<div class="pf-t"${c.acc.length ? "" : ` title="No channel linked"`}><span class="pf-tl">${ic("users")}Followers</span>
      ${c.acc.length ? `<div class="pf-fol">${c.acc.map(a => { const u = safeUrl(a.url), old = hrs(a.updated_at) > STALE_H, inner = `${pIcon(a.platform)}<b>${a.followers == null ? na("Not read yet") : esc(folTxt(a))}</b><small>${esc(plN(a.platform))}</small>${old || stale(a.platform) ? "" : dx(pickD(c.cdOf(a.platform), "followers"), false, rounded(a))}${old ? `<i class="pf-pd r"></i>` : ""}`;
        return u ? `<a class="pf-fc" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${esc(folTip(a) + (old ? " Old data." : ""))}">${inner}</a>` : `<span class="pf-fc" title="${esc(folTip(a) + (old ? " Old data." : ""))}">${inner}</span>`; }).join("")}</div>` : `<b class="pf-big">–</b><small class="pf-ts">no channel linked</small>`}</div>`;
  const tabs = `<div class="pf-tabs" role="tablist" aria-label="Client views">${TABS.map(t => `<button type="button" role="tab" class="pf-tab" id="pf-tab-${t[0]}" data-pf-tab="${t[0]}" aria-selected="${TAB === t[0]}" aria-controls="pf-pane" tabindex="${TAB === t[0] ? 0 : -1}">${ic(t[2])}<span>${t[1]}</span>${t[0] === "videos" && c.posts.length ? `<b>${c.posts.length}</b>` : ""}${t[0] === "report" && c.st === "draft" ? `<i class="pf-pd b" title="Draft ready"></i>` : ""}</button>`).join("")}</div>`;
  return `${head}<div class="pf-stats">${sMade}${sPost}${sViews}${sFol}</div>${trackHTML(c)}${tabs}<div class="pf-pane" id="pf-pane" role="tabpanel" aria-labelledby="pf-tab-${TAB}"${TAB === "report" && (EDIT || MAIL || ADJ) ? " data-keep" : ""}>${pane(c)}</div>`;
}
const pane = c => TAB === "channel" ? channelPane(c) : TAB === "report" ? reportPane(c) : videosPane(c);

/* --- Our videos --- */
function vCard(p, i) {
  const { esc, ic } = A, u = safeUrl(p.url), bad = stale(p.platform), tip = `${p.as_of ? "As of " + A.dLabel(p.as_of) : "No numbers yet"}${bad ? ". " + staleTip(p.platform) : ""}${p.removed ? ". Taken down: last known numbers." : ""}`;
  return `<article class="pf-v${p.removed ? " gone" : ""}" title="${esc(tip)}"><a class="pf-vt" ${u ? `href="${esc(u)}" target="_blank" rel="noopener noreferrer"` : ""} aria-label="${esc(`Open ${p.short_label || "Short"} on ${plN(p.platform)}`)}">${thumb(p.platform, p.post_id)}
      <span class="pf-vp">${pIcon(p.platform)}${bad ? `<i class="pf-pd r"></i>` : ""}</span>${i === 0 && +p.views > 0 ? `<span class="pf-vk">${ic("star")}Top</span>` : ""}<span class="pf-vo">${ic("link")}</span></a>
    <div class="pf-vb"><div class="pf-vl"><b${p.title ? ` title="${esc(p.title)}"` : ""}>${esc(p.title || p.short_label || "Short")}</b><small>${p.removed ? "taken down" : p.posted_at ? esc(A.dLabel(A.dayOf(p.posted_at))) : ""}</small></div>
      <div class="pf-vn"><b>${p.views == null ? na(why(p, "views")) : cnt(p.views)}</b><span>views</span>${bars(p.daily)}</div>${bad ? "" : dx(pickD(p.dx, "views"), true)}
      <div class="pf-vm"><span title="Likes">${ic("heart")}${num(p, "likes")}${bad ? "" : dx(pickD(p.dx, "likes"))}</span><span title="Comments">${ic("msg")}${num(p, "comments")}${bad ? "" : dx(pickD(p.dx, "comments"))}</span>${p.shares != null ? `<span title="Shares">${ic("send")}${esc(int(p.shares))}</span>` : ""}</div>
      ${readLine(p, bad)}</div></article>`;
}
function videosPane(c) {
  const { esc, ic } = A, n = c.waiting.length;
  const grid = c.posts.length ? `<div class="pf-grid">${c.posts.map(vCard).join("")}</div>` : empty("video", "No Shorts posted yet", c.made ? `${int(c.made)} delivered${c.oldest ? ` · oldest waits ${c.oldest} d` : ""}` : "Nothing delivered yet");
  const wait = n ? `<details class="pf-wait" id="pf-wait"${WAIT_OPEN ? " open" : ""}><summary><span class="pf-wn">${int(n)}</span><span>delivered ${n === 1 ? "Short" : "Shorts"} not posted yet</span>${c.checking ? `<small>${c.checking} being checked</small>` : ""}${ic("chev")}</summary>
      <div class="pf-pills">${c.waiting.map(w => `<span class="pf-pill" title="${esc(`${w.label}${w.delivered_at ? " · delivered " + A.dLabel(w.delivered_at) : ""}`)}">${esc(w.label)}</span>`).join("")}</div></details>` : "";
  const m = c.unsure.length, maybe = m ? `<details class="pf-wait"><summary><span class="pf-wn">${int(m)}</span><span>not confirmed as ours, not counted</span>${ic("chev")}</summary>
      <div class="pf-pills">${c.unsure.map(w => { const u = safeUrl(w.url), t = esc(`Same length as our ${w.label}, but nobody has checked that it is the same video`); return u ? `<a class="pf-pill" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${t}">${esc(w.label)}</a>` : `<span class="pf-pill" title="${t}">${esc(w.label)}</span>`; }).join("")}</div></details>` : "";
  return `${rhythm(c)}${grid}${maybe}${wait}`;
}
/* --- Channel --- */
async function loadChannel(c) {
  if (CH[c.key]) return; CH[c.key] = "load";
  try {
    const sb = A.sb(), since = new Date(Date.now() - 30 * 864e5).toISOString();
    const [s, t] = await Promise.all([sb.from("v_perf_channel").select("platform,day,followers,total_views,video_count").eq("client_email", c.email).order("day").limit(2000),
      sb.from("client_posts").select("platform,post_id,title,url,posted_at,views,is_short,source,updated_at").ilike("email", c.email.replace(/[\\%_]/g, "\\$&")).gte("posted_at", since).not("views", "is", null).not("removed", "is", true).order("views", { ascending: false }).limit(1000)]);
    if (s.error || t.error) throw s.error || t.error;
    CH[c.key] = { series: s.data || [], top: t.data || [] };
  } catch (e) { CH[c.key] = "err"; }
  if (SEL === c.key && TAB === "channel") paintPane();
}
/* one line, one axis; the y range hugs the data (levels barely move day to day), so the axis shows its min and max */
function lineChart(title, rows, key, started, acc) {   // acc = the account when the line is a rounded follower count
  const { esc } = A, pts = rows.filter(r => r[key] != null).map(r => ({ d: r.day, v: +r[key] })), n = pts.length, last = pts[n - 1], gain = last.v - pts[0].v;
  let mn = Math.min(...pts.map(p => p.v)), mx = Math.max(...pts.map(p => p.v)); const pad = (mx - mn) * 0.12 || Math.max(1, mx * 0.01); mn -= pad; mx += pad;
  const t0 = Date.parse(pts[0].d), t1 = Date.parse(last.d), X = d => t1 > t0 ? 100 * (Date.parse(d) - t0) / (t1 - t0) : 50, Y = v => 100 - 100 * (v - mn) / (mx - mn);
  const rd = rounded(acc), fmt = v => rd ? folTxt(acc, v) : int(v), ap = rd ? "≈ " : "";
  const yl = v => rd ? folTxt(acc, v) : mx - mn < 2000 ? int(v) : mx - mn < 2e5 ? (v / 1e3).toFixed(1) + "k" : kf(v);   // axis labels keep enough digits to differ
  const line = pts.map((p, i) => (i ? "L" : "M") + X(p.d).toFixed(2) + "," + Y(p.v).toFixed(2)).join(" ");
  const sx = started ? X(started) : null, mk = sx == null ? "" : sx >= 0 && sx <= 100 ? `<span class="pf-mk" data-v="x:${sx.toFixed(1)}%"><b>BEJÚ started</b></span>` : "";
  return `<figure class="pf-chart" data-pts="${esc(JSON.stringify(pts.map(p => [X(p.d).toFixed(2), Y(p.v).toFixed(2), A.dLabel(p.d), fmt(p.v)])))}" title="">
    <figcaption><span>${esc(title)}</span><b${rd ? ` title="${esc(folTip(acc))}"` : ""}>${esc(fmt(last.v))}</b><small class="${gain > 0 ? "up" : gain < 0 ? "dn" : ""}"${rd ? ` title="From counts ${esc(plN(acc.platform))} rounds"` : ""}>${ap}${gain > 0 ? "+" : ""}${int(gain)} · ${n} d</small>${sx != null && sx < 0 ? `<small class="pf-mk0">BEJÚ started ${esc(A.dLabel(started))}</small>` : ""}</figcaption>
    <div class="pf-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="g" d="M0,0.5 H100 M0,50 H100 M0,99.5 H100"/><path class="a" d="${line} L100,100 L0,100 Z"/><path class="l" pathLength="1" d="${line}"/></svg>
      ${mk}<i class="pf-end" data-v="x:${X(last.d).toFixed(2)}%;y:${Y(last.v).toFixed(2)}%"></i><i class="pf-cross" hidden></i><span class="pf-tip" hidden></span>
      <span class="pf-yl t">${esc(yl(mx))}</span><span class="pf-yl b">${esc(yl(mn))}</span></div>
    <div class="pf-xl"><span>${esc(A.dLabel(pts[0].d))}</span><span>${esc(A.dLabel(last.d))}</span></div></figure>`;
}
function donut(sh, isStale) {
  const { esc } = A, ours = +sh.our_views || 0, all = +sh.channel_views || 0, pct = all ? 100 * ours / all : 0, a = Math.max(0, Math.min(100, pct));
  return `<div class="pf-do${isStale ? " st" : ""}" title="${esc(isStale ? staleTip(sh.platform) : `Views on posts from the last 30 days, ${plN(sh.platform)}. A plain share: it says nothing about who followed because of which video.`)}">
    <span class="pf-dw"><svg viewBox="0 0 40 40" aria-hidden="true"><circle class="t" cx="20" cy="20" r="16" pathLength="100"/><circle class="v" cx="20" cy="20" r="16" pathLength="100" data-v="p:${a.toFixed(1)}"/></svg><b>${pct >= 10 || !pct ? Math.round(pct) : pct.toFixed(1)}%</b></span>
    <div class="pf-dl"><span class="pf-dt">Share of views · 30 d</span><span class="pf-dr"><i class="k"></i>Our Shorts<b>${int(ours)}</b></span><span class="pf-dr"><i></i>Their other posts<b>${int(Math.max(0, all - ours))}</b></span></div></div>`;
}
function channelPane(c) {
  const { esc, ic } = A;
  if (!c.acc.length) return empty("chart", "No channel linked yet");
  const st = CH[c.key]; if (!st || st === "load") { if (!st) loadChannel(c); return `<div class="pf-sk" aria-label="Loading"><i></i><i></i></div>`; }
  if (st === "err") return empty("alert", "Channel data didn't load", "Refresh the page to try again");
  const pls = c.acc.map(a => a.platform), p = pls.includes(CHP) ? CHP : pls[0], bad = stale(p), acc = c.acc.find(a => a.platform === p);
  const seg = pls.length > 1 ? `<div class="pf-seg" role="group" aria-label="Platform">${pls.map(x => `<button type="button" data-pf-pl="${x}" aria-pressed="${x === p}"${stale(x) ? ` title="${esc(staleTip(x))}"` : ""}>${pIcon(x)}${esc(plN(x))}${stale(x) ? `<i class="pf-pd r"></i>` : ""}</button>`).join("")}</div>` : "";
  const rows = st.series.filter(r => r.platform === p), n = rows.length, last = rows[n - 1] || {};
  const cdp = bad ? null : c.cdOf(p), lv = (label, v, d, fa) => `<div class="pf-lv"${fa ? ` title="${esc(folTip(fa))}"` : ""}><span>${label}</span><b>${v == null ? na("Not read yet") : esc(fa ? folTxt(fa, v) : int(v))}</b>${dx(d, true, rounded(fa))}</div>`;
  const hist = n >= MIN_DAYS ? `<div class="pf-charts">${rows.some(r => r.followers != null) ? lineChart("Followers", rows, "followers", c.started, acc) : ""}${rows.some(r => r.total_views != null) ? lineChart("Total channel views", rows, "total_views", c.started) : ""}</div>`
    : `<div class="pf-build" title="${esc("We save the channel's numbers once a day. The lines show from day " + MIN_DAYS + ".")}"><div class="pf-bh"><span class="pf-empty-i">${ic("chart")}</span><b>Building history</b><span>day ${Math.max(n, 0)} of ${GOAL_DAYS}</span><span class="pf-days" aria-hidden="true">${Array.from({ length: GOAL_DAYS }, (_, i) => `<i${i < n ? ' class="on"' : ""}></i>`).join("")}</span></div>
        <div class="pf-lvs">${lv("Followers", last.followers != null ? last.followers : acc && acc.followers, pickD(cdp, "followers"), acc)}${lv("Total views", last.total_views, pickD(cdp, "channel_views"))}${lv("Videos", last.video_count != null ? last.video_count : acc && acc.posts_count)}</div></div>`;
  const sh = c.share.find(s => s.platform === p), share = sh && +sh.channel_views > 0 ? donut(sh, bad) : `<div class="pf-do">${empty("chart", "No views in the last 30 days")}</div>`;
  const ourIds = new Set(c.posts.filter(v => v.platform === p).map(v => v.post_id)), all = st.top.filter(t => t.platform === p), best = all.slice(0, 5);
  const weak = all.slice(5).filter(t => Date.now() - Date.parse(t.posted_at) > 2 * 864e5).slice(-5).reverse();   // weakest first; a post under 2 days old is still collecting views
  const list = rows => `<div class="pf-tops">${rows.map((t, i) => { const u = safeUrl(t.url), mine = ourIds.has(t.post_id), line = (t.title || "").trim().split("\n")[0] || "Post";
      return `<a class="pf-tp${mine ? " ours" : ""}" title="${esc(`${line}. ${srcN(t.platform, t.source)}, read ${at(t.updated_at)}`)}" ${u ? `href="${esc(u)}" target="_blank" rel="noopener noreferrer"` : ""}><span class="pf-tk">${i + 1}</span>${thumb(t.platform, t.post_id)}<span class="pf-tb"><b>${esc(line)}</b><small>${esc(int(t.views))} views${t.posted_at ? ` · ${esc(A.dLabel(A.dayOf(t.posted_at)))}` : ""}${p === "youtube" && t.is_short === false ? " · long video" : ""}</small></span>${mine ? `<span class="chip b">Ours</span>` : ""}</a>`; }).join("")}</div>`;
  const tops = best.length ? `${list(best)}${weak.length ? `<h3 class="pf-wk" title="Posts from the last 2 days are left out: they are still collecting views.">Weakest posts · 30 d</h3>${list(weak)}` : ""}<p class="pf-ts pf-wk">${int(all.length)} ${all.length === 1 ? "post has" : "posts have"} a view count. Saves can't be read yet.</p>` : empty("video", "No posts with a view count in the last 30 days");
  return `${seg}${bad ? `<p class="pf-stale"><i class="pf-pd r"></i>${esc(plN(p))}: old data${health(p) && health(p).last_day ? ` from ${esc(A.dLabel(health(p).last_day))}` : ""}</p>` : ""}${hist}
    <div class="pf-two"><section><h3>Share</h3>${share}</section><section><h3>Best posts · 30 d</h3>${tops}</section></div>`;
}
function chartHover(ev) {
  const plot = ev.target.closest && ev.target.closest(".pf-plot"), fig = plot && plot.closest(".pf-chart"); if (!fig) return;
  const cross = plot.querySelector(".pf-cross"), tip = plot.querySelector(".pf-tip");
  if (ev.type === "pointerleave" || ev.type === "pointerout" && !plot.contains(ev.relatedTarget)) { cross.hidden = tip.hidden = true; return; }
  if (ev.type !== "pointermove" && ev.type !== "pointerdown") return;
  const pts = fig._pts || (fig._pts = JSON.parse(fig.dataset.pts)), r = plot.getBoundingClientRect(), x = 100 * (ev.clientX - r.left) / r.width;
  let b = pts[0]; pts.forEach(p => { if (Math.abs(p[0] - x) < Math.abs(b[0] - x)) b = p; });
  cross.hidden = tip.hidden = false; cross.style.setProperty("--x", b[0] + "%"); cross.style.setProperty("--y", b[1] + "%");
  tip.style.setProperty("--x", b[0] + "%"); tip.classList.toggle("r", +b[0] > 60); tip.textContent = `${b[2]} · ${b[3]}`;
}

/* --- Report (the v3 weekly report, moved here; same data, same Send flow) --- */
const curOf = c => VIEW ? c.all.find(r => String(r.id) === String(VIEW)) || c.cur : c.cur;
function reportPane(c) {
  const { esc, ic } = A;
  if (!c.isRep && !c.all.length) return empty("mail", "No weekly report for this client");
  if (!D.cr) return empty("clock", "Reports can't be read yet");
  if (c.st === "none" && !c.all.length) return empty("mail", `No open order, so no weekly report is due${c.hid ? `. ${c.hid} old draft${c.hid === 1 ? " is" : "s are"} kept, not shown` : ""}`);
  const r = curOf(c), past = !!VIEW && r && r !== c.cur, wk = r && R() && R().isV1(r.data) ? R().weekLabel(r.data.week_start, r.data.week_end) : r ? A.dLabel(r.week) : "";
  const canEdit = r && !past && (r.status === "draft" || r.status === "held") && !r.draft_id, canSend = r && !past && R() && R().isV1(r.data) && (r.status === "draft" && !UNP[r.id] || (r.status === "sending" && r.draft_id != null));
  const olds = c.all.filter(x => x !== c.cur);
  const head = `<div class="pf-rh">${past ? `<span class="chip">Past report</span>` : chip(c.st)}${wk ? `<span class="chip">${esc(wk)}</span>` : ""}${c.inbox ? `<span class="chip" title="${esc(c.reason || "")}">from ${esc(c.inbox)}</span>` : ""}</div>`;
  let acts;
  if (EDIT) acts = `<button type="button" class="act go wr-a" data-wr="save">${ic("check")}Save</button><button type="button" class="act wr-a" data-wr="cancel">Cancel</button>`;
  else if (past) acts = `<button type="button" class="act wr-a" data-wr="back">${ic("back")}Back to this week</button>${safeUrl(r.page_url) ? `<a class="act wr-a" href="${esc(safeUrl(r.page_url))}" target="_blank" rel="noopener noreferrer">${ic("link")}Client's page</a>` : ""}`;
  else acts = `${r ? `<button type="button" class="act wr-a" data-wr="edit"${canEdit ? "" : ` disabled title="${esc(r.draft_id ? "The email is already made from this text" : "Only a draft or held report can be edited")}"`}>${ic("edit")}Edit</button>
      ${r.status === "draft" || r.status === "held" ? `<button type="button" class="act wr-a" data-wr="hold">${ic(r.status === "held" ? "refresh" : "clock")}${r.status === "held" ? "Unhold" : "Hold"}</button>` : ""}` : ""}
      <button type="button" class="act wr-a" data-wr="past" aria-expanded="${PAST}"${olds.length ? "" : " disabled"}>${ic("clock")}Past reports${olds.length ? ` (${olds.length})` : ""}</button>
      ${r && safeUrl(r.page_url) ? `<a class="act wr-a" href="${esc(safeUrl(r.page_url))}" target="_blank" rel="noopener noreferrer">${ic("link")}Client's page</a>` : ""}
      ${r ? `<button type="button" class="act go wr-a pf-send" data-wr="send"${canSend ? "" : " disabled"}>${ic("send")}${r.draft_id ? "Open email" : "Send"}</button>` : ""}`;
  const pastList = PAST && !past && olds.length ? `<div class="wr-past">${olds.map(x => `<button type="button" class="wr-pi" data-wr="view" data-id="${esc(x.id)}"><span>${esc(R() && R().isV1(x.data) ? R().weekLabel(x.data.week_start, x.data.week_end) : A.dLabel(x.week))}</span><span class="chip ${x.status === "sent" ? "g" : ""}">${esc(x.status === "sent" ? "sent " + (x.sent_at ? A.dLabel(A.dayOf(x.sent_at)) : "") : x.status)}</span></button>`).join("")}</div>` : "";
  const stop = r && !past && !r.draft_id && UNP[r.id] ? `<div class="sp-note wr-note" role="status"><b>Can't be sent yet. Not confirmed as our Shorts:</b><ul class="pf-unp">${UNP[r.id].split("; ").map(x => `<li>${esc(x.replace(/ https?:\/\/\S+(?=\))/, ""))}</li>`).join("")}</ul></div>` : "";
  const note = r && r.status === "held" && !past ? `<p class="sp-note wr-note">Held: it won't go out. Unhold it to send.</p>` : r && r.status === "sending" && !past ? `<p class="sp-note wr-note">The email is made and waits for your "Send it" below, or it's on its way.</p>` : "";
  const body = !r ? empty("clock", "No report for this week yet", "Built every Sunday at 10:00")
    : `<div class="wr-frame">${R() ? R().render(r.data, { edit: EDIT, name: c.name }) : empty("alert", "The report preview didn't load")}</div>`;
  return `<div class="pf-rt">${head}<div class="wr-acts">${acts}</div></div><p class="pv-err wr-err" id="wr-err" role="alert" hidden></p>${stop}${note}${pastList}<div id="wr-mail">${MAIL && !past ? mailHTML(c) : ""}</div>${r && !past ? adjHTML(r) : ""}${body}`;
}
/* "For Claude adjustments": a founder's note on this report. It saves client_reports.adjust_note only; the backend marks it open, Claude
   makes the change and marks it done. */
function adjHTML(r) {
  const { esc, ic } = A, st = r.adjust_status === "open" ? `<span class="chip b">Claude is on it</span>` : r.adjust_status === "done" ? `<span class="chip g">${ic("check")}Done${r.adjust_at ? " · " + esc(at(r.adjust_at)) : ""}</span>` : "";
  return `<form class="pf-adj" id="pf-adj" data-id="${esc(r.id)}"><label for="pf-adj-t">${ic("edit")}For Claude adjustments</label>${st}
    <textarea id="pf-adj-t" rows="1" maxlength="2000" placeholder="What should change in this report?">${esc(r.adjust_note || "")}</textarea>
    <button type="submit" class="act wr-a">${ic("send")}Send to Claude</button><p class="pv-err" role="alert" hidden></p></form>`;
}
async function sendAdj(form) {
  const c = cur(), r = c && c.all.find(x => String(x.id) === form.dataset.id), ta = form.querySelector("textarea"), btn = form.querySelector("button"), err = form.querySelector(".pv-err"), v = ta.value.trim();
  if (!r) return; err.hidden = true;
  if (!v) { ta.focus(); return; }
  btn.disabled = true;
  try {
    const { data, error } = await A.sb().from("client_reports").update({ adjust_note: v }).eq("id", r.id).select("adjust_note,adjust_status,adjust_at");
    if (error) throw error;
    if (!data || !data.length) throw { code: "42501" };
    ADJ = false; keep(); Object.assign(r, data[0]); if (!r.adjust_status || r.adjust_status === "done") r.adjust_status = "open";
    A.toast("Sent to Claude."); const t = document.createElement("div"); t.innerHTML = adjHTML(r); form.replaceWith(t.firstElementChild);
  } catch (e) {
    btn.disabled = false; err.hidden = false;
    err.textContent = e && (e.code === "42703" || e.code === "PGRST204" || /adjust_/.test(e.message || "")) ? "Not switched on yet. Nothing was saved." : refused(e) ? "Not saved. Sign in again, then retry." : `Couldn't save: ${String((e && e.message) || e).slice(0, 140)}`;
  }
}
/* the email report_send made: the Samples approve flow (status approved + approved_sha256 of the body on screen) */
const MST = { pending: "", held: "Sent back with changes. It comes back here when fixed.", approved: "Approved. It goes out within a minute.", sending: "Sending now.", sent: "Sent.",
  failed: "Not sent: the sender refused it. Read the reason first.", stale: "Not sent: the client wrote again after this was made.", unknown: "Unclear if it went out. Check the inbox before anything else." };
function mailHTML(c) {
  const { esc, ic } = A, d = MAIL; if (!d) return "";
  if (d.missing) return `<div class="wr-mail">${empty("clock", "The email can't be read yet", "Nothing was sent")}</div>`;
  const to = [d.to_email, ...(d.cc_list || [])].filter(Boolean).join(", "), can = /^(pending|failed|stale)$/.test(d.status);
  return `<div class="wr-mail"><h3>${ic("mail")}The email that goes out</h3>
    <p class="wr-emh"><span>From <b>${esc(d.inbox || "—")}</b></span><span>To <b>${esc(to || "—")}</b></span></p>
    ${MST[d.status] ? `<p class="wr-ems ${esc(d.status)}">${esc(MST[d.status])}${d.error && /^(failed|unknown|stale)$/.test(d.status) ? ` <small>${esc(String(d.error).slice(0, 200))}</small>` : ""}</p>` : ""}
    <pre class="wr-emb" id="wr-emb">${esc(d.body)}</pre>
    <div class="wr-acts">${can ? `<button type="button" class="act go wr-a" data-wr="sendit">${ic("send")}Send it</button>` : ""}<button type="button" class="act wr-a" data-wr="mailx">Close</button></div>
    <p class="sp-note">Nothing goes out until you press Send it and confirm. ${c.name ? esc(R().first(c.name)) + " gets" : "They get"} this email with the link to the page below.</p></div>`;
}
async function getDraft(id) {
  const sb = A.sb(), one = t => sb.from(t).select("*").eq("id", id).maybeSingle().then(r => (r.error ? null : r.data), () => null);
  return (await one("drafts_waiting")) || (await one("drafts"));
}
const say = m => { const e = A.el.querySelector("#wr-err"); if (e) { e.hidden = !m; e.textContent = m || ""; } };
function paintMail() { const c = cur(), m = A.el.querySelector("#wr-mail"); if (m && c) m.innerHTML = MAIL ? mailHTML(c) : ""; keep(); }
const keep = () => { const p = A.el.querySelector("#pf-pane"); if (p) p.toggleAttribute("data-keep", TAB === "report" && !!(EDIT || MAIL || ADJ)); };   // side.js's 5-minute refresh never wipes an open edit or email
async function act(op, btn) {
  const c = cur(); if (!c) return; const r = curOf(c); say("");
  if (op === "edit") { EDIT = true; MAIL = null; paintPane(); A.el.querySelector("#pf-pane .bjr-ed")?.focus(); return; }
  if (op === "cancel") { EDIT = false; paintPane(); return; }
  if (op === "past") { PAST = !PAST; paintPane(); return; }
  if (op === "view") { VIEW = btn.dataset.id; PAST = false; MAIL = null; EDIT = false; paintPane(); return; }
  if (op === "back") { VIEW = null; paintPane(); return; }
  if (op === "mailx") { MAIL = null; paintMail(); return; }
  if (!r) return;
  const lock = on => A.el.querySelectorAll("#pf-pane [data-wr]").forEach(b => { if (on) { b.dataset.was = b.disabled ? "1" : ""; b.disabled = true; } else b.disabled = b.dataset.was === "1"; });
  lock(true);
  try {
    if (op === "save") {
      const box = A.el.querySelector("#pf-pane"), sb = A.sb();
      const { data: fresh, error } = await sb.from("client_reports").select("data,status").eq("id", r.id).maybeSingle(); if (error) throw error;
      if (!fresh) throw new Error("This report is gone. Reload the page.");
      if (!/^(draft|held)$/.test(fresh.status)) throw new Error("This report is no longer a draft, so it can't be edited.");
      const base = fresh.data || {}, E = { ...R().edits(base) };
      box.querySelectorAll("[data-ed]").forEach(t => { const p = t.dataset.ed, orig = p.split(".").reduce((o, k) => (o == null ? undefined : o[k]), base), v = t.value.replace(/\r\n?/g, "\n").trim();
        if (!v || v === String(orig ?? "").trim()) delete E[p]; else E[p] = v; });
      const nd = { ...base, edits: E };
      await X().upd("client_reports", r.id, { data: nd });
      r.data = nd; EDIT = false; await readUnproven(); paintPane(); A.toast("Saved. The page and the email use your text.");
      return;
    }
    if (op === "hold") {
      const to = r.status === "held" ? "draft" : "held";
      await X().upd("client_reports", r.id, { status: to }); r.status = to; c.st = to;
      A.toast(to === "held" ? "Held. It won't go out." : "Back to draft."); paintDetail(); return;
    }
    if (op === "send") {
      let id = r.draft_id;
      if (!id) {
        const { data, error } = await A.sb().rpc("report_send", { report_id: r.id });
        if (error) { if (missing(error)) throw new Error("Send isn't switched on yet. Nothing was sent."); throw error; }
        id = data && typeof data === "object" ? (Array.isArray(data) ? data[0] && (data[0].draft_id ?? data[0].report_send) : data.draft_id) : data;
        if (id == null) throw new Error("The email wasn't made (no draft came back). Nothing was sent.");
        r.draft_id = id;
      }
      const d = await getDraft(id); MAIL = d || { missing: true, id };
      paintPane(); A.el.querySelector("#wr-mail")?.scrollIntoView({ block: "nearest", behavior: "auto" }); return;
    }
    if (op === "sendit") {
      const d = MAIL; if (!d || d.missing) return;
      const now = await getDraft(d.id);   // read it fresh: if it changed since it painted, show the new text and ask to read it again
      if (!now || now.body !== d.body || now.status !== d.status) { MAIL = now || { missing: true, id: d.id }; paintMail(); say("This email just changed. Read the new version, then press Send it."); return; }
      const shown = A.el.querySelector("#wr-emb").textContent, to = [d.to_email, ...(d.cc_list || [])].filter(Boolean).join(", ");
      if (shown !== String(d.body).replace(/\r\n?/g, "\n")) { say("The email on screen is not the saved one any more. Reload and open it again."); return; }
      const ok = await X().ask({ title: `Send this to ${c.name}?`, warn: `It goes out within a minute from ${d.inbox} to ${to}, word for word, with the link to the report page.`, sees: shown, cta: "Send it" });
      if (!ok) return;
      await X().upd("drafts", +d.id, { status: "approved", approved_sha256: await X().sha256hex(d.body) });
      A.toast("Sending. It goes out within a minute."); MAIL = (await getDraft(d.id)) || { ...d, status: "approved" }; paintMail(); return;
    }
  } catch (e) {
    say(refused(e) ? "Not saved: the database refused it. Nothing was sent." : String((e && e.message) || e).slice(0, 220));
  } finally { lock(false); }
}

/* ---------------- view + wire ---------------- */
const cur = () => D.clients.find(c => c.key === SEL) || null;
function view(d, api) {
  A = api; D = d;
  const k = api.lc(new URLSearchParams(location.search).get("k") || "");
  SEL = d.clients.length ? (d.clients.find(c => c.key === k) || d.clients.find(c => c.key === SEL) || d.clients[0]).key : null;
  return `<div class="pf" id="pf">${heroHTML()}
    <div class="pf-wrap${RAIL ? " rail" : ""}" id="pf-wrap"><nav class="card sp-card pf-side" aria-label="Clients"><div class="pf-sh" title="Monthly plan, open pack, or paid in the last 60 days. Not the same list as Active clients on Clients. Ever paid on the Dashboard counts everyone who ever paid."><b>Paying clients</b><span>${d.clients.length}</span><button type="button" class="pf-col" data-pf-rail aria-expanded="${!RAIL}" aria-controls="pf-list" aria-label="${RAIL ? "Show the client list" : "Shrink the client list"}" title="${RAIL ? "Show the client list" : "Shrink the client list"}">${api.ic(RAIL ? "chev" : "back")}</button></div><div class="pf-list" id="pf-list">${d.clients.map(row).join("")}</div></nav>
      <section class="card sp-card pf-main" id="pf-detail" aria-live="polite">${detail(cur())}</section></div></div>`;
}
/* CSS variables from data-v (CSSOM: the CSP allows no inline styles) + count-ups; bars, rings and numbers start from 0 when motion is on */
function fx(root, animate) {
  const els = [...root.querySelectorAll("[data-v]")], set = () => els.forEach(el => el.dataset.v.split(";").forEach(pair => { const i = pair.indexOf(":"); if (i > 0) el.style.setProperty("--" + pair.slice(0, i), pair.slice(i + 1)); }));
  const go = animate && motion();
  els.filter(el => /(^|;)[xy]:/.test(el.dataset.v)).forEach(el => el.dataset.v.split(";").forEach(pair => { const i = pair.indexOf(":"); if (/^[xy]$/.test(pair.slice(0, i))) el.style.setProperty("--" + pair.slice(0, i), pair.slice(i + 1)); }));   // positions never animate
  if (!go) { set(); return; }
  requestAnimationFrame(() => requestAnimationFrame(set));
  const ns = [...root.querySelectorAll("[data-n]")].filter(n => +n.dataset.n > 0), t0 = performance.now(), ms = 800;
  const step = now => { const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3); ns.forEach(n => { n.textContent = int(+n.dataset.n * (k < 1 ? e : 1)); }); if (k < 1 && root.isConnected) requestAnimationFrame(step); };
  if (ns.length) requestAnimationFrame(step);
}
function paintDetail() { const box = A.el.querySelector("#pf-detail"); if (!box) return; box.innerHTML = detail(cur()); box.classList.remove("pf-in"); void box.offsetWidth; box.classList.add("pf-in"); fx(box, true); }
function paintPane() { const c = cur(), box = A.el.querySelector("#pf-pane"); if (!box || !c) return; box.innerHTML = pane(c); box.setAttribute("aria-labelledby", "pf-tab-" + TAB); keep(); fx(box, false); }
function pick(key) {
  if (EDIT && !confirm("Leave without saving your edits?")) return;
  SEL = key; VIEW = null; EDIT = false; MAIL = null; PAST = false; ADJ = false; WAIT_OPEN = false;
  A.el.querySelectorAll("#pf-list [data-pf-c]").forEach(x => { if (x.dataset.pfC === SEL) { x.setAttribute("aria-current", "true"); x.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" }); } else x.removeAttribute("aria-current"); });
  paintDetail(); history.replaceState({ p: "perf" }, "", `?p=perf&k=${encodeURIComponent(SEL)}`);
}
const WIRED = new WeakSet();
function wire(api) {
  A = api; const el = api.el, root = el.querySelector("#pf");
  if (root) { fx(root, !HERO_DONE); HERO_DONE = true; el.querySelector("#pf-list [aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" }); }
  if (WIRED.has(el)) return; WIRED.add(el);   // the page element outlives each render: bind once
  el.addEventListener("click", ev => {
    if (!el.querySelector("#pf")) return;
    const t = ev.target, a = t.closest("[data-pf-c]");
    if (a) { if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; ev.preventDefault(); const far = !a.closest("#pf-list") || innerWidth <= 900; pick(a.dataset.pfC);
      if (far) el.querySelector(innerWidth <= 900 ? "#pf-detail" : ".pf-wrap")?.scrollIntoView({ behavior: motion() ? "smooth" : "auto", block: "start" }); return; }
    const tb = t.closest("[data-pf-tab]");
    if (tb) { if (tb.dataset.pfTab === TAB) return; if (EDIT && !confirm("Leave without saving your edits?")) return; TAB = tb.dataset.pfTab; EDIT = false; MAIL = null; PAST = false; VIEW = null; ADJ = false;
      el.querySelectorAll("[data-pf-tab]").forEach(b => { const on = b.dataset.pfTab === TAB; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; }); paintPane(); return; }
    const rl = t.closest("[data-pf-rail]");
    if (rl) { RAIL = !RAIL; store.set("beju-crm-perf-rail", RAIL ? "1" : "0"); el.querySelector("#pf-wrap").classList.toggle("rail", RAIL); const lb = RAIL ? "Show the client list" : "Shrink the client list";
      rl.setAttribute("aria-expanded", !RAIL); rl.setAttribute("aria-label", lb); rl.title = lb; rl.innerHTML = A.ic(RAIL ? "chev" : "back"); return; }
    const pl = t.closest("[data-pf-pl]"); if (pl) { CHP = pl.dataset.pfPl; paintPane(); return; }
    const w = t.closest("#pf-pane [data-wr]"); if (w && !w.disabled) act(w.dataset.wr, w);
  });
  el.addEventListener("submit", ev => { if (ev.target.id === "pf-adj") { ev.preventDefault(); sendAdj(ev.target); } });
  el.addEventListener("keydown", ev => {   // tabs: arrow keys move between them
    const tb = ev.target.closest && ev.target.closest("[data-pf-tab]"); if (!tb || !/^Arrow(Left|Right)$/.test(ev.key)) return;
    const all = [...el.querySelectorAll("[data-pf-tab]")], n = all[(all.indexOf(tb) + (ev.key === "ArrowRight" ? 1 : all.length - 1)) % all.length]; ev.preventDefault(); n.focus(); n.click();
  });
  el.addEventListener("input", ev => { if (ev.target.id === "pf-adj-t") { const c = cur(), r = c && curOf(c); ADJ = ev.target.value.trim() !== String((r && r.adjust_note) || "").trim(); keep(); } });
  el.addEventListener("toggle", ev => { if (ev.target.id === "pf-wait") WAIT_OPEN = ev.target.open; }, true);
  el.addEventListener("error", ev => { const i = ev.target; if (i.tagName === "IMG" && i.parentElement && i.parentElement.classList.contains("pf-th")) { i.parentElement.classList.add("pf-th0"); i.parentElement.innerHTML = A.ic("play"); } }, true);   // a thumbnail that fails: the designed placeholder
  ["pointermove", "pointerdown", "pointerout"].forEach(n => el.addEventListener(n, chartHover, { passive: true }));
}
(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).perf = { title: "Client performance", head: ["Client <em class=\"sf\">performance</em>", ""], src: () => null, load, view, wire };
})();
