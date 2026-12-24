# Films

Category `film`: a film is a list of scenes. Each scene is one of the types below; the film is as long as its scenes (6-180 s, up to 24 scenes). Everything is drawn on this computer, and every scene is a function of time, so the same film always gives the same frames. Examples: `briefs/films/`.

| Type | Shows |
|---|---|
| `title`, `cta` | words over a generated world; the end card |
| `product` | your `.glb` model. `shot`: orbit, push, hero, top, macro, sweep, explode (labelled parts) |
| `science` | `sim.kind`: orbits (Kepler), waves (two sources), projectile, pendulum (exact, also wide swings), molecule, dna |
| `plot`, `chart` | graphs of functions of x; figures as growing bars |
| `points`, `image`, `clip` | statements; your pictures and footage |

Worlds (from a `seed`, so another number is another place): aurora, terrain, city, tunnel, particles, cells. Looks: cinematic, clean, vivid, noir. Entrances (`in`): cut, fade, zoom, flash, panel. Effects: bloom, depth of field, vignette, grain, chromatic aberration, and optional motion blur (`content.motionBlur`, up to 4 times the drawing time).
`keys` on a product scene moves the camera by hand: `[{t, yaw, pitch, dist, light, x, y}]`. `skip` and `full` are set by the timeline when a scene is split. Statements, figures and part names must be in `verifiedClaims`.

The planets keep true relative distances and periods; their sizes do not. DNA and molecules are models of shape, not simulations of forces.

## Creative direction
`concepts(request)` (engine), `POST /api/film/concepts` or **New video → Make a film** writes up to four films in different story forms, repairs what a careful editor would object to (too fast to read, repeated background or camera move, wrong length) and scores them on eight things that can be measured. This is a rule system. The score says how well a film follows the rules, not how well it will sell. All words come from the request. With `useLocalModel: true` a language model in Ollama on this computer may choose which concept comes first; it cannot write text, and without one the rules decide.

## Timeline
`app/timeline.mjs` is used by the app, the engine (`timeline`) and the API. Edits: move, trim (either end), split, duplicate, remove, insert, update, setKey, removeKey, film. Each returns a new film; `History` gives undo and redo. In the app the picture is live and unrendered, with light effects and no sound. Saving makes a new version with the usual review.

Not there: several overlapping tracks, audio editing, transitions of adjustable length, voice-over for films made in the app.
