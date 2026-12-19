# BEJÚ CRM design system (round 4, 12-19)

Files: `ds.css` (tokens + components + motion classes), `motion.js` (`window.BEJU_MOTION`), `logos.js` (`window.BEJU_LOGO`, `window.BEJU_ICON`).
Look: **colourful light, Attio / Linear clean**. White cards on a soft off-white canvas. One accent (electric blue). Status colours carry meaning. Real brand logos. Big headlines.

`ds.css` loads after `reel.css`, `skin.css`, `live.css` and `w2.css`. It points every old `--rl-*` token at the new `--ds-*` tokens, so old pages already look new. New page code should use **only** `--ds-*` tokens and `.ds-*` classes. Do not add new `--rl-*` rules.

Hard rules (CSP `style-src 'self'`):
- No `style="..."`, no `<style>`, no `el.style.foo = ...`.
- The one exception: `el.style.setProperty("--p", "40%")` (a custom property). Use it for bar widths, tilt and stagger.
- Escape all data before it goes into `innerHTML`.
- Never fake a number. When data is missing, show it plainly: `<b class="ds-hl-num ds-missing">—</b>` plus one line that says why (`No mood data yet`).

---

## 1. Page recipe (follow it on every page)

```html
<div class="ds-page">
  <div class="ds-hrow">                                  <!-- 3 or 4 headlines, never more -->
    <a class="ds-card ds-headline" href="?p=money" data-tone="money">
      <span class="ds-hl-label"><i class="ds-ico" data-tone="money">${BEJU_ICON("money")}</i><span>Money this month</span></span>
      <b class="ds-hl-num" data-count="money.month" data-m="money.month">${esc(money)}</b>
      <span class="ds-hl-foot"><span class="ds-delta up">${BEJU_ICON("arrow-up")}${esc(delta)}</span><span class="ds-hl-sub">of ${esc(goal)} goal</span></span>
    </a>
    …
  </div>
  <div class="ds-split">                                  <!-- or .ds-grid -->
    <section class="ds-card">
      <header class="ds-card-h"><i class="ds-ico" data-tone="pink">${BEJU_ICON("users")}</i><h2>Clients <span class="ds-count">${n}</span></h2></header>
      <ul class="ds-list"> …rows… </ul>
    </section>
  </div>
</div>
```

Writing rules:
- One headline. One number. **At most one** short muted line (`.ds-hl-sub` or `.ds-row-s`). No second sub-line. No `314 / 252 / 56` strings.
- Headlines are short plain words: "Calls today", not "Calls booked today (cal.com, Simas + Benas)".
- Put an icon or a brand logo on most things. Give it colour with `data-tone`.
- Keep `data-m="key"` on numbers that `tests/crm-numbers.check.cjs` reads. `data-count` does not change the final text.

---

## 2. Tokens (`--ds-*`)

