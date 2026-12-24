"""
Kuji Reveal — Blender scene, built entirely from code.

    blender -b --factory-startup -P blender/scene.py -- --variant desktop --frames 1-363 --out out/frames/desktop

Arguments (after --):
  --variant   desktop | mobile          camera rig + resolution
  --treatment t1 | t2 | t3              look (materials / light / grade); t1 = Sakura
  --engine    cycles | eevee            cycles for finals, eevee for fast motion studies
  --samples   N                         cycles samples (default 128)
  --scale     P                         resolution percentage (default 100)
  --frames    "1-363" | "30,90,200"     frames to render (1-based, 60 fps, t = (f-1)/60)
  --out       DIR                       output folder for PNG frames
  --save      FILE.blend                also save the built scene (for inspection in the Blender UI)
  --meta      FILE.json                 write per-frame screen position of the glow (used by post.py)

Everything is deterministic: geometry, textures (pre-rendered PNGs in blender/tex) and every
animation curve come from the functions below; nothing depends on the clock or on random state.
"""
import bpy, bmesh, math, sys, os, json
import numpy as np
from mathutils import Vector, Quaternion, Matrix, Euler
from mathutils.geometry import delaunay_2d_cdt

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, 'tex')
FPS, DUR = 60, 6.05
NFRAMES = round(FPS * DUR)

# ----------------------------------------------------------------------------- args
def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    a = {'variant': 'desktop', 'treatment': 't1', 'engine': 'cycles', 'samples': '128', 'scale': '100',
         'frames': '', 'out': '', 'save': '', 'meta': ''}
    for i in range(0, len(argv) - 1, 2):
        a[argv[i].lstrip('-')] = argv[i + 1]
    return a

ARGS = parse_args()
VARIANT = ARGS['variant']
TREAT = ARGS['treatment']

# ----------------------------------------------------------------------------- timeline (seconds)
# The box shakes → shakes harder → the tickets burst out → one of the few left shoots up → tumble → peel → light.
BURST = 1.74         # the tickets burst out of the box (see physics.py) and the chosen one goes up with them
D = BURST - 0.94     # offset of everything from the settle onward
T = dict(
    rise=BURST,
    apex=BURST + 0.75,   # its highest point; the others are falling again
    tumble=BURST + 0.46, # multi-axis flip begins on the way up
    settle=D + 2.91, # lands landscape, facing camera
    peel=D + 3.31,   # the pull tab lifts
    detach=D + 4.65, # panel fully released
    push=D + 4.47,   # camera push into the glow
    white=D + 5.15,  # frame == result background from here
    end=DUR,
)

# ----------------------------------------------------------------------------- math helpers
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def seg(t, a, b): return clamp((t - a) / (b - a))
def lerp(a, b, k): return a + (b - a) * k
def smooth(k): return k * k * (3 - 2 * k)
def smoother(k): return k * k * k * (k * (k * 6 - 15) + 10)
def ease_out(k, p=3.0): return 1 - (1 - k) ** p
def ease_in(k, p=3.0): return k ** p
def ease_io(k): return 0.5 - 0.5 * math.cos(math.pi * k)
def vlerp(a, b, k): return Vector(a).lerp(Vector(b), k)

def keys(t, ks, fn=smoother):
    """Piecewise interpolation through (time, value) pairs; value can be float or tuple."""
    if t <= ks[0][0]: return ks[0][1]
    for (t0, v0), (t1, v1) in zip(ks, ks[1:]):
        if t <= t1:
            k = fn(seg(t, t0, t1))
            if isinstance(v0, (tuple, list)): return tuple(lerp(a, b, k) for a, b in zip(v0, v1))
            return lerp(v0, v1, k)
    return ks[-1][1]

def hermite(t, ks):
    """Catmull-Rom through (time, tuple) keys — smooth camera paths without stops at every key."""
    if t <= ks[0][0]: return Vector(ks[0][1])
    if t >= ks[-1][0]: return Vector(ks[-1][1])
    for i in range(len(ks) - 1):
        t0, t1 = ks[i][0], ks[i + 1][0]
        if t <= t1:
            p0 = Vector(ks[max(i - 1, 0)][1]); p1 = Vector(ks[i][1]); p2 = Vector(ks[i + 1][1]); p3 = Vector(ks[min(i + 2, len(ks) - 1)][1])
            u = (t - t0) / (t1 - t0)
            # time-aware tangents
            ta = ks[max(i - 1, 0)][0]; tb = ks[min(i + 2, len(ks) - 1)][0]
            m1 = (p2 - p0) / max(t1 - ta, 1e-6) * (t1 - t0)
            m2 = (p3 - p1) / max(tb - t0, 1e-6) * (t1 - t0)
            if i == 0: m1 = m1 * 0.0
            if i + 1 == len(ks) - 1: m2 = m2 * 0.0
            h00 = 2 * u**3 - 3 * u**2 + 1; h10 = u**3 - 2 * u**2 + u; h01 = -2 * u**3 + 3 * u**2; h11 = u**3 - u**2
            return p1 * h00 + m1 * h10 + p2 * h01 + m2 * h11

def look_quat(cam_pos, target, roll=0.0):
    d = (Vector(target) - Vector(cam_pos)).normalized()
    q = d.to_track_quat('-Z', 'Y')
    if roll: q = q @ Quaternion((0, 0, 1), roll)
    return q

def hash1(i):
    x = math.sin(i * 127.1 + 311.7) * 43758.5453
    return x - math.floor(x)

def noise1(t, seed=0.0):
    i = math.floor(t); f = t - i; u = f * f * (3 - 2 * f)
    return lerp(hash1(i + seed * 17.0) * 2 - 1, hash1(i + 1 + seed * 17.0) * 2 - 1, u)

# ----------------------------------------------------------------------------- dimensions (1 unit = 10 cm)
# The draw box is an open counter display: low front wall, tall back wall, sloped rim, header card behind.
# It has a raised floor, as the real ones do. physics.py uses the opening (x, y0, y1) and the floor as its walls.
BOX = dict(w=2.0, d=1.6, front=1.2, back=2.05, wall=0.032, floor=0.74, bevel=0.022, x=0.85, y0=-0.69, y1=0.63, corner=0.16)
def rim_z(y): return lerp(BOX['front'], BOX['back'], (y + BOX['d'] / 2) / BOX['d'])
TK = dict(w=0.9, h=0.6, card=0.007, cover=0.0032, r=0.03)

# ----------------------------------------------------------------------------- scene reset
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start, sc.frame_end = 1, NFRAMES
    return sc

# ----------------------------------------------------------------------------- materials
def img(name):
    p = os.path.join(TEX, name + '.png')
    im = bpy.data.images.get(name + '.png') or bpy.data.images.load(p)
    return im

def principled(nt):
    return next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')

def setin(node, names, value):
    for n in ([names] if isinstance(names, str) else names):
        if n in node.inputs:
            node.inputs[n].default_value = value
            return node.inputs[n]
    return None

def inp(node, names):
    for n in ([names] if isinstance(names, str) else names):
        if n in node.inputs: return node.inputs[n]
    raise KeyError(names)

def paper_bump(nt, bsdf, scale=900.0, strength=0.06, extra=None):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale
    setin(nz, 'Detail', 6.0); setin(nz, 'Roughness', 0.65)
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = strength
    setin(bump, 'Distance', 0.002)
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], inp(bsdf, 'Normal'))
    return bump

