# Dependencies

Versions are pinned in `package.json` / `package-lock.json` (`npm ci`). Versions and declared licences re-read from the installed packages on 24 Dec 2026. **Not legal advice:** confirm licences for your own commercial use and distribution.

## Core (required)

| Component | Version | Source | Licence | Used for |
|---|---|---|---|---|
| HyperFrames CLI | 0.10.44 | npm `hyperframes` · https://github.com/heygen-com/hyperframes | Apache-2.0 | lint/check, snapshot, local HTML→MP4 renderer, preview, `tts` wrapper |
| GSAP | 3.15.1 | npm `gsap` · https://github.com/greensock/GSAP | GSAP Standard "no charge" licence (https://gsap.com/standard-license) | timeline animation; `gsap.min.js` is copied into each project |
| FFmpeg / FFprobe | system (here: 6.1.1 Ubuntu build) | https://ffmpeg.org | LGPL-2.1+; this build has `--enable-gpl --enable-libx264` → GPL | H.264 encode (inside HyperFrames), audio mix/loudness, faststart remux, QC detectors |
| Chrome / Chromium | system Chrome 158 (or HyperFrames' downloaded headless shell) | Google / Chromium | Chrome ToS / BSD-style | frame capture |
| Node.js | ≥ 22.19 (tested 22.23.5) | https://nodejs.org | MIT | runtime |
| SQLite (`node:sqlite`) | built into Node | https://nodejs.org | public domain | spend ledger; Node still marks this module experimental |
| Inter, Space Grotesk, Playfair Display, Manrope | @fontsource 5.3.x | npm `@fontsource/*` | SIL OFL 1.1 | fonts embedded in projects (offline renders) |

## Optional

| Component | Version | Install | Licence | Used for |
|---|---|---|---|---|
| playwright-core | 1.63.0 (devDependency) | `npm ci` | Apache-2.0 | `npm run assets:demo` (renders demo assets) and `adapters/media/capture.mjs` (screenshots of local files or explicitly authorised URLs); uses the already-installed Chrome, no browser download |
| kokoro-onnx | 0.6.1 | `python -m venv .venv-voice` + `pip install kokoro-onnx soundfile` | MIT | local CPU narration via `hyperframes tts` |
| Kokoro-82M weights | `kokoro-v1.0.onnx` (310 MB) + `voices-v1.0.bin` (26 MB), github.com/thewh1teagle/kokoro-onnx release `model-files-v1.0` | downloaded once by `hyperframes tts` into `~/.cache/hyperframes` | Apache-2.0 (hexgrad/Kokoro-82M) | narration voices |
| onnxruntime | 1.32.0 | pip (dependency) | MIT | Kokoro inference on CPU |
| phonemizer | 3.6.0 | pip (dependency) | **GPL-3.0** | Kokoro text→phonemes |
| espeakng-loader (bundles eSpeak NG) | 0.2.4 | pip (dependency) | **GPL-3.0** (eSpeak NG) | phonemizer backend |
| soundfile | 0.14.0 | pip | BSD-3-Clause | WAV I/O |

## Not integrated (deliberately)

| Spec item | Status | Reason |
|---|---|---|
| Rembg (P1) | not installed | The demo product image already has transparency. HyperFrames also ships `remove-background` (downloads its own segmentation model on first use). Install either only when you have opaque product photos, and check the model licence. |
| Three.js (P2) | not installed | No supplied 3D model. Product ads use the photo as-is; the templates never fake unseen sides. |
| whisper.cpp (P2) | not installed | Caption timings come from measured Kokoro segment durations, so no transcription is needed. HyperFrames can auto-build it (`hyperframes transcribe`) if you supply your own narration. |
| HeyGen / hosted rendering, avatars, `media-use` providers | never used | Outside scope: paid or hosted. |

## Licence flags before commercial distribution

- **GSAP (check before selling this app):** the Standard licence allows commercial use in most cases but restricts some competing-tool scenarios, which can include visual animation builders. Read it, or ask GSAP, before shipping this tool itself as a product. Rendered videos are your content.
- **FFmpeg:** the build you install decides the terms. A GPL build (with x264) is fine for making videos, but redistributing that binary inside your own product brings GPL obligations.
- **Narration stack:** phonemizer and eSpeak NG are GPL-3.0. Running them locally to make audio is fine; bundling them into a distributed closed product is not.
- **Generated music** (`adapters/audio/synth.mjs`) is original code with no samples. **Demo assets** in `assets/demo/` are fictional and made for this repo. Replace them for real ads.
- **Telemetry:** HyperFrames telemetry is disabled by the scripts (`HYPERFRAMES_NO_TELEMETRY=1`). `npx hyperframes telemetry disable` turns it off globally.
