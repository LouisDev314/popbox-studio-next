"""
Kuji Reveal: the physics of the opening. Simulates the box of tickets and writes blender/physics.npz for scene.py.

    blender -b --factory-startup --python-exit-code 1 -P blender/physics.py              # everything (about 2 min)
    blender -b --factory-startup --python-exit-code 1 -P blender/physics.py -- --burst   # keep the shakes, redo the burst

1. Shake: Blender's rigid-body solver (Bullet) drops real ticket-sized cards into the box, jumbles them under a lid and
   lets them settle. That is the first frame. Then the box rocks twice. Every ticket moves only because the walls and the other tickets push it.
2. Rest:  the few tickets that stay behind are kicked by the burst and settle again (also Bullet).
3. Burst: the others are thrown out by a short blast. Each is a thin rigid plate with gravity, air drag that depends on
   its angle to the airflow (so it stalls, glides and tumbles like paper) and impulses where its corners hit the table.
   Several blasts are tried per ticket; the one that clears the box, the branches and the other tickets is kept.
   The chosen ticket goes up in the same blast and stops at its highest point, where scene.py takes over. The others
   keep out of its way and out of the line between it and the camera.

Units: 1 = 10 cm. Gravity is lower than life-size so the action reads as mild slow motion. Same input, same output.
"""
import bpy, math, os, random, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get('PHYSICS') or os.path.join(HERE, 'physics.npz')
FPS, SECONDS = 60, 4.6
N = round(SECONDS * FPS) + 1                  # film frames stored: index k is t = k / 60
# Keep in sync with BOX / TK in scene.py.
BOX = dict(w=2.0, d=1.6, front=1.2, back=2.05, x=0.85, y0=-0.69, y1=0.63, floor=0.74)
W, H, THICK = 0.9, 0.6, 0.016
G = 24.0
FILL, STAY = 88, 17
SEED = int(os.environ.get('SEED', 7))
SHAKE1, SHAKE2, BURST = (0.12, 0.70), (0.88, 1.58), 1.74
# A few tickets are aimed past each camera: (eye at that moment, [(sideways, along the line to the lens, up)]).
LENS = dict(desktop=((-2.3, -5.3, 4.2), [(-0.95, 0.56, -0.30), (1.15, 0.50, 0.10), (-0.55, 0.62, 0.62), (0.75, 0.60, -0.55)]),
            mobile=((-2.1, -5.1, 4.5), [(-0.62, 0.52, -0.55), (0.66, 0.50, 0.30), (-0.50, 0.60, 0.85), (0.45, 0.62, -0.75)]))
# The chosen ticket's highest point, and the simulation seconds it takes to get there.
APEX, CLIMB = dict(desktop=(0.0, -0.02, 4.45), mobile=(0.0, -0.02, 5.55)), 0.55
# Roughly where the camera is after the burst (film seconds, position); see cam_keys() in scene.py.
EYE = dict(desktop=[(0, (-2.25, -5.15, 4.1)), (0.7, (-1.6, -5.3, 4.15)), (1.2, (-0.45, -4.5, 4.4)), (2.0, (0.78, -3.44, 4.24))],
           mobile=[(0, (-2.05, -5.0, 4.4)), (0.7, (-1.45, -4.9, 4.6)), (1.2, (-0.45, -3.8, 5.0)), (2.0, (0.53, -2.94, 5.25))])
# Where the blossoms hang (x, y and z ranges, measured in scene.py): tickets fly around them.
BLOSSOMS = dict(desktop=[((-2.7, -1.16), (1.04, 1.96), (1.85, 2.87)), ((1.76, 3.2), (-0.85, 0.08), (2.40, 3.13))],
                mobile=[((-2.54, -1.0), (-0.33, 0.59), (3.81, 4.83)), ((1.05, 2.49), (-0.76, 0.17), (4.36, 5.09))])
LENS_AT = 0.42                                # seconds after the burst

def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def seg(t, a, b): return clamp((t - a) / (b - a))
def smooth(k): return k * k * (3 - 2 * k)
def rim(y): return BOX['front'] + (BOX['back'] - BOX['front']) * (y + BOX['d'] / 2) / BOX['d']

# ----------------------------------------------------------------------------- time and the box
RATE = [(0.0, 1.0), (0.16, 1.0), (0.32, 0.62), (0.62, 0.62), (0.86, 1.0), (9.0, 1.0)]     # the burst hangs for a moment
def world_time(t):
    """Film seconds → simulation seconds. Identical until the burst, then a short slow-motion ramp."""
    if t <= BURST: return t
    total, e = BURST, t - BURST
    for (a, ra), (b, rb) in zip(RATE, RATE[1:]):
        if e <= a: break
        x = min(e, b); r = ra + (rb - ra) * (x - a) / (b - a)
        total += (x - a) * (ra + r) / 2
    return total

