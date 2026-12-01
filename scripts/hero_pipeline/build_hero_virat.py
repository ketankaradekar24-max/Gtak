#!/usr/bin/env python3
"""
Phase 2 Hero Assembly & GLB Exporter.
Builds hero_virat.blend and exports public/assets/models/hero_virat.glb.
"""

import os
import sys
import bpy
import bmesh

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from hero_materials import build_all_materials
from hero_geometry import build_all_hero_meshes
from hero_rig_morphs import build_humanoid_armature, bind_all_meshes_to_armature, add_facial_morph_targets, build_nla_animations

ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "../.."))
BLEND_OUT = os.path.join(ROOT_DIR, "assets_src/hero_virat/hero_virat.blend")
GLB_OUT = os.path.join(ROOT_DIR, "public/assets/models/hero_virat.glb")
os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def sanitize_ngons_for_tangents(objs):
    for obj in objs.values():
        if obj.type != "MESH":
            continue
        has_ngon = any(len(p.vertices) > 4 for p in obj.data.polygons)
        if has_ngon:
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            ngons = [f for f in bm.faces if len(f.verts) > 4]
            if ngons:
                bmesh.ops.triangulate(bm, faces=ngons)
            bm.to_mesh(obj.data)
            bm.free()
            obj.data.update()


def main():
    clear_scene()
    col = bpy.context.scene.collection

    mats = build_all_materials()
    objs = build_all_hero_meshes(mats, col)
    sanitize_ngons_for_tangents(objs)

    arm_obj = build_humanoid_armature(col)
    bind_all_meshes_to_armature(objs, arm_obj)
    add_facial_morph_targets(objs)
    build_nla_animations(arm_obj)

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED_BLEND: {BLEND_OUT}")

    # Export binary glTF 2.0 (.glb) with NLA animations, shape keys, normals & tangents
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_skins=True,
        export_all_influences=False,
        export_morph=True,
        export_morph_normal=True,
        export_morph_tangent=False,
        export_animations=True,
        export_nla_strips=True,
        export_frame_range=True,
        export_def_bones=False,
    )
    size_mb = os.path.getsize(GLB_OUT) / (1024.0 * 1024.0)
    total_verts = sum(len(o.data.vertices) for o in objs.values())
    total_polys = sum(len(o.data.polygons) for o in objs.values())
    print(f"EXPORTED_GLB: {GLB_OUT} ({size_mb:.2f} MB) | meshes={len(objs)} verts={total_verts} polys={total_polys} bones={len(arm_obj.data.bones)}")


if __name__ == "__main__":
    main()
