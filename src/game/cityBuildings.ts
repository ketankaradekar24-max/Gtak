import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CityBuildingType } from './cityDistricts';
import { TextureBundle } from './textures';

export type CityMatKey =
  | 'plinthGranite'
  | 'concreteUrban'
  | 'plasterTint'
  | 'comShop1'
  | 'comShop2'
  | 'resFacade1'
  | 'resFacade2'
  | 'itGlassBlue'
  | 'itGlassTeal'
  | 'itGlassDark'
  | 'indWall'
  | 'marketMat'
  | 'trimDark'
  | 'trimLight'
  | 'awningTint'
  | 'roofTile'
  | 'tankBlack'
  | 'asphaltLot'
  | 'parkWood'
  | 'solarBlue'
  | 'glassRecess'
  | 'hlodMass';

export interface CityMaterialLibrary {
  materials: Record<CityMatKey, THREE.MeshStandardMaterial>;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

export function createCityMaterialLibrary(textures: TextureBundle): CityMaterialLibrary {
  const created: THREE.MeshStandardMaterial[] = [];
  const reg = (mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    created.push(mat);
    return mat;
  };

  const comShop1 = reg(
    new THREE.MeshStandardMaterial({
      map: textures.commercialFacade,
      normalMap: textures.commercialFacadeNormal,
      normalScale: new THREE.Vector2(0.78, 0.78),
      emissive: 0xffd27d,
      emissiveMap: textures.commercialEmissive,
      emissiveIntensity: 0.02,
      roughness: 0.64,
      metalness: 0.14,
    })
  );
  const comShop2 = reg(
    new THREE.MeshStandardMaterial({
      map: textures.commercialFacadeAlt,
      normalMap: textures.commercialFacadeNormal,
      normalScale: new THREE.Vector2(0.72, 0.72),
      emissive: 0xffd27d,
      emissiveMap: textures.commercialEmissive,
      emissiveIntensity: 0.02,
      roughness: 0.68,
      metalness: 0.1,
    })
  );
  const resFacade1 = reg(
    new THREE.MeshStandardMaterial({
      map: textures.residentialFacade,
      normalMap: textures.residentialFacadeNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      emissive: 0xfde68a,
      emissiveMap: textures.residentialEmissive,
      emissiveIntensity: 0.02,
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  const resFacade2 = reg(
    new THREE.MeshStandardMaterial({
      map: textures.residentialFacadeAlt,
      normalMap: textures.residentialFacadeNormal,
      normalScale: new THREE.Vector2(0.72, 0.72),
      emissive: 0xfde68a,
      emissiveMap: textures.residentialEmissive,
      emissiveIntensity: 0.02,
      roughness: 0.76,
      metalness: 0.05,
    })
  );
  const itGlassBlue = reg(
    new THREE.MeshStandardMaterial({
      map: textures.itGlassFacade,
      normalMap: textures.itGlassNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: textures.itGlassRoughness,
      emissive: 0xbae6fd,
      emissiveMap: textures.itGlassEmissive,
      emissiveIntensity: 0.03,
      roughness: 0.28,
      metalness: 0.78,
      envMapIntensity: 0.96,
    })
  );
  const itGlassTeal = reg(
    new THREE.MeshStandardMaterial({
      map: textures.itGlassFacadeAlt,
      normalMap: textures.itGlassNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: textures.itGlassRoughness,
      emissive: 0xa7f3d0,
      emissiveMap: textures.itGlassEmissive,
      emissiveIntensity: 0.03,
      roughness: 0.3,
      metalness: 0.74,
      envMapIntensity: 0.96,
    })
  );
  const itGlassDark = reg(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      map: textures.itGlassFacade,
      normalMap: textures.itGlassNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: textures.itGlassRoughness,
      emissive: 0x93c5fd,
      emissiveMap: textures.itGlassEmissive,
      emissiveIntensity: 0.03,
      roughness: 0.25,
      metalness: 0.82,
      envMapIntensity: 1.0,
    })
  );

  const materials: Record<CityMatKey, THREE.MeshStandardMaterial> = {
    plinthGranite: reg(
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        normalMap: textures.concreteNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.88,
        metalness: 0.06,
      })
    ),
    concreteUrban: reg(
      new THREE.MeshStandardMaterial({
        map: textures.sidewalk,
        normalMap: textures.sidewalkNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        color: 0x9ca3af,
        roughness: 0.84,
        metalness: 0.05,
      })
    ),
    plasterTint: reg(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        normalMap: textures.plasterNormal,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughness: 0.86,
        metalness: 0.02,
      })
    ),
    comShop1,
    comShop2,
    resFacade1,
    resFacade2,
    itGlassBlue,
    itGlassTeal,
    itGlassDark,
    indWall: reg(
      new THREE.MeshStandardMaterial({
        map: textures.industrialCorrugated,
        normalMap: textures.industrialNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.66,
        metalness: 0.3,
      })
    ),
    marketMat: reg(new THREE.MeshStandardMaterial({ map: textures.marketAwning, roughness: 0.82, metalness: 0.02 })),
    trimDark: reg(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.58, metalness: 0.28 })),
    trimLight: reg(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        normalMap: textures.concreteNormal,
        normalScale: new THREE.Vector2(0.3, 0.3),
        roughness: 0.72,
        metalness: 0.08,
      })
    ),
    awningTint: reg(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.56, metalness: 0.06 })),
    roofTile: reg(
      new THREE.MeshStandardMaterial({
        color: 0x9a3412,
        normalMap: textures.roofTileNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.76,
        metalness: 0.06,
      })
    ),
    tankBlack: reg(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.46, metalness: 0.28 })),
    asphaltLot: reg(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        normalMap: textures.asphaltNormal,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.86,
        metalness: 0.04,
      })
    ),
    parkWood: reg(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8, metalness: 0.04 })),
    solarBlue: reg(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.2, metalness: 0.82, envMapIntensity: 1.0 })),
    glassRecess: reg(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.16, metalness: 0.7, envMapIntensity: 0.95 })),
    hlodMass: reg(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0.04 })),
  };

  return {
    materials,
    emissiveMaterials: [comShop1, comShop2, resFacade1, resFacade2, itGlassBlue, itGlassTeal, itGlassDark],
    dispose: () => {
      created.forEach((m) => m.dispose());
    },
  };
}