def box_pose(s):
    """The box rocks on its bottom edges, hops in the second shake and recoils from the burst."""
    roll = pitch = yaw = hop = slide = 0.0
    def window(a, b): return math.sin(math.pi * seg(s, a, b)) ** 0.7 if a < s < b else 0.0
    w = window(*SHAKE1); p = math.tau * 5.2 * (s - SHAKE1[0])
    roll += math.radians(2.7) * w * math.sin(p); yaw += math.radians(1.2) * w * math.sin(p * 0.5); slide += 0.03 * w * math.sin(p + 0.5)
    w = window(*SHAKE2); p = math.tau * 4.3 * (s - SHAKE2[0])
    roll += math.radians(4.3) * w * math.sin(p); pitch += math.radians(2.6) * w * math.sin(p * 0.5 + 0.7)
    yaw += math.radians(4.0) * w * math.sin(p * 0.5); slide += 0.09 * w * math.sin(p + 0.5); hop += 0.036 * w * max(0.0, math.sin(p * 2 - 0.6))
    if SHAKE2[1] - 0.04 < s < BURST:          # pressure builds
        k = seg(s, SHAKE2[1] - 0.04, BURST); roll += math.radians(1.1) * k * math.sin(math.tau * 15 * s)
    e = s - BURST
    if e > 0:
        hop += max(0.0, 2.7 * e - G * e * e / 2)
        roll += math.radians(3.4) * math.exp(-5.5 * e) * math.sin(math.tau * 4.2 * e); pitch -= math.radians(2.4) * math.exp(-6 * e) * math.sin(math.tau * 3.4 * e)
    r = Euler((pitch, roll, yaw)).to_matrix()
    low = min((r @ Vector((x, y, 0))).z for x in (-1, 1) for y in (-0.8, 0.8))      # the lowest corner stays on the table
    return Matrix.Translation((slide, 0, hop - low)) @ r.to_4x4()

def header_wobble():
    """The header card is a stiff strip clamped at its base: a damped spring driven by the box and the blast."""
    dt = 1 / 960; angle = speed = 0.0; w = math.tau * 6.5; out = []; k = 0
    top = lambda s: (box_pose(s) @ Vector((0, 0.72, 2.5))).y
    for step in range(int((world_time(SECONDS) + 0.1) / dt)):
        s = step * dt; h = 1 / 240
        push = -(top(s + h) - 2 * top(s) + top(s - h)) / h ** 2 * 0.35 + (150.0 if BURST < s < BURST + 0.03 else 0)
        speed += (-w * w * angle - 2 * 0.13 * w * speed - push) * dt; angle += speed * dt
        while k < N and world_time(k / FPS) <= s: out.append(angle); k += 1
    return np.array(out + [0.0] * (N - len(out)))

# ----------------------------------------------------------------------------- Bullet
def world(gravity, substeps=20):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    sc = bpy.context.scene; sc.render.fps = FPS; sc.gravity = (0, 0, -gravity)
    bpy.ops.rigidbody.world_add()
    rw = sc.rigidbody_world; rw.substeps_per_frame = substeps; rw.solver_iterations = 40
    return sc

def body(size, loc, rot=None, kind='ACTIVE', friction=0.4):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    ob = bpy.context.object; ob.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.rotation_mode = 'QUATERNION'
    if rot is not None: ob.rotation_quaternion = rot
    bpy.ops.rigidbody.object_add(type=kind)
    rb = ob.rigid_body; rb.collision_shape = 'BOX'; rb.friction = friction; rb.restitution = 0.08
    rb.use_margin = True; rb.collision_margin = 0.0
    if kind == 'ACTIVE': rb.mass = 0.05; rb.linear_damping = 0.12; rb.angular_damping = 0.16
    else: rb.kinematic = True
    return ob

