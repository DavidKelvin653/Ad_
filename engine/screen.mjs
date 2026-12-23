// Screen media → ready-to-render briefs. The core of "drop in a screen recording or screenshots,
// get finished motion graphics": converts the media (GIF/WebM/MOV → constant-fps MP4), analyses it,
// plans the edit (idle time fast-forwarded to fit the slot), directs the smart-zoom camera, extracts
// poster/end frames, derives a brand palette from the pixels, and writes one brief per aspect ratio.
import fs from "node:fs";
import path from "node:path";
import { ROOT, MEDIA_TYPES } from "../scripts/lib/brief.mjs";
import { ffmpeg, probe } from "../adapters/media/ffmpeg.mjs";
import { analyzeVideo, analyzeImage, planEdit, directCamera, brandPalette, srcToOut } from "../adapters/media/analyze.mjs";
import { demoRoom } from "../templates/screencast/build.mjs";

const VIDEO_IN = [".mp4", ".webm", ".mov", ".mkv", ".gif", ".m4v"];
const IMAGE_IN = [".png", ".jpg", ".jpeg", ".webp"];
const rel = (abs) => path.relative(ROOT, abs).split(path.sep).join("/");

/** Media inside assets/ only (same rule as briefs); a folder expands to its videos/images in name order. */
export function collectScreenMedia(input) {
  if (Array.isArray(input) || String(input).includes(",")) {
    const parts = (Array.isArray(input) ? input : String(input).split(",")).map((x) => collectScreenMedia(x.trim()));
    return { videos: parts.flatMap((p) => p.videos), images: parts.flatMap((p) => p.images) };
  }
  const abs = path.resolve(ROOT, input);
  if (!abs.startsWith(path.join(ROOT, "assets") + path.sep)) throw new Error(`screen media must live under assets/ (got ${input}); copy your files into assets/user/ first`);
  if (!fs.existsSync(abs)) throw new Error(`not found: ${input}`);
  const files = fs.statSync(abs).isDirectory()
    ? fs.readdirSync(abs).filter((f) => !f.startsWith(".")).sort().map((f) => path.join(abs, f))
    : [abs];
  const videos = files.filter((f) => VIDEO_IN.includes(path.extname(f).toLowerCase()));
  const images = files.filter((f) => IMAGE_IN.includes(path.extname(f).toLowerCase()));
  if (!videos.length && !images.length) throw new Error(`no screen recordings (${VIDEO_IN.join(" ")}) or screenshots (${IMAGE_IN.join(" ")}) in ${input}`);
  return { videos, images };
}

