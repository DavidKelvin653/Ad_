// Scene-level render cache. A composition is rendered as one segment per scene (HyperFrames --start/--end,
// frame-exact on the frame grid), each cached under a key built from:
//   renderer version + quality + fps + canvas  +  the shared page (everything outside scene sections,
//   captions and <audio>, including the timeline script)  +  the scene's own section HTML  +  captions that
//   overlap it  +  content hashes of every media file it (or the shared page) references  +  its frame range.
// Change the copy of one scene → only that scene re-renders. Change timing, palette or anything shared →
// every scene re-renders (conservative by design). Segments are stitched with a stream copy and the full
// soundtrack is laid over them, so narration/music edits never invalidate video.
// Films (root marked data-scene-local) go further: their scenes only know their own time, so start time, order, scene
// name and total length stay out of the key. Moving, inserting or trimming one scene leaves the others in the cache.
// Long scenes are cut into pieces of `chunkSeconds`, so an interrupted render loses one piece at most.
// Cache: <workspace>/.cache/scenes/<tenant>/<key>.mp4 (per workspace and tenant; never shared across them).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, PKG_ROOT } from "../scripts/lib/brief.mjs";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";

const sha = (...parts) => crypto.createHash("sha256").update(parts.join("\u0000")).digest("hex");
const HF_VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "node_modules/hyperframes/package.json"), "utf8")).version; } catch { return "unknown"; } })();
export const CACHE_VERSION = 2;

const fileHashes = new Map();
function fileHash(abs) {
  if (!fs.existsSync(abs)) return "missing";
  const st = fs.statSync(abs), k = `${abs}:${st.size}:${st.mtimeMs}`;
  if (!fileHashes.has(k)) fileHashes.set(k, crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex"));
  return fileHashes.get(k);
}
const mediaRefs = (html, dir) => [...new Set([...html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)].map((m) => m[1]))].filter((r) => !r.startsWith("assets/vendor/") && !r.startsWith("assets/audio/")).sort().map((r) => `${r}=${fileHash(path.join(dir, r))}`);

