// Screen-media analysis: turns a raw screen recording or a screenshot into the facts an editor
// would use — where something happens, when the screen is idle, where the scene cuts are, what the
// content area and brand colours are. Pure Node + FFmpeg (no ML, no network), deterministic.
//
//   analyzeVideo(file)  -> { w, h, duration, samples[{t, activity, box}], cuts[], idle[[t0,t1]] }
//   planEdit(a, {target}) -> edit decision list: [{src0, src1, rate, kind}] that fits `target` seconds
//   directCamera(a, edl) -> camera keyframes [{t, scale, fx, fy}] in OUTPUT time (smart zoom)
//   analyzeImage(file)  -> { w, h, content[x,y,w,h], busy[[x,y,w,h]...], palette[...] }
//   brandPalette(colors)-> [dark, light, accent, accent2] suggestion for a brief
// All boxes are normalised (0-1) to the source frame.
import { spawnSync } from "node:child_process";
import { probe } from "./ffmpeg.mjs";

function rawFrames(file, { fps, gw, pixFmt = "gray", maxBuffer = 512 * 1024 * 1024 }) {
  const st = probe(file).streams.find((s) => s.width);
  if (!st) throw new Error(`${file}: no video stream`);
  const gh = Math.max(2, Math.round((gw * st.height) / st.width / 2) * 2);
  const vf = [fps ? `fps=${fps}` : null, `scale=${gw}:${gh}:flags=area`, `format=${pixFmt}`].filter(Boolean).join(",");
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-i", file, "-vf", vf, "-f", "rawvideo", "-"], { maxBuffer });
  if (r.status !== 0) throw new Error(`ffmpeg could not decode ${file}: ${String(r.stderr).slice(-400)}`);
  return { buf: r.stdout, gw, gh, w: st.width, h: st.height };
}

/** Bounding box of set cells, trimming the sparsest `trim` share of mass on each side (noise, cursor trails). */
function massBox(mask, gw, gh, trim = 0.03) {
  const cols = new Float64Array(gw), rows = new Float64Array(gh);
  let n = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (mask[y * gw + x]) { cols[x]++; rows[y]++; n++; }
  if (!n) return null;
  const edge = (arr, fromEnd) => {
    let acc = 0;
    for (let i = 0; i < arr.length; i++) {
      const k = fromEnd ? arr.length - 1 - i : i;
      acc += arr[k];
      if (acc > n * trim) return k;
    }
    return fromEnd ? 0 : arr.length - 1;
  };
  const x0 = edge(cols, false), x1 = edge(cols, true), y0 = edge(rows, false), y1 = edge(rows, true);
  return [x0 / gw, y0 / gh, (x1 - x0 + 1) / gw, (y1 - y0 + 1) / gh];
}

export function analyzeVideo(file, { fps = 10, gw = 192, threshold = 12, cutAt = 0.28, idleAt = 0.00012, minIdle = 1.0 } = {}) {
  const info = probe(file);
  const duration = Number(info.format.duration) || 0;
  const { buf, gh, w, h } = rawFrames(file, { fps, gw });
  const size = gw * gh, count = Math.floor(buf.length / size);
  const samples = [];
  for (let i = 1; i < count; i++) {
    const a = buf.subarray((i - 1) * size, i * size), b = buf.subarray(i * size, (i + 1) * size);
    const mask = new Uint8Array(size);
    let changed = 0;
    for (let k = 0; k < size; k++) if (Math.abs(a[k] - b[k]) > threshold) { mask[k] = 1; changed++; }
    const activity = changed / size;
    samples.push({ t: +(i / fps).toFixed(3), activity: +activity.toFixed(5), box: activity > 0 ? massBox(mask, gw, gh) : null });
  }
  const cuts = samples.filter((s) => s.activity >= cutAt).map((s) => s.t);
  // idle: runs of near-zero change at least minIdle long
  const idle = [];
  let run0 = null;
  for (const s of [...samples, { t: duration, activity: 1 }]) {
    if (s.activity <= idleAt) { if (run0 == null) run0 = s.t - 1 / fps; }
    else if (run0 != null) { if (s.t - run0 >= minIdle) idle.push([+Math.max(0, run0).toFixed(3), +Math.min(duration, s.t - 1 / fps).toFixed(3)]); run0 = null; }
  }
  return { file, w, h, duration, fps, samples, cuts, idle };
}

