// Systeme.io affiliate campaign: 20 briefs across five visual systems, four placements and
// two lengths. Executive register; every on-screen capability claim is something the supplied
// genuine product screenshots show (see CLAIM_SOURCES). No pricing, earnings or ROI figures.
// "Start free" is the advertiser's own statement (user-confirmed), not verified from the site here.
//
// Run:  npm run campaign -- --campaign campaigns/systeme-io.mjs [--only sys-01,sys-02] [--quality preview|final]

export const name = "systeme-io";
// Ad destination (set as the click-through URL in each ad platform). The video shows the
// readable domain only; the tracking parameter stays out of the picture.
export const destinationUrl = "https://systeme.io/?sa=sa028601100179cc9bacd961f1a865c56a98839b40";

const VC = {
  funnels: "Build sales funnels with order forms",
  email: "Design emails in a visual editor",
  rules: "Automation rules that tag new leads",
  workflow: "Visual automation workflows",
  courses: "Online courses with modules and lectures",
  dashboard: "Sales and new leads on one dashboard",
  allin: "Funnels, email, automation, courses and sales in one platform",
};
export const CLAIM_SOURCES = {
  [VC.funnels]: "assets/user/systeme/funnel.png — Funnels list › Sell: steps 'Order Form' and 'Thank You Page', order-form templates",
  [VC.email]: "assets/user/systeme/email.png — email editor with Content/Layout blocks, desktop/mobile preview, Save",
  [VC.rules]: "assets/user/systeme/rules-full.png — Automation Rules: trigger 'Funnel step form subscribed' → action 'Add a tag: New Lead', Active",
  [VC.workflow]: "assets/user/systeme/workflow-decision.png (from workflow.gif) — workflow canvas: trigger, action, delay, goal, decision yes/no",
  [VC.courses]: "assets/user/systeme/courses.png — Courses › 'Marketing strategies', modules and lectures, Students",
  [VC.dashboard]: "assets/user/systeme/dashboard.png — Dashboard: Sales total, New leads total, Live updates",
  [VC.allin]: "main navigation in the screenshots: Dashboard, CRM, Sites, Emails, SMS, Automations, Assets (courses), Sales",
  "Free plan available": "advertiser statement (user-confirmed in the campaign brief); not checked against systeme.io from this build environment",
};

const PAL = {
  navy: { colors: ["#0B1324", "#F4F6FA", "#2563EB", "#7AA7FF"], hi: "#8EC5FF" },
  blue: { colors: ["#0E1B2C", "#F2F7FC", "#1A8FE3", "#6D5DFC"], hi: "#7CC8FF" },
  gold: { colors: ["#0E0F12", "#F5F1E8", "#C9A45C", "#E8D3A0"], hi: "#E8C77A" },
  goldLight: { colors: ["#1A1A1A", "#FAF7F2", "#9A6F1F", "#E0B860"], hi: "#F2CF7A" },
  teal: { colors: ["#081A1F", "#EEF6F5", "#0F766E", "#5ED3C0"], hi: "#7FE7D4" },
  tealLight: { colors: ["#0B2A2A", "#F1FAF7", "#0B8A6E", "#1F9CF0"], hi: "#7FE7D4" },
  indigo: { colors: ["#120F2E", "#F4F3FB", "#5B4BDB", "#A99CFF"], hi: "#BDB3FF" },
  indigoLight: { colors: ["#17123A", "#F6F4FF", "#5B4BDB", "#1F9CF0"], hi: "#BDB3FF" },
  graphite: { colors: ["#0E1116", "#F3F4F6", "#1D4ED8", "#60A5FA"], hi: "#93C5FD" },
};

const RIGHTS = "Genuine Systeme.io product screenshot supplied by the advertiser (affiliate). Cropped only; check affiliate brand-use terms before publishing.";
const SHOTS = {
  hero: "assets/user/systeme/funnel.png",
  funnel: "assets/user/systeme/funnel.png",
  email: "assets/user/systeme/email.png",
  emailFull: "assets/user/systeme/email-full.png",
  rules: "assets/user/systeme/rules-full.png",
  rulesStrip: "assets/user/systeme/automation-rules.png",
  courses: "assets/user/systeme/courses.png",
  dashboard: "assets/user/systeme/dashboard.png",
  workflow: "assets/user/systeme/workflow-decision.png",
};

