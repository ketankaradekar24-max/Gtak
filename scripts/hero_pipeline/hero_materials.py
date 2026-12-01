#!/usr/bin/env python3
"""
Phase 2 Hero PBR Materials Builder (Blender 3.4.1 + glTF 2.0 compatible).
"""

import os
import bpy

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
TEX_DIR = os.path.join(ROOT_DIR, "assets_src/hero_virat/textures")

_IMG_CACHE = {}


def load_image(filename: str, colorspace: str = "sRGB"):
    key = (filename, colorspace)
    if key in _IMG_CACHE:
        return _IMG_CACHE[key]
    path = os.path.join(TEX_DIR, filename)
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = colorspace
    _IMG_CACHE[key] = img
    return img


def make_pbr_material(
    name: str,
    base_color=(0.5, 0.5, 0.5, 1.0),
    albedo_tex=None,
    normal_tex=None,
    normal_strength=1.0,
    roughness=0.5,
    roughness_tex=None,
    metallic=0.0,
    specular=0.5,
    subsurface=0.0,
    subsurface_color=(0.85, 0.42, 0.28, 1.0),
    uv_scale=(1.0, 1.0),
    use_alpha_clip=False,
    alpha_threshold=0.38,
    double_sided=False,
):
    if name in bpy.data.materials:
        bpy.data.materials.remove(bpy.data.materials[name], do_unlink=True)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (220, 0)
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = specular
    if subsurface > 0.0 and "Subsurface" in bsdf.inputs:
        bsdf.inputs["Subsurface"].default_value = subsurface
        if "Subsurface Color" in bsdf.inputs:
            bsdf.inputs["Subsurface Color"].default_value = subsurface_color
        if "Subsurface Radius" in bsdf.inputs:
            bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.42, 0.25)

    # Optional UV mapping node
    texcoord = None
    mapping = None
    if uv_scale != (1.0, 1.0):
        texcoord = nodes.new("ShaderNodeTexCoord")
        texcoord.location = (-580, 0)
        mapping = nodes.new("ShaderNodeMapping")
        mapping.location = (-400, 0)
        mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        links.new(texcoord.outputs["UV"], mapping.inputs["Vector"])

    def wire_uv(tex_node):
        if mapping is not None:
            links.new(mapping.outputs["Vector"], tex_node.inputs["Vector"])

    if albedo_tex:
        tex = nodes.new("ShaderNodeTexImage")
        tex.location = (-160, 220)
        tex.image = load_image(albedo_tex, "sRGB")
        wire_uv(tex)
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if use_alpha_clip:
            mat.blend_method = "CLIP"
            mat.alpha_threshold = alpha_threshold
            links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])

    if roughness_tex:
        rtex = nodes.new("ShaderNodeTexImage")
        rtex.location = (-160, -30)
        rtex.image = load_image(roughness_tex, "Non-Color")
        wire_uv(rtex)
        links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])

    if normal_tex:
        ntex = nodes.new("ShaderNodeTexImage")
        ntex.location = (-280, -280)
        ntex.image = load_image(normal_tex, "Non-Color")
        wire_uv(ntex)
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.location = (0, -280)
        nmap.inputs["Strength"].default_value = normal_strength
        links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def build_all_materials() -> dict:
    mats = {}
    mats["head_skin"] = make_pbr_material(
        "Mat_Hero_HeadSkin",
        albedo_tex="hero_head_albedo.jpg",
        normal_tex="hero_head_normal.jpg",
        normal_strength=0.55,
        roughness_tex="hero_head_roughness.jpg",
        specular=0.42,
        subsurface=0.012,
    )
    mats["body_skin"] = make_pbr_material(
        "Mat_Hero_BodySkin",
        albedo_tex="hero_body_skin_albedo.jpg",
        normal_tex="hero_body_skin_normal.jpg",
        normal_strength=0.40,
        roughness_tex="hero_body_skin_roughness.jpg",
        specular=0.40,
        subsurface=0.010,
    )
    mats["eye"] = make_pbr_material(
        "Mat_Hero_Eye",
        albedo_tex="hero_eye_albedo.jpg",
        roughness=0.07,
        specular=0.85,
    )
    mats["oral_teeth"] = make_pbr_material(
        "Mat_Hero_Teeth",
        base_color=(0.86, 0.83, 0.77, 1.0),
        roughness=0.22,
        specular=0.65,
    )
    mats["oral_gum"] = make_pbr_material(
        "Mat_Hero_OralCavity",
        base_color=(0.24, 0.08, 0.08, 1.0),
        roughness=0.45,
        double_sided=True,
    )
    mats["hair_scalp"] = make_pbr_material(
        "Mat_Hero_HairScalp",
        base_color=(0.012, 0.011, 0.011, 1.0),
        normal_tex="hero_hair_normal.jpg",
        normal_strength=0.45,
        roughness=0.76,
        specular=0.18,
        uv_scale=(2.6, 2.0),
    )
    mats["hair_card"] = make_pbr_material(
        "Mat_Hero_HairCard",
        albedo_tex="hero_hair_albedo.png",
        normal_tex="hero_hair_normal.jpg",
        normal_strength=0.65,
        roughness=0.68,
        specular=0.24,
        use_alpha_clip=True,
        alpha_threshold=0.38,
        double_sided=True,
    )
    mats["beard"] = make_pbr_material(
        "Mat_Hero_Beard",
        base_color=(0.016, 0.014, 0.014, 1.0),
        normal_tex="hero_hair_normal.jpg",
        normal_strength=0.65,
        roughness=0.78,
        specular=0.18,
        uv_scale=(3.5, 3.5),
    )
    mats["jacket"] = make_pbr_material(
        "Mat_Hero_BomberNavy",
        albedo_tex="hero_jacket_albedo.jpg",
        normal_tex="hero_jacket_normal.jpg",
        normal_strength=0.60,
        roughness_tex="hero_jacket_roughness.jpg",
        specular=0.34,
        uv_scale=(5.0, 5.0),
        double_sided=True,
    )
    mats["jacket_rib"] = make_pbr_material(
        "Mat_Hero_BomberRib",
        base_color=(0.018, 0.026, 0.052, 1.0),
        normal_tex="hero_tshirt_normal.jpg",
        normal_strength=1.0,
        roughness=0.78,
        uv_scale=(12.0, 4.0),
        double_sided=True,
    )
    mats["zipper"] = make_pbr_material(
        "Mat_Hero_MetalZipper",
        base_color=(0.20, 0.22, 0.25, 1.0),
        roughness=0.35,
        metallic=0.82,
    )
    mats["tshirt"] = make_pbr_material(
        "Mat_Hero_TShirtGrey",
        albedo_tex="hero_tshirt_albedo.jpg",
        normal_tex="hero_tshirt_normal.jpg",
        normal_strength=0.60,
        roughness=0.84,
        specular=0.22,
        uv_scale=(6.0, 6.0),
    )
    mats["cargo"] = make_pbr_material(
        "Mat_Hero_CargoBlack",
        albedo_tex="hero_cargo_albedo.jpg",
        normal_tex="hero_cargo_normal.jpg",
        normal_strength=0.72,
        roughness_tex="hero_cargo_roughness.jpg",
        specular=0.26,
        uv_scale=(5.5, 5.5),
    )
    mats["backpack"] = make_pbr_material(
        "Mat_Hero_Backpack",
        albedo_tex="hero_backpack_albedo.jpg",
        normal_tex="hero_backpack_normal.jpg",
        normal_strength=0.85,
        roughness=0.68,
        specular=0.30,
        uv_scale=(6.0, 6.0),
    )
    mats["backpack_buckle"] = make_pbr_material(
        "Mat_Hero_BackpackHardware",
        base_color=(0.05, 0.052, 0.058, 1.0),
        roughness=0.38,
        metallic=0.15,
    )
    mats["sneaker_upper"] = make_pbr_material(
        "Mat_Hero_SneakerGrey",
        base_color=(0.62, 0.63, 0.65, 1.0),
        normal_tex="hero_sneaker_normal.jpg",
        normal_strength=0.85,
        roughness=0.68,
        uv_scale=(5.0, 5.0),
    )
    mats["sneaker_white"] = make_pbr_material(
        "Mat_Hero_SneakerWhite",
        base_color=(0.86, 0.87, 0.88, 1.0),
        roughness=0.48,
        specular=0.45,
    )
    mats["sneaker_black"] = make_pbr_material(
        "Mat_Hero_SneakerBlack",
        base_color=(0.045, 0.047, 0.052, 1.0),
        roughness=0.58,
    )
    mats["sneaker_orange"] = make_pbr_material(
        "Mat_Hero_SneakerOrange",
        base_color=(0.82, 0.28, 0.05, 1.0),
        roughness=0.36,
        specular=0.55,
    )
    mats["sneaker_laces"] = make_pbr_material(
        "Mat_Hero_SneakerLaces",
        base_color=(0.76, 0.77, 0.78, 1.0),
        roughness=0.78,
    )
    mats["watch_case"] = make_pbr_material(
        "Mat_Hero_WatchMatteBlack",
        base_color=(0.032, 0.034, 0.038, 1.0),
        roughness=0.34,
        metallic=0.62,
    )
    mats["watch_dial"] = make_pbr_material(
        "Mat_Hero_WatchDial",
        albedo_tex="hero_watch_dial.jpg",
        roughness=0.14,
        specular=0.82,
    )
    mats["bracelet"] = make_pbr_material(
        "Mat_Hero_BraceletLeather",
        base_color=(0.065, 0.045, 0.036, 1.0),
        normal_tex="hero_backpack_normal.jpg",
        normal_strength=0.75,
        roughness=0.55,
        uv_scale=(4.0, 4.0),
    )
    return mats
