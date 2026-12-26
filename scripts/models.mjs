#!/usr/bin/env node
// Explicit model downloads for the terminal; the app offers the same under Account → Set-up (engine/setup.mjs).
//   npm run models:voice       seven Kokoro voices (~350 MB, Apache-2.0) and the private Python they need
//   npm run models:expressive  two expressive voices (~1 GB, MIT); goes on where it stopped
//   npm run models:hearing     hears words in clips, for captions and cuts (~260 MB, MIT)
//   npm run models:sharper     mishears less (~490 MB, MIT); needs models:hearing
//   npm run models:person      finds the person in a clip, to change what is behind them (26 MB, Apache-2.0)
//   npm run models:cutout      U2-Net small segmentation model (4.6 MB, Apache-2.0)
import { installPart } from "../engine/setup.mjs";
import { download } from "./lib/download.mjs";
import { CUTOUT_MODEL, cutoutReady } from "../adapters/media/cutout.mjs";

const what = process.argv[2] || "voice";
try {
  if (["voice", "expressive", "hearing", "sharper", "person"].includes(what)) {
    let last = ""; await installPart(what, { onProgress: ({ percent, step }) => { const s = step.replace(/\d+ of/, "of"); if (s !== last || percent % 10 === 0) console.log(`  ${percent}% ${step}`); last = s; } });
    console.log("Ready.");
  } else if (what === "cutout") {
    await download({ ...CUTOUT_MODEL }); console.log(cutoutReady() ? "Ready." : "The model is here, but the voice tools (a private Python) are missing: npm run models:voice");
  } else { console.error("usage: npm run models:voice | npm run models:expressive | npm run models:hearing | npm run models:sharper | npm run models:person | npm run models:cutout"); process.exit(2); }
} catch (e) { console.error(e.message); process.exit(1); }
