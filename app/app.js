// Studio web app: vanilla JS, no build step. Talks to server/index.mjs.
import { makeFilms } from "/film.js";
import { makeFlows } from "/flow.js";
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const view = $("#view");
let CONFIG = null;

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { ...(opts.body && !(opts.body instanceof Blob) && typeof opts.body === "string" ? { "content-type": "application/json" } : {}), ...(opts.headers || {}) } });
  const data = r.headers.get("content-type")?.includes("json") ? await r.json() : await r.text();
  if (r.status === 401 && path !== "/api/session") {
    const token = prompt("This studio needs an access token:");
    if (token && (await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) })).ok) return api(path, opts);
  }
  if (r.status === 400 && data.unconfirmed?.length && opts.ask !== false && typeof opts.body === "string") {
    if (!(await confirmDialog(data))) throw new Error("Not saved. Change those words, or confirm that they are true.");
    const b = JSON.parse(opts.body); return api(path, { ...opts, body: JSON.stringify({ ...b, confirmed: [...(b.confirmed || []), ...data.unconfirmed] }) });
  }
  if (!r.ok) throw Object.assign(new Error(data.error || r.statusText), { status: r.status, data });
  return data;
}
/** Asks for a yes to every promise in the words about to be saved. */
const confirmDialog = ({ unconfirmed, reasons = {} }) => new Promise((ok) => {
  const d = $("#dialog"); let yes = false;
  d.innerHTML = `<h2>Can you prove this?</h2><p class="muted small">These words make a promise. Ads with promises you cannot prove can be refused or cause legal trouble.</p>
    ${unconfirmed.map((t) => `<label class="tick"><input type="checkbox" data-true> <span>“${esc(t)}” is true and I can prove it${reasons[t] ? ` <span class="muted small">(${esc(reasons[t])})</span>` : ""}</span></label>`).join("")}
    <div class="row between" style="margin-top:16px"><button class="btn line" id="c-no">Change the words</button><button class="btn" id="c-yes" disabled>Confirm and save</button></div>`;
  const ticks = [...d.querySelectorAll("[data-true]")]; ticks.forEach((t) => (t.onchange = () => { $("#c-yes").disabled = !ticks.every((x) => x.checked); }));
  $("#c-no").onclick = () => d.close(); $("#c-yes").onclick = () => { yes = true; d.close(); }; d.addEventListener("close", () => ok(yes), { once: true }); d.showModal();
});
const post = (p, b) => api(p, { method: "POST", body: JSON.stringify(b || {}) });
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3600); }
const fileUrl = (rel) => `/files/${rel}`;
const posterOf = (briefId, renders = {}) => {
  const r = renders[briefId];
  if (!r) return null;
  return fileUrl(`outputs/${briefId}/${r.quality === "final" ? "poster.jpg" : "preview-poster.jpg"}`);
};
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const ago = (iso) => { if (!iso) return ""; const d = (Date.now() - new Date(iso)) / 86400000; return d < 1 ? "today" : d < 2 ? "yesterday" : `${Math.floor(d)} days ago`; };

async function loadConfig() {
  const [c, me] = await Promise.all([api("/api/config"), api("/api/me")]);
  CONFIG = { ...c, me };
  document.title = CONFIG.productName;
  document.querySelectorAll("[data-product]").forEach((e) => (e.textContent = CONFIG.productName));
  const p = CONFIG.plan, used = CONFIG.usage.finalRenders;
  const cap = p.rendersPerMonth;
  $("#usage-mini").innerHTML = `${CONFIG.desktop ? "" : `<b>${esc(p.name)} plan</b> · `}${used}${cap ? ` / ${cap}` : ""} final videos this month${cap ? `<div class="bar"><span style="width:${Math.min(100, (100 * used) / cap)}%"></span></div>` : ""}`;
}

// ───────────────── HOME ─────────────────
async function home() {
  const d = await api("/api/dashboard");
  const done = d.onboarding.filter((s) => s.done).length;
  const pct = Math.round((100 * d.week.thisWeek) / Math.max(1, d.week.goal));
  view.innerHTML = `
    <h1>Welcome back</h1><p class="sub">Turn screen recordings and screenshots into polished videos for every platform.</p>
    <div class="grid g3">
      <div class="card"><h2>This week</h2>
        <div class="row" style="gap:18px"><div class="ring" style="--p:${Math.min(100, pct)}"><div>${d.week.thisWeek}/${esc(d.week.goal)}</div></div>
        <div><div class="hook-line">${d.week.thisWeek >= d.week.goal ? "Goal reached 🎉" : `${d.week.goal - d.week.thisWeek} to go`}</div>
        <div class="muted small">final videos this week</div>
        <div style="margin-top:8px"><span class="pill ${d.week.streakWeeks ? "ok" : "grey"}">🔥 ${d.week.streakWeeks}-week streak</span></div></div></div>
      </div>
      <div class="card span2"><h2>Next best actions</h2>
        ${d.next.length ? d.next.map((a, i) => `<div class="action"><span class="k">${i + 1}</span><span style="flex:1">${esc(a.label)}</span>${actionButton(a)}</div>`).join("") : `<div class="muted">You're all caught up. Make something new?</div>`}
      </div>
    </div>
    <div class="grid g3" style="margin-top:18px">
      <div class="card"><div class="row between"><h2>Get set up</h2><span class="pill">${done}/${d.onboarding.length}</span></div>
        <div class="bar" style="background:#EEF2FF;margin:-4px 0 10px"><span style="width:${(100 * done) / d.onboarding.length}%"></span></div>
        ${d.onboarding.map((s) => `<div class="check ${s.done ? "done" : ""}"><b>${s.done ? "✓" : ""}</b><span>${esc(s.label)}</span></div>`).join("")}
      </div>
      <div class="card"><h2>Due for a refresh</h2>
        ${d.refresh.length ? d.refresh.map((r) => `<div class="action"><span style="flex:1"><b>${esc(r.name)}</b><div class="muted small">published ${r.ageDays} days ago</div></span><button class="btn sm ghost" data-remix="${esc(r.id)}">Refresh</button></div>`).join("") : `<p class="muted small">Published videos show up here when they reach your refresh cadence (${esc(CONFIG.settings.refreshDays)} days), so your ads never go stale.</p>`}
      </div>
      <div class="card"><h2>Your numbers</h2>
        ${d.insights ? `<div class="grid g2"><div><div class="muted small">Impressions</div><div class="hook-line">${d.insights.totals.impressions.toLocaleString()}</div></div><div><div class="muted small">Clicks</div><div class="hook-line">${d.insights.totals.clicks.toLocaleString()}</div></div><div><div class="muted small">CTR</div><div class="hook-line">${d.insights.totals.impressions ? ((100 * d.insights.totals.clicks) / d.insights.totals.impressions).toFixed(2) : "0"}%</div></div><div><div class="muted small">Conversions</div><div class="hook-line">${d.insights.totals.conversions.toLocaleString()}</div></div></div><a class="btn sm line" style="margin-top:12px" href="#/results">See winners</a>` : `<p class="muted small">Import a results CSV from your ad platform to see which videos win, and turn winners into new variations.</p><a class="btn sm ghost" href="#/results">Import results</a>`}
      </div>
    </div>
    <h2 style="margin-top:28px">Recent</h2>
    ${projectGrid(d.recent)}`;
  wireProjectGrid();
  view.querySelectorAll("[data-remix]").forEach((b) => (b.onclick = () => remixDialog(b.dataset.remix)));
  view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => (location.hash = b.dataset.go)));
}
function actionButton(a) {
  if (a.kind === "onboarding") return `<button class="btn sm" data-go="${{ brand: "#/kits", upload: "#/create", first: "#/create", pack: "#/library", variants: "#/create", results: "#/results" }[a.key] || "#/create"}">Do it</button>`;
  if (a.kind === "approve") return `<button class="btn sm" data-go="#/project/${esc(a.projectId)}">Watch</button>`;
  if (a.kind === "revise") return `<button class="btn sm" data-go="#/project/${esc(a.projectId)}">See feedback</button>`;
  if (a.kind === "ready") return `<button class="btn sm" data-go="#/project/${esc(a.projectId)}">Review</button>`;
  if (a.kind === "fatigue") return a.projectId ? `<button class="btn sm" data-remix="${esc(a.projectId)}">Refresh</button>` : `<button class="btn sm" data-go="#/results">See results</button>`;
  if (a.kind === "refresh" || a.kind === "winner") return `<button class="btn sm" data-remix="${esc(a.projectId)}">Make variants</button>`;
  return `<button class="btn sm" data-go="#/create">New video</button>`;
}
function projectGrid(list) {
  if (!list.length) return `<div class="card empty">No videos yet. <a href="#/create">Make your first one</a> from a screen recording.</div>`;
  return `<div class="grid g4 projects">${list.map((p) => {
    const first = (p.briefIds || []).find((id) => p.renders?.[id]) || p.briefIds?.[0];
    const poster = posterOf(first, p.renders);
    const due = p.publishedAt && (Date.now() - new Date(p.publishedAt)) / 86400000 >= CONFIG.settings.refreshDays;
    return `<div class="card tight proj" data-open="${esc(p.id)}" tabindex="0" role="link"><div class="thumb" style="${poster ? `background-image:url('${poster}')` : ""}">${poster ? "" : "not rendered yet"}</div>
      <div style="margin-top:10px;font-weight:700">${esc(p.name)}</div>
      <div class="row wrap" style="gap:6px;margin-top:6px">${reviewPill(p)}${p.publishedAt ? `<span class="pill ok">published</span>` : ""}${due ? `<span class="pill warn">refresh due</span>` : ""}${p.parentId ? `<span class="pill grey">remix</span>` : ""}<span class="muted small">${(p.briefIds || []).length} video${(p.briefIds || []).length === 1 ? "" : "s"} · ${ago(p.updatedAt)}</span></div></div>`;
  }).join("")}</div>`;
}
function wireProjectGrid() { view.querySelectorAll("[data-open]").forEach((c) => { c.onclick = () => (location.hash = `#/project/${c.dataset.open}`); c.onkeydown = (e) => e.key === "Enter" && c.onclick(); }); }
const PILLS = { waiting: ["warn", "needs approval"], changes_requested: ["warn", "changes requested"], rejected: ["bad", "rejected"], approved: ["ok", "approved"] };
const reviewPill = (p) => { const s = p.review?.status; return PILLS[s] && !(s === "waiting" && !CONFIG.settings.requireApproval) ? `<span class="pill ${PILLS[s][0]}">${PILLS[s][1]}</span>` : ""; };

