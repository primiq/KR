"""Builds the first-person arms (src/castaway/assets/hands/hands.glb) from the artist's Blender file (assets-src/fps-hands.blend).

The game drives the arms the way it drives Bora's (net/bora.ts armData / makeBoraArm): it cuts each forearm and hand out of
the mesh by bone weight and lines every bone up with a joint of the game's own hand rig. So this:
 - renames the bones the arm needs to Bora's names (DEF-forearmR, DEF-forearmR001, DEF-handR, DEF-f_index01R, DEF-thumb01R...),
 - folds the palm bones (palm_index, palm_middle...) into the hand, as Bora's rig has none,
 - moves the wrist twist bone (which starts at the wrist here) to the middle of the forearm, where Bora's starts,
 - drops the upper arms and shoulders (only a little above the elbow is kept: the game cuts the arm there itself),
 - bakes the subdivision in (level 1, in the rest pose: the weights are carried over), one skin material for the whole mesh,
 - writes a GLB with the mesh and its skeleton only.
Run (needs Blender's Python module: pip install bpy):  python -I scripts/build-hands.py
The output is committed, so the game's build does not need this step.
"""
import os
import sys
import bpy  # (before bmesh: the module comes with it)
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "assets-src", "fps-hands.blend")
OUT = os.path.join(ROOT, "src", "castaway", "assets", "hands", "hands.glb")

bpy.ops.wm.open_mainfile(filepath=SRC)
arm = bpy.data.objects["basicRig"]
body = bpy.data.objects["basicRig:Body"]

# ---- the palm bones' weights go to the hand
for s in ("L", "R"):
    hand = body.vertex_groups[f"hand.{s}"]
    palms = [body.vertex_groups[f"palm_{f}.{s}"] for f in ("index", "middle", "ring", "pinky")]
    for v in body.data.vertices:
        w = 0.0
        for g in v.groups:
            if any(g.group == p.index for p in palms):
                w += g.weight
        if w > 0:
            hand.add([v.index], w, "ADD")
    for p in palms:
        body.vertex_groups.remove(p)

# ---- the twist bone from the middle of the forearm to the wrist, under the forearm; then Bora's names
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm.data.edit_bones
for s in ("L", "R"):
    fa, tw = eb[f"forearm.{s}"], eb[f"forearm.{s}.001"]
    tw.head = (fa.head + fa.tail) / 2
    tw.tail = fa.tail.copy()
    tw.roll = fa.roll
    tw.parent = fa
bpy.ops.object.mode_set(mode="OBJECT")
for s in ("L", "R"):
    names = {f"forearm.{s}": f"DEF-forearm{s}", f"forearm.{s}.001": f"DEF-forearm{s}001", f"hand.{s}": f"DEF-hand{s}"}
    for f in ("thumb", "f_index", "f_middle", "f_ring", "f_pinky"):
        for k in ("01", "02", "03"):
            names[f"{f}.{k}.{s}"] = f"DEF-{f}{k}{s}"
    for a, b in names.items():
        arm.data.bones[a].name = b           # (renaming a bone renames its vertex group too)
        if a in body.vertex_groups:
            body.vertex_groups[a].name = b

# ---- only the forearms and hands are drawn: the rest of the mesh (upper arms, shoulders) is cut off below the elbow's ring
keep = {g.index for g in body.vertex_groups if g.name.startswith("DEF-")}
bm = bmesh.new()
bm.from_mesh(body.data)
deform = bm.verts.layers.deform.active
gone = [v for v in bm.verts if sum(w for g, w in v[deform].items() if g in keep) < 0.2]
bmesh.ops.delete(bm, geom=gone, context="VERTS")
bm.to_mesh(body.data)
bm.free()

# ---- one skin material, the subdivision baked in
skin = bpy.data.materials["basicRig:Skin.001"]
skin.name = "Skin"
nail_slot = body.data.materials.find("basicRig:Skin")
bpy.context.view_layer.objects.active = body
sub = next(m for m in body.modifiers if m.type == "SUBSURF")
sub.levels = 1
bpy.ops.object.modifier_move_to_index(modifier=sub.name, index=0)
bpy.ops.object.modifier_apply(modifier=sub.name)
# (the artist's second skin material marks the fingernails: noted for scripts/build-hand-skin.py)
nail = [p.material_index == nail_slot for p in body.data.polygons]
body.data.materials.clear()
body.data.materials.append(skin)
for p in body.data.polygons:
    p.material_index = 0
    p.use_smooth = True
