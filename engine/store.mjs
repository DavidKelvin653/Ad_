// Tiny JSON-file store for the studio app: one file per collection under <workspace>/studio-data/.
// Atomic writes (temp file + rename) so a crash never leaves half a file. Fine for one machine / one
// team server; an embedding app can swap this for its own database by implementing the same calls.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT } from "../scripts/lib/brief.mjs";

const DIR = path.join(ROOT, "studio-data");
const DEFAULTS = {
  brandKits: [],
  projects: [],
  jobs: [],
  performance: [],
  performanceHistory: [],
  usage: {},
  license: { plan: "free" },
  settings: { weeklyGoal: 3, refreshDays: 14, productName: "Studio", onboardingDismissed: false, autoRefresh: true },
  events: [],
  apiKeys: [],
  webhooks: [],
  versions: [],
  reviews: [],
  comments: [],
  notifications: [],
  flows: [],
};

export function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString("hex")}`;
}

export function read(name) {
  const f = path.join(DIR, `${name}.json`);
  if (!fs.existsSync(f)) return structuredClone(DEFAULTS[name]);
  try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return structuredClone(DEFAULTS[name]); }
}

export function write(name, value) {
  fs.mkdirSync(DIR, { recursive: true });
  const f = path.join(DIR, `${name}.json`), tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n");
  fs.renameSync(tmp, f);
  return value;
}

export function update(name, fn) {
  return write(name, fn(read(name)));
}

/** Append an activity event (powers streaks, the activity feed and onboarding). Keeps the last 2000. */
export function track(type, data = {}) {
  update("events", (ev) => [...ev, { type, at: new Date().toISOString(), ...data }].slice(-2000));
}

export const STORE_DIR = DIR;
