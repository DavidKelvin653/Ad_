# Build report: AI Commercial Studio (day one)

Date: 2026-12-14. Everything below was observed in this build session (command output, ffprobe/FFmpeg measurements, rendered frames). Nothing is assumed.

## Summary

| Spec requirement | Status | Evidence |
|---|---|---|
| Three professional ad MP4s (motion, product, software) | **Done** | `outputs/demo-{motion,product,software}-0x/ad.mp4`, QC PASS |
| At least one 1080p final verified with ffprobe | **Done** | five 1080-class finals (table below) |
| Brief-driven workflow: `doctor` / `ad:create` / `ad:render` / `ad:verify` | **Done** | plus `ad:all`, `preview`, `test`, `test:smoke`, `assets:demo` |
| Tests for missing media and invalid duration | **Done** | unit tests + CLI error runs (`logs/error-tests.log`) |
| Offline render test | **Done** | full create → render → verify inside a network namespace with no route out |
| 16:9, 9:16 and 1:1 verified | **Done** | 16:9 motion/software, 9:16 product/voice, 1:1 motion and software |
| No subscription, paid API, cloud render or GPU | **Done** | `allowPaidServices` is enforced `false`; CPU-only renders; telemetry disabled |
| README, DEPENDENCIES, BUILD_REPORT | **Done** | this file |

## Hardware and software used

- Linux x64 cloud container: 4 vCPU (Intel Xeon 2.1 GHz), 15.7 GB RAM, **no GPU**
- Node v22.23.5, FFmpeg 6.1.1 (Ubuntu build), Chrome 158 (system, `/usr/bin/google-chrome`)
- HyperFrames 0.10.44 and GSAP 3.15.1 (exact-pinned, GSAP vendored into each project), @fontsource fonts (OFL)
- Optional: Kokoro-82M ONNX via `hyperframes tts` in an isolated venv `.venv-voice`
- HyperFrames logs "beginFrame probe failed" and falls back to screenshot capture on this machine. This is expected without GPU compositing. Output is unaffected.

## Install steps (as performed)

```
npm ci                        # 172 MB node_modules
npm run doctor                # all checks passed
npm run assets:demo           # generates fictional demo logos/can/app screens from HTML (playwright-core + local Chrome)
# optional narration:
python3 -m venv .venv-voice && .venv-voice/bin/pip install kokoro-onnx soundfile
#   first `tts` call downloads kokoro-v1.0.onnx (310 MB) + voices (26 MB) from the kokoro-onnx GitHub releases
#   into ~/.cache/hyperframes (352 MB on disk). The venv is 173 MB.
```

## Rendered outputs (final quality, measured)

All finals are H.264 High, yuv420p, 30 fps CFR, AAC 48 kHz stereo, faststart (moov before mdat). None has black stretches ≥ 0.5 s or clipping.

| Project | Format | Duration | Size | Render time | Loudness | True peak | Freeze (advisory) |
|---|---|---|---|---|---|---|---|
| demo-motion-01 (Halcyon, motion graphics) | 1920×1080 | 30.00 s | 5.44 MB | 104.4 s | −15.7 LUFS | −1.3 dBFS | none |
| demo-product-01 (Aurora Cold Brew) | 1080×1920 | 15.00 s | 5.21 MB | 160.8 s | −15.7 LUFS | −1.2 dBFS | none |
| demo-software-01 (Ledgerly) | 1920×1080 | 30.00 s | 7.69 MB | 114.6 s | −15.6 LUFS | −1.3 dBFS | 9.0–12.7 s (see review) |
| demo-motion-02-voice (Kokoro VO + captions) | 1080×1920 | 30.00 s | 5.10 MB | 99.6 s | −15.8 LUFS | −1.1 dBFS | none |
| demo-motion-03-square15 (same brief, `--aspect 1:1 --duration 15`) | 1080×1080 | 15.00 s | 3.24 MB | 38.7 s | −15.8 LUFS | −1.2 dBFS | none |

Previews (half resolution, `--quality preview`): demo-product-01 at 540×960 in 30.0 s, and offline-software-check (1:1, 15 s) at 540×540 in 25.8 s. Both passed QC.

Render speed is roughly 3–10× real time on 4 CPU cores. The product ad is the slowest per second because of masked lighting layers and blur.

## Tests and their outcomes

| Test | Result |
|---|---|
| `npm test`: 10 unit tests (brief validation incl. missing media, remote URL refusal, invalid duration, unverified claims, `allowPaidServices:true`; timeline scaling; synth determinism; every category × aspect generates HTML with no CDN references; overwrite protection) | **10/10 pass** |
| `npm run test:smoke`: 5 s 1080p render | pass, 1920×1080, 5.000 s, rendered in 11.6 s |
| `npm run doctor` | all checks ✓ |
| CLI error paths (`logs/error-tests.log`): duration 90 s, missing media file, unverified claim + paid services, `--duration 3`, overwrite without `--force` | each exits 1 with a clear message listing the problem |
| `hyperframes check --json` before every render (lint, runtime, layout, contrast) | 0 errors on all projects. Remaining lint warnings are advisory (sub-composition suggestion, duplicate-media heuristic for the reflection image). |
| Seek-order test (Playwright, out-of-order frame seeking) | camera, cursor and product stage states correct after converting chains to explicit `fromTo` |
| **Offline**: `unshare -n` (only loopback; DNS and an HTTPS probe both fail) | **pass**: (1) `ad:render` + `ad:verify` preview of demo-product-01, 39 s wall; (2) full `ad:all` of a new 1:1 15 s software variant (create, music synth, mix, check, render, QC), 36 s wall; (3) full final `ad:all` of the Kokoro voice ad, narration generated offline from the cached model, 132 s wall |

