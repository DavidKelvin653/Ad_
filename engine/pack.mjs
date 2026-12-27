// Upload pack: everything a marketer needs to publish one rendered ad, in one folder —
// the video named for its placement, a thumbnail, captions (SRT), the post copy and the platform
// specs it was checked against. outputs/<id>/pack/
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../scripts/lib/brief.mjs";
import { ffmpeg, probe } from "../adapters/media/ffmpeg.mjs";
import { chapters, open } from "../app/timeline.mjs";
import { writeSrt } from "./screen.mjs";

// Placement guidance per aspect (what each ratio is for, and the platform limits it was checked against).
export const PLACEMENTS = {
  "9:16": { use: "TikTok, Instagram Reels, YouTube Shorts, Stories", maxSeconds: 60, note: "keep text inside the safe zone (done by the templates)" },
  "4:5": { use: "Instagram and Facebook feed", maxSeconds: 60, note: "tallest feed format" },
  "1:1": { use: "Feeds, LinkedIn, marketplaces", maxSeconds: 60, note: "works everywhere" },
  "16:9": { use: "YouTube, LinkedIn, websites, presentations", maxSeconds: 60, note: "also for landing-page heroes" },
};

const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function exportPack(projectId, { quality = "final" } = {}) {
  const pdir = path.join(ROOT, "projects", projectId);
  const odir = path.join(ROOT, "outputs", projectId);
  const video = path.join(odir, quality === "final" ? "ad.mp4" : "preview.mp4");
  if (!fs.existsSync(video)) throw new Error(`render ${projectId} first (${path.relative(ROOT, video)} missing)`);
  const brief = JSON.parse(fs.readFileSync(path.join(pdir, "brief.json"), "utf8"));
  const tl = JSON.parse(fs.readFileSync(path.join(pdir, "timeline.json"), "utf8"));
  const pack = path.join(odir, "pack");
  fs.rmSync(pack, { recursive: true, force: true });
  fs.mkdirSync(pack, { recursive: true });
  const base = `${slug(brief.brand.name)}-${brief.aspectRatio.replace(":", "x")}-${brief.durationSeconds}s-${slug(brief.category)}${brief.variant?.of > 1 ? `-hook${brief.variant.hook}` : ""}`;
  const files = {};
  fs.copyFileSync(video, (files.video = path.join(pack, `${base}.mp4`)));
  // thumbnail: the moment the hook is fully on screen (end of the first scene), as a high-quality JPEG
  const first = Object.values(tl.scenes)[0];
  const at = Math.max(0.2, Math.min(first.end - 0.25, tl.durationSeconds - 0.5));
  ffmpeg(["-ss", at.toFixed(2), "-i", video, "-frames:v", "1", "-q:v", "2", (files.thumbnail = path.join(pack, `${base}-thumbnail.jpg`))]);
  // website hero loop: the screen-demo section only, silent, for landing pages (<video autoplay muted loop>)
  if (tl.scenes.demo) {
    const d = tl.scenes.demo;
    ffmpeg(["-ss", (d.start + 0.9).toFixed(2), "-t", Math.max(2, d.dur - 1.2).toFixed(2), "-i", video, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", (files.heroLoop = path.join(pack, `${base}-hero-loop.mp4`))]);
  }
  const srt = writeSrt(pdir, path.join(pack, `${base}.srt`));
  if (srt) files.captions = srt;
  const parts = brief.category === "film" ? chapters(open(brief.content)) : [], stamp = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  if (parts.length > 1) fs.writeFileSync((files.chapters = path.join(pack, "CHAPTERS.txt")), parts.map((c) => `${stamp(c.t)} ${c.name}`).join("\n") + "\n"); // YouTube reads these lines in a description
  const place = PLACEMENTS[brief.aspectRatio];
  const disclosure = brief.disclosure?.text ? `\n\n${brief.disclosure.text}` : "";
  const copy = [
    `# Post copy — ${brief.brand.name} (${brief.aspectRatio}, ${brief.durationSeconds}s)`,
    "",
    "Primary text (edit freely; every statement is from your brief):",
    `${brief.hook}${brief.content?.benefitLine && brief.content.benefitLine !== brief.hook ? " " + brief.content.benefitLine : ""} ${brief.cta.text}${brief.cta.url ? ": " + brief.cta.url : ""}.${disclosure}`,
    "",
    `Headline: ${brief.content?.benefitLine || brief.hook}`,
    `Call to action: ${brief.cta.text}`,
    "",
    `Placement: ${place.use} (${place.note}).`,
    parts.length > 1 ? `\nChapters (paste into the YouTube description${parts.length < 3 ? "; it shows them from three on" : ""}):\n${parts.map((c) => `${stamp(c.t)} ${c.name}`).join("\n")}` : null,
    brief.affiliate ? "Affiliate ad: keep the disclosure in the post text and turn on the platform's paid-partnership / branded-content label where it exists." : "",
  ].filter((l) => l !== null).join("\n");
  fs.writeFileSync((files.copy = path.join(pack, "POST-COPY.md")), copy + "\n");
  // licences that ask for credit (e.g. CC BY) get a ready-to-paste credits file
  const credits = JSON.parse(fs.readFileSync(path.join(pdir, "assets-manifest.json"), "utf8")).assets.filter((a) => /\bCC[ -]BY\b|attribution|credit:/i.test(a.rights));
  if (credits.length) fs.writeFileSync((files.credits = path.join(pack, "CREDITS.txt")), "Credits required by the licences of media in this video. Include them in the post or description.\n\n" + credits.map((a) => `- ${a.rights}`).join("\n") + "\n");
  const st = probe(video);
  const v = st.streams.find((s) => s.codec_type === "video");
  const manifest = {
    projectId, brand: brief.brand.name, category: brief.category, aspect: brief.aspectRatio, seconds: Number(st.format.duration).toFixed(2),
    resolution: `${v.width}x${v.height}`, placement: place.use, withinPlatformLength: Number(st.format.duration) <= place.maxSeconds,
    claims: brief.verifiedClaims, disclosure: brief.disclosure || null,
    files: Object.fromEntries(Object.entries(files).map(([k, f]) => [k, path.basename(f)])),
  };
  fs.writeFileSync(path.join(pack, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return { dir: pack, files, manifest };
}
