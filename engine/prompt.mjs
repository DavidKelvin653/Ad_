// Runs a prompt on a film with its files at hand (app/prompt.mjs holds the rules, engine/edit.mjs the work on footage). A task: never in the server.
import { editByPrompt, wishes } from "../app/prompt.mjs";
import { mediaOf } from "./edit.mjs";
import { rephrase } from "./localmodel.mjs";

/** @returns the edited film and what was done. With `useLocalModel`, wishes the rules do not understand are put in other words by a model on this computer, and the same rules read them again. */
export async function promptFilm({ film, prompt, sel, t, aspects, cta, useLocalModel = false, model }) {
  const run = (text, f, more) => editByPrompt(f, text, { sel, t, aspects, cta, ...more, media: mediaOf(f) }), first = await run(prompt, film); if (first.undo || !useLocalModel || !first.missed.some((m) => m.why === "not understood")) return first;
  let now = first; const missed = first.missed.filter((m) => m.why !== "not understood"); // a wish that failed for a reason keeps its reason
  for (const m of first.missed.filter((x) => x.why === "not understood")) {
    const words = await rephrase(m.text, { model }), again = words && (await run(words, now.film, { aspects: now.aspects, cta: now.cta })); if (!again?.did.length || again.missed.length) { missed.push(m); continue; }
    now = { ...again, did: [...now.did, ...again.did.map((d) => `${d} (read “${m.text}” as “${wishes(words).map((w) => w.text).join(", ")}”)`)], notes: [...new Set([...now.notes, ...again.notes])] };
  }
  return { ...now, missed };
}
