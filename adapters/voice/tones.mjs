// Speaking styles. `rows`: which of a voice's 510 recorded manners to try (low = quick and tight, high = calm and drawn out);
// `move`: how much pitch movement is wanted when choosing among the takes; `pitch`: the finished line, higher or lower;
// `strength`: for the expressive voices, 0 flat to 1 dramatic.
export const TONES = {
  natural: { label: "Natural", rows: [50, 90, 130], speed: 1.06, pitch: 1, move: 1, strength: 0.6 },
  excited: { label: "Excited", rows: [40, 70, 100], speed: 1.09, pitch: 1.025, move: 1.6, strength: 0.8 },
  confident: { label: "Confident", rows: [80, 120, 170], speed: 1.04, pitch: 0.985, move: 0.8, strength: 0.6 },
  warm: { label: "Warm and close", rows: [80, 120, 170, 230], speed: 0.98, pitch: 0.99, move: 0.5, strength: 0.45 },
  serious: { label: "Serious", rows: [80, 120, 170, 240], speed: 0.94, pitch: 0.965, move: -0.4, strength: 0.35 },
};
