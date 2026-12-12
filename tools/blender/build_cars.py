#!/usr/bin/env python3
"""
Fast Drive V1.5 — original stylised-realistic cars, built procedurally in Blender.
Run:  blender -b --python tools/blender/build_cars.py -- [car_id ...] [--no-render]
No brands, logos or copied geometry: generic silhouettes only; hero ids are kept
for save compatibility.

Orientation convention
----------------------
Blender build space:  X = width,  +Y = nose (forward),  +Z = up, ground z=0.
glTF exporter (export_yup=True) maps Blender (x, y, z) -> glTF (x, z, -y), so in
Three.js the nose points toward -Z, up is +Y, ground is y=0, centred on x/z.
Verified after export by parsing the GLB node positions (lights_head z < 0 <
lights_tail z, wheel_FL/FR z < wheel_RL/RR z).

Node contract (per car)
-----------------------
body, glass, lights_head, lights_tail, interior (empties grouping meshes;
interior only where fitted), and per corner steer_FL/FR/RL/RR (steer about
Three +Y) > wheel_FL/FR/RL/RR (spin about X), each wheel containing
tyre_*, rim_*, brake_* meshes. Steer/wheel origins are exactly wheel centres.
Materials: paint (recolourable in Three by name), glass, tyre, rim, chrome,
carbon, light_head, light_tail, plate, interior (+ caliper accent).
"""
import bpy, bmesh, math, os, sys, json
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
GLB_DIR = os.path.join(ROOT, "public", "assets", "cars")
PNG_DIR = os.path.join(ROOT, "docs", "after-v15", "blender")
os.makedirs(GLB_DIR, exist_ok=True); os.makedirs(PNG_DIR, exist_ok=True)
D = math.radians

# ---------------------------------------------------------------- materials
MATS = {}
SEG_CAP = 2  # bevel segment cap, set to 1 for traffic LOD builds
def mat(name, color, metallic=0.0, rough=0.5, alpha=1.0, emission=None,
        e_strength=0.0, coat=0.0, double=False):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    lin = tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in color)
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Alpha"].default_value = alpha
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = e_strength
    if coat:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if alpha < 1.0:
        m.blend_method = 'BLEND'; m.shadow_method = 'NONE'
    m.use_backface_culling = not double
    MATS[name] = m; return m

def palette(paint_rgb):
    MATS.clear()
    return dict(
        paint=mat("paint", paint_rgb, metallic=0.25, rough=0.34, coat=1.0),
        glass=mat("glass", (0.025, 0.045, 0.065), metallic=0.0, rough=0.07, alpha=0.74, double=True),
        tyre=mat("tyre", (0.035, 0.035, 0.04), rough=0.95),
        rim=mat("rim", (0.55, 0.57, 0.60), metallic=0.9, rough=0.32),
        chrome=mat("chrome", (0.85, 0.87, 0.90), metallic=1.0, rough=0.12),
        carbon=mat("carbon", (0.045, 0.045, 0.055), metallic=0.4, rough=0.45, double=True),
        light_head=mat("light_head", (0.9, 0.95, 1.0), rough=0.2, emission=(0.85, 0.92, 1.0), e_strength=2.6),
        light_tail=mat("light_tail", (0.45, 0.01, 0.02), rough=0.25, emission=(1.0, 0.03, 0.05), e_strength=2.2),
        plate=mat("plate", (0.92, 0.93, 0.94), rough=0.4),
        interior=mat("interior", (0.05, 0.05, 0.06), rough=0.85),
        caliper=mat("caliper", (0.65, 0.05, 0.04), rough=0.4),
    )

# ---------------------------------------------------------------- helpers
def clean_scene():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
        for item in list(coll):
            if item.users == 0: coll.remove(item)

def empty(name, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None); o.empty_display_type = 'PLAIN_AXES'
    o.empty_display_size = 0.1; o.location = loc
    bpy.context.collection.objects.link(o)
    if parent: o.parent = parent
    return o

def finish(obj, material=None, parent=None, bevel=0.0, smooth=True, wn=True):
    if material: obj.data.materials.append(material)
    if smooth and hasattr(obj.data, "polygons"):
        for p in obj.data.polygons: p.use_smooth = True
        obj.data.use_auto_smooth = True; obj.data.auto_smooth_angle = D(42)
    if bevel > 0:
        mod = obj.modifiers.new("bev", 'BEVEL'); mod.width = bevel; mod.segments = min(2 if bevel > 0.02 else 1, SEG_CAP)
        mod.limit_method = 'ANGLE'
    if wn:
        wmod = obj.modifiers.new("wn", 'WEIGHTED_NORMAL'); wmod.keep_sharp = True
    if parent: obj.parent = parent
    return obj

def box(name, loc, dims, material, parent=None, bevel=0.01, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, material, parent, bevel=min(bevel, min(dims) * 0.45))

