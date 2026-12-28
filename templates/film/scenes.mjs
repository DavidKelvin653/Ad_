// What a film may contain: the scene types, their options and limits. Used by validation, the API, the director and the editor.
import { MOLECULES, expression } from "./physics.mjs";
import { findPlace, findCountry } from "./geo.mjs";
import { mapTime, frontReaches } from "../../app/timeline.mjs";
import { TONES } from "../../adapters/voice/tones.mjs";

export const WORLDS = { aurora: "Slow light and drifting points", terrain: "Flight over a landscape", city: "Flight through a city at night", tunnel: "Flight through rings", particles: "A turning ring of particles", cells: "Drifting living cells", studio: "Bright coloured studio", sunrise: "Low sun", plain: "Bare dark wall" };
export const STAGES = ["studio", "sunrise"]; // the backgrounds a product can stand in; otherwise it stands in the dark
export const SHOTS = { orbit: "Travel around the product", push: "Slow move closer", hero: "Low angle", top: "From above down to eye level", macro: "Close-up with a blurred background", sweep: "Light travels across it in the dark", fly: "Flies in fast, then drifts", rise: "Spins up into view", explode: "Parts move apart, with labels", tour: "Opens up and visits each part" };
export const SETS = { studio: "Dark studio with a glossy floor", water: "Standing in calm water", sun: "Morning sun and leaf shadows", silk: "On flowing silk", marble: "On marble, by a bright window", wood: "On a wooden table in a café", city: "On a city square at night", forest: "On a stone in the forest" }; // places to film a product in Blender
export const MOVES = { orbit: "Travel around it", push: "Slowly closer", rise: "From low down, upwards", macro: "Very close along it", drift: "Hardly moving", pull: "From a detail to the whole" };
/** What can be filmed in Blender besides a 3D model, and from which kind of scene it is made. */
export const FORMS = {
  cutout: { label: "Your photo, without its background", types: ["image"] }, box: { label: "A box with your picture on the front", types: ["image"] }, can: { label: "A can with your label", types: ["image"] }, bottle: { label: "A bottle with your label", types: ["image"] },
  phone: { label: "On a phone", types: ["image", "clip"] }, laptop: { label: "On a laptop", types: ["image", "clip"] }, logo: { label: "Your logo in 3D", types: ["title"] },
};
export const FINISHES = { own: "Its own colours", gold: "Gold", chrome: "Chrome", light: "Glowing" }; // of a logo
export const EFFECTS = { splash: { label: "A splash of water", sets: ["studio", "water"] }, unveil: { label: "A cloth is pulled away", sets: ["studio", "sun", "marble", "wood"] }, mist: { label: "Low mist", sets: ["studio", "water"] } };
export const shootable = (s) => s?.type === "product" || Object.values(FORMS).some((f) => f.types.includes(s?.type));
/** What a scene is filmed as when it does not say. */
export const formOf = (s) => (s.type === "product" ? "model" : s.shoot?.as || { image: "cutout", clip: "phone", title: "logo" }[s.type]);
export const OPENS = ["explode", "tour"]; // moves that need named parts
export const SIMS = {
  orbits: { label: "Planet orbits", params: { bodies: "1-5 of {name, a (AU), e (0-0.9), phase?}", yearsPerSecond: "0.05-5" } },
  waves: { label: "Two waves meeting", params: { wavelength: "0.4-3", separation: "0-6", speed: "0.2-3" } },
  projectile: { label: "Thrown object", params: { speed: "m/s", angle: "degrees 5-89", g: "m/s²", height: "m", rate: "playback speed 0.1-5" } },
  pendulum: { label: "Pendulum", params: { length: "m 0.1-10", angle: "degrees 2-170", g: "m/s²" } },
  fall: { label: "Things falling into a tray", params: { count: "3-60", g: "m/s²", bounce: "0-0.9" } },
  rain: { label: "Things rain down around your product", params: { count: "3-60", g: "m/s²", bounce: "0-0.9" } },
  dominoes: { label: "Row of dominoes", params: { count: "3-60", g: "m/s²" } },
  tower: { label: "Ball hits a wall of blocks", params: { count: "3-60", g: "m/s²", bounce: "0-0.9" } },
  molecule: { label: "Molecule", params: { molecule: Object.keys(MOLECULES).join(" | ") } },
  dna: { label: "DNA", params: { sequence: "6-30 letters A, C, G, T" } },
};
export const TRANSITIONS = { cut: "Cut", dissolve: "Dissolve", fade: "Through black", flash: "Through white", zoom: "Zoom blur", panel: "Colour panel" };
export const LOOKS = {
  clean: { bloom: 0.3, vignette: 0.15, grain: 0.015, aberration: 0, exposure: 1.05 },
  cinematic: { bloom: 0.55, vignette: 0.45, grain: 0.035, aberration: 0.012, exposure: 1 },
  noir: { bloom: 0.4, vignette: 0.7, grain: 0.06, aberration: 0.006, exposure: 0.8 },
  documentary: { bloom: 0.25, vignette: 0.35, grain: 0.05, aberration: 0, exposure: 0.95 },
  fashion: { bloom: 0.35, vignette: 0.12, grain: 0.02, aberration: 0, exposure: 1.08 },
  vivid: { bloom: 0.85, vignette: 0.25, grain: 0.02, aberration: 0.018, exposure: 1.15 },
};
export const TYPES = {
  title: { label: "Words", needs: "lines" }, product: { label: "3D product", needs: "a .glb model" }, science: { label: "Science animation", needs: "sim" }, plot: { label: "Function graph", needs: "plot" },
  map: { label: "Map", needs: "places" }, chart: { label: "Figures", needs: "items with values" }, points: { label: "Points", needs: "items" }, screen: { label: "Screenshot tour", needs: "asset and parts" }, alerts: { label: "Pile of messages", needs: "items" }, image: { label: "Picture", needs: "asset" }, clip: { label: "Video clip", needs: "asset" }, cta: { label: "End card", needs: "nothing" },
};
/** Changes to the picture of a clip or an image; what is left out stays as filmed. */
export const ADJUST = { light: [0.3, 2], contrast: [0.3, 2], colour: [0, 3], warmth: [-1, 1], blur: [0, 10], sharpen: [0, 1], zoom: [1, 4] };
/** A picture or a second video lying on a scene: where, and cut to which shape. */
export const PLACES = { "top-left": "Top left", "top-right": "Top right", "bottom-left": "Bottom left", "bottom-right": "Bottom right", center: "Middle" };
export const SHAPES = { round: "Round", square: "Square", wide: "Wide", tall: "Tall" };
/** What lies on a scene, lowest first: `over` is one thing or a list. */
export const layersOf = (s) => (Array.isArray(s.over) ? s.over : s.over ? [s.over] : []);
/** How captions look: {color, size: small|large, place: top|middle, box: false for no dark box}. */
export const captionStyleProblem = (c) => (c == null || (typeof c === "object" && !Array.isArray(c) && Object.entries(c).every(([k, v]) => (k === "color" ? /^#[0-9a-f]{6}$/i.test(v) : k === "size" ? ["small", "large"].includes(v) : k === "place" ? ["top", "middle"].includes(v) : k === "box" ? v === false : false))) ? null : "captionStyle: color #rrggbb, size small or large, place top or middle, box false");
export const LIMITS = { scenes: 120, minDur: 1, maxDur: 30, total: 600, lines: 3, items: 5, alerts: 8, keys: 12 };
const DEFAULT_SIM = { orbits: { yearsPerSecond: 0.4 }, waves: { wavelength: 1, separation: 3, speed: 1 }, projectile: { speed: 20, angle: 45, g: 9.80665, height: 0, rate: 1 }, pendulum: { length: 1, angle: 40, g: 9.80665 }, fall: { count: 24, g: 9.80665, bounce: 0.3 }, rain: { count: 40, g: 9.80665, bounce: 0.35 }, dominoes: { count: 24, g: 9.80665, bounce: 0.05 }, tower: { count: 30, g: 9.80665, bounce: 0.1 }, molecule: {}, dna: {} };
const RANGE = { yearsPerSecond: [0.05, 5], wavelength: [0.4, 3], separation: [0, 6], speed: [0.2, 1000], angle: [2, 170], g: [0.1, 30], height: [0, 1000], rate: [0.1, 5], length: [0.1, 10], count: [3, 60], bounce: [0, 0.9] };
const KEY_RANGE = { yaw: [-20, 20], pitch: [-1.2, 1.5], dist: [0.3, 4], light: [0, 2], x: [0, 1], y: [0, 1] };

/** Fill in what a scene leaves out. Never changes what the user set. */
export function normaliseScene(s, i, n) {
  const o = { ...s };
  o.id ??= `s${i + 1}`; o.dur ??= 4; o.in ??= "cut"; o.seed ??= i + 1;
  if (o.type === "product") { o.shot ??= "orbit"; o.align ??= "left"; } else if (o.type === "science") { o.align ??= "left"; o.sim = { ...DEFAULT_SIM[o.sim?.kind], ...(o.sim?.kind === "fall" && o.sim.product ? { count: 12 } : {}), ...o.sim }; } else if (o.type === "map") o.align ??= o.lines?.length || o.text ? "left" : "center"; else o.world ??= "aurora";
  if (o.type === "cta" && o.product) { o.shot ??= "rise"; o.align ??= "left"; }
  if (["screen", "alerts"].includes(o.type) && o.align !== "right") o.align = "left"; // the picture has its own place beside the words
  o.align ??= o.type === "title" || o.type === "cta" ? "center" : "left";
  return o;
}
/** Every problem of a film, in words. `ctx`: {model parts, asset roles by type}. */
export function filmProblems(film, { parts = null, assets = {}, logo = null } = {}) {
  const p = [], scenes = film?.scenes, num = (v, [a, b]) => Number.isFinite(v) && v >= a && v <= b, str = (v, max) => v == null || (typeof v === "string" && v.length <= max), has = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
  if (!Array.isArray(scenes) || !scenes.length || scenes.length > LIMITS.scenes) return [`content.scenes: 1-${LIMITS.scenes} scenes`];
  if (film.look != null && !has(LOOKS, film.look)) p.push(`content.look: one of ${Object.keys(LOOKS).join(", ")}`);
  const ids = new Set();
  scenes.forEach((s, i) => {
    const at = `scene ${i + 1}`, need = (ok, m) => { if (!ok) p.push(`${at}: ${m}`); };
    if (!s || typeof s !== "object" || !has(TYPES, s.type)) return p.push(`${at}: type must be one of ${Object.keys(TYPES).join(", ")}`);
    const id = s.id ?? `s${i + 1}`; need(typeof id === "string" && /^[a-z][a-z0-9-]{0,30}$/.test(id) && !["root", "gl", "soundtrack", "wm", "ad-tag"].includes(id) && !/^cap-/.test(id), "id: small letters, digits and '-', starting with a letter"); need(!ids.has(id), `the id "${id}" is used twice`); ids.add(id);
    need(s.dur == null || num(s.dur, [LIMITS.minDur, LIMITS.maxDur]), `dur: ${LIMITS.minDur}-${LIMITS.maxDur} seconds`);
    need(s.in == null || has(TRANSITIONS, s.in), `in: one of ${Object.keys(TRANSITIONS).join(", ")}`); need(s.inFor == null || num(s.inFor, [0.2, 2]), "inFor: 0.2 to 2 seconds"); need(s.out == null || ["fade", "flash"].includes(s.out), "out: fade or flash, on the last scene"); need(s.align == null || ["left", "right", "center", "lower"].includes(s.align), "align: left, right, center or lower");
    need(s.world == null || has(WORLDS, s.world), `world: one of ${Object.keys(WORLDS).join(", ")}`); need(s.seed == null || (Number.isInteger(s.seed) && s.seed >= 0 && s.seed < 1e6), "seed: a whole number");
    need(s.lines == null || (Array.isArray(s.lines) && s.lines.length <= LIMITS.lines && s.lines.every((l) => typeof l === "string" && l.trim() && l.length <= 60)), `lines: up to ${LIMITS.lines} lines of 60 letters`); need(s.accent == null || (Array.isArray(s.accent) && s.accent.every((l) => typeof l === "string")), "accent: a list of words");
    need(s.skip == null || num(s.skip, [0, LIMITS.total]), "skip: seconds"); need(s.full == null || num(s.full, [LIMITS.minDur, LIMITS.total]), "full: seconds"); need(s.chapter == null || (typeof s.chapter === "string" && s.chapter.trim() && s.chapter.length <= 60 && !/[\n\r]/.test(s.chapter)), "chapter: a name of up to 60 letters on one line");
    need(s.say == null || (typeof s.say === "string" && s.say.trim() && s.say.length <= 300), "say: up to 300 letters for the voice"); need(s.tone == null || has(TONES, s.tone), `tone: one of ${Object.keys(TONES).join(", ")}`); need(s.take == null || (Number.isInteger(s.take) && s.take >= 0 && s.take <= 99), "take: a whole number from 0 to 99"); need(s.music == null || ["quiet", "off"].includes(s.music), "music: quiet or off"); need(s.focus == null || num(s.focus, [0, 100]), "focus: 0 (left) to 100 (right)"); need(str(s.kicker, 40), "kicker: up to 40 letters"); need(str(s.text, 180), "text: up to 180 letters");
    need(s.word == null || (typeof s.word === "string" && s.word.trim() && s.word.length <= 12), "word: one word of up to 12 letters"); need(s.word == null || s.type === "product", "word: only a product scene has a word behind it"); need(s.big == null || typeof s.big === "boolean", "big: true or false");
    if (s.type === "cta" && s.product) { need(parts, "product: needs a 3D model: an asset with role \"model\" (.glb)"); need(s.shot == null || (has(SHOTS, s.shot) && !OPENS.includes(s.shot)), "shot: a camera move other than explode or tour"); }
    if (s.type === "title") need(s.lines?.length || s.shoot, "lines are required");
    if (s.shoot != null) {
      const k = s.shoot, form = has(FORMS, k?.as) ? FORMS[k.as] : null; need(typeof k === "object" && has(SETS, k?.set), `shoot.set: one of ${Object.keys(SETS).join(", ")}`); need(k?.move == null || has(MOVES, k.move), `shoot.move: one of ${Object.keys(MOVES).join(", ")}`); need(k?.quality == null || ["quick", "good", "best"].includes(k.quality), "shoot.quality: quick, good or best");
      need(shootable(s), "shoot: only for a product, a picture, a clip or words"); need(k?.as == null ? s.type !== "clip" : s.type !== "product" && form?.types.includes(s.type), `shoot.as: ${Object.entries(FORMS).filter(([, f]) => f.types.includes(s.type)).map(([n]) => n).join(", ") || "leave it out for a 3D model"}`);
      need(k?.finish == null || (s.type === "title" && has(FINISHES, k.finish)), `shoot.finish: for a logo, one of ${Object.keys(FINISHES).join(", ")}`); need(k?.effect == null || (s.type !== "title" && has(EFFECTS, k.effect) && EFFECTS[k.effect].sets.includes(k.set)), `shoot.effect: ${Object.entries(EFFECTS).map(([n, e]) => `${n} (${e.sets.join(" or ")})`).join(", ")}; not with a logo`);
      need(s.shot !== "tour" && !s.word && !s.keys?.length && !s.front && !s.subs?.length, "shoot: not together with a tour, a big word behind the product, a camera path of your own, a person cut out, or captions of the clip"); need(s.shot !== "explode" || (k?.move !== "macro" && !k?.effect), "shoot: a product that opens up is not filmed very close, and without splash, cloth or mist"); need((s.full ?? s.dur ?? 4) <= 12, "shoot: up to 12 seconds"); if (s.type === "title") need(logo !== false, "shoot: needs your logo, in the brand kit");
    }
    if (s.type === "product") {
      need(parts, "needs a 3D model: an asset with role \"model\" (.glb)"); need(s.shot == null || has(SHOTS, s.shot), `shot: one of ${Object.keys(SHOTS).join(", ")}`);
      if (OPENS.includes(s.shot)) { need(Array.isArray(s.parts) && s.parts.length >= 2 && s.parts.length <= LIMITS.items && s.parts.every((x) => x?.title), `${s.shot} needs 2-5 parts {node, title, text?}`); need(s.shot !== "tour" || (s.dur ?? 4) >= 1.6 + 0.6 * (s.parts?.length || 0), "dur: a tour needs 1.6 seconds and 0.6 more for every part"); for (const x of Array.isArray(s.parts) ? s.parts : []) need(!parts || parts.includes(x?.node), `the model has no part called "${x?.node}" (it has: ${(parts || []).slice(0, 12).join(", ") || "no named parts"})`); }
      if (s.keys != null) { need(Array.isArray(s.keys) && s.keys.length <= LIMITS.keys, `keys: up to ${LIMITS.keys}`); for (const k of Array.isArray(s.keys) ? s.keys : []) { need(num(k?.t, [0, LIMITS.maxDur]), "every key needs t (seconds into the scene)"); for (const [n, v] of Object.entries(k || {})) if (n !== "t") need(has(KEY_RANGE, n) && num(v, KEY_RANGE[n]), `key ${n}: ${has(KEY_RANGE, n) ? `${KEY_RANGE[n][0]} to ${KEY_RANGE[n][1]}` : `unknown; use ${Object.keys(KEY_RANGE).join(", ")}`}`); } }
    }
    if (s.type === "science") {
      const m = s.sim || {}; if (!has(SIMS, m.kind)) return p.push(`${at}: sim.kind must be one of ${Object.keys(SIMS).join(", ")}`);
      for (const [k, r] of Object.entries(RANGE)) if (m[k] != null) need(num(m[k], r), `sim.${k}: ${r[0]} to ${r[1]}`);
      if (m.product != null) need(typeof m.product === "boolean" && ["fall", "tower"].includes(m.kind), "sim.product: true or false, for fall and tower"); if (m.kind === "rain" || m.product) need(parts, "needs a 3D model: an asset with role \"model\" (.glb)"); if (m.kind === "fall" && m.product) need((m.count ?? 12) <= 24, "sim.count: up to 24 copies of the product");
      need(m.count == null || Number.isInteger(m.count), "sim.count: a whole number");
      if (m.kind === "projectile" && m.angle != null) need(num(m.angle, [5, 89]), "sim.angle: 5 to 89");
      if (m.kind === "orbits") need(Array.isArray(m.bodies) && m.bodies.length >= 1 && m.bodies.length <= 5 && m.bodies.every((b) => num(b?.a, [0.1, 40]) && num(b.e ?? 0, [0, 0.9]) && num(b.phase ?? 0, [0, 1]) && num(b.size ?? 0.07, [0.02, 0.2]) && str(b.name, 20) && (b.color == null || /^#[0-9a-f]{6}$/i.test(b.color))), "sim.bodies: 1-5 of {name, a 0.1-40 AU, e 0-0.9}");
      if (m.kind === "molecule") need(has(MOLECULES, m.molecule), `sim.molecule: one of ${Object.keys(MOLECULES).join(", ")}`); if (m.kind === "dna") need(/^[ACGT]{6,30}$/.test(m.sequence || ""), "sim.sequence: 6-30 letters A, C, G, T");
    }
    if (s.type === "map") {
      const l = s.places; if (!Array.isArray(l) || !l.length || l.length > 8) p.push(`${at}: places: 1-8 names, or {name, lat, lon}`); else { for (const x of l) if (!findPlace(typeof x === "string" ? x.slice(0, 80) : x)) p.push(`${at}: the map does not know “${String(x?.name ?? x).slice(0, 40)}”: write the largest town nearby (or, through the API, {name, lat, lon})`); need((s.full ?? s.dur ?? 4) >= mapTime(l.length) * 0.6 - 0.05, `a map with ${l.length} place${l.length > 1 ? "s" : ""} needs at least ${(mapTime(l.length) * 0.6).toFixed(1)} seconds`); }
      need(s.route == null || typeof s.route === "boolean", "route: true or false"); need(s.countries == null || (Array.isArray(s.countries) && s.countries.length <= 30), "countries: up to 30 names"); for (const x of Array.isArray(s.countries) ? s.countries : []) need(findCountry(x), `the map does not know the country “${String(x).slice(0, 40)}”`);
    }
    if (s.type === "plot") { const g = s.plot || {}, pair = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[0] < v[1]; need(pair(g.x) && pair(g.y), "plot.x and plot.y: [from, to]"); need(Array.isArray(g.fns) && g.fns.length >= 1 && g.fns.length <= 3, "plot.fns: 1-3 of {expr, label?}"); for (const f of Array.isArray(g.fns) ? g.fns : []) try { expression(f?.expr); } catch (e) { need(false, e.message); } }
    if (s.type === "chart") need(Array.isArray(s.items) && s.items.length >= 1 && s.items.length <= LIMITS.items && s.items.every((x) => x && Number.isFinite(x.value) && x.value >= 0 && x.label), "items: 1-5 of {value (0 or more), label, prefix?, unit?}");
    if (s.type === "points") need(Array.isArray(s.items) && s.items.length >= 1 && s.items.length <= LIMITS.items && s.items.every((x) => x?.title), "items: 1-5 of {title, text?, icon?}");
    if (["screen", "alerts"].includes(s.type)) need(!s.text, "text: this kind of scene has no sentence of its own");
    if (s.type === "alerts") { need(Array.isArray(s.items) && s.items.length >= 1 && s.items.length <= LIMITS.alerts && s.items.every((x) => typeof x?.title === "string" && x.title.trim() && x.title.length <= 40 && str(x.text, 40)), `items: 1-${LIMITS.alerts} of {title, text?, icon?}, each up to 40 letters`); need(s.done == null || (typeof s.done === "string" && s.done.trim() && s.done.length <= 14), "done: a stamp of up to 14 letters"); }
    if (s.type === "screen") { need(assets[s.asset] === "image", "asset must name a picture in the film's assets"); need(Array.isArray(s.parts) && s.parts.length >= 1 && s.parts.length <= LIMITS.items && s.parts.every((x) => typeof x?.title === "string" && x.title.trim() && x.title.length <= 60 && Array.isArray(x.box) && x.box.length === 4 && x.box.every((v) => num(v, [0, 1])) && x.box[2] >= 0.02 && x.box[3] >= 0.02 && x.box[0] + x.box[2] <= 1.001 && x.box[1] + x.box[3] <= 1.001), "parts: 1-5 of {title, text?, box: [left, top, width, height] from 0 to 1}"); need((s.dur ?? 4) >= 1.6 + 0.6 * (s.parts?.length || 0), "dur: 1.6 seconds and 0.6 more for every part"); }
    if (Array.isArray(s.parts)) need(s.parts.every((x) => str(x?.cue, 40)), "cue: up to 40 letters");
    if (s.type === "image" || s.type === "clip") need(assets[s.asset] === (s.type === "image" ? "image" : "video"), `asset must name ${s.type === "image" ? "a picture" : "a video"} in the film's assets`); if (s.type === "clip") { need(s.from == null || num(s.from, [0, 36000]), "from: seconds into the clip"); need(s.rate == null || num(s.rate, [0.25, 4]), "rate: 0.25 to 4"); need(s.sound == null || typeof s.sound === "boolean", "sound: true or false"); need(s.volume == null || num(s.volume, [0, 3]), "volume: 0 to 3"); need(s.clean == null || typeof s.clean === "boolean", "clean: true or false"); need(s.steady == null || typeof s.steady === "boolean", "steady: true or false"); need(s.subs == null || (Array.isArray(s.subs) && s.subs.length <= 400 && s.subs.every((x) => num(x?.from, [0, 36000]) && num(x.to, [0, 36000]) && x.to > x.from && typeof x.text === "string" && x.text.trim() && x.text.length <= 120 && (x.at == null || (Array.isArray(x.at) && x.at.length <= 60 && x.at.every((t) => num(t, [0, 600])))))), "subs: up to 400 of {from, to, text, at?}, in seconds of the clip"); }
    if (s.front != null) { need(s.type === "clip" && s.front && assets[s.front.asset] === "video" && num(s.front.from, [0, 36000]) && num(s.front.to, [0, 36000]), "front: {asset, from, to}, the person of this clip cut out"); if (s.type === "clip" && s.front) need(frontReaches(s), `the person was cut out from ${s.front.from} to ${s.front.to} seconds of the clip, and the scene now shows more; ask again to put the words behind the person`); }
    need(s.ink == null || (["clip", "image"].includes(s.type) && typeof s.ink === "boolean"), "ink: true or false, dark words on bright footage"); need(s.glare == null || typeof s.glare === "boolean", "glare: true or false");
    need(s.still == null || (s.type === "image" && typeof s.still === "boolean"), "still: true or false, only for pictures");
    if (Array.isArray(s.over)) need(s.over.length > 0 && s.over.length <= 4, "over: one to four things on top");
    if (s.over != null) for (const o of Array.isArray(s.over) ? s.over.slice(0, 4) : [s.over]) { need(o && typeof o === "object" && ["image", "video"].includes(assets[o.asset]), "over.asset must name a picture or a video in the film's assets"); need(has(PLACES, o?.at), `over.at: one of ${Object.keys(PLACES).join(", ")}`); need(o?.size == null || num(o.size, [0.05, 1]), "over.size: 0.05 to 1 of the width"); need(o?.shape == null || has(SHAPES, o.shape), `over.shape: one of ${Object.keys(SHAPES).join(", ")}`); need(o?.from == null || num(o.from, [0, 36000]), "over.from: seconds into the video"); need(o?.opacity == null || num(o.opacity, [0.1, 1]), "over.opacity: 0.1 to 1"); need(o?.sound == null || typeof o.sound === "boolean", "over.sound: true or false"); }
    if (s.adjust != null) { const a = s.adjust; need(["clip", "image"].includes(s.type) && typeof a === "object" && !Array.isArray(a), "adjust: only for clips and pictures"); for (const [k, v] of Object.entries(a || {})) need(k === "flip" ? ["side", "over"].includes(v) : k === "turn" ? [90, 180, 270].includes(v) : k === "move" ? ["in", "out"].includes(v) : has(ADJUST, k) && num(v, ADJUST[k]), `adjust.${k}: ${has(ADJUST, k) ? ADJUST[k].join(" to ") : "flip side or over, turn 90, 180 or 270, move in or out"}`); }
  });
  return p;
}
/** Statements in a film that need proof. */
export const filmClaims = (film) => (film.scenes || []).flatMap((s) => [...(s.type === "points" ? s.items || [] : []).map((x) => x?.title), ...(s.type === "chart" ? s.items || [] : []).map((x) => figure(x)), ...(s.parts || []).map((x) => x?.title)]).filter(Boolean);
export const figure = (x) => `${x.prefix || ""}${x.value}${x.unit || ""} ${x.label}`;
