/* The 2027 Coach Playbook: page tracking, the email gate, chapter progress, the self-score.
   Tracking: one text/plain beacon per event to inbound-events (our origin only, no personal data, off under
   Do-Not-Track / GPC and off the live site unless ?track=1). The gate posts to playbook-optin; the email never
   goes into a URL, a beacon or storage. The unlock (first name only) persists in localStorage. */
(() => {
  "use strict";
  const EP = "https://zfnpvcrnujxlycmqukqs.supabase.co/functions/v1/inbound-events";
  const OPTIN = "https://zfnpvcrnujxlycmqukqs.supabase.co/functions/v1/playbook-optin";
  const KEY = "beju_playbook_v1";
  const root = document.documentElement;
  const q = new URLSearchParams(location.search);
  const PRINT = root.classList.contains("pb-print");
  const live = /(^|\.)bejucreative\.digital$/.test(location.hostname) && !q.has("test");
  const off = PRINT || navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl === true || !(live || q.get("track") === "1");
  const ss = { get(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (_) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };
  const ls = { get() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (_) { return null; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (_) {} } };
  const cl = (v, n) => String(v || "").replace(/[^\w .:\/+-]/g, "").trim().slice(0, n);

  let sid = ss.get("beju_sid");
  if (!sid) { sid = self.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); ss.set("beju_sid", sid); }
  const attr = ss.get("beju_attr") || {};
  const OWN = /^(home|engine|playbook|audit|sample|apply|plans)$/;   // our own page names never replace the outside source (ig, tt, yt, li)
  ["kw", "vid", "src", "utm_source", "utm_medium", "utm_campaign"].forEach(k => {
    const v = cl(q.get(k), 100); if (v && !(k === "src" && attr.src && !OWN.test(attr.src) && OWN.test(v.toLowerCase()))) attr[k] = k === "kw" || k === "src" ? v.toLowerCase() : v; });
  const gv = (q.get("v") || "").toUpperCase(); if (!cl(q.get("vid"), 100) && /^V\d{3}$/.test(gv)) attr.vid = gv;   // guide links carry the video as ?v=V001
  try { const h = document.referrer && new URL(document.referrer).hostname; if (h && h !== location.hostname && !attr.ref) attr.ref = h; } catch (_) {}
  // ?cid= (Instagram answers): only the sign-up gets it (window.bejuCid). It leaves the address bar at once, never goes into a beacon or a log.
  let cid = ss.get("beju_cid") || undefined; delete attr.cid;   // undefined = the field is left out of the request
  if (q.has("cid")) {
    const c = q.get("cid"); if (/^[A-Za-z0-9]{20}$/.test(c)) ss.set("beju_cid", cid = c);
    q.delete("cid"); try { history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash); } catch (_) {}
  }
  window.bejuCid = () => cid;
  ss.set("beju_attr", attr);
  const once = ss.get("beju_once") || {};
  function track(event, extra, onceKey) {
    try {
      if (onceKey) { if (once[onceKey]) return; once[onceKey] = 1; ss.set("beju_once", once); }
      if (off) return;
      const body = JSON.stringify({ ...attr, ...(extra || {}), action: "track", event, page: "playbook", sid, ...(live ? {} : { test: true }) });
      if (!(navigator.sendBeacon && navigator.sendBeacon(EP, body))) fetch(EP, { method: "POST", body, keepalive: true, mode: "no-cors" }).catch(() => {});
    } catch (_) {}
  }
  track("page_view"); track("playbook_view", { step: root.classList.contains("pb-open") ? "open" : "locked" });

  /* ---------- unlock ---------- */
  const rest = document.getElementById("rest"), tpl = document.getElementById("restTpl");
  let opened = false;
  function reveal() {
    if (opened || !tpl) return;
    opened = true;
    rest.replaceWith(tpl.content.cloneNode(true));
    root.classList.add("pb-open");
    wireAfterReveal();
  }
  const saved = ls.get();
  if (saved && saved.unlocked) {
    const n = String(saved.first || "").trim().slice(0, 40);
    const line = document.getElementById("welcomeLine");
    if (n && line) line.textContent = `Welcome back, ${n}. The full playbook is open.`;
  }

  const t0 = performance.now();
  let want = "c3";                                             // the chapter they tapped in the list: that's where the second form leads
  const EMAIL = /^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]{2,}$/;
  document.querySelectorAll("form.gate").forEach(form => {
    let seen = false;
    form.addEventListener("focusin", () => { if (!seen) { seen = true; track("gate_view", { step: form.id }, "gate_view"); } });
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (form.classList.contains("busy")) return;
      const err = form.querySelector(".err");
      const f = form.elements, E = window.bejuEmail;
      if (E) f.email.value = E.clean(f.email.value);
      const first = f.first_name.value.trim(), email = f.email.value.trim();
      f.first_name.removeAttribute("aria-invalid"); f.email.removeAttribute("aria-invalid");
      if (!first) { f.first_name.setAttribute("aria-invalid", "true"); err.textContent = "Add your first name."; f.first_name.focus(); return; }
      if (E && E.ask(f.email, err, () => form.querySelector("button[type=submit]").click())) { err.textContent = ""; return; }
      if (!EMAIL.test(email) || email.length > 200) { f.email.setAttribute("aria-invalid", "true"); err.textContent = "That email doesn't look right. Check it and try again."; f.email.focus(); return; }
      err.textContent = "";
      form.classList.add("busy");
      const btn = form.querySelector("button[type=submit]");
      btn.setAttribute("aria-busy", "true");
      let ok = true, sent = false, before = false;
      // keepalive: the sign-up goes through when they leave the page now. No answer or a server error: one more try by itself, the server keeps it to one email
      const post = () => fetch(OPTIN, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined, body });
      const body = JSON.stringify({ first_name: first, email, website: f.website.value, fill_ms: Math.round(performance.now() - t0),
            consent: true, consent_text: (form.querySelector(".consent")?.textContent || "").trim().slice(0, 300), sid, ...attr, cid: window.bejuCid(), ...(live ? {} : { test: true }) });
      try {
        let r = await post().catch(() => null), again = false;
        if (!r || r.status >= 500) { again = true; await new Promise(x => setTimeout(x, 1500)); r = await post(); }
        if (r.status === 400) ok = false;
        sent = r.ok;
        // repeat = they signed up before, so no new email goes out. After a try that failed it only means that the first one came through
        before = r.ok && !again && !form.dataset.again && (await r.json().catch(() => ({}))).repeat === true;
      } catch (_) { /* network trouble: still open the playbook; nothing is lost for the reader */ }
      form.classList.remove("busy"); btn.removeAttribute("aria-busy");
      if (!ok) { f.email.setAttribute("aria-invalid", "true"); err.textContent = "That email doesn't look right. Check it and try again."; f.email.focus(); return; }
      // not saved: ask for one more tap; the second time the playbook opens anyway, without a promise we can't keep
      if (!sent && !form.dataset.again) { form.dataset.again = "1"; err.textContent = "That didn't send. Please tap once more."; return; }
      ls.set({ unlocked: true, first: first.slice(0, 40), at: new Date().toISOString() });
      if (sent) track("lead_submit", { step: form.id }); track("playbook_unlock", { step: form.id });
      const fromCover = form.id === "gate1";
      reveal();
      // like on /audit/: nobody types name and email twice. The one exception to the rule at the top: only the cal.com link gets them, and only after a sign-up that went through
      const call = sent && document.querySelector('[data-cta="call"]');
      if (call) { const u = new URL(call.href); u.searchParams.set("name", first); u.searchParams.set("email", email); call.href = u; }
      const line = document.getElementById("welcomeLine");
      if (line) line.textContent = `Thanks, ${first.slice(0, 40)}. The full playbook is open` + (before ? ". We sent the PDF to this email before. You can also download it here." : sent ? ", and the PDF is on its way to your inbox." : ". Our email didn't go out, so please download the PDF here.");
      // still not saved: keep trying while they read, and at once when the connection is back
      if (!sent) {
        let left = 30, busy = false;
        const again = async () => {
          if (sent || busy || left-- <= 0) return;
          busy = true; const r = await post().catch(() => null); busy = false;
          if (!r || r.status >= 500 || r.status === 429) return;
          sent = true; clearInterval(timer); removeEventListener("online", again);
          if (!r.ok) return;
          track("lead_submit", { step: form.id });
          if (line) line.textContent = `Thanks, ${first.slice(0, 40)}. The full playbook is open, and the PDF is on its way to your inbox.`;
        };
        const timer = setInterval(again, 20000); addEventListener("online", again);
      }
      const target = document.getElementById(fromCover ? "start" : want);
      if (target) {
        const h = target.querySelector("h2");
        if (h && line && (!sent || before)) h.after(line, ...document.querySelectorAll(".welcome [data-pdf]"));      // no email comes: the line that says so and the PDF link stand where they land, not up on the cover
        target.scrollIntoView({ block: "start" }); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
      }
    });
  });

  /* ---------- chapter list: 3 to 8 are not on the page before the sign-up, so a tap on them goes to the second form ---------- */
  document.querySelector(".toc")?.addEventListener("click", e => {
    const a = e.target.closest("a"), gate = document.getElementById("more");
    if (opened || !a || document.getElementById(a.hash.slice(1))) return;
    e.preventDefault(); want = a.hash.slice(1);
    gate.scrollIntoView({ block: "start" });
    const h = gate.querySelector("h2"); h.tabIndex = -1; h.focus({ preventScroll: true });
  });

  /* ---------- PDF + CTA clicks ---------- */
  document.addEventListener("click", e => {
    const a = e.target.closest("a");
    if (!a) return;
    if (a.hasAttribute("data-pdf")) track("playbook_pdf");
    const c = a.getAttribute("data-cta");
    if (c) { track("playbook_cta", { step: c }); track(c === "call" ? "book_click" : "sample_click", { step: "playbook" }); }
  });

  /* ---------- progress + where you are ---------- */
  const bar = document.getElementById("prog"), where = document.getElementById("where");
  let marks = [], ticking = false, current = "";
  function collect() { marks = [...document.querySelectorAll("[data-ch]")]; }
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0})`;
      if (!where) return;
      const line = innerHeight * 0.4;
      let hit = null;
      for (const m of marks) { if (m.getBoundingClientRect().top < line) hit = m; else break; }
      const label = hit ? hit.getAttribute("data-ch") : "";
      if (label === current) return;
      current = label;
      where.textContent = label; where.classList.toggle("on", !!label);
      if (hit) track("playbook_chapter", { step: cl(label, 40) }, "ch_" + hit.id);
    });
  }
  addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll, { passive: true });
  collect(); onScroll();

  /* ---------- self-score: one line per screen ---------- */
  function wireAfterReveal() {
    collect(); onScroll();
    const quiz = document.getElementById("quiz"), result = document.getElementById("result");
    if (!quiz || !result) return;
    const LINES = [...document.querySelectorAll(".print-list li")].map(li => li.textContent);
    const text = document.getElementById("qText"), step = document.getElementById("qStep"), qbar = document.getElementById("qBar");
    const back = document.getElementById("qBack"), again = document.getElementById("qAgain");
    const opts = [...quiz.querySelectorAll(".lm-row")];
    const tiers = [...result.querySelectorAll(".tier")];
    let i = 0, answers = [], lock = false;
    function show() {
      text.textContent = LINES[i];
      step.textContent = `${i + 1} of ${LINES.length}`;
      qbar.style.transform = `scaleX(${i / LINES.length})`;
      opts.forEach(o => o.setAttribute("aria-checked", answers[i] === Number(o.dataset.v) ? "true" : "false"));
      back.hidden = i === 0;
      text.classList.remove("in"); void text.offsetWidth; text.classList.add("in");
    }
    function finish() {
      const s = answers.reduce((a, b) => a + b, 0);
      document.getElementById("scoreN").textContent = s;
      const t = tiers.find(x => s >= Number(x.dataset.min));
      tiers.forEach(x => x.classList.toggle("on", x === t));
      quiz.hidden = true; result.hidden = false;
      track("playbook_score", { step: String(s) });
      const r = result.getBoundingClientRect();
      if (r.top < 64 || r.top > innerHeight * 0.6) result.scrollIntoView({ block: "center" });
    }
    function pick(v) {
      if (lock) return;
      answers[i] = v;
      opts.forEach(o => o.setAttribute("aria-checked", Number(o.dataset.v) === v ? "true" : "false"));
      if (i === 0) track("quiz_start", { step: "playbook" }, "pb_quiz_start");
      lock = true;
      setTimeout(() => { lock = false; if (i < LINES.length - 1) { i++; show(); } else finish(); }, 220);
    }
    opts.forEach(o => o.addEventListener("click", () => pick(Number(o.dataset.v))));
    quiz.addEventListener("keydown", e => { const k = e.key.toLowerCase(); if (k === "y") pick(1); else if (k === "n") pick(0); });
    back.addEventListener("click", () => { if (i > 0) { i--; show(); } });
    again.addEventListener("click", () => { i = 0; answers = []; result.hidden = true; quiz.hidden = false; show(); opts[0].focus(); });
    show();
  }
  if (PRINT || (saved && saved.unlocked)) reveal();
  // the PDF is rendered from ?print=1: every site link must point at the live site, whatever host rendered it
  if (PRINT) document.querySelectorAll('a[href^="/"]').forEach(a => { a.href = "https://bejucreative.digital" + a.getAttribute("href"); });
})();
