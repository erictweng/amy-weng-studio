"""Share of the frame each thing covers (ray cast on a 96x60 grid). Replaces eyeballing band %."""
import bpy, collections
sc=bpy.context.scene; cam=sc.camera
def cls(n):
    if n.startswith(("hot_apple",)): return "HOT tree"
    if n.startswith(("hot_bush","hot_flower")): return "HOT bush"
    if n=="hot_rock": return "HOT rock"
    if n in ("water",): return "water"
    if n=="ground": return "ground"
    if n.startswith("rock_"): return "rocks"
    if n.startswith(("cliff","ledge_","edge_rock","boulder_","buttress_","edge_spur_")): return "cliff"
    if n.startswith("tree"): return "trees"
    if n.startswith("bush"): return "bushes"
    if n.startswith("bark"): return "bark"
    if n in {o.name for o in bpy.data.collections["Model"].objects}: return "building"
    return "other:"+n
for f in (336,384,432,480,528,576,600):
    sc.frame_set(f); dg=bpy.context.evaluated_depsgraph_get()
    tr,br,bl,tl=[cam.matrix_world@p for p in cam.data.view_frame(scene=sc)]; o=cam.matrix_world.translation
    c=collections.Counter(); N=0
    for j in range(60):
        for i in range(96):
            u,v=(i+.5)/96,(j+.5)/60; p=bl+(br-bl)*u+(tl-bl)*v
            hit,loc,nrm,idx,ob,_=sc.ray_cast(dg,o,(p-o).normalized()); N+=1
            c[cls(ob.parent.name if ob and ob.parent and ob.parent.name.startswith("tree") else ob.name) if hit else "sky"]+=1
    print(f"BANDS f{f}: "+", ".join(f"{k} {100*v/N:.0f}%" for k,v in c.most_common()))
