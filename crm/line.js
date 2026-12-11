/* BEJÚ Line (SIMAS 12-10, v2 12-11): talk to the Claude ops system from the CRM, hands-free, like a phone call.
   Speech → text runs on the phone (Web Speech API, $0). Each spoken turn is a row in public.line_turns (role 'simas'); the
   Mac worker (line/worker.py, launchd com.beju.line) answers with 'line' rows, one per sentence, which arrive here by
   Realtime (plus a poll fallback). v2: each sentence row carries a voice clip made on the Mac (Kokoro, a natural neural
   voice, base64 MP3 in the row's `audio`); the phone plays the clips in order. No clip, or a clip that fails or is late →
   the best installed iPhone voice (Premium/Enhanced first). The voice picker chooses a Mac voice or an iPhone voice.
   The Line never acts by itself: actions become hand-offs; money/client/send actions show a Confirm card that needs a TAP.
   Own file + line.css; the only hooks in index.html are this script tag and media-src blob: in the CSP (clips play from
   blob: URLs). Shares crm.js's client (window.BEJU_CRM_SB). CSP: no inline styles or handlers; all text via textContent. */
(() => {
"use strict";
const sb = () => window.BEJU_CRM_SB;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const TTS = window.speechSynthesis;
const SILENCE_MS = 1500;          // pause that ends a spoken turn (own timer: iOS isFinal is unreliable). SIMAS 12-11: ~1.5 s
const AFTER_SPEECH_MS = 300;      // wait after the phone stops talking before the mic opens (no echo of its own tail)
const IDLE_LISTEN_MS = 90000;     // hands-free: stop listening after 90 s of nothing heard (battery); Talk starts again
const CLIP_WAIT_MS = 1500;        // a clip that is not here by then → the iPhone voice speaks that sentence
const MAC_VOICES = [["af_heart", "Heart · US, warm (Mac)"], ["am_michael", "Michael · US, calm (Mac)"], ["bf_emma", "Emma · UK (Mac)"], ["bm_george", "George · UK (Mac)"]];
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
let voicePick = localStorage.getItem(LS("voice")) || "af_heart";   // a Mac voice id, or "dev:<voiceURI>" for an iPhone voice
let rec = null, heard = "", kept = "", silT = null, recWanted = false, liveEl = null, listenSince = 0, lastHeardAt = 0;
const sayQ = []; let speakingNow = false; let lastSpoken = ""; let playTok = 0;
let player = null, playerURL = null;
let wake = null;
let bubble = null, bubbleFor = 0;
let rtOK = false, dogT = null, idleT = null;       // Realtime subscribed? / dead-air watchdog / hands-free idle stop
let tEnd = 0, measured = false;   // end of Simas's speech (last word heard) → first sound, shown in the status line
const STANDALONE = navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
(() => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "line.css?v=20261211gl1"; document.head.append(l); })();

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
  const bgl = $("div", "line-bg"); bgl.setAttribute("aria-hidden", "true");   // gl1: living colour background (CSS only)
  ["b1", "b2", "b3", "b4"].forEach(b => bgl.append($("i", "line-blob " + b)));
  const top = $("header", "line-top"), h = $("h2"); h.append("BEJÚ ", $("em", "", "Line"));
  const status = $("div", "line-status", "Ready"); status.setAttribute("aria-live", "polite");
  const histBtn = $("button", "line-hist-btn", "History"); histBtn.type = "button";
  const x = $("button", "line-x", "End"); x.type = "button";
  const title = $("div", "line-title"); title.append(h, status);
  top.append(title, histBtn, x);
  const log = $("div", "line-log"); log.setAttribute("aria-live", "polite");
  const hist = $("div", "line-hist"); hist.hidden = true;
  const foot = $("footer", "line-foot");
  const stateEl = $("div", "line-state", "Tap Talk"); stateEl.setAttribute("aria-hidden", "true");
  const talk = $("button", "line-talk", "Talk"); talk.type = "button"; talk.setAttribute("aria-label", "Talk");
  const opts = $("div", "line-opts");
  const hf = $("label"), hfc = $("input"); hfc.type = "checkbox"; hfc.checked = handsFree; hf.append(hfc, "Hands-free");
  const bg = $("label"), bgc = $("input"); bgc.type = "checkbox"; bgc.checked = barge; bg.append(bgc, "Voice barge-in");
  const lg = $("select"); [["en-US", "English"], ["en-GB", "English UK"], ["lt-LT", "Lietuvių"]].forEach(([v, t]) => { const o = $("option", "", t); o.value = v; lg.append(o); });
  lg.value = lang; lg.setAttribute("aria-label", "Language");
  const vs = $("select", "line-voice"); vs.setAttribute("aria-label", "Voice");
  opts.append(hf, bg, lg, vs);
  const type = $("form", "line-type"), inp = $("input"); inp.type = "text"; inp.placeholder = "…or type here"; inp.maxLength = 1500;
  inp.setAttribute("aria-label", "Type a message"); inp.autocomplete = "off";
  const send = $("button", "", "Send"); send.type = "submit"; type.append(inp, send);
  const orb = $("div", "line-orb"), rings = $("div", "line-rings");   // gl1: glass orb = colour core + rings behind the real button
  rings.setAttribute("aria-hidden", "true"); rings.append($("i", "line-ring r1"), $("i", "line-ring r2"), $("i", "line-ring r3"));
  const core = $("i", "line-core"); core.setAttribute("aria-hidden", "true");
  orb.append(rings, core, talk);
  const dock = $("div", "line-dock"); dock.append(opts, type);
  foot.append(stateEl, orb, dock);
  root.append(bgl, top, log, hist, foot);
  document.body.append(root);

  talk.addEventListener("click", onTalk);
  x.addEventListener("click", closePanel);
  histBtn.addEventListener("click", toggleHistory);
  hfc.addEventListener("change", () => { handsFree = hfc.checked; localStorage.setItem(LS("hf"), handsFree ? "1" : "0"); });
  bgc.addEventListener("change", () => { barge = bgc.checked; localStorage.setItem(LS("barge"), barge ? "1" : "0"); });
  lg.addEventListener("change", () => { lang = lg.value; localStorage.setItem(LS("lang"), lang); fillVoices(); });
  vs.addEventListener("change", () => { voicePick = vs.value; localStorage.setItem(LS("voice"), voicePick); unlockAudio(); preview(); });
  type.addEventListener("submit", e => { e.preventDefault(); const t = inp.value.trim(); if (t) { inp.value = ""; unlockAudio(); stopSpeaking(); stopListening(); tEnd = performance.now(); sendTurn(t); } });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !root.hidden) closePanel(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && call && !wake) lockScreen(); });
  P = { root, status, log, hist, talk, histBtn, inp, vs, stateEl, orb };
  fillVoices();
  if (TTS && "onvoiceschanged" in TTS) TTS.addEventListener("voiceschanged", fillVoices);
}

