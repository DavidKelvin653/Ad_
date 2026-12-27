// Timeline editing for films, shared by the app, the engine and the API. Every edit takes a film and returns a new one;
// nothing is changed in place, so undo is simply going back to the film before. A film is {look, motionBlur, scenes, ...}.
export const FPS = 30, MIN = 1, MAX = 30, MAX_SCENES = 120, MAX_FILM = 600;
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
  for (const o of layers(x)) if (o.from != null) o.from = Math.max(0, snap(o.from + to - from)); // a video on top goes on in step
  x.full ??= snap(from + x.dur); if (to) x.skip = to; else delete x.skip;
  if (x.type === "clip") { x.from = Math.max(0, snap((x.from || 0) + (to - from) * (x.rate || 1))); }
}
/** Cut a scene in two at `t` seconds of the film (or of the scene with `local`). The motion carries on across the cut. */
export const split = (film, id, t, local = false) => {
  const i = at(film, id), x = film.scenes[i], k = snap(local ? t : t - starts(film)[i].start);
  if (["explode", "tour"].includes(x.shot) || ["screen", "alerts"].includes(x.type)) no("a shot with labelled parts cannot be split"); if (!(k >= MIN && x.dur - k >= MIN)) no(`both pieces must be at least ${MIN} second long`); if (film.scenes.length >= MAX_SCENES) no(`a film has at most ${MAX_SCENES} scenes`);
  return edit(film, (s) => { const a = s[i], b = clone(a), whole = a.full ?? snap((a.skip || 0) + a.dur); a.full = b.full = whole; a.dur = k; b.dur = snap(x.dur - k); b.id = freshId(s, a.id); b.in = "cut"; b.skip = snap((a.skip || 0) + k); delete b.say; delete b.inFor; delete b.chapter; for (const o of layers(b)) if (o.from != null) o.from = snap(o.from + k); if (b.type === "clip") b.from = snap((a.from || 0) + k * (a.rate || 1)); s.splice(i + 1, 0, b); });
};
export const duplicate = (film, id) => { const i = at(film, id); if (film.scenes.length >= MAX_SCENES) no(`a film has at most ${MAX_SCENES} scenes`); return edit(film, (s) => s.splice(i + 1, 0, { ...clone(s[i]), id: freshId(s, s[i].id), chapter: undefined })); };
export const remove = (film, id) => { const i = at(film, id); if (film.scenes.length === 1) no("a film needs at least one scene"); return edit(film, (s) => s.splice(i, 1)); };
/** Seconds a map needs so that every place can be read: the way in, each stop, each flight, and the look back at the whole way. A shorter scene goes through it faster, down to 0.6 of this. */
export const mapTime = (n) => +((n > 1 ? 1.6 : 2.6) + n * 0.9 + (n - 1) * 1.1 + (n > 1 ? 1.4 : 0)).toFixed(1);
export const insert = (film, scene, to = film.scenes.length) => { if (film.scenes.length >= MAX_SCENES) no(`a film has at most ${MAX_SCENES} scenes`); return edit(film, (s) => { const x = clone(scene); x.id = x.id && !s.some((y) => y.id === x.id) ? x.id : freshId(s, x.id || x.type); x.dur = fit(x.dur ?? 4); x.seed ??= s.length + 1; s.splice(Math.max(0, Math.min(s.length, to)), 0, x); }); };
/** Change fields of a scene; null removes one. */
export const update = (film, id, patch) => { const i = at(film, id); return edit(film, (s) => { for (const [k, v] of Object.entries(patch)) { if (k === "id") continue; if (v === null || v === undefined || v === "") delete s[i][k]; else s[i][k] = clone(v); } if ("asset" in patch && !("front" in patch)) delete s[i].front; s[i].dur = fit(s[i].dur ?? 4); }); };
export const setFilm = (film, patch) => edit(film, (s, f) => { for (const [k, v] of Object.entries(patch)) if (k !== "scenes") f[k] = v; });
/** Keyframes of a product shot: {t, yaw?, pitch?, dist?, light?, x?, y?}, t in seconds of the scene. One key per moment. */
export const setKey = (film, id, key) => { const i = at(film, id); if (!Number.isFinite(key?.t)) no("a key needs t"); return edit(film, (s) => { const t = snap(Math.max(0, key.t)), l = (s[i].keys || []).filter((k) => k.t !== t), old = (s[i].keys || []).find((k) => k.t === t); s[i].keys = [...l, { ...old, ...key, t }].sort((a, b) => a.t - b.t); }); };
export const removeKey = (film, id, t) => { const i = at(film, id); return edit(film, (s) => { s[i].keys = (s[i].keys || []).filter((k) => Math.abs(k.t - t) > 0.5 / FPS); if (!s[i].keys.length) delete s[i].keys; }); };

