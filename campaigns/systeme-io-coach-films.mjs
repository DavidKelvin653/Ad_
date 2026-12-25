// Systeme.io affiliate campaign #4: 8 short vertical films for one group only, coaches and teachers selling their first course.
// Every film ends on the free checklist (assets/offers/first-course-checklist, made with scripts/offer-pdf.mjs), so the checklist
// must really be handed out, free, on the page the ad leads to. The affiliate link stands on the checklist, not in the films.
// Same rules as systeme-io-films.mjs: a tour only names what the screenshot shows; no testimonials, prices, earnings or results.
// Make them:  node scripts/film-batch.mjs campaigns/systeme-io-coach-films.mjs [--only coach-01,coach-02]
import { SCREENS, big, pile, show, film, brand as base } from "./systeme-io-films.mjs";

export const name = "systeme-io-coach-films";
export const brand = { ...base, name: "First Course Checklist", cta: "Get the free checklist", url: undefined };
SCREENS.checklist = ["assets/offers/first-course-checklist/preview.png", { count: [0.755, 0.145, 0.166, 0.165], first: [0.045, 0.39, 0.451, 0.495] }];
const sheet = (say = "I made you a free checklist. Twenty boxes, from idea to open doors.") => show("checklist", ["Start with", "this."], [["count", "20 boxes to tick", "twenty"], ["first", "Start with one problem", "idea"]], say, { kicker: "Free checklist", dur: 3.6 });
const end = (world, lines, say, tone = "excited") => ({ type: "cta", world, dur: 3.6, lines, accent: [lines.at(-1).split(" ").at(-1)], say: `${say} Get the free checklist!`, tone });
const coach = (n, ...rest) => ({ ...film(100 + n, ...rest), id: `coach-${String(n).padStart(2, "0")}` });
const HOME = [["course", "Your course", "course"], ["students", "Your students", "students"]], ORDER = [["order", "An order form", "order form"], ["thanks", "A thank-you page", "thank you"]];

