"""Prépare l'export CAO (Onshape > STEP > OpenCascade) du P5000 LH 3P pour le web.

Usage : blender -b --factory-startup -P pipeline/blender_prepare.py -- <source.glb> <logo.svg> <sortie.glb> <sortie.blend>

Coordonnées Blender (Z haut, face avant vers -Y). L'export glTF repasse en Y haut, face avant vers +Z.
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

SRC, LOGO, OUT_GLB, OUT_BLEND = sys.argv[sys.argv.index("--") + 1:][:4]

FRONT_Y = -0.553
X_SPLIT = 0.3435
SOCLE_H = 0.07
BAND_Z = (0.58, 0.76)
CABINET_TOP = 0.9
POCKET_Z = (0.9, 1.39)
SCREEN = (-0.1485, 0.1505, 1.3555, 1.5345)
NOZZLES = (1, 2, 3)


def srgb(hex_color):
    def lin(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    h = hex_color.lstrip("#")
    return tuple(lin(int(h[i:i + 2], 16)) for i in (0, 2, 4)) + (1.0,)


def material(name, color, metallic=0.0, roughness=0.5, coat=0.0, emission=None):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = srgb(color)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = coat
    if emission:
        bsdf.inputs["Emission Color"].default_value = srgb(emission[0])
        bsdf.inputs["Emission Strength"].default_value = emission[1]
    return m


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

MAT = {
    "Tole_Blanche": material("Tole_Blanche", "#f2f2ef", roughness=0.32, coat=0.5),
    "Bandeau": material("Bandeau", "#ea2f2c", roughness=0.3, coat=0.6),
    "Inox_Brosse": material("Inox_Brosse", "#d6d8da", metallic=1, roughness=0.3),
    "Socle": material("Socle", "#1b1c1e", roughness=0.6),
    "Joint": material("Joint", "#2a2c2f", roughness=0.6),
    "Plastique_Noir": material("Plastique_Noir", "#151617", roughness=0.45),
    "Support_Pistolet": material("Support_Pistolet", "#26282b", metallic=0.2, roughness=0.45),
    "Pistolet_Capot": material("Pistolet_Capot", "#2fa84f", roughness=0.42, coat=0.3),
    "Pistolet_Bague": material("Pistolet_Bague", "#2fa84f", roughness=0.35),
    "Pistolet_Raccord": material("Pistolet_Raccord", "#b8bcc2", metallic=1, roughness=0.35),
    "Pistolet_Bec": material("Pistolet_Bec", "#c9ccd0", metallic=1, roughness=0.22),
    "Pistolet_Etiquette": material("Pistolet_Etiquette", "#ffffff", roughness=0.5),
    "Acier": material("Acier", "#9a9fa6", metallic=1, roughness=0.3),
    "Ecran_LCD": material("Ecran_LCD", "#0b1410", roughness=0.2, emission=("#0b1410", 1.0)),
    "Ecran_Cadre": material("Ecran_Cadre", "#0c0c0d", roughness=0.15, coat=1.0),
    "Etiquette_Produit": material("Etiquette_Produit", "#ffffff", roughness=0.4),
    "Logo_Rouge": material("Logo_Rouge", "#e8312b", roughness=0.35, coat=0.6),
    "Logo_Noir": material("Logo_Noir", "#231f20", roughness=0.35, coat=0.6),
    "Logo_Blanc": material("Logo_Blanc", "#ffffff", roughness=0.35, coat=0.6),
    "AU_Rouge": material("AU_Rouge", "#d0161b", roughness=0.28, coat=0.8),
    "AU_Jaune": material("AU_Jaune", "#f5c400", roughness=0.4),
    "LED_Verte": material("LED_Verte", "#20e070", roughness=0.3, emission=("#20e070", 6.0)),
}


def set_materials(obj, names):
    slots = obj.data.materials
    for i, n in enumerate(names):
        if i < len(slots):
            slots[i] = MAT[n]
        else:
            slots.append(MAT[n])


def select_only(objs, active):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def world_bounds(obj):
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    return (Vector(tuple(min(p[i] for p in pts) for i in range(3))),
            Vector(tuple(max(p[i] for p in pts) for i in range(3))))


def smooth_by_angle(obj, degrees=30):
    select_only([obj], obj)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(degrees))


def new_mesh_object(name, bm, mats, parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    set_materials(obj, mats)
    obj.parent = parent
    return obj


def front_quad(name, x0, x1, z0, z1, y, mat, uv=False, parent=None, radius=0.0):
    steps = 6 if radius else 1
    corners = ((x1 - radius, z0 + radius, -90), (x1 - radius, z1 - radius, 0), (x0 + radius, z1 - radius, 90), (x0 + radius, z0 + radius, 180))
    outline = []
    for cx, cz, start in corners:
        for k in range(steps if radius else 1):
            a = math.radians(start + 90 * k / (steps - 1 if radius else 1))
            outline.append((cx + radius * math.cos(a), cz + radius * math.sin(a)))
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x, y, z)) for x, z in outline])
    if uv:
        layer = bm.loops.layers.uv.new("UVMap")
        for loop in face.loops:
            loop[layer].uv = ((loop.vert.co.x - x0) / (x1 - x0), (loop.vert.co.z - z0) / (z1 - z0))
    return new_mesh_object(name, bm, [mat], parent)


def box(name, x, y, z, mat, bevel=0.0, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(x[1] - x[0], y[1] - y[0], z[1] - z[0]), verts=bm.verts)
    bmesh.ops.translate(bm, vec=((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=3, affect="EDGES", profile=0.5)
    obj = new_mesh_object(name, bm, [mat], parent)
    smooth_by_angle(obj)
    return obj


def empty(name, location, parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.05
    obj.location = location
    obj.parent = parent
    bpy.context.scene.collection.objects.link(obj)
    return obj


for o in bpy.context.scene.objects:
    select_only([o], o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# --- Carrosserie : soudure des faces CAO, découpe socle/bandeau, matériaux par zone ---
body = bpy.data.objects["P5000LH-3P-1-solid1"]
body.name = body.data.name = "Carrosserie"
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
for z in (SOCLE_H, *BAND_Z):
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1))
BODY_MATS = ["Tole_Blanche", "Bandeau", "Inox_Brosse", "Socle", "Joint", "Plastique_Noir"]
slot = {n: i for i, n in enumerate(BODY_MATS)}
pockets = [(0.501 + 0.1555 * k - 0.002, 0.605 + 0.1555 * k + 0.002) for k in range(3)]


def body_zone(face):
    c, n = face.calc_center_median(), face.normal
    if face.material_index in (1, 2):
        return "Plastique_Noir"
    if c.z < SOCLE_H:
        return "Socle"
    in_column = c.x > X_SPLIT
    in_groove = FRONT_Y + 0.0005 < c.y < -0.5405 and c.x > 0.335 and (abs(n.x) > 0.9 or abs(n.y) > 0.9)
    in_pocket = (POCKET_Z[0] < c.z < POCKET_Z[1] and FRONT_Y + 0.0005 < c.y < -0.29
                 and any(a < c.x < b for a, b in pockets))
    if in_groove or in_pocket:
        return "Joint"
    column_side_in_recess = abs(c.x - 0.341) < 0.002 and n.x < -0.9 and CABINET_TOP < c.z < 1.3
    if in_column or column_side_in_recess:
        return "Inox_Brosse"
    if c.z < CABINET_TOP and BAND_Z[0] < c.z < BAND_Z[1]:
        return "Bandeau"
    return "Tole_Blanche"


zones = [slot[body_zone(f)] for f in bm.faces]
for f, z in zip(bm.faces, zones):
    f.material_index = z
bm.to_mesh(body.data)
bm.free()
set_materials(body, BODY_MATS)
select_only([body], body)
bpy.ops.mesh.customdata_custom_splitnormals_clear()
smooth_by_angle(body)

# --- Pistolets : un objet par pistolet, origine au raccord du flexible ---
NOZZLE_REMAP = {None: "Pistolet_Capot", "mat_0": "Pistolet_Bague", "mat_1": "Pistolet_Raccord",
                "mat_2": "Acier", "mat_3": "Pistolet_Bec", "mat_4": "Pistolet_Etiquette"}
SMALL_PARTS = {1: "Acier", 2: "Acier", 3: "Acier", 4: "Pistolet_Raccord", 5: "Pistolet_Raccord", 6: "Pistolet_Raccord"}
hose_anchors = {}
for n in NOZZLES:
    main = bpy.data.objects[f"F00603060-{n}-solid7"]
    names = [s.material.name if s.material else None for s in main.material_slots]
    set_materials(main, [NOZZLE_REMAP[k] for k in names])
    parts = []
    for i, mat_name in SMALL_PARTS.items():
        part = bpy.data.objects[f"F00603060-{n}-solid{i}"]
        set_materials(part, [mat_name])
        parts.append(part)
    lo, hi = world_bounds(main)
    collar_lo, collar_hi = world_bounds(bpy.data.objects[f"F00603060-{n}-solid6"])
    select_only(parts + [main], main)
    bpy.ops.object.join()
    main.name = main.data.name = f"Pistolet_{n}_Geo"
    attach = Vector(((collar_lo.x + collar_hi.x) / 2, (collar_lo.y + collar_hi.y) / 2, lo.z))
    bpy.context.scene.cursor.location = attach
    select_only([main], main)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    main.parent = empty(f"Pistolet_{n}", attach)
    main.location = (0, 0, 0)

    holster_parts = [bpy.data.objects[f"RACCROCHE PISTOLET-{n}-solid{i}"] for i in (1, 2, 3)]
    for p in holster_parts:
        set_materials(p, ["Support_Pistolet"])
    select_only(holster_parts, holster_parts[2])
    bpy.ops.object.join()
    holster_parts[2].name = holster_parts[2].data.name = f"Support_{n}"

    hose = bpy.data.objects[f"FLEXIBLE PISTOLET 2-{n}-solid1"]
    floor_pts = [hose.matrix_world @ v.co for v in hose.data.vertices if v.co.z < 0.1 and v.co.y > -0.59]
    hose_anchors[n] = Vector((sum(p.x for p in floor_pts) / len(floor_pts), FRONT_Y - 0.004,
                              sum(p.z for p in floor_pts) / len(floor_pts)))
    bpy.data.objects.remove(hose)

for n, anchor in hose_anchors.items():
    e = empty(f"Flexible_{n}_Depart", anchor)
    e["longueur"] = 1.7

# --- Habillage : écran, étiquettes produit, logo, obturateurs, options ---
front_quad("Ecran_LCD", *SCREEN, FRONT_Y - 0.0003, "Ecran_LCD", uv=True, radius=0.0095)
for n in NOZZLES:
    a, b = pockets[n - 1]
    cx = (a + b) / 2
    front_quad(f"Etiquette_{n}", cx - 0.05, cx + 0.05, 1.42, 1.56, FRONT_Y - 0.0008, "Etiquette_Produit", uv=True)
    box(f"Obturateur_{n}", (a - 0.004, b + 0.004), (FRONT_Y - 0.003, FRONT_Y + 0.004), (POCKET_Z[0] + 0.003, POCKET_Z[1] - 0.003),
        "Inox_Brosse", bevel=0.002)

au = empty("Option_ArretUrgence", (0.945, -0.42, 1.47))
box("AU_Platine", (0.0, 0.006), (-0.045, 0.045), (-0.045, 0.045), "AU_Jaune", bevel=0.003, parent=au)
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=0.013, radius2=0.013, depth=0.026,
                      matrix=Matrix.Translation((0.019, 0, 0)) @ Matrix.Rotation(math.radians(90), 4, "Y"))
smooth_obj = new_mesh_object("AU_Tige", bm, ["Plastique_Noir"], parent=au)
smooth_by_angle(smooth_obj)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=0.032)
bmesh.ops.scale(bm, vec=(0.45, 1, 1), verts=bm.verts)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x < -0.0001], context="VERTS")
bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0)
bmesh.ops.translate(bm, vec=(0.032, 0, 0), verts=bm.verts)
cap = new_mesh_object("AU_Champignon", bm, ["AU_Rouge"], parent=au)
select_only([cap], cap)
bpy.ops.object.shade_smooth()

badge = empty("Option_Lecteur", (0.409, FRONT_Y, 1.17))
box("Lecteur_Boitier", (-0.045, 0.045), (-0.034, 0.0), (-0.08, 0.08), "Plastique_Noir", bevel=0.008, parent=badge)
box("Lecteur_Ecran", (-0.032, 0.032), (-0.0355, -0.033), (0.012, 0.062), "Ecran_Cadre", bevel=0.002, parent=badge)
box("Lecteur_Zone", (-0.03, 0.03), (-0.0352, -0.033), (-0.062, -0.008), "Joint", bevel=0.004, parent=badge)
box("Lecteur_LED", (-0.004, 0.004), (-0.0365, -0.033), (0.068, 0.073), "LED_Verte", parent=badge)

before = set(bpy.data.objects)
bpy.ops.import_curve.svg(filepath=LOGO)
curves = sorted((o for o in bpy.data.objects if o not in before and o.type == "CURVE"), key=lambda o: o.name)
color_map = {"Logo_Rouge": srgb("#e8312b"), "Logo_Noir": srgb("#231f20"), "Logo_Blanc": srgb("#ffffff")}
svg_width = max(world_bounds(c)[1].x for c in curves) - min(world_bounds(c)[0].x for c in curves)
for c in curves:
    c.data.resolution_u = 6
    diffuse = c.data.materials[0].diffuse_color if c.data.materials else (1, 1, 1, 1)
    nearest = min(color_map, key=lambda k: sum((a - b) ** 2 for a, b in zip(color_map[k][:3], diffuse[:3])))
    c.data.materials.clear()
    c.data.materials.append(MAT[nearest])
    if nearest == "Logo_Blanc":
        c.location.z += 0.0003 * svg_width / 0.34
select_only(curves, curves[0])
bpy.ops.object.convert(target="MESH")
bpy.ops.object.join()
logo = bpy.context.view_layer.objects.active
logo.name = logo.data.name = "Logo_Alorem"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
lo, hi = world_bounds(logo)
s = 0.34 / (hi.x - lo.x)
logo.matrix_world = (Matrix.Translation((-0.90, FRONT_Y - 0.0006, 0.13)) @ Matrix.Rotation(math.radians(90), 4, "X")
                     @ Matrix.Scale(s, 4) @ Matrix.Translation((-lo.x, -lo.y, 0)))
select_only([logo], logo)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.context.scene.collection.objects.link(logo)
for coll in [c for c in bpy.data.collections if c.name.startswith("logo")]:
    bpy.data.collections.remove(coll)

# --- Centrage sur l'emprise au sol, nettoyage, export ---
offset = Vector((0, -FRONT_Y / 2, 0))
for o in bpy.context.scene.objects:
    if o.parent is None:
        o.location += offset
keep_uv = {"Ecran_LCD"} | {f"Etiquette_{n}" for n in NOZZLES}
for o in bpy.context.scene.objects:
    if o.type == "MESH" and o.name not in keep_uv:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
bpy.data.orphans_purge(do_recursive=True)
bpy.context.scene.cursor.location = (0, 0, 0)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format="GLB", export_yup=True, export_apply=True,
                          export_extras=True, export_animations=False, export_cameras=False, export_lights=False)
print("PREPARE_OK", {o.name: o.type for o in bpy.context.scene.objects})
