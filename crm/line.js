/* v3.2 (12-12 night, Simas: "after I talk, she replies, and I talk again: it does not transcribe, I have to tap to make it listen"):
   the microphone now belongs to the CALL, not to a turn. One recognizer session lives across turns (no stop/start per turn: iOS only lets a
   session start from a tap, and the per-turn restart is what failed). While she speaks, and for 400 ms after, everything it hears is DROPPED
   (her own voice), except a FINAL stop word. Whenever no session is running while the call is open, start() is retried with backoff
   (200 ms, 500 ms, 1 s, 2 s, up to 10 quick tries), InvalidStateError / "already started" counts as running, a 2 s watchdog re-arms it, a session
   silent for ~50 s is replaced (iOS may kill one without onend), a clip that never ends is cut off by a timer. no-speech / network errors restart
   silently. The call shows "Mic on / Mic off" next to Listening / Speaking / Thinking.
   --- v3.1 ---
   v3.1 HANDS-FREE, ONE VOICE (Simas 12-12 "I do not have to tap anything. It should feel like the call"): the open call shows only the
   transcript and End (+ a small language switch, a keyboard icon and History). No Talk/Send/Stop/Confirm/Cancel/Retry/mic/voice rows:
   listening starts when the call opens, speaking cuts the Line off (barge-in is always on), a yes/no is just spoken (the Mac worker
   answers it), a failed send is repeated by saying the same words again. English is ALWAYS the Mac clip (Kokoro bf_emma, one British
   woman); the phone's own voice is NEVER used for English (if the clip is late the text shows silently + a small note).
   Lithuanian has no Mac voice: the phone speaks it, a female device voice first when one exists.
   The orb stays as a tiny tap-to-interrupt / tap-to-resume fallback (its label is hidden).
   --- v3 below ---
   BEJÚ Line v3 (STAGED, not deployed): talk to the Claude ops system from the CRM, hands-free, like a phone call.
   ONE canonical source (this file + line.css). Speech -> text runs on the phone (Web Speech API, $0). Every spoken turn is a
   row in public.line_turns (role 'simas'); the Mac worker (line/worker.py v3) answers with 'line' rows, one per sentence;
   text arrives first, the Mac voice clip is attached to the SAME row a moment later (iPhone voice if it is late).
   v3 (Codex review 12-11, findings 6, 12-17, 21-23):
     * every request has a client UUID (meta.req) that the worker echoes: replies are matched by it, so a fast reply can
       never beat the insert response (14); legacy rows without req are matched by reply_to and held until the id is known.
     * the poll cursor only moves on POLLED rows, with an overlap window; Realtime is a shortcut, never the source of truth
       (13). Replies are re-ordered by meta.seq (10 s gap skip).
     * generation tokens: every await re-checks them, End/sign-out/user change bump them (6, 17). Tap-to-interrupt bumps the
       playback generation at once and kills the current request (15).
     * iOS recognizer restarts keep the transcript; a turn is sent only on the silence deadline or Send (16).
     * a failed send keeps the draft and shows Retry (same req: safe to repeat); Confirm cards are restored from the
       worker's outcome rows (21); spoken system lines are EN/LT (21, 22); voice+language are bound to each utterance (22).
     * history is paginated per call, with confirmation text and outcome (23).
   Degrades on the CURRENT table: meta.req/interrupt use no new columns; an 'interrupt' row refused by the old RLS policy is
   remembered and skipped (the next say still barges in). CSP: no inline styles or handlers; all text via textContent;
   no innerHTML. The pure logic is exported for node tests (tests/frontend.test.js). */