// spoken form keeps the brand pronounced as "System dot I O"; captions keep the real spelling
const say = (scene, caption, extra = {}) => ({ scene, caption, text: caption.replace(/Systeme\.io/g, "System dot I O"), ...extra });

function brief({ id, style, aspect, duration, pal, voiceId, speed = 1, mood, seed, cta = "Start free today", content, script, roles }) {
  const p = PAL[pal];
  const usedRoles = [...new Set(roles)];
  return {
    projectId: id,
    category: style,
    affiliate: true,
    disclosure: { text: "Independent affiliate ad. I may earn a commission at no extra cost to you.", tag: "Ad · Affiliate" },
    brand: { name: "Systeme.io", colors: p.colors },
    objective: "Drive qualified sign-ups to Systeme.io through an affiliate link",
    audience: "Business owners, entrepreneurs, marketing leads and operations decision-makers",
    hook: script[0].caption,
    verifiedClaims: [...Object.values(VC), "Free plan available"],
    claimSources: CLAIM_SOURCES,
    content,
    cta: { text: cta, url: "systeme.io" },
    durationSeconds: duration,
    aspectRatio: aspect,
    captionStyle: { highlight: p.hi },
    voice: { mode: "kokoro", language: "en", voiceId, speed, captions: true, script },
    assets: usedRoles.map((r) => ({ type: "image", role: r, path: SHOTS[r], rights: RIGHTS })),
    audio: { music: "generate", mood, seed },
    render: { quality: "final", fps: 30, allowPaidServices: false },
  };
}

// --- software-business screens (all ~2.18:1 so the laptop screen never distorts) -----------
const SW = {
  funnel: { screen: "hero", title: VC.funnels, text: "Order form and thank-you page, configured as one conversion path.", focus: [0.03, 0.19, 0.6, 0.62], click: [0.094, 0.533], steps: [[0.054, 0.314, 0.213, 0.19]] },
  rules: { screen: "rules", title: VC.rules, text: "Every new subscriber is tagged the moment they opt in.", focus: [0.03, 0.12, 0.7, 0.4], click: [0.13, 0.39], steps: [[0.056, 0.36, 0.16, 0.08], [0.345, 0.36, 0.14, 0.08], [0.636, 0.36, 0.062, 0.08]] },
  email: { screen: "emailFull", title: VC.email, text: "On-brand campaigns assembled from content blocks.", focus: [0.29, 0.08, 0.68, 0.88], click: [0.858, 0.048], steps: [[0.49, 0.39, 0.294, 0.172], [0.574, 0.729, 0.119, 0.079]] },
};