def walls(poses):
    """The box itself, keyed to follow its pose: raised floor, low front, sloped sides, tall back. Plus the table.
    poses: {frame: box matrix}."""
    b = BOX; X, Y = b['w'] / 2, b['d'] / 2
    body((40, 40, 2), (0, 0, -1), kind='PASSIVE', friction=0.5)
    parts = [(-X, X, -Y, Y, b['floor'] - 0.7, lambda y: b['floor']),
             (-X, -b['x'], -Y, Y, 0, rim), (b['x'], X, -Y, Y, 0, rim), (-X, X, -Y, b['y0'], 0, rim), (-X, X, b['y1'], Y, 0, rim)]
    for x0, x1, y0, y1, low, top in parts:
        c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (low + top((y0 + y1) / 2)) / 2))
        me = bpy.data.meshes.new('Wall')
        corners = [Vector((x, y, z)) - c for x in (x0, x1) for y in (y0, y1) for z in (low, top(y))]
        me.from_pydata(corners, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.update()
        ob = bpy.data.objects.new('Wall', me); bpy.context.collection.objects.link(ob); ob.rotation_mode = 'QUATERNION'
        bpy.context.view_layer.objects.active = ob; bpy.ops.rigidbody.object_add(type='PASSIVE')
        rb = ob.rigid_body; rb.collision_shape = 'CONVEX_HULL'; rb.friction = 0.35; rb.restitution = 0.08; rb.kinematic = True
        rb.use_margin = True; rb.collision_margin = 0.0
        prev = None
        for f, m in poses.items():
            p, q, _ = (m @ Matrix.Translation(c)).decompose()
            if prev and prev.dot(q) < 0: q.negate()
            prev = q.copy(); ob.location = p; ob.rotation_quaternion = q
            ob.keyframe_insert('location', frame=f); ob.keyframe_insert('rotation_quaternion', frame=f)

def run(sc, cards, first, last):
    """Play the simulation; return poses[frame - first][card] = x y z qw qx qy qz."""
    sc.frame_end = last; sc.rigidbody_world.point_cache.frame_end = last
    out = np.zeros((last - first + 1, len(cards), 7))
    for f in range(1, last + 1):
        sc.frame_set(f)
        if f < first: continue
        dg = bpy.context.evaluated_depsgraph_get()
        for i, c in enumerate(cards):
            p, q, _ = c.evaluated_get(dg).matrix_world.decompose()
            out[f - first, i] = (*p, *q)
    return out

def shake():
    """Fill the box, jumble the pile under a lid, let it rest, then shake. Returns poses for t = 0 … BURST."""
    sc = world(G); rnd = random.Random(SEED); cards = []
    press = 1.4 + FILL * 0.045; rest = press + 4.6
    f0 = 1 + round(rest * FPS); last = f0 + math.ceil(BURST * FPS) + 1
    def jumble(t):
        k = math.sin(math.pi * seg(t, press + 0.6, press + 1.9)) ** 0.5; p = math.tau * 3.1 * t
        return Matrix.Translation((0, 0, 0.16 * k * abs(math.sin(p)))) @ Euler((math.radians(5) * k * math.sin(p * 0.7), math.radians(9) * k * math.sin(p), 0)).to_matrix().to_4x4()
    poses = {f: jumble((f - 1) / FPS) for f in range(1, f0 + 1)}
    poses.update({f: box_pose((f - f0) / FPS) for f in range(f0 + 1, last + 2)})
    walls(poses)
    # A temporary chute above the rim moves with the box until the jumble is over.
    gone = 1 + round((press + 3.0) * FPS)
    for size, x, y in [((1, 6, 60), -BOX['x'] - 0.5, 0), ((1, 6, 60), BOX['x'] + 0.5, 0), ((6, 1, 60), 0, BOX['y0'] - 0.5), ((6, 1, 60), 0, BOX['y1'] + 0.5)]:
        ob = body(size, (x, y, 31.0), kind='PASSIVE', friction=0.05)
        for f in range(1, gone + 13):
            p, q, _ = (poses[f] @ Matrix.Translation((x, y, 31.0 + 7.5 * max(0, f - gone)))).decompose()
            ob.location = p; ob.rotation_quaternion = q; ob.keyframe_insert('location', frame=f); ob.keyframe_insert('rotation_quaternion', frame=f)
    tilt = math.atan2(BOX['back'] - BOX['front'], BOX['d']); mid = (BOX['front'] + BOX['back']) / 2 + 0.5 / math.cos(tilt)
    lid = body((3, 3, 1), (60, 0, 3), Euler((tilt, 0, 0)).to_quaternion(), 'PASSIVE', 0.1)
    path = [(0, 60, 4), (press - 0.05, 60, 4), (press, 0, 4), (press + 0.6, 0, 0.36), (press + 2.0, 0, 0.36),
            (press + 2.6, 0, -0.10), (press + 2.7, 0, -0.10), (press + 3.1, 0, 4), (press + 3.15, 60, 4)]
    for f in range(1, f0 + 1):                # offsets from the rim; it stays on the box while that is shaken
        t = (f - 1) / FPS; x, dz = path[-1][1:]
        for (ta, xa, za), (tb, xb, zb) in zip(path, path[1:]):
            if ta <= t <= tb: u = (t - ta) / (tb - ta); x, dz = xa + (xb - xa) * u, za + (zb - za) * u; break
        p, q, _ = (poses[f] @ Matrix.Translation((x, 0, mid + dz)) @ Euler((tilt, 0, 0)).to_matrix().to_4x4()).decompose()
        lid.location = p; lid.rotation_quaternion = q; lid.keyframe_insert('location', frame=f); lid.keyframe_insert('rotation_quaternion', frame=f)
    for i in range(FILL):
        rot = Euler((rnd.uniform(0.55, 1.5) * rnd.choice((-1, 1)), rnd.uniform(-1.0, 1.0), rnd.uniform(0, math.tau))).to_quaternion()
        cards.append(body((W, H, THICK), (rnd.uniform(-0.40, 0.40), rnd.uniform(-0.28, 0.22), 2.6 + 0.66 * i), rot))
    data = run(sc, cards, f0, last)
    # An overfull box spills a little before the film starts. Whatever stayed inside is the cast.
    def inside(frame): return (np.abs(data[frame, :, 0]) < BOX['x']) & (np.abs(data[frame, :, 1]) < 0.72) & (data[frame, :, 2] > BOX['floor'] - 0.05)
    cast = inside(0); lost = cast & ~inside(-1); data = data[:, cast]
    still = np.abs(data[1, :, :3] - data[0, :, :3]).max() * FPS; travel = np.linalg.norm(np.diff(data[:, :, :3], axis=0), axis=2).sum(0)
    print(f'SHAKE {cast.sum()} tickets, start speed {still:.3f}, top of pile {np.sort(data[0, :, 2])[-3:].round(2)}, highest while shaking '
          f'{data[:, :, 2].max():.2f}, path per ticket {np.median(travel):.2f} (max {travel.max():.2f}), thrown out {lost.sum()}', flush=True)
    return data

def rest(start, before):
    """The tickets that stay: thrown up a little by the blast, then they settle in the box. Tries kicks until none hops out."""
    n = len(start); total = math.ceil((world_time(SECONDS) - BURST) * FPS) + 2
    for seed in range(12):
        sc = world(G); rnd = random.Random(100 + seed); cards = []
        walls({f: box_pose(BURST + (f - 1) / FPS) for f in range(1, min(total, 110) + 4)})
        for i in range(n):
            p, q = Vector(start[i, :3]), Quaternion(start[i, 3:]); c = body((W, H, THICK), p, q)
            v = Vector(before[i]) * 0.3 + Vector((-0.6 * p.x + rnd.uniform(-0.5, 0.5), -0.4 * p.y + rnd.uniform(-0.4, 0.4), rnd.uniform(1.8, 5.2)))
            spin = Quaternion(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.4, 0.4))).normalized(), rnd.uniform(1.5, 5.0) / FPS)
            c.rigid_body.kinematic = True; c.rigid_body.keyframe_insert('kinematic', frame=1)
            for f in range(1, 5):                 # carried for two frames, then let go with that velocity
                c.location = p + v * (max(0, f - 1) / FPS); c.rotation_quaternion = q; c.keyframe_insert('location', frame=f); c.keyframe_insert('rotation_quaternion', frame=f); q = spin @ q
            c.rigid_body.kinematic = False; c.rigid_body.keyframe_insert('kinematic', frame=3)
            cards.append(c)
        data = run(sc, cards, 1, min(total, 110)); m = box_pose(BURST + 2).inverted(); end = [m @ Vector(p) for p in data[-1, :, :3]]
        kept = sum(abs(p.x) < 0.95 and abs(p.y) < 0.75 and p.z > BOX['floor'] - 0.05 for p in end)
        if kept == n: break
    print(f'REST kick {seed}: {kept} of {n} tickets stay in the box, highest while settling {data[:, :, 2].max():.2f}', flush=True)
    return data

