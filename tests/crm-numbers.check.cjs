/* CRM round 2 (12-19, SIMAS "numbers must agree across screens"): open every business screen, read every number tagged
   data-m="key", and FAIL if the same key shows two different values anywhere (Today, Jobs, Clients, a client, Money,
   Calendar, the menu meter). Prints the key -> value map as JSON on the last line, so a second script can compare the
   headline numbers with SQL (Beju Dashboard scripts/crm_numbers_sql.py).

   It needs a signed-in CRM: run it against the local harness (Beju Dashboard tools/crm-harness: real founder-RLS rows,
   no writes leave the page), not against production.
     node tests/crm-numbers.check.cjs [http://localhost:8765/crm/] [playwright module path] [chrome path]
   Not a *.test.cjs on purpose: node --test does not run it (it needs the harness up). Exit 0 = all agree. */
const os = require("os"), path = require("path");
const [BASE = "http://localhost:8765/crm/", PW, CHROME] = process.argv.slice(2);
const pw = require(PW || path.join(os.homedir(), ".npm/_npx/9833c18b2d85bc59/node_modules/playwright"));
const exe = CHROME || path.join(os.homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell");

(async () => {
  const b = await pw.chromium.launch({ executablePath: exe });
  const pg = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await pg.addInitScript(() => { try { localStorage.setItem("beju-crm-nav", "x"); localStorage.setItem("beju-crm-look", "frost"); } catch (e) {} });
  const seen = {}, bad = [];
  const read = async label => {
    const got = await pg.evaluate(() => [...document.querySelectorAll("[data-m]")].filter(e => e.offsetParent !== null || e.closest("#rl-meter"))
      .map(e => [e.dataset.m, e.textContent.replace(/\s+/g, " ").trim()]));
    for (const [k, v] of got) {
      if (k.startsWith("client.")) continue;               // per-client numbers: one client per page, checked against the client row below
      (seen[k] = seen[k] || []).push([label, v]);
    }
    return got;
  };
  const open = async (q, label) => { await pg.goto(BASE + "?" + q, { waitUntil: "load" }); await pg.waitForTimeout(3500); return read(label); };
  for (const p of ["overview", "jobs", "clientlist", "money", "calendar"]) await open("p=" + p, p);
  /* one client page: its "videos left" must equal its row on the Clients list */
  await pg.goto(BASE + "?p=clientlist", { waitUntil: "load" }); await pg.waitForTimeout(3500);
  const first = await pg.evaluate(() => { const a = document.querySelector(".rl-crow"); return a && { c: new URL(a.href).searchParams.get("c"), left: a.querySelector(".rl-cc b").textContent.trim() }; });
  if (first) {
    const got = await open("p=client&c=" + first.c, "client");
    const left = (got.find(([k]) => k === "client.left") || [])[1];
    if (first.left !== "—" && left !== first.left) bad.push(`client ${first.c}: videos left ${first.left} on Clients, ${left} on its page`);
  }
  for (const [k, list] of Object.entries(seen)) {
    const vals = [...new Set(list.map(x => x[1]))];
    if (vals.length > 1) bad.push(`${k}: ${list.map(([l, v]) => `${l}=${v}`).join(", ")}`);
  }
  await b.close();
  const keys = Object.keys(seen).length;
  if (!keys) { console.log("FAIL: no numbers found (is the harness up and signed in?)"); process.exit(1); }
  console.log(bad.length ? "FAIL\n" + bad.join("\n") : `PASS: ${keys} numbers agree across ${new Set(Object.values(seen).flat().map(x => x[0])).size} screens`);
  console.log(JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, l]) => [k, l[0][1]]))));
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log("FAIL", e.message); process.exit(1); });
