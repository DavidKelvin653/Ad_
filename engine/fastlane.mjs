// The fast lane for footage. The normal way photographs the whole page for every frame, footage included. Where a piece of a
// film is one clip filling the frame, the only thing that needs drawing is what lies on top of it, and that changes rarely.
// So the page is drawn without the clip, see-through, once per state that differs, and FFmpeg lays those pictures over the footage.
// Nothing is guessed: the page itself is asked, frame by frame, whether the clip fills the frame plainly. If it fades, turns,
// is filtered, shares the frame with a second video, or anything else is unusual, the piece is left to the normal renderer.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { PKG_ROOT } from "../scripts/lib/brief.mjs";
import { hyperframesCli } from "../scripts/lib/hf.mjs";
import { probe } from "../adapters/media/ffmpeg.mjs";

/** The renderer's own encoder settings (0.10.44), so that pieces made here join with pieces made there without a new encode. */
const ENCODE = {
  preview: ["-preset", "ultrafast", "-crf", "28", "-bf", "0", "-x264-params", "aq-mode=3:colorprim=bt709:transfer=bt709:colormatrix=bt709"],
  final: ["-preset", "fast", "-crf", "15", "-bf", "0", "-x264-params", "aq-mode=3:aq-strength=0.8:deblock=1,1:colorprim=bt709:transfer=bt709:colormatrix=bt709"],
};
ENCODE.uhd = ENCODE.final;
const MOST_PICTURES = 0.7; // when more of the frames than this differ, drawing them here saves too little
const FLAGS = ["--disable-dev-shm-usage", "--font-render-hinting=none", "--disable-lcd-text", "--force-color-profile=srgb", "--hide-scrollbars", "--disable-gpu", "--disable-gpu-vsync", "--disable-frame-rate-limit", "--disable-extensions", "--disable-sync", "--disable-component-update", "--no-pings", "--disable-background-networking", "--allow-file-access-from-files", "--host-resolver-rules=MAP * ~NOTFOUND"];

