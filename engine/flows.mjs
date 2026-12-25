// Flows: steps joined on a canvas and run in order. A step does no work of its own: it calls the same endpoints the
// app's buttons call (through `call`), so every check, permission, queue and approval holds here too.
// A step whose settings and inputs did not change keeps its result; only what changed runs again.
import crypto from "node:crypto";
import * as T from "../app/timeline.mjs";

const lines = (v) => String(v || "").split("\n").map((x) => x.trim()).filter(Boolean);
const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const no = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
/** Thrown by a step that needs a person before the flow goes on. */
export class Waiting extends Error {}

// in/out: what a step takes and gives. `?` after a kind: may be left open. A link joins an output to an input of the same kind.
export const STEPS = {
  idea: { label: "Idea", group: "Start", about: "What the film is about", in: {}, out: "idea", settings: { name: { label: "What is it about?", max: 60, need: true }, pain: { label: "The problem it solves", max: 60 }, outcome: { label: "What people get", max: 60 }, points: { label: "Strong points, one per line", area: true, max: 600 }, cta: { label: "Button on the last card", max: 40 }, seconds: { label: "Length in seconds", number: [8, 180], start: 20 } },
    run: ({ set }) => ({ name: set.name, pain: text(set.pain), outcome: text(set.outcome), points: lines(set.points), cta: text(set.cta), seconds: set.seconds }), says: (o) => o.name },
  files: { label: "Pictures and 3D", group: "Start", about: "Your own pictures, clips or a .glb model", in: {}, out: "files", settings: { list: { label: "Files", files: true, need: true } },
    run: ({ set }) => set.list, says: (o) => `${o.length} file${o.length === 1 ? "" : "s"}` },
  existing: { label: "Existing film", group: "Start", about: "A film you already made", in: {}, out: "film", settings: { project: { label: "Film", from: "films", need: true } },
    run: async ({ set, call }) => { const p = await call("GET", `/api/projects/${encodeURIComponent(set.project)}`); if (!p.film) no("that video is not a film"); return { name: p.name, film: p.film, cta: p.options.cta, brandKitId: p.brandKitId, slots: p.hookSlots || undefined }; }, says: (o) => o.name },
  concept: { label: "Film concept", group: "Make", about: "Turns the idea into scenes", in: { idea: "idea", files: "files?" }, out: "film", settings: { style: { label: "Which concept", from: "concepts", start: "best" }, brand: { label: "Brand kit", from: "kits" } },
    async run({ set, inputs: { idea, files = [] }, call }) {
      const model = files.find((f) => f.kind === "model"), kit = set.brand ? (await call("GET", "/api/brand-kits")).find((k) => k.id === set.brand) || no("that brand kit no longer exists") : null, of = (k) => files.filter((f) => f.kind === k).map((f) => f.role);
      const { concepts } = await call("POST", "/api/film/concepts", { name: idea.name, pain: idea.pain, outcome: idea.outcome, points: idea.points, seconds: idea.seconds, colors: kit?.colors?.length >= 3 ? kit.colors : undefined, model: !!model, modelParts: model?.parts, images: of("image"), clips: of("video") });
      const c = set.style === "best" ? concepts[0] : concepts.find((x) => x.id === set.style) || no("that concept does not suit this idea; choose another");
      return { name: idea.name, title: c.title, film: { ...c.film, claims: [], assets: files.map(({ role, path }) => ({ role, path })) }, cta: idea.cta, brandKitId: kit?.id || null, slots: { product: idea.name, ...(idea.pain ? { pain: idea.pain } : {}), ...(idea.outcome ? { outcome: idea.outcome } : {}) } };
    }, says: (o) => `${o.title}, ${o.film.scenes.length} scenes` },
  voice: { label: "Voice", group: "Make", about: "Reads the film aloud; scenes grow to fit", in: { film: "film" }, out: "film", settings: { voice: { label: "Voice", from: "voices", start: "am_fenrir" }, tone: { label: "Speaking style", from: "tones", start: "natural" }, captions: { label: "Show captions", tick: true, start: true } },
    async run({ set, inputs: { film: f }, call, note, stopped }) {
      let film = T.draftVoice(T.setFilm(T.open(f.film), { voice: set.voice, tone: set.tone || undefined, captions: set.captions === false ? false : undefined })); const said = film.scenes.filter((s) => s.say), seconds = {};
      for (const [i, s] of said.entries()) { stopped(); note(`line ${i + 1} of ${said.length}`); seconds[s.id] = (await call("POST", "/api/film/voice", { text: s.say, voice: set.voice, tone: s.tone || set.tone || undefined, take: s.take })).seconds; }
      return { ...f, film: T.fitVoice(film, seconds) };
    }, says: (o) => `${o.film.scenes.filter((s) => s.say).length} lines, ${T.length(o.film).toFixed(0)} s` },
  music: { label: "Music", group: "Make", about: "Music made on this computer", in: { film: "film" }, out: "film", settings: { mood: { label: "Mood", from: "moods", start: "confident" } },
    run: ({ set, inputs: { film: f } }) => ({ ...f, film: T.setFilm(f.film, { mood: set.mood }) }), says: (o) => o.film.mood },
  openings: { label: "Openings to test", group: "Make", about: "The same film with other first words", in: { film: "film" }, out: "film", settings: { count: { label: "How many more", number: [1, T.MAX_OPENINGS], start: 2 } },
    async run({ set, inputs: { film: f }, call }) {
      if (!f.slots) no("this film does not say which problem it solves, so no openings can be suggested"); const first = T.openingScene(f.film)?.lines.join(" "), list = (await call("POST", "/api/hooks/suggest", f.slots)).filter((h) => h.lines.join(" ") !== first).slice(0, set.count);
      if (!list.length) no("fill in the problem and what people get in the idea, so openings can be suggested"); return { ...f, film: T.setFilm(f.film, { openings: list.map((h) => ({ lines: h.lines, ...(f.film.voice ? { say: h.lines.join(" ") } : {}) })) }) };
    }, says: (o) => `${o.film.openings.length + 1} versions` },
  preview: { label: "Preview", group: "Finish", about: "Makes the film in every format, quickly", in: { film: "film" }, out: "project", settings: { aspects: { label: "Formats", many: ["9:16", "16:9", "1:1", "4:5"], start: ["9:16"], need: true } },
    async run({ set, inputs: { film: f }, call, last, same, confirmed, job, keep }) {
      const want = { name: f.name, film: f.film, aspects: set.aspects, brandKitId: f.brandKitId || null, cta: f.cta || undefined, confirmed }; let p = null;
      if (last?.projectId) p = await call("GET", `/api/projects/${last.projectId}`).catch((e) => { if (e.status === 404) return null; throw e; }); // a changed film is a new version, not a new project
      if (p && !p.archived && same) { /* changed by hand since: those changes stay */ } else if (p && !p.archived) p = await call("PATCH", `/api/projects/${p.id}`, want).catch((e) => { if (e.status === 409 && /nothing changed/.test(e.message)) return p; throw e; }); else p = await call("POST", "/api/projects", { ...want, hookSlots: f.slots });
      keep({ projectId: p.id }); await job((await call("POST", `/api/projects/${p.id}/render`, { quality: "preview" })).id); return { projectId: p.id, videos: p.briefIds };
    }, says: (o) => `${o.videos.length} video${o.videos.length === 1 ? "" : "s"}` },
  approve: { label: "Your approval", group: "Finish", about: "Waits until you have watched it", in: { project: "project" }, out: "project", settings: {},
    async run({ inputs: { project: v }, call }) { const p = await call("GET", `/api/projects/${v.projectId}`); if (!p.approvalState?.approved) throw Object.assign(new Waiting("watch the preview, then approve it"), { projectId: v.projectId }); return v; }, says: () => "approved" },
  final: { label: "Final video", group: "Finish", about: "Full quality", in: { project: "project" }, out: "video", settings: {},
    async run({ inputs: { project: v }, call, job }) { await job((await call("POST", `/api/projects/${v.projectId}/render`, { quality: "final" })).id); return v; }, says: (o) => `${o.videos.length} video${o.videos.length === 1 ? "" : "s"}` },
  export: { label: "Platform files", group: "Finish", about: "Ready to upload", in: { video: "video" }, out: null, settings: { preset: { label: "For", from: "presets", start: "tiktok" } },
    async run({ set, inputs: { video: v }, call, job }) {
      const files = [], why = []; for (const id of v.videos) { const x = (await call("GET", `/api/exports/${id}`)).find((e) => e.preset === set.preset); if (!x) continue; if (x.problem) { why.push(x.problem); continue; } if (!x.ready) await job((await call("POST", `/api/exports/${id}/${set.preset}`, {})).id); const done = (await call("GET", `/api/exports/${id}`)).find((e) => e.preset === set.preset)?.ready; if (done) files.push(done.file); }
      if (!files.length) no(why[0] || "none of the formats of this film suits that platform"); return { projectId: v.projectId, files };
    }, says: (o) => `${o.files.length} file${o.files.length === 1 ? "" : "s"}` },
};
const ALWAYS = new Set(["approve", "existing"]); // look again every time: what they read can change outside the flow
export const LIMITS = { steps: 40, name: 80 };

