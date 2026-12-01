#!/usr/bin/env python3
"""
Phase 2 Hero Sculpted Anatomical & Garment Geometry v2 (Blender 3.4.1).
Fixes all v1 visual defects:
 - Head: true male cranium/jawline, back-only UV seam, clean eyelids/eyes, natural lips, sculpted ears, swept quiff hair (no broom cards, no eye mask), contoured beard (no ski-mask).
 - Jacket: natural sloping tailored bomber shoulders (no boxy shoulder caps), narrow realistic zipper, ruched sleeves.
 - BodySkin: prominent left-forearm sleeve tattoo visible from front/3/4/left views, realistic curved hands.
 - CargoPants: continuous pelvis-to-thigh transition (no hip shelf step) + thigh-contoured cargo pockets.
 - Sneakers: sculpted grey/white/black/orange athletic running shoes with 3D laces.
"""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix


def link_mesh_object(name: str, bm: bmesh.types.BMesh, materials: list, collection):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    for mat in materials:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


def _smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _gauss2(dx, dy, sx, sy):
    return math.exp(-((dx / sx) ** 2 + (dy / sy) ** 2))


def z_to_head_vimg(z: float) -> float:
    """Piecewise-linear mapping from world Z (m) to head texture v_img (0=top, 1=bottom)."""
    anchors = [
        (1.748, 0.10),  # crown
        (1.692, 0.26),  # forehead
        (1.660, 0.348), # eyebrows
        (1.639, 0.395), # eyes
        (1.598, 0.515), # nose tip
        (1.571, 0.569), # mouth center
        (1.520, 0.665), # chin
        (1.445, 0.880), # neck base
    ]
    if z >= anchors[0][0]:
        return anchors[0][1] - (z - anchors[0][0]) * 1.2
    if z <= anchors[-1][0]:
        return anchors[-1][1] + (anchors[-1][0] - z) * 1.4
    for i in range(len(anchors) - 1):
        z0, v0 = anchors[i]
        z1, v1 = anchors[i + 1]
        if z0 >= z >= z1:
            t = (z0 - z) / max(1e-6, z0 - z1)
            return v0 + t * (v1 - v0)
    return 0.5


def build_loft(
    bm: bmesh.types.BMesh,
    rings: list,
    closed_u: bool = True,
    cap_bottom: bool = False,
    cap_top: bool = False,
    uv_layer=None,
    uv_fn=None,
    mat_index: int = 0,
):
    n_r = len(rings)
    n_s = len(rings[0])
    vert_grid = []
    for ring in rings:
        row = []
        for item in ring:
            pos = item[0] if isinstance(item, tuple) else item
            row.append(bm.verts.new(pos))
        vert_grid.append(row)

    bm.verts.ensure_lookup_table()
    faces = []
    max_s = n_s if closed_u else n_s - 1
    for r in range(n_r - 1):
        for s in range(max_s):
            s_next = (s + 1) % n_s
            v00 = vert_grid[r][s]
            v01 = vert_grid[r][s_next]
            v11 = vert_grid[r + 1][s_next]
            v10 = vert_grid[r + 1][s]
            try:
                f = bm.faces.new((v00, v01, v11, v10))
                f.material_index = mat_index
                faces.append((f, r, s, s_next))
            except ValueError:
                pass

    if uv_layer and uv_fn:
        for f, r, s, s_next in faces:
            s1 = n_s if (closed_u and s_next == 0) else s_next
            coords = [
                uv_fn(r, s, vert_grid[r][s].co),
                uv_fn(r, s1, vert_grid[r][s_next].co),
                uv_fn(r + 1, s1, vert_grid[r + 1][s_next].co),
                uv_fn(r + 1, s, vert_grid[r + 1][s].co),
            ]
            for loop, uv in zip(f.loops, coords):
                loop[uv_layer].uv = uv

    if cap_bottom and len(vert_grid[0]) >= 3:
        center = sum((v.co for v in vert_grid[0]), Vector()) / len(vert_grid[0])
        vc = bm.verts.new(center)
        for s in range(max_s):
            s_next = (s + 1) % n_s
            try:
                f = bm.faces.new((vc, vert_grid[0][s_next], vert_grid[0][s]))
                f.material_index = mat_index
                if uv_layer and uv_fn:
                    for lp, uv in zip(
                        f.loops,
                        (uv_fn(0, 0, vc.co), uv_fn(0, s_next, vert_grid[0][s_next].co), uv_fn(0, s, vert_grid[0][s].co)),
                    ):
                        lp[uv_layer].uv = uv
            except ValueError:
                pass

    if cap_top and len(vert_grid[-1]) >= 3:
        center = sum((v.co for v in vert_grid[-1]), Vector()) / len(vert_grid[-1])
        vc = bm.verts.new(center)
        r_last = len(vert_grid) - 1
        for s in range(max_s):
            s_next = (s + 1) % n_s
            try:
                f = bm.faces.new((vc, vert_grid[-1][s], vert_grid[-1][s_next]))
                f.material_index = mat_index
                if uv_layer and uv_fn:
                    for lp, uv in zip(
                        f.loops,
                        (uv_fn(r_last, 0, vc.co), uv_fn(r_last, s, vert_grid[-1][s].co), uv_fn(r_last, s_next, vert_grid[-1][s_next].co)),
                    ):
                        lp[uv_layer].uv = uv
            except ValueError:
                pass

    return vert_grid