(function (root) {
"use strict";

/* ======================= core: pure logic, no DOM (tested in node) ======================= */
const STR = {
  en: {
    send: "Send", end: "End", history: "History", back: "Back",
    tapTalk: "Tap Talk", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking", ready: "Ready", lineReady: "Line ready", checking: "Checking…",
    stListen: "Listening… pause to send", stSpeak: "Speaking (just talk to cut in)", stIdleHf: "Paused. Tap the circle to talk", stIdle: "Tap the circle and speak",
    typeHere: "…or type here", callStarted: "Call started. Everything is saved in the CRM (History).", notSent: "Not sent. Say it again.",
    noAnswer: "No answer from the Mac ({0}). Is it awake and is the Line running?", noAnswerSpoken: "No answer from the Mac.",
    micBlocked: "Microphone blocked. iPhone: Settings > Safari > Microphone > Allow, and Dictation on.", recFails: "Speech recognition keeps failing ({0}). Tap Talk to try again, or type.",
    noSpeechApi: "This browser has no speech recognition. Use Safari on iPhone (Dictation on), or type below.", notOpen: "The Line is not open for this login ({0}).",
    safariTip: "Tip: speech works best in the Safari tab, not the home-screen app.", pausedListen: "Paused listening. Tap Talk to speak.",
    needsTap: "Waiting for your yes → {0}", youSaid: "You said: “{0}”", tainted: "Built after the Line read outside text. Check the words above.",
    cardSending: "Sending…", cardSent: "Sent to {0}.", cardCancelled: "Cancelled. Nothing was sent.", cardInvalid: "Not valid any more.", cardRetry: "Could not file it. Say yes to try again.",
    cardNoOutcome: "No answer yet. Say yes again.", endFailed: "Could not hang up cleanly; it will retry.",
    signedOut: "Signed out. The call ended.",
    noVoice: "No {0} voice is installed on this iPhone, so the text is shown without sound. Settings > Accessibility > Spoken Content > Voices.",
    loading: "Loading…", noCalls: "No calls yet", couldNotLoad: "Could not load: {0}", olderCalls: "Older calls", noWords: "(no words)", you: "You", lineWho: "Line",
    tappedConfirm: "Tapped Confirm", tappedCancel: "Tapped Cancel", natural: "Natural (from the Mac)", thisIphone: "This iPhone", interruptOff: "Interrupt signal not available yet; your next message still cuts in.",
    lastCalls: "Calls", nothingHere: "(nothing saved)",
    cardFiling: "Being sent right now. Wait for the result.", cardCut: "This text was shortened to fit the card. What you see is what gets sent.",
    tapConfirm: "Tap to confirm",
    voiceOff: "Voice unavailable. Showing text only.", typeToggle: "Type a message", tapToTalk: "Tap to talk or to interrupt", language: "Language",
    micOn: "Mic on", micOff: "Mic off", micOffTry: "Mic off, reconnecting…", micPaused: "Mic paused. Tap the circle",
    bnFinished: "{0} finished: {1}", bnBlocked: "{0} is blocked: {1}", bnReplied: "{0} replied: {1}", bnRead: "Read it to me", bnDismiss: "Dismiss", bnMore: "{0} more",
    pendOpen: "not picked up yet", pendTaken: "working on it", pendSent: "sent, waiting for a reply", minShort: "{0} min", bnLabel: "BEJÚ Line updates",
  },
  lt: {
    send: "Siųsti", end: "Baigti", history: "Istorija", back: "Atgal",
    tapTalk: "Spauskite Kalbėti", listening: "Klausau…", thinking: "Galvoju…", speaking: "Kalbu", ready: "Paruošta", lineReady: "Linija paruošta", checking: "Tikrinu…",
    stListen: "Klausau… padarykite pauzę, kad išsiųstumėte", stSpeak: "Kalbu (tiesiog kalbėkite, kad pertrauktumėte)", stIdleHf: "Pristabdyta. Spauskite apskritimą", stIdle: "Spauskite apskritimą ir kalbėkite",
    typeHere: "…arba rašykite čia", callStarted: "Skambutis pradėtas. Viskas išsaugoma CRM (Istorija).", notSent: "Neišsiųsta. Pakartokite.",
    noAnswer: "Mac neatsako ({0}). Ar jis nemiega ir ar veikia Linija?", noAnswerSpoken: "Mac neatsako.",
    micBlocked: "Mikrofonas užblokuotas. iPhone: Nustatymai > Safari > Mikrofonas > Leisti, ir įjunkite diktavimą.", recFails: "Kalbos atpažinimas vis nepavyksta ({0}). Spauskite Kalbėti arba rašykite.",
    noSpeechApi: "Ši naršyklė neatpažįsta kalbos. Naudokite Safari iPhone (diktavimas įjungtas) arba rašykite apačioje.", notOpen: "Linija šiam prisijungimui neatidaryta ({0}).",
    safariTip: "Patarimas: kalba geriausiai veikia Safari kortelėje, ne pagrindinio ekrano programoje.", pausedListen: "Klausymas sustabdytas. Spauskite Kalbėti.",
    needsTap: "Laukiu jūsų „taip“ → {0}", youSaid: "Jūs pasakėte: „{0}“", tainted: "Sukurta po to, kai Linija skaitė svetimą tekstą. Patikrinkite žodžius aukščiau.",
    cardSending: "Siunčiu…", cardSent: "Perduota: {0}.", cardCancelled: "Atšaukta. Nieko neišsiųsta.", cardInvalid: "Nebegalioja.", cardRetry: "Nepavyko perduoti. Pasakykite taip dar kartą.",
    cardNoOutcome: "Dar nėra atsakymo. Pasakykite taip dar kartą.", endFailed: "Nepavyko švariai baigti; bandysiu dar kartą.",
    signedOut: "Atsijungta. Skambutis baigtas.",
    noVoice: "Šiame iPhone nėra {0} balso, todėl tekstas rodomas be garso. Nustatymai > Pritaikymas > Ištarti turinį > Balsai.",
    loading: "Kraunama…", noCalls: "Skambučių dar nėra", couldNotLoad: "Nepavyko įkelti: {0}", olderCalls: "Senesni skambučiai", noWords: "(be žodžių)", you: "Jūs", lineWho: "Linija",
    tappedConfirm: "Paspausta Patvirtinti", tappedCancel: "Paspausta Atšaukti", natural: "Natūralūs (iš Mac)", thisIphone: "Šis iPhone", interruptOff: "Pertraukimo signalas dar neprieinamas; kita žinutė vis tiek pertrauks.",
    lastCalls: "Skambučiai", nothingHere: "(nieko neišsaugota)",
    cardFiling: "Siunčiama dabar. Palaukite rezultato.", cardCut: "Tekstas sutrumpintas, kad tilptų į kortelę. Ką matote, tą ir išsiųsime.",
    tapConfirm: "Spausti, kad patvirtintumėte",
    voiceOff: "Balsas neprieinamas. Rodomas tik tekstas.", typeToggle: "Rašyti žinutę", tapToTalk: "Spauskite, kad kalbėtumėte arba pertrauktumėte", language: "Kalba",
    micOn: "Mikrofonas įjungtas", micOff: "Mikrofonas išjungtas", micOffTry: "Mikrofonas išjungtas, jungiu iš naujo…", micPaused: "Mikrofonas pristabdytas. Spauskite apskritimą",
    bnFinished: "{0} baigė: {1}", bnBlocked: "{0} užstrigo: {1}", bnReplied: "{0} atsakė: {1}", bnRead: "Perskaityk man", bnDismiss: "Paslėpti", bnMore: "dar {0}",
    pendOpen: "dar nepaimta", pendTaken: "dirba", pendSent: "išsiųsta, laukiama atsakymo", minShort: "{0} min.", bnLabel: "BEJÚ Linijos naujienos",
  },
};
const langKey = l => String(l || "").toLowerCase().startsWith("lt") ? "lt" : "en";
const tr = (lang, key, ...a) => { let s = (STR[langKey(lang)][key] != null ? STR[langKey(lang)][key] : (STR.en[key] != null ? STR.en[key] : key)); a.forEach((v, i) => { s = s.split("{" + i + "}").join(String(v)); }); return s; };

/* iOS may restart the recognizer and repeat the old words: never double them */
function merge(kept, sess) {
  kept = (kept || "").trim(); sess = (sess || "").trim();
  if (!kept) return sess; if (!sess) return kept;
  if (sess.toLowerCase().startsWith(kept.toLowerCase())) return sess;
  return (kept + " " + sess).replace(/\s+/g, " ").trim();
}

/* spoken turn = transcript kept across recognizer sessions; sent ONLY on the silence deadline or Send (finding 16).
   Final Codex v3.1 #5/#6: every piece of the turn also carries what the recognizer knew about it, {final, conf, card, gap, bad}, and the
   turn's info is the WORST of its pieces: final only if every piece was final, the lowest confidence, 'bad' if any piece did not come from the
   listening session that started after the prompt it answers. The worker accepts a spoken yes only from such a clean, final turn. */
const NEUTRAL = () => ({ final: true, conf: null, card: null, gap: null, bad: false });
function combineInfo(a, b) {
  const cs = [a.conf, b.conf].filter(c => typeof c === "number");
  const gs = [a.gap, b.gap].filter(g => typeof g === "number");
  return { final: !!(a.final && b.final), conf: cs.length ? Math.min(...cs) : null, card: a.card || b.card || null, gap: gs.length ? Math.min(...gs) : null, bad: !!(a.bad || b.bad) };
}
function createListener(opts) {
  const o = Object.assign({ silenceMs: 1500, setTimer: (f, ms) => setTimeout(f, ms), clearTimer: t => clearTimeout(t), onSubmit() {}, onLive() {} }, opts);
  let kept = "", sess = "", timer = null, kInfo = NEUTRAL(), sInfo = NEUTRAL();
  const value = () => merge(kept, sess);
  const info = () => combineInfo(kInfo, sInfo);
  const clear = () => { if (timer != null) { o.clearTimer(timer); timer = null; } };
  const reset = () => { kept = ""; sess = ""; kInfo = NEUTRAL(); sInfo = NEUTRAL(); clear(); };
  const submit = () => { clear(); const t = value().trim(), i = info(); kept = ""; sess = ""; kInfo = NEUTRAL(); sInfo = NEUTRAL(); if (t.length > 1) o.onSubmit(t, i); return t.length > 1; };
  return {
    result(text, inf) { sess = String(text || ""); sInfo = Object.assign(NEUTRAL(), inf || { final: false }); o.onLive(value()); clear(); timer = o.setTimer(submit, o.silenceMs); },
    sessionEnd() { kept = value(); kInfo = info(); sess = ""; sInfo = NEUTRAL(); },   // the engine stopped (iOS does it mid-sentence): keep the words, keep the timer, send nothing
    send() { return submit(); }, value, info, reset, hasText: () => value().trim().length > 0, armed: () => timer != null,
  };
}

/* poll cursor: moves ONLY on polled rows; overlap re-reads a trailing window (ids can commit out of order) */
function createPoller(opts) {
  const o = Object.assign({ overlap: 30, limit: 50 }, opts); let cursor = 0;
  return { since: () => Math.max(0, cursor - o.overlap), ingest(rows) { (rows || []).forEach(r => { if (r.id > cursor) cursor = r.id; }); return (rows || []).length >= o.limit; }, cursor: () => cursor, reset() { cursor = 0; }, limit: o.limit };
}

/* routes 'line' rows to the current request; orders them by meta.seq; drops rows of dead (interrupted/old) requests.
   Codex 12-12: (5) a request whose SEND failed is PARKED, not dead: its answer is kept and replayed when the same request is
   retried; (6) a sequence skipped by the gap timer is remembered as a HOLE and is shown when it arrives late; every event is
   delivered once (by row id and by req+seq). */
function createRouter(opts) {
  const o = Object.assign({ gapSkipMs: 6000, now: () => Date.now(), deliver() {} }, opts);
  let call = null, cur = null, curId = null, awaitingId = false, next = 1, held = new Map(), heldLegacy = [], gapSince = null;
  let dead = new Set(), killed = new Set(), seen = new Set(), parked = new Map(), shown = new Set(), got = new Set(), holes = new Set(), endedReqs = new Set(), uncleanReqs = new Set();
  const emit = (r, info) => {
    const m = r.meta || {}, s = m.seq;
    const key = m.req && Number.isInteger(s) && s >= 1 && s < 1000 ? m.req + ":" + s : null;
    if (shown.has(r.id) || (key && got.has(key))) return;
    shown.add(r.id); if (key) got.add(key);
    if (m.kind === "end" && m.req) (m.failed || m.stopped || m.cancelled || m.limited || m.recovered ? uncleanReqs : endedReqs).add(m.req);   // only a CLEAN end means "answered"
    o.deliver(r, info || { stale: false });
  };
  const drain = () => {
    while (held.has(next)) { const r = held.get(next); held.delete(next); next++; emit(r, { stale: false }); }
    gapSince = held.size ? (gapSince != null ? gapSince : o.now()) : null;
  };
  const ordered = r => {
    const s = (r.meta || {}).seq;
    if (!(Number.isInteger(s) && s >= 1 && s < 1000)) return emit(r, { stale: false });   // no seq (old worker) or >=1000 (recovery): out of band
    if (s < next) { if (holes.has(s)) { holes.delete(s); emit(r, { stale: false, late: true }); } return; }   // a skipped hole filling in late is SHOWN
    held.set(s, r); drain();
  };
  const route = r => {
    const m = r.meta || {}, k = m.kind;
    if (k === "ready" || k === "update") return emit(r, { stale: false });
    if (m.pid && (k === "handoff" || k === "error")) return emit(r, { stale: false });   // outcome of a Confirm tap: not tied to the current turn
    if (k === "confirm") return emit(r, { stale: !(m.req && m.req === cur) });   // a pending proposal is never hidden, only not spoken when stale
    if (m.req) {
      if (killed.has(m.req)) return;   // interrupted by the user: final, nothing of it ever shows (Codex final 12-12 #8)
      if (m.req !== cur) { if (parked.has(m.req)) parked.get(m.req).set(r.id, r); return; }   // parked = the send failed but may have landed: keep the answer
      return ordered(r);
    }
    if (m.reply_to == null) return emit(r, { stale: false });
    if (cur == null) return;
    if (awaitingId) { heldLegacy.push(r); return; }
    if (m.reply_to !== curId) return;
    ordered(r);
  };
  const clearCur = () => { cur = null; curId = null; awaitingId = false; held = new Map(); heldLegacy = []; gapSince = null; };
  return {
    reset(c) { call = c || null; clearCur(); next = 1; dead = new Set(); killed = new Set(); seen = new Set(); parked = new Map(); shown = new Set(); got = new Set(); holes = new Set(); endedReqs = new Set(); uncleanReqs = new Set(); },
    begin(req) {
      if (killed.has(req)) return false;   // an interrupted request id is never reused: the caller sends a NEW request instead
      if (cur && cur !== req) dead.add(cur);
      dead.delete(req); cur = req; curId = null; awaitingId = true; next = 1; held = new Map(); heldLegacy = []; gapSince = null; holes = new Set();
      while (got.has(req + ":" + next)) next++;   // a retry: the sequences already shown are not waited for again
      const pk = parked.get(req); parked.delete(req);   // a retry of a failed send: its answer is already here
      if (pk) [...pk.values()].sort((a, b) => a.id - b.id).forEach(route);
      return true;
    },
    setServerId(req, id) { if (req !== cur) return; curId = id; awaitingId = false; const hl = heldLegacy; heldLegacy = []; hl.forEach(route); },
    /* final: the user interrupted it, nothing of it may ever show */
    kill(req) { if (req) { dead.add(req); killed.add(req); parked.delete(req); } if (req === cur) clearCur(); },
    /* the send FAILED: the request may still have landed, so keep its rows (also those already waiting for an earlier seq) */
    hold(req) {
      if (!req || killed.has(req)) return;   // a late send failure never resurrects an interrupted request
      const pk = parked.get(req) || new Map(); parked.set(req, pk); dead.delete(req);
      if (req === cur) { held.forEach(r => pk.set(r.id, r)); heldLegacy.forEach(r => pk.set(r.id, r)); clearCur(); }
    },
    /* rows of the CURRENT request loaded from the table (Retry): everything not yet shown is shown, nothing twice */
    replay(rows) { (rows || []).forEach(r => { if (r && r.role === "line" && (r.meta || {}).req && (r.meta || {}).req === cur && !killed.has(cur)) { seen.add(r.id); route(r); } }); },
    ended: req => endedReqs.has(req),                                     // the request got its answer (clean end)
    endedUnclean: req => uncleanReqs.has(req) && !endedReqs.has(req),     // it ended WITHOUT an answer (failed / stopped / limited / restarted)
    push(row) { if (!row || row.role !== "line" || seen.has(row.id)) return false; if (row.call_id && call && row.call_id !== call) return false; seen.add(row.id); route(row); return true; },
    tick(now) {
      if (held.size && gapSince != null && (now == null ? o.now() : now) - gapSince >= o.gapSkipMs) {
        const first = Math.min(...held.keys()); for (let i = next; i < first; i++) holes.add(i);   // remember what was skipped
        next = first; drain(); return true;
      }
      return false;
    },
    pending: () => held.size > 0 || heldLegacy.length > 0, current: () => cur, isDead: req => dead.has(req) || killed.has(req), isKilled: req => killed.has(req), seenCount: () => seen.size, holeCount: () => holes.size,
  };
}

/* v3.1: ONE voice. English = always the Mac clip (never the phone's own voice); every other language = the phone's voice. */
function voicePlan(lng) { const en = String(lng || "en").toLowerCase().startsWith("en"); return { clip: en, device: !en }; }

/* The phone's voices for a language, best first: a female voice before any other (SpeechSynthesisVoice has no gender field, so this is a
   name list; a voice with a known male name is last), then Premium > Enhanced > normal > Compact, then the exact locale. */
const FEMALE = /\b(ona|female|moteris|samantha|karen|moira|tessa|serena|fiona|kate|susan|allison|ava|victoria|zoe|nicky|amelie|anna|alva|laila|milena|ioana|zosia|paulina|monica|sara|helena|kyoko|yelda|catherine|joana|luciana|marie|lekha|ting-ting|sin-ji|mei-jia)\b/i;
const MALE = /\b(male|vyras|daniel|arthur|oliver|fred|alex|tom|aaron|gordon|rishi|thomas|jorge|diego|luca|yuri|nikolai|reed|eddy|rocko|grandpa|ralph|albert|bruce|junior)\b/i;
const voiceQuality = v => { const s = ((v.voiceURI || "") + " " + (v.name || "")).toLowerCase(); return /premium/.test(s) ? 3 : /enhanced/.test(s) ? 2 : /compact/.test(s) ? 0 : 1; };
const voiceGender = v => { const s = (v.name || "") + " " + (v.voiceURI || ""); return MALE.test(s) ? -1 : FEMALE.test(s) ? 1 : 0; };
function rankVoices(voices, lng) {
  const L = String(lng || "en-US").replace("_", "-"), l = L.slice(0, 2).toLowerCase();
  return (voices || []).filter(v => String(v.lang || "").replace("_", "-").toLowerCase().startsWith(l))
    .sort((a, b) => voiceGender(b) - voiceGender(a) || voiceQuality(b) - voiceQuality(a) || ((b.lang === L) - (a.lang === L)) || String(a.name).localeCompare(String(b.name)));
}

const gen = () => { let g = 0; return { get: () => g, bump: () => ++g, ok: x => x === g }; };
/* Final Codex v3.1 #8: explicit stop / cancel words may cut the Line off even when they are ONE word, but only conservatively: the WHOLE utterance
   is a stop phrase, the recognizer says it is FINAL, and the word is not one the Line is saying right now (that could be its own echo). */
const STOP_PHRASES = new Set(["stop", "cancel", "no", "nope", "never mind", "nevermind", "ne", "atsauk", "atšauk", "atsaukti", "sustok", "nereikia"]);
function normWords(s) { return (String(s || "").toLowerCase().match(/[a-ząčęėįšųūž0-9']+/g) || []); }
function isStopCommand(text, isFinal, spokenNow) {
  if (isFinal !== true) return false;
  const w = normWords(text);
  if (!w.length || w.length > 2 || !STOP_PHRASES.has(w.join(" "))) return false;
  const said = new Set(normWords(spokenNow));
  return !w.some(x => said.has(x));
}
/* what the page tells the worker about a spoken turn (meta of the say row) */
function asrMeta(i) {
  i = i || {};
  const m = { final: i.final === true, card: i.card || null, after_play: !!(i.card && !i.bad), play_gap_ms: typeof i.gap === "number" ? i.gap : null };
  if (typeof i.conf === "number") m.conf = i.conf;
  return m;
}
const Core = { STR, tr, langKey, merge, createListener, combineInfo, isStopCommand, asrMeta, createPoller, createRouter, gen, voicePlan, rankVoices, voiceGender };
if (typeof module === "object" && module.exports) module.exports = Core;
if (typeof document === "undefined" || typeof window === "undefined") return;
root.BEJU_LINE_CORE = Core;

/* ======================= UI ======================= */
const sb = () => window.BEJU_CRM_SB;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const TTS = window.speechSynthesis;
const SILENCE_MS = 1500, AFTER_SPEECH_MS = 300;
const RETRY_MS = [200, 500, 1000, 2000], MAX_QUICK_TRIES = 10, WATCHDOG_MS = 2000, RECYCLE_MS = 50000, STUCK_SPEAK_MS = 60000;   // v3.2: the mic belongs to the call
const CLIP_WAIT_MS = 8000;           // v3.1: English waits this long for the Mac clip, then shows the text silently (the worker gives up at ~4 s)
const NEXT_CLIP_WAIT_MS = 40;        // after the first late clip of an answer, the next sentences are not waited for again
const EN_VOICE = "bf_emma";          // the one voice (the worker ignores what the page sends for English; an old worker obeys it)
const LS = k => "bejuLine." + k;
const $ = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));

let P = null;                       // panel elements
let call = null, callUser = null;   // current call uuid + the founder who opened it
const G = gen();                    // call generation: bumped by start, End, sign-out, user change
const HG = gen();                   // history generation: bumped by End, sign-out, user change, navigation (13)
let authUid = null;                 // the signed-in user as last reported by auth
let chan = null, pollT = null, gapT = null;
let state = "idle", awaiting = false, curReq = null;
const heard = new Set();            // request ids that already got an event back: their "no reply" watchdog must not be (re)armed (Codex final 12-12 #10)
let readyHeard = false;             // the worker's 'ready' for the current call arrived
const handsFree = true;   // v3.1: no switches. The call listens by itself. (v3.2: while she speaks only a final stop word cuts her off.)
let lang = localStorage.getItem(LS("lang")) || "en-US";
let recFails = 0, rec = null, recWanted = false, liveEl = null, listenSince = 0, lastHeardAt = 0, listenGen = 0;
let echoTailUntil = 0, recTries = 0, retryT = null, micDogT = null, userPaused = false, micBlocked = false, recFailNoted = false, quietUntil = 0, speakStart = 0, epochWait = 0;   // v3.2
let interruptOK = true, warnedNoVoice = {};
const turnCfg = new Map();          // req -> {lang, voice}: bound to the utterance (v3.1: the language decides Mac clip vs phone voice)
const voiceMiss = new Set();        // reqs whose Mac clip was late: shown silently, the "voice unavailable" note is written once per answer
const cards = new Map();            // pid -> card controller
const failed = new Map();           // text -> {req, el}
const sayQ = []; let speakingNow = false, curForce = null, cutT = null, lastSpoken = "", playTok = 0, playGen = 0, player = null, playerURL = null, wake = null, wakeGen = 0;
let epoch = null, pendingPr = null, epochGen = 0;   // final Codex v3.1 #5: the listening session that began AFTER a spoken prompt had been played to its end
const EPOCH_SETTLE_MS = 400;   // quiet gap between the end of the prompt and the start of that session (the worker also requires >= 300 ms)
let bubble = null, bubbleReq = null, dogT = null, lvlT = null, rtOK = false, tEnd = 0, measured = false;
const STANDALONE = navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
const T = (key, ...a) => tr(lang, key, ...a);
(() => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "line.css?v=20261213v33"; document.head.append(l); })();

const listener = createListener({ silenceMs: SILENCE_MS, onSubmit: (t, inf) => { if (!call || !G.ok(listenGen)) return;   /* a late recognizer result never opens a call (Codex final 12-12 #7) */ if (rec) rec.base = rec.n || 0; epoch = null; if (liveEl) { liveEl.remove(); liveEl = null; } stopSpeaking(); tEnd = lastHeardAt || performance.now(); submit(t, undefined, false, undefined, inf); }, onLive: t => showLive(t) });
const poller = createPoller();
const router = createRouter({ deliver: (r, info) => onEvent(r, info), gapSkipMs: 6000 });

/* ---------------- button in the CRM top bar ---------------- */
function micIcon() {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  const r = document.createElementNS(NS, "rect"); [["x", 9], ["y", 3], ["width", 6], ["height", 11], ["rx", 3]].forEach(([k, v]) => r.setAttribute(k, v));
  const p = document.createElementNS(NS, "path"); p.setAttribute("d", "M5 11a7 7 0 0 0 14 0M12 18v3");
  s.append(r, p); return s;
}
function mountButton() {
  if (document.getElementById("line-btn")) return true;
  const tools = document.querySelector(".top-tools"); if (!tools || !sb()) return false;
  const b = $("button", "line-btn"); b.id = "line-btn"; b.type = "button"; b.hidden = true;
  b.setAttribute("aria-label", "Talk to the BEJÚ Line"); b.title = "Talk (BEJÚ Line)";
  b.append(micIcon(), $("span", "", "Talk"));
  b.addEventListener("click", openPanel);
  tools.prepend(b);
  const check = async () => {   // shows only for a founder on the Line allow-list (same rule as the table's RLS)
    try {
      const { data: { session } } = await sb().auth.getSession();
      authUid = session && session.user ? session.user.id : null;
      if (!session) { b.hidden = true; bnStop(); return; }
      const { data } = await sb().rpc("line_ok"); b.hidden = data !== true;
      if (data === true) bnStart(session.user.id); else bnStop();
    } catch { b.hidden = true; bnStop(); }
  };
  check();
  sb().auth.onAuthStateChange((evt, session) => {
    // finding 6: the call belongs to the user who opened it. Sign-out or another user closes it, mic and all.
    const uid = session && session.user ? session.user.id : null;
    if (uid !== authUid) { HG.bump(); bnStop(); }   // any history load that started for the previous login is void (13); the previous user's banners go too
    authUid = uid;
    if (call && (!session || !session.user || (callUser && session.user.id !== callUser))) closePanel({ noEnd: !session, why: "signedOut" });
    else if (session) flushEnds();
    setTimeout(check, 0);
  });
  return true;
}
const mt = setInterval(() => { if (mountButton()) clearInterval(mt); }, 800);


/* ---------------- v3.3: banners + the visible wait state ----------------
   Source of truth = the 'update' and 'pending' rows the Mac worker writes into line_turns (role 'line', meta.id = the job). They are NOT tied to a
   call: the page reads them by user (RLS: user_id = auth.uid()), so a result that arrives while no call is open is still there when he looks.
   Dismissed / already-spoken ids live in localStorage per user. Text only via textContent. Cap 3 visible, "N more".
   (A dismissal is per device: another device shows the same banner until it is dismissed there too.) */
const BN_MAX_AGE_MS = 24 * 3600 * 1000, BN_POLL_MS = 30000, BN_TICK_MS = 10000, BN_SHOW = 3, BN_KEEP = 200;
const feed = { uid: null, upd: new Map(), pend: new Map(), cursor: 0, chan: null, pollT: null, tickT: null, box: null, all: false, readNext: [] };
const bnKey = () => LS("dismissed." + (feed.uid || "?"));
const bnDismissed = () => { try { return new Set(JSON.parse(localStorage.getItem(bnKey()) || "[]")); } catch { return new Set(); } };
function bnMark(id) { if (!id) return; try { const s = [...bnDismissed().add(String(id))].slice(-BN_KEEP); localStorage.setItem(bnKey(), JSON.stringify(s)); } catch {} }
function bnStart(uid) {
  if (!uid || feed.uid === uid) return;
  bnStop(); feed.uid = uid; const my = uid;
  bnPoll(true);
  try {
    feed.chan = sb().channel("line-bn-" + uid)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "line_turns", filter: "user_id=eq." + uid }, p => { if (feed.uid === my && p && p.new) bnIngest(p.new); })
      .subscribe();
  } catch { feed.chan = null; }
  feed.pollT = setInterval(() => bnPoll(false), BN_POLL_MS);
  feed.tickT = setInterval(bnRender, BN_TICK_MS);
}
function bnStop() {
  clearInterval(feed.pollT); clearInterval(feed.tickT); feed.pollT = feed.tickT = null;
  if (feed.chan) { try { sb().removeChannel(feed.chan); } catch {} feed.chan = null; }
  feed.uid = null; feed.upd.clear(); feed.pend.clear(); feed.cursor = 0; feed.all = false; feed.readNext = [];
  if (feed.box) { feed.box.remove(); feed.box = null; }
}
async function bnPoll(first) {
  const my = feed.uid; if (!my) return;
  try {
    let q = sb().from("line_turns").select("id,text,meta,created_at,user_id").eq("user_id", my).eq("role", "line").in("meta->>kind", ["update", "pending"]);
    q = first ? q.gt("created_at", new Date(Date.now() - BN_MAX_AGE_MS).toISOString()).order("id", { ascending: false }).limit(40)
              : q.gt("id", feed.cursor).order("id", { ascending: true }).limit(40);
    const { data } = await q;
    if (feed.uid !== my) return;
    (data || []).slice().sort((a, b) => a.id - b.id).forEach(r => bnIngest(r, true));   // only polled rows move the poll cursor
  } catch {}
  bnRender();
}
function bnIngest(r, polled) {   // polled = true only from bnPoll: a Realtime row (maybe 103 while 101-102 were missed) must never move the cursor
  const m = r && r.meta || {}, id = typeof m.id === "string" ? m.id : null;
  if (!r || (m.kind !== "update" && m.kind !== "pending") || !id || id.length > 120) return;
  if (r.created_at && Date.now() - Date.parse(r.created_at) > BN_MAX_AGE_MS) return;
  if (polled && typeof r.id === "number" && r.id > feed.cursor) feed.cursor = r.id;
  if (m.kind === "update") {
    if (m.wait) return;   // a spoken 5/15 minute notice: heard in the call, not a result
    feed.pend.delete(id);
    if (!feed.upd.has(id)) { feed.upd.set(id, { id, text: String(r.text || ""), m }); if (feed.upd.size > 60) feed.upd.delete(feed.upd.keys().next().value); }
  } else {
    if (feed.upd.has(id)) return;
    const old = feed.pend.get(id) || {};
    const rank = { open: 1, sent: 1, taken: 2 };
    const stage = m.warn ? (old.stage || m.stage) : ((rank[m.stage] || 0) >= (rank[old.stage] || 0) ? m.stage : old.stage);
    const moved = !m.warn && stage !== old.stage;   // pickup (open -> taken) answers the 'nobody has picked it up' notice: it goes
    feed.pend.set(id, { id, tab: String(m.tab || old.tab || "main"), stage, since: Number(m.since) || old.since || Date.now(),
                        warn: m.warn || (moved ? 0 : old.warn) || 0, note: m.note || (moved ? "" : old.note) || "" });
  }
  bnRender();
}
function bnLocalPending(id, to) {   // the call's own 'Sent to ...' row: the strip starts at once; the worker's row (same id) replaces it
  if (!id || feed.upd.has(String(id)) || feed.pend.has(String(id))) return;
  const hq = String(to).toLowerCase() === "hq";
  feed.pend.set(String(id), { id: String(id), tab: hq ? "HQ" : String(to || "main").replace(/^./, c => c.toUpperCase()), stage: hq ? "sent" : "open", since: Date.now(), warn: 0, note: "" });
  bnRender();
}
function bnText(u) {
  const m = u.m, tab = m.tab || "Main", sum = String(m.sum || u.text).replace(/^Update:\s*\S+\s+(finished|replied)\.?\s*/i, "");
  return T(m.hq ? "bnReplied" : m.blocked ? "bnBlocked" : "bnFinished", tab, sum);
}
const bnMin = p => Math.max(0, Math.floor((Date.now() - p.since) / 60000));
const bnPendText = p => `${p.tab}: ${T({ open: "pendOpen", taken: "pendTaken", sent: "pendSent" }[p.stage] || "pendOpen")} · ${T("minShort", bnMin(p))}`;
function bnRead(u) { feed.readNext = [u.id]; openPanel(); }   // the banner stays until the start row (with the read list) is really inserted: see startCall()
function bnDismiss(u) { bnMark(u.id); feed.upd.delete(u.id); bnRender(); }
function bnResEl(u, inCall) {   // inside a call the text itself is the result (no 'Read it to me': the call is already open)
  const b = $("div", "line-bn res" + (u.m.blocked ? " blocked" : "")); b.dataset.id = u.id;
  const x = $("button", "line-bn-x", T("bnDismiss")); x.type = "button"; x.addEventListener("click", () => bnDismiss(u));
  b.append($("span", "line-bn-text", bnText(u)));
  if (!inCall) { const rd = $("button", "line-bn-read", T("bnRead")); rd.type = "button"; rd.addEventListener("click", () => bnRead(u)); b.append(rd); }
  b.append(x); return b;
}
function bnRender() {
  const seen = bnDismissed();
  const res = [...feed.upd.values()].filter(u => !seen.has(u.id)).reverse();   // newest first
  const pend = [...feed.pend.values()].filter(p => !seen.has(p.id) && !feed.upd.has(p.id) && Date.now() - p.since < BN_MAX_AGE_MS);
  if (P && P.pend) {   // inside the call: the same strip, under the title
    P.pend.textContent = "";
    pend.slice(0, BN_SHOW).forEach(p => P.pend.append(pendEl(p)));
    res.slice(0, BN_SHOW).forEach(u => P.pend.append(bnResEl(u, true)));   // an unread result is never hidden by opening a call: it shows here until read or dismissed
    P.pend.hidden = !pend.length && !res.length;
  }
  if (!feed.uid || (!res.length && !pend.length)) { if (feed.box) { feed.box.hidden = true; feed.box.textContent = ""; } return; }
  if (!feed.box) { feed.box = $("section", "line-banners"); feed.box.id = "line-banners"; feed.box.setAttribute("aria-label", T("bnLabel")); document.body.append(feed.box); }
  feed.box.hidden = !!call;   // while a call is open the call itself shows everything
  bnPlace();
  feed.box.textContent = "";
  const shown = feed.all ? res : res.slice(0, BN_SHOW);
  shown.forEach(u => feed.box.append(bnResEl(u, false)));
  if (res.length > shown.length) { const mo = $("button", "line-bn-more", T("bnMore", res.length - shown.length)); mo.type = "button"; mo.addEventListener("click", () => { feed.all = true; bnRender(); }); feed.box.append(mo); }
  pend.slice(0, BN_SHOW).forEach(p => feed.box.append(pendEl(p)));
}
/* The banner sits directly under the CRM's own top bar (the one that holds the Talk button), never over it. */
function bnPlace() {
  if (!feed.box) return;
  let bar = document.querySelector(".top-tools");
  while (bar && bar.parentElement && bar.parentElement !== document.body && bar.parentElement.getBoundingClientRect().height < 150) bar = bar.parentElement;
  feed.box.style.top = (bar ? Math.max(0, Math.round(bar.getBoundingClientRect().bottom)) : 0) + "px";
}
window.addEventListener("resize", bnPlace); window.addEventListener("scroll", bnPlace, { passive: true });
function pendEl(p) {
  const e = $("div", "line-bn pend" + (p.warn ? " warn" : ""), ""); e.dataset.id = p.id; e.dataset.stage = p.stage;
  e.append($("span", "line-bn-text", bnPendText(p)));
  if (p.warn && p.note) e.append($("span", "line-bn-note", p.note));
  return e;
}

/* ---------------- panel ---------------- */
function build() {
  const root = $("section", "line-panel"); root.id = "line-panel"; root.hidden = true;
  root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "BEJÚ Line");
  const bgl = $("div", "line-bg"); bgl.setAttribute("aria-hidden", "true");
  ["b1", "b2", "b3", "b4"].forEach(b => bgl.append($("i", "line-blob " + b)));
  const top = $("header", "line-top"), h = $("h2"); h.append("BEJÚ ", $("em", "", "Line"));
  const status = $("div", "line-status", T("ready")); status.setAttribute("aria-live", "polite");
  const histBtn = $("button", "line-hist-btn", T("history")); histBtn.type = "button";
  const x = $("button", "line-x", T("end")); x.type = "button";
  const title = $("div", "line-title"); title.append(h, status);
  top.append(title, histBtn, x);
  const log = $("div", "line-log"); log.setAttribute("aria-live", "polite");
  const hist = $("div", "line-hist"); hist.hidden = true;
  const pend = $("div", "line-pend"); pend.hidden = true; pend.setAttribute("aria-live", "polite");   // v3.3: what is still waiting (the same strip as the banner)
  const foot = $("footer", "line-foot");
  const stateEl = $("div", "line-state", T("tapTalk")); stateEl.setAttribute("aria-hidden", "true");
  const mic = $("div", "line-mic", T("micOff")); mic.setAttribute("aria-live", "polite");   // v3.2: SEE whether the microphone is open
  const talk = $("button", "line-talk", ""); talk.type = "button"; talk.setAttribute("aria-label", T("tapToTalk"));
  const opts = $("div", "line-opts");
  const lg = $("select"); [["en-US", "English"], ["en-GB", "English UK"], ["lt-LT", "Lietuvių"]].forEach(([v, t]) => { const o = $("option", "", t); o.value = v; lg.append(o); });
  lg.value = lang; lg.setAttribute("aria-label", T("language"));
  const kbd = $("button", "line-kbd", ""); kbd.type = "button"; kbd.setAttribute("aria-label", T("typeToggle")); kbd.setAttribute("aria-expanded", "false");
  opts.append(lg, kbd);
  const type = $("form", "line-type"), inp = $("input"); inp.type = "text"; inp.placeholder = T("typeHere"); inp.maxLength = 1500;
  inp.setAttribute("aria-label", "Type a message"); inp.autocomplete = "off"; type.hidden = true;
  const send = $("button", "", T("send")); send.type = "submit"; type.append(inp, send);
  const orb = $("div", "line-orb"), rings = $("div", "line-rings");
  rings.setAttribute("aria-hidden", "true"); rings.append($("i", "line-ring r1"), $("i", "line-ring r2"), $("i", "line-ring r3"));
  const core = $("i", "line-core"); core.setAttribute("aria-hidden", "true");
  orb.append(rings, core, talk);
  const dock = $("div", "line-dock"); dock.append(opts, type);
  foot.append(stateEl, mic, orb, dock);
  root.append(bgl, top, pend, log, hist, foot);
  document.body.append(root);

  talk.addEventListener("click", onTalk);
  x.addEventListener("click", () => closePanel({}));
  histBtn.addEventListener("click", toggleHistory);
  lg.addEventListener("change", () => { lang = lg.value; localStorage.setItem(LS("lang"), lang); relabel(); });
  kbd.addEventListener("click", () => { type.hidden = !type.hidden; kbd.setAttribute("aria-expanded", String(!type.hidden)); if (!type.hidden) inp.focus(); });
  type.addEventListener("submit", async e => {
    e.preventDefault(); const t = inp.value.trim(); if (!t) return;
    unlockAudio(); stopSpeaking(); stopListening(); tEnd = performance.now();
    const ok = await submit(t, null, true);   // the draft stays in the box until the send really worked
    if (ok && inp.value.trim() === t) inp.value = "";
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !root.hidden) closePanel({}); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && call) { if (!wake) lockScreen(); if (rec && !listener.hasText()) { stopRec(); recTries = 0; kickMic(); } else kickMic(); } });   // iOS may have killed the session in the background
  P = { root, status, pend, log, hist, talk, histBtn, inp, stateEl, mic, orb, x, send, type, kbd, lg };
}
function relabel() {
  if (!P) return;
  P.x.textContent = T("end"); P.send.textContent = T("send"); P.inp.placeholder = T("typeHere"); P.talk.setAttribute("aria-label", T("tapToTalk"));
  P.kbd.setAttribute("aria-label", T("typeToggle")); P.lg.setAttribute("aria-label", T("language"));
  micUi(); P.histBtn.textContent = P.hist.hidden ? T("history") : T("back"); setState(state);
}
function setStatus(t) { if (P) P.status.textContent = t; }
function setState(s) {
  state = s; if (!P) return;
  P.talk.className = "line-talk " + s; P.root.dataset.state = s;
  P.stateEl.className = "line-state " + s;
  P.stateEl.textContent = { idle: T("tapTalk"), listening: T("listening"), thinking: T("thinking"), speaking: T("speaking") }[s] || ""; micUi();
  setStatus({ idle: call && recWanted && !userPaused && !micBlocked ? T("micOffTry") : handsFree ? T("stIdleHf") : T("stIdle"), listening: T("stListen"), thinking: T("thinking"), speaking: T("stSpeak") }[s]);
}
/* v3.2 (c): a small visible mic state, so he can SEE when the microphone is open. */
function micUi() {
  if (!P) return;
  const on = !!rec, why = userPaused ? T("micPaused") : on ? T("micOn") : (call && recWanted ? T("micOffTry") : T("micOff"));
  P.root.dataset.mic = on ? "on" : "off"; P.mic.className = "line-mic " + (on ? "on" : "off"); P.mic.textContent = why;
}
function level() { if (!P) return; P.orb.style.setProperty("--lvl", "1"); clearTimeout(lvlT); lvlT = setTimeout(() => P && P.orb.style.setProperty("--lvl", "0"), 170); }
function audible(on) { if (P) P.root.dataset.audio = on ? "on" : ""; }
function add(cls, text) { const e = $("div", cls, text); P.log.append(e); P.log.scrollTop = P.log.scrollHeight; return e; }
function note(text, kind) { return add("line-note" + (kind ? " " + kind : ""), text); }

