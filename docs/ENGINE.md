# Engine & API — embedding the studio in your app

Three ways to use it, from lowest to highest level:

| Layer | Use it when | Entry point |
|---|---|---|
| **Node library** | your backend is Node and you want direct calls | `import { … } from "ai-commercial-studio/engine"` |
| **REST server** | any language, a separate render box, or a team server | `npm run studio` (`server/index.mjs`) |
| **Standalone app** | people use it directly (white-label it) | `http://127.0.0.1:4317` (`app/`) |

Projects created through the API also accept `narrate` (a Kokoro voice id such as `af_heart`, `am_michael`, `bf_emma`, `bm_george`) and `hookSlots` (`{product, pain, outcome, action, audience}`, used to write fresh hooks for automatic refreshes).

**Auto-refresh:** the server checks every 30 minutes (and 5 s after start). When a published project reaches the refresh cadence, it creates a linked remix (new hooks from the saved hook inputs, otherwise a 15 s cut or another look) and renders its previews, so they're waiting for review. Turn it off with `autoRefresh: false`.

Upload packs also contain a silent **hero loop** (`*-hero-loop.mp4`, the demo section only) for landing pages.

Everything runs locally: FFmpeg + headless Chrome (HyperFrames) on CPU, no paid or hosted generation services, no telemetry.

## Workspace

Code and data are separate. Data (inputs, compositions, renders, app data) lives in the **workspace**:

```
<workspace>/assets/user/…      inputs (uploads land in assets/user/uploads/YYYY-MM/)
<workspace>/projects/<id>/     generated HyperFrames compositions (editable)
<workspace>/outputs/<id>/      ad.mp4 / preview.mp4, QC report, contact sheet, pack/
<workspace>/studio-data/       app data: brand kits, projects, jobs, results, usage, license, settings
```

By default the workspace is the package folder. Set `ACS_WORKSPACE=/path` (before the engine is imported / the server starts) to keep each customer, tenant or test in its own folder.

## Node library

```js
import { screenBriefs, produce, exportPack, suggestHooks, analyzeVideo } from "ai-commercial-studio/engine";

// 1. Screen recording (or screenshots) → one brief per format/length/hook variant
const { briefs, analysis, colors } = screenBriefs({
  input: "assets/user/uploads/2026-12/demo.mp4",        // or a folder / list of screenshots
  name: "Acme", url: "acme.com",
  hooks: suggestHooks({ pain: "chasing invoices", outcome: "getting paid on time" }).slice(0, 2),
  callouts: [{ at: 6.6, text: "Send the invoice in one click" }], // seconds into the ORIGINAL recording
  aspects: ["9:16", "16:9"], durations: [15, 30],
  redact: [[290, 10, 340, 50]],                          // source pixels (or 0–1 fractions): blurred, follows the zoom
  narrate: { voiceId: "am_michael" },                    // local voice-over: hook, each step label at its moment, CTA
  // ripples: true (default) — click ripples where each action lands, detected from the recording
});

// 2. Render + QC (+ upload pack: named video, thumbnail, SRT, post copy, manifest)
for (const b of briefs) {
  const r = await produce(b, { quality: "final", pack: true, onProgress: (e) => console.log(e.step, e.projectId) });
  console.log(r.pass, r.video, r.pack);
}
```

Other exports: `analyzeVideo`, `analyzeImage`, `planEdit`, `directCamera`, `brandPalette`, `srcToOut` (analysis); `createAd`, `renderAd`, `verifyAd`, `validateBrief`, `loadBrief` (pipeline steps); `exportPack`, `PLACEMENTS`; `suggestHooks`, `FORMULAS`; `PLANS`, `entitlementsFor`, `applyPlan`; `TEMPLATES`, `ASPECTS`, `CATEGORIES`, `VERSION`.

Any template can be driven with a hand-written brief (see `briefs/*.example.json`); `produce()` validates it first and lists every problem.

## REST server

