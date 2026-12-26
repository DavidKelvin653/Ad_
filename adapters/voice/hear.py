"""What is said in a recording, word by word (Whisper base, MIT licence, through faster-whisper). Runs offline, on the processor.
Input: a JSON file {model, raw (16 kHz mono 16-bit), language?, names? (spellings to prefer)}. Output: one line of JSON {language, words: [[from, to, word], ...]}."""
import json, os, sys

os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", ORT_DISABLE_TELEMETRY="1")
import numpy as np
from faster_whisper import WhisperModel

with open(sys.argv[1], encoding="utf-8") as f:
    job = json.load(f)
sound = np.fromfile(job["raw"], np.int16).astype(np.float32) / 32768
model = WhisperModel(job["model"], device="cpu", compute_type="int8", cpu_threads=min(4, os.cpu_count() or 1), local_files_only=True)
# the first words keep hesitations in the text, which people want to find and cut
parts, info = model.transcribe(sound, language=job.get("language") or None, word_timestamps=True, vad_filter=True, beam_size=5, condition_on_previous_text=False, initial_prompt="Um, uh, so, er, I mean, like, you know." if job.get("language", "en") == "en" else None, hotwords=job.get("names") or None)
words = [[round(float(w.start), 3), round(float(w.end), 3), w.word.strip()] for p in parts if p.no_speech_prob < 0.8 for w in p.words or [] if w.word.strip()]
sys.stdout.reconfigure(encoding="utf-8")
print(json.dumps({"language": info.language, "words": words}, ensure_ascii=False))