// ───────────────── CREATE (wizard) ─────────────────
const draft = { step: 1, uploads: [], kitId: null, hooks: [], callouts: [], aspects: ["9:16", "16:9"], durations: [20], background: "mesh", frame: "", cta: "", benefitLine: "", name: "", narrate: "", slots: {} };
const VOICES = [["", "No voice"], ["af_heart", "Warm (US, female)"], ["am_michael", "Calm (US, male)"], ["bf_emma", "Clear (UK, female)"], ["bm_george", "Assured (UK, male)"]];
async function create() {
  const kits = await api("/api/brand-kits");
  if (!draft.kitId && kits[0]) draft.kitId = kits[0].id;
  const steps = ["Upload", "Brand", "Story", "Formats"];
  const s = draft.step;
  let inner = "";
  if (s === 1) inner = `
      <div class="row" style="margin-bottom:14px"><button class="btn" id="rec-btn">● Record my screen</button><span class="muted small" id="rec-state">Records a window, tab or your whole screen right here (nothing leaves this machine).</span></div>
      <div class="drop" id="drop"><div style="font-size:34px">⬆</div><h3>Drop a screen recording or screenshots</h3><div class="muted small">MP4, WebM, MOV, MKV, GIF · PNG, JPG, WebP — kept on this machine</div><input type="file" id="file" multiple accept="video/*,image/png,image/jpeg,image/webp,.gif,.mkv" hidden></div>
      <div id="up-list" style="margin-top:14px">${draft.uploads.map((u) => `<div class="action"><span class="k">${u.kind === "video" ? "▶" : "▣"}</span><span style="flex:1"><b>${esc(u.name)}</b><div class="muted small">${u.w}×${u.h}${u.duration ? ` · ${u.duration}s · ${u.idleSeconds}s of dead air we'll cut or fast-forward` : ""}</div></span>${u.palette ? u.palette.map((c) => `<span class="sw" style="background:${esc(c)}"></span>`).join("") : ""}</div>`).join("")}</div>`;
  if (s === 2) inner = `
      ${kits.length ? `<label>Brand kit</label><div class="chips">${kits.map((k) => `<button class="chip ${draft.kitId === k.id ? "on" : ""}" data-kit="${esc(k.id)}">${(k.colors || []).slice(0, 3).map((c) => `<span class="sw" style="width:12px;height:12px;background:${esc(c)}"></span>`).join("")} ${esc(k.name)}</button>`).join("")}</div>` : `<div class="notice info">Create a brand kit once and every video uses your colours, CTA and disclosure.</div>`}
      <div class="card" style="margin-top:16px"><h3>${kits.length ? "Or add another" : "Create your brand kit"}</h3>${kitForm(draft.uploads.find((u) => u.palette)?.palette)}</div>`;
  if (s === 3) inner = `
      <div class="grid g2"><div>
        <label>Video name</label><input id="vname" value="${esc(draft.name)}" placeholder="e.g. Invoice chasing demo">
        <h3 style="margin-top:18px">Hook ideas</h3><div class="muted small">Fill in what's true for your product; we suggest openings. Pick up to ${CONFIG.plan.variantsPerRender} to test against each other.</div>
        <label>Product</label><input id="h-product" value="${esc(draft.slots.product || "")}" placeholder="Ledgerly">
        <label>The painful task</label><input id="h-pain" value="${esc(draft.slots.pain || "")}" placeholder="chasing invoices">
        <label>The outcome</label><input id="h-outcome" value="${esc(draft.slots.outcome || "")}" placeholder="getting paid on time">
        <label>What the demo shows</label><input id="h-action" value="${esc(draft.slots.action || "")}" placeholder="Send an invoice in one click">
        <label>Who it's for</label><input id="h-audience" value="${esc(draft.slots.audience || "")}" placeholder="a freelancer">
        <button class="btn ghost" id="suggest" style="margin-top:12px">Suggest hooks</button>
        <div id="sugg" class="chips" style="margin-top:12px"></div>
      </div><div>
        <h3>Chosen hooks (${draft.hooks.length})</h3>
        <div id="hooks">${draft.hooks.map((h, i) => `<div class="action"><span class="k">${i + 1}</span><span class="hook-line" style="flex:1">${esc(h.lines.join(" "))}</span><button class="btn sm line" data-rmhook="${i}">✕</button></div>`).join("") || `<p class="muted small">No hook yet: suggest some, or write your own:</p>`}</div>
        <div class="row"><input id="own-hook" placeholder="Line one | line two"><button class="btn sm line" id="add-hook">Add</button></div>
        <h3 style="margin-top:20px">Step labels</h3><div class="muted small">Seconds into your recording (or screenshot number) and what happens there. Only describe what the recording shows.</div>
        <div id="callouts">${draft.callouts.map((c, i) => `<div class="action"><span class="k">${esc(c.at)}s</span><span style="flex:1">${esc(c.text)}</span><button class="btn sm line" data-rmco="${i}">✕</button></div>`).join("")}</div>
        <div class="row"><input id="co-at" type="number" step="0.1" min="0" placeholder="2.5" style="width:90px"><input id="co-text" placeholder="Send the invoice in one click"><button class="btn sm line" id="add-co">Add</button></div>
        <label>End-card line (optional)</label><input id="benefit" value="${esc(draft.benefitLine)}" placeholder="Get paid without the chasing.">
      </div></div>`;
  if (s === 4) {
    const use = { "9:16": "TikTok · Reels · Shorts", "4:5": "Instagram/Facebook feed", "1:1": "Feeds · LinkedIn", "16:9": "YouTube · LinkedIn · web" };
    const count = draft.aspects.length * draft.durations.length * Math.max(1, draft.hooks.length);
    inner = `
      <label>Formats</label><div class="chips">${CONFIG.aspects.map((a) => `<button class="chip ${draft.aspects.includes(a) ? "on" : ""}" data-asp="${a}">${a} <span class="muted small">${use[a]}</span></button>`).join("")}</div>
      <label>Length</label><div class="chips">${[15, 20, 30, 45].map((d) => `<button class="chip ${draft.durations.includes(d) ? "on" : ""}" data-dur="${d}">${d}s</button>`).join("")}</div>
      <label>Background</label><div class="chips">${["mesh", "dark", "light"].map((b) => `<button class="chip ${draft.background === b ? "on" : ""}" data-bg="${b}">${b}</button>`).join("")}</div>
      <label>Voice-over <span class="muted small">(reads your hook, step labels and CTA; made on this machine)</span></label><div class="chips">${VOICES.map(([v, l]) => `<button class="chip ${draft.narrate === v ? "on" : ""}" data-voice="${v}">${l}</button>`).join("")}</div>
      <label>Frame</label><div class="chips">${[["", "auto"], ["browser", "browser"], ["window", "window"], ["phone", "phone"], ["none", "none"]].map(([v, l]) => `<button class="chip ${draft.frame === v ? "on" : ""}" data-frame="${v}">${l}</button>`).join("")}</div>
      <div class="notice info" style="margin-top:18px">This makes <b>${count} video${count === 1 ? "" : "s"}</b> (${draft.aspects.length} format${draft.aspects.length === 1 ? "" : "s"} × ${draft.durations.length} length${draft.durations.length === 1 ? "" : "s"} × ${Math.max(1, draft.hooks.length)} hook${draft.hooks.length > 1 ? "s" : ""}). Previews are free and unlimited; final renders count toward your plan.</div>`;
  }
  view.innerHTML = `<h1>New video</h1><p class="sub">From raw screen capture to platform-ready motion graphics. Showing a product, a place or an idea instead? <a href="#/film">Make a film</a></p>
    <div class="steps">${steps.map((n, i) => `<div class="${i + 1 === s ? "on" : i + 1 < s ? "done" : ""}">${i + 1 < s ? "✓" : `${i + 1}.`} ${n}</div>`).join("")}</div>
    <div class="card">${inner}</div>
    <div class="row between" style="margin-top:16px"><button class="btn line" id="back" ${s === 1 ? "disabled" : ""}>Back</button><button class="btn" id="next">${s === 4 ? "Create & preview" : "Continue"}</button></div>`;
  wireCreate(kits);
}
function kitForm(palette) {
  const c = palette || ["#0B1020", "#F5F6FA", "#4F46E5", "#22D3EE"];
  return `<div class="grid g2"><div><label>Brand name</label><input id="k-name" placeholder="Ledgerly"></div><div><label>Website shown in the video</label><input id="k-url" placeholder="ledgerly.app"></div></div>
    <label>Colours <span class="muted small">(dark, light, accent, second accent${palette ? " — suggested from your upload" : ""})</span></label>
    <div class="row">${c.map((v, i) => `<input type="color" id="k-c${i}" value="${esc(v)}" style="width:64px;height:40px;padding:2px">`).join("")}</div>
    <div class="grid g2"><div><label>Call to action</label><input id="k-cta" placeholder="Try it free"></div><div><label>Tagline (end card)</label><input id="k-tag" placeholder="Get paid without the chasing."></div></div>
    <label>Affiliate / ad disclosure (optional)</label><input id="k-disc" placeholder="Affiliate link: I may earn a commission at no extra cost to you.">
    <button class="btn ghost" id="k-save" style="margin-top:14px">Save brand kit</button>`;
}
async function saveKitFromForm() {
  const name = $("#k-name").value.trim();
  if (!name) { toast("Give the brand kit a name"); return null; }
  const disc = $("#k-disc").value.trim();
  const kit = await post("/api/brand-kits", { name, url: $("#k-url").value.trim(), colors: [0, 1, 2, 3].map((i) => $(`#k-c${i}`).value.toUpperCase()), cta: $("#k-cta").value.trim() || "Try it free", tagline: $("#k-tag").value.trim(), disclosure: disc ? { text: disc, tag: "Ad · Affiliate" } : null });
  toast(`Brand kit "${kit.name}" saved`);
  return kit;
}
function wireCreate(kits) {
  $("#back").onclick = () => { draft.step--; create(); };
  const drop = $("#drop");
  if (drop) {
    const f = $("#file");
    drop.onclick = () => f.click();
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); upload([...e.dataTransfer.files]); };
    f.onchange = () => upload([...f.files]);
  }
  view.querySelectorAll("[data-kit]").forEach((b) => (b.onclick = () => { draft.kitId = b.dataset.kit; create(); }));
  const ks = $("#k-save");
  if (ks) ks.onclick = async () => { try { const k = await saveKitFromForm(); if (k) { draft.kitId = k.id; create(); } } catch (e) { toast(e.message); } };
  const sg = $("#suggest");
  if (sg) {
    sg.onclick = async () => {
      const slots = Object.fromEntries(["product", "pain", "outcome", "action", "audience"].map((k) => [k, $(`#h-${k}`).value]));
      draft.slots = slots;
      const list = await post("/api/hooks/suggest", slots);
      $("#sugg").innerHTML = list.length ? list.map((h, i) => `<button class="chip" data-sg="${i}" title="${esc(h.angle)}">${esc(h.lines.join(" "))}</button>`).join("") : `<span class="muted small">Fill in a couple of the fields above first.</span>`;
      $("#sugg").querySelectorAll("[data-sg]").forEach((b) => (b.onclick = () => {
        if (draft.hooks.length >= CONFIG.plan.variantsPerRender) return toast(`${CONFIG.plan.name} plan tests up to ${CONFIG.plan.variantsPerRender} hooks at once`);
        draft.hooks.push(list[b.dataset.sg]); draft.name = $("#vname").value; create();
      }));
    };
    $("#add-hook").onclick = () => { const v = $("#own-hook").value.trim(); if (!v) return; draft.hooks.push({ lines: v.split("|").map((x) => x.trim()).filter(Boolean), accent: [], angle: "custom" }); draft.name = $("#vname").value; create(); };
    $("#add-co").onclick = () => { const at = Number($("#co-at").value), text = $("#co-text").value.trim(); if (!text || !Number.isFinite(at)) return toast("Add a time and a label"); draft.callouts.push({ at, text }); draft.callouts.sort((a, b) => a.at - b.at); draft.name = $("#vname").value; create(); };
    view.querySelectorAll("[data-rmhook]").forEach((b) => (b.onclick = () => { draft.hooks.splice(+b.dataset.rmhook, 1); create(); }));
    view.querySelectorAll("[data-rmco]").forEach((b) => (b.onclick = () => { draft.callouts.splice(+b.dataset.rmco, 1); create(); }));
  }
  const toggle = (attr, key, multi, cast = String) => view.querySelectorAll(`[data-${attr}]`).forEach((b) => (b.onclick = () => {
    const v = cast(b.dataset[attr]);
    if (multi) draft[key] = draft[key].includes(v) ? draft[key].filter((x) => x !== v) : [...draft[key], v];
    else draft[key] = v;
    create();
  }));
  toggle("asp", "aspects", true); toggle("dur", "durations", true, Number); toggle("bg", "background", false); toggle("frame", "frame", false); toggle("voice", "narrate", false);
  const rec = $("#rec-btn");
  if (rec) rec.onclick = () => recordScreen(rec);
  $("#next").onclick = async () => {
    const s = draft.step;
    if (s === 1 && !draft.uploads.length) return toast("Upload a recording or screenshots first");
    if (s === 2 && !draft.kitId) { const k = await saveKitFromForm().catch((e) => toast(e.message)); if (!k) return; draft.kitId = k.id; }
    if (s === 3) { draft.name = $("#vname").value.trim(); draft.benefitLine = $("#benefit").value.trim(); if (!draft.name) return toast("Name this video"); if (!draft.hooks.length) return toast("Pick or write at least one hook"); }
    if (s === 4) {
      if (!draft.aspects.length || !draft.durations.length) return toast("Pick at least one format and one length");
      $("#next").disabled = true; $("#next").textContent = "Creating…";
      try {
        const p = await post("/api/projects", { name: draft.name, inputs: draft.uploads.map((u) => u.path), brandKitId: draft.kitId, hooks: draft.hooks, callouts: draft.callouts, aspects: draft.aspects, durations: draft.durations, background: draft.background, frame: draft.frame || undefined, benefitLine: draft.benefitLine || undefined, narrate: draft.narrate || undefined, hookSlots: draft.slots });
        await post(`/api/projects/${p.id}/render`, { quality: "preview" });
        Object.assign(draft, { step: 1, uploads: [], hooks: [], callouts: [], name: "", benefitLine: "", slots: {} });
        toast("Previews are rendering…");
        location.hash = `#/project/${p.id}`;
      } catch (e) { toast(e.message); $("#next").disabled = false; $("#next").textContent = "Create & preview"; }
      return;
    }
    draft.step++; create();
  };
}
// in-app screen recorder: getDisplayMedia → MediaRecorder (WebM) → the same upload path as a dropped file
async function recordScreen(btn) {
  if (recordScreen.rec) { recordScreen.rec.stop(); return; }
  if (!navigator.mediaDevices?.getDisplayMedia) return toast("This browser can't record the screen; use Chrome, Edge or Firefox, or drop a file");
  let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false, preferCurrentTab: false, selfBrowserSurface: "include" }); }
  catch { return toast("Screen recording was cancelled"); }
  const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
  const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8e6 } : {});
  const chunks = [], t0 = Date.now();
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const tick = setInterval(() => { const st = $("#rec-state"); if (st) st.textContent = `Recording… ${Math.round((Date.now() - t0) / 1000)} s (click Stop when you're done)`; }, 500);
  rec.onstop = async () => {
    clearInterval(tick);
    stream.getTracks().forEach((t) => t.stop());
    recordScreen.rec = null;
    const blob = new Blob(chunks, { type: "video/webm" });
    if (blob.size < 1000) return toast("The recording was empty");
    await upload([new File([blob], `screen-recording-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.webm`, { type: "video/webm" })]);
  };
  stream.getVideoTracks()[0].addEventListener("ended", () => rec.state !== "inactive" && rec.stop()); // the browser's own "Stop sharing"
  rec.start(1000);
  recordScreen.rec = rec;
  btn.textContent = "■ Stop recording";
}
async function upload(files) {
  for (const f of files) {
    toast(`Analysing ${f.name}…`);
    try { draft.uploads.push(await api(`/api/uploads?name=${encodeURIComponent(f.name)}`, { method: "POST", body: f })); }
    catch (e) { toast(`${f.name}: ${e.message}`); }
  }
  create();
}

