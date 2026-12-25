// Review workflow: numbered versions, approve / request changes / reject with reasons, comments pinned to a moment,
// a history of who decided what, and notifications. Plain functions over the store; the server adds access control.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../scripts/lib/brief.mjs";
import * as store from "./store.mjs";

export const REASONS = {
  hook: "Opening is not strong enough", text: "Wrong or unclear wording", claim: "Claim needs proof or must go", brand: "Off brand (colours, logo, tone)",
  visual: "Visual problem", pacing: "Too fast or too slow", audio: "Sound or voice-over", footage: "Wrong or outdated footage", cta: "Call to action", legal: "Legal or disclosure", other: "Something else",
};
const KEEP_VERSIONS = 10;
const now = () => new Date().toISOString();
const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const text = (v, max) => String(v ?? "").trim().slice(0, max);

// ── history and notifications ──
export function record(projectId, type, data = {}) {
  const e = { id: store.newId("rev"), projectId, type, at: now(), ...data };
  store.update("reviews", (r) => [...r, e].slice(-5000));
  return e;
}
/** `scope`: who should see it (people holding that scope). The person who caused it does not need telling. */
export function notify({ type, projectId = null, title, body = "", scope = "read", by = null }) {
  const n = { id: store.newId("ntf"), type, projectId, title: text(title, 160), body: text(body, 400), scope, at: now(), readBy: by ? [by] : [] };
  store.update("notifications", (ns) => [...ns, n].slice(-500));
  return n;
}
export const inbox = (who, limit = 30) => {
  const mine = store.read("notifications").filter((n) => who.scopes.includes(n.scope)).map(({ readBy, scope, ...n }) => ({ ...n, read: !!n.settled || readBy.includes(who.name) })).reverse();
  return { unread: mine.filter((n) => !n.read).length, items: mine.slice(0, limit) };
};
export function markRead(who, ids) {
  store.update("notifications", (ns) => ns.map((n) => ((!ids || ids.includes(n.id)) && !n.readBy.includes(who.name) ? { ...n, readBy: [...n.readBy, who.name] } : n)));
  return inbox(who);
}

/** Requests that someone has answered are no longer news to the others. */
export const settle = (projectId, type) => store.update("notifications", (ns) => ns.map((n) => (n.projectId === projectId && n.type === type ? { ...n, settled: true } : n)));