function setStatus(t) { if (P) P.status.textContent = t; }
function setState(s) {
  state = s; if (!P) return;
  P.talk.className = "line-talk " + s; P.root.dataset.state = s;
  P.talk.textContent = { idle: "Talk", listening: "Send", thinking: "Talk", speaking: "Stop" }[s] || "Talk";
  P.stateEl.className = "line-state " + s;
  P.stateEl.textContent = { idle: "Tap Talk", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking" }[s] || "";
  setStatus({ idle: handsFree ? "Tap Talk to start" : "Tap Talk and speak", listening: "Listening… pause to send", thinking: "Thinking…", speaking: "Speaking (tap Stop to cut in)" }[s]);
}
let lvlT = null;
function level() {   // gl1: the orb rings swell with each word the recognizer hears (no extra mic stream: iOS gives it to speech)
  if (!P) return; P.orb.style.setProperty("--lvl", "1");
  clearTimeout(lvlT); lvlT = setTimeout(() => P.orb.style.setProperty("--lvl", "0"), 170);
}
function audible(on) { if (P) P.root.dataset.audio = on ? "on" : ""; }   // gl1: speaking rings run faster while sound plays
function add(cls, text) { const e = $("div", cls, text); P.log.append(e); P.log.scrollTop = P.log.scrollHeight; return e; }
function note(text, kind) { return add("line-note" + (kind ? " " + kind : ""), text); }

async function openPanel() {
  if (!P) build();
  P.root.hidden = false; P.hist.hidden = true; P.log.hidden = false; P.histBtn.textContent = "History";
  unlockAudio(); fillVoices();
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
    note(t, "err"); speak({ text: "No answer from the Mac." });
    awaiting = false; if (!speakingNow) setState("idle");
  }, ms);
}
function fed() { clearTimeout(dogT); dogT = null; }

