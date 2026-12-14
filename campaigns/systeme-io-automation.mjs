// Systeme.io affiliate campaign #2: "automation stories". 20 briefs, each about one area of a
// digital business where manual work piles up (lead capture, welcome emails, follow-ups,
// segmentation, orders, course students, newsletters, reporting, launches...). Each ad names a
// problem people recognise, makes it a little funny, then shows the Systeme.io automation that
// handles it, using the advertiser's genuine screenshots.
//
// Rules kept: every on-screen capability is something a supplied screenshot shows (CLAIM_SOURCES);
// no testimonials, prices, earnings, time-saved or performance figures. The comic details in the
// "problem" half (notifications, to-do notes, "200 times") are dramatisation of the viewer's
// situation, not claims about the product. "Start free" is the advertiser's own statement.
//
// Run:  npm run campaign -- --campaign campaigns/systeme-io-automation.mjs [--only auto-01] [--quality preview|final]

export const name = "systeme-io-automation";
export const destinationUrl = "https://systeme.io/?sa=sa028601100179cc9bacd961f1a865c56a98839b40";

const VC = {
  funnels: "Build sales funnels with order forms",
  email: "Design emails in a visual editor",
  rules: "Automation rules that tag new leads",
  workflow: "Visual automation workflows",
  courses: "Online courses with modules and lectures",
  dashboard: "Sales and new leads on one dashboard",
  allin: "Funnels, email, automation, courses and sales in one platform",
  trigger: "Workflows that start when someone subscribes",
  campaign: "New subscribers added to an email campaign automatically",
  campaignShort: "Subscribers auto-added to a campaign",
  delay: "Timed follow-ups with wait steps",
  decision: "Yes/no paths based on tags",
  goal: "Goals that track a purchase",
  students: "Add and manage course students",
};
export const CLAIM_SOURCES = {
  [VC.funnels]: "assets/user/systeme/funnel.png — Funnels list › Sell: steps 'Order Form' and 'Thank You Page', order-form templates",
  [VC.email]: "assets/user/systeme/email.png, email-full.png — email editor with content blocks, desktop/mobile preview toggle, Save",
  [VC.rules]: "assets/user/systeme/rules-full.png — Automation Rules: trigger 'Funnel step form subscribed' → action 'Add a tag: New Lead', Active",
  [VC.workflow]: "assets/user/systeme/workflow-start.png, workflow-decision.png (from workflow.gif) — workflow canvas with trigger, action, delay, goal and decision steps",
  [VC.courses]: "assets/user/systeme/courses.png — Courses › 'Marketing strategies' course page",
  [VC.dashboard]: "assets/user/systeme/dashboard.png — Dashboard: Sales total, New leads total, Live updates",
  [VC.allin]: "main navigation in the screenshots: Dashboard, CRM, Sites, Emails, SMS, Automations, Assets (courses), Sales",
  [VC.trigger]: "assets/user/systeme/workflow-start.png — 'When this happens: Funnel form subscribed (Summer leads)'",
  [VC.campaign]: "assets/user/systeme/workflow-start.png — 'Action: Subscribe to campaign (Campaign 1)' directly after the subscribe trigger",
  [VC.campaignShort]: "assets/user/systeme/workflow-start.png — 'Action: Subscribe to campaign' directly after the subscribe trigger (short form of the claim above)",
  [VC.delay]: "assets/user/systeme/workflow-start.png, workflow-decision.png — 'Delay: Wait 7 days'",
  [VC.decision]: "assets/user/systeme/workflow-decision.png — 'Decision: Tag → tagged with → Customer 1' with YES and NO branches",
  [VC.goal]: "assets/user/systeme/workflow-decision.png — 'Goal: Purchased Offer #1, Tag added → Customer 1'",
  [VC.students]: "assets/user/systeme/courses.png — course page buttons 'Add student' and 'Students'",
  "Free plan available": "advertiser statement (user-confirmed); not checked against systeme.io from this build environment",
};