async function openPanel() {
  HG.bump();
  if (!P) build();
  P.root.hidden = false; P.hist.hidden = true; P.log.hidden = false; relabel();
  unlockAudio(); flushEnds();
  // v3.1: nothing to tap after Talk. The recognizer is started INSIDE this tap (iOS only allows it from a user gesture): startCall() runs
  // synchronously up to its first await (it takes the call generation), so listen() below belongs to the new call.
  userPaused = false; micBlocked = false; recTries = 0; recFailNoted = false;
  clearInterval(micDogT); micDogT = setInterval(micWatchdog, WATCHDOG_MS);   // v3.2: whatever else happens, the open call gets its microphone back
  const starting = call ? null : startCall();
  bnRender();
  lockScreen();   // after startCall took the call generation: the wake lock belongs to THIS call (final Codex v3.1 #14)
  if (SR) listen(); else { setState("idle"); note(T("noSpeechApi"), "err"); }
  if (starting) await starting;
  if (state !== "listening" && !speakingNow) setState("idle");
}

/* ---------------- ending a call: always tried, retried, remembered ---------------- */
const endsKey = LS("ends");
const END_MIN_MS = 1000, END_MAX_MS = 30000, END_KEEP_MS = 24 * 3600 * 1000;
const readEnds = () => { try { return JSON.parse(localStorage.getItem(endsKey) || "[]").filter(e => e && e.call && e.req && !(e.at && Date.now() - e.at > END_KEEP_MS)).slice(-20); } catch { return []; } };
const writeEnds = l => { try { localStorage.setItem(endsKey, JSON.stringify(l.slice(-20))); } catch {} };
let endT = null, endDelay = 0, flushingEnds = false, flushAgain = false;
async function sendEnd(c, req, user) {   // ONE attempt; flushEnds() owns the retrying
  try { await rawInsert({ call_id: c, role: "simas", text: "", meta: { kind: "end", req }, ...(user ? { user_id: user } : {}) }); writeEnds(readEnds().filter(e => e.req !== req)); return true; }
  catch (e) { return false; }
}
/* Codex final 12-12 #9: every remembered End is retried with bounded backoff (1 s, 2 s ... 30 s) for as long as the page is open, and at
   once when the network comes back or a login happens, until the server has acknowledged it. Entries of a DIFFERENT signed-in user
   wait (RLS would refuse them) and are dropped after 24 h. */
