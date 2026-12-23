/* The email box of our forms (2026-12-23): takes off a comma or full stop at the end, and asks "Did you mean ann@gmail.com?" for common typos.
   One tap corrects, one tap keeps what they typed; both go on with the form. Sends nothing, stores nothing.
     const E = window.bejuEmail;
     input.value = E.clean(input.value);
     if (E.ask(input, errorElement, () => submitAgain())) return;    // a question stands above errorElement; go on after their tap
     E.hint("ann@gmial.com") -> "ann@gmail.com", "" = looks fine */
(() => {
  "use strict";
  const LIKE = {
    "gmail.com": "gmail gmial.com gmal.com gmil.com gmaill.com gmali.com gamil.com gnail.com gmai.com gmaul.com gimail.com ggmail.com gmaio.com gmail.co gmail.cm gmail.om gmail.co.com gmail.comm googlemail.co",
    "hotmail.com": "hotmail hotmial.com hotmal.com hotmil.com hotmai.com hotmaill.com hormail.com hotamil.com homail.com hotmail.cm hotmail.om",
    "yahoo.com": "yahoo yaho.com yahooo.com yhoo.com yahho.com yaoo.com yahoo.cm yahoo.om",
    "outlook.com": "outlook outlok.com outloo.com outlok.com outllook.com otlook.com outlook.cm outlook.co",
    "icloud.com": "icloud iclod.com iclud.com icoud.com icloud.cm icloud.co icloud.om",
  };
  const FIX = {}; for (const [good, bad] of Object.entries(LIKE)) bad.split(" ").forEach(b => { FIX[b] = good; });
  const clean = v => String(v || "").trim().replace(/[\s,;.]+$/, "");
  function hint(v) {
    const m = /^([^\s@]+)@([^\s@]+)$/.exec(clean(v)); if (!m) return "";
    const host = m[2].toLowerCase(), to = host.replace(/\.(con|cmo|ocm|vom|xom|comm|coom|cim)$/, ".com");   // none of these endings exists
    const good = FIX[host] || FIX[to] || to;
    return good === host ? "" : `${m[1]}@${good}`;
  }
  const CSS = `.bj-fix{display:grid;gap:10px;margin:10px 0 0;padding:14px 16px;border-radius:16px;font-size:16px;line-height:1.4;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.2)}
.bj-fix p{margin:0;font-size:16px;color:inherit;max-width:none}.bj-fix b{font-weight:600;overflow-wrap:anywhere}.bj-fix div{display:flex;flex-wrap:wrap;gap:8px}
.bj-fix button{min-height:44px;padding:0 18px;border:0;border-radius:999px;font:inherit;font-size:15px;font-weight:600;cursor:pointer;color:inherit;background:transparent;box-shadow:inset 0 0 0 1px currentColor}
.bj-fix button:first-child{color:#14160c;background:#F7F5EC;box-shadow:none}.bj-fix button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.bj-fix.light{background:rgba(18,57,43,.05);box-shadow:inset 0 0 0 1px rgba(18,57,43,.18)}.bj-fix.light button:first-child{color:#F7F5EC;background:#12392B}`;
  const kept = new WeakMap();                                          // what they told us to keep, per box
  function ask(input, box, go) {
    const old = box.previousElementSibling; if (old && old.classList.contains("bj-fix")) old.remove();
    const typed = clean(input.value), good = hint(typed);
    if (!good || kept.get(input) === typed) return false;
    const d = document, el = (t, x) => { const n = d.createElement(t); if (x) n.textContent = x; return n; };
    if (!d.getElementById("bj-fix-css")) { const s = el("style", CSS); s.id = "bj-fix-css"; d.head.append(s); }
    const q = el("div"), p = el("p", "Did you mean "), row = el("div"), yes = el("button", "Yes, use that"), no = el("button", "No, keep mine");
    // dark letters in the box = a light sheet (the audit)
    const ink = window.getComputedStyle ? (getComputedStyle(input).color.match(/[\d.]+/g) || []).slice(0, 3).map(Number) : [];
    q.className = ink.length === 3 && ink[0] + ink[1] + ink[2] < 380 ? "bj-fix light" : "bj-fix"; q.setAttribute("role", "group"); q.setAttribute("aria-label", `Did you mean ${good}?`);
    p.append(el("b", good), "?"); yes.type = no.type = "button"; row.append(yes, no); q.append(p, row); box.before(q);
    const done = v => { q.remove(); input.value = v; kept.set(input, v); go(); };
    yes.addEventListener("click", () => done(good)); no.addEventListener("click", () => done(typed));
    input.addEventListener("input", () => q.remove(), { once: true });
    yes.focus();
    return true;
  }
  window.bejuEmail = { clean, hint, ask };
})();
