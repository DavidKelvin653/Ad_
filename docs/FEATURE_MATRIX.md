# Feature completion matrix

Against `ad_engine_cost_architecture.md`. **Done** = built and covered by a test or a measured run. **Partial** = works with the stated limit. **Not built** = not there; no placeholder pretends otherwise.

## Free, local production

| Item | Status | Notes |
|---|---|---|
| Commercial, software walkthrough, educational video with networking off | Done | `npm run acceptance:offline`, results in BENCHMARKS.md |
| Motion graphics, product reveals, device mock-ups, process diagrams | Done | 10 templates |
| Local narration, captions, mixing, brand kits | Done | Captions are timed per line from the script and spread over its words; they are not word-aligned by transcription |
| Aspect ratios 16:9, 9:16, 1:1, 4:5 | Done | |
| 720p / 1080p export | Done | In the app, or `npm run export:720 -- <id>` |
| 4K | Done | A real 4K render, for 16:9, 9:16 and 1:1. Refused with a reason when memory or disk is short; not available for 4:5. Measured in [EXPORTS.md](EXPORTS.md) |
| TikTok, Instagram, YouTube and Facebook formats | Done | Each file is measured after encoding. Not uploaded to any platform, so acceptance by them is untested ([EXPORTS.md](EXPORTS.md)) |
| Deterministic director | Done | |
| Local language model (Ollama) | Partial | `directWithModel()` lets a local model choose among the rules' own hooks and benefit order. Tested against a stand-in server, not a real model |
| Capability detection, one heavy job, bounded queue, cancellation, clean-up, clear errors | Done | |
| Progress, cancel, retry, recovery | Done | Tested by killing the server mid-render: nothing keeps running and the next start finishes the job. The interrupted scene starts again |
| Local-only mode, no silent model downloads | Done | The switch covers providers and webhooks; rendering itself was verified with networking off |
| Speaking styles, expressive voice | Done | Expressive voice after `npm run models:expressive` (1 GB, free, 2.5 GB of free memory); English only |
| Scene cache, narration cache | Done | |
| Low-memory handling | Partial | Worker count follows free memory and very low memory is refused with a message; not tested on a low-memory laptop |
| Scene editing / storyboard UI | Done | Films have a full timeline editor and editing by sentences; the fixed templates have a storyboard file and contact sheets |
| 3D product films from a `.glb` model | Done | Turntable and exploded view with labelled parts, on the CPU. Compressed models (Draco, Meshopt, KTX2) are refused with a message |
| Guided tours of a product or a screenshot; piles of messages | Done | The camera follows the voice by estimated word times, not by listening to the recording |
| Physics | Done | Exact formulas for orbits, waves, projectile and pendulum. Falling things, dominoes and a ball against a wall are simulated with cannon-es: believable, not engineering-grade; your own 3D model can take part as a simple box or cylinder; no liquids or cloth |
| Maps | Done | Globe with routes, places and coloured countries, by sentence; borders from Natural Earth, no streets or satellite pictures |
| Words behind a person; speed ramps | Done | Best with a person close to the camera; a logo cannot go behind a person |
| Blender | Done | Products, photos, labels on a box, can or bottle, phone and laptop screens, 3D logos and opened products filmed with ray-traced light in eight places, with splash, cloth or mist, on this computer, after a free download ([FILM.md](FILM.md)). Slow without a graphics card; the use of a graphics card is built but was never run on one |
| Background removal | Done | U2-Net small, local, after `npm run models:cutout`. Edges are soft on hair and glass, so check each result |
| Hearing words in your clips | Done | Whisper through faster-whisper, fetched on request (260 MB); captions still mishear words. whisper.cpp is detected only |
| Media licences | Done | Rights are required per file; non-commercial licences are refused; a credits file is written for licences that ask for one. It reads what you state, it cannot verify it |

### Films
See [FILM.md](FILM.md) and [HARDWARE.md](HARDWARE.md).

| Item | Status | Notes |
|---|---|---|
| Cinematic 3D shots, generated worlds, effects | Done | Slow without a graphics card |
| Science animations and graphs | Done | Six simulations, checked against their equations |
| Creative direction | Done | Rules, not AI. The optional local-model choice is tested with a stand-in only |
| Timeline editor with live picture | Done | One row of scenes, up to four pictures or videos on top of each; volume, noise and music per scene, no waveform editing |
| Flows: steps joined on a canvas, run again for every ad | Done | Films only; no loops or timers: [FLOWS.md](FLOWS.md) |
| Profiles for 4, 8, 16, 32 GB | Partial | 32 GB is an estimate; no real 4 or 8 GB computer was used, only enforced limits |
| Full playback and sound check | Done | Measures the file; it cannot judge taste |

## Premium and money

| Item | Status | Notes |
|---|---|---|
| Entitlements | Done | Free / Creator / Pro / Team limits; the plan is set by a local file |
| Quote, approval, reservation, settlement, refunds, reconciliation | Done | Simulated costs, plus one real worker process on this machine |
| $100 owner cap, category and provider caps, alerts, customer wallets | Done | Alerts are recorded, not emailed |
| Provider adapter, on-demand worker | Partial | Real adapter and worker, tested on this machine only; no cloud host used |
| Hardware encoding | Partial | Built with a real test encode and CPU fallback; never run on a graphics card: [HARDWARE.md](HARDWARE.md) |
| Paystack credit purchases | Partial | Test-mode checkout, server-side verification, signed webhooks, refunds, each payment credited once. Tested against a local stand-in only; it has not run against Paystack itself. Live keys are refused until it has |
| Credit statement, holds returned after failure, cancel or crash | Done | |
| Generative video, image generation, avatars, voice cloning, paid AI director | Not built | Each needs a paid provider and your approval |
| Cloud storage, download links | Not built | Nothing is stored in a cloud |
| API, SDK, scoped keys, signed webhooks | Done | |
| Team sign-off | Done | Approve, request changes or reject with reasons; comments at a second of the video; history; version comparison. A copy of a turned-down video stays turned down; decisions made before this was added do not follow copies |
| Notifications | Partial | In the app, on the device while a tab is open, and signed webhooks. No email or SMS: those need an outside service |
| Shared libraries, user accounts | Not built | |
| Long films with chapters | Done | Films up to 10 minutes and 120 scenes, chapters in the file and the upload pack; other templates up to 60 s. A 9:40 preview of 58 clips took about 5 minutes here with 23 scenes already in the cache |

## Other

| Item | Status | Notes |
|---|---|---|
| Tenant isolation | Done | One workspace and server per tenant |
| Secret redaction | Done | Error messages and provider errors |
| Fashion and Documentary studios | Partial | Whole styles by one sentence, and story forms for your own pictures and clips ([FILM.md](FILM.md)). No virtual try-on, models or generated clothes: those need generative AI |
| TorchForge compatibility | Done | Its payments system is used here: [TORCHFORGE.md](TORCHFORGE.md) |
| TorchGrowth, Learnova, Fashion IQ, TalkLift | Partial | The SDK is ready; nothing was changed in those apps |
| Benchmarks on your laptop | Not done | Measured in the build container; run `npm run acceptance` on yours |
