# Feature completion matrix

Against `ad_engine_cost_architecture.md`. **Done** = built and covered by a test or a measured run. **Partial** = works with the stated limit. **Not built** = not there; no placeholder pretends otherwise.

## Free, local production

| Item | Status | Notes |
|---|---|---|
| Commercial, software walkthrough, educational video with networking off | Done | `npm run acceptance:offline`, results in BENCHMARKS.md |
| Motion graphics, product reveals, device mock-ups, process diagrams | Done | 9 templates |
| Local narration, captions, mixing, brand kits | Done | Captions are timed per line from the script and spread over its words; they are not word-aligned by transcription |
| Aspect ratios 16:9, 9:16, 1:1, 4:5 | Done | |
| 720p / 1080p export | Partial | 1080p finals and half-size previews. No separate 720p final |
| 4K | Not built | Off until benchmarked, as the spec asks |
| Deterministic director | Done | |
| Local language model (Ollama) | Not built | Detected only; the director never calls it |
| Capability detection, one heavy job, bounded queue, cancellation, clean-up, clear errors | Done | |
| Resumable jobs | Partial | A restarted server re-queues the job; finished scenes come from the cache, the interrupted scene starts again |
| Local-only mode, no silent model downloads | Done | The switch covers providers and webhooks; rendering itself was verified with networking off |
| Scene cache, narration cache | Done | |
| Low-memory handling | Partial | Worker count follows free memory and very low memory is refused with a message; not tested on a low-memory laptop |
| Scene editing / storyboard UI | Partial | Storyboard file, contact sheets and HyperFrames preview; no timeline editor in the app |
| 3D scenes (Three.js, Blender), physics, maps | Not built | |
| Background removal (rembg), whisper.cpp | Not built | Detected only |

## Premium and money

| Item | Status | Notes |
|---|---|---|
| Entitlements | Done | Free / Creator / Pro / Team limits; the plan is set by a local file |
| Quote, approval, reservation, settlement, refunds, reconciliation | Done | Simulated costs, plus one real worker process on this machine |
| $100 owner cap, category and provider caps, alerts, customer wallets | Done | Alerts are recorded, not emailed |
| Provider adapter, on-demand worker | Partial | Real adapter and worker, tested on this machine only; no cloud host used |
| GPU rendering / hardware encoding | Not built | No GPU here to build or measure it on |
| Payments | Not built | Wallet credit requires a server-side "verified" call; no processor connected |
| Generative video, image generation, avatars, voice cloning, paid AI director | Not built | Each needs a paid provider and your approval |
| Cloud storage, download links | Not built | Nothing is stored in a cloud |
| API, SDK, scoped keys, signed webhooks | Done | |
| Team approvals, shared libraries, roles | Not built | |
| Long-form, chapter-level jobs | Not built | Videos are limited to 60 s |

## Other

| Item | Status | Notes |
|---|---|---|
| Tenant isolation | Done | One workspace and server per tenant |
| Secret redaction | Done | Error messages and provider errors |
| Fashion and Documentary studios | Not built | |
| TorchForge compatibility | Not evaluated | No such repository in the account. TorchGrowth (Next.js) can use the SDK; nothing was changed in it |
| Benchmarks on your laptop | Not done | Measured in the build container; run `npm run acceptance` on yours |
