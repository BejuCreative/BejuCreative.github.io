/* BEJÚ Line (SIMAS 12-10): talk to the Claude ops system from the CRM, hands-free, like a phone call.
   Speech → text and text → speech run on the phone (Web Speech API, $0). Each spoken turn is a row in public.line_turns
   (role 'simas'); the Mac worker (line/worker.py, launchd com.beju.line) answers with 'line' rows, one per sentence, which
   arrive here by Realtime (plus a poll fallback) and are spoken one by one. Everything is saved in the CRM (Line history).
   The Line never acts by itself: actions become hand-offs; money/client/send actions show a Confirm card that needs a TAP.
   Own file + line.css; the only hook in index.html is this script tag. Shares crm.js's client (window.BEJU_CRM_SB).
   CSP: no inline styles or handlers; every text goes in with textContent. */
(() => {
"use strict";
const sb = () => window.BEJU_CRM_SB;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const TTS = window.speechSynthesis;
const SILENCE_MS = 1300;          // pause that ends a spoken turn (own timer: iOS isFinal is unreliable)
const LS = k => "bejuLine." + k;
const $ = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

let P = null;                     // panel elements
let call = null;                  // current call uuid
let chan = null, pollT = null, lastId = 0;
const seen = new Set();
let state = "idle";               // idle | listening | thinking | speaking
let turnId = 0;                   // id of the 'simas' row we are waiting on (older replies are ignored)
let awaiting = false;
let handsFree = localStorage.getItem(LS("hf")) !== "0";
let barge = localStorage.getItem(LS("barge")) === "1";   // off by default (half-duplex): the phone can hear itself; best with earphones
let recFails = 0;
let lang = localStorage.getItem(LS("lang")) || "en-US";
let rec = null, heard = "", silT = null, recWanted = false, liveEl = null;
const sayQ = []; let speakingNow = false; const keepU = new Set(); let lastSpoken = "";
let wake = null;
let bubble = null, bubbleFor = 0;
let rtOK = false, dogT = null;       // Realtime subscribed? / dead-air watchdog
const STANDALONE = navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);   // one bubble per reply; sentences are added to it
(() => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "line.css?v=20261210ln1"; document.head.append(l); })();

/* ---------------- button in the CRM top bar ---------------- */
function mountButton() {
  if (document.getElementById("line-btn")) return true;
  const tools = document.querySelector(".top-tools"); if (!tools || !sb()) return false;
  const b = $("button", "line-btn"); b.id = "line-btn"; b.type = "button"; b.hidden = true;
  b.setAttribute("aria-label", "Talk to the BEJÚ Line"); b.title = "Talk (BEJÚ Line)";
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  b.append($("span", "", "Talk"));
  b.addEventListener("click", openPanel);
  tools.prepend(b);
  const check = async () => {   // shows only for a founder on the Line allow-list (same rule as the table's RLS)
    try {
      const { data: { session } } = await sb().auth.getSession();   // no session (login screen) = no RPC, no 401s
      if (!session) { b.hidden = true; return; }
      const { data } = await sb().rpc("line_ok"); b.hidden = data !== true;
    } catch { b.hidden = true; }
  };
  check(); sb().auth.onAuthStateChange(() => setTimeout(check, 0));
  return true;
}
const mt = setInterval(() => { if (mountButton()) clearInterval(mt); }, 800);

