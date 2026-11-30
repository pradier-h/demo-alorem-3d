"""Exporte le .blend source (retouché à la main) en GLB.

Usage : blender -b --factory-startup -P pipeline/blender_export.py -- <source.blend> <sortie.glb>
"""
import sys

import bpy

SRC, OUT_GLB = sys.argv[sys.argv.index("--") + 1:][:2]

bpy.ops.wm.open_mainfile(filepath=SRC)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format="GLB", export_yup=True, export_apply=True,
                          export_extras=True, export_animations=False, export_cameras=False, export_lights=False)