/** Ready-made flows to start from. */
const chain = (...types) => ({ steps: types.map((type, i) => ({ id: `n${i + 1}`, type, x: 40 + (i % 4) * 250, y: 60 + Math.floor(i / 4) * 190, set: {} })), links: types.slice(1).map((type, i) => ({ from: `n${i + 1}`, to: `n${i + 2}`, input: Object.keys(STEPS[type].in)[0] })) });
export const STARTERS = {
  ad: { label: "Idea to finished ad", about: "Idea, concept, voice, preview, your approval, final video, TikTok file", ...chain("idea", "concept", "voice", "preview", "approve", "final", "export") },
  test: { label: "Three openings to test", about: "One idea, three versions with different first words", ...chain("idea", "concept", "openings", "voice", "preview", "approve", "final") },
  reuse: { label: "An old film, everywhere", about: "Takes a film you made and prepares every format", ...chain("existing", "preview", "approve", "final", "export") },
};
STARTERS.reuse.steps[1].set = { aspects: ["9:16", "16:9", "1:1", "4:5"] };

/** What a new or changed flow may look like. Returns a clean copy; everything unknown is dropped. */
export function cleanFlow(f) {
  if (!f || typeof f !== "object" || !Array.isArray(f.steps) || !Array.isArray(f.links)) no("a flow needs steps and links"); if (!f.steps.length || f.steps.length > LIMITS.steps) no(`a flow has 1 to ${LIMITS.steps} steps`); if (f.links.length > LIMITS.steps * 3) no("too many links");
  const ids = new Set(), steps = f.steps.map((s) => {
    if (!s || !/^n[0-9]{1,6}$/.test(s.id) || ids.has(s.id)) no("every step needs its own id"); ids.add(s.id); if (!Object.hasOwn(STEPS, s.type)) no(`unknown step; use one of ${Object.keys(STEPS).join(", ")}`);
    const set = {}, given = s.set && typeof s.set === "object" ? s.set : {}, D = STEPS[s.type];
    for (const [k, d] of Object.entries(D.settings)) {
      const v = Object.hasOwn(given, k) ? given[k] : d.start; if (v == null || v === "") continue; const wrong = () => no(`${D.label}: ${d.label.toLowerCase()} is not right`);
      if (d.number) { const n = Math.round(Number(v)); if (!(n >= d.number[0] && n <= d.number[1])) no(`${D.label}: ${d.label.toLowerCase()} must be ${d.number.join(" to ")}`); set[k] = n; } else if (d.tick) set[k] = v === true;
      else if (d.many) { if (!Array.isArray(v) || !v.every((x) => d.many.includes(x))) wrong(); set[k] = d.many.filter((x) => v.includes(x)); }
      else if (d.files) { if (!Array.isArray(v) || v.length > 30) wrong(); set[k] = v.map((x) => { if (!/^[a-z][a-z0-9-]{0,30}$/.test(x?.role) || typeof x.path !== "string" || x.path.length > 300 || !["image", "video", "model"].includes(x.kind)) wrong(); return { role: x.role, path: x.path, kind: x.kind, name: String(x.name || "").slice(0, 120), ...(Array.isArray(x.parts) ? { parts: x.parts.filter((p) => typeof p === "string").slice(0, 200) } : {}) }; }); }
      else { if (typeof v !== "string" || v.length > (d.max || 100)) wrong(); set[k] = v; }
    }
    return { id: s.id, type: s.type, x: Math.round(Math.min(20000, Math.max(-20000, Number(s.x) || 0))), y: Math.round(Math.min(20000, Math.max(-20000, Number(s.y) || 0))), set };
  });
  const type = Object.fromEntries(steps.map((s) => [s.id, s.type])), taken = new Set(), links = f.links.map((l) => {
    const D = STEPS[type[l?.to]], S = STEPS[type[l?.from]]; if (!D || !S || !Object.hasOwn(D.in, l.input)) no("a link joins two steps of this flow"); if (D.in[l.input].replace("?", "") !== S.out) no(`${S.label} cannot be joined to ${D.label}`);
    if (taken.has(`${l.to} ${l.input}`)) no(`${D.label} can take only one ${l.input}`); taken.add(`${l.to} ${l.input}`); return { from: l.from, to: l.to, input: l.input };
  });
  const flow = { name: String(f.name || "New flow").trim().slice(0, LIMITS.name) || "New flow", steps, links }; order(flow); return flow;
}
/** Steps in an order in which each comes after what it needs. */
export function order({ steps, links }) {
  const left = [...steps], out = [], done = new Set();
  while (left.length) { const i = left.findIndex((s) => links.every((l) => l.to !== s.id || done.has(l.from))); if (i < 0) no("the steps go round in a circle"); const [s] = left.splice(i, 1); done.add(s.id); out.push(s); }
  return out;
}
/** Everything that must be filled in or joined before a flow can run: [{id, message}]. */
export const missing = (flow) => flow.steps.flatMap((s) => { const D = STEPS[s.type]; return [...Object.entries(D.settings).filter(([k, d]) => d.need && (s.set[k] == null || s.set[k].length === 0)).map(([, d]) => ({ id: s.id, message: `fill in: ${d.label}` })), ...Object.entries(D.in).filter(([k, kind]) => !kind.endsWith("?") && !flow.links.some((l) => l.to === s.id && l.input === k)).map(([k]) => ({ id: s.id, message: `join something that gives: ${k}` }))]; });
const keyOf = (s, inputs, from) => crypto.createHash("sha256").update(JSON.stringify(["1", s.type, s.set, inputs, from])).digest("hex");

