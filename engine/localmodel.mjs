// Optional: a small language model on this computer (Ollama, 127.0.0.1 only) picks among options the rules already
// made. It returns numbers, never copy, so it cannot invent a claim. Anything unusable → the rules' own choice.
import { direct } from "./director.mjs";
import { suggestHooks } from "./hooks.mjs";

/** One question to a model on this computer; the answer is parsed JSON. Throws when there is none. */
async function ask(prompt, { model, port, timeoutMs }) {
  if (!model) { const t = await (await fetch(`http://127.0.0.1:${port}/api/tags`, { signal: AbortSignal.timeout(1500) })).json(); model = t.models?.[0]?.name; }
  if (!model) throw Object.assign(new Error("no local model installed"), { none: true });
  const res = await fetch(`http://127.0.0.1:${port}/api/generate`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs), headers: { "content-type": "application/json" }, body: JSON.stringify({ model, prompt, stream: false, format: "json", options: { temperature: 0, seed: 1, num_predict: 120 } }) });
  return { model, answer: JSON.parse((await res.json()).response) };
}
const why = (e) => (e.none ? e.message : `local model unavailable (${e.name === "TimeoutError" ? "timed out" : "no usable answer"})`);

/** Say an editing wish again in words the rules know. Only words come back, never an edit; whatever it puts between quotes must have been in the wish. Null when there is no model or no use. */
export async function rephrase(wish, { model, port = 11434, timeoutMs = 30000 } = {}) {
  try {
    const { answer } = await ask(`A person edits a video by writing what they want. Rewrite their wish as one or two of these commands, changing numbers and scenes to fit:\ncut the pauses / cut from 5 to 8 seconds / keep the best 30 seconds / make it 15 seconds / make it faster / slow motion in scene 2 / move scene 2 to the end / delete scene 3 / duplicate scene 1 / add dissolves between the scenes / make it brighter / darker / warmer / cooler / black and white / more contrast / sharpen / blur scene 2 / zoom in slowly / louder music / quieter music / calm music / remove the music / mute the clips / remove the background noise / add captions / use a male voice / make the voice excited / make it vertical / make it square / stabilize the clip / play scene 2 backwards / give it a cinematic look\nWish: ${JSON.stringify(wish.slice(0, 300))}\nIf none fits, answer {"commands": null}. Reply with JSON only: {"commands": "<commands separated by full stops>"}`, { model, port, timeoutMs }), text = answer?.commands;
    return typeof text === "string" && text.trim() && text.length <= 200 && [...text.matchAll(/["“”']([^"“”']+)["“”']/g)].every((m) => wish.includes(m[1])) ? text : null;
  } catch { return null; }
}
/** Let the local model pick between finished concepts. The list comes back with its choice first, or unchanged. */
export async function chooseConcept(list, r, { model, port = 11434, timeoutMs = 30000 } = {}) {
  if (list.length < 2) return { concepts: list, director: "rules" };
  try {
    const a = await ask(`You are the creative director of a short film about ${JSON.stringify(r.name)}${r.audience ? ` for ${JSON.stringify(r.audience)}` : ""}.\nConcepts:\n${list.map((c, i) => `${i}: ${c.title}. ${c.idea} Opening words: ${(c.film.scenes[0].lines || []).join(" ")}. Measured score ${c.score}.`).join("\n")}\nReply with JSON only: {"choice": <number of the concept that suits this audience best>}`, { model, port, timeoutMs });
    const c = list[a.answer?.choice]; if (!Number.isInteger(a.answer?.choice) || !c) return { concepts: list, director: "rules", note: "the local model's answer was not one of the options" };
    return { concepts: [c, ...list.filter((x) => x !== c)], director: `local model (${a.model})` };
  } catch (e) { return { concepts: list, director: "rules", note: why(e) }; }
}

export async function directWithModel(r, { model, port = 11434, timeoutMs = 30000 } = {}) {
  const hooks = r.hook ? [] : suggestHooks({ product: r.name, pain: r.pain, outcome: r.outcome, action: r.action, audience: r.audience }, { limit: 8 });
  const points = r.points || [];
  const plain = (note) => { const d = direct(r); return { ...d, plan: { ...d.plan, director: "deterministic", modelNote: note } }; };
  if (!hooks.length && points.length < 2) return plain("nothing to choose");
  let pick;
  try {
    const prompt = `You are choosing for a short video about ${JSON.stringify(r.name)}${r.audience ? ` for ${JSON.stringify(r.audience)}` : ""}.\nOpening lines:\n${hooks.map((h, i) => `${i}: ${h.lines.join(" ")}`).join("\n") || "(fixed)"}\nBenefits:\n${points.map((p, i) => `${i}: ${p.title || p}`).join("\n") || "(none)"}\nReply with JSON only: {"hook": <number of the strongest opening line>, "order": [<all benefit numbers, strongest first>]}`;
    const a = await ask(prompt, { model, port, timeoutMs }); pick = a.answer; model = a.model;
  } catch (e) { return plain(why(e)); }
  const hookOk = !hooks.length || (Number.isInteger(pick?.hook) && hooks[pick.hook]);
  const orderOk = !points.length || (Array.isArray(pick?.order) && pick.order.length === points.length && points.every((_, i) => pick.order.includes(i)));
  if (!hookOk || !orderOk) return plain("the local model's answer was not one of the options");
  const d = direct({ ...r, ...(hooks.length ? { hook: hooks[pick.hook].lines } : {}), ...(points.length ? { points: pick.order.map((i) => points[i]) } : {}) });
  return { ...d, plan: { ...d.plan, director: `local model (${model})` } };
}