def mat_image_uv(name, image, rough=0.55, coat=0.0, flip_u=False, sheen=0.15, sss=0.0, bump=0.05):
    m = bpy.data.materials.new(name); nt = m.node_tree
    b = principled(nt)
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img(image); tex.interpolation = 'Cubic'
    if flip_u:
        uv = nt.nodes.new('ShaderNodeUVMap')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ'); com = nt.nodes.new('ShaderNodeCombineXYZ')
        inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
        nt.links.new(uv.outputs['UV'], sep.inputs[0]); nt.links.new(sep.outputs[0], inv.inputs[1])
        nt.links.new(inv.outputs[0], com.inputs[0]); nt.links.new(sep.outputs[1], com.inputs[1])
        nt.links.new(com.outputs[0], tex.inputs['Vector'])
    nt.links.new(tex.outputs['Color'], inp(b, 'Base Color'))
    setin(b, 'Roughness', rough)
    setin(b, ['Coat Weight', 'Coat'], coat); setin(b, 'Coat Roughness', 0.18)
    setin(b, ['Sheen Weight', 'Sheen'], sheen); setin(b, 'Sheen Roughness', 0.6)
    if sss:
        setin(b, ['Subsurface Weight', 'Subsurface'], sss)
        setin(b, 'Subsurface Radius', (0.02, 0.016, 0.012)); setin(b, 'Subsurface Scale', 0.01)
    if bump: paper_bump(nt, b, strength=bump)
    return m, nt, b, tex

def mat_flat(name, color, rough=0.6, coat=0.0, sheen=0.1, bump=0.04, metallic=0.0):
    m = bpy.data.materials.new(name); nt = m.node_tree
    b = principled(nt)
    setin(b, 'Base Color', (*color, 1.0)); setin(b, 'Roughness', rough); setin(b, 'Metallic', metallic)
    setin(b, ['Coat Weight', 'Coat'], coat); setin(b, 'Coat Roughness', 0.2)
    setin(b, ['Sheen Weight', 'Sheen'], sheen)
    if bump: paper_bump(nt, b, strength=bump)
    return m

def mat_box_face(name, image, axis, flip=False, coat=0.35, height=1.0):
    """Cardboard print mapped from object coordinates onto one box face (bevels pick up the same print)."""
    m = bpy.data.materials.new(name); nt = m.node_tree
    b = principled(nt)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
    W, D, H = BOX['w'], BOX['d'], height
    def lin(src, scale, off):
        n1 = nt.nodes.new('ShaderNodeMath'); n1.operation = 'MULTIPLY_ADD'
        nt.links.new(src, n1.inputs[0]); n1.inputs[1].default_value = scale; n1.inputs[2].default_value = off
        return n1.outputs[0]
    X, Y, Z = sep.outputs[0], sep.outputs[1], sep.outputs[2]
    if axis == 'front':  u, v = lin(X, (-1 if flip else 1) / W, 0.5), lin(Z, 1 / H, 0.0)
    elif axis == 'side': u, v = lin(Y, (-1 if flip else 1) / D, 0.5), lin(Z, 1 / H, 0.0)
    elif axis == 'header': u, v = lin(X, 1 / 1.7, 0.5), lin(Z, 1 / 1.1, 0.0)
    else:                u, v = lin(X, 1 / W, 0.5), lin(Y, 1 / D, 0.5)
    com = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(u, com.inputs[0]); nt.links.new(v, com.inputs[1])
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img(image); tex.interpolation = 'Cubic'; tex.extension = 'EXTEND'
    nt.links.new(com.outputs[0], tex.inputs['Vector'])
    # fold whitening: bevel faces get slightly lighter, as printed board does where it bends
    nt.links.new(tex.outputs['Color'], inp(b, 'Base Color'))
    setin(b, 'Roughness', 0.38); setin(b, ['Coat Weight', 'Coat'], coat); setin(b, 'Coat Roughness', 0.22)
    setin(b, ['Sheen Weight', 'Sheen'], 0.1)
    paper_bump(nt, b, scale=520.0, strength=0.05)
    return m

# ----------------------------------------------------------------------------- geometry
def link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent: obj.parent = parent
    return obj

def empty(name, parent=None):
    e = bpy.data.objects.new(name, None); e.empty_display_size = 0.2
    e.rotation_mode = 'QUATERNION'
    return link(e, parent)

def rounded_grid(name, w, h, r, nx, ny):
    """Flat grid (z=0) with rounded corners: corner vertices are pulled onto the arc. UVs from position."""
    verts, faces, uvs = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x = -w / 2 + w * i / nx; y = -h / 2 + h * j / ny
            cx = clamp(x, -w / 2 + r, w / 2 - r); cy = clamp(y, -h / 2 + r, h / 2 - r)
            dx, dy = x - cx, y - cy; d = math.hypot(dx, dy)
            if d > r: x, y = cx + dx / d * r, cy + dy / d * r
            verts.append((x, y, 0.0))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            vx, vy, _ = me.vertices[me.loops[li].vertex_index].co
            # UV from the undistorted grid position keeps print straight even at the rounded corners
            uv.data[li].uv = (vx / w + 0.5, vy / h + 0.5)
    for p in me.polygons: p.use_smooth = True
    return me

def rounded_rect(x0, x1, y0, y1, r, n=10):
    pts = []
    for cx, cy, a0 in [(x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)]:
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def prism(name, outline, lo, hi):
    """Solid from a closed (x, y) outline between two z functions."""
    n = len(outline)
    verts = [(x, y, lo(y)) for x, y in outline] + [(x, y, hi(y)) for x, y in outline]
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    return link(bpy.data.objects.new(name, me))

def carve(box, cutter):
    mod = box.modifiers.new('Cut', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.object = cutter; mod.solver = 'EXACT'
    with bpy.context.temp_override(object=box, active_object=box, selected_objects=[box]):
        bpy.ops.object.modifier_apply(modifier='Cut')
    bpy.data.objects.remove(cutter, do_unlink=True)

def build_box(mats):
    W, D2, t = BOX['w'] / 2, BOX['d'] / 2, BOX['wall']
    box = prism('Box', [(-W, -D2), (W, -D2), (W, D2), (-W, D2)], lambda y: 0.0, rim_z)
    bm = bmesh.new(); bm.from_mesh(box.data)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=BOX['bevel'], segments=4, affect='EDGES', profile=0.6)
    bm.to_mesh(box.data); bm.free()
    carve(box, prism('Cavity', [(-W + t, -D2 + t), (W - t, -D2 + t), (W - t, D2 - t), (-W + t, D2 - t)],
                     lambda y: BOX['floor'], lambda y: rim_z(y) - t))
    carve(box, prism('Opening', rounded_rect(-BOX['x'], BOX['x'], BOX['y0'], BOX['y1'], BOX['corner']),
                     lambda y: rim_z(y) - 0.3, lambda y: rim_z(y) + 0.3))
    order = ['front', 'back', 'side_p', 'side_n', 'rim', 'board']
    box.data.materials.clear()
    for k in order: box.data.materials.append(mats[k])
    for p in box.data.polygons:
        n, c = p.normal, p.center
        # Anything not on the printed outside is bare board, including the cut edge of the opening.
        outside = max(abs(c.x) - W, abs(c.y) - D2, c.z - rim_z(c.y), -c.z) > -BOX['bevel'] * 0.8
        if not outside or n.z < -0.5: idx = 5
        elif n.z > 0.6: idx = 4
        elif abs(n.x) > abs(n.y): idx = 2 if n.x > 0 else 3
        else: idx = 0 if n.y < 0 else 1
        p.material_index = idx
        p.use_smooth = True
    box.data.set_sharp_from_angle(angle=math.radians(35))

    # Header card: shouldered silhouette with a rounded top, tucked in behind the back wall.
    sh, up, r = 0.84, 0.66, 0.17
    pts = [(-sh, 0), (sh, 0), (sh, 0.46), (sh - 0.05, 0.51), (up, 0.51)]
    pts += [(up - r + r * math.cos(a), 1.0 - r + r * math.sin(a)) for a in [math.radians(9 * i) for i in range(11)]]
    pts += [(x, 1.0 + 0.045 * (1 - (x / (up - r)) ** 2)) for x in [(up - r) * (1 - i / 8) for i in range(1, 16)]]
    pts += [(-up + r - r * math.sin(a), 1.0 - r + r * math.cos(a)) for a in [math.radians(9 * i) for i in range(11)]]
    pts += [(-up, 0.51), (-sh + 0.05, 0.51), (-sh, 0.46)]
    n = len(pts); th = 0.026
    me = bpy.data.meshes.new('Header')
    me.from_pydata([(x, 0, z) for x, z in pts] + [(x, th, z) for x, z in pts], [],
                   [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)])
    me.update()
    header = link(bpy.data.objects.new('Header', me), box)
    header.location = (0, BOX['d'] / 2 - 0.075, BOX['back'] - 0.075); header.rotation_euler.x = math.radians(-5)
    for k in ('header', 'header_back', 'edge'): me.materials.append(mats[k])
    for i, p in enumerate(me.polygons): p.material_index = min(i, 2)
    edge = header.modifiers.new('Edge', 'BEVEL'); edge.width = 0.005; edge.segments = 2
    return box, header

