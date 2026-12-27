// Faces in footage: a narrower format keeps them in view, and words stay off them. It finds faces, not who they are, and nothing leaves this
// computer. Needs the private Python of the voices or the listening tool; without it, films are as they were: cut in the middle, words at the left.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { run, probe } from "../adapters/media/ffmpeg.mjs";
import { HF_ENV } from "../scripts/lib/hf.mjs";
import { ROOT, PKG_ROOT } from "../scripts/lib/brief.mjs";
import { hearPython, voicePython } from "../scripts/lib/tools.mjs";
import { ASPECTS, layoutOf } from "../templates/shared/base.mjs";

const MODEL = path.join(PKG_ROOT, "adapters/media/yunet/yunet.onnx");
/** {w, h, frames: [[{x, y, w, h}]], times} in parts of the width and height; no frames when nothing could be looked at. From `from` to `to` seconds, or a picture.
 * `close`: three looks a second, to see where someone walks; otherwise a few. */
export function faces(file, from = null, to = null, close = false) {
  const st = fs.statSync(file), key = crypto.createHash("sha256").update(JSON.stringify(["faces2", path.resolve(file), st.size, st.mtimeMs, from, to, close])).digest("hex").slice(0, 24), kept = path.join(ROOT, ".cache", "faces", `${key}.json`);
  try { return JSON.parse(fs.readFileSync(kept, "utf8")); } catch { /* not looked at yet */ }
  const python = voicePython() || hearPython(); if (!python) return { frames: [] };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "acs-faces-")), job = path.join(tmp, "job.json");
  try {
    const { width: w, height: h } = probe(file).streams.find((s) => s.width), long = Math.max(w, h), seconds = from == null ? 0 : Math.max(0.2, to - from), many = from == null ? 0 : close ? Math.min(540, Math.max(3, Math.ceil(seconds * 3))) : Math.min(10, Math.max(3, Math.ceil(seconds * 1.5)));
    fs.writeFileSync(job, JSON.stringify({ model: MODEL, file: path.resolve(file), from: from || 0, seconds, frames: many }));
    const r = run(python, ["-I", path.join(PKG_ROOT, "adapters/media/faces.py"), job], { env: HF_ENV, allowFail: true, timeout: 60000 }); if (r.status !== 0) return { frames: [] };
    const frames = JSON.parse(r.stdout.trim().split("\n").at(-1)).map((l) => l.map(([x, y, bw, bh]) => ({ x: (x * long) / w, y: (y * long) / h, w: (bw * long) / w, h: (bh * long) / h }))), out = { w, h, frames, times: frames.map((_, i) => +((from || 0) + ((i + 0.5) * seconds) / (many || 1)).toFixed(3)) }; // a frame taken this way is from the middle of its stretch
    fs.mkdirSync(path.dirname(kept), { recursive: true }); fs.writeFileSync(kept, JSON.stringify(out)); return out;
  } catch { return { frames: [] }; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
const middle = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)], area = (f) => f.w * f.h;
/** Which part of a wider picture a narrower format shows (0 left to 100 right), so that the faces are in it. Null: nothing to follow, or nothing is cut off. */
export function follow({ w, h, frames }, aspect) {
  const A = ASPECTS[aspect], seen = frames.filter((l) => l.length); if (!seen.length || seen.length < frames.length / 3) return null;
  const v = (A.w / A.h) / (w / h); if (v > 0.97) return null;
  const mids = seen.map((l) => { // everyone, if they fit; otherwise the largest face
    const big = Math.max(...l.map(area)), main = l.filter((f) => area(f) > big * 0.4), a = Math.min(...main.map((f) => f.x)), b = Math.max(...main.map((f) => f.x + f.w)); if (b - a < v * 0.92) return (a + b) / 2;
    const f = main.find((x) => area(x) === big); return f.x + f.w / 2;
  });
  return Math.round(100 * Math.min(1, Math.max(0, (middle(mids) - v / 2) / (1 - v))));
}
/** When the picture changes at once, in seconds: a cut made while filming or editing. */
function cuts(file, from, to) {
  const r = run("ffmpeg", ["-hide_banner", "-nostdin", "-ss", String(from), "-t", String(to - from), "-i", path.resolve(file), "-an", "-vf", "scale=320:-2,select='gt(scene,0.3)',showinfo", "-f", "null", "-"], { allowFail: true, timeout: 60000 });
  return [...String(r.stderr).matchAll(/pts_time:([\d.]+)/g)].map((m) => from + Number(m[1]));
}
/** How the narrower picture moves with someone who walks: [[second of the clip, focus]], straight lines between; two values at one moment are a jump.
 * Null when a picture that stands still shows them all the time, which is calmer. `cutsIn(a, b)`: the moments between a and b when the footage itself cuts. */