```bash
npm run studio                                    # http://127.0.0.1:4317, local only
ACS_HOST=0.0.0.0 ACS_PORT=8080 ACS_API_TOKEN=… ACS_WORKSPACE=/data/tenant-a npm run studio
```

With `ACS_API_TOKEN` set, every `/api` and `/files` call needs `Authorization: Bearer <token or scoped key>` (the web app asks for it once and keeps an HttpOnly session cookie). It is required to listen beyond this machine. Scopes, budgets, paid compute, webhooks and the SDK are in [COST_ARCHITECTURE.md](COST_ARCHITECTURE.md). Uploads are capped by `ACS_MAX_UPLOAD_MB` (default 500). Jobs are kept in a persistent queue (`studio-data/jobs.json`).

**Jobs.** Rendering, exports, packs and media analysis each run in their own process, so the server keeps answering. One render runs at a time, with one export beside it. Progress is a percentage. Cancelling stops the whole process tree. A local job that hits a problem is tried once more by itself; after that it is `failed` and `retry` runs it again, keeping videos that were already finished. After a crash or restart, unfinished local jobs go back in the queue and reuse the scenes already rendered; a job interrupted three times is given up. Paid provider jobs are never rerun by themselves: they end as failed and their credits are returned.

**Reviews.** Every distinct content of a project has a version number. A reviewer (`approve` scope) approves it, requests changes or rejects it; the last two need a reason. A version that was turned down cannot be rendered as a final until the project changes or a reviewer approves it after all. The last 10 previews of each video are kept for comparison.