export function cacheDir(tenant = process.env.ACS_TENANT || "default") {
  const d = path.join(ROOT, ".cache", "scenes", tenant.replace(/[^a-z0-9_-]/gi, "_"));
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Per-scene cache keys and frame-aligned ranges for the composition in `dir`. */
export function sceneKeys(dir, { quality, fps, chunkSeconds = Infinity, encoder = "cpu" }) {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const tl = JSON.parse(fs.readFileSync(path.join(dir, "timeline.json"), "utf8"));
  const sections = {}, local = html.includes(" data-scene-local");
  let shared = html.replace(/(?:<!--scene-->(?:(?!<section)[\s\S])*)?<section id="([\w-]+)"[\s\S]*?<\/section>/g, (m, id) => { sections[id] = m; return local ? "" : `<section ${id}/>`; });
  const caps = [];
  shared = shared.replace(/<div id="cap-\d+" class="clip caption" data-start="([\d.]+)" data-duration="([\d.]+)"[\s\S]*?<\/span><\/div>/g, (m, s, d) => { caps.push({ s: +s, e: +s + +d, html: m }); return ""; });
  shared = shared.replace(/<audio\b[^>]*>(?:<\/audio>)?/g, "");
  if (local) shared = shared.replace(/<!--[\s\S]*?-->|<title>[\s\S]*?<\/title>/g, "").replace(/( data-scene-local data-start="0") data-duration="[\d.]+"/, "$1").replace(/\s+/g, " ");
  const canvas = (html.match(/data-width="(\d+)" data-height="(\d+)"/) || []).slice(1).join("x");
  const sharedKey = sha(CACHE_VERSION, HF_VERSION, quality, fps, encoder, canvas, shared, ...mediaRefs(shared, dir));
  const scenes = Object.entries(tl.scenes);
  const frames = scenes.map(([, s]) => Math.round(s.start * fps)).concat(Math.round(tl.durationSeconds * fps));
  return scenes.flatMap(([id, s], i) => {
    const s0 = frames[i], len = frames[i + 1] - s0, sec = sections[id] || "", refs = mediaRefs(sec, dir);
    const n = Math.max(1, Math.ceil(len / fps / chunkSeconds - 0.25)); // a small rest joins the piece before it
    const own = !local ? sec : sec.replace(/ data-start="[\d.]+"/g, "").replaceAll(`"${id}"`, '""').replaceAll(`v-${id}"`, 'v"').replaceAll(`vg-${id}"`, 'vg"').replaceAll(`pc-${id}`, "pc").replace(new RegExp(`"ov(\\d?)-${id}"`, "g"), '"ov$1"').replaceAll(`bk-${id}"`, 'bk"').replaceAll(`aj-${id}`, "aj").replaceAll(`aj-g-${id}`, "ajg");
    return Array.from({ length: n }, (_, j) => {
      const a = Math.round((len * j) / n), b = Math.round((len * (j + 1)) / n), f0 = s0 + a, f1 = s0 + b, t0 = f0 / fps, t1 = f1 / fps;
      const cap = caps.filter((c) => c.s < t1 && c.e > t0).map((c) => (local ? c.html.replace(/ id="cap-\d+"/, "").replace(/ data-start="[\d.]+"/, "") + Math.round((c.s - s0 / fps) * 1000) : c.html));
      return { id: n > 1 ? `${id}.${j + 1}` : id, f0, f1, start: t0, end: t1, key: local ? sha(sharedKey, a, b, len, own, ...cap, ...refs) : sha(sharedKey, id, f0, f1, own, ...cap, ...refs) };
    });
  });
}

/**
 * Render a composition scene by scene, reusing cached segments.
 * @param {object} o
 * @param {string} o.dir       composition folder (index.html + timeline.json)
 * @param {(args: string[], cwd: string) => Promise<{code: number}>} o.renderRange  runs `hyperframes render`
 * @param {string} o.out       final mp4 path
 * @param {string|null} o.audio soundtrack to lay over the stitched video (or null)
 * @returns {Promise<{hits: string[], misses: string[], segments: number}>}
 */
export async function renderWithSceneCache({ dir, renderRange, out, audio, quality, fps, renderArgs = [], chunkSeconds, encoder, tenant, signal, onProgress = () => {} }) {
  const cdir = cacheDir(tenant);
  const keys = sceneKeys(dir, { quality, fps, chunkSeconds, encoder });
  const hits = [], misses = [], total = keys.at(-1).f1;
  let done = 0; // frames finished, reused scenes included
  const tmp = fs.mkdtempSync(path.join(path.dirname(out), ".scenes-"));
  try {
    for (const k of keys) {
      const frames = k.f1 - k.f0;
      if (signal?.aborted) throw Object.assign(new Error("render cancelled"), { cancelled: true });
      const cached = path.join(cdir, `${k.key}.mp4`);
      if (fs.existsSync(cached) && fs.statSync(cached).size > 0) { hits.push(k.id); fs.utimesSync(cached, new Date(), new Date()); done += frames; onProgress((100 * done) / total); continue; }
      const part = path.join(tmp, `${k.id}.mp4`);
      const res = await renderRange(["render", "--start", k.start.toFixed(6), "--end", k.end.toFixed(6), "--output", part, "--fps", String(fps), ...renderArgs], dir, (pct) => onProgress((100 * (done + (frames * pct) / 100)) / total));
      if (res.code !== 0 || !fs.existsSync(part)) throw Object.assign(new Error(`scene "${k.id}" failed to render (exit ${res.code})`), { cancelled: res.cancelled });
      // video only into the cache (audio comes from the full soundtrack); atomic move
      const v = path.join(tmp, `${k.id}.v.mp4`);
      ffmpeg(["-i", part, "-an", "-c:v", "copy", v]);
      fs.renameSync(v, cached);
      misses.push(k.id);
      done += frames;
    }
    const list = path.join(tmp, "list.txt");
    fs.writeFileSync(list, keys.map((k) => `file '${path.join(cdir, `${k.key}.mp4`).replace(/'/g, "'\\''")}'`).join("\n") + "\n");
    const stitched = path.join(tmp, "stitched.mp4");
    ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", stitched]);
    if (audio && fs.existsSync(audio)) ffmpeg(["-i", stitched, "-i", audio, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-shortest", "-movflags", "+faststart", out]);
    else ffmpeg(["-i", stitched, "-c", "copy", "-movflags", "+faststart", out]);
    return { hits, misses, segments: keys.length };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Remove cached segments not used for `days` (LRU by access time). Returns bytes freed. */
export function pruneSceneCache({ days = 30, tenant } = {}) {
  const d = cacheDir(tenant), cutoff = Date.now() - days * 86400000;
  let freed = 0;
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f), st = fs.statSync(p);
    if (st.mtimeMs < cutoff) { freed += st.size; fs.rmSync(p, { force: true }); }
  }
  return freed;
}
