// Systeme.io affiliate campaign #3: 30 short vertical films with the expressive voice and 3D worlds.
// Each film is one moment people recognise, then the Systeme.io screen that takes the job over.
// Rules kept: a tour only names what the advertiser's own screenshot shows (see SCREENS); no testimonials, prices, earnings,
// time saved or results. The comic details of the first half are the viewer's situation, not claims about the product.
// Make them:  node scripts/film-batch.mjs campaigns/systeme-io-films.mjs [--only film-01,film-02]
export const name = "systeme-io-films";
export const brand = { name: "Systeme.io", cta: "Start free today", url: "systeme.io", affiliate: true, disclosure: { text: "Independent affiliate ad. I may earn a commission at no extra cost to you.", tag: "Ad · Affiliate" } };
const P = {
  electric: ["#0B1020", "#F4F8FF", "#2563EB", "#12B5E5"], coral: ["#1B1020", "#FFF6F1", "#F43F5E", "#FB923C"], lime: ["#0C1A12", "#F3FAEE", "#16A34A", "#84CC16"], grape: ["#160F2E", "#F6F3FF", "#7C3AED", "#D946EF"],
  sunset: ["#1A1033", "#FFF7ED", "#EA580C", "#F59E0B"], ocean: ["#06202A", "#EEF8FA", "#0E7490", "#22D3EE"], teal: ["#081A1F", "#EEF6F5", "#0F766E", "#2DD4BF"], indigo: ["#120F2E", "#F4F3FB", "#4F46E5", "#A855F7"], ruby: ["#1F0A14", "#FFF5F7", "#BE123C", "#F472B6"], royal: ["#0A1233", "#F3F6FF", "#1D4ED8", "#8B5CF6"],
};
// where each thing stands on the advertiser's screenshots: [left, top, width, height] from 0 to 1
const at = (asset, kicker, lines, boxes) => ({ asset, kicker, lines, boxes }), SCREENS = {
  rules: ["assets/user/systeme/rules-full.png", { trigger: [0.045, 0.355, 0.24, 0.09], tag: [0.333, 0.355, 0.14, 0.09], active: [0.625, 0.355, 0.085, 0.09] }],
  start: ["assets/user/systeme/workflow-start.png", { trigger: [0.14, 0.085, 0.57, 0.285], campaign: [0.14, 0.53, 0.57, 0.19] }],
  paths: ["assets/user/systeme/workflow-decision.png", { wait: [0.275, 0.08, 0.43, 0.09], goal: [0.275, 0.3, 0.43, 0.235], decision: [0.275, 0.665, 0.43, 0.135], yes: [0.185, 0.87, 0.1, 0.06], no: [0.7, 0.87, 0.1, 0.06] }],
  funnel: ["assets/user/systeme/funnel.png", { order: [0.053, 0.315, 0.214, 0.09], thanks: [0.053, 0.405, 0.214, 0.09], template: [0.31, 0.3, 0.315, 0.39], menu: [0.07, 0.015, 0.48, 0.07] }],
  courses: ["assets/user/systeme/courses.png", { course: [0.157, 0.49, 0.675, 0.44], students: [0.63, 0.262, 0.185, 0.1] }],
  email: ["assets/user/systeme/email.png", { words: [0.28, 0.39, 0.43, 0.32], button: [0.4, 0.72, 0.18, 0.09], devices: [0.68, 0.015, 0.07, 0.065] }],
};
const pile = (world, kicker, lines, items, say, tone, more = {}) => ({ type: "alerts", world, dur: 3.2, kicker, lines, accent: [lines.at(-1).split(" ").at(-1)], items: items.map((x) => (typeof x === "string" ? { title: x, icon: "mail" } : { title: x[0], text: x[1], icon: x[2] || "mail" })), say, tone, ...more });
const big = (world, lines, say, tone, more = {}) => ({ type: "title", world, big: true, dur: 1.8, lines, say, tone, accent: [lines.at(-1).split(" ").at(-1)], ...more });
/** parts: [box, title, cue] */
const show = (asset, lines, parts, say, more = {}) => ({ type: "screen", world: "studio", asset, dur: 1.7 + 0.8 * parts.length, kicker: "Inside Systeme.io", lines, parts: parts.map(([b, title, cue]) => ({ title, cue, box: SCREENS[asset][1][b] })), say, ...more });
const done = (world, lines, items, say, tone = "warm") => pile(world, undefined, lines, items.map((t, i) => [t, undefined, i % 2 ? "mail" : "check"]), say, tone, { done: "Automated" });
const end = (world, lines, say, tone = "excited") => ({ type: "cta", world, dur: 3.4, lines, accent: [lines.at(-1).split(" ").at(-1)], say: `${say} Start free today!`, tone });
const cuts = [["flash", 0.3], ["zoom", 0.4], ["flash", 0.3], ["dissolve", 0.5], ["zoom", 0.4], ["flash", 0.3]];
const film = (n, title, pal, mood, voice, scenes) => ({ id: `film-${String(n).padStart(2, "0")}`, title, colors: P[pal], film: { voice: `cx_${voice}`, tone: "natural", mood, assets: [...new Set(scenes.map((s) => s.asset).filter(Boolean))].map((role) => ({ role, path: SCREENS[role][0] })), claims: [...new Set(scenes.flatMap((s) => (s.parts || []).map((p) => p.title)))], scenes: scenes.map((s, i) => ({ id: `s${i + 1}`, seed: n * 17 + i * 5, ...(i ? { in: cuts[(n + i) % cuts.length][0], inFor: cuts[(n + i) % cuts.length][1] } : {}), ...s })) } });
const TAG = [["trigger", "Someone subscribes", "someone subscribes"], ["tag", "Tagged: New Lead", "tag"], ["active", "Always active", "every"]], CAMPAIGN = [["trigger", "They fill in your form", "form"], ["campaign", "Added to your campaign", "campaign"]];

