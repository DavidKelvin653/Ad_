// Films in the app: from an idea to several concepts, and a timeline editor that plays the film live, before any rendering.
import * as T from "/timeline.mjs";
const LABEL = { yaw: "Turn", pitch: "Height of view", dist: "Distance", light: "Light" };
const RANGE = { yaw: [-3.1, 3.1, 0.05, 0], pitch: [-0.4, 1.4, 0.05, 0.1], dist: [0.35, 2.5, 0.05, 1], light: [0, 1.6, 0.05, 1] };
const DEMO_SIM = { orbits: { kind: "orbits", bodies: [{ name: "Venus", a: 0.723, e: 0.007 }, { name: "Earth", a: 1, e: 0.017 }, { name: "Mars", a: 1.524, e: 0.093 }] }, waves: { kind: "waves" }, projectile: { kind: "projectile", speed: 20, angle: 45 }, pendulum: { kind: "pendulum", length: 1, angle: 40 }, molecule: { kind: "molecule", molecule: "water" }, dna: { kind: "dna", sequence: "ATGCGTACCTGAAGTCC" } };
const SIM_FIELDS = { orbits: [["yearsPerSecond", "Years per second", 0.05, 5, 0.05, 0.4]], waves: [["wavelength", "Wavelength", 0.4, 3, 0.1, 1], ["separation", "Distance between sources", 0, 6, 0.1, 3], ["speed", "Speed", 0.2, 3, 0.1, 1]], projectile: [["speed", "Speed (m/s)", 1, 100, 1, 20], ["angle", "Angle (°)", 5, 89, 1, 45], ["g", "Gravity (m/s²)", 0.1, 30, 0.01, 9.81], ["rate", "Playback speed", 0.1, 5, 0.1, 1]], pendulum: [["length", "Length (m)", 0.1, 10, 0.1, 1], ["angle", "Angle (°)", 2, 170, 1, 40], ["g", "Gravity (m/s²)", 0.1, 30, 0.01, 9.81]], molecule: [], dna: [] };
let options = null, leave = null;
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
const option = (v, l, now) => `<option value="${v}" ${String(now ?? "") === String(v) ? "selected" : ""}>${l}</option>`;