// ── versions ──
const kitOf = (k) => (k ? { name: k.name, url: k.url, colors: k.colors, cta: k.cta, tagline: k.tagline, logo: k.logo, disclosure: k.disclosure?.text || null, claims: k.claims } : null);
/** Number this exact state of the project. The same content always gets the same number back. */
export function saveVersion(project, version, { kit, by, content }) {
  const mine = store.read("versions").filter((v) => v.projectId === project.id), same = mine.find((v) => v.version === version);
  if (same) return same;
  const v = { projectId: project.id, number: Math.max(0, ...mine.map((x) => x.number)) + 1, version, ...(content ? { content } : {}), name: project.name, options: structuredClone(project.options), ...(project.film ? { film: structuredClone(project.film) } : {}), brandKit: kitOf(kit), inputs: project.inputs, briefIds: project.briefIds, briefMeta: project.briefMeta, at: now(), by, previews: {} };
  store.update("versions", (vs) => [...vs, v]);
  return v;
}
export const versionsOf = (projectId) => store.read("versions").filter((v) => v.projectId === projectId).sort((a, b) => b.number - a.number);
/** Keep the preview of this version beside the live one. A hard link: no extra space until the preview is replaced. */
export function keepPreview(projectId, version, briefId, file) {
  const v = store.read("versions").find((x) => x.projectId === projectId && x.version === version);
  if (!v) return;
  const dir = path.join(ROOT, "outputs", briefId, "versions"), to = path.join(dir, `v${v.number}.mp4`);
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(to, { force: true });
  try { fs.linkSync(path.join(ROOT, file), to); } catch { fs.copyFileSync(path.join(ROOT, file), to); }
  store.update("versions", (vs) => vs.map((x) => (x.projectId === projectId && x.version === version ? { ...x, previews: { ...x.previews, [briefId]: `outputs/${briefId}/versions/v${v.number}.mp4` } } : x)));
  const old = fs.readdirSync(dir).map((f) => Number(/^v(\d+)\.mp4$/.exec(f)?.[1])).filter(Boolean).sort((a, b) => b - a).slice(KEEP_VERSIONS);
  for (const n of old) fs.rmSync(path.join(dir, `v${n}.mp4`), { force: true });
}
const existing = (f) => (f && fs.existsSync(path.join(ROOT, f)) ? f : null);
const LABELS = { name: "Name", hooks: "Opening", callouts: "Step labels", aspects: "Formats", durations: "Lengths", cta: "Call to action", benefitLine: "End-card line", background: "Background", frame: "Frame", mood: "Music mood", narrate: "Voice-over", redact: "Hidden areas", inputs: "Footage", look: "Look", motionBlur: "Motion blur", order: "Order of scenes", voice: "Voice", music: "Music", openings: "Other openings", confirmed: "Confirmed as true" };
const show = (k, v) => {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "none";
  if (k === "confirmed") return v.join(" / ");
  if (k === "hooks") return v.map((h) => h.lines.join(" ")).join(" / ");
  if (k === "callouts") return v.map((c) => `${c.at}s ${c.text}`).join(" / ");
  if (k === "durations") return v.map((d) => `${d}s`).join(", ");
  if (k === "redact") return `${v.length} area${v.length === 1 ? "" : "s"}`;
  if (k === "inputs") return v.map((f) => path.basename(f)).join(", ");
  return Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);
};
// a film is compared scene by scene
const filmFields = (f) => (f ? { look: f.look || "cinematic", motionBlur: !!f.motionBlur, openings: (f.openings || []).map((o) => o.lines.join(" ")).join("; ") || null, voice: f.voice ? `${f.voice}${f.tone ? `, ${f.tone}` : ""}${f.captions === false ? "" : ", with captions"}` : null, music: [f.track ? f.track.path.split("/").at(-1) + (f.track.from ? ` from ${f.track.from} s` : "") : f.mood, f.musicDb && `${f.musicDb > 0 ? "+" : ""}${f.musicDb} dB`].filter(Boolean).join(", ") || null, order: f.scenes.map((s) => s.lines?.join(" ") || s.type), ...Object.fromEntries(f.scenes.map((s, i) => [`scene ${s.id || i + 1}`, [s.type, `${s.dur ?? 4} s`, s.lines?.join(" "), s.text, s.in && s.in !== "cut" && `comes in: ${s.in}${s.inFor ? ` over ${s.inFor} s` : ""}`, s.sound && "with its own sound", s.focus != null && `shows from ${s.focus}% across`, s.music && (s.music === "off" ? "no music" : "quieter music"), s.say && f.voice && `says: ${s.say}`, s.shot || s.world || s.sim?.kind].filter(Boolean).join(" · ")])) } : {});
/** What changed from version a to version b, in words, plus the matching previews side by side. */
export function compareVersions(projectId, a, b) {
  const all = versionsOf(projectId), [A, B] = [a, b].map((n) => all.find((v) => v.number === Number(n)));
  if (!A || !B) throw bad("no such version", 404);
  const flat = (v) => ({ name: v.name, inputs: v.inputs, ...v.options, ...filmFields(v.film) }), fa = flat(A), fb = flat(B), changes = [];
  const add = (field, label, x, y) => { if (JSON.stringify(x ?? null) !== JSON.stringify(y ?? null)) changes.push({ field, label, before: show(field, x), after: show(field, y) }); };
  for (const k of new Set([...Object.keys(fa), ...Object.keys(fb)])) add(k, LABELS[k] || k, fa[k], fb[k]);
  for (const k of new Set([...Object.keys(A.brandKit || {}), ...Object.keys(B.brandKit || {})])) add(`brandKit.${k}`, `Brand kit: ${k}`, A.brandKit?.[k], B.brandKit?.[k]);
  const key = (v, id) => `${v.briefMeta?.[id]?.aspect} ${v.briefMeta?.[id]?.duration}s ${v.briefIds.filter((x) => v.briefMeta?.[x]?.aspect === v.briefMeta?.[id]?.aspect && v.briefMeta?.[x]?.duration === v.briefMeta?.[id]?.duration).indexOf(id) + 1}`;
  const rows = new Map();
  for (const [side, v] of [["a", A], ["b", B]]) for (const id of v.briefIds) { const k = key(v, id); rows.set(k, { label: k.replace(/ 1$/, ""), a: null, b: null, ...rows.get(k), [side]: existing(v.previews[id]) }); }
  const head = (v) => ({ number: v.number, at: v.at, by: v.by });
  return { a: head(A), b: head(B), changes, videos: [...rows.values()] };
}

