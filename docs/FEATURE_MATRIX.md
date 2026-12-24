# Feature completion matrix

Against `ad_engine_cost_architecture.md`. **Done** = built and covered by a test or a measured run. **Partial** = works with the stated limit. **Not built** = not there; no placeholder pretends otherwise.

## Free, local production

| Item | Status | Notes |
|---|---|---|
| Commercial, software walkthrough, educational video with networking off | Done | `npm run acceptance:offline`, results in BENCHMARKS.md |
| Motion graphics, product reveals, device mock-ups, process diagrams | Done | 10 templates |
| Local narration, captions, mixing, brand kits | Done | Captions are timed per line from the script and spread over its words; they are not word-aligned by transcription |
| Aspect ratios 16:9, 9:16, 1:1, 4:5 | Done | |
| 720p / 1080p export | Done | "Make 720p copy" in the app, or `npm run export:720 -- <id>`, scales the finished video |
| 4K | Not built | Off until benchmarked, as the spec asks |
| Deterministic director | Done | |
| Local language model (Ollama) | Partial | `directWithModel()` lets a local model choose among the rules' own hooks and benefit order. Tested against a stand-in server, not a real model |
| Capability detection, one heavy job, bounded queue, cancellation, clean-up, clear errors | Done | |
| Resumable jobs | Partial | A restarted server re-queues the job; finished scenes come from the cache, the interrupted scene starts again |
| Local-only mode, no silent model downloads | Done | The switch covers providers and webhooks; rendering itself was verified with networking off |
| Scene cache, narration cache | Done | |
| Low-memory handling | Partial | Worker count follows free memory and very low memory is refused with a message; not tested on a low-memory laptop |
| Scene editing / storyboard UI | Partial | Storyboard file, contact sheets and HyperFrames preview; no timeline editor in the app |
| 3D product films from a `.glb` model | Done | Turntable and exploded view with labelled parts, on the CPU. Compressed models (Draco, Meshopt, KTX2) are refused with a message |
| Blender, physics, maps | Not built | |
| Background removal | Done | U2-Net small, local, after `npm run models:cutout`. Edges are soft on hair and glass, so check each result |
| whisper.cpp | Not built | Detected only; needed only for narration you recorded yourself |
| Media licences | Done | Rights are required per file; non-commercial licences are refused; a credits file is written for licences that ask for one. It reads what you state, it cannot verify it |

## Premium and money

| Item | Status | Notes |
|---|---|---|
| Entitlements | Done | Free / Creator / Pro / Team limits; the plan is set by a local file |
| Quote, approval, reservation, settlement, refunds, reconciliation | Done | Simulated costs, plus one real worker process on this machine |
| $100 owner cap, category and provider caps, alerts, customer wallets | Done | Alerts are recorded, not emailed |
| Provider adapter, on-demand worker | Partial | Real adapter and worker, tested on this machine only; no cloud host used |
| GPU rendering / hardware encoding | Not built | No GPU here to build or measure it on |
| Payments | Partial | Orders, signed webhooks (Paystack format), exact-amount check, refunds. No account is connected and it has not run against Paystack itself |
| Generative video, image generation, avatars, voice cloning, paid AI director | Not built | Each needs a paid provider and your approval |
| Cloud storage, download links | Not built | Nothing is stored in a cloud |
| API, SDK, scoped keys, signed webhooks | Done | |
| Team sign-off | Done | With `requireApproval` on, finals wait for a key with the `approve` scope, for that exact version. Buttons in the app; there is no comment or reject step |
| Shared libraries, user accounts | Not built | |
| Long-form, chapter-level jobs | Not built | Videos are limited to 60 s |

## Other

| Item | Status | Notes |
|---|---|---|
| Tenant isolation | Done | One workspace and server per tenant |
| Secret redaction | Done | Error messages and provider errors |
| Fashion and Documentary studios | Not built | |
| TorchForge compatibility | Done | Its payments system is used here: [TORCHFORGE.md](TORCHFORGE.md) |
| TorchGrowth, Learnova, Fashion IQ, TalkLift | Partial | The SDK is ready; nothing was changed in those apps |
| Benchmarks on your laptop | Not done | Measured in the build container; run `npm run acceptance` on yours |
