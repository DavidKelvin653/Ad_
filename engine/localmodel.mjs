// Optional: a small language model on this computer (Ollama, 127.0.0.1 only) picks among options the rules already
// made. It returns numbers, never copy, so it cannot invent a claim. Anything unusable → the rules' own choice.
import { direct } from "./director.mjs";
import { suggestHooks } from "./hooks.mjs";

export async function directWithModel(r, { model, port = 11434, timeoutMs = 30000 } = {}) {
  const hooks = r.hook ? [] : suggestHooks({ product: r.name, pain: r.pain, outcome: r.outcome, action: r.action, audience: r.audience }, { limit: 8 });
  const points = r.points || [];
  const plain = (why) => { const d = direct(r); return { ...d, plan: { ...d.plan, director: "deterministic", modelNote: why } }; };
  if (!hooks.length && points.length < 2) return plain("nothing to choose");
  let pick;
  try {
    if (!model) { const t = await (await fetch(`http://127.0.0.1:${port}/api/tags`, { signal: AbortSignal.timeout(1500) })).json(); model = t.models?.[0]?.name; }
    if (!model) return plain("no local model installed");
    const prompt = `You are choosing for a short video about ${JSON.stringify(r.name)}${r.audience ? ` for ${JSON.stringify(r.audience)}` : ""}.\nOpening lines:\n${hooks.map((h, i) => `${i}: ${h.lines.join(" ")}`).join("\n") || "(fixed)"}\nBenefits:\n${points.map((p, i) => `${i}: ${p.title || p}`).join("\n") || "(none)"}\nReply with JSON only: {"hook": <number of the strongest opening line>, "order": [<all benefit numbers, strongest first>]}`;
    const res = await fetch(`http://127.0.0.1:${port}/api/generate`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs), headers: { "content-type": "application/json" }, body: JSON.stringify({ model, prompt, stream: false, format: "json", options: { temperature: 0, seed: 1, num_predict: 120 } }) });
    pick = JSON.parse((await res.json()).response);
  } catch (e) { return plain(`local model unavailable (${e.name === "TimeoutError" ? "timed out" : "no usable answer"})`); }
  const hookOk = !hooks.length || (Number.isInteger(pick?.hook) && hooks[pick.hook]);
  const orderOk = !points.length || (Array.isArray(pick?.order) && pick.order.length === points.length && points.every((_, i) => pick.order.includes(i)));
  if (!hookOk || !orderOk) return plain("the local model's answer was not one of the options");
  const d = direct({ ...r, ...(hooks.length ? { hook: hooks[pick.hook].lines } : {}), ...(points.length ? { points: pick.order.map((i) => points[i]) } : {}) });
  return { ...d, plan: { ...d.plan, director: `local model (${model})` } };
}
