"""One line of speech, read several ways; the take that suits the style best is kept. Runs offline.
Input: a JSON file {model, voices, voice, text, out, rows, speed, move}. Output: a 24 kHz wav and one line of JSON."""
import json, sys
import numpy as np
import kokoro_onnx
import soundfile as sf

SR = 24000


def pitch(x):
    """(movement in semitones, share of the line that is clearly voiced)"""
    n, hop, lo, hi = 1200, 240, SR // 420, SR // 65
    level, out, loud = np.sqrt(np.mean(x**2)), [], 0
    for i in range(0, len(x) - n, hop):
        w = x[i : i + n] - x[i : i + n].mean()
        if np.sqrt(np.mean(w**2)) < level * 0.35:
            continue
        loud += 1
        a = np.fft.irfft(np.abs(np.fft.rfft(w * np.hanning(n), 2 * n)) ** 2)[:n]
        a = a / (a[0] + 1e-9) / np.maximum(0.2, 1 - np.arange(n) / n)
        p = lo + int(np.argmax(a[lo:hi]))
        if a[p] > 0.55:
            out.append(12 * np.log2(SR / p / 100))
    if len(out) < 8:
        return 0.0, 0.0
    o = np.array(out)
    o = o[np.abs(o - np.median(o)) < 9]  # leaves out octave mistakes
    return float(np.percentile(o, 92) - np.percentile(o, 8)), len(out) / max(1, loud)


def ending(x, sounds):
    """Cut the breath a calm take adds after its last word. How much may follow the last voiced moment depends on the last sound."""
    n, hop, lo, hi = 1200, 120, SR // 420, SR // 65
    level, last = np.sqrt(np.mean(x**2)), len(x)
    for i in range(len(x) - n, 0, -hop):
        w = x[i : i + n] - x[i : i + n].mean()
        if np.sqrt(np.mean(w**2)) < level * 0.3:
            continue
        a = np.fft.irfft(np.abs(np.fft.rfft(w * np.hanning(n), 2 * n)) ** 2)[:n]
        a = a / (a[0] + 1e-9) / np.maximum(0.2, 1 - np.arange(n) / n)
        if a[lo:hi].max() > 0.7:
            last = i + n
            break
    final = next((c for c in reversed(sounds) if c.isalpha()), "")
    keep, fade = int(SR * (0.24 if final in "szʃʒfθʧʤ" else 0.16 if final in "tkpdbɡɾʔ" else 0.03)), int(SR * 0.07)
    x = x[: last + keep + fade].copy()
    if last + keep < len(x):
        f = len(x) - last - keep
        x[-f:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, f))
    return x


def tail(x):
    """Seconds after the last strong moment. Longer than in the other takes means breath, not words."""
    e = np.sqrt(np.convolve(x**2, np.ones(1200) / 1200, "same"))
    strong = np.sqrt(np.mean(x[e > e.max() * 0.2] ** 2)) * 0.6
    return (len(x) - np.flatnonzero(e > strong)[-1]) / SR


def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        job = json.load(f)
    k = kokoro_onnx.Kokoro(job["model"], job["voices"])
    style = k.voices[job["voice"]]
    sounds = k.tokenizer.phonemize(job["text"], "en-gb" if job["voice"][0] == "b" else "en-us")
    count = len(k.tokenizer.tokenize(sounds[:500]))
    takes = []
    for row in job["rows"]:
        row = max(row, min(count, 509))  # a long line keeps the manner made for its length
        if any(t["row"] == row for t in takes):
            continue
        audio, _ = k.create(sounds, np.repeat(style[row : row + 1], 510, axis=0), job["speed"], is_phonemes=True)
        audio = ending(np.asarray(audio, dtype=np.float64), sounds)
        move, voiced = pitch(audio)
        takes.append({"row": row, "audio": audio, "seconds": len(audio) / SR, "move": round(move, 2), "voiced": voiced, "tail": tail(audio)})
    middle = float(np.median([t["seconds"] for t in takes]))
    clean = min(t["tail"] for t in takes)
    for t in takes:  # wanted movement, less for a pace unlike the others or a hoarse take
        t["score"] = job["move"] * min(t["move"], 14) - 8 * abs(t["seconds"] / middle - 1) - 6 * max(0, 0.6 - t["voiced"]) - 15 * (t["tail"] - clean)
    best = max(takes, key=lambda t: t["score"])
    x = best["audio"]
    frames = np.sqrt(np.convolve(x**2, np.ones(1200) / 1200, "same"))
    level = np.sqrt(np.mean(x[frames > frames.max() * 0.2] ** 2))  # every line equally loud, measured where someone speaks
    x = x * (0.1 / max(level, 1e-6))
    x = np.concatenate([np.zeros(240), x, np.zeros(1200)])
    sf.write(job["out"], x, SR, subtype="FLOAT")
    print(json.dumps({"row": best["row"], "move": best["move"], "takes": [[t["row"], round(t["seconds"], 2), t["move"]] for t in takes]}))


main()