export function walk({ w, h, frames, times }, aspect, cutsIn = () => []) {
  const A = ASPECTS[aspect], v = (A.w / A.h) / (w / h), still = follow({ w, h, frames }, aspect); if (still == null || !times || times.length < 3) return null;
  const seen = []; let last = null;
  frames.forEach((l, i) => { // the same person as a moment ago; at first, the largest face
    if (!l.length) return; const big = Math.max(...l.map(area)), main = l.filter((f) => area(f) > big * 0.4), a = Math.min(...main.map((f) => f.x)), b = Math.max(...main.map((f) => f.x + f.w)), mid = (f) => f.x + f.w / 2;
    const f = last == null ? main.find((x) => area(x) === big) : [...main].sort((x, y) => Math.abs(mid(x) - last) - Math.abs(mid(y) - last))[0], all = b - a < v * 0.92, at = all ? (a + b) / 2 : mid(f); last = at; seen.push({ t: times[i], x: at, half: (all ? b - a : f.w) / 2 });
  });
  const mids = seen.map((p, i) => (i && i < seen.length - 1 ? middle([seen[i - 1].x, p.x, seen[i + 1].x]) : p.x)), left = (still / 100) * (1 - v); // one wrong look does not move the picture
  if (seen.filter((p, i) => mids[i] - p.half < left + v * 0.05 || mids[i] + p.half > left + v * 0.95).length < 2) return null;
  const parts = [[]]; seen.forEach((p, i) => { if (i && Math.abs(p.x - seen[i - 1].x) > 0.12) { const c = cutsIn(seen[i - 1].t, p.t)[0]; if (c != null) parts.push([{ from: c }]); } parts.at(-1).push({ t: p.t, x: p.x, i }); });
  const focus = (x) => 100 * Math.min(1, Math.max(0, (x - v / 2) / (1 - v))), out = [], step = 1 / 3, end = times.at(-1);
  parts.forEach((all, n) => {
    const from = all[0].from ?? times[0], to = parts[n + 1]?.[0].from ?? end, own = all.filter((p) => p.t != null).map((p, i, l) => ({ t: p.t, x: i && i < l.length - 1 ? middle([l[i - 1].x, p.x, l[i + 1].x]) : p.x })); let held = own[0].x;
    const calm = own.map((p) => { const d = p.x - held, room = v * 0.1; if (Math.abs(d) > room) held = p.x - Math.sign(d) * room; return { t: p.t, x: focus(held) }; }); // someone who sways a little does not rock the picture
    const at = (t) => { const k = calm.findIndex((p) => p.t >= t); if (k <= 0) return k ? calm.at(-1).x : calm[0].x; const a = calm[k - 1], b = calm[k]; return a.x + ((b.x - a.x) * (t - a.t)) / (b.t - a.t); };
    const smooth = (t) => { let sum = 0, all = 0; for (let d = -1.5; d <= 1.5; d += 0.1) { const g = Math.exp(-(d * d) / (2 * 0.5 * 0.5)); sum += g * at(t + d); all += g; } return sum / all; }, keys = [];
    const steps = Math.max(1, Math.ceil((to - from) / step)); for (let i = 0; i <= steps; i++) keys.push([+(from + ((to - from) * i) / steps).toFixed(3), +smooth(from + ((to - from) * i) / steps).toFixed(2)]);
    out.push(...keys.filter(([t, x], i) => { if (!i || i === keys.length - 1) return true; const a = keys[i - 1], b = keys[i + 1]; return Math.abs(x - (a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]))) > 0.05; }));
  });
  return out;
}
/** The value of a walk at second t; at a jump, the one after it. */
export const walkAt = (keys, t) => { const k = keys.findIndex((p) => p[0] > t); if (k < 0) return keys.at(-1)[1]; if (!k) return keys[0][1]; const [a, b] = [keys[k - 1], keys[k]]; return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); };
/** The same faces as parts of the finished picture. */
function onScreen({ w, h, frames, times }, aspect, focus, adjust = {}) {
  const A = ASPECTS[aspect], a = A.w / A.h, r = w / h, vx = Math.min(1, a / r), vy = Math.min(1, r / a), ox = (i) => ((1 - vx) * (Array.isArray(focus) ? walkAt(focus, times[i]) : focus)) / 100, oy = (1 - vy) / 2, k = adjust.zoom ?? 1, z = (p) => 0.5 + (p - 0.5) * k;
  return frames.map((l, i) => l.map((f) => { let x = z((f.x - ox(i)) / vx), y = z((f.y - oy) / vy); const fw = (f.w / vx) * k, fh = (f.h / vy) * k; if (adjust.flip === "side") x = 1 - x - fw; if (adjust.flip === "over") y = 1 - y - fh; return { x, y, w: fw, h: fh }; }));
}
/** About where the words would lie for each place, as parts of the picture. Follows the style sheet in templates/film/build.mjs. */
function wordsAt(s, aspect) {
  const A = ASPECTS[aspect], cls = layoutOf(aspect), m = Math.min(A.w, A.h), lines = s.lines || [], long = Math.max(0, ...lines.map((l) => l.length));
  const box = (col) => { const size = m * (s.big ? Math.min(0.3, (col * A.w) / (m * 0.56 * Math.max(4, long))) : long > 22 ? 0.08 : 0.104), width = Math.max(long * 0.56 * size, s.text ? 0.6 * m : 0), rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 0.56 * size) / (col * A.w))), 0); return { w: Math.min(col, width / A.w), h: (rows * size * 1.04 + (s.kicker ? 0.05 * m : 0) + (s.text ? Math.ceil(s.text.length / 42) * 0.05 * m + 0.02 * m : 0)) / A.h }; };
  const put = (col, x, y) => { const b = box(col); return { ...b, x: typeof x === "function" ? x(b.w) : x, y: y(b.h) }; }, mid = (n) => (1 - n) / 2;
  if (cls === "ar-wide") return { left: put(0.39, 0.06, mid), right: put(0.39, 0.55, mid), lower: put(0.88, 0.06, (n) => 0.91 - n), center: put(0.84, mid, mid) };
  if (cls === "ar-tall") return { left: put(0.725, 0.09, () => 0.11), lower: put(0.725, 0.09, (n) => 0.6 - n), center: put(0.725, (n) => 0.4525 - n / 2, () => 0.24) };
  return { left: put(0.86, 0.07, () => 0.07), lower: put(0.86, 0.07, (n) => 0.92 - n), center: put(0.84, mid, mid) };
}
/** The place for the words that covers the least of any face: the usual one when it is free. */
export function clear(s, look, aspect, focus = 50, { captions = false } = {}) {
  const shown = onScreen(look, aspect, focus, s.adjust), part = (b, f) => { const x = Math.min(b.x + b.w, f.x + f.w) - Math.max(b.x, f.x), y = Math.min(b.y + b.h, f.y + f.h) - Math.max(b.y, f.y); return x > 0 && y > 0 ? (x * y) / area(f) : 0; };
  const hidden = (b) => Math.max(0, ...shown.flatMap((l) => l.map((f) => part(b, f) + 0.3 * part(b, { ...f, y: f.y - f.h * 0.35, h: f.h * 0.35 })))); // the finder starts at the forehead: hair counts too, but a covered chin is worse
  const places = Object.entries(wordsAt(s, aspect)).filter(([k]) => !(captions && k === "lower" && layoutOf(aspect) !== "ar-tall")).map(([k, b]) => [k, hidden(b)]); return (places.find(([, n]) => n < 0.03) || places.sort((a, b) => a[1] - b[1])[0])[0];
}
const narrower = (file, aspect) => { try { const z = probe(file).streams.find((s) => s.width), A = ASPECTS[aspect]; return (A.w / A.h) / (z.width / z.height) <= 0.97; } catch { return false; } };
const part = (l, a, b) => { const on = l.times?.map((t) => t >= a && t <= b) || [], n = on.filter(Boolean).length; return n >= 3 ? { ...l, frames: l.frames.filter((_, i) => on[i]), times: l.times.filter((_, i) => on[i]) } : null; };
const ends = (s) => (s.from || 0) + (s.dur || 4) * (s.rate || 1);
/** Fills in what the person left open: which part stays in view, and where the words go. Choices made by hand stay.
 * Scenes that run on in the same clip, and a frozen picture of it, are framed alike, or the picture would jump. `media`: files by role.
 * Someone who walks out of a picture that stands still gets a `walk`, unless a scene is `steady`. */
