"""Small modelling kit for the menu images: noise, meshes, materials, lights and render setup.

Everything is procedural, so a dish can be re-rendered or adjusted without any source art.
Colours are linear RGB tuples; use rgb("#hex") to write them the way designers do.
"""
import functools
import math

import bpy
import numba
import numpy as np
from mathutils import Matrix, Vector

TAU = math.tau


# ---------------------------------------------------------------- numbers


def rgb(hex_colour):
    h = hex_colour.lstrip("#")
    c = np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a, b, t = np.asarray(a), np.asarray(b), np.asarray(t)
    return a * (1 - t[..., None]) + b * t[..., None]


def noise(p, scale=1.0, seed=0, octaves=3, gain=0.5):
    """Gradient noise over an (n, 3) array of points, roughly in -1..1."""
    total, amp, norm = 0.0, 1.0, 0.0
    for o in range(octaves):
        total = total + amp * _perlin(np.asarray(p) * scale * 2**o + 17.3 * o, seed + o)
        norm += amp
        amp *= gain
    return total / norm * 1.6


@functools.lru_cache(maxsize=None)
def _tables(seed):
    rng = np.random.default_rng(seed)
    perm = np.tile(rng.permutation(256), 3)
    grads = rng.normal(size=(256, 3))
    return perm, grads / np.linalg.norm(grads, axis=1, keepdims=True)


def _perlin(p, seed):
    return _perlin_core(np.atleast_2d(p).astype(np.float64), *_tables(seed))


@numba.njit(parallel=True, cache=True)
def _perlin_core(p, perm, grads):
    out = np.empty(len(p))
    for k in numba.prange(len(p)):
        x, y, z = p[k]
        i, j, l = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
        fx, fy, fz = x - i, y - j, z - l
        i, j, l = i & 255, j & 255, l & 255
        ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
        uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
        uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
        total = 0.0
        for dx in range(2):
            for dy in range(2):
                for dz in range(2):
                    g = grads[perm[perm[perm[i + dx] + j + dy] + l + dz]]
                    w = (ux if dx else 1 - ux) * (uy if dy else 1 - uy) * (uz if dz else 1 - uz)
                    total += w * (g[0] * (fx - dx) + g[1] * (fy - dy) + g[2] * (fz - dz))
        out[k] = total
    return out


def scatter(rng, count, radius, gap, avoid=(), tries=4000):
    """Points in a disc, at least `gap` apart and away from `avoid` [(x, y, r), ...]."""
    points = []
    for _ in range(tries):
        if len(points) == count:
            break
        r, a = radius * math.sqrt(rng.random()), TAU * rng.random()
        x, y = r * math.cos(a), r * math.sin(a)
        if all(math.hypot(x - q[0], y - q[1]) > gap for q in points) and all(
            math.hypot(x - q[0], y - q[1]) > q[2] for q in avoid
        ):
            points.append((x, y))
    return points


# ---------------------------------------------------------------- materials