# ----------------------------------------------------------------------------- the boxful of tickets
PHYSICS = np.load(os.environ.get('PHYSICS') or os.path.join(HERE, 'physics.npz'))
TRACKS, HERO = PHYSICS[VARIANT], int(PHYSICS['hero'])
assert abs(float(PHYSICS['burst']) - BURST) < 1e-6, 'physics.npz was made for another burst time: run physics.py'
T['apex'] = BURST + float(PHYSICS['climb'])

def physics(name, t):
    """Simulated state at film time t. Frames were stored at 60 fps, so this only looks one up."""
    data = PHYSICS_DATA[name]
    return data[min(max(round(t * FPS), 0), len(data) - 1)]
PHYSICS_DATA = dict(tickets=TRACKS, box=PHYSICS['box'], header=PHYSICS['header'])

def crisp(ob):
    """Card stock has a flat face right up to a hard cut edge; without this the shading makes tickets look inflated."""
    split = ob.modifiers.new('Hard edge', 'EDGE_SPLIT'); split.split_angle = math.radians(40)

def build_tickets(mats):
    """Every other ticket in the box: the same print and thickness as the hero, on a lighter mesh that can flex."""
    w, h, nx, ny = TK['w'], TK['h'], 14, 6
    loose = {}
    for i in range(TRACKS.shape[1]):
        if i == HERO: continue
        me = rounded_grid(f'Ticket{i}', w, h, TK['r'], nx, ny)
        for k in ('front', 'back', 'edge'): me.materials.append(mats[k])
        ob = link(bpy.data.objects.new(f'Ticket{i}', me)); ob.rotation_mode = 'QUATERNION'
        sol = ob.modifiers.new('Sol', 'SOLIDIFY'); sol.thickness = 0.0095; sol.offset = 0
        sol.material_offset = 1; sol.material_offset_rim = 2; crisp(ob)
        ob.shape_key_add(name='Flat')
        for name in ('Bend', 'Twist'):
            key = ob.shape_key_add(name=name); key.slider_min = -2; key.slider_max = 2
            for vert, d in zip(ob.data.vertices, key.data):
                x, y, _ = vert.co
                if name == 'Bend':       # arc along the long side, unit value = 1.35 rad end to end
                    a = x / w * 1.35; R = w / 1.35
                    d.co = (R * math.sin(a), y, R * (1 - math.cos(a)) - 0.04)
                else:
                    a = x / w * 0.9; d.co = (x, y * math.cos(a), y * math.sin(a))
        loose[i] = ob
    return loose

