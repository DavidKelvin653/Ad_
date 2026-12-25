# Films

Category `film`: a film is a list of scenes. Each scene is one of the types below; the film is as long as its scenes (6-180 s, up to 24 scenes). Everything is drawn on this computer, and every scene is a function of time, so the same film always gives the same frames. Examples: `briefs/films/`.

| Type | Shows |
|---|---|
| `title`, `cta` | words over a generated world; the end card |
| `product` | your `.glb` model. `shot`: orbit, push, hero, top, macro, sweep, fly, rise, explode (labelled parts), tour (the camera visits each part as the voice names it; `parts: [{node, title, text?, cue?}]`) |
| `screen` | a screenshot in a floating window; the camera goes to each of its `parts: [{title, text?, box: [left, top, width, height] from 0 to 1, cue?}]` as the voice says the title, or the words in `cue`. Titles must be confirmed as true |
| `alerts` | up to 8 messages `items: [{title, text?, icon?}]` that pile up faster and faster, each with a short sound when the music is generated. With `done: "Done"` they get that stamp one by one instead |
| `science` | `sim.kind`: orbits (Kepler), waves (two sources), projectile, pendulum (exact, also wide swings), molecule, dna |
| `plot`, `chart` | graphs of functions of x; figures as growing bars |
| `points`, `image`, `clip` | statements; your pictures and footage |

Worlds (from a `seed`, so another number is another place): aurora, terrain, city, tunnel, particles, cells. Looks: cinematic, clean, vivid, noir. Entrances (`in`): cut, fade, zoom, flash, panel. Effects: bloom, depth of field, vignette, grain, chromatic aberration, and optional motion blur (`content.motionBlur`, up to 4 times the drawing time).
`keys` on a product scene moves the camera by hand: `[{t, yaw, pitch, dist, light, x, y}]`. `skip` and `full` are set by the timeline when a scene is split. Statements, figures and part names must be in `verifiedClaims`.

The planets keep true relative distances and periods; their sizes do not. DNA and molecules are models of shape, not simulations of forces.

## Creative direction
`concepts(request)` (engine), `POST /api/film/concepts` or **New video → Make a film** writes up to four films in different story forms, repairs what a careful editor would object to (too fast to read, repeated background or camera move, wrong length) and scores them on eight things that can be measured. This is a rule system. The score says how well a film follows the rules, not how well it will sell. All words come from the request. With `useLocalModel: true` a language model in Ollama on this computer may choose which concept comes first; it cannot write text, and without one the rules decide.

## Timeline
`app/timeline.mjs` is used by the app, the engine (`timeline`) and the API. Edits: move, trim (either end), split, duplicate, remove, insert, update, setKey, removeKey, film. Each returns a new film; `History` gives undo and redo. In the app the picture is live and unrendered, with light effects; "Play with the full sound" mixes voice, music and clip sound exactly as a render would. Captions show in the live picture; a line that has not been made yet is timed by an estimate. Saving makes a new version with the usual review.

**Voice.** `film.voice` is one of `af_heart, am_michael, bf_emma, bm_george, am_fenrir, af_bella, am_puck`; each scene's `say` (up to 300 letters) is read 0.3 s after the scene starts, with captions unless `captions: false`. `tone`, on the film or on one scene, is how it is spoken: `natural`, `excited`, `confident`, `warm` or `serious`. With a style each line is read three or four times, the reading with the most fitting pitch movement and a clean ending is kept, and it is polished like a studio recording. Films without a style sound as they always did, so their timing holds; a style takes a different time, so fit the scenes again. Two more voices, `cx_standard` and `cx_lively`, act more. They are optional: `npm run models:expressive` downloads the free Chatterbox model once (about 1 GB, MIT licence), after which they work without the internet. They need about 2.5 GB of free memory and take roughly 15 to 90 seconds a line; on a computer with less, a clear message asks you to use another voice. For them the style sets how strongly the line is acted, numbers are read as English words, and an unusual name may come out differently, so listen to each line; "Another take" (`take`, 0 to 99) says it again differently. Up to four takes are made and the clearest is kept if the small offline recogniser is there (`.venv-voice/bin/pip install pocketsphinx`); without it the first good take is used. Write for the ear: "Go on. Your cup can wait!" gives a voice more to act with than a bare heading. `mood` is `confident`, `bright`, `calm` or `none`. In the editor: choose a voice, "Write it from the words on screen", then "Make the voice and fit the scenes", which makes each scene long enough for its line and never shorter. Lines are made on this machine and kept in `.cache/tts/`, so each is made once. The second half of a split scene has no voice until you write one. The voice reads what you wrote: it is not checked against your confirmed claims, so read it before you publish.

**Your own music and clip sound.** `film.track` is `{path, from}`: an uploaded mp3, wav or m4a, started at second `from` and repeated to the end. It replaces the music made here; use only music you may use in an advert. `musicDb` (-24 to 6) sets it against the voice; the finished film always has the same overall loudness, so without a voice or clip sound it changes nothing. A clip with `sound: true` keeps its own sound, which also lowers the music while it lasts.

**Files.** "Add a picture, clip or 3D model" adds a file to a film you already have, with a scene for it. A film has one 3D model: a new one replaces it.

**Music in a scene.** `music: "quiet"` or `"off"` lowers or stops the music during that scene, with a short glide at each end.

**Phone clips.** A clip that is stored sideways, in high dynamic range, in HEVC or with an uneven frame rate is shown and rendered from a plain copy (H.264, 30 frames a second, at most 2560 pixels) in `.derived` next to it. The original is kept as it is, and its sound is used. The colours need an FFmpeg with `zscale`; without it they look pale, and the log says so.

**Openings to test.** `film.openings`: up to 5 of `{lines, say?}`. Each makes one more video per format with these words in the first scene that has any; everything after it is the same film, so its scenes come from the cache. The brief ids end in `-h2`, `-h3` and so on. A plan limits how many openings one final render may hold.

**Promises.** When a film is saved, headings, texts, voice lines, openings and the button are searched for earnings, amounts of money, guarantees, health promises, praise from others, "best" or "only", and measured results. Each one found must be in `film.claims`, which in the editor is a tick box. The rules know English wording and cannot tell whether something is true. Films saved earlier still render; they are asked at the next save.

**Impact.** A product scene with `world: "studio"` or `"sunrise"` stands on a bright, coloured stage with beads floating around it instead of in the dark; the same two are backgrounds for words. `word` (up to 12 letters) stands huge behind the product; it goes well with `align: "lower"`. `shot: "fly"` and `"rise"` arrive fast and then drift. `big: true` makes the words of any scene as large as they fit and lets them land one by one. `product: true` on the end card shows the 3D model beside the button. The stages take their colours from the brand: strong ones, and an accent unlike the product, work best. A caption that only repeats the headline is not shown.

**Formats.** Switch formats on or off in the editor at any time; one video is made for each. `focus` (0 left to 100 right, 50 if left out) says which part of a picture or clip stays in view when the video is narrower.

**Transitions.** `in` with `inFor` (0.2 to 2 seconds in all, 0.7 if left out): half at the end of the scene before, half at the start of this one, never more than half of either scene. `dissolve` is different: the words of the scene before leave first, then its picture goes on moving and fades away over the whole `inFor` at the start of this scene (at most half of it). The length of the film, the voice and the sound stay as they are. Two pictures are drawn during a dissolve, so those moments take about twice as long to render.

Not there: several overlapping tracks, free volume curves, cutting inside your music file.