def cyl(name, loc, radius, depth, material, parent=None, rot=(0, 0, 0), verts=24, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth,
                                        location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name
    return finish(o, material, parent, bevel=bevel)

def sphere(name, loc, scale, material, parent=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=22, ring_count=14, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, material, parent)

def catmull(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t
    return tuple(0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t +
                        (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
                        (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3) for i in range(len(p1)))

def sample_curve(points, per_seg):
    pts = [points[0]] + list(points) + [points[-1]]
    out = []
    for i in range(1, len(pts) - 2):
        for j in range(per_seg):
            out.append(catmull(pts[i - 1], pts[i], pts[i + 1], pts[i + 2], j / per_seg))
    out.append(points[-1]); return out

# Cross-section half-templates: (x_factor, z_factor) bottom-centre -> top-centre
TEMPLATES = {
    # rounded car body: tucked sill, full shoulder, crowned deck
    'car':   [(0, 0), (0.52, 0), (0.82, 0.015), (0.95, 0.10), (1.0, 0.32),
              (1.0, 0.58), (0.96, 0.80), (0.86, 0.93), (0.62, 0.99), (0.30, 1.0), (0, 1.0)],
    # canopy glass: near-vertical sides, domed roof
    'canopy':[(0, 0), (0.60, 0), (0.90, 0.02), (0.99, 0.16), (1.0, 0.42),
              (0.96, 0.68), (0.84, 0.88), (0.58, 0.98), (0.28, 1.0), (0, 1.0)],
    # slab-sided van/bus/truck with softened corners
    'box':   [(0, 0), (0.70, 0), (0.93, 0.01), (0.995, 0.06), (1.0, 0.25),
              (1.0, 0.75), (0.99, 0.93), (0.92, 0.99), (0.60, 1.0), (0, 1.0)],
    # flat roof panel strip
    'roof':  [(0, 0), (0.70, 0), (0.97, 0.10), (1.0, 0.45), (0.92, 0.85),
              (0.60, 1.0), (0, 1.0)],
}

def loft(name, stations, template, material, parent=None, per_seg=4, cap=0.04, wn=True, ring_seg=3):
    """stations: [(y, half_width, z_bottom, z_top), ...] nose(+Y) -> tail(-Y)."""
    half = sample_curve(TEMPLATES[template], ring_seg)
    ring = half + [(-x, z) for x, z in reversed(half[1:-1])]
    rings = []; prev_y = None
    for (y, hw, zb, zt) in sample_curve(stations, per_seg):
        if prev_y is not None: y = min(y, prev_y - 0.008)
        prev_y = y
        hw = max(hw, 0.03); zt = max(zt, zb + 0.04)
        rings.append([(xf * hw, y, zb + zf * (zt - zb)) for xf, zf in ring])
    verts = [v for r in rings for v in r]; n = len(ring); faces = []
    for i in range(len(rings) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            faces.append((a, b, b + n, a + n))
    # end caps: fan to a centre pushed slightly outward -> rounded nose/tail
    for ri, sign in ((0, 1), (len(rings) - 1, -1)):
        r = rings[ri]; cz = sum(v[2] for v in r) / n
        ci = len(verts); verts.append((0, r[0][1] + sign * cap, cz))
        for j in range(n):
            a, b = ri * n + j, ri * n + (j + 1) % n
            faces.append((ci, a, b) if sign > 0 else (ci, b, a))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    uv = me.uv_layers.new(name="UVMap")
    for loop in me.loops: uv.data[loop.index].uv = (0.0, 0.0)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return finish(o, material, parent, wn=wn)

def cut_arches(body, wheel_ys, radius, width):
    for wy in wheel_ys:
        backup = body.data.copy()
        for solver in ('EXACT', 'FAST'):
            bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=radius + 0.055,
                depth=width + 0.5, location=(0, wy, radius), rotation=(0, D(90), 0))
            cutter = bpy.context.active_object
            mod = body.modifiers.new("arch", 'BOOLEAN'); mod.operation = 'DIFFERENCE'
            mod.solver = solver; mod.object = cutter
            bpy.context.view_layer.objects.active = body
            bpy.ops.object.modifier_apply(modifier=mod.name)
            bpy.data.objects.remove(cutter, do_unlink=True)
            if len(body.data.vertices) > 100:
                break
            print(f"WARNING arch boolean {solver} emptied {body.name}, retrying")
            body.data = backup.copy()
        else:
            print(f"WARNING arch cut failed for {body.name} at y={wy}; keeping uncut body")
            body.data = backup

def arch_liner(name, wy, radius, half_w, material, parent):
    """Dark half-tube inside the arch so you never see through the car."""
    verts, faces, seg = [], [], 18
    for i in range(seg + 1):
        a = math.pi * i / seg
        y, z = wy + math.cos(a) * (radius + 0.05), radius + math.sin(a) * (radius + 0.05)
        verts += [(-half_w, y, z), (half_w, y, z)]
    for i in range(seg):
        a = i * 2; faces.append((a, a + 1, a + 3, a + 2))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    me.uv_layers.new(name="UVMap")
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return finish(o, material, parent)

def flare(name, x, wy, radius, material, parent, tube=0.038, seg=20, sides=8):
    """Fender lip: flattened tube swept over the arch."""
    verts, faces = [], []
    for i in range(seg + 1):
        a = math.pi * i / seg
        cy, cz = wy + math.cos(a) * (radius + 0.055), radius + math.sin(a) * (radius + 0.055)
        for j in range(sides):
            b = 2 * math.pi * j / sides
            verts.append((x + math.cos(b) * tube * 0.55,
                          cy + math.sin(b) * math.cos(a) * tube,
                          cz + math.sin(b) * math.sin(a) * tube))
    for i in range(seg):
        for j in range(sides):
            a, b = i * sides + j, i * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    me.uv_layers.new(name="UVMap")
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return finish(o, material, parent)

def join_objects(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join(); objs[0].name = name
    return objs[0]

# ---------------------------------------------------------------- wheels
def build_wheel(corner, centre, radius, width, M, parent, spokes=5, style='split', lod=False):
    steer = empty(f"steer_{corner}", centre, parent)
    wheel = empty(f"wheel_{corner}", (0, 0, 0), steer)
    # tyre: lathed profile (radius, x) revolved about X
    prof = [(0.60, -0.50), (0.86, -0.50), (0.97, -0.42), (1.0, -0.26), (1.0, 0.26),
            (0.97, 0.42), (0.86, 0.50), (0.60, 0.50)]
    seg, verts, faces = (24 if lod else 36), [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for rf, xf in prof:
            verts.append((xf * width, math.cos(a) * rf * radius, math.sin(a) * rf * radius))
    np_ = len(prof)
    for i in range(seg):
        for j in range(np_ - 1):
            a, b = i * np_ + j, ((i + 1) % seg) * np_ + j
            faces.append((a, b, b + 1, a + 1))
    me = bpy.data.meshes.new(f"tyre_{corner}"); me.from_pydata(verts, [], faces); me.update()
    me.uv_layers.new(name="UVMap")
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    tyre = bpy.data.objects.new(f"tyre_{corner}", me)
    bpy.context.collection.objects.link(tyre); finish(tyre, M['tyre'], wheel)
    # rim: barrel + lip + spokes + hub, joined
    parts = [cyl("rim_barrel", (0, 0, 0), radius * 0.60, width * 0.52, M['carbon'], rot=(0, D(90), 0), verts=20 if lod else 28)]
    bpy.ops.mesh.primitive_torus_add(major_radius=radius * 0.585, minor_radius=width * 0.07,
        major_segments=16 if lod else 24, minor_segments=5 if lod else 6, location=(width * 0.40, 0, 0), rotation=(0, D(90), 0))
    lip = bpy.context.active_object; lip.name = "rim_lip"; finish(lip, M['chrome']); parts.append(lip)
    if not lod:
        bpy.ops.mesh.primitive_torus_add(major_radius=radius * 0.585, minor_radius=width * 0.07,
            major_segments=24, minor_segments=6, location=(-width * 0.40, 0, 0), rotation=(0, D(90), 0))
        lip2 = bpy.context.active_object; lip2.name = "rim_lip2"; finish(lip2, M['rim']); parts.append(lip2)
    nsp = spokes * (2 if style == 'split' else 1)
    for i in range(nsp):
        a = 2 * math.pi * i / nsp + (0.10 if style == 'split' and i % 2 else -0.10 if style == 'split' else 0)
        off = radius * 0.32
        sp = box("spoke", (0, math.cos(a) * off, math.sin(a) * off),
                 (width * 0.94, radius * 0.62, radius * (0.11 if style == 'split' else 0.17)),
                 M['rim'], bevel=0.012, rot=(a, 0, 0))
        parts.append(sp)
    parts.append(cyl("hub", (0, 0, 0), radius * 0.17, width * 0.95, M['rim'], rot=(0, D(90), 0), verts=16))
    parts.append(cyl("cap", (width * 0.49, 0, 0), radius * 0.09, 0.02, M['carbon'], rot=(0, D(90), 0), verts=16))
    parts.append(cyl("cap2", (-width * 0.49, 0, 0), radius * 0.09, 0.02, M['carbon'], rot=(0, D(90), 0), verts=16))
    rim = join_objects(parts, f"rim_{corner}"); rim.parent = wheel
    # brake disc + caliper
    disc = cyl("disc", (0, 0, 0), radius * 0.44, width * 0.30, M['chrome'], rot=(0, D(90), 0), verts=18 if lod else 28)
    cal = box("caliper", (0, -radius * 0.30, radius * 0.22), (width * 0.55, radius * 0.22, radius * 0.34),
              M['caliper'], bevel=0.015)
    brake = join_objects([disc, cal], f"brake_{corner}"); brake.parent = wheel
    return steer

def add_wheels(P, M, root, spokes=5, style='split'):
    hw = P['W'] / 2 - P['wheel_w'] / 2 + 0.01
    yf, yr = P['wb'] / 2 - 0.04, -P['wb'] / 2 - 0.04
    for corner, x, y in (("FL", -hw, yf), ("FR", hw, yf), ("RL", -hw, yr), ("RR", hw, yr)):
        build_wheel(corner, (x, y, P['wheel_r']), P['wheel_r'], P['wheel_w'], M, root, spokes, style, lod=P.get('lod', False))
    return yf, yr

# ---------------------------------------------------------------- interior
def build_interior(P, M, root, seats=2, bench=False, lod=False):
    g = empty("interior", parent=root)
    belt, roof = P['belt'], P['roof_z']
    box("cabin_floor", (0, P['cab_mid'], belt - 0.28), (P['W'] * 0.72, P['cab_len'] * 0.95, 0.08), M['interior'], g, 0.02)
    cab_h = max(roof - belt, 0.18)
    box("dash", (0, P['cab_front'] - 0.30, belt - 0.05), (P['W'] * 0.62, 0.32, 0.18), M['interior'], g, 0.05)
    if not lod: box("dash_screen", (0, P['cab_front'] - 0.30, belt + cab_h * 0.25), (0.34, 0.03, 0.20), M['carbon'], g, 0.01, rot=(D(-12), 0, 0))
    if not lod: box("console", (0, P['cab_mid'] + 0.15, belt - 0.12), (0.26, P['cab_len'] * 0.55, 0.20), M['interior'], g, 0.04)
    xs = [-P['W'] * 0.21, P['W'] * 0.21] if seats == 2 else [0]
    for i, x in enumerate(xs):
        y = P['cab_mid'] - 0.05
        box(f"seat_base_{i}", (x, y, belt - 0.16), (0.48, 0.52, 0.16), M['interior'], g, 0.05)
        back_h = cab_h + 0.02
        box(f"seat_back_{i}", (x, y - 0.30, belt - 0.10 + back_h / 2), (0.48, 0.15, back_h), M['interior'], g, 0.06, rot=(D(14), 0, 0))
        if not lod: box(f"headrest_{i}", (x, y - 0.40, roof - 0.14), (0.26, 0.11, 0.15), M['interior'], g, 0.04, rot=(D(14), 0, 0))
    if bench:
        y = P['cab_mid'] - P['cab_len'] * 0.34
        box("bench_base", (0, y, belt - 0.16), (P['W'] * 0.68, 0.48, 0.16), M['interior'], g, 0.05)
        box("bench_back", (0, y - 0.28, belt - 0.08 + cab_h / 2), (P['W'] * 0.68, 0.14, cab_h), M['interior'], g, 0.06, rot=(D(12), 0, 0))
    # steering wheel (left-hand drive)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.185, minor_radius=0.022, major_segments=28,
        minor_segments=8, location=(-P['W'] * 0.21, P['cab_front'] - 0.42, belt + cab_h * 0.22), rotation=(D(68), 0, 0))
    sw = bpy.context.active_object; sw.name = "steering_wheel"; finish(sw, M['interior'], g)
    cyl("steering_column", (-P['W'] * 0.21, P['cab_front'] - 0.30, belt + 0.05), 0.028, 0.30,
        M['interior'], g, rot=(D(68), 0, 0), verts=10)
    return g

# ---------------------------------------------------------------- car builder
def build_car(cid, P, M):
    root = empty(cid)
    body_g = empty("body", parent=root); glass_g = empty("glass", parent=root)
    head_g = empty("lights_head", parent=root); tail_g = empty("lights_tail", parent=root)
    L, W, hw = P['L'], P['W'], P['W'] / 2
    yf, yr = P['wb'] / 2 - 0.04, -P['wb'] / 2 - 0.04
    cl = P['clear']
    stations = [
        ( L/2,        hw*P.get('nose_hw',0.70), cl+0.10, P['nose_z']),
        ( L/2-0.22,   hw*0.94, cl+0.02, P['nose_z']+0.07),
        ( yf+0.30,    hw*0.995, cl,     P['fender_z']),
        ( yf-0.45,    hw*0.98, cl,      P['hood_z']),
        ( P['cab_front']+0.25, hw*0.99, cl, P['cowl_z']),
        ( P['cab_mid'], hw*1.0, cl,     P['belt']),
        ( yr+0.35,    hw*P.get('haunch',1.02), cl, P['belt']+0.05),
        ( yr-0.55,    hw*0.99, cl,      P['deck_z']),
        (-L/2+0.18,   hw*0.96, cl+0.03, P['tail_z']),
        (-L/2,        hw*P.get('tail_hw',0.88), cl+0.14, P['tail_z']-0.03),
    ]
    stations.sort(key=lambda s: -s[0])
    lod = P.get('lod', False)
    body = loft("body_mesh", stations, 'car', M['paint'], body_g, per_seg=2 if lod else 4, wn=False, ring_seg=2 if lod else 3)
    cut_arches(body, [yf, yr], P['wheel_r'], W)
    _w = body.modifiers.new('wn', 'WEIGHTED_NORMAL'); _w.keep_sharp = True
    for wy in (yf, yr):
        arch_liner("arch_liner", wy, P['wheel_r'], hw - 0.06, M['carbon'], body_g)
        for s in (-1, 1):
            flare("fender_flare", s * (hw - 0.015), wy, P['wheel_r'], M['paint'], body_g,
                  tube=P.get('flare', 0.034), seg=12 if lod else 20, sides=6 if lod else 8)
    # underbody + sills
    box("underbody", (0, 0, cl + 0.015), (W - 0.34, L - 0.55, 0.05), M['carbon'], body_g, 0.02)
    for s in (-1, 1):
        box("side_skirt", (s * (hw - 0.045), (yf + yr) / 2, cl + 0.055),
            (0.07, P['wb'] - P['wheel_r'] * 1.7, 0.11), M['carbon'], body_g, 0.025)
    # fender haunch humps
    for wy, zz, ln in (() if lod else ((yf, P['fender_z'], 0.85), (yr, P['belt'] + 0.05, 0.95))):
        for s in (-1, 1):
            sphere("haunch", (s * (hw - 0.28), wy, zz - 0.18), (0.19, ln / 2, 0.13), M['paint'], body_g)
    # ---- glasshouse
    chw = hw * P.get('cab_hw', 0.80)
    cab = [
        (P['cab_front'], chw * 0.94, P['belt'] - 0.10, P['belt'] + 0.05),
        (P['roof_front'], chw * 0.92, P['belt'] - 0.10, P['roof_z']),
        (P['cab_mid'], chw * 0.95, P['belt'] - 0.10, P['roof_z'] + 0.012),
        (P['roof_rear'], chw * 0.90, P['belt'] - 0.10, P['roof_z'] - 0.04),
        (P['cab_rear'], chw * 0.96, P['belt'] - 0.10, P['deck_z'] + 0.06),
    ]
    loft("glass_mesh", cab, 'canopy', M['glass'], glass_g, per_seg=2 if lod else 4, cap=0.02, ring_seg=2 if lod else 3)
    if P.get('roof_panel', True):
        rp = [(P['roof_front'] + 0.10, chw * 0.72, P['roof_z'] - 0.075, P['roof_z'] + 0.016),
              (P['cab_mid'], chw * 0.75, P['roof_z'] - 0.075, P['roof_z'] + 0.028),
              (P['roof_rear'] - 0.02, chw * 0.70, P['roof_z'] - 0.115, P['roof_z'] - 0.024)]
        loft("roof_panel", rp, 'roof', M['paint'], body_g, per_seg=2 if lod else 3, cap=0.02, ring_seg=2 if lod else 3)
    # pillars
    for s in (-1, 1):
        a_len = math.hypot(P['cab_front'] - P['roof_front'], P['roof_z'] - P['belt'])
        box("a_pillar", (s * chw * 0.83, (P['cab_front'] + P['roof_front']) / 2,
                         (P['belt'] + P['roof_z']) / 2),
            (0.045, a_len * 0.94, 0.07), M['carbon'] if P.get('black_pillars') else M['paint'], body_g, 0.018,
            rot=(-math.atan2(P['roof_z'] - P['belt'], P['cab_front'] - P['roof_front']), 0, 0))
        box("b_pillar", (s * chw * 0.87, P['cab_mid'] - P['cab_len'] * 0.16, (P['belt'] + P['roof_z']) / 2),
            (0.035, 0.07, (P['roof_z'] - P['belt']) * 0.90), M['carbon'], body_g, 0.012)
    # mirrors
    for s in (-1, 1):
        box("mirror_stalk", (s * (chw + hw) / 2, P['cab_front'] - 0.10, P['belt'] + 0.16),
            (hw - chw + 0.10, 0.035, 0.035), M['carbon'], body_g, 0.012)
        box("mirror", (s * (hw + 0.015), P['cab_front'] - 0.10, P['belt'] + 0.20),
            (0.07, 0.20, 0.115), M['paint'], body_g, 0.028)
        if not lod: box("mirror_glass", (s * (hw + 0.015), P['cab_front'] - 0.205, P['belt'] + 0.20),
            (0.055, 0.012, 0.09), M['chrome'], body_g, 0.008)
    # ---- panel lines, handles, character crease
    door_f, door_r = P['cab_front'] - 0.28, P['cab_mid'] - P['cab_len'] * 0.30
    for s in (-1, 1):
        x = s * (hw + 0.001)
        for yy in (door_f, door_r):
            box("door_line", (x, yy, (cl + P['belt']) / 2 + 0.06), (0.010, 0.014, P['belt'] - cl - 0.10),
                M['carbon'], body_g, 0.003)
        if not lod: box("door_line_low", (x, (door_f + door_r) / 2, cl + 0.13), (0.010, door_f - door_r, 0.014),
            M['carbon'], body_g, 0.003)
        box("handle", (s * (hw + 0.008), door_r + 0.16, P['belt'] - 0.09), (0.025, 0.17, 0.032),
            M['chrome'] if P.get('chrome_trim') else M['paint'], body_g, 0.012)
        if not lod: box("crease", (x, (yf + yr) / 2, P['belt'] - 0.22), (0.008, P['wb'] - P['wheel_r'] * 2.3, 0.016),
            M['carbon'], body_g, 0.003, rot=(D(P.get('crease_deg', -2.5)), 0, 0))
        if P.get('side_intake'):
            box("side_intake", (s * (hw - 0.015), yr + P['wheel_r'] + 0.36, P['belt'] - 0.22),
                (0.045, 0.50, 0.22), M['carbon'], body_g, 0.03, rot=(D(-8), 0, 0))
            box("intake_blade", (s * (hw + 0.002), yr + P['wheel_r'] + 0.36, P['belt'] - 0.10),
                (0.025, 0.52, 0.045), M['paint'], body_g, 0.012, rot=(D(-8), 0, 0))
    # hood lines
    for s in (() if lod else (-1, 1)):
        box("hood_line", (s * hw * 0.62, (yf + P['cab_front']) / 2, P['hood_z'] + 0.012),
            (0.014, max(P['cab_front'] - yf + 0.5, 0.3), 0.010), M['carbon'], body_g, 0.003,
            rot=(D(2), 0, 0))
    # ---- front face
    fy = L / 2
    box("front_intake", (0, fy - 0.045, cl + 0.20), (W * P.get('intake_w', 0.62), 0.10, 0.30),
        M['carbon'], body_g, 0.04)
    if P.get('grille_slats'):
        for i in range(3):
            box("grille_slat", (0, fy + 0.012, cl + 0.34 + i * 0.085), (W * 0.56, 0.025, 0.030),
                M['chrome'], body_g, 0.010)
    for s in (-1, 1):
        box("front_corner_intake", (s * hw * 0.68, fy - 0.21, cl + 0.17), (hw * 0.36, 0.14, 0.24),
            M['carbon'], body_g, 0.035, rot=(0, 0, s * D(-6)))
    box("splitter", (0, fy - 0.11, cl + 0.015), (W * 0.90, 0.27, 0.04), M['carbon'], body_g, 0.016)
    box("plate_front", (0, fy + 0.028, cl + (0.20 if P.get('grille_slats') else 0.30)), (0.46, 0.02, 0.115), M['plate'], body_g, 0.008)
    # headlights
    style = P.get('head_style', 'slim')
    for s in (-1, 1):
        if style == 'claw':
            box("head_bar", (s * hw * 0.47, fy - 0.03, P['nose_z'] + 0.015), (hw * 0.60, 0.05, 0.045),
                M['light_head'], head_g, 0.015, rot=(0, 0, s * D(3)))
            for i in range(3):
                box("head_claw", (s * (hw * 0.72 - i * 0.08), fy - 0.035, P['nose_z'] - 0.13),
                    (0.038, 0.045, 0.24), M['light_head'], head_g, 0.012, rot=(0, 0, s * D(7)))
        else:
            box("head_housing", (s * hw * 0.58, fy - 0.15, P['nose_z'] - 0.02),
                (hw * 0.48, 0.13, 0.105), M['carbon'], head_g, 0.032, rot=(D(-8), 0, s * D(6)))
            box("head_lens", (s * hw * 0.58, fy - 0.085, P['nose_z'] - 0.015),
                (hw * 0.43, 0.03, 0.062), M['light_head'], head_g, 0.02, rot=(D(-8), 0, s * D(6)))
            for i in range(0 if lod else 2):
                cyl("head_projector", (s * (hw * 0.58) + (i - 0.5) * 0.15, fy - 0.068, P['nose_z'] - 0.015),
                    0.034, 0.03, M['chrome'], head_g, rot=(D(90), 0, 0), verts=14)
    if P.get('head_bar_full'):
        box("head_full_bar", (0, fy - 0.01, P['nose_z'] + 0.02), (W * 0.30, 0.04, 0.04),
            M['light_head'], head_g, 0.014)
    # ---- rear face
    ry = -L / 2
    if P.get('tail_style', 'bar') == 'bar':
        box("tail_bar", (0, ry - 0.008, P['tail_z'] - 0.13), (W * 0.86, 0.045, 0.075),
            M['light_tail'], tail_g, 0.024)
    elif P['tail_style'] == 'claw':
        for s in (-1, 1):
            for i in range(3):
                box("tail_claw", (s * (hw * 0.62 + i * 0.10), ry - 0.01, P['tail_z'] - 0.16),
                    (0.045, 0.04, 0.26), M['light_tail'], tail_g, 0.014, rot=(0, 0, s * D(-9)))
        box("tail_bar", (0, ry - 0.008, P['tail_z'] - 0.05), (W * 0.80, 0.04, 0.04),
            M['light_tail'], tail_g, 0.014)
    else:
        for s in (-1, 1):
            box("tail_lamp", (s * hw * 0.66, ry - 0.01, P['tail_z'] - 0.14), (hw * 0.52, 0.05, 0.13),
                M['light_tail'], tail_g, 0.03, rot=(0, 0, s * D(-4)))
    box("plate_rear", (0, ry - 0.02, P['tail_z'] - 0.34), (0.46, 0.02, 0.115), M['plate'], body_g, 0.008)
    box("diffuser", (0, ry + 0.05, cl + 0.10), (W * 0.88, 0.22, 0.20), M['carbon'], body_g, 0.03)
    for i in range(0 if lod else 5):
        box("diffuser_fin", ((i - 2) * W * 0.16, ry - 0.015, cl + 0.09), (0.018, 0.16, 0.17),
            M['carbon'], body_g, 0.005, rot=(D(-10), 0, 0))
    ex = P.get('exhausts', 'pair')
    ex_pos = {'pair': [-0.52, 0.52], 'quad': [-0.66, -0.46, 0.46, 0.66],
              'centre': [0.0], 'single': [-0.55]}[ex]
    for x in ex_pos:
        cyl("exhaust", (x * hw, ry - 0.03, cl + 0.16), 0.045 if ex != 'centre' else 0.062, 0.14,
            M['chrome'], body_g, rot=(D(90), 0, 0), verts=16)
        cyl("exhaust_hole", (x * hw, ry - 0.095, cl + 0.16), 0.034 if ex != 'centre' else 0.048, 0.02,
            M['carbon'], body_g, rot=(D(90), 0, 0), verts=16)
    # spoiler / wing
    if P.get('wing') == 'big':
        for s in (-1, 1):
            box("wing_upright", (s * hw * 0.52, ry + 0.30, P['tail_z'] + 0.17), (0.045, 0.30, 0.36),
                M['carbon'], body_g, 0.015, rot=(D(10), 0, 0))
            box("wing_endplate", (s * hw * 0.97, ry + 0.22, P['tail_z'] + 0.38), (0.025, 0.46, 0.20),
                M['carbon'], body_g, 0.01, rot=(D(6), 0, 0))
        box("wing", (0, ry + 0.22, P['tail_z'] + 0.40), (W * 0.99, 0.40, 0.035), M['carbon'], body_g, 0.014, rot=(D(7), 0, 0))
    elif P.get('wing') == 'lip':
        box("spoiler_lip", (0, ry + 0.17, P['tail_z'] + 0.012), (W * 0.86, 0.24, 0.045),
            M['carbon'] if P.get('carbon_lip') else M['paint'], body_g, 0.018, rot=(D(9), 0, 0))
    if P.get('roof_scoop'):
        box("roof_scoop", (0, P['roof_rear'] + 0.18, P['roof_z'] + 0.045), (0.34, 0.52, 0.09),
            M['carbon'], body_g, 0.035, rot=(D(-4), 0, 0))
    if P.get('canards'):
        for s in (-1, 1):
            box("canard", (s * hw * 0.88, fy - 0.32, cl + 0.30), (0.14, 0.28, 0.022),
                M['carbon'], body_g, 0.008, rot=(D(-8), 0, s * D(14)))
    add_wheels(P, M, root, P.get('spokes', 5), P.get('spoke_style', 'split'))
    if P.get('interior', True):
        build_interior(P, M, root, bench=P.get('bench', False), lod=lod)
    return root

# ---------------------------------------------------------------- boxy vehicles
def build_boxy(cid, P, M):
    lod = P.get('lod', False)
    """Van / bus / truck: slab-sided loft + glass band + cargo where fitted."""
    root = empty(cid)
    body_g = empty("body", parent=root); glass_g = empty("glass", parent=root)
    head_g = empty("lights_head", parent=root); tail_g = empty("lights_tail", parent=root)
    L, W, hw, cl = P['L'], P['W'], P['W'] / 2, P['clear']
    yf, yr = P['wb'] / 2 - 0.04, -P['wb'] / 2 - 0.04
    if cid == 'traffic_truck':
        cab_len = 1.9; cab_front_y = L / 2; cab_rear_y = L / 2 - cab_len
        stations = [
            (L/2, hw*0.86, cl+0.16, 1.02), (L/2-0.30, hw*0.98, cl+0.04, 1.18),
            (L/2-0.85, hw, cl, 2.02), (cab_rear_y+0.25, hw, cl, 2.62),
            (cab_rear_y, hw*0.99, cl, 2.66),
        ]
        body = loft("body_mesh", stations, 'box', M['paint'], body_g, per_seg=2 if lod else 4, wn=False, ring_seg=2 if lod else 3)
        cut_arches(body, [yf], P['wheel_r'], W)
        _w = body.modifiers.new('wn', 'WEIGHTED_NORMAL'); _w.keep_sharp = True
        arch_liner("arch_liner", yf, P['wheel_r'], hw - 0.06, M['carbon'], body_g)
        # cargo box + ribs + chassis
        cargo_len = L - cab_len - 0.35; cargo_cy = cab_rear_y - 0.18 - cargo_len / 2
        box("cargo_box", (0, cargo_cy, 1.95), (W * 1.0, cargo_len, 2.30), M['paint'], body_g, 0.05)
        for i in range(5 if lod else 7):
            box("cargo_rib", (0, cargo_cy - cargo_len/2 + 0.35 + i * (cargo_len - 0.7) / 6, 1.95),
                (W + 0.012, 0.035, 2.24), M['carbon'], body_g, 0.008)
        box("chassis", (0, cargo_cy, 0.62), (W * 0.72, cargo_len + 0.6, 0.34), M['carbon'], body_g, 0.03)
        box("rear_door_line", (0, cargo_cy - cargo_len/2 - 0.012, 1.95), (0.02, 0.02, 2.2), M['carbon'], body_g, 0.005)
        for s in (-1, 1):
            box("mudflap", (s * (hw - 0.16), yr - P['wheel_r'] - 0.06, 0.30), (0.34, 0.04, 0.55), M['carbon'], body_g, 0.01)
            flare("fender_flare", s * (hw - 0.015), yr, P['wheel_r'], M['carbon'], body_g, tube=0.05)
        arch_liner("arch_liner", yr, P['wheel_r'], hw - 0.06, M['carbon'], body_g)
        glass_y, glass_z, glass_h = 2.72, 2.18, 1.02
    else:
        H = P['H']
        if cid == 'traffic_bus':  # near-vertical front face
            stations = [
                (L/2, hw*0.90, cl+0.16, H-0.55), (L/2-0.22, hw*0.99, cl+0.04, H-0.10),
                (L/2-0.85, hw, cl, H), (yf-1.1, hw, cl, H),
                (yr+0.6, hw, cl, H), (-L/2+0.25, hw*0.99, cl+0.02, H),
                (-L/2, hw*0.94, cl+0.14, H-0.05),
            ]
        else:
            stations = [
                (L/2, hw*0.84, cl+0.14, P['nose_z']), (L/2-0.35, hw*0.98, cl+0.03, P['nose_z']+0.22),
                (yf+0.2, hw, cl, H*0.86), (yf-1.1, hw, cl, H),
                (yr+0.6, hw, cl, H), (-L/2+0.25, hw*0.99, cl+0.02, H),
                (-L/2, hw*0.94, cl+0.14, H-0.05),
            ]
        body = loft("body_mesh", stations, 'box', M['paint'], body_g, per_seg=2 if lod else 4, wn=False, ring_seg=2 if lod else 3)
        cut_arches(body, [yf, yr], P['wheel_r'], W)
        _w = body.modifiers.new('wn', 'WEIGHTED_NORMAL'); _w.keep_sharp = True
        for wy in (yf, yr):
            arch_liner("arch_liner", wy, P['wheel_r'], hw - 0.06, M['carbon'], body_g)
            for s in (-1, 1):
                flare("fender_flare", s * (hw - 0.015), wy, P['wheel_r'],
                      M['carbon'] if cid == 'traffic_bus' else M['paint'], body_g, tube=0.042,
                      seg=12 if lod else 20, sides=6 if lod else 8)
        glass_y, glass_z, glass_h = (L/2 + 0.015, H - 0.92, 1.02) if cid == 'traffic_bus' else (L/2 - 0.75, H - 0.28, 0.90)
    box("underbody", (0, 0, cl + 0.02), (W - 0.36, L - 0.6, 0.06), M['carbon'], body_g, 0.02)
    # windshield + side glass
    box("windshield", (0, glass_y, glass_z), (W * 0.86, 0.05, glass_h), M['glass'], glass_g, 0.02,
        rot=(D(P.get('screen_deg', 24)), 0, 0))
    if cid == 'traffic_bus':
        for s in (-1, 1):
            box("side_glass", (s * (hw + 0.002), -0.25, P['H'] - 0.62), (0.02, L - 2.1, 0.92), M['glass'], glass_g, 0.008)
            for i in range(6):
                box("window_pillar", (s * (hw + 0.006), L/2 - 1.35 - i * (L - 2.4) / 5, P['H'] - 0.62),
                    (0.025, 0.07, 0.95), M['paint'], body_g, 0.008)
        box("route_sign", (0, L/2 - 0.01, P['H'] - 0.30), (0.95, 0.06, 0.30), M['light_head'], head_g, 0.02)
        for dy in (-0.46, 0.46):
            box("door_outline", (hw + 0.004, L/2 - 1.05 + dy, 1.05), (0.015, 0.03, 1.95), M['carbon'], body_g, 0.005)
        box("door_outline", (hw + 0.004, L/2 - 1.05, 2.02), (0.015, 0.95, 0.03), M['carbon'], body_g, 0.005)
        g = empty("interior", parent=root)
        for r in range(4 if lod else 7):
            for s in (-1, 1):
                box("bus_seat", (s * hw * 0.48, L/2 - 2.0 - r * 1.02, 0.95), (0.85, 0.55, 0.95), M['interior'], g, 0.02)
    elif cid == 'traffic_van':
        for s in (-1, 1):
            box("side_glass_front", (s * (hw + 0.002), L/2 - 1.10, P['H'] - 0.64), (0.02, 0.95, 0.60), M['glass'], glass_g, 0.008)
            for dy in (-0.73, 0.73):
                box("sliding_door_line", (s * (hw + 0.002), -0.4 + dy, 1.05), (0.012, 0.03, 1.55), M['carbon'], body_g, 0.004)
            box("sliding_door_line", (s * (hw + 0.002), -0.4, 1.82), (0.012, 1.5, 0.03), M['carbon'], body_g, 0.004)
            box("handle", (s * (hw + 0.01), 0.28, 1.18), (0.03, 0.20, 0.04), M['carbon'], body_g, 0.012)
    else:  # truck cab side glass
        for s in (-1, 1):
            box("side_glass_front", (s * (hw + 0.002), L/2 - 1.18, 1.98), (0.02, 0.80, 0.62), M['glass'], glass_g, 0.008)
            box("mirror_stalk", (s * (hw + 0.10), L/2 - 0.55, 2.20), (0.22, 0.04, 0.04), M['carbon'], body_g, 0.012)
            box("mirror", (s * (hw + 0.20), L/2 - 0.55, 2.05), (0.06, 0.15, 0.34), M['carbon'], body_g, 0.025)
    if cid != 'traffic_truck':
        for s in (-1, 1):
            box("mirror_stalk", (s * (hw + 0.06), L/2 - 0.62, glass_z + 0.18), (0.14, 0.035, 0.035), M['carbon'], body_g, 0.012)
            box("mirror", (s * (hw + 0.13), L/2 - 0.62, glass_z + 0.10), (0.06, 0.15, 0.30), M['carbon'], body_g, 0.025)
    # face: grille, bumper, lights, plate
    fy = L / 2
    box("grille", (0, fy - 0.02, cl + 0.42), (W * 0.58, 0.08, 0.34), M['carbon'], body_g, 0.035)
    for i in range(2):
        box("grille_slat", (0, fy + 0.028, cl + 0.35 + i * 0.15), (W * 0.52, 0.025, 0.035), M['chrome'], body_g, 0.010)
    box("front_bumper", (0, fy - 0.03, cl + 0.13), (W * 0.97, 0.16, 0.26), M['carbon'], body_g, 0.05)
    box("plate_front", (0, fy + 0.06, cl + 0.16), (0.46, 0.02, 0.115), M['plate'], body_g, 0.008)
    for s in (-1, 1):
        box("head_housing", (s * hw * 0.72, fy - 0.03, cl + 0.52), (hw * 0.44, 0.09, 0.24), M['carbon'], head_g, 0.04)
        box("head_lens", (s * hw * 0.72, fy + 0.022, cl + 0.52), (hw * 0.38, 0.03, 0.17), M['light_head'], head_g, 0.025)
        box("tail_lamp", (s * hw * 0.82, -fy - 0.01, cl + 0.62), (0.16, 0.05, 0.52), M['light_tail'], tail_g, 0.03)
    box("plate_rear", (0, -fy - 0.02, cl + 0.42), (0.46, 0.02, 0.115), M['plate'], body_g, 0.008)
    box("rear_bumper", (0, -fy + 0.03, cl + 0.13), (W * 0.97, 0.16, 0.26), M['carbon'], body_g, 0.05)
    cyl("exhaust", (-hw * 0.55, -fy - 0.02, cl + 0.10), 0.04, 0.16, M['chrome'], body_g, rot=(D(90), 0, 0), verts=14)
    add_wheels(P, M, root, spokes=6, style='solid')
    return root

# ---------------------------------------------------------------- catalogue
# Dimensions in metres. cab_* are Y positions (nose +Y); cab_mid/cab_len derived.
def P(**kw):
    kw['cab_mid'] = (kw['roof_front'] + kw['roof_rear']) / 2
    kw['cab_len'] = kw['cab_front'] - kw['cab_rear']
    return kw

CARS = {
 # heroes — generic silhouettes, ids kept for save compatibility
 'essenza': (build_car, (0.58, 0.03, 0.04), P(   # long-hood V12 track coupe, big wing
    L=4.86, W=2.04, wb=2.78, wheel_r=0.365, wheel_w=0.32, clear=0.085,
    nose_z=0.60, fender_z=0.84, hood_z=0.76, cowl_z=0.82, belt=0.81, deck_z=0.89, tail_z=0.88,
    cab_front=0.55, roof_front=-0.05, roof_rear=-1.05, cab_rear=-1.85, roof_z=1.16,
    side_intake=True, wing='big', c_pillar=False, exhausts='centre', spokes=5, haunch=1.035, intake_w=0.70)),
 'koenigsegg': (build_car, (0.60, 0.62, 0.65), P( # teardrop canopy hypercar
    L=4.72, W=2.02, wb=2.72, wheel_r=0.36, wheel_w=0.32, clear=0.085,
    nose_z=0.56, fender_z=0.80, hood_z=0.71, cowl_z=0.79, belt=0.80, deck_z=0.87, tail_z=0.85,
    cab_front=0.95, roof_front=0.30, roof_rear=-0.85, cab_rear=-1.70, roof_z=1.14,
    cab_hw=0.76, side_intake=True, wing='lip', carbon_lip=True, exhausts='centre',
    spokes=5, spoke_style='solid', canards=True, c_pillar=False, roof_scoop=False, haunch=1.03)),
 'peugeot': (build_car, (0.10, 0.16, 0.19), P(    # monolithic ultra-low, claw lights
    L=4.80, W=2.08, wb=2.95, wheel_r=0.43, wheel_w=0.34, clear=0.10,
    nose_z=0.64, fender_z=0.90, hood_z=0.82, cowl_z=0.88, belt=0.86, deck_z=0.92, tail_z=0.90,
    cab_front=0.85, roof_front=0.25, roof_rear=-0.95, cab_rear=-1.75, roof_z=1.18,
    cab_hw=0.78, head_style='claw', head_bar_full=True, tail_style='claw',
    black_pillars=True, exhausts='quad', c_pillar=False, spokes=6, flare=0.045, haunch=1.02, intake_w=0.55)),
 # player cars
 'sedan': (build_car, (0.03, 0.10, 0.38), P(
    L=4.78, W=1.86, wb=2.82, wheel_r=0.34, wheel_w=0.26, clear=0.14,
    nose_z=0.78, fender_z=0.92, hood_z=0.90, cowl_z=0.98, belt=1.02, deck_z=1.04, tail_z=1.02,
    cab_front=0.85, roof_front=0.15, roof_rear=-0.95, cab_rear=-1.55, roof_z=1.46,
    grille_slats=True, chrome_trim=True, tail_style='pair', exhausts='pair', bench=True, spokes=5)),
 'sports': (build_car, (0.85, 0.55, 0.02), P(
    L=4.55, W=1.94, wb=2.62, wheel_r=0.355, wheel_w=0.30, clear=0.10,
    nose_z=0.64, fender_z=0.86, hood_z=0.77, cowl_z=0.84, belt=0.86, deck_z=0.91, tail_z=0.89,
    cab_front=0.70, roof_front=0.05, roof_rear=-0.90, cab_rear=-1.65, roof_z=1.24,
    side_intake=True, wing='lip', exhausts='quad', spokes=5)),
 'hatch': (build_car, (0.55, 0.04, 0.05), P(
    L=4.25, W=1.80, wb=2.60, wheel_r=0.33, wheel_w=0.25, clear=0.15,
    nose_z=0.80, fender_z=0.94, hood_z=0.92, cowl_z=1.00, belt=1.04, deck_z=1.10, tail_z=1.12,
    cab_front=0.80, roof_front=0.10, roof_rear=-1.35, cab_rear=-1.95, roof_z=1.48,
    grille_slats=True, tail_style='pair', exhausts='single', bench=True, spokes=5, spoke_style='solid')),
 'suv': (build_car, (0.16, 0.18, 0.20), P(
    L=4.72, W=1.94, wb=2.80, wheel_r=0.40, wheel_w=0.29, clear=0.20,
    nose_z=1.02, fender_z=1.18, hood_z=1.14, cowl_z=1.22, belt=1.26, deck_z=1.30, tail_z=1.32,
    cab_front=0.90, roof_front=0.20, roof_rear=-1.45, cab_rear=-2.05, roof_z=1.74,
    cab_hw=0.84, grille_slats=True, chrome_trim=True, tail_style='pair', exhausts='pair',
    bench=True, spokes=6, flare=0.05, intake_w=0.52)),
 # traffic
 'traffic_sedan': (build_car, (0.62, 0.64, 0.66), P(
    L=4.65, W=1.82, wb=2.72, wheel_r=0.33, wheel_w=0.24, clear=0.15,
    nose_z=0.76, fender_z=0.90, hood_z=0.88, cowl_z=0.96, belt=1.00, deck_z=1.02, tail_z=1.00,
    cab_front=0.80, roof_front=0.12, roof_rear=-0.90, cab_rear=-1.48, roof_z=1.44,
    grille_slats=True, tail_style='pair', exhausts='single', bench=False, spokes=5, spoke_style='solid', lod=True)),
 'traffic_van': (build_boxy, (0.80, 0.81, 0.82), dict(
    L=5.05, W=1.98, wb=3.25, wheel_r=0.36, wheel_w=0.26, clear=0.17, H=2.08, nose_z=1.02, screen_deg=48, lod=True)),
 'traffic_bus': (build_boxy, (0.05, 0.28, 0.55), dict(
    L=10.6, W=2.52, wb=5.9, wheel_r=0.48, wheel_w=0.34, clear=0.24, H=3.05, nose_z=1.55, screen_deg=5, lod=True)),
 'traffic_truck': (build_boxy, (0.72, 0.73, 0.74), dict(
    L=7.4, W=2.48, wb=4.6, wheel_r=0.47, wheel_w=0.34, clear=0.24, H=3.1, nose_z=1.02, screen_deg=42, lod=True)),
}

# ---------------------------------------------------------------- studio/render/export
def setup_studio(span):
    scene = bpy.context.scene
    # Eevee needs a GL context: run under xvfb-run (no EGL/GPU on this box).
    #   xvfb-run -a blender -b --python tools/blender/build_cars.py -- [ids]
    scene.render.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 64
    scene.eevee.use_gtao = True; scene.eevee.gtao_distance = 0.6; scene.eevee.gtao_factor = 1.2
    scene.eevee.use_bloom = True; scene.eevee.bloom_threshold = 0.85
    scene.eevee.use_ssr = True
    scene.render.resolution_x, scene.render.resolution_y = 1000, 650
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("studio"); scene.world = world; world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.03, 0.033, 0.045, 1); bg.inputs[1].default_value = 0.7
    # ground disc
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=span * 2.4, fill_type='NGON', location=(0, 0, 0))
    gnd = bpy.context.active_object; gnd.name = "_studio_ground"
    gm = bpy.data.materials.new("_ground"); gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.035, 0.038, 0.045, 1)
    gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55
    gnd.data.materials.append(gm)
    def area(name, loc, energy, size, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.shape = 'RECTANGLE'
        ld.size, ld.size_y = size, size * 0.45; ld.color = color
        o = bpy.data.objects.new(name, ld); o.location = loc
        bpy.context.collection.objects.link(o)
        o.rotation_euler = (Vector((0, 0, 0.6)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        return o
    s = span
    area("_key", (s * 0.85, s * 0.95, s * 0.95), 1550 * (s / 5) ** 2, s * 1.5)
    area("_fill", (-s * 1.0, s * 0.55, s * 0.45), 800 * (s / 5) ** 2, s * 1.3, (0.85, 0.90, 1.0))
    area("_rim", (-s * 0.35, -s * 1.15, s * 0.85), 2000 * (s / 5) ** 2, s * 1.4, (0.9, 0.95, 1.0))
    area("_top", (0, 0, s * 1.5), 750 * (s / 5) ** 2, s * 1.8)
    cam_d = bpy.data.cameras.new("_cam"); cam_d.lens = 52
    cam = bpy.data.objects.new("_cam", cam_d); bpy.context.collection.objects.link(cam)
    cam.location = (s * 1.10, s * 1.26, s * 0.46)
    cam.rotation_euler = (Vector((0, 0, span * 0.10)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    return scene

def tri_count(root):
    dg = bpy.context.evaluated_depsgraph_get(); total = 0
    for o in [root] + list(root.children_recursive):
        if o.type == 'MESH':
            me = o.evaluated_get(dg).to_mesh()
            total += sum(len(p.vertices) - 2 for p in me.polygons)
            o.evaluated_get(dg).to_mesh_clear()
    return total

def build_one(cid, do_render=True):
    clean_scene()
    builder, paint_rgb, params = CARS[cid]
    global SEG_CAP; SEG_CAP = 1 if params.get('lod') else 2
    M = palette(paint_rgb)
    root = builder(cid, params, M)
    tris = tri_count(root)
    span = max(params['L'], 4.6)
    if do_render:
        scene = setup_studio(span)
        scene.render.filepath = os.path.join(PNG_DIR, cid + ".png")
        bpy.ops.render.render(write_still=True)
    # export only the car hierarchy
    bpy.ops.object.select_all(action='DESELECT')
    for o in [root] + list(root.children_recursive): o.select_set(True)
    bpy.context.view_layer.objects.active = root
    glb = os.path.join(GLB_DIR, cid + ".glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True, export_materials='EXPORT', export_normals=True)
    print(f"CAR {cid}: {tris} tris -> {glb} ({os.path.getsize(glb)//1024} KB)")
    return tris

if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    do_render = "--no-render" not in argv
    ids = [a for a in argv if not a.startswith("--")] or list(CARS)
    results = {}
    for cid in ids:
        results[cid] = build_one(cid, do_render)
    print("RESULTS_JSON " + json.dumps(results))