/**
 * Edit decision list. Idle stretches are sped up (keeping a short beat at normal speed on each side so
 * the viewer sees the pause end), active stretches play at 1x; then rates are solved so the whole edit
 * lasts `target` seconds (when given). Returns segments in source time with their playback rate.
 */
export function planEdit(a, { target = null, keep = 0.35, maxIdleRate = 8, maxActiveRate = 1.6, trimStart = true } = {}) {
  const segs = [];
  let t = 0;
  const idle = a.idle.map(([s, e]) => [s, e]);
  // a recording usually starts with dead air: drop it (leave 0.3 s)
  if (trimStart && idle.length && idle[0][0] <= 0.15) { t = Math.max(0, idle[0][1] - 0.3); idle.shift(); }
  for (const [s, e] of idle) {
    const i0 = s + keep, i1 = e - keep;
    if (i1 - i0 < 0.4) continue;
    if (i0 > t) segs.push({ src0: t, src1: i0, rate: 1, kind: "active" });
    segs.push({ src0: i0, src1: i1, rate: 4, kind: "idle" });
    t = i1;
  }
  if (a.duration > t) segs.push({ src0: t, src1: a.duration, rate: 1, kind: "active" });
  const A = segs.filter((s) => s.kind === "active").reduce((x, s) => x + s.src1 - s.src0, 0);
  const I = segs.filter((s) => s.kind === "idle").reduce((x, s) => x + s.src1 - s.src0, 0);
  if (target) {
    let ra = 1, ri = I ? I / Math.max(0.01, target - A) : 1;
    if (!I || ri > maxIdleRate || ri < 0) {
      ri = I ? maxIdleRate : 1;
      ra = Math.min(maxActiveRate, A / Math.max(0.01, target - (I ? I / ri : 0)));
    }
    ri = Math.max(1, Math.min(maxIdleRate, ri));
    ra = Math.max(1, ra);
    for (const s of segs) s.rate = +(s.kind === "idle" ? ri : ra).toFixed(3);
  }
  let out = 0;
  for (const s of segs) {
    s.src0 = +s.src0.toFixed(3); s.src1 = +s.src1.toFixed(3);
    s.out0 = +out.toFixed(3);
    out += (s.src1 - s.src0) / s.rate;
    s.out1 = +out.toFixed(3);
  }
  return segs.filter((s) => s.src1 - s.src0 > 0.05);
}

/** Map a source time through the edit to output time (null when it was cut). */
export function srcToOut(edl, t) {
  for (const s of edl) if (t >= s.src0 && t <= s.src1) return s.out0 + (t - s.src0) / s.rate;
  return null;
}

/**
 * Smart zoom direction: group activity (clicks, typing, cursor travel, panels opening) into events and
 * return focus keyframes in OUTPUT time: {t, box} where box is the region to frame (normalised to the
 * source) or null for the full screen. Scene cuts and wide changes pull back to the full screen; moves
 * never come faster than `minHold`; a long quiet spell pulls back out. The template turns boxes into
 * zoom/pan for its own frame shape (a 9:16 frame can zoom much further into a tall region).
 */
