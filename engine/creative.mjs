// Creative direction. From what the customer says about their subject it writes several different films, criticises and
// repairs each one, and scores them by things that can be measured. It is a rule system, not a mind: ideas come from a set of
// story forms, and every word on screen comes from the request. A language model on this computer may choose between the
// finished concepts (engine/localmodel.mjs); it never writes text.
//   concepts({ name, audience?, pain?, outcome?, action?, points?, facts?, science?, plot?, model?, parts?, images?, clips?, cta?, seconds?, colors?, seed? })
import { suggestHooks } from "./hooks.mjs";
import { promises } from "../app/claims.mjs";
import { filmProblems, filmClaims } from "../templates/film/scenes.mjs";
import { open } from "../app/timeline.mjs";

const wordsIn = (s) => [...(s.lines || []), s.kicker, s.text, ...(s.items || []).flatMap((x) => [x.title, x.text, x.label]), ...(s.parts || []).flatMap((x) => [x.title, x.text])].filter(Boolean).join(" ").split(/\s+/).filter(Boolean).length;
/** Seconds a viewer needs: 3 words a second, plus the time the words take to arrive. */
export const readingTime = (s) => +(1 + wordsIn(s) / 3).toFixed(2);
const two = (t, max = 22) => { const w = String(t).trim().split(/\s+/), out = [""]; max = Math.max(max, Math.ceil(String(t).length / 3) + 6); for (const x of w) { if (out.at(-1) && `${out.at(-1)} ${x}`.length > max && out.length < 3) out.push(x); else out[out.length - 1] = `${out.at(-1)} ${x}`.trim(); } return out; };
const cap = (t) => { const s = String(t).trim(); return s ? s[0].toUpperCase() + s.slice(1) : s; }, end = (t) => (/[.!?…]$/.test(t) ? t : `${t}.`);
const last = (lines) => [String(lines.at(-1)).split(/\s+/).at(-1).replace(/[^\p{L}\p{N}]/gu, "")].filter(Boolean);