/* ---------------- rows ---------------- */
function voiceMeta() { return { voice: voicePick.startsWith("dev:") ? "device" : voicePick, lang }; }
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
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "line_turns", filter: "call_id=eq." + call }, p => onRow(p.new, "rt"))
      .subscribe(st => { rtOK = st === "SUBSCRIBED"; });
  } catch { chan = null; }
  if (STANDALONE) note("Tip: speech works best in the Safari tab, not the home-screen app.", "err");
  try { await insertRow({ kind: "start", ...voiceMeta() }, ""); watch(10000, "no ready signal"); }
  catch (e) { note("The Line is not open for this login (" + (e.message || "error") + ").", "err"); }
  poll();
}
async function poll() {   // fallback for Realtime: fast while a reply is coming, slow otherwise
  clearTimeout(pollT); const c = call; if (!c) return;
  try {
    const { data } = await sb().from("line_turns").select("id,call_id,role,text,meta,created_at,audio").eq("call_id", c).eq("role", "line").gt("id", lastId).order("id").limit(50);
    if (c !== call) return;   // the call changed or ended while we waited
    (data || []).forEach(r => onRow(r, "poll"));
  } catch {}
  pollT = setTimeout(poll, awaiting ? (rtOK ? 1200 : 500) : 5000);
}
async function fetchClip(id) {   // Realtime may leave a big column out: read the clip by id
  try { const { data } = await sb().from("line_turns").select("audio").eq("id", id).single(); return (data && data.audio) || null; }
  catch { return null; }
}
function clipOf(r, via) {   // via = how the row came (rt | poll): kept on the panel for the test + debugging
  const m = r.meta || {}; if (P && m.audio) P.root.dataset.clipVia = r.audio ? via : "fetch";
  if (r.audio) return Promise.resolve(r.audio); return m.audio ? fetchClip(r.id) : null;
}
function onRow(r, via) {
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
    speak({ text: r.text, clip: clipOf(r, via) });
  }
  else if (k === "tool") { if (!old && !speakingNow) setStatus("Checking…"); }
  else if (k === "ready") setStatus("Line ready");
  else if (k === "confirm") { confirmCard(m, r.text); speak({ text: r.text, clip: clipOf(r, via) }); }
  else if (k === "handoff") { note(r.text, "ok"); }
  else if (k === "update") { note(r.text, "ok"); speak({ text: r.text, clip: clipOf(r, via) }); }
  else if (k === "error") { note(r.text, "err"); if (!old) speak({ text: r.text, clip: clipOf(r, via) }); }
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
  setState("thinking"); awaiting = true; measured = false;
  try { turnId = await insertRow({ kind: "say", ...voiceMeta() }, text.slice(0, 1500)); watch(25000, "no reply"); poll(); }
  catch (e) { awaiting = false; note("Not sent: " + (e.message || "error"), "err"); setState("idle"); }
}
function onTalk() {
  unlockAudio();
  if (state === "speaking") { stopSpeaking(); listen(); return; }   // the reliable barge-in: tap
  if (state === "listening") { finishListening(true); return; }
  if (state === "thinking") { listen(); return; }                    // talk over a slow answer
  listen();
}