def pick_hero(at):
    """The chosen ticket: on top of the pile when it bursts, near the middle, printed side toward the camera."""
    up = q_mat(at[:, 3:7])[:, :, 2]; look = np.array([-0.33, -0.76, 0.56]); best = None
    for i, p in enumerate(at[:, :3]):
        covered = sum(1 for j, o in enumerate(at[:, :3]) if j != i and o[2] > p[2] and np.hypot(*(o[:2] - p[:2])) < 0.6)
        score = 1.6 * up[i] @ look + 2.0 * p[2] - 1.6 * abs(p[0]) - 1.0 * abs(p[1]) - 0.8 * covered
        if best is None or score > best[0]: best = (score, i, covered)
    _, i, covered = best
    print(f'HERO ticket {i} at {at[i, :3].round(2)}, facing the camera {up[i] @ look:.2f}, covered by {covered}', flush=True)
    return i

def hero_at(start, variant, e):
    """Position e simulation seconds after the burst: thrown up with the others, slowing to a stop at its highest point."""
    k = np.clip(np.asarray(e, float) / CLIMB, 0, 1)[..., None]
    return start + (np.array(APEX[variant]) - start) * (1 - (1 - k) ** 2)

# ----------------------------------------------------------------------------- paper in air (vectorised over M plates)
def q_mul(a, b):
    w, x, y, z = a.T; W2, X, Y, Z = b.T
    return np.stack([w*W2 - x*X - y*Y - z*Z, w*X + x*W2 + y*Z - z*Y, w*Y - x*Z + y*W2 + z*X, w*Z + x*Y - y*X + z*W2], 1)

