/* BEJÚ founder CRM: "Got a Short in the last 24 hours", one block on Today (Hub 12-22, for Benas's side). Both sides, people drop off by themselves.
   Reads crm_fresh_shorts() (founders only). The WhatsApp button only opens wa.me with a message already typed: the founder presses send.
   Nothing here sends anything. "Sent?" writes one line on the lead's timeline (touches), only on Yes. Loads before ops.js. CSP: no inline styles. */
(() => {
"use strict";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TZ = (window.BEJU_CRM || {}).timezone || "Europe/Vilnius", H = 36e5, SHOW = 5, KEY = "beju-wa-ask";
const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const ago = t => { const m = Math.max(0, Math.floor((Date.now() - new Date(t)) / 6e4)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`; };
const hm = t => new Date(t).toLocaleString("en-GB", { timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit" });
const size = n => n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace(/\.0$/, "")}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, "")}k` : String(n);
/* only a number that says its country itself (+ or 00) gets a link; the country is never guessed */
const waNumber = p => { const s = String(p || "").trim(), d = s.replace(/\D/g, "").replace(/^00/, ""); return /^(\+|00)/.test(s) && /^[1-9]\d{7,14}$/.test(d) ? d : ""; };
const first = n => { const w = String(n || "").replace(/^\s*(dr|mr|mrs|ms|prof|coach)\.?\s+/i, "").trim().split(/[\s,(]+/)[0] || ""; return /^[\p{L}][\p{L}'’-]+$/u.test(w) ? w : ""; };
const text = (lead, me) => `Hi${first(lead) ? ` ${first(lead)}` : ""}, it's ${me} from BEJÚ Creative. Your Short is ready. Did you get a chance to watch it?`;
const mem = () => { try { const o = JSON.parse(localStorage.getItem(KEY)) || {}; return Object.fromEntries(Object.entries(o).filter(([, t]) => Date.now() - t < 24 * H)); } catch { return {}; } };
const keep = (e, on) => { const o = mem(); if (on) o[e] = Date.now(); else delete o[e]; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} };
/* what they do: their own words, else the show line without their name again ("Ann (YouTube, cooking)" -> "YouTube, cooking") */
const about = r => { if (r.sells) return cut(r.sells, 60); let t = String(r.show || "").trim(); const n = String(r.name || "").trim(); if (n && t.toLowerCase().startsWith(n.toLowerCase())) t = t.slice(n.length).replace(/^[\s:·,-]+/, ""); const m = /^\(([^()]*)\)$/.exec(t); return cut(m ? m[1] : t, 60); };
/* why there is no WhatsApp button, or "" when there is one */
function why(r, me) {
  return r.client ? "Client" : r.hold ? "On hold" : r.said_no || r.call_state === "no" ? "Said no" : r.call_state === "booked" ? `Call booked ${hm(r.call_at)}` : r.answered_at ? "Answered by email"
    : !r.phone ? "" : !r.wa_ok ? "Didn't tick WhatsApp: call instead" : !waNumber(r.phone) ? "No country code: no WhatsApp link" : !/^(Simas|Benas)$/.test(me) ? "Sign in as a founder for WhatsApp" : "";
}
function row(r, me, ask) {
  const no = why(r, me), wa = r.phone && !no, id = encodeURIComponent("lead:" + r.email), tel = r.phone ? String(r.phone).replace(/[^\d+]/g, "") : "";
  const facts = [r.subs ? `${size(+r.subs)} subscribers` : "size not known", about(r)].filter(Boolean).join(" · ");
  const act = r.wa_sent ? `<small>WhatsApp sent ${esc(hm(r.wa_sent.at))}${r.wa_sent.by ? ` by ${esc(r.wa_sent.by)}` : ""}</small>`
    : wa && ask[r.email] ? `<span class="fsh-ask" role="group" aria-label="Did you send it?"><b>Sent?</b><button type="button" class="ds-btn sm is-primary" data-fr-yes="${esc(r.email)}">Yes</button><button type="button" class="ds-btn sm" data-fr-no="${esc(r.email)}">No</button></span>`
    : wa ? `<a class="ds-btn sm" href="https://wa.me/${waNumber(r.phone)}?text=${encodeURIComponent(text(r.name, me))}" target="_blank" rel="noopener noreferrer" data-fr-wa="${esc(r.email)}">WhatsApp</a><small>Said yes to WhatsApp</small>` : no && (r.phone || r.client || r.hold || no === "Said no" || r.call_state === "booked") ? `<small>${esc(no)}</small>` : "";   // "Answered by email" says nothing new without a number
  return `<li class="fsh-r${r.waiting ? " is-wait" : ""}"><a class="fsh-m" href="?p=job&amp;id=${id}" data-hb-p="job" data-hb-x="id=${id}"><b>${esc(cut(r.name, 40))}</b><span>${esc(facts)}</span></a>
    <span class="fsh-e"><b class="fsh-a${r.waiting ? " is-wait" : r.answered_at ? " is-yes" : ""}">${r.waiting ? "Answered, reply now" : r.answered_at ? "Answered" : "No answer yet"}</b><small>${esc(ago(r.delivered_at))} ago · ${esc(r.owner || "no owner")}</small></span>
    ${r.phone || act ? `<span class="fsh-p">${r.phone ? `<a href="tel:${esc(tel)}">${esc(r.phone)}</a>` : ""}${act}</span>` : ""}</li>`;
}
function tile(rows, me) {
  if (!Array.isArray(rows)) return `<section class="ds-card fsh"><h2>Got a Short in the last 24 hours</h2><p class="fsh-n">This list could not be read. Refresh the page.</p></section>`;
  const L = rows.filter(r => Date.now() - new Date(r.delivered_at) < 24 * H); if (!L.length) return "";
  const ask = mem(), w = L.filter(r => r.waiting).length, a = L.filter(r => r.answered_at).length, li = x => x.map(r => row(r, me, ask)).join("");
  return `<section class="ds-card fsh"><header><h2>Got a Short in the last 24 hours <span class="ds-count">${L.length}</span></h2><p class="fsh-n">${a} answered${w ? `, <b>${w} waiting for our reply</b>` : ""}</p></header>
    <ul class="fsh-l">${li(L.slice(0, SHOW))}</ul>${L.length > SHOW ? `<details class="fsh-more"><summary>Show ${L.length - SHOW} more</summary><ul class="fsh-l">${li(L.slice(SHOW))}</ul></details>` : ""}</section>`;
}
let ROWS = null, ME = "", BUSY = false;
const draw = (rows, me) => { ROWS = rows; ME = me || ""; return tile(rows, ME); };
function paint() { const el = document.querySelector(".fsh"); if (!el) return; const o = el.querySelector("details"), open = o && o.open, b = document.createElement("div"); b.innerHTML = tile(ROWS, ME); if (!b.firstElementChild) return el.remove();
  const d = b.querySelector("details"); if (d) d.open = !!open; el.replaceWith(b.firstElementChild); }
document.addEventListener("click", async ev => {
  const t = ev.target.closest && ev.target.closest("[data-fr-wa],[data-fr-yes],[data-fr-no]"); if (!t || !Array.isArray(ROWS)) return;
  if (t.dataset.frWa) { keep(t.dataset.frWa, true); setTimeout(paint, 400); return; }   // the link opens by itself; then we ask
  if (t.dataset.frNo) { keep(t.dataset.frNo, false); paint(); return; }
  if (BUSY) return; BUSY = true; t.disabled = true;
  const A = window.BEJU_CRM_API, e = t.dataset.frYes, r = ROWS.find(x => x.email === e), at = new Date().toISOString();
  try {
    const { error } = await A.sb().from("touches").insert({ lead_email: e, kind: "dm", direction: "out", at, status: "done", actor: ME, source: "whatsapp", ref: `wa-short:${String(r && r.delivered_at).slice(0, 10)}`, summary: "WhatsApp: asked if they watched their Short" });
    if (error && error.code !== "23505") throw error;   // 23505 = already on the timeline
    keep(e, false); if (r) r.wa_sent = { at, by: ME }; paint(); A.toast("Saved on their timeline");
  } catch { t.disabled = false; A.toast("Not saved. Check your connection and tap Yes again."); } finally { BUSY = false; }
});
window.BEJU_FRESH = { draw, _t: { waNumber, text, first, why, size } };
})();