export const films = [
  coach(1, "Module one, draft 47", "sunset", "bright", "lively", [
    pile("aurora", "Your course folder", ["Module one.", "Draft 47."], [["Module 1", "Draft 45", "clock"], ["Module 1", "Draft 46", "clock"], ["Module 1", "Draft 47", "clock"], ["Module 2", "Empty", "clock"]], "Module one. Draft forty-seven. Module two? Empty.", "excited"),
    big("tunnel", ["Done beats", "perfect."], "Done... beats perfect.", "serious"),
    sheet("Start small. Here's a free checklist. Twenty boxes, from idea to open doors."),
    end("sunrise", ["Finish the", "first one."], "Finish your first course.")]),
  coach(2, "Where’s the course?", "royal", "confident", "lively", [
    pile("city", "Your course lives in...", ["Here. And here.", "And there."], [["Videos", "A shared folder", "clock"], ["Worksheets", "Somewhere in email", "clock"], ["Lesson 3", "Your old phone", "clock"], ["The password", "Nobody knows", "clock"]], "Where's your course? Here. And here. And... on your old phone.", "excited"),
    show("courses", ["Give it", "one home."], HOME, "In Systeme.io, your course has a home, and your students are on it."),
    sheet("Moving in? Here's a free checklist. Twenty boxes, from idea to open doors."),
    end("studio", ["One course.", "One home."], "One course. One home.")]),
  coach(3, "The perfect logo", "coral", "bright", "standard", [
    pile("studio", "Week three", ["Still picking", "a logo?"], [["logo_blue.png", "Too blue", "clock"], ["logo_less_blue.png", "Not blue enough", "clock"], ["logo_final.png", "Not final", "clock"], ["Order page", "Not started", "clock"]], "Week three. You have nine logos... and no way to buy.", "excited"),
    big("tunnel", ["Nobody buys", "a logo."], "Nobody came for the logo.", "serious"),
    show("funnel", ["Build this", "instead."], ORDER, "Build this first. In Systeme.io: an order form, and a thank you page."),
    sheet(),
    end("sunrise", ["Logo later.", "Course first."], "Logo later. Course first.")]),
  coach(4, "Monday, Tuesday, Wednesday", "teal", "confident", "lively", [
    pile("terrain", "This week’s calls", ["Same advice.", "Five times."], [["Client call", "You explain it", "clock"], ["Client call", "You explain it again", "clock"], ["Client call", "Again", "clock"], ["Client call", "With hand gestures", "clock"], ["Client call", "From memory", "clock"]], "Monday, you explain it. Tuesday, you explain it. Wednesday... guess what?", "excited"),
    big("aurora", ["That’s", "a course."], "You know what that is? That's a course.", "warm"),
    show("courses", ["Record it."], HOME, "Record it once. In Systeme.io, your course gets a home, with your students on it."),
    sheet("Not sure where to start? Free checklist. Twenty boxes, from idea to open doors."),
    end("studio", ["Say it", "once."], "Say it once.")]),
  coach(5, "Great idea!", "lime", "bright", "lively", [
    pile("studio", "Everyone you told", ["“Great idea!", "Tell me when!”"], [["Love it! Tell me when", "Your friend"], ["I’d take that course", "Your client"], ["Is it out yet?", "Someone nice"], ["Remind me!", "Your cousin"]], "Great idea! Love it! Tell me when it's out!", "excited"),
    big("tunnel", ["Who said", "that again?"], "So... where did you write their names down?", "serious"),
    show("start", ["Start a list."], [["trigger", "They fill in your form", "form"], ["campaign", "Added to your campaign", "campaign"]], "In Systeme.io, they fill in your form, and join your email campaign."),
    sheet(),
    end("sunrise", ["Then", "tell them."], "Now you can tell them when.")]),
  coach(6, "She already bought it", "ruby", "confident", "standard", [
    big("city", ["“Last chance", "to join!”"], "Last chance to join my course!", "excited"),
    pile("city", "Your newest student", ["She joined", "yesterday."], [["I’m on lesson two?", "Reply"], ["Did my order fail?", "Reply"], ["Do I pay twice?", "Reply"]], "She joined yesterday. Now she's worried.", "serious"),
    show("paths", ["Know who’s", "who."], [["decision", "Is she a customer?", "customer"], ["yes", "Yes: one path", "yes"], ["no", "No: another", "no"]], "In Systeme.io, a workflow asks: customer? If yes, one path. If no, another."),
    sheet("It's on the free checklist. Twenty boxes, from idea to open doors."),
    end("studio", ["Welcome her.", "Don’t sell her."], "Welcome your students.", "warm")]),
  coach(7, "Seven tools, one course", "grape", "confident", "lively", [
    pile("tunnel", "To sell one course", ["Seven tools.", "One course."], [["Page builder", "New password", "clock"], ["Email tool", "New password", "clock"], ["Video host", "New password", "clock"], ["Order form", "New password", "clock"], ["Password manager", "Forgot password", "clock"]], "Seven tools. For one course. And you forgot the password... to the password manager.", "excited"),
    show("funnel", ["One menu."], [["menu", "Sites, emails, automations, sales", "sites"], ["order", "Your order form", "order form"]], "In Systeme.io, sites, emails, automations and sales share one menu. There's your order form."),
    sheet("Here's the plan. A free checklist. Twenty boxes, from idea to open doors."),
    end("sunrise", ["Fewer logins.", "More lessons."], "Fewer logins. More lessons.")]),
  coach(8, "I teach. I don’t tech.", "electric", "calm", "lively", [
    big("aurora", ["I teach.", "I don’t tech."], "I teach. I don't... tech.", "confident"),
    pile("city", "Tonight’s homework", ["What is", "a DNS?"], [["What is a DNS", "Search", "clock"], ["Is DNS a disease", "Search", "clock"], ["How to undo everything", "Search", "clock"], ["Quiet jobs near me", "Search", "clock"]], "What is a D N S? Is it... contagious?", "excited"),
    show("funnel", ["Start from", "a template."], [["template", "Pick a template", "template"], ["order", "Your order form", "order form"]], "In Systeme.io, you start from a template. There's your order form."),
    sheet("And here's a free checklist. In plain words. Twenty boxes, from idea to open doors."),
    end("studio", ["You teach.", "Start there."], "You teach. Start there.", "warm")]),
];
