// Shared by the public intake pages and the signed-in portal. Never bind to auth forms.
(() => {
  const intake = 'https://zfnpvcrnujxlycmqukqs.supabase.co/functions/v1/brief-intake';
  const email = 'team@bejucreative.com';

  function draft(form, type, scope = '', extra = {}) {
    const key = 'beju:pending:' + type + ':' + scope;
    const fields = [...form.querySelectorAll('input, textarea, select')]
      .filter(el => !['password', 'file', 'hidden'].includes(el.type) && el.name !== 'website_url');
    const id = el => el.id || ('checked' === prop(el) ? el.name + ':' + el.value : el.name);
    const prop = el => /^(checkbox|radio)$/.test(el.type) ? 'checked' : 'value';
    let restored;
    try {
      restored = JSON.parse(localStorage.getItem(key));
      if (restored) for (const el of fields) {
        if (Object.hasOwn(restored.fields, id(el))) el[prop(el)] = restored.fields[id(el)];
      }
    } catch { restored = null; }
    return {
      restored,
      save(metadata) {
        const values = fields.map(el => [id(el), el[prop(el)]]);
        try {
          localStorage.setItem(key, JSON.stringify({ ...extra, ...metadata, form_type: type, fields: Object.fromEntries(values) }));
          return true;
        } catch { return false; }
      },
      clear() { try { localStorage.removeItem(key); } catch {} }
    };
  }

  function failure(box, button, saved, reason = '') {
    box.hidden = false;
    box.textContent = "That didn't send. " + reason + (saved ? 'Your answers are saved on this device. ' : 'Keep this page open. ') + 'Tap to retry or email us at ';
    const link = document.createElement('a');
    link.href = 'mailto:' + email;
    link.textContent = email;
    box.append(link);
    button.textContent = 'Tap to retry';
  }

  // brief-intake stores only these keys (MAP in the edge function). brand and reference keep 1500 chars, the rest 600.
  const MAPPED = ['name', 'phone', 'channel_url', 'sells', 'cadence', 'need', 'video', 'timestamp', 'goal', 'captions', 'graphics', 'brand', 'reference', 'source'];
  const LONG = ['brand', 'reference'];
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;   // same check as brief-intake

  // The CRM copy is trimmed to what the server keeps, never blocked. The Google Form mirror keeps the full text.
  function crmBody(answers, type) {
    const crm = { email: String(answers.email || '').trim().slice(0, 200), form_type: type };
    if (answers.updates) crm.updates = String(answers.updates).slice(0, 600);
    for (const k of MAPPED) if (answers[k] != null && answers[k] !== '') crm[k] = String(answers[k]).slice(0, LONG.includes(k) ? 1500 : 600);
    let data = JSON.stringify(crm);
    // Escaped newlines and quotes can still pass the server's 12000-char body cap: shorten the longest answer until it fits.
    while (data.length > 12000) {
      const k = MAPPED.filter(x => crm[x]).sort((a, b) => crm[b].length - crm[a].length)[0];
      crm[k] = crm[k].slice(0, Math.floor(crm[k].length * 0.8));
      data = JSON.stringify(crm);
    }
    return data;
  }

  // crm: false = Google Form only (referrals, paid onboarding): those must not ping as a new brief lead.
  function publicForm(form, type, button, box, scope, { crm = true } = {}) {
    const pending = draft(form, type, scope);
    const label = button.textContent;
    let mirrored = pending.restored?.mirrored || '';
    if (pending.restored) failure(box, button, true);
    const mirror = (sheet, body, sig) => {
      if (mirrored === sig) return;
      mirrored = sig;
      try { fetch(sheet, { method: 'POST', mode: 'no-cors', keepalive: true, body }).catch(() => {}); } catch {}
    };
    return async (answers, sheet, body) => {
      if (button.disabled) return false;
      const payload = { ...answers, form_type: type };
      const sig = JSON.stringify(payload);
      // Honeypot filled (bot, or an over-eager autofill): send nothing, keep the draft, show the failure box.
      if (form.elements.website_url?.value) { failure(box, button, pending.save({ email: answers.email, answers: payload, mirrored })); return false; }
      if (crm && !EMAIL.test(String(answers.email || '').trim())) {
        failure(box, button, pending.save({ email: answers.email, answers: payload, mirrored }), 'Check your email address. ');
        return false;
      }
      const saved = pending.save({ email: answers.email, answers: payload, mirrored });
      const controls = [...form.elements].filter(el => !el.disabled);
      controls.forEach(el => { el.disabled = true; });
      button.setAttribute('aria-busy', 'true');
      button.textContent = 'Sending…';
      box.hidden = true;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      let ok = false, transient = false, reason = '';
      try {
        if (!crm) {
          // no-cors: a resolved request is the most a browser can confirm.
          await fetch(sheet, { method: 'POST', mode: 'no-cors', body, signal: controller.signal });
          ok = true;
        } else {
          const res = await fetch(intake, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: crmBody(answers, type), signal: controller.signal, redirect: 'error' });
          const receipt = await res.json().catch(() => null);
          // {"ok":true,"dup":true} = the same email was stored less than a minute ago: that is a save.
          if (res.ok && receipt?.ok === true && !receipt.error) ok = true;
          else if (receipt?.error === 'email') reason = 'Check your email address. ';
          // 400/403/405/413 = the server refused these answers: no sheet copy. Anything else (5xx, 401, 404, 429, odd 200) = CRM trouble.
          else transient = ![400, 403, 405, 413].includes(res.status);
        }
      } catch { transient = crm; }
      finally {
        clearTimeout(timer);
        button.removeAttribute('aria-busy');
        controls.forEach(el => { el.disabled = false; });
      }
      if (!ok) {
        // CRM down or slow: the answers still reach the sheet once, like before the CRM save existed.
        if (transient) { mirror(sheet, body, sig); pending.save({ email: answers.email, answers: payload, mirrored }); }
        failure(box, button, saved, reason);
        return false;
      }
      pending.clear();
      button.textContent = label;
      if (crm) mirror(sheet, body, sig);
      return true;
    };
  }

  window.BejuForms = { draft, failure, publicForm, crmBody };
})();