const PAL = {
  coral: { colors: ["#1B1020", "#FFF6F1", "#F43F5E", "#FDA4AF"], hi: "#FDA4AF" },
  lime: { colors: ["#0F1A12", "#F3FAEE", "#16A34A", "#A3E635"], hi: "#BEF264" },
  sunset: { colors: ["#1A1033", "#FFF7ED", "#EA580C", "#FDBA74"], hi: "#FDBA74" },
  electric: { colors: ["#0B1020", "#EEF6FF", "#2563EB", "#22D3EE"], hi: "#67E8F9" },
  grape: { colors: ["#160F2E", "#F6F3FF", "#7C3AED", "#C4B5FD"], hi: "#C4B5FD" },
  ocean: { colors: ["#06202A", "#EEF8FA", "#0891B2", "#67E8F9"], hi: "#67E8F9" },
  navy: { colors: ["#0B1324", "#F4F6FA", "#2563EB", "#7AA7FF"], hi: "#8EC5FF" },
  teal: { colors: ["#081A1F", "#EEF6F5", "#0F766E", "#5ED3C0"], hi: "#7FE7D4" },
  gold: { colors: ["#0E0F12", "#F5F1E8", "#C9A45C", "#E8D3A0"], hi: "#E8C77A" },
  indigo: { colors: ["#120F2E", "#F4F3FB", "#5B4BDB", "#A99CFF"], hi: "#BDB3FF" },
  blue: { colors: ["#0E1B2C", "#F2F7FC", "#1A8FE3", "#6D5DFC"], hi: "#7CC8FF" },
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
  workflowStart: "assets/user/systeme/workflow-start.png",
  workflowDecision: "assets/user/systeme/workflow-decision.png",
};

// spoken form says the brand as "System dot I O"; captions keep the real spelling
const say = (scene, caption, extra = {}) => ({ scene, caption, text: caption.replace(/Systeme\.io/g, "System dot I O"), ...extra });

function brief({ id, style, aspect, duration, pal, voiceId, speed = 1, mood = "bright", seed, cta = "Start free today", content, script, roles }) {
  const p = PAL[pal];
  return {
    projectId: id,
    category: style,
    affiliate: true,
    disclosure: { text: "Independent affiliate ad. I may earn a commission at no extra cost to you.", tag: "Ad · Affiliate" },
    brand: { name: "Systeme.io", colors: p.colors },
    objective: "Drive sign-ups to Systeme.io through an affiliate link by showing automation for everyday digital-business work",
    audience: "Online entrepreneurs, coaches, course creators, freelancers and small marketing teams buried in manual admin",
    hook: script[0].caption,
    verifiedClaims: [...Object.values(VC), "Free plan available"],
    claimSources: CLAIM_SOURCES,
    content,
    cta: { text: cta, url: "systeme.io" },
    durationSeconds: duration,
    aspectRatio: aspect,
    captionStyle: { highlight: p.hi },
    voice: { mode: "kokoro", language: "en", voiceId, speed, captions: true, script },
    assets: [...new Set(roles)].map((r) => ({ type: "image", role: r, path: SHOTS[r], rights: RIGHTS })),
    audio: { music: "generate", mood, seed },
    render: { quality: "final", fps: 30, allowPaidServices: false },
  };
}

// Step positions on the genuine screenshots (0-1 of the full image), measured from the files.
const FIX = {
  rules: { screen: "rules", title: VC.rules, crop: [0, 0, 1, 0.52], steps: [{ x: 0.031, y: 0.4, label: "Someone subscribes" }, { x: 0.321, y: 0.4, label: "Tag “New Lead” added" }, { x: 0.615, y: 0.4, label: "Rule stays active" }] },
  campaign: { screen: "workflowStart", title: VC.campaign, crop: [0.08, 0.04, 0.68, 0.9], steps: [{ x: 0.2, y: 0.2, label: "Funnel form subscribed" }, { x: 0.2, y: 0.65, label: "Added to your email campaign" }] },
  followup: { screen: "workflowDecision", title: VC.delay, crop: [0.12, 0.04, 0.8, 0.94], steps: [{ x: 0.325, y: 0.107, label: "Wait 7 days" }, { x: 0.3, y: 0.39, label: "Check: purchased?" }, { x: 0.3, y: 0.73, label: "Tagged as customer?" }, { x: 0.17, y: 0.9, label: "Yes / no: different paths" }] },
  decision: { screen: "workflowDecision", title: VC.decision, crop: [0.12, 0.3, 0.8, 0.7], steps: [{ x: 0.3, y: 0.39, label: "Goal: purchase" }, { x: 0.3, y: 0.73, label: "Tagged as customer?" }, { x: 0.17, y: 0.9, label: "Yes: customer path" }, { x: 0.69, y: 0.9, label: "No: a different path" }] },
  goal: { screen: "workflowDecision", title: VC.goal, crop: [0.12, 0.04, 0.8, 0.94], steps: [{ x: 0.3, y: 0.39, label: "Goal: Purchased Offer #1" }, { x: 0.3, y: 0.73, label: "Customer tag checked" }, { x: 0.17, y: 0.9, label: "Customers take their own path" }] },
  funnel: { screen: "funnel", title: VC.funnels, crop: [0, 0.1, 0.72, 0.72], steps: [{ x: 0.076, y: 0.36, label: "Order form" }, { x: 0.247, y: 0.445, label: "Thank-you page" }, { x: 0.422, y: 0.238, label: "Funnel automation rules" }] },
  courses: { screen: "courses", title: VC.students, crop: [0, 0, 1, 1], steps: [{ x: 0.236, y: 0.71, label: "Your course" }, { x: 0.644, y: 0.31, label: "Add student" }, { x: 0.747, y: 0.31, label: "All your students" }] },
  email: { screen: "email", title: VC.email, crop: [0.12, 0, 0.88, 1], steps: [{ x: 0.24, y: 0.62, label: "Content blocks" }, { x: 0.696, y: 0.048, label: "Desktop & mobile preview" }, { x: 0.803, y: 0.048, label: "Save" }] },
  dashboard: { screen: "dashboard", title: VC.dashboard, crop: [0, 0, 1, 1], steps: [{ x: 0.642, y: 0.172, label: "Sales" }, { x: 0.642, y: 0.79, label: "New leads" }, { x: 0.738, y: 0.17, label: "Live updates" }] },
};