const rows = (l) => (l.every((x) => x.length <= 30) ? l.slice(0, 3) : two(l.join(" ")));
function kit(r) {
  const seed = Number.isInteger(r.seed) ? r.seed : [...String(r.name)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7), hooks = r.hook ? [{ lines: two(r.hook) }] : suggestHooks({ product: r.name, pain: r.pain, outcome: r.outcome, action: r.action, audience: r.audience }, { limit: 9 }).filter((h) => h.id !== "one-place" && h.lines.join(" ").length <= 90); // that line is a claim about software
  const points = (r.points || []).map((p) => (typeof p === "string" ? { title: p } : p)).slice(0, 5), facts = (r.facts || []).slice(0, 5), title = (lines, o = {}) => ({ type: "title", lines, accent: last(lines), ...o });
  return { seed, word: String(r.name).trim().split(/\s+/).find((w) => w.length <= 10)?.toUpperCase(), hook: (i) => (hooks.length ? rows(hooks[i % hooks.length].lines) : two(r.name)), title, points, facts,
    pain: r.pain && title(two(end(cap(r.pain)))), outcome: r.outcome && title(two(end(cap(r.outcome)))), cta: { type: "cta", dur: 4, product: r.model ? true : undefined, world: r.model ? "studio" : undefined, lines: r.outcome ? two(end(cap(r.outcome))) : undefined },
    list: points.length && { type: "points", lines: two(r.name), items: points }, chart: facts.length && { type: "chart", lines: two(r.name), items: facts },
    media: [...(r.images || []).map((asset) => ({ type: "image", asset, align: "lower" })), ...(r.clips || []).map((asset) => ({ type: "clip", asset, align: "lower" }))],
    shot: (shot, o = {}) => ({ type: "product", shot, ...o }), open: r.parts?.length >= 2 && { type: "product", shot: "tour", world: "studio", lines: two(r.name), parts: r.parts.slice(0, 5) }, sims: [].concat(r.science || []).map((s) => ({ type: "science", ...s })), plots: [].concat(r.plot || []).map((p) => ({ type: "plot", ...p })) };
}
// story forms: what each needs, and its beats in order
export const FORMS = {
  reveal: { title: "The reveal", idea: "Keep the product in the dark, let light find it, then open it up.", look: "cinematic", worlds: ["aurora", "particles"], if: (r) => r.model, beats: (k, r) => [k.shot("sweep", { lines: two(r.name), in: "fade" }), k.shot("macro", { lines: k.hook(0), in: "zoom", align: "right" }), k.open || k.list, k.shot("fly", { in: "flash", world: "studio", word: k.word, align: "lower", lines: k.outcome?.lines }), k.cta] },
  turn: { title: "The turn", idea: "Start with the problem your viewer knows, then change the mood in one cut.", look: "noir", worlds: ["city", "aurora", "terrain"], if: (r) => r.pain, beats: (k, r) => [{ ...k.pain, in: "fade" }, r.model ? k.shot("fly", { in: "flash", world: "studio", lines: two(r.name), big: true }) : { ...(k.outcome || k.title(two(r.name))), in: "flash" }, k.media[0], k.list, k.chart, k.cta] },
  proof: { title: "The proof", idea: "Open on your strongest number and let the evidence sell.", look: "clean", worlds: ["particles", "tunnel", "aurora"], if: (r) => r.facts?.length, beats: (k, r) => [{ ...k.chart, in: "fade", lines: k.hook(1) }, r.model && k.shot("rise", { lines: two(r.name), in: "panel", world: "sunrise" }), k.media[0], k.list, k.cta] },
  journey: { title: "The journey", idea: "One continuous flight where every idea arrives as you travel.", look: "vivid", worlds: ["terrain", "tunnel", "city", "particles"], if: () => true, beats: (k, r) => [{ ...k.title(k.hook(2)), in: "fade" }, ...k.points.slice(0, 3).map((p) => ({ type: "points", items: [p], in: "zoom" })), r.model && k.shot("top", { lines: two(r.name), in: "zoom" }), k.media[0], k.cta] },
  lesson: { title: "The lesson", idea: "Ask, show it happening, then say what it means.", look: "clean", worlds: ["cells", "aurora", "particles"], if: (r) => r.science || r.plot, beats: (k, r) => [{ ...k.title(r.hook ? two(r.hook) : two(r.name)), in: "fade" }, ...k.sims, ...k.plots, k.chart, k.list, k.cta] },
  documentary: { title: "The documentary", idea: "A calm story in your own pictures: ask, look closer, say what it means.", look: "documentary", worlds: ["plain"], if: (r) => (r.images?.length || 0) + (r.clips?.length || 0) >= 2, beats: (k, r) => [{ ...k.media[0], in: "fade", lines: k.hook(0) }, ...k.media.slice(1, 4).map((m, i) => ({ ...m, in: "dissolve", inFor: 1, lines: k.points[i] && two(k.points[i].title) })), k.pain && { ...k.pain, in: "fade" }, k.chart, ...k.media.slice(4, 7).map((m) => ({ ...m, in: "dissolve", inFor: 1 })), k.cta] },
  lookbook: { title: "The lookbook", idea: "One look after another, hard cuts, almost no words. For clothes and things that sell by being seen.", look: "fashion", worlds: ["plain"], if: (r) => (r.images?.length || 0) + (r.clips?.length || 0) >= 3, beats: (k, r) => [{ ...k.media[0], in: "cut", lines: two(r.name), align: "lower" }, ...k.media.slice(1, 9).map((m, i) => ({ ...m, in: "cut", dur: 1.6, lines: i % 3 === 1 && k.points[(i / 3) | 0] ? two(k.points[(i / 3) | 0].title) : undefined })), k.cta] },
  gallery: { title: "The gallery", idea: "Your own pictures and footage lead; words stay short.", look: "cinematic", worlds: ["aurora", "city"], if: (r) => (r.images?.length || 0) + (r.clips?.length || 0) >= 2, beats: (k) => [{ ...k.title(k.hook(3)), in: "fade" }, ...k.media.slice(0, 5).map((m, i) => ({ ...m, in: i ? "panel" : "zoom", lines: k.points[i] && undefined })), k.list, k.cta] },
};
const BASE = { title: 2.6, product: 3.4, science: 5, chart: 4, plot: 5, points: 4, image: 3, clip: 4, cta: 4 };