async function flushEnds() {
  if (flushingEnds) { flushAgain = true; return; } flushingEnds = true;
  try { for (const e of readEnds()) { if (authUid && e.user && e.user !== authUid) continue; await sendEnd(e.call, e.req, e.user); } }
  finally { flushingEnds = false; }
  clearTimeout(endT); endT = null;
  if (flushAgain) { flushAgain = false; return flushEnds(); }   // an End was remembered while this round was running
  const left = readEnds().filter(e => !(authUid && e.user && e.user !== authUid));
  if (!left.length) { endDelay = 0; return; }
  endDelay = Math.min(END_MAX_MS, endDelay ? endDelay * 2 : END_MIN_MS);
  endT = setTimeout(flushEnds, endDelay);
}
window.addEventListener("online", () => { endDelay = 0; flushEnds(); });
async function closePanel(o) {
  o = o || {};
  const c = call, user = callUser, g = G.bump(); HG.bump();   // every pending continuation of this call (and any history load) is now stale
  stopListening(); stopSpeaking(); fed();
  clearInterval(micDogT); micDogT = null; clearTimeout(retryT); retryT = null; epochWait = 0; recTries = 0; userPaused = false; micBlocked = false; recFailNoted = false; micUi();
  clearTimeout(pollT); pollT = null; clearTimeout(gapT); gapT = null;
  if (chan) { try { sb().removeChannel(chan); } catch {} chan = null; }
  wakeGen++; if (wake) { try { wake.release(); } catch {} wake = null; }   // a lock still being acquired is discarded when it arrives (lockScreen)
  call = null; callUser = null; awaiting = false; curReq = null; bubble = null; rtOK = false; heard.clear(); readyHeard = false; setTimeout(bnRender, 0);
  router.reset(null); poller.reset(); cards.clear(); failed.clear(); turnCfg.clear(); voiceMiss.clear();
  if (P) { P.root.hidden = true; P.log.textContent = ""; P.hist.textContent = ""; P.hist.hidden = true; P.log.hidden = false; }
  if (c && !o.noEnd) {
    const l = readEnds(); l.push({ call: c, req: uuid(), user, at: Date.now() }); writeEnds(l);   // remembered until the server has it
    endDelay = 0; flushEnds();
  } else if (c && o.noEnd) { const l = readEnds(); l.push({ call: c, req: uuid(), user, at: Date.now() }); writeEnds(l); }   // no session: sent after the next login
}
/* Final Codex v3.1 #14: the acquisition belongs to the call (and to the latest request): a lock that arrives after End, or after a newer request,
   is released at once; and a handle's own 'release' clears `wake` only while that handle is still the current one. */