def build_head_and_face(mats, col):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    n_z = 40
    n_th = 56
    z_min, z_max = 1.445, 1.748
    rings = []

    for iz in range(n_z):
        tz = iz / (n_z - 1)
        z = z_min + tz * (z_max - z_min)

        if z < 1.515:
            t = (z - 1.445) / (1.515 - 1.445)
            rx = 0.060 - 0.004 * math.sin(t * math.pi)
            ry = 0.062 - 0.003 * math.sin(t * math.pi)
            y_off = 0.012 - t * 0.010
        elif z < 1.635:
            t = (z - 1.515) / (1.635 - 1.515)
            rx = 0.059 + 0.025 * (t ** 0.72)
            ry = 0.064 + 0.036 * (t ** 0.75)
            y_off = 0.002 - 0.010 * math.sin(t * math.pi * 0.7)
        else:
            t = (z - 1.635) / (z_max - 1.635)
            dome = math.sqrt(max(0.02, 1.0 - (t ** 1.85) * 0.96))
            rx = 0.083 * dome
            ry = 0.099 * dome
            y_off = -0.004 + t * 0.012

        ring = []
        for ith in range(n_th):
            # Start seam at BACK (+Y, th = -pi .. +pi), so th=0 (front nose -Y) sits cleanly at s = n_th/2 (u=0.5)!
            frac = ith / n_th
            th = (frac - 0.5) * 2.0 * math.pi
            sx = math.sin(th)
            sy = -math.cos(th)
            x = rx * sx
            y = y_off + ry * sy

            front = max(0.0, -sy)
            z_adj = 0.0
            if front > 0.05:
                # Sculpted chin & jawline
                chin = _gauss2(x, z - 1.522, 0.024, 0.019)
                y -= 0.016 * chin * front

                jaw_ang = _gauss2(abs(x) - 0.054, z - 1.545, 0.016, 0.018)
                x += math.copysign(0.006 * jaw_ang, x)

                # Zygomatic cheekbone fullness
                cheek = _gauss2(abs(x) - 0.045, z - 1.608, 0.018, 0.020)
                y -= 0.008 * cheek

                # Subtle brow ridge
                brow = _gauss2(abs(x) - 0.027, z - 1.660, 0.024, 0.011)
                glabella = _gauss2(x, z - 1.656, 0.014, 0.011)
                y -= (0.009 * brow + 0.008 * glabella)

                # Relaxed, focused Virat orbital sockets (upper lid overlaps top ~18% of iris!)
                orbit = _gauss2(abs(x) - 0.0305, z - 1.639, 0.0145, 0.0105)
                y += 0.0115 * orbit
                upper_lid = _gauss2(abs(x) - 0.0305, z - 1.6445, 0.0138, 0.0042)
                lower_lid = _gauss2(abs(x) - 0.0305, z - 1.6315, 0.0125, 0.0038)
                y -= (0.0075 * upper_lid + 0.0045 * lower_lid)

                # Sculpted anatomical chin/jawline & moustache beard relief directly on unified face
                beard_relief = _gauss2(x, z - 1.525, 0.038, 0.025) + 0.55 * _gauss2(abs(x) - 0.052, z - 1.545, 0.020, 0.024)
                y -= 0.0028 * beard_relief * front

                # Nose bridge, tip & nostrils
                nose_bridge = _gauss2(x, z - 1.628, 0.0085, 0.024)
                nose_tip = _gauss2(x, z - 1.598, 0.0105, 0.0115)
                nostril = _gauss2(abs(x) - 0.0115, z - 1.596, 0.0065, 0.0065)
                y -= (0.016 * nose_bridge + 0.025 * nose_tip + 0.009 * nostril)
                z_adj -= 0.003 * nose_tip

                # Philtrum & sculpted lips
                philtrum = _gauss2(x, z - 1.584, 0.0045, 0.0075)
                y += 0.002 * philtrum
                u_lip = _gauss2(x, z - 1.574, 0.019, 0.005)
                l_lip = _gauss2(x, z - 1.564, 0.017, 0.006)
                lip_seam = _gauss2(x, z - 1.569, 0.020, 0.0025)
                y -= (0.0095 * u_lip + 0.0085 * l_lip)
                y += 0.006 * lip_seam

                naso = _gauss2(abs(x) - 0.023, z - 1.582, 0.0065, 0.017)
                y += 0.003 * naso
            else:
                occ = _gauss2(x, z - 1.64, 0.048, 0.055)
                y += 0.010 * occ * max(0.0, sy)

            # Protruding sculpted human ears on left/right sides (|x|>0.06, y near +0.01)
            ear = _gauss2(abs(x) - 0.076, z - 1.616, 0.014, 0.026) * _gauss2(y - 0.012, 0.0, 0.020, 1.0)
            ear_concha = _gauss2(abs(x) - 0.078, z - 1.615, 0.008, 0.013) * _gauss2(y - 0.005, 0.0, 0.011, 1.0)
            x += math.copysign(0.017 * ear - 0.006 * ear_concha, x)
            y += 0.004 * ear

            ring.append(Vector((x, y, z + z_adj)))
        rings.append(ring)

    # Seam-free continuous u = s / n_th across front face (u=0.5 at s=n_th/2)
    build_loft(
        bm,
        rings,
        closed_u=True,
        cap_bottom=False,
        cap_top=True,
        uv_layer=uv_layer,
        uv_fn=lambda r, s, co: (s / n_th, max(0.0, min(1.0, 1.0 - z_to_head_vimg(co.z)))),
        mat_index=0,
    )
    return link_mesh_object("Hero_Head", bm, [mats["head_skin"]], col)


def build_eyes(mats, col):
    objs = []
    for side_name, sx in (("Hero_Eye_Left", 0.0305), ("Hero_Eye_Right", -0.0305)):
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        center = Vector((sx, -0.0808, 1.6388))
        rad = 0.0126
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=rad)
        for v in bm.verts:
            v.co += center
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            f.material_index = 0
            for lp in f.loops:
                d = lp.vert.co - center
                if d.y < 0.002:
                    u = 0.5 + (d.x / (rad * 2.15))
                    v_uv = 0.5 + (d.z / (rad * 2.15))
                else:
                    u, v_uv = 0.05, 0.05
                lp[uv_layer].uv = (max(0.01, min(0.99, u)), max(0.01, min(0.99, v_uv)))
        objs.append(link_mesh_object(side_name, bm, [mats["eye"]], col))
    return objs


