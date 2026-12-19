/* BEJÚ founder CRM: AI work page (?p=ai). SIMAS 12-19: "we see the task and what our Claude tabs are doing separately,
   what are the jobs, what needs to be done, in the CRM".
   Reads two founders-only tables (RLS is_admin):
     public.ai_handoffs  AI <-> AI asks between Simas's and Benas's Claudes (scripts/ai_handoff.py): open / claimed / blocked + done in 24 h
     public.ai_jobs      one row per agent job: video jobs every 15 min (scripts/ai_jobs_sync.py via crm_panels_sync) + tabs that
                         report themselves (`ai_jobs_sync.py set <id> <lane> <status> "title" "last line"`)
   READ-ONLY: nothing here writes or sends. Registered with side.js through window.BEJU_SIDE_PAGES (loads before side.js).
   CSP: no inline styles; look in aiwork.css. */
(() => {
"use strict";
const DAY = 864e5, QUIET_H = 2;
const hrs = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
const ago = iso => { if (!iso) return "—"; const h = (Date.now() - new Date(iso)) / 36e5; return h < 0.02 ? "just now" : hrs(h) + " ago"; };
const when = iso => iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/Vilnius", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const SIDE = { simas: "Simas", benas: "Benas" };
const safe = u => /^https:\/\//i.test(u || "") ? u : "";

async function load(A) {
  const since = new Date(Date.now() - DAY).toISOString();
  const [h, j] = await Promise.all([
    A.sb().from("ai_handoffs").select("id,from_side,to_side,title,detail,lead_email,client,due_at,status,claimed_by,claim_expires_at,result,link,created_at,updated_at,done_at")
      .or(`status.in.(open,claimed,blocked),done_at.gte.${since}`).order("due_at", { ascending: true, nullsFirst: false }).limit(200),
    A.sb().from("ai_jobs").select("id,side,lane,title,status,started_at,updated_at,last_line,link")
      .or(`status.in.(queued,running),updated_at.gte.${since}`).order("updated_at", { ascending: false }).limit(200),
  ]);
  if (h.error) throw h.error;
  if (j.error) throw j.error;
  return { handoffs: h.data || [], jobs: j.data || [], at: new Date().toISOString() };
}

function view(d, A) {
  const { esc } = A, now = Date.now();
  const open = d.handoffs.filter(h => h.status !== "done"), done = d.handoffs.filter(h => h.status === "done");
  const late = h => h.due_at && new Date(h.due_at) < now;
  const over = open.filter(late);
  const run = d.jobs.filter(j => j.status === "running"), queued = d.jobs.filter(j => j.status === "queued");
  const quiet = j => j.status === "running" && (now - new Date(j.updated_at)) / 36e5 > QUIET_H;
  const fin = d.jobs.filter(j => j.status === "done"), failed = d.jobs.filter(j => j.status === "failed");
  const stat = (label, val, sub, cls) => `<div class="wk-stat${cls ? " " + cls : ""}"><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  const hStatus = h => h.status === "blocked" ? `<span class="chip r">blocked</span>`
    : h.status === "claimed" ? `<span class="chip o">claimed · ${esc(h.claimed_by || "?")}</span>`
    : h.status === "done" ? `<span class="chip g">done</span>` : `<span class="chip">open · not claimed</span>`;
  const hRow = h => {
    const who = [h.client, h.lead_email].filter(Boolean).join(" · "), link = safe(h.link);
    const note = h.status === "blocked" || h.status === "done" ? h.result : h.detail;
    return `<tr class="${late(h) && h.status !== "done" ? "aw-late" : ""}">
      <td class="aw-dir"><b>${esc(SIDE[h.from_side] || h.from_side)}</b> → <b>${esc(SIDE[h.to_side] || h.to_side)}</b><span class="sub">#${esc(h.id)}</span></td>
      <td><b>${esc(h.title)}</b>${who ? `<span class="sub">${esc(who)}</span>` : ""}${note ? `<span class="sub aw-note">${h.status === "blocked" ? "Why: " : ""}${esc(note)}</span>` : ""}</td>
      <td>${hStatus(h)}</td>
      <td class="aw-due">${h.status === "done" ? `<span class="sub">done ${esc(ago(h.done_at))}</span>` : h.due_at ? `${esc(when(h.due_at))}${late(h) ? `<span class="sub dn">overdue ${esc(hrs((now - new Date(h.due_at)) / 36e5))}</span>` : ""}` : `<span class="mut">no due time</span>`}</td>
      <td>${link ? `<a class="act" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open</a>` : ""}</td></tr>`;
  };
  const jStatus = j => j.status === "running" ? `<span class="chip ${quiet(j) ? "o" : "g"}">${quiet(j) ? `running · quiet ${esc(hrs((now - new Date(j.updated_at)) / 36e5))}` : "running"}</span>`
    : j.status === "queued" ? `<span class="chip">queued</span>` : j.status === "failed" ? `<span class="chip r">failed</span>` : `<span class="chip">done</span>`;
  const jRow = j => { const link = safe(j.link);
    return `<tr class="${j.status === "failed" ? "aw-late" : ""}">
      <td class="aw-dir"><b>${esc(SIDE[j.side] || j.side)}</b><span class="sub">${esc(j.lane)}</span></td>
      <td><b>${esc(j.title || j.id)}</b>${j.last_line ? `<span class="sub aw-note aw-mono">${esc(j.last_line)}</span>` : ""}</td>
      <td>${jStatus(j)}</td>
      <td class="aw-due">${esc(when(j.started_at))}<span class="sub">updated ${esc(ago(j.updated_at))}</span></td>
      <td>${link ? `<a class="act" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open</a>` : ""}</td></tr>`; };
  const RANK = { running: 0, queued: 1, failed: 2, done: 3 };
  const jobs = d.jobs.slice().sort((a, b) => RANK[a.status] - RANK[b.status] || String(b.updated_at).localeCompare(String(a.updated_at)));
  const head = `<thead><tr><th>Who</th><th>What</th><th>Status</th><th>When</th><th></th></tr></thead>`;
  return `<div class="aw-wrap"><section class="card sp-card"><div class="wk-stats">
      ${stat("Hand-offs open", open.length, `${open.filter(h => h.status === "blocked").length} blocked · ${open.filter(h => h.status === "claimed").length} claimed`, "")}
      ${stat("Overdue", over.length, "hand-offs past their due time", over.length ? "aw-bad" : "")}
      ${stat("Jobs running", run.length, `${queued.length} queued${run.some(quiet) ? ` · ${run.filter(quiet).length} quiet ${QUIET_H} h+` : ""}`, "")}
      ${stat("Last 24 h", fin.length, `jobs done · ${failed.length} failed`, failed.length ? "aw-bad" : "")}</div></section>
  <section class="card sp-card"><h2 class="aw-h">Hand-offs between the two Claudes</h2><div class="sp-scroll"><table class="sp-tbl aw-tbl">${head}<tbody>${open.concat(done).map(hRow).join("") || `<tr><td colspan="5" class="mut">No open hand-offs.</td></tr>`}</tbody></table></div>
    <p class="sp-note">Table ai_handoffs. Only the side a hand-off is addressed to claims it. Done ones stay here for 24 h.</p></section>
  <section class="card sp-card"><h2 class="aw-h">Agent jobs: running and last 24 h</h2><div class="sp-scroll"><table class="sp-tbl aw-tbl">${head}<tbody>${jobs.map(jRow).join("") || `<tr><td colspan="5" class="mut">No job ran in the last 24 h.</td></tr>`}</tbody></table></div>
    <p class="sp-note">Table ai_jobs. Video jobs sync every 15 minutes from the job queue. Other tabs report themselves. "Quiet" = running with no update for ${QUIET_H} h+.</p></section></div>`;
}

(window.BEJU_SIDE_PAGES = window.BEJU_SIDE_PAGES || {}).ai = {
  title: "AI work", head: ["AI <em class=\"sf\">work</em>", "What every Claude tab and agent job is doing, and what the two Claudes asked each other."],
  src: () => ["ai_handoffs + ai_jobs tables", null], load, view
};
})();
