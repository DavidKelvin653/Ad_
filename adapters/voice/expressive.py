"""One line of speech with the expressive voice (Chatterbox, MIT licence). Runs offline, on the processor.
Input: a JSON file {dir, speakers, voice, text, out, strength, takes, take, enough?}. Output: a 24 kHz wav and one line of JSON."""
import difflib, json, re, sys
import numpy as np

SR, START, STOP = 24000, 6561, 6562
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def number(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + (f"-{ONES[n % 10]}" if n % 10 else "")
    for size, name in ((10**9, "billion"), (10**6, "million"), (1000, "thousand"), (100, "hundred")):
        if n >= size:
            return f"{number(n // size)} {name}" + (f" {number(n % size)}" if n % size else "")


def words(text):
    """Digits, symbols and typographic signs as they are said: this voice was taught with words."""
    t = text.translate(str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "–": ",", "—": ",", "[": " ", "]": " "})).replace("…", "...")

    def said(m):
        money, digits, more = m.group(1), m.group(2).replace(",", ""), m.group(3)
        if len(digits) > 12:
            return " ".join(ONES[int(d)] for d in digits)
        n = int(digits)
        if not money and not more and "," not in m.group(2) and len(digits) == 4 and 1100 <= n < 2000:
            out = f"{number(n // 100)} {'hundred' if n % 100 == 0 else ('oh ' if n % 100 < 10 else '') + number(n % 100)}"  # a year
        else:
            out = number(n)
        unit = {"$": "dollar", "€": "euro", "£": "pound"}.get(money)
        if unit and more and len(more) == 3:
            cents = int(more[1:])
            return f"{out} {unit}{'' if n == 1 else 's'}" + (f" {number(cents)}" if cents else "")
        if more:
            out += " point " + " ".join(ONES[int(d)] for d in more[1:])
        return out + (f" {unit}{'' if n == 1 else 's'}" if unit else "")

    t = re.sub(r"([$€£]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?", said, t)
    t = re.sub(r"\s*%", " percent", t).replace("&", " and ").replace("+", " plus ")
    t = re.sub(r"\s+([,.!?])", r"\1", re.sub(r"\s+", " ", t)).strip()
    t = t[:1].upper() + t[1:]
    return t if re.search(r"[.!?,\"']$", t) else t + "."


class Tokens:
    """The model's own word pieces (byte pairs joined in the order of its list)."""

    def __init__(self, file):
        with open(file, encoding="utf-8") as f:
            m = json.load(f)["model"]
        self.vocab, self.unknown = m["vocab"], m["vocab"]["[UNK]"]
        self.rank = {tuple(p.split(" ") if isinstance(p, str) else p): i for i, p in enumerate(m["merges"])}

    def encode(self, text):
        p = list(re.sub(r"\s+", " ", text))
        while len(p) > 1:
            best = min(range(len(p) - 1), key=lambda i: self.rank.get((p[i], p[i + 1]), 1e9))
            pair = (p[best], p[best + 1])
            if pair not in self.rank:
                break
            out, i = [], 0
            while i < len(p):
                if i + 1 < len(p) and (p[i], p[i + 1]) == pair:
                    out.append(p[i] + p[i + 1])
                    i += 2
                else:
                    out.append(p[i])
                    i += 1
            p = out
        return [6563, 255, *(self.vocab.get(x, self.unknown) for x in p), 0, START, START]


def trim(x):
    e = np.sqrt(np.convolve(x**2, np.ones(480) / 480, "same"))
    loud = np.flatnonzero(e > e.max() * 0.03)
    return x[max(0, loud[0] - 480) : loud[-1] + 1920]