| Token | Value (light) | Use |
|---|---|---|
| `--ds-canvas` | `#f3f4f7` | app background, menu, top bar |
| `--ds-panel` | `#f8f9fb` | the work area behind the cards |
| `--ds-card` / `--ds-card-2` | `#fff` / `#f6f7f9` | cards / inset areas inside cards |
| `--ds-hover` | `#f1f3f7` | row and button hover |
| `--ds-line` / `--ds-line-2` | `#eaecf0` / `#dcdfe6` | dividers / stronger borders |
| `--ds-skel` | `#eceef2` | skeleton blocks |
| `--ds-ink` / `--ds-ink-2` | `#10131a` / `#323846` | text / secondary text |
| `--ds-mute` / `--ds-faint` | `#687083` / `#a2a8b6` | the one muted line / disabled or missing |
| `--ds-accent` / `--ds-accent-2` | `#3d5afe` / `#2f47e0` | THE accent (primary button, selected, links) / its hover and text |
| `--ds-accent-ink` / `--ds-accent-soft` / `--ds-accent-line` | `#fff` / `#eaeeff` / `#c9d2ff` | text on accent / tint background / tint border |
| `--ds-ok`, `--ds-ok-ink`, `--ds-ok-soft` | green | done, paid, happy |
| `--ds-watch`, `--ds-watch-ink`, `--ds-watch-soft` | amber | due soon, OK mood |
| `--ds-risk`, `--ds-risk-ink`, `--ds-risk-soft` | red | late, unpaid, at risk |
| `--ds-info`, `--ds-info-ink`, `--ds-info-soft` | sky blue | calls, neutral facts |
| `--ds-money`, `--ds-money-ink`, `--ds-money-soft` | violet | money |
| `--ds-neutral`, `--ds-neutral-ink`, `--ds-neutral-soft` | slate | no status |
| `--ds-pink` `--ds-orange` `--ds-teal` `--ds-indigo` `--ds-sky` `--ds-lime` | hues | icons and avatars only, never a status |
| `--ds-instagram` (gradient), `--ds-instagram-solid`, `--ds-tiktok`, `--ds-tiktok-cyan`, `--ds-tiktok-red`, `--ds-youtube`, `--ds-facebook`, `--ds-linkedin`, `--ds-x`, `--ds-stripe`, `--ds-paypal`, `--ds-paypal-2`, `--ds-gmail`, `--ds-google-blue`, `--ds-google-green`, `--ds-google-yellow`, `--ds-slack`, `--ds-slack-red`, `--ds-slack-blue`, `--ds-slack-green`, `--ds-slack-yellow`, `--ds-fathom`, `--ds-ghl`, `--ds-calcom`, `--ds-instantly`, `--ds-frameio`, `--ds-whatsapp` | brand | e.g. a calendar block edge: `border-left:3px solid var(--ds-facebook)` |
| `--ds-font` | Geist | all text |
| `--ds-fs-xs` `--ds-fs-sm` `--ds-fs` `--ds-fs-md` `--ds-fs-lg` `--ds-fs-xl` | 12 / 13 / 14.5 / 16 / 20 / 28 px | type scale (body = `--ds-fs`) |
| `--ds-fs-num` | `clamp(28px … 36px)` | numbers inside cards and rows |
| `--ds-fs-hero` | `clamp(40px … 56px)` | `.ds-hl-num` |
| `--ds-fw` / `--ds-fw-b` / `--ds-lh` / `--ds-track-num` | 450 / 600 / 1.5 / -.035em | weight, bold, line height, number tracking |
| `--ds-s1` … `--ds-s8` | 4 8 12 16 24 32 48 64 px | spacing |
| `--ds-r-sm` `--ds-r` `--ds-r-card` `--ds-r-lg` `--ds-r-pill` | 8 / 12 / 16 / 20 / 999 px | radius |
| `--ds-ring` `--ds-sh-1` `--ds-sh-2` `--ds-sh-3` `--ds-sh-accent` | | hairline / card / hover / panel / primary button |
| `--ds-focus` | 2 px card gap + 2 px accent | focus ring (all focusable elements already get an accent outline) |
| `--ds-scrim` | dark 32 % | backdrops |
| `--ds-ease` `--ds-ease-out` `--ds-spring` | curves | motion |
| `--ds-t-fast` `--ds-t` `--ds-t-slow` | 140 / 220 / 360 ms | durations (everything < 400 ms) |

Dark mode (`html[data-mode="dark"]`) redefines the same tokens, so code that uses tokens works in both. Light is the design.

### Tone: `data-tone`
One attribute colours an element and its children: `ok`, `watch`, `risk`, `info`, `money`, `accent`, `neutral`, `pink`, `orange`, `teal`.
It sets `--tone`, `--tone-ink` and `--tone-soft`, which `.ds-ico`, `.ds-pill`, `.ds-dot` and `.ds-bar` read.
`<span class="ds-pill" data-tone="risk">2 late</span>`

Mood mapping: happy = `ok` + `BEJU_ICON("smile")`, OK = `watch` + `"meh"`, at risk = `risk` + `"frown"`.

---

## 3. Components (`.ds-*`)