const _unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const _unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8).toNonIndexed();
const _unitHipRoof = (() => {
  const g = new THREE.CylinderGeometry(0.18, 0.7071, 1, 4).toNonIndexed();
  g.rotateY(Math.PI * 0.25);
  return g;
})();

const _tmpMat = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();

const _tmpColor = new THREE.Color();

function cloneUnitTransformed(
  unit: THREE.BufferGeometry,
  lx: number,
  ly: number,
  lz: number,
  sx: number,
  sy: number,
  sz: number,
  yaw: number,
  tileU = 1,
  tileV = 1,
  tintHex?: number
): THREE.BufferGeometry {
  const g = unit.clone();
  _tmpEuler.set(0, yaw, 0);
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpPos.set(lx, ly, lz);
  _tmpScale.set(sx, sy, sz);
  _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
  g.applyMatrix4(_tmpMat);
  if ((tileU !== 1 || tileV !== 1) && g.attributes.uv) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * tileU, uv.getY(i) * tileV);
    }
  }
  if (tintHex !== undefined) {
    _tmpColor.setHex(tintHex);
    const vCount = g.attributes.position.count;
    const cols = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      cols[i * 3] = _tmpColor.r;
      cols[i * 3 + 1] = _tmpColor.g;
      cols[i * 3 + 2] = _tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  return g;
}

export class CellGeometryAccumulator {
  public readonly cellCx: number;
  public readonly cellCz: number;
  private buckets = new Map<CityMatKey, THREE.BufferGeometry[]>();
  private hlodGeos: THREE.BufferGeometry[] = [];
  public buildingCount = 0;

  constructor(cellCx: number, cellCz: number) {
    this.cellCx = cellCx;
    this.cellCz = cellCz;
  }

