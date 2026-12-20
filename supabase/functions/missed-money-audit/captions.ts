// v6 (12-20): real lines for the 5 Short ideas. Captions come from YouTube's player API (the Android app client,
// IOS as fallback). Hard rule (no-watched-claims 12-20): a quote or a timestamp may appear only when it is verbatim
// in the fetched captions. verifyQuote() is the gate; everything here fails soft (no captions = title-based ideas).

export type Seg = { t: number; text: string };
export type Transcript = { id: string; segs: Seg[]; kind: string };

const CLIENTS = [
  { name: "ANDROID", ver: "20.10.38", ua: "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip", extra: { androidSdkVersion: 34, osName: "Android", osVersion: "14" } },
  { name: "IOS", ver: "20.10.4", ua: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)", extra: { deviceMake: "Apple", deviceModel: "iPhone16,2", osName: "iPhone", osVersion: "18.3.2.22D82" } },
];

export function parseJson3(j: any): Seg[] {
  const out: Seg[] = [];
  for (const e of j?.events ?? []) {
    if (!e.segs) continue;
    const text = e.segs.map((s: any) => s.utf8 ?? "").join("").replace(/\s+/g, " ").trim();
    if (text) out.push({ t: Math.round((e.tStartMs ?? 0) / 1000), text });
  }
  return out;
}

export const diag: string[] = []; // short reasons, newest audit only (kept in report.captions.why)
export async function fetchTranscript(id: string, signal: AbortSignal): Promise<Transcript | null> {
  for (const c of CLIENTS) {
    try {
      const r = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
        method: "POST", signal, headers: { "Content-Type": "application/json", "User-Agent": c.ua },
        body: JSON.stringify({ videoId: id, context: { client: { clientName: c.name, clientVersion: c.ver, hl: "en", ...c.extra } } }),
      });
      if (!r.ok) { diag.push(`${c.name}:player ${r.status}`); continue; }
      const j: any = await r.json();
      if (j?.playabilityStatus?.status !== "OK") diag.push(`${c.name}:${j?.playabilityStatus?.status}`);
      const tracks: any[] = j?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      // their own words only: an English track (manual first, then auto). Never a machine translation.
      const en = tracks.filter((t) => /^en\b/.test(t.languageCode ?? "") && !t.translationLanguage);
      const tr = en.find((t) => t.kind !== "asr") ?? en[0];
      if (!tr?.baseUrl) { diag.push(`${c.name}:no_en_track(${tracks.length})`); continue; }
      const cr = await fetch(tr.baseUrl.replace(/&fmt=[^&]*/, "") + "&fmt=json3", { signal, headers: { "User-Agent": c.ua } });
      if (!cr.ok) { diag.push(`${c.name}:cap ${cr.status}`); continue; }
      const segs = parseJson3(await cr.json());
      if (segs.length >= 5) return { id, segs, kind: tr.kind === "asr" ? "auto" : "manual" };
    } catch (e) { diag.push(`${c.name}:${String((e as Error)?.name ?? e).slice(0, 30)}`); /* blocked, timed out or not JSON: try the next client */ }
  }
  return null;
}

// Up to 5 videos in parallel, one shared deadline (default 8 s) so the audit stays quick.
export async function fetchTranscripts(ids: string[], ms = 8000) {
  const signal = AbortSignal.timeout(ms);
  diag.length = 0;
  const got = await Promise.all(ids.slice(0, 5).map((id) => fetchTranscript(id, signal).catch(() => null)));
  return new Map(got.filter((x): x is Transcript => !!x).map((t) => [t.id, t]));
}

export const norm = (s: string) => s.toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'").replace(/\[[^\]]*\]/g, " ")
  .replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;

// Transcript text for the model: [m:ss] markers about once a minute; long videos are cut into evenly spaced windows.
export function forModel(tr: Transcript, cap = 12000) {
  let out = "", last = -999;
  for (const s of tr.segs) {
    if (s.t - last >= 60) { out += `\n[${mmss(s.t)}] `; last = s.t; }
    out += s.text.replace(/\[[^\]]*\]/g, "").trim() + " ";
  }
  out = out.replace(/ +/g, " ").trim();
  if (out.length <= cap) return out;
  const n = 4, w = Math.floor(cap / n), step = Math.floor((out.length - w) / (n - 1));
  return Array.from({ length: n }, (_, i) => out.slice(i * step, i * step + w)).join("\n…\n");
}

// The gate: the quote must be in the captions word for word (case, spacing and punctuation ignored).
// Returns the second it starts at, or null. 6+ words so a stock phrase can't pass by luck.
export function verifyQuote(tr: Transcript | undefined, quote: string): number | null {
  if (!tr) return null;
  const q = norm(quote);
  if (q.split(" ").length < 6) return null;
  let full = "";
  const starts: number[] = [], times: number[] = [];
  for (const s of tr.segs) {
    const n = norm(s.text);
    if (!n) continue;
    starts.push(full.length); times.push(s.t);
    full += n + " ";
  }
  const i = (" " + full).indexOf(" " + q + " ");
  if (i < 0) return null;
  let k = 0;
  while (k + 1 < starts.length && starts[k + 1] <= i) k++;
  return times[k];
}
