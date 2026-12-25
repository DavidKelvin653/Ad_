// Plans and entitlements for the commercial edition. Pure data + checks; no payment code and no network:
// an embedding app (or a licence server it runs) decides which plan a workspace is on and writes it to
// studio-data/license.json, or passes it in. Previews are always unlimited so people can keep iterating.
export const PLANS = {
  free: { name: "Free", rendersPerMonth: 5, watermark: "Made with Studio", brandKits: 1, variantsPerRender: 2, maxAspectsPerRender: 2, packs: true, performanceImport: true, seats: 1 },
  creator: { name: "Creator", rendersPerMonth: 60, watermark: null, brandKits: 3, variantsPerRender: 6, maxAspectsPerRender: 4, packs: true, performanceImport: true, seats: 1 },
  pro: { name: "Pro", rendersPerMonth: 400, watermark: null, brandKits: 20, variantsPerRender: 12, maxAspectsPerRender: 4, packs: true, performanceImport: true, seats: 3 },
  team: { name: "Team", rendersPerMonth: Infinity, watermark: null, brandKits: Infinity, variantsPerRender: 24, maxAspectsPerRender: 4, packs: true, performanceImport: true, seats: 25 },
};

/** The app people download: everything runs on their own computer, so nothing is counted, locked or marked. A plan in license.json still wins. */
export const DESKTOP = { name: "Free", rendersPerMonth: Infinity, watermark: null, brandKits: Infinity, variantsPerRender: 12, maxAspectsPerRender: 4, packs: true, performanceImport: true, seats: 1 };
export const isDesktop = () => process.env.ACS_EDITION === "desktop";

export function entitlementsFor(license = {}) {
  if (isDesktop() && !["creator", "pro", "team"].includes(license.plan)) return { plan: "desktop", ...DESKTOP, ...(license.overrides || {}) };
  const plan = PLANS[license.plan] ? license.plan : "free";
  return { plan, ...PLANS[plan], ...(license.overrides || {}) };
}

const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);

/**
 * Check a final render request against the plan and stamp the watermark onto the briefs when the plan has one.
 * @returns {{ok: boolean, reason?: string, briefs: object[], remaining: number}}
 */
export function applyPlan(briefs, { license, usage = {}, quality = "final", now = new Date() }) {
  const ent = entitlementsFor(license);
  const used = usage[monthKey(now)] || 0;
  const remaining = ent.rendersPerMonth - used;
  if (quality === "final") {
    if (briefs.length > remaining) return { ok: false, reason: `${ent.name} plan: ${remaining} final render${remaining === 1 ? "" : "s"} left this month (${briefs.length} requested). Previews stay unlimited.`, briefs, remaining };
    const aspects = new Set(briefs.map((b) => b.aspectRatio)).size;
    if (aspects > ent.maxAspectsPerRender) return { ok: false, reason: `${ent.name} plan renders up to ${ent.maxAspectsPerRender} formats at once`, briefs, remaining };
    const variants = new Set(briefs.map((b) => b.variant?.hook || 1)).size;
    if (variants > ent.variantsPerRender) return { ok: false, reason: `${ent.name} plan renders up to ${ent.variantsPerRender} hook variants at once`, briefs, remaining };
  }
  const out = briefs.map((b) => (ent.watermark ? { ...b, render: { ...b.render, watermark: ent.watermark } } : b));
  return { ok: true, briefs: out, remaining };
}

export function recordUsage(usage, n, now = new Date()) {
  const k = monthKey(now);
  return { ...usage, [k]: (usage[k] || 0) + n };
}