async function lockScreen() {
  const my = ++wakeGen, g = G.get(), c = call;
  try {
    if (!("wakeLock" in navigator)) return;
    const h = await navigator.wakeLock.request("screen");
    if (my !== wakeGen || !G.ok(g) || !call || call !== c) { try { h.release(); } catch {} return; }
    if (wake && wake !== h) { try { wake.release(); } catch {} }
    wake = h;
    h.addEventListener("release", () => { if (wake === h) wake = null; });
  } catch {}
}

/* ---------------- dead-air watchdog ---------------- */
function watch(ms, what) {
  clearTimeout(dogT); const g = G.get();
  dogT = setTimeout(() => {
    if (!G.ok(g)) return;
    const t = T("noAnswer", what);
    note(t, "err"); speak({ text: T("noAnswerSpoken"), lang });
    awaiting = false; if (!speakingNow) setState("idle");
  }, ms);
}
function fed() { clearTimeout(dogT); dogT = null; }

/* ---------------- rows out ---------------- */
const voiceMeta = () => ({ voice: voicePlan(lang).clip ? EN_VOICE : "device", lang });   // old workers obey this; the v3.1 worker ignores it for English
async function rawInsert(row) {
  const { data, error } = await sb().from("line_turns").insert(row).select("id").single();
  if (error) throw error;
  return data.id;
}
function insertRow(meta, text, c, req) {   // user_id is the database default (auth.uid()); no extra await before the insert
  if (!c) return Promise.reject(new Error("no call"));
  return rawInsert({ call_id: c, role: "simas", text: text || "", meta: { ...meta, req: req || uuid() }, ...(callUser ? { user_id: callUser } : {}) });
}
async function startCall() {
  const g = G.bump(); const c = uuid(); call = c;
  poller.reset(); router.reset(c); cards.clear(); failed.clear(); turnCfg.clear(); voiceMiss.clear(); bubble = null; curReq = null;
  let u = null;   // Codex final 12-12 #11: resolve into a LOCAL, check this call is still the current one, THEN assign
  try { const { data: { session } } = await sb().auth.getSession(); u = session && session.user ? session.user.id : null; } catch { u = null; }
  if (!G.ok(g) || call !== c) return;
  callUser = u;
  note(T("callStarted"));
  try {
    chan = sb().channel("line-" + c)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "line_turns", filter: "call_id=eq." + c }, p => { if (G.ok(g)) router.push(p.new); })   // Realtime only feeds the router; it never moves the poll cursor
      .subscribe(st => { if (G.ok(g)) rtOK = st === "SUBSCRIBED"; });
  } catch { chan = null; }
  if (STANDALONE) note(T("safariTip"), "err");
  readyHeard = false;
  const rd = feed.readNext.splice(0);   // 'Read it to me' from a banner: the worker speaks these stored updates in this new call
  try { await insertRow({ kind: "start", ...voiceMeta(), ...(rd.length ? { read: rd } : {}) }, "", c); rd.forEach(id => { bnMark(id); feed.upd.delete(id); }); bnRender(); if (!G.ok(g)) return; if (!readyHeard) watch(10000, "no ready signal"); }
  catch (e) { if (G.ok(g)) note(T("notOpen", e.message || "error"), "err"); }
  if (G.ok(g)) pollLoop(g);
}
async function pollOnce(g) {
  const c = call; if (!c) return;
  try {
    const { data } = await sb().from("line_turns").select("id,call_id,role,text,meta,created_at,audio").eq("call_id", c).eq("role", "line").gt("id", poller.since()).order("id").limit(poller.limit);
    if (!G.ok(g) || c !== call) return;
    const more = poller.ingest(data || []);   // the cursor moves here and ONLY here
    (data || []).forEach(r => router.push(r));
    router.tick();
    if (more) return pollOnce(g);
  } catch {}
}
function pollLoop(g) {
  clearTimeout(pollT);
  if (!G.ok(g)) return;
  pollOnce(g).then(() => { if (G.ok(g)) pollT = setTimeout(() => pollLoop(g), awaiting || router.pending() ? (rtOK ? 700 : 400) : 4000); });
}
function kick() { if (call) { const g = G.get(); clearTimeout(pollT); pollLoop(g); } }
async function fetchClip(id) {
  try { const { data } = await sb().from("line_turns").select("audio").eq("id", id).single(); return (data && data.audio) || null; }
  catch { return null; }
}
async function waitAudio(id, ms, g) {   // the clip is attached to the same row after the text: look a few times, then give up (iPhone voice)
  const end = Date.now() + ms;
  let d = 250;   // look quickly at first, then less often: a late clip must not turn into dozens of requests
  while (Date.now() < end && G.ok(g)) { const a = await fetchClip(id); if (a) return a; await new Promise(r => setTimeout(r, d)); d = Math.min(1000, Math.round(d * 1.6)); }
  return null;
}