def curl_nodegroup():
    """Page-curl deformer: everything past the peel line wraps around a cylinder of radius R, up to angle
    ThetaMax, then continues straight along the tangent — the shape of paper being peeled from a tab."""
    ng = bpy.data.node_groups.new('Curl', 'GeometryNodeTree')
    io = ng.interface
    io.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    for nm, dv in [('Peel', 1.0), ('Radius', 0.05), ('ThetaMax', 2.0), ('Angle', 0.2), ('Twist', 0.0)]:
        s = io.new_socket(nm, in_out='INPUT', socket_type='NodeSocketFloat'); s.default_value = dv
    io.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N = ng.nodes; L = ng.links
    gi = N.new('NodeGroupInput'); go = N.new('NodeGroupOutput')
    pos = N.new('GeometryNodeInputPosition')
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(pos.outputs[0], sep.inputs[0])
    def m(op, a, b=None, c=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k, v in enumerate([a, b, c]):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L.new(v, n.inputs[k])
        return n.outputs[0]
    G = lambda nm: gi.outputs[nm]
    X, Y = sep.outputs[0], sep.outputs[1]
    ca, sa = m('COSINE', G('Angle')), m('SINE', G('Angle'))
    u = m('ADD', m('MULTIPLY', X, ca), m('MULTIPLY', Y, sa))
    w = m('SUBTRACT', m('MULTIPLY', Y, ca), m('MULTIPLY', X, sa))       # across the peel direction
    s = m('MAXIMUM', m('SUBTRACT', u, G('Peel')), 0.0)
    R = G('Radius'); TM = G('ThetaMax')
    th = m('MINIMUM', m('DIVIDE', s, R), TM)
    e = m('MAXIMUM', m('SUBTRACT', s, m('MULTIPLY', TM, R)), 0.0)
    du = m('SUBTRACT', m('ADD', m('MULTIPLY', R, m('SINE', th)), m('MULTIPLY', e, m('COSINE', TM))), s)
    dz = m('ADD', m('MULTIPLY', R, m('SUBTRACT', 1.0, m('COSINE', th))), m('MULTIPLY', e, m('SINE', TM)))
    # paper never peels perfectly evenly: lift grows a little toward one side of the strip
    dz = m('ADD', dz, m('MULTIPLY', m('MULTIPLY', s, w), G('Twist')))
    com = N.new('ShaderNodeCombineXYZ')
    L.new(m('MULTIPLY', du, ca), com.inputs[0]); L.new(m('MULTIPLY', du, sa), com.inputs[1]); L.new(dz, com.inputs[2])
    sp = N.new('GeometryNodeSetPosition')
    L.new(gi.outputs['Geometry'], sp.inputs['Geometry']); L.new(com.outputs[0], sp.inputs['Offset'])
    L.new(sp.outputs[0], go.inputs[0])
    return ng

def socket_id(ng, name):
    for it in ng.interface.items_tree:
        if getattr(it, 'in_out', None) == 'INPUT' and it.name == name: return it.identifier
    raise KeyError(name)

with open(os.path.join(TEX, 'panel.json')) as fh:
    PANEL = [((u - 0.5) * TK['w'], (v - 0.5) * TK['h']) for u, v in json.load(fh)]     # the die-cut line, from the artwork
PANEL_BOX = [f(q[k] for q in PANEL) for k in (0, 1) for f in (min, max)]               # x0, x1, y0, y1

def in_polygon(x, y, poly):
    hit = False
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0: hit = not hit
    return hit

def sheet(name, outline, hole=None, step=0.0075):
    """Flat paper cut to an outline, triangulated finely enough to curl. UVs are the position on the whole ticket."""
    loops = [outline] + ([hole] if hole else [])
    pts, edges = [], []
    for loop in loops:
        n0 = len(pts); pts += loop; edges += [(n0 + i, n0 + (i + 1) % len(loop)) for i in range(len(loop))]
    def keep(x, y): return in_polygon(x, y, outline) and not (hole and in_polygon(x, y, hole))
    rim = np.array(pts); w, h = TK['w'], TK['h']; nx, ny = round(w / step), round(h / step)
    if hole is None:
        for j in range(1, ny):
            for i in range(1, nx):
                x, y = -w / 2 + w * i / nx, -h / 2 + h * j / ny
                if keep(x, y) and np.abs(rim - (x, y)).max(1).min() > step * 0.5: pts.append((x, y))
    v, _, faces, *_ = delaunay_2d_cdt([Vector(q) for q in pts], edges, [], 1, 1e-7)
    good = []
    for f in faces:
        a, b, c = (v[k] for k in f); m = (a + b + c) / 3
        if keep(m.x, m.y): good.append(f if (b - a).cross(c - a) > 0 else f[::-1])
    me = bpy.data.meshes.new(name); me.from_pydata([(q.x, q.y, 0) for q in v], [], good); me.update()
    uv = me.uv_layers.new(name='UVMap')
    for li, lp in enumerate(me.loops):
        q = me.vertices[lp.vertex_index].co; uv.data[li].uv = (q.x / w + 0.5, q.y / h + 0.5)
    for f in me.polygons: f.use_smooth = True
    return me

def build_ticket(mats):
    """The hero, built like a real kuji ticket: a card, a printed frame glued on it, and the perforated panel inside the
    frame that peels away. The frame stays whole."""
    rig = empty('TicketRig')
    w, h = TK['w'], TK['h']
    # inner card: top face = inner (glowing) surface, shell = printed back, rim = board edge
    card = link(bpy.data.objects.new('Card', rounded_grid('Card', w, h, TK['r'], 72, 48)), rig)
    sol = card.modifiers.new('Sol', 'SOLIDIFY'); sol.thickness = TK['card']; sol.offset = -1
    sol.material_offset = 1; sol.material_offset_rim = 2; sol.use_rim = True; crisp(card)
    for k in ('inner', 'back', 'edge'): card.data.materials.append(mats[k])
    def layer(name, mesh, curl=None):
        ob = link(bpy.data.objects.new(name, mesh), rig); ob.location = (0, 0, 0.0006); ob.rotation_mode = 'QUATERNION'
        gn = None
        if curl: gn = ob.modifiers.new('Curl', 'NODES'); gn.node_group = curl
        # offset +1 keeps the original (upward) faces on top: they carry the print; the shell below is the glue side
        sol = ob.modifiers.new('Sol', 'SOLIDIFY'); sol.thickness = TK['cover']; sol.offset = 1
        sol.material_offset = 1; sol.material_offset_rim = 2; sol.use_rim = True; crisp(ob)
        for k in ('front', 'cover_inside', 'edge'): mesh.materials.append(mats[k])
        return ob, gn
    ng = curl_nodegroup()
    cx, cy = (PANEL_BOX[0] + PANEL_BOX[1]) / 2, (PANEL_BOX[2] + PANEL_BOX[3]) / 2
    gap = [(cx + (x - cx) * 1.0035, cy + (y - cy) * 1.0045) for x, y in PANEL]            # the width of the cut
    layer('Frame', sheet('Frame', rounded_rect(-w / 2, w / 2, -h / 2, h / 2, TK['r']), hole=gap))
    cover, gn = layer('Panel', sheet('Panel', PANEL), ng)
    # light escaping from the inner card (area lights emit along local -Z, so flip to face +Z)
    ld = bpy.data.lights.new('Glow', 'AREA'); ld.shape = 'RECTANGLE'
    ld.size = (PANEL_BOX[1] - PANEL_BOX[0]) * 0.86; ld.size_y = (PANEL_BOX[3] - PANEL_BOX[2]) * 0.92
    ld.color = (1.0, 0.86, 0.66); ld.energy = 0.0
    try: ld.cycles.cast_shadow = True
    except Exception: pass
    glow = link(bpy.data.objects.new('Glow', ld), rig)
    glow.location = (cx + 0.025, cy, 0.0004); glow.rotation_euler = (math.pi, 0, 0)
    glow.visible_camera = False; glow.visible_glossy = False
    ids = {k: socket_id(ng, k) for k in ('Peel', 'Radius', 'ThetaMax', 'Angle', 'Twist')}
    return rig, card, cover, glow, gn, ids

def build_stage(floor):
    """The mountain, sun and scalloped clouds from the logo as layers of cut paper."""
    portrait = VARIANT == 'mobile'
    stage = empty('Paper theatre')
    stage.rotation_quaternion = Quaternion((0, 0, 1), -0.41)
    def cut(name, profile, depth, material, bevel=0.012):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(x, depth, z) for x, z in profile], [], [range(len(profile))])
        mesh.materials.append(material)
        ob = link(bpy.data.objects.new(name, mesh), stage)
        if bevel:
            sol = ob.modifiers.new('Card stock', 'SOLIDIFY'); sol.thickness = 0.052
            edge = ob.modifiers.new('Round edge', 'BEVEL'); edge.width = bevel; edge.segments = 3
        return ob

    # A luminous sunrise behind the set. The lower edge of the sky is hidden behind the hills.
    sky = mat_flat('Dawn', (0, 0, 0), bump=0)
    nt = sky.node_tree
    tc = nt.nodes.new('ShaderNodeTexCoord')
    z = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], z.inputs[0])
    grad = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(z.outputs[2], grad.inputs[0])
    ramp = grad.color_ramp
    ramp.elements[0].color = (1.0, 0.66, 0.47, 1)
    ramp.elements[1].color = (0.085, 0.06, 0.18, 1)
    ramp.elements.new(0.19).color = (0.56, 0.20, 0.36, 1)
    ramp.elements.new(0.39).color = (0.16, 0.085, 0.25, 1)
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(grad.outputs[0], em.inputs[0])
    nt.links.new(em.outputs[0], nt.nodes['Material Output'].inputs[0])
    wall = cut('Sky', [(-45,-1),(45,-1),(45,19),(-45,19)], 9, sky, 0)
    wall.visible_diffuse = False
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, -10, 0))
    bpy.context.object.parent = stage
    bpy.context.object.data.materials.append(floor)
    def stock(name, color, strength=0.18):
        mat = mat_flat(name, color, bump=0.0)
        b = principled(mat.node_tree)
        setin(b, 'Emission Color', (*color, 1))
        setin(b, 'Emission Strength', strength)
        return mat

    ivory = stock('Snow', (1.0, 0.84, 0.76), 0.42)
    sun = stock('Sun', (1, 0.74, 0.52), 1.6)
    x, h = (0.58, 3.05) if portrait else (3.17, 1.5)
    r = 1.39 if portrait else 1.01
    cut('Sun', [(x - 0.78 + r * math.cos(i * math.tau / 128),
                 h - 0.16 + r * math.sin(i * math.tau / 128)) for i in range(128)], 6.3, sun)
    cut('Foothills', [(-18,-1),(18,-1),(18,1.1),(1,0.3),(-3,1.3),(-9,1.62),(-18,1.48)],
        5.65, stock('Haze', (0.88,0.42,0.48)))
    summit = [(-0.21,1),(-0.10,1.012),(0.05,0.99),(0.19,1.0)]
    ridge = [(-2.85,0.0),(-1.5,0.34),(-0.78,0.68),(-0.49,0.87)]
    snow = [(-0.42,0.71),(-0.19,0.82),(-0.12,0.64),(0,0.84),(0.19,0.75),(0.15,0.86),(0.49,0.73)]
    def fuji(points, depth, mat):
        cut('Fuji', [(x + u * h, v * h) for u, v in points][::-1], depth, mat)
    fuji(ridge + summit + [(-u, v) for u, v in reversed(ridge)], 5.3, stock('Mulberry', (0.30,0.065,0.21), 0.38))
    fuji([(-0.21,1),(-0.10,0.88),(-0.42,0.52),(-0.35,0.55),(-1.4,0.08),(-2.84,0.0)] + ridge[1:],
         5.28, stock('Shade', (0.18,0.049,0.17), 0.39))
    fuji([ridge[-2], ridge[-1]] + summit + [(0.49,0.87),(0.78,0.68)] + snow[::-1], 5.23, ivory)

    # Overlapping, bevelled silhouettes at different depths give parallax on the crane.
    for i, color in enumerate([(0.84,0.34,0.42), (1.0,0.61,0.58), (0.45,0.11,0.24)]):
        mat = stock('Cloud', color, 0.22)
        for side in [-1, 1]:
            points = []
            for n in range(201):
                u = n / 10
                height = (0.5 + 0.16 * i) * u + 0.27 * math.sin(u * 2.7 + side * i)
                height += 0.19 * abs(math.sin(u * 3.4)) ** 0.55
                points.append((side * (u + i * 0.93 - 0.88), min(3.7, height) * (0.65 if portrait else 0.44)))
            cut('Cloud', [(points[0][0], -0.2)] + points + [(points[-1][0], -0.2)],
                4.5 - i * 0.8 + side * 0.10, mat)