// ───────────────── PROJECT: watch, comment, decide, export ─────────────────
const who = (n) => (n === CONFIG.me.name || n === "local" ? "you" : n === "master" ? "an administrator" : n || "the studio");
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const can = (scope) => CONFIG.me.scopes.includes(scope);
const mb = (b) => `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
const STEPS = { starting: "starting", create: "preparing", check: "checking the layout", render: "rendering", encode: "encoding", verify: "checking quality", pack: "packing", cancelling: "cancelling", done: "finishing" };
const jobName = (j) => (j.kind === "export" ? `Export: ${exportLabels[j.preset] || j.preset}` : j.kind === "pack" ? "Upload pack" : j.kind === "cloud" ? "Provider render" : j.quality === "final" ? "Final video" : "Previews");
const exportLabels = { "720p": "720p", "4k": "4K", tiktok: "TikTok", "instagram-reels": "Instagram Reels", "instagram-feed": "Instagram feed", youtube: "YouTube 1080p", "youtube-4k": "YouTube 4K", "youtube-shorts": "YouTube Shorts", "facebook-reels": "Facebook Reels", "facebook-feed": "Facebook feed" };
function jobText(j) {
  if (j.status === "queued") return j.error ? "Trying again after a problem…" : "Waiting for its turn…";
  const p = j.progress || {};
  return `${p.total > 1 ? `Video ${p.index + 1} of ${p.total}: ` : ""}${STEPS[p.step] || p.step || "starting"} · ${p.percent || 0}%`;
}
const jobCard = (j) => `<div class="job" data-job="${esc(j.id)}"><div class="row between"><b>${esc(jobName(j))}</b>${can("render") ? `<button class="btn sm line" data-cancel="${esc(j.id)}">Cancel</button>` : ""}</div>
  <div class="small" data-jobtext>${esc(jobText(j))}</div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${j.progress?.percent || 0}"><span style="width:${j.progress?.percent || 0}%"></span></div></div>`;
function wireJobs(el) {
  el.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = async () => { b.disabled = true; b.textContent = "Cancelling…"; try { await post(`/api/jobs/${b.dataset.cancel}/cancel`); } catch (e) { toast(e.message); } watch(); }));
}
function updateJob(j) {
  document.querySelectorAll(`[data-job="${CSS.escape(j.id)}"]`).forEach((el) => { $("[data-jobtext]", el).textContent = jobText(j); const b = $(".bar", el); b.setAttribute("aria-valuenow", j.progress?.percent || 0); b.firstElementChild.style.width = `${j.progress?.percent || 0}%`; });
}

const HISTORY = { created: "Project created", changed: "Project changed", submitted: "Ready for approval", approved: "Approved", changes_requested: "Changes requested", rejected: "Rejected" };
let REASONS = null;
const reasonsOf = (d) => [...(d.reasons || []).filter((r) => r !== "other").map((r) => REASONS[r] || r), d.note].filter(Boolean).join(". ");