| Method & path | Body | Returns |
|---|---|---|
| `GET /api/health` | | `{ok, version, workspace}` |
| `GET /api/config` | | product name, current plan + usage, all plans, templates, hook formulas, settings |
| `GET /api/dashboard` | | onboarding, weekly goal + streak, refresh queue, insights, next best actions, recent projects |
| `PUT /api/settings` | `{weeklyGoal, refreshDays, productName, onboardingDismissed, autoRefresh, requireApproval}` (the last needs the `approve` scope) | settings |
| `POST /api/uploads?name=file.mp4` | raw file bytes | `{path, kind, w, h, duration, idleSeconds \| palette}` |
| `GET/POST /api/brand-kits`, `PUT/DELETE /api/brand-kits/:id` | `{name, url, colors[4], cta, tagline, logo, disclosure{text,tag}, claims[]}` | kit(s) (402 when over plan) |
| `GET /api/openapi.json` | — | every endpoint and its scope, for code generators |
| `GET /api/flows`, `/api/flows/:id`, `/api/flows/steps` | — | flows, one flow with the state of each step, the steps there are: [FLOWS.md](FLOWS.md) |
| `POST /api/flows`, `PUT` / `DELETE /api/flows/:id` | `{name, steps, links}` or `{starter}` | the flow |
| `POST /api/flows/:id/run`, `/cancel` | `{confirmed?}` | starts it (202) or stops it |
| `GET /api/film/options` | — | scene types, worlds, shots, simulations, limits |
| `POST /api/film/concepts` | `{name, pain?, outcome?, points?, facts?, science?, model?, seconds?, useLocalModel?}` | `{concepts: [{id, film, score, checks, claims}], director}` |
| `POST /api/film/voice` | `{text, voice}` | `{seconds, url}`: one spoken line, made on this machine |
| `POST /api/film/sound` | `{film, aspect?, brandKitId?}` | `{seconds, url}`: the whole sound of an unsaved film, as a render would mix it; `url` is null for a silent film |
| `POST /api/film/live` | `{film, aspect?, brandKitId?, spoken?}`: `spoken` is `{scene id: seconds}` of voice lines already made, to time the captions | `{url, width, height, seconds, unconfirmed}`: a page that plays the unsaved film |
| `POST /api/projects` with `film` | `{name, film: {look, scenes, assets: [{role, path}], claims}, aspects}` | a film project; `claims` are the statements the owner confirms |
| `PATCH /api/projects/:id` with `edits` | `{edits: [{op: "trim", id: "s2", dur: 3}]}` | the film with the edits applied, as a new version |
| `POST /api/hooks/suggest` | `{product, pain, outcome, action, audience}` | `[{id, angle, lines, accent}]` |
| `GET/POST /api/projects`, `GET/PATCH/DELETE /api/projects/:id` | `{name, inputs[], brandKitId, hooks[], callouts[], aspects[], durations[], background, frame, redact[], benefitLine, cta}` | project (with `briefIds`, analysis, palette) |
| `POST /api/projects/:id/render` | `{quality: "preview"\|"final"}` | `202 {id, count, remaining}` (402 over plan; the same request twice is one job) |
| `POST /api/projects/:id/remix` | `{hooks?, aspects?, durations?, background?, frame?, name?}` | new linked project |
| `POST /api/projects/:id/approve` | | signs off this exact version (`approve` scope); 409 if its previews are missing, failed or out of date |
| `POST /api/projects/:id/review` | `{decision: "approve"\|"request_changes"\|"reject", reasons[], note}` | the decision (`approve` scope); reasons from `GET /api/review-reasons` |
| `GET /api/projects/:id/history`, `/versions`, `/compare?a=1&b=2` | | decisions and changes; version list; what changed, with both previews |
| `GET/POST /api/projects/:id/comments`, `PATCH/DELETE /api/comments/:id` | `{briefId, time, text}`; `{resolved}` | comments at a second of the video |
| `GET /api/notifications`, `POST /api/notifications/read` | `{ids?}` | `{unread, items, active}` |
| `GET /api/exports/:briefId` | | every size and platform format: ready, possible, or why not ([EXPORTS.md](EXPORTS.md)) |
| `POST /api/exports/:briefId/:preset` | | `202 {id}` (a job), or the file if it is current; `?wait=1` waits. `720p` waits unless `?background=1` |
| `POST /api/projects/:id/publish` | `{date?}` | starts its refresh clock |
| `POST /api/projects/:id/seen` | | marks an auto-prepared refresh as reviewed |
| `POST /api/packs/:briefId?quality=final` | | upload pack files |
| `POST /api/jobs/:id/cancel`, `/retry` | | stops a job; runs a failed or cancelled one again |
| `GET /api/capabilities` | | hardware, tools, models, safe preset |
| `GET /api/jobs`, `GET /api/jobs/:id` | | status, progress `{index,total,projectId,step,percent}`, results. `?active=1` lists only open jobs |
| `POST /api/performance` | CSV text (Meta/TikTok/Google exports work) | insights: winners, by format, by hook angle, totals; each import is kept (last 24) for fatigue detection |
| `GET /api/performance` | | insights from the last import |
| `POST /api/produce` | `{brief, quality}` | `202 {id}`: any template, your own brief |
| `GET /files/outputs/…`, `/files/assets/user/uploads/…` | | videos (range requests), posters, packs |

## Promises need a yes

Saving a project, a remix with new hooks or a brand kit is refused with 400 when its words promise something not confirmed yet (earnings, money, guarantees, health, praise from others, "best", measured results). The answer holds `unconfirmed: [lines]` and `reasons: {line: why}`. Show them to a person, then send the same request again with `confirmed: [lines]`; never confirm them automatically. Projects saved before still render. The rules (`app/claims.mjs`) know English wording only. Ads made from the command line are not stopped: `STORYBOARD.md` lists "Promises to check".

## Plans and licensing (commercial edition)

`engine/plans.mjs` holds the plan table (Free, Creator, Pro, Team): final renders per month, watermark, brand kits, hook variants and formats per render, seats. The server reads the active plan from `studio-data/license.json` (`{"plan": "pro"}`); your billing system or licence server writes that file (or call `applyPlan()` yourself). Buying a plan is not built; Paystack covers credit packs only. Previews are always unlimited.

## White-label

`PUT /api/settings {"productName": "YourBrand Video"}` renames the app; the watermark text is in `PLANS.free.watermark`. The app is plain HTML/CSS/JS in `app/` with no build step.
