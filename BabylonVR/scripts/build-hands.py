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
import bmesh
import bpy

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
body.data.materials.clear()
body.data.materials.append(skin)
for p in body.data.polygons:
    p.material_index = 0
bpy.context.view_layer.objects.active = body
sub = next(m for m in body.modifiers if m.type == "SUBSURF")
sub.levels = 1
bpy.ops.object.modifier_move_to_index(modifier=sub.name, index=0)
bpy.ops.object.modifier_apply(modifier=sub.name)
for p in body.data.polygons:
    p.use_smooth = True
body.name = "Body"

# ---- the mesh and its skeleton only
for o in list(bpy.data.objects):
    if o not in (arm, body):
        bpy.data.objects.remove(o)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_skins=True, export_animations=False, export_morph=False,
                          export_materials="EXPORT", export_yup=True, export_texcoords=False, export_normals=True)
print("wrote", OUT, os.path.getsize(OUT), "bytes,", len(body.data.vertices), "vertices")
# (then, to pack it small: node scripts/pack-models.mjs src/castaway/assets/hands/hands.glb)
