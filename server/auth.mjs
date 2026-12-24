// Access control for the studio server.
//   master token  ACS_API_TOKEN: every scope, including admin (budgets, providers, wallets, webhooks, keys)
//   scoped keys   created with `npm run keys -- create --name torchgrowth --scopes read,render`; only a hash is stored
//   local use     no token, no header, loopback bind: read/render/spend are open to this machine; admin never is
// The web app exchanges a token for an HttpOnly, SameSite=Strict session cookie, so no key reaches page scripts.
import crypto from "node:crypto";
import * as store from "../engine/store.mjs";

export const SCOPES = ["read", "render", "approve", "spend", "admin"];
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const same = (a, b) => { const x = Buffer.from(sha(a)), y = Buffer.from(sha(b)); return crypto.timingSafeEqual(x, y); };
const sessions = new Map(); // id -> {scopes, name, expires}
const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
export const isLoopback = (h) => LOOPBACK.has(h);

export function createKey({ name, scopes }) {
  if (!name) throw new Error("name is required");
  const bad = (scopes || []).filter((s) => !SCOPES.includes(s));
  if (!scopes?.length || bad.length) throw new Error(`scopes must be some of: ${SCOPES.join(", ")}`);
  const secret = `acs_${crypto.randomBytes(24).toString("base64url")}`;
  const rec = { id: store.newId("key"), name: String(name).slice(0, 60), scopes, hash: sha(secret), createdAt: new Date().toISOString(), revokedAt: null };
  store.update("apiKeys", (ks) => [...ks, rec]);
  return { id: rec.id, name: rec.name, scopes, secret }; // the only time the secret is available
}
export const listKeys = () => store.read("apiKeys").map(({ hash, ...k }) => k);
export function revokeKey(id) { let hit = false; store.update("apiKeys", (ks) => ks.map((k) => (k.id === id ? ((hit = true), { ...k, revokedAt: new Date().toISOString() }) : k))); return hit; }

function identify(secret, master) {
  if (!secret) return null;
  if (master && same(secret, master)) return { name: "master", scopes: SCOPES };
  const h = sha(secret), k = store.read("apiKeys").find((x) => x.hash === h && !x.revokedAt);
  return k ? { name: k.name, id: k.id, scopes: k.scopes } : null;
}

/** Who is calling? Returns {name, scopes} or null. */
export function authenticate(req, { master, host }) {
  const h = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  if (h) return identify(h[1], master);
  const sid = /(?:^|;\s*)acs_session=([\w-]+)/.exec(req.headers.cookie || "")?.[1];
  const s = sid && sessions.get(sid);
  if (s && s.expires > Date.now()) {
    if (s.id && store.read("apiKeys").find((k) => k.id === s.id)?.revokedAt) return null;
    return s;
  }
  if (!master && isLoopback(host)) return { name: "local", scopes: ["read", "render", "approve", "spend"] };
  return null;
}
export function openSession(secret, master) {
  const who = identify(secret, master);
  if (!who) return null;
  const sid = crypto.randomBytes(24).toString("base64url");
  sessions.set(sid, { ...who, expires: Date.now() + 12 * 3600e3 });
  return `acs_session=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`;
}

/** Refuse cross-site browser requests and, for a loopback server, DNS-rebinding hosts. */
export function originProblem(req, bindHost) {
  const hostName = (req.headers.host || "").replace(/:\d+$/, "");
  if (isLoopback(bindHost) && !isLoopback(hostName)) return "unexpected Host header";
  const o = req.headers.origin;
  if (o && o !== "null") { try { if (new URL(o).host !== req.headers.host) return "cross-origin request refused"; } catch { return "bad Origin header"; } }
  else if (o === "null") return "cross-origin request refused";
  return null;
}
