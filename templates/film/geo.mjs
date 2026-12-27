// Where places are: names to latitude and longitude, from a list in the app (Natural Earth, public domain). Nothing is asked of the internet.
import fs from "node:fs";

let list = null;
const plain = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^the /, "").replace(/\bst\.? /g, "saint ").replace(/[^a-z0-9]+/g, " ").trim();
// what people call a country, against its name in the list
const ALSO = { usa: "united states of america", us: "united states of america", america: "united states of america", "united states": "united states of america", uk: "united kingdom", britain: "united kingdom", "great britain": "united kingdom", england: "united kingdom", uae: "united arab emirates", emirates: "united arab emirates", "ivory coast": "cote d ivoire", drc: "dem rep congo", "dr congo": "dem rep congo", "democratic republic of the congo": "dem rep congo", "republic of the congo": "congo", "central african republic": "central african rep", "south sudan": "s sudan", "western sahara": "w sahara", "equatorial guinea": "eq guinea", "dominican republic": "dominican rep", "czech republic": "czechia", "bosnia": "bosnia and herz", "bosnia and herzegovina": "bosnia and herz", "north macedonia": "macedonia", swaziland: "eswatini", burma: "myanmar", holland: "netherlands", turkiye: "turkey", "solomon islands": "solomon is", "timor leste": "timor leste" };
const load = () => {
  if (list) return list; const d = JSON.parse(fs.readFileSync(new URL("./places.json", import.meta.url), "utf8")), countries = new Map(), cities = new Map();
  for (const [name, lat, lon, r, index] of d.countries) countries.set(plain(name), { name, lat, lon, r, country: index });
  for (const [name, land, lat, lon, also = []] of d.cities) for (const n of new Set([name, ...also].map(plain))) { const l = cities.get(n) || []; l.push({ name, land, lat, lon, main: plain(name) === n }); cities.set(n, l); }
  return (list = { countries, cities });
};
const land = (n) => { const { countries } = load(), k = plain(n); return countries.get(ALSO[k] || k) || countries.get(k); };
/** A country by name, or null. */
export const findCountry = (n) => land(n) || null;
/** @returns {{name, lat, lon, r?, country?}|null} a country or a city. Of several cities the largest is meant, unless the country is named too: "Birmingham, USA". */
export function findPlace(p) {
  if (p && typeof p === "object") return Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && p.name ? { name: String(p.name), lat: p.lat, lon: p.lon } : null;
  const text = String(p).trim(), [first, ...rest] = text.split(","), { cities } = load(), all = cities.get(plain(first)) || cities.get(plain(text)) || cities.get(`${plain(first)} d c`) || [], l = [...all.filter((c) => c.main), ...all.filter((c) => !c.main)];
  if (rest.length) { const where = plain(rest.join(" ")), full = ALSO[where] || where, c = l.find((x) => [where, full].includes(plain(x.land)) || land(x.land) === land(where) && land(where)); return c ? { name: c.name, lat: c.lat, lon: c.lon } : null; }
  const country = land(text); if (country && plain(text) !== "singapore") return country; return l[0] ? { name: l[0].name, lat: l[0].lat, lon: l[0].lon } : null;
}
/** The name as it was written, unless it was written carelessly. */
const shown = (p, x) => { const t = String(p).split(",")[0].trim(); return t === t.toLowerCase() || t.length > 24 ? x.name : t; };
/** What the page needs to draw the map of a scene. */
export const mapOf = (s) => ({ stops: s.places.map((p) => { const x = findPlace(p); return { ...x, name: typeof p === "string" ? shown(p, x) : p.name }; }), route: s.route !== false && s.places.length > 1, colour: (s.countries || []).map((n) => findCountry(n).country) });
