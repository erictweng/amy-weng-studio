"""Her building with its hinges, for the model page (site/model): click to open, click again to close.

    blender -b 3d/hero_film.blend --python 3d/scripts/export_building_rig.py

Writes site/model/assets/building_rig.glb: the 38 foam-board panels of the cousin's model, unjoined, under three
chained hinge nodes (hinge_A > hinge_B > hinge_C, from build_model.py), exported with every hinge at 0 deg (the
"closed" pose: the facade folded out flat to the right, as in the photo). The page poses them itself; the film's
end pose, which the page shows at rest, is hinge (A, B, C) = (-90, 90, 35) deg about the vertical.
Never saves the .blend. Units stay Blender's (the page scales the root x100 like the other GLBs).
"""
import bpy, math, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), ".."))
OUT = os.path.join(ROOT, "site", "model", "assets", "building_rig.glb")
sc = bpy.context.scene
sc.frame_set(600)
H = [bpy.data.objects[n] for n in ("hinge_A", "hinge_B", "hinge_C")]
for h in H:
    if h.animation_data: h.animation_data.action = None    # drop the film's keys; export the rest (0 deg) pose
    h.rotation_euler = (0, 0, 0)
bpy.context.view_layer.update()

model = [o for o in bpy.data.objects if any(c.name == "Model" for c in o.users_collection) and o.type == "MESH"]
for o in bpy.context.selected_objects: o.select_set(False)
for o in model + H:
    o.hide_set(False); o.hide_viewport = False; o.select_set(True)
bpy.context.view_layer.objects.active = H[0]
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_normals=True, export_texcoords=False, export_materials="NONE", export_animations=False,
                          export_extras=False)
print("RIG", OUT, len(model), "panels;", {h.name: len([c for c in h.children if c.type == "MESH"]) for h in H})