| Class | Example |
|---|---|
| `.ds-page` | page column with 24 px gaps: `<div class="ds-page">…</div>` |
| `.ds-hrow` | headline row (auto-fit, 2 columns on a phone): `<div class="ds-hrow">4 × .ds-headline</div>` |
| `.ds-grid` / `.ds-split` | card grid (min 340 px) / 1.6 : 1 two columns (stacks under 900 px) |
| `.ds-card` | white card: `<section class="ds-card">…</section>`. Add `.is-link` (or use `<a>` / `<button>`) for a hover lift. `.is-flat` = inset grey. |
| `.ds-card-h` | card head: `<header class="ds-card-h"><i class="ds-ico">…</i><h2>Title <span class="ds-count">12</span></h2><button class="ds-btn sm">…</button></header>` |
| `.ds-headline` | add to `.ds-card`: label + huge number + foot. Parts: `.ds-hl-label` (put the text in a `<span>`), `.ds-hl-num` (may hold `<small>/ 2 late</small>`), `.ds-hl-foot`, `.ds-hl-sub` (the ONE muted line). `data-tone="risk"` / `"ok"` colours the number. |
| `.ds-missing` | missing data, faint: `<b class="ds-hl-num ds-missing">—</b>` |
| `.ds-delta` (`.up` / `.down`) | change chip: `<span class="ds-delta up">${BEJU_ICON("arrow-up")}12%</span>` |
| `.ds-ico` (`.sm` / `.lg` / `.is-plain`) | tinted icon tile: `<i class="ds-ico" data-tone="info">${BEJU_ICON("phone")}</i>` |
| `.ds-i` | the class every `BEJU_ICON` svg has (1em, currentColor) |
| `.ds-logo` / `.ds-logos` | the class every `BEJU_LOGO` svg has / a wrapping row of logos: `<span class="ds-logos">${BEJU_LOGO("instagram")}${BEJU_LOGO("tiktok")}</span>` |
| `.ds-pill` (`.lg`, `.is-solid`) | status pill: `<span class="ds-pill" data-tone="ok">${BEJU_ICON("smile")}Happy</span>` |
| `.ds-dot` (`.is-live`) | status dot: `<i class="ds-dot" data-tone="ok"></i>`. `.is-live` pings. |
| `.ds-avatar` (`.sm` `.lg` `.xl`, `data-c="0…7"`) | initials or photo: `<span class="ds-avatar" data-c="3">AC</span>`. Pick `data-c` from a hash of the client id, so one client keeps one colour. |
| `.ds-avatars` | group; hover spreads it: `<span class="ds-avatars"><span class="ds-avatar">AB</span><span class="ds-avatar">CD</span><span class="ds-avatar ds-more">+3</span></span>` |
| `.ds-btn` (`.is-primary` `.is-ghost` `.is-danger`, `.sm` `.lg`) | `<button class="ds-btn is-primary">${BEJU_ICON("plus")}New client</button>`. One primary button per screen. |
| `.ds-iconbtn` | square icon button: `<button class="ds-iconbtn" aria-label="Close">${BEJU_ICON("x")}</button>` |
| `.ds-list` + `.ds-row` | rows: `<ul class="ds-list"><li><a class="ds-row" href="…"><span class="ds-avatar">${esc(initials)}</span><span class="ds-row-main"><span class="ds-row-t">${esc(name)}</span><span class="ds-row-s">${esc(stage)} · ${days} days</span></span><span class="ds-row-end"><span class="ds-pill" data-tone="ok">Happy</span></span></a></li></ul>`. 3 columns; `.is-4` adds a middle column (e.g. `.ds-row-n` number or logos). `aria-current="true"` = the open row. |
| `.ds-row-t` / `.ds-row-s` / `.ds-row-n` / `.ds-row-end` | row title / ONE muted line / bold number / right side |
| `.ds-bar` | progress: `<span class="ds-bar" data-tone="money" data-pct="${pct}"><i></i></span>`. motion.js sets the width from `data-pct` (0 to 100). Or call `BEJU_MOTION.bar(el, pct)`. |
| `.ds-tabs` | segmented tabs with a sliding indicator: `<nav class="ds-tabs" role="tablist"><button role="tab" aria-selected="true">All</button><button role="tab">At risk</button></nav>`. Selected = `aria-selected="true"`, `aria-current="page"` or `.on`. Change the attribute on click; motion.js moves the indicator. |
| `.ds-empty` | empty state: `<div class="ds-empty"><i class="ds-ico lg" data-tone="neutral">${BEJU_ICON("calendar")}</i><b>No calls today</b><p>Cal.com has no bookings for today.</p></div>` |
| `.ds-field` | input box: `<label class="ds-field">${BEJU_ICON("search")}<input type="text" aria-label="Find a client"><button type="button" class="ds-iconbtn" data-clear aria-label="Clear">${BEJU_ICON("x")}</button></label>`. The clear button shows only when there is text, and clears with a dissolve. |
| `.ds-panel` + `.ds-backdrop` | right slide-in panel (phone: full-screen sheet, drag the head down to close). Markup below. |
| `.ds-skel` (`.ds-skel-line` `.w40/.w60/.w80`, `.ds-skel-num`, `.ds-skel-circle`) | shimmering placeholder: `<span class="ds-skel ds-skel-num"></span>` |
| `.ds-plus` | + button that opens a small form: `<div class="ds-plus"><button type="button" class="ds-plus-btn" aria-expanded="false">${BEJU_ICON("plus")}Add a note</button><div class="ds-plus-body"><div>…form…</div></div></div>` (the body needs ONE wrapper child) |
| `.ds-iswap` | two icons, one shows; `.is-b` shows the second. `data-toggle` makes a click swap it: `<span class="ds-iswap">${BEJU_ICON("heart")}${BEJU_ICON("check")}</span>` |
| `.ds-stack` | up to 3 cards stacked; hover fans them: `<div class="ds-stack"><div class="ds-card">…</div><div class="ds-card"></div><div class="ds-card"></div></div>` |
| `.ds-drop` | dropdown that morphs out of its button: `<details class="ds-drop"><summary class="ds-btn sm">More</summary><div class="ds-drop-pop"><button>Edit</button><a href="…">Open</a></div></details>`. `.is-right` anchors it right. Click outside or Escape closes. |
| `[data-tilt]` | 3D tilt on hover (mouse only, max 6°; `data-tilt="3"` = max 3°): `<a class="ds-card ds-headline" data-tilt>` |
| `.ds-shimmer` / `.ds-shimmer-organic` | moving light on text ("thinking…") / slow rainbow sweep (AI things): `<span class="ds-shimmer">Supervisor is thinking</span>` |
| `.ds-hide-phone` | hide on phones (≤ 600 px), e.g. the logos column of a row |
| `.ds-pop` `.ds-swap-in/out` `.ds-shake` `.ds-dissolve` `.ds-tr-w` `.ds-reveal` `.ds-enter` `.ds-check` `.ds-fx` `.ds-tabs-ind` `.ds-grab` `.ds-lock` | used by motion.js; do not add them by hand (except `.ds-grab`, see the panel) |