export const films = [
  film(1, "Cold coffee", "coral", "confident", "lively", [
    pile("city", "9:14 AM", ["Your coffee", "is cold. Again."], ["New subscriber", "Tag this lead", "New subscriber", "Update the list", "New subscriber", "Tag that one too"], "Your coffee's cold. Again! Because the leads... keep coming.", "excited"),
    big("tunnel", ["Tag. Type.", "Repeat."], "Tag. Type. Repeat.", "serious"),
    show("rules", ["One rule."], TAG, "In Systeme.io, when someone subscribes, a rule adds the tag, every time."),
    big("sunrise", ["Drink it", "while it’s hot."], "So go on. Drink it while it's hot.", "warm"),
    end("studio", ["Less typing.", "More coffee."], "Less typing. More coffee.")]),
  film(2, "Friday, 5:59", "sunset", "bright", "lively", [
    pile("sunrise", "Friday, 5:59 PM", ["Laptop closed.", "Almost."], ["New subscriber", "New subscriber", "New subscriber", "New subscriber"], "Friday. Five fifty-nine. And then... ping.", "natural"),
    big("tunnel", ["There goes", "the weekend?"], "There goes the weekend?", "excited"),
    show("start", ["Let it run."], CAMPAIGN, "Not this time. They fill in your form, and Systeme.io adds them to your email campaign."),
    done("sunrise", ["You were", "already gone."], ["Saturday’s sign-up", "Sunday’s sign-up", "Monday’s sign-up"], "And you? You were already gone."),
    end("studio", ["Take the", "weekend."], "Take the weekend.")]),
  film(3, "The sticky note", "lime", "bright", "standard", [
    pile("studio", "Your lead system", ["Is that...", "a sticky note?"], [["Call Anna??", "Sticky note", "clock"], ["Who is Ben", "Back of a receipt", "clock"], ["IMPORTANT", "No name on it", "clock"], ["Email the guy", "Which guy?", "clock"], ["Follow up!!", "Lost behind the desk", "clock"]], "Is that... a sticky note? Is that where your leads live?", "excited"),
    big("tunnel", ["Notes fall", "off walls."], "Notes fall off walls.", "serious"),
    show("rules", ["Tags don’t."], TAG, "In Systeme.io, someone subscribes, and a rule adds the tag, every time."),
    end("sunrise", ["Unstick", "your business."], "Unstick your business.")]),
  film(4, "Which Tuesday?", "indigo", "confident", "lively", [
    big("city", ["“I’ll follow up", "Tuesday.”"], "I'll follow up Tuesday.", "confident"),
    pile("terrain", "Three Tuesdays later", ["Which", "Tuesday?"], [["Follow up", "Overdue", "clock"], ["Follow up", "Overdue", "clock"], ["Follow up", "Very overdue", "clock"], ["Follow up", "Please", "clock"]], "Um... which Tuesday?", "excited"),
    show("paths", ["Let it wait", "for you."], [["wait", "Waits 7 days", "waits"], ["decision", "Checks the tag", "checks"]], "In Systeme.io, a workflow waits seven days, then checks the tag, and carries on."),
    end("studio", ["Follow-ups,", "remembered."], "You don't have to remember.")]),
  film(5, "Sunday night", "grape", "calm", "lively", [
    pile("aurora", "Sunday, 9:30 PM", ["The movie’s on.", "You’re not."], [["Add new sign-ups", "Before Monday", "clock"], ["Tag the new leads", "Before Monday", "clock"], ["Send the welcome", "Before Monday", "clock"], ["Check the list again", "Just in case", "clock"]], "Sunday night. The movie's on... and you're doing admin.", "warm"),
    show("start", ["Set it once."], CAMPAIGN, "What if they filled in a form, and went straight into your campaign?"),
    big("sunrise", ["Press play."], "That's Systeme.io. So... press play.", "warm"),
    end("studio", ["Get your", "Sundays back."], "Take your Sunday back.")]),
  film(6, "Oops, sent to all", "ruby", "confident", "lively", [
    big("tunnel", ["Send to:", "everyone."], "Send to... everyone.", "serious"),
    pile("city", "Two minutes later", ["Oh no."], [["I bought this yesterday?", "Reply"], ["Didn’t I already pay?", "Reply"], ["Is this for me?", "Reply"], ["Um, hello?", "Reply"], ["I’m already a customer", "Reply"]], "Oh no. Half of them already bought it!", "excited"),
    show("paths", ["Two paths."], [["decision", "Is it a customer?", "customer"], ["yes", "Yes: one path", "yes"], ["no", "No: another", "no"]], "In Systeme.io, a workflow asks: customer? If yes, one path. If no, another."),
    end("studio", ["Right message.", "Right person."], "Stop pitching your own customers.")]),
  film(7, "leads_final_v7", "ocean", "bright", "standard", [
    pile("studio", "Your desktop", ["Which one is", "the real list?"], [["leads.xlsx", "Old?", "clock"], ["leads_final.xlsx", "Not final", "clock"], ["leads_final_v2.xlsx", "Also not final", "clock"], ["leads_final_v7.xlsx", "Maybe?", "clock"], ["leads_REAL_final.xlsx", "Send help", "clock"]], "Leads final. Leads final, version seven. Leads... real final?", "excited"),
    big("tunnel", ["Final.", "Final. Final."], "Which one is it?", "serious"),
    show("rules", ["One place."], TAG, "In Systeme.io, someone subscribes, and gets a tag, every time. No files."),
    end("sunrise", ["Close the", "spreadsheet."], "Close the spreadsheet.")]),
  film(8, "How do I pay?", "teal", "bright", "lively", [
    pile("city", "Direct messages", ["They all want", "to pay you."], [["How do I pay?", "Message", "mail"], ["Hi, how can I order?", "Message", "mail"], ["Where’s the link?", "Message", "mail"], ["Still available?", "Message", "mail"], ["Hello?", "Message", "mail"], ["Hello??", "Message", "mail"]], "How do I pay? How do I order? Hello? Hello?!", "excited"),
    big("tunnel", ["You’re not", "a checkout."], "You are not a checkout page.", "serious"),
    show("funnel", ["This is."], [["order", "An order form", "order form"], ["thanks", "A thank-you page", "thank you"]], "This is. In Systeme.io: an order form, and a thank you page, in one funnel."),
    end("sunrise", ["Send a link.", "Not an essay."], "Send one link.")]),
  film(9, "Can you resend it?", "royal", "confident", "standard", [
    pile("studio", "Your students", ["“Can you send", "the link again?”"], [["Lost the link, sorry", "Student", "mail"], ["Which lesson is next?", "Student", "mail"], ["Is there a password?", "Student", "mail"], ["Can you resend it?", "Student", "mail"], ["It’s me again", "Student", "mail"]], "Can you send me the link again? Sorry... one more time?", "excited"),
    big("tunnel", ["You teach.", "You don’t resend."], "You're a teacher. Not a link machine.", "confident"),
    show("courses", ["Give it", "a home."], [["course", "Your course", "course"], ["students", "Your students", "students"]], "In Systeme.io, your course has a home, and your students are on it."),
    end("sunrise", ["Teach more.", "Resend less."], "Teach more. Resend less.")]),
  film(10, "The blinking cursor", "sunset", "calm", "lively", [
    big("aurora", ["Dear", "subscriber..."], "Dear subscriber...", "serious"),
    pile("aurora", "Two hours later", ["Still the", "first line."], [["Draft 1", "Deleted", "clock"], ["Draft 2", "Too long", "clock"], ["Draft 3", "Looks odd", "clock"], ["Draft 4", "Same as draft 1", "clock"]], "Two hours later... still the first line.", "warm"),
    show("email", ["Build it", "in blocks."], [["words", "Your words", "words"], ["button", "Your button", "button"]], "In Systeme.io you design it on screen. Your words. Your button. Done."),
    end("studio", ["Hit send.", "Go outside."], "Hit send. Go outside.")]),
  film(11, "Not a robot", "electric", "confident", "lively", [
    big("city", ["I am not", "a robot."], "You are not a robot.", "confident"),
    pile("tunnel", "And yet", ["So why work", "like one?"], ["Copy the name", "Paste the name", "Copy the email", "Paste the email", "Copy the name", "Paste the name", "Beep boop"], "So why... are you working like one?", "excited"),
    show("rules", ["Give it to", "the rule."], TAG, "Let Systeme.io do it. Someone subscribes, and the rule adds a tag, every time."),
    end("sunrise", ["Be the human."], "You be the human.")]),
  film(12, "Beach laptop", "ocean", "bright", "lively", [
    pile("sunrise", "Day 2 of your holiday", ["Sun. Sea.", "Spreadsheet."], ["New subscriber", "New subscriber", ["Sand in keyboard", "Reminder", "clock"], "New subscriber", "New subscriber"], "Sun. Sea... spreadsheet?", "excited"),
    big("tunnel", ["Who packed", "the laptop?"], "Who packed the laptop?", "serious"),
    show("start", ["Leave it", "at home."], CAMPAIGN, "In Systeme.io, they fill in your form, and join your campaign. Without you."),
    end("sunrise", ["Pack light."], "Pack light.")]),
  film(13, "One more email", "grape", "calm", "standard", [
    big("aurora", ["“One more", "email.”"], "Just... one more email.", "warm"),
    pile("aurora", "8:05 PM", ["Story time", "is waiting."], [["Welcome email", "To write", "clock"], ["Welcome email", "Same one", "clock"], ["Welcome email", "Still the same", "clock"], ["Welcome email", "Again", "clock"]], "The same welcome email. Again. And story time... is waiting.", "warm"),
    show("start", ["Set it", "up once."], CAMPAIGN, "In Systeme.io, they fill in your form, and the campaign takes it from there."),
    end("sunrise", ["Read the story."], "Go and read the story.", "warm")]),
  film(14, "Goldfish", "teal", "bright", "lively", [
    big("studio", ["Remember that", "lead? Monday?"], "Remember that lead? From Monday?", "natural"),
    big("tunnel", ["Neither", "do we."], "No? Neither do we.", "excited"),
    pile("city", "Somewhere in your inbox", ["Someone", "said yes."], [["Yes, I’m interested!", "Monday"], ["Hi, following up", "Wednesday"], ["Still there?", "Friday"], ["Never mind", "Today"]], "Somewhere in there, someone said yes.", "serious"),
    show("rules", ["Tag it. Find it."], TAG, "In Systeme.io, when someone subscribes, a rule adds the tag, every time."),
    end("sunrise", ["Memory", "not required."], "No memory required.")]),
  film(15, "Twenty-seven tabs", "royal", "confident", "lively", [
    pile("city", "Your browser", ["27 tabs", "open."], [["Email tool", "Tab 4", "clock"], ["Page builder", "Tab 9", "clock"], ["Course site", "Tab 15", "clock"], ["Order form", "Tab 21", "clock"], ["Password reset", "Tab 26", "clock"], ["How to focus", "Tab 27", "clock"]], "Twenty-seven tabs. And the music... is coming from one of them.", "excited"),
    big("tunnel", ["Close. Them.", "All."], "Close. Them. All.", "serious"),
    show("funnel", ["One menu."], [["menu", "Sites, emails, automations, sales", "sites"], ["order", "Your funnel’s steps", "funnel"]], "In Systeme.io, sites, emails, automations and sales share one menu. With your funnel right there."),
    end("sunrise", ["One tab", "to go, please."], "One tab is plenty.")]),
  film(16, "The unpaid intern", "coral", "bright", "lively", [
    big("studio", ["Meet your", "unpaid intern."], "Meet your unpaid intern.", "confident"),
    pile("city", "Name tag: You", ["It’s you."], [["Type in new leads", "Every morning", "clock"], ["Add them to the list", "Every lunch", "clock"], ["Tag them by hand", "Every evening", "clock"], ["Make the coffee", "Always", "clock"]], "Types the leads. Tags the leads. Makes the coffee. It's... you.", "excited"),
    show("rules", ["Hire a rule."], TAG, "So hire a rule. In Systeme.io, someone subscribes, and gets a tag, every time."),
    end("sunrise", ["Promote", "yourself."], "Time to promote yourself.")]),
  film(17, "Webinar night", "indigo", "confident", "standard", [
    pile("city", "Your webinar just ended", ["Great show!", "Now what?"], ["New subscriber", "New subscriber", "New subscriber", "New subscriber", "New subscriber", "New subscriber", "New subscriber"], "Great webinar! Look at all those sign-ups. Now... what?", "excited"),
    big("tunnel", ["Now", "you follow up."], "Now, you follow up. With all of them.", "serious"),
    show("start", ["Or it does."], CAMPAIGN, "Or, they fill in your form, and Systeme.io puts them in your campaign."),
    end("sunrise", ["Take a bow."], "You take a bow.")]),
  film(18, "You ghosted them", "ruby", "calm", "lively", [
    pile("aurora", "Seen", ["You ghosted", "a lead."], [["Hi! I’m interested", "Day 1"], ["Any news?", "Day 4"], ["Hello?", "Day 9"], ["OK, bye", "Day 20"]], "You ghosted someone. Not a date... a lead.", "warm"),
    big("tunnel", ["Not on", "purpose."], "Not on purpose. You just got busy.", "natural"),
    show("paths", ["It never", "forgets."], [["wait", "Waits 7 days", "waits"], ["goal", "Looks for a purchase", "looks"]], "In Systeme.io, a workflow waits seven days, then looks for the purchase you set as a goal."),
    end("sunrise", ["Say hi", "again."], "Go on. Say hi again.")]),
  film(19, "The wrong welcome", "teal", "confident", "standard", [
    big("city", ["“Hi, stranger!”"], "Hi, stranger! Want to try our product?", "excited"),
    pile("studio", "Your loyal customer", ["She bought it", "last week."], [["Order received", "Last week", "check"], ["Thanks for buying!", "Last week", "check"], ["Hi, stranger!", "Today"]], "Um. She bought it... last week.", "warm"),
    show("paths", ["Know who’s", "who."], [["goal", "Goal: a purchase", "purchase"], ["decision", "Checks the customer tag", "tag"]], "In Systeme.io, a purchase can be a goal, and a tag decides which path comes next."),
    end("sunrise", ["Greet them", "like you know."], "Greet people like you know them.")]),
  film(20, "Snooze", "sunset", "bright", "lively", [
    pile("sunrise", "Monday, 6:30 AM", ["Snooze."], [["Export the list", "Monday admin", "clock"], ["Tag new leads", "Monday admin", "clock"], ["Paste into email tool", "Monday admin", "clock"], ["Snooze", "Snooze", "clock"], ["Snooze", "Snooze", "clock"]], "Monday. Export the list, tag the leads... snooze.", "warm"),
    big("tunnel", ["What if Monday", "was done?"], "What if Monday's admin was already done?", "excited"),
    show("rules", ["While you", "snoozed."], TAG, "In Systeme.io, someone subscribes, and gets a tag, every time."),
    end("sunrise", ["Five more", "minutes."], "Five more minutes. Go on.", "warm")]),
  film(21, "Order, then silence", "lime", "calm", "lively", [
    big("sunrise", ["Someone just", "ordered!"], "Someone just ordered!", "excited"),
    pile("aurora", "Then", ["...silence."], [["Did it go through?", "Customer"], ["Did you get my order?", "Customer"], ["Hello?", "Customer"], ["Is this real?", "Customer"]], "And then... silence. Did it go through? Hello?", "serious"),
    show("funnel", ["Say thanks."], [["order", "First, the order form", "order form"], ["thanks", "Then, the thank-you page", "thank you"]], "In Systeme.io, a funnel has an order form, and right after it, a thank you page."),
    end("studio", ["Say thank you."], "Thank them. Every one.", "warm")]),
  film(22, "Looks great on mine", "electric", "bright", "standard", [
    big("studio", ["Looks great", "on my screen."], "It looks great on my screen!", "confident"),
    pile("city", "On everyone’s phone", ["Everyone else:"], [["Why is it so tiny?", "Reply"], ["Where’s the button?", "Reply"], ["Is it upside down?", "Reply"], ["I can see one letter", "Reply"]], "Everyone else? Where's the button? Why can I only see one letter?", "excited"),
    show("email", ["Check first."], [["devices", "Computer or phone view", "phone"], ["button", "There’s the button", "button"]], "In Systeme.io, switch to the phone view, and see your button before you send."),
    end("sunrise", ["Look, then send."], "Look first. Then send.")]),
  film(23, "Launch week", "coral", "confident", "lively", [
    pile("tunnel", "Launch day", ["Ten jobs.", "Two hands."], [["Order page", "Not ready", "clock"], ["Thank-you page", "Forgot", "clock"], ["Tag the sign-ups", "Later", "clock"], ["Answer messages", "All of them", "clock"], ["Breathe", "Optional", "clock"]], "Launch day. Ten jobs... two hands.", "excited"),
    show("funnel", ["Pages first."], [["template", "Start from a template", "template"], ["order", "Your order form", "order form"]], "In Systeme.io, start from a template, and your order form takes shape."),
    show("rules", ["Then the leads."], TAG.slice(0, 2), "Someone subscribes? A rule adds the tag.", { seed: 401 }),
    end("sunrise", ["Launch.", "Then breathe."], "Launch. Then breathe.")]),
  film(24, "Freelancer’s paradox", "indigo", "bright", "standard", [
    big("city", ["Client work:", "perfect."], "Client work? Perfect.", "confident"),
    pile("terrain", "Your own marketing", ["Yours?", "Next month."], [["My own newsletter", "Next month", "clock"], ["My own follow-ups", "Next month", "clock"], ["My own website", "Next year", "clock"]], "Your own marketing? Next month. Again.", "warm"),
    show("start", ["Your turn."], CAMPAIGN, "In Systeme.io, someone fills in your form, and joins your own campaign."),
    end("sunrise", ["Be your own", "client."], "Be your own client, for once.")]),
  film(25, "Between sessions", "teal", "calm", "lively", [
    pile("sunrise", "11:55 to 12:00", ["Five minutes", "to breathe."], [["Reply to new lead", "11:55", "clock"], ["Add to the list", "11:56", "clock"], ["Send welcome", "11:58", "clock"], ["Next session", "12:00", "clock"]], "Five minutes between sessions. To breathe? No... to type.", "warm"),
    show("start", ["Let it type."], CAMPAIGN, "In Systeme.io, a new client fills in your form, and joins your email campaign."),
    big("aurora", ["Breathe in."], "Now... breathe in.", "warm"),
    end("studio", ["Coach people.", "Not paperwork."], "Coach people. Not paperwork.")]),
  film(26, "Careful what you wish", "grape", "confident", "lively", [
    big("studio", ["“I want more", "subscribers!”"], "I want more subscribers!", "excited"),
    pile("tunnel", "Wish granted", ["Oh. Oh no."], ["New subscriber", "New subscriber", "New subscriber", "New subscriber", "New subscriber", "New subscriber", "New subscriber", "New subscriber"], "Oh. Oh no. That's... a lot of typing.", "serious"),
    show("rules", ["Bring them on."], TAG, "Bring them on. In Systeme.io, someone subscribes, and gets a tag, every time."),
    end("sunrise", ["Wish bigger."], "So go ahead. Wish bigger.")]),
  film(27, "Did it send?", "ruby", "confident", "standard", [
    big("aurora", ["Did it", "send?"], "It's two in the morning. Did it send?", "serious"),
    pile("city", "2:07 AM", ["Better check.", "Again."], [["Check the welcome email", "Checked", "clock"], ["Check it again", "Checked", "clock"], ["Check one more time", "Checking", "clock"], ["Check if you locked the door", "Oh no", "clock"]], "Better check. And again. And... did you lock the door?", "excited"),
    show("start", ["See the plan."], CAMPAIGN, "In Systeme.io you can see it. They fill in the form. They join the campaign."),
    end("sunrise", ["Now go", "to sleep."], "Now go to sleep.", "warm")]),
  film(28, "Hello from 3 AM", "royal", "calm", "lively", [
    big("city", ["Someone signed", "up at 3 AM."], "Someone signed up at three in the morning.", "natural"),
    big("aurora", ["You were", "asleep."], "You were asleep. Good!", "warm"),
    show("rules", ["The rule", "wasn’t."], TAG, "Your rule wasn't. In Systeme.io, someone subscribes, and gets a tag, every time."),
    show("start", ["Nor was", "the workflow."], [["campaign", "Added to your campaign", "campaign"]], "And a workflow adds them to your campaign.", { seed: 402 }),
    end("sunrise", ["Good night."], "Good night.", "warm")]),
  film(29, "The whole company", "electric", "bright", "lively", [
    pile("studio", "Staff meeting", ["Everyone’s", "here. It’s you."], [["Head of Sales", "You", "check"], ["Head of Email", "You", "check"], ["Head of Admin", "Also you", "check"], ["Head of Coffee", "Still you", "check"]], "Sales? You. Email? You. Admin? Also... you.", "excited"),
    big("tunnel", ["Fire one", "of them."], "Time to let one of them go.", "serious"),
    show("rules", ["Goodbye,", "admin."], TAG, "Goodbye, admin. In Systeme.io, someone subscribes, and gets a tag, every time."),
    end("sunrise", ["Small team.", "Big energy."], "Small team. Big energy.")]),
  film(30, "The list that shrinks", "lime", "bright", "lively", [
    pile("terrain", "To-do list", ["You tick one.", "Two appear."], [["Tag the new lead", "To do", "clock"], ["Add to the campaign", "To do", "clock"], ["Tag the next one", "To do", "clock"], ["Add that one too", "To do", "clock"], ["Buy a longer notepad", "To do", "clock"]], "You tick one off... and two more appear!", "excited"),
    show("start", ["Hand it over."], CAMPAIGN, "Hand it over. They fill in your form, and Systeme.io adds them to your campaign."),
    done("sunrise", ["Look at", "that list."], ["Tag the new lead", "Add to the campaign", "Tag the next one", "Add that one too"], "Now look at that list."),
    end("studio", ["Tick. Tick.", "Done."], "Tick, tick, done.")]),
];
