/* logos.js: CRM round 4 brand logos + one stroke icon set (Simas 12-19). Read crm/DS.md.
   window.BEJU_LOGO(name, size?, label?)  -> inline <svg> in the brand's own colours (simple, recognisable marks)
   window.BEJU_ICON(name, cls?)           -> inline <svg> stroke icon in currentColor (size it with CSS: .ds-i is 1em)
   Markup strings only, fill/stroke attributes only (no style attributes: CSP style-src 'self'). Unknown names return a
   neutral mark, never throw. Names are fixed strings below; nothing from data is put into the markup except an escaped label. */
(function () {
  "use strict";
  var uid = 0;
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var ALIAS = { ig: "instagram", insta: "instagram", tt: "tiktok", yt: "youtube", fb: "facebook", meta: "facebook", li: "linkedin", twitter: "x",
    gohighlevel: "ghl", highlevel: "ghl", "go high level": "ghl", "cal.com": "calcom", cal: "calcom", "google drive": "drive", gdrive: "drive",
    "frame.io": "frameio", frame: "frameio", wa: "whatsapp", email: "gmail", "google mail": "gmail", "instantly.ai": "instantly" };
  var NAME = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook", linkedin: "LinkedIn", x: "X", stripe: "Stripe",
    paypal: "PayPal", gmail: "Gmail", slack: "Slack", fathom: "Fathom", ghl: "GoHighLevel", calcom: "Cal.com", instantly: "Instantly",
    drive: "Google Drive", frameio: "Frame.io", whatsapp: "WhatsApp" };
  /* each mark is drawn on a 24 x 24 grid; "#G" is replaced with a unique gradient id per call */
  var MARK = {
    instagram: '<defs><linearGradient id="#G" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#feda75"/><stop offset=".25" stop-color="#fa7e1e"/><stop offset=".5" stop-color="#d62976"/><stop offset=".75" stop-color="#962fbf"/><stop offset="1" stop-color="#4f5bd5"/></linearGradient></defs>' +
      '<rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="url(##G)"/><rect x="5.5" y="5.5" width="13" height="13" rx="4" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="12" r="3.2" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="16.3" cy="7.7" r="1.05" fill="#fff"/>',
    tiktok: '<rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#000"/>' +
      '<path d="M15.6 5.2c.4 1.5 1.5 2.6 3 2.9v2.4a6 6 0 0 1-3-1v4.8a4.5 4.5 0 1 1-4.5-4.5h.5v2.5a2 2 0 1 0 1.5 2V5.2z" fill="#25f4ee" transform="translate(-.7 -.5)"/>' +
      '<path d="M15.6 5.2c.4 1.5 1.5 2.6 3 2.9v2.4a6 6 0 0 1-3-1v4.8a4.5 4.5 0 1 1-4.5-4.5h.5v2.5a2 2 0 1 0 1.5 2V5.2z" fill="#fe2c55" transform="translate(.7 .5)"/>' +
      '<path d="M15.6 5.2c.4 1.5 1.5 2.6 3 2.9v2.4a6 6 0 0 1-3-1v4.8a4.5 4.5 0 1 1-4.5-4.5h.5v2.5a2 2 0 1 0 1.5 2V5.2z" fill="#fff"/>',
    youtube: '<rect x="1" y="4.5" width="22" height="15" rx="4.5" fill="#ff0000"/><path d="M10 8.6v6.8l5.8-3.4z" fill="#fff"/>',
    facebook: '<circle cx="12" cy="12" r="10.5" fill="#1877f2"/><path d="M13.3 22.4v-7.3h2.4l.4-2.9h-2.8v-1.8c0-.8.3-1.4 1.4-1.4h1.5V6.4a19 19 0 0 0-2.2-.1c-2.2 0-3.6 1.3-3.6 3.7v2.2H8v2.9h2.4v7.3z" fill="#fff"/>',
    linkedin: '<rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="#0a66c2"/><circle cx="7.3" cy="7.4" r="1.6" fill="#fff"/><rect x="5.9" y="9.8" width="2.8" height="8.4" fill="#fff"/><path d="M10.6 9.8h2.7V11c.4-.7 1.4-1.4 2.8-1.4 2.9 0 3.4 1.9 3.4 4.3v4.3h-2.8v-3.8c0-.9 0-2.1-1.3-2.1s-1.5 1-1.5 2v3.9h-2.8z" fill="#fff"/>',
    x: '<rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#000"/><path d="M6.5 6h3.3l2.8 3.9L16 6h1.6l-4.3 4.9L18 18h-3.3l-3-4.2L8 18H6.4l4.6-5.3z" fill="#fff"/>',
    stripe: '<rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#635bff"/><path d="M11.2 9.7c0-.6.5-.8 1.3-.8 1.1 0 2.5.3 3.6.9V6.5a9.6 9.6 0 0 0-3.6-.7c-2.9 0-4.9 1.5-4.9 4.1 0 4 5.5 3.4 5.5 5.1 0 .7-.6.9-1.4.9-1.2 0-2.8-.5-4-1.2V18c1.4.6 2.8.8 4 .8 3 0 5-1.5 5-4.1 0-4.3-5.5-3.6-5.5-5z" fill="#fff"/>',
    paypal: '<rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#fff" stroke="#e6e8ee"/><path d="M8.4 19.5H5.6L7.9 4.8h5.4c2.6 0 4.2 1.3 3.8 3.8-.5 3-2.6 4.3-5.3 4.3H9.6z" fill="#003087"/><path d="M10.3 21h-2.4l.5-3.3 1-6.2h2.6c2.5 0 4.6-1 5.2-3.9 1.4.8 1.8 2.2 1.5 3.9-.5 2.7-2.4 4-5 4h-1.9z" fill="#009cde"/>',
    gmail: '<rect x="1.5" y="3.5" width="21" height="17" rx="3" fill="#fff" stroke="#e6e8ee"/><path d="M3.5 8.2v10.3h3.3v-7.8z" fill="#4285f4"/><path d="M17.2 10.7v7.8h3.3V8.2z" fill="#34a853"/><path d="M17.2 6.6v4.1l3.3-2.5V7.1c0-1.3-1.5-2.1-2.6-1.3z" fill="#fbbc04"/><path d="M6.8 10.7V6.6l5.2 3.9 5.2-3.9v4.1L12 14.6z" fill="#ea4335"/><path d="M3.5 7.1v1.1l3.3 2.5V6.6l-.7-.5c-1.1-.8-2.6 0-2.6 1z" fill="#c5221f"/>',
    slack: '<rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#fff" stroke="#e6e8ee"/>' +
      '<rect x="9.3" y="4.5" width="2.6" height="7" rx="1.3" fill="#36c5f0"/><rect x="4.5" y="9.3" width="5" height="2.6" rx="1.3" fill="#36c5f0"/>' +
      '<rect x="12.5" y="9.3" width="7" height="2.6" rx="1.3" fill="#2eb67d"/><rect x="12.5" y="4.5" width="2.6" height="5" rx="1.3" fill="#2eb67d"/>' +
      '<rect x="12.1" y="12.5" width="2.6" height="7" rx="1.3" fill="#ecb22e"/><rect x="14.5" y="12.1" width="5" height="2.6" rx="1.3" fill="#ecb22e"/>' +
      '<rect x="4.5" y="12.1" width="7" height="2.6" rx="1.3" fill="#e01e5a"/><rect x="8.9" y="14.5" width="2.6" height="5" rx="1.3" fill="#e01e5a"/>',
    fathom: '<rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#5b4cf0"/><path d="M7 8.5h10M7 12h7M7 15.5h4" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="16.8" cy="15.5" r="1.6" fill="#ffd166"/>',
    ghl: '<rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#fff" stroke="#e6e8ee"/>' +
      '<path d="M5 12.5 7.4 9l2.4 3.5H8.6V19H6.2v-6.5z" fill="#ffbc00"/><path d="M9.6 9.5 12 6l2.4 3.5h-1.2V19h-2.4V9.5z" fill="#188bf6"/><path d="M14.2 11 16.6 7.5 19 11h-1.2v8h-2.4v-8z" fill="#37ca37"/>',
    calcom: '<rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#111"/><path d="M15.6 8.4a4.6 4.6 0 1 0 0 7.2" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="17.4" cy="15.6" r="1.3" fill="#fff"/>',
    instantly: '<rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#2563eb"/><path d="M13.2 4.5 7 13.2h4.4l-.9 6.3 6.3-8.8h-4.5z" fill="#fff"/>',
    drive: '<path d="M8.3 3h7.4l6.8 11.8h-7.4z" fill="#ffba00"/><path d="M8.3 3 1.5 14.8l3.7 6.4L12 9.4z" fill="#0f9d58"/><path d="M5.2 21.2h13.6l3.7-6.4H8.9z" fill="#4285f4"/>',
    frameio: '<rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#5b53ff"/><path d="M7 7h10M7 7v10M7 12h7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>',
    whatsapp: '<path d="M12 1.8a10 10 0 0 0-8.7 15l-1.4 5.1 5.3-1.4A10 10 0 1 0 12 1.8z" fill="#25d366"/><path d="M8.6 6.9c-.2-.5-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.3 3.7 5.7 5 2.8 1.1 3.4.9 4 .8.6-.1 2-.8 2.2-1.6.3-.8.3-1.5.2-1.6l-.6-.4-2-1c-.3-.1-.5-.1-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8 8 0 0 1-4-3.5c-.3-.5.3-.5.9-1.6.1-.2 0-.4 0-.5l-.9-2.3z" fill="#fff"/>'
  };
  function logo(name, size, label) {
    var k = String(name || "").toLowerCase().trim(); k = ALIAS[k] || k;
    var px = +size > 0 ? +size : 18, m = MARK[k], lab = label === false ? "" : (label || NAME[k] || name || "");
    var a11y = lab ? ' role="img" aria-label="' + esc(lab) + '"' : ' aria-hidden="true"';
    if (!m) {                       /* unknown: a neutral rounded square with the first letter */
      var ch = esc(String(name || "?").trim().charAt(0).toUpperCase() || "?");
      return '<svg class="ds-logo" width="' + px + '" height="' + px + '" viewBox="0 0 24 24"' + a11y + '><rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#eef0f4"/><text x="12" y="16.2" text-anchor="middle" font-size="11" font-weight="600" font-family="Geist,system-ui,sans-serif" fill="#475569">' + ch + "</text></svg>";
    }
    if (m.indexOf("#G") > -1) { var id = "dsg" + (++uid); m = m.split("##G").join("#" + id).split("#G").join(id); }
    return '<svg class="ds-logo ds-logo-' + k + '" width="' + px + '" height="' + px + '" viewBox="0 0 24 24"' + a11y + ">" + m + "</svg>";
  }
  logo.names = Object.keys(MARK);
  logo.label = function (name) { var k = String(name || "").toLowerCase().trim(); k = ALIAS[k] || k; return NAME[k] || ""; };

  /* stroke icons, 24 x 24, 1.9 stroke, round caps (the same look as the menu icons) */
  var IC = {
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    money: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v.01M18 14.5v.01"/>',
    video: '<rect x="3" y="4.5" width="18" height="15" rx="3.5"/><path d="m10.2 9.2 4.6 2.8-4.6 2.8z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M15.5 4.7a3.5 3.5 0 0 1 0 6.6M18 14.3a6.5 6.5 0 0 1 3.5 5.7"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    alert: '<path d="M12 4 2.5 20h19zM12 10v4.5M12 17.2v.3"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0M9 9.5v.01M15 9.5v.01"/>',
    meh: '<circle cx="12" cy="12" r="9"/><path d="M8.5 15h7M9 9.5v.01M15 9.5v.01"/>',
    frown: '<circle cx="12" cy="12" r="9"/><path d="M8.5 16a4.5 4.5 0 0 1 7 0M9 9.5v.01M15 9.5v.01"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    "arrow-up": '<path d="M12 19V5M6 11l6-6 6 6"/>',
    "arrow-down": '<path d="M12 5v14M6 13l6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
    filter: '<path d="M3.5 5h17l-6.5 7.5V19l-4 2v-8.5z"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5 3.5-5 3.5z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
    send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    board: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="9.5" y="4" width="5" height="10" rx="1.5"/><rect x="16" y="4" width="5" height="13" rx="1.5"/>',
    flag: '<path d="M5 21V4h11l-1.5 4L16 12H5"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
    external: '<path d="M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    journey: '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><path d="M7 12h3M14 12h3"/>',
    renew: '<path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'
  };
  function icon(name, cls) {
    var p = IC[String(name || "").toLowerCase()] || IC.spark;
    return '<svg class="ds-i' + (cls ? " " + esc(cls) : "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>";
  }
  icon.names = Object.keys(IC);

  window.BEJU_LOGO = logo;
  window.BEJU_ICON = icon;
})();
