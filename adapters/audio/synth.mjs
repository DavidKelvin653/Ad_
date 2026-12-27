// Original, deterministic music bed + transition effects, synthesised in pure
// JavaScript (no samples, no downloads, no licences to clear). Produces a 48 kHz
// stereo 16-bit WAV. The seed and the scene boundaries fully determine the output.
import fs from "node:fs";

const SR = 48000;

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOTES = new Map(), midi = (n) => { let f = NOTES.get(n); if (f === undefined) NOTES.set(n, (f = 440 * Math.pow(2, (n - 69) / 12))); return f; };

// Moods: root note + chord progression (semitone offsets from root).
export const MOODS = {
  confident: { root: 45, bpm: 112, prog: [[0, 7, 12, 15, 19], [-4, 3, 8, 12, 15], [3, 10, 15, 19, 22], [-2, 5, 10, 14, 17]] }, // Am F C G
  bright: { root: 48, bpm: 118, prog: [[0, 7, 12, 16, 19], [-3, 4, 9, 12, 16], [5, 12, 17, 21, 24], [7, 14, 19, 23, 26]] }, // C Am F G
  calm: { root: 50, bpm: 96, prog: [[0, 7, 12, 16, 21], [-5, 2, 7, 11, 14], [-3, 4, 9, 12, 16], [-7, 0, 5, 9, 12]] }, // D A Bm G
};

/** Schroeder reverb (4 combs + 2 allpasses) on a mono buffer, in place: ten minutes of sound are 115 MB a buffer. */
function reverb(input, mix = 0.25, size = 1) {
  const combs = [1557, 1617, 1491, 1422].map((d) => ({ buf: new Float32Array(Math.round(d * size * 1.09)), i: 0, fb: 0.78 }));
  const aps = [225, 556].map((d) => ({ buf: new Float32Array(d), i: 0 }));
  let lp = 0;
  for (let n = 0; n < input.length; n++) {
    const x = input[n];
    let s = 0;
    for (const c of combs) {
      const y = c.buf[c.i];
      lp = y * 0.6 + lp * 0.4;
      c.buf[c.i] = x + lp * c.fb;
      c.i = (c.i + 1) % c.buf.length;
      s += y;
    }
    s *= 0.25;
    for (const a of aps) {
      const y = a.buf[a.i];
      const v = s + y * 0.5;
      a.buf[a.i] = v;
      a.i = (a.i + 1) % a.buf.length;
      s = y - v * 0.5;
    }
    input[n] = x * (1 - mix) + s * mix;
  }
  return input;
}

/**
 * @param {object} o
 * @param {number} o.duration seconds
 * @param {number[]} o.cuts scene boundary times (whoosh lands on each)
 * @param {number[]} [o.dings] times of short message sounds
 * @param {number} [o.impact] time of the final impact (CTA)
 * @param {string} [o.mood]
 * @param {number} [o.seed]
 * @param {number} [o.dropAt] time the beat starts (after the hook)
 */