/** Run a flow. `results`: what earlier runs left, by step id. `call(method, path, body)`: the studio's own endpoints. `wait(jobId)`: resolves with the finished job.
 * `onChange(id, patch)`: a step's new state. Returns done, waiting, failed or cancelled. */
export async function runFlow(flow, { results = {}, call, wait, onChange, signal, confirmed = [] }) {
  const outs = {}, keys = {}, state = {}; let current = null;
  const stopped = () => { if (signal?.aborted) throw Object.assign(new Error("cancelled"), { cancelled: true }); }, stopJob = () => current && call("POST", `/api/jobs/${current}/cancel`, {}).catch(() => {}); signal?.addEventListener("abort", stopJob, { once: true });
  const job = async (id) => { current = id; try { stopped(); const j = await wait(id); stopped(); if (j?.status !== "done") throw new Error(j?.error || `the work was ${j?.status || "lost"}`); return j; } finally { current = null; } };
  const show = (id, patch) => { state[id] = patch.status; onChange(id, patch); };
  for (const s of flow.steps) onChange(s.id, { status: "queued", error: null, note: null, says: null, unconfirmed: null });
  for (const s of order(flow)) {
    const D = STEPS[s.type], mine = flow.links.filter((l) => l.to === s.id), old = results[s.id] || {};
    if (signal?.aborted) { show(s.id, { status: "cancelled" }); continue; }
    if (mine.some((l) => state[l.from] !== "done")) { show(s.id, { status: "blocked" }); continue; }
    const inputs = Object.fromEntries(mine.map((l) => [l.input, outs[l.from]])), key = (keys[s.id] = keyOf(s, inputs, mine.map((l) => [l.input, keys[l.from]]))); // the keys of the steps before: a preview made again is a new preview, though its project is the same
    if (!ALWAYS.has(s.type) && old.key === key && old.out !== undefined && (await stillThere(s.type, old.out, call))) { outs[s.id] = old.out; show(s.id, { status: "done", reused: true, says: D.says(old.out) }); continue; }
    show(s.id, { status: "running", reused: false });
    try { const out = await D.run({ set: s.set, inputs, call, confirmed, last: old.kept, same: old.key === key, job, stopped, note: (note) => onChange(s.id, { note }), keep: (kept) => onChange(s.id, { kept }) }); stopped(); outs[s.id] = out; show(s.id, { status: "done", key, out, note: null, says: D.says(out), at: new Date().toISOString() }); }
    catch (e) { if (e.cancelled || signal?.aborted) show(s.id, { status: "cancelled", note: null }); else if (e instanceof Waiting) show(s.id, { status: "waiting", note: e.message, projectId: e.projectId }); else show(s.id, { status: "failed", note: null, error: String(e.message).slice(0, 600), ...(e.unconfirmed ? { unconfirmed: e.unconfirmed, reasons: e.reasons || {} } : {}) }); }
  }
  signal?.removeEventListener("abort", stopJob); const all = Object.values(state);
  return signal?.aborted ? "cancelled" : all.includes("failed") ? "failed" : all.includes("waiting") ? "waiting" : "done";
}
/** A result is kept only while its videos exist. */
async function stillThere(type, out, call) {
  if (!["preview", "final", "export"].includes(type)) return true;
  const p = await call("GET", `/api/projects/${out.projectId}`).catch(() => null); if (!p || p.archived) return false;
  if (type !== "export") return !p.approvalState?.previews && out.videos.every((v) => p.renders?.[v] && (type === "preview" || p.renders[v].quality === "final")); // `previews` says why the videos no longer show the film as it is now
  return (p.briefIds || []).some((id) => (p.exports?.[id] || []).some((x) => out.files.includes(x.ready?.file)));
}
