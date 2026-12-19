/* BEJÚ founder CRM: GHL page (?p=ghl). SIMAS 12-07: "we started using GHL, need a tab to track clients who reply there".
   Reads public.crm_panels id='ghl', written every 5 min by scripts/ghl_convos_sync.py (read-only GHL API, no LLM).
   One row per GHL conversation: who, which GHL account, last message, who sent last, how long they have waited on us.
   Only our own sub-account (BEJÚ) alerts after 2 h; a client's account (Ben Kump's) is his own inbox: shown, not ours to answer.
   Registered with side.js through window.BEJU_SIDE_PAGES, so this file loads before side.js. CSP: no inline styles. */
(() => {
"use strict";
let F = "ours", LAST = null;
const hrs = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
const ago = iso => { if (!iso) return "—"; const h = (Date.now() - new Date(iso)) / 36e5; return h < 0.02 ? "just now" : hrs(h) + " ago"; };

async function load(A) {
  const r = await A.sb().from("crm_panels").select("data,updated_at").eq("id", "ghl").maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}
/* 12-19 r3 SIMAS: "same Instantly-style inbox as the Inbox": filters with counts left, conversations in the middle, the chat right.
   The sync keeps only each conversation's LAST message (180 characters), so the right side shows that and links to GHL for the rest. */
const TZ = (window.BEJU_CRM || {}).timezone || "Europe/Vilnius";
const when = iso => iso ? new Date(iso).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const prep = D => (D.rows || []).map(r => ({ ...r, w: r.last_from === "them" && r.last_at && !r.closed ? (Date.now() - new Date(r.last_at)) / 36e5 : 0 }));
function view(d, A) {
  if (!d || !d.data) return `<section class="card sp-card"><p class="mut">No GHL data yet. It arrives with the next sync (every 5 minutes).</p></section>`;
  LAST = d;
  const esc = A.esc, D = d.data, lim = D.alert_after_h || 2, live = prep(D), Q = new URLSearchParams(location.search);
  const others = (D.locations || []).filter(l => !l.ours).map(l => l.name);
  const FL = [["ours", "Our clients (BEJÚ)", r => r.ours], ["waiting", "Waiting on us", r => r.ours && r.w > 0], ["late", `Late, over ${lim} h`, r => r.ours && r.w >= lim],
    ...others.map((n, i) => ["loc" + i, `${n}'s inbox`, r => r.location === n]), ["all", "All", () => true]];
  F = FL.some(([k]) => k === Q.get("f")) ? Q.get("f") : "ours";
  const pick = FL.find(([k]) => k === F)[2], sel = Q.get("t") || "";
  const list = live.filter(pick).sort((a, b) => b.w - a.w || String(b.last_at).localeCompare(String(a.last_at)));
  const late = live.filter(r => r.ours && r.w >= lim);
  const fl = FL.map(([k, l, f]) => `<li><a href="?p=ghl${k === "ours" ? "" : "&amp;f=" + k}" data-hb-p="ghl"${k === "ours" ? "" : ` data-hb-x="f=${k}"`}${k === F ? ' aria-current="page"' : ""}><span>${esc(l)}</span><i class="ssub-n">${live.filter(f).length}</i></a></li>`).join("");
  const row = r => `<li><a class="ib-row r4-ibr${String(r.id) === sel ? " on" : ""}${r.w > 0 ? " in" : ""}" href="?p=ghl${F === "ours" ? "" : "&amp;f=" + F}&amp;t=${esc(encodeURIComponent(r.id))}" data-gh="${esc(r.id)}">
      <span class="ds-avatar" data-c="${[...String(r.id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % 8}">${esc((String(r.name || "").replace(/[^A-Za-z]/g, "")[0] || "?").toUpperCase())}</span>
      <span class="ib-rb"><span class="ib-r1"><b>${esc(r.name || "—")}</b><time>${esc(ago(r.last_at))}</time></span>
      <span class="ib-sub">${esc(r.location)}${r.channel ? " · " + esc(r.channel) : ""}</span>${r.snippet ? `<span class="ib-sn" hidden>${esc(r.snippet)}</span>` : ""}
      <span class="ib-tags">${r.closed ? `<span class="ds-pill" data-tone="neutral">No reply needed</span>` : r.last_from === "them" ? `<span class="ds-pill" data-tone="${r.ours && r.w >= lim ? "risk" : "watch"}">${r.ours ? "Waiting on us" : "They wrote"} · ${hrs(r.w)}</span>` : `<span class="ds-pill" data-tone="ok">We replied</span>`}</span></span></a></li>`;
  return `<div class="ib gh">
    <nav class="ssub ib-f" aria-label="GHL filters"><div class="ssub-c"><b class="ssub-h">${window.BEJU_LOGO ? window.BEJU_LOGO("ghl", 16, false) : ""} GHL chats</b><ul>${fl}</ul>
      <details class="ds-drop r4-info gh-i"><summary aria-label="How this works"><i class="r4-i" aria-hidden="true">i</i></summary><div class="ds-drop-pop"><p>Read-only, from GHL every 5 minutes. Ours alert after ${lim} h without a reply.${others.length ? ` ${esc(others.join(", "))} is the client's own inbox: shown, not ours to answer.` : ""}</p></div></details>
      ${(D.missing || []).length ? `<p class="ib-note gh-miss"><span class="ds-pill" data-tone="watch">Not connected</span> ${esc(D.missing.join("; "))}</p>` : ""}
      ${(D.errors || []).length ? `<p class="ib-note gh-err">Sync error: ${esc(D.errors.join("; "))}</p>` : ""}</div></nav>
    <section class="ib-list" aria-label="GHL conversations">${late.length ? `<p class="gh-alert"><b>${late.map(r => esc(r.name)).join(", ")}</b> ${late.length === 1 ? "has" : "have"} waited over ${lim} h for our reply.</p>` : ""}
      <label class="ds-field r4-find">${window.BEJU_ICON ? window.BEJU_ICON("search") : ""}<input id="gh-q" type="search" placeholder="Find a name, email or message" aria-label="Find a GHL conversation"></label>
      <ul id="gh-ul">${list.length ? list.map(row).join("") : `<li class="rl-empty">No conversations here.</li>`}</ul>
      <p class="rl-foot">${list.length} conversation${list.length === 1 ? "" : "s"}, waiting longest first.</p></section>
    <section class="ib-conv" id="gh-conv" aria-live="polite">${convHtml(live.find(r => String(r.id) === sel), A, lim)}</section>
  </div>`;
}
function convHtml(r, A, lim) {
  if (!r) return `<div class="ds-empty"><i class="ds-ico lg is-plain">${window.BEJU_LOGO ? window.BEJU_LOGO("ghl", 32, false) : ""}</i><b>Pick a conversation</b></div>`;
  const esc = A.esc, link = /^https:\/\//i.test(r.link || "") ? r.link : "";
  return `<header class="ib-ch"><div><h2>${esc(r.name || "—")}</h2><small>${esc(r.location)}${r.channel ? " · " + esc(r.channel) : ""}${r.email ? " · " + esc(r.email) : ""}</small></div>
      <div class="rl-acts">${link ? `<a class="rl-pill" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open in GHL</a>` : ""}</div></header>
    <p class="ib-note">${r.closed ? "No reply needed." : r.last_from === "them" ? `${r.ours ? "Waiting on us" : "They wrote last"} for ${hrs(r.w)}${r.ours && r.w >= lim ? `, over the ${lim} h limit` : ""}.` : "We replied last."}${(r.tags || []).length ? " Tags: " + esc(r.tags.join(", ")) + "." : ""}</p>
    <ol class="ib-msgs" id="gh-msgs" data-conv="${esc(r.id)}" data-name="${esc(r.name || "Them")}"><li class="ib-m ${r.last_from === "them" ? "in" : "out"}"><div class="ib-mh"><b>${r.last_from === "them" ? esc(r.name || "Them") : "Us"}</b><time>${esc(when(r.last_at))}</time></div><p>${esc(r.snippet || "(no text)")}</p></li></ol>
    <p class="rl-foot" id="gh-mfoot">Reading the whole chat…</p>`;
}
/* 12-19 SIMAS: the whole chat, from public.ghl_messages (scripts/ghl_convos_sync.py, every 5 min). Email bodies can be HTML:
   DOMParser turns them into plain text (it runs no scripts), the quoted older mail is cut, and everything is shown with esc(). */
const plain = b => { let t = String(b || ""); if (/<[a-z][\s\S]*>/i.test(t)) t = new DOMParser().parseFromString(t, "text/html").body.textContent || "";
  return t.split(/\n\s*On .{5,120}wrote:\s*\n|\n-{2,} ?Original Message/i)[0].replace(/\n{3,}/g, "\n\n").trim(); };
const GH_MAX = 300;
async function fillMsgs(A) {
  const ol = document.getElementById("gh-msgs"), foot = document.getElementById("gh-mfoot"); if (!ol) return;
  const id = ol.dataset.conv, name = ol.dataset.name;
  const M = await A.sb().from("ghl_messages").select("direction,type,subject,body,at").eq("conversation_id", id).order("at", { ascending: false }).limit(GH_MAX).then(r => r.error ? null : r.data.slice().reverse(), () => null);   // Astra H6: the newest, not the oldest
  if (!document.body.contains(ol) || ol.dataset.conv !== id) return;
  if (!M || !M.length) { if (foot) foot.textContent = M ? "The whole chat is not synced yet (it syncs every 5 min). Showing the last message." : "The whole chat could not be read. Showing the last message."; return; }
  ol.innerHTML = M.map(m => { const inb = m.direction === "inbound";
    return `<li class="ib-m ${inb ? "in" : "out"}"><div class="ib-mh"><b>${inb ? A.esc(name) : "Us"}</b><small>${A.esc(m.type || "")}</small><time>${A.esc(when(m.at))}</time></div>${m.subject ? `<p class="ib-sub"><b>${A.esc(m.subject)}</b></p>` : ""}<p class="ib-body">${A.esc(plain(m.body) || "(no text)")}</p></li>`; }).join("");
  if (foot) foot.textContent = `${M.length >= GH_MAX ? `Newest ${GH_MAX} messages` : `${M.length} message${M.length === 1 ? "" : "s"}`} from GHL, synced every 5 min. Internal notes stay in GHL.`;
}
function wire(A) {
  const root = A.el.querySelector(".ib.gh"); if (!root || !LAST) return;
  const D = LAST.data, lim = D.alert_after_h || 2;
  root.addEventListener("click", ev => { const a = ev.target.closest("a[data-gh]"); if (!a || ev.metaKey || ev.ctrlKey) return; ev.preventDefault(); ev.stopPropagation();
    root.querySelectorAll(".ib-row.on").forEach(x => x.classList.remove("on")); a.classList.add("on");
    const u = new URL(location.href); u.searchParams.set("t", a.dataset.gh); history.replaceState(history.state, "", u);
    const box = document.getElementById("gh-conv"); if (box) { box.innerHTML = convHtml(prep(D).find(r => String(r.id) === a.dataset.gh), A, lim); fillMsgs(A); if (matchMedia("(max-width:760px)").matches) box.scrollIntoView({ block: "start" }); } });
  fillMsgs(A);
  const q = document.getElementById("gh-q");
  q && q.addEventListener("input", () => { const v = q.value.trim().toLowerCase(); root.querySelectorAll("#gh-ul > li").forEach(li => { li.hidden = !!v && !li.textContent.toLowerCase().includes(v); }); });
}
(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).ghl = {
  title: "GHL client chats", head: ["GHL <em class=\"sf\">client chats</em>", "Client chats in GoHighLevel. Who waits on us."],
  src: d => d ? ["GHL API", d.updated_at] : null, load, view, wire
};
})();