  public pushPart(
    matKey: CityMatKey,
    shape: 'box' | 'cyl' | 'hip_roof',
    worldX: number,
    worldY: number,
    worldZ: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    tileU = 1,
    tileV = 1,
    tintHex?: number
  ): void {
    const unit = shape === 'cyl' ? _unitCyl : shape === 'hip_roof' ? _unitHipRoof : _unitBox;
    const g = cloneUnitTransformed(
      unit,
      worldX - this.cellCx,
      worldY,
      worldZ - this.cellCz,
      sx,
      sy,
      sz,
      yaw,
      tileU,
      tileV,
      tintHex
    );
    let arr = this.buckets.get(matKey);
    if (!arr) {
      arr = [];
      this.buckets.set(matKey, arr);
    }
    arr.push(g);
  }

  public pushHlodBox(
    worldX: number,
    worldY: number,
    worldZ: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    tintHex = 0x64748b
  ): void {
    const g = cloneUnitTransformed(
      _unitBox,
      worldX - this.cellCx,
      worldY,
      worldZ - this.cellCz,
      sx,
      sy,
      sz,
      yaw,
      1,
      1,
      tintHex
    );
    this.hlodGeos.push(g);
  }

  public finalizeCellGroups(lib: CityMaterialLibrary): {
    highGroup: THREE.Group;
    hlodGroup: THREE.Group;
    drawCalls: number;
  } {
    const highGroup = new THREE.Group();
    highGroup.position.set(this.cellCx, 0, this.cellCz);
    let drawCalls = 0;

    this.buckets.forEach((geos, key) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) return;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, lib.materials[key]);
      mesh.receiveShadow = true;
      mesh.castShadow =
        key !== 'asphaltLot' &&
        key !== 'concreteUrban' &&
        key !== 'plinthGranite' &&
        key !== 'tankBlack';
      highGroup.add(mesh);
      drawCalls++;
    });

    const hlodGroup = new THREE.Group();
    hlodGroup.position.set(this.cellCx, 0, this.cellCz);
    if (this.hlodGeos.length > 0) {
      const mergedHlod = mergeGeometries(this.hlodGeos, false);
      this.hlodGeos.forEach((g) => g.dispose());
      if (mergedHlod) {
        mergedHlod.computeBoundingSphere();
        const hlodMesh = new THREE.Mesh(mergedHlod, lib.materials.hlodMass);
        hlodGroup.add(hlodMesh);
      }
    }
    hlodGroup.visible = false;
    return { highGroup, hlodGroup, drawCalls };
  }
}

export interface BuildingPlacementSpec {
  type: CityBuildingType;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  yaw: number;
  minCornerY: number;
  maxCornerY: number;
  variant: number; // deterministic 0..1 seed for colors/textures/roof accessories
}

function rotateLocal(lx: number, lz: number, yaw: number): [number, number] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [lx * c + lz * s, -lx * s + lz * c];
}

/**
 * Generates multi-part architectural Bengaluru geometry into the cell accumulator.
 * All local +Z facades orient directly toward the facing street.
 */