// software-business screens (same as campaign #1)
const SW = {
  funnel: { screen: "hero", title: VC.funnels, text: "Order form and thank-you page in one path.", focus: [0.03, 0.19, 0.6, 0.62], click: [0.094, 0.533], steps: [[0.054, 0.314, 0.213, 0.19]] },
  rules: { screen: "rules", title: VC.rules, text: "Every new subscriber is tagged the moment they opt in.", focus: [0.03, 0.12, 0.7, 0.4], click: [0.13, 0.39], steps: [[0.056, 0.36, 0.16, 0.08], [0.345, 0.36, 0.14, 0.08], [0.636, 0.36, 0.062, 0.08]] },
  email: { screen: "emailFull", title: VC.email, text: "Polished emails assembled from content blocks.", focus: [0.29, 0.08, 0.68, 0.88], click: [0.858, 0.048], steps: [[0.49, 0.39, 0.294, 0.172], [0.574, 0.729, 0.119, 0.079]] },
};
const rolesOf = (fixes) => fixes.map((f) => f.screen);

export const briefs = [
  // ───────────── STORY (new template): the mess → the switch → the automation → stamped AUTOMATED ─────────────
  brief({
    id: "auto-01-story-916-30", style: "story", aspect: "9:16", duration: 30, pal: "electric", voiceId: "am_michael", seed: 201,
    roles: rolesOf([FIX.rules, FIX.campaign]),
    content: {
      hookTime: "11:48 PM", hookLines: ["Still copying new leads", "into a spreadsheet?"], hookAccent: ["spreadsheet?"],
      pings: [{ from: "Opt-in form", text: "New subscriber" }, { from: "Opt-in form", text: "New subscriber" }, { from: "Opt-in form", text: "New subscriber" }],
      chores: ["Export new sign-ups", "Paste into the sheet", "Tag each lead by hand", "Hope you didn’t miss one", "Do it all again tomorrow", "Wonder where the evening went"],
      flipLine: "What if this ran itself?", flipAccent: ["itself?"],
      fixes: [FIX.rules, FIX.campaign],
      payoffTitle: "Meanwhile, you’re off the clock.",
      benefitLine: "Let automation take the night shift.", benefitAccent: ["night"],
    },
    script: [
      say("hook", "11 PM. Still copying new leads into a spreadsheet?", { text: "Eleven P M. Still copying new leads into a spreadsheet?" }),
      say("chaos", "Export. Paste. Tag. Repeat."),
      say("flip", "What if this ran itself?"),
      say("fix0", "In Systeme.io, a rule tags every new lead automatically."),
      say("fix1", "And a workflow adds them to your email campaign automatically."),
      say("pay", "Meanwhile, you’re off the clock."),
      say("cta", "Let automation take the night shift. Start free today."),
    ],
  }),
  brief({
    id: "auto-02-story-916-15", style: "story", aspect: "9:16", duration: 15, pal: "grape", voiceId: "af_heart", seed: 202,
    roles: rolesOf([FIX.campaign]),
    content: {
      hookLines: ["Someone joined your list.", "Three days ago."], hookAccent: ["three"],
      pings: [{ from: "New subscriber", text: "Waiting for a welcome…" }, { from: "New subscriber", text: "Still waiting…" }, { from: "New subscriber", text: "Unsubscribed" }],
      chores: ["Check for new sign-ups", "Write the welcome email", "Send it by hand", "Repeat tomorrow"],
      flipLine: "Fix it once.", flipAccent: ["once."],
      fixes: [FIX.campaign],
      payoffTitle: "Nobody waits for a welcome.",
      benefitLine: "Welcome every subscriber. Automatically.", benefitAccent: ["automatically."],
    },
    script: [
      say("hook", "Someone joined your list. Three days ago."),
      say("chaos", "They’re still waiting for your welcome email."),
      say("fix0", "Systeme.io adds every new subscriber to your email campaign automatically."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-03-story-45-30", style: "story", aspect: "4:5", duration: 30, pal: "ocean", voiceId: "bf_emma", seed: 203,
    roles: rolesOf([FIX.campaign, FIX.followup]),
    content: {
      hookLines: ["“I’ll follow up", "next week.”"], hookAccent: ["next"],
      pings: [{ from: "Calendar", text: "Follow up with new leads?" }, { from: "Calendar", text: "Follow up… seriously" }, { from: "Calendar", text: "Overdue: follow-ups" }],
      chores: ["Remember who signed up", "Count seven days", "Write the follow-up", "Check who already bought", "Send before they forget you"],
      chaosTitle: "The follow-up <em>juggle</em>",
      flipLine: "Stop remembering. Start automating.", flipAccent: ["automating."],
      fixes: [FIX.campaign, FIX.followup],
      payoffTitle: "Follow-ups that never forget.",
      benefitLine: "Your follow-up, on schedule.", benefitAccent: ["schedule."],
    },
    script: [
      say("hook", "“I’ll follow up next week.” Famous last words."),
      say("chaos", "Between clients, launches and coffee, the follow-up quietly slips."),
      say("flip", "So stop remembering. Start automating."),
      say("fix0", "In Systeme.io, a workflow starts when someone subscribes and adds them to your campaign."),
      say("fix1", "It waits seven days, checks for a purchase, and sends each contact down the right path."),
      say("pay", "Follow-ups that never forget."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-04-story-11-15", style: "story", aspect: "1:1", duration: 15, pal: "sunset", voiceId: "am_adam", seed: 204,
    roles: rolesOf([FIX.decision]),
    content: {
      hookLines: ["Pitching people", "who already bought?"], hookAccent: ["already"],
      pings: [{ from: "Reply", text: "I already bought this…" }, { from: "Reply", text: "Why am I getting this?" }, { from: "List", text: "A customer unsubscribed" }],
      chores: ["Cross-check buyers", "Pull them from the promo", "Fix the list. Again.", "Apologise to customers"],
      fixes: [FIX.decision],
      payoffTitle: "Right message. Right person.",
      benefitLine: "Right message. Right person.", benefitAccent: ["right"],
    },
    script: [
      say("hook", "Pitching people who already bought? Awkward."),
      say("chaos", "List cleanup, again."),
      say("fix0", "Systeme.io workflows split buyers and prospects by tag, automatically."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-05-story-169-30", style: "story", aspect: "16:9", duration: 30, pal: "navy", voiceId: "bm_george", seed: 205,
    roles: rolesOf([FIX.funnel, FIX.goal]),
    content: {
      hookTime: "Monday, 9:02 AM", hookLines: ["Who bought?", "Who didn’t?", "Who knows."], hookAccent: ["knows."],
      pings: [{ from: "Sale", text: "New order" }, { from: "Inbox", text: "Did my access arrive?" }, { from: "Sale", text: "New order" }, { from: "Inbox", text: "Where’s my login?" }],
      chores: ["Match orders to emails", "Tag each new customer", "Send next steps by hand", "Update the tracking sheet", "Chase the ones you missed"],
      flipLine: "There’s a better system.", flipAccent: ["system."],
      fixes: [FIX.funnel, FIX.goal],
      payoffTitle: "Customers, sorted.",
      benefitLine: "Let the system do the sorting.", benefitAccent: ["sorting."],
    },
    script: [
      say("hook", "Who bought? Who didn’t? Who knows?"),
      say("chaos", "Matching orders, tagging customers, sending next steps. Every Monday."),
      say("flip", "There’s a better system."),
      say("fix0", "In Systeme.io, a sales funnel takes the order and shows a thank-you page."),
      say("fix1", "A workflow tracks the purchase and routes customers by tag."),
      say("pay", "Customers, sorted automatically."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-06-story-916-15", style: "story", aspect: "9:16", duration: 15, pal: "lime", voiceId: "af_nova", seed: 206,
    roles: rolesOf([FIX.funnel]),
    content: {
      hookLines: ["Taking orders", "in your DMs?"], hookAccent: ["dms?"],
      pings: [{ from: "DM", text: "How do I pay?" }, { from: "DM", text: "Is this still available?" }, { from: "DM", text: "Sent! Did you get it?" }],
      chores: ["Reply with the details", "Confirm every order", "Send the thank-you", "Track it… somewhere"],
      fixes: [FIX.funnel],
      payoffTitle: "Orders, handled.",
      benefitLine: "Let your funnel take the order.", benefitAccent: ["funnel"],
    },
    script: [
      say("hook", "Still taking orders in your DMs?"),
      say("chaos", "Reply, confirm, thank, track. One by one."),
      say("fix0", "Systeme.io sales funnels handle it with an order form and a thank-you page."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-07-story-45-15", style: "story", aspect: "4:5", duration: 15, pal: "coral", voiceId: "bf_isabella", seed: 207,
    roles: rolesOf([FIX.courses]),
    content: {
      hookLines: ["Emailing course links", "one student at a time?"], hookAccent: ["one"],
      pings: [{ from: "Student", text: "Where’s the course link?" }, { from: "Student", text: "Can’t find module 2" }, { from: "Student", text: "Link not working?" }],
      chores: ["Send the course link", "Resend the course link", "Answer “where is it?”", "Track who has access"],
      fixes: [FIX.courses],
      payoffTitle: "Students, in one place.",
      benefitLine: "Teach. Don’t chase links.", benefitAccent: ["teach."],
    },
    script: [
      say("hook", "Still emailing course links, one student at a time?"),
      say("chaos", "Where’s the link? Again."),
      say("fix0", "In Systeme.io, your course and your students live in one place."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-08-story-11-30", style: "story", aspect: "1:1", duration: 30, pal: "sunset", voiceId: "af_sky", seed: 208,
    roles: rolesOf([FIX.email, FIX.campaign]),
    content: {
      hookLines: ["Three hours.", "One newsletter.", "Zero joy."], hookAccent: ["zero"],
      pings: [{ from: "Reminder", text: "Newsletter due today" }, { from: "Email tool", text: "Layout broke on mobile" }, { from: "Reminder", text: "Newsletter overdue" }],
      chores: ["Fight the template", "Fix the mobile layout", "Copy the list over", "Send. Hope.", "Forget to follow up"],
      chaosTitle: "Newsletter <em>day</em>",
      flipLine: "There’s an easier way.", flipAccent: ["easier"],
      fixes: [FIX.email, FIX.campaign],
      payoffTitle: "Email, minus the headache.",
      benefitLine: "Make email the easy part.", benefitAccent: ["easy"],
    },
    script: [
      say("hook", "Three hours. One newsletter. Zero joy."),
      say("chaos", "The template fights you, the layout breaks, and the list lives somewhere else."),
      say("flip", "There’s an easier way."),
      say("fix0", "Systeme.io’s visual editor builds emails from content blocks, with a mobile preview."),
      say("fix1", "Then a workflow adds every new subscriber to your campaign."),
      say("pay", "Email, minus the headache."),
      say("cta", "Make email the easy part. Start free today."),
    ],
  }),
  brief({
    id: "auto-09-story-169-15", style: "story", aspect: "16:9", duration: 15, pal: "electric", voiceId: "am_michael", seed: 209,
    roles: rolesOf([FIX.dashboard]),
    content: {
      hookLines: ["Monday report:", "five tabs, two coffees."], hookAccent: ["five"],
      pings: [{ from: "Team", text: "Where are this week’s numbers?" }, { from: "Spreadsheet", text: "#REF! error" }, { from: "Team", text: "Any update?" }],
      chores: ["Export the sales", "Export the new leads", "Merge the sheets", "Fix the formulas"],
      fixes: [FIX.dashboard],
      payoffTitle: "Numbers, in one view.",
      benefitLine: "Your numbers, in one view.", benefitAccent: ["one"],
    },
    script: [
      say("hook", "Monday report: five tabs, two coffees."),
      say("chaos", "Export, merge, fix the formulas, repeat."),
      say("fix0", "Systeme.io shows sales and new leads on one dashboard."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-10-story-916-30", style: "story", aspect: "9:16", duration: 30, pal: "grape", voiceId: "am_adam", seed: 210,
    roles: rolesOf([FIX.rules, FIX.campaign]),
    content: {
      hookLines: ["Your free guide", "took off.", "So did your inbox."], hookAccent: ["inbox."],
      pings: [{ from: "Inbox", text: "Can I get the guide?" }, { from: "Inbox", text: "Still waiting for the guide" }, { from: "Inbox", text: "Guide please!" }],
      chores: ["Read every request", "Attach the guide", "Hit send. 200 times.", "Add them to the list", "Remember to follow up"],
      chaosTitle: "Lead magnet <em>chaos</em>",
      flipLine: "Time to automate.", flipAccent: ["automate."],
      fixes: [FIX.rules, FIX.campaign],
      payoffTitle: "Meanwhile, your inbox breathes.",
      benefitLine: "Grow your list, not your to-do list.", benefitAccent: ["list,"],
    },
    script: [
      say("hook", "Your free guide took off. So did your inbox."),
      say("chaos", "Read the request. Attach the guide. Hit send. Two hundred times."),
      say("flip", "Time to automate."),
      say("fix0", "In Systeme.io, an automation rule tags everyone who opts in."),
      say("fix1", "A workflow adds them to your email campaign, so the follow-up starts on its own."),
      say("pay", "Meanwhile, your inbox breathes again."),
      say("cta", "Grow your list, not your to-do list. Start free today."),
    ],
  }),

  // ───────────── TOOL-STACK ─────────────
  brief({
    id: "auto-11-toolstack-916-15", style: "tool-stack", aspect: "9:16", duration: 15, pal: "blue", voiceId: "af_heart", seed: 211,
    roles: ["rules"],
    content: {
      hookLines: ["Five tools.", "Five passwords."], hookAccent: ["five"], domain: "systeme.io", featureKicker: "Systeme.io",
      stack: { title: "Your current setup:", tools: ["Landing pages", "Email tool", "Checkout", "Course host", "Spreadsheet", "Connector apps"], claim: VC.allin, claimAccent: ["one"] },
      features: [{ screen: "rules", title: VC.rules, text: "New subscribers tagged on arrival." }],
      benefitLine: "One login. Less juggling.",
    },
    script: [
      say("hook", "Five tools. Five passwords. One very tired you."),
      say("stack", "Keeping them connected is a job in itself."),
      say("merge", "Systeme.io puts it all in one place,"),
      say("f0", "with rules that tag new leads automatically."),
      say("cta", "Start free today."),
    ],
  }),

  // ───────────── KINETIC ─────────────
  brief({
    id: "auto-12-kinetic-916-15", style: "kinetic", aspect: "9:16", duration: 15, pal: "ocean", voiceId: "af_nova", seed: 212,
    roles: ["workflowStart", "workflowDecision"],
    content: {
      hookLines: ["Forgot", "to", "follow", "up?"], hookAccent: ["forgot"],
      beats: [
        { word: "Trigger.", title: VC.trigger, screen: "workflowStart", crop: [0.12, 0.06, 0.6, 0.32] },
        { word: "Wait.", title: VC.delay, screen: "workflowDecision", crop: [0.24, 0.04, 0.5, 0.5] },
        { word: "Decide.", title: VC.decision, screen: "workflowDecision", crop: [0.14, 0.64, 0.72, 0.36] },
      ],
      together: { line: VC.workflow }, benefitLine: "Follow-up that runs itself.",
    },
    script: [
      say("hook", "Forgot to follow up? Again?"),
      say("b0", "Start a workflow when someone subscribes."),
      say("b1", "Wait seven days."),
      say("b2", "Then branch by tag."),
      say("all", "Follow-up, automated."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-13-kinetic-45-30", style: "kinetic", aspect: "4:5", duration: 30, pal: "grape", voiceId: "af_heart", seed: 213,
    roles: ["funnel", "rulesStrip", "workflowStart", "workflowDecision", "dashboard"],
    content: {
      hookLines: ["Launch", "day.", "Total", "chaos."], hookAccent: ["chaos."],
      beats: [
        { word: "Orders.", title: VC.funnels, screen: "funnel", crop: [0.03, 0.18, 0.62, 0.8] },
        { word: "Tagging.", title: VC.rules, screen: "rulesStrip", crop: [0.03, 0.3, 0.7, 0.6] },
        { word: "Emails.", title: VC.campaign, screen: "workflowStart", crop: [0.12, 0.06, 0.6, 0.66] },
        { word: "Follow-up.", title: VC.delay, screen: "workflowDecision", crop: [0.24, 0.04, 0.5, 0.5] },
        { word: "Numbers.", title: VC.dashboard, screen: "dashboard", crop: [0, 0, 0.72, 0.62] },
      ],
      together: { line: VC.allin }, benefitLine: "Launch calm. Let it run.",
    },
    script: [
      say("hook", "Launch day. Total chaos."),
      say("b0", "Orders come in through your sales funnel."),
      say("b1", "New leads get tagged on their own."),
      say("b2", "Subscribers join your email campaign automatically."),
      say("b3", "Follow-ups wait for the right moment."),
      say("b4", "And sales and leads land on one dashboard."),
      say("all", "All in one platform."),
      say("cta", "Launch calm. Start free today."),
    ],
  }),
  brief({
    id: "auto-14-kinetic-169-15", style: "kinetic", aspect: "16:9", duration: 15, pal: "gold", voiceId: "bm_george", seed: 214,
    roles: ["rulesStrip", "workflowStart", "dashboard"],
    content: {
      hookLines: ["Monday", "morning", "admin?"], hookAccent: ["admin?"],
      beats: [
        { word: "Tagged.", title: VC.rules, screen: "rulesStrip", crop: [0.03, 0.3, 0.7, 0.6] },
        { word: "Emailed.", title: VC.campaign, screen: "workflowStart", crop: [0.12, 0.06, 0.6, 0.66] },
        { word: "Reported.", title: VC.dashboard, screen: "dashboard", crop: [0, 0, 0.72, 0.62] },
      ],
      together: { line: VC.allin }, benefitLine: "Monday, handled.",
    },
    script: [
      say("hook", "Monday morning admin?"),
      say("b0", "New leads: tagged."),
      say("b1", "Subscribers: emailed."),
      say("b2", "Numbers: on one dashboard."),
      say("all", "Automatically."),
      say("cta", "Start free today."),
    ],
  }),

  // ───────────── SOFTWARE DEMO ─────────────
  brief({
    id: "auto-15-software-916-30", style: "software-business", aspect: "9:16", duration: 30, pal: "navy", voiceId: "am_michael", seed: 215,
    roles: ["hero", "rules", "emailFull"],
    content: {
      hookLines: ["Your leads go cold", "while you’re busy."], hookAccent: ["cold"],
      pain: { title: "Sound familiar?", accent: ["familiar?"], stamp: "MANUAL", points: ["Leads left untagged", "Follow-ups forgotten", "Emails sent late"] },
      revealLine: "Automation built into your platform.", revealClick: [0.39, 0.049],
      features: [SW.rules, SW.email, SW.funnel],
      benefitLine: "Stay busy. Stay in touch.", benefitAccent: ["touch."],
    },
    script: [
      say("hook", "Your leads go cold while you’re busy doing the actual work."),
      say("pain", "Untagged leads. Forgotten follow-ups. Emails sent too late."),
      say("reveal", "Systeme.io puts automation inside your platform."),
      say("f0", "Rules tag every new subscriber automatically."),
      say("f1", "The visual editor turns your follow-up into a polished email."),
      say("f2", "And funnels turn interest into orders."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-16-software-169-15", style: "software-business", aspect: "16:9", duration: 15, pal: "teal", voiceId: "bf_emma", seed: 216,
    roles: ["hero", "rules"],
    content: {
      hookLines: ["New subscriber.", "No welcome."], hookAccent: ["no"],
      pain: { title: "What happens next:", accent: ["next:"], stamp: "MANUAL", points: ["Welcome sent days later", "Interest already gone"] },
      revealLine: "Automation built into your platform.", revealClick: [0.39, 0.049],
      features: [SW.rules],
      benefitLine: "Tagged on arrival. Every time.", benefitAccent: ["arrival."],
    },
    script: [
      say("hook", "New subscriber. No welcome. Awkward."),
      say("pain", "By the time you remember, they’ve moved on."),
      say("f0", "Systeme.io tags every new subscriber the moment they opt in."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-17-software-11-30", style: "software-business", aspect: "1:1", duration: 30, pal: "indigo", voiceId: "af_sky", seed: 217,
    roles: ["hero", "rules", "emailFull"],
    content: {
      hookLines: ["Selling a course shouldn’t", "feel like a call centre."], hookAccent: ["call"],
      pain: { title: "Every new student means:", accent: ["every"], stamp: "MANUAL", points: ["Confirm the order", "Send the details", "Tag them as a customer"] },
      revealLine: "The whole journey, connected.", revealClick: [0.39, 0.049],
      features: [SW.funnel, SW.rules, SW.email],
      benefitLine: "Teach. Let the system handle the rest.", benefitAccent: ["rest."],
    },
    script: [
      say("hook", "Selling a course shouldn’t feel like running a call centre."),
      say("pain", "Confirm the order. Send the details. Tag the student. Repeat."),
      say("reveal", "Systeme.io connects the whole journey."),
      say("f0", "A sales funnel takes the order,"),
      say("f1", "an automation rule tags the new lead,"),
      say("f2", "and your emails come together in a visual editor."),
      say("cta", "Start free today."),
    ],
  }),

  // ───────────── CINEMATIC ─────────────
  brief({
    id: "auto-18-cinematic-916-30", style: "cinematic", aspect: "9:16", duration: 30, pal: "gold", voiceId: "bm_george", speed: 0.95, mood: "calm", seed: 218,
    roles: ["workflowStart", "workflowDecision", "rules"],
    content: {
      hookLines: ["It’s 2 a.m.", "Your business is still awake."], hookAccent: ["awake."], hookSub: "So are you",
      problem: { lines: ["Unanswered sign-ups.", "Untagged leads.", "Follow-ups on a sticky note."] },
      revealLine: VC.allin,
      features: [
        { screen: "workflowStart", title: VC.campaignShort, text: "Someone subscribes; the campaign starts." },
        { screen: "workflowDecision", title: VC.decision, text: "Buyers and prospects take different paths." },
        { screen: "rules", title: VC.rules, text: "Every new lead tagged on arrival." },
      ],
      benefitLine: "Let your business run while you sleep.", benefitAccent: ["sleep."],
    },
    script: [
      say("hook", "It’s 2 a.m. Your business is still awake. And so are you.", { text: "It’s two A M. Your business is still awake. And so are you." }),
      say("problem", "Unanswered sign-ups. Untagged leads."),
      say("reveal", "Systeme.io takes the night shift."),
      say("f0", "Workflows add new subscribers to your email campaign."),
      say("f1", "Decisions send buyers and prospects down different paths."),
      say("f2", "And rules tag every new lead automatically."),
      say("cta", "Get some sleep. Start free today."),
    ],
  }),

  // ───────────── MOTION GRAPHICS ─────────────
  brief({
    id: "auto-19-motion-916-15", style: "motion-graphics", aspect: "9:16", duration: 15, pal: "lime", voiceId: "am_adam", seed: 219, roles: [],
    content: {
      hook: { lines: ["Copy. Paste.", "Repeat."], accent: ["repeat."] },
      problem: { title: "Your day, on repeat:", points: ["Copy the new lead", "Paste into the sheet", "Send the email by hand"] },
      solution: { kicker: "Systeme.io", line: "Automate the repetitive.", accent: ["repetitive."], sub: VC.workflow },
      benefitsTitle: "Set it", benefitsAccent: "once.",
      benefits: [
        { icon: "bolt", title: VC.rules, text: "Tagged on arrival." },
        { icon: "mail", title: VC.campaign, text: "Straight into your campaign." },
        { icon: "clock", title: VC.delay, text: "Follow-up on schedule." },
      ],
      closing: "Copy-paste, retired.", closingAccent: ["retired."],
    },
    script: [
      say("hook", "Copy. Paste. Repeat."),
      say("problem", "If that’s your whole day, something’s off."),
      say("solution", "Systeme.io automates the repetitive part:"),
      say("benefits", "tagging, emails and follow-ups."),
      say("cta", "Start free today."),
    ],
  }),
  brief({
    id: "auto-20-motion-169-30", style: "motion-graphics", aspect: "16:9", duration: 30, pal: "navy", voiceId: "am_michael", seed: 220, roles: [],
    content: {
      hook: { lines: ["Busy isn’t the same", "as productive."], accent: ["productive."] },
      problem: { title: "Where the hours go:", points: ["Manual data entry", "Chasing follow-ups", "One email at a time"] },
      solution: { kicker: "Systeme.io", line: "Put the busywork on autopilot.", accent: ["autopilot."], sub: VC.allin },
      benefitsTitle: "Automation that", benefitsAccent: "works for you.",
      benefits: [
        { icon: "bolt", title: VC.trigger, text: "Starts the moment someone subscribes." },
        { icon: "clock", title: VC.delay, text: "Follow up on your schedule." },
        { icon: "target", title: VC.goal, text: "Know who bought." },
      ],
      closing: "Less busy. More business.", closingAccent: ["business."],
    },
    script: [
      say("hook", "Busy isn’t the same as productive."),
      say("problem", "Data entry, chasing follow-ups, sending emails one by one. That’s where the hours go."),
      say("solution", "Systeme.io puts the busywork on autopilot."),
      say("benefits", "Workflows start when someone subscribes, follow up on your schedule, and track who bought."),
      say("cta", "Less busy. More business. Start free today."),
    ],
  }),
];