def q_mat(q):
    w, x, y, z = q.T
    return np.stack([1-2*(y*y+z*z), 2*(x*y-w*z), 2*(x*z+w*y), 2*(x*y+w*z), 1-2*(x*x+z*z), 2*(y*z-w*x),
                     2*(x*z-w*y), 2*(y*z+w*x), 1-2*(x*x+y*y)], 1).reshape(-1, 3, 3)

CORNERS = np.array([[-W/2, -H/2, 0], [W/2, -H/2, 0], [W/2, H/2, 0], [-W/2, H/2, 0]])
INERTIA = np.array([H*H, W*W, W*W + H*H]) / 12
DRAG, SKIN, BLAST = 0.85, 0.05, 0.030         # face-on drag, edge-on drag, seconds the blast lasts

def fly(p, q, v, w, kick, twirl, level, seconds, keep=None):
    """Returns poses (T, M, 9): position, rotation, bend and twist of the paper, sampled at 240 Hz."""
    dt = 1 / 960; steps = int(seconds / dt) + 1; out = []
    p, q, v, w = (a.astype(float).copy() for a in (p, q, v, w)); M = len(p)
    bend = np.zeros((M, 2)); rate = np.zeros((M, 2)); half = np.array([W / 2, H / 2, 0])
    for step in range(steps):
        R = q_mat(q)
        if step % 4 == 0: out.append(np.concatenate([p, q, bend], 1))
        blast = math.exp(-step * dt / BLAST) / BLAST
        vb = np.einsum('mji,mj->mi', R, v); speed = np.linalg.norm(v, axis=1, keepdims=True) + 1e-9
        force = np.zeros_like(vb); force[:, 2] = -DRAG * vb[:, 2] * speed[:, 0]; force[:, :2] = -SKIN * vb[:, :2] * speed
        # Air pushes hardest near the leading edge, which is what makes a falling card pitch, stall and tumble.
        lead = 0.42 * half * np.concatenate([vb[:, :2], np.zeros((M, 1))], 1) / speed
        torque = np.cross(lead, np.stack([np.zeros(M), np.zeros(M), force[:, 2]], 1))
        damp = np.array([H * H, W * W, 0.02]) * 0.5
        torque -= damp * w * (np.abs(w) * 0.12 + speed * 0.45) + twirl * 0
        w += (torque / INERTIA + twirl * blast - np.cross(w, INERTIA * w) / INERTIA) * dt
        v += np.einsum('mij,mj->mi', R, force) * dt + kick * blast * dt; v[:, 2] -= G * dt
        # The sheet bows away from the airflow and springs back.
        target = np.stack([np.clip(force[:, 2] * 0.0085, -0.75, 0.75), np.clip(torque[:, 0] * w[:, 1] * 0.006, -0.35, 0.35)], 1)
        rate += (2600 * (target - bend) - 38 * rate) * dt; bend += rate * dt
        # Table: impulses with friction at each corner that touches down.
        near = p[:, 2] < 0.62
        if near.any():
            idx = np.nonzero(near)[0]
            for c in CORNERS:
                r = R[idx] @ c; low = p[idx, 2] + r[:, 2] - level[idx]; ww = np.einsum('mij,mj->mi', R[idx], w[idx])
                vc = v[idx] + np.cross(ww, r); hit = (low < 0) & (vc[:, 2] < 0)
                if not hit.any(): continue
                h = idx[hit]; r = r[hit]; vc = vc[hit]; Rh = R[h]
                def response(n):
                    a = np.einsum('mji,mj->mi', Rh, np.cross(r, n)) / INERTIA
                    return np.einsum('mij,mj->mi', Rh, a)
                nz = np.tile([0.0, 0, 1], (len(h), 1)); an = response(nz)
                jn = -(1.0 + 0.12 * (vc[:, 2] < -1.5)) * vc[:, 2] / (1 + np.cross(an, r)[:, 2])
                slip = vc * [1, 1, 0]; ls = np.linalg.norm(slip, axis=1, keepdims=True) + 1e-9; tdir = -slip / ls; at = response(tdir)
                jt = np.minimum(ls[:, 0] / (1 + (np.cross(at, r) * tdir).sum(1)), 0.45 * jn)
                J = nz * jn[:, None] + tdir * jt[:, None]; v[h] += J
                w[h] += np.einsum('mji,mj->mi', Rh, np.cross(r, J)) / INERTIA
            zc = (R[idx][:, 2, :] @ CORNERS.T).min(1) + p[idx, 2] - level[idx]
            p[idx, 2] -= np.minimum(zc, 0) * 0.5
            flat = (zc < 0.004) & (np.linalg.norm(v[idx], axis=1) < 1.2) & (np.linalg.norm(w[idx], axis=1) < 2.5)
            v[idx[flat]] *= 0.985; w[idx[flat]] *= 0.975
        p += v * dt
        dq = np.concatenate([np.zeros((M, 1)), w], 1); q = q + 0.5 * dt * q_mul(q, dq); q /= np.linalg.norm(q, axis=1, keepdims=True)
    return np.array(out)