async function project(id) {
  const [p, comments, history, versions, jobs, reasons] = await Promise.all([api(`/api/projects/${id}`), api(`/api/projects/${id}/comments`), api(`/api/projects/${id}/history`), api(`/api/projects/${id}/versions`), api("/api/jobs"), REASONS || api("/api/review-reasons")]);
  REASONS = reasons;
  if (p.autoRefreshOf && !p.seenAt) post(`/api/projects/${id}/seen`).catch(() => {});
  const st = p.approvalState, open = p.openJobs, rendering = open.some((j) => !j.kind || j.kind === "cloud");
  const last = jobs.find((j) => j.projectId === id && j.status !== "queued" && j.status !== "running"), failed = last?.status === "failed" || last?.status === "cancelled" ? last : null;
  const no = st.turnedDown && history.find((h) => ["changes_requested", "rejected"].includes(h.type) && h.number === st.versionNumber), numberOf = Object.fromEntries(versions.map((v) => [v.version, v.number]));
  const finals = p.briefIds.length && p.briefIds.every((b) => p.renders?.[b]?.quality === "final" && p.renders[b].version === (versions.find((v) => v.number === st.versionNumber)?.version));
  const canDecide = can("approve") && !rendering && (!st.previews || st.previews === "a video failed its quality check") && !finals;
  // one main button: whatever moves this project forward
  const main = rendering ? "" : st.previews && can("render") ? `<button class="btn" id="previews">Render previews</button>` : no && can("render") ? `<a class="btn" href="#/${p.film ? "film" : "edit"}/${esc(id)}">Make the changes</a>` : st.required && !st.approved ? (canDecide && !st.previews ? `<button class="btn" id="approve">Approve</button>` : "") : !finals && !st.problem && can("render") ? `<button class="btn" id="final">Render final</button>` : "";
  const state = no ? `<div class="notice"><b>${no.type === "rejected" ? "Rejected" : "Changes requested"}</b> by ${esc(who(no.by))}, ${esc(when(no.at))}: ${esc(reasonsOf(no))}</div>`
    : rendering ? "" : st.previews ? `<div class="notice info">${esc(st.previews[0].toUpperCase() + st.previews.slice(1))}.</div>`
    : st.required && !st.approved ? `<div class="notice info" id="sign-note">${canDecide ? "Watch every video below, then decide. The final stays locked until this version is approved." : "Waiting for someone with approval rights. The final stays locked until then."}</div>` : "";
  view.innerHTML = `
    <div class="row between wrap"><div style="min-width:0"><h1>${esc(p.name)}</h1><p class="sub">${st.versionNumber ? `Version ${st.versionNumber} · ` : ""}${plural(p.briefIds.length, "video")}${p.parentId ? ` · ${p.autoRefreshOf ? "auto-refresh" : "remix"} of <a href="#/project/${esc(p.parentId)}">original</a>` : ""}${p.options?.narrate ? " · voice-over" : ""} ${st.approved ? `<span class="pill ok">approved by ${esc(who(p.approval.by))}</span>` : no ? `<span class="pill ${no.type === "rejected" ? "bad" : "warn"}">${no.type === "rejected" ? "rejected" : "changes requested"}</span>` : ""}${p.publishedAt ? ` <span class="pill ok">published ${ago(p.publishedAt)}</span>` : ""}</p></div>
      <div class="row wrap">${main}${canDecide && !no ? `<button class="btn line" data-decide="request_changes">Request changes</button><button class="btn bad" data-decide="reject">Reject</button>` : ""}${canDecide && no && !st.previews ? `<button class="btn line" id="approve">Approve after all</button>` : ""}</div></div>
    ${state}
    ${open.length ? `<div class="notice info" style="margin-top:10px">${open.map(jobCard).join("")}</div>` : ""}
    ${failed ? `<div class="notice row between wrap" style="margin-top:10px"><span>${esc(jobName(failed))} ${failed.status === "cancelled" ? "was cancelled." : `failed: ${esc(failed.error)}`}${failed.results?.length ? ` ${plural(failed.results.length, "video")} already finished and kept.` : ""}</span>${can("render") && failed.kind !== "cloud" && failed.kind !== "pack" ? `<button class="btn sm" data-retry="${esc(failed.id)}">Try again</button>` : ""}</div>` : ""}
    ${CONFIG.plan.watermark && !finals ? `<p class="muted small" style="margin-top:10px">Finals on the ${esc(CONFIG.plan.name)} plan carry a small “${esc(CONFIG.plan.watermark)}” mark. <a href="#/plan">Compare plans</a></p>` : ""}
    <div class="vids" style="margin-top:18px">${p.briefIds.map((bid) => videoCard(p, bid, rendering)).join("")}</div>
    <div class="row wrap" style="margin-top:22px">${can("render") ? `<a class="btn line" href="#/${p.film ? "film" : "edit"}/${esc(id)}">Edit</a><button class="btn line" id="remix">Remix</button>${finals && !p.publishedAt ? `<button class="btn line" id="publish">Mark as published</button>` : ""}` : ""}</div>
    <div class="grid g2" style="margin-top:22px">
      <div class="card"><h2>History</h2><div class="tl">${history.map((h) => `<div><b>${HISTORY[h.type] || esc(h.type)}</b>${h.number ? ` · version ${h.number}` : ""}<div class="muted small">${h.by ? `${esc(who(h.by))}, ` : ""}${esc(when(h.at))}</div>${reasonsOf(h) ? `<div>${esc(reasonsOf(h))}</div>` : ""}</div>`).join("") || `<p class="muted small">Nothing yet.</p>`}</div></div>
      <div class="card"><h2>Compare versions</h2>${versions.length < 2 ? `<p class="muted small">Every change makes a new version. When there are two, you can compare them here.</p>` : `<div class="row"><select id="va" aria-label="Older version">${versions.map((v, i) => `<option value="${v.number}" ${i === 1 ? "selected" : ""}>Version ${v.number}</option>`).join("")}</select><span>→</span><select id="vb" aria-label="Newer version">${versions.map((v) => `<option value="${v.number}">Version ${v.number}</option>`).join("")}</select></div><div id="diff" style="margin-top:12px"></div>`}</div>
    </div>`;
  wireJobs(view);
  const act = (sel, fn) => view.querySelectorAll(sel).forEach((b) => (b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { toast(e.message); } if (location.hash === `#/project/${id}`) await project(id); watch(); }));
  act("#final", async () => { const j = await post(`/api/projects/${id}/render`, { quality: "final" }); toast(`${plural(j.count, "final video")} queued`); loadConfig(); });
  act("#previews", () => post(`/api/projects/${id}/render`, { quality: "preview" }));
  act("[data-retry]", (b) => post(`/api/jobs/${b.dataset.retry}/retry`));
  act("#publish", async () => { await post(`/api/projects/${id}/publish`, {}); toast(`We'll remind you to refresh it in ${CONFIG.settings.refreshDays} days`); });
  act("[data-export]", async (b) => { const r = await post(`/api/exports/${b.dataset.brief}/${b.dataset.export}?background=1`); toast(r.status === "done" ? "Ready to download" : "Export started. You can leave this page."); });
  const openNow = comments.filter((c) => !c.resolvedAt && c.versionNumber === st.versionNumber).length;
  act("#approve", async () => { if (openNow && !confirm(`${plural(openNow, "comment")} on this version ${openNow === 1 ? "is" : "are"} still open. Approve anyway?`)) return; await post(`/api/projects/${id}/approve`); toast("Approved. The final can be rendered now."); });
  view.querySelectorAll("[data-decide]").forEach((b) => (b.onclick = () => decideDialog(id, b.dataset.decide)));
  const rm = $("#remix"); if (rm) rm.onclick = () => remixDialog(id);
  p.briefIds.forEach((bid) => p.renders?.[bid] && wireComments(p, bid, comments, numberOf));
  view.querySelectorAll("[data-pack]").forEach((b) => (b.onclick = async () => {
    b.disabled = true; b.textContent = "Packing…";
    try { const pk = await post(`/api/packs/${b.dataset.pack}`); b.outerHTML = `<div class="row wrap" style="gap:6px">${Object.entries(pk.files).map(([k, f]) => `<a class="btn sm line" href="${fileUrl(f)}?download=1">${esc(k)}</a>`).join(" ")}</div>`; } catch (e) { toast(e.message); b.disabled = false; b.textContent = "Make upload pack"; }
  }));
  if ($("#va")) { const show = () => compare(id); $("#va").onchange = $("#vb").onchange = show; show(); }
}
function videoCard(p, bid, rendering) {
  const r = p.renders?.[bid], m = p.briefMeta?.[bid] || {}, ex = p.exports?.[bid] || [], final = r?.quality === "final";
  const row = (x) => `<div class="exp"><span>${esc(x.label)}${x.note ? `<div class="muted small">${esc(x.note)}</div>` : ""}${x.problem ? `<div class="muted small">${esc(x.problem)}</div>` : ""}</span>${x.ready ? `<a class="btn sm line" href="${fileUrl(x.ready.file)}?download=1">Download ${mb(x.ready.bytes)}</a>` : x.problem || !can("render") ? "" : p.openJobs.some((j) => j.kind === "export" && j.briefId === bid && j.preset === x.preset) ? `<span class="muted small">working…</span>` : `<button class="btn sm ghost" data-export="${esc(x.preset)}" data-brief="${esc(bid)}">Export</button>`}</div>`;
  return `<div class="card tight" id="v-${esc(bid)}">${r ? `<video src="${fileUrl(r.video)}?v=${encodeURIComponent(r.at || "")}" controls playsinline preload="metadata" poster="${posterOf(bid, p.renders)}?v=${encodeURIComponent(r.at || "")}"></video><div class="marks" aria-label="Comments on the timeline"></div>` : `<div class="thumb">${rendering ? "rendering…" : "not rendered yet"}</div>`}
    <div style="margin-top:10px" class="hook-line">${esc(m.hook || "")}</div>
    <div class="row wrap" style="gap:6px;margin-top:6px"><span class="pill grey">${esc(m.aspect)}</span><span class="pill grey">${esc(m.duration)}s</span>${r ? `<span class="pill ${final ? "ok" : ""}">${final ? "final" : "preview"}</span>${r.pass ? "" : `<span class="pill bad">failed quality check</span>`}` : ""}</div>
    ${r ? `<div class="cmts"></div>
    ${final ? `<details><summary>Download and export</summary>${ex.filter((x) => x.group === "size").map(row).join("")}<h3 style="margin-top:12px">Made for a platform</h3>${ex.filter((x) => x.group === "platform").map(row).join("")}<div style="margin-top:10px"><button class="btn sm ghost" data-pack="${esc(bid)}">Make upload pack</button><div class="muted small">Video, thumbnail and captions, named for your ad platform.</div></div></details>` : `<a class="link" href="${fileUrl(r.video)}?download=1">Download preview</a>`}` : ""}</div>`;
}
function wireComments(p, bid, all, numberOf) {
  const card = document.getElementById(`v-${bid}`), video = $("video", card), box = $(".cmts", card), length = p.briefMeta[bid].duration, number = numberOf[p.renders[bid].version] ?? null, may = can("render") || can("approve");
  const mine = all.filter((c) => c.briefId === bid), here = mine.filter((c) => c.versionNumber === number), older = mine.filter((c) => c.versionNumber !== number);
  const seek = (t) => { video.currentTime = t; video.pause(); video.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  const line = (c, old) => `<div class="cmt ${c.resolvedAt ? "done" : ""}"><button class="time" data-t="${c.time}" ${old ? "disabled" : ""}>${clock(c.time)}</button> ${esc(c.text)}<div class="muted small">${esc(who(c.by))}${old ? ` · version ${c.versionNumber ?? "?"}` : ""}${c.resolvedAt ? ` · done` : ""} ${may ? `<button class="link" data-done="${esc(c.id)}">${c.resolvedAt ? "Reopen" : "Mark done"}</button>` : ""}${c.by === CONFIG.me.name || can("admin") ? ` <button class="link" data-del="${esc(c.id)}">Delete</button>` : ""}</div></div>`;
  box.innerHTML = `${here.map((c) => line(c)).join("")}${older.length ? `<details><summary>${plural(older.length, "comment")} on earlier versions</summary>${older.map((c) => line(c, true)).join("")}</details>` : ""}
    ${may ? `<form class="row" style="margin-top:8px"><input name="text" maxlength="1000" autocomplete="off" aria-label="Comment at the current moment" placeholder="Comment at 0:00"><button class="btn sm line">Add</button></form>` : ""}`;
  $(".marks", card).innerHTML = here.map((c) => `<button data-t="${c.time}" class="${c.resolvedAt ? "done" : ""}" style="left:${Math.min(98, Math.max(2, (100 * c.time) / length))}%" title="${esc(`${clock(c.time)} ${c.text}`)}" aria-label="${esc(`Go to comment at ${clock(c.time)}`)}"></button>`).join("");
  card.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => seek(+b.dataset.t)));
  const again = async () => wireComments(p, bid, await api(`/api/projects/${p.id}/comments`), numberOf);
  const safe = (fn) => async (e) => { e?.preventDefault?.(); try { await fn(e); await again(); } catch (x) { toast(x.message); } };
  box.querySelectorAll("[data-done]").forEach((b) => (b.onclick = safe(() => api(`/api/comments/${b.dataset.done}`, { method: "PATCH", body: JSON.stringify({ resolved: b.textContent === "Mark done" }) }))));
  box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = safe(() => api(`/api/comments/${b.dataset.del}`, { method: "DELETE" }))));
  const f = $("form", box);
  if (f) {
    const hint = () => { f.text.placeholder = `Comment at ${clock(video.currentTime)}`; };
    video.ontimeupdate = hint; hint();
    f.text.onfocus = () => video.pause(); // the comment belongs to the picture you are looking at
    f.onsubmit = safe(async () => { if (!f.text.value.trim()) throw new Error("Write a comment first"); await post(`/api/projects/${p.id}/comments`, { briefId: bid, time: +Math.min(video.currentTime, length).toFixed(2), text: f.text.value }); });
  }
}
function decideDialog(id, decision) {
  const d = $("#dialog"), picked = new Set(), reject = decision === "reject";
  d.innerHTML = `<h2>${reject ? "Reject this version" : "Request changes"}</h2><p class="muted small">${reject ? "Use this when the idea itself is wrong." : "Say what should be different. The final stays locked until there is a new version."}</p>
    <div class="chips" style="margin-top:14px">${Object.entries(REASONS).map(([k, v]) => `<button type="button" class="chip" aria-pressed="false" data-r="${k}">${esc(v)}</button>`).join("")}</div>
    <label for="d-note">Note</label><textarea id="d-note" maxlength="2000" placeholder="${reject ? "Why?" : "e.g. Name the audience in the first two seconds"}"></textarea>
    <div class="row between" style="margin-top:16px"><button class="btn line" id="d-no">Keep reviewing</button><button class="btn" id="d-yes">${reject ? "Reject version" : "Send request"}</button></div>`;
  d.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { const k = b.dataset.r; picked.has(k) ? picked.delete(k) : picked.add(k); b.classList.toggle("on", picked.has(k)); b.setAttribute("aria-pressed", picked.has(k)); }));
  $("#d-no").onclick = () => d.close();
  $("#d-yes").onclick = async () => { try { await post(`/api/projects/${id}/review`, { decision, reasons: [...picked], note: $("#d-note").value }); d.close(); toast(reject ? "Version rejected" : "Changes requested"); project(id); } catch (e) { toast(e.message); } };
  d.showModal();
}
async function compare(id) {
  const box = $("#diff");
  try {
    const c = await api(`/api/projects/${id}/compare?a=${$("#va").value}&b=${$("#vb").value}`), pick = c.videos.filter((v) => v.a || v.b);
    box.innerHTML = `${c.changes.map((x) => `<div class="cmt"><b>${esc(x.label)}</b><div class="minus">− ${esc(x.before)}</div><div class="plus">+ ${esc(x.after)}</div></div>`).join("") || `<p class="muted small">These two are the same.</p>`}
      ${pick.length ? `${pick.map((v) => `<h3 style="margin-top:14px">${esc(v.label)}</h3><div class="row" style="align-items:flex-start">${[["a", v.a], ["b", v.b]].map(([k, f]) => `<div style="flex:1;min-width:0"><div class="muted small">Version ${c[k].number}</div>${f ? `<video src="${fileUrl(f)}" controls playsinline preload="metadata"></video>` : `<div class="thumb">no preview kept</div>`}</div>`).join("")}</div>`).join("")}<button class="btn sm line" id="both" style="margin-top:10px">Play side by side</button>` : ""}`;
    const b = $("#both"); if (b) b.onclick = () => box.querySelectorAll("video").forEach((v) => { v.currentTime = 0; v.muted = true; v.play(); });
  } catch (e) { box.textContent = e.message; }
}

