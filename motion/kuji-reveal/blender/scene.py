"""
Kuji Reveal — Blender scene, built entirely from code.

    blender -b --factory-startup -P blender/scene.py -- --variant desktop --frames 1-360 --out out/frames/desktop

Arguments (after --):
  --variant   desktop | mobile          camera rig + resolution
  --treatment t1 | t2 | t3              look (materials / light / grade); t1 = Studio Commercial
  --engine    cycles | eevee            cycles for finals, eevee for fast motion studies
  --samples   N                         cycles samples (default 128)
  --scale     P                         resolution percentage (default 100)
  --frames    "1-360" | "30,90,200"     frames to render (1-based, 60 fps, t = (f-1)/60)
  --out       DIR                       output folder for PNG frames
  --save      FILE.blend                also save the built scene (for inspection in the Blender UI)
  --meta      FILE.json                 write per-frame screen position of the glow (used by post.py)

Everything is deterministic: geometry, textures (pre-rendered PNGs in blender/tex) and every
animation curve come from the functions below; nothing depends on the clock or on random state.
"""
import bpy, bmesh, math, sys, os, json
from mathutils import Vector, Quaternion, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, 'tex')
FPS, DUR = 60, 6.0
NFRAMES = int(FPS * DUR)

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
# Mirrors the original's beats: establish → extract (crane) → tumble → settle → peel + glow → push → hold.
T = dict(
    tease=0.55,      # something stirs inside the box
    rise=0.95,       # ticket breaks through the membrane
    apex=1.85,       # top of the toss
    tumble=2.00,     # multi-axis flip begins
    settle=3.45,     # lands landscape, facing camera
    peel=3.72,       # tab lifts
    detach=4.90,     # cover fully released
    push=4.78,       # camera push into the glow
    white=5.45,      # frame == result background from here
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
BOX = dict(w=2.0, d=1.6, h=1.7, hole=0.38, bevel=0.03)
TK = dict(w=0.9, h=0.6, card=0.007, cover=0.0032, r=0.03, tab=0.13)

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
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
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
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = principled(nt)
    setin(b, 'Base Color', (*color, 1.0)); setin(b, 'Roughness', rough); setin(b, 'Metallic', metallic)
    setin(b, ['Coat Weight', 'Coat'], coat); setin(b, 'Coat Roughness', 0.2)
    setin(b, ['Sheen Weight', 'Sheen'], sheen)
    if bump: paper_bump(nt, b, strength=bump)
    return m

def mat_box_face(name, image, axis, flip=False, coat=0.35):
    """Cardboard print mapped from object coordinates onto one box face (bevels pick up the same print)."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = principled(nt)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
    W, D, H = BOX['w'], BOX['d'], BOX['h']
    def lin(src, scale, off):
        n1 = nt.nodes.new('ShaderNodeMath'); n1.operation = 'MULTIPLY_ADD'
        nt.links.new(src, n1.inputs[0]); n1.inputs[1].default_value = scale; n1.inputs[2].default_value = off
        return n1.outputs[0]
    X, Y, Z = sep.outputs[0], sep.outputs[1], sep.outputs[2]
    if axis == 'front':  u, v = lin(X, (-1 if flip else 1) / W, 0.5), lin(Z, 1 / H, 0.0)
    elif axis == 'side': u, v = lin(Y, (-1 if flip else 1) / D, 0.5), lin(Z, 1 / H, 0.0)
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

def build_box(mats):
    W, D, H, R = BOX['w'], BOX['d'], BOX['h'], BOX['hole']
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * W, v.co.y * D, v.co.z * H + H / 2))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=BOX['bevel'], segments=4, affect='EDGES', profile=0.6)
    me = bpy.data.meshes.new('Box'); bm.to_mesh(me); bm.free()
    box = link(bpy.data.objects.new('Box', me))
    # hand hole
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=R, depth=1.0, location=(0, 0, H - 0.4))
    cut = bpy.context.active_object
    mod = box.modifiers.new('Hole', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.object = cut; mod.solver = 'EXACT'
    with bpy.context.temp_override(object=box, active_object=box, selected_objects=[box]):
        bpy.ops.object.modifier_apply(modifier='Hole')
    bpy.data.objects.remove(cut, do_unlink=True)
    order = ['front', 'back', 'side_p', 'side_n', 'top', 'bottom', 'inner']
    box.data.materials.clear()          # the boolean leaves an empty slot behind
    for k in order: box.data.materials.append(mats[k])
    for p in box.data.polygons:
        n = p.normal; c = p.center
        if math.hypot(c.x, c.y) < R + 0.01 and c.z < H - 0.003: idx = 6
        else:
            ax = max(range(3), key=lambda i: abs(n[i]))
            idx = {(0, 1): 2, (0, -1): 3, (1, -1): 0, (1, 1): 1, (2, 1): 4, (2, -1): 5}[(ax, 1 if n[ax] > 0 else -1)]
        p.material_index = idx
        p.use_smooth = True
    try:
        box.data.set_sharp_from_angle(angle=math.radians(40))
    except Exception:
        pass
    # membrane: 8 paper flaps hinged on the rim
    flaps = []
    n = 8; half = math.pi / n
    for i in range(n):
        phi = (i + 0.5) * 2 * math.pi / n
        L = R * math.cos(half) - 0.006; c = R * math.sin(half)
        piv = empty(f'FlapPivot{i}', box)
        piv.location = (math.cos(phi) * R * math.cos(half), math.sin(phi) * R * math.cos(half), H + 0.0015)
        piv.rotation_quaternion = Euler((0, 0, phi - math.pi / 2)).to_quaternion()   # local +Y = radial outward
        me = bpy.data.meshes.new(f'Flap{i}')
        me.from_pydata([(-c, 0, 0), (c, 0, 0), (0, -L, 0)], [], [(0, 1, 2)]); me.update()
        uv = me.uv_layers.new(name='UVMap')
        for li, (u, v) in zip(range(3), [(0.0, 0.0), (1.0, 0.0), (0.5, 1.0)]): uv.data[li].uv = (u, v)
        fl = link(bpy.data.objects.new(f'Flap{i}', me), piv)
        fl.rotation_mode = 'XYZ'
        sol = fl.modifiers.new('Sol', 'SOLIDIFY'); sol.thickness = 0.004; sol.offset = 0
        sub = fl.modifiers.new('Sub', 'SUBSURF'); sub.levels = 2; sub.render_levels = 2; sub.subdivision_type = 'SIMPLE'
        fl.data.materials.append(mats['membrane'])
        flaps.append(fl)
    return box, flaps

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

def build_ticket(mats):
    rig = empty('TicketRig')
    w, h = TK['w'], TK['h']
    # inner card: top face = inner (glowing) surface, shell = printed back, rim = board edge
    card = link(bpy.data.objects.new('Card', rounded_grid('Card', w, h, TK['r'], 36, 24)), rig)
    sol = card.modifiers.new('Sol', 'SOLIDIFY'); sol.thickness = TK['card']; sol.offset = -1
    sol.material_offset = 1; sol.material_offset_rim = 2; sol.use_rim = True
    for k in ('inner', 'back', 'edge'): card.data.materials.append(mats[k])
    # cover: bottom = glue side, shell (top) = printed front
    cover = link(bpy.data.objects.new('Cover', rounded_grid('Cover', w, h, TK['r'], 180, 120)), rig)
    cover.location = (0, 0, 0.0006)
    cover.rotation_mode = 'QUATERNION'
    ng = curl_nodegroup()
    gn = cover.modifiers.new('Curl', 'NODES'); gn.node_group = ng
    sol2 = cover.modifiers.new('Sol', 'SOLIDIFY'); sol2.thickness = TK['cover']; sol2.offset = 1
    sol2.material_offset = 1; sol2.material_offset_rim = 2; sol2.use_rim = True
    # solidify with offset +1 keeps the original (upward) faces on top: they carry the print
    for k in ('front', 'cover_inside', 'edge'): cover.data.materials.append(mats[k])
    # light escaping from the inner card (area lights emit along local -Z, so flip to face +Z)
    ld = bpy.data.lights.new('Glow', 'AREA'); ld.shape = 'RECTANGLE'; ld.size = w * 0.92; ld.size_y = h * 0.9
    ld.color = (1.0, 0.86, 0.66); ld.energy = 0.0
    try: ld.cycles.cast_shadow = True
    except Exception: pass
    glow = link(bpy.data.objects.new('Glow', ld), rig)
    glow.location = (0, 0, 0.0004); glow.rotation_euler = (math.pi, 0, 0)
    glow.visible_camera = False; glow.visible_glossy = False
    ids = {k: socket_id(ng, k) for k in ('Peel', 'Radius', 'ThetaMax', 'Angle', 'Twist')}
    return rig, card, cover, glow, gn, ids

def build_cyc(mat):
    """Seamless studio sweep: floor → quarter-round → wall."""
    prof = []
    for i in range(0, 13): prof.append((-14 + i * (17 / 12), 0.0))
    Rr = 5.0; y0 = 3.0
    for i in range(1, 25):
        a = (i / 24) * math.pi / 2
        prof.append((y0 + math.sin(a) * Rr, Rr - math.cos(a) * Rr))
    for i in range(1, 8): prof.append((y0 + Rr, Rr + i * 1.5))
    xs = [-20 + i * 2.5 for i in range(17)]
    verts = [(x, y, z) for (y, z) in prof for x in xs]
    nx = len(xs)
    faces = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(len(prof) - 1) for i in range(nx - 1)]
    me = bpy.data.meshes.new('Cyc'); me.from_pydata(verts, [], faces); me.update()
    for p in me.polygons: p.use_smooth = True
    ob = link(bpy.data.objects.new('Cyc', me)); ob.data.materials.append(mat)
    return ob

def area(name, size, size_y, energy, color, loc, target, spread=None):
    ld = bpy.data.lights.new(name, 'AREA'); ld.shape = 'RECTANGLE'; ld.size = size; ld.size_y = size_y
    ld.energy = energy; ld.color = color
    if spread is not None: ld.spread = spread
    ob = link(bpy.data.objects.new(name, ld)); ob.location = loc
    ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = look_quat(loc, target)
    return ob

# ----------------------------------------------------------------------------- treatments
LOOKS = {
    't1': dict(  # Studio Commercial — warm greige studio, softbox key, printed board box
        cyc=(0.36, 0.32, 0.285), world=(0.62, 0.58, 0.54), world_k=0.10,
        key=(1.0, 0.95, 0.89), key_e=650, rim=(1.0, 0.85, 0.70), rim_e=750, fill_e=110,
        box_coat=0.35, view='Khronos PBR Neutral', exposure=0.0,
    ),
    't2': dict(  # Washi Atelier — creamier room, low golden key, lacquer-like coat on the box
        cyc=(0.74, 0.69, 0.62), world=(0.80, 0.74, 0.66), world_k=0.45,
        key=(1.0, 0.86, 0.68), key_e=2900, rim=(1.0, 0.80, 0.62), rim_e=900, fill_e=520,
        box_coat=0.9, view='AgX', exposure=0.25,
    ),
    't3': dict(  # Anime Key Light — cool-to-warm contrast, harder key, saturated print
        cyc=(0.46, 0.44, 0.47), world=(0.42, 0.42, 0.50), world_k=0.30,
        key=(1.0, 0.97, 0.94), key_e=3400, rim=(1.0, 0.70, 0.78), rim_e=2600, fill_e=260,
        box_coat=0.15, view='Standard', exposure=0.0,
    ),
}
LOOK = LOOKS[TREAT]

# ----------------------------------------------------------------------------- choreography
TICKET_BASE_Z = BOX['h'] - TK['w'] / 2 - 0.04          # portrait: long side vertical, hidden in the box
APEX = Vector((0.0, -0.02, 2.95))
REST = {'desktop': Vector((0.10, -0.55, 2.62)), 'mobile': Vector((0.0, -0.55, 2.66))}[VARIANT]

Q_STAND = Euler((math.pi / 2, 0, 0)).to_quaternion()                 # card plane vertical, front → -Y
Q_PORTRAIT = Q_STAND @ Quaternion((0, 0, 1), math.pi / 2)            # long side vertical
# landscape, facing the rest camera (slightly from below / left): computed so the settle is frontal
def q_rest():
    cam = cam_pose(T['settle'] + 0.4, ticket_only=True)[0]
    d = (cam - REST).normalized()
    # local +Z (front) → toward camera; local +X → world +X projected
    z = d; x = Vector((1, 0, 0)); x = (x - z * x.dot(z)).normalized(); y = z.cross(x)
    return Matrix((x, y, z)).transposed().to_quaternion()

def ticket_pos(t):
    if t < T['rise']:
        # tease: nudges up against the membrane twice
        k = seg(t, T['tease'], T['rise'])
        bump = 0.035 * math.sin(k * math.pi * 2) ** 2 * k
        return Vector((0, 0, TICKET_BASE_Z + bump))
    if t < T['apex']:
        k = seg(t, T['rise'], T['apex'])
        # burst then constant deceleration (ballistic), short smoothing at the very start
        prog = 1 - (1 - k) ** 2.35
        if k < 0.05: prog *= smooth(k / 0.05)
        p = vlerp(Vector((0, 0, TICKET_BASE_Z)), APEX, prog)
        return p
    # float, then arc to the rest point during the tumble
    k = seg(t, T['apex'], T['settle'] + 0.15)
    lift = 0.10 * math.sin(clamp(k * 1.25) * math.pi)
    p = vlerp(APEX, REST, smoother(k)) + Vector((0, 0, lift))
    if t > T['settle']:
        # living hold: very small breathing drift
        h = seg(t, T['settle'], T['end'])
        p += Vector((0.012 * math.sin(h * 3.0), 0, 0.008 * math.sin(h * 4.2 + 1.0)))
    return p

def ticket_quat(t, qr):
    if t < T['tumble']:
        # rising: faint flutter
        k = seg(t, T['rise'], T['tumble'])
        wob = 0.05 * math.sin(k * 9.0) * (1 - k) * (t > T['rise'])
        return Q_PORTRAIT @ Quaternion((0, 1, 0), wob) @ Quaternion((1, 0, 0), 0.02 * math.sin(k * 6))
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
    return q

def peel_params(t):
    """Peel line travels from the tab edge to beyond the far edge; radius and lift angle grow as it goes."""
    a = math.radians(9)
    umax = TK['w'] / 2 * math.cos(a) + TK['h'] / 2 * math.sin(a)
    umin = -umax
    k = seg(t, T['peel'], T['detach'])
    # tab picks up slowly (paper resisting), then the cover releases faster, easing at the end
    prog = keys(t, [(T['peel'], 0.0), (T['peel'] + 0.28, 0.12), (T['detach'] - 0.25, 0.86), (T['detach'], 1.0)], fn=ease_io)
    peel = lerp(umax + 0.002, umin - 0.12, prog)
    radius = lerp(0.035, 0.11, smooth(k))
    theta = lerp(math.radians(70), math.radians(150), smooth(clamp(k * 1.3)))
    twist = 0.35 * math.sin(k * math.pi)
    return dict(Peel=peel, Radius=radius, ThetaMax=theta, Angle=a, Twist=twist), prog

def cover_away(t):
    """After release, the cover lifts off and leaves frame (up and to the left, turning over)."""
    k = seg(t, T['detach'] - 0.08, T['detach'] + 0.55)
    kk = ease_in(k, 2.2)
    # local +Z faces the camera, so it leaves sideways (−X) and up, barely toward the lens
    loc = Vector((-1.7 * kk, 0.45 * kk, 0.0006 + 0.12 * kk))
    rot = Quaternion((0, 1, 0), 0.9 * kk) @ Quaternion((1, 0, 0), -0.25 * kk)
    return loc, rot

def glow_level(t):
    _, prog = peel_params(t)
    leak = smooth(seg(t, T['peel'] + 0.05, T['detach'])) * (0.25 + 0.75 * prog)
    climax = ease_in(seg(t, T['push'], T['white']), 2.2)
    return leak, climax

# --- cameras: positions keyed in world space, look-at follows the ticket with a little lag
def cam_keys():
    if VARIANT == 'desktop':
        return dict(
            pos=[(0.0, (-3.3, -6.4, 2.55)), (0.9, (-2.9, -5.9, 2.5)), (1.45, (-2.1, -5.1, 2.95)),
                 (2.0, (-1.45, -4.3, 3.25)), (2.7, (0.15, -3.75, 3.05)), (3.45, (0.9, -3.15, 2.85)),
                 (4.85, (0.62, -2.72, 2.78))],
            lens=[(0.0, 48.0), (2.0, 55.0), (3.45, 66.0), (4.85, 70.0)],
            aim0=Vector((0.0, 0.0, 1.0)),
        )
    return dict(
        pos=[(0.0, (-2.3, -6.4, 1.45)), (0.9, (-2.05, -6.0, 1.5)), (1.45, (-1.65, -5.2, 2.15)),
             (2.0, (-1.15, -4.4, 2.75)), (2.7, (0.25, -3.6, 2.85)), (3.45, (0.6, -2.95, 2.75)),
             (4.85, (0.42, -2.55, 2.72))],
        # Card stays within ~72% of the width so 19.5:9 phones (object-cover crops ~9% per side) keep the tab.
        lens=[(0.0, 34.0), (2.0, 35.0), (3.45, 34.5), (4.85, 36.0)],
        aim0=Vector((0.0, 0.0, 1.55)),
    )

def ticket_center_world(t, qr):
    return ticket_pos(t)

def cam_pose(t, ticket_only=False):
    ck = cam_keys()
    tt = min(t, T['push'])
    pos = hermite(tt, ck['pos'])
    lens = keys(t, ck['lens'])
    # aim: box → ticket during the extraction (lagged), then ticket centre
    lag = 0.12
    tp = ticket_pos(max(t - lag, 0))
    follow = smoother(seg(t, T['rise'] + 0.15, T['apex'] + 0.1))
    aim = ck['aim0'].lerp(tp, follow) if not ticket_only else ticket_pos(t)
    if ticket_only: return pos, aim, lens
    # handheld-free, but alive: very small drift
    pos = pos + Vector((noise1(t * 0.7, 1) * 0.012, 0, noise1(t * 0.6, 2) * 0.010))
    if t > T['push']:
        # push into the glowing card along the view axis; log-even so it keeps accelerating visually
        k = ease_io(seg(t, T['push'], T['white'] + 0.05))
        target = REST
        d0 = (target - hermite(T['push'], ck['pos'])).length
        d = d0 * (0.32 / d0) ** k          # ends with the glowing card filling the frame
        dirv = (hermite(T['push'], ck['pos']) - target).normalized()
        pos = target + dirv * d
        aim = target
    return pos, aim, lens

# ----------------------------------------------------------------------------- build
def build():
    sc = reset()
    L = LOOK
    mats = {
        'front': mat_box_face('BoxFront', 'box_front', 'front', coat=L['box_coat']),
        'back': mat_box_face('BoxBack', 'box_front', 'front', flip=True, coat=L['box_coat']),
        'side_p': mat_box_face('BoxSideP', 'box_side', 'side', coat=L['box_coat']),
        'side_n': mat_box_face('BoxSideN', 'box_side', 'side', flip=True, coat=L['box_coat']),
        'top': mat_box_face('BoxTop', 'box_top', 'top', coat=L['box_coat']),
        'bottom': mat_flat('BoxBottom', (0.55, 0.42, 0.30), rough=0.8),
        'inner': mat_flat('BoxInner', (0.10, 0.06, 0.06), rough=0.9, sheen=0.0),
    }
    mem, _, mb, _ = mat_image_uv('Membrane', 'membrane', rough=0.6, sss=0.3, bump=0.03)
    mats['membrane'] = mem
    tmats = {}
    tmats['front'], _, _, _ = mat_image_uv('TicketFront', 'ticket_front', rough=0.34, coat=0.25, sheen=0.1)
    tmats['cover_inside'], _, _, _ = mat_image_uv('CoverInside', 'cover_inside', rough=0.75, sss=0.25)
    tmats['back'], _, _, _ = mat_image_uv('TicketBack', 'ticket_back', rough=0.4, coat=0.15, flip_u=True)
    tmats['edge'] = mat_flat('PaperEdge', (0.93, 0.90, 0.85), rough=0.8, bump=0.0)
    inner, nt, ib, itex = mat_image_uv('InnerFace', 'inner_face', rough=0.6, sheen=0.2)
    nt.links.new(itex.outputs['Color'], inp(ib, ['Emission Color', 'Emission']))
    tmats['inner'] = inner
    cyc = mat_flat('Cyc', L['cyc'], rough=0.85, sheen=0.0, bump=0.0)

    box, flaps = build_box(mats)
    rig, card, cover, glow, gn, ids = build_ticket(tmats)
    build_cyc(cyc)

    # world
    w = bpy.data.worlds.new('World'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (*L['world'], 1); bg.inputs['Strength'].default_value = L['world_k']

    # lights
    key = area('Key', 4.5, 2.6, L['key_e'], L['key'], (-4.2, -3.6, 6.2), (0.2, 0, 1.4), spread=math.radians(120))
    rim = area('Rim', 3.5, 0.7, L['rim_e'], L['rim'], (4.0, 3.8, 3.6), (0, 0, 1.9), spread=math.radians(90))
    fill = area('Fill', 6.0, 4.0, L['fill_e'], (1.0, 0.97, 0.94), (3.6, -7.0, 2.4), (0, 0, 1.6))
    # warm pool of light on the sweep behind the subject: separates box and ticket from the background
    sd = bpy.data.lights.new('Pool', 'SPOT'); sd.energy = 1400; sd.color = (1.0, 0.88, 0.74)
    sd.spot_size = math.radians(55); sd.spot_blend = 1.0; sd.shadow_soft_size = 1.2
    pool = link(bpy.data.objects.new('Pool', sd)); pool.location = (0.6, -1.2, 6.0)
    pool.rotation_mode = 'QUATERNION'; pool.rotation_quaternion = look_quat(pool.location, (0.4, 5.5, 2.4))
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

    meta = []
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
        glow.data.energy = 3.0 + 90.0 * leak + 600.0 * climax
        glow.data.keyframe_insert('energy', frame=f)
        ib.inputs['Emission Strength'].default_value = 0.7 * leak + 2.2 * climax
        ib.inputs['Emission Strength'].keyframe_insert('default_value', frame=f)
        # room warms as the light grows (key dims a touch, world brightens toward cream)
        bg.inputs['Strength'].default_value = L['world_k'] * (1 + 0.5 * leak + 1.5 * climax)
        bg.inputs['Strength'].keyframe_insert('default_value', frame=f)
        # membrane flaps: tremble during the tease, burst open at the rise, spring back with a little overshoot
        for i, fl in enumerate(flaps):
            j = hash1(i * 3.1)
            tease = 0.07 * smooth(seg(tc, T['tease'], T['rise'])) * (0.5 + 0.5 * math.sin(tc * 38 + i * 1.7))
            push = smoother(seg(tc, T['rise'] - 0.02, T['rise'] + 0.16)) * (0.95 + 0.18 * j)
            back_k = seg(tc, T['rise'] + 0.28, T['rise'] + 1.2)
            spring = math.exp(-back_k * 4.0) * math.cos(back_k * 9.0) if back_k > 0 else 1.0
            rest_open = 0.12 + 0.08 * j
            ang = tease + (push * spring + (1 - spring) * rest_open if tc > T['rise'] + 0.28 else push)
            fl.rotation_euler = (-ang, 0, 0); fl.keyframe_insert('rotation_euler', frame=f)
        # box: tiny settle during the tease and a reaction when the ticket bursts out
        jolt = 0.006 * math.sin(seg(tc, T['rise'], T['rise'] + 0.35) * math.pi * 3) * (1 - seg(tc, T['rise'], T['rise'] + 0.35))
        box.location = (0, 0, -0.004 * smooth(seg(tc, T['tease'], T['rise'])) * (1 - seg(tc, T['rise'], T['rise'] + 0.2)) + jolt)
        box.keyframe_insert('location', frame=f)
        # camera
        pos, aim, lens = cam_pose(tc)
        cam.location = pos; cam.keyframe_insert('location', frame=f)
        keyq(cam, look_quat(pos, aim, roll=math.radians(noise1(tc * 0.5, 4) * 0.4)), f)
        cd.lens = lens; cd.keyframe_insert('lens', frame=f)
        rack = smoother(seg(tc, T['rise'] + 0.1, T['apex']))
        fpos = Vector((0, -0.6, 1.4)).lerp(ticket_pos(tc), rack)
        focus.location = fpos; focus.keyframe_insert('location', frame=f)
        fst = keys(tc, [(0.0, 2.8), (2.0, 2.2), (3.45, 3.2), (4.85, 3.6), (5.4, 6.0)])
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
    sc.render.motion_blur_shutter = 0.5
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
        c.max_bounces = 8; c.diffuse_bounces = 4; c.glossy_bounces = 4; c.transmission_bounces = 4
        c.seed = 7; c.use_animated_seed = True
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
            p = world_to_camera_view(sc, objs['cam'], objs['glow'].matrix_world.translation)
            meta.append({'f': f, 'x': p.x, 'y': 1 - p.y, 'z': p.z})
        with open(ARGS['meta'], 'w') as fh: json.dump(meta, fh)
    if ARGS['out']:
        os.makedirs(ARGS['out'], exist_ok=True)
        for f in frames_list(ARGS['frames']):
            sc.frame_set(f)
            sc.render.filepath = os.path.join(os.path.abspath(ARGS['out']), f'{f:04d}.png')
            bpy.ops.render.render(write_still=True)
            print(f'RENDERED {f}', flush=True)

main()