/* ---------------- rows in (ordered, current turn only) ---------------- */
function onEvent(r, info) {
  const m = r.meta || {}, k = m.kind, stale = info && info.stale, g = G.get();
  const cfg = turnCfg.get(m.req) || { lang: m.lang || lang, voice: voicePlan(m.lang || lang).clip ? EN_VOICE : "device" };
  const itemLang = m.lang || cfg.lang;
  const clip = () => r.audio ? r.audio : (m.ap ? waitAudio(r.id, CLIP_WAIT_MS, g) : null);
  if (k === "ready") { readyHeard = true; fed(); setStatus(T("lineReady")); return; }
  if (info && info.late && k === "end") return;   // a recovered hole: show its words, never re-run the turn's ending
  if (m.req && m.req === curReq) { heard.add(m.req); fed(); }
  if (awaiting && m.req === curReq && k !== "end") watch(30000, "reply stopped");
  if (k === "say") {
    if (bubble && bubbleReq === m.req) { bubble.textContent += " " + r.text; P.log.scrollTop = P.log.scrollHeight; }
    else { bubble = add("line-msg line-it", r.text); bubbleReq = m.req; }
    speak({ text: r.text, clip: clip(), lang: itemLang, voice: cfg.voice, req: m.req, pr: m.pr });
  }
  else if (k === "tool") { if (!speakingNow) setStatus(T("checking")); }
  else if (k === "confirm") { confirmCard(m, r.text); if (!stale || m.reread) speak({ text: r.text, clip: clip(), lang: itemLang, voice: cfg.voice, req: m.req, pr: m.pr }); }
  else if (k === "handoff") { if (m.id && !m.cancelled && !m.dup && !m.inprogress && !m.nudge) bnLocalPending(m.id, m.to); outcome(m, r.text, "ok"); if (!m.dup && !m.inprogress) speak({ text: r.text, clip: clip(), lang: itemLang, voice: cfg.voice, req: m.req }); }   // "Done, I've asked main…" / "Cancelled." are SAID (v3.1)
  else if (k === "pending") bnIngest(r);
  else if (k === "update") { if (m.id && !m.wait) { bnMark(m.id); feed.upd.delete(String(m.id)); feed.pend.delete(String(m.id)); bnRender(); } note(r.text, "ok"); speak({ text: r.text, clip: clip(), lang: itemLang, voice: cfg.voice, req: m.req }); }
  else if (k === "error") { outcome(m, r.text, "err"); speak({ text: r.text, clip: clip(), lang: itemLang, voice: cfg.voice, req: m.req, pr: m.pr }); if (!m.pid) { awaiting = false; if (!speakingNow && !sayQ.length) afterSpeech(); } }
  else if (k === "end") { if (m.req === curReq || !m.req) { awaiting = false; fed(); if (!speakingNow && !sayQ.length) afterSpeech(); } }
}

/* ---------------- Confirm cards: TEXT ONLY. The Line reads the request out loud; the founder's next words ("yes" / "no") answer it ---------------- */
function confirmCard(m, text) {
  const pid = String(m.pid || ""); if (!pid) return;
  if (cards.has(pid)) { const have = cards.get(pid); if (m.tap && !have.tap) addTap(have, pid); return; }   // a re-read of a card already on screen: it is spoken again (onEvent), nothing is drawn twice
  const c = $("div", "line-card");
  c.append($("b", "", T("needsTap", m.to || "main")), $("p", "", m.body || text));
  if (m.said) c.append($("p", "line-said", T("youSaid", m.said)));
  if (m.cut) c.append($("p", "line-warn", T("cardCut")));
  if (m.outside || (m.tainted && m.outside == null)) c.append($("p", "line-warn", T("tainted")));
  const msg = $("p", "line-card-msg", ""); msg.hidden = true; c.append(msg);
  const ctl = { el: c, msg, timer: null, final: false,
    say(text) { msg.hidden = !text; msg.textContent = text || ""; },
    finish(text) { ctl.final = true; clearTimeout(ctl.timer); c.classList.add("line-done"); msg.hidden = false; msg.textContent = text; } };
  cards.set(pid, ctl);
  if (m.tap) addTap(ctl, pid);
  P.log.append(c); P.log.scrollTop = P.log.scrollHeight;
}
/* Final Codex v3.1 #9: a tiny tap fallback, ONLY on a card the worker flagged meta.tap (its voice state was lost in a restart). Never otherwise. */
function addTap(ctl, pid) {
  const b = $("button", "line-tap", T("tapConfirm")); b.type = "button"; ctl.tap = b; ctl.el.append(b);
  b.addEventListener("click", async () => {
    const c = call, g = G.get(); if (!c || ctl.final) return;
    b.disabled = true; const req = uuid();
    router.begin(req); curReq = req; awaiting = true; turnCfg.set(req, voiceMeta()); setState("thinking");
    try { const id = await insertRow({ kind: "confirm", pid, ...voiceMeta() }, "", c, req); if (!G.ok(g)) return; router.setServerId(req, id); }
    catch { if (G.ok(g)) { b.disabled = false; awaiting = false; setState("idle"); } }
  });
}
function outcome(m, text, cls) {
  const ctl = m.pid ? cards.get(String(m.pid)) : null;
  if (!ctl) { note(text, cls); return; }
  if (m.kind === "handoff" && m.inprogress) { ctl.say(T("cardFiling")); return; }   // being filed right now: not cancelled, not done
  if (m.kind === "handoff") { ctl.finish(m.cancelled ? T("cardCancelled") : T("cardSent", m.to || "main")); return; }
  if (m.retryable) { ctl.say(T("cardRetry")); return; }   // the worker could not file it: it is still waiting for a yes
  ctl.finish(T("cardInvalid"));
}

/* ---------------- sending a turn ---------------- */
function addMe(text) { return add("line-msg line-me", text); }
function markFailed(el, text, req) {   // v3.1: no Retry button. Saying (or typing) the same words again is the same request (idempotent).
  el.classList.add("line-failed");
  failed.set(text, { req, el });
}
async function fetchReqEvents(c, req) {   // everything the worker already wrote for one request (Retry after a lost send response)
  const { data, error } = await sb().from("line_turns").select("id,call_id,role,text,meta,created_at,audio").eq("call_id", c).eq("role", "line").eq("meta->>req", req).order("id");
  if (error) throw error;
  return data || [];
}
async function submit(text, reqIn, typed, elIn, asr) {
  let f = failed.get(text);
  if (!reqIn && f) { reqIn = f.req; elIn = f.el; }   // same words again after a failure = the same request (idempotent)
  if (reqIn && router.isKilled(reqIn)) reqIn = null;   // interrupted = final (Codex final 12-12 #8): an explicit resend is a NEW request id
  if (!call) await startCall();
  const g = G.get(), c = call; if (!c) return false;
  let req = reqIn || uuid(); const retry = !!reqIn;
  const el = elIn || addMe(text);
  el.classList.remove("line-failed"); el.classList.add("line-sending");
  const prior = retry ? turnCfg.get(req) : null;   // a retry keeps the language (so the voice) of the ORIGINAL utterance (17)
  const cfg = prior ? { voice: voicePlan(prior.lang).clip ? EN_VOICE : "device", lang: prior.lang } : voiceMeta();
  if (!prior) turnCfg.set(req, { lang: cfg.lang, voice: cfg.voice });
  router.begin(req); curReq = req; setState("thinking"); awaiting = true; measured = false; if (!retry) bubble = null;
  if (retry) {   // the first attempt may have been stored and answered while its response was lost: show that answer, do not lose it
    try {
      const rows = await fetchReqEvents(c, req);
      if (!G.ok(g) || curReq !== req) return false;
      router.replay(rows);
      if (router.ended(req)) {   // already answered completely: nothing to send again
        failed.delete(text); el.classList.remove("line-sending"); if (P && P.inp.value.trim() === text) P.inp.value = "";
        awaiting = false; fed(); if (!speakingNow && !sayQ.length) afterSpeech();
        return true;
      }
      if (router.endedUnclean(req)) {   // the earlier attempt ended without an answer: send the words as a NEW request (the old id would be deduplicated away)
        const old = req; req = uuid(); turnCfg.set(req, turnCfg.get(old)); router.begin(req); curReq = req; awaiting = true;
      }
    } catch (e) { if (!G.ok(g) || curReq !== req) return false; }   // could not look: send again (same request id: safe)
  }
  try {
    const id = await insertRow({ kind: "say", ...cfg, ...(asr ? asrMeta(asr) : {}) }, text.slice(0, 1500), c, req);   // asr = what the recognizer knew (spoken turns only; typed text never confirms)
    if (!G.ok(g)) return false;
    router.setServerId(req, id); failed.delete(text); el.classList.remove("line-sending");
    if (P && P.inp.value.trim() === text) P.inp.value = "";   // the draft is cleared only when the send really worked (also after Retry)
    if (curReq === req && awaiting && !heard.has(req)) watch(25000, "no reply");   // only the CURRENT request, and only while nothing came back yet (12)
    kick();
    return true;
  } catch (e) {
    if (!G.ok(g)) return false;
    el.classList.remove("line-sending");
    const wasDead = router.isKilled(req);   // interrupted while the insert was in flight: its answer is never shown or replayed
    router.hold(req);   // the send may have landed: its answer is kept for Retry (no-op for a dead request)
    markFailed(el, text, wasDead ? null : req);
    note(T("notSent"), "err");
    if (curReq === req) {   // a late failure of an OLDER request must not touch the newer request's state (12)
      awaiting = false; curReq = null; setState("idle"); speak({ text: T("notSent"), lang });
    }
    return false;
  }
}

/* ---------------- tap / interrupt ---------------- */
function interruptTurn() {
  const dead = curReq; quietUntil = performance.now() + EPOCH_SETTLE_MS;
  stopSpeaking();   // the playback generation moves NOW: nothing queued or arriving for the old answer can start
  if (dead) { router.kill(dead); curReq = null; awaiting = false; fed(); }
  if (call && dead && interruptOK) {
    const c = call, g = G.get();
    insertRow({ kind: "interrupt", of: dead }, "", c).catch(e => {
      if (!G.ok(g)) return;
      if (/row-level security|policy|42501|permission/i.test((e && (e.message || e.code)) || "")) { if (interruptOK) { interruptOK = false; note(T("interruptOff")); } }
    });
  }
}
function onTalk() {
  unlockAudio();
  if (state === "speaking") { interruptTurn(); listen(); return; }
  if (state === "listening") { if (!listener.send()) { userPaused = true; stopListening(); setState("idle"); pump(); } return; }   // a tap on an empty listening call = mute (the watchdog respects it)
  if (state === "thinking") { interruptTurn(); listen(); return; }
  listen();
}

