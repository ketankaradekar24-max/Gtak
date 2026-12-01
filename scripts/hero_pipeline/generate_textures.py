#!/usr/bin/env python3
"""
Phase 2 Hero Texture Generator v3:
 - Seamless connected Virat Kohli boxed beard, moustache, soul patch, and temple/cheek fade (NO disconnected blobs!).
 - Rounded M-shaped hairline & temple fade (NO square forehead cutout!).
 - Expressive arched eyebrows, subtle eyelash rim, natural warm Indian wheatish-tan skin, realistic lips.
 - Rich, high-contrast black-and-grey shaded left-forearm sleeve tattoo (clearly visible at full-body & 3/4 distance).
"""

import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
TEX_DIR = os.path.join(ROOT_DIR, "assets_src/hero_virat/textures")
os.makedirs(TEX_DIR, exist_ok=True)


def save_jpg(arr: np.ndarray, name: str, quality: int = 92) -> None:
    path = os.path.join(TEX_DIR, name)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    img.save(path, format="JPEG", quality=quality, optimize=True)
    print(f"TEX_OK: {name} ({img.size[0]}x{img.size[1]})")


def save_png(arr: np.ndarray, name: str, mode: str = "RGBA") -> None:
    path = os.path.join(TEX_DIR, name)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode=mode)
    img.save(path, format="PNG", optimize=True)
    print(f"TEX_OK: {name} ({img.size[0]}x{img.size[1]})")


def fbm_noise(h: int, w: int, seed: int = 42, octaves=(4, 12, 32, 96)) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    weight_sum = 0.0
    for idx, grid in enumerate(octaves):
        gh = max(2, grid)
        gw = max(2, int(grid * (w / max(1, h))))
        base = rng.random((gh, gw), dtype=np.float32)
        pil = Image.fromarray((base * 255.0).astype(np.uint8), mode="L").resize(
            (w, h), resample=Image.Resampling.BICUBIC
        )
        weight = 1.0 / (1.8 ** idx)
        acc += (np.asarray(pil, dtype=np.float32) / 255.0) * weight
        weight_sum += weight
    return acc / max(1e-6, weight_sum)


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    gx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    gy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    nx = -gx * strength
    ny = gy * strength
    nz = np.ones_like(height)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    out = np.stack([nx / norm, ny / norm, nz / norm], axis=-1)
    return (out * 0.5 + 0.5) * 255.0


def soft_ellipse(yy, xx, cy, cx, ry, rx, power=2.0):
    d = np.sqrt(((yy - cy) / max(1e-4, ry)) ** 2 + ((xx - cx) / max(1e-4, rx)) ** 2)
    return np.clip(1.0 - d, 0.0, 1.0) ** power


