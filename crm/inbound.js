/* BEJÚ founder CRM: Inbound page (?p=inbound). SIMAS 12-21 (asked via the GHL content tab): BEJÚ's own IG keyword funnel,
   GHL sub-account BJ. Reads public.crm_panels id='inbound', written every 30 min by scripts/ghl_inbound_sync.py (read-only GHL API).
   GHL keeps no date for a tag, so the sync stores the first run that saw each tag ("est" = the contact's add date).
   Hidden: test contacts (tags test / internal-test / test-contact, and the CRM's one rule for our own test entries, BEJU_NO_TESTS in crm.js; ?test=1 shows them) and existing clients with no bj- funnel tag.
   READ-ONLY: nothing here writes. Registered with side.js through window.BEJU_SIDE_PAGES (loads before side.js). CSP: no inline styles. */
(() => {
"use strict";
const TZ = (window.BEJU_CRM || {}).timezone || "Europe/Vilnius", GOAL = +(window.BEJU_CRM || {}).monthlyGoal || 10000;
const STEPS = [["bj-dm-sent", "DM sent"], ["email", "Email captured"], ["bj-nurture-done", "Nurture done"], ["bj-booked", "Call booked"], ["bj-noshow", "No-show"], ["paid", "Paid"]];
const PAID = ["stripe-paid", "paid", "bj-paid", "bj-client", "client"], TEST = ["test", "internal-test", "test-contact"];
const SIGNUP = ["bj-optin", "magnet:audit"];   // gave us their email: the guide, the audit
const NO_WRITE = ["bj-dm-stop", "bj-no-email", "bj-hold", "bj-bad-email"];   // stop, hold, a dead address
const FUNNEL = t => t.startsWith("bj-") && t !== "bj-client";
const when = iso => iso ? new Date(iso).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const tAt = (r, t) => { const v = (r.tag_at || {})[t]; return v ? { at: new Date(String(v).split("|")[0]), est: /\|est$/.test(v) } : null; };
const paidAt = r => PAID.map(t => r.tags.includes(t) ? tAt(r, t) : null).filter(Boolean).sort((a, b) => a.at - b.at)[0] || null;
/* 12-25: "email" = the first time they gave us their email, by guide or audit, so one person is one email (Funnel card and Per video) */
const emailAt = r => SIGNUP.map(t => r.tags.includes(t) ? tAt(r, t) : null).filter(Boolean).sort((a, b) => a.at - b.at)[0] || null;
const stepAt = (r, k) => k === "paid" ? paidAt(r) : k === "email" ? emailAt(r) : r.tags.includes(k) ? tAt(r, k) : null;
/* "MM-DD-YYYY hh:mm AM" (Vilnius) -> "YYYY-MM-DD HH:mm", comparable with vNow() */
const bookKey = s => { const m = /^(\d\d)-(\d\d)-(\d{4})\s+(\d\d?):(\d\d)\s*([AP]M)$/i.exec(String(s || "").trim()); if (!m) return "";
  let h = +m[4] % 12; if (/p/i.test(m[6])) h += 12; return `${m[3]}-${m[1]}-${m[2]} ${String(h).padStart(2, "0")}:${m[5]}`; };
const vKey = d => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };
/* a time we booked ourselves to keep it free for a real person (same rule as is_hold in calcom_calls.py): shown as "Held" in Upcoming calls, counted nowhere */
const isHold = r => /^\s*bejusipe\+hold-[^@]*@gmail\.com\s*$/i.test(r.email || "");
/* 12-25 (Hub): they typed their email in the Instagram chat for the audit and never finished it. That chat (chat-optin) puts on bj-email-consent and no sign-up
   tag, and starts no email. Who else puts on that consent: the guide (always with bj-optin) and the playbook in the chat (with playbook_2027; its page puts on no
   consent). So the consent is from the audit when it is older than bj-optin and didn't come in the same sync as playbook_2027. Not sure (a sign-up tag without
   its date) = the person stays out. -> when they gave it, or null */
const auditMail = r => {
  const ever = r.tags_ever || r.tags, x = r.tags.includes("bj-email-consent") && tAt(r, "bj-email-consent");
  if (!x || isNaN(x.at) || !r.email || !ever.includes("bj-kw-audit") || ever.includes("magnet:audit")) return null;
  const sure = (t, ok) => { const g = tAt(r, t); return !ever.includes(t) || !!g && ok(+g.at, +x.at); };
  return sure("bj-optin", (g, c) => g > c) && sure("playbook_2027", (g, c) => g > c || g < c) ? x : null;
};
function since(w) {   // start of this week (Monday) / month in Vilnius, as a Date; null = all time
  if (w === "all") return null;
  const k = vKey(new Date()), [y, mo, d] = k.slice(0, 10).split("-").map(Number), day = new Date(Date.UTC(y, mo - 1, d));
  if (w === "month") day.setUTCDate(1); else day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  /* Astra 12-21: real Vilnius midnight (UTC+2 in winter, +3 in summer), not a fixed 3 h */
  const at2 = new Date(day.getTime() - 2 * 36e5);
  return vKey(at2).slice(11, 16) === "00:00" ? at2 : new Date(day.getTime() - 3 * 36e5);
}

async function load(A) {
  const sb = A.sb();
  const [p, r] = await Promise.all([sb.from("crm_panels").select("data,updated_at").eq("id", "inbound").maybeSingle(),
    sb.from("retainers").select("*").then(x => x.error ? null : x.data, () => null)]);
  if (p.error) throw p.error;
  return p.data ? { ...p.data, retainers: r } : null;
}

function view(d, A) {
  const esc = A.esc;
  if (!d || !d.data) return `<section class="ds-card"><p class="ibd-mut">No GHL data yet. It arrives with the next sync (every 30 minutes).</p></section>`;
  const Q = new URLSearchParams(location.search), W = ["week", "month", "all"].includes(Q.get("w")) ? Q.get("w") : "week", showTest = Q.get("test") === "1";
  const from = since(W), inP = x => x && (!from || x.at >= from);
  const ownTest = r => !!window.BEJU_NO_TESTS && !window.BEJU_NO_TESTS("pipeline", [r]).length;
  const all = (d.data.rows || []).map(r => ({ ...r, tags: r.tags || [] }));
  const rows = all.filter(r => {
    if (isHold(r)) return false;
    const t = r.tags, test = t.some(x => TEST.includes(x)) || ownTest(r);
    if (test) return showTest;
    return t.some(FUNNEL) || t.some(x => SIGNUP.includes(x));   // existing clients with no funnel tag stay out; an audit sign-up may have no bj- tag at all
  });
  const has = (r, t) => r.tags.includes(t), isPaid = r => PAID.some(t => has(r, t));
  /* 1. funnel */
  const counts = STEPS.map(([k]) => rows.filter(r => inP(stepAt(r, k))).length);
  const anyEst = rows.some(r => STEPS.some(([k]) => { const x = stepAt(r, k); return x && x.est && inP(x); }));
  const pct = i => i === 0 || !counts[i - 1] ? "" : `${Math.round(100 * counts[i] / counts[i - 1])}% of ${STEPS[i - 1][1].toLowerCase()}`;
  const M = window.BEJU_METRICS, mrr = M && Array.isArray(d.retainers) ? M.mrr(d.retainers).mrr : null;
  const seg = [["week", "This week"], ["month", "This month"], ["all", "All time"]].map(([k, l]) =>
    `<a href="?p=inbound&amp;w=${k}${showTest ? "&amp;test=1" : ""}" data-hb-p="inbound" data-hb-x="w=${k}${showTest ? "&test=1" : ""}" class="ibd-seg${k === W ? " on" : ""}"${k === W ? ' aria-current="page"' : ""}>${l}</a>`).join("");
  const funnel = `<section class="ds-card ibd-sec"><div class="ibd-h"><h2>Funnel</h2><nav class="ibd-segs" aria-label="Period">${seg}</nav></div>
    <ol class="ibd-steps">${STEPS.map(([, l], i) => `<li><span>${esc(l)}</span><b>${counts[i]}</b><small>${pct(i) || "&nbsp;"}</small></li>`).join("")}</ol>
    <p class="ibd-mut">${mrr != null ? `Goal: MRR ${A.usd(mrr)} of ${A.usd(GOAL)}, ${A.usd(Math.max(0, GOAL - mrr))} to go. ` : ""}${anyEst ? "Some dates are estimates: GHL keeps no tag date, so a tag seen on the first sync counts from the day the contact was added." : ""}</p></section>`;
  /* 2. per video. Astra 12-21: a contact counts once, under the first video it came from, so later videos never take its results.
     12-25: the film saved on the contact wins (first_video_id, then video_id); the tag bj-v-* counts only when both are empty: the audit form
     saves only the field, and a comment workflow once gave everybody bj-v-v001. A film is V + 3 digits, anything else in the field is no film (and the tag stays out then too).
     Its emails can be fewer than "Email captured" above, never more: people without a film, and (tag only) a first sign-up from before the film. */
  const cfFilm = (r, k) => { const x = String((r.cf || {})[k] || "").trim().toLowerCase(); return /^v\d{3}$/.test(x) ? x : ""; };
  const fieldFilm = r => cfFilm(r, "first_video_id") || cfFilm(r, "video_id"), noField = r => !["first_video_id", "video_id"].some(k => String((r.cf || {})[k] || "").trim());
  const dates = r => ({ ...(r.tag_at || {}), ...(r.ever_at || {}) }), dOf = x => { const t = new Date(String(x || "").split("|")[0]); return x && !isNaN(t) ? t : null; };
  const tagFilm = r => ((r.tags_ever || r.tags).filter(t => /^bj-v-/.test(t)).sort((a, b) => String(dates(r)[a] || "").localeCompare(String(dates(r)[b] || "")) || a.localeCompare(b))[0] || "").slice(5);
  const filmOf = r => fieldFilm(r) || (noField(r) ? tagFilm(r) : "");
  const vids = [...new Set(rows.map(filmOf).filter(Boolean))].sort();
  /* nothing from before the film counts. The field has no date, so there it is the first sign of this person in the funnel */
  const START = t => /^bj-kw-/.test(t) || ["bj-dm-sent", ...SIGNUP].includes(t);
  const filmAt = r => { const D = dates(r), f = filmOf(r), own = dOf(D["bj-v-" + f]); if (!fieldFilm(r)) return own;
    return [own, ...Object.keys(D).filter(START).map(t => dOf(D[t]))].filter(Boolean).sort((a, b) => a - b)[0] || null; };
  const vrow = v => { const R = rows.filter(r => filmOf(r) === v), kw = {};
    R.forEach(r => (r.tags_ever || r.tags).filter(t => /^bj-kw-/.test(t)).forEach(t => { kw[t] = (kw[t] || 0) + 1; }));
    const k = Object.entries(kw).sort((a, b) => b[1] - a[1]).map(([t]) => t.slice(6).toUpperCase());
    const c = s => R.filter(r => { const x = stepAt(r, s), va = filmAt(r); return inP(x) && (!va || x.at >= va); }).length;
    return `<tr><td><b>${esc(v.toUpperCase())}</b></td><td>${k.length ? esc(k.join(", ")) : "—"}</td><td>${c("email")}</td><td>${c("bj-booked")}</td><td>${c("paid")}</td></tr>`; };
  const videos = `<section class="ds-card ibd-sec"><div class="ibd-h"><h2>Per video</h2><small class="ibd-mut">${W === "all" ? "all time" : W === "month" ? "this month" : "this week"} · each contact under the first video it came from</small></div>
    ${vids.length ? `<div class="ibd-tw"><table class="ibd-t"><thead><tr><th>Video</th><th>Keyword</th><th>Emails</th><th>Calls booked</th><th>Paid</th></tr></thead><tbody>${vids.map(vrow).join("")}</tbody></table></div>` : `<p class="ibd-mut">Nobody came from a film yet.</p>`}</section>`;
  /* lists */
  const nowK = vKey(new Date()), dayAgoK = vKey(new Date(Date.now() - 864e5)), bk = r => bookKey(r.cf && r.cf.booking_start_local);
  const who = r => `<a href="${esc(r.link)}" target="_blank" rel="noopener"><b>${esc(r.name)}</b></a>${r.email ? `<small>${esc(r.email)}</small>` : ""}`;
  const list = (title, R, cols, empty, n = R.length) => `<section class="ds-card ibd-sec"><div class="ibd-h"><h2>${esc(title)} <span class="ibd-n">${n}</span></h2></div>
    ${R.length ? `<ul class="ibd-l">${R.map(r => `<li><div class="ibd-who">${who(r)}</div>${cols(r)}</li>`).join("")}</ul>` : `<p class="ibd-mut">${esc(empty)}</p>`}</section>`;
  const hot = rows.filter(r => has(r, "bj-hot") && !has(r, "bj-booked")).sort((a, b) => String(b.last_msg_at || "").localeCompare(String(a.last_msg_at || "")));
  const ahead = r => bk(r) && bk(r) >= vKey(new Date(Date.now() - 2 * 36e5)), cancelled = r => /cancel|no.?show/i.test((r.cf && r.cf.booking_status) || "");
  const booked = rows.filter(r => has(r, "bj-booked") && ahead(r)), calls = booked.concat(all.filter(r => isHold(r) && ahead(r) && !cancelled(r))).sort((a, b) => bk(a).localeCompare(bk(b)));
  const noshow = rows.filter(r => has(r, "bj-noshow") && !(bk(r) && bk(r) > nowK));
  const unpaid = rows.filter(r => has(r, "bj-booked") && bk(r) && bk(r) < dayAgoK && !isPaid(r) && !cancelled(r) && !has(r, "bj-noshow"));
  const hand = (d.data.handoff_tags || []), handR = rows.filter(r => hand.some(t => has(r, t)));
  const bad = rows.filter(r => has(r, "bj-bad-email")), re = rows.filter(r => has(r, "bj-reengage"));
  /* a booked call often has no tag bj-booked (a founder emails with them, or it was booked late): the booking field says it, too */
  const open24 = rows.map(r => [r, auditMail(r)]).filter(([r, x]) => x && Date.now() - x.at >= 864e5 && !isPaid(r) && !has(r, "bj-booked") && !/^\s*booked\s*$/i.test((r.cf && r.cf.booking_status) || "") && !r.tags.some(t => NO_WRITE.includes(t) || t.startsWith("client")))
    .sort((a, b) => b[1].at - a[1].at).map(([r]) => r);
  const last = r => `<span class="ibd-c">Last message ${esc(when(r.last_msg_at))}</span>`;
  const human = `<section class="ds-card ibd-sec"><div class="ibd-h"><h2>Needs a human <span class="ibd-n">${new Set([...noshow, ...unpaid, ...open24, ...handR, ...bad].map(r => r.id)).size}</span></h2></div>
    ${[["No-show, not rebooked", noshow, last], ["Call done 24 h+ ago, no payment", unpaid, r => `<span class="ibd-c">Call ${esc(r.cf.booking_start_local)}</span>`],
       ["Gave their email, audit not finished", open24, r => `<span class="ibd-c">Email given ${esc(when(auditMail(r).at))}</span>`],
       ["AI DM hand-offs and \"stop\" replies", handR, r => `<span class="ibd-c">${r.tags.includes("bj-dm-stop") ? "said stop · " : ""}Last message ${esc(when(r.last_msg_at))}</span>`, hand.length ? "None yet." : "The hand-off tag is not set yet."], ["Bad email stuck in the DM", bad, last]].map(([l, R, c, why]) =>
      `<h3>${esc(l)} <span class="ibd-n">${R.length}</span></h3>${R.length ? `<ul class="ibd-l">${R.map(r => `<li><div class="ibd-who">${who(r)}</div>${c(r)}</li>`).join("")}</ul>` : `<p class="ibd-mut">${esc(why || "None.")}</p>`}`).join("")}</section>`;
  return `<div class="ibd">${funnel}${videos}
    <div class="ibd-2">${list("Hot leads to act on today · tag bj-hot", hot, last, "No hot leads without a booked call.")}
    ${list("Upcoming calls", calls, r => `<span class="ibd-c"><b>${esc(r.cf.booking_start_local)}</b>${isHold(r) ? " · Held" : r.cf.booking_status ? ` · ${esc(r.cf.booking_status)}` : ""}</span>`, "No calls booked.", booked.length)}</div>
    ${human}${list("Re-engage pool", re, last, "Nobody in the re-engage pool.")}
    <p class="ibd-mut ibd-foot">GHL sub-account BJ, read-only, synced every 30 min. ${rows.length} funnel contacts shown${showTest ? " (test contacts included)" : ""}; test contacts and existing clients are hidden.</p></div>`;
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).inbound = {
  title: "Inbound", head: ["Inbound <em class=\"sf\">IG funnel</em>", "BEJÚ's own Instagram keyword funnel in GHL: DM, email, nurture, call, paid."],
  src: d => d ? ["GHL API", d.updated_at] : null, load, view
};
})();