### Panel (Linear / Attio style detail)
`#spage` is re-rendered on every refresh, so a panel must **never live inside `#spage`**. Make it with `BEJU_MOTION.panel(id)`. That creates the panel once, in `<body>`, with this markup:
```html
<aside class="ds-panel" id="cl-panel" hidden role="dialog" aria-modal="true" aria-labelledby="cl-panel-t">
  <header class="ds-panel-h"><span class="ds-grab"></span><span class="ds-panel-lead"></span><h2 class="ds-panel-t" id="cl-panel-t"></h2>
    <button type="button" class="ds-iconbtn" data-ds-close aria-label="Close">×</button></header>
  <div class="ds-panel-b"></div>
</aside>
```
```js
const p = BEJU_MOTION.panel("cl-panel");            // second arg true = .is-wide (760 px)
p.querySelector(".ds-panel-lead").innerHTML = `<span class="ds-avatar lg" data-c="${c}">${esc(initials)}</span>`;
p.querySelector(".ds-panel-t").textContent = name;
p.querySelector(".ds-panel-b").innerHTML = cardsHtml;  // escaped data only
BEJU_MOTION.openPanel(p, { onClose() { history.replaceState(null, "", "?p=clientlist"); } });
```
- You can append a `<footer class="ds-panel-f">` for buttons.
- Close with `BEJU_MOTION.closePanel(p)`. These also close it: the `[data-ds-close]` button, the backdrop, Escape (skipped while the ⌘K palette, a modal, the dialog or the lead drawer is on top), and a drag down on the head on a phone.
- On close the panel gets `hidden` again, focus goes back, `onClose` runs, and the panel fires a `ds:close` event.
- If a panel element sits elsewhere, `openPanel` moves it to `<body>` first. If an open panel is removed, the backdrop and scroll lock are cleaned up.
- Z order: the backdrop uses `--z-panel-scrim` (40) and the panel uses `--z-panel` (41). Both sit above the top bar and bottom tabs, and below modals and the palette.
- Keep the list on screen behind the panel. Deep link: keep `?p=clientlist&c=<id>` in the URL with `history.replaceState`, and open the panel from it on load.