export function directCamera(a, edl, { minHold = 1.2, gap = 0.7, quiet = 0.00012 } = {}) {
  const evs = [];
  let cur = null;
  for (const s of a.samples) {
    const out = srcToOut(edl, s.t);
    if (out == null) continue;
    const seg = edl.find((x) => s.t >= x.src0 && s.t <= x.src1);
    if (seg?.kind === "idle") continue; // fast-forwarded stretches keep the current framing
    if (s.activity <= quiet || !s.box) { if (cur && out - cur.t1 > gap) { evs.push(cur); cur = null; } continue; }
    const wide = s.activity >= 0.2 || s.box[2] * s.box[3] > 0.3;
    if (!cur || wide !== cur.wide || out - cur.t1 > gap) { if (cur) evs.push(cur); cur = { t0: out, t1: out, wide, pts: [] }; }
    cur.t1 = out;
    cur.pts.push({ out, box: s.box });
  }
  if (cur) evs.push(cur);
  // frame where the action lands (the click, the typing), not the whole cursor path that led there
  const union = (bs) => {
    const x0 = Math.min(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1]));
    const x1 = Math.max(...bs.map((b) => b[0] + b[2])), y1 = Math.max(...bs.map((b) => b[1] + b[3]));
    return [x0, y0, x1 - x0, y1 - y0];
  };
  for (const e of evs) {
    e.box = union(e.pts.filter((p) => p.out >= e.t1 - 0.8).map((p) => p.box));
    // the point where the change settles (a click target, a typed field): only when small and precise
    const tail = e.pts.at(-1).box; // the last change before the screen settles = where the pointer stopped
    if (tail[2] * tail[3] < 0.012 && tail[2] < 0.18 && tail[3] < 0.18) e.point = [+(tail[0] + tail[2] * 0.35).toFixed(4), +(tail[1] + tail[3] * 0.3).toFixed(4), +e.t1.toFixed(3)]; // pointer tips sit top-left of their glyph
  }
  const keys = [{ t: 0, box: null }];
  const area = (b) => (b ? b[2] * b[3] : 1);
  evs.forEach((e, i) => {
    const k = { t: +Math.max(0, e.t0 - 0.25).toFixed(3), box: e.wide ? null : e.box.map((v) => +v.toFixed(4)), until: +e.t1.toFixed(3), ...(e.point ? { point: e.point } : {}) };
    const last = keys.at(-1);
    if (k.t - last.t < minHold && !(last.t === 0 && !last.box && k.t >= 0.4)) {
      // too soon after the previous move: keep one framing that contains both
      if (last.t === 0 && !last.box && k.box && k.t < 0.4) last.box = k.box; // action right at the start: open on it
      else if (!k.box || !last.box) { if (last.t > 0) last.box = null; }
      else if (area(k.box) > area(last.box)) last.box = k.box;
      last.until = Math.max(last.until || 0, k.until);
      if (k.point) (last.points ||= []).push(k.point);
      return;
    }
    keys.push(k);
    const next = evs[i + 1];
    if (k.box && (!next || next.t0 - e.t1 > 2.2)) keys.push({ t: +(e.t1 + 1.1).toFixed(3), box: null });
  });
  return keys;
}

// ───────────── images ─────────────
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hh * 60, s, l];
}
const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("").toUpperCase();

