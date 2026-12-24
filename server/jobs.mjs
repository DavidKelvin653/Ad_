// The job queue: lanes, live progress, cancel, retry, and recovery after a restart.
//   render  one at a time (each render already uses every core)      previews, finals, 4K
//   export  one at a time, beside a render (light encodes)            720p, platform formats
//   cloud   two at a time (the work happens on another machine)       paid render providers
// Status is stored on every change; progress lives in memory, so a busy render does not rewrite the store.
import * as store from "../engine/store.mjs";

const LANES = { render: 1, export: 1, cloud: 2 };
const MAX_ATTEMPTS = 2, MAX_INTERRUPTIONS = 2;
const now = () => new Date().toISOString();
export const isOpen = (j) => j.status === "queued" || j.status === "running";

export class Jobs {
  /** @param handlers {lane: async (job, {signal, progress, save}) => results}  @param onEnd called with the finished job */
  constructor({ handlers, onEnd = () => {}, retryDelayMs = 1500 }) { Object.assign(this, { handlers, onEnd, retryDelayMs }); this.live = new Map(); this.waiters = new Map(); this.stopping = false; setInterval(() => this.pump(), 5000).unref(); }

  lane(j) { return j.lane || "render"; }
  get(id) { return this.view(store.read("jobs").find((j) => j.id === id)); }
  /** Public shape: no briefs, with live progress. */
  view(j) {
    if (!j) return null;
    const { briefs, args, ...rest } = j;
    return { ...rest, kind: j.kind || "render", count: briefs?.length ?? j.count ?? 1, progress: this.live.get(j.id)?.progress || j.progress };
  }
  list(limit = 50) { return store.read("jobs").slice(-limit).reverse().map((j) => this.view(j)); }
  open() { return store.read("jobs").filter(isOpen); }
  save(id, patch) { let out; store.update("jobs", (js) => js.map((j) => (j.id === id ? (out = { ...j, ...patch, updatedAt: now() }) : j))); return out; }

  add(job) {
    const j = { id: store.newId("job"), status: "queued", attempt: 1, createdAt: now(), ...job };
    store.update("jobs", (js) => { const drop = js.filter((x) => !isOpen(x)).slice(0, Math.max(0, js.length - 200)); return [...js.filter((x) => !drop.includes(x)), j]; });
    setImmediate(() => this.pump());
    return this.view(j);
  }

  pump() {
    if (this.stopping) return;
    for (const [lane, size] of Object.entries(LANES)) {
      const busy = [...this.live.values()].filter((l) => l.lane === lane).length;
      const next = store.read("jobs").filter((j) => j.status === "queued" && this.lane(j) === lane && !this.live.has(j.id) && !(j.notBefore > Date.now())).slice(0, Math.max(0, size - busy));
      for (const j of next) this.run(j);
    }
  }

  async run(job) {
    const ac = new AbortController(), live = { lane: this.lane(job), ac, progress: { ...(job.progress || {}), percent: 0, step: "starting" } };
    this.live.set(job.id, live);
    this.save(job.id, { status: "running", startedAt: now() });
    let patch;
    try {
      const results = await this.handlers[live.lane](job, {
        signal: ac.signal, save: (p) => this.save(job.id, p),
        progress: (p) => { live.progress = { ...live.progress, ...p, percent: Math.max(live.progress.percent, Math.min(100, Math.round(p.percent ?? 0))) }; }, // never runs backwards
      });
      patch = { status: "done", results, error: null, finishedAt: now(), progress: { ...live.progress, percent: 100, step: "done" } };
    } catch (e) {
      const error = String(e.problems ? e.problems.join("; ") : e.message).slice(0, 2000);
      if (ac.signal.aborted && this.stopping && live.lane === "cloud") patch = { status: "failed", error: "the studio was stopped while this was running", finishedAt: now() };
      else if (ac.signal.aborted) patch = this.stopping ? { status: "queued", startedAt: null } : { status: "cancelled", finishedAt: now() };
      // worth another try unless the request itself is wrong or money is involved; finished scenes and videos are kept
      else if (live.lane !== "cloud" && !e.problems && !e.final && job.attempt < MAX_ATTEMPTS) patch = { status: "queued", attempt: job.attempt + 1, error, notBefore: Date.now() + this.retryDelayMs };
      else patch = { status: "failed", error, code: e.code, finishedAt: now() };
    }
    const saved = this.save(job.id, patch);
    this.live.delete(job.id);
    if (patch.notBefore) setTimeout(() => this.pump(), this.retryDelayMs + 50).unref();
    if (saved && !isOpen(saved)) await this.finish(saved);
    setImmediate(() => this.pump());
  }

  async finish(job) {
    try { await this.onEnd(job); } catch (e) { console.error(`after job ${job.id}: ${e.message}`); }
    for (const w of this.waiters.get(job.id) || []) w(job);
    this.waiters.delete(job.id);
  }
  /** The finished job (full record). */
  wait(id) {
    const j = store.read("jobs").find((x) => x.id === id);
    if (!j || !isOpen(j)) return Promise.resolve(j);
    return new Promise((r) => this.waiters.set(id, [...(this.waiters.get(id) || []), r]));
  }
  /** Put a failed or cancelled job back in the queue. Videos it already finished are kept. */
  retry(id) {
    const j = store.read("jobs").find((x) => x.id === id);
    if (!j || !["failed", "cancelled"].includes(j.status)) return null;
    const s = this.save(id, { status: "queued", attempt: 1, interruptions: 0, error: null, code: null, notBefore: null, finishedAt: null, retries: (j.retries || 0) + 1 });
    setImmediate(() => this.pump());
    return this.view(s);
  }

  /** Returns the new status, or null when there is no such job. */
  cancel(id) {
    const j = store.read("jobs").find((x) => x.id === id);
    if (!j) return null;
    if (this.live.has(id)) { this.live.get(id).ac.abort(); this.live.get(id).progress = { ...this.live.get(id).progress, step: "cancelling" }; return "cancelling"; }
    if (j.status === "queued") { const done = this.save(id, { status: "cancelled", finishedAt: now() }); this.finish(done); return "cancelled"; }
    return j.status;
  }

  /** After a restart: carry on with interrupted jobs, but give up on one that keeps taking the server down. */
  recover({ cloud = () => {} } = {}) {
    const lost = [];
    store.update("jobs", (js) => js.map((j) => {
      if (j.status !== "running") return j;
      const interruptions = (j.interruptions || 0) + 1;
      if (this.lane(j) === "cloud") { lost.push(j); return { ...j, interruptions, status: "failed", error: "the studio restarted while this was running", finishedAt: now() }; }
      if (interruptions > MAX_INTERRUPTIONS) return { ...j, interruptions, status: "failed", error: `stopped after ${interruptions} interruptions`, finishedAt: now() };
      return { ...j, interruptions, status: "queued", notBefore: null };
    }));
    lost.forEach(cloud);
    setImmediate(() => this.pump());
    return lost;
  }

  /** Stop cleanly: running local jobs go back to the queue and resume at the next start. */
  async stop(ms = 12000) {
    this.stopping = true;
    for (const l of this.live.values()) l.ac.abort();
    for (const end = Date.now() + ms; this.live.size && Date.now() < end;) await new Promise((r) => setTimeout(r, 50));
  }
}