body.name = "Body"

# ---- texture coordinates for the painted skin: the artist's cuts (each finger split along its sides), laid out again with
#      as little stretching as possible. The right arm (x < 0) is laid out, the left copies it from its mirror image, so one
#      set of pictures serves both
me = body.data
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.select_all(action="SELECT")
bpy.ops.uv.seams_from_islands()
bpy.ops.object.mode_set(mode="OBJECT")
for p in me.polygons:
    p.select = p.center.x < 0
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.004)
bpy.ops.uv.minimize_stretch(iterations=60)
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(rotate=True, margin=0.008, shape_method="CONCAVE")
bpy.ops.object.mode_set(mode="OBJECT")
uv = me.uv_layers[0].data
right = [p for p in me.polygons if p.center.x < 0]
# (the hand gets most of the picture, the forearm, further from the eye and plainer, a strip beside it)
link = list(range(len(me.loops)))
def root(a):
    while link[a] != a:
        link[a] = link[link[a]]
        a = link[a]
    return a
at = {}
for p in right:
    for li in p.loop_indices:
        link[root(li)] = root(p.loop_indices[0])
        k = (me.loops[li].vertex_index, round(uv[li].uv.x, 5), round(uv[li].uv.y, 5))
        if k in at:
            link[root(li)] = root(at[k])
        at[k] = li
pieces = {}
for p in right:
    for li in p.loop_indices:
        pieces.setdefault(root(li), []).append(li)
size = sorted(pieces.values(), key=len, reverse=True)
print("pieces", [len(q) for q in size])
for q, (x0, y0, x1, y1) in zip(size, ((0.008, 0.008, 0.66, 0.992), (0.67, 0.3, 0.992, 0.992))):
    P = np.array([uv[li].uv[:] for li in q])
    lo, hi = P.min(0), P.max(0)
    k = min((x1 - x0) / (hi[0] - lo[0]), (y1 - y0) / (hi[1] - lo[1]))
    for li, c in zip(q, (P - lo) * k + (x0, y0)):
        uv[li].uv = c
tree = KDTree(len(right))
for i, p in enumerate(right):
    tree.insert(Vector((-p.center.x, p.center.y, p.center.z)), i)
tree.balance()
for p in me.polygons:
    if p.center.x < 0:
        continue
    q = right[tree.find(p.center)[1]]
    for li in p.loop_indices:
        v = me.vertices[me.loops[li].vertex_index].co
        m = Vector((-v.x, v.y, v.z))
        uv[li].uv = uv[min(q.loop_indices, key=lambda k: (me.vertices[me.loops[k].vertex_index].co - m).length)].uv

# ---- for the skin painter (scripts/build-hand-skin.py): the right arm in its rest pose
if "--rest" in sys.argv:
    me.calc_loop_triangles()
    keep = [t for t in me.loop_triangles if me.polygons[t.polygon_index].center.x < 0]
    loops = np.array([t.loops[:] for t in keep])
    vi = np.array([l.vertex_index for l in me.loops])[loops]
    names = [g.name for g in body.vertex_groups]
    W = np.zeros((len(me.vertices), len(names)), np.float32)
    for v in me.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    bones = {b.name: [list(b.head_local), list(b.tail_local)] for b in arm.data.bones if b.name.endswith(("R", "R001"))}
    np.savez(sys.argv[sys.argv.index("--rest") + 1], pos=np.array([v.co[:] for v in me.vertices]), nor=np.array([v.normal[:] for v in me.vertices]), tri=vi,
             uv=np.array([l.uv[:] for l in uv])[loops], nail=np.array([nail[t.polygon_index] for t in keep]),
             W=W, names=names, bone=list(bones), head=np.array([b[0] for b in bones.values()]), tail=np.array([b[1] for b in bones.values()]))

# ---- the mesh and its skeleton only
for o in list(bpy.data.objects):
    if o not in (arm, body):
        bpy.data.objects.remove(o)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_skins=True, export_animations=False, export_morph=False,
                          export_materials="EXPORT", export_yup=True, export_texcoords=True, export_normals=True)
print("wrote", OUT, os.path.getsize(OUT), "bytes,", len(body.data.vertices), "vertices")
# (then, to pack it small: node scripts/pack-models.mjs src/castaway/assets/hands/hands.glb)