Offline finding: the first offline attempt failed with `net::ERR_INTERNET_DISCONNECTED at http://127.0.0.1`. The loopback interface had not been brought up (the `ip` tool was missing in the container). Once loopback was up, everything worked. **The project itself has no network dependency once `npm ci` has run (and the Kokoro model is cached if narration is used).**

## Per-ad quality review

Audio was evaluated by measurement only (loudness, peaks, ducking, silence detection), not by listening. A human should listen before publishing.

**demo-motion-01 (16:9, 30 s)**
- Hook: the first line is sharp at frame 0 (good thumbnail). Kinetic type with outline echoes lands within ~1.5 s.
- Composition: a strong colour-flood transition into the reveal. Rings and rule add depth without clutter.
- Typography: Space Grotesk/Inter/Playfair pairing with clear hierarchy. Check contrast warnings were fixed.
- Movement: continuous, with no dead stretches (freeze check: none).
- CTA: logo, closing line, button with shine and URL, held ≥ 3 s.
- Audio: −15.7 LUFS, peak −1.3 dBFS, riser + impact on the CTA.

**demo-product-01 (9:16, 15 s)**
- Hook: rim-lit silhouette that resolves into a lit reveal.
- Product fidelity: uses the supplied PNG unchanged; lighting is overlay-only and masked to the product alpha, so the label is never altered. The can is a fictional demo render and is labelled as such.
- Claims: only the two verified claims appear.
- Movement: dolly → reveal → side position for callouts → CTA, with parallax backtype.
- CTA: "Find your nearest stockist" (no invented price or offer).

**demo-software-01 (16:9, 30 s)**
- Hook/pain: the question headline and stacked "overdue" notes read quickly.
- UI fidelity: real screenshots of the (fictional) app, never redrawn. The camera zooms into the brief's focus rectangles. Highlight boxes, step boxes and cursor clicks are driven by brief coordinates.
- Known weakness: between 9.0 and 12.7 s (the laptop reveal) the only motion is the cursor travelling to the nav item, and the freeze detector flags it (advisory). A subtle push-in during the reveal would fix it. Left as-is; noted in next steps.
- CTA: dark panel wipe, logo chip, button, URL, held at the end.

**demo-motion-02-voice (9:16, 30 s, Kokoro af_heart)**
- Narration lines are placed at scene starts and measured (0.35/3.85/9.85/18.35/25.40 s; none overruns its scene). Music is ducked under the voice via sidechain compression.
- Captions were enlarged after review (4cqmin in portrait). They are now readable on a phone-sized frame and sit in the lower third, clear of the main type.

**1:1 variants**: motion (final) and software (preview) adapt without stretching or clipping. In square software feature close-ups the caption card covers the lower part of the zoomed screenshot. It does not hide the highlighted area in the demo, but a brief with lower focus regions could be obscured.

## Licensing flags

- **GSAP** (3.15.1): free under the GSAP "Standard" licence (no-charge since 2024), not OSI open source. Fine for ads; read the licence before redistributing the tool commercially.
- **FFmpeg**: the system Ubuntu build is GPL (with x264). The project calls it as an external program and does not link it, so there is no licence impact on this code. Distributing an FFmpeg binary alongside it would carry GPL obligations.
- **Kokoro narration (optional, off by default)**: weights Apache-2.0, kokoro-onnx 0.6.1 and onnxruntime MIT, but its dependencies **phonemizer 3.6.0 and espeakng-loader/eSpeak NG are GPL-3.0**. Fine for making audio locally; do not bundle them into a closed distributed product.
- **HyperFrames**: Apache-2.0. Fonts: SIL OFL via @fontsource. playwright-core: Apache-2.0 (dev only).
- Music is synthesized in code by this project (no samples), so it is royalty-free.
- All demo brands, logos, product and UI are fictional and labelled on screen.

See `DEPENDENCIES.md` for the full list with versions.

## Deferred / not done

- **Custom UI**: not built, by design (videos first). The HyperFrames local preview (`npm run preview`) serves as the editor.
- **Rembg** (background removal), **Three.js** 3D product turntables and **whisper.cpp** caption alignment: not integrated. Captions use the script text and measured TTS segment timing instead of ASR.
- Avatars, voice cloning and generative video: out of scope per spec.
- Windows: paths are written to be cross-platform (`fileURLToPath`, `Scripts/python.exe` venv lookup, argument-array spawns, no shell), but **no Windows run was performed** in this session.
- No git commit or push was made. The container is ephemeral, so copy the project out (or ask for it to be committed) to keep it.

## Next steps

1. Add a slow push-in during the software reveal to remove the 9.0–12.7 s near-static stretch.
2. Move the square-format software caption to whichever side of the focus rectangle has free space.
3. Run `npm ci && npm run doctor && npm run test:smoke` on the target Windows laptop and record timings there.
4. Optional integrations: Rembg for product cut-outs supplied as JPGs, and whisper.cpp for word-level caption timing.
5. A thin brief-editing UI on top of the existing CLI once the templates are stable.