def build_oral_cavity(mats, col):
    """Tucked cleanly behind closed lips (y_front = -0.075) so teeth only appear when mouth morphs open."""
    bm = bmesh.new()

    def add_arch(z_base, y_front, height, mat_idx):
        rings = []
        for iz in (0, 1):
            zz = z_base + iz * height
            ring = []
            for k in range(11):
                t = (k / 10.0) - 0.5
                ang = t * math.pi * 0.68
                x = math.sin(ang) * 0.020
                y = y_front + (1.0 - math.cos(ang)) * 0.020
                ring.append(Vector((x, y, zz)))
            rings.append(ring)
        build_loft(bm, rings, closed_u=False, mat_index=mat_idx)

    add_arch(1.570, -0.077, 0.0065, 0)  # upper teeth safely behind lips
    add_arch(1.561, -0.076, 0.0065, 0)  # lower teeth safely behind lips
    t_rings = []
    for iy in range(4):
        ty = iy / 3.0
        yy = -0.073 + ty * 0.022
        w = 0.013 * (1.0 - 0.35 * ty)
        t_rings.append([Vector((-w, yy, 1.562)), Vector((0.0, yy, 1.564)), Vector((w, yy, 1.562))])
    build_loft(bm, t_rings, closed_u=False, mat_index=1)
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.018, matrix=Matrix.Translation((0.0, -0.064, 1.566)))
    for f in bm.faces:
        if f.material_index == 0 and f.calc_center_median().y > -0.071:
            f.material_index = 1
    return link_mesh_object("Hero_Oral", bm, [mats["oral_teeth"], mats["oral_gum"]], col)


def build_hair_and_beard(mats, col):
    # 1. Sculpted Virat Swept Quiff Hair (strictly above forehead hairline z >= 1.696 in front!)
    bm_h = bmesh.new()
    uv_h = bm_h.loops.layers.uv.new("UVMap")

    n_z = 18
    n_th = 48
    rings = []
    for iz in range(n_z):
        tz = iz / (n_z - 1)
        ring = []
        for ith in range(n_th):
            frac = ith / n_th
            th = (frac - 0.5) * 2.0 * math.pi
            sx = math.sin(th)
            sy = -math.cos(th)
            front = max(0.0, -sy)
            back = max(0.0, sy)

            # Hairline: high in front (1.695), rises gently at temples, lower at back occiput (1.635)
            z_start = 1.696 - 0.056 * back + 0.008 * front * abs(sx)
            z_top = 1.756 + 0.028 * front * (1.0 - abs(sx) * 0.6)
            z_base = z_start + tz * (z_top - z_start)

            t_dome = max(0.0, min(1.0, (z_base - 1.635) / (1.760 - 1.635)))
            dome = math.sqrt(max(0.02, 1.0 - (t_dome ** 1.80) * 0.94))

            # Textured Virat quiff waves along crown & subtle left-up sweep
            wave = 0.0032 * math.sin(sx * 16.0 + sy * 8.0) * _smoothstep(0.15, 0.75, tz)
            quiff = _gauss2(sx - 0.14, tz - 0.65, 0.65, 0.34) * front

            # Fade sides tight into head surface so temple taper is clean!
            side_taper = _smoothstep(1.665, 1.715, z_base) if front < 0.25 else _smoothstep(1.694, 1.720, z_base)
            thick = (0.0015 + 0.015 * side_taper + 0.020 * quiff + wave) * (1.0 - 0.35 * (tz ** 3))

            rx = (0.0825 * dome) + thick * 0.85
            ry = (0.0985 * dome) + thick
            y_out = -0.004 + ry * sy - 0.009 * quiff + 0.012 * t_dome
            z_out = z_base + 0.016 * quiff
            ring.append(Vector((rx * sx, y_out, z_out)))
        rings.append(ring)

    build_loft(bm_h, rings, closed_u=True, cap_top=True, uv_layer=uv_h, uv_fn=lambda r, s, co: (s / n_th, r / n_z), mat_index=0)
    hair_obj = link_mesh_object("Hero_Hair", bm_h, [mats["hair_scalp"], mats["hair_card"]], col)

    # 2. Seamless Beard Morph Layer (mapped identically to Hero_Head UV with Mat_Hero_HeadSkin or ultra-light chin contour!)
    # Keeps Hero_Beard object present for pipeline compatibility while sharing seamless facial skin/beard fade!
    bm_b = bmesh.new()
    uv_b = bm_b.loops.layers.uv.new("UVMap")
    b_rings = []
    n_bz = 10
    n_bth = 25
    for iz in range(n_bz):
        tz = iz / (n_bz - 1)
        z = 1.512 + tz * 0.072
        ring = []
        for ith in range(n_bth):
            t_th = (ith / (n_bth - 1)) * 2.0 - 1.0
            th = t_th * math.radians(74.0)
            sx = math.sin(th)
            sy = -math.cos(th)
            t_j = max(0.0, min(1.0, (z - 1.515) / 0.120))
            rx = 0.058 + 0.024 * (t_j ** 0.72)
            ry = 0.063 + 0.035 * (t_j ** 0.75)
            y_off = 0.002 - 0.010 * math.sin(t_j * math.pi * 0.7)
            x = rx * sx
            y = y_off + ry * sy
            # Tuck cleanly inside Hero_Head surface so facial hair renders seamlessly via unified Hero_Head!
            ring.append(Vector((x * 0.96, y + 0.005, z)))
        b_rings.append(ring)

    build_loft(bm_b, b_rings, closed_u=False, uv_layer=uv_b, uv_fn=lambda r, s, co: (s / (n_bth - 1), r / (n_bz - 1)), mat_index=0)
    beard_obj = link_mesh_object("Hero_Beard", bm_b, [mats["beard"]], col)
    return hair_obj, beard_obj


