#!/usr/bin/env node
// Builds assets/demo/nordlys-flask.glb: an original, fictional vacuum flask with five named parts.
import fs from "node:fs";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
globalThis.FileReader ??= class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend(); }); } };
const lathe = (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 96);
const mat = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide });
const steel = mat(0xc9ced6, 1, 0.32), teal = mat(0x0f6e78, 0.35, 0.42), black = mat(0x15181d, 0.1, 0.6), amber = mat(0xf08a24, 0, 0.55);
const g = new THREE.Group();
const add = (name, pts, m) => { const o = new THREE.Mesh(lathe(pts), m); o.name = name; g.add(o); };
add("Lid", [[0, 1.3], [0.27, 1.3], [0.31, 1.27], [0.32, 1.06], [0.3, 1.04], [0, 1.04]], black);
add("Seal", [[0.2, 1.0], [0.27, 1.0], [0.28, 1.02], [0.27, 1.04], [0.2, 1.04], [0.2, 1.0]], amber);
add("Inner wall", [[0, -0.86], [0.24, -0.86], [0.29, -0.8], [0.29, 0.78], [0.24, 0.92], [0.24, 1.0]], steel);
add("Outer body", [[0.36, -0.92], [0.38, -0.88], [0.38, 0.72], [0.36, 0.84], [0.28, 0.96], [0.27, 1.0], [0.25, 1.0]], teal);
add("Base", [[0, -1.02], [0.34, -1.02], [0.37, -0.99], [0.37, -0.92], [0, -0.92]], black);
const buf = await new GLTFExporter().parseAsync(g, { binary: true });
fs.writeFileSync("assets/demo/nordlys-flask.glb", Buffer.from(buf));
console.log(`assets/demo/nordlys-flask.glb ${(buf.byteLength / 1e3).toFixed(0)} KB`);
