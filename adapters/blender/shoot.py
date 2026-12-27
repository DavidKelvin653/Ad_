# SPDX-License-Identifier: GPL-3.0-or-later (this file only: it uses the Blender library; the studio starts it as a separate program)
# A product filmed in Blender: ray-traced light, real reflections and depth of field. Reads one JSON file, writes numbered pictures.
# Runs in its own process with Blender as a Python library (bpy, GPL): nothing of Blender is part of the studio itself.
# Everything is a function of the frame number, so a stopped job goes on where it was and any frame can be drawn alone.
import json, math, os, random, sys, time

import bpy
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
before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=job["model"])
parts = [o for o in bpy.data.objects if o not in before]
for o in list(parts):
    if o.type in ("CAMERA", "LIGHT"):
        parts.remove(o); bpy.data.objects.remove(o)
bpy.context.view_layer.update()
corners = [o.matrix_world @ Vector(c) for o in parts if o.type == "MESH" for c in o.bound_box]
lo, hi = (Vector([f(c[i] for c in corners) for i in range(3)]) for f in (min, max))
size = hi - lo; k = 1 / max(size); dim = size * k; tall, wide = dim.z, math.hypot(dim.x, dim.y)
hero = bpy.data.objects.new("hero", None); scene.collection.objects.link(hero)
for o in parts:
    if o.parent is None: o.parent = hero
hero_only = bpy.data.collections.new("product")
for o in parts:
    if o.type == "MESH": hero_only.objects.link(o)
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


{"studio": studio, "water": water, "sun": sun, "silk": silk}[job["set"]]()
hero.matrix_world = Matrix.Translation((0, 0, base)) @ Matrix.Scale(k, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))

# ── the camera: degrees around, degrees up, distance (1 = the whole product in the picture), what it looks at (share of the height) ──
MOVES = {
    "orbit": lambda u: (-38 + 62 * u, 9 + 3 * u, 1.18 - 0.1 * u, 0.5),
    "push": lambda u: (-16 + 12 * u, 7, 1.7 - 0.72 * u, 0.5),
    "rise": lambda u: (24 - 18 * u, 2 + 14 * u, 0.72 + 0.46 * u, 0.12 + 0.38 * u),
    "macro": lambda u: (-52 + 42 * u, 12 - 5 * u, 0.46, 0.34 + 0.42 * u),
    "drift": lambda u: (14 - 26 * u, 5.5, 1.22, 0.52),
    "pull": lambda u: (-30 + 26 * u, 14 - 6 * u, 0.5 + 0.72 * u, 0.74 - 0.24 * u),
}
cd = bpy.data.cameras.new("camera"); cam = bpy.data.objects.new("camera", cd); scene.collection.objects.link(cam); scene.camera = cam
cd.sensor_fit = "VERTICAL"; cd.sensor_height = 24; cd.lens = 95 if job["move"] == "macro" else 70
side = {"left": 0.17, "right": -0.17}.get(job.get("side"), 0)  # where the product stands; the other side is free for words
below = job.get("side") == "below"  # words stand above the product
need = max(tall / (0.52 if below else 0.68), wide / (W / H) / (0.55 if side else 0.72)) / (2 * cd.sensor_height / 2 / cd.lens)
cd.shift_x = side * W / H; cd.shift_y = 0.17 if below else 0.06 if TALL else 0.04; cd.dof.use_dof = True; shake = [rnd.random() * 6.28 for _ in range(3)]


def go(t, u, f):
    e = u - 0.06 * math.sin(2 * math.pi * u) / math.pi; a, h, near, at = MOVES[job["move"]](e); a, h = math.radians(a - 90), math.radians(h)
    if below and job["move"] != "macro": near, at = max(near, 0.98), max(at, 0.45)
    d = need * near + wide / 2; to = Vector((0, 0, base + tall * at)); hand = 0.0016 * d  # a held camera is never quite still
    cam.location = to + Vector((math.cos(a) * math.cos(h), math.sin(a) * math.cos(h), math.sin(h))) * d + Vector([hand * (math.sin(t * w + p) + 0.5 * math.sin(t * w * 2.3 + p * 2)) for w, p in zip((0.9, 1.1, 1.3), shake)])
    cam.location.z = max(cam.location.z, 0.06); aim(cam, to); cd.dof.focus_distance = max(0.05, d - wide * 0.36); cd.dof.aperture_fstop = max(0.35, cd.lens / 1000 * d * 13)
    for p in ("location", "rotation_euler"): cam.keyframe_insert(p, frame=f)
    for p in ("focus_distance", "aperture_fstop"): cd.dof.keyframe_insert(p, frame=f)


every(go)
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
