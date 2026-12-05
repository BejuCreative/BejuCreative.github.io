/* 12-06 audit checks: loads CRM page scripts in a node vm with a stub DOM and a fake Supabase client over JSON table dumps.
   No network, no writes. Usage: const H = require("./harness"); const w = H.boot(fixtureDir, { "clientboard.js": src, ... });
   fixtureDir holds <table>.json files (made by the project's scripts/data/work/crm_audit_1206/dump.py; client data stays out of this repo). */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");

/* any property, call or construction returns another stub; reads as "" / 0 when coerced; never thenable */
function stub() {
  const f = function () {}; f.__c = {};
  return new Proxy(f, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return h => (h === "number" ? 0 : "");
      if (k === "then") return undefined;
      if (k === Symbol.iterator) return function* () {};
      if (k === "length") return 0;
      if (k === "matches" || k === "hidden") return false;
      if (!(k in t.__c)) t.__c[k] = stub();
      return t.__c[k];
    },
    set(t, k, v) { t.__c[k] = v; return true; },
    has() { return true; },
    apply() { return stub(); },
    construct() { return stub(); },
  });
}
function mkStub() { const s = stub(); return s; }

/* a chainable read-only query over one table's rows: eq / neq / in / is / gte / lte / gt / lt / not / order / range / limit / maybeSingle */
function fakeSb(dir) {
  const cache = {};
  const rows = t => { if (!(t in cache)) { const p = path.join(dir, t + ".json"); cache[t] = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : []; } return cache[t]; };
  const from = table => {
    let r = rows(table).slice(), one = false;
    const cmp = (a, b) => (a == null ? -1 : b == null ? 1 : a < b ? -1 : a > b ? 1 : 0);
    const q = {
      select() { return q; }, eq(k, v) { r = r.filter(x => String(x[k]) === String(v)); return q; }, neq(k, v) { r = r.filter(x => String(x[k]) !== String(v)); return q; },
      in(k, vs) { const s = new Set(vs.map(String)); r = r.filter(x => s.has(String(x[k]))); return q; }, is(k, v) { r = r.filter(x => (x[k] ?? null) === v); return q; },
      gte(k, v) { r = r.filter(x => x[k] != null && x[k] >= v); return q; }, lte(k, v) { r = r.filter(x => x[k] != null && x[k] <= v); return q; },
      gt(k, v) { r = r.filter(x => x[k] != null && x[k] > v); return q; }, lt(k, v) { r = r.filter(x => x[k] != null && x[k] < v); return q; },
      not(k, op, v) { if (op === "is") r = r.filter(x => (x[k] ?? null) !== v); return q; },
      order(k, o) { const asc = !o || o.ascending !== false; r.sort((a, b) => (asc ? 1 : -1) * cmp(a[k], b[k])); return q; },
      range(a, b) { r = r.slice(a, b + 1); return q; }, limit(n) { r = r.slice(0, n); return q; },
      maybeSingle() { one = true; return q; }, single() { one = true; return q; },
      or() { return q; }, ilike() { return q; }, like() { return q; }, filter() { return q; }, contains() { return q; },
      upsert() { r = []; return q; }, insert() { r = []; return q; }, update() { r = []; return q; },   /* writes go nowhere (fake) */
      then(res, rej) { return Promise.resolve({ data: one ? r[0] || null : r, error: null }).then(res, rej); },
    };
    return q;
  };
  return { from, channel: () => mkStub(), removeChannel() {}, auth: mkStub(), rpc: () => Promise.resolve({ data: null, error: null }) };
}

/* boot: run the given sources (name → code) in order in one window; `inject` maps a file name to code put right after its "use strict" */
function boot(dir, srcs, inject = {}) {
  const win = { __T: {} };
  const doc = mkStub();
  Object.assign(win, {
    window: win, globalThis: win, self: win, document: doc, navigator: { userAgent: "node", onLine: true },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), location: { hash: "", search: "", href: "https://x/crm/", pathname: "/crm/" },
    addEventListener() {}, removeEventListener() {}, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, IntersectionObserver: function () { return { observe() {}, disconnect() {} }; },
    ResizeObserver: function () { return { observe() {}, disconnect() {} }; }, visualViewport: null, innerWidth: 1400, innerHeight: 900,
    console, Intl, Date, Math, JSON, Promise, Map, Set, Array, Object, String, Number, RegExp, Error, Symbol, URL, isFinite, parseFloat, parseInt, encodeURIComponent, decodeURIComponent,
    fetch: () => Promise.reject(new Error("no network in checks")), BEJU_CRM_SB: fakeSb(dir),
  });
  const ctx = vm.createContext(win);
  for (const [name, code0] of Object.entries(srcs)) {
    let code = code0;
    if (inject[name]) code = code.replace(/"use strict";/, m => `${m}\ntry { ${inject[name]} } catch (e) { console.error("inject", e); }\n`);
    try { vm.runInContext(code, ctx, { filename: name }); } catch (e) { win.__T["err:" + name] = e; }
  }
  return win;
}

/* the old version of a file (git) or the working tree */
const src = (file, rev) => rev ? require("child_process").execSync(`git show ${rev}:crm/${file}`, { cwd: path.join(__dirname, "..", ".."), maxBuffer: 64e6 }).toString()
  : fs.readFileSync(path.join(__dirname, "..", file), "utf8");

module.exports = { boot, src, fakeSb };
