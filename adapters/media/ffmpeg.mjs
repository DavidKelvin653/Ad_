// Thin FFmpeg/ffprobe adapter. Always uses argument arrays (no shell), so file
// names from briefs are never interpreted by a shell.
import { spawnSync } from "node:child_process";
import "../../scripts/lib/tools.mjs"; // finds the FFmpeg that the app fetched

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.error?.code === "ENOENT" && /^ff(mpeg|probe)$/.test(cmd)) throw new Error("the video tool (FFmpeg) is missing: open Account, then Set-up, and press the button there");
  if (r.error) throw new Error(`${cmd} could not start: ${r.error.message}`);
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${args.join(" ")} failed (exit ${r.status}):\n${(r.stderr || "").slice(-2000)}`);
  }
  return r;
}

export function ffmpeg(args, opts) {
  return run("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...args], opts);
}

export function probe(file) {
  const r = run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
  return JSON.parse(r.stdout);
}

export function durationOf(file) {
  return Number(probe(file).format.duration);
}

/**
 * Mix music, narration and effects into one soundtrack WAV.
 * - music is ducked under narration with sidechain compression
 * - `dips` lower the music between two moments: {start, end, gain 0-1}, each with a 0.4 s glide
 * - narration segments are placed at absolute times with adelay
 * - result is loudness-normalised to about -16 LUFS integrated, -1.5 dBTP
 */
export function mixSoundtrack({ out, total, music, musicGainDb = -4, musicFrom = 0, musicLoop = false, dips = [], voices = [] }) {
  const inputs = [];
  const filters = [];
  let idx = 0;
  const labels = {};
  if (music) {
    inputs.push(...(musicLoop ? ["-stream_loop", "-1"] : []), ...(musicFrom ? ["-ss", String(musicFrom)] : []), ...(musicLoop ? ["-t", String(total + 1)] : []), "-vn", "-i", music);
    filters.push(`[${idx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${musicGainDb}dB${dips.map((d) => `,volume=eval=frame:volume='1-${(1 - d.gain).toFixed(3)}*clip(min((t-${d.start})/0.4+0.5,(${d.end}-t)/0.4+0.5),0,1)'`).join("")},apad,atrim=0:${total}[mus]`);
    labels.music = "mus";
    idx++;
  }
  voices.forEach((v, i) => {
    inputs.push("-i", v.file);
    const ms = Math.round(v.start * 1000);
    filters.push(`[${idx}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${i}]`);
    idx++;
  });
  if (voices.length) {
    const vin = voices.map((_, i) => `[v${i}]`).join("");
    filters.push(`${vin}amix=inputs=${voices.length}:normalize=0,apad,atrim=0:${total}[vo]`);
    filters.push(`[vo]asplit=2[vo1][vo2]`);
    labels.voice = "vo1";
  }
  let final;
  if (labels.music && labels.voice) {
    filters.push(`[mus][vo2]sidechaincompress=threshold=0.02:ratio=8:attack=40:release=450:makeup=1[duck]`);
    filters.push(`[duck][vo1]amix=inputs=2:normalize=0[mix]`);
    final = "mix";
  } else if (labels.music) final = "mus";
  else if (labels.voice) {
    filters.push(`[vo2]anullsink`);
    final = "vo1";
  } else return null;
  filters.push(`[${final}]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,atrim=0:${total},afade=t=out:st=${Math.max(0, total - 0.6)}:d=0.6[outa]`);
  ffmpeg([...inputs, "-filter_complex", filters.join(";"), "-map", "[outa]", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", out]);
  return out;
}