export function makeFilms({ $, esc, api, post, toast, view }) {
  const send = async (file) => { const r = await fetch(`/api/uploads?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
  const load = async () => (options ??= await api("/api/film/options"));
  const addAsset = (assets, up) => { const base = up.kind === "model" ? "model" : up.kind; let role = base; for (let n = 2; up.kind !== "model" && assets.some((a) => a.role === role); n++) role = `${base}${n}`; return { role, path: up.path, name: up.name, kind: up.kind, parts: up.parts }; };
  const lines = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean);

  // ───────────── a new film ─────────────
  const idea = { assets: [], found: null };
  async function start() {
    const [, kits] = await Promise.all([load(), api("/api/brand-kits")]);
    view.innerHTML = `<h1>New film</h1><p class="sub">Say what it is about. You get several different films to choose from, then change anything on a timeline.</p>
      <form id="idea" class="grid g2"><div class="card">
        <label for="i-name">What is it about?</label><input id="i-name" required maxlength="60" placeholder="Nordlys flask">
        <label for="i-pain">The problem it solves</label><input id="i-pain" maxlength="60" placeholder="cold coffee by noon">
        <label for="i-outcome">What people get</label><input id="i-outcome" maxlength="60" placeholder="warm drinks all day">
        <label for="i-points">Strong points, one per line</label><textarea id="i-points" placeholder="Amber seal&#10;Steel inner wall"></textarea>
        <label for="i-facts">Figures, one per line: number, unit, what it is</label><textarea id="i-facts" placeholder="500 ml Volume"></textarea></div>
        <div class="card"><label for="i-files">3D model, pictures, clips</label><input id="i-files" type="file" multiple accept=".glb,image/png,image/jpeg,image/webp,video/*">
        <div id="i-list" class="small" style="margin-top:8px"></div>
        <label for="i-sim">Show some science</label><select id="i-sim">${option("", "No", "")}${Object.entries(options.sims).map(([k, s]) => option(k, esc(s.label))).join("")}</select>
        <div class="grid g2" style="gap:12px"><div><label for="i-sec">Length</label><select id="i-sec">${[10, 15, 20, 30, 45, 60, 90].map((s) => option(s, `${s} s`, 20)).join("")}</select></div>
        <div><label for="i-aspect">Format</label><select id="i-aspect">${options.aspects.map((a) => option(a, a, "16:9")).join("")}</select></div></div>
        <label for="i-kit">Brand kit</label><select id="i-kit">${option("", "None", "")}${kits.map((k, i) => option(esc(k.id), esc(k.name), i ? "" : k.id)).join("")}</select>
        <label for="i-cta">Button on the last card</label><input id="i-cta" maxlength="40" placeholder="Learn more">
        <button class="btn" style="margin-top:18px" id="i-go">Show me films</button></div></form><div id="concepts" style="margin-top:22px"></div>`;
    const list = () => { $("#i-list").innerHTML = idea.assets.map((a, i) => `<div class="row between"><span>${esc(a.name)}${a.parts?.length ? ` · ${a.parts.length} parts` : ""}</span><button type="button" class="btn sm line" data-drop="${i}">Remove</button></div>`).join(""); view.querySelectorAll("[data-drop]").forEach((b) => (b.onclick = () => { idea.assets.splice(Number(b.dataset.drop), 1); list(); })); };
    list();
    $("#i-files").onchange = async (e) => { for (const f of e.target.files) try { $("#i-list").textContent = `Reading ${f.name}…`; const a = addAsset(idea.assets, await send(f)); idea.assets = [...idea.assets.filter((x) => x.role !== a.role), a]; } catch (x) { toast(x.message); } e.target.value = ""; list(); };
    $("#idea").onsubmit = async (e) => {
      e.preventDefault(); const v = (id) => $(id).value.trim(), model = idea.assets.find((a) => a.kind === "model"), kit = kits.find((k) => k.id === v("#i-kit")), sim = v("#i-sim");
      const facts = lines(v("#i-facts")).map((l) => { const m = /^(\D{0,2}?)([\d.,]+)\s*(%|\S+)?\s+(.+)$/.exec(l); return m && { value: Number(m[2].replaceAll(",", "")), prefix: m[1].trim() || undefined, unit: m[3] ? (m[3] === "%" ? "%" : ` ${m[3]}`) : undefined, label: m[4] }; }).filter(Boolean);
      const request = { name: v("#i-name"), pain: v("#i-pain") || undefined, outcome: v("#i-outcome") || undefined, points: lines(v("#i-points")), facts, seconds: Number(v("#i-sec")), colors: kit?.colors?.length >= 3 ? kit.colors : undefined, model: !!model, modelParts: model?.parts, images: idea.assets.filter((a) => a.kind === "image").map((a) => a.role), clips: idea.assets.filter((a) => a.kind === "video").map((a) => a.role), ...(sim ? { science: { sim: DEMO_SIM[sim], lines: [options.sims[sim].label] } } : {}) };
      const go = $("#i-go"); go.disabled = true;
      try { idea.found = (await post("/api/film/concepts", request)).concepts; } catch (x) { toast(x.message); return; } finally { go.disabled = false; }
      $("#concepts").innerHTML = `<h2>${idea.found.length} films for you</h2><div class="grid g2">${idea.found.map((c, i) => `<div class="card"><div class="row between"><h3>${esc(c.title)}</h3><span class="pill">${c.score} / 100</span></div><p>${esc(c.idea)}</p><p class="muted small">${c.film.scenes.length} scenes · ${c.seconds} s · opens with “${esc((c.film.scenes[0].lines || [""]).join(" "))}”</p>
        <details class="small"><summary>Why this score</summary>${c.checks.map((k) => `<div>${k.value >= 0.9 ? "✓" : "•"} ${esc(k.name)}: ${esc(k.note)}</div>`).join("")}</details>
        ${c.claims.length ? `<label class="tick"><input type="checkbox" data-sure="${i}"> <span>These statements are true and I can prove them: ${c.claims.map(esc).join("; ")}</span></label>` : ""}<button class="btn sm" data-pick="${i}" ${c.claims.length ? "disabled" : ""}>Open on the timeline</button></div>`).join("")}</div><p class="muted small" style="margin-top:10px">Chosen by rules, on this computer. The words are yours; nothing is invented.</p>`;
      $("#concepts").scrollIntoView({ behavior: "smooth" });
      view.querySelectorAll("[data-sure]").forEach((b) => (b.onchange = () => { $(`[data-pick="${b.dataset.sure}"]`).disabled = !b.checked; }));
      view.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = async () => { b.disabled = true; const c = idea.found[b.dataset.pick]; try { const p = await post("/api/projects", { name: request.name, film: { ...c.film, claims: c.claims, assets: idea.assets.map(({ role, path }) => ({ role, path })) }, aspects: [v("#i-aspect")], brandKitId: v("#i-kit") || null, cta: v("#i-cta") || undefined }); location.hash = `#/film/${p.id}`; } catch (x) { toast(x.message); b.disabled = false; } }));
    };
  }

  // ───────────── the timeline ─────────────
  async function editor(id) {
    const [, p] = await Promise.all([load(), api(`/api/projects/${id}`)]); if (!p.film) return void (location.hash = `#/edit/${id}`);
    const H = new T.History(p.film), claims = new Set(p.film.claims); let sel = H.film.scenes[0].id, t = 0, playing = false, player = null, box = null, wait = null, asked = 0, stale = false, aspect = p.options.aspects[0], alive = true;
    const film = () => H.film, scene = () => film().scenes.find((s) => s.id === sel) || film().scenes[0], models = p.film.assets.some((a) => a.role === "model");
    view.innerHTML = `<div class="row between wrap"><div><h1>${esc(p.name)}</h1><p class="sub" id="f-state"></p></div><div class="row wrap"><button class="btn line" id="f-undo">Undo</button><button class="btn line" id="f-redo">Redo</button><a class="btn line" href="#/project/${esc(id)}">Close</a><button class="btn" id="f-save">Save version</button></div></div>
      <div class="studio"><div><div class="stage" id="f-stage"><p class="muted">Preparing the picture…</p></div>
        <div class="row" style="margin-top:10px"><button class="btn" id="f-play" aria-label="Play">▶</button><input type="range" id="f-seek" min="0" step="0.0333" aria-label="Position"><span class="small" id="f-time" style="white-space:nowrap"></span>${p.options.aspects.length > 1 ? `<select id="f-aspect" aria-label="Format" style="width:auto">${p.options.aspects.map((a) => option(a, a, aspect)).join("")}</select>` : ""}</div>
        <div class="tl-wrap"><div class="tl-track" id="f-track" role="listbox" aria-label="Scenes" tabindex="0"></div></div>
        <div class="row wrap" style="margin-top:10px"><button class="btn sm ghost" id="f-split">Split here</button><button class="btn sm ghost" id="f-copy">Duplicate</button><button class="btn sm ghost" id="f-left" aria-label="Move earlier">←</button><button class="btn sm ghost" id="f-right" aria-label="Move later">→</button><button class="btn sm ghost" id="f-del">Delete</button><select id="f-add" aria-label="Add a scene" style="width:auto">${option("", "+ Add scene", "")}${Object.entries(options.types).filter(([k]) => k !== "product" || models).map(([k, x]) => option(k, esc(x.label))).join("")}</select></div>
        <p class="muted small" style="margin-top:8px">Space plays, S splits, Delete removes, Ctrl+Z undoes. Drag a scene to move it, drag its right edge to change its length. The live picture uses light effects and plays voice lines you have made; music, captions and full effects come with rendering.</p></div>
        <div class="card" id="f-panel"></div></div><div id="f-claims"></div>`;

    const show = () => { const n = T.length(film()); $("#f-seek").max = n; $("#f-seek").value = t; $("#f-time").textContent = `${clock(t)} / ${clock(n)}`; $("#f-head").style.left = `${(100 * t) / n}%`; };
    const seek = (to) => { t = Math.min(T.length(film()) - 0.001, Math.max(0, to)); if (player && !stale) player.seek(t); show(); };
    function track() {
      const n = T.length(film()), at = T.starts(film());
      $("#f-track").innerHTML = film().scenes.map((s, i) => `<div class="tl-scene t-${esc(s.type)} ${s.id === sel ? "on" : ""}" role="option" aria-selected="${s.id === sel}" data-scene="${esc(s.id)}" style="width:${(100 * s.dur) / n}%"><b>${esc(s.items?.map((x) => x.title || x.label).join(", ") || s.lines?.join(" ") || options.types[s.type].label)}</b><span>${s.dur.toFixed(1)} s</span>${(s.keys || []).map((k) => `<em style="left:${(100 * k.t) / s.dur}%"></em>`).join("")}<i data-edge></i></div>`).join("") + `<div class="tl-head" id="f-head"></div>`;
      $("#f-track").querySelectorAll("[data-scene]").forEach((el, i) => (el.onpointerdown = (e) => drag(e, el, i, at[i])));
      $("#f-undo").disabled = !H.past.length; $("#f-redo").disabled = !H.next.length; $("#f-save").disabled = !H.dirty && claims.size === p.film.claims.length; $("#f-state").textContent = `${film().scenes.length} scenes · ${n.toFixed(1)} s${H.dirty ? " · not saved yet" : ""}`; show();
    }
    function drag(e, el, i, from) {
      e.preventDefault(); $("#f-track").focus({ preventScroll: true }); const id = el.dataset.scene, edge = e.target.hasAttribute("data-edge"), x0 = e.clientX, wide = $("#f-track").clientWidth, n = T.length(film()), d0 = film().scenes[i].dur; let moved = false, to = i;
      const go = (ev) => { const dx = ev.clientX - x0; if (Math.abs(dx) > 4) moved = true; if (!moved) return; if (edge) { change(T.trim(film(), id, d0 + (dx / wide) * n), `trim${id}${x0}`, false); } else { el.style.transform = `translateX(${dx}px)`; el.style.zIndex = 5; const mid = from.start + d0 / 2 + (dx / wide) * n, list = T.starts(film()); to = list.filter((s) => s.id !== id && s.start + s.dur / 2 < mid).length; } };
      const up = () => { removeEventListener("pointermove", go); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); if (!alive) return; const was = sel; sel = id; if (moved && !edge && to !== i) change(T.move(film(), id, to)); else { track(); if (was !== id || moved) panel(); if (!moved) seek(from.start + ((x0 - $("#f-track").getBoundingClientRect().left) / wide * n - from.start)); else refresh(); } };
      addEventListener("pointermove", go); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    }
    /** Every change goes through here: history, timeline, panel, picture. */
    function change(next, group = null, redraw = true) { H.push(next, group); if (!film().scenes.some((s) => s.id === sel)) sel = T.sceneAt(film(), t).id; track(); if (redraw && !group) panel(); refresh(); }
    const attempt = (fn) => { try { change(fn()); } catch (e) { toast(e.message); } };
    // the picture is rebuilt a moment after the last change; the old one stays until the new one is ready
    function refresh() { stale = true; clearTimeout(wait); wait = setTimeout(build, 350); }
    async function build() {
      const mine = ++asked; let r;
      try { r = await post("/api/film/live", { film: { ...film(), assets: H.film.assets || p.film.assets, voice: undefined, claims: [...claims] }, aspect, brandKitId: p.brandKitId, name: p.name, cta: p.options.cta }); } catch (e) { if (mine === asked && alive) $("#f-claims").innerHTML = `<div class="notice">${esc(e.message)}</div>`; return; }
      if (mine !== asked || !alive) return;
      $("#f-claims").innerHTML = r.unconfirmed.length ? `<div class="notice"><b>Before you save:</b>${r.unconfirmed.map((c) => `<label class="tick"><input type="checkbox" data-claim="${esc(c)}"> <span>“${esc(c)}” is true and I can prove it</span></label>`).join("")}</div>` : "";
      view.querySelectorAll("[data-claim]").forEach((b) => (b.onchange = () => { b.checked ? claims.add(b.dataset.claim) : claims.delete(b.dataset.claim); track(); }));
      const f = document.createElement("iframe"), stage = $("#f-stage"); f.title = "Live picture"; f.tabIndex = -1; f.width = r.width; f.height = r.height; f.style.visibility = "hidden"; f.src = r.url; stage.append(f); box = [r.width, r.height]; size();
      await new Promise((ok) => (f.onload = ok)); try { await f.contentWindow.film.ready; } catch (e) { if (mine === asked) toast(`The picture could not be drawn: ${e.message}`); }
      if (mine !== asked || !alive) return f.remove();
      [...stage.children].forEach((c) => c !== f && c.remove()); f.style.visibility = ""; player = f.contentWindow.film; stale = false; seek(t);
    }
    const size = () => { if (!box) return; const stage = $("#f-stage"), k = Math.min(stage.clientWidth / box[0], (innerHeight * 0.56) / box[1]); stage.style.height = `${box[1] * k}px`; stage.querySelectorAll("iframe").forEach((f) => { f.style.transform = `scale(${k}) translateX(-50%)`; }); };
    function play(on = !playing) {
      playing = on; hush(); $("#f-play").textContent = on ? "❚❚" : "▶"; $("#f-play").setAttribute("aria-label", on ? "Pause" : "Play"); if (!on) return; if (t > T.length(film()) - 0.1) t = 0; let before = performance.now();
      const step = (now) => { if (!playing || !alive) return; const next = t + (now - before) / 1000; before = now; if (next >= T.length(film())) { seek(T.length(film())); return play(false); } seek(next); follow(); requestAnimationFrame(step); }; requestAnimationFrame(step);
    }

    // ── voice: each line is made once, then kept; playing the film plays the lines that exist ──
    const lines = new Map(), lineOf = (s) => lines.get(`${film().voice}|${s.say}`), sound = new Audio(); let said = null;
    const makeLine = async (s) => { const k = `${film().voice}|${s.say}`; if (!lines.has(k)) lines.set(k, await post("/api/film/voice", { text: s.say, voice: film().voice })); return lines.get(k); };
    function follow() { if (!playing || !film().voice) return void sound.pause(); const s = T.sceneAt(film(), t), x = film().scenes.find((y) => y.id === s.id), l = x.say && lineOf(x), at = t - s.start - T.LEAD; if (!l || at < 0 || said === s.id) return; said = s.id; if (at > l.seconds) return; sound.src = l.url; sound.currentTime = 0; sound.onloadedmetadata = () => { if (at > 0.15) sound.currentTime = at; }; sound.play().catch(() => {}); }
    const hush = () => { said = null; sound.pause(); };
    async function voiceAll(b) { const f0 = film(), todo = f0.scenes.filter((s) => s.say), secs = {}; b.disabled = true; try { for (const [i, s] of todo.entries()) { b.textContent = `Making line ${i + 1} of ${todo.length}…`; secs[s.id] = (await makeLine(s)).seconds; if (!alive) return; } change(T.fitVoice(film(), secs)); toast("Every scene is now long enough for its voice"); } catch (e) { toast(e.message); } finally { if (alive) panel(); } }

    // ── what can be changed about the chosen scene ──
    function panel() {
      const s = scene(), at = T.starts(film()).find((x) => x.id === s.id), field = (k, l, v = "", more = "") => `<label for="p-${k}">${l}</label><input id="p-${k}" data-set="${k}" value="${esc(v)}" ${more}>`, pick = (k, l, list, now) => `<label for="p-${k}">${l}</label><select id="p-${k}" data-set="${k}">${Object.entries(list).map(([v, n]) => option(v, esc(n.label || n), now)).join("")}</select>`, files = (kind) => Object.fromEntries(p.film.assets.filter((a) => (/\.(png|jpe?g|webp)$/i.test(a.path) ? "image" : /\.glb$/i.test(a.path) ? "model" : "video") === kind).map((a) => [a.role, a.path.split("/").at(-1).replace(/^[a-z0-9]+-/, "")]));
      const items = (s.items || []).map((x) => (s.type === "chart" ? `${x.prefix || ""}${x.value}${x.unit || ""} ${x.label}` : [x.title, x.text].filter(Boolean).join(" | "))).join("\n");
      $("#f-panel").innerHTML = `<div class="row between"><h2 style="margin:0">${esc(options.types[s.type].label)}</h2><span class="muted small">${clock(at.start)}–${clock(at.start + at.dur)}</span></div>
        <label for="p-lines">Words, one line each</label><textarea id="p-lines" data-set="lines" rows="3" style="min-height:70px">${esc((s.lines || []).join("\n"))}</textarea>${field("accent", "Coloured words", (s.accent || []).join(" "))}${field("kicker", "Small line above", s.kicker, 'maxlength="40"')}${s.type !== "cta" ? field("text", "Sentence below", s.text, 'maxlength="180"') : ""}
        <label for="p-say">The voice says</label><textarea id="p-say" data-set="say" rows="2" maxlength="300" style="min-height:60px" placeholder="Nothing">${esc(s.say || "")}</textarea>${s.say ? `<div class="row" style="margin-top:6px"><button class="btn sm ghost" id="p-listen">Listen</button><span class="muted small" id="p-secs">${lineOf(s) ? `${lineOf(s).seconds.toFixed(1)} s to say` : `about ${T.speechTime(s.say).toFixed(0)} s to say`}</span></div>` : ""}
        ${s.type === "product" ? pick("shot", "Camera move", Object.fromEntries(Object.entries(options.shots).filter(([k]) => k !== "explode" || s.parts)), s.shot || "orbit") : ""}
        ${["points", "chart"].includes(s.type) ? `<label for="p-items">${s.type === "chart" ? "Figures, one per line: number, unit, what it is" : "Points, one per line: title | explanation"}</label><textarea id="p-items" data-set="items">${esc(items)}</textarea>` : ""}
        ${s.type === "science" ? pick("sim", "What to show", options.sims, s.sim.kind) + SIM_FIELDS[s.sim.kind].map(([k, l, a, b, st, d]) => `<label for="p-sim-${k}">${l}</label><input id="p-sim-${k}" type="number" min="${a}" max="${b}" step="${st}" data-sim="${k}" value="${s.sim[k] ?? d}">`).join("") + (s.sim.kind === "molecule" ? `<label for="p-mol">Molecule</label><select id="p-mol" data-sim="molecule">${options.sims.molecule.params.molecule.split(" | ").map((m) => option(m, m.replace("-", " "), s.sim.molecule)).join("")}</select>` : s.sim.kind === "dna" ? `<label for="p-seq">Letters A, C, G, T</label><input id="p-seq" data-sim="sequence" maxlength="30" value="${esc(s.sim.sequence)}">` : "") : ""}
        ${s.type === "plot" ? `<label for="p-fn">Function of x</label><input id="p-fn" data-plot="0" value="${esc(s.plot.fns[0].expr)}">` : ""}
        ${s.type === "image" || s.type === "clip" ? pick("asset", "File", files(s.type === "image" ? "image" : "video"), s.asset) : ""}${s.type === "clip" ? field("from", "Start at second", s.from || 0, 'type="number" min="0" step="0.1"') : ""}
        ${["title", "cta", "points", "chart", "plot"].includes(s.type) ? pick("world", "Background", options.worlds, s.world || "aurora") + `<button class="btn sm line" id="p-seed" style="margin-top:8px">Another variation</button>` : ""}
        <div class="grid g2" style="gap:12px"><div>${field("dur", "Seconds", s.dur, 'type="number" min="1" max="30" step="0.1"')}</div><div>${pick("in", "Comes in with", options.transitions, s.in || "cut")}</div></div>${!["cta", "points", "chart", "plot"].includes(s.type) && s.shot !== "explode" ? pick("align", "Words at", { left: "Left", right: "Right", center: "Centre", lower: "Bottom" }, s.align || (s.type === "title" ? "center" : "left")) : ""}
        ${s.type === "product" ? `<h3 style="margin-top:18px">Your own camera move</h3><p class="muted small">Go to a moment, set the view, and add a key. The camera glides between keys.</p>${Object.entries(RANGE).map(([k, [a, b, st, d]]) => `<label for="k-${k}">${LABEL[k]}</label><input type="range" id="k-${k}" data-key="${k}" min="${a}" max="${b}" step="${st}" value="${d}">`).join("")}<button class="btn sm" id="k-add" style="margin-top:10px">Add key here</button><div class="chips" style="margin-top:10px">${(s.keys || []).map((k) => `<button class="chip" data-unkey="${k.t}" aria-label="Remove key at ${k.t.toFixed(1)} seconds">${k.t.toFixed(1)} s ✕</button>`).join("")}</div>` : ""}
        <h3 style="margin-top:20px">Sound of the whole film</h3><label for="p-voice">Voice</label><select id="p-voice">${option("", "No voice", film().voice)}${Object.entries(options.voices).map(([v, l]) => option(v, esc(l), film().voice)).join("")}</select>
        ${film().voice ? `<div class="row wrap" style="margin-top:8px">${film().scenes.some((x) => !x.say) ? `<button class="btn sm ghost" id="v-draft">Write it from the words on screen</button>` : ""}${film().scenes.some((x) => x.say) ? `<button class="btn sm ghost" id="v-fit">Make the voice and fit the scenes</button>` : ""}</div><label class="tick"><input type="checkbox" id="v-caps" ${film().captions === false ? "" : "checked"}> <span>Show captions</span></label>` : ""}
        <label for="p-mood">Music</label><select id="p-mood">${Object.entries(options.moods).map(([v, l]) => option(v, esc(l), film().mood || "confident")).join("")}</select>
        <details style="margin-top:16px"><summary class="small">Look of the whole film</summary><label for="p-look">Look</label><select id="p-look">${options.looks.map((l) => option(l, l, film().look || "cinematic")).join("")}</select><label class="tick"><input type="checkbox" id="p-blur" ${film().motionBlur ? "checked" : ""}> <span>Motion blur (rendering takes up to four times as long)</span></label></details>`;
      const id = s.id, set = (patch, group) => { try { change(T.update(film(), id, patch), group); } catch (e) { toast(e.message); } };
      const read = { lines, accent: (v) => v.split(/\s+/).filter(Boolean), dur: (v) => Number(v) || s.dur, from: Number, sim: (v) => DEMO_SIM[v], items: (v) => lines(v).map((l) => { if (s.type === "points") { const [title, ...text] = l.split("|").map((x) => x.trim()), old = s.items?.find((x) => x.title === title); return { ...(old?.icon ? { icon: old.icon } : {}), title, ...(text.length ? { text: text.join(" ") } : {}) }; } const m = /^(\D{0,2}?)([\d.]+)(\s*\S+)?\s+(.+)$/.exec(l); return m && { value: Number(m[2]), label: m[4], ...(m[1] ? { prefix: m[1] } : {}), ...(m[3] ? { unit: m[3] } : {}) }; }).filter(Boolean) };
      $("#f-panel").querySelectorAll("[data-set]").forEach((el) => { const k = el.dataset.set, live = el.matches("textarea,input:not([type=number])"), save = () => { const v = (read[k] || ((x) => x))(el.value.trim() || ""); set({ [k]: Array.isArray(v) && !v.length ? null : v }, live ? `${k}${id}` : null); }; el[live ? "oninput" : "onchange"] = save; });
      $("#f-panel").querySelectorAll("[data-sim]").forEach((el) => (el.onchange = () => set({ sim: { ...scene().sim, [el.dataset.sim]: el.type === "number" ? Number(el.value) : el.value.trim().toUpperCase() === el.value.trim() || el.id === "p-seq" ? el.value.trim().toUpperCase() : el.value } }, `sim${el.dataset.sim}`)));
      const fn = $("[data-plot]"); if (fn) fn.oninput = () => set({ plot: { ...scene().plot, fns: [{ ...scene().plot.fns[0], expr: fn.value, label: undefined }, ...scene().plot.fns.slice(1)] } }, `plot${id}`);
      if ($("#p-seed")) $("#p-seed").onclick = () => set({ seed: (scene().seed * 7 + 13) % 9973 });
      if ($("#k-add")) { $("#k-add").onclick = () => { const x = T.starts(film()).find((y) => y.id === id), k = (scene().skip || 0) + Math.min(x.dur, Math.max(0, t - x.start)); attempt(() => T.setKey(film(), id, { t: k, ...Object.fromEntries([...$("#f-panel").querySelectorAll("[data-key]")].map((r) => [r.dataset.key, Number(r.value)])) })); }; $("#f-panel").querySelectorAll("[data-unkey]").forEach((b) => (b.onclick = () => attempt(() => T.removeKey(film(), id, Number(b.dataset.unkey))))); }
      $("#p-voice").onchange = (e) => change(T.setFilm(film(), { voice: e.target.value || undefined })); $("#p-mood").onchange = (e) => change(T.setFilm(film(), { mood: e.target.value }));
      if ($("#v-draft")) $("#v-draft").onclick = () => change(T.draftVoice(film())); if ($("#v-fit")) $("#v-fit").onclick = (e) => voiceAll(e.target); if ($("#v-caps")) $("#v-caps").onchange = (e) => change(T.setFilm(film(), { captions: e.target.checked ? undefined : false }));
      if ($("#p-listen")) $("#p-listen").onclick = async (e) => { const b = e.target; if (!film().voice) return toast("Choose a voice first, further down"); play(false); b.disabled = true; b.textContent = "Making the voice…"; try { const l = await makeLine(scene()); if (!alive) return; if ($("#p-secs")) $("#p-secs").textContent = `${l.seconds.toFixed(1)} s to say${l.seconds + T.LEAD > scene().dur ? ": longer than this scene" : ""}`; sound.src = l.url; sound.onloadedmetadata = null; await sound.play().catch(() => {}); } catch (x) { toast(x.message); } b.disabled = false; b.textContent = "Listen"; };
      $("#p-look").onchange = (e) => change(T.setFilm(film(), { look: e.target.value })); $("#p-blur").onchange = (e) => change(T.setFilm(film(), { motionBlur: e.target.checked }));
    }

    const step = (d) => { const i = film().scenes.findIndex((s) => s.id === sel); attempt(() => T.move(film(), sel, i + d)); };
    const cut = () => { sel = T.sceneAt(film(), t).id; attempt(() => T.split(film(), sel, t)); }, back = (fn) => { fn.call(H); if (!film().scenes.some((s) => s.id === sel)) sel = film().scenes[0].id; t = Math.min(t, T.length(film()) - 0.01); track(); panel(); refresh(); };
    $("#f-play").onclick = () => play(); $("#f-seek").oninput = (e) => { play(false); seek(Number(e.target.value)); const now = T.sceneAt(film(), t).id; if (now !== sel) { sel = now; track(); panel(); } };
    $("#f-split").onclick = cut; $("#f-copy").onclick = () => attempt(() => T.duplicate(film(), sel)); $("#f-del").onclick = () => attempt(() => T.remove(film(), sel)); $("#f-left").onclick = () => step(-1); $("#f-right").onclick = () => step(1); $("#f-undo").onclick = () => back(H.undo); $("#f-redo").onclick = () => back(H.redo);
    if ($("#f-aspect")) $("#f-aspect").onchange = (e) => { aspect = e.target.value; refresh(); };
    $("#f-add").onchange = (e) => {
      const type = e.target.value, role = (re) => p.film.assets.find((a) => re.test(a.path))?.role; e.target.value = ""; if (!type) return;
      const extra = { title: { lines: ["New words"] }, product: { shot: "orbit" }, science: { sim: DEMO_SIM.pendulum }, plot: { plot: { x: [0, 10], y: [-1.5, 1.5], fns: [{ expr: "sin(x)" }] } }, chart: { items: [{ value: 1, label: "Change this" }] }, points: { items: [{ title: "Change this" }] }, image: { asset: role(/\.(png|jpe?g|webp)$/i) }, clip: { asset: role(/\.(mp4|webm|mov|mkv|m4v)$/i) }, cta: {} }[type];
      if ("asset" in extra && !extra.asset) return toast(`This film has no ${type === "image" ? "picture" : "clip"}. Start a new film with one.`);
      attempt(() => { const next = T.insert(film(), { type, id: type, ...extra }, film().scenes.findIndex((s) => s.id === sel) + 1); sel = next.scenes[film().scenes.findIndex((s) => s.id === sel) + 1].id; return next; }); seek(T.starts(film()).find((s) => s.id === sel).start + 1);
    };
    $("#f-save").onclick = async (e) => { e.target.disabled = true; try { await api(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify({ film: { ...film(), assets: p.film.assets, claims: [...claims] } }) }); H.saved = film(); p.film = { ...p.film, claims: [...claims] }; toast("Saved as a new version"); location.hash = `#/project/${id}`; } catch (x) { toast(x.message); track(); } };
    const keys = (e) => { if (e.target.matches("input:not([type=range]),textarea,select")) return; const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase(); if (z === "z") { e.preventDefault(); back(e.shiftKey ? H.redo : H.undo); } else if (z === "y") { e.preventDefault(); back(H.redo); } else if (z) return; else if (e.key === " " && !e.target.matches("button,a,summary")) { e.preventDefault(); play(); } else if (e.key === "s") cut(); else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); attempt(() => T.remove(film(), sel)); } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { if (e.target.matches("input")) return; e.preventDefault(); seek(t + (e.key === "ArrowLeft" ? -1 : 1) / T.FPS); } };
    const warn = (e) => { if (H.dirty) e.preventDefault(); }; addEventListener("keydown", keys); addEventListener("resize", size); addEventListener("beforeunload", warn);
    leave = () => { alive = playing = false; sound.pause(); clearTimeout(wait); removeEventListener("keydown", keys); removeEventListener("resize", size); removeEventListener("beforeunload", warn); };
    track(); panel(); refresh();
  }
  return { open: (id) => (id ? editor(id) : start()), leave: () => { leave?.(); leave = null; } };
}
