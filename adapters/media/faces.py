"""Where faces are in a few frames (YuNet, MIT licence, in ./yunet). Runs offline, on the processor. It finds faces; it does not tell whose they are.
Input: a JSON file {model, file, from, seconds, frames} (`frames` 0: a picture). Output: one line of JSON, a list for each frame of
[left, top, width, height, sureness], as parts of the picture's longer side."""
import json, os, subprocess, sys

os.environ.update(ORT_DISABLE_TELEMETRY="1")
import numpy as np
import onnxruntime as ort

with open(sys.argv[1], encoding="utf-8") as f:
    job = json.load(f)
N = 640
opts = ort.SessionOptions()
opts.intra_op_num_threads = min(4, os.cpu_count() or 1)
net = ort.InferenceSession(job["model"], opts, providers=["CPUExecutionProvider"])
many = job["frames"]
when = ["-ss", str(job["from"]), "-t", str(job["seconds"])] if many else []
pick = f"fps={many / job['seconds']:.4f}," if many else ""
raw = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-v", "error", *when, "-i", job["file"], "-an", "-vf", f"{pick}scale={N}:{N}:force_original_aspect_ratio=decrease,pad={N}:{N}:0:0", "-frames:v", str(many or 1), "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE, check=True).stdout
out = []
for img in np.frombuffer(raw, np.uint8).reshape(-1, N, N, 3):
    r = dict(zip([o.name for o in net.get_outputs()], net.run(None, {"input": img.transpose(2, 0, 1)[None].astype(np.float32)})))
    found = []
    for s in (8, 16, 32):
        n = N // s
        sure = np.sqrt(np.clip(r[f"cls_{s}"][0, :, 0], 0, 1) * np.clip(r[f"obj_{s}"][0, :, 0], 0, 1))
        for i in np.nonzero(sure > 0.7)[0]:
            b = r[f"bbox_{s}"][0, i]
            w, h = np.exp(b[2]) * s, np.exp(b[3]) * s
            found.append([(i % n + b[0]) * s - w / 2, (i // n + b[1]) * s - h / 2, w, h, sure[i]])
    kept = []
    for a in sorted(found, key=lambda a: -a[4]):  # the same face is found several times: the surest stays
        if all(max(0, min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0])) * max(0, min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])) < 0.3 * min(a[2] * a[3], b[2] * b[3]) for b in kept):
            kept.append(a)
    out.append([[round(float(v) / N, 4) for v in a[:4]] + [round(float(a[4]), 3)] for a in kept[:12]])
print(json.dumps(out))