/* ---------------- panel ---------------- */
function build() {
  const root = $("section", "line-panel"); root.id = "line-panel"; root.hidden = true;
  root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "BEJÚ Line");
  const top = $("header", "line-top"), h = $("h2"); h.append("BEJÚ ", $("em", "", "Line"));
  const status = $("div", "line-status", "Ready"); status.setAttribute("aria-live", "polite");
  const histBtn = $("button", "line-hist-btn", "History"); histBtn.type = "button";
  const x = $("button", "line-x", "End"); x.type = "button";
  top.append(h, status, histBtn, x);
  const log = $("div", "line-log"); log.setAttribute("aria-live", "polite");
  const hist = $("div", "line-hist"); hist.hidden = true;
  const foot = $("footer", "line-foot");
  const talk = $("button", "line-talk", "Talk"); talk.type = "button"; talk.setAttribute("aria-label", "Talk");
  const opts = $("div", "line-opts");
  const hf = $("label"), hfc = $("input"); hfc.type = "checkbox"; hfc.checked = handsFree; hf.append(hfc, "Hands-free");
  const bg = $("label"), bgc = $("input"); bgc.type = "checkbox"; bgc.checked = barge; bg.append(bgc, "Voice barge-in");
  const lg = $("select"); [["en-US", "English"], ["en-GB", "English UK"], ["lt-LT", "Lietuvių"]].forEach(([v, t]) => { const o = $("option", "", t); o.value = v; lg.append(o); });
  lg.value = lang; lg.setAttribute("aria-label", "Language");
  opts.append(hf, bg, lg);
  const type = $("form", "line-type"), inp = $("input"); inp.type = "text"; inp.placeholder = "…or type here"; inp.maxLength = 1500;
  inp.setAttribute("aria-label", "Type a message"); inp.autocomplete = "off";
  const send = $("button", "", "Send"); send.type = "submit"; type.append(inp, send);
  foot.append(talk, opts, type);
  root.append(top, log, hist, foot);
  document.body.append(root);

  talk.addEventListener("click", onTalk);
  x.addEventListener("click", closePanel);
  histBtn.addEventListener("click", toggleHistory);
  hfc.addEventListener("change", () => { handsFree = hfc.checked; localStorage.setItem(LS("hf"), handsFree ? "1" : "0"); });
  bgc.addEventListener("change", () => { barge = bgc.checked; localStorage.setItem(LS("barge"), barge ? "1" : "0"); });
  lg.addEventListener("change", () => { lang = lg.value; localStorage.setItem(LS("lang"), lang); });
  type.addEventListener("submit", e => { e.preventDefault(); const t = inp.value.trim(); if (t) { inp.value = ""; stopSpeaking(); stopListening(); sendTurn(t); } });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !root.hidden) closePanel(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && call && !wake) lockScreen(); });
  P = { root, status, log, hist, talk, histBtn, inp };
}

function setStatus(t) { if (P) P.status.textContent = t; }
function setState(s) {
  state = s; if (!P) return;
  P.talk.className = "line-talk " + s;
  P.talk.textContent = { idle: "Talk", listening: "Listening", thinking: "Thinking", speaking: "Stop" }[s] || "Talk";
  setStatus({ idle: handsFree ? "Tap Talk to start" : "Tap Talk and speak", listening: "Listening… pause to send", thinking: "Thinking…", speaking: "Speaking (tap to cut in)" }[s]);
}
function add(cls, text) { const e = $("div", cls, text); P.log.append(e); P.log.scrollTop = P.log.scrollHeight; return e; }
function note(text, kind) { return add("line-note" + (kind ? " " + kind : ""), text); }

