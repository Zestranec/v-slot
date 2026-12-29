"""Relief of the dragon's skin, sculpted in Blender: art/dragon-relief.webp.

Three grey maps below each other: big scales, small scales (height), light that
reaches the skin (ambient occlusion). The scales are cells in the space around the body, so they
have no seams and no stretching; every one rises towards its rear edge.

  uv venv -p 3.13 /tmp/blender && uv pip install -p /tmp/blender/bin/python bpy==5.2.6 pillow
  DRAGON_RAW=1 node src/games/dragon3d/tools/prepare-model.mjs /tmp/raw.glb
  /tmp/blender/bin/python src/games/dragon3d/tools/relief.py /tmp/raw.glb src/games/dragon3d/art/dragon-relief.webp
"""
import sys

import bpy  # first: it brings bmesh
import bmesh
import numpy as np
from PIL import Image

RAW, OUT = sys.argv[1:3]
SIZE = (2048, 2560)
PAINTED = 1024 / 1280  # rows below hold horns, spikes and throat plates: many parts share them
# size of a scale in model units, how much longer than wide it is, random placing
BIG, SMALL = (0.68, 1.3, 0.7), (0.42, 1.25, 0.8)
AO_REACH = 2.2
COPIES = ('flyarm', 'flyshoulder', 'flyfinger', 'finger007', 'finger008', 'finger009', 'finger010', 'leg_finger007', 'leg_finger008', 'leg_finger009', 'leg_finger010')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=RAW)
body = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
for m in list(body.modifiers):
    body.modifiers.remove(m)
body.parent = None
body.matrix_world.identity()
for o in list(bpy.data.objects):
    if o is not body:
        bpy.data.objects.remove(o)

# parts that lie on another part's piece of the atlas do not take part
names = [g.name.replace('.', '') for g in body.vertex_groups]
bm = bmesh.new()
bm.from_mesh(body.data)
deform, uv = bm.verts.layers.deform.active, bm.loops.layers.uv.active
copied = {i for i, n in enumerate(names) if n.startswith(COPIES)}
extra = [f for f in bm.faces
         if all(l[uv].uv.y < 1 - PAINTED for l in f.loops)
         or sum(w for v in f.verts for g, w in v[deform].items() if g in copied) > 1.5]
bmesh.ops.delete(bm, geom=extra, context='FACES')
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-3)
# a smooth body: the AO shows the folds, not the triangles
for f in bm.faces:
    f.smooth = True
bm.to_mesh(body.data)
xs = [f.calc_center_median().x for f in bm.faces]
print('faces', len(xs), 'left', sum(x > 0 for x in xs), 'box', body.dimensions[:])
bm.free()

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.render.bake.margin = 12
material = bpy.data.materials.new('relief')
material.use_nodes = True
body.data.materials.clear()
body.data.materials.append(material)
for p in body.data.polygons:
    p.material_index = 0
nodes, links = material.node_tree.nodes, material.node_tree.links
nodes.clear()


def node(kind, **values):
    n = nodes.new(kind)
    for k, v in values.items():
        if k.startswith('in_'):
            n.inputs[int(k[3:])].default_value = v
        else:
            setattr(n, k, v)
    return n


def math(op, a, b=0.0, c=0.0):
    n = node('ShaderNodeMath', operation=op)
    for i, x in enumerate((a, b, c)):
        if hasattr(x, 'links'):
            links.new(x, n.inputs[i])
        else:
            n.inputs[i].default_value = x
    return n.outputs[0]


def step(x, a, b):
    n = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    links.new(x, n.inputs['Value'])
    n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = a, b
    return n.outputs['Result']


def mirrored():
    """Both sides share the atlas: x counts from the middle."""
    split, join = node('ShaderNodeSeparateXYZ'), node('ShaderNodeCombineXYZ')
    links.new(node('ShaderNodeNewGeometry').outputs['Position'], split.inputs[0])
    links.new(math('ABSOLUTE', split.outputs[0]), join.inputs[0])
    links.new(split.outputs[1], join.inputs[1])
    links.new(split.outputs[2], join.inputs[2])
    return join.outputs[0]


def scales(size, long, random):
    """Height of overlapping scales; Blender's +y = towards the tail."""
    grid = node('ShaderNodeMapping')
    links.new(mirrored(), grid.inputs[0])
    grid.inputs['Scale'].default_value = (1 / size, 1 / size / long, 1 / size)
    near = node('ShaderNodeTexVoronoi', feature='F1')
    edge = node('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
    for v in (near, edge):
        links.new(grid.outputs[0], v.inputs['Vector'])
        v.inputs['Scale'].default_value = 1
        v.inputs['Randomness'].default_value = random
    away = node('ShaderNodeVectorMath', operation='SUBTRACT')
    links.new(grid.outputs[0], away.inputs[0])
    links.new(near.outputs['Position'], away.inputs[1])
    back = node('ShaderNodeSeparateXYZ')
    links.new(away.outputs[0], back.inputs[0])
    tilt = step(back.outputs[1], -0.6, 0.55)
    dome = math('SUBTRACT', 1.0, math('POWER', near.outputs['Distance'], 2.0))
    groove = step(edge.outputs['Distance'], 0.0, 0.1)
    return math('MULTIPLY', groove, math('ADD', math('MULTIPLY', dome, 0.55), math('MULTIPLY', tilt, 0.45)))


image = bpy.data.images.new('bake', *SIZE, float_buffer=True, is_data=True)
target = node('ShaderNodeTexImage', image=image)
out, glow = node('ShaderNodeOutputMaterial'), node('ShaderNodeEmission')
links.new(glow.outputs[0], out.inputs[0])
nodes.active = target
bpy.context.view_layer.objects.active = body
body.select_set(True)


def bake(source, samples):
    links.new(source, glow.inputs[0])
    scene.cycles.samples = samples
    bpy.ops.object.bake(type='EMIT')
    px = np.empty(SIZE[0] * SIZE[1] * 4, np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(SIZE[1], SIZE[0], 4)[::-1, :, 0].copy()


ao = node('ShaderNodeAmbientOcclusion', samples=16)
ao.inputs['Distance'].default_value = AO_REACH
layers = [bake(scales(*BIG), 4), bake(scales(*SMALL), 4), bake(ao.outputs['AO'], 12)]
Image.fromarray((np.clip(np.concatenate(layers), 0, 1) * 255).astype(np.uint8)).save(OUT, quality=86, method=6)