/* ---------------- speech -> text ---------------- */
function listen() {   // called from a TAP (open, orb): the one place iOS surely allows start()
  if (!SR) { setStatus(T("noSpeechApi")); return; }
  userPaused = false; micBlocked = false; recTries = 0; recFailNoted = false; epochWait = 0;
  stopRec(); listener.reset(); recWanted = true; listenSince = Date.now();
  startRec(epoch);
}
/* v3.2: may the microphone be open right now? (the call is open, the panel is showing, he did not mute it, it is not blocked, no draft is being typed) */
const epochWaiting = () => epochWait !== 0 && epochWait === epochGen;   // the 400 ms quiet gap before a prompt's listening session
const mayListen = () => !!(SR && call && P && !P.root.hidden && !userPaused && !micBlocked && !(document.activeElement === P.inp && P.inp.value.trim()));
/* retry start() with backoff (200 ms, 500 ms, 1 s, 2 s ...); after MAX_QUICK_TRIES the quick retries stop (one quiet note) and only the 2 s watchdog goes on */
function scheduleRec(ms) {
  if (retryT || rec || !call) return;
  const g = G.get(), d = ms != null ? ms : RETRY_MS[Math.min(recTries, RETRY_MS.length - 1)];
  retryT = setTimeout(() => { retryT = null; if (!G.ok(g) || rec || !mayListen() || epochWaiting()) return; recWanted = true; startRec(epoch); }, d);
}
function micWatchdog() {   // every 2 s while the call is open
  if (!call || !SR) return;
  if (speakingNow && speakStart && performance.now() - speakStart > STUCK_SPEAK_MS && curForce) curForce();   // a sentence that never finished: audio stopped, then the SAME end path as a natural end (Final Codex v3.2 #2)
  if (!mayListen() || epochWaiting() || retryT) return;
  if (rec) {   // a session with no sign of life for ~50 s may be dead (iOS can drop it without onend): replace it, unless he is mid-sentence
    if (performance.now() - (rec.t0 || 0) > RECYCLE_MS && !listener.hasText() && !speakingNow) { stopRec(); startRec(epoch); }
    return;
  }
  recWanted = true; startRec(epoch);
}
function kickMic() { if (call && mayListen() && !rec && !epochWaiting()) { recWanted = true; clearTimeout(retryT); retryT = null; startRec(epoch); } }
function startRec(ep) {   // one recognition session; iOS ends them by itself and the transcript is kept (finding 16)
  if (!SR || !call) return false;
  if (rec) { if ((ep || null) === (rec.ep || null)) return true; stopRec(); }   // never two sessions
  clearTimeout(retryT); retryT = null;
  const r = new SR(); rec = r; r.base = 0; r.n = 0; r.drop = new Set(); const g = listenGen = G.get();   // every callback below is valid only for THIS recognizer in THIS call
  r.ep = ep || null; r.t0 = performance.now();   // the listening session (epoch) this recognizer belongs to, and when it started
  const live = () => rec === r && G.ok(g);
  r.lang = lang; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
  r.onresult = e => {
    if (!live()) return;
    r.t0 = performance.now();   // proof of life (the 50 s recycle counts from the last result)
    const n = e.results.length; r.n = n;
    /* Final Codex v3.2 #1: while she speaks (and for the quiet gap after) every result is dropped for good, but the recognizer FINALIZES the SAME result entry
       later (interim 'stop' at index i, then final 'stop' at index i). So a dropped entry is remembered in r.drop until it is final; the moment it is final it is
       checked ONCE for a stop word (then forgotten: a repeated delivery of the same final can never cut in twice). Interim results never interrupt. */
    if (speakingNow || performance.now() < quietUntil) {
      for (let i = r.base; i < n; i++) r.drop.add(i);
      r.base = n;
      for (const i of [...r.drop]) {
        const it = e.results[i];
        if (!it) { r.drop.delete(i); continue; }
        if (it.isFinal !== true) continue;   // still interim: dropped, stays remembered
        r.drop.delete(i);
        if (speakingNow && isStopCommand(it[0].transcript, true, lastSpoken)) { interruptTurn(); setState(awaiting ? "thinking" : "listening"); }
      }
      return;
    }
    let t = "", fin = true; const confs = [];
    for (let i = r.base; i < n; i++) {
      const it = e.results[i]; t += it[0].transcript + " ";
      if (it.isFinal !== true) fin = false;   // an interim result is shown, but it is never a confirmation (final Codex v3.1 #6)
      if (typeof it[0].confidence === "number" && it[0].confidence > 0) confs.push(it[0].confidence);   // 0 = the browser gave none
    }
    t = t.replace(/\s+/g, " ").trim(); if (!t) return;
    /* v3.2 (b): while she speaks, and for EPOCH_SETTLE_MS after, everything the microphone hears is HER (or the room's echo of her): DROPPED (see the top of this handler;
       the one exception is a FINAL stop word, which cuts her off). */
    if (performance.now() < echoTailUntil && isEchoTail(t)) { r.base = n; return; }   // the late tail of her own sentence, seen after the quiet gap
    if (state !== "listening") setState("listening");
    recFails = 0; recTries = 0; lastHeardAt = performance.now(); level();
    const inf = { final: fin, conf: confs.length ? Math.min(...confs) : null, card: null, gap: null, bad: true };
    if (r.ep && r.ep === epoch) { inf.card = r.ep.pr; inf.gap = Math.round(r.t0 - r.ep.playEnd); inf.bad = false; }   // recognised in the session that began after the prompt ended
    listener.result(t, inf);   // re-arms the silence deadline; nothing is sent here
  };
  r.onerror = e => {
    if (!live()) return;
    if (e.error === "not-allowed" || e.error === "service-not-allowed") { micBlocked = true; recWanted = false; note(T("micBlocked"), "err"); setState("idle"); micUi(); return; }
    if (e.error === "no-speech" || e.error === "aborted" || e.error === "network") return;   // normal on iOS: onend follows and the session is restarted silently
    recFails++;
    if (recFails >= 4 && !recFailNoted) { recFailNoted = true; note(T("recFails", e.error), "err"); }   // told once; the watchdog keeps trying
  };
  r.onend = () => {   // NOT a turn boundary: keep the words, keep the silence timer, listen on. v3.2: ALWAYS listen on while the call is open.
    if (!live()) return;
    rec = null; listener.sessionEnd(); micUi();
    if (!recWanted) return;
    const quick = performance.now() - r.t0 < 1500;   // ended almost at once: back off, so a broken engine is not hammered
    recTries = quick ? recTries + 1 : 0;
    scheduleRec(quick ? undefined : 150 + Math.min(recFails, 4) * 600);
  };
  try { r.start(); }
  catch (err) {
    if (err && (err.name === "InvalidStateError" || /already started|already running/i.test(String(err.message || "")))) { /* a session is running already: success */ }
    else {
      rec = null; recTries++; micUi();
      if (err && err.name === "NotAllowedError" && recTries > MAX_QUICK_TRIES) { /* not a gesture: only the watchdog goes on */ }
      if (recTries <= MAX_QUICK_TRIES) scheduleRec();
      else if (!recFailNoted) { recFailNoted = true; setState("idle"); setStatus(T("stIdle")); }
      return false;
    }
  }
  if (!speakingNow) setState(awaiting && !r.ep ? "thinking" : "listening");   // a prompt's own listening session always shows 'listening'
  micUi(); return true;
}
/* Final Codex v3.1 #5: after a spoken prompt (a read-back, 'which one?', 'did you say yes?') has been played TO ITS END, drop whatever the microphone
   caught meanwhile, stay quiet for EPOCH_SETTLE_MS and only then open a NEW recognizer session tagged with the prompt id. Only results of that
   session can answer the prompt, so a late echo of the Line's own voice (in a session that was open while it spoke) can never confirm it.
   v3.2: the open of that session is retried like any other start (a refused start() no longer ends the call's listening). */