def blossoms():
    """Cupped sakura petals. Use the same stock for the branches, table and airborne petals."""
    mesh = bpy.data.meshes.new('Petal')
    verts, faces = [], []
    for j in range(15):
        v = j / 14
        for i in range(13):
            u = (i - 6) / 6
            # A central crease, curved sides and a notch in the tip.
            width = 0.035 + 0.36 * math.sin(math.pi * v ** 1.26) ** 0.56
            y = v - 0.14 * v ** 4 * max(0, 1 - 3 * abs(u))
            verts.append((u * width, y, 0.21 * (v - 0.3) ** 2 + 0.13 * u*u * width * 2 + u * 0.06 * v))
            a = j * 13 + i
            if i and j: faces.append((a-14, a-13, a, a-1))
    mesh.from_pydata(verts, [], faces)
    for p in mesh.polygons: p.use_smooth = True
    mesh.materials.append(None)
    colors = [(1, 0.68, 0.65), (1, 0.21, 0.32), (0.75, 0.035, 0.145)]
    stocks = [mat_flat('Petal', c, sheen=0.25, bump=0) for c in colors]
    for m, c in zip(stocks, colors):
        b = principled(m.node_tree)
        setin(b, 'Emission Color', (*c, 1)); setin(b, 'Emission Strength', 0.18)

    def petal(parent, size, color):
        ob = link(bpy.data.objects.new('Petal', mesh), parent)
        ob.material_slots[0].link = 'OBJECT'; ob.material_slots[0].material = stocks[color]
        ob.scale = (size,)*3
        return ob

    stage = bpy.data.objects['Paper theatre']
    for i in range(52):
        x = (1 if i % 2 else -1) * (0.28 + 3.1 * hash1(i + 35))
        y = -3.15 + 4.9 * hash1(i + 53)
        if abs(x) < 1.6 and y > -1.35: continue
        p = petal(stage, 0.10 + 0.17 * hash1(i), i % 3)
        p.location = (x, y, 0.002)
        p.rotation_euler.z = i * 2.4

    portrait = VARIANT == 'mobile'
    bark = mat_flat('Cherry wood', (0.22, 0.035, 0.063), bump=0.0)
    def branch(start, mid, end, thickness):
        data = bpy.data.curves.new('Stem', 'CURVE'); data.dimensions = '3D'
        data.bevel_depth = thickness; data.bevel_resolution = 3
        spline = data.splines.new('BEZIER'); spline.bezier_points.add(2)
        for j, point in enumerate(spline.bezier_points):
            point.co = (start, mid, end)[j]; point.radius = [1.0, 0.60, 0.1][j]
            point.handle_left_type = point.handle_right_type = 'AUTO'
        data.materials.append(bark)
        stem = link(bpy.data.objects.new('Branch', data), stage)
        stem.location.y = offset_y

    def flower(center, r, seed):
        bloom = empty('Sakura', stage); bloom.location = center
        bloom.location.y += offset_y
        bloom.rotation_quaternion = Euler((0.9 + hash1(seed) * 1.22, 0.0, hash1(seed+10) * 1.4 - 0.7)).to_quaternion()
        for k in range(5):
            p = petal(bloom, r * (0.93 + 0.1 * hash1(k + seed)), seed % 2)
            p.rotation_euler = (0.24 * hash1(seed+k), 0, k * math.tau / 5 + seed)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r * 0.14)
        heart = bpy.context.object; heart.parent = bloom
        heart.data.materials.append(stocks[2])
        heart.location = (0,0,0.07*r)

        for k in range(7):
            a = math.tau * k / 7
            stamen = link(bpy.data.objects.new('Stamen', heart.data), bloom)
            stamen.scale = (0.29, 0.29, 0.53)
            stamen.location = (0.245*r*math.cos(a), 0.245*r*math.sin(a), 0.137*r)

    for side in [-1, 1]:
        # Stagger the portrait branches so the nearer one clears the ticket as we dolly in.
        offset_y = (-1.19 if side < 0 else -0.20) if portrait else 0
        reach = 1.04 if portrait else 1.73
        z = (4.03 if portrait else 2.07) + (0.38 if side > 0 else 0)
        start = (side * (reach + 3.3), 0.8, z + 1.04)
        middle = (side * (reach + 1.23), 0.95, z + 0.14)
        end = (side * reach, 0.72, z)
        branch(start, middle, end, 0.085)
        for k in range(5):
            idx = k + 12 * side
            u = reach + 0.32 * k
            offset = (-0.16 if k % 2 else 0.39) + 0.19 * hash1(idx)
            tip = (side * u, 0.62, z + offset + k * 0.035)
            branch((side*(u+0.64), 0.87, z + 0.13*k),
                   (side*(u+0.28), 0.78, z + offset * 0.64), tip, 0.028)
            for j in range(4):
                a = j * 2.4 + k
                center = Vector(tip) + Vector((0.20*math.cos(a), 0.23*math.sin(a), 0.20*math.sin(a)))
                flower(center, 0.15 + 0.13 * hash1(idx+j), idx*4+j)

    # The air displaced by the launch carries petals outwards. A slower layer drifts down behind.
    for i in range(46):
        burst = i < 12
        side = (-1 if i % 2 else 1)
        phase = i * 2.4
        size = 0.055 + hash1(i+13) * 0.10
        ob = petal(None, size, i % 3)
        for f in range(0, NFRAMES+5, 3):
            t = f / FPS
            if burst:
                age = max(0, t - T['rise'] - hash1(i+25) * 0.14)
                k = ease_out(seg(age, 0, 1.1 + 0.5*hash1(i)), 2.4)
                x = side * (0.08 + (0.54 + hash1(i+32) * 1.32) * k)
                y = 0.14 + (hash1(i+74) - 0.37) * k
                z = 1.60 + k * (APEX.z - 1.92 + hash1(i+96) * 1.14) - 0.52 * max(age - 1.0, 0)**1.36
            else:
                x = side * (0.46 + hash1(i) * 2.74)
                y = 0.46 + hash1(i+21) * 1.9
                z = hash1(i+10) * 6.4 + 1.52 - (0.3 + hash1(i+43)*0.38) * t
            ob.location = (x + 0.115 * math.sin(phase + t*2.6), y, z)
            ob.rotation_euler = (phase + 3.1*t, 0.8 * math.sin(phase + t*3.3), t * side * 2.1 + phase)
            ob.keyframe_insert('location', frame=f); ob.keyframe_insert('rotation_euler', frame=f)
            if burst:       # out of sight until the launch throws them up
                ob.scale = (size * smooth(seg(t, T['rise'] - 0.05, T['rise'] + 0.12)),) * 3; ob.keyframe_insert('scale', frame=f)

def dust():
    """Small out-of-focus points of light at different depths behind the ticket."""
    mesh = bpy.data.meshes.new('Light')
    mesh.from_pydata([(math.cos(i*math.tau/16), 0, math.sin(i*math.tau/16)) for i in range(16)], [], [range(16)])
    m = mat_flat('Warm pinlight', (0,0,0), bump=0)
    b = principled(m.node_tree)
    setin(b, 'Emission Color', (1.0, 0.71, 0.54, 1.0))
    setin(b, 'Emission Strength', 1.85)
    mesh.materials.append(m)
    for i in range(86):
        ob = link(bpy.data.objects.new('Dust', mesh))
        ob.visible_shadow = ob.visible_diffuse = ob.visible_glossy = False
        radius = 0.008 + 0.018 * hash1(i*3) ** 3
        for f in range(0, NFRAMES + 13, 12):
            t = f / FPS
            ob.location = (hash1(i+32) * 7.6 - 4.3 + 0.14 * math.sin(i + t),
                           1.8 + 2.54 * hash1(i+33), 1.68 + 4.3 * hash1(i+34) + 0.31*t)
            ob.scale = (radius * (0.67 + 0.33 * math.sin(i*5.9 + t*3)) * smooth(seg(t, T['rise'], T['apex'])),) * 3
            ob.keyframe_insert('location', frame=f); ob.keyframe_insert('scale', frame=f)

