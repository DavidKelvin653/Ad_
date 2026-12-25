# Flows

A flow is a set of steps joined on a canvas: an idea goes in on the left, finished videos come out on the right. Build it once, change the idea, run it again. Flows run on this computer, need no account and cost nothing.

Open **Flows** in the app, choose a starting point, fill in the idea and press **Run**. To join two steps, drag from the dot on the right of one to the dot on the left of the next, or choose the source in the step's panel (easier on a phone).

| Step | Takes | Gives | What it does |
|---|---|---|---|
| Idea | | idea | what the film is about, its length and button |
| Pictures and 3D | | files | uploaded pictures, clips, one `.glb` model |
| Existing film | | film | a film from the library |
| Film concept | idea, files | film | the best concept for the idea, or one you name; optional brand kit |
| Voice | film | film | writes lines from the words on screen, speaks them, makes scenes long enough |
| Music | film | film | the mood of the generated music |
| Openings to test | film | film | the same film with 1 or more other first lines |
| Preview | film | project | a quick video in each chosen format |
| Your approval | project | project | stops until a person has approved this version |
| Final video | project | video | full quality |
| Platform files | video | files | a file made for TikTok, Reels, YouTube and so on |

## Rules
- A step calls the same endpoints as the app's buttons, with the rights of whoever pressed Run. Scopes, plan limits, the promise check, approvals and the queue hold here too. A flow cannot approve anything itself.
- A promise nobody confirmed stops the flow and is shown for a yes; the yes is kept with the flow.
- A step whose settings and inputs did not change is not made again. The videos of a changed film need a new approval.
- Running a flow again updates the project it made. A version you changed by hand stays until something before **Preview** changes in the flow; then the flow's film replaces it. The earlier version stays in the project's history.
- If the studio stops, finished steps are kept. Press **Go on**.

## From another app
```js
const flow = await studio.createFlow({ name: "Weekly ad",
  steps: [{ id: "n1", type: "idea", set: { name: "Nordlys flask", pain: "cold coffee by noon", outcome: "warm drinks all day" } }, { id: "n2", type: "concept" }, { id: "n3", type: "preview", set: { aspects: ["9:16"] } }],
  links: [{ from: "n1", to: "n2", input: "idea" }, { from: "n2", to: "n3", input: "film" }] });
await studio.runFlow(flow.id);
const { run, results } = await studio.waitFlow(flow.id); // run.status: done, waiting, failed, cancelled
```
`studio.flowSteps()` lists every step with its settings.

## Limits
- Up to 40 steps. No loops, conditions or timers. Steps run one after another, not side by side.
- Films only: ads made from screen recordings are not a step yet.
- The canvas is [Drawflow](https://github.com/jerosoler/Drawflow) 0.0.60 (MIT), served from this computer. Steps and their rules are in `engine/flows.mjs`.