function startEpoch(pr) {
  if (!SR || !call) return;
  const my = ++epochGen, g = G.get(), ep = { pr, playEnd: performance.now() };
  epoch = null; epochWait = my; recWanted = false; stopRec(); listener.reset(); micUi();
  setTimeout(() => {
    if (epochWait === my) epochWait = 0;
    if (my !== epochGen || !G.ok(g) || !call || speakingNow || sayQ.length) return;   // a newer prompt, End, or new speech: this window is void (the watchdog / next playback restarts the mic)
    epoch = ep; recWanted = true; listenSince = Date.now(); recTries = 0; if (!startRec(ep)) scheduleRec();
  }, EPOCH_SETTLE_MS);
}
function stopListening() { recWanted = false; clearTimeout(retryT); retryT = null; stopRec(); listener.reset(); if (liveEl) { liveEl.remove(); liveEl = null; } micUi(); }
function stopRec() { const r = rec; rec = null; if (r) { try { r.onresult = r.onerror = r.onend = null; r.abort(); } catch {} } micUi(); }   // detach ALL callbacks first
function showLive(t) { if (!P) return; if (!liveEl) liveEl = add("line-msg line-me line-live", ""); liveEl.textContent = t; P.log.scrollTop = P.log.scrollHeight; }
function words(s) { return (s.toLowerCase().match(/[a-ząčęėįšųūž0-9']+/g) || []); }
/* v3.2: the tail of her own sentence that the recognizer only delivers after the quiet gap: 3+ words, almost all of them words she just said */
function isEchoTail(t) {
  const w = words(t); if (w.length < 3) return false;
  const said = new Set(words(lastSpoken)); return w.filter(x => said.has(x)).length / w.length > 0.7;
}

/* ---------------- voices: English = the Mac clip only; Lithuanian (and any other language) = a phone voice, a female one first ---------------- */
const deviceVoices = forLang => rankVoices(TTS ? TTS.getVoices() || [] : [], forLang || lang);
function fallbackVoice(forLang) { return deviceVoices(forLang)[0] || null; }

/* ---------------- text -> speech: Mac clips in order, iPhone voice as the fallback ---------------- */
function unlockAudio() {
  try {
    if (!player) { player = new Audio(); player.preload = "auto"; player.setAttribute("playsinline", "");
      player.addEventListener("playing", () => audible(true)); ["pause", "ended", "error"].forEach(e => player.addEventListener(e, () => audible(false))); }
    if (!player.dataset.unlocked) { player.src = URL.createObjectURL(silentWav()); player.play().then(() => { player.dataset.unlocked = "1"; }).catch(() => {}); }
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
  item.gen = playGen;   // the playback generation this sentence belongs to: stopSpeaking() makes it stale
  item.lang = item.lang || lang;   // the language of THIS utterance (never re-read later): it decides Mac clip (English) or phone voice
  if (!voicePlan(item.lang).clip) item.clip = null;   // Lithuanian etc.: no Mac clip exists
  sayQ.push(item); pump();
}
const waitClip = (p, ms) => p ? Promise.race([Promise.resolve(p), new Promise(r => setTimeout(() => r(null), ms))]) : Promise.resolve(null);
async function pump() {
  if (speakingNow || !sayQ.length) return;
  if (state === "listening" && listener.hasText()) return;
  const item = sayQ.shift();
  if (item.gen !== playGen) return pump();   // belonged to an interrupted playback generation
  const tok = ++playTok;
  epoch = null; pendingPr = null; epochGen++; epochWait = 0;   // a new playback voids any earlier listening session and a pending one
  speakingNow = true; speakStart = performance.now(); setState("speaking");
  lastSpoken = (lastSpoken + " " + item.text).slice(-400);
  if (SR && !rec && mayListen()) { recWanted = true; listenSince = Date.now(); startRec(); }   // the microphone stays open while the Line talks (v3.2: its results are dropped, only a final stop word counts)
  const plan = voicePlan(item.lang), expected = plan.clip && !!item.clip, missed = !!(item.req && voiceMiss.has(item.req));
  const clip = plan.clip ? await waitClip(item.clip, missed ? NEXT_CLIP_WAIT_MS : CLIP_WAIT_MS) : null;
  if (tok !== playTok) return;
  let full = false;   // set only when the audio REALLY played to its natural end (not a missing clip, an error or a safety timeout)
  let forced = false;
  const done = () => { if (tok !== playTok) return; playTok++; curForce = null; clearTimeout(cutT); cutT = null; speakingNow = false; speakStart = 0; quietUntil = performance.now() + EPOCH_SETTLE_MS; echoTailUntil = performance.now() + 2500; if (full && item.pr) pendingPr = item.pr; if (sayQ.length) pump(); else afterSpeech(); };   // THE one end-of-speech path
  const ended = () => { if (tok === playTok && !forced) full = true; };
  curForce = () => { if (tok !== playTok) return; forced = true; full = false; haltAudio(); done(); };   // watchdog: stop the sound for real, then end exactly like a natural end (never a 'full' playback: no prompt epoch)
  if (clip && player && await playClip(clip, tok, done, ended, 6000 + item.text.split(/\s+/).length * 700)) return;
  if (tok !== playTok) return;
  if (plan.clip) {   // ENGLISH: never the phone's own voice. A clip that was promised but did not come = text only + one small note per answer
    if (expected && !(item.req && voiceMiss.has(item.req))) { if (item.req) voiceMiss.add(item.req); note(T("voiceOff"), "err"); }
    done(); return;
  }
  speakDevice(item.text, item.lang, tok, done, ended);
}
function firstSound() {
  if (measured || !tEnd) return; measured = true;
  const s = ((performance.now() - tEnd) / 1000).toFixed(1);
  setStatus(T("speaking") + " · " + s + " s"); P.root.dataset.firstSound = s;
}
function playClip(b64, tok, done, ended, maxMs) {
  return new Promise(res => {
    let ok = false;
    try {
      if (playerURL) URL.revokeObjectURL(playerURL);
      playerURL = URL.createObjectURL(b64blob(b64));
      player.onended = () => { if (ended) ended(); done(); };
      player.onerror = () => { if (!ok) res(false); else done(); };
      player.onplaying = () => {
        ok = true; P.root.dataset.voicePath = "mac"; firstSound(); res(true);
        // v3.2: 'ended' may never come (iOS pauses audio when the recognizer takes the audio session): resume once, and cut the clip off after its length
        clearTimeout(cutT); cutT = setTimeout(() => { if (tok === playTok) { try { player.pause(); } catch {} done(); } }, Math.max(3000, (isFinite(player.duration) && player.duration > 0 ? player.duration * 1000 + 3000 : maxMs)));
      };
      player.onpause = () => { if (tok === playTok && ok && !player.ended) { try { const pr = player.play(); if (pr && pr.catch) pr.catch(() => { if (tok === playTok) done(); }); } catch { if (tok === playTok) done(); } } };
      player.src = playerURL;
      player.play().catch(() => { if (!ok) res(false); });
      setTimeout(() => { if (!ok && tok === playTok) { try { player.pause(); } catch {} res(false); } }, 2500);
    } catch { res(false); }
  });
}
function speakDevice(text, itemLang, tok, done, ended) {
  if (!TTS) { done(); return; }
  const u = new SpeechSynthesisUtterance(text); u.lang = itemLang; u.rate = 1.0;
  const v = fallbackVoice(itemLang); if (v) u.voice = v;
  else if (!itemLang.startsWith("en") && !warnedNoVoice[itemLang] && TTS.getVoices && TTS.getVoices().length) { warnedNoVoice[itemLang] = 1; note(T("noVoice", itemLang.slice(0, 2).toUpperCase()), "err"); }
  u.onstart = () => { P.root.dataset.voicePath = "iphone"; firstSound(); };
  u.onend = () => { if (ended) ended(); done(); }; u.onerror = done;
  u.addEventListener("start", () => audible(true)); u.addEventListener("end", () => audible(false)); u.addEventListener("error", () => audible(false));
  setTimeout(() => { if (tok === playTok) done(); }, 4000 + text.split(/\s+/).length * 600);
  TTS.speak(u);
}
function stopSpeaking() {
  sayQ.length = 0; playGen++; playTok++; speakingNow = false; speakStart = 0; pendingPr = null; epoch = null; epochGen++; epochWait = 0;   // the generation moves at once: queued or in-flight sentences of the old answer never play
  curForce = null; haltAudio();
}
/* Final Codex v3.2 #2: stop ALL sound: the clip player (handlers off first, so its own onpause cannot resume it), the phone voice, the cutoff timer. Used by stopSpeaking AND the 60 s watchdog. */
function haltAudio() {
  clearTimeout(cutT); cutT = null;
  if (player) { try { player.onpause = player.onended = player.onerror = player.onplaying = null; player.pause(); try { player.currentTime = 0; } catch {} } catch {} }
  if (TTS) { try { TTS.cancel(); } catch {} }
  audible(false);
}
function afterSpeech() {
  if (speakingNow || sayQ.length) return;
  if (pendingPr && call && P && !P.root.hidden) { const pr = pendingPr; pendingPr = null; startEpoch(pr); return; }   // a prompt was played in full: listen afresh for its answer
  if (!(call && P && !P.root.hidden)) { stopRec(); setState("idle"); return; }
  // v3.2: the session that ran while she spoke simply goes on (nothing to restart); if there is none (it ended, or start() was refused) it is brought back by the retries
  if (!rec && mayListen()) { recWanted = true; recTries = 0; scheduleRec(AFTER_SPEECH_MS - 100); }
  setState(awaiting ? "thinking" : rec ? "listening" : "idle");
}

/* ---------------- history: paginated calls, complete events, confirmation text, who spoke ---------------- */
const CALLS_PER_PAGE = 15, EVENTS_PER_PAGE = 200;
const HIST_KINDS = ["say", "confirm", "cancel", "handoff", "update", "error"];
let histOffset = 0;
async function selfName() {
  try { const { data: { session } } = await sb().auth.getSession(); const u = session && session.user; const md = (u && u.user_metadata) || {}; return md.full_name || md.name || (u && u.email ? u.email.split("@")[0] : "") || T("you"); }
  catch { return T("you"); }
}
async function toggleHistory() {
  const show = P.hist.hidden, hg = HG.bump();   // navigating either way voids every history load still in flight
  P.hist.hidden = !show; P.log.hidden = show; P.histBtn.textContent = show ? T("back") : T("history");
  if (!show) return;
  P.hist.textContent = ""; histOffset = 0;
  P.hist.append($("h3", "", T("loading")));
  const me = await selfName();
  if (!HG.ok(hg)) return;
  P.hist.textContent = "";
  P.hist.append($("h3", "", T("lastCalls")));
  await loadCalls(me, hg);
}
async function loadCalls(me, hg) {
  const more = P.hist.querySelector(".line-more"); if (more) more.remove();
  const { data, error } = await sb().from("line_turns").select("id,call_id,created_at,meta").eq("role", "simas").eq("meta->>kind", "start").order("id", { ascending: false }).range(histOffset, histOffset + CALLS_PER_PAGE - 1);
  if (!HG.ok(hg)) return;   // End, sign-out, another user or navigation happened while this was loading
  if (error) { P.hist.append($("p", "line-note err", T("couldNotLoad", error.message))); return; }
  if (!histOffset && !(data || []).length) { P.hist.append($("p", "line-note", T("noCalls"))); return; }
  histOffset += (data || []).length;
  const fmt = new Intl.DateTimeFormat(langKey(lang) === "lt" ? "lt-LT" : "en-GB", { timeZone: (window.BEJU_CRM || {}).timezone || "Europe/Vilnius", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  (data || []).forEach(cr => {
    const d = $("details", "line-call"), s = $("summary"); s.append($("small", "", fmt.format(new Date(cr.created_at))), $("span", "", "…"));
    const body = $("div"); d.append(s, body); let loaded = false;
    d.addEventListener("toggle", async () => {
      if (!d.open || loaded || !HG.ok(hg)) return; loaded = true; body.append($("p", "line-note", T("loading")));
      const rows = await loadEvents(cr.call_id, body, hg);
      if (!HG.ok(hg)) return;
      body.textContent = "";
      const first = rows.find(r => r.role === "simas" && r.meta && r.meta.kind === "say" && r.text);
      s.lastChild.textContent = first ? first.text.slice(0, 80) : T("noWords");
      renderEvents(rows, body, me);
    });
    P.hist.append(d);
  });
  if ((data || []).length === CALLS_PER_PAGE) { const b = $("button", "line-more", T("olderCalls")); b.type = "button"; b.addEventListener("click", () => { if (!HG.ok(hg)) return; b.disabled = true; loadCalls(me, hg); }); P.hist.append(b); }
}
async function loadEvents(callId, body, hg) {
  const out = []; let off = 0;
  for (;;) {
    const { data, error } = await sb().from("line_turns").select("id,role,text,meta,created_at").eq("call_id", callId).in("meta->>kind", HIST_KINDS).order("id", { ascending: true }).range(off, off + EVENTS_PER_PAGE - 1);
    if (!HG.ok(hg)) return out;   // pagination stops the moment the view is no longer valid
    if (error) { body.append($("p", "line-note err", T("couldNotLoad", error.message))); break; }
    out.push(...(data || [])); if ((data || []).length < EVENTS_PER_PAGE) break; off += EVENTS_PER_PAGE;
  }
  return out;
}
function renderEvents(rows, body, me) {
  if (!rows.length) { body.append($("p", "line-note", T("nothingHere"))); return; }
  const pids = new Map();   // pid -> outcome text
  rows.forEach(r => { const m = r.meta || {}; if (r.role === "line" && m.pid && m.kind === "handoff") { if (m.inprogress) { if (!pids.has(m.pid)) pids.set(m.pid, T("cardFiling")); } else pids.set(m.pid, m.cancelled ? T("cardCancelled") : T("cardSent", m.to || "main")); } });
  rows.forEach(r => {
    const m = r.meta || {}, k = m.kind, p = $("p");
    if (r.role === "simas") {
      if (k === "say") { if (!r.text) return; p.append($("b", "", me + ": "), r.text); }
      else if (k === "confirm" || k === "cancel") p.append($("b", "", me + ": "), k === "confirm" ? T("tappedConfirm") : T("tappedCancel"));
      else return;
    } else if (k === "confirm") {
      p.append($("b", "", T("needsTap", m.to || "main") + ": "), m.body || r.text);
      if (m.said) p.append($("br"), $("i", "", T("youSaid", m.said)));
      if (m.pid && pids.has(m.pid)) p.append($("br"), $("i", "", "→ " + pids.get(m.pid)));
    } else {
      if (!r.text) return;
      p.append($("b", "", T("lineWho") + ": "), r.text);
    }
    body.append(p);
  });
}
})(typeof self !== "undefined" ? self : globalThis);
