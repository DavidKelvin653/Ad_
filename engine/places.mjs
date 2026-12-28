// Real places for the Blender shoots: photographs of light and surfaces from Poly Haven (public domain, CC0). An optional part of the set-up.
import fs from "node:fs";
import path from "node:path";
import { TOOLS_DIR } from "../scripts/lib/tools.mjs";

export const PLACES_DIR = path.join(TOOLS_DIR, "places");
export const PLACES = ["marble", "wood", "city", "forest"]; // the sets that need them
export const PLACE_FILES = [
  ["asphalt_02_diff.jpg", "Textures/jpg/2k/asphalt_02/asphalt_02_diff_2k.jpg", 3075676, "28f5ba8690553f192c0e5e1a5ff40f34765b4b93f4cc7059b1a3e9c795b6c28c"],
  ["asphalt_02_nor_gl.jpg", "Textures/jpg/2k/asphalt_02/asphalt_02_nor_gl_2k.jpg", 4943950, "ffe49db71a0fd34c1e259625df66a302a237597d6ef655307987ec4e45bc6f21"],
  ["asphalt_02_rough.jpg", "Textures/jpg/2k/asphalt_02/asphalt_02_rough_2k.jpg", 2230457, "b9a516b61b7040a9245ac206642d5f767ad9589a0169c4a1668221429e8a998c"],
  ["comfy_cafe.hdr", "HDRIs/hdr/2k/comfy_cafe_2k.hdr", 6260522, "00597d2a2174b7803c10bd2d690922e170bb614bce6c98c9c9b688698f1d234d"],
  ["forest_slope.hdr", "HDRIs/hdr/2k/forest_slope_2k.hdr", 7562873, "aa76871c301a2ea5977043e48036b53bb3f26eff0d96fa833789a7738569c279"],
  ["lythwood_room.hdr", "HDRIs/hdr/2k/lythwood_room_2k.hdr", 5817367, "c01266ac94735d84524853e5aa4821723346a9beec8a87b3b0001e616711fd8e"],
  ["oak_veneer_01_diff.jpg", "Textures/jpg/2k/oak_veneer_01/oak_veneer_01_diff_2k.jpg", 2831117, "0718c2e1a209afe6138ccb41d70e1a18cd825d1e73db33ad7cf80806fa9ce5a4"],
  ["oak_veneer_01_nor_gl.jpg", "Textures/jpg/2k/oak_veneer_01/oak_veneer_01_nor_gl_2k.jpg", 2429019, "e74a9d3ddcd86473a21815a28464f4dac4ceb8f86e7f170226dede8ed70d8eb9"],
  ["oak_veneer_01_rough.jpg", "Textures/jpg/2k/oak_veneer_01/oak_veneer_01_rough_2k.jpg", 3968436, "5c81718ee172299c44e0754fadbe652758b6feed05a8fd88be6efff5aa70ca1e"],
  ["rathaus.hdr", "HDRIs/hdr/2k/rathaus_2k.hdr", 6778404, "89a5a24c86c8124f453aa103c8274918f794822df6ddb01d9384182948b4d0a2"],
  ["rock_boulder_dry_diff.jpg", "Textures/jpg/2k/rock_boulder_dry/rock_boulder_dry_diff_2k.jpg", 3437626, "c66de7f7b48ef1ba542c17af780787ca6d43da2160a46ff3544dd9fcdf65ca30"],
  ["rock_boulder_dry_nor_gl.jpg", "Textures/jpg/2k/rock_boulder_dry/rock_boulder_dry_nor_gl_2k.jpg", 3307320, "72a3c96d563fc17ac36c568802e106222e6480512d98e07318e1f431cea33dd6"],
  ["rock_boulder_dry_rough.jpg", "Textures/jpg/2k/rock_boulder_dry/rock_boulder_dry_rough_2k.jpg", 2706723, "63bb4105e6f60b5968da785afc292b94026a5afa6f18388e98b00232e9e2c433"],
].map(([name, url, size, sha256]) => ({ url: `https://dl.polyhaven.org/file/ph-assets/${url}`, size, sha256, file: path.join(PLACES_DIR, name) }));
export const placesReady = () => PLACE_FILES.every((f) => { try { return fs.statSync(f.file).size === f.size; } catch { return false; } });