def listener():
    """How well a small offline recogniser (pocketsphinx, optional) understands a take: 0 to 1. Without it the first sound take is used."""
    try:
        from pocketsphinx import Decoder
    except ImportError:
        return None
    ear = Decoder(loglevel="FATAL")
    letters = lambda t: re.sub(r"[^a-z]", "", t.lower())

    def heard(x, text):
        at = np.arange(0, len(x) - 1, SR / 16000)
        y = np.interp(at, np.arange(len(x)), np.convolve(x, [0.25, 0.5, 0.25], "same"))
        y = np.concatenate([np.zeros(4000), y / max(1e-6, np.abs(y).max()) * 0.6, np.zeros(4000)])
        ear.start_utt()
        ear.process_raw((y * 32767).astype(np.int16).tobytes(), full_utt=True)
        ear.end_utt()
        return difflib.SequenceMatcher(None, letters(text), letters(ear.hyp().hypstr if ear.hyp() else ""), autojunk=False).ratio()

    return heard


def main():
    import onnxruntime as rt
    import soundfile as sf

    with open(sys.argv[1], encoding="utf-8") as f:
        job = json.load(f)
    load = lambda name: rt.InferenceSession(f"{job['dir']}/{name}.onnx", providers=["CPUExecutionProvider"])
    embed, model, decoder = load("embed_tokens"), load("language_model_q4"), load("conditional_decoder")
    past_names = [i.name for i in model.get_inputs() if "past" in i.name]
    s = np.load(f"{job['speakers']}/{job['voice']}.npz")
    manner, prompt, who, feature = (s[k] for k in ("manner", "prompt", "who", "feature"))
    text = words(job["text"])
    ids = np.array([Tokens(f"{job['dir']}/tokenizer.json").encode(text)], np.int64)
    strength = np.array([job["strength"]], np.float32)
    first = embed.run(None, {"input_ids": ids, "position_ids": np.where(ids >= START, 0, np.arange(ids.shape[1])[None] - 1), "exaggeration": strength})[0]
    limit = min(1000, int(60 + len(text) * 4))  # 25 pieces a second; far more than any line needs

    def take(seed):
        random, x, past, said = np.random.default_rng(seed), np.concatenate([manner, first], 1), {n: np.zeros((1, 16, 0, 64), np.float32) for n in past_names}, [START]
        length = x.shape[1]
        for i in range(limit):
            logits, *kept = model.run(None, {"inputs_embeds": x, "attention_mask": np.ones((1, length), np.int64), **past})
            l = logits[0, -1].astype(np.float64)
            seen = np.unique(said)
            l[seen] = np.where(l[seen] < 0, l[seen] * 1.2, l[seen] / 1.2)
            p = np.exp((l - l.max()) / 0.7)
            p[p < 0.05] = 0
            p /= p.sum()
            n = int(random.choice(len(p), p=p))
            if n == STOP:
                return said[1:], True
            said.append(n)
            x = embed.run(None, {"input_ids": np.array([[n]], np.int64), "position_ids": np.array([[i + 1]], np.int64), "exaggeration": strength})[0]
            past, length = dict(zip(past_names, kept)), length + 1
        return said[1:], False

    listen, best, tried = listener(), None, []
    first_seed = job["take"] * 10 + 1
    for seed in range(first_seed, first_seed + job["takes"]):
        pieces, ended = take(seed)
        ratio = (len(pieces) / 25) / (0.4 + len(text) / 15)
        if not ended or not 0.5 < ratio < 2:  # ran on, or left words out
            tried.append([seed, None])
            continue
        said = np.concatenate([prompt, np.array([[z for z in pieces if z < START]], np.int64)], 1)
        audio = trim(decoder.run(None, {"speech_tokens": said, "speaker_embeddings": who, "speaker_features": feature})[0].squeeze().astype(np.float64))
        heard = listen(audio, text) if listen else 1.0
        tried.append([seed, round(heard, 2)])
        if best is None or heard > best[0]:
            best = (heard, seed, audio)
        if heard > job.get("enough", 0.95):
            break
    if best is None:
        sys.exit("the expressive voice could not say this line; change the words or use another voice")
    x = best[2]
    e = np.sqrt(np.convolve(x**2, np.ones(1200) / 1200, "same"))
    x *= 0.1 / max(np.sqrt(np.mean(x[e > e.max() * 0.2] ** 2)), 1e-6)
    sf.write(job["out"], x, SR, subtype="FLOAT")
    print(json.dumps({"seed": best[1], "takes": tried}))


if __name__ == "__main__":
    main()