// ───────────────── EDIT: answer a revision request; saving makes a new version ─────────────────
async function edit(id) {
  const [p, kits, comments, history, reasons] = await Promise.all([api(`/api/projects/${id}`), api("/api/brand-kits"), api(`/api/projects/${id}/comments`), api(`/api/projects/${id}/history`), REASONS || api("/api/review-reasons")]);
  REASONS = reasons;
  const o = structuredClone(p.options), no = p.approvalState.turnedDown && history.find((h) => ["changes_requested", "rejected"].includes(h.type) && h.number === p.approvalState.versionNumber), todo = comments.filter((c) => !c.resolvedAt);
  const chips = (key, list, multi) => `<div class="chips" data-chips="${key}">${list.map(([v, l]) => { const on = multi ? o[key].includes(v) : (o[key] || "") === v; return `<button type="button" class="chip ${on ? "on" : ""}" aria-pressed="${on}" data-v="${esc(v)}">${esc(l)}</button>`; }).join("")}</div>`;
  view.innerHTML = `<h1>Edit “${esc(p.name)}”</h1><p class="sub">Saving makes a new version. The old one stays in the history.</p>
    ${no || todo.length ? `<div class="card" style="margin-bottom:18px"><h2>Feedback to answer</h2>${no ? `<p>${esc(reasonsOf(no))}</p>` : ""}${todo.map((c) => `<div class="cmt"><b>${clock(c.time)}</b> ${esc(c.text)} <span class="muted small">${esc(p.briefMeta?.[c.briefId]?.aspect || "")}</span></div>`).join("")}</div>` : ""}
    <div class="card"><label for="e-name">Name</label><input id="e-name" value="${esc(p.name)}">
      <label for="e-hooks">Openings <span class="muted small">(one per line; use | for a line break)</span></label><textarea id="e-hooks">${esc((o.hooks || []).map((h) => h.lines.join(" | ")).join("\n"))}</textarea>
      <label for="e-call">Step labels <span class="muted small">(one per line: seconds, then the text)</span></label><textarea id="e-call">${esc((o.callouts || []).map((c) => `${c.at} ${c.text}`).join("\n"))}</textarea>
      <div class="grid g2"><div><label for="e-cta">Call to action</label><input id="e-cta" value="${esc(o.cta || "")}" placeholder="from the brand kit"></div><div><label for="e-ben">End-card line</label><input id="e-ben" value="${esc(o.benefitLine || "")}" placeholder="from the brand kit"></div></div>
      <label for="e-kit">Brand kit</label><select id="e-kit"><option value="">None</option>${kits.map((k) => `<option value="${esc(k.id)}" ${k.id === p.brandKitId ? "selected" : ""}>${esc(k.name)}</option>`).join("")}</select>
      <label>Formats</label>${chips("aspects", CONFIG.aspects.map((a) => [a, a]), true)}<label>Length</label>${chips("durations", [15, 20, 30, 45].map((d) => [d, `${d}s`]), true)}
      <label>Background</label>${chips("background", [["mesh", "mesh"], ["dark", "dark"], ["light", "light"]])}<label>Frame</label>${chips("frame", [["", "auto"], ["browser", "browser"], ["window", "window"], ["phone", "phone"], ["none", "none"]])}<label>Voice-over</label>${chips("narrate", VOICES)}
      <label for="e-note">What changed <span class="muted small">(for the reviewer, optional)</span></label><input id="e-note" maxlength="500"></div>
    <div class="row between" style="margin-top:16px"><a class="btn line" href="#/project/${esc(id)}">Cancel</a><button class="btn" id="e-save">Save and render previews</button></div>`;
  view.querySelectorAll("[data-chips]").forEach((box) => { const k = box.dataset.chips, multi = Array.isArray(o[k]); box.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => {
    const v = k === "durations" ? +b.dataset.v : b.dataset.v;
    o[k] = multi ? (o[k].includes(v) ? o[k].filter((x) => x !== v) : [...o[k], v]) : v;
    box.querySelectorAll("[data-v]").forEach((x) => { const on = multi ? o[k].map(String).includes(x.dataset.v) : (o[k] || "") === x.dataset.v; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); });
  })); });
  $("#e-save").onclick = async () => {
    const rows = (sel) => $(sel).value.split("\n").map((l) => l.trim()).filter(Boolean), before = new Map((o.hooks || []).map((h) => [h.lines.join(" | "), h]));
    const callouts = rows("#e-call").map((l) => /^(\d+(?:\.\d+)?)\s*s?\s+(.+)$/.exec(l));
    if (callouts.includes(null)) return toast("Start every step label with its time in seconds, e.g. 2.5 Send the invoice");
    if (!o.aspects.length || !o.durations.length) return toast("Pick at least one format and one length");
    const b = $("#e-save"); b.disabled = true; b.textContent = "Saving…";
    try {
      await api(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify({ name: $("#e-name").value.trim(), brandKitId: $("#e-kit").value, hooks: rows("#e-hooks").map((l) => before.get(l) || { lines: l.split("|").map((x) => x.trim()).filter(Boolean), accent: [], angle: "custom" }), callouts: callouts.map((m) => ({ at: +m[1], text: m[2] })), cta: $("#e-cta").value.trim() || undefined, benefitLine: $("#e-ben").value.trim() || undefined, aspects: o.aspects, durations: o.durations, background: o.background, frame: o.frame || undefined, narrate: o.narrate || null, note: $("#e-note").value }) });
      await post(`/api/projects/${id}/render`, { quality: "preview" });
      location.hash = `#/project/${id}`; watch();
    } catch (e) { toast(e.message); b.disabled = false; b.textContent = "Save and render previews"; }
  };
}

