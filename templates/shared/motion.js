// Motion: the studio's own timeline for its films. Written for this project; it contains no code from another animation library.
// What an element looks like depends only on the moment asked for, never on which moments were shown before. That is what lets
// scenes be rendered in any order, by several workers, and be kept in a cache.
//   const tl = Motion.timeline(); tl.fromTo(".w", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.05, ease: "expo.out" }, 1.5); tl.time(1.7);
(() => {
  // ───────────── easing: named curves from 0 to 1 ─────────────
  const power = (n) => (p) => p ** (n + 1), curves = {
    power1: power(1), power2: power(2), power3: power(3), power4: power(4),
    sine: (p) => 1 - Math.cos((p * Math.PI) / 2), expo: (p) => (2 ** (10 * p) - 1) / 1023,
    back: (p, s = 1.70158) => p * p * ((s + 1) * p - s),
  };
  const cache = new Map(), easeOf = (name = "power1.out") => {
    if (typeof name === "function") return name;
    if (!cache.has(name)) {
      const m = /^(\w+)(?:\.(in|out|inOut))?(?:\(([\d.]+)\))?$/.exec(name), f = m && curves[m[1]], s = m?.[3] ? Number(m[3]) : undefined;
      if (!f && name !== "none" && name !== "linear") throw new Error(`Motion: unknown ease "${name}"`);
      cache.set(name, !f ? (p) => p : m[2] === "in" ? (p) => f(p, s) : m[2] === "inOut" ? (p) => (p < 0.5 ? f(2 * p, s) / 2 : 1 - f(2 - 2 * p, s) / 2) : (p) => 1 - f(1 - p, s));
    }
    return cache.get(name);
  };

  // ───────────── values ─────────────
  const CONTROL = new Set(["duration", "ease", "stagger", "delay", "repeat", "yoyo", "immediateRender", "onUpdate", "keyframes", "transformOrigin", "svgOrigin", "force3D", "data", "id"]);
  const MOVES = { x: 0, y: 0, z: 0, xPercent: 0, yPercent: 0, rotation: 0, rotationX: 0, rotationY: 0, scaleX: 1, scaleY: 1 };
  const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi, skeleton = (s) => String(s).replace(NUMBER, "#"), numbers = (s) => (String(s).match(NUMBER) || []).map(Number);
  const plain = (o) => !(o instanceof Element), round = (n) => Math.round(n * 1e4) / 1e4;
  /** What the browser makes of a value: colours as rgb, lengths in pixels. */
  function resolved(el, prop, value) { const kept = el.style[prop]; el.style[prop] = value; const out = getComputedStyle(el)[prop]; el.style[prop] = kept; return out; }
  const pixels = (el, v) => { if (typeof v === "number") return v; const n = parseFloat(v) || 0; return /em$/.test(v) ? n * parseFloat(getComputedStyle(el).fontSize) : n; };
  const still = (s) => String(s).replace(/(brightness|contrast|saturate|opacity)\([^)]*\)/g, "$1(1)").replace(/(blur|grayscale|sepia|hue-rotate|invert)\(\s*[\d.]+/g, "$1(0"); // a filter that does nothing
  /** A function p → value between two ends. */
  function between(el, prop, a, b) {
    if (typeof a === "number" && typeof b === "number") return (p) => a + (b - a) * p;
    a = String(a); b = String(b);
    if (prop === "color" || prop === "boxShadow" || prop.endsWith("Color")) { a = resolved(el, prop, a); b = resolved(el, prop, b); if (/^rgba/.test(a) !== /^rgba/.test(b)) [a, b] = [a, b].map((c) => c.replace(/^rgb\(([^)]+)\)/, "rgba($1, 1)")); }
    if (prop === "filter") { if (a === "none") a = still(b); if (b === "none") b = still(a); }
    if (skeleton(a) !== skeleton(b)) { const [ra, rb] = [resolved(el, prop, a), resolved(el, prop, b)]; if (skeleton(ra) !== skeleton(rb)) return (p) => (p < 1 ? a : b); [a, b] = [ra, rb]; }
    const from = numbers(a), to = numbers(b), text = skeleton(b).split("#");
    return (p) => text.reduce((s, t, i) => s + (i ? round(from[i - 1] + (to[i - 1] - from[i - 1]) * p) : "") + t, "");
  }

  // ───────────── one element (or plain object) and everything that happens to it ─────────────
  class Actor {
    constructor(target) { this.target = target; this.plain = plain(target); this.parts = new Map(); this.fixed = {}; this.shown = {}; this.flat = false; this.origin = null; if (!this.plain) this.styled(); }
    /** An element the page already moved with CSS keeps that position; "half its own size to the left or up" stays exactly that. */
    styled() {
      const el = this.target, css = getComputedStyle(el).transform; if (!css || css === "none") return;
      const m = new DOMMatrix(css), w = el.offsetWidth || 0, h = el.offsetHeight || 0, f = this.fixed, sx = Math.hypot(m.a, m.b), turn = (Math.atan2(m.b, m.a) * 180) / Math.PI;
      if (w && Math.abs(m.e + w / 2) < 1) f.xPercent = -50; else if (m.e) f.x = m.e;
      if (h && Math.abs(m.f + h / 2) < 1) f.yPercent = -50; else if (m.f) f.y = m.f;
      if (Math.abs(turn) > 0.01) f.rotation = turn; if (Math.abs(sx - 1) > 1e-4) f.scaleX = sx; const sy = sx ? (m.a * m.d - m.b * m.c) / sx : 1; if (Math.abs(sy - 1) > 1e-4) f.scaleY = sy;
    }
    part(prop) { if (!this.parts.has(prop)) this.parts.set(prop, []); return this.parts.get(prop); }
    base(prop) {
      if (prop in this.fixed) return this.fixed[prop];
      if (this.plain) return this.target[prop] ?? 0;
      if (prop in MOVES) return MOVES[prop];
      const v = getComputedStyle(this.target)[prop]; return /^-?[\d.]+(px)?$/.test(v) ? parseFloat(v) : v;
    }
    /** Give every change its starting value: its own, or where the one before it has arrived by then. */
    settle() {
      const el = this.target; for (const [prop, list] of this.parts) {
        const first = this.base(prop); list.sort((a, b) => a.at - b.at || a.order - b.order); this.parts.get(prop).first = first;
        list.forEach((c) => { const from = c.from === undefined ? this.value(prop, c.at, c) : c.from; c.value = between(el, prop, from, c.to); });
      }
    }
    /** The value at t. Of several changes to the same thing, one that is under way wins over one that is over. `until`: look only at those before it. */
    value(prop, t, until) {
      const list = this.parts.get(prop); let best = null;
      for (const c of list) { if (c === until || c.at > t) break; const live = t < c.at + c.length, was = best && t < best.at + best.length; if (!best || live || (!was && c.at + c.length >= best.at + best.length)) best = c; }
      if (best) return best.value(best.ease(best.progress(t)));
      let early = null; for (const c of list) if (c !== until && c.early && (!early || c.order > early.order)) early = c; // a scene that has not begun waits in its first position
      return early && !until ? early.value(0) : list.first;
    }
    draw(t) {
      const { target: el, shown } = this;
      if (this.plain) { for (const prop of this.parts.keys()) el[prop] = this.value(prop, t); return; }
      const m = {}; let moves = false, live = false;
      for (const [prop, list] of this.parts) {
        const v = this.value(prop, t); if (prop in MOVES) { m[prop] = v; moves = true; live ||= list.some((c) => t > c.at && t < c.at + c.length); continue; }
        const css = typeof v === "number" ? String(round(v)) : v; if (shown[prop] !== css) el.style[prop] = shown[prop] = css;
      }
      for (const k in this.fixed) if (k in MOVES && !(k in m)) { m[k] = this.fixed[k]; moves = true; }
      if (!moves) { for (const k in this.fixed) if (!this.parts.has(k) && shown[k] !== this.fixed[k]) el.style[k] = shown[k] = this.fixed[k]; return; }
      const g = (k) => round(m[k] ?? MOVES[k]), out = [];
      if (g("xPercent") || g("yPercent")) out.push(`translate(${g("xPercent")}%, ${g("yPercent")}%)`);
      if (g("z") || (live && !this.flat)) out.push(`translate3d(${g("x")}px, ${g("y")}px, ${g("z")}px)`); else if (g("x") || g("y")) out.push(`translate(${g("x")}px, ${g("y")}px)`);
      if (g("rotation")) out.push(`rotate(${g("rotation")}deg)`); if (g("rotationY")) out.push(`rotateY(${g("rotationY")}deg)`); if (g("rotationX")) out.push(`rotateX(${g("rotationX")}deg)`);
      if (g("scaleX") !== 1 || g("scaleY") !== 1) out.push(`scale(${g("scaleX")}, ${g("scaleY")})`);
      const css = out.join(" ") || "none"; if (shown.transform !== css) el.style.transform = shown.transform = css;
    }
  }
  const actors = new Map(), actorOf = (target) => { if (!actors.has(target)) actors.set(target, new Actor(target)); return actors.get(target); };
  const targetsOf = (x) => (typeof x === "string" ? [...document.querySelectorAll(x)] : x instanceof Element ? [x] : x && typeof x !== "function" && typeof x[Symbol.iterator] === "function" ? [...x].flatMap(targetsOf) : x ? [x] : []);
  /** {scale: 2} means both directions; lengths become pixels. */
  function spread(target, vars) {
    const out = {}; for (const [k, v] of Object.entries(vars || {})) {
      if (CONTROL.has(k) || v === undefined) continue; if (plain(target)) { out[k] = v; continue; }
      if (k === "scale") out.scaleX = out.scaleY = Number(v); else if (k in MOVES) out[k] = pixels(target, v); else out[k] = v;
    }
    return out;
  }
  function hold(actor, vars) {
    const el = actor.target; if (actor.plain) return; if (vars.force3D === false) actor.flat = true;
    if (vars.svgOrigin) { el.style.transformBox = "view-box"; el.style.transformOrigin = vars.svgOrigin.split(/\s+/).map((n) => `${parseFloat(n)}px`).join(" "); actor.origin = true; }
    else if (vars.transformOrigin) { el.style.transformOrigin = vars.transformOrigin; actor.origin = true; }
    if (!actor.origin && el instanceof SVGElement && el.ownerSVGElement) { el.style.transformBox = "fill-box"; el.style.transformOrigin = "50% 50%"; actor.origin = true; }
  }

  // ───────────── the timeline ─────────────
  let order = 0;
  class Tween {
    constructor(line, targets, vars, at, length, each) { Object.assign(this, { parent: line, timeline: line, vars, _targets: targets, _at: at, _length: length, _each: each, data: vars.data }); }
    targets() { return this._targets; } startTime() { return this._at; } duration() { return this._each; } totalDuration() { return this._length; } endTime() { return this._at + this._length; }
    globalTime(t = this.time()) { return this._at + t; } delay() { return 0; } timeScale() { return 1; } repeat() { return this.vars.repeat || 0; } isActive() { const t = this.parent.time(); return t >= this._at && t < this.endTime(); } kill() { return this; } pause() { return this; }
    progress() { return Math.min(1, Math.max(0, (this.parent.time() - this._at) / (this._length || 1))); } time() { return this.progress() * this._length; } totalTime() { return this.time(); }
  }
  class Timeline {
    constructor(vars = {}) { this.vars = vars; this.data = vars.data; this._time = 0; this._tweens = []; this._cast = new Set(); this._calls = []; this._ready = false; this._playing = null; this._speed = 1; queueMicrotask(() => { if (!this._ready) this.render(this._time); }); }
    fromTo(targets, from, to, at) { return this._add(targets, from, to, at); }
    to(targets, vars, at) { return this._add(targets, null, vars, at); }
    from(targets, vars, at) { return this._add(targets, vars, Object.fromEntries(Object.keys(vars).map((k) => [k, CONTROL.has(k) ? vars[k] : k in MOVES || k === "scale" ? (MOVES[k] ?? 1) : undefined])), at); }
    set(targets, vars, at) { return this._add(targets, null, { ...vars, duration: 0 }, at); }
    _add(what, from, vars, at = this.duration()) {
      const cast = targetsOf(what), each = Number(vars.duration ?? 0.5), gap = Number(vars.stagger || 0), turns = 1 + (vars.repeat || 0), ease = easeOf(vars.ease), early = !!from && vars.immediateRender !== false, start = Math.max(0, at + (vars.delay || 0));
      cast.forEach((target, i) => {
        const actor = actorOf(target), when = start + i * gap; this._cast.add(actor); hold(actor, { ...from, ...vars });
        const change = (prop, a, b, s, d, curve, n, first) => actor.part(prop).push({ from: a, to: b, at: s, length: d * n, order: order++, early: first, ease: curve, progress: (t) => { if (!d) return 1; const p = Math.min(n, Math.max(0, (t - s) / d)), k = Math.min(n - 1, Math.floor(p)), x = p - k; return vars.yoyo && k % 2 ? 1 - x : x; } });
        if (vars.keyframes) { const d = each / vars.keyframes.length; vars.keyframes.forEach((k, j) => { for (const [prop, v] of Object.entries(spread(target, k))) change(prop, undefined, v, when + j * d, d, easeOf(k.ease || vars.ease), 1, false); }); }
        else {
          const a = spread(target, from), b = spread(target, vars);
          for (const prop of new Set([...Object.keys(a), ...Object.keys(b)])) change(prop, from ? a[prop] : undefined, b[prop] ?? a[prop], when, each, ease, turns, early);
        }
      });
      const length = each * turns + Math.max(0, cast.length - 1) * gap; if (!cast.length) return this;
      this._tweens.push(new Tween(this, cast, vars, start, length, each)); if (vars.onUpdate) this._calls.push({ at: start, call: vars.onUpdate, begun: false }); this._ready = false; return this;
    }
    render(t) {
      if (!this._ready) { for (const a of this._cast) a.settle(); this._ready = true; }
      this._time = Math.max(0, t); for (const a of this._cast) a.draw(this._time);
      for (const c of this._calls) if (this._time >= c.at || c.begun) { c.begun = true; c.call(); } return this;
    }
    duration() { return this._tweens.reduce((m, x) => Math.max(m, x.endTime()), 0); } totalDuration() { return this.duration(); }
    time(t) { return t === undefined ? this._time : this.render(t); } totalTime(t) { return this.time(t); } seek(t) { return this.render(Number(t) || 0); }
    progress(p) { return p === undefined ? this._time / (this.duration() || 1) : this.render(p * this.duration()); }
    getChildren(nested = true, tweens = true) { return tweens ? [...this._tweens] : []; } getTweensOf(x) { const list = targetsOf(x); return this._tweens.filter((w) => w._targets.some((y) => list.includes(y))); }
    globalTime(t) { return t ?? this._time; } startTime() { return 0; } timeScale(s) { if (s === undefined) return this._speed; this._speed = s; return this; } invalidate() { this._ready = false; return this; } eventCallback() { return this; } isActive() { return !!this._playing; } repeat() { return 0; } delay() { return 0; }
    paused(on) { if (on === undefined) return !this._playing; return on ? this.pause() : this.play(); }
    pause(t) { this._playing = null; return t === undefined ? this : this.render(t); }
    play(from) { if (from !== undefined) this.render(from); this._playing = true; return this; } // the page that shows the film moves the time; the timeline has no clock of its own
    kill() { this.pause(); return this; }
  }
  /** Put elements into a position that no timeline changes later, or that it starts from. */
  function set(what, vars) { for (const target of targetsOf(what)) { const a = actorOf(target); hold(a, vars); Object.assign(a.fixed, spread(target, vars)); if (a.plain) Object.assign(target, a.fixed); else if (!a.parts.size) a.draw(0); } }
  window.Motion = { version: "1.0.0", timeline: (vars) => new Timeline(vars), set, ease: easeOf };
})();
