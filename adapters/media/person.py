"""Who stands in front, frame by frame (MODNet, Apache-2.0 licence). Runs offline, on the processor.
Input: a JSON file {model, video, from, seconds, width, height, out}. Writes a grey video as large as the working picture: white is
the person, black what is behind. Output: one line of JSON {frames, coverage}."""
import json, os, subprocess, sys

os.environ.update(ORT_DISABLE_TELEMETRY="1")
import numpy as np
import onnxruntime as ort

with open(sys.argv[1], encoding="utf-8") as f:
    job = json.load(f)
w, h = job["width"], job["height"]
opts = ort.SessionOptions()
opts.intra_op_num_threads = min(8, os.cpu_count() or 1)
net = ort.InferenceSession(job["model"], opts, providers=["CPUExecutionProvider"])
name = net.get_inputs()[0].name
quiet = ["ffmpeg", "-hide_banner", "-nostdin", "-v", "error"]
read = subprocess.Popen(quiet + ["-ss", str(job["from"]), "-t", str(job["seconds"]), "-i", job["video"], "-an", "-vf", f"fps=30,scale={w}:{h}:flags=bicubic", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
write = subprocess.Popen(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{w}x{h}", "-r", "30", "-i", "-", "-c:v", "ffv1", job["out"]], stdin=subprocess.PIPE)
frames, seen, last = 0, 0.0, None


def frame():
    raw = read.stdout.read(w * h * 3)
    return (np.frombuffer(raw, np.uint8).reshape(1, h, w, 3).transpose(0, 3, 1, 2).astype(np.float32) / 255 - 0.5) / 0.5 if len(raw) == w * h * 3 else None


def look(x):
    return net.run(None, {name: x})[0].reshape(h, w)


def put(m):
    global frames, seen, last
    # edges that tremble a little are held; whatever really moves is followed at once
    last = m if last is None else last + (m - last) * np.clip(0.35 + 3 * np.abs(m - last), 0, 1)
    write.stdin.write((np.clip(last, 0, 1) * 255).astype(np.uint8).tobytes())
    frames += 1
    seen += float((last > 0.5).mean())


# every other frame is looked at; the one between is their middle, or looked at too when something moves fast
x = frame()
before = look(x) if x is not None else None
if before is not None:
    put(before)
while before is not None:
    between, x = frame(), frame()
    if x is None:
        if between is not None:
            put(look(between))
        break
    after = look(x)
    put(look(between) if (np.abs(after - before) > 0.5).mean() > 0.004 else (before + after) / 2)
    put(after)
    before = after
write.stdin.close()
if read.wait() or write.wait() or not frames:
    sys.exit("the frames could not be read or written")
print(json.dumps({"frames": frames, "coverage": round(seen / frames, 4)}))