// ───────────────── ACCOUNT: credits, brand kits, plan ─────────────────
const accountTabs = (on) => `<nav class="tabs" aria-label="Account">${[...(CONFIG?.desktop ? [] : [["credits", "Credits"]]), ["kits", "Brand kits"], ["plan", CONFIG?.desktop ? "Settings" : "Plan & settings"], ["setup", "Set-up"], ["about", "About"]].map(([k, l]) => `<a href="#/${k}" class="${on === k ? "on" : ""}" ${on === k ? 'aria-current="page"' : ""}>${l.replace("&", "&amp;")}</a>`).join("")}</nav>`;
const usd = (m) => { const v = Math.abs(m) / 1e6; return `${m < 0 ? "−" : ""}$${v.toFixed(v && v < 0.1 ? 4 : 2)}`; };
const price = (minor, cur) => new Intl.NumberFormat([], { style: "currency", currency: cur }).format(minor / 100);
async function credits(ref) {
  const spend = can("spend");
  const [w, pay, packs, orders] = await Promise.all([api("/api/wallet"), api("/api/payments/status"), api("/api/credits/packs"), spend ? api("/api/credits/orders") : []]);
  const test = pay.mode === "test" || (w.test.balance !== 0 && !w.balance), bag = test ? w.test : w, wallet = test ? "test" : "main";
  view.innerHTML = `${accountTabs("credits")}<h1>Credits</h1><p class="sub">Making videos on this machine is free and needs no credits. Credits pay only for optional rendering on a provider's machine, and never without your approval of the price.</p>
    ${ref ? `<div class="notice info" id="order-note" role="status" style="margin-bottom:14px">Asking Paystack about your payment…</div>` : ""}
    ${test ? `<div class="notice" style="margin-bottom:14px"><b>Test mode.</b> No real money moves. Test credits work only for simulated jobs.</div>` : ""}
    <div class="grid g3"><div class="card"><div class="muted small">Available${test ? " (test)" : ""}</div><h1>${usd(bag.available)}</h1></div><div class="card"><div class="muted small">Held for running jobs</div><h1>${usd(bag.held)}</h1><div class="muted small">Returned if a job fails or is cancelled.</div></div><div class="card"><div class="muted small">Balance</div><h1>${usd(bag.balance)}</h1></div></div>
    <div class="card" style="margin-top:18px"><h2>Buy credits</h2>${pay.checkout && packs.length && spend ? `<label for="c-mail">Email for the receipt <span class="muted small">(goes to Paystack; not stored here)</span></label><input id="c-mail" type="email" autocomplete="email" style="max-width:420px"><div class="row wrap" style="margin-top:14px">${packs.map((p) => `<button class="btn" data-buy="${esc(p.id)}">${usd(p.micros)} of credits for ${esc(price(p.amount, p.currency))}</button>`).join("")}</div>` : `<p class="muted">${esc(!spend ? "Your access key cannot buy credits." : pay.problem ? `Not available: ${pay.problem}.` : "No credit packs are on sale yet. An administrator can add one.")}</p>`}</div>
    ${can("admin") ? `<div class="card" style="margin-top:18px"><h2>Administrator</h2><div class="row wrap">${packs.map((p) => `<span class="pill grey">${esc(p.id)}: ${usd(p.micros)} for ${esc(price(p.amount, p.currency))} <button class="link" data-rmpack="${esc(p.id)}" aria-label="Remove ${esc(p.id)}">Remove</button></span>`).join("")}</div>
      <div class="grid g4"><div><label for="p-id">Pack name</label><input id="p-id" placeholder="starter"></div><div><label for="p-amt">Price</label><input id="p-amt" type="number" min="1" step="0.01" placeholder="5000"></div><div><label for="p-cur">Currency</label><input id="p-cur" value="NGN" maxlength="3"></div><div><label for="p-usd">Credits (USD)</label><input id="p-usd" type="number" min="0.01" step="0.01" placeholder="3"></div></div><button class="btn ghost" id="p-save" style="margin-top:12px">Save pack</button>
      <h3 style="margin-top:20px">Before live payments</h3><p class="muted small">A live key is refused until each step has worked with Paystack's own test mode.</p>${pay.checks.map((c) => `<div class="check ${c.at ? "done" : ""}"><b>${c.at ? "✓" : ""}</b><span>${esc(c.label)}</span></div>`).join("")}</div>` : ""}
    <div class="card" style="margin-top:18px"><h2>History</h2><div id="hist"></div></div>
    ${orders.length ? `<div class="card" style="margin-top:18px"><h2>Orders</h2>${orders.map((o) => `<div class="exp"><span><b>${usd(o.credits)}</b> for ${esc(price(o.amount, o.currency))}${o.test ? ` <span class="pill grey">test</span>` : ""}<div class="muted small">${esc(when(o.at))} · ${esc(o.reference)}</div></span><span class="row"><span class="pill ${{ credited: "ok", waiting: "warn" }[o.status] || "grey"}">${esc(o.status)}</span>${o.status === "waiting" && pay.checkout ? `<button class="btn sm line" data-check="${esc(o.reference)}">Check</button>` : ""}</span></div>`).join("")}</div>` : ""}`;
  const more = async (before) => {
    const h = await api(`/api/credits/history?wallet=${wallet}&limit=25${before ? `&before=${before}` : ""}`), box = $("#hist"); $("#h-more")?.remove();
    if (!before && !h.items.length) { box.innerHTML = `<p class="muted small">No movements yet.</p>`; return; }
    box.insertAdjacentHTML("beforeend", h.items.map((i) => `<div class="exp"><span>${esc(i.text)}<div class="muted small">${esc(when(i.at))}</div></span><span style="text-align:right;white-space:nowrap"><b class="${i.change > 0 ? "plus" : i.change < 0 ? "minus" : "muted"}">${i.change ? `${i.change > 0 ? "+" : ""}${usd(i.change)}` : usd(i.amount)}</b><div class="muted small">balance ${usd(i.balance)}</div></span></div>`).join("") + (h.next ? `<button class="btn sm line" id="h-more" style="margin-top:10px">Show older</button>` : ""));
    if (h.next) $("#h-more").onclick = () => more(h.next);
  };
  const act = (sel, fn) => view.querySelectorAll(sel).forEach((b) => (b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { toast(e.message); } b.disabled = false; }));
  act("[data-buy]", async (b) => { const o = await post("/api/credits/checkout", { packId: b.dataset.buy, email: $("#c-mail").value }); location.href = o.url; });
  act("[data-check]", (b) => { location.hash = `#/credits/${b.dataset.check}`; });
  act("[data-rmpack]", async (b) => { await api(`/api/credits/packs/${b.dataset.rmpack}`, { method: "DELETE" }); credits(); });
  act("#p-save", async () => { await api("/api/credits/packs", { method: "PUT", body: JSON.stringify({ id: $("#p-id").value.trim(), amount: Math.round($("#p-amt").value * 100), currency: $("#p-cur").value.trim().toUpperCase(), micros: Math.round($("#p-usd").value * 1e6) }) }); credits(); });
  await more();
  if (ref) confirmOrder(ref);
}
async function confirmOrder(ref) {
  for (let i = 0; i < 8 && location.hash === `#/credits/${ref}`; i++) {
    let o; try { o = await post(`/api/credits/orders/${encodeURIComponent(ref)}/verify`); } catch (e) { const n = $("#order-note"); if (n) n.textContent = e.message; return; }
    if (location.hash !== `#/credits/${ref}`) return;
    if (o.status === "credited") { history.replaceState(null, "", "#/credits"); await credits(); toast(o.message); return; }
    $("#order-note").textContent = o.message;
    if (o.status !== "waiting" || o.provider === "failed") return;
    await new Promise((r) => setTimeout(r, 4000));
  }
}

