// Retention engine for the commercial app: the reasons a customer opens the studio again next week.
//   • onboarding checklist      – first value fast (brand kit → first ad → upload pack → variants → results)
//   • weekly creative goal      – ads made this week vs goal, and a streak of weeks the goal was met
//   • creative refresh queue    – published ads older than the user's refresh cadence, one click to remix
//   • performance insights      – from the user's OWN imported numbers only (CTR/CVR/CPA, winners, angles)
//   • next best actions         – a short, ordered list built from the above
// Nothing here invents a statistic: every number shown comes from the user's activity or imported data.

const DAY = 86400000;
const startOfWeek = (d) => { const x = new Date(d); const day = (x.getUTCDay() + 6) % 7; x.setUTCHours(0, 0, 0, 0); return new Date(x - day * DAY); };

export function onboarding({ brandKits, projects, events, performance }) {
  const has = (t) => events.some((e) => e.type === t);
  return [
    { key: "brand", label: "Create your brand kit (colours, logo, CTA)", done: brandKits.length > 0 },
    { key: "upload", label: "Upload a screen recording or screenshots", done: has("upload") },
    { key: "first", label: "Make your first video", done: projects.some((p) => p.renders && Object.keys(p.renders).length) },
    { key: "pack", label: "Download an upload pack (video, thumbnail, captions, copy)", done: has("pack") },
    { key: "variants", label: "Make a variant set to test hooks", done: projects.some((p) => (p.options?.hooks?.length || 0) > 1 || p.film?.openings?.length) },
    { key: "results", label: "Import ad results to find your winners", done: performance.length > 0 },
  ];
}

export function weekly({ events, settings, now = new Date() }) {
  const goal = settings.weeklyGoal || 3;
  const made = (from, to) => events.filter((e) => e.type === "render" && e.quality === "final" && new Date(e.at) >= from && new Date(e.at) < to).reduce((a, e) => a + (e.count || 1), 0);
  const w0 = startOfWeek(now);
  const thisWeek = made(w0, new Date(w0.getTime() + 7 * DAY));
  let streak = 0;
  for (let i = 1; i < 104; i++) {
    const from = new Date(w0.getTime() - i * 7 * DAY);
    if (made(from, new Date(from.getTime() + 7 * DAY)) >= goal) streak++;
    else break;
  }
  if (thisWeek >= goal) streak++;
  return { goal, thisWeek, streakWeeks: streak, weekStarts: w0.toISOString().slice(0, 10) };
}

export function refreshQueue({ projects, settings, now = new Date() }) {
  const days = settings.refreshDays || 14;
  return projects
    .filter((p) => p.publishedAt && !p.archived)
    .map((p) => ({ id: p.id, name: p.name, publishedAt: p.publishedAt, ageDays: Math.floor((now - new Date(p.publishedAt)) / DAY) }))
    .filter((p) => p.ageDays >= days)
    .sort((a, b) => b.ageDays - a.ageDays);
}

