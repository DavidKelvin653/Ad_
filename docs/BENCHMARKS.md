# Benchmarks — acceptance run (final) — 2026-12-24 03:17 UTC

- Network reachable during the run: **no — networking disabled**
- API credentials available to the run: **none** (12 credential-like variables removed from the environment first)
- Machine: Intel(R) Xeon(R) Processor @ 2.10GHz, 4 cores, 15.7 GB RAM, GPU: none (measured in the build container, not on your laptop)

| Production | Template | Format | Duration | Narration lines | Captions | QC | Wall time | Peak memory | Size |
|---|---|---|---|---|---|---|---|---|---|
| accept-3d-16x9 | model-3d | 16:9 1920x1080 | 18s / 18s | 0 | — | PASS | 134.9s | 4529 MB | 2.46 MB |
| accept-3d-9x16 | model-3d | 9:16 1080x1920 | 18s / 18s | 0 | — | PASS | 132.4s | 4487 MB | 2.34 MB |
| accept-commercial-16x9 | product-commercial | 16:9 1920x1080 | 15s / 15s | 0 | — | PASS | 54.9s | 4457 MB | 5.88 MB |
| accept-educational-16x9 | explainer | 16:9 1920x1080 | 22s / 22s | 7 | SRT | PASS | 56.1s | 4291 MB | 2.5 MB |
| accept-educational-9x16 | explainer | 9:16 1080x1920 | 22s / 22s | 7 | SRT | PASS | 56.3s | 4306 MB | 2.57 MB |
| accept-software-9x16 | screencast | 9:16 1080x1920 | 18s / 18s | 3 | SRT | PASS | 78.4s | 5957 MB | 8.91 MB |

Scene cache after editing steps[0].text: reused intro, facts, cta; re-rendered steps; 29.2s (QC PASS).

Representative frames: outputs/accept-3d-16x9/qc/contact-sheet.jpg, outputs/accept-3d-9x16/qc/contact-sheet.jpg, outputs/accept-commercial-16x9/qc/contact-sheet.jpg, outputs/accept-educational-16x9/qc/contact-sheet.jpg, outputs/accept-educational-9x16/qc/contact-sheet.jpg, outputs/accept-software-9x16/qc/contact-sheet.jpg

Wall time includes brief creation, narration (cached after the first run), the HyperFrames check, rendering and QC. Peak memory is the resident set of the whole process tree (Node + renderer + Chrome workers). Re-run with `npm run acceptance:offline` on your own machine for your numbers.
