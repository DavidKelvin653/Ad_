# Dependencies

Versions are pinned in `package.json` / `package-lock.json` (`npm ci`). Versions and declared licences re-read from the installed packages on 24 Dec 2026. **Not legal advice:** confirm licences for your own commercial use and distribution.

## Core (required)

| Component | Version | Source | Licence | Used for |
|---|---|---|---|---|
| HyperFrames CLI | 0.10.44 | npm `hyperframes` · https://github.com/heygen-com/hyperframes | Apache-2.0 | lint/check, snapshot, local HTML→MP4 renderer, preview, `tts` wrapper |
| Motion | in this repository (`templates/shared/motion.js`) | written for this project | own code | timeline animation; copied into each project |
| Drawflow | 0.0.60 | npm `drawflow` · https://github.com/jerosoler/Drawflow | MIT | the canvas of the Flows page; served from `node_modules` |
| FFmpeg / FFprobe | system (here: 6.1.1 Ubuntu build) | https://ffmpeg.org | LGPL-2.1+; this build has `--enable-gpl --enable-libx264` → GPL | H.264 encode (inside HyperFrames), audio mix/loudness, faststart remux, QC detectors |
| Chrome / Chromium | system Chrome 158 (or HyperFrames' downloaded headless shell) | Google / Chromium | Chrome ToS / BSD-style | frame capture |
| Node.js | ≥ 22.19 (tested 22.23.5) | https://nodejs.org | MIT | runtime |
| SQLite (`node:sqlite`) | built into Node | https://nodejs.org | public domain | spend ledger; Node still marks this module experimental |
| Inter, Space Grotesk, Playfair Display, Manrope | @fontsource 5.3.x | npm `@fontsource/*` | SIL OFL 1.1 | fonts embedded in projects (offline renders) |

## Optional

| Component | Version | Install | Licence | Used for |
|---|---|---|---|---|
| playwright-core | 1.63.0 (devDependency) | `npm ci` | Apache-2.0 | `npm run assets:demo` (renders demo assets) and `adapters/media/capture.mjs` (screenshots of local files or explicitly authorised URLs); uses the already-installed Chrome, no browser download |
| faster-whisper | 1.2.1 (with ctranslate2 4.9.5, PyAV) | only after the person asks, in Set-up; pinned with fingerprints in `adapters/voice/requirements-hear*.txt` | MIT (PyAV wheels contain FFmpeg, LGPL/GPL) | hears words in clips, offline, on the CPU |
| Whisper base weights (CTranslate2) | 145 MB, huggingface.co/Systran/faster-whisper-base at a fixed revision | fetched by Set-up, fingerprint checked | MIT | captions, cutting ums and phrases |
| YuNet 2023mar (ONNX) | 232 KB, from huggingface.co/opencv/face_detection_yunet, in `adapters/media/yunet/` with its licence | part of the app | MIT | finding faces, to keep them in view and words off them |
| MODNet (ONNX) | 26 MB, huggingface.co/Xenova/modnet at a fixed revision | optional, fetched by Set-up, fingerprint checked | Apache-2.0 | finding the person in a clip, to blur or change what is behind |
| Whisper small weights (CTranslate2) | 484 MB, huggingface.co/Systran/faster-whisper-small at a fixed revision | optional, fetched by Set-up, fingerprint checked | MIT | the same, with fewer mistakes |
| kokoro-onnx | 0.6.1 | `python -m venv .venv-voice` + `pip install kokoro-onnx soundfile` | MIT | local CPU narration via `hyperframes tts` |
| Kokoro-82M weights | `kokoro-v1.0.onnx` (310 MB) + `voices-v1.0.bin` (26 MB), github.com/thewh1teagle/kokoro-onnx release `model-files-v1.0` | downloaded once by `hyperframes tts` into `~/.cache/hyperframes` | Apache-2.0 (hexgrad/Kokoro-82M) | narration voices |
| onnxruntime | 1.32.0 | pip (dependency) | MIT | Kokoro inference on CPU |
| phonemizer | 3.6.0 | pip (dependency) | **GPL-3.0** | Kokoro text→phonemes |
| espeakng-loader (bundles eSpeak NG) | 0.2.4 | pip (dependency) | **GPL-3.0** (eSpeak NG) | phonemizer backend |
| soundfile | 0.14.0 | pip | BSD-3-Clause | WAV I/O |
| Three.js | 0.188.0 (bundled, offline) | npm `three` | MIT | 3D product films |
| U2-Net small weights | `u2netp.onnx` (4.6 MB, checksum pinned), rembg release `v0.0.0` | `npm run models:cutout` | Apache-2.0 (xuebinqin/U-2-Net) | background removal |
| Poly Haven light photographs and surfaces | 13 files, 2K (55 MB, sizes and fingerprints fixed in `engine/places.mjs`) | set-up part "Real places" | CC0 (public domain) | places for the Blender shoots |
| esbuild | see `package.json` (devDependency) | `npm ci` | MIT | building the 3D bundle only |
| TorchForge `node-payments` | commit `83b76a1`, copied into `engine/payments/lib/` | in the repository | owner's own project, licence undecided | payment ledger |

## Not integrated (deliberately)

| Spec item | Status | Reason |
|---|---|---|
| whisper.cpp (P2) | not installed | Caption timings come from measured Kokoro segment durations, so no transcription is needed. HyperFrames can auto-build it (`hyperframes transcribe`) if you supply your own narration. |
| HeyGen / hosted rendering, avatars, `media-use` providers | never used | Outside scope: paid or hosted. |

## Licence flags before commercial distribution

- **GSAP is no longer used.** Its Standard licence restricts no-code animation tools. HyperFrames' npm package still carries copies; `npm run release` leaves them out of the download.
- **ONNX Runtime 1.32 reports usage to Microsoft by default** ([its privacy page](https://github.com/microsoft/onnxruntime/blob/main/docs/Privacy.md)). The studio sets `ORT_DISABLE_TELEMETRY=1` for everything it starts.
- **FFmpeg:** the build you install decides the terms. A GPL build (with x264) is fine for making videos, but redistributing that binary inside your own product brings GPL obligations.
- **Narration stack:** phonemizer and eSpeak NG are GPL-3.0. Running them locally to make audio is fine; bundling them into a distributed closed product is not.
- **Generated music** (`adapters/audio/synth.mjs`) is original code with no samples. **Demo assets** in `assets/demo/` are fictional and made for this repo. Replace them for real ads.
- **Telemetry:** HyperFrames telemetry is disabled by the scripts (`HYPERFRAMES_NO_TELEMETRY=1`). `npx hyperframes telemetry disable` turns it off globally.
