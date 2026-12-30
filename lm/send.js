/* Sending a sign-up when our server is slow or silent (2026-12-30): the guide, the playbook and the audit use it. Stores nothing.
     const s = window.bejuSend(url, data, email);                // email: the same person keeps one try_id on this page, a corrected address is a new one
     const r = await s.first();                                  // the answer, or null: none within 8 s, or our server failed
     if (!r) s.keep(r => { the end, called once });              // goes on in the background while the page is open, quietly. s.stop() ends it without a word
     r = the final answer (r.ok: it went through after all, else refused), or null: ten more tries and none got through
   The first call is not cut off after 8 s: a slow server may still be working on it. The next try waits until it has ended.
   Every try of one person carries the same try_id, so the server counts them once. 202 = it still works on an earlier try, so we ask again later. */
(() => {
  "use strict";
  const SHOW = 8000, GIVE_UP = 30000, ids = new Map(), uses = new Map();
  const newId = () => self.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const open = r => !r || r.status >= 500 || r.status === 202;            // no final answer yet
  window.bejuSend = (url, data, who) => {
    const k = String(who || "").trim().toLowerCase(); if (!ids.has(k)) ids.set(k, newId());
    const id = ids.get(k), before = uses.get(id) || 0, body = JSON.stringify({ ...data, try_id: id }); uses.set(id, before + 1);
    let run = null, tries = 0, timer = 0, tick = null, over = false;
    async function post() {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), GIVE_UP); tries++;
      // keepalive: the sign-up goes through when they leave the page now
      try { return await fetch(url, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, signal: ac.signal, body }); }
      catch (_) { return null; } finally { clearTimeout(t); run = null; }
    }
    const go = () => run = post();
    const stop = () => { over = true; clearTimeout(timer); if (tick) removeEventListener("online", tick); };
    return {
      stop,
      again: () => before > 0 || tries > 1,                               // was there a try before this answer?
      async first() {
        const t0 = Date.now(), late = wait(SHOW).then(() => "late");
        let r = await Promise.race([go(), late]);
        if (r !== "late" && open(r) && Date.now() - t0 < SHOW - 3000) { await wait(1000); r = await Promise.race([go(), late]); }   // it failed at once (a short gap in the connection): one more try, inside the same 8 s
        return r === "late" || open(r) ? null : r;
      },
      keep(done) {
        let left = 10;
        const look = r => { if (over) return; if (!open(r) && r.status !== 429) { stop(); done(r); } else if (left > 0) timer = setTimeout(tick, tries > 2 ? 20000 : 15000); else { stop(); done(null); } };
        tick = () => { if (over || run) return; left--; clearTimeout(timer); go().then(look); };
        addEventListener("online", tick);
        if (run) run.then(look); else timer = setTimeout(tick, 15000);
      },
    };
  };
})();