export function placeAll(scenes, media, aspect, { captions = false } = {}) {
  const runs = []; let last = null; // {asset, from, to, members}
  scenes.forEach((s, i) => {
    if (s.type === "clip" && !s.adjust?.turn && media[s.asset]) { if (last && last.asset === s.asset && Math.abs((s.from || 0) - last.to) < 0.12 && last.i === i - 1) { last.to = ends(s); last.members.push(i); } else runs.push(last = { asset: s.asset, from: s.from || 0, to: ends(s), members: [i] }); last.i = i; }
    else if (s.still && last?.i === i - 1) { last.members.push(i); last.i = i; }
    else { last = null; if (s.type === "image" && !s.adjust?.turn && media[s.asset] && !(s.still && scenes[i + 1]?.type === "clip")) runs.push({ asset: s.asset, from: null, to: null, members: [i] }); }
  });
  for (const r of runs) if (scenes[r.members[0] - 1]?.still && scenes[r.members[0]].type === "clip" && !runs.some((x) => x.members.includes(r.members[0] - 1))) r.members.unshift(r.members[0] - 1);
  const out = [...scenes], wordy = (s) => !!(s.lines?.length || s.text || s.kicker);
  for (const r of runs) {
    const file = media[r.asset], open = r.members.filter((i) => scenes[i].focus == null), places = r.members.filter((i) => wordy(scenes[i]) && !scenes[i].align && !scenes[i].front), deep = r.members.filter((i) => scenes[i].front); if (!open.length && !places.length && !deep.length) continue;
    const by = scenes[r.members.find((i) => scenes[i].focus != null)]?.focus, follows = by == null && r.from != null && !r.members.some((i) => scenes[i].steady), all = faces(file, r.from, r.to, follows && narrower(file, aspect)), focus = follow(all, aspect); // one framed by hand leads the others of its run
    let found = null; const keys = follows ? walk(all, aspect, (a, b) => (found ??= cuts(file, r.from, r.to)).filter((c) => c > a - 0.05 && c < b + 0.05)) : null;
    for (const i of open) if ((by ?? focus) != null) { const s = scenes[i], near = r.members.indexOf(i), prev = scenes[r.members[near - 1]], next = scenes[r.members[near + 1]]; // a frozen picture shows the moment it was taken
      out[i] = !keys ? { ...out[i], focus: by ?? focus } : s.type === "clip" ? { ...out[i], focus: +walkAt(keys, s.from || 0).toFixed(2), walk: keys } : { ...out[i], focus: +walkAt(keys, prev?.type === "clip" ? ends(prev) : next?.from || r.from).toFixed(2) }; }
    for (const i of places) { const s = out[i], own = s.type === "clip" && r.members.length > 1 ? part(all, s.from || 0, ends(s)) : all, look = own || faces(file, s.from || 0, ends(s)); if (look.frames.some((l) => l.length)) out[i] = { ...s, align: clear(s, look, aspect, s.walk || (s.focus ?? 50), { captions: captions || !!s.subs }) }; }
    for (const i of deep) { const s = out[i], own = r.members.length > 1 ? part(all, s.from || 0, ends(s)) || faces(file, s.from || 0, ends(s)) : all, tops = onScreen(own, aspect, s.walk || (s.focus ?? 50), s.adjust).flatMap((l) => (l.length ? [l.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a))] : [])).map((f) => f.y - 0.2 * f.h).sort((a, b) => a - b); if (tops.length) out[i] = { ...s, head: +tops[tops.length >> 1].toFixed(3) }; } // words behind a person stand at the top of the head
  }
  return out;
}
