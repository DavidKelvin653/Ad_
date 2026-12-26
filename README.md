# AI Commercial Studio

Local-first advertising video studio for an ordinary laptop: **no subscription, no GPU, no API keys**.
A structured brief (JSON) becomes an editable [HyperFrames](https://github.com/heygen-com/hyperframes) composition (HTML + our own Motion timeline),
which is rendered to MP4 on your CPU and checked with ffprobe/FFmpeg.

Three ad styles are built in:

| Category | Template | Input you supply | Demo in this repo |
|---|---|---|---|
| `motion-graphics` | kinetic type, colour-flood brand reveal, self-drawing icon cards, CTA | brand colours, logo, copy | `briefs/motion.example.json` (fictional "Halcyon Design Co.") |
| `product-commercial` | rim-lit silhouette → lit reveal, light sweeps masked to the product, shadow, reflection, dolly, benefit callouts | real product photo (transparent PNG best), logo, verified benefits | `briefs/product.example.json` (fictional "Aurora Cold Brew" render) |
| `software-business` | pain notes, laptop reveal, camera zoom into each real feature with highlight + cursor + caption | real screenshots, logo, real features | `briefs/software.example.json` (fictional "Ledgerly" app) |

All demo brands, the can image and the app screens are fictional, generated from HTML in `assets/demo/src/`, and labelled as demo in every video.

## For people without a terminal

`npm run release` builds downloads for Windows, Mac and Linux in `outputs/release/`: unpack, double-click, press one button, make videos. How it works, what is checked and what is not: [docs/PUBLIC_APP.md](docs/PUBLIC_APP.md).

## Requirements

- Node.js **22.19+** (HyperFrames requirement) and npm
- FFmpeg + FFprobe on `PATH`
- Chrome/Chromium (HyperFrames finds an installed Chrome or downloads its own headless shell on first render)
- Optional narration: Python 3.10+ (only for `voice.mode: "kokoro"`)

Windows (PowerShell):

```powershell
winget install OpenJS.NodeJS.LTS    # or nodejs.org installer (22.19+)
winget install Gyan.FFmpeg          # then open a new terminal so ffmpeg is on PATH
cd ai-commercial-studio
npm ci
npm run doctor
```

## Make an ad

```powershell
npm run doctor                                                   # checks tools; no keys needed
npm run test:smoke                                               # 5 s render smoke test
npm run ad:create -- --brief briefs/motion.example.json          # brief -> projects/demo-motion-01/
npm run ad:render -- --project demo-motion-01 --quality preview  # half-res draft -> outputs/demo-motion-01/preview.mp4
npm run ad:render -- --project demo-motion-01 --quality final    # full res -> outputs/demo-motion-01/ad.mp4
npm run ad:verify -- --project demo-motion-01                    # measured QC -> outputs/demo-motion-01/QC-final.md
npm run ad:all -- --brief briefs/product.example.json --quality final   # all of the above in one go
```

Useful flags for `ad:create` / `ad:all`: `--aspect 16:9|9:16|1:1`, `--duration 15`, `--id my-variant`, `--force` (regenerate an existing project from its brief; hand edits to `index.html` are replaced).

Edit visually in the local HyperFrames preview (runs on your machine, no account needed for local preview):

```powershell
npm run preview -- --project demo-motion-01
```

### Direct HyperFrames commands (fallback)

Every project is a normal HyperFrames project, so the upstream CLI works on it directly:

```powershell
cd projects/demo-motion-01
npx hyperframes check
npx hyperframes snapshot --at 1,5,12,28
npx hyperframes render --output ../../outputs/demo-motion-01/ad.mp4 --quality delivery --workers 2
```

## Templates

| category | look | scenes |
|---|---|---|
| `motion-graphics` | kinetic type, shapes, gradients | hook, problem, solution, benefits, CTA |
| `product-commercial` | product hero, light sweeps | reveal, features, CTA |
| `software-business` | laptop mock-up with your real screenshots, cursor and clicks | hook, pain, reveal, features, CTA |
| `tool-stack` | scattered tool tiles merge into one platform, browser-frame demo | hook, stack, merge, features, CTA |
| `kinetic` | one word per beat, colour cuts, cropped screenshot cards | hook, beats, checklist, CTA |
| `cinematic` | letterbox, light beam, grain, 3D screenshot panels, lower thirds | hook, problem, reveal, features, CTA |
| `screencast` | a real screen recording (or screenshots), auto-edited with smart zoom, fast-forwarded idle time, device frame, callouts | intro, demo, CTA |
| `story` | relatable problem as a mini comedy: notifications pile up, to-do sticky notes, a racing clock, a Manual→Automatic switch, numbered steps on a real screenshot (pans across wide screens in 9:16), notes stamped AUTOMATED | hook, chaos, flip, fixes, payoff, CTA |

Aspect ratios: `16:9` (YouTube, LinkedIn), `9:16` (TikTok, Reels, Shorts), `1:1` and `4:5` (Facebook/Instagram feed).
In 9:16, text stays inside the platform safe zone (clear of the top bar, caption area and the right-hand action rail).

### Affiliate ads, captions and voice-led timing

- `affiliate: true` requires `disclosure.text` (shown with the CTA) and `disclosure.tag` (a small "Ad · Affiliate" tag kept on screen the whole time).
- `captionStyle.enabled` adds animated word-by-word captions from the narration (or from `caption` per script line, so the spoken and written forms can differ, e.g. "System dot I O" spoken, "Systeme.io" shown).
- With `voice.mode: "kokoro"`, scene lengths follow the measured narration (each scene is at least as long as its line); creation stops if the voice would end after the video. Set `voice.timing: "fixed"` to keep the template's own scene lengths.

## Free by default, paid compute optional

```bash
npm run caps                 # what this computer can do, and the safe settings
npm run acceptance           # make the three sample productions and measure them here
npm run acceptance:offline   # the same with networking disabled (Linux, root)
npm run ad:all -- --brief <file> --cache   # re-render only the scenes that changed
npm test
```

Also: `npm run models:cutout` then `npm run cutout -- assets/user/photo.jpg` removes a photo's background locally, `npm run export:720 -- <id>` makes a 720p copy ([all sizes and platform formats](docs/EXPORTS.md)), and a brief with category `model-3d` turns a `.glb` model into a 3D product film (example: `briefs/acceptance/accept-3d-16x9.json`).

Everything runs locally at no extra cost. Paid render workers are off until an administrator approves one, with a hard monthly cap: [docs/COST_ARCHITECTURE.md](docs/COST_ARCHITECTURE.md). What is and isn't built: [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md). Measurements: [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

## Films, 3D and science
Category `film` makes cinematic product shots, generated worlds, physics animations and graphs: [docs/FILM.md](docs/FILM.md). In the app: **Create → Make a film from an idea**, then edit on the timeline. Memory profiles and rendering techniques: [docs/HARDWARE.md](docs/HARDWARE.md).

## Studio app & engine

```bash
npm run studio        # the standalone app + REST API on http://127.0.0.1:4317
```

A web app for the whole flow (upload → brand kit → hooks → formats → previews → comments and approval → final renders → platform exports), with a home dashboard (next best actions, weekly goal and streak, onboarding, refresh reminders), a library with remix lineage, brand kits, results import with winners, and plans. The engine is importable (`ai-commercial-studio/engine`) and the server exposes it as a REST API: see [docs/ENGINE.md](docs/ENGINE.md). Product and retention design: [docs/PRODUCT.md](docs/PRODUCT.md).

## Screen recordings & screenshots → motion graphics

```bash
npm run screen -- --input assets/user/my-recording.mp4 --name "Acme" --url acme.com \
  --headline "Invoices that|chase themselves." --accent themselves. \
  --callouts "2.2:Find any client;6.6:Send in one click" \
  --aspects 16:9,9:16,1:1,4:5 --duration 20 --quality preview
```

Input: one screen recording (`.mp4 .webm .mov .mkv .gif`) or screenshots (a folder, or comma-separated files) under `assets/`. What happens:

1. **Normalise**: GIF/WebM/MOV become constant-30-fps H.264 (cached in a git-ignored `.derived/` folder next to the source).
2. **Analyse** (`adapters/media/analyze.mjs`, FFmpeg + plain Node, no ML, no network): frame-difference activity map, the box where each change happens, idle stretches, scene cuts; for screenshots the content area, busiest regions and colour palette.
3. **Auto-edit**: dead air at the start is trimmed, idle stretches are fast-forwarded (a "fast-forward" chip shows while they are), and rates are solved so the demo exactly fills its slot.
4. **Smart zoom**: the camera frames where each action lands (the click, the typing), pulls back on page changes and long pauses, and is sized for the output shape (9:16 zooms further).
5. **Brand palette** from the pixels (your product's accent colour drives the background, buttons and captions), unless you pass `--colors`.
6. **Template `screencast`**: animated mesh background, browser/window/phone frame that rises in tilted, numbered callouts (times are seconds into *your* recording, or the screenshot number), captions, end card; one brief per aspect in `briefs/screen/`, then render, QC and a `captions.srt` sidecar when there is narration.

Extras: `--narrate am_michael` (local voice-over: hook, step labels at their moments, CTA; adds `captions.srt`), click ripples at detected action points (on by default; `--no-ripples`), `--redact "x,y,w,h"` (blur that follows the zoom), `--hooks "A|B ;; C|D"` and `--durations 15,30` (variant sets), `--pack` (upload pack with thumbnail, SRT, post copy and a silent website hero loop).

Callout texts are on-screen claims: the command adds them to `verifiedClaims` because you typed them. Only describe what the recording shows.
Demo input: `npm run assets:screen` records a real screen capture of the fictional Ledgerly demo app (`assets/demo/ledgerly-screen.mp4`).

## Campaigns (many ads from one spec)

```bash
npm run campaign -- --campaign campaigns/<name>.mjs --create-only          # write briefs + projects, check narration fits
npm run campaign -- --campaign campaigns/<name>.mjs --quality preview --only sys-01,sys-07
npm run campaign -- --campaign campaigns/<name>.mjs --quality final [--skip-done]
```

Included: `campaigns/systeme-io.mjs` (20 executive-register ads) and `campaigns/systeme-io-automation.mjs` (20 problem→automation story ads).

A campaign module exports `name`, `destinationUrl`, `CLAIM_SOURCES` and `briefs`. The runner writes `briefs/<name>/*.json`, creates, renders and verifies each ad, then writes `outputs/_campaigns/<name>/CAMPAIGN-<quality>.md` (one row per ad with QC result, format and claim sources) and a poster wall. The destination URL is for the ad platform; the video itself shows only the domain.

## Your own ad

1. Put your files in `assets/user/` (git-ignored): logo, product PNG or screenshots, optional music / narration.
2. Copy the example brief for your category and edit it. Fields:
   - `brand.colors` = `[dark, light, accent, optional accent2]`
   - `verifiedClaims`: every benefit/feature title shown on screen **must** be listed here, or creation stops. Only list claims you can back up.
   - `assets[]`: `{ type, role, path, rights }`; `rights` is required (who owns it / licence). Roles: `product` (product ads), `hero` + one per feature screen (software ads).
   - `audio.music`: `"generate"` (original music synthesised locally), `"file"` with `musicPath` (licensed track), or `"none"`.
   - `voice.mode`: `"none"`, `"kokoro"` (local TTS, lines in `voice.script` placed at scene starts, captions from measured durations) or `"file"` (your recording in `voice.path`).
3. `npm run ad:all -- --brief briefs/your-ad.json --quality preview`, look at `outputs/<id>/qc-preview/contact-sheet.jpg`, then render `final`.

Validation refuses: missing files, media outside `assets/`/`projects/`, remote URLs, unknown categories/aspect ratios, durations outside 6–60 s, unverified claims, and `allowPaidServices: true`.

### Optional narration (Kokoro, CPU)

```powershell
python -m venv .venv-voice
.venv-voice\Scripts\pip install kokoro-onnx soundfile     # macOS/Linux: .venv-voice/bin/pip
npm run ad:all -- --brief briefs/motion-voice.example.json --quality final
```

The first narration downloads the Kokoro-82M model (~336 MB, once) into the HyperFrames cache. Narration is mixed with music ducked under the voice and normalised to about −16 LUFS.

Optional, more expressive: `npm run models:expressive` installs the free Chatterbox voice (about 1 GB, once, checksum-verified; needs 2.5 GB of free memory) for the "Expressive" voices of the film editor. `.venv-voice\Scripts\pip install pocketsphinx` lets it pick the clearest of several takes. Behind a proxy, set `NODE_USE_ENV_PROXY=1` for the download.

## What you get per ad

```
projects/<id>/index.html          editable HyperFrames composition (open in preview/Studio)
projects/<id>/brief.json          the brief it was made from
projects/<id>/STORYBOARD.md       scene timings (+ measured narration)
projects/<id>/assets-manifest.json  every asset with its source and rights
outputs/<id>/ad.mp4               H.264 High, yuv420p, AAC 48 kHz, constant fps, faststart
outputs/<id>/poster.jpg           frame from the CTA hold
outputs/<id>/manifest.json        versions, hardware, render time, size, codecs
outputs/<id>/QC-final.md          measured QC (streams, size, duration, black/frozen frames, loudness, clipping)
outputs/<id>/qc/contact-sheet.jpg start / middle / end + both sides of every scene cut
```

## How it works

```
brief.json -> scripts/lib/brief.mjs (validate facts, paths, rights, claims)
           -> templates/<category>/build.mjs (deterministic HTML + Motion timeline)
           -> adapters/audio/synth.mjs (original music) / adapters/voice (Kokoro or file) -> adapters/media/ffmpeg.mjs (mix, duck, loudness)
           -> hyperframes check -> hyperframes render (local Chrome, frame by frame) -> faststart remux (no re-encode)
           -> scripts/verify-ad.mjs (ffprobe + FFmpeg detectors + frame sheets)
```

Layouts use CSS container units, so each template adapts to 16:9, 9:16 and 1:1 (and half-resolution previews) instead of stretching.
The Motion timeline and fonts are copied into every project, so rendering needs no network once `npm ci` has run (verified: full create → render → verify inside a no-network Linux namespace; see `BUILD_REPORT.md`). If you test offline that way yourself, bring the loopback interface up (`ip link set lo up`): Chrome cannot load the local preview server without it.

See `BUILD_REPORT.md` for measured results and `DEPENDENCIES.md` for licences.
