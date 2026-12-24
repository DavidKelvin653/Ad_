// Signed webhooks: POST {event, at, data} with X-ACS-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">.
// Only an administrator can add one. Remote targets need https and local-only mode off.
import crypto from "node:crypto";
import * as store from "../engine/store.mjs";
import { localOnly } from "../engine/capabilities.mjs";
import { isLoopback } from "./auth.mjs";

export const EVENTS = ["job.done", "job.failed", "job.cancelled", "review.approval_needed", "review.approved", "review.changes_requested", "review.rejected", "comment.added"];
export function urlProblem(url) {
  let u; try { u = new URL(url); } catch { return "invalid URL"; }
  if (isLoopback(u.hostname)) return /^https?:$/.test(u.protocol) ? null : "http(s) only";
  if (u.protocol !== "https:") return "remote webhooks must use https";
  return localOnly() ? "local-only mode is on (ACS_LOCAL_ONLY=0 lifts it)" : null;
}
export const sign = (secret, body, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

export function addWebhook({ url, events = EVENTS }) {
  const p = urlProblem(url);
  if (p) throw new Error(p);
  if (!Array.isArray(events) || !events.length || events.some((e) => !EVENTS.includes(e))) throw new Error(`events must be some of: ${EVENTS.join(", ")}`);
  const hook = { id: store.newId("wh"), url, events, secret: crypto.randomBytes(24).toString("base64url"), createdAt: new Date().toISOString() };
  store.update("webhooks", (hs) => [...hs, hook]);
  return hook;
}
export async function deliver(event, data, { attempts = 3, backoffMs = 1000 } = {}) {
  const body = JSON.stringify({ event, at: new Date().toISOString(), data });
  return Promise.all(store.read("webhooks").filter((h) => h.events.includes(event) && !urlProblem(h.url)).map(async (h) => {
    let status = null;
    for (let i = 1; i <= attempts; i++) {
      try {
        const r = await fetch(h.url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10000), headers: { "content-type": "application/json", "x-acs-signature": sign(h.secret, body) }, body });
        status = r.status;
        if (r.ok) break;
      } catch { status = "unreachable"; }
      if (i < attempts) await new Promise((r) => setTimeout(r, backoffMs * i));
    }
    store.update("webhooks", (hs) => hs.map((x) => (x.id === h.id ? { ...x, last: { event, status, at: new Date().toISOString() } } : x)));
    return { id: h.id, status };
  }));
}
