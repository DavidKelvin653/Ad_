// Read a .glb without running it: parts, size, copyright, and reasons it cannot be used. Models that point at other
// files or web addresses are refused, so a render can never fetch anything.
import fs from "node:fs";

const UNSUPPORTED = { KHR_draco_mesh_compression: "Draco", EXT_meshopt_compression: "Meshopt", KHR_texture_basisu: "Basis/KTX2 textures" };
export const GLB_LIMITS = { bytes: 60e6, triangles: 600000 };

export function inspectGlb(file) {
  const b = fs.readFileSync(file), problems = [];
  if (b.length < 20 || b.toString("latin1", 0, 4) !== "glTF" || b.readUInt32LE(4) !== 2 || b.toString("latin1", 16, 20) !== "JSON") return { problems: ["not a glTF 2.0 binary (.glb) file"], parts: [], triangles: 0 };
  let g; try { g = JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12))); } catch { return { problems: ["the model's description is damaged"], parts: [], triangles: 0 }; }
  if (b.length > GLB_LIMITS.bytes) problems.push(`the model is ${(b.length / 1e6).toFixed(0)} MB; the limit is ${GLB_LIMITS.bytes / 1e6} MB`);
  if ([...(g.buffers || []), ...(g.images || [])].some((x) => x.uri && !x.uri.startsWith("data:"))) problems.push("the model refers to other files; export it as a single self-contained .glb");
  for (const e of g.extensionsRequired || []) if (UNSUPPORTED[e]) problems.push(`the model uses ${UNSUPPORTED[e]} compression; export it without compression`);
  const count = (p) => { const a = g.accessors?.[p.indices ?? p.attributes?.POSITION]; return a ? Math.floor(a.count / 3) : 0; };
  const nodes = g.nodes || [];
  const tris = (i, seen = new Set()) => { if (seen.has(i) || !nodes[i]) return 0; seen.add(i); const n = nodes[i]; return (n.mesh != null ? (g.meshes?.[n.mesh]?.primitives || []).reduce((s, p) => s + count(p), 0) : 0) + (n.children || []).reduce((s, c) => s + tris(c, seen), 0); };
  const triangles = (g.scenes?.[g.scene || 0]?.nodes || []).reduce((s, i) => s + tris(i), 0);
  if (!triangles) problems.push("the model has no visible surfaces");
  if (triangles > GLB_LIMITS.triangles) problems.push(`the model has ${triangles.toLocaleString("en-US")} triangles; simplify it to under ${GLB_LIMITS.triangles.toLocaleString("en-US")}`);
  return { problems, triangles, parts: nodes.map((n, i) => ({ name: n.name, triangles: tris(i) })).filter((n) => n.name && n.triangles), copyright: g.asset?.copyright || null, generator: g.asset?.generator || null };
}