/** Parse a CSV export (Meta/TikTok/Google style headers are recognised) into rows. */
export function parsePerformanceCsv(text) {
  const lines = String(text).replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (lines.length < 2) return [];
  const split = (l) => { const out = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
  const head = split(lines[0]).map((h) => h.toLowerCase());
  const col = (...names) => head.findIndex((h) => names.some((n) => h === n || h.includes(n)));
  const ci = { ad: col("ad name", "ad", "name", "creative", "video"), imp: col("impressions", "impr"), clk: col("link clicks", "clicks"), conv: col("conversions", "results", "purchases", "leads", "sign-ups", "signups"), spend: col("amount spent", "spend", "cost") };
  if (ci.ad < 0 || ci.imp < 0) throw new Error("CSV needs at least an ad/creative name column and an impressions column");
  const num = (v) => { const n = Number(String(v ?? "").replace(/[^0-9.\-]/g, "")); return Number.isFinite(n) ? n : 0; };
  return lines.slice(1).map(split).filter((r) => r[ci.ad]).map((r) => ({
    ad: r[ci.ad], impressions: num(r[ci.imp]), clicks: ci.clk >= 0 ? num(r[ci.clk]) : 0,
    conversions: ci.conv >= 0 ? num(r[ci.conv]) : 0, spend: ci.spend >= 0 ? num(r[ci.spend]) : 0,
  }));
}

/** Join imported rows to projects (ad name contains the project id or a pack file name) and compute insights. */
export function insights({ performance, projects, minImpressions = 500 }) {
  const rows = performance.map((r) => {
    const name = r.ad.toLowerCase();
    const proj = projects.find((p) => (p.briefIds || []).some((id) => name.includes(id)) || name.includes(p.id));
    const briefId = proj && (proj.briefIds || []).find((id) => name.includes(id));
    const meta = briefId && proj.briefMeta?.[briefId];
    return { ...r, projectId: proj?.id || null, briefId: briefId || null, angle: meta?.angle || null, aspect: meta?.aspect || null, hook: meta?.hook || null,
      ctr: r.impressions ? r.clicks / r.impressions : 0, cvr: r.clicks ? r.conversions / r.clicks : 0, cpa: r.conversions ? r.spend / r.conversions : null };
  });
  const eligible = rows.filter((r) => r.impressions >= minImpressions);
  const winners = [...eligible].sort((a, b) => b.ctr - a.ctr).slice(0, 3);
  const by = (key) => {
    const g = {};
    for (const r of eligible.filter((x) => x[key])) { g[r[key]] ??= { impressions: 0, clicks: 0, conversions: 0, ads: 0 }; g[r[key]].impressions += r.impressions; g[r[key]].clicks += r.clicks; g[r[key]].conversions += r.conversions; g[r[key]].ads++; }
    return Object.entries(g).map(([k, v]) => ({ [key]: k, ...v, ctr: v.impressions ? v.clicks / v.impressions : 0 })).sort((a, b) => b.ctr - a.ctr);
  };
  const totals = rows.reduce((a, r) => ({ impressions: a.impressions + r.impressions, clicks: a.clicks + r.clicks, conversions: a.conversions + r.conversions, spend: a.spend + r.spend }), { impressions: 0, clicks: 0, conversions: 0, spend: 0 });
  return { rows, winners, byAspect: by("aspect"), byAngle: by("angle"), totals, minImpressions, matched: rows.filter((r) => r.projectId).length };
}

/**
 * Creative fatigue: ads whose CTR fell by `drop` or more between the last two imports (both with enough
 * impressions to mean something). Computed only from the user's own imports.
 */
export function fatigue({ performanceHistory = [], projects = [], minImpressions = 500, drop = 0.25 }) {
  if (performanceHistory.length < 2) return [];
  const [prev, last] = performanceHistory.slice(-2);
  const ctrs = (rows) => Object.fromEntries(rows.filter((r) => r.impressions >= minImpressions).map((r) => [r.ad, r.clicks / r.impressions]));
  const a = ctrs(prev.rows), b = ctrs(last.rows);
  return Object.keys(b).filter((ad) => a[ad] > 0 && (a[ad] - b[ad]) / a[ad] >= drop).map((ad) => {
    const name = ad.toLowerCase();
    const proj = projects.find((p) => (p.briefIds || []).some((id) => name.includes(id)) || name.includes(p.id));
    return { ad, before: a[ad], after: b[ad], change: (b[ad] - a[ad]) / a[ad], projectId: proj?.id || null, since: prev.importedAt };
  }).sort((x, y) => x.change - y.change);
}

export function nextActions(state, now = new Date()) {
  const acts = [];
  for (const p of (state.projects || []).filter((p) => !p.archived && ["waiting", "changes_requested"].includes(p.review?.status) && (p.review.status !== "waiting" || state.settings.requireApproval)).slice(-3)) acts.push(p.review.status === "waiting" ? { kind: "approve", label: `"${p.name}" is waiting for approval`, projectId: p.id } : { kind: "revise", label: `Changes were requested on "${p.name}"`, projectId: p.id });
  const ob = onboarding(state).find((s) => !s.done);
  if (ob && !state.settings.onboardingDismissed) acts.push({ kind: "onboarding", label: ob.label, key: ob.key });
  for (const r of (state.projects || []).filter((p) => p.autoRefreshOf && !p.seenAt && !p.archived).slice(0, 2)) acts.push({ kind: "ready", label: `Fresh variants of "${r.name.replace(/ — refresh.*$/, "")}" ${r.renders && Object.keys(r.renders).length ? "are ready to review" : "are being prepared"}`, projectId: r.id });
  for (const f of fatigue(state).slice(0, 2)) acts.push({ kind: "fatigue", label: `CTR on "${f.ad}" fell ${Math.round(-100 * f.change)}% since your last import: refresh it`, projectId: f.projectId });
  for (const r of refreshQueue({ ...state, now }).filter((r) => !(state.projects || []).some((p) => p.autoRefreshOf === r.id)).slice(0, 3)) acts.push({ kind: "refresh", label: `"${r.name}" has run ${r.ageDays} days: make fresh variants`, projectId: r.id });
  const wk = weekly({ ...state, now });
  if (wk.thisWeek < wk.goal) acts.push({ kind: "goal", label: `${wk.goal - wk.thisWeek} more video${wk.goal - wk.thisWeek === 1 ? "" : "s"} to hit this week's goal${wk.streakWeeks ? ` and keep your ${wk.streakWeeks}-week streak` : ""}` });
  const ins = state.performance.length ? insights(state) : null;
  if (ins?.winners[0]?.projectId) acts.push({ kind: "winner", label: `Your best CTR is "${ins.winners[0].ad}" (${(ins.winners[0].ctr * 100).toFixed(2)}%): make variations of it`, projectId: ins.winners[0].projectId });
  return acts.slice(0, 5);
}

export function dashboard(state, now = new Date()) {
  return {
    onboarding: onboarding(state),
    week: weekly({ ...state, now }),
    refresh: refreshQueue({ ...state, now }),
    insights: state.performance.length ? insights(state) : null,
    fatigue: fatigue(state),
    next: nextActions(state, now),
    recent: [...state.projects].sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || "")).slice(0, 6),
  };
}
