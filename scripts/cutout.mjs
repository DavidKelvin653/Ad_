#!/usr/bin/env node
// npm run cutout -- assets/user/photo.jpg   → assets/user/cutouts/<name>.png (transparent), all on this computer
import { cutout } from "../adapters/media/cutout.mjs";
if (!process.argv[2]) { console.error("usage: npm run cutout -- assets/user/photo.jpg"); process.exit(2); }
try { const r = cutout(process.argv[2]); console.log(r.untouched ? `already transparent: ${r.path}` : `${r.path}  (subject covers ${(r.coverage * 100).toFixed(0)}% of the photo; check the edges)`); if (r.warning) console.log(`! ${r.warning}`); } catch (e) { console.error(`Error: ${e.message}`); process.exit(1); }