def material(name, colour=None, roughness=0.5, bump=0.0, bump_scale=60, sss=0.0, transmission=0.0,
             ior=1.45, coat=0.0, metallic=0.0, density=None):
    """Principled material. colour=None reads the mesh's `Col` attribute, `Rough` its roughness."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    if colour is None:
        a = nt.nodes.new("ShaderNodeAttribute")
        a.attribute_name = "Col"
        nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (*colour, 1)
    if roughness is None:
        a = nt.nodes.new("ShaderNodeAttribute")
        a.attribute_name = "Rough"
        nt.links.new(a.outputs["Fac"], b.inputs["Roughness"])
    else:
        b.inputs["Roughness"].default_value = roughness
    b.inputs["IOR"].default_value = ior
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Transmission Weight"].default_value = transmission
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.12
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.10, 0.04, 0.02)
        b.inputs["Subsurface Scale"].default_value = 0.35
    if bump:
        t = nt.nodes.new("ShaderNodeTexNoise")
        t.inputs["Scale"].default_value = bump_scale
        t.inputs["Detail"].default_value = 5
        g = nt.nodes.new("ShaderNodeNewGeometry")
        nt.links.new(g.outputs["Position"], t.inputs["Vector"])
        n = nt.nodes.new("ShaderNodeBump")
        n.inputs["Strength"].default_value = bump
        n.inputs["Distance"].default_value = 0.02
        nt.links.new(t.outputs["Fac"], n.inputs["Height"])
        nt.links.new(n.outputs["Normal"], b.inputs["Normal"])
    if density:
        v = nt.nodes.new("ShaderNodeVolumeAbsorption")
        v.inputs["Color"].default_value = (*density[0], 1)
        v.inputs["Density"].default_value = density[1]
        nt.links.new(v.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
    return m


def thin_glass(name="glass", tint="#ffffff", clear=0.94):
    """Glass as a clear skin with reflections at the edges: keeps the picture's background transparent."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    clear_node, shine, blend = (nt.nodes.new(n) for n in ("ShaderNodeBsdfTransparent", "ShaderNodeBsdfPrincipled", "ShaderNodeMixShader"))
    clear_node.inputs[0].default_value = (*(rgb(tint) * clear), 1)
    shine.inputs["Base Color"].default_value = (*rgb(tint), 1)
    shine.inputs["Roughness"].default_value = 0.04
    shine.inputs["Coat Weight"].default_value = 1
    shine.inputs["Specular IOR Level"].default_value = 1
    facing = nt.nodes.new("ShaderNodeLayerWeight")
    facing.inputs["Blend"].default_value = 0.12
    curve = nt.nodes.new("ShaderNodeMapRange")
    curve.inputs["To Min"].default_value, curve.inputs["To Max"].default_value = 0.0, 0.60
    nt.links.new(facing.outputs["Facing"], curve.inputs["Value"])
    nt.links.new(curve.outputs[0], blend.inputs[0])
    nt.links.new(clear_node.outputs[0], blend.inputs[1])
    nt.links.new(shine.outputs[0], blend.inputs[2])
    nt.links.new(blend.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    return m


# ---------------------------------------------------------------- meshes


def mesh(name, verts, faces, mat, colour=None, rough=None, flat=False):
    me = bpy.data.meshes.new(name)
    verts, faces = np.asarray(verts, np.float32), np.asarray(faces, np.int32)
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", verts.ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, faces.shape[1], dtype=np.int32))
    if colour is not None:
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        rgba = np.ones((len(verts), 4), np.float32)
        rgba[:, :3] = np.clip(colour, 0, 1)
        a.data.foreach_set("color", rgba.ravel())
    if rough is not None:
        a = me.attributes.new("Rough", "FLOAT", "POINT")
        a.data.foreach_set("value", np.asarray(rough, np.float32).ravel())
    if not flat:
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    me.materials.append(mat)
    me.update(calc_edges=True)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def grid_faces(rows, cols, wrap):
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(cols if wrap else cols - 1), indexing="ij")
    c2 = (c + 1) % cols
    return np.stack([r * cols + c, r * cols + c2, (r + 1) * cols + c2, (r + 1) * cols + c], -1).reshape(-1, 4)


def surface(name, fn, rows, cols, mat, wrap=True):
    """fn(u, v) -> (points, colour | None, rough | None); u over rows 0..1, v over cols 0..1."""
    u = np.linspace(0, 1, rows)
    v = np.linspace(0, 1, cols, endpoint=not wrap)
    uu, vv = (a.ravel() for a in np.meshgrid(u, v, indexing="ij"))
    p, c, r = fn(uu, vv)
    return mesh(name, p, grid_faces(rows, cols, wrap), mat, c, r)


def lathe(name, profile, mat, segments=128, subdivide=1):
    """Revolve [(radius, z), ...] around the z axis."""
    pr = np.array(profile, float)
    if subdivide > 1:
        t = np.linspace(0, len(pr) - 1, (len(pr) - 1) * subdivide + 1)
        pr = np.stack([np.interp(t, range(len(pr)), pr[:, k]) for k in (0, 1)], -1)
    a = np.linspace(0, TAU, segments, endpoint=False)
    pts = np.stack([np.outer(pr[:, 0], np.cos(a)), np.outer(pr[:, 0], np.sin(a)),
                    np.repeat(pr[:, 1:], segments, 1)], -1).reshape(-1, 3)
    return mesh(name, pts, grid_faces(len(pr), segments, True), mat)