export function emitProceduralBuilding(
  acc: CellGeometryAccumulator,
  spec: BuildingPlacementSpec
): void {
  const { type, x, z, w, d, h, yaw, minCornerY, maxCornerY, variant } = spec;
  const baseY = maxCornerY;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);

  const place = (
    matKey: CityMatKey,
    shape: 'box' | 'cyl' | 'hip_roof',
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    tileU = 1,
    tileV = 1,
    tintHex?: number
  ) => {
    const [ox, oz] = rotateLocal(lx, lz, yaw);
    acc.pushPart(matKey, shape, x + ox, baseY + ly, z + oz, sx, sy, sz, yaw, tileU, tileV, tintHex);
  };

  void cos;
  void sin;

  // Slope-adapted granite foundation skirt (never floats even on Lalbagh/Bellandur slopes)
  const skirtH = Math.max(1.1, maxCornerY - minCornerY + 1.15);
  place('plinthGranite', 'box', 0, -skirtH * 0.5 + 0.08, 0, w + 0.5, skirtH, d + 0.5);

  // Sidewalk entrance apron / compound plinth on street-facing (+Z) side
  if (type !== 'park_pavilion') {
    place('concreteUrban', 'box', 0, 0.05, d * 0.5 + 1.1, Math.min(w * 0.78, 10), 0.18, 2.2);
  }

  const awningColor = variant < 0.34 ? 0xd97706 : variant < 0.68 ? 0x0d9488 : 0xb91c1c;
  const plasterColor =
    variant < 0.28
      ? 0xdfd3c3
      : variant < 0.54
      ? 0xe6c89c
      : variant < 0.8
      ? 0xc97b5d
      : 0xaab9a7;
  const comMatKey: CityMatKey = variant < 0.52 ? 'comShop1' : 'comShop2';
  const resMatKey: CityMatKey = variant < 0.5 ? 'resFacade1' : 'resFacade2';
  const itMatKey: CityMatKey =
    variant < 0.42 ? 'itGlassBlue' : variant < 0.8 ? 'itGlassTeal' : 'itGlassDark';

  if (type === 'it_glass_tower') {
    place('concreteUrban', 'box', 0, 0.08, 0, w + 3.0, 0.2, d + 3.0);
    const podiumH = Math.min(7.5, Math.max(4.6, h * 0.22));
    // Recessed glazed ground lobby with concrete/steel entrance colonnade
    place('glassRecess', 'box', 0, podiumH * 0.46, 0, w * 0.94, podiumH * 0.92, d * 0.92);
    place('trimDark', 'box', 0, podiumH - 0.35, 0, w * 1.02, 0.7, d * 1.02);
    for (const px of [-w * 0.46, -w * 0.18, w * 0.18, w * 0.46]) {
      place('trimLight', 'box', px, podiumH * 0.48, d * 0.48, 0.65, podiumH, 0.65);
    }
    place('awningTint', 'box', 0, 3.9, d * 0.5 + 1.0, w * 0.46, 0.32, 2.2, 1, 1, 0x0d9488);

    const midH = (h - podiumH) * 0.64;
    const midY = podiumH + midH * 0.5;
    const midW = w * 0.88;
    const midD = d * 0.84;
    const tileV = Math.max(1, Math.round(midH / 16));
    const tileU = Math.max(1, Math.round(midW / 14));
    place(itMatKey, 'box', 0, midY, 0, midW, midH, midD, tileU, tileV);

    // Projecting horizontal spandrel bands + front & side structural fins
    const spandrelCount = Math.max(2, Math.floor(midH / 8.5));
    for (let s = 1; s <= spandrelCount; s++) {
      const sy = podiumH + (s / (spandrelCount + 0.4)) * midH;
      place('trimDark', 'box', 0, sy, 0, midW + 0.32, 0.42, midD + 0.32);
    }
    const finCount = 4;
    for (let f = 0; f < finCount; f++) {
      const fx = -midW * 0.38 + (f / (finCount - 1)) * (midW * 0.76);
      place('trimLight', 'box', fx, midY, midD * 0.5 + 0.16, 0.42, midH + 0.4, 0.45);
      place('trimLight', 'box', fx, midY, -midD * 0.5 - 0.16, 0.42, midH + 0.4, 0.45);
    }

    const crownH = Math.max(4.5, (h - podiumH) * 0.36);
    const crownY = podiumH + midH + crownH * 0.5;
    const crownShift = (variant < 0.5 ? -1 : 1) * w * 0.06;
    place(itMatKey, 'box', crownShift, crownY, 0, w * 0.68, crownH, d * 0.7, Math.max(1, tileU - 1), 1);
    place('trimDark', 'box', crownShift, h + 0.45, 0, w * 0.71, 0.9, d * 0.73);
    // Rooftop HVAC chillers, cooling units & telecom mast
    place('trimLight', 'box', crownShift - w * 0.14, h + 1.5, -d * 0.08, w * 0.22, 1.6, d * 0.22);
    place('solarBlue', 'box', crownShift + w * 0.12, h + 1.02, -d * 0.12, w * 0.22, 0.18, d * 0.24);
    place('trimLight', 'cyl', crownShift - w * 0.2, h + 3.8, -d * 0.16, 0.24, 3.8, 0.24);
  } else if (type === 'tech_campus_low') {
    place('concreteUrban', 'box', 0, 0.07, 0, w + 2.8, 0.18, d + 2.8);
    const wingW = w * 0.4;
    const sideX = w * 0.29;
    const tileV = Math.max(1, Math.round(h / 12));
    // Two stepped campus wings with recessed central glass atrium & solar roof
    place(itMatKey, 'box', -sideX, h * 0.5, 0, wingW, h, d * 0.92, 1, tileV);
    place(itMatKey, 'box', sideX, h * 0.5, 0, wingW, h, d * 0.92, 1, tileV);
    place('glassRecess', 'box', 0, h * 0.44, -d * 0.04, w * 0.28, h * 0.86, d * 0.68);
    for (let f = 1; f <= 3; f++) {
      place('trimLight', 'box', 0, (f / 4) * h, d * 0.34, w * 0.94, 0.35, 0.55);
    }
    place('awningTint', 'box', 0, 3.8, d * 0.42, w * 0.46, 0.32, 2.4, 1, 1, 0x0d9488);
    place('trimDark', 'box', 0, h + 0.35, 0, w * 0.96, 0.7, d * 0.94);
    place('solarBlue', 'box', sideX, h + 0.82, 0, wingW * 0.65, 0.16, d * 0.6);
    place('trimLight', 'box', -sideX, h + 1.2, 0, wingW * 0.38, 1.1, d * 0.3);
  } else if (type === 'commercial_block' || type === 'hotel_office') {
    const podiumH = Math.min(4.6, h * 0.26);
    // Recessed ground-floor storefront behind structural arcade piers
    place(type === 'hotel_office' ? 'glassRecess' : comMatKey, 'box', 0, podiumH * 0.48, -0.25, w * 0.91, podiumH * 0.96, d * 0.9, 1, 1);
    place('trimDark', 'box', 0, podiumH - 0.25, 0, w, 0.5, d);
    for (const px of [-w * 0.46, -w * 0.16, w * 0.16, w * 0.46]) {
      place('plasterTint', 'box', px, podiumH * 0.48, d * 0.47, 0.62, podiumH, 0.62, 1, 1, plasterColor);
    }
    place('awningTint', 'box', 0, podiumH + 0.12, d * 0.5 + 0.55, w * 0.96, 0.32, 1.45, 1, 1, awningColor);

    const upperH = Math.max(3.5, h - podiumH);
    const upperY = podiumH + upperH * 0.5;
    const tileV = Math.max(1, Math.round(upperH / 12));
    const tileU = Math.max(1, Math.round(w / 14));
    place(type === 'hotel_office' ? itMatKey : resMatKey, 'box', 0, upperY, 0, w * 0.94, upperH, d * 0.92, tileU, tileV);

    // Chajja horizontal concrete sunshade ledges & corner pilasters
    const tiers = Math.max(1, Math.min(4, Math.floor(upperH / 4.2)));
    for (let t = 1; t <= tiers; t++) {
      const cy = podiumH + (t / (tiers + 0.4)) * upperH;
      place('trimLight', 'box', 0, cy, d * 0.47, w * 0.96, 0.22, 0.65);
      // Side facade spandrel bands + AC outdoor condenser boxes
      place('trimLight', 'box', w * 0.48, cy, 0, 0.25, 0.2, d * 0.86);
      place('trimLight', 'box', -w * 0.48, cy, 0, 0.25, 0.2, d * 0.86);
      if (t % 2 === 1) {
        place('trimLight', 'box', w * 0.49, cy + 0.45, (t - 1.5) * 1.4, 0.42, 0.52, 0.72);
      }
    }
    place('plasterTint', 'box', -w * 0.45, upperY, d * 0.45, 0.9, upperH, 0.9, 1, 1, plasterColor);
    place('plasterTint', 'box', w * 0.45, upperY, d * 0.45, 0.9, upperH, 0.9, 1, 1, plasterColor);
    // Entrance granite steps & parapet coping rim
    place('plinthGranite', 'box', 0, 0.16, d * 0.5 + 0.6, Math.min(w * 0.42, 4.8), 0.32, 1.3);
    place('trimLight', 'box', 0, h + 0.38, 0, w * 0.96, 0.76, d * 0.94);
    place('trimDark', 'box', 0, h + 0.82, 0, w * 0.98, 0.14, d * 0.96);
    place('plasterTint', 'box', (variant < 0.5 ? -1 : 1) * w * 0.16, h + 1.5, -d * 0.1, w * 0.28, 2.0, d * 0.26, 1, 1, plasterColor);
    place('solarBlue', 'box', (variant < 0.5 ? 1 : -1) * w * 0.14, h + 0.92, d * 0.1, w * 0.24, 0.16, d * 0.22);
    place('tankBlack', 'cyl', w * 0.22, h + 1.35, -d * 0.15, 1.5, 1.4, 1.5);
  } else if (type === 'shophouse') {
    const groundH = Math.min(4.0, h * 0.38);
    place(comMatKey, 'box', 0, groundH * 0.5, -0.2, w * 0.94, groundH, d * 0.92, 1, 1);
    place('trimLight', 'box', -w * 0.44, groundH * 0.5, d * 0.46, 0.46, groundH, 0.46);
    place('trimLight', 'box', w * 0.44, groundH * 0.5, d * 0.46, 0.46, groundH, 0.46);
    place('awningTint', 'box', 0, groundH - 0.25, d * 0.5 + 0.65, w + 0.4, 0.26, 1.6, 1, 1, awningColor);
    if (h > groundH + 1.5) {
      const upH = h - groundH;
      place('plasterTint', 'box', 0, groundH + upH * 0.5, -d * 0.03, w * 0.92, upH, d * 0.88, 1, 1, plasterColor);
      place(resMatKey, 'box', 0, groundH + upH * 0.52, d * 0.42, w * 0.74, upH * 0.68, 0.18, 1, 1);
      // Continuous front balcony deck + corner stanchions + railing + chajja sunshade
      const balcY = groundH + upH * 0.44;
      place('trimLight', 'box', 0, balcY, d * 0.45, w * 0.82, 0.28, 1.15);
      place('trimDark', 'box', 0, balcY + 0.82, d * 0.5, w * 0.82, 0.1, 0.1);
      for (const sx of [-w * 0.38, -w * 0.12, w * 0.12, w * 0.38]) {
        place('trimDark', 'box', sx, balcY + 0.46, d * 0.5, 0.1, 0.72, 0.1);
      }
      place('trimLight', 'box', 0, groundH + upH * 0.86, d * 0.46, w * 0.84, 0.18, 0.55);
    }
    place('trimLight', 'box', 0, h + 0.35, 0, w * 0.94, 0.7, d * 0.9);
    place('trimDark', 'box', 0, h + 0.76, 0, w * 0.96, 0.12, d * 0.92);
    place('plasterTint', 'box', -w * 0.2, h + 1.1, -d * 0.15, w * 0.28, 1.6, d * 0.26, 1, 1, plasterColor);
    place('tankBlack', 'cyl', w * 0.22, h + 1.15, -d * 0.16, 1.2, 1.2, 1.2);
  } else if (type === 'apartment') {
    const stiltH = Math.min(3.4, h * 0.2);
    // Open stilt-floor parking piers + recessed lobby core + entry step
    place('glassRecess', 'box', 0, stiltH * 0.5, -d * 0.08, w * 0.55, stiltH, d * 0.58);
    place('awningTint', 'box', 0, 2.75, d * 0.5 + 0.55, Math.min(w * 0.42, 5.2), 0.24, 1.4, 1, 1, awningColor);
    for (const sx of [-w * 0.42, -w * 0.15, w * 0.15, w * 0.42]) {
      for (const sz of [-d * 0.4, d * 0.4]) {
        place('plinthGranite', 'box', sx, stiltH * 0.5, sz, 0.62, stiltH, 0.62);
      }
    }
    place('trimLight', 'box', 0, stiltH - 0.22, 0, w * 1.02, 0.44, d * 1.02);

    const bodyH = h - stiltH;
    const tileV = Math.max(1, Math.round(bodyH / 12));
    const tileU = Math.max(1, Math.round(w / 14));
    place(resMatKey, 'box', 0, stiltH + bodyH * 0.5, 0, w, bodyH, d, tileU, tileV);

    // Stacked protruding balconies with chajja sunshades, railings & side AC condensers
    const floors = Math.max(2, Math.min(5, Math.floor(bodyH / 3.5)));
    for (let f = 1; f <= floors; f++) {
      const by = stiltH + (f / (floors + 0.5)) * bodyH;
      for (const sideX of [-w * 0.24, w * 0.24]) {
        place('trimLight', 'box', sideX, by, d * 0.5 + 0.42, w * 0.34, 0.22, 1.0);
        place('plasterTint', 'box', sideX, by + 0.36, d * 0.5 + 0.88, w * 0.34, 0.52, 0.12, 1, 1, plasterColor);
        place('trimDark', 'box', sideX, by + 0.72, d * 0.5 + 0.88, w * 0.35, 0.1, 0.14);
      }
      place('trimLight', 'box', 0, by + 1.55, d * 0.5 + 0.22, w * 0.92, 0.16, 0.52);
      // Side facade AC condensers & vertical rain pipe ribs
      place('trimLight', 'box', (f % 2 === 0 ? 1 : -1) * (w * 0.5 + 0.18), by + 0.55, d * 0.15, 0.36, 0.48, 0.68);
    }
    // Terrace parapet coping, stair bulkhead, solar water heater & Syntex tanks
    place('plasterTint', 'box', 0, h + 0.42, 0, w * 1.02, 0.84, d * 1.02, 1, 1, plasterColor);
    place('trimDark', 'box', 0, h + 0.88, 0, w * 1.04, 0.12, d * 1.04);
    place('trimLight', 'box', (variant < 0.5 ? -1 : 1) * w * 0.08, h + 1.5, -d * 0.15, w * 0.26, 2.0, d * 0.28);
    place('solarBlue', 'box', 0, h + 0.96, d * 0.18, w * 0.32, 0.18, d * 0.24);
    place('tankBlack', 'cyl', -w * 0.26, h + 1.35, -d * 0.18, 1.35, 1.35, 1.35);
    place('tankBlack', 'cyl', w * 0.26, h + 1.35, -d * 0.18, 1.35, 1.35, 1.35);
  } else if (type === 'independent_house' || type === 'suburban_villa') {
    const yardW = w + 2.6;
    const yardD = d + 2.6;
    // Perimeter compound wall with carved front gate pillars
    place('plasterTint', 'box', -yardW * 0.5, 0.72, 0, 0.3, 1.44, yardD, 1, 1, plasterColor);
    place('plasterTint', 'box', yardW * 0.5, 0.72, 0, 0.3, 1.44, yardD, 1, 1, plasterColor);
    place('plasterTint', 'box', 0, 0.72, -yardD * 0.5, yardW, 1.44, 0.3, 1, 1, plasterColor);
    place('plasterTint', 'box', -yardW * 0.32, 0.72, yardD * 0.5, yardW * 0.36, 1.44, 0.3, 1, 1, plasterColor);
    place('plasterTint', 'box', yardW * 0.32, 0.72, yardD * 0.5, yardW * 0.36, 1.44, 0.3, 1, 1, plasterColor);
    place('trimLight', 'box', -yardW * 0.14, 0.95, yardD * 0.5, 0.52, 1.9, 0.52);
    place('trimLight', 'box', yardW * 0.14, 0.95, yardD * 0.5, 0.52, 1.9, 0.52);

    const wallH = type === 'suburban_villa' ? h * 0.72 : h;
    place('plasterTint', 'box', 0, wallH * 0.5, 0, w, wallH, d, 1, 1, plasterColor);
    // Pillared front portico + recessed wood/glass entry + window chajjas
    place('trimLight', 'box', 0, 2.9, d * 0.5 + 0.68, w * 0.46, 0.28, 1.55);
    place('trimLight', 'cyl', -w * 0.18, 1.45, d * 0.5 + 1.15, 0.28, 2.9, 0.28);
    place('trimLight', 'cyl', w * 0.18, 1.45, d * 0.5 + 1.15, 0.28, 2.9, 0.28);
    place('glassRecess', 'box', 0, 1.4, d * 0.5 + 0.04, 1.6, 2.4, 0.14);
    place(resMatKey, 'box', 0, wallH * 0.58, d * 0.5 + 0.04, w * 0.78, wallH * 0.52, 0.12);
    place('trimLight', 'box', 0, wallH * 0.85, d * 0.5 + 0.22, w * 0.82, 0.16, 0.45);

    if (type === 'suburban_villa') {
      const roofH = Math.max(1.8, h * 0.32);
      place('roofTile', 'hip_roof', 0, wallH + roofH * 0.5, 0, w * 1.12, roofH, d * 1.12);
      place('solarBlue', 'box', w * 0.18, wallH + roofH * 0.45, -d * 0.18, w * 0.24, 0.14, d * 0.22);
    } else {
      place('trimLight', 'box', 0, wallH + 0.35, 0, w * 1.04, 0.7, d * 1.04);
      place('solarBlue', 'box', -w * 0.18, wallH + 0.85, d * 0.12, w * 0.28, 0.16, d * 0.22);
      place('tankBlack', 'cyl', w * 0.24, wallH + 1.1, -d * 0.2, 1.15, 1.15, 1.15);
    }
  } else if (type === 'industrial_warehouse' || type === 'factory') {
    place('asphaltLot', 'box', 0, 0.06, 0, w + 3.2, 0.16, d + 3.2);
    const shedH = h * 0.78;
    place('indWall', 'box', 0, shedH * 0.5, 0, w, shedH, d, Math.max(1, Math.round(w / 10)), 1);
    // External structural steel I-beam ribs & loading shutter bays
    for (const bx of [-w * 0.36, 0, w * 0.36]) {
      place('trimDark', 'box', bx, shedH * 0.5, d * 0.5 + 0.14, 0.42, shedH, 0.32);
    }
    place('trimDark', 'box', w * 0.18, 1.9, d * 0.5 + 0.08, Math.min(w * 0.3, 4.4), 3.6, 0.18);
    const roofH = Math.max(1.8, h * 0.24);
    place('trimDark', 'hip_roof', 0, shedH + roofH * 0.5, 0, w * 1.04, roofH, d * 1.04);
    place('trimLight', 'box', 0, shedH + roofH + 0.3, 0, w * 0.42, 0.65, 1.2);
    place('awningTint', 'box', 0, 3.8, d * 0.5 + 0.8, w * 0.48, 0.28, 1.6, 1, 1, 0xd97706);
    if (type === 'factory') {
      place('plasterTint', 'box', -w * 0.25, 2.4, d * 0.5 + 1.25, w * 0.42, 4.8, 2.5, 1, 1, 0xdfd3c3);
      place('glassRecess', 'box', -w * 0.25, 3.3, d * 0.5 + 2.52, w * 0.34, 1.2, 0.12);
      place('trimLight', 'cyl', w * 0.34, h + 3.2, -d * 0.3, 1.1, 6.8, 1.1);
    }
  } else if (type === 'market_pavilion') {
    place('concreteUrban', 'box', 0, 0.08, 0, w + 1.6, 0.18, d + 1.6);
    place('comShop2', 'box', 0, h * 0.44, 0, w * 0.92, h * 0.88, d * 0.92);
    place('marketMat', 'box', 0, h * 0.92, d * 0.08, w + 1.8, 0.36, d + 1.8);
    place('trimDark', 'box', 0, h + 0.3, 0, w * 0.86, 0.4, d * 0.86);
  } else if (type === 'park_pavilion') {
    place('plinthGranite', 'box', 0, 0.25, 0, w, 0.5, d);
    const px = w * 0.36;
    const pz = d * 0.36;
    const colH = Math.max(2.6, h - 1.4);
    place('parkWood', 'cyl', -px, 0.5 + colH * 0.5, -pz, 0.35, colH, 0.35);
    place('parkWood', 'cyl', px, 0.5 + colH * 0.5, -pz, 0.35, colH, 0.35);
    place('parkWood', 'cyl', -px, 0.5 + colH * 0.5, pz, 0.35, colH, 0.35);
    place('parkWood', 'cyl', px, 0.5 + colH * 0.5, pz, 0.35, colH, 0.35);
    place('roofTile', 'hip_roof', 0, 0.5 + colH + 0.9, 0, w * 1.15, 1.8, d * 1.15);
  }

  const hlodTint =
    type === 'it_glass_tower' || type === 'tech_campus_low' || type === 'hotel_office'
      ? variant < 0.5
        ? 0x2b5876
        : 0x164e63
      : type === 'industrial_warehouse' || type === 'factory'
      ? 0x64748b
      : type === 'park_pavilion'
      ? 0x9a3412
      : plasterColor;
  acc.pushHlodBox(x, baseY + h * 0.5, z, w, h, d, yaw, hlodTint);
  acc.buildingCount++;
}