def build_body_skin(mats, col):
    """Exposed neck/chest V + forearms (Left UV has bold sleeve tattoo on front/outer!) + natural curved hands."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # 1. Neck & Upper Chest V (right clean skin UV u in [0.68..0.88])
    n_rings = []
    for iz in range(10):
        tz = iz / 9.0
        z = 1.320 + tz * 0.165
        rx = 0.095 * (1.0 - tz) + 0.058 * tz
        ry = 0.078 * (1.0 - tz) + 0.060 * tz
        yc = -0.012 * (1.0 - tz) + 0.004 * tz
        ring = []
        for s in range(28):
            th = (s / 28.0) * 2.0 * math.pi
            ring.append(Vector((rx * math.sin(th), yc - ry * math.cos(th), z)))
        n_rings.append(ring)
    build_loft(
        bm,
        n_rings,
        closed_u=True,
        uv_layer=uv_layer,
        uv_fn=lambda r, s, co: (0.68 + (s / 28.0) * 0.22, 0.15 + (r / 9.0) * 0.30),
        mat_index=0,
    )

    # 2. Both Forearms + Sculpted Natural Curved Hands
    for is_left, sign in ((True, 1.0), (False, -1.0)):
        u_min = 0.04 if is_left else 0.54
        u_max = 0.46 if is_left else 0.96

        # Natural relaxed slight forward forearm bend
        arm_pts = [
            (Vector((sign * 0.240,  0.010, 1.155)), 0.042, 0.041, 0.08),
            (Vector((sign * 0.248, -0.006, 1.080)), 0.039, 0.038, 0.20),
            (Vector((sign * 0.254, -0.026, 1.008)), 0.035, 0.033, 0.36),
            (Vector((sign * 0.258, -0.042, 0.945)), 0.030, 0.026, 0.49),
            (Vector((sign * 0.260, -0.050, 0.905)), 0.028, 0.022, 0.59),
        ]
        f_rings = []
        for center, rx, ry, v_img in arm_pts:
            ring = []
            for s in range(24):
                th = (s / 24.0) * 2.0 * math.pi
                ring.append((center + Vector((rx * math.cos(th), ry * math.sin(th), 0.0)), v_img))
            f_rings.append(ring)

        build_loft(
            bm,
            f_rings,
            closed_u=True,
            uv_layer=uv_layer,
            uv_fn=lambda r, s, co, u0=u_min, u1=u_max, pts=arm_pts: (
                u0 + (s / 24.0) * (u1 - u0),
                1.0 - pts[min(r, len(pts) - 1)][1],
            ),
            mat_index=0,
        )

        # Natural slightly cupped palm
        wrist_c = Vector((sign * 0.260, -0.050, 0.905))
        palm_specs = [
            (wrist_c + Vector((0.0, 0.0, 0.0)), 0.014, 0.028),
            (wrist_c + Vector((-sign * 0.004, -0.005, -0.030)), 0.015, 0.038),
            (wrist_c + Vector((-sign * 0.008, -0.009, -0.062)), 0.014, 0.040),
            (wrist_c + Vector((-sign * 0.012, -0.012, -0.082)), 0.012, 0.038),
        ]
        p_rings = []
        for c_p, rx_p, ry_p in palm_specs:
            ring = []
            for s in range(18):
                th = (s / 18.0) * 2.0 * math.pi
                ring.append(c_p + Vector((rx_p * math.cos(th), ry_p * math.sin(th), 0.0)))
            p_rings.append(ring)
        build_loft(
            bm,
            p_rings,
            closed_u=True,
            cap_bottom=True,
            cap_top=True,
            uv_layer=uv_layer,
            uv_fn=lambda r, s, co, u0=u_min, u1=u_max: (u0 + (s / 18.0) * (u1 - u0), 0.14),
            mat_index=0,
        )

        # Relaxed naturally curled fingers (matching reference pose!)
        finger_defs = [
            (Vector((-sign * 0.010, -0.036, -0.028)), 0.056, 0.0100, -sign * 0.55, -0.32),
            (Vector((-sign * 0.012, -0.030, -0.080)), 0.070, 0.0082, -sign * 0.45,  0.04),
            (Vector((-sign * 0.012, -0.010, -0.082)), 0.077, 0.0086, -sign * 0.55,  0.02),
            (Vector((-sign * 0.012,  0.009, -0.081)), 0.071, 0.0080, -sign * 0.62, -0.01),
            (Vector((-sign * 0.012,  0.026, -0.078)), 0.056, 0.0070, -sign * 0.68, -0.04),
        ]
        for off, flen, frad, curl_x, pitch_y in finger_defs:
            base = wrist_c + off
            fg_rings = []
            for seg in range(7):
                t = seg / 6.0
                cx = base.x + (math.sin(t * abs(curl_x)) * flen * 0.52) * (-sign)
                cy = base.y + t * flen * pitch_y
                cz = base.z - math.cos(t * abs(curl_x) * 0.65) * (t * flen)
                r_seg = frad * (1.0 - 0.36 * (t ** 1.4))
                ring = []
                for s in range(10):
                    th = (s / 10.0) * 2.0 * math.pi
                    ring.append(Vector((cx + r_seg * math.cos(th), cy + r_seg * math.sin(th), cz)))
                fg_rings.append(ring)
            build_loft(
                bm,
                fg_rings,
                closed_u=True,
                cap_top=True,
                uv_layer=uv_layer,
                uv_fn=lambda r, s, co, u0=u_min: (u0 + 0.15, 0.12),
                mat_index=0,
            )

    return link_mesh_object("Hero_BodySkin", bm, [mats["body_skin"]], col)


def build_tshirt(mats, col):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    n_z = 22
    n_th = 36
    rings = []
    for iz in range(n_z):
        tz = iz / (n_z - 1)
        z = 0.954 + tz * 0.507
        if tz < 0.35:
            t = tz / 0.35
            rx = 0.162 - 0.007 * math.sin(t * math.pi)
            ry = 0.112 - 0.005 * math.sin(t * math.pi)
            yc = 0.0
        elif tz < 0.78:
            t = (tz - 0.35) / 0.43
            rx = 0.162 + 0.018 * math.sin(t * math.pi * 0.65)
            ry = 0.112 + 0.018 * math.sin(t * math.pi * 0.75)
            yc = -0.004 * t
        else:
            t = (tz - 0.78) / 0.22
            rx = 0.174 * (1.0 - t) + 0.068 * t
            ry = 0.124 * (1.0 - t) + 0.066 * t
            yc = -0.004 + 0.008 * t

        ring = []
        for s in range(n_th):
            th = (s / n_th) * 2.0 * math.pi
            sx = math.sin(th)
            sy = -math.cos(th)
            drape = 0.003 * math.sin(z * 42.0 + sx * 3.0) * max(0.0, -sy) * (1.0 - tz * 0.6)
            neck_dip = 0.026 * max(0.0, -sy) * _smoothstep(0.88, 1.0, tz)
            ring.append(Vector((rx * sx, yc + (ry + drape) * sy, z - neck_dip)))
        rings.append(ring)

    build_loft(bm, rings, closed_u=True, cap_bottom=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / n_th, r / n_z), mat_index=0)
    return link_mesh_object("Hero_TShirt", bm, [mats["tshirt"]], col)


def build_bomber_jacket(mats, col):
    """Tailored open navy bomber with smooth sloping shoulders (NO boxy caps!), narrow gunmetal zipper, ruched sleeves, and Left MA-1 pocket."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    n_z = 24
    n_s = 36
    rings = []
    for iz in range(n_z):
        tz = iz / (n_z - 1)
        z = 0.962 + tz * 0.532  # 0.962 hem -> 1.494 collar top
        if tz < 0.10:
            rx = 0.178 + 0.005 * (tz / 0.10)
            ry = 0.123 + 0.004 * (tz / 0.10)
            yc = 0.002
            gap_half = 0.066
        elif tz < 0.72:
            t = (tz - 0.10) / 0.62
            rx = 0.183 + 0.044 * math.sin(t * math.pi * 0.65)
            ry = 0.127 + 0.022 * math.sin(t * math.pi * 0.72)
            yc = 0.002 - 0.004 * t
            gap_half = 0.064 - 0.012 * t
        else:
            # Smooth anatomical trapezius shoulder slope into ribbed stand collar
            t = (tz - 0.72) / 0.28
            rx = 0.220 * (1.0 - t) + 0.078 * t
            ry = 0.141 * (1.0 - t) + 0.076 * t
            yc = -0.002 + 0.009 * t
            gap_half = 0.052 * (1.0 - t) + 0.042 * t

        ang_start = math.asin(min(0.95, gap_half / max(0.05, rx)))
        ang_span = 2.0 * math.pi - 2.0 * ang_start
        ring = []
        for s in range(n_s):
            frac = s / (n_s - 1)
            th = ang_start + frac * ang_span
            sx = math.sin(th)
            sy = -math.cos(th)
            # Subtle shoulder-drop contour on outer sides
            drop_z = 0.020 * (abs(sx) ** 2.2) * _smoothstep(0.68, 0.88, tz) * (1.0 - _smoothstep(0.90, 1.0, tz))
            ring.append(Vector((rx * sx, yc + ry * sy, z - drop_z)))
        rings.append(ring)

    vgrid = build_loft(
        bm,
        rings,
        closed_u=False,
        uv_layer=uv_layer,
        uv_fn=lambda r, s, co: (s / (n_s - 1), r / (n_z - 1)),
        mat_index=0,
    )
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        cz = f.calc_center_median().z
        if cz < 1.012 or cz > 1.448:
            f.material_index = 1

    # Narrow subtle gunmetal zipper tracks
    for edge_idx in (0, n_s - 1):
        side_x = 1.0 if edge_idx == 0 else -1.0
        z_pts = [vgrid[iz][edge_idx].co.copy() for iz in range(0, n_z - 3)]
        z_rings = []
        for pt in z_pts:
            z_rings.append([
                pt + Vector((-0.0018 * side_x, -0.0022, 0.0)),
                pt + Vector(( 0.0022 * side_x, -0.0022, 0.0)),
                pt + Vector(( 0.0022 * side_x,  0.0022, 0.0)),
                pt + Vector((-0.0018 * side_x,  0.0022, 0.0)),
            ])
        build_loft(bm, z_rings, closed_u=True, cap_bottom=True, cap_top=True, mat_index=2)
        if edge_idx == 0:
            bmesh.ops.create_cube(bm, size=0.009, matrix=Matrix.Translation(z_pts[0] + Vector((0.001, -0.002, -0.005))))

    # Smooth continuous deltoid-to-forearm pushed-up sleeves (angulates smoothly from chest side, NO protruding flat shoulder box!)
    for is_left, sign in ((True, 1.0), (False, -1.0)):
        sl_pts = [
            # Start deeply tucked inside upper chest shoulder seam sloping down naturally!
            (Vector((sign * 0.142, 0.002, 1.385)), 0.068, 0.072, 0.35),
            (Vector((sign * 0.188, 0.005, 1.368)), 0.068, 0.072, 0.25),
            (Vector((sign * 0.214, 0.008, 1.320)), 0.064, 0.066, 0.12),
            (Vector((sign * 0.228, 0.011, 1.260)), 0.061, 0.061, 0.05),
            (Vector((sign * 0.236, 0.012, 1.200)), 0.064, 0.063, 0.02),
            (Vector((sign * 0.242, 0.008, 1.148)), 0.063, 0.062, 0.00),
            (Vector((sign * 0.246, -0.002, 1.105)), 0.055, 0.054, 0.00),
            (Vector((sign * 0.248, -0.007, 1.068)), 0.043, 0.042, 0.00),
        ]
        sl_rings = []
        for idx, (c_s, rx_s, ry_s, tilt_arm) in enumerate(sl_pts):
            wave = 1.0 + (0.065 if idx in (3, 4, 5) and idx % 2 == 0 else 0.0)
            ring = []
            for s in range(24):
                th = (s / 24.0) * 2.0 * math.pi
                dx = rx_s * wave * math.cos(th)
                dy = ry_s * wave * math.sin(th)
                # Tilt top shoulder rings smoothly along trapezius angle
                dz = -dx * sign * tilt_arm
                ring.append(c_s + Vector((dx, dy, dz)))
            sl_rings.append(ring)

        build_loft(
            bm,
            sl_rings,
            closed_u=True,
            cap_bottom=False,
            cap_top=False,
            uv_layer=uv_layer,
            uv_fn=lambda r, s, co: (s / 24.0, r / len(sl_pts)),
            mat_index=0,
        )
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            fc = f.calc_center_median()
            if abs(fc.x) > 0.19 and fc.z < 1.095:
                f.material_index = 1

        # Left MA-1 Sleeve Zip Pocket (+X) contoured flush on bicep
        if is_left:
            pkt_c = Vector((0.278, 0.009, 1.280))
            m_pkt = Matrix.Translation(pkt_c) @ Matrix.Rotation(math.radians(-7.0), 4, "Y") @ Matrix.Diagonal((0.012, 0.056, 0.088, 1.0))
            res = bmesh.ops.create_cube(bm, size=1.0, matrix=m_pkt)
            for v in res["verts"]:
                for f in v.link_faces:
                    f.material_index = 0
            m_zip = Matrix.Translation(pkt_c + Vector((0.0065, -0.016, 0.0))) @ Matrix.Diagonal((0.004, 0.004, 0.078, 1.0))
            res_z = bmesh.ops.create_cube(bm, size=1.0, matrix=m_zip)
            for v in res_z["verts"]:
                for f in v.link_faces:
                    f.material_index = 2

    return link_mesh_object("Hero_BomberJacket", bm, [mats["jacket"], mats["jacket_rib"], mats["zipper"]], col)