/** Take the seconds `a` to `b` of the film away. What is left of a scene keeps its place in its own motion; scraps under half a second go too. */
export const cutRange = (film, a, b) => {
  if (!(Number.isFinite(a) && Number.isFinite(b) && b > a)) no("a cut needs a beginning and a later end"); let f = film; const whole = length(film); a = Math.max(0, snap(a)); b = Math.min(whole, snap(b)); if (a >= whole) no("the film is shorter than that"); if (b - a > whole - MIN) no("that would leave nothing");
  for (const { id, start, dur } of starts(film).reverse()) {
    const from = Math.max(a, start) - start, to = Math.min(b, start + dur) - start; if (to <= from + 1e-6) continue; const before = from, after = dur - to;
    if (before < 0.5 && after < 0.5) { const n = f.scenes.findIndex((s) => s.id === id), next = f.scenes[n + 1], name = f.scenes[n].chapter; if (name && next && !next.chapter) f = update(f, next.id, { chapter: name }); f = remove(f, id); continue; } // a chapter whose first scene is cut begins with the next
    if (before >= MIN && after >= MIN) { const n = f.scenes.findIndex((s) => s.id === id); f = split(f, id, before, true); f = trim(f, f.scenes[n + 1].id, after, "start"); } else if (after > before) f = trim(f, id, after, "start"); else f = trim(f, id, before);
  }
  return f;
};
/** Play a clip `k` times as fast, showing the same piece of it; any other scene is made shorter or longer instead. */
export const speed = (film, id, k) => { const i = at(film, id); if (!(k >= 0.1 && k <= 10)) no("speed: 0.1 to 10 times"); return edit(film, (s) => { const x = s[i]; if (x.type !== "clip") return void (x.dur = fit(x.dur / k)); const was = x.rate || 1, now = Math.min(4, Math.max(0.25, +(was * k).toFixed(3))); x.dur = fit((x.dur * was) / now); if (now === 1) delete x.rate; else x.rate = now; }); };
/** Make the whole film last `seconds`, every scene in proportion. */
export const lasting = (film, seconds) => { const n = film.scenes.length; if (!(seconds >= n * MIN && seconds <= n * MAX)) no(`${n} scenes can last ${n * MIN} to ${n * MAX} seconds`); let f = film; for (let turn = 0; turn < 12 && Math.abs(length(f) - seconds) > 0.02; turn++) { const k = seconds / length(f); f = edit(f, (s) => s.forEach((x) => { x.dur = fit(x.dur * k); })); } return f; };
/** Go on with the clip of scene `id` after it, in as many scenes as are needed to show it up to `end` seconds of the clip, as far as a film can hold it. */
export const continueClip = (film, id, end, most = MAX_FILM) => {
  let f = film, i = at(f, id); const base = f.scenes[i], rate = base.rate || 1; let from = base.from || 0; f = update(f, id, { dur: Math.min(MAX, (end - from) / rate, most - (length(f) - base.dur)) }); from += f.scenes[i].dur * rate;
  while (f.scenes.length < MAX_SCENES) { const d = Math.min(MAX, (end - from) / rate, most - length(f)); if (d < MIN) break; const { lines, accent, kicker, text, say, chapter, in: _, inFor, skip, full, ...rest } = base; f = insert(f, { ...rest, id: base.id, from: +from.toFixed(3), dur: d }, ++i); from += f.scenes[i].dur * rate; }
  return f;
};
/** The chapters of a film, [{t, name}]: a scene with `chapter` begins one. The first always begins with the film, as players and YouTube want it. */
export const chapters = (film) => { const at = starts(film), l = film.scenes.flatMap((s, i) => (s.chapter ? [{ t: at[i].start, name: s.chapter }] : [])); return l.length && l[0].t > 0 ? [{ t: 0, name: "Start" }, ...l] : l; };
/** Does the cut-out of the person reach over all that this scene shows of its clip? */
export const frontReaches = (s) => !s.front || ((s.from || 0) >= s.front.from - 0.05 && (s.from || 0) + s.dur * (s.rate || 1) <= s.front.to + 0.05);
/** What lies on a scene, lowest first: `over` is one thing or a list of up to four. */
export const layers = (s) => (Array.isArray(s.over) ? s.over : s.over ? [s.over] : []);
/** Put a list of layers on a scene object. */
const lay = (s, l) => { if (l.length > 4) no("a scene holds at most four things on top"); if (l.length) s.over = l.length > 1 ? l : l[0]; else delete s.over; };
export const setLayers = (film, id, l) => { const i = at(film, id); return edit(film, (s) => lay(s[i], clone(l))); };
/** Lay a picture or a second video on scenes: {asset, at, size?, shape?, opacity?, sound?}, in place of the same file if it is there already; null takes everything off, or only the file `asset`. With `from` (a video) it goes on from scene to scene. */
export const overlay = (film, ids, o, asset = o?.asset) => { let from = o?.from; const l = ids.map((id) => at(film, id)).sort((a, b) => a - b); return edit(film, (s) => l.forEach((i) => { const l = layers(s[i]), k = l.findIndex((y) => y.asset === asset); if (!o) return lay(s[i], asset ? l.filter((y) => y.asset !== asset) : []); const now = { ...clone(o), ...(from != null ? { from: snap(from) } : {}) }; lay(s[i], k < 0 ? [...l, now] : l.with(k, now)); if (from != null) from += s[i].dur; })); };
/** Change the picture of a clip or an image: light, contrast, colour, warmth… `null` takes one back, `{}` as whole patch changes nothing. */
export const adjust = (film, id, patch) => { const i = at(film, id); if (!["clip", "image"].includes(film.scenes[i].type)) no("only clips and pictures can be adjusted this way"); return edit(film, (s) => { const a = { ...s[i].adjust }; for (const [k, v] of Object.entries(patch || {})) if (v === null) delete a[k]; else a[k] = v; if (Object.keys(a).length) s[i].adjust = a; else delete s[i].adjust; }); };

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

const OPS = { move: (f, o) => move(f, o.id, o.to), trim: (f, o) => trim(f, o.id, o.dur, o.edge), split: (f, o) => split(f, o.id, o.at), duplicate: (f, o) => duplicate(f, o.id), remove: (f, o) => remove(f, o.id), insert: (f, o) => insert(f, o.scene, o.to), update: (f, o) => update(f, o.id, o.set || {}), setKey: (f, o) => setKey(f, o.id, o.key), removeKey: (f, o) => removeKey(f, o.id, o.t), draftVoice: (f) => draftVoice(f), fitVoice: (f, o) => fitVoice(f, o.seconds), film: (f, o) => setFilm(f, o.set || {}), cutRange: (f, o) => cutRange(f, o.from, o.to), speed: (f, o) => speed(f, o.id, o.by), lasting: (f, o) => lasting(f, o.seconds), adjust: (f, o) => adjust(f, o.id, o.set), overlay: (f, o) => overlay(f, o.ids, o.over, o.asset) };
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