def segments(pose, w=W, h=H):
    """Edges and centre lines of every plate: (…, 6, 3) start and end points."""
    a, b = w / 2, h / 2
    pts = np.array([[-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0], [-a, 0, 0], [a, 0, 0], [0, -b, 0], [0, b, 0]])
    R = q_mat(pose[:, 3:7]); world_pts = np.einsum('mij,kj->mki', R, pts) + pose[:, None, :3]
    return world_pts[:, [0, 1, 2, 3, 4, 6]], world_pts[:, [1, 2, 3, 0, 5, 7]]

def crossing(P0, P1, R, c, w, h):
    """(M, 6, 3) segments against one plate per row: True where a row's segment passes through its plate."""
    a = np.einsum('mji,mkj->mki', R, P0 - c[:, None]); b = np.einsum('mji,mkj->mki', R, P1 - c[:, None])
    hit = a[..., 2] * b[..., 2] < 0; k = a[..., 2] / np.where(hit, a[..., 2] - b[..., 2], 1)
    x = a[..., 0] + (b[..., 0] - a[..., 0]) * k; y = a[..., 1] + (b[..., 1] - a[..., 1]) * k
    return (hit & (np.abs(x) < w / 2) & (np.abs(y) < h / 2)).sum(1)

def through_box(P0, P1, m):
    """How many of each row's segments pass through a wall of the box or its header card, given the box pose."""
    inv = np.array(m.inverted()); a, b = (P @ inv[:3, :3].T + inv[:3, 3] for P in (P0, P1)); total = 0
    for axis, at in ((0, -0.925), (0, 0.925), (1, -0.745), (1, 0.715)):
        da, db = a[..., axis] - at, b[..., axis] - at; hit = da * db < 0
        k = (da / np.where(hit, da - db, 1))[..., None]; p = a + (b - a) * k
        if axis == 0: solid = (np.abs(p[..., 1]) < 0.8) & (p[..., 2] < rim(p[..., 1]))
        elif at < 0: solid = (np.abs(p[..., 0]) < 1.0) & (p[..., 2] < rim(at))
        else: solid = (np.abs(p[..., 0]) < 1.0) & (p[..., 2] < BOX['back']) | (np.abs(p[..., 0]) < 0.84) & (p[..., 2] < 3.1)
        total = total + (hit & solid).sum(1)
    return total