---

## 4. Motion: `window.BEJU_MOTION`

Every helper does nothing when the OS asks for reduced motion or when Look is set to "calm" (`html[data-motion="calm"]`). Check this yourself with `BEJU_MOTION.calm()`.
A MutationObserver on `<body>` wires new nodes automatically. You add the attribute, and motion.js does the rest.

| Helper / attribute | Example | Notes |
|---|---|---|
| `[data-count="key"]` (auto) | `<b class="ds-hl-num" data-count="money.month">${esc(money)}</b>` | number pop-in: counts up in 380 ms and ends on the **exact** rendered text. Text without digits ("—") is left alone. With a stable key, a re-render with the same value does not replay; a new value counts from the old one. |
| `countUp(el, from?)` | `BEJU_MOTION.countUp(el, oldValue)` | manual count from `from` (default 0) to the number shown |
| `numberPop(el)` | `BEJU_MOTION.numberPop(el)` | scale pop without counting |
| `textSwap(el, text)` | `BEJU_MOTION.textSwap(statusEl, "Sent")` | old text slides up and out, new text slides in (360 ms). Sets `textContent`. |
| `[data-reveal]` (auto) / `textReveal(el)` | `<h1 data-reveal>Clients</h1>` | words rise in one by one (plain text only; other elements just fade up) |
| `[data-stagger]` (auto) / `stagger(el)` | `<div class="ds-hrow" data-stagger>` | children rise in 40 ms apart (first 12) |
| `skeleton(el)` / `reveal(el, i?)` | `BEJU_MOTION.skeleton(card)` … after the data arrives: `BEJU_MOTION.reveal(card)` | skeleton → reveal |
| `successCheck(el, big?)` | `BEJU_MOTION.successCheck(btn)` | appends a drawn green check and returns the svg |
| `shake(el)` | `BEJU_MOTION.shake(field)` | error shake (on a `.ds-field` it also shows a red ring) |
| `confetti(x, y)` or `confetti(el)` | `BEJU_MOTION.confetti(rowEl)` | burst on its own canvas, about 1.1 s. **Real wins only**, never on page load. crm.js already fires its own confetti for each new Stripe payment, so do not add a second burst for payments. Use it for a renewal marked paid, or a client moved to Renewed. |
| `plusToggle(box, open?)` | auto on `.ds-plus-btn` click | plus-reveal; focuses the first field |
| `iconSwap(el, toB?)` | `BEJU_MOTION.iconSwap(btn.querySelector(".ds-iswap"), true)` | icon swap |
| `tilt(el)` | auto on `[data-tilt]` | 3D tilt |
| `clearInput(input)` | auto on `.ds-field [data-clear]` | input clear with dissolve; fires an `input` event |
| `bar(el, pct)` | auto on `.ds-bar[data-pct]` | sets the bar width (custom property, CSP-safe) |
| `panel(id, wide?)` | see Panel | create or get the one panel with this id, in `<body>` |
| `tabs(box)` | auto on `.ds-tabs` and after a click inside it | moves the tab indicator; call it after you change the selection from code |
| `openPanel(el, opts)` / `closePanel(el?)` | see Panel | slide-in panel / phone sheet |
| `scan(root)` | `BEJU_MOTION.scan(el)` | wire a subtree now (the observer already does this for anything added to `<body>`) |
| CSS only | `.ds-avatars` hover spread, `.ds-stack` hover fan, `.ds-drop` morph, `.ds-shimmer`, `.ds-skel` | no JS needed |