def generate_head_maps():
    W, H = 1536, 1536
    v = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    u = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]
    du = u - 0.50
    adu = np.abs(du)

    # Warm rich North Indian wheatish-tan skin base
    base_r = np.full((H, W), 174.0, dtype=np.float32)
    base_g = np.full((H, W), 118.0, dtype=np.float32)
    base_b = np.full((H, W), 83.0, dtype=np.float32)

    macro_var = fbm_noise(H, W, seed=101, octaves=(6, 18, 48)) - 0.5
    pores = fbm_noise(H, W, seed=202, octaves=(80, 220, 440)) - 0.5

    base_r += macro_var * 12.0 + pores * 7.0
    base_g += macro_var * 9.0 + pores * 6.0
    base_b += macro_var * 7.0 + pores * 5.0

    # Natural subdermal warmth on cheekbones, nose, ears
    cheek_l = soft_ellipse(v, u, 0.485, 0.576, 0.052, 0.045, 1.7)
    cheek_r = soft_ellipse(v, u, 0.485, 0.424, 0.052, 0.045, 1.7)
    nose_flush = soft_ellipse(v, u, 0.490, 0.50, 0.055, 0.020, 1.6)
    ear_l = soft_ellipse(v, u, 0.47, 0.745, 0.068, 0.036, 1.6)
    ear_r = soft_ellipse(v, u, 0.47, 0.255, 0.068, 0.036, 1.6)
    flush = np.clip(cheek_l + cheek_r + 0.75 * nose_flush + 0.65 * (ear_l + ear_r), 0.0, 1.0)
    base_r += flush * 15.0
    base_g -= flush * 3.0
    base_b -= flush * 5.0

    # Subtle eye-socket depth + crisp upper/lower lash contour around eyes (u=0.50+-0.056, v=0.398)
    orb_l = soft_ellipse(v, u, 0.402, 0.556, 0.022, 0.026, 1.8)
    orb_r = soft_ellipse(v, u, 0.402, 0.444, 0.022, 0.026, 1.8)
    lash_l = soft_ellipse(v, u, 0.386, 0.556, 0.0046, 0.024, 1.4)
    lash_r = soft_ellipse(v, u, 0.386, 0.444, 0.0046, 0.024, 1.4)
    orb = np.clip(orb_l + orb_r, 0.0, 1.0)
    lashes = np.clip(lash_l + lash_r, 0.0, 1.0)
    base_r -= orb * 18.0 + lashes * 92.0
    base_g -= orb * 16.0 + lashes * 74.0
    base_b -= orb * 13.0 + lashes * 60.0

    # Forehead & nose bridge specular highlight
    forehead_hi = soft_ellipse(v, u, 0.290, 0.50, 0.048, 0.062, 1.5)
    nose_hi = soft_ellipse(v, u, 0.445, 0.50, 0.042, 0.008, 1.5)
    hi = np.clip(forehead_hi + 0.85 * nose_hi, 0.0, 1.0)
    base_r += hi * 10.0
    base_g += hi * 7.0
    base_b += hi * 4.5

    # Expressive Virat eyebrows (lowered slightly near orbital rim v ~ 0.366, bold dense dark charcoal)
    brow_mask = np.zeros((H, W), dtype=np.float32)
    for side in (-1.0, 1.0):
        bx = 0.50 + side * 0.056
        by = 0.366 - 0.010 * np.exp(-((u - (0.50 + side * 0.062)) / 0.022) ** 2)
        d_u = np.abs(u - bx) / 0.038
        d_v = np.abs(v - by) / 0.0105
        m = np.clip(1.0 - (d_u ** 2.2 + d_v ** 1.8), 0.0, 1.0) ** 1.05
        brow_mask = np.maximum(brow_mask, m)
    hair_grain = fbm_noise(H, W, seed=303, octaves=(140, 360))
    brow_alpha = np.clip(brow_mask * (0.86 + 0.36 * hair_grain), 0.0, 0.98)
    base_r = base_r * (1.0 - brow_alpha) + 12.0 * brow_alpha
    base_g = base_g * (1.0 - brow_alpha) + 11.0 * brow_alpha
    base_b = base_b * (1.0 - brow_alpha) + 11.0 * brow_alpha

    # Nostril wing shadows (at nose base v=0.522, u=0.50+-0.017)
    nos_l = soft_ellipse(v, u, 0.520, 0.517, 0.006, 0.007, 1.6)
    nos_r = soft_ellipse(v, u, 0.520, 0.483, 0.006, 0.007, 1.6)
    nos_shad = np.clip(nos_l + nos_r, 0.0, 1.0)
    base_r -= nos_shad * 38.0
    base_g -= nos_shad * 32.0
    base_b -= nos_shad * 28.0

    # Natural lips (warm rose-terracotta with crisp inner line)
    upper_lip = soft_ellipse(v, u, 0.562, 0.50, 0.011, 0.032, 1.35)
    lower_lip = soft_ellipse(v, u, 0.576, 0.50, 0.013, 0.029, 1.30)
    lip_line = soft_ellipse(v, u, 0.569, 0.50, 0.0032, 0.033, 1.2)
    lip_m = np.clip(np.maximum(upper_lip, lower_lip) * 0.90, 0.0, 1.0)
    base_r = base_r * (1.0 - lip_m * 0.55) + 138.0 * (lip_m * 0.55) - lip_line * 48.0
    base_g = base_g * (1.0 - lip_m * 0.62) + 72.0 * (lip_m * 0.62) - lip_line * 42.0
    base_b = base_b * (1.0 - lip_m * 0.58) + 66.0 * (lip_m * 0.58) - lip_line * 36.0

    # SEAMLESS CONNECTED VIRAT KOHLI BEARD + MOUSTACHE + SIDEBURN FADE (analytical boundary, ZERO blobs!)
    # Upper cheek beard curve: rises smoothly from chin/mouth corners (u=0.50+-0.04, v=0.585)
    # up along cheekbones (u=0.50+-0.15, v=0.515) into sideburns (u=0.50+-0.165, v=0.38..0.52)
    upper_cheek_v = 0.588 - 0.145 * np.clip((adu - 0.030) / 0.135, 0.0, 1.0) ** 1.15
    # Neckline bottom border: crisp rounded curve under chin (v=0.695 at center -> 0.645 on jaw sides)
    lower_neck_v = 0.705 - 0.065 * np.clip(adu / 0.165, 0.0, 1.0) ** 1.6
    # Taper sideburns smoothly into cheeks without a hard vertical box step
    side_fade = np.clip((0.180 - adu) / 0.036, 0.0, 1.0)
    jaw_in = np.clip((v - upper_cheek_v) / 0.022, 0.0, 1.0) * np.clip((lower_neck_v - v) / 0.024, 0.0, 1.0)
    sideburn_band = np.clip((v - 0.33) / 0.045, 0.0, 1.0) * np.clip((0.55 - v) / 0.04, 0.0, 1.0) * np.clip((adu - 0.135) / 0.018, 0.0, 1.0) * side_fade

    # Connected Moustache + Soul-Patch + Goatee corners around mouth!
    stache_arch_v = 0.542 + 0.022 * np.clip(adu / 0.044, 0.0, 1.0) ** 1.8
    stache_m = np.clip(1.0 - (np.abs(v - stache_arch_v) / 0.0125) ** 2.0, 0.0, 1.0) * np.clip((0.048 - adu) / 0.010, 0.0, 1.0)
    corner_l = soft_ellipse(v, u, 0.574, 0.541, 0.026, 0.014, 1.5)
    corner_r = soft_ellipse(v, u, 0.574, 0.459, 0.026, 0.014, 1.5)
    soul_patch = soft_ellipse(v, u, 0.594, 0.500, 0.016, 0.014, 1.5)

    beard_shape = np.maximum.reduce([
        jaw_in * side_fade,
        sideburn_band * 0.85,
        stache_m,
        corner_l,
        corner_r,
        soul_patch,
    ])
    mouth_clear = soft_ellipse(v, u, 0.569, 0.50, 0.0180, 0.035, 1.8)
    beard_shape = np.clip(beard_shape * (1.0 - mouth_clear * 0.99), 0.0, 1.0)

    # Smooth Rounded Forehead / Temple Fade Scalp (blends seamlessly into Hero_Hair!)
    forehead_line_v = 0.232 + 0.052 * np.clip(adu / 0.15, 0.0, 1.0) ** 1.8
    nape_line_v = 0.520 - 0.10 * np.clip((0.50 - adu) / 0.25, 0.0, 1.0)
    scalp_front = np.clip((forehead_line_v - v) / 0.032, 0.0, 1.0)
    scalp_back = np.clip((nape_line_v - v) / 0.075, 0.0, 1.0) * np.clip((adu - 0.165) / 0.055, 0.0, 1.0)
    scalp_mask = np.clip(np.maximum(scalp_front, scalp_back), 0.0, 1.0)

    stubble_tex = fbm_noise(H, W, seed=404, octaves=(160, 420))
    beard_alpha = np.clip(beard_shape * (0.84 + 0.22 * stubble_tex), 0.0, 0.98)
    hair_total = np.clip(np.maximum(beard_alpha, scalp_mask * (0.86 + 0.20 * stubble_tex)), 0.0, 0.98)

    base_r = base_r * (1.0 - hair_total) + 12.0 * hair_total
    base_g = base_g * (1.0 - hair_total) + 11.0 * hair_total
    base_b = base_b * (1.0 - hair_total) + 11.0 * hair_total

    # Subtle neck shadow under jaw
    neck_shad = soft_ellipse(v, u, 0.745, 0.50, 0.075, 0.14, 1.5)
    base_r -= neck_shad * 16.0
    base_g -= neck_shad * 13.0
    base_b -= neck_shad * 10.0

    # Small left-cheek mole
    mole = soft_ellipse(v, u, 0.515, 0.578, 0.0028, 0.0028, 1.6)
    base_r = base_r * (1.0 - mole * 0.65) + 46.0 * (mole * 0.65)
    base_g = base_g * (1.0 - mole * 0.65) + 28.0 * (mole * 0.65)
    base_b = base_b * (1.0 - mole * 0.65) + 20.0 * (mole * 0.65)

    save_jpg(np.stack([base_r, base_g, base_b], axis=-1), "hero_head_albedo.jpg", quality=93)

    nh, nw = 1024, 1024
    pores_n = fbm_noise(nh, nw, seed=505, octaves=(96, 220, 420))
    hair_n = np.asarray(
        Image.fromarray((hair_total * 255.0).astype(np.uint8), mode="L").resize((nw, nh), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0
    save_jpg(height_to_normal(pores_n * 0.40 + hair_n * pores_n * 0.90, strength=1.8), "hero_head_normal.jpg", quality=88)

    rh, rw = 1024, 1024
    v_r = np.linspace(0.0, 1.0, rh, dtype=np.float32)[:, None]
    u_r = np.linspace(0.0, 1.0, rw, dtype=np.float32)[None, :]
    tzone = np.clip(
        soft_ellipse(v_r, u_r, 0.29, 0.50, 0.075, 0.075, 1.5)
        + soft_ellipse(v_r, u_r, 0.45, 0.50, 0.075, 0.025, 1.5),
        0.0,
        1.0,
    )
    hair_r = np.asarray(
        Image.fromarray((hair_total * 255.0).astype(np.uint8), mode="L").resize((rw, rh), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0
    pore_r = fbm_noise(rh, rw, seed=606, octaves=(64, 180))
    rough = 0.56 - 0.14 * tzone + 0.05 * (pore_r - 0.5)
    rough = rough * (1.0 - hair_r) + 0.82 * hair_r
    save_jpg(np.repeat((rough * 255.0)[..., None], 3, axis=-1), "hero_head_roughness.jpg", quality=88)


def generate_body_skin_and_tattoo():
    W, H = 1024, 1024
    y = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]

    noise = fbm_noise(H, W, seed=707, octaves=(12, 48, 160)) - 0.5
    r = np.full((H, W), 172.0, dtype=np.float32) + noise * 10.0
    g = np.full((H, W), 116.0, dtype=np.float32) + noise * 8.0
    b = np.full((H, W), 82.0, dtype=np.float32) + noise * 6.0

    knuckle_l = soft_ellipse(y, x, 0.86, 0.25, 0.08, 0.18, 1.5)
    knuckle_r = soft_ellipse(y, x, 0.86, 0.75, 0.08, 0.18, 1.5)
    k = np.clip(knuckle_l + knuckle_r, 0.0, 1.0)
    r += k * 8.0
    g -= k * 3.0
    b -= k * 4.0

    # ORGANIC BLACK-AND-GREY REALISM SLEEVE TATTOO on Left Forearm (u in [0.02, 0.48], v_img in [0.21, 0.55])
    # Wraps organically around forearm with flowing shaded filigree, ornamental medallions & skin negative space
    tat_canvas = Image.new("L", (W, H), 0)
    draw = ImageDraw.Draw(tat_canvas)

    # Organic shaded smoky ink wash background (irregular contour top & bottom, NOT a sharp rectangle!)
    ink_fbm = fbm_noise(H, W, seed=711, octaves=(10, 28, 72))
    wash = np.clip((ink_fbm - 0.30) * 1.9, 0.18, 0.78)

    # Ornamental mandala/eye motifs & curved tribal filigree wrapping organically along sleeve
    medallions = [
        (0.14, 0.29, 54, 12),
        (0.28, 0.35, 62, 16),
        (0.40, 0.28, 48, 10),
        (0.11, 0.43, 46, 12),
        (0.26, 0.47, 52, 14),
        (0.39, 0.43, 44, 10),
    ]
    for cu, cv, rad, spokes in medallions:
        cx, cy = int(W * cu), int(H * cv)
        draw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=215)
        draw.ellipse([cx - int(rad * 0.76), cy - int(rad * 0.76), cx + int(rad * 0.76), cy + int(rad * 0.76)], fill=45)
        draw.ellipse([cx - int(rad * 0.54), cy - int(rad * 0.54), cx + int(rad * 0.54), cy + int(rad * 0.54)], fill=235)
        for k_ang in range(spokes):
            ang = k_ang * (2.0 * math.pi / spokes)
            x1 = cx + int(math.cos(ang) * rad)
            y1 = cy + int(math.sin(ang) * rad)
            draw.line([cx, cy, x1, y1], fill=28, width=4)
        draw.ellipse([cx - 11, cy - 11, cx + 11, cy + 11], fill=40)

    # Organic swirling shading ribbons & tapering cuff arcs
    for arc_y in (0.24, 0.33, 0.41, 0.49):
        pts_arc = []
        for si in range(25):
            su = 0.03 + (si / 24.0) * 0.44
            sv = arc_y + 0.025 * math.sin(su * 18.0 + arc_y * 12.0)
            pts_arc.append((int(W * su), int(H * sv)))
        draw.line(pts_arc, fill=230, width=9)

    tat_blur = tat_canvas.filter(ImageFilter.GaussianBlur(radius=4.5))
    tat_sharp = np.asarray(tat_canvas, dtype=np.float32) / 255.0
    tat_soft = np.asarray(tat_blur, dtype=np.float32) / 255.0

    # Taper smoothly above elbow & cleanly 2cm above wristwatch cuff
    v_top = 0.21 + 0.028 * np.sin(x * 26.0)
    v_bot = 0.535 + 0.020 * np.cos(x * 22.0)
    u_mask = np.clip((x - 0.020) / 0.015, 0.0, 1.0) * np.clip((0.480 - x) / 0.015, 0.0, 1.0)
    v_mask = np.clip((y - v_top) / 0.028, 0.0, 1.0) * np.clip((v_bot - y) / 0.022, 0.0, 1.0)
    tat_combo = np.clip(wash * 0.58 + tat_sharp * 0.52 + tat_soft * 0.28, 0.0, 1.0)
    tat_alpha = np.clip(tat_combo * u_mask * v_mask, 0.0, 0.80)

    ink_r, ink_g, ink_b = 28.0, 34.0, 42.0
    r = r * (1.0 - tat_alpha) + ink_r * tat_alpha
    g = g * (1.0 - tat_alpha) + ink_g * tat_alpha
    b = b * (1.0 - tat_alpha) + ink_b * tat_alpha

    save_jpg(np.stack([r, g, b], axis=-1), "hero_body_skin_albedo.jpg", quality=91)

    bh, bw = 512, 512
    bnoise = fbm_noise(bh, bw, seed=708, octaves=(48, 128))
    save_jpg(height_to_normal(bnoise, strength=1.1), "hero_body_skin_normal.jpg", quality=86)
    brough = np.repeat(((0.52 + (bnoise - 0.5) * 0.08) * 255.0)[..., None], 3, axis=-1)
    save_jpg(brough, "hero_body_skin_roughness.jpg", quality=85)


def generate_eye_and_hair_cards():
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / (S - 1)
    dx = xx - 0.5
    dy = yy - 0.5
    rad = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)

    r = np.full((S, S), 236.0, dtype=np.float32) - np.clip((rad - 0.27) * 90.0, 0.0, 35.0)
    g = np.full((S, S), 229.0, dtype=np.float32) - np.clip((rad - 0.27) * 120.0, 0.0, 48.0)
    b = np.full((S, S), 225.0, dtype=np.float32) - np.clip((rad - 0.27) * 125.0, 0.0, 50.0)

    fibers = 0.5 + 0.5 * np.sin(ang * 44.0 + np.sin(rad * 60.0) * 1.8)
    iris_mask = np.clip((0.285 - rad) / 0.015, 0.0, 1.0)
    limbal = np.exp(-((rad - 0.272) / 0.014) ** 2)
    iris_r = 46.0 + fibers * 26.0 - limbal * 28.0
    iris_g = 26.0 + fibers * 15.0 - limbal * 16.0
    iris_b = 15.0 + fibers * 9.0 - limbal * 10.0

    r = r * (1.0 - iris_mask) + iris_r * iris_mask
    g = g * (1.0 - iris_mask) + iris_g * iris_mask
    b = b * (1.0 - iris_mask) + iris_b * iris_mask

    pupil = np.clip((0.120 - rad) / 0.008, 0.0, 1.0)
    r = r * (1.0 - pupil) + 8.0 * pupil
    g = g * (1.0 - pupil) + 8.0 * pupil
    b = b * (1.0 - pupil) + 10.0 * pupil
    save_jpg(np.stack([r, g, b], axis=-1), "hero_eye_albedo.jpg", quality=92)

    HS = 512
    hy = np.linspace(0.0, 1.0, HS, dtype=np.float32)[:, None]
    hx = np.linspace(0.0, 1.0, HS, dtype=np.float32)[None, :]
    # Subtle fine directional brushed hair flow (NOT wavy knitted wool stripes!)
    hair_flow = fbm_noise(HS, HS, seed=412, octaves=(12, 48, 160))
    strand_fine = np.sin(hx * 220.0 + hair_flow * 4.5) * 0.5 + 0.5
    strands = 0.65 * hair_flow + 0.35 * strand_fine
    tip_taper = np.clip((hy - 0.04) / 0.35, 0.0, 1.0)
    side_taper = np.clip(1.0 - (np.abs(hx - 0.5) / 0.5) ** 2.2, 0.0, 1.0)
    alpha = np.clip((strands * 0.85 + 0.25) * tip_taper * side_taper, 0.0, 1.0)
    hr = 12.0 + strands * 12.0
    hg = 11.0 + strands * 11.0
    hb = 11.0 + strands * 11.0
    save_png(np.stack([hr, hg, hb, alpha * 255.0], axis=-1), "hero_hair_albedo.png", mode="RGBA")
    save_jpg(height_to_normal(strands * 0.55, strength=1.1), "hero_hair_normal.jpg", quality=85)


def generate_fabric_and_gear_maps():
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)

    twill = 0.5 + 0.5 * np.sin((xx + yy) * 0.85) * np.cos((xx - yy) * 0.25)
    j_noise = fbm_noise(S, S, seed=801, octaves=(8, 32, 96)) - 0.5
    jr = 15.0 + twill * 6.0 + j_noise * 7.0
    jg = 22.0 + twill * 8.0 + j_noise * 7.0
    jb = 40.0 + twill * 12.0 + j_noise * 9.0
    save_jpg(np.stack([jr, jg, jb], axis=-1), "hero_jacket_albedo.jpg", quality=88)
    save_jpg(height_to_normal(twill * 0.42 + j_noise * 0.25, strength=1.4), "hero_jacket_normal.jpg", quality=86)
    jrough = np.repeat(((0.48 + twill * 0.07 + j_noise * 0.04) * 255.0)[..., None], 3, axis=-1)
    save_jpg(jrough, "hero_jacket_roughness.jpg", quality=85)

    knit = 0.5 + 0.5 * np.sin(xx * 1.15) * np.sin(yy * 0.95)
    t_slub = fbm_noise(S, S, seed=802, octaves=(16, 64, 180)) - 0.5
    t_base = 88.0 + t_slub * 20.0 + knit * 6.0
    save_jpg(np.stack([t_base, t_base + 2.0, t_base + 4.0], axis=-1), "hero_tshirt_albedo.jpg", quality=88)
    save_jpg(height_to_normal(knit * 0.4 + t_slub * 0.25, strength=1.3), "hero_tshirt_normal.jpg", quality=85)

    ripstop = np.maximum(
        (np.mod(xx, 16.0) < 1.5).astype(np.float32),
        (np.mod(yy, 16.0) < 1.5).astype(np.float32),
    )
    c_noise = fbm_noise(S, S, seed=803, octaves=(8, 24, 96)) - 0.5
    c_base = 25.0 + ripstop * 5.0 + c_noise * 9.0
    save_jpg(np.stack([c_base, c_base + 1.0, c_base + 3.0], axis=-1), "hero_cargo_albedo.jpg", quality=88)
    save_jpg(height_to_normal(ripstop * 0.35 + c_noise * 0.28, strength=1.5), "hero_cargo_normal.jpg", quality=85)
    crough = np.repeat(((0.76 + c_noise * 0.07 - ripstop * 0.05) * 255.0)[..., None], 3, axis=-1)
    save_jpg(crough, "hero_cargo_roughness.jpg", quality=85)

    ballistic = 0.5 + 0.5 * np.sin(xx * 1.4) * np.sin(yy * 1.4)
    bp_n = fbm_noise(S, S, seed=804, octaves=(12, 48)) - 0.5
    bp = 20.0 + ballistic * 7.0 + bp_n * 6.0
    save_jpg(np.stack([bp, bp + 1.0, bp + 2.0], axis=-1), "hero_backpack_albedo.jpg", quality=88)
    save_jpg(height_to_normal(ballistic * 0.5 + bp_n * 0.2, strength=1.8), "hero_backpack_normal.jpg", quality=85)

    mesh_h = 0.5 + 0.5 * np.sin(xx * 0.9) * np.cos(yy * 0.9)
    save_jpg(height_to_normal(mesh_h, strength=1.6), "hero_sneaker_normal.jpg", quality=85)

    dial = Image.new("RGB", (S, S), (16, 18, 22))
    dd = ImageDraw.Draw(dial)
    c = S // 2
    dd.ellipse([18, 18, S - 18, S - 18], outline=(62, 66, 74), width=10)
    for k in range(60):
        ang = k * (math.pi / 30.0)
        r_in = 192 if k % 5 == 0 else 206
        r_out = 222
        col = (212, 216, 224) if k % 5 == 0 else (112, 116, 124)
        w = 4 if k % 5 == 0 else 2
        dd.line(
            [c + math.cos(ang) * r_in, c + math.sin(ang) * r_in, c + math.cos(ang) * r_out, c + math.sin(ang) * r_out],
            fill=col,
            width=w,
        )
    for scx, scy in [(c - 64, c), (c + 64, c), (c, c + 64)]:
        dd.ellipse([scx - 36, scy - 36, scx + 36, scy + 36], fill=(22, 24, 29), outline=(72, 76, 84), width=2)
    dd.line([c, c, c - 78, c - 62], fill=(230, 232, 238), width=8)
    dd.line([c, c, c + 108, c - 84], fill=(235, 236, 240), width=5)
    dd.line([c, c, c + 20, c + 140], fill=(215, 110, 40), width=2)
    dd.ellipse([c - 10, c - 10, c + 10, c + 10], fill=(180, 184, 190))
    dial.save(os.path.join(TEX_DIR, "hero_watch_dial.jpg"), format="JPEG", quality=92)
    print("TEX_OK: hero_watch_dial.jpg (512x512)")


if __name__ == "__main__":
    generate_head_maps()
    generate_body_skin_and_tattoo()
    generate_eye_and_hair_cards()
    generate_fabric_and_gear_maps()
    print("ALL_HERO_TEXTURES_V3_READY")
