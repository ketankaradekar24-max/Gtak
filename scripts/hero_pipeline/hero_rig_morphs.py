#!/usr/bin/env python3
"""
Phase 2 Hero Humanoid Rig (55 Bones), Anatomical Skin Weights,
15 Synced Facial Morph Targets, and 6 Embedded NLA Animation Clips.
"""

import math
import bpy
from mathutils import Vector, Euler

MORPH_NAMES = [
    "blinkLeft",
    "blinkRight",
    "eyeLookLeft",
    "eyeLookRight",
    "eyeLookUp",
    "eyeLookDown",
    "jawOpen",
    "talkAA",
    "talkOH",
    "talkEE",
    "mouthSmile",
    "mouthLaugh",
    "browAnger",
    "browSurprise",
    "fear",
]


def _smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _gauss2(dx, dy, sx, sy):
    return math.exp(-((dx / sx) ** 2 + (dy / sy) ** 2))


def build_humanoid_armature(col):
    arm_data = bpy.data.armatures.new("Hero_Armature_Data")
    arm_data.display_type = "STICK"
    arm_obj = bpy.data.objects.new("Hero_Armature", arm_data)
    col.objects.link(arm_obj)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connect=False, roll=0.0):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent:
            b.parent = parent
            b.use_connect = connect
        return b

    # Spine & Head (9 bones)
    hips = add_bone("Hips", (0.0, 0.004, 0.92), (0.0, 0.004, 1.03))
    spine = add_bone("Spine", (0.0, 0.004, 1.03), (0.0, 0.002, 1.18), hips, True)
    spine1 = add_bone("Spine1", (0.0, 0.002, 1.18), (0.0, 0.0, 1.33), spine, True)
    spine2 = add_bone("Spine2", (0.0, 0.0, 1.33), (0.0, 0.005, 1.455), spine1, True)
    neck = add_bone("Neck", (0.0, 0.005, 1.455), (0.0, 0.006, 1.545), spine2, True)
    head = add_bone("Head", (0.0, 0.006, 1.545), (0.0, 0.002, 1.745), neck, True)
    add_bone("Jaw", (0.0, -0.018, 1.565), (0.0, -0.072, 1.525), head, False)
    add_bone("LeftEye", (0.0305, -0.0815, 1.639), (0.0305, -0.105, 1.639), head, False)
    add_bone("RightEye", (-0.0305, -0.0815, 1.639), (-0.0305, -0.105, 1.639), head, False)

    # Arms + 15 Finger Bones per side (19 * 2 = 38 bones)
    for prefix, sign in (("Left", 1.0), ("Right", -1.0)):
        sh = add_bone(
            f"{prefix}Shoulder",
            (sign * 0.055, 0.005, 1.425),
            (sign * 0.195, 0.005, 1.415),
            spine2,
            False,
        )
        uarm = add_bone(
            f"{prefix}Arm",
            (sign * 0.195, 0.005, 1.415),
            (sign * 0.242, 0.012, 1.180),
            sh,
            True,
        )
        farm = add_bone(
            f"{prefix}ForeArm",
            (sign * 0.242, 0.012, 1.180),
            (sign * 0.266, -0.044, 0.905),
            uarm,
            True,
        )
        hand = add_bone(
            f"{prefix}Hand",
            (sign * 0.266, -0.044, 0.905),
            (sign * 0.258, -0.052, 0.822),
            farm,
            True,
        )

        # 5 fingers x 3 phalanges
        wrist = Vector((sign * 0.266, -0.044, 0.905))
        f_specs = [
            ("Thumb",  Vector((-sign * 0.008, -0.036, -0.028)), Vector((-sign * 0.022, -0.052, -0.082))),
            ("Index",  Vector((-sign * 0.007, -0.031, -0.082)), Vector((-sign * 0.024, -0.029, -0.152))),
            ("Middle", Vector((-sign * 0.007, -0.011, -0.084)), Vector((-sign * 0.026, -0.010, -0.160))),
            ("Ring",   Vector((-sign * 0.007,  0.009, -0.083)), Vector((-sign * 0.026,  0.008, -0.152))),
            ("Pinky",  Vector((-sign * 0.007,  0.027, -0.080)), Vector((-sign * 0.024,  0.025, -0.135))),
        ]
        for fname, off0, off1 in f_specs:
            p0 = wrist + off0
            p3 = wrist + off1
            p1 = p0.lerp(p3, 0.38)
            p2 = p0.lerp(p3, 0.72)
            b1 = add_bone(f"{prefix}Hand{fname}1", p0, p1, hand, False)
            b2 = add_bone(f"{prefix}Hand{fname}2", p1, p2, b1, True)
            add_bone(f"{prefix}Hand{fname}3", p2, p3, b2, True)

    # Legs + Feet + Toes (4 * 2 = 8 bones) => Total 9 + 38 + 8 = 55 bones
    for prefix, sign in (("Left", 1.0), ("Right", -1.0)):
        upleg = add_bone(
            f"{prefix}UpLeg",
            (sign * 0.096, 0.004, 0.895),
            (sign * 0.111, -0.004, 0.505),
            hips,
            False,
        )
        leg = add_bone(
            f"{prefix}Leg",
            (sign * 0.111, -0.004, 0.505),
            (sign * 0.125, 0.010, 0.095),
            upleg,
            True,
        )
        foot = add_bone(
            f"{prefix}Foot",
            (sign * 0.125, 0.010, 0.095),
            (sign * 0.125, -0.115, 0.024),
            leg,
            True,
        )
        add_bone(
            f"{prefix}ToeBase",
            (sign * 0.125, -0.115, 0.024),
            (sign * 0.125, -0.185, 0.018),
            foot,
            True,
        )

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def _assign_weights_to_mesh(obj, bone_names, weight_fn):
    for bname in bone_names:
        if bname not in obj.vertex_groups:
            obj.vertex_groups.new(name=bname)
    for v in obj.data.vertices:
        raw = weight_fn(v.co)
        # Keep top 4 weights & normalize to 1.0 exactly
        items = sorted([(k, float(w)) for k, w in raw.items() if w > 1e-4], key=lambda x: -x[1])[:4]
        total = sum(w for _, w in items)
        if total <= 1e-6:
            items = [("Hips", 1.0)]
            total = 1.0
        for bname, w in items:
            obj.vertex_groups[bname].add([v.index], w / total, "REPLACE")