// ───────────────── ACTIVITY: jobs and notifications ─────────────────
let watchTimer = null, known = null, openIds = "";
const closeInbox = () => { $("#inbox").hidden = true; $("#bell").setAttribute("aria-expanded", "false"); };
async function watch() {
  clearTimeout(watchTimer);
  let next = 8000;
  try {
    if (CONFIG && !document.hidden) {
      const n = await api("/api/notifications"), jobs = n.active ? await api("/api/jobs?active=1") : [];
      $("#bell-count").hidden = !n.unread; $("#bell-count").textContent = n.unread;
      const run = jobs.find((j) => j.status === "running");
      $("#bell-text").textContent = run ? `Working · ${run.progress?.percent || 0}%` : jobs.length ? "Waiting" : "Activity";
      jobs.forEach(updateJob);
      const ids = jobs.map((j) => j.id).sort().join(), changed = ids !== openIds; openIds = ids;
      if (changed) loadConfig().catch(() => {});
      if (!$("#inbox").hidden && (changed || n.items[0]?.id !== watch.top)) drawInbox(n, jobs);
      watch.top = n.items[0]?.id;
      // a job of this project started or ended: redraw, unless someone is typing or watching
      const [, page, id] = location.hash.split("/");
      if (changed && page === "project") { const busy = [...view.querySelectorAll("video")].some((v) => !v.paused) || view.querySelector("input:focus") || $("#dialog").open; if (!busy) project(id); else openIds = `${ids}?`; }
      if (known) for (const x of n.items.filter((x) => !x.read && !known.has(x.id)).slice(0, 3)) { toast(x.title); if (window.Notification?.permission === "granted") { const d = new Notification(x.title, { body: x.body, tag: x.id }); d.onclick = () => { window.focus(); if (x.projectId) location.hash = `#/project/${x.projectId}`; }; } }
      known = new Set(n.items.map((x) => x.id));
      if (jobs.length) next = 1500;
    }
  } catch { next = 15000; } // offline or restarting: try again quietly
  clearTimeout(watchTimer);
  watchTimer = setTimeout(watch, next);
}
function drawInbox(n, jobs) {
  const box = $("#inbox");
  box.innerHTML = `${jobs.length ? `<h2>Working on</h2>${jobs.map(jobCard).join("")}` : ""}<div class="row between" style="margin-top:${jobs.length ? 16 : 0}px"><h2>Notifications</h2>${n.unread ? `<button class="link" id="n-all">Mark all read</button>` : ""}</div>
    ${n.items.map((x) => `<button class="note ${x.read ? "" : "new"}" data-n="${esc(x.id)}" data-p="${esc(x.projectId || "")}" data-type="${esc(x.type)}"><b>${esc(x.title)}</b>${x.body ? `<div class="small">${esc(x.body)}</div>` : ""}<div class="muted small">${esc(when(x.at))}</div></button>`).join("") || `<p class="muted small">Approvals, change requests and finished videos show up here.</p>`}
    ${window.Notification?.permission === "default" ? `<button class="btn sm line" id="n-ask" style="margin-top:12px">Also notify me on this device</button><div class="muted small">Works while the studio is open in a tab.</div>` : ""}`;
  wireJobs(box);
  const all = $("#n-all"); if (all) all.onclick = async () => { drawInbox(await post("/api/notifications/read", {}), jobs); watch(); };
  const ask = $("#n-ask"); if (ask) ask.onclick = async () => { await Notification.requestPermission(); drawInbox(n, jobs); };
  box.querySelectorAll("[data-n]").forEach((b) => (b.onclick = async () => { closeInbox(); post("/api/notifications/read", { ids: [b.dataset.n] }).then(watch).catch(() => {}); const to = b.dataset.p ? `#/project/${b.dataset.p}` : b.dataset.type.startsWith("credits") ? "#/credits" : null; if (to && location.hash === to) route(); else if (to) location.hash = to; }));
}
$("#bell").onclick = async () => {
  if (!$("#inbox").hidden) return closeInbox();
  try { const [n, jobs] = await Promise.all([api("/api/notifications"), api("/api/jobs?active=1")]); drawInbox(n, jobs); $("#inbox").hidden = false; $("#bell").setAttribute("aria-expanded", "true"); } catch (e) { toast(e.message); }
};
document.addEventListener("keydown", (e) => e.key === "Escape" && closeInbox());
document.addEventListener("click", (e) => { if (!$("#inbox").hidden && !e.target.closest("#inbox,#bell") && e.target.isConnected) closeInbox(); });
document.addEventListener("visibilitychange", () => !document.hidden && watch());

async function remixDialog(id) {
  const p = await api(`/api/projects/${id}`);
  view.innerHTML = `<h1>Remix “${esc(p.name)}”</h1><p class="sub">Keep the recording, change what the audience sees. Fresh creative fights ad fatigue.</p>
    <div class="grid g3">
      <div class="card"><h3>Fresh hooks</h3><p class="muted small">New openings from the formula library, same demo.</p>
        <label>The painful task</label><input id="r-pain" placeholder="chasing invoices"><label>The outcome</label><input id="r-outcome" placeholder="getting paid on time">
        <button class="btn" id="r-hooks" style="margin-top:12px">Make hook variants</button></div>
      <div class="card"><h3>Every format</h3><p class="muted small">9:16, 4:5, 1:1 and 16:9 from the same edit.</p><button class="btn" id="r-formats">Make all formats</button></div>
      <div class="card"><h3>Short cut</h3><p class="muted small">A 15-second version: more fast-forward, same story.</p><button class="btn" id="r-short">Make 15s cut</button></div>
    </div>`;
  const go = async (body) => { try { const n = await post(`/api/projects/${id}/remix`, body); await post(`/api/projects/${n.id}/render`, { quality: "preview" }); toast("Remix created, previews rendering"); location.hash = `#/project/${n.id}`; } catch (e) { toast(e.message); } };
  $("#r-hooks").onclick = async () => {
    const hooks = await post("/api/hooks/suggest", { product: p.name, pain: $("#r-pain").value, outcome: $("#r-outcome").value });
    if (!hooks.length) return toast("Fill in the task and the outcome");
    go({ hooks: hooks.slice(0, Math.min(3, CONFIG.plan.variantsPerRender)), name: `${p.name} — new hooks` });
  };
  $("#r-formats").onclick = () => go({ aspects: CONFIG.aspects.slice(0, CONFIG.plan.maxAspectsPerRender), name: `${p.name} — all formats` });
  $("#r-short").onclick = () => go({ durations: [15], name: `${p.name} — 15s` });
}

// ───────────────── LIBRARY / KITS / RESULTS / PLAN ─────────────────
async function library() {
  const ps = await api("/api/projects");
  view.innerHTML = `<div class="row between"><div><h1>Videos</h1><p class="sub">${ps.length} project${ps.length === 1 ? "" : "s"}</p></div><a class="btn" href="#/create">New video</a></div>${projectGrid([...ps].reverse())}`;
  wireProjectGrid();
}
async function kits() {
  const ks = await api("/api/brand-kits");
  view.innerHTML = `${accountTabs("kits")}<h1>Brand kits</h1><p class="sub">Your colours, CTA and disclosure, applied to every video.</p>
    <div class="grid g3">${ks.map((k) => `<div class="card"><div class="row between"><h3>${esc(k.name)}</h3><button class="btn sm line" data-del="${esc(k.id)}">Delete</button></div><div class="row" style="gap:6px">${(k.colors || []).map((c) => `<span class="sw" style="background:${esc(c)}"></span>`).join("")}</div><p class="muted small" style="margin-top:8px">${esc(k.url)} · CTA “${esc(k.cta)}”${k.disclosure ? " · disclosure on" : ""}</p></div>`).join("")}</div>
    <div class="card" style="margin-top:18px"><h2>New brand kit</h2>${kitForm()}</div>`;
  $("#k-save").onclick = async () => { try { if (await saveKitFromForm()) kits(); } catch (e) { toast(e.message); } };
  view.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { await api(`/api/brand-kits/${b.dataset.del}`, { method: "DELETE" }); kits(); }));
}
async function results() {
  const ins = await api("/api/performance");
  const pct = (v) => `${(100 * v).toFixed(2)}%`;
  view.innerHTML = `<h1>Results</h1><p class="sub">Import a CSV export from Meta, TikTok, YouTube or any ad platform. Name your ads after the video file (the upload pack does this) and we match them automatically.</p>
    <div class="card"><div class="row wrap"><input type="file" id="csv" accept=".csv,text/csv" style="max-width:360px"><button class="btn" id="imp">Import</button><span class="muted small">Needs ad name + impressions; clicks, conversions/results and spend are used when present. Stays on this machine.</span></div></div>
    ${ins.rows.length ? `
    <div class="grid g3" style="margin-top:18px">${ins.winners.map((w, i) => `<div class="card"><span class="pill ok">#${i + 1} by CTR</span><h3 style="margin-top:8px">${esc(w.ad)}</h3><div class="row" style="gap:18px"><div><div class="muted small">CTR</div><b>${pct(w.ctr)}</b></div><div><div class="muted small">CVR</div><b>${pct(w.cvr)}</b></div><div><div class="muted small">CPA</div><b>${w.cpa != null ? w.cpa.toFixed(2) : "—"}</b></div></div>${w.projectId ? `<button class="btn sm" data-remix="${esc(w.projectId)}" style="margin-top:12px">Make variations</button>` : `<div class="muted small" style="margin-top:10px">Not matched to a project</div>`}</div>`).join("")}</div>
    ${ins.byAspect.length ? `<div class="card" style="margin-top:18px"><h2>By format</h2><div class="scroll"><table><tr><th>Format</th><th>Ads</th><th>Impressions</th><th>CTR</th></tr>${ins.byAspect.map((r) => `<tr><td>${esc(r.aspect)}</td><td>${r.ads}</td><td>${r.impressions.toLocaleString()}</td><td>${pct(r.ctr)}</td></tr>`).join("")}</table></div></div>` : ""}
    ${ins.byAngle.length ? `<div class="card" style="margin-top:18px"><h2>By hook angle</h2><div class="scroll"><table><tr><th>Angle</th><th>Ads</th><th>CTR</th></tr>${ins.byAngle.map((r) => `<tr><td>${esc(r.angle)}</td><td>${r.ads}</td><td>${pct(r.ctr)}</td></tr>`).join("")}</table></div></div>` : ""}
    <div class="card" style="margin-top:18px"><h2>All ads <span class="muted small">(${ins.matched} matched to projects; winners need ≥ ${ins.minImpressions} impressions)</span></h2><div class="scroll"><table><tr><th>Ad</th><th>Impressions</th><th>Clicks</th><th>CTR</th><th>Conv.</th><th>CPA</th></tr>${ins.rows.map((r) => `<tr><td>${esc(r.ad)}</td><td>${r.impressions.toLocaleString()}</td><td>${r.clicks.toLocaleString()}</td><td>${pct(r.ctr)}</td><td>${r.conversions}</td><td>${r.cpa != null ? r.cpa.toFixed(2) : "—"}</td></tr>`).join("")}</table></div></div>` : `<div class="card empty" style="margin-top:18px">No results yet.</div>`}`;
  $("#imp").onclick = async () => { const f = $("#csv").files[0]; if (!f) return toast("Choose a CSV file"); try { await api("/api/performance", { method: "POST", body: await f.text(), headers: { "content-type": "text/csv" } }); toast("Results imported"); results(); } catch (e) { toast(e.message); } };
  view.querySelectorAll("[data-remix]").forEach((b) => (b.onclick = () => remixDialog(b.dataset.remix)));
}
async function plan() {
  await loadConfig();
  const cur = CONFIG.plan.plan;
  const fmt = (v) => (v == null ? "Unlimited" : v);
  view.innerHTML = `${accountTabs("plan")}${CONFIG.desktop ? `<h1>Settings</h1><p class="sub">Everything runs on your computer: no subscription, no limits.</p>` : `<h1>Plan &amp; settings</h1><p class="sub">You're on <b>${esc(CONFIG.plan.name)}</b>: ${CONFIG.usage.finalRenders} final videos this month. Previews are always unlimited.</p>
    <div class="grid g4">${Object.entries(CONFIG.plans).map(([k, p]) => `<div class="card plan ${k === cur ? "cur" : ""}"><h3>${esc(p.name)}</h3>${k === cur ? `<span class="pill">current</span>` : ""}
      <ul style="margin:10px 0 0 18px;font-size:13.5px;line-height:1.9"><li>${fmt(p.rendersPerMonth)} final videos / month</li><li>${p.watermark ? "Small watermark" : "No watermark"}</li><li>${fmt(p.brandKits)} brand kit${p.brandKits === 1 ? "" : "s"}</li><li>Up to ${p.variantsPerRender} hook variants at once</li><li>${p.seats} seat${p.seats === 1 ? "" : "s"}</li></ul></div>`).join("")}</div>
    <p class="muted small" style="margin-top:10px">Plans are set by your administrator or licence (studio-data/license.json).</p>`}
    <div class="card" style="margin-top:18px"><h2>Settings</h2><div class="grid g3">
      <div><label>Weekly video goal</label><input type="number" id="s-goal" min="1" max="50" value="${esc(CONFIG.settings.weeklyGoal)}"></div>
      <div><label>Refresh published ads after (days)</label><input type="number" id="s-refresh" min="3" max="90" value="${esc(CONFIG.settings.refreshDays)}"></div>
      <div><label>Product name (white label)</label><input id="s-name" value="${esc(CONFIG.settings.productName)}"></div></div>
      <label class="row" style="gap:8px;margin-top:14px;font-weight:600"><input type="checkbox" id="s-auto" style="width:auto" ${CONFIG.settings.autoRefresh !== false ? "checked" : ""}> Prepare fresh variants automatically when a published video is due for a refresh</label>
      <label class="row" style="gap:8px;margin-top:10px;font-weight:600"><input type="checkbox" id="s-approval" style="width:auto" ${CONFIG.settings.requireApproval ? "checked" : ""} ${CONFIG.me.scopes.includes("approve") ? "" : "disabled"}> Require approval before final videos are rendered</label>
      ${CONFIG.me.scopes.includes("approve") ? "" : `<p class="muted small">Only someone with approval rights can change this.</p>`}
      <button class="btn" id="s-save" style="margin-top:14px">Save settings</button></div>`;
  $("#s-save").onclick = async () => { await api("/api/settings", { method: "PUT", body: JSON.stringify({ weeklyGoal: Number($("#s-goal").value), refreshDays: Number($("#s-refresh").value), productName: $("#s-name").value.trim() || "Studio", autoRefresh: $("#s-auto").checked, ...(CONFIG.me.scopes.includes("approve") ? { requireApproval: $("#s-approval").checked } : {}) }) }); await loadConfig(); toast("Saved"); };
}

