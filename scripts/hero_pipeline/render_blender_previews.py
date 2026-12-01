#!/usr/bin/env python3
"""
Blender Cycles Studio Preview & Deformation Validation Renderer.
Renders 9 diagnostic views cleanly within the 4GB RAM budget (22 samples, adaptive sampling).
"""

import os
import math
import shutil
import bpy
from mathutils import Vector, Euler

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
BLEND_IN = os.path.join(ROOT_DIR, "assets_src/hero_virat/hero_virat.blend")
PREVIEW_DIR = os.path.join(ROOT_DIR, "assets_src/hero_virat/previews")
ART_DIR = "/.aistudio/artifacts/brain/97df040e-93b0-498f-a820-b55375c20e11"
os.makedirs(PREVIEW_DIR, exist_ok=True)
os.makedirs(ART_DIR, exist_ok=True)


def setup_studio_scene():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 22
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.04
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 3
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transparent_max_bounces = 6
    scene.cycles.sample_clamp_indirect = 3.0
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2

    scene.view_settings.view_transform = "Filmic"
    scene.view_settings.look = "Medium High Contrast"
    scene.view_settings.exposure = 0.08

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    wnodes = world.node_tree.nodes
    wlinks = world.node_tree.links
    wnodes.clear()
    wout = wnodes.new("ShaderNodeOutputWorld")
    wbg = wnodes.new("ShaderNodeBackground")
    wbg.inputs["Color"].default_value = (0.11, 0.115, 0.128, 1.0)
    wbg.inputs["Strength"].default_value = 0.90
    wlinks.new(wbg.outputs["Background"], wout.inputs["Surface"])

    bpy.ops.mesh.primitive_plane_add(size=10.0, location=(0.0, 0.0, -0.001))
    floor = bpy.context.active_object
    floor.name = "Studio_Floor"
    fmat = bpy.data.materials.new("Studio_Floor_Mat")
    fmat.use_nodes = True
    fbsdf = fmat.node_tree.nodes.get("Principled BSDF")
    fbsdf.inputs["Base Color"].default_value = (0.09, 0.094, 0.102, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.84
    floor.data.materials.append(fmat)

    def add_area_light(name, loc, look_target, energy, size_x, size_y, color):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.shape = "RECTANGLE"
        ldata.size = size_x
        ldata.size_y = size_y
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        direction = Vector(look_target) - lobj.location
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lobj

    add_area_light("Studio_Key", (1.65, -2.35, 2.25), (0.0, 0.0, 1.15), 280.0, 1.4, 2.0, (1.0, 0.96, 0.92))
    add_area_light("Studio_Fill", (-2.1, -1.95, 1.55), (0.0, 0.0, 1.05), 130.0, 1.8, 2.2, (0.86, 0.92, 1.0))
    add_area_light("Studio_Rim", (-1.15, 2.15, 2.20), (0.0, 0.0, 1.25), 220.0, 1.2, 1.8, (0.94, 0.96, 1.0))
    add_area_light("Studio_Top", (0.2, -1.1, 2.85), (0.0, 0.0, 1.55), 95.0, 1.2, 1.0, (1.0, 0.99, 0.97))

    cam_data = bpy.data.cameras.new("Studio_Cam")
    cam_data.lens = 55.0
    cam_obj = bpy.data.objects.new("Studio_Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return cam_obj


def aim_camera(cam_obj, loc, target, lens=55.0):
    cam_obj.data.lens = lens
    cam_obj.location = Vector(loc)
    direction = Vector(target) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_shot(cam_obj, filename, loc, target, width=540, height=780, lens=52.0, samples=22):
    scene = bpy.context.scene
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    aim_camera(cam_obj, loc, target, lens=lens)
    preview_path = os.path.join(PREVIEW_DIR, filename)
    scene.render.filepath = preview_path
    bpy.ops.render.render(write_still=True)
    shutil.copy2(preview_path, os.path.join(ART_DIR, filename))
    print("RENDERED:", preview_path)


def reset_pose_and_morphs(arm_obj, head_obj, beard_obj, oral_obj):
    if arm_obj.animation_data:
        for tr in arm_obj.animation_data.nla_tracks:
            tr.mute = True
        arm_obj.animation_data.action = None
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
    bpy.ops.object.mode_set(mode="OBJECT")

    for obj in (head_obj, beard_obj, oral_obj):
        if obj.data.shape_keys:
            for kb in obj.data.shape_keys.key_blocks:
                kb.value = 0.0


def set_morph(objs, name, val):
    for obj in objs:
        if obj.data.shape_keys and name in obj.data.shape_keys.key_blocks:
            obj.data.shape_keys.key_blocks[name].value = val


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_IN)
    cam_obj = setup_studio_scene()
    arm_obj = bpy.data.objects["Hero_Armature"]
    head_obj = bpy.data.objects["Hero_Head"]
    beard_obj = bpy.data.objects["Hero_Beard"]
    oral_obj = bpy.data.objects["Hero_Oral"]

    reset_pose_and_morphs(arm_obj, head_obj, beard_obj, oral_obj)

    render_shot(cam_obj, "phase2_blender_threequarter.png", (-0.95, -2.85, 1.02), (0.0, 0.0, 0.90), width=576, height=820, lens=52.0, samples=26)
    render_shot(cam_obj, "phase2_blender_front.png", (0.0, -3.05, 0.96), (0.0, 0.0, 0.90), width=520, height=760, lens=52.0, samples=20)
    render_shot(cam_obj, "phase2_blender_back.png", (0.15, 2.95, 0.98), (0.0, 0.0, 0.90), width=520, height=760, lens=52.0, samples=20)
    render_shot(cam_obj, "phase2_blender_left_profile.png", (2.85, -0.45, 0.98), (0.0, 0.0, 0.92), width=520, height=760, lens=52.0, samples=20)
    render_shot(cam_obj, "phase2_blender_right_profile.png", (-2.85, -0.45, 0.98), (0.0, 0.0, 0.92), width=520, height=760, lens=52.0, samples=20)
    render_shot(cam_obj, "phase2_blender_face_closeup.png", (-0.18, -0.78, 1.66), (0.0, -0.02, 1.62), width=640, height=640, lens=72.0, samples=28)

    tr_walk = arm_obj.animation_data.nla_tracks["Walk"]
    tr_walk.mute = False
    bpy.context.scene.frame_set(9)
    render_shot(cam_obj, "phase2_blender_deform_walk.png", (-1.65, -2.25, 0.95), (0.0, 0.0, 0.88), width=540, height=700, lens=48.0, samples=20)
    tr_walk.mute = True

    reset_pose_and_morphs(arm_obj, head_obj, beard_obj, oral_obj)
    tr_sit = arm_obj.animation_data.nla_tracks["Sit"]
    tr_sit.mute = False
    bpy.context.scene.frame_set(15)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    arm_obj.pose.bones["LeftArm"].rotation_mode = "XYZ"
    arm_obj.pose.bones["LeftArm"].rotation_euler = Euler((math.radians(-115), 0.0, math.radians(-20)))
    arm_obj.pose.bones["LeftForeArm"].rotation_mode = "XYZ"
    arm_obj.pose.bones["LeftForeArm"].rotation_euler = Euler((math.radians(-35), 0.0, 0.0))
    arm_obj.pose.bones["RightArm"].rotation_mode = "XYZ"
    arm_obj.pose.bones["RightArm"].rotation_euler = Euler((math.radians(-70), 0.0, math.radians(15)))
    arm_obj.pose.bones["Head"].rotation_mode = "XYZ"
    arm_obj.pose.bones["Head"].rotation_euler = Euler((math.radians(8), 0.0, math.radians(28)))
    bpy.ops.object.mode_set(mode="OBJECT")
    render_shot(cam_obj, "phase2_blender_deform_arms_sit.png", (-1.55, -2.05, 0.92), (0.0, 0.0, 0.72), width=540, height=700, lens=48.0, samples=20)

    reset_pose_and_morphs(arm_obj, head_obj, beard_obj, oral_obj)
    set_morph([head_obj, beard_obj, oral_obj], "mouthLaugh", 0.75)
    set_morph([head_obj, beard_obj, oral_obj], "browSurprise", 0.35)
    set_morph([head_obj, beard_obj, oral_obj], "blinkLeft", 0.20)
    set_morph([head_obj, beard_obj, oral_obj], "blinkRight", 0.20)
    render_shot(cam_obj, "phase2_blender_facial_morphs.png", (-0.16, -0.78, 1.66), (0.0, -0.02, 1.62), width=600, height=600, lens=72.0, samples=24)


if __name__ == "__main__":
    main()