def build_cargo_pants(mats, col):
    """Continuous pelvis-to-thigh tapered cargo trousers (NO horizontal hip shelf!) + thigh-hugging pleated cargo pockets."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # 1. Pelvis / Crotch Saddle lofted smoothly down into upper-thigh overlap (Z=0.975 down to Z=0.790!)
    # Instead of flat cap at Z=0.815, taper center inward smoothly into each leg's radius!
    hip_rings = []
    hip_specs = [
        (0.975, 0.168, 0.112, 0.002, 0.00),
        (0.940, 0.175, 0.118, 0.002, 0.00),
        (0.900, 0.183, 0.123, 0.003, 0.04),
        (0.860, 0.185, 0.120, 0.004, 0.22),
        (0.825, 0.182, 0.106, 0.005, 0.58),
        (0.795, 0.174, 0.086, 0.006, 0.85),
    ]
    for zz, rx, ry, yc, pinch in hip_specs:
        ring = []
        for s in range(32):
            th = (s / 32.0) * 2.0 * math.pi
            sx = math.sin(th)
            sy = -math.cos(th)
            # Pinch front/back center at x~0 cleanly into crotch Y-fork!
            crotch_pinch = pinch * (1.0 - _smoothstep(0.0, 0.42, abs(sx)))
            y_val = yc - (ry * (1.0 - 0.72 * crotch_pinch)) * math.cos(th)
            ring.append(Vector((rx * sx, y_val, zz)))
        hip_rings.append(ring)
    build_loft(bm, hip_rings, closed_u=True, cap_bottom=False, cap_top=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / 32.0, r / 6.0), mat_index=0)

    # 2. Both Tapered Cargo Legs starting smoothly inside pelvis (Z=0.875 down to Z=0.102)
    for sign in (1.0, -1.0):
        leg_specs = [
            (Vector((sign * 0.094,  0.004, 0.875)), 0.088, 0.095),
            (Vector((sign * 0.098,  0.003, 0.785)), 0.085, 0.090),
            (Vector((sign * 0.104,  0.002, 0.665)), 0.077, 0.082),
            (Vector((sign * 0.110, -0.004, 0.505)), 0.068, 0.072),
            (Vector((sign * 0.115,  0.003, 0.365)), 0.066, 0.070),
            (Vector((sign * 0.120,  0.008, 0.220)), 0.056, 0.058),
            (Vector((sign * 0.124,  0.010, 0.135)), 0.048, 0.050),
            (Vector((sign * 0.125,  0.010, 0.102)), 0.043, 0.045),
        ]
        l_rings = []
        for idx, (c_l, rx_l, ry_l) in enumerate(leg_specs):
            ring = []
            for s in range(24):
                th = (s / 24.0) * 2.0 * math.pi
                crease = 1.0 + (0.045 if idx == 3 else 0.0) * math.cos(th * 2.0)
                ring.append(c_l + Vector((rx_l * crease * math.cos(th), ry_l * crease * math.sin(th), 0.0)))
            l_rings.append(ring)
        build_loft(bm, l_rings, closed_u=True, cap_bottom=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / 24.0, r / len(leg_specs)), mat_index=0)

        # Curved thigh-hugging 3D bellows cargo pocket (wrapped along outer thigh arc!)
        p_rings = []
        for pz, pw_y, p_out in ((0.585, 0.052, 0.014), (0.640, 0.056, 0.018), (0.715, 0.054, 0.016), (0.742, 0.057, 0.020)):
            c_th = Vector((sign * 0.104, 0.002, pz))
            rx_th = 0.078
            ring = []
            for sy_i in (-1.0, -0.4, 0.4, 1.0):
                y_loc = c_th.y + sy_i * pw_y
                x_base = c_th.x + sign * math.sqrt(max(0.001, rx_th ** 2 - (y_loc * 0.55) ** 2))
                ring.append(Vector((x_base - sign * 0.004, y_loc, pz)))
            for sy_i in (1.0, 0.4, -0.4, -1.0):
                y_loc = c_th.y + sy_i * pw_y
                x_base = c_th.x + sign * math.sqrt(max(0.001, rx_th ** 2 - (y_loc * 0.55) ** 2))
                ring.append(Vector((x_base + sign * p_out, y_loc, pz)))
            p_rings.append(ring)
        build_loft(bm, p_rings, closed_u=True, cap_bottom=True, cap_top=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / 8.0, r / 4.0), mat_index=0)

    return link_mesh_object("Hero_CargoPants", bm, [mats["cargo"]], col)


def build_sneakers(mats, col):
    """Multi-panel grey/white/black/orange athletic sneakers with 3D laces and orange swoosh. Flat sole at Z=0.000."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for sign in (1.0, -1.0):
        cx = sign * 0.125
        yaw = sign * math.radians(7.0)
        rot_z = Matrix.Rotation(yaw, 4, "Z")

        def xform(pt: Vector) -> Vector:
            return Vector((cx, 0.0, 0.0)) + (rot_z @ pt)

        y_stations = [
            ( 0.082, 0.038, 0.000, 0.028, 0.104),
            ( 0.035, 0.045, 0.000, 0.026, 0.108),
            (-0.020, 0.046, 0.000, 0.024, 0.095),
            (-0.085, 0.048, 0.000, 0.021, 0.068),
            (-0.145, 0.044, 0.000, 0.017, 0.048),
            (-0.182, 0.026, 0.004, 0.015, 0.032),
        ]
        s_rings = []
        for y_p, hw, z_s, z_m, z_t in y_stations:
            pts_sec = [
                Vector((-hw * 0.85, y_p, z_s)),
                Vector(( hw * 0.85, y_p, z_s)),
                Vector(( hw * 1.04, y_p, z_m)),
                Vector(( hw * 0.96, y_p, (z_m + z_t) * 0.52)),
                Vector(( hw * 0.55, y_p, z_t * 0.95)),
                Vector(( 0.0,       y_p, z_t)),
                Vector((-hw * 0.55, y_p, z_t * 0.95)),
                Vector((-hw * 0.96, y_p, (z_m + z_t) * 0.52)),
                Vector((-hw * 1.04, y_p, z_m)),
            ]
            s_rings.append([xform(p) for p in pts_sec])

        build_loft(bm, s_rings, closed_u=True, cap_bottom=True, cap_top=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / 9.0, r / 6.0), mat_index=0)
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            fc = f.calc_center_median()
            if abs(fc.x - cx) < 0.08:
                if fc.z < 0.007:
                    f.material_index = 2
                elif fc.z < 0.027:
                    f.material_index = 1
                elif (fc.y > 0.022 and fc.z < 0.090) or (fc.y < -0.145 and fc.z < 0.045):
                    f.material_index = 2  # black heel counter + dark toe cap tip

        # Burnt-Orange Swoosh on outer AND inner sides
        for side_s in (sign, -sign):
            swoosh_pts = [
                xform(Vector((side_s * 0.047,  0.042, 0.062))),
                xform(Vector((side_s * 0.049, -0.008, 0.040))),
                xform(Vector((side_s * 0.049, -0.068, 0.048))),
                xform(Vector((side_s * 0.044, -0.112, 0.046))),
            ]
            sw_rings = []
            for idx, pt in enumerate(swoosh_pts):
                h_s = 0.009 if idx in (1, 2) else 0.005
                sw_rings.append([
                    pt + Vector((0.0, 0.0, -h_s)),
                    pt + Vector((side_s * 0.004, 0.0, 0.0)),
                    pt + Vector((0.0, 0.0, h_s)),
                ])
            build_loft(bm, sw_rings, closed_u=True, cap_bottom=True, cap_top=True, mat_index=3)

        # Crisscross 3D shoelaces + orange eyelets + orange tongue badge
        for li in range(4):
            y_l = -0.032 - li * 0.022
            z_l = 0.090 - li * 0.011
            p_l = xform(Vector((-0.024, y_l, z_l)))
            p_r = xform(Vector(( 0.024, y_l - 0.008, z_l - 0.002)))
            res_l = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((p_l + p_r) * 0.5) @ rot_z @ Matrix.Diagonal((0.050, 0.006, 0.004, 1.0)))
            for v in res_l["verts"]:
                for f in v.link_faces:
                    f.material_index = 4
        res_t = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(xform(Vector((0.0, -0.014, 0.106)))) @ rot_z @ Matrix.Diagonal((0.024, 0.008, 0.016, 1.0)))
        for v in res_t["verts"]:
            for f in v.link_faces:
                f.material_index = 3

    return link_mesh_object("Hero_Sneakers", bm, [mats["sneaker_upper"], mats["sneaker_white"], mats["sneaker_black"], mats["sneaker_orange"], mats["sneaker_laces"]], col)