export const briefs = [
  // ───────────── KINETIC ─────────────
  brief({
    id: "sys-01-kinetic-916-15", style: "kinetic", aspect: "9:16", duration: 15, pal: "navy", voiceId: "am_michael", mood: "confident", seed: 101,
    roles: ["funnel", "email", "workflow"],
    content: {
      hookLines: ["Disconnected", "tools.", "Disconnected", "growth."], hookAccent: ["growth."],
      beats: [
        { word: "Acquisition.", title: VC.funnels, screen: "funnel", crop: [0.03, 0.18, 0.62, 0.8] },
        { word: "Nurturing.", title: VC.email, screen: "email", crop: [0.25, 0.06, 0.62, 0.94] },
        { word: "Automation.", title: VC.workflow, screen: "workflow" },
      ],
      together: { line: VC.allin }, benefitLine: "Consolidate your marketing infrastructure.",
    },
    script: [
      say("hook", "Disconnected tools. Disconnected growth."),
      say("b0", "Systeme.io unifies acquisition,"),
      say("b1", "nurturing,"),
      say("b2", "and automation"),
      say("all", "in one platform."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-06-kinetic-45-30", style: "kinetic", aspect: "4:5", duration: 30, pal: "indigo", voiceId: "bf_emma", speed: 0.95, mood: "confident", seed: 106,
    roles: ["funnel", "rulesStrip", "email", "workflow", "courses"],
    content: {
      hookLines: ["Five", "platforms.", "One", "business."], hookAccent: ["one"],
      beats: [
        { word: "Acquisition.", title: VC.funnels, screen: "funnel", crop: [0.03, 0.18, 0.62, 0.8] },
        { word: "Segmentation.", title: VC.rules, screen: "rulesStrip", crop: [0.03, 0.3, 0.7, 0.6] },
        { word: "Nurturing.", title: VC.email, screen: "email", crop: [0.25, 0.06, 0.62, 0.94] },
        { word: "Automation.", title: VC.workflow, screen: "workflow" },
        { word: "Delivery.", title: VC.courses, screen: "courses", crop: [0.15, 0.42, 0.7, 0.58] },
      ],
      together: { line: VC.allin }, benefitLine: "One platform. Your entire marketing infrastructure.",
    },
    script: [
      say("hook", "Five platforms. Five logins. One business."),
      say("b0", "Capture demand with structured sales funnels."),
      say("b1", "Segment every new lead on arrival."),
      say("b2", "Nurture relationships with on-brand email."),
      say("b3", "Orchestrate follow-up with visual workflows."),
      say("b4", "And deliver courses and digital products."),
      say("all", "All in one platform."),
      say("cta", "Consolidate your stack. Start free today."),
    ],
  }),
  brief({
    id: "sys-11-kinetic-11-15", style: "kinetic", aspect: "1:1", duration: 15, pal: "teal", voiceId: "af_heart", mood: "confident", seed: 111,
    roles: ["funnel", "rulesStrip", "dashboard"],
    content: {
      hookLines: ["Reduce", "operational", "overhead."], hookAccent: ["overhead."],
      beats: [
        { word: "Pipeline.", title: VC.funnels, screen: "funnel", crop: [0.03, 0.18, 0.62, 0.8] },
        { word: "Segments.", title: VC.rules, screen: "rulesStrip", crop: [0.03, 0.3, 0.7, 0.6] },
        { word: "Reporting.", title: VC.dashboard, screen: "dashboard", crop: [0, 0, 0.72, 0.62] },
      ],
      together: { line: VC.allin }, benefitLine: "Less overhead. More strategic capacity.",
    },
    script: [
      say("hook", "Overhead constrains growth."),
      say("b0", "Systeme.io connects your pipeline,"),
      say("b1", "segmentation,"),
      say("b2", "and reporting"),
      say("all", "in one workspace."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-16-kinetic-169-15", style: "kinetic", aspect: "16:9", duration: 15, pal: "graphite", voiceId: "bm_george", mood: "confident", seed: 116,
    roles: ["funnel", "email", "courses"],
    content: {
      hookLines: ["Complexity", "is", "a", "cost."], hookAccent: ["cost."],
      beats: [
        { word: "Conversion.", title: VC.funnels, screen: "funnel", crop: [0.03, 0.18, 0.62, 0.8] },
        { word: "Retention.", title: VC.email, screen: "email", crop: [0.25, 0.06, 0.62, 0.94] },
        { word: "Delivery.", title: VC.courses, screen: "courses", crop: [0.15, 0.42, 0.7, 0.58] },
      ],
      together: { line: VC.allin }, benefitLine: "Simplify operations. Focus on growth.",
    },
    script: [
      say("hook", "Complexity has a cost."),
      say("b0", "Systeme.io unifies conversion,"),
      say("b1", "retention,"),
      say("b2", "and delivery"),
      say("all", "under one roof."),
      say("cta", "Simplify. Start free today."),
    ],
  }),

  // ───────────── CINEMATIC ─────────────
  brief({
    id: "sys-02-cinematic-169-30", style: "cinematic", aspect: "16:9", duration: 30, pal: "gold", voiceId: "bm_george", speed: 0.95, mood: "calm", seed: 102,
    roles: ["funnel", "rules", "email"],
    content: {
      hookLines: ["Growth requires more", "than ambition."], hookAccent: ["ambition."], hookSub: "It requires infrastructure",
      problem: { lines: ["Disconnected platforms.", "Fragmented customer data.", "Rising operational overhead."] },
      revealLine: VC.allin,
      features: [
        { screen: "funnel", title: VC.funnels, text: "Structure every step from first visit to completed order." },
        { screen: "rules", title: VC.rules, text: "New subscribers are tagged and segmented on arrival." },
        { screen: "email", title: VC.email, text: "Nurture every segment with on-brand campaigns." },
      ],
      benefitLine: "Build the infrastructure for scale.", benefitAccent: ["scale."],
    },
    script: [
      say("hook", "Growth requires more than ambition. It requires infrastructure."),
      say("problem", "Disconnected platforms add overhead to every decision."),
      say("reveal", "Systeme.io unifies your marketing infrastructure."),
      say("f0", "Funnels structure acquisition."),
      say("f1", "Automation segments every new lead."),
      say("f2", "Email nurtures each relationship."),
      say("cta", "Build for scale. Start free today."),
    ],
  }),
  brief({
    id: "sys-07-cinematic-916-15", style: "cinematic", aspect: "9:16", duration: 15, pal: "navy", voiceId: "am_michael", mood: "calm", seed: 107,
    roles: ["rules"],
    content: {
      hookLines: ["What if your follow-up", "ran itself?"], hookAccent: ["itself?"], hookSub: "Workflow automation",
      problem: { lines: ["Manual processes do not scale."] },
      revealLine: VC.allin,
      features: [{ screen: "rules", title: VC.rules, text: "Every new subscriber is tagged the moment they opt in." }],
      benefitLine: "Automate the follow-up.", benefitAccent: ["follow-up."],
    },
    script: [
      say("hook", "What if follow-up ran itself?"),
      say("problem", "Manual processes don’t scale."),
      say("reveal", "With Systeme.io,"),
      say("f0", "every new lead is tagged automatically."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-12-cinematic-45-30", style: "cinematic", aspect: "4:5", duration: 30, pal: "indigo", voiceId: "af_nova", speed: 0.95, mood: "calm", seed: 112,
    roles: ["courses", "funnel", "email"],
    content: {
      hookLines: ["Turn expertise into", "a scalable digital product."], hookAccent: ["scalable"], hookSub: "Customer lifecycle management",
      problem: { lines: ["A course host.", "An email tool.", "A separate checkout."] },
      revealLine: VC.allin,
      features: [
        { screen: "courses", title: VC.courses, text: "Structure your programme and manage student access." },
        { screen: "funnel", title: VC.funnels, text: "Guide prospects from first visit to completed order." },
        { screen: "email", title: VC.email, text: "Keep every student engaged with on-brand communication." },
      ],
      benefitLine: "Deliver, nurture and grow from one platform.", benefitAccent: ["grow"],
    },
    script: [
      say("hook", "Turn expertise into a scalable digital product."),
      say("problem", "Without juggling a course host, an email tool and a checkout."),
      say("reveal", "Systeme.io manages the full customer lifecycle."),
      say("f0", "Structure courses in modules and lectures."),
      say("f1", "Convert prospects through sales funnels."),
      say("f2", "Retain students with integrated email."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-17-cinematic-11-15", style: "cinematic", aspect: "1:1", duration: 15, pal: "teal", voiceId: "bf_isabella", mood: "calm", seed: 117,
    roles: ["dashboard"],
    content: {
      hookLines: ["Measure", "what matters."], hookAccent: ["matters."], hookSub: "Performance marketing",
      problem: { lines: ["Not data scattered across dashboards."] },
      revealLine: VC.allin,
      features: [{ screen: "dashboard", title: VC.dashboard, text: "Sales and new leads, reported in one view." }],
      benefitLine: "Clarity for every decision.", benefitAccent: ["clarity"],
    },
    script: [
      say("hook", "Measure what matters."),
      say("problem", "Not scattered dashboards."),
      say("reveal", "Systeme.io"),
      say("f0", "shows sales and new leads in one view."),
      say("cta", "Start free today."),
    ],
  }),

  // ───────────── TOOL STACK ─────────────
  brief({
    id: "sys-03-toolstack-916-30", style: "tool-stack", aspect: "9:16", duration: 30, pal: "blue", voiceId: "af_heart", speed: 0.95, mood: "bright", seed: 103,
    roles: ["funnel", "email", "rules"],
    content: {
      hookLines: ["Multiple subscriptions.", "Disconnected workflows."], hookAccent: ["disconnected"], domain: "systeme.io", featureKicker: "Systeme.io",
      stack: { title: "A typical marketing stack:", tools: ["Landing pages", "Email platform", "Checkout", "Course hosting", "Automation", "CRM"], claim: VC.allin, claimAccent: ["one"] },
      features: [
        { screen: "funnel", title: VC.funnels, text: "Order form and thank-you page in one conversion path." },
        { screen: "email", title: VC.email, text: "Branded campaigns assembled from content blocks." },
        { screen: "rules", title: VC.rules, text: "Segmentation that happens the moment someone opts in." },
      ],
      benefitLine: "Consolidate your stack. Scale with clarity.",
    },
    script: [
      say("hook", "Multiple subscriptions. Disconnected workflows."),
      say("stack", "Most businesses run marketing on a patchwork of tools."),
      say("merge", "Systeme.io consolidates them into one platform."),
      say("f0", "Build sales funnels with order forms,"),
      say("f1", "design campaigns visually,"),
      say("f2", "and tag every new lead automatically."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-08-toolstack-11-15", style: "tool-stack", aspect: "1:1", duration: 15, pal: "goldLight", voiceId: "am_adam", mood: "bright", seed: 108,
    roles: ["funnel"],
    content: {
      hookLines: ["How many logins", "does growth require?"], hookAccent: ["logins"], domain: "systeme.io", featureKicker: "Systeme.io",
      stack: { title: "Today's typical setup:", tools: ["Landing pages", "Email", "Checkout", "Automation", "CRM"], claim: VC.allin, claimAccent: ["one"] },
      features: [{ screen: "funnel", title: VC.funnels, text: "Order form and thank-you page in one conversion path." }],
      benefitLine: "One platform. One login.",
    },
    script: [
      say("hook", "How many logins does growth require?"),
      say("stack", "Pages, email, checkout, CRM."),
      say("merge", "Systeme.io unifies them,"),
      say("f0", "starting with funnels and order forms."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-13-toolstack-169-15", style: "tool-stack", aspect: "16:9", duration: 15, pal: "tealLight", voiceId: "bm_george", mood: "bright", seed: 113,
    roles: ["rules"],
    content: {
      hookLines: ["Five tools.", "One customer journey."], hookAccent: ["one"], domain: "systeme.io", featureKicker: "Systeme.io",
      stack: { title: "Every handoff adds friction:", tools: ["Funnel builder", "Email platform", "Payments", "Course host", "Automation", "CRM"], claim: VC.allin, claimAccent: ["one"] },
      features: [{ screen: "rules", title: VC.rules, text: "Segmentation that happens the moment someone opts in." }],
      benefitLine: "One journey. One platform.",
    },
    script: [
      say("hook", "Five tools. One customer journey."),
      say("stack", "Every handoff adds friction."),
      say("merge", "Systeme.io unifies it,"),
      say("f0", "and segments every new lead automatically."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-18-toolstack-45-30", style: "tool-stack", aspect: "4:5", duration: 30, pal: "indigoLight", voiceId: "af_sky", speed: 0.95, mood: "bright", seed: 118,
    roles: ["dashboard", "email", "courses"],
    content: {
      hookLines: ["Scaling on a", "patchwork stack?"], hookAccent: ["patchwork"], domain: "systeme.io", featureKicker: "Systeme.io",
      stack: { title: "The patchwork, today:", tools: ["Website builder", "Email marketing", "Checkout", "Course platform", "Automation", "CRM"], claim: VC.allin, claimAccent: ["one"] },
      features: [
        { screen: "dashboard", title: VC.dashboard, text: "Revenue activity and lead flow in a single view." },
        { screen: "email", title: VC.email, text: "Branded campaigns assembled from content blocks." },
        { screen: "courses", title: VC.courses, text: "Structure your programme and manage student access." },
      ],
      benefitLine: "Build a business that scales cleanly.",
    },
    script: [
      say("hook", "Scaling on a patchwork technology stack?"),
      say("stack", "Every platform adds cost and complexity."),
      say("merge", "Systeme.io consolidates your marketing infrastructure."),
      say("f0", "Monitor sales and new leads from one dashboard."),
      say("f1", "Nurture your audience with branded email."),
      say("f2", "And deliver structured online courses."),
      say("cta", "Build for scale. Start free today."),
    ],
  }),

  // ───────────── SOFTWARE DEMO (laptop) ─────────────
  brief({
    id: "sys-04-software-169-30", style: "software-business", aspect: "16:9", duration: 30, pal: "blue", voiceId: "am_adam", speed: 0.95, mood: "bright", seed: 104,
    roles: ["hero", "rules", "emailFull"],
    content: {
      hookLines: ["Is your marketing", "infrastructure scalable?"], hookAccent: ["scalable?"],
      pain: { title: "Where operational overhead hides:", accent: ["overhead"], stamp: "MANUAL", points: ["Tagging new leads by hand", "Copying contacts between tools", "Rebuilding the same email twice"] },
      revealLine: "Funnels, email and automation in one workspace.", revealClick: [0.39, 0.049],
      features: [SW.rules, SW.email, SW.funnel],
      benefitLine: "Centralize the operation. Scale the business.", benefitAccent: ["scale"],
    },
    script: [
      say("hook", "Is your marketing infrastructure built to scale?"),
      say("pain", "Manual tagging. Duplicated data. Disconnected tools."),
      say("reveal", "Systeme.io centralizes the operation."),
      say("f0", "Automation rules segment every new subscriber."),
      say("f1", "The visual editor turns segments into campaigns."),
      say("f2", "And sales funnels turn demand into orders."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-09-software-916-15", style: "software-business", aspect: "9:16", duration: 15, pal: "navy", voiceId: "af_nova", mood: "bright", seed: 109,
    roles: ["hero", "rules"],
    content: {
      hookLines: ["Still segmenting", "leads manually?"], hookAccent: ["manually?"],
      pain: { title: "The hidden cost of manual work:", accent: ["hidden"], stamp: "MANUAL", points: ["Untagged subscribers", "Missed follow-ups"] },
      revealLine: "Automation built into your platform.", revealClick: [0.39, 0.049],
      features: [SW.rules],
      benefitLine: "Automate it. Focus on strategy.", benefitAccent: ["strategy."],
    },
    script: [
      say("hook", "Still segmenting leads manually?"),
      say("pain", "That’s operational overhead."),
      say("f0", "Systeme.io tags every new subscriber automatically."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-14-software-45-30", style: "software-business", aspect: "4:5", duration: 30, pal: "tealLight", voiceId: "bf_emma", speed: 0.95, mood: "bright", seed: 114,
    roles: ["hero", "rules", "emailFull"],
    content: {
      hookLines: ["Lead generation", "without the friction."], hookAccent: ["friction."],
      pain: { title: "Where leads slip away:", accent: ["slip"], stamp: "LOST", points: ["Leads stuck in spreadsheets", "Follow-ups sent late", "Data in five places"] },
      revealLine: "Turn lead generation into a system.",
      features: [SW.funnel, SW.rules, SW.email],
      benefitLine: "Build your lead engine.", benefitAccent: ["engine."],
    },
    script: [
      say("hook", "Lead generation should be systematic, not improvised."),
      say("pain", "Spreadsheets and late follow-ups let opportunities slip."),
      say("reveal", "Systeme.io turns it into a system."),
      say("f0", "Capture leads through structured sales funnels."),
      say("f1", "Segment them automatically on arrival."),
      say("f2", "And nurture each segment with targeted email."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-19-software-916-30", style: "software-business", aspect: "9:16", duration: 30, pal: "indigoLight", voiceId: "am_michael", speed: 0.95, mood: "bright", seed: 119,
    roles: ["hero", "rules", "emailFull"],
    content: {
      hookLines: ["Customer retention", "starts after the sale."], hookAccent: ["after"],
      pain: { title: "What happens after checkout?", accent: ["after"], stamp: "UNSENT", points: ["No onboarding sequence", "No segmentation", "No follow-up"] },
      revealLine: "The full customer lifecycle, in one platform.", revealClick: [0.27, 0.049],
      features: [SW.email, SW.rules, SW.funnel],
      benefitLine: "Strengthen every customer relationship.", benefitAccent: ["every"],
    },
    script: [
      say("hook", "Customer retention starts after the sale."),
      say("pain", "Without follow-up, customers quietly disengage."),
      say("reveal", "Systeme.io manages the full lifecycle."),
      say("f0", "Design campaigns in the visual email editor."),
      say("f1", "Trigger automation from every new subscription."),
      say("f2", "Connected to your sales funnels."),
      say("cta", "Start free today."),
    ],
  }),

  // ───────────── MOTION GRAPHICS ─────────────
  brief({
    id: "sys-05-motion-45-15", style: "motion-graphics", aspect: "4:5", duration: 15, pal: "gold", voiceId: "bf_isabella", mood: "confident", seed: 105, roles: [],
    content: {
      hook: { lines: ["Too many tools.", "Not enough focus."], accent: ["focus."] },
      problem: { title: "The real cost:", points: ["Disconnected platforms", "Duplicated data", "Rising overhead"] },
      solution: { kicker: "Introducing Systeme.io", line: "One platform for your entire operation.", accent: ["entire"], sub: VC.allin },
      benefitsTitle: "Built for", benefitsAccent: "scale.",
      benefits: [
        { icon: "layers", title: VC.funnels, text: "From first visit to completed order." },
        { icon: "mail", title: VC.email, text: "On-brand campaigns from content blocks." },
        { icon: "bolt", title: VC.rules, text: "Segmentation on arrival." },
      ],
      closing: "Reduce complexity. Build for scale.", closingAccent: ["scale."],
    },
    script: [
      say("hook", "Too many tools. Not enough focus."),
      say("problem", "Fragmentation drains productivity."),
      say("solution", "Systeme.io unifies your operation:"),
      say("benefits", "funnels, email and automation."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-10-motion-169-30", style: "motion-graphics", aspect: "16:9", duration: 30, pal: "navy", voiceId: "bm_george", speed: 0.95, mood: "confident", seed: 110, roles: [],
    content: {
      hook: { lines: ["Digital transformation", "starts with consolidation."], accent: ["consolidation."] },
      problem: { title: "Before:", points: ["Five subscriptions to maintain", "Customer data in silos", "Workflows held together manually"] },
      solution: { kicker: "Meet Systeme.io", line: "Your marketing infrastructure, unified.", accent: ["unified."], sub: VC.allin },
      benefitsTitle: "Strategic capabilities,", benefitsAccent: "one platform.",
      benefits: [
        { icon: "target", title: VC.funnels, text: "A structured path from visit to order." },
        { icon: "layers", title: VC.workflow, text: "Triggers, delays and decisions on one canvas." },
        { icon: "chart", title: VC.dashboard, text: "Revenue activity and lead flow at a glance." },
      ],
      closing: "Consolidate. Optimize. Scale.", closingAccent: ["scale."],
    },
    script: [
      say("hook", "Digital transformation starts with consolidation."),
      say("problem", "Subscriptions to maintain. Data in silos. Manual workflows."),
      say("solution", "Systeme.io unifies your marketing infrastructure in one platform."),
      say("benefits", "Sales funnels. Visual workflows. One dashboard for sales and leads."),
      say("cta", "Consolidate your stack. Start free today."),
    ],
  }),
  brief({
    id: "sys-15-motion-916-30", style: "motion-graphics", aspect: "9:16", duration: 30, pal: "teal", voiceId: "af_heart", speed: 0.95, mood: "confident", seed: 115, roles: [],
    content: {
      hook: { lines: ["Operational efficiency", "is a growth strategy."], accent: ["growth"] },
      problem: { title: "What slows teams down:", points: ["Manual lead management", "Constant context switching", "Fragmented customer data"] },
      solution: { kicker: "Systeme.io", line: "Built for operational efficiency.", accent: ["efficiency."], sub: VC.allin },
      benefitsTitle: "Automate", benefitsAccent: "the essentials.",
      benefits: [
        { icon: "bolt", title: VC.rules, text: "Segmentation on arrival." },
        { icon: "layers", title: VC.workflow, text: "Triggers, delays and decisions." },
        { icon: "mail", title: VC.email, text: "Campaigns from content blocks." },
      ],
      closing: "Streamline operations. Focus on growth.", closingAccent: ["growth."],
    },
    script: [
      say("hook", "Operational efficiency is a growth strategy."),
      say("problem", "Manual lead management and fragmented data hold teams back."),
      say("solution", "Systeme.io brings your marketing operation into one platform."),
      say("benefits", "Automate segmentation, orchestrate workflows, and launch campaigns."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "sys-20-motion-916-15", style: "motion-graphics", aspect: "9:16", duration: 15, pal: "indigo", voiceId: "am_adam", mood: "confident", seed: 120, roles: [],
    content: {
      hook: { lines: ["Selling online", "shouldn't need ten logins."], accent: ["ten"] },
      problem: { title: "The patchwork:", points: ["Pages here", "Emails there", "Payments elsewhere"] },
      solution: { kicker: "Systeme.io", line: "One integrated platform.", accent: ["integrated"], sub: VC.allin },
      benefitsTitle: "Everything", benefitsAccent: "connected.",
      benefits: [
        { icon: "target", title: VC.funnels, text: "From visit to order." },
        { icon: "mail", title: VC.email, text: "Campaigns from content blocks." },
        { icon: "users", title: VC.courses, text: "Deliver your expertise." },
      ],
      closing: "Simplify. Then scale.", closingAccent: ["scale."],
    },
    script: [
      say("hook", "Selling online shouldn’t need ten logins."),
      say("problem", "Pages here. Emails there."),
      say("solution", "Systeme.io integrates it all:"),
      say("benefits", "funnels, email and courses."),
      say("cta", "Start free today."),
    ],
  }),
];
