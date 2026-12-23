// Offline hook-formula library: proven ad-opening structures with slots the user fills in.
// Formulas contain no numbers, results or superlatives of their own, so they never add a claim the
// user did not make; whatever goes into a slot is the user's statement.
//   suggestHooks({ product, pain, outcome, action, audience }) -> [{ id, lines: [..], accent: [..], angle }]

export const FORMULAS = [
  { id: "still-manual", angle: "pain", needs: ["pain"], make: (s) => [[`Still ${s.pain}`, "by hand?"], ["hand?"]] },
  { id: "stop-start", angle: "pain→outcome", needs: ["pain", "outcome"], make: (s) => [[`Stop ${s.pain}.`, `Start ${s.outcome}.`], [lastWord(s.outcome)]] },
  { id: "without-the", angle: "outcome", needs: ["outcome", "pain"], make: (s) => [[cap(s.outcome) + ",", `without ${s.pain}.`], ["without"]] },
  { id: "watch-this", angle: "demo", needs: ["action"], make: (s) => [["Watch this:", `${s.action}.`], [lastWord(s.action)]] },
  { id: "if-you", angle: "audience", needs: ["audience", "pain"], make: (s) => [[`If you're ${s.audience},`, `stop ${s.pain}.`], ["stop"]] },
  { id: "pov", angle: "relatable", needs: ["pain"], make: (s) => [["POV: you're", `${s.pain} again.`], ["again."]] },
  { id: "here-is-how", angle: "demo", needs: ["product", "outcome"], make: (s) => [[`How ${s.product}`, `helps with ${s.outcome}.`], [lastWord(s.outcome)]] },
  { id: "one-place", angle: "consolidation", needs: ["product"], make: (s) => [["Everything in one place.", `Meet ${s.product}.`], [lastWord(s.product)]] },
  { id: "question", angle: "curiosity", needs: ["outcome"], make: (s) => [["What if", `${s.outcome} ran itself?`], ["itself?"]] },
  { id: "before-after", angle: "contrast", needs: ["pain", "outcome"], make: (s) => [[`Before: ${s.pain}.`, `After: ${s.outcome}.`], ["after:"]] },
];

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const lastWord = (t) => String(t).trim().split(/\s+/).at(-1).toLowerCase();

export function suggestHooks(slots = {}, { limit = 6 } = {}) {
  const s = Object.fromEntries(Object.entries(slots).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, v.trim().replace(/[.!?]+$/, "")]));
  return FORMULAS.filter((f) => f.needs.every((n) => s[n]))
    .slice(0, limit)
    .map((f) => {
      const [lines, accent] = f.make(s);
      return { id: f.id, angle: f.angle, lines, accent };
    });
}
