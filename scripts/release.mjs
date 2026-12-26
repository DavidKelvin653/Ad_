#!/usr/bin/env node
// Builds the downloads for people without Node, npm or a terminal: one archive per system, in outputs/release/.
//   npm run release                       all four systems
//   npm run release -- linux-x64          one of them
// Only what is named here goes in. Campaigns, own projects, own media, app data and notes never do, and the build stops when it finds a private word.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { PKG_ROOT } from "./lib/brief.mjs";
import { download } from "./lib/download.mjs";
import { notices, bundled } from "./notices.mjs";

const NODE = "v24.24.0", NODE_FILES = {
  "win32-x64": ["win-x64.zip", "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"], "darwin-arm64": ["darwin-arm64.tar.gz", "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14"],
  "darwin-x64": ["darwin-x64.tar.gz", "584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272"], "linux-x64": ["linux-x64.tar.gz", "dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937"],
};
const NAMES = { "win32-x64": "windows", "darwin-arm64": "mac-apple-chip", "darwin-x64": "mac-intel", "linux-x64": "linux" };
// what goes in: whole folders and single files
const FOLDERS = ["app", "server", "engine", "adapters", "templates", "sdk", "config", "desktop", "assets/demo", "scripts/lib"];
const FILES = ["scripts/create-ad.mjs", "scripts/render-ad.mjs", "scripts/verify-ad.mjs", "scripts/ad-all.mjs", "scripts/models.mjs"];
const LEAVE = /(^|\/)(__pycache__|\.derived|\.DS_Store|node_modules)(\/|$)|\.test\.mjs$/;
const PRIVATE = /systeme|sa0286|affiliate_id|@gmail\.com|BEGIN (RSA |EC )?PRIVATE KEY|sk_(live|test)_[A-Za-z0-9]{8}/i;
const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "package.json"), "utf8")), OUT = path.join(PKG_ROOT, "outputs", "release"), CACHE = path.join(PKG_ROOT, ".cache", "release");
const run = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1e8, ...opts }); if (r.status !== 0) throw new Error(`${cmd} ${args[0]} failed: ${(r.stderr || r.error?.message || r.stdout || "").slice(-1500)}`); return r.stdout; };
const all = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => { const f = path.join(dir, e.name); return e.isDirectory() ? all(f, base) : [path.relative(base, f).split(path.sep).join("/")]; });

async function nodeRuntime(system, to) {
  const [name, sha256] = NODE_FILES[system], base = `node-${NODE}-${name}`, file = path.join(CACHE, base), url = `https://nodejs.org/dist/${NODE}/${base}`;
  if (!fs.existsSync(file)) { const r = await fetch(url, { method: "HEAD" }); await download({ url, file, sha256, size: Number(r.headers.get("content-length")) }); }
  if (createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== sha256) throw new Error(`${base} does not match its fingerprint`);
  const top = base.replace(/\.(zip|tar\.gz)$/, ""), win = system.startsWith("win32"), inside = win ? [`${top}/node.exe`, `${top}/LICENSE`] : [`${top}/bin/node`, `${top}/LICENSE`], tmp = fs.mkdtempSync(path.join(CACHE, "node-"));
  win ? run("unzip", ["-q", file, ...inside, "-d", tmp]) : run("tar", ["-xzf", file, "-C", tmp, ...inside]);
  fs.mkdirSync(to, { recursive: true }); for (const f of inside) fs.copyFileSync(path.join(tmp, f), path.join(to, path.basename(f))); if (!win) fs.chmodSync(path.join(to, "node"), 0o755); fs.rmSync(tmp, { recursive: true });
}

function libraries(system, to) {
  const [os, cpu] = system.split("-"); for (const f of ["package.json", "package-lock.json"]) fs.copyFileSync(path.join(PKG_ROOT, f), path.join(to, f));
  run("npm", ["ci", "--omit=dev", "--ignore-scripts", `--os=${os}`, `--cpu=${cpu}`, ...(os === "linux" ? ["--libc=glibc"] : []), "--no-audit", "--no-fund"], { cwd: to, shell: process.platform === "win32" });
  fs.rmSync(path.join(to, "package-lock.json")); const nm = path.join(to, "node_modules"), cut = (p) => fs.rmSync(path.join(nm, p), { recursive: true, force: true });
  // HyperFrames brings its own editor and copies of GSAP, whose licence does not suit a public animation tool; rendering needs neither
  cut("hyperframes/dist/studio"); cut("hyperframes/dist/vendor/npm/gsap@3.14.2"); cut("hyperframes/dist/vendor/npm/gsap@3.15.0"); cut("hyperframes/dist/skills"); cut(".package-lock.json");
  for (const x of ["sharp-wasm32", ...(os === "linux" ? ["sharp-linuxmusl-x64", "sharp-libvips-linuxmusl-x64"] : [])]) cut(`@img/${x}`); // for other systems
  for (const f of fs.readdirSync(path.join(nm, "@fontsource"))) for (const x of fs.readdirSync(path.join(nm, "@fontsource", f, "files"))) if (!/-latin(-ext)?-/.test(x) || !x.endsWith(".woff2")) cut(`@fontsource/${f}/files/${x}`);
  for (const f of all(nm)) if (/\.(map|d\.ts|d\.mts|d\.cts|md|markdown)$/i.test(f) && !/licen[cs]e|notice|copying/i.test(f)) fs.rmSync(path.join(nm, f));
  // the package description of a public app names no private project
  fs.writeFileSync(path.join(to, "package.json"), JSON.stringify({ name: pkg.name, version: pkg.version, type: "module", private: true, license: pkg.license, exports: pkg.exports, dependencies: pkg.dependencies }, null, 2));
}