def bind_all_meshes_to_armature(objs: dict, arm_obj):
    bone_names = [b.name for b in arm_obj.data.bones]

    def torso_weights(co: Vector):
        z = co.z
        w_hips = 1.0 - _smoothstep(0.95, 1.06, z)
        w_sp = _smoothstep(0.95, 1.06, z) * (1.0 - _smoothstep(1.13, 1.24, z))
        w_sp1 = _smoothstep(1.13, 1.24, z) * (1.0 - _smoothstep(1.29, 1.38, z))
        w_sp2 = _smoothstep(1.29, 1.38, z) * (1.0 - _smoothstep(1.44, 1.50, z))
        w_neck = _smoothstep(1.44, 1.50, z)
        return {"Hips": w_hips, "Spine": w_sp, "Spine1": w_sp1, "Spine2": w_sp2, "Neck": w_neck}

    def arm_chain_weights(co: Vector, prefix: str):
        z = co.z
        # Shoulder -> Arm -> ForeArm -> Hand -> Fingers
        if z > 1.39:
            t = _smoothstep(1.39, 1.44, z)
            return {f"{prefix}Shoulder": t * 0.55, f"{prefix}Arm": 1.0 - t * 0.55}
        if z > 1.15:
            t = _smoothstep(1.14, 1.22, z)
            return {f"{prefix}Arm": t, f"{prefix}ForeArm": 1.0 - t}
        if z > 0.89:
            t = _smoothstep(0.885, 0.930, z)
            return {f"{prefix}ForeArm": t, f"{prefix}Hand": 1.0 - t}
        if z > 0.822:
            # Palm -> Finger base
            t = _smoothstep(0.822, 0.855, z)
            return {f"{prefix}Hand": t, f"{prefix}HandMiddle1": 1.0 - t}
        # Articulated finger bone lookup by Y coordinate
        y = co.y
        if z > 0.822 or (y < -0.036 and z > 0.815):
            fname = "Thumb"
        elif y < -0.021:
            fname = "Index"
        elif y < -0.001:
            fname = "Middle"
        elif y < 0.019:
            fname = "Ring"
        else:
            fname = "Pinky"
        t1 = _smoothstep(0.790, 0.825, z)
        t2 = _smoothstep(0.765, 0.795, z) * (1.0 - t1)
        t3 = 1.0 - _smoothstep(0.765, 0.795, z)
        return {
            f"{prefix}Hand{fname}1": t1,
            f"{prefix}Hand{fname}2": t2,
            f"{prefix}Hand{fname}3": t3,
        }

    # 1. Head, Hair, Oral, Beard
    def head_weight_fn(co: Vector):
        z = co.z
        if z < 1.525:
            t = _smoothstep(1.460, 1.525, z)
            return {"Neck": 1.0 - t, "Head": t}
        return {"Head": 1.0}

    _assign_weights_to_mesh(objs["head"], bone_names, head_weight_fn)
    _assign_weights_to_mesh(objs["hair"], bone_names, lambda co: {"Head": 1.0})
    _assign_weights_to_mesh(objs["beard"], bone_names, lambda co: {"Head": 1.0})
    _assign_weights_to_mesh(objs["oral"], bone_names, lambda co: {"Head": 1.0})
    _assign_weights_to_mesh(objs["eye_l"], bone_names, lambda co: {"LeftEye": 1.0})
    _assign_weights_to_mesh(objs["eye_r"], bone_names, lambda co: {"RightEye": 1.0})

    # 2. BodySkin (neck + both forearms/hands)
    def bodyskin_weight_fn(co: Vector):
        if abs(co.x) < 0.145:
            z = co.z
            if z < 1.445:
                t = _smoothstep(1.36, 1.445, z)
                return {"Spine2": 1.0 - t, "Neck": t}
            return {"Neck": 1.0}
        prefix = "Left" if co.x >= 0.0 else "Right"
        return arm_chain_weights(co, prefix)

    _assign_weights_to_mesh(objs["body_skin"], bone_names, bodyskin_weight_fn)

    # 3. T-Shirt
    _assign_weights_to_mesh(objs["tshirt"], bone_names, torso_weights)

    # 4. Bomber Jacket (torso vs left/right sleeves)
    def jacket_weight_fn(co: Vector):
        if abs(co.x) > 0.155 and co.z < 1.43:
            prefix = "Left" if co.x >= 0.0 else "Right"
            # Blend smoothly across sloping deltoid seam (0.155..0.205)
            w_arm = _smoothstep(0.155, 0.205, abs(co.x))
            arm_w = arm_chain_weights(co, prefix)
            tor_w = torso_weights(co)
            out = {}
            for k, v in arm_w.items():
                out[k] = out.get(k, 0.0) + v * w_arm
            for k, v in tor_w.items():
                out[k] = out.get(k, 0.0) + v * (1.0 - w_arm)
            return out
        return torso_weights(co)

    _assign_weights_to_mesh(objs["jacket"], bone_names, jacket_weight_fn)

    # 5. Backpack (anchored to Spine2/Spine1, subtle shoulder blend on top straps)
    def backpack_weight_fn(co: Vector):
        if co.y < 0.08:
            # Front chest straps
            t = _smoothstep(1.22, 1.38, co.z)
            return {"Spine1": 1.0 - t, "Spine2": t}
        t = _smoothstep(1.12, 1.30, co.z)
        return {"Spine1": 1.0 - t, "Spine2": t}

    _assign_weights_to_mesh(objs["backpack"], bone_names, backpack_weight_fn)

    # 6. Cargo Pants (Hips + Left/Right Legs cleanly isolated)
    def cargo_weight_fn(co: Vector):
        z = co.z
        if z > 0.870:
            t = _smoothstep(0.870, 0.925, z)
            if t >= 0.99:
                return {"Hips": 1.0}
            prefix = "Left" if co.x >= 0.0 else "Right"
            return {"Hips": t, f"{prefix}UpLeg": 1.0 - t}
        prefix = "Left" if co.x >= 0.0 else "Right"
        if z > 0.460:
            t = _smoothstep(0.460, 0.550, z)
            return {f"{prefix}UpLeg": t, f"{prefix}Leg": 1.0 - t}
        if z > 0.120:
            t = _smoothstep(0.120, 0.180, z)
            return {f"{prefix}Leg": t, f"{prefix}Foot": 1.0 - t}
        return {f"{prefix}Foot": 1.0}

    _assign_weights_to_mesh(objs["cargo"], bone_names, cargo_weight_fn)

    # 7. Sneakers
    def sneaker_weight_fn(co: Vector):
        prefix = "Left" if co.x >= 0.0 else "Right"
        t_toe = _smoothstep(-0.105, -0.140, co.y)
        return {f"{prefix}Foot": 1.0 - t_toe, f"{prefix}ToeBase": t_toe}

    _assign_weights_to_mesh(objs["sneakers"], bone_names, sneaker_weight_fn)

    # 8. Wristwear
    def wrist_weight_fn(co: Vector):
        prefix = "Left" if co.x >= 0.0 else "Right"
        return {f"{prefix}ForeArm": 0.45, f"{prefix}Hand": 0.55}

    _assign_weights_to_mesh(objs["wristwear"], bone_names, wrist_weight_fn)

    # Parent all meshes & add Armature modifier
    for obj in objs.values():
        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj


