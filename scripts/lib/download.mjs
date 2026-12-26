// One file from the internet, for set-up only: goes on where it stopped, and is kept only when its fingerprint is the expected one.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export async function fingerprint(file) { const h = crypto.createHash("sha256"); for await (const c of fs.createReadStream(file)) h.update(c); return h.digest("hex"); }
const stop = (m) => Object.assign(new Error(m), { final: true });

/** @param f {url, file, size, sha256}  @param onBytes called with the number of bytes that are there. Returns "ready" or "downloaded". */
export async function download(f, { signal, onBytes = () => {} } = {}) {
  if (fs.existsSync(f.file) && fs.statSync(f.file).size === f.size && (await fingerprint(f.file)) === f.sha256) { onBytes(f.size); return "ready"; }
  fs.mkdirSync(path.dirname(f.file), { recursive: true });
  const part = `${f.file}.part`; let have = fs.existsSync(part) ? fs.statSync(part).size : 0; if (have >= f.size) { fs.rmSync(part); have = 0; }
  let r; try { r = await fetch(f.url, { signal, headers: have ? { range: `bytes=${have}-` } : {} }); } catch (e) { if (signal?.aborted) throw e; throw new Error(`could not reach ${new URL(f.url).host}: check the internet connection and try again`); }
  if (!r.ok) throw new Error(`${new URL(f.url).host} answered ${r.status}; try again later`);
  if (r.status !== 206) have = 0;
  const count = new Transform({ transform(c, _, done) { have += c.length; if (have > f.size) return done(stop("the file is larger than expected; nothing was installed")); onBytes(have); done(null, c); } });
  try { await pipeline(Readable.fromWeb(r.body), count, fs.createWriteStream(part, { flags: have ? "a" : "w" }), { signal }); }
  catch (e) { if (e.final) fs.rmSync(part, { force: true }); if (signal?.aborted || e.final) throw e; throw e.code === "ENOSPC" ? new Error("the disk is full: free some space and try again") : new Error("the download was interrupted; press the button again and it goes on where it stopped"); }
  if ((await fingerprint(part)) !== f.sha256) { fs.rmSync(part); throw new Error("the downloaded file does not match its expected fingerprint, so it was thrown away; try again"); }
  fs.renameSync(part, f.file); return "downloaded";
}