// ── decisions ──
const DECISIONS = { approve: "approved", request_changes: "changes_requested", reject: "rejected" };
/** The checked, stored form of a decision. Turning a version down always needs a reason. */
export function decision(b) {
  const status = Object.hasOwn(DECISIONS, b.decision) && DECISIONS[b.decision];
  if (!status) throw bad(`decision must be one of: ${Object.keys(DECISIONS).join(", ")}`);
  const reasons = [...new Set(Array.isArray(b.reasons) ? b.reasons : [])], note = text(b.note, 2000);
  if (reasons.some((r) => !Object.hasOwn(REASONS, r))) throw bad(`reasons must be some of: ${Object.keys(REASONS).join(", ")}`);
  if (status !== "approved" && !reasons.length && !note) throw bad("say why: pick a reason or write a note");
  if (reasons.includes("other") && !note) throw bad('"Something else" needs a note');
  return { status, reasons, note };
}
/** The latest decision on exactly this content, however many versions came after it. */
export const lastDecision = (projectId, version) => store.read("reviews").findLast((r) => r.projectId === projectId && r.version === version && Object.values(DECISIONS).includes(r.type)) || null;
/** The latest decision on the same video in any project, for a copy nobody has decided on yet. */
export function lastDecisionOnCopy(content) {
  if (!content) return null;
  const same = new Set(store.read("versions").filter((v) => v.content === content).map((v) => `${v.projectId} ${v.version}`));
  return store.read("reviews").findLast((r) => Object.values(DECISIONS).includes(r.type) && same.has(`${r.projectId} ${r.version}`)) || null;
}
export const reasonText = (d) => [...(d.reasons || []).filter((r) => r !== "other").map((r) => REASONS[r]), d.note].filter(Boolean).join(". ");

// ── comments ──
export function commentsOf(projectId) {
  const number = Object.fromEntries(versionsOf(projectId).map((v) => [v.version, v.number]));
  return store.read("comments").filter((c) => c.projectId === projectId).map(({ version, ...c }) => ({ ...c, versionNumber: number[version] || null })).sort((a, b) => a.time - b.time);
}
export function addComment(project, b, who) {
  const r = project.renders?.[b.briefId], length = project.briefMeta?.[b.briefId]?.duration;
  if (!project.briefIds?.includes(b.briefId) || !r) throw bad("choose a rendered video of this project");
  const time = Number(b.time), body = text(b.text, 1000);
  if (typeof b.time !== "number" || !(time >= 0 && time <= length + 0.5)) throw bad(`time must be a number of seconds between 0 and ${length}`);
  if (!body) throw bad("write a comment");
  const c = { id: store.newId("cmt"), projectId: project.id, briefId: b.briefId, version: r.version, time: +time.toFixed(2), text: body, by: who.name, at: now(), resolvedAt: null, resolvedBy: null };
  store.update("comments", (cs) => [...cs, c]);
  return c;
}
export function resolveComment(id, resolved, who) {
  let out = null;
  store.update("comments", (cs) => cs.map((c) => (c.id === id ? (out = { ...c, resolvedAt: resolved ? now() : null, resolvedBy: resolved ? who.name : null }) : c)));
  if (!out) throw bad("no such comment", 404);
  return out;
}
export function removeComment(id, who) {
  const c = store.read("comments").find((x) => x.id === id);
  if (!c) throw bad("no such comment", 404);
  if (c.by !== who.name && !who.scopes.includes("admin")) throw bad("only the person who wrote a comment can delete it", 403);
  store.update("comments", (cs) => cs.filter((x) => x.id !== id));
}