def burst(start, speed, spin, blasted, hero, variant, tries=110):
    n = len(start); seconds = world_time(SECONDS) - BURST; rng = np.random.default_rng(11)
    M = n * tries; rep = lambda a: np.repeat(a, tries, 0)
    p, q = rep(start[:, :3]), rep(start[:, 3:]); v, w = rep(speed), rep(spin)
    r = rng.random((M, 9)); calm = np.tile(np.arange(tries) / tries, n)
    # The blast comes from under the pile: the top leaves fastest, everything spreads as it clears the rim.
    depth = np.clip((p[:, 2] - 0.8) / 0.75, 0, 1)
    middle = start[:, :2].mean(0)
    # Tries run from a calm, straight exit to a wild one, so tickets near a wall can still find a clean way out.
    wild = 0.25 + 0.75 * calm ** 0.5
    kick = np.stack([((p[:, 0] - middle[0]) * (3.0 + 5.0 * depth) + (r[:, 0] - 0.5) * (4 + 13 * depth)) * wild,
                     ((p[:, 1] - middle[1]) * (3.0 + 3.0 * depth) + (r[:, 1] - 0.66) * (3 + 11 * depth)) * wild,
                     9.0 + 3.5 * depth + 6.5 * r[:, 2]], 1)
    twirl = (r[:, 3:6] - 0.5) * np.array([34, 26, 12]) * (0.40 + 0.60 * depth[:, None]) * wild[:, None]
    kick *= np.repeat(blasted, tries)[:, None]; twirl *= np.repeat(blasted, tries)[:, None]      # one that already hopped out just keeps falling
    # Aim some of the top tickets past the lens by correcting the blast until they pass the target.
    eye, marks = LENS[variant]; eye = np.array(eye); mid = hero_at(hero, variant, LENS_AT) * [1, 1, 0.86]; aimed = {}
    order = np.argsort(-start[:, 2])
    side = np.cross((eye - mid) / np.linalg.norm(eye - mid), [0, 0, 1]) * -1; side /= np.linalg.norm(side)
    free = [i for i in order[:26] if blasted[i]]
    for dx, along, dz in marks:
        target = mid + (eye - mid) * along + side * dx + np.array([0, 0, dz])
        i = max(free, key=lambda j: np.dot(start[j, :3] * [1, 1, 0], (target - mid) * [1, 1, 0]) + 0.3 * start[j, 2]); free.remove(i); aimed[i] = target
    level = np.full(M, 0.006)
    if aimed:
        rows = np.concatenate([np.arange(i * tries, (i + 1) * tries) for i in aimed]); goal = np.repeat(np.array([aimed[i] for i in aimed]), tries, 0)
        kick[rows] = (goal - p[rows]) / LENS_AT + [0, 0, 6]
        for _ in range(9):
            path = fly(p[rows], q[rows], v[rows], w[rows], kick[rows], twirl[rows], level[rows], LENS_AT)
            kick[rows] += (goal - path[-1][:, :3]) / LENS_AT * 0.8
    path = fly(p, q, v, w, kick, twirl, level, seconds)
    times = np.arange(len(path)) / 240

    grid = np.arange(0, SECONDS - BURST, 1 / 120); film = np.interp(times, [world_time(BURST + x) - BURST for x in grid], grid)
    watch = np.stack([np.interp(film, [e for e, _ in EYE[variant]], [p[a] for _, p in EYE[variant]]) for a in range(3)], 1)
    lead = hero_at(hero, variant, times)
    look = [k for k in range(6, len(path), 7)]                          # frames checked for collisions
    boxes = [box_pose(BURST + times[k]) for k in look]
    cost = np.zeros(M); wall = np.zeros(M); view_cost = np.zeros(M); segs = []
    for k, m in zip(look, boxes):
        P0, P1 = segments(path[k]); segs.append((P0, P1)); pos = path[k][:, :3]
        wall += through_box(P0, P1, m) * (1 if times[k] < 0.17 else 25)     # brushing past in the blast is invisible, later is not
        inside = (np.abs(pos[:, 0]) < 1.1) & (np.abs(pos[:, 1]) < 0.95) & (pos[:, 2] < 1.5)
        wall += 6.0 * (inside & (times[k] > 0.35))                      # fell back in
        for box in BLOSSOMS[variant]:
            cost += 5.0 * np.all([(pos[:, a] > lo - 0.32) & (pos[:, a] < hi + 0.32) for a, (lo, hi) in enumerate(box)], 0)
        cost += 1.0 * ((pos[:, 1] > 0.9) & (pos[:, 2] > 0.3))
        if film[k] > 0.45: view_cost += 6.0 * (np.linalg.norm(pos - watch[k], axis=1) < 1.5)      # not into the lens
        if 0.08 < film[k] < 2.2:                                        # clear of the chosen ticket and of the view to it
            view = lead[k] - watch[k]; t = ((pos - watch[k]) @ view) / (view @ view); off = np.linalg.norm(pos - watch[k] - t[:, None] * view, axis=1)
            view_cost += 1.0 * ((off < 0.42 + 0.45 * t) & (t > 0) & (t < 1.03)) + 2.0 * (np.linalg.norm(pos - lead[k], axis=1) < 0.85)
    for i, target in aimed.items():
        rows = slice(i * tries, (i + 1) * tries); miss = np.linalg.norm(path[int(LENS_AT * 240), rows, :3] - target, axis=1)
        cost[rows] += 8 * miss
    cost += 4.0 * wall + 4.0 * view_cost
    # Choose a flight per ticket so they dodge each other. A clash counts by how close to the lens it happens; the first
    # moments, still inside the pile, hardly count. The lens tickets are placed first, then the highest ones.
    def clashes(i, others):
        rows = np.arange(i * tries, (i + 1) * tries); own = np.zeros(tries)
        for (P0, P1), k in zip(segs, look):
            js = np.array(others); far = np.linalg.norm(path[k, rows, None, :3] - path[k, js][None, :, :3], axis=2)
            a, o = np.nonzero(far < 1.08)
            if not len(a): continue
            r, j = rows[a], js[o]
            hit = crossing(P0[r], P1[r], q_mat(path[k, j, 3:7]), path[k, j, :3], W, H) + crossing(P0[j], P1[j], q_mat(path[k, r, 3:7]), path[k, r, :3], W, H)
            seen = 0.3 if times[k] < 0.17 else np.clip((4.2 / np.linalg.norm(path[k, r, :3] - eye, axis=1)) ** 3, 0.5, 12)
            own += np.bincount(a, hit * seen, tries)
        return own
    chosen = {}
    for i in list(aimed) + [i for i in order if i not in aimed]:
        rows = np.arange(i * tries, (i + 1) * tries); own = clashes(i, list(chosen.values())) if chosen else np.zeros(tries)
        chosen[i] = rows[int(np.argmin(cost[rows] + own))]
    before = after = 0
    for again in range(3):                                              # with everyone placed, let each ticket reconsider
        total = 0
        for i in chosen:
            rows = np.arange(i * tries, (i + 1) * tries); own = clashes(i, [c for j, c in chosen.items() if j != i])
            total += own[chosen[i] - rows[0]]; chosen[i] = rows[int(np.argmin(cost[rows] + own))]
        before, after = (total, total) if again == 0 else (before, total)
    pick = np.array([chosen[i] for i in range(n)])
    # Overlapping tickets on the table lie on top of each other: later arrivals land on a slightly higher level.
    end = path[-1, pick]; low = path[:, pick, 2] < 0.12; landed = np.where(low.any(0), low.argmax(0), 10 ** 6); lv = np.full(n, 0.006); done = []
    for i in np.argsort(landed):
        if landed[i] < 10 ** 6:
            over = [lv[j] for j in done if np.linalg.norm(end[i, :2] - end[j, :2]) < 0.75]
            if over: lv[i] = max(over) + 0.011
            done.append(i)
    final = fly(p[pick], q[pick], v[pick], w[pick], kick[pick], twirl[pick], lv, seconds)
    print(f'BURST {variant}: {int(blasted.sum())} tickets thrown out, {n - int(blasted.sum())} already outside, through the box late {(wall[pick] >= 25).sum()}, blocking the view {(view_cost[pick] > 0).sum()}, weighted clashes {before:.0f} -> {after:.0f}, '
          f'on the table {len(done)}, highest {final[:, :, 2].max():.2f}', flush=True)
    return final

