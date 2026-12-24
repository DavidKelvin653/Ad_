# Benchmarks — acceptance run (final) — 2026-12-24 00:33 UTC

- Network reachable during the run: **no — networking disabled**
- API credentials: no video or AI service credentials were present. The environment held 4 of the build session's own tokens (GitHub, cloud, messaging), which nothing uses. A later preview-quality run passed with all of them removed
- Machine: Intel(R) Xeon(R) Processor @ 2.10GHz, 4 cores, 15.7 GB RAM, GPU: none (measured in the build container, not on your laptop)

| Production | Template | Format | Duration | Narration lines | Captions | QC | Wall time | Peak memory | Size |
|---|---|---|---|---|---|---|---|---|---|
| accept-commercial-16x9 | product-commercial | 16:9 1920x1080 | 15s / 15s | 0 | — | PASS | 49.3s | 4405 MB | 5.88 MB |
| accept-educational-16x9 | explainer | 16:9 1920x1080 | 22s / 22s | 7 | SRT | PASS | 61.1s | 4281 MB | 2.5 MB |
| accept-educational-9x16 | explainer | 9:16 1080x1920 | 22s / 22s | 7 | SRT | PASS | 51.9s | 4258 MB | 2.57 MB |
| accept-software-9x16 | screencast | 9:16 1080x1920 | 18s / 18s | 3 | SRT | PASS | 76s | 5909 MB | 8.93 MB |

Scene cache after editing steps[0].text: reused intro, facts, cta; re-rendered steps; 30.5s (QC PASS).

Representative frames: outputs/accept-commercial-16x9/qc/contact-sheet.jpg, outputs/accept-educational-16x9/qc/contact-sheet.jpg, outputs/accept-educational-9x16/qc/contact-sheet.jpg, outputs/accept-software-9x16/qc/contact-sheet.jpg

Wall time includes brief creation, narration (cached after the first run), the HyperFrames check, rendering and QC. Peak memory is the resident set of the whole process tree (Node + renderer + Chrome workers). Re-run with `npm run acceptance:offline` on your own machine for your numbers.
