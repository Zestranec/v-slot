"""Sculpts the dragon's head in Blender → art/dragon-head.json + dragon-head-{color,glow,normal,rough}.webp.

  uv venv -p 3.13 /tmp/blender && uv pip install -p /tmp/blender/bin/python bpy==5.2.6 pillow scikit-image scipy
  /tmp/blender/bin/python src/games/dragon3d/tools/head/build.py src/games/dragon3d/art

clay.py = distance fields, shape.py = the forms, paint.py = scales and colours.
Only one half is built; model/head.mjs mirrors it onto the skeleton. Then run `npm run dragon3d:model`.
"""
import json
import os
import sys

import bpy  # first: it brings bmesh
import bmesh
import numpy as np
from PIL import Image
from skimage.measure import marching_cubes

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shape  # noqa: E402
from paint import paint  # noqa: E402

OUT = sys.argv[1]
VOXEL = float(os.environ.get('VOXEL', 0.032))
SIZE = 1024  # px of one part; the two stand side by side
FACES = {'head': 12800, 'jaw': 5900}

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.bake.margin = 8
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.09
    scene.render.bake.max_ray_distance = 0.22
    return scene


scene = reset_scene()


def make(name, points, faces):
    m = bpy.data.meshes.new(name)
    m.from_pydata(points, [], faces)
    m.shade_smooth()
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    return o


def attribute(o, name, values):
    a = o.data.attributes.new(name, 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.c_[values, np.ones(len(values))].astype(np.float32).ravel())


def normals(o):
    n = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get('normal', n)
    return n.reshape(-1, 3)


def select(active, *others):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (active, *others):
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def light_mesh(name, points, faces):
    """Few triangles, cut at the middle, unwrapped."""
    o = make(name + '-low', points, faces)
    select(o)
    m = o.modifiers.new('few', 'DECIMATE')
    m.ratio = FACES[name] / len(faces)
    bpy.ops.object.modifier_apply(modifier='few')
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True, dist=1e-3)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    o.data.shade_smooth()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    return o


def bake(low, high, source):
    """`source` = attribute of the dense mesh, or None for the normal map."""
    material, target = bpy.data.materials.new('low'), bpy.data.images.new('bake', SIZE, SIZE, float_buffer=True, is_data=True)
    material.use_nodes = True
    node = material.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = target
    material.node_tree.nodes.active = node
    low.data.materials.clear()
    low.data.materials.append(material)
    paint_mat = bpy.data.materials.new('high')
    paint_mat.use_nodes = True
    nodes, links = paint_mat.node_tree.nodes, paint_mat.node_tree.links
    if source:
        nodes.clear()
        out, glow = nodes.new('ShaderNodeOutputMaterial'), nodes.new('ShaderNodeEmission')
        links.new(glow.outputs[0], out.inputs[0])
        if source == 'ao':
            ao = nodes.new('ShaderNodeAmbientOcclusion')
            ao.inputs['Distance'].default_value = 1.4
            links.new(ao.outputs['AO'], glow.inputs[0])
        else:
            a = nodes.new('ShaderNodeAttribute')
            a.attribute_name = source
            links.new(a.outputs['Color'], glow.inputs[0])
    high.data.materials.clear()
    high.data.materials.append(paint_mat)
    select(low, high)
    scene.cycles.samples = 24 if source == 'ao' else 4
    bpy.ops.object.bake(type='EMIT' if source else 'NORMAL')
    px = np.empty(SIZE * SIZE * 4, np.float32)
    target.pixels.foreach_get(px)
    return px.reshape(SIZE, SIZE, 4)[::-1, :, :3].copy()


def build(name, sculpt):
    maps = {}
    clay = sculpt(VOXEL)
    points, faces, _, _ = marching_cubes(clay.d, 0)
    points, faces = points * clay.voxel + clay.low, faces[:, ::-1]
    low = light_mesh(name, points, faces)
    color, glow, rough, push = paint(name, points)
    # The smooth reference overlaps every valley. Keep it out of the AO pass.
    base = make(name, points, faces)
    displaced = points + normals(base) * push[:, None]
    bpy.data.objects.remove(base, do_unlink=True)
    high = make(name + '-high', displaced, faces)
    for key, values in (('paint', color), ('shine', glow), ('matt', np.repeat(rough[:, None], 3, 1))):
        attribute(high, key, values)
    print(name, len(faces), '→', len(low.data.polygons))
    occlusion = bake(low, high, 'ao')
    pigment = bake(low, high, 'paint')
    # sRGB pigments. Preserve light transmission at ivory tips in the dark mouth.
    bone = np.clip((pigment[:, :, 1:2] - .44) * 2.8, 0, 1)
    dark = 1 - (.51 - .29 * bone) * (1 - occlusion)
    maps['color'] = pigment * dark
    maps['glow'] = bake(low, high, 'shine')
    maps['rough'] = bake(low, high, 'matt')
    maps['normal'] = bake(low, high, None)
    m = low.data
    uv = m.uv_layers.active.data
    return maps, {
        'frame': shape.FRAMES[name],
        'p': [round(float(c), 4) for v in m.vertices for c in v.co],
        'n': [round(float(c), 4) for v in m.vertices for c in v.normal],
        't': [i for f in m.polygons for i in f.vertices],
        'uv': [round(float(c), 5) for f in m.polygons for i in f.loop_indices for c in (uv[i].uv[0], 1 - uv[i].uv[1])],  # per corner
    }

# Forking after Cycles has created worker threads is unsafe on macOS.
head = build('head', shape.head)
scene = reset_scene()
jaw = build('jaw', shape.jaw)
parts = {'head': head[1], 'jaw': jaw[1]}
for key in head[0]:
    picture = (np.clip(np.concatenate([head[0][key], jaw[0][key]], 1), 0, 1) * 255).astype(np.uint8)
    Image.fromarray(picture if key != 'rough' else picture[..., 0]).save(f'{OUT}/dragon-head-{key}.webp', quality=92, method=6)
with open(f'{OUT}/dragon-head.json', 'w') as f:
    json.dump(parts, f, separators=(',', ':'))
