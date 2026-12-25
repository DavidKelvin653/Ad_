// Timeline editing for films, shared by the app, the engine and the API. Every edit takes a film and returns a new one;
// nothing is changed in place, so undo is simply going back to the film before. A film is {look, motionBlur, scenes, ...}.
export const FPS = 30, MIN = 1, MAX = 30, MAX_SCENES = 24;
const snap = (s) => Math.round(s * FPS) / FPS, clone = (x) => JSON.parse(JSON.stringify(x));
const no = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
const at = (film, id) => { const i = film.scenes.findIndex((s) => s.id === id); return i < 0 ? no(`there is no scene "${id}"`) : i; };
const edit = (film, fn) => { const f = clone(film); fn(f.scenes, f); return f; };
const fit = (d) => Math.min(MAX, Math.max(MIN, snap(d)));
const freshId = (scenes, base) => { const stem = base.replace(/-\d+$/, "").slice(0, 26); let n = 2; while (scenes.some((s) => s.id === `${stem}-${n}`)) n++; return `${stem}-${n}`; };

/** Give every scene an id and a length, so edits can name them. */
export const open = (film) => edit(film, (s) => s.forEach((x, i) => { x.id ??= `s${i + 1}`; x.dur = fit(x.dur ?? 4); x.seed ??= i + 1; }));
export const length = (film) => snap(film.scenes.reduce((t, s) => t + (s.dur ?? 4), 0));
export const starts = (film) => { let t = 0; return film.scenes.map((s) => { const r = { id: s.id, start: snap(t), dur: s.dur }; t += s.dur; return r; }); };
export const sceneAt = (film, t) => starts(film).findLast((s) => t >= s.start - 1e-6) || starts(film)[0];

export const move = (film, id, to) => { const i = at(film, id), n = film.scenes.length; if (!Number.isInteger(to)) no("position must be a whole number"); return edit(film, (s) => { const [x] = s.splice(i, 1); s.splice(Math.max(0, Math.min(n - 1, to)), 0, x); }); };
/** Change where a scene ends, or with `edge: "start"` cut its beginning away; its motion then starts later. */
export const trim = (film, id, dur, edge = "end") => {
  const i = at(film, id); if (!Number.isFinite(dur)) no("length must be a number");
  return edit(film, (s) => { const x = s[i], d = fit(dur), cut = snap(x.dur - d); if (edge === "start") shift(x, cut); x.dur = d; });
};
/** Start the scene `by` seconds later into its own motion (negative: earlier, as far as there is any). */
function shift(x, by) {
  const from = x.skip || 0, to = Math.max(0, snap(from + by)); if (to === from) return;
  x.full ??= snap(from + x.dur); if (to) x.skip = to; else delete x.skip;
  if (x.type === "clip") { x.from = Math.max(0, snap((x.from || 0) + (to - from) * (x.rate || 1))); }
}
/** Cut a scene in two at `t` seconds of the film (or of the scene with `local`). The motion carries on across the cut. */
export const split = (film, id, t, local = false) => {
  const i = at(film, id), x = film.scenes[i], k = snap(local ? t : t - starts(film)[i].start);
  if (["explode", "tour"].includes(x.shot) || ["screen", "alerts"].includes(x.type)) no("a shot with labelled parts cannot be split"); if (!(k >= MIN && x.dur - k >= MIN)) no(`both pieces must be at least ${MIN} second long`); if (film.scenes.length >= MAX_SCENES) no(`a film has at most ${MAX_SCENES} scenes`);
  return edit(film, (s) => { const a = s[i], b = clone(a), whole = a.full ?? snap((a.skip || 0) + a.dur); a.full = b.full = whole; a.dur = k; b.dur = snap(x.dur - k); b.id = freshId(s, a.id); b.in = "cut"; b.skip = snap((a.skip || 0) + k); delete b.say; delete b.inFor; if (b.type === "clip") b.from = snap((a.from || 0) + k * (a.rate || 1)); s.splice(i + 1, 0, b); });
};
export const duplicate = (film, id) => { const i = at(film, id); if (film.scenes.length >= MAX_SCENES) no(`a film has at most ${MAX_SCENES} scenes`); return edit(film, (s) => s.splice(i + 1, 0, { ...clone(s[i]), id: freshId(s, s[i].id) })); };
export const remove = (film, id) => { const i = at(film, id); if (film.scenes.length === 1) no("a film needs at least one scene"); return edit(film, (s) => s.splice(i, 1)); };
export const insert = (film, scene, to = film.scenes.length) => { if (film.scenes.length >= MAX_SCENES) no(`a film has at most ${MAX_SCENES} scenes`); return edit(film, (s) => { const x = clone(scene); x.id = x.id && !s.some((y) => y.id === x.id) ? x.id : freshId(s, x.id || x.type); x.dur = fit(x.dur ?? 4); x.seed ??= s.length + 1; s.splice(Math.max(0, Math.min(s.length, to)), 0, x); }); };
/** Change fields of a scene; null removes one. */
export const update = (film, id, patch) => { const i = at(film, id); return edit(film, (s) => { for (const [k, v] of Object.entries(patch)) { if (k === "id") continue; if (v === null || v === undefined || v === "") delete s[i][k]; else s[i][k] = clone(v); } s[i].dur = fit(s[i].dur ?? 4); }); };
export const setFilm = (film, patch) => edit(film, (s, f) => { for (const [k, v] of Object.entries(patch)) if (k !== "scenes") f[k] = v; });
/** Keyframes of a product shot: {t, yaw?, pitch?, dist?, light?, x?, y?}, t in seconds of the scene. One key per moment. */
export const setKey = (film, id, key) => { const i = at(film, id); if (!Number.isFinite(key?.t)) no("a key needs t"); return edit(film, (s) => { const t = snap(Math.max(0, key.t)), l = (s[i].keys || []).filter((k) => k.t !== t), old = (s[i].keys || []).find((k) => k.t === t); s[i].keys = [...l, { ...old, ...key, t }].sort((a, b) => a.t - b.t); }); };
export const removeKey = (film, id, t) => { const i = at(film, id); return edit(film, (s) => { s[i].keys = (s[i].keys || []).filter((k) => Math.abs(k.t - t) > 0.5 / FPS); if (!s[i].keys.length) delete s[i].keys; }); };

