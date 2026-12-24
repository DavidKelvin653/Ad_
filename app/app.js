// Studio web app: vanilla JS, no build step. Talks to server/index.mjs.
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
  if (!r.ok) throw Object.assign(new Error(data.error || r.statusText), { status: r.status, data });
  return data;
}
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
  $("#product-name").textContent = CONFIG.productName;
  const p = CONFIG.plan, used = CONFIG.usage.finalRenders;
  const cap = p.rendersPerMonth;
  $("#usage-mini").innerHTML = `<b>${esc(p.name)} plan</b> · ${used}${cap ? ` / ${cap}` : ""} final videos this month<div class="bar"><span style="width:${cap ? Math.min(100, (100 * used) / cap) : 12}%"></span></div>`;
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
        <div class="row" style="gap:18px"><div class="ring" style="--p:${Math.min(100, pct)}"><div>${d.week.thisWeek}/${d.week.goal}</div></div>
        <div><div class="hook-line">${d.week.thisWeek >= d.week.goal ? "Goal reached 🎉" : `${d.week.goal - d.week.thisWeek} to go`}</div>
        <div class="muted small">final videos this week</div>
        <div style="margin-top:8px"><span class="pill ${d.week.streakWeeks ? "ok" : "grey"}">🔥 ${d.week.streakWeeks}-week streak</span></div></div></div>
      </div>
      <div class="card" style="grid-column:span 2"><h2>Next best actions</h2>
        ${d.next.length ? d.next.map((a, i) => `<div class="action"><span class="k">${i + 1}</span><span style="flex:1">${esc(a.label)}</span>${actionButton(a)}</div>`).join("") : `<div class="muted">You're all caught up. Make something new?</div>`}
      </div>
    </div>
    <div class="grid g3" style="margin-top:18px">
      <div class="card"><div class="row between"><h2>Get set up</h2><span class="pill">${done}/${d.onboarding.length}</span></div>
        <div class="bar" style="background:#EEF2FF;margin:-4px 0 10px"><span style="width:${(100 * done) / d.onboarding.length}%"></span></div>
        ${d.onboarding.map((s) => `<div class="check ${s.done ? "done" : ""}"><b>${s.done ? "✓" : ""}</b><span>${esc(s.label)}</span></div>`).join("")}
      </div>
      <div class="card"><h2>Due for a refresh</h2>
        ${d.refresh.length ? d.refresh.map((r) => `<div class="action"><span style="flex:1"><b>${esc(r.name)}</b><div class="muted small">published ${r.ageDays} days ago</div></span><button class="btn sm ghost" data-remix="${esc(r.id)}">Refresh</button></div>`).join("") : `<p class="muted small">Published videos show up here when they reach your refresh cadence (${CONFIG.settings.refreshDays} days), so your ads never go stale.</p>`}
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
  if (a.kind === "ready") return `<button class="btn sm" data-go="#/project/${esc(a.projectId)}">Review</button>`;
  if (a.kind === "fatigue") return a.projectId ? `<button class="btn sm" data-remix="${esc(a.projectId)}">Refresh</button>` : `<button class="btn sm" data-go="#/results">See results</button>`;
  if (a.kind === "refresh" || a.kind === "winner") return `<button class="btn sm" data-remix="${esc(a.projectId)}">Make variants</button>`;
  return `<button class="btn sm" data-go="#/create">New video</button>`;
}
function projectGrid(list) {
  if (!list.length) return `<div class="card empty">No videos yet. <a href="#/create">Make your first one</a> from a screen recording.</div>`;
  return `<div class="grid g4">${list.map((p) => {
    const first = (p.briefIds || []).find((id) => p.renders?.[id]) || p.briefIds?.[0];
    const poster = posterOf(first, p.renders);
    const due = p.publishedAt && (Date.now() - new Date(p.publishedAt)) / 86400000 >= CONFIG.settings.refreshDays;
    return `<div class="card tight proj" data-open="${esc(p.id)}"><div class="thumb" style="${poster ? `background-image:url('${poster}')` : ""}">${poster ? "" : "not rendered yet"}</div>
      <div style="margin-top:10px;font-weight:700">${esc(p.name)}</div>
      <div class="row wrap" style="gap:6px;margin-top:6px">${p.publishedAt ? `<span class="pill ok">published</span>` : ""}${due ? `<span class="pill warn">refresh due</span>` : ""}${p.parentId ? `<span class="pill grey">remix</span>` : ""}<span class="muted small">${(p.briefIds || []).length} video${(p.briefIds || []).length === 1 ? "" : "s"} · ${ago(p.updatedAt)}</span></div></div>`;
  }).join("")}</div>`;
}
function wireProjectGrid() { view.querySelectorAll("[data-open]").forEach((c) => (c.onclick = () => (location.hash = `#/project/${c.dataset.open}`))); }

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
  view.innerHTML = `<h1>New video</h1><p class="sub">From raw screen capture to platform-ready motion graphics.</p>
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

// ───────────────── PROJECT ─────────────────
let pollTimer = null;
async function project(id) {
  clearTimeout(pollTimer);
  const [p, jobs] = await Promise.all([api(`/api/projects/${id}`), api("/api/jobs")]);
  if (p.autoRefreshOf && !p.seenAt) post(`/api/projects/${id}/seen`).catch(() => {});
  const active = jobs.find((j) => j.projectId === id && (j.status === "queued" || j.status === "running"));
  const failed = jobs.find((j) => j.projectId === id && j.status === "failed");
  const free = CONFIG.plan.watermark;
  const sign = p.approvalState || {}, waiting = sign.required && !sign.approved, canApprove = CONFIG.me.scopes.includes("approve");
  const askAgain = waiting && sign.previews && !active; // nothing current to approve yet
  view.innerHTML = `
    <div class="row between wrap"><div><h1>${esc(p.name)}</h1><p class="sub">${plural((p.briefIds || []).length, "video")} · ${p.analysis?.duration ? `recording ${p.analysis.duration.toFixed(1)}s → edited ${p.analysis.editedDuration?.toFixed(1)}s, ${p.analysis.cameraMoves} smart-zoom moves` : plural(p.analysis?.screenshots || 0, "screenshot")}${p.parentId ? ` · ${p.autoRefreshOf ? "auto-refresh" : "remix"} of <a href="#/project/${esc(p.parentId)}">original</a>` : ""}${p.options?.narrate ? " · voice-over" : ""}</p></div>
      <div class="row wrap"><button class="btn line" id="remix">Remix</button>${p.publishedAt ? `<span class="pill ok">published ${ago(p.publishedAt)}</span>` : `<button class="btn line" id="publish">Mark as published</button>`}${sign.required && sign.approved ? `<span class="pill ok">approved by ${esc({ local: "you", master: "an administrator" }[p.approval.by] || p.approval.by)} ${ago(p.approval.at)}</span>` : ""}${waiting && canApprove && !sign.previews ? `<button class="btn" id="approve" ${active ? "disabled" : ""}>Approve</button>` : ""}${askAgain ? `<button class="btn" id="previews">Render previews</button>` : ""}<button class="btn ${waiting ? "line" : ""}" id="final" ${active || waiting ? "disabled" : ""}>Render final</button></div></div>
    ${active ? `<div class="notice info">Rendering ${esc(active.quality)} · ${active.progress ? `video ${active.progress.index + 1} of ${active.progress.total}: ${esc(active.progress.step)}` : "queued"}…</div>` : ""}
    ${waiting && !active ? `<div class="notice info" id="sign-note" style="margin-top:10px">${sign.previews ? `Not ready for approval: ${esc(sign.previews)}.` : `${p.approval ? "This project changed after it was approved. " : ""}${canApprove ? "Watch every video below, then approve this version. Final rendering stays locked until you do." : "Waiting for someone with approval rights to approve this version. Final rendering is locked until then."}`}</div>` : ""}
    ${failed && !active ? `<div class="notice">Last render failed: ${esc(failed.error)}</div>` : ""}
    ${free ? `<div class="notice" style="margin-top:10px">Final videos on the ${esc(CONFIG.plan.name)} plan carry a small "${esc(free)}" mark. <a href="#/plan">Compare plans</a></div>` : ""}
    <div class="vids" style="margin-top:18px">${(p.briefIds || []).map((bid) => {
      const r = p.renders?.[bid], m = p.briefMeta?.[bid] || {};
      return `<div class="card tight">${r ? `<video src="${fileUrl(r.video)}" controls preload="metadata" poster="${posterOf(bid, p.renders)}"></video>` : `<div class="thumb">${active ? "rendering…" : "not rendered"}</div>`}
        <div style="margin-top:10px" class="hook-line">${esc(m.hook || "")}</div>
        <div class="row wrap" style="gap:6px;margin-top:6px"><span class="pill grey">${esc(m.aspect)}</span><span class="pill grey">${esc(m.duration)}s</span>${r ? `<span class="pill ${r.pass ? "ok" : "bad"}">${r.quality} · QC ${r.pass ? "pass" : "fail"}</span>` : ""}</div>
        ${r ? `<div class="row wrap" style="gap:6px;margin-top:10px"><a class="btn sm line" href="${fileUrl(r.video)}?download=1">Download</a>${r.quality === "final" ? `<button class="btn sm ghost" data-pack="${esc(bid)}">Upload pack</button>${p.exports720?.[bid] ? `<a class="btn sm line" href="${fileUrl(p.exports720[bid])}?download=1">Download 720p</a>` : `<button class="btn sm ghost" data-720="${esc(bid)}">Make 720p copy</button>`}` : ""}</div>` : ""}
      </div>`;
    }).join("")}</div>`;
  $("#final").onclick = async () => { try { const j = await post(`/api/projects/${id}/render`, { quality: "final" }); toast(`${j.count} final video${j.count === 1 ? "" : "s"} queued`); loadConfig(); project(id); } catch (e) { toast(e.message); } };
  const click = (sel, fn) => { const b = $(sel); if (b) b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { toast(e.message); } if (location.hash === `#/project/${id}`) project(id); }; };
  click("#approve", async () => { await post(`/api/projects/${id}/approve`); toast("Approved. You can render the final now."); });
  click("#previews", async () => { await post(`/api/projects/${id}/render`, { quality: "preview" }); toast("Previews are rendering…"); });
  view.querySelectorAll("[data-720]").forEach((b) => (b.onclick = async () => {
    b.disabled = true; b.textContent = "Making 720p…";
    try { const r = await post(`/api/exports/${b.dataset["720"]}/720p`); b.outerHTML = `<a class="btn sm line" href="${fileUrl(r.file)}?download=1">Download 720p</a>`; }
    catch (e) { toast(e.message); b.disabled = false; b.textContent = "Make 720p copy"; }
  }));
  $("#remix").onclick = () => remixDialog(id);
  const pub = $("#publish");
  if (pub) pub.onclick = async () => { await post(`/api/projects/${id}/publish`, {}); toast(`We'll remind you to refresh it in ${CONFIG.settings.refreshDays} days`); project(id); };
  view.querySelectorAll("[data-pack]").forEach((b) => (b.onclick = async () => {
    try {
      const pk = await post(`/api/packs/${b.dataset.pack}`);
      const links = Object.entries(pk.files).map(([k, f]) => `<a class="btn sm line" href="${fileUrl(f)}?download=1">${esc(k)}</a>`).join(" ");
      b.outerHTML = `<div class="row wrap" style="gap:6px">${links}</div>`;
    } catch (e) { toast(e.message); }
  }));
  if (active) pollTimer = setTimeout(() => location.hash === `#/project/${id}` && (loadConfig(), project(id)), 2500);
}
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
  view.innerHTML = `<div class="row between"><div><h1>Library</h1><p class="sub">${ps.length} project${ps.length === 1 ? "" : "s"}</p></div><a class="btn" href="#/create">New video</a></div>${projectGrid([...ps].reverse())}`;
  wireProjectGrid();
}
async function kits() {
  const ks = await api("/api/brand-kits");
  view.innerHTML = `<h1>Brand kits</h1><p class="sub">Your colours, CTA and disclosure, applied to every video.</p>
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
    ${ins.byAspect.length ? `<div class="card" style="margin-top:18px"><h2>By format</h2><table><tr><th>Format</th><th>Ads</th><th>Impressions</th><th>CTR</th></tr>${ins.byAspect.map((r) => `<tr><td>${esc(r.aspect)}</td><td>${r.ads}</td><td>${r.impressions.toLocaleString()}</td><td>${pct(r.ctr)}</td></tr>`).join("")}</table></div>` : ""}
    ${ins.byAngle.length ? `<div class="card" style="margin-top:18px"><h2>By hook angle</h2><table><tr><th>Angle</th><th>Ads</th><th>CTR</th></tr>${ins.byAngle.map((r) => `<tr><td>${esc(r.angle)}</td><td>${r.ads}</td><td>${pct(r.ctr)}</td></tr>`).join("")}</table></div>` : ""}
    <div class="card" style="margin-top:18px"><h2>All ads <span class="muted small">(${ins.matched} matched to projects; winners need ≥ ${ins.minImpressions} impressions)</span></h2><table><tr><th>Ad</th><th>Impressions</th><th>Clicks</th><th>CTR</th><th>Conv.</th><th>CPA</th></tr>${ins.rows.map((r) => `<tr><td>${esc(r.ad)}</td><td>${r.impressions.toLocaleString()}</td><td>${r.clicks.toLocaleString()}</td><td>${pct(r.ctr)}</td><td>${r.conversions}</td><td>${r.cpa != null ? r.cpa.toFixed(2) : "—"}</td></tr>`).join("")}</table></div>` : `<div class="card empty" style="margin-top:18px">No results yet.</div>`}`;
  $("#imp").onclick = async () => { const f = $("#csv").files[0]; if (!f) return toast("Choose a CSV file"); try { await api("/api/performance", { method: "POST", body: await f.text(), headers: { "content-type": "text/csv" } }); toast("Results imported"); results(); } catch (e) { toast(e.message); } };
  view.querySelectorAll("[data-remix]").forEach((b) => (b.onclick = () => remixDialog(b.dataset.remix)));
}
async function plan() {
  await loadConfig();
  const cur = CONFIG.plan.plan;
  const fmt = (v) => (v == null ? "Unlimited" : v);
  view.innerHTML = `<h1>Plan &amp; settings</h1><p class="sub">You're on <b>${esc(CONFIG.plan.name)}</b>: ${CONFIG.usage.finalRenders} final videos this month. Previews are always unlimited.</p>
    <div class="grid g4">${Object.entries(CONFIG.plans).map(([k, p]) => `<div class="card plan ${k === cur ? "cur" : ""}"><h3>${esc(p.name)}</h3>${k === cur ? `<span class="pill">current</span>` : ""}
      <ul style="margin:10px 0 0 18px;font-size:13.5px;line-height:1.9"><li>${fmt(p.rendersPerMonth)} final videos / month</li><li>${p.watermark ? "Small watermark" : "No watermark"}</li><li>${fmt(p.brandKits)} brand kit${p.brandKits === 1 ? "" : "s"}</li><li>Up to ${p.variantsPerRender} hook variants at once</li><li>${p.seats} seat${p.seats === 1 ? "" : "s"}</li></ul></div>`).join("")}</div>
    <p class="muted small" style="margin-top:10px">Plans are set by your administrator or licence (studio-data/license.json).</p>
    <div class="card" style="margin-top:18px"><h2>Settings</h2><div class="grid g3">
      <div><label>Weekly video goal</label><input type="number" id="s-goal" min="1" max="50" value="${CONFIG.settings.weeklyGoal}"></div>
      <div><label>Refresh published ads after (days)</label><input type="number" id="s-refresh" min="3" max="90" value="${CONFIG.settings.refreshDays}"></div>
      <div><label>Product name (white label)</label><input id="s-name" value="${esc(CONFIG.settings.productName)}"></div></div>
      <label class="row" style="gap:8px;margin-top:14px;font-weight:600"><input type="checkbox" id="s-auto" style="width:auto" ${CONFIG.settings.autoRefresh !== false ? "checked" : ""}> Prepare fresh variants automatically when a published video is due for a refresh</label>
      <label class="row" style="gap:8px;margin-top:10px;font-weight:600"><input type="checkbox" id="s-approval" style="width:auto" ${CONFIG.settings.requireApproval ? "checked" : ""} ${CONFIG.me.scopes.includes("approve") ? "" : "disabled"}> Require approval before final videos are rendered</label>
      ${CONFIG.me.scopes.includes("approve") ? "" : `<p class="muted small">Only someone with approval rights can change this.</p>`}
      <button class="btn" id="s-save" style="margin-top:14px">Save settings</button></div>`;
  $("#s-save").onclick = async () => { await api("/api/settings", { method: "PUT", body: JSON.stringify({ weeklyGoal: Number($("#s-goal").value), refreshDays: Number($("#s-refresh").value), productName: $("#s-name").value.trim() || "Studio", autoRefresh: $("#s-auto").checked, ...(CONFIG.me.scopes.includes("approve") ? { requireApproval: $("#s-approval").checked } : {}) }) }); await loadConfig(); toast("Saved"); };
}

// ───────────────── router ─────────────────
async function route() {
  const [, page = "home", arg] = location.hash.split("/");
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === page));
  try {
    if (!CONFIG) await loadConfig();
    await ({ home, create, library, kits, results, plan, project: () => project(arg) }[page] || home)();
  } catch (e) { view.innerHTML = `<div class="card empty">Something went wrong: ${esc(e.message)}</div>`; }
}
window.addEventListener("hashchange", route);
route();