# ----------------------------------------------------------------------------- film frames
def sample(track, rate, seconds):
    """Pose track (T, M, K) at an arbitrary time, position linear and rotation normalised-linear."""
    x = min(max(seconds * rate, 0), len(track) - 1); a = int(x); b = min(a + 1, len(track) - 1); k = x - a
    A, B = track[a].copy(), track[b].copy(); flip = (A[:, 3:7] * B[:, 3:7]).sum(1) < 0; B[flip, 3:7] *= -1
    out = A + (B - A) * k; out[:, 3:7] /= np.linalg.norm(out[:, 3:7], axis=1, keepdims=True)
    return out

def main():
    shaken = np.load(OUT)['shaken'] if '--burst' in sys.argv else shake()
    COUNT = shaken.shape[1]
    boxes = np.array([(*m.to_translation(), *m.to_quaternion()) for m in (box_pose(world_time(k / FPS)) for k in range(N))], np.float32)
    if '--shake' in sys.argv:                 # only the shakes, to compare seeds: the film is valid up to the burst
        film = np.concatenate([shaken, np.zeros((*shaken.shape[:2], 2))], 2).astype(np.float32)
        np.savez_compressed(OUT, shaken=shaken, desktop=film, mobile=film, box=boxes, header=header_wobble(), hero=0, burst=BURST, fps=FPS); return
    k0 = int(BURST * FPS); at = sample(shaken, FPS, BURST)               # the pile at the moment of the burst
    prev = sample(shaken, FPS, BURST - 1 / FPS); speed = (at[:, :3] - prev[:, :3]) * FPS
    dq = q_mul(prev[:, 3:7] * [1, -1, -1, -1], at[:, 3:7]); dq *= np.sign(dq[:, :1]) + (dq[:, :1] == 0); spin = 2 * dq[:, 1:] * FPS
    m = box_pose(BURST).inverted(); local = np.array([m @ Vector(p) for p in at[:, :3]])
    inbox = (np.abs(local[:, 0]) < 1.0) & (np.abs(local[:, 1]) < 0.85); hero = pick_hero(at)
    stay = np.sort([i for i in np.argsort(at[:, 2]) if i != hero and inbox[i]][:STAY]); go = np.array([i for i in range(COUNT) if i != hero and i not in stay])
    left = rest(at[stay], speed[stay])
    climb = min(k for k in range(N) if world_time(k / FPS) - BURST >= CLIMB) / FPS - BURST              # film seconds to the highest point
    save = dict(shaken=shaken.astype(np.float32), hero=hero, burst=BURST, climb=climb, fps=FPS, header=header_wobble().astype(np.float32), box=boxes)
    with ThreadPoolExecutor(2) as pool:                                  # one burst per camera, side by side
        flights = dict(zip(LENS, pool.map(lambda v: burst(at[go], speed[go], np.clip(spin[go], -12, 12), inbox[go], at[hero, :3], v), LENS)))
    for variant, air in flights.items():
        film = np.zeros((N, COUNT, 9), np.float32); film[:, :, 3] = 1
        for k in range(N):
            t = k / FPS
            if t <= BURST: film[k, :, :7] = sample(shaken, FPS, t)
            else:
                e = world_time(t) - BURST; film[k, go] = sample(air, 240, e); film[k, stay, :7] = sample(left, FPS, e)
                film[k, hero, :3] = hero_at(at[hero, :3], variant, e); film[k, hero, 3:7] = at[hero, 3:7]
        save[variant] = film
    np.savez_compressed(OUT, **save)
    print(f'{OUT} written, {os.path.getsize(OUT) / 1e6:.2f} MB', flush=True)

main()