def build_backpack(mats, col):
    """Black tech backpack contoured tightly onto back + smooth sloping shoulder straps & chest buckles."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    bp_rings = []
    bp_specs = [
        (1.055, 0.125, 0.065, 0.205),
        (1.115, 0.142, 0.078, 0.215),
        (1.225, 0.148, 0.082, 0.218),
        (1.345, 0.142, 0.075, 0.210),
        (1.425, 0.118, 0.056, 0.195),
        (1.455, 0.078, 0.036, 0.178),
    ]
    for zz, rx, ry, yc in bp_specs:
        ring = []
        for s in range(24):
            th = (s / 24.0) * 2.0 * math.pi
            dy = math.sin(th) * ry
            if dy < 0.0:
                dy *= 0.68
            ring.append(Vector((math.cos(th) * rx, yc + dy, zz)))
        bp_rings.append(ring)
    build_loft(bm, bp_rings, closed_u=True, cap_bottom=True, cap_top=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / 24.0, r / 6.0), mat_index=0)

    out_rings = []
    for zz, rx, ry in [(1.075, 0.110, 0.032), (1.155, 0.122, 0.038), (1.255, 0.116, 0.034), (1.305, 0.095, 0.022)]:
        ring = []
        for s in range(18):
            th = (s / 18.0) * 2.0 * math.pi
            ring.append(Vector((math.cos(th) * rx, 0.285 + math.sin(th) * ry, zz)))
        out_rings.append(ring)
    build_loft(bm, out_rings, closed_u=True, cap_bottom=True, cap_top=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / 18.0, r / 4.0), mat_index=0)

    for sign in (1.0, -1.0):
        strap_path = [
            Vector((sign * 0.092,  0.145, 1.400)),
            Vector((sign * 0.116,  0.088, 1.440)),
            Vector((sign * 0.130,  0.002, 1.444)),
            Vector((sign * 0.134, -0.096, 1.396)),
            Vector((sign * 0.142, -0.136, 1.312)),
            Vector((sign * 0.156, -0.138, 1.215)),
            Vector((sign * 0.186, -0.070, 1.135)),
            Vector((sign * 0.155,  0.095, 1.095)),
        ]
        st_rings = []
        for idx, pt in enumerate(strap_path):
            w = 0.025 if idx < 5 else 0.014
            t = 0.007 if idx < 5 else 0.005
            p_prev = strap_path[max(0, idx - 1)]
            p_next = strap_path[min(len(strap_path) - 1, idx + 1)]
            tang = (p_next - p_prev).normalized()
            side_v = tang.cross(Vector((0.0, 1.0, 0.0)))
            if side_v.length < 0.1:
                side_v = Vector((1.0, 0.0, 0.0))
            side_v.normalize()
            norm_v = side_v.cross(tang).normalized()
            if norm_v.dot(Vector((pt.x, pt.y, 0.0))) < 0:
                norm_v = -norm_v
            st_rings.append([
                pt - side_v * w - norm_v * t * 0.3,
                pt + side_v * w - norm_v * t * 0.3,
                pt + side_v * w + norm_v * t,
                pt - side_v * w + norm_v * t,
            ])
        build_loft(bm, st_rings, closed_u=True, cap_bottom=True, cap_top=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / 4.0, r / 8.0), mat_index=0)

        b_pt = Vector((sign * 0.138, -0.141, 1.320))
        res_b = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(b_pt) @ Matrix.Diagonal((0.042, 0.014, 0.022, 1.0)))
        for v in res_b["verts"]:
            for f in v.link_faces:
                f.material_index = 1

    return link_mesh_object("Hero_Backpack", bm, [mats["backpack"], mats["backpack_buckle"]], col)


def build_wristwear(mats, col):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    lw = Vector((0.260, -0.048, 0.916))
    st_rings = []
    for zz in (0.904, 0.928):
        ring = []
        for s in range(20):
            th = (s / 20.0) * 2.0 * math.pi
            ring.append(Vector((lw.x + 0.031 * math.cos(th), lw.y + 0.025 * math.sin(th), zz)))
        st_rings.append(ring)
    build_loft(bm, st_rings, closed_u=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (s / 20.0, r), mat_index=0)

    dial_c = lw + Vector((0.030, -0.008, 0.0))
    rot_w = Matrix.Translation(dial_c) @ Matrix.Rotation(math.radians(-14.0), 4, "Z") @ Matrix.Rotation(math.radians(90.0), 4, "Y")
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=24, radius1=0.020, radius2=0.019, depth=0.010, matrix=rot_w)
    dial_verts = []
    for s in range(20):
        th = (s / 20.0) * 2.0 * math.pi
        p_local = Vector((math.cos(th) * 0.0165, math.sin(th) * 0.0165, 0.0056))
        dial_verts.append((bm.verts.new(rot_w @ p_local), (0.5 + 0.45 * math.cos(th), 0.5 + 0.45 * math.sin(th))))
    f_dial = bm.faces.new([dv[0] for dv in dial_verts])
    f_dial.material_index = 1
    for lp, (_, uv) in zip(f_dial.loops, dial_verts):
        lp[uv_layer].uv = uv

    rw = Vector((-0.260, -0.048, 0.916))
    for z_off in (-0.005, 0.005):
        br_rings = []
        for s in range(20):
            th = (s / 20.0) * 2.0 * math.pi
            c_b = Vector((rw.x + 0.029 * math.cos(th), rw.y + 0.024 * math.sin(th), rw.z + z_off))
            n_out = Vector((math.cos(th), math.sin(th), 0.0))
            br_rings.append([
                c_b - Vector((0.0, 0.0, 0.0030)) - n_out * 0.001,
                c_b - Vector((0.0, 0.0, 0.0030)) + n_out * 0.0035,
                c_b + Vector((0.0, 0.0, 0.0030)) + n_out * 0.0035,
                c_b + Vector((0.0, 0.0, 0.0030)) - n_out * 0.001,
            ])
        build_loft(bm, br_rings, closed_u=True, uv_layer=uv_layer, uv_fn=lambda r, s, co: (r / 20.0, s / 4.0), mat_index=2)

    return link_mesh_object("Hero_Wristwear", bm, [mats["watch_case"], mats["watch_dial"], mats["bracelet"]], col)


def build_all_hero_meshes(mats, col):
    objs = {}
    objs["head"] = build_head_and_face(mats, col)
    eye_l, eye_r = build_eyes(mats, col)
    objs["eye_l"] = eye_l
    objs["eye_r"] = eye_r
    objs["oral"] = build_oral_cavity(mats, col)
    hair_obj, beard_obj = build_hair_and_beard(mats, col)
    objs["hair"] = hair_obj
    objs["beard"] = beard_obj
    objs["body_skin"] = build_body_skin(mats, col)
    objs["tshirt"] = build_tshirt(mats, col)
    objs["jacket"] = build_bomber_jacket(mats, col)
    objs["cargo"] = build_cargo_pants(mats, col)
    objs["sneakers"] = build_sneakers(mats, col)
    objs["backpack"] = build_backpack(mats, col)
    objs["wristwear"] = build_wristwear(mats, col)
    return objs
