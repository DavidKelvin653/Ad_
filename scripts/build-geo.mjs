#!/usr/bin/env node
// Bakes the map data: borders for the page (templates/film/geo.min.js) and a list of places for finding names (templates/film/places.json).
// Both from Natural Earth (public domain): borders through the package world-atlas, places from a file of version 5.1.2 that is fetched once.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { geoArea, geoCentroid, geoDistance } from "d3-geo";
import { feature } from "topojson-client";
import { PKG_ROOT } from "./lib/brief.mjs";
const URL_ = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_populated_places_simple.geojson", SHA = "fd3fa867a320cbd5c5b6bb5bc550afeec2939fb2cef688e508007282a55ac42f";
const cache = path.join(PKG_ROOT, ".cache", "geo-places-5.1.2.json"); if (!fs.existsSync(cache)) { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, Buffer.from(await (await fetch(URL_)).arrayBuffer())); }
const raw = fs.readFileSync(cache); if (createHash("sha256").update(raw).digest("hex") !== SHA) { fs.rmSync(cache); throw new Error("the list of places is not the expected file"); }
const topo = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "node_modules/world-atlas/countries-50m.json"), "utf8")), r = (x) => +x.toFixed(2);
fs.writeFileSync(path.join(PKG_ROOT, "templates/film/geo.min.js"), `/* Borders: Natural Earth, public domain, through world-atlas 2.0.2 (ISC) */window.ACSGeo=${JSON.stringify(topo)};\n`);
// a country is shown by its largest piece, so that France is not centred between Paris and Guiana
const countries = feature(topo, topo.objects.countries).features.map((f, i) => {
  const parts = (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]).map((coordinates) => ({ type: "Polygon", coordinates })), main = parts.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a)), c = geoCentroid(main);
  return [f.properties.name, r(c[1]), r(c[0]), r((Math.max(...main.coordinates[0].map((p) => geoDistance(p, c))) * 180) / Math.PI), i];
});
const cities = JSON.parse(raw).features.map((f) => f.properties).sort((a, b) => b.pop_max - a.pop_max).map((p) => [p.name, p.adm0name, r(p.latitude), r(p.longitude), ...(p.nameascii !== p.name || p.namealt ? [[p.nameascii, ...(p.namealt || "").split(/[|,]/)].map((x) => x?.trim()).filter((x) => x && x !== p.name)] : [])]);
fs.writeFileSync(path.join(PKG_ROOT, "templates/film/places.json"), JSON.stringify({ countries, cities }));
console.log(`${countries.length} countries, ${cities.length} places`);
