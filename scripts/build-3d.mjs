#!/usr/bin/env node
// Bundle Three.js + the 3D stage into one offline file. Three's uses of Math.random (ids only), the wall clock and
// its free-running loop are replaced, so a frame depends on timeline time alone.
import { build } from "esbuild";
import fs from "node:fs";
await build({
  entryPoints: ["templates/model-3d/stage.src.mjs"], outfile: "templates/model-3d/stage.min.js",
  bundle: true, minify: true, format: "iife", target: "chrome110", legalComments: "inline",
  inject: ["templates/model-3d/deterministic.mjs"], define: { "Math.random": "acsRandom", "performance.now": "acsNow" },
  plugins: [{ name: "no-free-running-loop", setup(b) { b.onLoad({ filter: /three\/(build|src|examples)\/.*\.js$/ }, (a) => ({ loader: "js", contents: fs.readFileSync(a.path, "utf8").replace(/\b\w+\.requestAnimationFrame\([^)]*\)/g, "0").replace(/\bperformance\s*\.\s*now\b/g, "performance.now") })); } }],
});
const out = fs.readFileSync("templates/model-3d/stage.min.js", "utf8");
for (const bad of ["Math.random", "performance.now", "requestAnimationFrame", "Date.now"]) if (out.includes(bad)) { console.error(`${bad} is still in the bundle`); process.exit(1); }
console.log(`stage.min.js ${(out.length / 1e3).toFixed(0)} KB, no wall clock, no unseeded randomness`);