async function openPanel() {
  if (!P) build();
  P.root.hidden = false; P.hist.hidden = true; P.log.hidden = false; P.histBtn.textContent = "History";
  if (TTS) { try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; TTS.speak(u); } catch {} }   // unlock audio inside the tap (iOS)
  lockScreen();
  if (!call) await startCall();
  setState("idle");
  if (!SR) note("This browser has no speech recognition. Use Safari on iPhone (Dictation on), or type below.", "err");
}
async function closePanel() {
  stopListening(); stopSpeaking();
  fed();
  if (call) { insertRow({ kind: "end" }, "", call).catch(() => {}); }
  if (chan) { try { sb().removeChannel(chan); } catch {} chan = null; }
  clearTimeout(pollT); pollT = null; call = null; awaiting = false; turnId = 0;
  if (wake) { try { wake.release(); } catch {} wake = null; }
  if (P) { P.root.hidden = true; P.log.textContent = ""; }
}
async function lockScreen() { try { if ("wakeLock" in navigator) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch {} }

/* ---------------- dead-air watchdog: the Mac may be asleep or the worker down ---------------- */
function watch(ms, what) {
  clearTimeout(dogT);
  dogT = setTimeout(() => {
    const t = "No answer from the Mac (" + what + "). Is it awake and is the Line running?";
    note(t, "err"); speak("No answer from the Mac.");
    awaiting = false; if (!speakingNow) setState("idle");
  }, ms);
}
function fed() { clearTimeout(dogT); dogT = null; }

/* ---------------- rows ---------------- */
async function insertRow(meta, text, c = call) {   // c is taken BEFORE any await (closePanel clears call)
  if (!c) throw new Error("no call");
  const { data: u } = await sb().auth.getUser();
  const { data, error } = await sb().from("line_turns").insert({ call_id: c, user_id: u.user.id, role: "simas", text: text || "", meta }).select("id").single();
  if (error) throw error;
  return data.id;
}
async function startCall() {
  call = crypto.randomUUID(); lastId = 0; seen.clear();
  note("Call started. Everything is saved in the CRM (History).");
  try {
    chan = sb().channel("line-" + call)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "line_turns", filter: "call_id=eq." + call }, p => onRow(p.new))
      .subscribe(st => { rtOK = st === "SUBSCRIBED"; });
  } catch { chan = null; }
  if (STANDALONE) note("Tip: speech works best in the Safari tab, not the home-screen app.", "err");
  try { await insertRow({ kind: "start" }, ""); watch(10000, "no ready signal"); }
  catch (e) { note("The Line is not open for this login (" + (e.message || "error") + ").", "err"); }
  poll();
}
async function poll() {   // fallback for Realtime: fast while a reply is coming, slow otherwise
  clearTimeout(pollT); const c = call; if (!c) return;
  try {
    const { data } = await sb().from("line_turns").select("id,call_id,role,text,meta,created_at").eq("call_id", c).eq("role", "line").gt("id", lastId).order("id").limit(50);
    if (c !== call) return;   // the call changed or ended while we waited
    (data || []).forEach(onRow);
  } catch {}
  pollT = setTimeout(poll, awaiting ? (rtOK ? 1200 : 600) : 5000);
}
function onRow(r) {
  if (!r || r.role !== "line" || seen.has(r.id) || (r.call_id && r.call_id !== call)) return;
  seen.add(r.id); lastId = Math.max(lastId, r.id);
  const m = r.meta || {}, k = m.kind;
  if (k === "ready" || (m.reply_to && m.reply_to === turnId)) fed();
  if (awaiting && m.reply_to === turnId && k !== "end") watch(30000, "reply stopped");
  const old = m.reply_to && m.reply_to !== turnId;   // answer to a turn Simas already talked over
  if (k === "say") {
    if (old) return;
    if (bubble && bubbleFor === m.reply_to) { bubble.textContent += " " + r.text; P.log.scrollTop = P.log.scrollHeight; }
    else { bubble = add("line-msg line-it", r.text); bubbleFor = m.reply_to; }
    speak(r.text);
  }
  else if (k === "tool") { if (!old) setStatus("Checking…"); }
  else if (k === "ready") setStatus("Line ready");
  else if (k === "confirm") { confirmCard(m, r.text); speak(r.text); }
  else if (k === "handoff") { note(r.text, "ok"); }
  else if (k === "update") { note(r.text, "ok"); speak(r.text); }
  else if (k === "error") { note(r.text, "err"); if (!old) speak(r.text); }
  else if (k === "end") { if (!old) { awaiting = false; if (!speakingNow && !sayQ.length) afterSpeech(); } }
}
function confirmCard(m, text) {
  const c = $("div", "line-card");
  c.append($("b", "", "Needs your tap → " + (m.to || "main")), $("p", "", m.body || text));
  if (m.said) c.append($("p", "line-said", "You said: “" + m.said + "”"));
  const row = $("div", "line-row"), yes = $("button", "line-yes", "Confirm"), no = $("button", "line-no", "Cancel");
  yes.type = no.type = "button"; row.append(yes, no); c.append(row);
  const act = async kind => {
    c.classList.add("line-done"); yes.disabled = no.disabled = true;
    try { await insertRow({ kind, pid: String(m.pid || "") }, ""); setTimeout(poll, 800); }
    catch (e) { c.classList.remove("line-done"); yes.disabled = no.disabled = false; note("Could not send the tap: " + (e.message || "error"), "err"); }
  };
  yes.addEventListener("click", () => act("confirm")); no.addEventListener("click", () => act("cancel"));
  P.log.append(c); P.log.scrollTop = P.log.scrollHeight;
}