/** Find what a careful editor would object to, and fix it. Returns the film and what was changed, in words. */
export function refine(film, { seconds = 20 } = {}) {
  const f = open(film), S = f.scenes, fixed = new Set();
  for (let round = 0; round < 6; round++) {
    let changed = false; const fix = (why) => { fixed.add(why); changed = true; };
    S.forEach((s, i) => {
      const need = Math.min(12, readingTime(s)), a = S[i - 1];
      if (s.dur < need) { s.dur = Math.ceil(need * 10) / 10; fix("gave viewers time to read every scene"); }
      if (a && a.world && s.world === a.world && s.world !== "plain") { const l = ["aurora", "particles", "city", "terrain", "tunnel", "cells"].filter((w) => w !== a.world && w !== S[i + 1]?.world); s.world = l[(i + s.seed) % l.length]; fix("changed a background that repeated"); }
      if (a?.type === "product" && s.type === "product" && a.shot === s.shot) { s.shot = s.shot === "orbit" ? "hero" : "orbit"; fix("changed a camera move that repeated"); }
      if (i && s.in !== "cut" && s.in !== "fade" && a?.in === s.in && i > 1) { s.in = "cut"; fix("removed a repeated transition"); }
    });
    if (S[0].dur > 3.5 && readingTime(S[0]) <= 3.5) { S[0].dur = 3.5; fix("shortened the opening"); }
    if (S.at(-1).type === "cta" && S.at(-1).dur < 3.5) { S.at(-1).dur = 3.5; fix("held the end card longer"); }
    // spare time goes to the pictures; when too long, scenes give up what reading does not need
    const total = S.reduce((t, s) => t + s.dur, 0), over = total - seconds;
    if (Math.abs(over) > 0.5) { const room = S.map((s, i) => (over > 0 ? Math.max(0, s.dur - Math.max(2, readingTime(s))) : i && s.type !== "cta" ? Math.max(0, (["explode", "tour"].includes(s.shot) || s.type === "screen" || s.type === "science" ? 12 : 8) - s.dur) : 0)), all = room.reduce((x, y) => x + y, 0), k = all ? Math.min(1, Math.abs(over) / all) : 0; if (k > 0.02) { S.forEach((s, i) => { s.dur = Math.round((s.dur - Math.sign(over) * room[i] * k) * 10) / 10; }); fix("matched the length you asked for"); } }
    if (!changed) break;
  }
  return { film: f, fixed: [...fixed] };
}
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Measured, not felt. Each check is 0-1 with a reason; the score is their weighted mean out of 100. */
export function critique(film, r = {}) {
  const S = film.scenes, total = S.reduce((t, s) => t + s.dur, 0), want = r.seconds || 20, kinds = new Set(S.map((s) => (s.type === "product" ? s.shot : s.world || s.type))), given = [r.model && "model", ...(r.images || []), ...(r.clips || []), r.facts?.length && "facts", r.points?.length && "points", ...[].concat(r.science || []).map(() => "science")].filter(Boolean);
  const used = [S.some((s) => s.type === "product") && "model", ...S.filter((s) => s.asset).map((s) => s.asset), S.some((s) => s.type === "chart") && "facts", S.some((s) => s.type === "points") && "points", ...S.filter((s) => s.type === "science").map(() => "science")], short = S.filter((s) => s.dur + 0.05 < Math.min(12, readingTime(s))), c = r.colors?.length >= 2 ? contrast(r.colors[0], r.colors[1]) : 15;
  const checks = [
    ["opening", 2, S[0].dur <= 3.6 && (S[0].lines?.length || S[0].kicker) ? 1 : S[0].dur <= 5 ? 0.6 : 0.2, `first words on screen at once, opening ${S[0].dur} s`],
    ["reading time", 3, 1 - short.length / S.length, short.length ? `${short.length} scene${short.length > 1 ? "s" : ""} too fast to read` : "every scene can be read"],
    ["variety", 2, Math.min(1, kinds.size / Math.min(5, S.length)), `${kinds.size} different kinds of picture in ${S.length} scenes`],
    ["your material", 3, given.length ? given.filter((g) => used.includes(g)).length / given.length : 0.5, given.length ? `uses ${given.filter((g) => used.includes(g)).length} of ${given.length} things you gave` : "nothing of your own to show yet"],
    ["proof", 1, S.some((s) => ["chart", "science", "plot", "product", "clip", "image"].includes(s.type)) ? 1 : 0.3, "shows rather than tells"],
    ["ending", 2, S.at(-1).type === "cta" && S.at(-1).dur >= 3.4 ? 1 : 0.2, "ends on what to do next"],
    ["length", 1, Math.max(0, 1 - Math.abs(total - want) / want), `${total.toFixed(1)} s, asked for ${want} s`],
    ["legibility", 1, Math.min(1, c / 7), `text contrast ${c.toFixed(1)}:1`],
  ];
  return { score: Math.round((100 * checks.reduce((t, [, w, v]) => t + w * v, 0)) / checks.reduce((t, [, w]) => t + w, 0)), checks: checks.map(([name, , v, note]) => ({ name, value: +v.toFixed(2), note })) };
}
/** Up to `limit` different films, best first. Throws with words when the request has too little to work with. */
export function concepts(r, { limit = 4 } = {}) {
  if (!r?.name || typeof r.name !== "string") throw Object.assign(new Error("name is required: what is the film about?"), { status: 400 });
  const bad = (m) => { throw Object.assign(new Error(m), { status: 400 }); }, text = (x, n) => typeof x === "string" && x.trim() && x.length <= n, list = (x, ok) => x == null || (Array.isArray(x) && x.length <= 30 && x.every(ok));
  if (!text(r.name, 60)) bad("name: up to 60 letters");
  for (const f of ["pain", "outcome", "action", "audience", "hook"]) if (r[f] != null && !text(r[f], 100)) bad(`${f}: a sentence of up to 100 letters`);
  if (!list(r.points, (p) => text(p, 60) || text(p?.title, 60))) bad("points: a list of short statements"); if (!list(r.facts, (f) => Number.isFinite(f?.value) && text(f.label, 60))) bad("facts: a list of {value, unit, label}");
  if (!list(r.parts, (p) => p && text(p.node, 80) && text(p.title, 60)) || !list(r.images, (a) => text(a, 40)) || !list(r.clips, (a) => text(a, 40))) bad("parts, images and clips must be lists");
  if (!list([].concat(r.science || []), (x) => x && typeof x === "object") || !list([].concat(r.plot || []), (x) => x && typeof x === "object")) bad("science and plot must be objects");
  if (!list(r.colors, (c) => /^#[0-9a-f]{6}$/i.test(c))) bad("colors: a list like #0B1324");
  const seconds = Math.min(180, Math.max(8, Number(r.seconds) || 20)), k = kit(r), assets = Object.fromEntries([...(r.images || []).map((a) => [a, "image"]), ...(r.clips || []).map((a) => [a, "video"])]), out = [];
  for (const [id, F] of Object.entries(FORMS)) {
    if (!F.if(r)) continue;
    const beats = F.beats(k, r).filter(Boolean); if (beats.length < 3) beats.splice(1, 0, k.title(two(r.name)));
    const scenes = beats.map((b, i) => { const s = { id: `${b.type}${i + 1}`, dur: BASE[b.type], ...b, seed: (k.seed + i * 7 + id.length) % 1000 }; for (const x of Object.keys(s)) if (s[x] === undefined) delete s[x]; if (!["product", "science", "image", "clip"].includes(s.type)) s.world ??= F.worlds[i % F.worlds.length]; if (i && !s.in) s.in = i === beats.length - 1 ? "fade" : "cut"; return s; });
    const { film, fixed } = refine({ look: F.look, scenes }, { seconds }), wrong = filmProblems(film, { parts: r.model ? (r.modelParts || (r.parts || []).map((p) => p.node)) : null, assets });
    if (wrong.length) throw Object.assign(new Error(wrong.join("; ")), { status: 400 });
    out.push({ id, title: F.title, idea: F.idea, film, seconds: +film.scenes.reduce((t, s) => t + s.dur, 0).toFixed(1), claims: [...new Set([...filmClaims(film), ...promises(film).map((x) => x.text)])], fixed, ...critique(film, { ...r, seconds }) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
