# AI Commercial Studio — notes for Claude Code

Local-first ad videos: structured brief (JSON) -> deterministic template -> HyperFrames composition -> local MP4 -> measured QC.

## Rules
- Never call paid/hosted generation services. `render.allowPaidServices` must stay `false`. No HeyGen API key, no cloud render (`hyperframes cloud`/`lambda`), no `media-use` network providers.
- Telemetry is off (`HYPERFRAMES_NO_TELEMETRY=1` is set by `scripts/lib/hf.mjs`; also `npx hyperframes telemetry disable`).
- Every benefit/feature title on screen must be listed in the brief's `verifiedClaims`. Do not invent prices, testimonials, capabilities or results.
- Media must come from `assets/` or `projects/`; never fetch remote URLs implicitly. Real user media goes in `assets/user/` (git-ignored).
- `templates/shared/motion.js` (our own timeline, no GSAP: its licence restricts tools like this one; never add it back) and fonts are vendored into each project (no CDN), so renders work offline once `npm ci` has run.
- HyperFrames rules that matter here: no CSS transform on elements Motion transforms; never tween transforms on `.clip` elements (animate an inner child); use `fromTo` for chained camera moves; everything is a function of timeline time.

## Workflow for a new ad
1. Write `briefs/<id>.json` (copy an example; category = motion-graphics | product-commercial | software-business | tool-stack | kinetic | cinematic | story | screencast | explainer | model-3d | film).
2. `npm run ad:all -- --brief briefs/<id>.json --quality preview` -> look at `outputs/<id>/qc-preview/contact-sheet.jpg`.
3. Fix copy in the brief (or hand-edit `projects/<id>/index.html` / `npm run preview -- --project <id>`).
4. `npm run ad:all -- --brief briefs/<id>.json --quality final --force` (note: `--force` regenerates index.html from the brief).
5. Read `outputs/<id>/QC-final.md`; inspect `outputs/<id>/qc/contact-sheet.jpg` before calling it done.

Screen media: `npm run screen -- --input assets/user/<rec.mp4|gif|screenshots> --name X` (engine/screen.mjs + adapters/media/analyze.mjs + templates/screencast).

Studio app/engine: `npm run studio` (server/index.mjs + app/), public API `engine/index.mjs`, docs/ENGINE.md. App data in `studio-data/` (git-ignored). `ACS_WORKSPACE` separates data from code.

Server jobs: heavy work goes through `runTask` (`engine/tasks.mjs`, one process per task) and the queue in `server/jobs.mjs`; never run FFmpeg, a render or analysis inside the server process. Reviews and versions: `engine/reviews.mjs`. Exports: `engine/exports.mjs`, docs/EXPORTS.md. Payments: `engine/credits.mjs` + `engine/paystack.mjs`; test mode only, never weaken the live-key gate or credit a wallet without provider proof.

Films: `templates/film/` (docs/FILM.md). Edit `world.src.mjs`, then `node scripts/build-3d.mjs`; never edit `world.min.js`. A scene must depend only on its own local time, or the movable cache breaks. Timeline edits live in `app/timeline.mjs` (shared by app, engine, API); concepts in `engine/creative.mjs`, which may not invent words; live preview pages in `engine/film.mjs` (`/live/`, nonce CSP). Memory profiles: `engine/hardware.mjs` (docs/HARDWARE.md); mark unmeasured numbers as such.

Flows: `engine/flows.mjs` (docs/FLOWS.md). A step only calls the studio's own endpoints through `call`; never give it a shortcut past a check or an approval.

Editing by prompt: rules in `app/prompt.mjs` (shared by app and engine; no model decides an edit), footage work in `engine/edit.mjs` (always new files, never the original), endpoint `POST /api/film/prompt`. A new timeline ability needs a sentence that reaches it, a test in `tests/prompt.test.mjs` and a line in docs/FILM.md.

Costs: `engine/ledger.mjs` (SQLite, micro-USD), `engine/compute.mjs`, `engine/providers.mjs`; providers stay unapproved and `ACS_LOCAL_ONLY` on unless the owner asks. Never approve a provider or spend on their behalf. Mock costs are simulated: label them so.

Campaigns: `campaigns/<name>.mjs` + `npm run campaign` (see README). Systeme.io screenshots live in `assets/user/systeme/` (git-ignored, also ignored when copied into `projects/sys-*/assets/media/` and `projects/auto-*/assets/media/`).

Templates: `templates/<category>/build.mjs` (layout in container units: one design for 16:9, 9:16, 1:1 and half-res previews).

Public app: `npm run release` (scripts/release.mjs) packs only the folders it names, and stops at a private word. `desktop/start.mjs` starts the download, `engine/setup.mjs` fetches FFmpeg, the browser and voices after the person's yes; every download there has a fixed version, size and fingerprint. The app promises "no usage statistics": a new library must be checked for reporting (`scripts/lib/tools.mjs` switches it off). docs/PUBLIC_APP.md.

Fast lane (`engine/fastlane.mjs`): draws only what lies on a clip and lets FFmpeg do the footage. Its encoder settings must equal the renderer's: when HyperFrames is updated, compare them again (`tests/fastlane.test.mjs`). What it cannot draw exactly it must decline, never approximate. A change to the clip sound, music or mix in `engine/soundtrack.mjs` or `adapters/audio/` needs a new number in its `kept(hash("…-1"` key, or old sound is used again.

Maps: place names and borders are baked by `scripts/build-geo.mjs` (never edit `geo.min.js` or `places.json`); a map must not fetch anything. A cut-out (`scene.front`) belongs to its clip: anything that changes `asset` drops it (`update` in `app/timeline.mjs` does).

Blender: `adapters/blender/shoot.py` runs in its own process with the Python of the "cinema" set-up part; never import Blender code into the studio (GPL) and keep its online access off. Every picture must depend only on its frame number, or a stopped shoot cannot go on. Any change to the script makes new shoots (its fingerprint is in the key).
