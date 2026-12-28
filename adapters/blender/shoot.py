# SPDX-License-Identifier: GPL-3.0-or-later (this file only: it uses the Blender library; the studio starts it as a separate program)
# A product filmed in Blender: ray-traced light, real reflections and depth of field. Reads one JSON file, writes numbered pictures.
# Runs in its own process with Blender as a Python library (bpy, GPL): nothing of Blender is part of the studio itself.
# Everything is a function of the frame number, so a stopped job goes on where it was and any frame can be drawn alone.
import json, math, os, random, sys, time

import bpy
import numpy as np
from mathutils import Matrix, Vector

job = json.load(open(sys.argv[1], encoding="utf-8"))
W, H, FPS, SECONDS, OUT = job["w"], job["h"], job["fps"], job["seconds"], job["out"]
FRAMES, rnd = max(2, round(FPS * SECONDS)), random.Random(job.get("seed", 1))
TALL = W / H < 1
say = lambda **k: print("@@" + json.dumps(k), flush=True)
lin = lambda h: tuple((c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))) + (1.0,)
mix = lambda a, b, k: tuple(x + (y - x) * k for x, y in zip(a, b))
DARK, LIGHT, ACCENT, ACCENT2 = (lin(c) for c in job["colors"])
smooth = lambda x: (lambda c: c * c * (3 - 2 * c))(min(1, max(0, x)))
WHITE = (1, 1, 1, 1)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.system.use_online_access = False
for module in ("cycles", "io_scene_gltf2"):
    bpy.ops.preferences.addon_enable(module=module)
scene = bpy.context.scene
scene.render.engine = "CYCLES"


# ── small tools ──
def material(name, color=(0.8, 0.8, 0.8, 1), **k):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = color
    for key, v in k.items(): b.inputs[key.replace("_", " ")].default_value = v
    return m, m.node_tree, b


def node(tree, kind, **k):
    n = tree.nodes.new(kind)
    for key, v in k.items():
        if hasattr(n, key): setattr(n, key, v)
        else: n.inputs[key.replace("_", " ")].default_value = v
    return n


def mesh(name, verts, faces, mat=None, soft=True):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    if mat: me.materials.append(mat)
    if soft: me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return o


def grid(name, size, n, mat, z=lambda x, y: 0.0):
    v = [((i / n - 0.5) * size, (j / n - 0.5) * size) for j in range(n + 1) for i in range(n + 1)]
    return mesh(name, [(x, y, z(x, y)) for x, y in v], [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)], mat)


def aim(o, to): o.rotation_euler = (Vector(to) - Vector(o.location)).to_track_quat("-Z", "Y").to_euler()


def lamp(kind, at, power, color=(1, 1, 1), size=1.0, size_y=None, to=(0, 0, 0.5), **k):
    d = bpy.data.lights.new(kind.lower(), kind); d.energy = power; d.color = color[:3]
    o = bpy.data.objects.new(d.name, d); scene.collection.objects.link(o)
    if kind == "AREA":
        d.shape = "RECTANGLE"; d.size = size; d.size_y = size_y or size
    for key, v in k.items(): setattr(d, key, v)
    o.location = at; aim(o, to); return o


def only_product(*lamps):  # these lights are seen on the product alone, not as white panels in the floor
    for o in lamps: o.light_linking.receiver_collection = hero_only


def every(paint):  # calls paint(seconds, share of the shot, frame) for each frame; what it sets is kept for that frame
    for f in range(FRAMES): paint(f / FPS, f / (FRAMES - 1), f + 1)


def moving(socket, value):  # a value that changes with time
    def go(t, u, f):
        socket.default_value = value(t); socket.keyframe_insert("default_value", frame=f)
    every(go)


def sky(bottom, top, power=1.0, middle=None):
    w = bpy.data.worlds.new("sky"); scene.world = w; w.use_nodes = True; t = w.node_tree
    bg = next(n for n in t.nodes if n.type == "BACKGROUND"); bg.inputs["Strength"].default_value = power
    c, s, r = node(t, "ShaderNodeTexCoord"), node(t, "ShaderNodeSeparateXYZ"), node(t, "ShaderNodeValToRGB")
    t.links.new(c.outputs["Generated"], s.inputs[0]); t.links.new(s.outputs["Z"], r.inputs[0]); t.links.new(r.outputs[0], bg.inputs["Color"])
    e = r.color_ramp.elements; e[0].color = bottom; e[0].position = 0.0; e[1].color = top; e[1].position = 0.55
    if middle: e.new(0.16).color = middle


# ── the product: 1 metre at its longest, standing on the floor, in the middle ──
FORM = job.get("as", "model")


def picture(tree, path, clip=True):  # a picture, or a recording as numbered pictures ("frames": how many)
    n = node(tree, "ShaderNodeTexImage", extension="CLIP" if clip else "EXTEND", interpolation="Cubic"); im = bpy.data.images.load(path); n.image = im
    if job.get("frames"):
        im.source = "SEQUENCE"; u = n.image_user; u.frame_duration, u.frame_start, u.frame_offset, u.use_auto_refresh = job["frames"], 1, 0, True
    return n


def pixels(path):  # rows from the bottom up, colours as on the screen
    im = bpy.data.images.load(path); w, h = im.size; a = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)