// ── openings: other first words for the same film, each made into its own video ──
export const MAX_OPENINGS = 5, SCENE_LINES = 4;
export const openingScene = (film) => film.scenes.find((s) => s.lines?.length);
/** The film as it starts with opening `n` (0: its own words). Only the first scene with words changes. */
export const withOpening = (film, n) => {
  const o = film.openings?.[n - 1], first = openingScene(film); if (!o || !first) return film;
  return edit(film, (s) => { const x = s.find((y) => y.id === first.id); x.lines = o.lines; delete x.accent; if (x.say) { const t = o.say || o.lines.join(" "); x.say = /[.!?…]$/.test(t) ? t : `${t}.`; } });
};

// ── voice ──
export const LEAD = 0.3; // the voice starts this long after its scene
/** Seconds a sentence takes to say, before it has been made: about 2.6 words a second. */
export const speechTime = (text) => +(0.3 + String(text).trim().split(/\s+/).length / 2.6).toFixed(2);
/** Write what the voice says from the words already on screen, for scenes that say nothing yet. */
export const draftVoice = (film) => edit(film, (s) => s.forEach((x) => {
  if (x.say) return; const end = (t) => (/[.!?…]$/.test(t) ? t : `${t}.`), parts = [x.lines?.join(" "), x.text, ...(x.type === "points" ? x.items.map((i) => i.title) : x.type === "chart" ? x.items.map((i) => `${i.label}: ${i.prefix || ""}${i.value}${i.unit === "%" ? " percent" : i.unit || ""}`) : []), ...(x.parts || []).map((p) => p.title)].filter(Boolean).map(end);
  const say = parts.reduce((a, p) => (`${a} ${p}`.trim().length <= 300 ? `${a} ${p}`.trim() : a), ""); if (say) x.say = say;
}));
/** Make every scene long enough for its voice. `seconds`: measured lengths by scene id; others are estimated. Scenes are never shortened. */
export const fitVoice = (film, seconds = {}) => edit(film, (s) => s.forEach((x, i) => { if (x.say) x.dur = fit(Math.max(x.dur, Math.ceil((LEAD + (seconds[x.id] ?? speechTime(x.say)) + (i === s.length - 1 ? 1 : 0.35)) * 10) / 10)); }));

const OPS = { move: (f, o) => move(f, o.id, o.to), trim: (f, o) => trim(f, o.id, o.dur, o.edge), split: (f, o) => split(f, o.id, o.at), duplicate: (f, o) => duplicate(f, o.id), remove: (f, o) => remove(f, o.id), insert: (f, o) => insert(f, o.scene, o.to), update: (f, o) => update(f, o.id, o.set || {}), setKey: (f, o) => setKey(f, o.id, o.key), removeKey: (f, o) => removeKey(f, o.id, o.t), draftVoice: (f) => draftVoice(f), fitVoice: (f, o) => fitVoice(f, o.seconds), film: (f, o) => setFilm(f, o.set || {}) };
/** Apply a list of edits written as data, e.g. [{op: "trim", id: "s2", dur: 3}]. All or none. */
export const apply = (film, edits) => { if (!Array.isArray(edits) || edits.length > 200) no("edits: a list of up to 200"); return edits.reduce((f, e, n) => { if (!e || !Object.hasOwn(OPS, e.op)) no(`edit ${n + 1}: op must be one of ${Object.keys(OPS).join(", ")}`); try { return OPS[e.op](f, e); } catch (x) { no(`edit ${n + 1} (${e.op}): ${x.message}`); } }, open(film)); };

export class History {
  constructor(film) { this.past = []; this.film = open(film); this.next = []; this.saved = this.film; }
  /** `group`: repeated small changes of one kind (typing, dragging) count as one step. */
  push(film, group = null) { if (JSON.stringify(film) === JSON.stringify(this.film)) return this.film; if (!group || group !== this.group) { this.past.push(this.film); if (this.past.length > 200) this.past.shift(); } this.group = group; this.next = []; return (this.film = film); }
  undo() { if (this.past.length) { this.next.push(this.film); this.film = this.past.pop(); this.group = null; } return this.film; }
  redo() { if (this.next.length) { this.past.push(this.film); this.film = this.next.pop(); this.group = null; } return this.film; }
  get dirty() { return JSON.stringify(this.film) !== JSON.stringify(this.saved); }
}