/* ---------------- speech → text ---------------- */
function listen() {
  if (!SR) { setStatus("No speech recognition: type below"); return; }
  stopRec();
  heard = ""; kept = ""; recWanted = true; listenSince = Date.now();
  startRec();
}
function startRec() {   // one recognition session; iOS ends them on its own, so this is called again with `kept` intact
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
    heard = (kept + " " + t).trim(); showLive(heard); recFails = 0; lastHeardAt = performance.now(); level();
    clearTimeout(silT); silT = setTimeout(() => finishListening(false), SILENCE_MS);
  };
  r.onerror = e => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") { recWanted = false; note("Microphone blocked. iPhone: Settings > Safari > Microphone > Allow, and Dictation on.", "err"); setState("idle"); return; }
    if (e.error !== "no-speech" && e.error !== "aborted") recFails++;
    if (recFails >= 4) { recWanted = false; recFails = 0; note("Speech recognition keeps failing (" + e.error + "). Tap Talk to try again, or type.", "err"); setState("idle"); }
  };
  r.onend = () => {   // iOS ends recognition by itself (pauses, ~1 min cap): keep what was heard and listen on
    if (rec !== r) return;
    rec = null; kept = heard;
    if (!recWanted) return;
    if (!heard && handsFree && Date.now() - listenSince > IDLE_LISTEN_MS) { recWanted = false; setState("idle"); setStatus("Paused listening. Tap Talk to speak."); return; }
    if (state === "listening" || speakingNow || heard) setTimeout(() => { if (recWanted && !rec) startRec(); }, 150 + recFails * 600);
  };
  try { r.start(); if (!speakingNow) setState("listening"); }
  catch { rec = null; setState("idle"); setStatus("Tap Talk to speak"); }
}
function finishListening(byTap) {
  clearTimeout(silT);
  const t = heard.trim(); heard = ""; kept = "";
  recWanted = false; stopRec();
  if (liveEl) { liveEl.remove(); liveEl = null; }
  if (t.length > 1) { stopSpeaking(); tEnd = lastHeardAt || performance.now(); sendTurn(t); }
  else if (byTap) { setState("idle"); pump(); }
}
function stopListening() { recWanted = false; clearTimeout(silT); stopRec(); if (liveEl) { liveEl.remove(); liveEl = null; } heard = ""; kept = ""; }
function stopRec() { const r = rec; rec = null; if (r) { try { r.onend = null; r.abort(); } catch {} } }
function showLive(t) { if (!liveEl) liveEl = add("line-msg line-me line-live", ""); liveEl.textContent = t; P.log.scrollTop = P.log.scrollHeight; }
function words(s) { return (s.toLowerCase().match(/[a-ząčęėįšųūž0-9']+/g) || []); }
function isEcho(t) {   // most heard words are in what the phone is saying → it is the speaker, not Simas
  const w = words(t); if (w.length < 2) return true;
  const said = new Set(words(lastSpoken)); return w.filter(x => said.has(x)).length / w.length > 0.5;
}

/* ---------------- voices ---------------- */
function quality(v) {   // iOS: voiceURI com.apple.voice.premium.* / .enhanced.* / .compact.*; Siri voices are not listed to web pages
  const s = ((v.voiceURI || "") + " " + v.name).toLowerCase();
  return /premium/.test(s) ? 3 : /enhanced/.test(s) ? 2 : /compact/.test(s) ? 0 : 1;
}
function deviceVoices() {
  const l = lang.slice(0, 2);
  return (TTS ? TTS.getVoices() || [] : []).filter(v => (v.lang || "").replace("_", "-").startsWith(l))
    .sort((a, b) => quality(b) - quality(a) || (b.lang === lang) - (a.lang === lang) || a.name.localeCompare(b.name));
}
function fillVoices() {
  if (!P) return;
  const vs = P.vs; vs.textContent = "";
  const g1 = $("optgroup"); g1.label = "Natural (from the Mac)";
  MAC_VOICES.forEach(([v, t]) => { const o = $("option", "", t); o.value = v; g1.append(o); });
  const g2 = $("optgroup"); g2.label = "This iPhone";
  const label = { 3: " (Premium)", 2: " (Enhanced)", 1: "", 0: " (basic)" };
  deviceVoices().forEach(v => { const o = $("option", "", v.name.replace(/\s*\((premium|enhanced)\)/i, "") + label[quality(v)]); o.value = "dev:" + v.voiceURI; g2.append(o); });
  if (lang.startsWith("en")) vs.append(g1);
  if (g2.children.length) vs.append(g2);
  const vals = [...vs.querySelectorAll("option")].map(o => o.value);
  vs.value = vals.includes(voicePick) ? voicePick : (lang.startsWith("en") ? "af_heart" : (vals[0] || ""));
  if (!lang.startsWith("en") && !voicePick.startsWith("dev:")) voicePick = vs.value;
}
function fallbackVoice() {   // the chosen iPhone voice, else the best installed one (never a basic one if a better exists)
  const vs = deviceVoices();
  return (voicePick.startsWith("dev:") && vs.find(v => "dev:" + v.voiceURI === voicePick)) || vs[0] || null;
}
function preview() {
  if (!call || state === "listening") return;
  const v = voicePick;
  if (v.startsWith("dev:")) { stopSpeaking(); speak({ text: "This is the voice you picked." }); }
  else note("Mac voice picked. The next answer uses it.", "ok");
}

/* ---------------- text → speech: Mac clips in order, iPhone voice as the fallback ---------------- */
function unlockAudio() {   // iOS lets a page play sound only after a tap: play a silent clip on the one reused element
  try {
    if (!player) { player = new Audio(); player.preload = "auto"; player.setAttribute("playsinline", "");
      player.addEventListener("playing", () => audible(true)); ["pause", "ended", "error"].forEach(e => player.addEventListener(e, () => audible(false))); }
    if (!player.dataset.unlocked) {
      player.src = URL.createObjectURL(silentWav()); player.play().then(() => { player.dataset.unlocked = "1"; }).catch(() => {});
    }
  } catch {}
  if (TTS) { try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; TTS.speak(u); } catch {} }
}
function silentWav() {
  const n = 800, b = new ArrayBuffer(44 + n * 2), d = new DataView(b), w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); d.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, 8000, true); d.setUint32(28, 16000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, "data"); d.setUint32(40, n * 2, true);
  return new Blob([b], { type: "audio/wav" });
}
function b64blob(b64) { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return new Blob([a], { type: "audio/mpeg" }); }
function speak(item) {
  if (!item || !item.text) return;
  if (voicePick.startsWith("dev:") || !lang.startsWith("en")) item.clip = null;   // he picked an iPhone voice
  sayQ.push(item); pump();
}
function waitClip(p, ms) { return p ? Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]) : Promise.resolve(null); }
async function pump() {
  if (speakingNow || !sayQ.length) return;
  if (state === "listening" && heard) return;   // he is talking over a slow answer: his new turn replaces it
  const item = sayQ.shift(), tok = ++playTok;
  speakingNow = true; setState("speaking");
  lastSpoken = (lastSpoken + " " + item.text).slice(-400);
  if (handsFree && barge && SR && !rec) { recWanted = true; listenSince = Date.now(); startRec(); }   // listen while speaking, for voice barge-in
  else if (!barge) { recWanted = false; stopRec(); }                                                  // never hear itself
  const clip = await waitClip(item.clip, CLIP_WAIT_MS);
  if (tok !== playTok) return;   // stopped while waiting
  const done = () => { if (tok !== playTok) return; playTok++; speakingNow = false; if (sayQ.length) pump(); else afterSpeech(); };
  if (clip && player && await playClip(clip, tok, done)) return;
  if (tok !== playTok) return;
  speakDevice(item.text, tok, done);
}
function firstSound() {
  if (measured || !tEnd) return; measured = true;
  const s = ((performance.now() - tEnd) / 1000).toFixed(1);
  setStatus("Speaking · first sound " + s + " s after you stopped"); P.root.dataset.firstSound = s;
}
function playClip(b64, tok, done) {   // resolves true once it plays, false if it cannot (→ iPhone voice)
  return new Promise(res => {
    let ok = false;
    try {
      if (playerURL) URL.revokeObjectURL(playerURL);
      playerURL = URL.createObjectURL(b64blob(b64));
      player.onended = () => done();
      player.onerror = () => { if (!ok) res(false); else done(); };
      player.onplaying = () => { ok = true; P.root.dataset.voicePath = "mac"; firstSound(); res(true); };
      player.src = playerURL;
      player.play().catch(() => { if (!ok) res(false); });
      setTimeout(() => { if (!ok && tok === playTok) { try { player.pause(); } catch {} res(false); } }, 2500);
    } catch { res(false); }
  });
}
function speakDevice(text, tok, done) {
  if (!TTS) { done(); return; }
  const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = 1.0; const v = fallbackVoice(); if (v) u.voice = v;
  u.onstart = () => { P.root.dataset.voicePath = "iphone"; firstSound(); };
  u.onend = done; u.onerror = done;
  u.addEventListener("start", () => audible(true)); u.addEventListener("end", () => audible(false)); u.addEventListener("error", () => audible(false));
  setTimeout(() => { if (tok === playTok) done(); }, 4000 + text.split(/\s+/).length * 600);   // iOS may never fire onend: do not hang
  TTS.speak(u);
}
function stopSpeaking() {
  sayQ.length = 0; playTok++; speakingNow = false;
  if (player) { try { player.pause(); player.onended = player.onerror = player.onplaying = null; } catch {} }
  if (TTS) { try { TTS.cancel(); } catch {} }
  audible(false);
}
function afterSpeech() {
  if (speakingNow || sayQ.length) return;
  if (awaiting) { if (state !== "listening") setState("thinking"); return; }
  if (state === "listening" && rec) return;
  if (handsFree && call && !P.root.hidden) { clearTimeout(idleT); idleT = setTimeout(() => { if (!speakingNow && !sayQ.length && !awaiting && call) listen(); }, AFTER_SPEECH_MS); }
  else { stopRec(); setState("idle"); }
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