/** Runs in the page. For frames f0…f1: which clips are seen, how each is cut, coloured and faded, and at which frames the rest of the page changes. */
function survey({ f0, f1, fps }) {
  const root = document.getElementById("root"), W = root.clientWidth, H = root.clientHeight, all = [...root.querySelectorAll("[data-start]")], within = (e) => Number(e.dataset.start) < f1 / fps && Number(e.dataset.start) + Number(e.dataset.duration) > f0 / fps, timed = all.filter(within);
  for (const e of all) if (!within(e)) e.style.display = "none"; // the rest of the film is not looked at again
  window.__show = (f) => {
    const t = f / fps;
    for (const e of timed) { const from = Number(e.dataset.start); e.style.visibility = t >= from - 1e-4 && t < from + Number(e.dataset.duration) - 1e-4 ? "visible" : "hidden"; }
    window.__timelines.main.time(t);
  };
  const no = (why) => ({ no: why }), states = [], box = [W, H, 0, 0], room = Math.min(W, H) * 0.08; let last = null, base = null; // `room`: shadows reach further than the thing itself
  const paints = (e, c) => c.backgroundColor !== "rgba(0, 0, 0, 0)" || c.backgroundImage !== "none" || c.boxShadow !== "none" || parseFloat(c.borderTopWidth) + parseFloat(c.borderLeftWidth) > 0 || ["IMG", "CANVAS", "svg"].includes(e.tagName) || [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
  const videos = timed.filter((e) => e.tagName === "VIDEO"), kids = [...root.children].filter((e) => (!e.dataset.start || within(e)) && !["SCRIPT", "STYLE", "LINK"].includes(e.tagName)), z = new Map(kids.map((e, i) => [e, (Number.parseInt(getComputedStyle(e).zIndex, 10) || 0) * 1e6 + i])), layers = new Map();
  const plain = (c, but = []) => ["opacity", "transform", "filter", "scale", "rotate", "translate"].every((k) => but.includes(k) || c[k] === (k === "opacity" ? "1" : "none")) && c.clipPath === "none" && c.maskImage === "none" && c.mixBlendMode === "normal";
  /** The fixed look of a clip: how large, mirrored or not, and its colours. A text says why it cannot be done here. */
  const looks = (top) => {
    const o = { zoom: 1, flipX: false, flipY: false, light: 1, contrast: 1, colour: 1, tint: [1, 1, 1] }; if (top.tagName === "VIDEO") return o;
    if (!top.classList.contains("adj") || !top.firstElementChild?.classList.contains("adj-in")) return "the clip lies in a window of its own";
    const c = getComputedStyle(top); if (!plain(c, ["scale", "filter"])) return "the clip is turned";
    const s = c.scale === "none" ? [1, 1] : c.scale.split(" ").map(Number), x = s[0], y = s[1] ?? s[0]; o.zoom = Math.abs(x); o.flipX = x < 0; o.flipY = y < 0; if (Math.abs(Math.abs(x) - Math.abs(y)) > 1e-3 || o.zoom < 0.9999) return "the clip does not fill the frame";
    for (const [, name, arg] of (c.filter === "none" ? "" : c.filter).matchAll(/([a-z]+)\(([^)]*)\)/g)) {
      if (name === "brightness") o.light = Number(arg); else if (name === "contrast") o.contrast = Number(arg); else if (name === "saturate") o.colour = Number(arg);
      else if (name === "url") { const f = document.getElementById(arg.replace(/["'#]/g, "")), m = f?.children.length === 1 && f.firstElementChild.tagName === "feColorMatrix" && f.firstElementChild.getAttribute("values").split(/\s+/).map(Number); if (!m) return "the clip is sharpened"; o.tint = [m[0], m[6], m[12]]; }
      else return `the clip has a ${name}`;
    }
    return o;
  };
  for (const e of kids.flatMap((x) => [x, ...x.querySelectorAll("*")])) { const c = getComputedStyle(e); if (c.mixBlendMode !== "normal" || (c.backdropFilter && c.backdropFilter !== "none")) return no("something mixes with the picture below it"); }
  if (videos.some((v) => v.classList.contains("front"))) return no("words behind a person");
  let above = null;
  for (let f = f0; f < f1; f++) {
    window.__show(f);
    const seen = videos.filter((v) => getComputedStyle(v).visibility === "visible").map((v) => { let top = v; while (top.parentElement !== root) top = top.parentElement; return { v, top }; }).sort((a, b) => z.get(a.top) - z.get(b.top));
    if (!seen.length || seen.length > 2) return no(`${seen.length} videos at once`);
    if (!above) above = kids.filter((e) => z.get(e) > z.get(seen.at(-1).top)); // what lies on the footage is drawn; what lies under it is never seen, but for the black or white behind a fade
    for (const [i, { v, top }] of seen.entries()) {
      let L = layers.get(v);
      if (!L) {
        if (f !== f0) return no("a clip comes in later"); const look = looks(top); if (typeof look === "string") return no(look);
        layers.set(v, (L = { ...look, top, src: v.getAttribute("src"), from: Number(v.dataset.mediaStart || 0), rate: Number(v.dataset.playbackRate || 1), start: Number(v.dataset.start), focus: [], opacity: [], grow: [] }));
      }
      if (L.opacity.length !== f - f0) return no("a clip goes and comes back");
      const c = getComputedStyle(v), move = top === v ? null : top.firstElementChild; if (!plain(c, ["opacity"]) || c.objectFit !== "cover" || v.clientWidth !== W || v.clientHeight !== H) return no("the clip moves or is changed");
      let grow = 1; if (move) { const m = getComputedStyle(move); if (!plain(m, ["transform", "scale"])) return no("the clip moves or is changed"); const t = m.transform === "none" ? [1, 0, 0, 1, 0, 0] : (m.transform.match(/^matrix\(([^)]+)\)$/)?.[1].split(",").map(Number) || [0]), k = m.scale === "none" ? 1 : Number(m.scale); if (Math.abs(t[0] - t[3]) > 1e-4 || t[1] || t[2] || Math.abs(t[4]) + Math.abs(t[5]) > 0.01 || !(t[0] * k >= 0.9999)) return no("the clip moves in another way"); grow = t[0] * k; }
      const at = c.objectPosition.match(/^(-?[\d.]+)% (-?[\d.]+)%$/); if (!at) return no("a crop that is not in percent");
      L.focus.push([Number(at[1]), Number(at[2])]); L.opacity.push(Number(c.opacity)); L.grow.push(grow);
      if (!i && Number(c.opacity) < 1) { // behind the lowest clip: one plain colour, or it is not for us
        const back = kids.filter((e) => z.get(e) < z.get(top) && e.classList.contains("back") && getComputedStyle(e).visibility === "visible"), b = back.length === 1 && getComputedStyle(back[0]); if (!b || b.opacity !== "1" || b.backgroundImage !== "none") return no("the clip fades over something else");
        base ??= b.backgroundColor; if (base !== b.backgroundColor) return no("two colours behind the clip");
      }
    }
    const now = above.map((e) => e.outerHTML).join(""); if (now === last) continue;
    states.push(f); last = now;
    for (const e of above.flatMap((x) => [x, ...x.querySelectorAll("*")])) {
      const c = getComputedStyle(e); if (c.visibility !== "visible" || c.display === "none" || !paints(e, c)) continue;
      const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
      box[0] = Math.min(box[0], b.left - room); box[1] = Math.min(box[1], b.top - room); box[2] = Math.max(box[2], b.right + room); box[3] = Math.max(box[3], b.bottom + room);
    }
  }
  for (const e of kids) if (!above.includes(e)) e.style.display = "none";
  for (const e of [document.documentElement, document.body, root]) e.style.background = "transparent";
  // the part of the frame that anything is ever drawn on, on even pixels; null when nothing is
  const x0 = Math.max(0, Math.floor(box[0] / 2) * 2), y0 = Math.max(0, Math.floor(box[1] / 2) * 2), x1 = Math.min(W, Math.ceil(box[2] / 2) * 2), y1 = Math.min(H, Math.ceil(box[3] / 2) * 2);
  return { area: x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null, states, base, layers: [...layers.values()].map(({ top, ...L }) => L) };
}

async function browserPage(size, scale, signal) {
  const puppeteer = createRequire(createRequire(path.join(PKG_ROOT, "package.json")).resolve("hyperframes/package.json"))("puppeteer-core");
  const exe = (hyperframesCli(["browser", "path"], { allowFail: true, timeout: 30000 }).stdout || "").trim().split(/\r?\n/).pop();
  if (!exe || !fs.existsSync(exe)) throw new Error("no browser");
  return (puppeteer.launch || puppeteer.default.launch).call(puppeteer.launch ? puppeteer : puppeteer.default, { executablePath: exe, headless: true, signal, args: [...FLAGS, ...(process.platform === "linux" ? ["--no-sandbox"] : [])], defaultViewport: { ...size, deviceScaleFactor: scale } });
}

const runFfmpeg = (args, cwd, signal, onFrame) => new Promise((ok, no) => {
  const p = spawn("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-v", "error", "-progress", "pipe:1", ...args], { cwd, signal, killSignal: "SIGKILL" }); let err = "";
  p.stdout.on("data", (d) => { const m = String(d).match(/frame=(\d+)/g); if (m) onFrame(Number(m.at(-1).slice(6))); });
  p.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
  p.on("error", no); p.on("close", (c) => (c === 0 ? ok() : no(new Error(err || `ffmpeg stopped with ${c}`))));
});

/** The footage as FFmpeg reads it: [colour matrix], or null when the normal renderer has to look after it (HDR, odd pixels, see-through video). */
export function plainFootage(file) {
  const v = probe(file).streams.find((x) => x.codec_type === "video"); if (!v) return null;
  if (/2084|b67|2020/.test(`${v.color_transfer} ${v.color_space} ${v.color_primaries}`) || !/^yuvj?4[24][024]p$/.test(v.pix_fmt || "") || !["1:1", "0:1", undefined].includes(v.sample_aspect_ratio)) return null;
  const turned = Math.abs(v.side_data_list?.find((x) => x.rotation !== undefined)?.rotation || 0) % 180 === 90;
  const known = { bt709: "bt709", smpte170m: "bt601", bt470bg: "bt601" }[v.color_space]; if (v.color_space && v.color_space !== "unknown" && !known) return null;
  return { matrix: known || (v.height >= 720 ? "bt709" : "bt601"), full: v.color_range === "pc" || v.pix_fmt.startsWith("yuvj"), w: turned ? v.height : v.width, h: turned ? v.width : v.height };
}

/**
 * What to cut out of footage of `look.w` × `look.h` so that it covers `size` the way the page shows it. `focus`: [x %, y %] per frame,
 * `zoom`: how much closer than just covering, about the middle of the frame.
 * First the part of the footage that is seen at all (so that nothing is enlarged for the bin), then the exact frame within it.
 */
export function cropPlan(look, size, focus, zoom = 1) {
  const cover = Math.max(size.width / look.w, size.height / look.h), k = cover * zoom, even = (x) => Math.max(0, Math.floor(x / 2) * 2), pc = (x) => Math.min(100, Math.max(0, x)) / 100, inner = (s) => (s / cover) * (1 - 1 / zoom) / 2;
  const left = focus.map((f) => (look.w - size.width / cover) * pc(f[0]) + inner(size.width)), top = (look.h - size.height / cover) * pc(focus[0][1]) + inner(size.height), lo = Math.min(...left), hi = Math.max(...left);
  const x0 = even(lo - 2), y0 = even(top - 2), w = Math.min(look.w - x0, 2 * Math.ceil((hi - x0 + size.width / k + 2) / 2)), h = Math.min(look.h - y0, 2 * Math.ceil((top - y0 + size.height / k + 2) / 2));
  const to = [Math.max(size.width, Math.round((w * k) / 2) * 2), Math.max(size.height, Math.round((h * k) / 2) * 2)], x = left.map((l) => Math.max(0, Math.min(to[0] - size.width, Math.round((l - x0) * k))));
  return { part: [w, h, x0, y0], to, x, y: Math.max(0, Math.min(to[1] - size.height, Math.round((top - y0) * k))), moves: x.some((v) => v !== x[0]) };
}
/** The page's colour changes as FFmpeg filters: the same sums, in the same order, each kept within black and white. "" when there are none. */
export function colours({ light = 1, contrast = 1, colour = 1, tint = [1, 1, 1] }) {
  const f = [], curve = (t) => `clip((clip(clip(val*${t}\\,0\\,255)*${light}\\,0\\,255)-127.5)*${contrast}+127.5\\,0\\,255)`;
  if (light !== 1 || contrast !== 1 || tint.some((t) => t !== 1)) f.push(`lutrgb=r=${curve(tint[0])}:g=${curve(tint[1])}:b=${curve(tint[2])}`);
  if (colour !== 1) { const s = colour, m = (own, w) => (own ? w + (1 - w) * s : w - w * s).toFixed(5), W = [0.213, 0.715, 0.072]; f.push(`colorchannelmixer=${["r", "g", "b"].flatMap((o, i) => ["r", "g", "b"].map((c, j) => `${o}${c}=${m(i === j, W[j])}`)).join(":")}`); }
  return f.length ? `scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,format=gbrp,${f.join(",")},scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int` : "";
}
/** The steps of a moving crop as FFmpeg reads them: one line per frame at which it changes. */
export const cropMoves = (x, fps, name = "go") => x.flatMap((v, i) => (i && v === x[i - 1] ? [] : [`${Math.max(0, (i - 0.5) / fps).toFixed(5)} crop@${name} x ${v};`])).join("\n");

/**
 * Pieces of one composition, made the short way where that is possible.
 * @returns {{piece: (k: {scene: string, f0: number, f1: number}, out: string, onFrame?: (n: number) => void) => Promise<{ok: boolean, why?: string, pictures?: number}>, close: () => Promise<void>}}
 */
export function fastLane({ dir: folder, quality, fps, maxrate, signal }) {
  const dir = path.resolve(folder);
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8"), [, w, h] = html.match(/data-width="(\d+)" data-height="(\d+)"/) || [], size = { width: Number(w), height: Number(h) };
  const density = quality === "uhd" ? 2 : 1, full = { width: size.width * density, height: size.height * density }; // 4K: the page is drawn with twice the pixels each way
  let browser = null, broken = ENCODE[quality] && html.includes(" data-scene-local") ? null : "not a film";
  return {
    async piece(k, out, onFrame = () => {}) {
      if (broken) return { ok: false, why: broken };
      if (!html.includes(`<video id="v-${k.scene}"`)) return { ok: false, why: "not a clip" };
      if (new RegExp(`<section id="${k.scene}"[^>]*"leads|<section id="${k.scene}"[^>]*&quot;leads`).test(html)) return { ok: false, why: "lines follow the parts in the picture" };
      const tmp = fs.mkdtempSync(path.join(path.dirname(out), ".lane-")), frames = k.f1 - k.f0, no = (why) => ({ ok: false, why }), num = (x) => String(+x.toFixed(6)); let page;
      try {
        browser ??= await browserPage(size, density, signal);
        page = await browser.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e?.message || e)));
        await page.evaluateOnNewDocument(() => { window.__timelines = {}; });
        const cdp = await page.createCDPSession(); await cdp.send("Network.enable"); await cdp.send("Network.setBlockedURLs", { urls: ["*.mp4", "*.mov", "*.webm", "*.wav", "*.mp3", "*.m4a"] }); // the page only says where the footage goes; FFmpeg reads it
        await page.goto(pathToFileURL(path.join(dir, "index.html")).href, { waitUntil: "load", timeout: 30000 });
        // every letter has to be there before the first picture
        const letters = await page.evaluate(async () => { await document.fonts.ready; const all = [...document.fonts]; await Promise.all(all.map((f) => f.load().catch(() => {}))); return all.every((f) => f.status === "loaded"); });
        if (!letters || errors.length) return no(errors[0] || "a typeface did not load");
        const s = await page.evaluate(survey, { f0: k.f0, f1: k.f1, fps });
        if (s.no) return no(s.no);
        if (s.area && s.states.length > 8 && s.states.length > frames * MOST_PICTURES) return no("nearly every frame is drawn anew");
        for (const L of s.layers) {
          if (L.focus.some((x) => x[1] !== L.focus[0][1])) return no("the crop moves up or down");
          L.file = path.join(dir, L.src); L.look = !/^[a-z]+:/i.test(L.src) && plainFootage(L.file); if (!L.look) return no("footage of a special kind");
        }
        await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
        const list = ["ffconcat version 1.0"];
        for (const [i, f] of (s.area ? s.states : []).entries()) {
          if (signal?.aborted) throw signal.reason;
          await page.evaluate((x) => window.__show(x), f);
          fs.writeFileSync(path.join(tmp, `${i}.png`), Buffer.from((await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, captureBeyondViewport: false, clip: { ...s.area, scale: 1 } })).data, "base64"));
          list.push(`file ${i}.png`, `option framerate ${fps}`, `duration ${(((s.states[i + 1] ?? k.f1) - f) / fps).toFixed(6)}`);
          onFrame((0.4 * frames * (i + 1)) / s.states.length);
        }
        fs.writeFileSync(path.join(tmp, "over.txt"), list.join("\n") + "\n");
        const inputs = [], graph = [], input = (...a) => { inputs.push(...a); return inputs.filter((x) => x === "-i").length - 1; }, W = full.width, H = full.height;
        // how see-through something is in each frame, as a film of one grey value per frame
        const levels = (name, list) => { fs.writeFileSync(path.join(tmp, `${name}.raw`), Buffer.from(list.flatMap((x) => { const v = Math.round(255 * x); return [v, v, v, v]; }))); return input("-f", "rawvideo", "-pix_fmt", "gray", "-video_size", "2x2", "-framerate", String(fps), "-i", `${name}.raw`); };
        const only = (list) => { const on = list.map((x, i) => (x > 0 ? i : -1)).filter((i) => i >= 0), runs = []; for (const i of on) { if (runs.at(-1)?.[1] === i - 1) runs.at(-1)[1] = i; else runs.push([i, i]); } return runs.map(([a, b]) => `between(t\\,${((a - 0.5) / fps).toFixed(5)}\\,${((b + 0.5) / fps).toFixed(5)})`).join("+"); };
        let under = null;
        for (const [i, L] of s.layers.entries()) {
          // the footage: the moment this piece starts, at the film's speed and frame rate, cut to the frame
          const seek = L.from + (k.f0 / fps - L.start) * L.rate, early = Math.min(seek, 0.5), crop = cropPlan(L.look, full, L.focus, L.zoom), grows = L.grow.some((g) => Math.abs(g - 1) > 1e-6), colour = colours(L), n = input("-ss", (seek - early).toFixed(6), "-i", L.file);
          if (crop.moves) fs.writeFileSync(path.join(tmp, `moves${i}.txt`), cropMoves(crop.x, fps, `go${i}`) + "\n");
          let chain = `[${n}:v]setpts=(PTS-${num(early)}/TB)/${L.rate},settb=intb/2,setpts=PTS-lte(TB\\,0.001),fps=${fps}:start_time=0:round=up,tpad=stop_mode=clone:stop_duration=2,`
            + `crop=${crop.part.join(":")},scale=${crop.to.join(":")}:flags=bicubic+accurate_rnd:in_color_matrix=${L.look.matrix}:in_range=${L.look.full ? "pc" : "tv"}:out_color_matrix=bt709:out_range=tv,`
            + `${crop.moves || grows ? "format=yuv444p," : ""}${crop.moves ? `sendcmd=f=moves${i}.txt,` : ""}crop@go${i}=${W}:${H}:${crop.x[0]}:${crop.y},setsar=1`;
          if (grows) { // a steady zoom about the middle: `g` is how large the picture is in frame `on`
            const g = L.grow, step = (g.at(-1) - g[0]) / Math.max(1, frames - 1); if (g.some((x, j) => Math.abs(x - g[0] - step * j) > 2e-4)) return no("a zoom that is not steady");
            const near = `(1-1/(${g[0].toFixed(7)}+${step.toFixed(9)}*(on-1)))/2`; chain += `,perspective=x0=W*${near}:y0=H*${near}:x1=W-W*${near}:y1=H*${near}:x2=W*${near}:y2=H-H*${near}:x3=W-W*${near}:y3=H-H*${near}:interpolation=cubic:sense=source:eval=frame`;
          }
          chain += `${L.flipX ? ",hflip" : ""}${L.flipY ? ",vflip" : ""}${colour ? `,${colour}` : ""},format=yuv420p`;
          graph.push(`${chain}[clip${i}]`);
          if (!i) {
            under = "clip0"; const veil = L.opacity.map((x) => 1 - x);
            if (veil.some((x) => x > 0)) { const c = s.base.match(/\d+/g).slice(0, 3).map((x) => Number(x).toString(16).padStart(2, "0")).join(""), l = levels("veil", veil); graph.push(`color=c=0x${c}:s=${W}x${H}:r=${fps},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[ink]`, `[${l}:v]scale=${W}:${H}:flags=neighbor,format=gray[thin]`, `[ink][thin]alphamerge[veil]`, `[clip0][veil]overlay=eof_action=pass:enable='${only(veil)}'[faded]`); under = "faded"; }
          } else { const o = [...L.opacity, ...Array(frames - L.opacity.length).fill(0)], l = levels(`old${i}`, o); graph.push(`[${l}:v]scale=${W}:${H}:flags=neighbor,format=gray[a${i}]`, `[clip${i}][a${i}]alphamerge=shortest=1[gone${i}]`, `[${under}][gone${i}]overlay=eof_action=pass:enable='${only(o)}'[mix${i}]`); under = `mix${i}`; }
        }
        if (s.area) { const n = input("-f", "concat", "-safe", "0", "-i", "over.txt"); graph.push(`[${n}:v]scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd,format=yuva420p[over]`, `[${under}][over]overlay=${s.area.x * density}:${s.area.y * density}:eof_action=repeat[all]`); under = "all"; }
        graph.push(`[${under}]format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[v]`);
        const rate = String(maxrate || "").match(/^(\d+)M$/), cap = rate ? ["-maxrate", `${rate[1]}000000`, "-bufsize", `${rate[1] * 2}000000`] : [];
        await runFfmpeg([...inputs, "-filter_complex", graph.join(";"), "-map", "[v]", "-frames:v", String(frames), "-r", String(fps), ...cap, "-colorspace:v", "bt709", "-color_primaries:v", "bt709", "-color_trc:v", "bt709", "-color_range", "tv", "-chroma_sample_location", "center", "-c:v", "libx264", ...ENCODE[quality], "-pix_fmt", "yuv420p", "-an", path.resolve(out)], tmp, signal, (n) => onFrame(frames * 0.4 + 0.6 * n));
        const made = probe(out).streams[0]; if (Number(made.nb_frames) !== frames || made.width !== W || made.height !== H) return no(`made ${made.nb_frames} of ${frames} frames`);
        return { ok: true, pictures: s.area ? s.states.length : 0 };
      } catch (e) {
        if (signal?.aborted) throw Object.assign(new Error("render cancelled"), { cancelled: true });
        if (!browser) broken = e.message; // it will not start for the next piece either
        return no(String(e.message).slice(0, 1200));
      } finally { await page?.close().catch(() => {}); fs.rmSync(tmp, { recursive: true, force: true }); }
    },
    async close() { if (browser) { await browser.close().catch(() => browser.process()?.kill()); browser = null; } },
  };
}
