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
const MOST_PICTURES = 0.7; // when more of the frames than this differ, drawing them here saves too little
const FLAGS = ["--disable-dev-shm-usage", "--font-render-hinting=none", "--disable-lcd-text", "--force-color-profile=srgb", "--hide-scrollbars", "--disable-gpu", "--disable-gpu-vsync", "--disable-frame-rate-limit", "--disable-extensions", "--disable-sync", "--disable-component-update", "--no-pings", "--disable-background-networking", "--allow-file-access-from-files", "--host-resolver-rules=MAP * ~NOTFOUND"];

/** Runs in the page. For frames f0…f1: which clip is seen, where its crop is, and at which frames the rest of the page changes. */
function survey({ f0, f1, fps }) {
  const root = document.getElementById("root"), W = root.clientWidth, H = root.clientHeight, timed = [...root.querySelectorAll("[data-start]")];
  window.__show = (f) => {
    const t = f / fps;
    for (const e of timed) { const from = Number(e.dataset.start); e.style.visibility = t >= from - 1e-4 && t < from + Number(e.dataset.duration) - 1e-4 ? "visible" : "hidden"; }
    window.__timelines.main.time(t);
  };
  const no = (why) => ({ no: why }), states = [], focus = [], box = [W, H, 0, 0], room = Math.min(W, H) * 0.08; let clip = null, last = null; // `room`: shadows reach further than the thing itself
  const paints = (e, c) => c.backgroundColor !== "rgba(0, 0, 0, 0)" || c.backgroundImage !== "none" || c.boxShadow !== "none" || parseFloat(c.borderTopWidth) + parseFloat(c.borderLeftWidth) > 0 || ["IMG", "CANVAS", "svg"].includes(e.tagName) || [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
  for (const e of root.querySelectorAll("*")) { const c = getComputedStyle(e); if (c.mixBlendMode !== "normal" || (c.backdropFilter && c.backdropFilter !== "none")) return no("something mixes with the picture below it"); }
  for (let f = f0; f < f1; f++) {
    window.__show(f);
    const seen = [...root.querySelectorAll("video")].filter((v) => getComputedStyle(v).visibility === "visible");
    if (seen.length !== 1) return no(`${seen.length} videos at once`);
    const v = seen[0]; clip ??= v;
    if (v !== clip) return no("the clip changes");
    if (f === f0) {
      if (v.parentElement !== root) return no("the clip lies in a window of its own");
      // what lies below a clip that fills the frame is never seen
      const z = (e) => Number.parseInt(getComputedStyle(e).zIndex, 10) || 0;
      for (const e of root.children) if (e !== v && !["SCRIPT", "STYLE", "LINK"].includes(e.tagName) && (z(e) < z(v) || (z(e) === z(v) && v.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING))) e.style.display = "none";
    }
    const c = getComputedStyle(v), r = v.getBoundingClientRect();
    if (Math.abs(r.left) > 0.5 || Math.abs(r.top) > 0.5 || Math.abs(r.width - W) > 0.5 || Math.abs(r.height - H) > 0.5) return no("the clip does not fill the frame");
    if (c.opacity !== "1" || c.transform !== "none" || c.filter !== "none" || c.clipPath !== "none" || c.maskImage !== "none" || c.objectFit !== "cover") return no("the clip fades, moves or is changed");
    const at = c.objectPosition.match(/^(-?[\d.]+)% (-?[\d.]+)%$/); if (!at) return no("a crop that is not in percent");
    focus.push([Number(at[1]), Number(at[2])]);
    v.style.display = "none"; const now = root.innerHTML; v.style.display = "";
    // the clip's own line changes with every step of its crop, and is not part of what is drawn
    const rest = now.replace(/<video\b[^>]*>/g, ""); if (rest !== last) {
      states.push(f); last = rest;
      for (const e of root.querySelectorAll("*")) {
        if (e === v || ["SCRIPT", "STYLE"].includes(e.tagName)) continue; const c = getComputedStyle(e); if (c.visibility !== "visible" || c.display === "none" || !paints(e, c)) continue;
        const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
        box[0] = Math.min(box[0], b.left - room); box[1] = Math.min(box[1], b.top - room); box[2] = Math.max(box[2], b.right + room); box[3] = Math.max(box[3], b.bottom + room);
      }
    }
  }
  clip.style.display = "none"; for (const e of [document.documentElement, document.body, root]) e.style.background = "transparent";
  // the part of the frame that anything is ever drawn on, on even pixels; null when nothing is
  const x0 = Math.max(0, Math.floor(box[0] / 2) * 2), y0 = Math.max(0, Math.floor(box[1] / 2) * 2), x1 = Math.min(W, Math.ceil(box[2] / 2) * 2), y1 = Math.min(H, Math.ceil(box[3] / 2) * 2);
  return { area: x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null, states, focus, src: clip.getAttribute("src"), W, H, from: Number(clip.dataset.mediaStart || 0), rate: Number(clip.dataset.playbackRate || 1), start: Number(clip.dataset.start) };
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
 * What to cut out of footage of `look.w` × `look.h` so that it covers `size` the way the page shows it. `focus`: [x %, y %] per frame.
 * First the part of the footage that is seen at all (so that nothing is enlarged for the bin), then the exact frame within it.
 */
export function cropPlan(look, size, focus) {
  const k = Math.max(size.width / look.w, size.height / look.h), even = (x) => Math.max(0, Math.floor(x / 2) * 2), pc = (x) => Math.min(100, Math.max(0, x)) / 100;
  const left = focus.map((f) => (look.w - size.width / k) * pc(f[0])), top = (look.h - size.height / k) * pc(focus[0][1]), lo = Math.min(...left), hi = Math.max(...left);
  const x0 = even(lo - 2), y0 = even(top - 2), w = Math.min(look.w - x0, 2 * Math.ceil((hi - x0 + size.width / k + 2) / 2)), h = Math.min(look.h - y0, 2 * Math.ceil((top - y0 + size.height / k + 2) / 2));
  const to = [Math.max(size.width, Math.round((w * k) / 2) * 2), Math.max(size.height, Math.round((h * k) / 2) * 2)], x = left.map((l) => Math.min(to[0] - size.width, Math.round((l - x0) * k)));
  return { part: [w, h, x0, y0], to, x, y: Math.min(to[1] - size.height, Math.round((top - y0) * k)), moves: x.some((v) => v !== x[0]) };
}
/** The steps of a moving crop as FFmpeg reads them: one line per frame at which it changes. */
export const cropMoves = (x, fps) => x.flatMap((v, i) => (i && v === x[i - 1] ? [] : [`${Math.max(0, (i - 0.5) / fps).toFixed(5)} crop@go x ${v};`])).join("\n");

/**
 * Pieces of one composition, made the short way where that is possible.
 * @returns {{piece: (k: {scene: string, f0: number, f1: number}, out: string, onFrame?: (n: number) => void) => Promise<{ok: boolean, why?: string, pictures?: number}>, close: () => Promise<void>}}
 */
export function fastLane({ dir, quality, fps, maxrate, signal }) {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8"), [, w, h] = html.match(/data-width="(\d+)" data-height="(\d+)"/) || [], size = { width: Number(w), height: Number(h) };
  let browser = null, broken = ENCODE[quality] && html.includes(" data-scene-local") ? null : "not a film, or a size of its own";
  return {
    async piece(k, out, onFrame = () => {}) {
      if (broken) return { ok: false, why: broken };
      if (!html.includes(`<video id="v-${k.scene}"`)) return { ok: false, why: "not a clip" };
      const tmp = fs.mkdtempSync(path.join(path.dirname(out), ".lane-")), frames = k.f1 - k.f0; let page;
      try {
        browser ??= await browserPage(size, 1, signal);
        page = await browser.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e?.message || e)));
        await page.evaluateOnNewDocument(() => { window.__timelines = {}; });
        await page.goto(pathToFileURL(path.join(dir, "index.html")).href, { waitUntil: "load", timeout: 30000 });
        // every letter has to be there before the first picture
        const letters = await page.evaluate(async () => { await document.fonts.ready; const all = [...document.fonts]; await Promise.all(all.map((f) => f.load().catch(() => {}))); return all.every((f) => f.status === "loaded"); });
        if (!letters || errors.length) return { ok: false, why: errors[0] || "a typeface did not load" };
        const s = await page.evaluate(survey, { f0: k.f0, f1: k.f1, fps });
        if (s.no) return { ok: false, why: s.no };
        if (s.area && s.states.length > 8 && s.states.length > frames * MOST_PICTURES) return { ok: false, why: "nearly every frame is drawn anew" };
        if (s.focus.some((x) => x[1] !== s.focus[0][1])) return { ok: false, why: "the crop moves up or down" };
        const file = path.join(dir, s.src), look = !/^[a-z]+:/i.test(s.src) && plainFootage(file); if (!look) return { ok: false, why: "footage of a special kind" };
        const cdp = await page.createCDPSession(); await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
        const list = ["ffconcat version 1.0"];
        for (const [i, f] of (s.area ? s.states : []).entries()) {
          if (signal?.aborted) throw signal.reason;
          await page.evaluate((x) => window.__show(x), f);
          fs.writeFileSync(path.join(tmp, `${i}.png`), Buffer.from((await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, captureBeyondViewport: false, clip: { ...s.area, scale: 1 } })).data, "base64"));
          list.push(`file ${i}.png`, `option framerate ${fps}`, `duration ${(((s.states[i + 1] ?? k.f1) - f) / fps).toFixed(6)}`);
          onFrame((0.4 * frames * (i + 1)) / s.states.length);
        }
        fs.writeFileSync(path.join(tmp, "over.txt"), list.join("\n") + "\n");
        // the footage: the moment this piece starts, at the film's speed and frame rate, cut to the frame
        const seek = s.from + (k.f0 / fps - s.start) * s.rate, early = Math.min(seek, 0.5), crop = cropPlan(look, size, s.focus), num = (x) => String(+x.toFixed(6));
        if (crop.moves) fs.writeFileSync(path.join(tmp, "moves.txt"), cropMoves(crop.x, fps) + "\n");
        const graph = `[0:v]setpts=(PTS-${num(early)}/TB)/${s.rate},settb=intb/2,setpts=PTS-lte(TB\\,0.001),fps=${fps}:start_time=0:round=up,tpad=stop_mode=clone:stop_duration=2,`
          + `crop=${crop.part.join(":")},scale=${crop.to.join(":")}:flags=bicubic+accurate_rnd:in_color_matrix=${look.matrix}:in_range=${look.full ? "pc" : "tv"}:out_color_matrix=bt709:out_range=tv,`
          + `${crop.moves ? "format=yuv444p,sendcmd=f=moves.txt," : ""}crop@go=${size.width}:${size.height}:${crop.x[0]}:${crop.y},setsar=1,format=yuv420p`
          + `${s.area ? `[clip];[1:v]scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd,format=yuva420p[over];[clip][over]overlay=${s.area.x}:${s.area.y}:eof_action=repeat` : ""},setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[v]`;
        const rate = String(maxrate || "").match(/^(\d+)M$/), cap = rate ? ["-maxrate", `${rate[1]}000000`, "-bufsize", `${rate[1] * 2}000000`] : [];
        await runFfmpeg(["-ss", (seek - early).toFixed(6), "-i", file, ...(s.area ? ["-f", "concat", "-safe", "0", "-i", "over.txt"] : []), "-filter_complex", graph, "-map", "[v]", "-frames:v", String(frames), "-r", String(fps), ...cap, "-colorspace:v", "bt709", "-color_primaries:v", "bt709", "-color_trc:v", "bt709", "-color_range", "tv", "-chroma_sample_location", "center", "-c:v", "libx264", ...ENCODE[quality], "-pix_fmt", "yuv420p", "-an", path.resolve(out)], tmp, signal, (n) => onFrame(frames * 0.4 + 0.6 * n));
        const made = probe(out).streams[0]; if (Number(made.nb_frames) !== frames || made.width !== size.width || made.height !== size.height) return { ok: false, why: `made ${made.nb_frames} of ${frames} frames` };
        return { ok: true, pictures: s.area ? s.states.length : 0 };
      } catch (e) {
        if (signal?.aborted) throw Object.assign(new Error("render cancelled"), { cancelled: true });
        if (!browser) broken = e.message; // it will not start for the next piece either
        return { ok: false, why: String(e.message).slice(0, 200) };
      } finally { await page?.close().catch(() => {}); fs.rmSync(tmp, { recursive: true, force: true }); }
    },
    async close() { if (browser) { await browser.close().catch(() => browser.process()?.kill()); browser = null; } },
  };
}