export function analyzeImage(file, { gw = 160 } = {}) {
  const { buf, gh, w, h } = rawFrames(file, { gw, pixFmt: "rgb24" });
  const n = gw * gh;
  // background = most common quantised colour along the border
  const key = (i) => ((buf[i * 3] >> 4) << 8) | ((buf[i * 3 + 1] >> 4) << 4) | (buf[i * 3 + 2] >> 4);
  const border = new Map();
  for (let x = 0; x < gw; x++) for (const y of [0, gh - 1]) { const k = key(y * gw + x); border.set(k, (border.get(k) || 0) + 1); }
  for (let y = 0; y < gh; y++) for (const x of [0, gw - 1]) { const k = key(y * gw + x); border.set(k, (border.get(k) || 0) + 1); }
  const bg = [...border.entries()].sort((p, q) => q[1] - p[1])[0][0];
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = key(i) !== bg ? 1 : 0;
  const content = massBox(mask, gw, gh, 0.005) || [0, 0, 1, 1];
  // busy regions: 8x8-cell blocks with high luminance variance (text, controls), merged
  const B = 8, bw = Math.floor(gw / B), bh = Math.floor(gh / B), scores = [];
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let s = 0, s2 = 0;
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
      const i = (by * B + y) * gw + bx * B + x, L = 0.299 * buf[i * 3] + 0.587 * buf[i * 3 + 1] + 0.114 * buf[i * 3 + 2];
      s += L; s2 += L * L;
    }
    const m = s / (B * B);
    scores.push({ bx, by, v: s2 / (B * B) - m * m });
  }
  const top = scores.filter((s) => s.v > 120).sort((p, q) => q.v - p.v).slice(0, Math.max(3, Math.round(scores.length * 0.12)));
  const busy = [];
  for (const s of top) {
    const box = [s.bx / bw, s.by / bh, 1 / bw, 1 / bh];
    const hit = busy.find((b) => box[0] <= b[0] + b[2] + 1.01 / bw && box[0] + box[2] >= b[0] - 1.01 / bw && box[1] <= b[1] + b[3] + 1.01 / bh && box[1] + box[3] >= b[1] - 1.01 / bh);
    if (hit) { const x1 = Math.max(hit[0] + hit[2], box[0] + box[2]), y1 = Math.max(hit[1] + hit[3], box[1] + box[3]); hit[0] = Math.min(hit[0], box[0]); hit[1] = Math.min(hit[1], box[1]); hit[2] = x1 - hit[0]; hit[3] = y1 - hit[1]; }
    else busy.push(box);
  }
  busy.sort((p, q) => q[2] * q[3] - p[2] * p[3]);
  // palette: frequency of quantised colours (excluding near-greys for accents), weighted by saturation
  const hist = new Map();
  for (let i = 0; i < n; i++) {
    const r = buf[i * 3], g = buf[i * 3 + 1], b = buf[i * 3 + 2];
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const e = hist.get(k) || { r: 0, g: 0, b: 0, c: 0 };
    e.r += r; e.g += g; e.b += b; e.c++;
    hist.set(k, e);
  }
  const palette = [...hist.values()].map((e) => {
    const [r, g, b] = [e.r / e.c, e.g / e.c, e.b / e.c];
    const [hh, s, l] = rgbToHsl(r, g, b);
    return { hex: hex(r, g, b), share: +(e.c / n).toFixed(4), h: Math.round(hh), s: +s.toFixed(3), l: +l.toFixed(3) };
  }).sort((p, q) => q.share - p.share).slice(0, 40);
  return { file, w, h, content: content.map((v) => +v.toFixed(4)), busy: busy.slice(0, 6).map((b) => b.map((v) => +v.toFixed(4))), palette };
}

/** Pick [dark, light, accent, accent2] from analysed palettes (screenshots or video frames). */
export function brandPalette(palettes) {
  const all = palettes.flat();
  const vivid = all.filter((c) => c.s > 0.45 && c.l > 0.25 && c.l < 0.7).sort((p, q) => q.share * q.s - p.share * p.s);
  const accent = vivid[0] || { hex: "#2563EB", h: 221 };
  const accent2 = vivid.find((c) => Math.min(Math.abs(c.h - accent.h), 360 - Math.abs(c.h - accent.h)) > 35) || { hex: shift(accent.hex, 0.35) };
  // dark: a deep tint of the accent hue (reads as "brand" rather than plain black); light: near-white tint
  const dark = hslHex(accent.h, 0.45, 0.08), light = hslHex(accent.h, 0.35, 0.97);
  return [dark, light, accent.hex, accent2.hex];
}
function hslHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return hex(f(0) * 255, f(8) * 255, f(4) * 255);
}
function shift(h, amt) {
  const v = parseInt(h.slice(1), 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255;
  return hex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
}