// ───────────────── SET-UP: what this computer still needs ─────────────────
const setupHtml = (s, pick) => {
  const busy = s.running, todo = s.parts.filter((p) => !p.ready && p.supported), need = todo.filter((p) => pick.has(p.id)), mb = need.reduce((n, p) => n + p.mb, 0);
  return `${accountTabs("setup")}<h1>${s.ready ? "Your computer is ready" : "Getting ready"}</h1><p class="sub">${s.ready ? "Everything needed to make videos is here." : "The app needs two free tools on this computer. Press the button once; it does the rest."}</p>
    <div class="card">${s.parts.map((p) => { const now = busy?.part === p.id, locked = p.needs && !s.parts.find((x) => x.id === p.needs).ready && !pick.has(p.needs);
      return `<div class="setup-part"><label class="row"><input type="checkbox" data-part="${p.id}" ${p.ready || pick.has(p.id) ? "checked" : ""} ${p.ready || p.required || busy || locked || !p.supported ? "disabled" : ""}><span><b>${esc(p.title)}</b> ${p.ready ? '<span class="pill ok">✓ ready</span>' : p.supported ? `<span class="pill grey">${p.mb} MB${p.required ? "" : ", optional"}</span>` : '<span class="pill grey">not available for this computer</span>'}<br><span class="muted small">${esc(p.why)}${p.ready ? "" : ` From ${esc(p.from)}.`}</span></span></label>
        ${now ? `<div class="bar" role="progressbar" aria-valuenow="${busy.percent}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(p.title)}"><span style="width:${busy.percent}%"></span></div><div class="muted small">${esc(busy.step)}</div>` : ""}${s.error?.part === p.id && !busy ? `<div class="notice warn">${esc(s.error.message)}</div>` : ""}</div>`; }).join("")}
      <div class="row" style="margin-top:16px;gap:12px">${busy ? '<button class="btn line" id="set-stop">Stop</button><span class="muted small" role="status">Downloading. You can leave this page; it goes on.</span>' : need.length ? `<button class="btn" id="set-go">${s.error ? "Try again" : "Download and set up"} (${mb} MB)</button>` : s.ready ? '<a class="btn" href="#/create">Make a video</a>' : ""}${!busy ? '<button class="btn line" id="set-look">Check again</button>' : ""}</div>
      <p class="muted small" style="margin-top:14px">These are free tools made by others, downloaded from their own pages and checked before use. After this, making videos works without internet.${s.freeGb != null ? ` Free space on this disk: ${s.freeGb} GB.` : ""}</p></div>`;
};
async function setupPage() {
  let s = await api("/api/setup"); const pick = new Set(s.parts.filter((p) => p.required && !p.ready).map((p) => p.id)), here = () => location.hash.startsWith("#/setup");
  const draw = () => {
    if (!here()) return; view.innerHTML = setupHtml(s, pick); view.querySelectorAll("[data-part]").forEach((c) => (c.onchange = () => { c.checked ? pick.add(c.dataset.part) : pick.delete(c.dataset.part); for (const p of s.parts) if (p.needs === c.dataset.part && !c.checked) pick.delete(p.id); draw(); $(`[data-part="${c.dataset.part}"]`).focus(); }));
    if ($("#set-go")) $("#set-go").onclick = async (e) => { e.target.disabled = true; try { s = await post("/api/setup", { parts: s.parts.filter((p) => pick.has(p.id) && !p.ready).map((p) => p.id) }); draw(); watchIt(); } catch (x) { toast(x.message); draw(); } };
    if ($("#set-stop")) $("#set-stop").onclick = () => api("/api/setup", { method: "DELETE" });
    if ($("#set-look")) $("#set-look").onclick = async (e) => { e.target.disabled = true; s = await api("/api/setup?fresh=1"); draw(); };
  };
  const watchIt = async () => { while (here() && s.running) { await new Promise((r) => setTimeout(r, 700)); s = await api("/api/setup").catch(() => s); draw(); } };
  draw(); watchIt();
}

// ───────────────── ABOUT: privacy, licences, quit ─────────────────
async function about() {
  view.innerHTML = `${accountTabs("about")}<h1>About</h1><p class="sub">${esc(CONFIG.productName)}, version ${esc(CONFIG.version)}</p>
    <div class="grid g3"><div class="card span2"><h2>Your privacy</h2><ul class="plain"><li>Your files, scripts and videos stay on this computer. There is no account and nothing is uploaded.</li><li>The app sends no usage statistics.</li><li>It goes online only when you ask: to download the free tools under Set-up, or to use a service you connect yourself.</li></ul></div>
      <div class="card"><h2>Free software inside</h2><p class="small">This app stands on the work of others. Their names and licences are in <a href="/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener">the notices</a>.</p><p class="small">You own the videos you make. Check the licence of music, pictures and fonts that you add yourself.</p></div></div>
    ${CONFIG.desktop ? '<div class="card" style="margin-top:18px"><h2>Close the app</h2><p class="muted small">Stops the app. A video that is being made goes on at the next start.</p><button class="btn line" id="a-quit">Quit</button></div>' : ""}`;
  if ($("#a-quit")) $("#a-quit").onclick = async () => { await post("/api/quit"); document.body.innerHTML = '<div class="card empty" style="margin:15vh auto;max-width:420px"><h2>The app is closed</h2><p>You can close this tab. Start it again with the same file as before.</p></div>'; };
}

// ───────────────── router ─────────────────
async function route() {
  const [, page = "home", arg] = location.hash.split("/");
  const nav = { project: "library", edit: "library", film: arg ? "library" : "create", flow: "flows", kits: "account", plan: "account", credits: "account", setup: "account", about: "account" }[page] || page;
  document.querySelectorAll("[data-nav]").forEach((a) => { a.classList.toggle("on", a.dataset.nav === nav); a.toggleAttribute("aria-current", a.dataset.nav === nav); });
  closeInbox(); $("#dialog").close(); films.leave(); flows.leave();
  try {
    if (!CONFIG) { await loadConfig(); if (page === "home" && !(await api("/api/setup")).ready) return void location.replace("#/setup"); }
    await ({ home, create, library, kits, results, plan, account: () => (CONFIG.desktop ? kits() : credits()), setup: () => setupPage(), about: () => about(), credits: () => credits(arg), project: () => project(arg), film: () => films.open(arg), flows: () => flows.open(), flow: () => flows.open(arg), edit: () => edit(arg) }[page] || home)();
  } catch (e) { view.innerHTML = `<div class="card empty">Something went wrong: ${esc(e.message)}</div>`; }
}
const films = makeFilms({ $, esc, api, post, toast, view }), flows = makeFlows({ $, esc, api, post, toast, view, confirmDialog });
window.addEventListener("hashchange", route);
route().then(() => watch());