def add_facial_morph_targets(objs: dict):
    """Build 15 synchronized facial shape keys across Hero_Head, Hero_Beard, Hero_Oral."""
    head = objs["head"]
    beard = objs["beard"]
    oral = objs["oral"]

    for obj in (head, beard, oral):
        if not obj.data.shape_keys:
            obj.shape_key_add(name="Basis", from_mix=False)

    def create_key(obj, name, deform_fn):
        sk = obj.shape_key_add(name=name, from_mix=False)
        for i, v in enumerate(obj.data.vertices):
            delta = deform_fn(v.co)
            sk.data[i].co = v.co + delta

    def jaw_weight(co: Vector) -> float:
        # Smoothly activates lower jaw, chin, lower lip, lower beard below z=1.570
        if co.y > 0.015:
            return 0.0
        wz = 1.0 - _smoothstep(1.528, 1.573, co.z)
        wy = _smoothstep(-0.01, -0.09, co.y)
        return wz * wy

    def blink_delta(co: Vector, side_sign: float) -> Vector:
        # Upper lid sweeps down (-Z) and slightly forward (-Y) over eyeball (cx=+-0.0305, z=1.639)
        m = _gauss2(co.x - side_sign * 0.0305, co.z - 1.646, 0.015, 0.008) * _smoothstep(-0.055, -0.075, co.y)
        return Vector((0.0, -0.006 * m, -0.0125 * m))

    def smile_delta(co: Vector, intensity: float) -> Vector:
        # Lip corners pull outward (+-X), up (+Z), and back (+Y); cheeks rise slightly
        corner = _gauss2(abs(co.x) - 0.022, co.z - 1.569, 0.014, 0.011) * _smoothstep(-0.06, -0.085, co.y)
        cheek_lift = _gauss2(abs(co.x) - 0.036, co.z - 1.595, 0.022, 0.018) * _smoothstep(-0.05, -0.08, co.y)
        dx = math.copysign(0.0045 * intensity * corner, co.x)
        dy = 0.0045 * intensity * corner - 0.003 * intensity * cheek_lift
        dz = 0.0055 * intensity * corner + 0.0035 * intensity * cheek_lift
        return Vector((dx, dy, dz))

    def brow_delta(co: Vector, dz_val: float, pinch_x: float) -> Vector:
        m = _gauss2(abs(co.x) - 0.027, co.z - 1.660, 0.026, 0.014) * _smoothstep(-0.055, -0.08, co.y)
        inner = _gauss2(co.x, co.z - 1.657, 0.018, 0.013) * _smoothstep(-0.06, -0.085, co.y)
        return Vector((-math.copysign(pinch_x * inner, co.x), 0.0, dz_val * m))

    for mname in MORPH_NAMES:
        if mname == "blinkLeft":
            create_key(head, mname, lambda co: blink_delta(co, 1.0))
            create_key(beard, mname, lambda co: Vector())
            create_key(oral, mname, lambda co: Vector())
        elif mname == "blinkRight":
            create_key(head, mname, lambda co: blink_delta(co, -1.0))
            create_key(beard, mname, lambda co: Vector())
            create_key(oral, mname, lambda co: Vector())
        elif mname in ("eyeLookLeft", "eyeLookRight", "eyeLookUp", "eyeLookDown"):
            # Subtle eyelid follow for gaze realism
            dz = 0.0022 if mname == "eyeLookUp" else (-0.0022 if mname == "eyeLookDown" else 0.0)
            create_key(head, mname, lambda co, dzv=dz: Vector((0.0, 0.0, dzv * _gauss2(abs(co.x) - 0.0305, co.z - 1.644, 0.016, 0.010))))
            create_key(beard, mname, lambda co: Vector())
            create_key(oral, mname, lambda co: Vector())
        elif mname == "jawOpen":
            create_key(head, mname, lambda co: Vector((0.0, 0.005 * jaw_weight(co), -0.018 * jaw_weight(co))))
            create_key(beard, mname, lambda co: Vector((0.0, 0.005 * jaw_weight(co), -0.018 * jaw_weight(co))))
            create_key(oral, mname, lambda co: Vector((0.0, 0.003, -0.014)) if co.z < 1.5665 else Vector())
        elif mname == "talkAA":
            create_key(head, mname, lambda co: Vector((0.0, 0.004 * jaw_weight(co), -0.014 * jaw_weight(co))))
            create_key(beard, mname, lambda co: Vector((0.0, 0.004 * jaw_weight(co), -0.014 * jaw_weight(co))))
            create_key(oral, mname, lambda co: Vector((0.0, 0.002, -0.011)) if co.z < 1.5665 else Vector())
        elif mname == "talkOH":
            def oh_fn(co: Vector) -> Vector:
                lip = _gauss2(co.x, co.z - 1.569, 0.026, 0.012) * _smoothstep(-0.06, -0.085, co.y)
                return Vector((-co.x * 0.22 * lip, -0.006 * lip, -0.010 * jaw_weight(co)))
            create_key(head, mname, oh_fn)
            create_key(beard, mname, lambda co: Vector((0.0, 0.002 * jaw_weight(co), -0.010 * jaw_weight(co))))
            create_key(oral, mname, lambda co: Vector((0.0, 0.002, -0.008)) if co.z < 1.5665 else Vector())
        elif mname == "talkEE":
            create_key(head, mname, lambda co: smile_delta(co, 0.85) + Vector((0.0, 0.0, -0.005 * jaw_weight(co))))
            create_key(beard, mname, lambda co: smile_delta(co, 0.45) + Vector((0.0, 0.0, -0.005 * jaw_weight(co))))
            create_key(oral, mname, lambda co: Vector((0.0, 0.0, -0.004)) if co.z < 1.5665 else Vector())
        elif mname == "mouthSmile":
            create_key(head, mname, lambda co: smile_delta(co, 1.0))
            create_key(beard, mname, lambda co: smile_delta(co, 0.65))
            create_key(oral, mname, lambda co: Vector())
        elif mname == "mouthLaugh":
            create_key(head, mname, lambda co: smile_delta(co, 1.35) + Vector((0.0, 0.003 * jaw_weight(co), -0.013 * jaw_weight(co))))
            create_key(beard, mname, lambda co: smile_delta(co, 0.80) + Vector((0.0, 0.003 * jaw_weight(co), -0.013 * jaw_weight(co))))
            create_key(oral, mname, lambda co: Vector((0.0, 0.002, -0.011)) if co.z < 1.5665 else Vector())
        elif mname == "browAnger":
            create_key(head, mname, lambda co: brow_delta(co, -0.0055, 0.0045))
            create_key(beard, mname, lambda co: Vector())
            create_key(oral, mname, lambda co: Vector())
        elif mname == "browSurprise":
            create_key(head, mname, lambda co: brow_delta(co, 0.0075, -0.0015))
            create_key(beard, mname, lambda co: Vector())
            create_key(oral, mname, lambda co: Vector())
        elif mname == "fear":
            create_key(head, mname, lambda co: brow_delta(co, 0.006, 0.002) + Vector((0.0, 0.003 * jaw_weight(co), -0.009 * jaw_weight(co))))
            create_key(beard, mname, lambda co: Vector((0.0, 0.003 * jaw_weight(co), -0.009 * jaw_weight(co))))
            create_key(oral, mname, lambda co: Vector((0.0, 0.001, -0.007)) if co.z < 1.5665 else Vector())