def blob(name, size, mat, colour, seed=0, rough=0.0, freq=1.5, detail=48, squash=None):
    """A noisy ellipsoid. `colour` is a tuple or fn(unit_points, noise) -> colours."""
    def fn(u, v):
        th, ph = u * math.pi, v * TAU
        d = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], -1)
        n = noise(d, freq, seed, 4)
        p = d * (1 + rough * n)[:, None]
        if squash:
            p = np.sign(p) * np.abs(p) ** squash
        c = colour(d, n) if callable(colour) else np.tile(colour, (len(d), 1))
        return p * np.asarray(size), c, None
    return surface(name, fn, detail, detail * 2, mat)


def rounded_box(name, size, mat, radius=0.05, segments=4):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.name, o.scale = name, size
    bpy.ops.object.transform_apply(location=False, rotation=False)
    b = o.modifiers.new("bevel", "BEVEL")
    b.width, b.segments = radius, segments
    o.data.polygons.foreach_set("use_smooth", np.ones(len(o.data.polygons), bool))
    o.data.materials.append(mat)
    return o


def tube(name, path, radii, mat, colour=None, sides=20):
    """Sweep a circle along `path` (n, 3); colour is fn(t, angle) -> colours."""
    path, radii = np.asarray(path, float), np.asarray(radii, float)
    tan = np.gradient(path, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    up = np.array([0, 0, 1.0])
    side = np.cross(tan, up)
    bad = np.linalg.norm(side, axis=1) < 1e-3
    side[bad] = np.array([1.0, 0, 0])
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    nor = np.cross(side, tan)
    a = np.linspace(0, TAU, sides, endpoint=False)
    p = path[:, None] + radii[:, None, None] * (np.cos(a)[None, :, None] * side[:, None] + np.sin(a)[None, :, None] * nor[:, None])
    t = np.repeat(np.linspace(0, 1, len(path)), sides)
    c = colour(t, np.tile(a, len(path))) if colour else None
    return mesh(name, p.reshape(-1, 3), grid_faces(len(path), sides, True), mat, c)


def copy(o, location, yaw=0.0, tilt=(0.0, 0.0), scale=1.0):
    c = o.copy()
    bpy.context.collection.objects.link(c)
    s = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
    c.matrix_world = (
        Matrix.Translation(Vector(location))
        @ Matrix.Rotation(tilt[0], 4, "X") @ Matrix.Rotation(tilt[1], 4, "Y")
        @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Diagonal((*s, 1))
    )
    return c


def discard(*objects):
    for o in objects:
        bpy.data.objects.remove(o)


# ---------------------------------------------------------------- scene


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.use_denoising = True
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.max_bounces = 10
    s.cycles.transparent_max_bounces = 12
    s.cycles.film_transparent_glass = False
    s.cycles.sample_clamp_indirect = 4
    s.render.film_transparent = True
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.view_settings.view_transform = "Standard"
    s.view_settings.look = "Medium High Contrast"
    s.view_settings.exposure = -0.25
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (1, 0.97, 0.93, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55


def light(location, size, power, colour=(1, 1, 1), target=(0, 0, 0)):
    d = bpy.data.lights.new("area", "AREA")
    d.size, d.energy, d.color = size, power, colour
    o = bpy.data.objects.new("area", d)
    bpy.context.collection.objects.link(o)
    o.location = location
    o.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    return o


def studio(elevation=62, width=2.3, target=(0, 0, 0), ground=True, plain_reflections=False):
    """Orthographic camera `elevation` degrees above the table, framing `width` units."""
    if plain_reflections:  # only the lamps show in glass, not the whole bright room
        bpy.context.scene.world.cycles_visibility.glossy = False
    c = bpy.data.cameras.new("cam")
    c.type, c.ortho_scale = "ORTHO", width
    o = bpy.data.objects.new("cam", c)
    bpy.context.collection.objects.link(o)
    e = math.radians(elevation)
    t = Vector(target)
    o.location = t + Vector((0, -math.cos(e), math.sin(e))) * 10
    o.rotation_euler = (t - o.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = o
    light((-2.4, 2.4, 3.8), 2.4, 230, (1, 0.95, 0.88), target)
    light((3.2, -1.8, 3.4), 3.0, 60, (0.94, 0.97, 1), target)
    if ground:
        bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, -0.002))
        bpy.context.object.is_shadow_catcher = True
        bpy.context.object.name = "ground"


def render(path, size=960, samples=96):
    s = bpy.context.scene
    s.render.resolution_x = s.render.resolution_y = size
    s.cycles.samples = samples
    s.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def limit_threads(count):
    s = bpy.context.scene
    s.render.threads_mode, s.render.threads = "FIXED", count