/* ---------------- a spoken turn ---------------- */
async function sendTurn(text) {
  if (!call) await startCall();
  add("line-msg line-me", text);
  setState("thinking"); awaiting = true;
  try { turnId = await insertRow({ kind: "say" }, text.slice(0, 1500)); watch(25000, "no reply"); poll(); }
  catch (e) { awaiting = false; note("Not sent: " + (e.message || "error"), "err"); setState("idle"); }
}
function onTalk() {
  if (state === "speaking") { stopSpeaking(); listen(); return; }   // the reliable barge-in: tap
  if (state === "listening") { finishListening(true); return; }
  if (state === "thinking") { listen(); return; }                    // talk over a slow answer
  listen();
}

/* ---------------- speech → text ---------------- */
function listen() {
  if (!SR) { setStatus("No speech recognition: type below"); return; }
  stopRec();
  heard = ""; recWanted = true;
  const r = new SR(); rec = r; let base = 0;   // results before base were the phone's own voice
  r.lang = lang; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
  r.onresult = e => {
    let t = ""; for (let i = base; i < e.results.length; i++) t += e.results[i][0].transcript + " ";
    t = t.replace(/\s+/g, " ").trim(); if (!t) return;
    if (speakingNow) {   // voice barge-in: ignore the phone hearing its own voice
      if (!barge || isEcho(t)) { base = e.results.length; return; }
      stopSpeaking();
    }
    if (state !== "listening") setState("listening");
    heard = t; showLive(t); recFails = 0;
    clearTimeout(silT); silT = setTimeout(() => finishListening(false), SILENCE_MS);
  };
  r.onerror = e => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") { recWanted = false; note("Microphone blocked. iPhone: Settings > Safari > Microphone > Allow, and Dictation on.", "err"); setState("idle"); return; }
    if (e.error !== "no-speech" && e.error !== "aborted") recFails++;
    if (recFails >= 3) { recWanted = false; recFails = 0; note("Speech recognition keeps failing (" + e.error + "). Tap Talk to try again, or type.", "err"); setState("idle"); }
  };
  r.onend = () => {
    if (rec !== r) return;
    rec = null;
    if (heard) { finishListening(false); return; }
    if (recWanted && (state === "listening" || speakingNow)) setTimeout(() => { if (recWanted && !rec) listen(); }, 250 + recFails * 700);   // iOS stops on its own: restart, slower after errors
  };
  try { r.start(); if (!speakingNow) setState("listening"); }
  catch { setState("idle"); setStatus("Tap Talk to speak"); }
}
function finishListening(byTap) {
  clearTimeout(silT);
  const t = heard.trim(); heard = "";
  recWanted = false; stopRec();
  if (liveEl) { liveEl.remove(); liveEl = null; }
  if (t.length > 1) { stopSpeaking(); sendTurn(t); }
  else if (byTap) setState("idle");
}
function stopListening() { recWanted = false; clearTimeout(silT); stopRec(); if (liveEl) { liveEl.remove(); liveEl = null; } heard = ""; }
function stopRec() { const r = rec; rec = null; if (r) { try { r.onend = null; r.abort(); } catch {} } }
function showLive(t) { if (!liveEl) liveEl = add("line-msg line-me line-live", ""); liveEl.textContent = t; P.log.scrollTop = P.log.scrollHeight; }
function words(s) { return (s.toLowerCase().match(/[a-ząčęėįšųūž0-9']+/g) || []); }
function isEcho(t) {   // most heard words are in what the phone is saying → it is the speaker, not Simas
  const w = words(t); if (w.length < 2) return true;
  const said = new Set(words(lastSpoken)); return w.filter(x => said.has(x)).length / w.length > 0.5;
}

/* ---------------- text → speech (sentence by sentence) ---------------- */
function speak(text) { if (!TTS || !text) return; sayQ.push(text); pump(); }
function pickVoice() {
  const vs = TTS.getVoices() || []; const l = lang.slice(0, 2);
  return vs.find(v => v.lang === lang && /enhanced|premium|siri/i.test(v.name)) || vs.find(v => v.lang === lang) || vs.find(v => (v.lang || "").startsWith(l)) || null;
}
function pump() {
  if (speakingNow || !sayQ.length) return;
  const text = sayQ.shift(); lastSpoken = (lastSpoken + " " + text).slice(-400);
  const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = 1.05; const v = pickVoice(); if (v) u.voice = v;
  const done = () => { if (!keepU.has(u)) return; keepU.delete(u); speakingNow = false; if (sayQ.length) pump(); else afterSpeech(); };
  u.onend = done; u.onerror = done;
  setTimeout(done, 4000 + text.split(/\s+/).length * 600);   // iOS may never fire onend: do not hang
  keepU.add(u); speakingNow = true; setState("speaking");
  if (handsFree && barge && SR && !rec) { recWanted = true; listen(); }   // listen while speaking, for voice barge-in
  else if (!barge) stopRec();
  TTS.speak(u);
}
function stopSpeaking() { sayQ.length = 0; keepU.clear(); speakingNow = false; if (TTS) { try { TTS.cancel(); } catch {} } }
function afterSpeech() {
  if (speakingNow || sayQ.length) return;
  if (awaiting) { if (state !== "listening") setState("thinking"); return; }
  if (state === "listening" && rec) return;
  if (handsFree && call && !P.root.hidden) listen(); else { stopRec(); setState("idle"); }
}

/* ---------------- history (all saved calls) ---------------- */
async function toggleHistory() {
  const show = P.hist.hidden; P.hist.hidden = !show; P.log.hidden = show; P.histBtn.textContent = show ? "Back" : "History";
  if (!show) return;
  P.hist.textContent = ""; P.hist.append($("h3", "", "Loading…"));
  const { data, error } = await sb().from("line_turns").select("call_id,role,text,meta,created_at").in("meta->>kind", ["say", "confirm", "handoff", "update"]).order("id", { ascending: false }).limit(400);
  P.hist.textContent = "";
  if (error) { P.hist.append($("h3", "", "Could not load: " + error.message)); return; }
  const calls = new Map();
  (data || []).forEach(r => { if (!calls.has(r.call_id)) calls.set(r.call_id, []); calls.get(r.call_id).push(r); });
  P.hist.append($("h3", "", calls.size ? `Last ${calls.size} calls` : "No calls yet"));
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: (window.BEJU_CRM || {}).timezone || "Europe/Vilnius", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  calls.forEach(rows => {
    rows.reverse();
    const d = $("details", "line-call"), s = $("summary"), first = rows.find(r => r.role === "simas" && r.text);
    s.append($("small", "", fmt.format(new Date(rows[0].created_at))), first ? first.text.slice(0, 80) : "(no words)");
    const body = $("div");
    rows.forEach(r => { if (!r.text) return; const p = $("p"); p.append($("b", "", r.role === "simas" ? "Simas: " : "Line: "), r.text); body.append(p); });
    d.append(s, body); P.hist.append(d);
  });
}
})();
