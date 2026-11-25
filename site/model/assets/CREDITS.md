# Third-party assets on the model page

Poly Haven (polyhaven.com), all CC0:
- Rock scans: coastal_cliff_04, namaqualand_cliff_02, rock_face_01, rock_face_02, coast_rocks_05 -> `rocks/scan_*.glb`
- Driftwood: dead_tree_trunk, dry_branches_medium_01 -> `rocks/drift_*.glb`
- Plants (rendered to cards in Blender): grass_medium_02, searsia_lucida -> `tex/plants.webp`
- Ground textures: ganges_river_pebbles, cliff_side, grass_ground, withered_grass -> `tex/p_*.jpg`
- Dirt (flat layout): dry_ground_rocks -> `tex/dirt.jpg`, `tex/dirt_n.jpg` (2k originals in `3d/polyhaven/`, flattened by `tools/dirt_tex.py`)
- Building painted wood: blue_painted_planks -> `tex/wood_d.jpg`, `tex/wood_n.jpg` (2k originals in `3d/polyhaven/`, `tools/wood_tex.py`)
- Sky: evening_road_01_puresky -> `tex/sky_evening.jpg`, `tex/sky_env.png`

three.js examples (MIT): waternormals.jpg -> `tex/water_n.jpg`

`backdrop_headland.jpg` (only loaded with `?backdrop=1`) is Eric's reference photo of Portland Head Light with the tower painted
out. Its copyright has not been checked: clear it, or swap in a licensed / own photo, before the backdrop variant goes public.

Artlist (Eric's AI Suite, Z-Image Turbo): painted grass `tex/grass_paint_{a,b}.jpg` (originals + prompt in `3d/artlist/grass_paint_*`, made tileable by `tools/grass_tex.py`).