function derivedDir(file) {
  const d = path.join(path.dirname(file), ".derived");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Constant-30-fps H.264 MP4 (what HyperFrames seeks frame-accurately). Cached next to the source. */
export function normaliseVideo(file) {
  const out = path.join(derivedDir(file), path.basename(file, path.extname(file)) + ".norm.mp4");
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(file).mtimeMs) return out;
  const st = probe(file).streams.find((s) => s.width);
  // even dimensions, capped at 2560 wide; GIF palettes expanded properly
  const scale = st.width > 2560 ? "scale=2560:-2" : "scale=trunc(iw/2)*2:trunc(ih/2)*2";
  ffmpeg(["-i", file, "-vf", `fps=30,${scale},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-movflags", "+faststart", "-an", out]);
  return out;
}

function frameAt(video, t, name) {
  const out = path.join(derivedDir(video), `${path.basename(video, ".mp4")}.${name}.png`);
  ffmpeg(["-ss", Math.max(0, t).toFixed(3), "-i", video, "-frames:v", "1", out]);
  return out;
}

/**
 * Build briefs from screen media.
 * @param {object} o
 * @param {string} o.input            file or folder under assets/
 * @param {string} o.name             product / brand name
 * @param {string} o.id               project id prefix
 * @param {string[]} [o.aspects]      e.g. ["16:9","9:16","1:1","4:5"]
 * @param {number} [o.duration]       seconds per ad (default 20)
 * @param {string[]} [o.headline]     hook lines
 * @param {{at:number,text:string}[]} [o.callouts]  step labels (each becomes a verified claim the user asserts)
 * @returns {{briefs: object[], analysis: object}}
 */
export function screenBriefs(o) {
  const media = collectScreenMedia(o.input);
  const aspects = o.aspects?.length ? o.aspects : ["16:9", "9:16"];
  const durations = o.durations?.length ? o.durations.map(Number) : [o.duration || 20];
  // hook variants for creative testing: [{lines, accent}] (one = no variant suffix)
  const hooks = o.hooks?.length ? o.hooks : [{ lines: o.headline || [`See ${o.name}`, "in action."], accent: o.hookAccent || [] }];
  const id = o.id || o.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "screen";
  const rights = o.rights || "Screen recording/screenshots supplied by the user";
  const assets = [];
  let palettes = [], analysis = {}, srcSize = null;
  const demos = {}; // per duration: the edit (and camera) is planned for the slot length

  if (media.videos.length) {
    const src = media.videos[0];
    const norm = normaliseVideo(src);
    const a = analyzeVideo(norm);
    srcSize = { w: a.w, h: a.h };
    let poster, endFrame;
    for (const dur of durations) {
      const edl = planEdit(a, { target: demoRoom(dur) });
      demos[dur] = { kind: "video", screen: "screen", w: a.w, h: a.h, edl, camera: directCamera(a, edl) };
      poster ??= frameAt(norm, edl[0]?.src0 ?? 0, "poster");
      endFrame ??= frameAt(norm, (edl.at(-1)?.src1 ?? a.duration) - 0.05, "end");
    }
    palettes.push(analyzeImage(poster).palette, analyzeImage(endFrame).palette);
    assets.push({ type: "video", role: "screen", path: rel(norm), rights }, { type: "image", role: "poster", path: rel(poster), rights }, { type: "image", role: "endFrame", path: rel(endFrame), rights });
    const d0 = demos[durations[0]];
    analysis = { source: rel(src), duration: a.duration, idle: a.idle, cuts: a.cuts, editedDuration: d0.edl.at(-1)?.out1, segments: d0.edl.length, cameraMoves: d0.camera.length - 1 };
  } else {
    const slides = media.images.slice(0, 6).map((f, i) => {
      const an = analyzeImage(f);
      palettes.push(an.palette);
      srcSize ??= { w: an.w, h: an.h };
      const role = `shot${i + 1}`;
      assets.push({ type: "image", role, path: rel(f), rights });
      // push toward the biggest busy regions, but never tighter than ~30% of the frame
      const focus = an.busy.slice(0, 2).map(([x, y, w, h]) => {
        const W = Math.max(w, 0.3), H = Math.max(h, 0.3);
        return [Math.max(0, Math.min(1 - W, x + w / 2 - W / 2)), Math.max(0, Math.min(1 - H, y + h / 2 - H / 2)), W, H].map((v) => +v.toFixed(4));
      });
      return { screen: role, dur: 1, focus };
    });
    for (const dur of durations) demos[dur] = { kind: "images", slides };
    analysis = { source: String(o.input), screenshots: slides.length };
  }

  const colors = o.colors || brandPalette(palettes);
  // redaction boxes: pixels of the source (x,y,w,h) or 0-1 fractions
  const redact = (o.redact || []).map((b) => (b.some((v) => v > 1) ? [b[0] / srcSize.w, b[1] / srcSize.h, b[2] / srcSize.w, b[3] / srcSize.h] : b).map((v) => +Math.max(0, Math.min(1, v)).toFixed(4)));
  // callouts are given in the ORIGINAL recording's time (what the user sees when scrubbing their file),
  // or as a screenshot number for slides; both are mapped onto the edited demo here
  const calloutsFor = (demo, duration) => (o.callouts || []).map((k) => {
    let at = Number(k.at);
    if (demo.kind === "video") {
      const segs = demo.edl;
      at = srcToOut(segs, at) ?? (segs.find((g) => g.src0 >= at)?.out0 ?? segs.at(-1).out1 - 1);
    } else {
      const n = demo.slides.length, room = demoRoom(duration);
      at = (Math.max(1, Math.min(n, Math.round(at))) - 1) * (room / n) + 0.4;
    }
    return { at: +at.toFixed(3), text: String(k.text) };
  }).sort((p, q) => p.at - q.at);

  // spoken form of a URL/brand for TTS: "ledgerly.app" -> "ledgerly dot app"
  const spoken = (t) => String(t).replace(/([a-z0-9])\.([a-z]{2,})/gi, "$1 dot $2").replace(/\bio\b/gi, "I O");
  // auto voice-over: the hook, each step label at its moment, then the end-card line and CTA (all the user's words)
  const narrationFor = (hk, callouts) => {
    if (!o.narrate) return o.voice || { mode: "none" };
    const cta = `${o.cta || "Try it free"}${o.url ? ` at ${o.url}` : ""}.`; // the end-card line is on screen; the voice says the CTA
    const line = (scene, caption, offset) => ({ scene, caption, text: spoken(caption), ...(offset != null ? { offset: +offset.toFixed(2) } : {}) });
    return {
      mode: "kokoro", language: "en", voiceId: o.narrate.voiceId || "af_heart", speed: o.narrate.speed || 1, captions: o.narrate.captions !== false, timing: "fixed",
      script: [line("intro", hk.lines.join(" "), 0.25), ...callouts.map((k) => line("demo", k.text.replace(/[.!?]?$/, "."), Math.max(0.15, k.at + 0.1))), line("cta", cta, 0.3)],
    };
  };
  // click ripples: the centre of each small, local action the camera zooms to (where a click or keypress landed)
  const ripplesFor = (demo) => demo.kind !== "video" ? [] : (demo.camera || []).flatMap((k) => [k.point, ...(k.points || [])].filter(Boolean)).map(([x, y, t]) => ({ t: +Math.max(0, t - 0.15).toFixed(3), x, y })).sort((p, q) => p.t - q.t);

  const briefs = [];
  hooks.forEach((hk, hi) => durations.forEach((duration) => aspects.forEach((asp) => {
    const demo = demos[duration];
    const callouts = calloutsFor(demo, duration);
    const suffix = [hooks.length > 1 ? `h${hi + 1}` : "", durations.length > 1 ? `${duration}s` : "", asp.replace(":", "x")].filter(Boolean).join("-");
    briefs.push({
      projectId: `${id}-${suffix}`.slice(0, 63),
      category: "screencast",
      affiliate: !!o.disclosure,
      ...(o.disclosure ? { disclosure: o.disclosure } : {}),
      brand: { name: o.name, colors, ...(o.logo ? { logo: o.logo, logoRights: o.logoRights || rights } : {}) },
      objective: o.objective || `Show ${o.name} in action`,
      audience: o.audience || "",
      hook: hk.lines.join(" "),
      variant: { hook: hi + 1, of: hooks.length },
      verifiedClaims: [...new Set([...(o.claims || []), ...callouts.map((k) => k.text)])],
      content: {
        hookLines: hk.lines, hookAccent: hk.accent || [],
        kicker: o.kicker || o.name, domain: o.domain || o.url || "",
        frame: o.frame, background: o.background || "mesh",
        demo, callouts, redact, ripples: o.ripples === false ? [] : ripplesFor(demo),
        benefitLine: o.benefitLine || hk.lines.join(" ") || `Try ${o.name}`, benefitAccent: o.benefitAccent || [],
      },
      cta: { text: o.cta || "Try it free", url: o.url || null },
      durationSeconds: duration,
      aspectRatio: asp,
      captionStyle: { highlight: o.captionHighlight || colors[3] || colors[2] },
      voice: narrationFor(hk, callouts),
      assets,
      audio: { music: o.music === false ? "none" : "generate", mood: o.mood || "bright", seed: (o.seed ?? 11) + hi },
      render: { quality: "final", fps: 30, allowPaidServices: false, ...(o.watermark ? { watermark: o.watermark } : {}) },
    });
  })));
  return { briefs, analysis, colors };
}

/** SubRip captions from a project's measured narration (for platform caption uploads / accessibility). */
export function writeSrt(projectDir, outFile) {
  const tl = JSON.parse(fs.readFileSync(path.join(projectDir, "timeline.json"), "utf8"));
  const lines = (tl.narration || []).filter((n) => n.caption || n.text);
  if (!lines.length) return null;
  const ts = (s) => {
    const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), sec = Math.floor((ms % 60000) / 1000);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
  };
  const srt = lines.map((n, i) => `${i + 1}\n${ts(n.start)} --> ${ts(n.start + n.dur)}\n${n.caption || n.text}\n`).join("\n");
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, srt);
  return outFile;
}

export const SCREEN_INPUT_TYPES = { video: VIDEO_IN, image: IMAGE_IN, brief: MEDIA_TYPES };