export function synthesize({ duration, cuts = [], dings = [], impact = null, mood = "confident", seed = 7, dropAt = 0 }) {
  const M = MOODS[mood] || MOODS.confident;
  const N = Math.ceil(duration * SR);
  const rnd = mulberry32(seed);
  const pad = new Float32Array(N), pluck = new Float32Array(N), fx = new Float32Array(N), bass = new Float32Array(N), drums = bass; // everything without a place between left and right shares one buffer
  const beat = 60 / M.bpm;
  const bar = beat * 4;
  const chordAt = (t) => M.prog[Math.floor(t / (bar * 1)) % M.prog.length];

  // Pad: detuned saws, gently low-passed, each chord crossfaded
  const voicesPhase = new Float64Array(5 * 3);
  let lpState = 0;
  for (let n = 0; n < N; n++) {
    const t = n / SR;
    const ch = chordAt(t);
    const posInBar = (t % bar) / bar;
    const env = Math.min(1, posInBar * 8) * (1 - 0.25 * posInBar);
    let s = 0;
    for (let v = 0; v < 4; v++) {
      const f = midi(M.root + 12 + ch[v + 1]);
      for (let d = 0; d < 3; d++) {
        const k = v * 3 + d;
        voicesPhase[k] += (f * (1 + (d - 1) * 0.0035)) / SR;
        s += (voicesPhase[k] % 1) * 2 - 1;
      }
    }
    const cutoff = 0.035 + 0.02 * Math.sin(t * 0.4);
    lpState += cutoff * (s - lpState);
    pad[n] = lpState * 0.05 * env;
  }

  // Bass: sine + soft saturation, eighth-note pulse after the drop
  let bph = 0;
  for (let n = 0; n < N; n++) {
    const t = n / SR;
    const f = midi(M.root - 12 + chordAt(t)[0]);
    bph += f / SR;
    const e8 = (t % (beat / 2)) / (beat / 2);
    const gate = t < dropAt ? 0.35 : Math.exp(-e8 * 3.2);
    const x = Math.sin(2 * Math.PI * bph);
    bass[n] = Math.tanh(x * 1.8) * 0.16 * gate;
  }

  // Pluck arpeggio (16ths), triangle with fast decay
  const step = beat / 4;
  for (let i = 0; i * step < duration; i++) {
    const t0 = i * step;
    if (t0 < dropAt * 0.5) continue;
    const ch = chordAt(t0);
    const pattern = [1, 3, 2, 4, 3, 2, 4, 1];
    const note = M.root + 24 + ch[pattern[i % 8]];
    const f = midi(note);
    const len = Math.floor(0.35 * SR);
    const start = Math.floor(t0 * SR);
    const vel = (i % 4 === 0 ? 1 : 0.6) * 0.055;
    for (let j = 0; j < len && start + j < N; j++) {
      const tt = j / SR;
      const ph = (f * tt) % 1;
      const tri = 4 * Math.abs(ph - 0.5) - 1;
      pluck[start + j] += tri * Math.exp(-tt * 14) * vel;
    }
  }

  // Drums after the drop: kick on beats, hats on off-beats, light clap on 2 and 4
  const stopDrums = impact ?? duration;
  for (let b = 0; b * beat < duration; b++) {
    const t0 = b * beat;
    if (t0 < dropAt || t0 >= stopDrums - 0.01) continue;
    const s0 = Math.floor(t0 * SR);
    // kick
    let ph = 0;
    for (let j = 0; j < 0.32 * SR && s0 + j < N; j++) {
      const tt = j / SR;
      const f = 45 + 110 * Math.exp(-tt * 28);
      ph += f / SR;
      drums[s0 + j] += Math.sin(2 * Math.PI * ph) * Math.exp(-tt * 9) * 0.5;
    }
    // hat on the off-beat
    const h0 = Math.floor((t0 + beat / 2) * SR);
    let hp = 0, prev = 0;
    for (let j = 0; j < 0.05 * SR && h0 + j < N; j++) {
      const w = rnd() * 2 - 1;
      hp = 0.85 * (hp + w - prev);
      prev = w;
      drums[h0 + j] += hp * Math.exp(-(j / SR) * 70) * 0.07;
    }
    if (b % 2 === 1) {
      let bp = 0;
      for (let j = 0; j < 0.16 * SR && s0 + j < N; j++) {
        const w = rnd() * 2 - 1;
        bp += 0.3 * (w - bp);
        drums[s0 + j] += bp * Math.exp(-(j / SR) * 22) * 0.14;
      }
    }
  }
  // Sidechain feel: duck pad and pluck on each kick
  for (let n = 0; n < N; n++) {
    const t = n / SR;
    if (t >= dropAt && t < stopDrums) {
      const e = (t % beat) / beat;
      const g = 0.55 + 0.45 * Math.min(1, e * 3.5);
      pad[n] *= g;
      pluck[n] *= g;
    }
  }

  // Whooshes: filtered noise rising into each cut
  for (const cut of cuts) {
    const len = 0.7, t0 = cut - len * 0.75;
    const s0 = Math.max(0, Math.floor(t0 * SR));
    let lp1 = 0, lp2 = 0;
    for (let j = 0; j < len * SR && s0 + j < N; j++) {
      const u = j / (len * SR);
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 2);
      const c = 0.02 + 0.25 * u;
      const w = rnd() * 2 - 1;
      lp1 += c * (w - lp1);
      lp2 += c * (lp1 - lp2);
      fx[s0 + j] += (lp1 - lp2) * env * 0.9;
    }
  }
  // Message sounds: two short soft tones, a little higher each time
  dings.forEach((at, i) => {
    const s0 = Math.floor(at * SR), up = Math.pow(2, Math.min(i, 7) / 12);
    for (const [from, f, g] of [[0, 880, 0.2], [0.07, 1318.5, 0.17]]) for (let j = 0, a = s0 + Math.floor(from * SR); j < 0.35 * SR && a + j < N; j++) { const tt = j / SR; fx[a + j] += (Math.sin(2 * Math.PI * f * up * tt) + 0.25 * Math.sin(4 * Math.PI * f * up * tt)) * Math.min(1, tt / 0.004) * Math.exp(-tt * 16) * g; }
  });
  // Impact at the CTA: riser before, boom on it
  if (impact != null) {
    const r0 = Math.max(0, Math.floor((impact - 1.6) * SR));
    let lp = 0;
    for (let j = 0; r0 + j < Math.floor(impact * SR) && r0 + j < N; j++) {
      const u = j / (1.6 * SR);
      const w = rnd() * 2 - 1;
      lp += (0.02 + 0.4 * u * u) * (w - lp);
      fx[r0 + j] += lp * u * u * 0.35;
    }
    const i0 = Math.floor(impact * SR);
    let ph = 0;
    for (let j = 0; j < 2.2 * SR && i0 + j < N; j++) {
      const tt = j / SR;
      ph += (38 + 70 * Math.exp(-tt * 12)) / SR;
      fx[i0 + j] += Math.sin(2 * Math.PI * ph) * Math.exp(-tt * 2.2) * 0.55;
    }
  }

  const padW = reverb(pad, 0.35, 1.0);
  const pluckW = reverb(pluck, 0.3, 0.8);
  const fxW = reverb(fx, 0.25, 1.1);
  const L = fxW, R = bass; // each moment is read before it is written
  const dly = Math.floor(0.011 * SR);
  for (let n = 0; n < N; n++) {
    const t = n / SR;
    const fadeIn = Math.min(1, t / 0.4);
    const fadeOut = Math.min(1, (duration - t) / 1.0);
    const pl = pluckW[n], pr = n >= dly ? pluckW[n - dly] : 0;
    const common = bass[n] + fxW[n];
    L[n] = (common + padW[n] + pl * 0.9 + pr * 0.3) * fadeIn * fadeOut;
    R[n] = (common + (n >= dly ? padW[n - dly] : 0) + pr * 0.9 + pl * 0.3) * fadeIn * fadeOut;
  }
  let peak = 1e-9;
  for (let n = 0; n < N; n++) peak = Math.max(peak, Math.abs(L[n]), Math.abs(R[n]));
  const g = 0.89 / peak; // -1 dBFS
  for (let n = 0; n < N; n++) { L[n] *= g; R[n] *= g; }
  return { L, R, sampleRate: SR };
}

export function writeWav(file, { L, R, sampleRate }) {
  const n = L.length;
  const buf = Buffer.alloc(44), part = Buffer.alloc(4 * Math.min(n, 1 << 18)), fd = fs.openSync(file, "w");
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 4, 40);
  try {
    fs.writeSync(fd, buf);
    for (let at = 0; at < n; at += 1 << 18) {
      const m = Math.min(n - at, 1 << 18);
      for (let i = 0; i < m; i++) {
        part.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[at + i] * 32767))), i * 4);
        part.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[at + i] * 32767))), i * 4 + 2);
      }
      fs.writeSync(fd, part, 0, m * 4);
    }
  } finally { fs.closeSync(fd); }
}
