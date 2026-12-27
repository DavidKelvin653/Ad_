# Rendering on small and large computers

The studio reads the memory it may use (container limits included) and picks a profile. Override: `ACS_MEMORY_PROFILE=4|8|16|32`.

| Profile | Parallel browsers | Film effects | Piece length | Basis |
|---|---|---|---|---|
| 4 GB | 1, low-memory mode | lite | 6 s | measured under a memory limit |
| 8 GB | 2 | standard | 10 s | measured under a memory limit |
| 16 GB | 3 (films 2) | standard | 15 s | measured here |
| 32 GB | 6 (films 4) | full | 30 s | **estimated**, never run |

Peak memory of the render, 1080p, on 4 CPU cores without a graphics card: ordinary page 540 MB with 1 browser, 1248 with 2, 1577 with 3; film 662 MB with 1 (low-memory), 1297 with 2; 4K film 1255 MB with 1. Your system and other programs come on top. During a render a guard watches free memory; when it runs short the piece is stopped and retried with fewer browsers.

| Technique | Verdict |
|---|---|
| Scene cache, incremental rendering (`--cache`) | Used. Only changed scenes are drawn again; a film's scenes can also be moved: a reordered film took 0.9 s instead of 64.7 s, with all 186 frames identical |
| Fast lane for footage (`engine/fastlane.mjs`) | Used for films in previews, finals and 4K, not with a graphics card's encoder. Where clips fill the frame, the page draws only what lies on them, once per state that differs, and FFmpeg does the footage: cuts, moving crops, speed, fades through black or white, dissolves between clips, light, contrast, colour, warmth, mirroring and zooms. A 12 s vertical clip with word-by-word captions: 13 s instead of 35 s here; every kind of scene is at least 98.5% alike the normal render on real footage. Sharpened, blurred or turned clips, a second video in a corner, high-dynamic-range footage and everything else it cannot draw exactly go the normal way. `ACS_FAST_FOOTAGE=off` turns it off |
| Checking while drawing | Used with 2 or more browsers. The page check runs beside the drawing and stops it when it finds an error. Its advice-only pass (still, blank and silent stretches), two thirds of its time, is left out: the finished file is measured for those. `ACS_CHECK_FIRST=1` puts the check first again |
| Short pieces | Used. A long scene is drawn in pieces, so little is lost when one must be retried |
| Proxy previews | Used. Previews read smaller copies of large media; originals are never touched |
| Hardware encoding | Optional: `render.gpu: true` or `ACS_HARDWARE_ENCODING=1`. Every encoder is tried on a real clip first and the CPU takes over when it fails. **No graphics card was available here, so only the fallback is proven** |
| Tiled rendering | Tried and rejected: one tile of a 4K film took 1109 MB against 1255 MB for the whole picture, and four tiles take about four times as long |

Film finals have a peak rate limit of 16 Mbit/s per piece (4K: 50), because moving grain otherwise takes about 60. A 22.5 s film came out at 56 MB, about 20 Mbit/s over the whole file. It took 8.9 minutes to render here on 4 CPU cores without a graphics card.

After each render the file is decoded from start to end: picture size, frame rate, length, missing or frozen frames, black stretches, flashes, sound present, loudness, clipping, silence and picture/sound lengths (`engine/playback.mjs`, also `node engine/playback.mjs <file>`).
