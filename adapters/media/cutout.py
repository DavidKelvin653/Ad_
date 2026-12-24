# U2-Net (small) background removal on the CPU. argv: model.onnx rgb.raw width height out-alpha.raw
# Raw pixels in, raw 8-bit alpha out (FFmpeg does all image decoding/encoding), so only numpy + onnxruntime are needed.
import sys
import numpy as np
import onnxruntime as ort

model, src, w, h, dst = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
x = np.fromfile(src, np.uint8).reshape(h, w, 3).astype(np.float32)
x = x / max(float(x.max()), 1e-6)
x = ((x - np.array([0.485, 0.456, 0.406])) / np.array([0.229, 0.224, 0.225])).astype(np.float32)
s = ort.InferenceSession(model, providers=["CPUExecutionProvider"])
y = s.run(None, {s.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[0][0, 0]
y = (y - y.min()) / max(float(y.max() - y.min()), 1e-6)
(y * 255).round().astype(np.uint8).tofile(dst)