def build_nla_animations(arm_obj):
    """Author 6 clean looping NLA clips (Idle, Walk, Run, Sit, Crouch, Fight)."""
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.animation_data_create()

    def make_clip(name: str, frame_count: int, key_fn):
        act = bpy.data.actions.new(name=name)
        arm_obj.animation_data.action = act
        bpy.ops.object.mode_set(mode="POSE")
        for pb in arm_obj.pose.bones:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.location = (0.0, 0.0, 0.0)

        for frame in range(0, frame_count + 1, 2):
            t = frame / max(1, frame_count)
            key_fn(arm_obj.pose.bones, t, frame)
            for pb in arm_obj.pose.bones:
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)
                if pb.name == "Hips":
                    pb.keyframe_insert(data_path="location", frame=frame)

        bpy.ops.object.mode_set(mode="OBJECT")
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.frame_end = frame_count
        track.mute = True
        arm_obj.animation_data.action = None

    def set_rot(pbs, bname, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
        if bname in pbs:
            pbs[bname].rotation_euler = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ")

    # 1. Idle (120 frames, relaxed weight shift & subtle breathing)
    def anim_idle(pbs, t, f):
        ang = t * 2.0 * math.pi
        breath = math.sin(ang * 2.0)
        sway = math.sin(ang)
        pbs["Hips"].location = (0.0, 0.0, -0.004 * abs(sway))
        set_rot(pbs, "Spine", 1.2 + breath * 0.8, 0.0, sway * 0.8)
        set_rot(pbs, "Spine2", 0.8 + breath * 1.1, 0.0, -sway * 0.7)
        set_rot(pbs, "Head", -1.0 + breath * 0.7, sway * 1.2, sway * 1.5)
        set_rot(pbs, "LeftArm", 4.0 + breath * 0.8, 0.0, -6.0)
        set_rot(pbs, "RightArm", 4.0 + breath * 0.8, 0.0, 6.0)
        set_rot(pbs, "LeftForeArm", -10.0, 0.0, 0.0)
        set_rot(pbs, "RightForeArm", -10.0, 0.0, 0.0)

    # 2. Walk (32 frames, realistic GTA stride)
    def anim_walk(pbs, t, f):
        ph = t * 2.0 * math.pi
        s = math.sin(ph)
        c = math.cos(ph)
        pbs["Hips"].location = (0.0, 0.0, -0.015 + 0.016 * abs(c))
        set_rot(pbs, "Hips", 0.0, 0.0, s * 4.5)
        set_rot(pbs, "Spine", 3.5, 0.0, -s * 3.5)
        set_rot(pbs, "Spine2", 2.0, 0.0, -s * 4.0)
        set_rot(pbs, "Head", -2.0, 0.0, s * 2.5)
        # Legs
        set_rot(pbs, "LeftUpLeg", -26.0 * s, 0.0, 0.0)
        set_rot(pbs, "RightUpLeg", 26.0 * s, 0.0, 0.0)
        set_rot(pbs, "LeftLeg", max(2.0, 32.0 * max(0.0, c) + 8.0 * max(0.0, s)), 0.0, 0.0)
        set_rot(pbs, "RightLeg", max(2.0, 32.0 * max(0.0, -c) + 8.0 * max(0.0, -s)), 0.0, 0.0)
        set_rot(pbs, "LeftFoot", 12.0 * s - 8.0 * max(0.0, c), 0.0, 0.0)
        set_rot(pbs, "RightFoot", -12.0 * s - 8.0 * max(0.0, -c), 0.0, 0.0)
        # Counter-swinging arms
        set_rot(pbs, "LeftArm", 22.0 * s, 0.0, -7.0)
        set_rot(pbs, "RightArm", -22.0 * s, 0.0, 7.0)
        set_rot(pbs, "LeftForeArm", -22.0 - 12.0 * max(0.0, -s), 0.0, 0.0)
        set_rot(pbs, "RightForeArm", -22.0 - 12.0 * max(0.0, s), 0.0, 0.0)

    # 3. Run (22 frames)
    def anim_run(pbs, t, f):
        ph = t * 2.0 * math.pi
        s = math.sin(ph)
        c = math.cos(ph)
        pbs["Hips"].location = (0.0, 0.0, -0.045 + 0.032 * abs(c))
        set_rot(pbs, "Hips", 8.0, 0.0, s * 6.5)
        set_rot(pbs, "Spine", 10.0, 0.0, -s * 6.0)
        set_rot(pbs, "Spine2", 6.0, 0.0, -s * 6.5)
        set_rot(pbs, "Head", -12.0, 0.0, s * 4.0)
        set_rot(pbs, "LeftUpLeg", -48.0 * s - 8.0, 0.0, 0.0)
        set_rot(pbs, "RightUpLeg", 48.0 * s - 8.0, 0.0, 0.0)
        set_rot(pbs, "LeftLeg", max(8.0, 68.0 * max(0.0, c) + 22.0 * max(0.0, s)), 0.0, 0.0)
        set_rot(pbs, "RightLeg", max(8.0, 68.0 * max(0.0, -c) + 22.0 * max(0.0, -s)), 0.0, 0.0)
        set_rot(pbs, "LeftArm", 48.0 * s, 0.0, -9.0)
        set_rot(pbs, "RightArm", -48.0 * s, 0.0, 9.0)
        set_rot(pbs, "LeftForeArm", -72.0, 0.0, 0.0)
        set_rot(pbs, "RightForeArm", -72.0, 0.0, 0.0)

    # 4. Sit (30 frames)
    def anim_sit(pbs, t, f):
        breath = math.sin(t * 2.0 * math.pi)
        pbs["Hips"].location = (0.0, 0.05, -0.34)
        set_rot(pbs, "Spine", -4.0 + breath * 1.0, 0.0, 0.0)
        set_rot(pbs, "LeftUpLeg", -84.0, 0.0, -5.0)
        set_rot(pbs, "RightUpLeg", -84.0, 0.0, 5.0)
        set_rot(pbs, "LeftLeg", 86.0, 0.0, 0.0)
        set_rot(pbs, "RightLeg", 86.0, 0.0, 0.0)
        set_rot(pbs, "LeftArm", -24.0, 0.0, -10.0)
        set_rot(pbs, "RightArm", -24.0, 0.0, 10.0)
        set_rot(pbs, "LeftForeArm", -42.0, 0.0, 0.0)
        set_rot(pbs, "RightForeArm", -42.0, 0.0, 0.0)

    # 5. Crouch (30 frames)
    def anim_crouch(pbs, t, f):
        breath = math.sin(t * 2.0 * math.pi)
        pbs["Hips"].location = (0.0, 0.04, -0.28)
        set_rot(pbs, "Spine", 18.0 + breath * 1.2, 0.0, 0.0)
        set_rot(pbs, "Head", -14.0, 0.0, 0.0)
        set_rot(pbs, "LeftUpLeg", -66.0, 0.0, -8.0)
        set_rot(pbs, "RightUpLeg", -54.0, 0.0, 8.0)
        set_rot(pbs, "LeftLeg", 96.0, 0.0, 0.0)
        set_rot(pbs, "RightLeg", 84.0, 0.0, 0.0)
        set_rot(pbs, "LeftArm", -22.0, 0.0, -14.0)
        set_rot(pbs, "RightArm", -18.0, 0.0, 14.0)
        set_rot(pbs, "LeftForeArm", -55.0, 0.0, 0.0)
        set_rot(pbs, "RightForeArm", -55.0, 0.0, 0.0)

    # 6. Fight (40 frames)
    def anim_fight(pbs, t, f):
        punch = math.sin(t * 2.0 * math.pi)
        jab = max(0.0, punch)
        pbs["Hips"].location = (0.0, 0.0, -0.05)
        set_rot(pbs, "Hips", 0.0, 0.0, -18.0 + jab * 24.0)
        set_rot(pbs, "Spine", 8.0, 0.0, -10.0 + jab * 22.0)
        set_rot(pbs, "Head", -5.0, 0.0, 16.0 - jab * 14.0)
        set_rot(pbs, "LeftUpLeg", -16.0, 0.0, -6.0)
        set_rot(pbs, "RightUpLeg", 14.0, 0.0, 6.0)
        set_rot(pbs, "LeftLeg", 22.0, 0.0, 0.0)
        set_rot(pbs, "RightLeg", 16.0, 0.0, 0.0)
        set_rot(pbs, "LeftArm", -52.0 - jab * 36.0, 0.0, -18.0)
        set_rot(pbs, "LeftForeArm", -82.0 + jab * 68.0, 0.0, 0.0)
        set_rot(pbs, "RightArm", -48.0, 0.0, 16.0)
        set_rot(pbs, "RightForeArm", -92.0, 0.0, 0.0)

    make_clip("Idle", 120, anim_idle)
    make_clip("Walk", 32, anim_walk)
    make_clip("Run", 22, anim_run)
    make_clip("Sit", 30, anim_sit)
    make_clip("Crouch", 30, anim_crouch)
    make_clip("Fight", 40, anim_fight)
