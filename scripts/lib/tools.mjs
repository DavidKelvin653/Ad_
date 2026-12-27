// Where the free tools live that the app fetches for the person (engine/setup.mjs): one folder per user, shared by every
// version of the app, so an update never downloads them again. Import this before starting FFmpeg.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const TOOLS_DIR = process.env.ACS_TOOLS_DIR || path.join(os.homedir(), ".cache", "ai-commercial-studio", "tools");
export const BIN_DIR = path.join(TOOLS_DIR, "bin");
const parts = (process.env.PATH || "").split(path.delimiter);
if (!parts.includes(BIN_DIR)) process.env.PATH = [BIN_DIR, ...parts].join(path.delimiter); // ours first: a known version with every filter the films use

// ONNX Runtime, which the voices use, reports to Microsoft unless told not to; so do other tools that know these two names
process.env.ORT_DISABLE_TELEMETRY = "1"; process.env.DO_NOT_TRACK = "1";

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** The private Python with the voice in it: made by the app's set-up, or by hand in .venv-voice. Undefined when there is none. */
const pythonIn = (...dirs) => dirs.flatMap((d) => [path.join(d, "bin", "python"), path.join(d, "Scripts", "python.exe")]).find((p) => fs.existsSync(p));
export const voicePython = () => pythonIn(path.join(PKG, ".venv-voice"), path.join(TOOLS_DIR, "voice"));
/** The one that hears words in clips. */
/** Blender as a Python library, in a Python of its own. */
export const cinemaPython = () => pythonIn(path.join(TOOLS_DIR, "cinema"));
export const hearPython = () => pythonIn(path.join(TOOLS_DIR, "hear"));