def edge_color(a):  # what a picture has around its border
    n = max(1, min(a.shape[:2]) // 40); rim = np.concatenate([x.reshape(-1, 4) for x in (a[:n], a[-n:], a[:, :n], a[:, -n:])]); rim = rim[rim[:, 3] > 0.5]
    c = np.median(rim, axis=0)[:3] if len(rim) else np.ones(3); return tuple(float(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)


def uv(o, at):  # at(x, y, z) → place in the picture, for every corner
    me = o.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    layer = me.uv_layers.new(name="uv")
    for l in me.loops: layer.data[l.index].uv = at(*me.vertices[l.vertex_index].co)


def lathe(name, prof, mat, N=128, around=None):  # a turned shape; `around(turn 0-1, z)` gives its place in the label, front = 0.5
    ring = N + 1; v = [(-r * math.sin(math.tau * i / N), r * math.cos(math.tau * i / N), z) for r, z in prof for i in range(ring)]
    f = [(j * ring + i, j * ring + i + 1, (j + 1) * ring + i + 1, (j + 1) * ring + i) for j in range(len(prof) - 1) for i in range(N)]; o = mesh(name, v, f, mat)
    if around:
        layer = o.data.uv_layers.new(name="uv")
        for l in o.data.loops: i = l.vertex_index % ring; layer.data[l.index].uv = around(i / N, prof[l.vertex_index // ring][1])
    else: o.data.set_sharp_from_angle(angle=0.7)
    return o


def label(name, path, back, **k):  # printed on: where the picture ends or is see-through, the colour behind it is seen
    m, t, b = material(name, back, **k); n = picture(t, path); x = node(t, "ShaderNodeMix", data_type="RGBA"); link = t.links.new
    link(n.outputs["Alpha"], x.inputs["Factor"]); link(n.outputs["Color"], x.inputs["B"]); x.inputs["A"].default_value = back; link(next(o for o in x.outputs if o.type == "RGBA"), b.inputs["Base Color"]); return m


def slab(name, w, h, d, r, mat, soft=0.0):  # a plate with round corners, standing, front at y = 0
    pts = [(cx + r * math.cos(q), cz + r * math.sin(q)) for cx, cz, s in ((w / 2 - r, r, -90), (w / 2 - r, h - r, 0), (r - w / 2, h - r, 90), (r - w / 2, r, 180)) for q in (math.radians(s + 90 * i / 12) for i in range(13))]; n = len(pts)
    if not d: return mesh(name, [(x, 0, z) for x, z in pts], [tuple(range(n))], mat, False)
    o = mesh(name, [(x, 0, z) for x, z in pts] + [(x, d, z) for x, z in pts], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [((i + 1) % n, i, n + i, n + (i + 1) % n) for i in range(n)], mat)
    if soft: q = o.modifiers.new("edge", "BEVEL"); q.width = soft; q.segments = 4; q.limit_method = "ANGLE"; q.harden_normals = True
    o.data.set_sharp_from_angle(angle=0.6); return o


def screen_glass(path):  # what the screen shows gives light by itself; the glass on it reflects the studio
    m, t, b = material("screen", (0.002, 0.002, 0.003, 1), Roughness=0.08); b.inputs["Specular IOR Level"].default_value = 0.12; n = picture(t, path, False)
    t.links.new(n.outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 1.0; return m


def cover(o, w, h, z0, ratio):  # the picture fills the plate; what is too much is cut at the sides or at the bottom
    sx, sy = min(1, (w / h) / ratio), min(1, ratio / (w / h)); uv(o, lambda x, y, z: (0.5 + x / w * sx, 1 - sy + (z - z0) / h * sy))


def model():
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=job["model"]); out = [o for o in bpy.data.objects if o not in before]
    for o in list(out):
        if o.type in ("CAMERA", "LIGHT"):
            out.remove(o); bpy.data.objects.remove(o)
    return out


def cutout():  # a photo without its background gets a little body, so light and shadow have something to hold on to
    a = pixels(job["media"]); H0, W0 = a.shape[:2]; step = max(1, max(H0, W0) // 260); al = a[::step, ::step, 3]; ny, nx = al.shape
    d, now = np.zeros((ny, nx)), np.pad(al > 0.5, 1)
    while now.any():  # steps from the edge
        d += now[1:-1, 1:-1]; now = now & np.roll(now, 1, 0) & np.roll(now, -1, 0) & np.roll(now, 1, 1) & np.roll(now, -1, 1)
    R = max(1.0, d.max()); q = np.clip(d / R, 0, 1); deep = np.sqrt(1 - (1 - q) ** 2) * R * 0.42
    for _ in range(max(3, int(R * 0.12))): e = np.pad(deep, 1, mode="edge"); deep = (e[1:-1, 1:-1] * 4 + e[:-2, 1:-1] + e[2:, 1:-1] + e[1:-1, :-2] + e[1:-1, 2:]) / 8 * (al > 0.02)
    near = np.pad(al > 0.02, 1); near = near[1:-1, 1:-1] | near[:-2, 1:-1] | near[2:, 1:-1] | near[1:-1, :-2] | near[1:-1, 2:]; m, t, b = material("photo", Roughness=0.42); n = picture(t, job["media"]); link = t.links.new
    link(n.outputs["Color"], b.inputs["Base Color"]); link(n.outputs["Alpha"], b.inputs["Alpha"]); link(n.outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 0.22  # a photo brings its own light along
    out = []
    for s in (-1, 1):
        ids, v, f = -np.ones((ny, nx), int), [], []
        for j, i in zip(*np.nonzero(near)): ids[j, i] = len(v); v.append(((i - nx / 2), s * float(deep[j, i]), float(j)))
        for j in range(ny - 1):
            for i in range(nx - 1):
                c = (ids[j, i], ids[j, i + 1], ids[j + 1, i + 1], ids[j + 1, i])
                if min(c) >= 0: f.append(tuple(int(x) for x in (c if s < 0 else c[::-1])))
        o = mesh("photo", v, f, m); uv(o, lambda x, y, z: ((x + nx / 2 + 0.5) / nx, (z + 0.5) / ny)); out.append(o)
    return out


def box():
    a = pixels(job["media"]); ratio = min(2.5, max(0.4, a.shape[1] / a.shape[0])); w, h = ratio, 1.0; d = 0.36 * min(w, h) + 0.08; back = edge_color(a); card, _, _ = material("card", back, Roughness=0.38)
    o = slab("box", w, h, d, 0.004, card, 0.004); f = slab("front", w - 0.012, h - 0.012, 0, 0.002, label("print", job["media"], back, Roughness=0.34)); f.location.y = -0.0006
    uv(f, lambda x, y, z: (x / w + 0.5, z / h)); return [o, f]


def printed(path, r, z0, z1):  # how a label goes around: a wide one all the way, any other one on the front
    a = pixels(path); ratio = a.shape[1] / a.shape[0]; round_ = math.tau * r; h = z1 - z0; back = edge_color(a)
    if ratio >= 1.7: k = max(round_ / ratio, h); return back, lambda u, z: (0.5 + (u - 0.5) * round_ / (k * ratio), 0.5 + (z - (z0 + z1) / 2) / k)
    k = min(h * 0.94, round_ * 0.44 / ratio); return back, lambda u, z: (0.5 + (u - 0.5) * round_ / (k * ratio), 0.5 + (z - (z0 + z1) / 2) / k)


def can():
    steel, _, _ = material("steel", (0.82, 0.83, 0.85, 1), Metallic=1.0, Roughness=0.2); back, at = printed(job["media"], 33, 9, 108)
    return [lathe("rims", [(0, 3), (22, 3), (24, 0), (26, 1), (32.6, 9)], steel), lathe("top", [(32.6, 108), (27.5, 118), (27.2, 120.5), (27.9, 121.6), (27, 122), (26, 121.4), (25.4, 117), (0, 117)], steel), lathe("label", [(32.6, 9), (33, 11), (33, 106), (32.6, 108)], label("print", job["media"], back, Roughness=0.27, Metallic=0.35, Coat_Weight=0.4), around=at)]


def bottle():
    back, at = printed(job["media"], 34, 14, 118); shell, _, _ = material("shell", back, Roughness=0.24, Coat_Weight=0.5); lid, _, _ = material("lid", mix(DARK, (0, 0, 0, 1), 0.2), Roughness=0.3)
    arc = [(34 - 20 * (1 - math.cos(q)) , 124 + 22 * math.sin(q)) for q in (math.pi / 2 * i / 14 for i in range(15))]
    return [lathe("body", [(0, 1), (29, 0.4), (32, 1.4), (33.6, 3.6), (34, 7), (34, 14)], shell), lathe("label", [(34, 14), (34, 118)], label("print", job["media"], back, Roughness=0.3, Coat_Weight=0.3), around=at), lathe("shoulder", [(34, 118)] + arc + [(14, 151)], shell), lathe("lid", [(0, 150), (17.4, 150), (18, 150.8), (18, 177.4), (17.2, 178.4), (0, 178.6)], lid)]


def shown():  # width by height of what the screen shows
    im = bpy.data.images.load(job["media"]); return im.size[0] / max(1, im.size[1])


def phone():
    ratio = shown(); h = 1.0; w = h * min(0.62, max(0.46, ratio if ratio < 0.8 else 0.47)); metal, _, _ = material("frame", (0.07, 0.072, 0.078, 1), Metallic=1.0, Roughness=0.32); black, _, _ = material("glass", (0.003, 0.003, 0.004, 1), Roughness=0.06)
    r = w * 0.155; g = 0.013; body = slab("frame", w, h, 0.054, r, metal, 0.008); glass = slab("glass", w - 0.007, h - 0.007, 0, r - 0.004, black, 0); glass.location = (0, -0.0008, 0.0035)
    sw, sh = w - 2 * g - 0.007, h - 2 * g - 0.007; s = slab("screen", sw, sh, 0, r - g, screen_glass(job["media"])); s.location = (0, -0.0016, g + 0.0035); cover(s, sw, sh, 0, ratio)
    out = [body, glass, s]
    for x, z0, l in ((w / 2, 0.66, 0.1), (-w / 2, 0.74, 0.055), (-w / 2, 0.66, 0.055)):
        k = slab("key", 0.008, l, 0.016, 0.003, metal, 0.001); k.location = (x, 0.019, z0); out.append(k)
    lens = lathe("lens", [(0, 0), (0.0085, 0)], black, 32); lens.rotation_euler = (math.pi / 2, 0, 0); lens.location = (0, -0.0024, h - 0.036); out.append(lens); return out


def laptop():
    ratio = shown(); w = 1.5; sh = (w - 0.05) / min(1.85, max(1.4, ratio)); lidh = sh + 0.075; deep = 1.02; alu, _, _ = material("aluminium", (0.42, 0.43, 0.45, 1), Metallic=1.0, Roughness=0.34); black, _, _ = material("glass", (0.003, 0.003, 0.004, 1), Roughness=0.08); keys, _, _ = material("keys", (0.012, 0.012, 0.014, 1), Roughness=0.5); pad, _, _ = material("pad", (0.34, 0.35, 0.37, 1), Metallic=1.0, Roughness=0.42)
    flat = Matrix.Rotation(-math.pi / 2, 4, "X")  # a plate lies down, its front looking up
    def lie(o, x, y, z): o.matrix_world = Matrix.Translation((x, y, z)) @ flat; return o
    out = [lie(slab("base", w, deep, 0.045, 0.05, alu, 0.006), 0, -deep, 0.047)]; v, f = [], []
    for row in range(6):
        y = -0.12 - row * 0.077; n = 14 if row < 5 else 9; wide_ = [1.0] * n
        if row == 5: wide_ = [1, 1, 1.25, 5, 1.25, 1, 1, 1, 1]
        kx = -0.64; unit = 1.28 / sum(wide_)
        for q in wide_:
            j = len(v); a, b = kx + 0.006, kx + q * unit - 0.006; c, e = y, y - (0.064 if row else 0.04); v += [(a, e, 0.0474), (b, e, 0.0474), (b, c, 0.0474), (a, c, 0.0474), (a + 0.004, e + 0.004, 0.053), (b - 0.004, e + 0.004, 0.053), (b - 0.004, c - 0.004, 0.053), (a + 0.004, c - 0.004, 0.053)]
            f += [(j + 4, j + 5, j + 6, j + 7)] + [(j + i, j + (i + 1) % 4, j + 4 + (i + 1) % 4, j + 4 + i) for i in range(4)]; kx += q * unit
    out.append(mesh("keys", v, f, keys, False)); out.append(lie(slab("pad", 0.52, 0.32, 0, 0.018, pad), 0, -0.96, 0.0476))
    hinge = Matrix.Translation((0, -0.008, 0.052)) @ Matrix.Rotation(math.radians(-17), 4, "X")  # opened to 107 degrees
    lid = slab("lid", w, lidh, 0.022, 0.05, alu, 0.004); glass = slab("glass", w - 0.012, lidh - 0.012, 0, 0.045, black); sc = slab("screen", w - 0.05, sh, 0, 0.012, screen_glass(job["media"])); cover(sc, w - 0.05, sh, 0, ratio)
    for o, y, z in ((lid, 0, 0), (glass, -0.0008, 0.006), (sc, -0.0016, 0.05)): o.matrix_world = hinge @ Matrix.Translation((0, y, z))
    return out + [lid, glass, sc]


def outlines(a):  # the edges of what is inside (> 0.5), as closed lines, finer than one point of the picture
    ny, nx = a.shape; nxt = {}
    def cross(j, i, k):  # the point on edge k (0 below, 1 right, 2 above, 3 left) of the square at (j, i), and its name
        (p, q), name = [(((j, i), (j, i + 1)), (0, j, i)), (((j, i + 1), (j + 1, i + 1)), (1, j, i + 1)), (((j + 1, i), (j + 1, i + 1)), (0, j + 1, i)), (((j, i), (j + 1, i)), (1, j, i))][k]
        s, e = float(a[p]), float(a[q]); u = (0.5 - s) / (e - s) if e != s else 0.5; return name, (p[1] + (q[1] - p[1]) * u, p[0] + (q[0] - p[0]) * u)
    WAY = {1: [(3, 0)], 2: [(0, 1)], 3: [(3, 1)], 4: [(1, 2)], 5: [(3, 0), (1, 2)], 6: [(0, 2)], 7: [(3, 2)], 8: [(2, 3)], 9: [(2, 0)], 10: [(0, 1), (2, 3)], 11: [(2, 1)], 12: [(1, 3)], 13: [(1, 0)], 14: [(0, 3)]}
    b = a > 0.5; code = b[:-1, :-1] * 1 + b[:-1, 1:] * 2 + b[1:, 1:] * 4 + b[1:, :-1] * 8; at = {}
    for j, i in zip(*np.nonzero((code > 0) & (code < 15))):
        for s, e in WAY[int(code[j, i])]:
            (n0, p0), (n1, p1) = cross(j, i, s), cross(j, i, e); nxt[n0] = n1; at[n0] = p0; at[n1] = p1
    lines = []
    while nxt:
        s = k = next(iter(nxt)); l = []
        while k in nxt: l.append(at[k]); k = nxt.pop(k)
        if k == s and len(l) > 7: lines.append(l)
    return lines


def thin(l, tol):  # fewer points, the same line (Douglas-Peucker on a closed line)
    P = np.array(l); far = int(np.argmax(((P - P[0]) ** 2).sum(1))); keep = {0, far}; todo = [(0, far), (far, len(P))]; Q = np.vstack([P, P[:1]])
    while todo:
        s, e = todo.pop()
        if e - s < 2: continue
        d = Q[e] - Q[s]; n = math.hypot(*d) or 1e-9; off = np.abs(d[0] * (Q[s + 1:e, 1] - Q[s, 1]) - d[1] * (Q[s + 1:e, 0] - Q[s, 0])) / n; k = int(np.argmax(off))
        if off[k] > tol: k += s + 1; keep.add(k); todo += [(s, k), (k, e)]
    return P[sorted(keep)]


def logo():  # the logo cut from a thick plate
    a = pixels(job["media"]); H0, W0 = a.shape[:2]
    if (a[..., 3] < 0.5).mean() > 0.01: al = a[..., 3]
    else:  # no see-through background: what differs from the border is the logo
        rim = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])[:, :3]; al = np.clip((np.sqrt(((a[..., :3] - np.median(rim, axis=0)) ** 2).sum(-1)) - 0.08) / 0.25, 0, 1)
    k = max(1, round(max(H0, W0) / 700)); al = al[:H0 // k * k, :W0 // k * k].reshape(H0 // k, k, W0 // k, k).mean((1, 3)) if k > 1 else al
    al = np.pad(al, 2); size_ = max(al.shape); cu = bpy.data.curves.new("logo", "CURVE"); cu.dimensions = "2D"; cu.fill_mode = "BOTH"; found = [l for l in outlines(al)]
    if not found or len(found) > 400: sys.exit("no clear shape was found in the logo: use a picture with a see-through background")
    ys, xs = np.nonzero(al > 0.5); high, long = int(np.ptp(ys)) + 1, int(np.ptp(xs)) + 1; thick = 0.16 * min(high, long * 0.6)
    for l in found:
        P = thin(l, 0.25); s = cu.splines.new("POLY"); s.points.add(len(P) - 1); s.use_cyclic_u = True
        for q, (x, y) in zip(s.points, P): q.co = (x, y, 0, 1)
    cu.extrude = thick / 2; cu.bevel_depth = min(0.014 * high, 1.6); cu.bevel_resolution = 3; cu.offset = -cu.bevel_depth; tmp = bpy.data.objects.new("logo", cu); scene.collection.objects.link(tmp); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(tmp); o = bpy.data.objects.new("logo", me); scene.collection.objects.link(o); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=0.5)
    finish = job.get("finish", "own"); m, t, b = material("finish", {"gold": (0.86, 0.52, 0.17, 1), "chrome": (0.8, 0.82, 0.85, 1), "light": (0, 0, 0, 1)}.get(finish, WHITE), Roughness={"gold": 0.24, "chrome": 0.16}.get(finish, 0.28), Metallic=1.0 if finish in ("gold", "chrome") else 0.0)
    if finish in ("own", "light"):
        n = picture(t, job["media"], False); h1, w1 = al.shape; uv(o, lambda x, y, z: ((x - 1.5) / (w1 - 4), (y - 1.5) / (h1 - 4))); t.links.new(n.outputs["Color"], b.inputs["Base Color" if finish == "own" else "Emission Color"]); b.inputs["Emission Strength"].default_value = 3.2 if finish == "light" else 0
        b.inputs["Coat Weight"].default_value = 0.5
        ink = a[..., :3][a[..., 3] > 0.5]  # a dark logo cannot shine in its own colour
        if finish == "light" and len(ink) and ink.max(1).mean() < 0.35: b.inputs["Emission Strength"].default_value = 3.2; t.links.remove(b.inputs["Emission Color"].links[0]); b.inputs["Emission Color"].default_value = ACCENT2
    me.materials.clear(); me.materials.append(m); o.rotation_euler = (math.pi / 2 - math.radians(12), 0, 0); return [o]  # it leans back a little and catches the light


parts = {"model": model, "cutout": cutout, "box": box, "can": can, "bottle": bottle, "phone": phone, "laptop": laptop, "logo": logo}[FORM]()
bpy.context.view_layer.update()
corners = [o.matrix_world @ Vector(c) for o in parts if o.type == "MESH" for c in o.bound_box]
lo, hi = (Vector([f(c[i] for c in corners) for i in range(3)]) for f in (min, max))
size = hi - lo; k = 1 / max(size); dim = size * k; tall, wide = dim.z, math.hypot(dim.x, dim.y)
hero = bpy.data.objects.new("hero", None); scene.collection.objects.link(hero)
for o in parts:
    if o.parent is None: o.parent = hero
hero_only = bpy.data.collections.new("product")
for o in parts:
    if o.type == "MESH" and not o.name.startswith("screen"): hero_only.objects.link(o)  # no lamp may wash out what a screen shows
base = 0.0  # how high the product stands


# ── the places ──
def studio():
    sky((0, 0, 0, 1), mix(DARK, ACCENT, 0.12), 0.25)
    m, t, b = material("floor", mix(DARK, (0, 0, 0, 1), 0.3)); b.inputs["Specular IOR Level"].default_value = 0.7
    n, r = node(t, "ShaderNodeTexNoise", Scale=5.0, Detail=5.0), node(t, "ShaderNodeMapRange")
    r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = 0.08, 0.3
    t.links.new(n.outputs[0], r.inputs["Value"]); t.links.new(r.outputs[0], b.inputs["Roughness"]); grid("floor", 40, 1, m)
    wall, _, _ = material("wall", mix(DARK, ACCENT, 0.18), Roughness=0.9)
    grid("wall", 40, 1, wall).matrix_world = Matrix.Translation((0, 6, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    mid = (0, 0, tall * 0.5)
    lamp("AREA", (0, 5.2, 0.2), 260, mix(ACCENT, ACCENT2, 0.3), 6, 0.6, to=(0, 6, 2.2))  # a glow on the wall behind
    only_product(lamp("AREA", (-1.7, 0.7, 1.1), 42, mix(WHITE, ACCENT2, 0.12), 0.35, 2.2, to=mid), lamp("AREA", (1.6, 1.0, 1.2), 55, (1, 0.97, 0.93), 0.3, 2.4, to=mid))
    lamp("AREA", (0.2, -0.3, 2.6), 26, WHITE, 1.4, 0.9, to=(0, 0, 0.3))
    sweep = lamp("AREA", (-2.2, -1.6, 1.4), 30, WHITE, 0.25, 1.8); only_product(sweep)
    def go(t, u, f):
        a = -2.5 + 2.3 * smooth(u); sweep.location = (2.4 * math.cos(a), 2.4 * math.sin(a), 1.3); aim(sweep, mid)
        for p in ("location", "rotation_euler"): sweep.keyframe_insert(p, frame=f)
    every(go)


def water():
    warm = mix(ACCENT2, (1.0, 0.42, 0.16, 1), 0.55); mid = (0, 0, tall * 0.5)
    sky(mix(warm, (1, 0.75, 0.5, 1), 0.35), mix(DARK, ACCENT, 0.35), 0.85, mix(warm, ACCENT, 0.45))
    m, t, b = material("water", mix(DARK, (0, 0.01, 0.015, 1), 0.6), Roughness=0.03, IOR=1.33); b.inputs["Specular IOR Level"].default_value = 0.9
    link = t.links.new; c = node(t, "ShaderNodeNewGeometry")
    n = node(t, "ShaderNodeTexNoise", noise_dimensions="4D", Scale=2.6, Detail=3.0, Roughness=0.5); link(c.outputs["Position"], n.inputs["Vector"]); moving(n.inputs["W"], lambda s: s * 0.32)
    w = node(t, "ShaderNodeTexWave", wave_type="RINGS", rings_direction="SPHERICAL", Scale=2.4, Distortion=0.6); link(c.outputs["Position"], w.inputs["Vector"]); moving(w.inputs["Phase Offset"], lambda s: -s * 3.2)
    # rings around the product that die out, on top of a slow swell
    d, f = node(t, "ShaderNodeVectorMath", operation="LENGTH"), node(t, "ShaderNodeMapRange"); link(c.outputs["Position"], d.inputs[0]); link(d.outputs["Value"], f.inputs["Value"])
    for name, v in (("From Min", wide * 0.3), ("From Max", 2.6), ("To Min", 0.45), ("To Max", 0.0)): f.inputs[name].default_value = v
    u, a = node(t, "ShaderNodeMath", operation="MULTIPLY"), node(t, "ShaderNodeMath", operation="ADD")
    link(w.outputs[1], u.inputs[0]); link(f.outputs[0], u.inputs[1]); link(n.outputs[0], a.inputs[0]); link(u.outputs[0], a.inputs[1])
    p = node(t, "ShaderNodeBump", Strength=0.22, Distance=0.12); link(a.outputs[0], p.inputs["Height"]); link(p.outputs[0], b.inputs["Normal"])
    grid("water", 120, 1, m)
    only_product(lamp("AREA", (-2.2, 1.6, 1.4), 90, mix(warm, WHITE, 0.3), 0.5, 2.4, to=mid), lamp("AREA", (2.2, 1.0, 1.5), 60, mix(WHITE, ACCENT, 0.25), 0.4, 2.2, to=mid), lamp("AREA", (-1.6, -2.4, 2.0), 30, (1, 0.93, 0.86), 1.2, to=mid))


def sun():
    global base
    tone = mix(mix(ACCENT2, WHITE, 0.45), (0.86, 0.62, 0.46, 1), 0.45); sky((0.55, 0.62, 0.75, 1), (0.5, 0.62, 0.85, 1), 0.35)
    m, t, b = material("plaster", tone, Roughness=0.85)
    n, p = node(t, "ShaderNodeTexNoise", Scale=9.0, Detail=9.0, Roughness=0.62), node(t, "ShaderNodeBump", Strength=0.16, Distance=0.05)
    t.links.new(n.outputs[0], p.inputs["Height"]); t.links.new(p.outputs[0], b.inputs["Normal"])
    grid("ground", 30, 1, m); grid("wall", 30, 1, m).matrix_world = Matrix.Translation((0, 1.5, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    def drum(r, z1, x=0, y=0):  # a round block with a soft edge
        N, e = 96, 0.012; prof = [(r, 0), (r, z1 - e), (r - e * 0.3, z1 - e * 0.3), (r - e, z1), (0, z1)]
        v = [(x + q * math.cos(math.tau * i / N), y + q * math.sin(math.tau * i / N), z) for q, z in prof for i in range(N)]
        o = mesh("podium", v, [(j * N + i, j * N + (i + 1) % N, (j + 1) * N + (i + 1) % N, (j + 1) * N + i) for j in range(len(prof) - 1) for i in range(N)], m)
        o.data.set_sharp_from_angle(angle=0.6)
    r = max(0.36, wide * 0.72); base = 0.2; drum(r, base); drum(r * 0.62, 0.42, r * 1.75, 0.55); drum(r * 1.5, 0.09, -r * 1.2, 0.45)
    d = Vector((1.0, 1.35, -1.05)).normalized(); s = lamp("SUN", (0, 0, 5), 5.2, (1, 0.86, 0.68), angle=0.012); s.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    only_product(lamp("AREA", (-1.4, -1.8, 1.5), 16, (1, 0.93, 0.85), 0.9, 1.6, to=(0, 0, base + tall * 0.5)), lamp("AREA", (1.7, -0.2, 1.4), 16, WHITE, 0.3, 1.8, to=(0, 0, base + tall * 0.5)))
    # palm-like branches outside the picture: only their shadows are seen
    leaf = [(0, 0), (0.05, 0.12), (0.062, 0.3), (0.04, 0.52), (0, 0.7), (-0.04, 0.52), (-0.062, 0.3), (-0.05, 0.12)]
    lm, _, _ = material("leaf", (0.02, 0.05, 0.02, 1)); twigs = []
    for _ in range(5):
        v, fc, bend = [], [], rnd.uniform(-0.25, 0.25)
        for i in range(26):
            q = i / 25; ox, oy = bend * q * q * 1.4, q * 2.2; a = (1.15 - 0.5 * q) * (1 if i % 2 else -1); g = 0.58 + 0.63 * math.sin(math.pi * (0.15 + 0.8 * q)); j = len(v)
            v += [(ox + (x * math.cos(a) + y * math.sin(a)) * g, oy + (-x * math.sin(a) + y * math.cos(a)) * g, 0) for x, y in leaf]; fc.append(tuple(range(j, j + 8)))
        o = mesh("branch", v, fc, lm, False); o.visible_camera = o.visible_glossy = o.visible_diffuse = False
        twigs.append((o, rnd.uniform(-0.9, 1.0), rnd.uniform(-1.4, -0.4), rnd.uniform(-0.9, 0.7), rnd.random() * 6))
    turn = d.to_track_quat("Z", "Y").to_matrix().to_4x4(); start = Matrix.Translation(Vector((0, 0.3, 0.8)) - d * 4.5) @ turn
    def go(t, u, f):
        for o, x, y, a, ph in twigs:
            o.matrix_world = start @ Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a + 0.045 * math.sin(t * 0.9 + ph) + 0.02 * math.sin(t * 2.3 + ph * 2), 4, "Z")
            for p in ("location", "rotation_euler", "scale"): o.keyframe_insert(p, frame=f)
    every(go)


def silk():
    sky(mix(DARK, ACCENT, 0.3), mix(LIGHT, ACCENT2, 0.4), 0.35)
    m, t, b = material("silk", mix(ACCENT2, WHITE, 0.12), Roughness=0.34, Metallic=0.35)
    for name, v in (("Sheen Weight", 0.5), ("Anisotropic", 0.6), ("Specular IOR Level", 0.6)): b.inputs[name].default_value = v
    def lift(x, y, s=0.0):
        d = math.hypot(x, y); q = x * 0.86 + y * 0.5 + 0.28 * math.sin(y * 1.9 - s * 0.5) + 0.12 * math.sin(x * 2.7 + y * 1.3 + s * 0.35)
        w = 0.5 * math.sin(q * 4.1 - s * 0.95) + 0.27 * math.sin(q * 7.9 + y * 1.2 - s * 1.25) + 0.12 * math.sin(q * 13.1 - y * 2.1 - s * 0.7)
        return (0.19 * w + 0.03 + 0.2 * smooth((y - 0.3) / 3) * max(0, y)) * smooth((d - wide * 0.42) / 0.75) - 0.004
    o = grid("silk", 9, 300, m, lift); co = [0.0] * (len(o.data.vertices) * 3); o.data.vertices.foreach_get("co", co); xy = list(zip(co[0::3], co[1::3]))
    def shape(sc, dg=None):
        s = (sc.frame_current + sc.frame_subframe - 1) / FPS
        for i, (x, y) in enumerate(xy): co[i * 3 + 2] = lift(x, y, s)
        o.data.vertices.foreach_set("co", co); o.data.update()
    bpy.app.handlers.frame_change_pre.append(shape)
    lamp("AREA", (-2.4, 1.6, 1.5), 85, (1, 0.96, 0.92), 0.7, 2.6, to=(0, 0, 0.2)); lamp("AREA", (2.0, 1.8, 1.7), 60, mix(WHITE, ACCENT2, 0.4), 0.6, 2.2, to=(0, 0, 0.3))
    lamp("AREA", (0.6, -1.8, 2.6), 32, WHITE, 1.6, to=(0, 0, 0.3))


def around(name, turn, power, tilt=0):  # a photograph of a real place, all around: it gives the light and is the background; `turn` (0-1): what is behind the product; `tilt`: degrees, to see more of what is above the ground
    w = bpy.data.worlds.new("place"); scene.world = w; w.use_nodes = True; t = w.node_tree; bg = next(n for n in t.nodes if n.type == "BACKGROUND"); bg.inputs["Strength"].default_value = power
    c, m, e = node(t, "ShaderNodeTexCoord"), node(t, "ShaderNodeMapping"), node(t, "ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(os.path.join(job["places"], name + ".hdr"))
    m.inputs["Rotation"].default_value = (math.radians(tilt), 0, math.pi / 2 - math.tau * turn); t.links.new(c.outputs["Generated"], m.inputs[0]); t.links.new(m.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], bg.inputs["Color"])
    w.cycles.sampling_method = "MANUAL"; w.cycles.sample_map_resolution = 1024


def surface(name, size, rough=1.0, bump=0.5, wet=0.0, tint=None):  # a photographed surface, `size` metres to one picture
    m, t, b = material(name); link = t.links.new; c, s = node(t, "ShaderNodeNewGeometry"), node(t, "ShaderNodeMapping"); s.inputs["Scale"].default_value = (1 / size,) * 3; s.inputs["Location"].default_value = (0.37, 0.21, 0); link(c.outputs["Position"], s.inputs[0])
    def pic(kind, data):
        n = node(t, "ShaderNodeTexImage"); n.image = bpy.data.images.load(os.path.join(job["places"], f"{name}_{kind}.jpg")); link(s.outputs[0], n.inputs[0])
        if data: n.image.colorspace_settings.name = "Non-Color"
        return n
    color, r, n = pic("diff", False), pic("rough", True), pic("nor_gl", True); q = node(t, "ShaderNodeNormalMap", Strength=bump); link(n.outputs[0], q.inputs["Color"]); link(q.outputs[0], b.inputs["Normal"]); k = node(t, "ShaderNodeMath", operation="MULTIPLY"); k.inputs[1].default_value = rough; link(r.outputs[0], k.inputs[0])
    if tint:
        a = node(t, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); a.inputs[0].default_value = 1; a.inputs[7].default_value = tint; link(color.outputs[0], a.inputs[6]); link(a.outputs[2], b.inputs["Base Color"])
    else: link(color.outputs[0], b.inputs["Base Color"])
    if wet:  # puddles: smooth, dark and flat where the slow noise is high
        z, g = node(t, "ShaderNodeTexNoise", Scale=1.7, Detail=3.0), node(t, "ShaderNodeMapRange"); link(c.outputs["Position"], z.inputs["Vector"]); link(z.outputs[0], g.inputs["Value"])
        for x, v in (("From Min", 0.6 - wet * 0.3), ("From Max", 0.72 - wet * 0.3), ("To Min", 1.0), ("To Max", 0.0)): g.inputs[x].default_value = v
        for i, o in ((k.inputs[1], rough), (q.inputs["Strength"], bump)):
            y = node(t, "ShaderNodeMath", operation="MULTIPLY_ADD"); y.inputs[1].default_value = o; y.inputs[2].default_value = 0.03; link(g.outputs[0], y.inputs[0]); link(y.outputs[0], i)
    else: link(k.outputs[0], b.inputs["Roughness"])
    return m, t, b


def top(m, t=None):  # a table: a thick plate with a soft front edge
    d, z = 1.25, 0.07; o = grid("table", 1, 1, m); o.data.clear_geometry(); x = max(2.4, wide * 3); e = 0.012
    prof = [(-6, -z), (-6, 0), (d - e, 0), (d - e * 0.3, -e * 0.3), (d, -e), (d, -z)]; v = [(s, y, q) for y, q in prof for s in (-x, x)]; o.data.from_pydata(v, [], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(prof) - 1)]); o.data.materials.append(m); o.data.update()


def ground(m, t, b, near, far):  # real ground that turns into the ground of the photograph
    link = t.links.new; c, d, f = node(t, "ShaderNodeNewGeometry"), node(t, "ShaderNodeVectorMath", operation="LENGTH"), node(t, "ShaderNodeMapRange", interpolation_type="SMOOTHSTEP"); link(c.outputs["Position"], d.inputs[0]); link(d.outputs["Value"], f.inputs["Value"])
    for n, v in (("From Min", near), ("From Max", far), ("To Min", 1.0), ("To Max", 0.0)): f.inputs[n].default_value = v
    link(f.outputs[0], b.inputs["Alpha"]); grid("ground", far * 2, 1, m)


def key(power, color, side_=1):  # the photograph gives the light; these only draw the edges of the product
    mid = (0, 0, tall * 0.5); only_product(lamp("AREA", (-1.8 * side_, 0.9, 1.3), power, color, 0.4, 2.0, to=mid), lamp("AREA", (1.7 * side_, -1.2, 1.5), power * 0.6, WHITE, 0.7, 1.8, to=mid))


def marble():
    around("lythwood_room", 0.63, 0.5, 4)
    m, t, b = material("marble", (0.86, 0.85, 0.83, 1), Roughness=0.09); b.inputs["Coat Weight"].default_value = 0.3; link = t.links.new
    c, w, a, v = node(t, "ShaderNodeNewGeometry"), node(t, "ShaderNodeTexNoise", Scale=1.3, Detail=6.0, Roughness=0.6), node(t, "ShaderNodeVectorMath", operation="MULTIPLY_ADD"), []
    link(c.outputs["Position"], w.inputs["Vector"]); link(w.outputs["Color"], a.inputs[0]); a.inputs[1].default_value = (0.9, 0.9, 0.9); link(c.outputs["Position"], a.inputs[2])
    for scale, wide_, dark in ((1.1, 0.045, 0.75), (2.7, 0.02, 0.4)):  # a vein is where a slow noise crosses its middle
        n, d, f = node(t, "ShaderNodeTexNoise", Scale=scale, Detail=5.0, Roughness=0.55), node(t, "ShaderNodeMath", operation="SUBTRACT"), node(t, "ShaderNodeMapRange", interpolation_type="SMOOTHERSTEP"); link(a.outputs[0], n.inputs["Vector"]); link(n.outputs[0], d.inputs[0]); d.inputs[1].default_value = 0.5
        q = node(t, "ShaderNodeMath", operation="ABSOLUTE"); link(d.outputs[0], q.inputs[0]); link(q.outputs[0], f.inputs["Value"])
        for x, y in (("From Min", 0.0), ("From Max", wide_), ("To Min", dark), ("To Max", 0.0)): f.inputs[x].default_value = y
        v.append(f)
    s = node(t, "ShaderNodeMath", operation="ADD", use_clamp=True); link(v[0].outputs[0], s.inputs[0]); link(v[1].outputs[0], s.inputs[1]); r = node(t, "ShaderNodeMix", data_type="RGBA"); link(s.outputs[0], r.inputs[0]); r.inputs[6].default_value = (0.86, 0.85, 0.83, 1); r.inputs[7].default_value = (0.24, 0.24, 0.26, 1); link(r.outputs[2], b.inputs["Base Color"])
    top(m); key(26, (1, 0.95, 0.88, 1))


def wood():
    around("comfy_cafe", 0.3, 1.5, 4); m, t, b = surface("oak_veneer_01", 1.1, 0.75, 0.6); top(m); key(16, (1, 0.9, 0.78, 1))


def city():
    around("rathaus", 0.3, 0.3, 10); m, t, b = surface("asphalt_02", 1.4, 0.8, 0.8, wet=0.9, tint=(0.35, 0.36, 0.4, 1)); ground(m, t, b, 1.6, 4.0)
    key(60, mix(ACCENT2, WHITE, 0.35)); mid = (0, 0, tall * 0.5); only_product(lamp("AREA", (2.0, 0.9, 1.0), 34, mix(ACCENT, (0.25, 0.4, 1, 1), 0.5), 0.4, 2.0, to=mid))


def forest():
    around("forest_slope", 0.3, 0.9); m, t, b = surface("rock_boulder_dry", 1.6, 1.0, 1.0); ground(m, t, b, 1.0, 2.2); key(18, (1, 0.94, 0.8, 1))


{"studio": studio, "water": water, "sun": sun, "silk": silk, "marble": marble, "wood": wood, "city": city, "forest": forest}[job["set"]]()
if FORM == "logo":  # metal and glass show what stands around them: a wide soft panel in front, small ones at the sides
    mid = (0, 0, base + tall * 0.5)
    front = lamp("AREA", (0, -4.2, 1.8), 26, WHITE, 1.5, 2.4, to=mid); fill = lamp("AREA", (0, -4.6, 1.7), 13, mix(WHITE, ACCENT2, 0.2), 7, 2.4, to=mid)
    only_product(front, fill, lamp("AREA", (1.9, -1.3, 0.35), 26, mix(WHITE, ACCENT2, 0.35), 0.7, 0.5, to=mid), lamp("AREA", (-2.0, -0.9, 0.5), 22, mix(WHITE, ACCENT, 0.3), 0.6, 0.9, to=mid))
    def sweep(t, u, f): front.location.x = 2.6 - 5.2 * u; front.keyframe_insert("location", frame=f)  # the shine travels over the letters
    every(sweep)
hero.matrix_world = Matrix.Translation((0, 0, base)) @ Matrix.Scale(k, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))


# ── a product that opens up: its named parts move apart along its height ──
high, anchors = tall, []
if job.get("parts"):
    bpy.context.view_layer.update(); blocks = [(bpy.data.objects.get(n), i) for i, n in enumerate(job["parts"])]; gone = [n for n, (o, _) in zip(job["parts"], blocks) if not o]
    if gone: sys.exit(f"the model has no part called {gone[0]}")
    inside = {c for o, _ in blocks for c in [o, *o.children_recursive]}; rest = [o for o in parts if o.type == "MESH" and o not in inside]; blocks += [(o, -1) for o in rest] if len(rest) <= 12 else []
    def span(o):
        z = [(m.matrix_world @ Vector(c)) for m in [o, *o.children_recursive] if m.type == "MESH" for c in m.bound_box]; return (min(p.z for p in z), max(p.z for p in z), sum((p for p in z), Vector()) / len(z)) if z else (0, 0, Vector())
    blocks = sorted([(o, i, *span(o)) for o, i in blocks], key=lambda b: b[2] * 0.25 + b[3] * 0.75); gap = 0.09; z = base; moves_ = []
    for o, i, a, b, c in blocks: moves_.append((o, i, o.matrix_world.copy(), z - a, c)); z += b - a + gap
    high = z - gap - base
    def open_(t): return (1 - (1 - min(1, max(0, (t - 0.3) / 1.2))) ** 3) * (1 - smooth((t - SECONDS + 0.7) / 0.7))
    def apart(t, u, f):
        for o, i, home, up, c in moves_:
            o.matrix_world = Matrix.Translation((0, 0, up * open_(t))) @ home; o.keyframe_insert("location", frame=f)
    for o, *_ in moves_: w_ = o.matrix_world.copy(); o.parent = None; o.matrix_world = w_
    every(apart); anchors = sorted((i, c, up) for o, i, home, up, c in moves_ if i >= 0)

# ── what happens around it ──
def splash():  # a crown of water: every drop flies its own parabola, so any moment can be drawn alone
    R = wide * 0.5 + 0.05; TH, U = 1100, 70; th = np.repeat(np.arange(TH) / TH * math.tau, U); u = np.tile(np.arange(U) / (U - 1), TH); g = 9.81; q = np.random.default_rng(job.get("seed", 1)); fingers = 22
    def ring(seed, lo_, hi_, n):  # a value that changes smoothly around the crown
        a = np.zeros_like(th); w = np.random.default_rng(seed)
        for k in range(2, n): a += np.sin(k * th + w.uniform(0, 6.3)) * w.uniform(0.4, 1) / math.sqrt(k)
        a = (a - a.min()) / (np.ptp(a) or 1); return lo_ + (hi_ - lo_) * a
    s0 = int(q.integers(1e6)); high = min(1.0, tall * 1.25); top_ = math.sqrt(2 * g * 0.62 * high); f = th / math.tau * fingers; mid = (np.floor(f) + 0.5) / fingers * math.tau; peak = np.abs(np.cos((f - np.floor(f) - 0.5) * math.pi)) ** 1.5
    vz = top_ * ring(s0, 0.62, 1.0, 9) * (1 - 0.72 * u) * (0.86 + 0.2 * peak * (1 - u)); vr = ring(s0 + 1, 0.5, 1.0, 7) * 0.95 * high * (1 - 0.45 * u); born = u * 0.2; jit = q.normal(0, 1, (3, len(th))) * 0.004; 
    # where the sheet will tear: each finger falls into a few drops, each with its own middle and size
    per = 8; cut = np.sort(q.random((fingers, per - 1)) * 0.9 + 0.05, 1); fi = np.minimum(np.floor(f).astype(int), fingers - 1); seg = (u[:, None] > cut[fi]).sum(1); ends = np.concatenate([np.zeros((fingers, 1)), cut, np.ones((fingers, 1))], 1); um = (ends[fi, seg] + ends[fi, seg + 1]) / 2
    off = (q.normal(0, 0.24, (fingers, per)) / fingers * math.tau)[fi, seg]; big = (q.uniform(0.35, 1.0, (fingers, per)) ** 1.5 * 0.034 + 0.006)[fi, seg]; when = (0.1 + 0.2 * q.random((fingers, per)))[fi, seg]
    fall_ = lambda x: 1 - 0.72 * x; smooth_ = lambda c: c * c * (3 - 2 * c); key_ = fi * per + seg; many = np.maximum(np.bincount(key_, minlength=fingers * per), 1); mean_ = lambda v: (np.bincount(key_, v, fingers * per) / many)[key_]; vzm, vrm = mean_(vz), mean_(vr) * q.uniform(0.85, 1.15, fingers * per)[key_]
    life = 2 * top_ / g + 0.2; slow = life * 0.66 / (0.86 * SECONDS); start = 0.08 * SECONDS
    me = bpy.data.meshes.new("drops"); me.from_pydata([(0, 0, -5)] * len(th), [], []); o = bpy.data.objects.new("splash", me); scene.collection.objects.link(o); size_ = me.attributes.new("size", "FLOAT", "POINT")
    ng = bpy.data.node_groups.new("water", "GeometryNodeTree"); ng.interface.new_socket("G", in_out="INPUT", socket_type="NodeSocketGeometry"); ng.interface.new_socket("G", in_out="OUTPUT", socket_type="NodeSocketGeometry"); ln = ng.links.new; vox = 0.0085
    a, z, mp, pv, vm, sm, st = (ng.nodes.new(k) for k in ("NodeGroupInput", "NodeGroupOutput", "GeometryNodeMeshToPoints", "GeometryNodePointsToVolume", "GeometryNodeVolumeToMesh", "GeometryNodeSetShadeSmooth", "GeometryNodeSetMaterial"))
    at_ = ng.nodes.new("GeometryNodeInputNamedAttribute"); at_.data_type = "FLOAT"; at_.inputs["Name"].default_value = "size"
    for n in (pv, vm):
        if hasattr(n, "resolution_mode"): n.resolution_mode = "VOXEL_SIZE"
        elif "Resolution Mode" in n.inputs: n.inputs["Resolution Mode"].default_value = "Size"
        n.inputs["Voxel Size"].default_value = vox
    vm.inputs["Threshold"].default_value = 0.2; m, t, b = material("splash", mix(WHITE, ACCENT, 0.04), Roughness=0.0, IOR=1.33); b.inputs["Transmission Weight"].default_value = 1; st.inputs["Material"].default_value = m
    ln(a.outputs[0], mp.inputs["Mesh"]); ln(next(x for x in at_.outputs if x.enabled), mp.inputs["Radius"]); ln(mp.outputs[0], pv.inputs["Points"]); ln(next(x for x in at_.outputs if x.enabled), pv.inputs["Radius"]); ln(pv.outputs[0], vm.inputs["Volume"]); ln(vm.outputs[0], sm.inputs[0]); ln(sm.outputs[0], st.inputs["Geometry"]); ln(st.outputs[0], z.inputs[0])
    o.modifiers.new("water", "NODES").node_group = ng
    def shape(sc, dg=None):
        s = ((sc.frame_current + sc.frame_subframe - 1) / FPS - start) * slow; age0 = s - born; tear = smooth_(np.clip((age0 - when) / 0.16, 0, 1)); u_ = u + (um - u) * tear * 0.94; age = s - u_ * 0.2
        hold = np.clip(age0 / 0.34, 0, 1); pull = np.maximum(hold ** 1.3 * np.clip(1.25 - u * 2.6, 0, 1) * 0.9, tear * 0.95); a_ = th + (mid + off * tear - th) * pull; vz_ = vz / fall_(u) * fall_(u_); vz_ = vz_ + (vzm - vz_) * tear; vr_ = vr + (vrm - vr) * tear; rad = R + vr_ * age; z_ = vz_ * age - g / 2 * age ** 2
        alive = (age0 > 0) & (z_ > -0.03); co = np.stack([np.cos(a_) * rad + jit[0] * (1 - tear), np.sin(a_) * rad + jit[1] * (1 - tear), np.where(alive, base + z_ + jit[2] * (1 - tear), -5)], 1).astype(np.float32); fat = 0.0112 + 0.006 * hold * np.clip(1 - u * 2.6, 0, 1)
        me.attributes["position"].data.foreach_set("vector", co.ravel()); me.attributes["size"].data.foreach_set("value", np.where(alive, fat + (big - fat) * tear, 0.0).astype(np.float32)); me.update()
    bpy.app.handlers.frame_change_pre.append(shape)
    only_ = lamp("AREA", (0, 3.0, 0.9), 70, mix(WHITE, ACCENT, 0.15), 3.2, 1.6, to=(0, 0, 0.4)); only_.light_linking.receiver_collection = bpy.data.collections.new("splash"); only_.light_linking.receiver_collection.objects.link(o)  # light from behind makes water sparkle


def unveil():  # a thin cloth lies over the product and is pulled away; worked out from the first moment on, the same every time
    n = 84; side_ = 1.62 * tall + wide * 1.25 + 0.2; gap = side_ / n; P = np.stack(list(np.meshgrid(np.linspace(-side_ / 2, side_ / 2, n + 1), np.linspace(-side_ / 2, side_ / 2, n + 1), indexing="ij")) + [np.full((n + 1, n + 1), tall + 0.03)], -1); P[..., 2] += 0.002 * np.sin(P[..., 0] * 40 + P[..., 1] * 31); old = P.copy()
    # how thick the product is at every height, measured on the thing itself
    pts = np.array([(o.matrix_world @ v.co)[:] for o in parts if o.type == "MESH" for v in o.data.vertices]); pts = (pts - np.array([(lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z])) * k; layers = 60; ex = np.zeros((layers, 2)); idx = np.clip((pts[:, 2] / tall * layers).astype(int), 0, layers - 1); np.maximum.at(ex, idx, np.abs(pts[:, :2]))
    good = np.nonzero(ex.max(1) > 0)[0]; ex = np.stack([np.interp(np.arange(layers), good, ex[good, i]) for i in (0, 1)], 1) + 0.016; stand = max(0.36, wide * 0.72) if job["set"] == "sun" else 99; boxy = FORM in ("box", "phone", "laptop", "cutout"); power = 8 if boxy else 2
    def hit(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; i = np.clip(z / tall * layers, 0, layers - 1).astype(int); e = ex[i]; d = ((np.abs(x) / e[..., 0]) ** power + (np.abs(y) / e[..., 1]) ** power) ** (1 / power); inn = (d < 1) & (z < tall + 0.014)
        up = inn & (z > tall - 0.03); P[..., 2] = np.where(up, tall + 0.014, z); out = inn & ~up; s = np.where(out, 1 / np.maximum(d, 0.05), 1); P[..., 0] = x * s; P[..., 1] = y * s; floor = np.where(np.hypot(P[..., 0], P[..., 1]) < stand, 0.006, 0.006 - base); low = P[..., 2] < floor; P[..., 2] = np.where(low, floor, P[..., 2]); return inn | low
    ties = [(np.s_[a::2, :], np.s_[a + 1::2, :], gap, 0) for a in (0, 1)] + [(np.s_[:, a::2], np.s_[:, a + 1::2], gap, 1) for a in (0, 1)]
    def pull_together(P, held):
        for ax, step, stiff in ((0, 1, 1.0), (1, 1, 1.0), (0, 3, 0.25), (1, 3, 0.25)):
            Q = P if ax == 0 else P.transpose(1, 0, 2); H_ = held if ax == 0 else held.T
            for a in range(2 * step):
                A, B = Q[a::2 * step], Q[a + step::2 * step]; m_ = min(len(A), len(B)); A, B = A[:m_], B[:m_]; wa, wb = 1.0 - H_[a::2 * step][:m_], 1.0 - H_[a + step::2 * step][:m_]; d = B - A; l = np.linalg.norm(d, axis=-1) + 1e-9; f = np.where(l > gap * step, 1.0, 0.25 if step == 1 else 0.5) * stiff * (l - gap * step) / l / np.maximum(wa + wb, 1e-6); A += d * (f * wa)[..., None]; B -= d * (f * wb)[..., None]
    held = np.zeros((n + 1, n + 1)); sub = 10; dt = 1 / FPS / sub; kept_ = []; settle = 42; begin = 0.16 * SECONDS; grip = None
    for fr in range(-settle, FRAMES + 2):
        t = fr / FPS
        for q_ in range(sub):
            now = t + q_ * dt; v = (P - old) * 0.992; old = P.copy(); P = P + v; P[..., 2] -= 9.81 * 0.55 * dt * dt
            if now >= begin:
                if grip is None: grip = P[n // 2 - 9:n // 2 + 10, n // 2 - 3:n // 2 + 4].copy(); held[n // 2 - 9:n // 2 + 10, n // 2 - 3:n // 2 + 4] = 1
                w = (now - begin) / max(0.8, 0.42 * SECONDS); go_ = smooth(w) if w < 1 else 1 + (w - 1) * 0.6; P[n // 2 - 9:n // 2 + 10, n // 2 - 3:n // 2 + 4] = grip + np.array([0.5 * go_ ** 2, 0.9 * go_ ** 2, (tall + 1.7) * go_])
            for _ in range(5): pull_together(P, held)
            on = hit(P); old = np.where(on[..., None], old + (P - old) * (0.35 if fr < 0 else 0.12), old)
        if fr >= 0: kept_.append(P.astype(np.float32).copy())
    m, t, b = material("veil", mix(ACCENT2, DARK, 0.12), Roughness=0.36, Metallic=0.25); b.inputs["Sheen Weight"].default_value = 0.6; b.inputs["Specular IOR Level"].default_value = 0.6
    o = mesh("veil", [tuple(x) for x in kept_[0].reshape(-1, 3)], [(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for i in range(n) for j in range(n)], m); o.location.z = base; sd = o.modifiers.new("fine", "SUBSURF"); sd.levels = sd.render_levels = 1
    def shape(sc, dg=None):
        x = max(0.0, sc.frame_current + sc.frame_subframe - 1); i = min(int(x), len(kept_) - 2); w = x - i; o.data.vertices.foreach_set("co", (kept_[i] * (1 - w) + kept_[i + 1] * w).ravel()); o.data.update()
    bpy.app.handlers.frame_change_pre.append(shape); hero_only.objects.link(o)


def mist():  # low, slowly drifting haze that catches the light
    m = bpy.data.materials.new("mist"); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o_, v = node(t, "ShaderNodeOutputMaterial"), node(t, "ShaderNodeVolumePrincipled", Anisotropy=0.35); link = t.links.new
    c, n, r_, s, f, u = node(t, "ShaderNodeNewGeometry"), node(t, "ShaderNodeTexNoise", noise_dimensions="4D", Scale=1.5, Detail=3.0), node(t, "ShaderNodeMapRange"), node(t, "ShaderNodeSeparateXYZ"), node(t, "ShaderNodeMapRange"), node(t, "ShaderNodeMath", operation="MULTIPLY")
    link(c.outputs["Position"], n.inputs["Vector"]); moving(n.inputs["W"], lambda q: q * 0.16); link(n.outputs[0], r_.inputs["Value"]); link(c.outputs["Position"], s.inputs[0]); link(s.outputs["Z"], f.inputs["Value"])
    for x, a in ((r_, (0.42, 0.7, 0.0, 1.9)), (f, (base, base + tall * 0.34, 1, 0))):
        for name, q in zip(("From Min", "From Max", "To Min", "To Max"), a): x.inputs[name].default_value = q
    link(r_.outputs[0], u.inputs[0]); link(f.outputs[0], u.inputs[1]); link(u.outputs[0], v.inputs["Density"]); link(v.outputs[0], o_.inputs["Volume"])
    g = grid("mist", 7, 1, None); g.data.clear_geometry(); a, z = 3.5, base + tall * 0.55; g.data.from_pydata([(x, y, q) for q in (base + 0.004, z) for x, y in ((-a, -a), (a, -a), (a, a), (-a, a))], [], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]); g.data.materials.append(m)
    scene.cycles.volume_bounces = 0; scene.cycles.volume_step_rate = 5; lamp("AREA", (-2.6, 1.8, 0.9), 48, mix(WHITE, ACCENT2, 0.25), 0.5, 1.2, to=(0.3, 0, 0.1)).visible_glossy = False; lamp("AREA", (2.6, 1.6, 0.8), 40, mix(WHITE, ACCENT, 0.4), 0.5, 1.2, to=(-0.3, 0, 0.1)).visible_glossy = False


if job.get("effect"): {"splash": splash, "unveil": unveil, "mist": mist}[job["effect"]]()

# ── the camera: degrees around, degrees up, distance (1 = the whole product in the picture), what it looks at (share of the height) ──
MOVES = {
    "orbit": lambda u: (-38 + 62 * u, 9 + 3 * u, 1.18 - 0.1 * u, 0.5),
    "push": lambda u: (-16 + 12 * u, 7, 1.7 - 0.72 * u, 0.5),
    "rise": lambda u: (24 - 18 * u, 2 + 14 * u, 0.72 + 0.46 * u, 0.12 + 0.38 * u),
    "macro": lambda u: (-52 + 42 * u, 12 - 5 * u, 0.46, 0.34 + 0.42 * u),
    "drift": lambda u: (14 - 26 * u, 5.5, 1.22, 0.52),
    "pull": lambda u: (-30 + 26 * u, 14 - 6 * u, 0.5 + 0.72 * u, 0.74 - 0.24 * u),
}
TURN = {"cutout": 0.28, "phone": 0.7, "laptop": 0.62, "logo": 0.62, "can": 0.6, "bottle": 0.6, "box": 0.9}.get(FORM, 1)  # what has a front is not filmed from the side
cd = bpy.data.cameras.new("camera"); cam = bpy.data.objects.new("camera", cd); scene.collection.objects.link(cam); scene.camera = cam
cd.sensor_fit = "VERTICAL"; cd.sensor_height = 24; cd.lens = 95 if job["move"] == "macro" else 70
side = {"left": 0.17, "right": -0.17}.get(job.get("side"), 0)  # where the product stands; the other side is free for words
below = job.get("side") == "below"  # words stand above the product
place = job.get("place")  # [across, down, width, height] of the product in the picture, for a product that opens up
need = max(high / place[3], wide / (W / H) / place[2]) / (2 * cd.sensor_height / 2 / cd.lens) if place else max(tall / (0.52 if below else 0.68), (wide if TURN == 1 else dim.x * 1.06 + dim.y * 0.12) / (W / H) / (0.55 if side else 0.9 if FORM == "logo" else 0.72)) / (2 * cd.sensor_height / 2 / cd.lens)
cd.shift_x = (0.5 - place[0]) * W / H if place else side * W / H; cd.shift_y = place[1] - 0.5 if place else 0.17 if below else 0.06 if TALL else 0.04; cd.dof.use_dof = True; shake = [rnd.random() * 6.28 for _ in range(3)]


def go(t, u, f):
    e = u - 0.06 * math.sin(2 * math.pi * u) / math.pi; a, h, near, at = MOVES[job["move"]](e); a, h = math.radians(a * TURN - 90), math.radians(h)
    if place: near = max(near, 0.96)
    if below and job["move"] != "macro": near, at = max(near, 0.98), max(at, 0.45)
    d = need * near + wide / 2; to = Vector((0, 0, base + high * (0.5 if place else at))); hand = 0.0016 * d  # a held camera is never quite still
    cam.location = to + Vector((math.cos(a) * math.cos(h), math.sin(a) * math.cos(h), math.sin(h))) * d + Vector([hand * (math.sin(t * w + p) + 0.5 * math.sin(t * w * 2.3 + p * 2)) for w, p in zip((0.9, 1.1, 1.3), shake)])
    cam.location.z = max(cam.location.z, 0.06); aim(cam, to); cd.dof.focus_distance = max(0.05, d - wide * 0.36); cd.dof.aperture_fstop = max(0.35, cd.lens / 1000 * d * (13 if job["set"] in ("studio", "water", "sun", "silk") else 7))  # a photographed place stays softly out of focus
    for p in ("location", "rotation_euler"): cam.keyframe_insert(p, frame=f)
    for p in ("focus_distance", "aperture_fstop"): cd.dof.keyframe_insert(p, frame=f)


every(go)
if anchors:  # where each named part is in the picture, ten times a second
    from bpy_extras.object_utils import world_to_camera_view as seen
    scene.render.resolution_x, scene.render.resolution_y = W, H; at_ = [[] for _ in anchors]
    for q in range(int(SECONDS * 10) + 2):
        scene.frame_set(min(FRAMES, 1 + round(q * FPS / 10)))
        for l, (i, c, up) in zip(at_, anchors): p = seen(scene, cam, c + Vector((0, 0, up * open_(q / 10)))); l.append([round(p.x * 2 - 1, 4), round(p.y * 2 - 1, 4)])
    os.makedirs(OUT, exist_ok=True); json.dump({"step": 0.1, "at": at_}, open(os.path.join(OUT, "leads.json"), "w"))
say(ready=round(time.process_time(), 1))

# ── drawing ──
r, c = scene.render, scene.cycles
r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = W, H, 100, FPS; scene.frame_start, scene.frame_end = 1, FRAMES
c.samples = job["samples"]; c.use_adaptive_sampling = True; c.adaptive_threshold = job.get("noise", 0.03); c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.denoising_quality = job.get("clean", "BALANCED"); c.denoising_prefilter = "FAST"; c.use_light_tree = job.get("tree", True)
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = job.get("bounces", [8, 3, 4, 6]); c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 4
r.use_motion_blur = job.get("blur", True); r.motion_blur_shutter = 0.5; r.use_persistent_data = True
scene.view_settings.view_transform = "AgX"; scene.view_settings.look = "AgX - Medium High Contrast"; scene.view_settings.exposure = job.get("exposure", 0)
im = r.image_settings; im.file_format = "PNG"; im.color_mode = "RGB"; im.color_depth = "8"; im.compression = 15
device = "CPU"
if job.get("device") != "cpu":  # a graphics card is used when Blender can work with it
    p = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            p.compute_device_type = kind; p.get_devices()
        except Exception:
            continue
        if any(d.type == kind for d in p.devices):
            for d in p.devices: d.use = d.type == kind
            c.device = "GPU"; device = kind; break
if job.get("threads"):
    r.threads_mode = "FIXED"; r.threads = job["threads"]
say(device=device, frames=FRAMES); os.makedirs(OUT, exist_ok=True)
parent = os.getppid()
for f in job.get("only") or range(1, FRAMES + 1):
    if os.getppid() != parent: sys.exit("the studio was closed")  # nothing goes on filming on its own
    file = os.path.join(OUT, f"{f:05d}.png")
    if os.path.exists(file):
        say(done=f); continue
    t = time.time(); scene.frame_set(f); r.filepath = file + ".part.png"; bpy.ops.render.render(write_still=True); os.replace(r.filepath, file); say(done=f, seconds=round(time.time() - t, 2))
