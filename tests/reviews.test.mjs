// Reviews: reasons, revision requests, comments at a moment, versions and comparison, history, notifications.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { studio, cleanUp, refused, PNG } from "./helpers.mjs";

let s, admin, editor, reviewer, pr, bid;
before(async () => {
  s = await studio(); admin = s.admin; editor = await s.as("editor", ["read", "render"]); reviewer = await s.as("client", ["read", "approve"]);
  const up = await editor.upload("a.png", PNG); pr = await editor.createProject({ name: "Launch", inputs: [up.path], aspects: ["1:1"], durations: [15], hooks: [{ lines: ["Stop chasing", "invoices"] }] }); bid = pr.briefIds[0];
});
after(cleanUp);
// stands in for a finished preview of the current version (real renders are covered in jobs and render tests)
async function rendered(pass = true) {
  const { id } = await editor.render(pr.id); await editor.cancel(id); await editor.wait(id, { intervalMs: 100 });
  const { version } = s.read("jobs").find((j) => j.id === id), file = `outputs/${bid}/preview.mp4`;
  fs.mkdirSync(path.join(s.ws, "outputs", bid), { recursive: true }); fs.writeFileSync(path.join(s.ws, file), version);
  s.edit("projects", (ps) => ps.map((p) => ({ ...p, renders: { [bid]: { quality: "preview", pass, video: file, version } } })));
}
test("turning a version down needs a reason and a reviewer; it locks the final until the project changes", async () => {
  await assert.rejects(reviewer.reject(pr.id, { note: "no" }), refused(409, /previews first/));
  await rendered();
  await assert.rejects(editor.requestChanges(pr.id, { reasons: ["hook"] }), refused(403));
  await assert.rejects(reviewer.reject(pr.id, {}), refused(400, /say why/)); await assert.rejects(reviewer.reject(pr.id, { reasons: ["constructor"] }), refused(400)); await assert.rejects(reviewer.reject(pr.id, { reasons: ["other"] }), refused(400, /needs a note/));
  const r = await reviewer.requestChanges(pr.id, { reasons: ["hook", "cta"], note: "Say who it is for" }); assert.deepEqual([r.status, r.by, r.versionNumber], ["changes_requested", "client", 1]);
  await assert.rejects(editor.render(pr.id, "final"), refused(409, /changes were requested.*Say who it is for/));
  const copy = await editor.createProject({ name: "Same again", inputs: pr.inputs, aspects: ["1:1"], durations: [15], hooks: pr.options.hooks });
  await assert.rejects(editor.render(copy.id, "final"), refused(409, /changes were requested/), "a copy of a turned-down video is turned down too");
  s.edit("projects", (ps) => ps.filter((p) => p.id !== copy.id));
  assert.ok((await editor.req("GET", "/api/dashboard")).next.some((a) => a.kind === "revise"));
  await assert.rejects(editor.updateProject(pr.id, { cta: pr.options.cta }), refused(409, /nothing changed/));
  await editor.updateProject(pr.id, { hooks: [{ lines: ["Freelancers:", "get paid on time"] }], note: "New opening" });
  const st = (await editor.project(pr.id)).approvalState; assert.deepEqual([st.turnedDown, st.problem, st.versionNumber], [false, null, 2]); assert.match(st.previews, /changed after/);
  await assert.rejects(admin.approve(pr.id), refused(409, /changed after/), "nobody has seen version 2");
});
test("comments sit at a moment of one version; only their author deletes them", async () => {
  await rendered();
  const c = await reviewer.comment(pr.id, { briefId: bid, time: 3.204, text: "Logo too small" }); assert.equal(c.time, 3.2);
  for (const b of [{ time: -1 }, { time: 99 }, { time: "3" }, { time: null }, { text: " " }, { briefId: "other" }]) await assert.rejects(reviewer.comment(pr.id, { briefId: bid, time: 1, text: "x", ...b }), refused(400));
  assert.equal((await editor.comments(pr.id))[0].versionNumber, 2); assert.equal((await editor.resolveComment(c.id)).resolvedBy, "editor"); assert.equal((await editor.resolveComment(c.id, false)).resolvedAt, null);
  await assert.rejects(editor.req("DELETE", `/api/comments/${c.id}`), refused(403)); await reviewer.req("DELETE", `/api/comments/${c.id}`); assert.equal((await editor.comments(pr.id)).length, 0);
});
test("versions compare in words; going back to an earlier content gets its old number; history tells the story", async () => {
  const d = await editor.compare(pr.id, 1, 2); assert.deepEqual(d.changes, [{ field: "hooks", label: "Opening", before: "Stop chasing invoices", after: "Freelancers: get paid on time" }]);
  await assert.rejects(editor.compare(pr.id, 1, 9), refused(404)); assert.equal((await editor.versions(pr.id)).length, 2);
  await reviewer.approve(pr.id); assert.equal((await editor.project(pr.id)).approvalState.approved, true);
  assert.deepEqual((await editor.history(pr.id)).map((h) => [h.type, h.by, h.number]).reverse(), [["created", "editor", 1], ["changes_requested", "client", 1], ["changed", "editor", 2], ["approved", "client", 2]]);
  await editor.updateProject(pr.id, { hooks: pr.options.hooks }); const back = await editor.project(pr.id); assert.deepEqual([back.approvalState.versionNumber, back.approvalState.turnedDown], [1, true], "the rejected content is still rejected");
});
test("notifications reach the people who can act, not the person who acted", async () => {
  const types = async (w) => (await w.notifications()).items.map((n) => n.type);
  assert.ok((await types(editor)).includes("changes_requested")); assert.ok(!(await types(reviewer)).includes("changes_requested"), "needs the render scope");
  const mine = (await reviewer.notifications()).items.find((n) => n.type === "comment"); assert.equal(mine.read, true, "your own comment is not news");
  assert.ok((await editor.notifications()).unread > 0); assert.equal((await editor.req("POST", "/api/notifications/read", {})).unread, 0); await assert.rejects(admin.req("GET", "/api/projects/nope/history"), refused(404));
});
