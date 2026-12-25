// Words in a film that promise something a viewer could ask proof for. Used by the editor and by the server alike.
// English wording rules: they find what to ask about, they cannot tell whether it is true.
const N = String.raw`\d[\d.,]*\s?(?:k|m|million|thousand|hundred)?\+?`;
const RULES = [
  ["earnings", /\b(earn(s|ed|ing|ings)?|(passive|extra|monthly) income|mak(e|es|ing) money|get rich|(five|six|seven|\d)[- ]figures?|financial freedom|profits?|quit your job)\b/i],
  ["an amount of money", new RegExp(String.raw`[$€£₦¥₹]\s?\d|\b${N}\s?(dollars?|euros?|pounds?|naira|usd|eur|gbp|ngn)\b`, "i")],
  ["a guarantee or proof", /\b(guarante\w+|risk[- ]free|proven|certified|clinically|scientifically|approved by|never fails?|always works)\b/i],
  ["a health promise", /\b(cures?|heals?|lose weight|weight loss|anti-?ag(e)?ing|boosts? immunity)\b/i],
  ["what others say about you", /\b(trusted by|recommended by|loved by|rated|award[- ]?winning|awards?|as seen (on|in)|(doctors?|experts?|customers?|users?|clients?|dentists?) (say|love|trust|recommend|agree)|testimonials?|(five|\d)[- ]stars?)\b/i],
  ["better than all others", /(#\s?1\b|\bno\.\s?1\b|\bnumber one\b|\bthe only\b|\b(best|fastest|cheapest|easiest|strongest|safest|smartest|lowest|highest|unbeatable|world[- ]class|market[- ]leading|industry[- ]leading|unmatched)\b)/i],
  ["a measured result", new RegExp(String.raw`\d\s?(%|percent\b)|\b\d+(\.\d+)?\s?(x\b|times\b)|\b(twice (as|the)|doubles?|triples?|half the|(hundreds|thousands|millions) of)\b|\b${N}\s?(seconds?|minutes?|hours?|days?|weeks?|months?|years?|customers?|users?|people|businesses|clients?|companies|sales|leads)\b`, "i")],
];
/** What kind of promise a line makes, or null. */
export const promise = (text) => (typeof text === "string" && RULES.find(([, re]) => re.test(text))?.[0]) || null;
/** Lines that say the same apart from capitals and punctuation are confirmed together. */
export const sameWords = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}%$€£₦¥₹#]+/gu, " ").trim();
/** Every promise in a list of lines, once each: [{text, why}]. */
export function promisesIn(texts) {
  const seen = new Set();
  return texts.map((text) => ({ text, why: promise(text) })).filter((x) => x.why && !seen.has(sameWords(x.text)) && seen.add(sameWords(x.text)));
}
/** Every promise in the free words of a film, once each: [{text, why}]. `more`: other words shown, such as the button. */
export function promises(film, more = []) {
  const joined = (l) => (Array.isArray(l) ? l.join(" ") : null), list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  return promisesIn([...list(film.scenes).flatMap((s) => [joined(s.lines), s.word, s.kicker, s.text, ...(film.voice ? [s.say] : []), ...[...list(s.items), ...list(s.parts)].map((x) => x.text), ...(s.type === "alerts" ? [...list(s.items).map((x) => x.title), s.done] : [])]), ...list(film.openings).flatMap((o) => [joined(o.lines), o.say]), ...more]);
}