def print_gloss(nt, bsdf, tex):
    """Only the raspberry ink is raised and varnished. Light grazes it as the ticket settles."""
    green = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex.outputs['Color'], green.inputs[0])
    nt.links.new(green.outputs[1], bsdf.inputs['Roughness'])
    ink = nt.nodes.new('ShaderNodeMapRange')
    ink.inputs['From Max'].default_value = 0.68
    ink.inputs['To Min'].default_value = 0.70
    ink.inputs['To Max'].default_value = 0.04
    nt.links.new(green.outputs[1], ink.inputs['Value'])
    nt.links.new(ink.outputs[0], bsdf.inputs['Coat Weight'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = 0.00038
    bump.inputs['Strength'].default_value = 0.40
    nt.links.new(ink.outputs[0], bump.inputs['Height'])
    nt.links.new(bsdf.inputs['Normal'].links[0].from_socket, bump.inputs['Normal'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

def area(name, size, size_y, energy, color, loc, target, spread=None):
    ld = bpy.data.lights.new(name, 'AREA'); ld.shape = 'RECTANGLE'; ld.size = size; ld.size_y = size_y
    ld.energy = energy; ld.color = color
    if spread is not None: ld.spread = spread
    ob = link(bpy.data.objects.new(name, ld)); ob.location = loc
    ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = look_quat(loc, target)
    return ob

# ----------------------------------------------------------------------------- treatments
LOOKS = {
    't1': dict(  # Sakura — lacquer stage, paper diorama and softbox key
        cyc=(0.45, 0.17, 0.23), world=(0.62, 0.58, 0.54), world_k=0.10,
        key=(1.0, 0.975, 0.97), key_e=339, rim=(1.0, 0.74, 0.59), rim_e=510, fill_e=76,
        box_coat=0.35, view='Khronos PBR Neutral', exposure=0.0,
    ),
    't2': dict(  # Washi Atelier — creamier room, low golden key, lacquer-like coat on the box
        cyc=(0.74, 0.69, 0.62), world=(0.80, 0.74, 0.66), world_k=0.45,
        key=(1.0, 0.86, 0.68), key_e=2900, rim=(1.0, 0.80, 0.62), rim_e=900, fill_e=520,
        box_coat=0.9, view='AgX', exposure=0.25,
    ),
    't3': dict(  # Anime Key Light — cool-to-warm contrast, harder key, saturated print
        cyc=(0.46, 0.44, 0.47), world=(0.42, 0.42, 0.50), world_k=0.30,
        key=(0.78, 0.86, 1.0), key_e=3400, rim=(1.0, 0.70, 0.78), rim_e=2600, fill_e=260,
        box_coat=0.15, view='Standard', exposure=0.0,
    ),
}
LOOK = LOOKS[TREAT]

# ----------------------------------------------------------------------------- choreography
# The chosen ticket lies on top of the pile, is thrown up by the same burst as the others and stops at its highest point.
# The simulation has its position until then, and its rotation until the burst.
def hero_rest(t):
    v = physics('tickets', t)[HERO]
    return Vector(v[:3].tolist()), Quaternion(v[3:7].tolist())
LIFT = 0.94 if VARIANT == 'mobile' else 0.30        # high enough that the header card leaves the frame before the peel
APEX = hero_rest(T['apex'])[0]
REST = Vector((0.04, -0.48, (4.25 if VARIANT == 'mobile' else 3.72) + LIFT))

Q_STAND = Euler((math.pi / 2, 0, 0)).to_quaternion()                 # card plane vertical, front → -Y
Q_PORTRAIT = Q_STAND @ Quaternion((0, 0, 1), math.pi / 2)            # long side vertical
# landscape, facing the rest camera: computed so the settle is frontal
def q_rest():
    cam = cam_pose(T['settle'] + 0.4)[0]
    d = (cam - REST).normalized()
    # local +Z (front) → toward camera; local +X → world +X projected
    z = d; x = Vector((1, 0, 0)); x = (x - z * x.dot(z)).normalized(); y = z.cross(x)
    return Matrix((x, y, z)).transposed().to_quaternion()

def ticket_pos(t):
    if t < T['apex']: return hero_rest(t)[0]
    # float, then arc to the rest point during the tumble
    k = seg(t, T['apex'], T['settle'] + 0.15)
    lift = 0.10 * math.sin(clamp(k * 1.25) * math.pi)
    p = vlerp(APEX, REST, smoother(k)) + Vector((0, 0, lift))
    if t > T['settle']:
        # living hold: very small breathing drift
        h = seg(t, T['settle'], T['end'])
        p += Vector((0.012 * math.sin(h * 3.0), 0, 0.018 * math.sin(h * 4.2)))
    return p

def ticket_quat(t, qr):
    if t < T['rise']: return hero_rest(t)[1]
    if t < T['tumble']:
        # swings upright as it leaves the box, then a faint flutter
        k = seg(t, T['rise'], T['tumble'])
        wob = 0.05 * math.sin(k * 9.0) * (1 - k)
        up = Q_PORTRAIT @ Quaternion((0, 1, 0), wob) @ Quaternion((1, 0, 0), 0.045 * math.sin(k * 2 * math.pi))
        start = hero_rest(T['rise'])[1]
        if start.dot(up) < 0: start.negate()
        return start.slerp(up, smooth(seg(t, T['rise'], T['rise'] + 0.34)))
    k = seg(t, T['tumble'], T['settle'])
    # main flip: 360° about an axis that precesses (multi-axis tumble), fast in the middle, soft settle
    spin = smoother(k) ** 0.85
    a1 = 2 * math.pi * (1 - spin)
    phi = lerp(math.radians(-20), math.radians(70), smooth(k))
    axis = Vector((math.cos(phi), math.sin(phi), 0.0))
    # roll from portrait (+90°) to landscape, starting with the clockwise roll the original opens with
    roll = keys(t, [(T['tumble'], math.pi / 2), (T['tumble'] + 0.3, math.pi / 2 - math.radians(32)),
                    (T['settle'] - 0.1, math.radians(-4)), (T['settle'] + 0.25, 0.0)])
    base = Q_PORTRAIT.slerp(qr @ Quaternion((0, 0, 1), math.pi / 2), smoother(k))   # orientation drift to rest frame
    q = base @ Quaternion((0, 0, 1), roll - math.pi / 2) @ Quaternion(axis, a1)
    # settle wobble (damped)
    if t > T['settle'] - 0.15:
        d = t - (T['settle'] - 0.15)
        q = q @ Quaternion((1, 0, 0), 0.05 * math.exp(-d * 5.5) * math.sin(d * 14))
    # the peel tugs the ticket after it; it swings back once the panel lets go
    pull = math.sin(math.pi * seg(t, T['peel'], T['detach'] + 0.25) ** 1.4)
    q = q @ Quaternion((0, 1, 0), 0.075 * pull) @ Quaternion((0, 0, 1), -0.016 * pull)
    return q

PEEL_ANGLE = math.radians(171)        # peels from the pull tab on the left toward the right, a touch diagonally
PEEL_U = [x * math.cos(PEEL_ANGLE) + y * math.sin(PEEL_ANGLE) for x, y in PANEL]
def peel_params(t):
    """The peel line travels from the pull tab to beyond the far edge; radius and lift angle grow as it goes."""
    k = seg(t, T['peel'], T['detach'])
    # The tab gives way first. Then the panel tears along the perforation: each pair of bridges resists, then lets go.
    prog = keys(t, [(T['peel'], 0.0), (T['peel'] + 0.36, 0.15), (T['detach'] - 0.16, 0.94), (T['detach'], 1.0)], fn=ease_io)
    if 0.15 < prog < 0.94: prog += 0.010 * math.sin((prog - 0.15) / 0.79 * math.tau * 6) * smooth(seg(prog, 0.15, 0.25)) * (1 - smooth(seg(prog, 0.84, 0.94)))
    peel = lerp(max(PEEL_U) + 0.002, min(PEEL_U) - 0.12, prog)
    radius = lerp(0.036, 0.10, smooth(k))
    theta = lerp(math.radians(62), math.radians(157), smooth(clamp(k * 1.3)))
    twist = 0.35 * math.sin(k * math.pi)
    return dict(Peel=peel, Radius=radius, ThetaMax=theta, Angle=PEEL_ANGLE, Twist=twist), prog

def cover_away(t):
    """After release, the panel lifts off and leaves frame (up and to the right, turning over)."""
    k = seg(t, T['detach'] - 0.14, T['detach'] + 0.43)
    kk = ease_in(k, 2.2)
    # local +Z faces the camera, so it leaves sideways (+X) and up, barely toward the lens
    loc = Vector((1.7 * kk, 0.45 * kk, 0.0006 + 0.12 * kk))
    rot = Quaternion((0, 1, 0), -0.9 * kk) @ Quaternion((1, 0, 0), -0.25 * kk)
    return loc, rot

def glow_level(t):
    _, prog = peel_params(t)
    leak = smooth(seg(t, T['peel'] + 0.05, T['detach'])) * (0.25 + 0.75 * prog)
    climax = ease_in(seg(t, T['push'], T['white']), 2.2)
    return leak, climax

# --- cameras: step in with each shake, rise with the chosen ticket, then orbit and push into the paper
def cam_keys():
    # Up to the burst the camera steps in on the box. From there it rises with the chosen ticket (see follow in cam_pose).
    if VARIANT == 'desktop':
        return dict(
            pos=[(0.0, (-3.35, -6.95, 4.30)), (0.95, (-2.75, -5.95, 4.25)), (BURST, (-2.25, -5.15, 4.1)),
                 (BURST + 0.7, (-1.6, -5.3, 4.15)), (D + 2.12, (-0.45, -4.5, 4.1 + LIFT)),
                 (D + 2.95, (0.78, -3.44, 3.94 + LIFT)), (D + 4.6, (0.33, -3.11, 3.76 + LIFT))],
            lens=[(0, 40), (BURST, 42), (BURST + 0.45, 39), (D + 2.4, 53), (D + 3.4, 58), (D + 4.6, 57)],
            aim=[(0, (0.05, 0, 1.38)), (0.95, (0.02, 0, 1.45)), (BURST, (0, 0, 1.76)), (BURST + 0.45, (0, 0, 3.1))],
        )
    return dict(
        pos=[(0.0, (-3.1, -6.9, 4.75)), (0.95, (-2.5, -5.8, 4.6)), (BURST, (-2.05, -5.0, 4.4)),
             (BURST + 0.7, (-1.45, -4.9, 4.6)), (D + 2.12, (-0.45, -3.8, 4.08 + LIFT)),
             (D + 2.95, (0.53, -2.94, 4.31 + LIFT)), (D + 4.6, (0.30, -2.74, 4.26 + LIFT))],
        lens=[(0, 40), (BURST, 38), (BURST + 0.45, 35), (D + 3.5, 37), (D + 4.6, 36)],
        aim=[(0, (0, 0, 1.55)), (0.95, (0, 0, 1.6)), (BURST, (0, 0, 1.85)), (BURST + 0.5, (0, 0, 3.0))],
    )

def cam_pose(t):
    ck = cam_keys()
    pos = hermite(t, ck['pos'])
    lens = keys(t, ck['lens'])
    target = ticket_pos(t)
    follow = smooth(seg(t, BURST, BURST + 0.56))
    aim = hermite(t, ck['aim']).lerp(target, follow)
    # Keep the subject slightly above centre to clear the player controls.
    aim.z -= (0.021 if VARIANT == 'desktop' else 0.082) * follow
    k = ease_io(seg(t, T['push'], T['white'] + 0.10))
    pos = target + (pos - target) * (0.14 ** k)
    return pos, aim.lerp(target, k), lens

# ----------------------------------------------------------------------------- build
def build():
    sc = reset()
    L = LOOK
    mats = {
        'front': mat_box_face('BoxFront', 'box_front', 'front', coat=L['box_coat'], height=BOX['front']),
        'back': mat_flat('BoxBack', (0.80, 0.33, 0.42), rough=0.5),
        'side_p': mat_box_face('BoxSideP', 'box_side', 'side', coat=L['box_coat'], height=BOX['back']),
        'side_n': mat_box_face('BoxSideN', 'box_side', 'side', flip=True, coat=L['box_coat'], height=BOX['back']),
        'rim': mat_box_face('BoxRim', 'box_rim', 'rim', coat=L['box_coat']),
        'board': mat_flat('BoxBoard', (0.62, 0.50, 0.48), rough=0.85, sheen=0.0),
        'header': mat_box_face('BoxHeader', 'box_header', 'header', coat=L['box_coat']),
        'header_back': mat_flat('HeaderBack', (0.80, 0.70, 0.66), rough=0.85),
    }
    tmats = {}
    tmats['front'], print_nodes, ink, print_texture = mat_image_uv('TicketFront', 'ticket_front', rough=0.34, coat=0.25, sheen=0.1)
    print_gloss(print_nodes, ink, print_texture)
    tmats['cover_inside'], _, _, _ = mat_image_uv('CoverInside', 'cover_inside', rough=0.75, sss=0.25)
    tmats['back'], _, _, _ = mat_image_uv('TicketBack', 'ticket_back', rough=0.4, coat=0.15, flip_u=True)
    tmats['edge'] = mat_flat('PaperEdge', (0.93, 0.90, 0.85), rough=0.8, bump=0.0)
    inner, nt, ib, itex = mat_image_uv('InnerFace', 'inner_face', rough=0.6, sheen=0.2)
    nt.links.new(itex.outputs['Color'], inp(ib, ['Emission Color', 'Emission']))
    tmats['inner'] = inner
    mats['edge'] = tmats['edge']
    cyc = mat_flat('Cyc', L['cyc'], rough=0.31, sheen=0.0, bump=0.0)

    box, header = build_box(mats); box.rotation_mode = 'QUATERNION'
    loose = build_tickets(tmats)
    rig, card, cover, glow, gn, ids = build_ticket(tmats)
    build_stage(cyc)
    blossoms()
    dust()

    # world
    w = bpy.data.worlds.new('World'); sc.world = w
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (*L['world'], 1); bg.inputs['Strength'].default_value = L['world_k']

    # lights
    key = area('Key', 3.6, 2.6, L['key_e'], L['key'], (3.8, -4.0, 6.7), (0.2, 0, 1.4), spread=math.radians(120))
    rim = area('Rim', 3.5, 0.7, L['rim_e'], L['rim'], (3.0, 2.4, 4.75), (0, 0, 1.9), spread=math.radians(90))
    fill = area('Fill', 6.0, 4.0, L['fill_e'], (0.78, 0.86, 1.0), (-4.8, -4.0, 3.6), (0, 0, 1.6))
    # Warm light under the pile: it flares with the burst.
    inside = area('In the box', 1.5, 1.1, 0, (1, 0.62, 0.40), (0, -0.03, BOX['floor'] + 0.01), (0, -0.03, 2.0))
    inside.visible_camera = inside.visible_glossy = False
    for t, energy in [(0, 2), (BURST - 0.16, 3), (BURST, 34), (BURST + 0.10, 30), (BURST + 0.55, 7), (BURST + 1.2, 2)]:
        inside.data.energy = energy; inside.data.keyframe_insert('energy', frame=1+t*FPS)
    bounce = area('Front bounce', 4.5, 3.0, 0, (1.0, 0.90, 0.86), (-2.2, -5.4, 4.6), (0, 0, 1.6))
    for t, energy in [(0, 120), (BURST + 0.2, 120), (BURST + 0.95, 0)]:
        bounce.data.energy = energy; bounce.data.keyframe_insert('energy', frame=1+t*FPS)
    top = area('Top', 3.0, 3.0, 90, (1.0, 0.96, 0.92), (0.3, 0.6, 7.0), (0.0, 0.0, 2.0))

    # camera
    cd = bpy.data.cameras.new('Cam'); cd.sensor_width = 36.0; cd.sensor_fit = 'AUTO'
    cd.clip_start = 0.02; cd.clip_end = 200
    cam = link(bpy.data.objects.new('Cam', cd)); cam.rotation_mode = 'QUATERNION'; sc.camera = cam
    focus = empty('Focus'); cd.dof.use_dof = True; cd.dof.focus_object = focus
    cd.dof.aperture_blades = 7; cd.dof.aperture_rotation = math.radians(12)

    qr = q_rest()
    prevq = {}
    def keyq(ob, q, f):
        p = prevq.get(ob.name)
        if p is not None and p.dot(q) < 0: q = Quaternion((-q.w, -q.x, -q.y, -q.z))
        prevq[ob.name] = q
        ob.rotation_quaternion = q; ob.keyframe_insert('rotation_quaternion', frame=f)

    for f in range(0, NFRAMES + 2):          # one extra key each side for motion blur
        t = (f - 1) / FPS
        tc = clamp(t, 0, DUR)
        # ticket
        rig.location = ticket_pos(tc); rig.keyframe_insert('location', frame=f)
        keyq(rig, ticket_quat(tc, qr), f)
        pp, prog = peel_params(tc)
        for k, v in pp.items():
            sock = getattr(gn.properties.inputs, ids[k])
            sock.value = v
            sock.keyframe_insert('value', frame=f)
        cl, cr = cover_away(tc)
        cover.location = cl; cover.keyframe_insert('location', frame=f)
        keyq(cover, cr, f)
        leak, climax = glow_level(tc)
        glow.data.energy = 15.0 * leak + 210.0 * climax
        glow.data.keyframe_insert('energy', frame=f)
        ib.inputs['Emission Strength'].default_value = 0.46 * leak + 2.2 * climax
        ib.inputs['Emission Strength'].keyframe_insert('default_value', frame=f)
        # room warms as the light grows (key dims a touch, world brightens toward cream)
        bg.inputs['Strength'].default_value = L['world_k'] * (1 + 0.5 * leak + 1.5 * climax)
        bg.inputs['Strength'].keyframe_insert('default_value', frame=f)
        # the boxful of tickets, the box and its header card: all from the simulation
        state = physics('tickets', tc)
        for i, ob in loose.items():
            v = state[i].tolist()
            ob.location = v[:3]; ob.keyframe_insert('location', frame=f)
            keyq(ob, Quaternion(v[3:7]), f)
            kb = ob.data.shape_keys.key_blocks
            kb['Bend'].value = 0.07 * (hash1(i) - 0.5) + v[7]; kb['Bend'].keyframe_insert('value', frame=f)
            kb['Twist'].value = v[8]; kb['Twist'].keyframe_insert('value', frame=f)
        v = physics('box', tc).tolist()
        box.location = v[:3]; box.keyframe_insert('location', frame=f)
        keyq(box, Quaternion(v[3:]), f)
        header.rotation_euler.x = math.radians(-5) + float(physics('header', tc)); header.keyframe_insert('rotation_euler', frame=f)
        # camera
        pos, aim, lens = cam_pose(tc)
        cam.location = pos; cam.keyframe_insert('location', frame=f)
        keyq(cam, look_quat(pos, aim, roll=math.radians(noise1(tc * 0.5, 4) * 0.4)), f)
        cd.lens = lens; cd.keyframe_insert('lens', frame=f)
        rack = smoother(seg(tc, BURST - 0.05, BURST + 0.30))
        fpos = Vector((0, -0.45, 1.35)).lerp(ticket_pos(tc), rack)          # from the opening to the chosen ticket
        focus.location = fpos; focus.keyframe_insert('location', frame=f)
        fst = keys(tc, [(0.0, 0.90), (BURST, 0.95), (BURST + 0.45, 0.85), (D + 1.9, 0.56), (D + 2.96, 1.0), (D + 4.6, 1.4), (D + 5.1, 4.0)])
        cd.dof.aperture_fstop = fst; cd.dof.keyframe_insert('aperture_fstop', frame=f)
    return sc, dict(rig=rig, cam=cam, glow=glow)

def configure(sc):
    a = ARGS
    if VARIANT == 'desktop': sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
    else: sc.render.resolution_x, sc.render.resolution_y = 1080, 1920
    sc.render.resolution_percentage = int(a['scale'])
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_depth = '16'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = 0.44
    try: sc.view_settings.view_transform = LOOK['view']
    except Exception: sc.view_settings.view_transform = 'AgX'
    sc.view_settings.exposure = LOOK['exposure']
    if a['engine'] == 'eevee':
        sc.render.engine = 'BLENDER_EEVEE'
        e = sc.eevee
        for attr, v in [('taa_render_samples', 32), ('use_raytracing', True), ('use_shadows', True),
                        ('shadow_ray_count', 2), ('shadow_step_count', 8), ('use_gtao', True)]:
            try: setattr(e, attr, v)
            except Exception: pass
        try: sc.render.motion_blur_steps = 2
        except Exception: pass
    else:
        sc.render.engine = 'CYCLES'
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'; prefs.get_devices()
        for d in prefs.devices: d.use = d.type == 'METAL'
        c = sc.cycles; c.device = 'GPU'
        c.samples = int(a['samples']); c.use_adaptive_sampling = True; c.adaptive_threshold = 0.015
        c.use_denoising = True
        try: c.denoiser = 'OPENIMAGEDENOISE'
        except Exception: pass
        try: c.denoising_use_gpu = True
        except Exception: pass
        c.max_bounces = 5; c.diffuse_bounces = 2; c.glossy_bounces = 3; c.transmission_bounces = 4
        c.seed = 7; c.use_animated_seed = False
        sc.render.use_persistent_data = True
        c.blur_glossy = 0.5
        sc.render.film_transparent = False

def frames_list(spec):
    if not spec: return list(range(1, NFRAMES + 1))
    out = []
    for part in spec.split(','):
        if '-' in part:
            a, b = part.split('-'); out += list(range(int(a), int(b) + 1))
        else: out.append(int(part))
    return out

def main():
    sc, objs = build()
    configure(sc)
    if ARGS['save']:
        os.makedirs(os.path.dirname(os.path.abspath(ARGS['save'])), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(ARGS['save']))
    from bpy_extras.object_utils import world_to_camera_view
    if ARGS['meta']:
        meta = []
        for f in range(1, NFRAMES + 1):
            sc.frame_set(f)
            t = (f - 1) / FPS
            def project(point):
                p = world_to_camera_view(sc, objs['cam'], point)
                return (p.x, 1 - p.y)
            # Follow the fold from the lifted corner, then let the light spread across the inner face.
            pp, progress = peel_params(t)
            y = lerp(0.0, -0.06, smooth(seg(progress, 0, 0.65)))
            x = (pp['Peel'] + pp['Radius'] * 1.1 - y * math.sin(pp['Angle'])) / math.cos(pp['Angle'])
            x = clamp(x, PANEL_BOX[0], PANEL_BOX[1])
            fold = objs['rig'].matrix_world @ Vector((x, y, 0))
            center = project(objs['rig'].matrix_world.translation)
            meta.append(dict(f=f, center=center, fold=project(fold), slit=project(ticket_pos(T['rise']))))
        with open(ARGS['meta'], 'w') as fh:
            json.dump(dict(fps=FPS, timeline=T, frames=meta), fh)
    if ARGS['out']:
        os.makedirs(ARGS['out'], exist_ok=True)
        for f in frames_list(ARGS['frames']):
            sc.frame_set(f)
            # A crisper shutter while many tickets are in the air, the usual 160 degrees after the launch.
            sc.render.motion_blur_shutter = lerp(0.28, 0.44, smooth(seg((f - 1) / FPS, T['rise'], T['apex'])))
            sc.render.filepath = os.path.join(os.path.abspath(ARGS['out']), f'{f:04d}.png')
            bpy.ops.render.render(write_still=True)
            print(f'RENDERED {f}', flush=True)

main()