---

## 5. Logos and icons (`logos.js`)

`BEJU_LOGO(name, size = 18, label?)` returns an `<svg class="ds-logo">` in the brand's colours.
- It has `role="img"` and `aria-label` set to the brand name. Pass `false` as the third argument for a decorative logo: `BEJU_LOGO("stripe", 16, false)`.
- The marks are simple, recognisable stand-ins, not the official files. Fathom, Frame.io and Instantly are approximate.

| Name (aliases) | Example |
|---|---|
| `instagram` (`ig`, `insta`) | `BEJU_LOGO("instagram", 20)` (gradient; every call gets its own gradient id) |
| `tiktok` (`tt`) | `BEJU_LOGO("tiktok")` |
| `youtube` (`yt`) | `BEJU_LOGO("youtube")` |
| `facebook` (`fb`, `meta`) | `BEJU_LOGO("facebook")` |
| `linkedin` (`li`) | `BEJU_LOGO("linkedin")` |
| `x` (`twitter`) | `BEJU_LOGO("x")` |
| `stripe` | `BEJU_LOGO("stripe")` |
| `paypal` | `BEJU_LOGO("paypal")` |
| `gmail` (`email`, `google mail`) | `BEJU_LOGO("gmail")` |
| `slack` | `BEJU_LOGO("slack")` |
| `fathom` | `BEJU_LOGO("fathom")` |
| `ghl` (`gohighlevel`, `highlevel`) | `BEJU_LOGO("ghl")` |
| `calcom` (`cal.com`, `cal`) | `BEJU_LOGO("calcom")` |
| `instantly` (`instantly.ai`) | `BEJU_LOGO("instantly")` |
| `drive` (`google drive`, `gdrive`) | `BEJU_LOGO("drive")` |
| `frameio` (`frame.io`) | `BEJU_LOGO("frameio")` |
| `whatsapp` (`wa`) | `BEJU_LOGO("whatsapp")` |
| anything else | a grey square with the first letter (never throws) |

`BEJU_LOGO.names` lists the names. `BEJU_LOGO.label("ig")` returns `"Instagram"`.

`BEJU_ICON(name, extraClass?)` returns an `<svg class="ds-i">` stroke icon in `currentColor`, 1em wide. Size it with font-size, or with the parent's svg rules (`.ds-ico svg`, `.ds-btn svg`, `.ds-pill svg`). An unknown name falls back to `spark`.
Names (`BEJU_ICON.names`): `phone` `calendar` `money` `video` `users` `user` `alert` `check` `clock` `mail` `spark` `heart` `smile` `meh` `frown` `arrow` `arrow-up` `arrow-down` `plus` `search` `filter` `play` `link` `x` `chevron` `chevron-down` `more` `send` `star` `bolt` `board` `flag` `refresh` `external` `edit` `trash` `journey` `renew` `chart` `home`.
Example: `` `<i class="ds-ico" data-tone="info">${BEJU_ICON("phone")}</i>` ``

Calendar post blocks: `${BEJU_LOGO(platform, 14)}` before the title, with `border-left:3px solid var(--ds-instagram-solid)` (or `--ds-facebook`, …) set in your page CSS.

---

## 6. What ds.css already restyles (do not fight it)
- **Menu.** Light rail with a different colour per menu icon (keyed on `data-nav`). The active item is a white card. Badges use the accent tint (approvals use red).
- **Top bar.** Light, with a white search field.
- **Second sidebar (`.ssub`).** Top-aligned. The active item uses the accent tint.
- **Phone.** White bottom tabs with an accent active tab, a white drawer menu, and the panel as a sheet.
- **Old reel parts** (`.rl-card`, `.rl-kpi`, `.rl-chip`, `.rl-pill`, `.rl-bar`, `.rl-av`, `.rl-ico t-*`) get the new tokens and colours.

If a new page needs something not listed here, add it to your own page CSS file using `--ds-*` tokens. Ask the design-system owner before you add to `ds.css`.