/** Every file of ours that goes in. Throws when one holds a private word. */
export function releaseFiles() {
  const known = new Set(run("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: PKG_ROOT }).split("\0"));
  const files = [...FOLDERS.flatMap((d) => all(path.join(PKG_ROOT, d)).map((f) => `${d}/${f}`)), ...FILES].filter((f) => known.has(f) && !LEAVE.test(f));
  for (const f of files) { const found = f.endsWith("yunet/LICENSE") ? null : PRIVATE.exec(f) || (/\.(png|jpg|mp4|glb|npz|woff2|wav)$/i.test(f) ? null : PRIVATE.exec(fs.readFileSync(path.join(PKG_ROOT, f), "utf8"))); if (found) throw new Error(`${f} contains a private word (${found[0].slice(0, 8)}…): nothing was built`); }
  return files;
}

export async function release(system) {
  if (!NODE_FILES[system]) throw new Error(`system: one of ${Object.keys(NODE_FILES).join(", ")}`);
  const work = path.join(OUT, `.${system}`), top = path.join(work, "AI Commercial Studio"), to = path.join(top, "files"); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true }); fs.mkdirSync(CACHE, { recursive: true });
  for (const f of releaseFiles()) { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.copyFileSync(path.join(PKG_ROOT, f), path.join(to, f)); }
  libraries(system, to); await nodeRuntime(system, path.join(to, "runtime"));
  fs.writeFileSync(path.join(to, "app/THIRD_PARTY_NOTICES.txt"), notices(path.join(to, "node_modules"), { also: bundled() }));
  const start = { win32: ["Start Studio.cmd", "start.cmd"], darwin: ["Start Studio.command", "start.command"], linux: ["start-studio.sh", "start.sh"] }[system.split("-")[0]];
  fs.copyFileSync(path.join(PKG_ROOT, "desktop", start[1]), path.join(top, start[0])); fs.chmodSync(path.join(top, start[0]), 0o755); for (const s of ["start.cmd", "start.command", "start.sh", "READ-ME-FIRST.txt"]) fs.rmSync(path.join(to, "desktop", s), { force: true });
  fs.writeFileSync(path.join(top, "Read me first.txt"), fs.readFileSync(path.join(PKG_ROOT, "desktop/READ-ME-FIRST.txt"), "utf8").replace(/\r?\n/g, system.startsWith("win32") ? "\r\n" : "\n")); fs.renameSync(path.join(to, "app/THIRD_PARTY_NOTICES.txt"), path.join(top, "Free software notices.txt")); fs.copyFileSync(path.join(top, "Free software notices.txt"), path.join(to, "app/THIRD_PARTY_NOTICES.txt"));
  const tar = system.startsWith("linux"), name = `ai-commercial-studio-${pkg.version}-${NAMES[system]}.${tar ? "tar.gz" : "zip"}`, archive = path.join(OUT, name); fs.rmSync(archive, { force: true });
  tar ? run("tar", ["-czf", archive, "--owner=0", "--group=0", "-C", work, "AI Commercial Studio"]) : run("zip", ["-qr", "-9", "-X", archive, "AI Commercial Studio"], { cwd: work });
  const list = all(top), longest = Math.max(...list.map((f) => f.length)); if (!process.env.ACS_KEEP_STAGE) fs.rmSync(work, { recursive: true, force: true });
  return { system, name, mb: Math.round(fs.statSync(archive).size / 1e6), files: list.length, longest, sha256: createHash("sha256").update(fs.readFileSync(archive)).digest("hex") };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(PKG_ROOT, "scripts/release.mjs")) {
  const asked = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  for (const system of asked.length ? asked : Object.keys(NODE_FILES)) { const r = await release(system); fs.writeFileSync(path.join(OUT, `${r.name}.sha256`), `${r.sha256}  ${r.name}\n`); console.log(`✓ ${r.name}  ${r.mb} MB, ${r.files} files, longest path ${r.longest}`); }
}
