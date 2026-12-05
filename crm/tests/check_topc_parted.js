/* Fix 9c (12-06 audit): the Dashboard "Top clients" card tags a parted-ways client (Faraz) like the Clients page does.
   Runs the card's own render() from crm.js with a Top-clients list where one buyer is gone. RED when no "parted ways" tag shows.
   node crm/tests/check_topc_parted.js [gitRev] */
"use strict";
const H = require("./harness"), [rev] = process.argv.slice(2), code = H.src("crm.js", rev);
const m = /\{ id: "topc",[\s\S]*?render: (d => `[\s\S]*?`) \},\n/.exec(code);
if (!m) { console.log("RED: topc card not found"); process.exit(1); }
const esc = s => String(s), cut = (s, n) => String(s).slice(0, n), usd = n => "$" + n, empty = s => s, head = t => `<h>${t}</h>`;
const dB = (k, a, inner) => `<b>${inner}</b>`, liDr = (k, a, name, val) => `<li>${name}|${val}</li>`, ic = n => `<i>${n}</i>`;
const render = eval(m[1]);
const html = render({ top: [{ key: "a", name: "Judy", total: 2000 }, { key: "b", name: "FARAZ KHAN", total: 1356, gone: true }], buyersN: 2 });
const faraz = (html.match(/<li>[^]*?<\/li>/g) || []).find(x => /FARAZ/.test(x)) || "";
console.log(faraz);
const ok = /parted ways/i.test(faraz) && !/parted ways/i.test(html.replace(faraz, ""));
console.log(ok ? "GREEN" : "RED: Faraz row has no parted-ways tag");
process.exit(ok ? 0 : 1);
