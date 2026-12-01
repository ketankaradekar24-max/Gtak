import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SECTOR_SIZE_METERS } from './bengaluruGeo';
import { getGeo1mTerrainY } from './geoDatasets';
import { GIS_FLYOVERS, GisFlyoverArm, GisFlyoverRecord } from './geo1mGisData';
import { TextureBundle } from './textures';
import { BuildingCollider } from './types';

export interface FlyoverDeckSegment {
  armId: string;
  flyoverId: string;
  x1: number;
  z1: number;
  y1: number;
  h1: number; // height above terrain
  x2: number;
  z2: number;
  y2: number;
  h2: number;
  halfW: number;
  len: number;
  yaw: number;
  rampStartEdge: boolean;
  rampEndEdge: boolean;
}

export interface FlyoverPierNode {
  x: number;
  z: number;
  groundY: number;
  deckY: number;
  yaw: number;
  widthM: number;
  isCableTower: boolean;
}

interface BuiltFlyoverArmData {
  flyover: GisFlyoverRecord;
  arm: GisFlyoverArm;
  segments: FlyoverDeckSegment[];
  piers: FlyoverPierNode[];
  centerWorldY: number;
}

export interface Geo1mFlyoverMaterials {
  deckAsphalt: THREE.MeshStandardMaterial;
  concreteGirder: THREE.MeshStandardMaterial;
  parapetMat: THREE.MeshStandardMaterial;
  laneStripeMat: THREE.MeshStandardMaterial;
  gantryGreenMat: THREE.MeshStandardMaterial;
  cableStayMat: THREE.MeshStandardMaterial;
  expansionJointMat: THREE.MeshStandardMaterial;
  lampGlowMat: THREE.MeshStandardMaterial;
  attenuatorMat: THREE.MeshStandardMaterial;
  allMaterials: Set<THREE.Material>;
  dispose: () => void;
}

export function createGeo1mFlyoverMaterials(
  textures: TextureBundle
): Geo1mFlyoverMaterials {
  const deckAsphalt = new THREE.MeshStandardMaterial({
    map: textures.asphaltHighway,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.82,
    metalness: 0.04,
  });
  const concreteGirder = new THREE.MeshStandardMaterial({
    map: textures.metroConcrete,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xc8d0da,
    roughness: 0.78,
    metalness: 0.06,
  });
  const parapetMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.76,
    metalness: 0.05,
  });
  const laneStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.6,
    metalness: 0.02,
  });
  const gantryGreenMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    roughness: 0.45,
    metalness: 0.35,
  });
  const cableStayMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.35,
    metalness: 0.65,
  });
  const expansionJointMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.68,
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde047,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const attenuatorMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.48,
    metalness: 0.15,
  });
  const allMaterials = new Set<THREE.Material>([
    deckAsphalt,
    concreteGirder,
    parapetMat,
    laneStripeMat,
    gantryGreenMat,
    cableStayMat,
    expansionJointMat,
    lampGlowMat,
    attenuatorMat,
  ]);
  return {
    deckAsphalt,
    concreteGirder,
    parapetMat,
    laneStripeMat,
    gantryGreenMat,
    cableStayMat,
    expansionJointMat,
    lampGlowMat,
    attenuatorMat,
    allMaterials,
    dispose: () => allMaterials.forEach((m) => m.dispose()),
  };
}

const ALL_FLYOVER_SEGMENTS: FlyoverDeckSegment[] = [];
const FLYOVER_SEGMENTS_BY_SECTOR = new Map<string, FlyoverDeckSegment[]>();
const FLYOVER_PIERS_BY_SECTOR = new Map<string, FlyoverPierNode[]>();
const FLYOVER_ARM_DATA: BuiltFlyoverArmData[] = [];

function smoothStep(f: number): number {
  const c = Math.max(0, Math.min(1, f));
  return c * c * (3 - 2 * c);
}

function registerSegToSectors(seg: FlyoverDeckSegment): void {
  const pad = seg.halfW + 16;
  const minSx = Math.floor((Math.min(seg.x1, seg.x2) - pad) / SECTOR_SIZE_METERS);
  const maxSx = Math.floor((Math.max(seg.x1, seg.x2) + pad) / SECTOR_SIZE_METERS);
  const minSz = Math.floor((Math.min(seg.z1, seg.z2) - pad) / SECTOR_SIZE_METERS);
  const maxSz = Math.floor((Math.max(seg.z1, seg.z2) + pad) / SECTOR_SIZE_METERS);
  for (let sx = minSx; sx <= maxSx; sx++) {
    for (let sz = minSz; sz <= maxSz; sz++) {
      const key = `${sx}_${sz}`;
      let list = FLYOVER_SEGMENTS_BY_SECTOR.get(key);
      if (!list) {
        list = [];
        FLYOVER_SEGMENTS_BY_SECTOR.set(key, list);
      }
      list.push(seg);
    }
  }
}

function registerPierToSector(pier: FlyoverPierNode): void {
  const sx = Math.floor(pier.x / SECTOR_SIZE_METERS);
  const sz = Math.floor(pier.z / SECTOR_SIZE_METERS);
  const key = `${sx}_${sz}`;
  let list = FLYOVER_PIERS_BY_SECTOR.get(key);
  if (!list) {
    list = [];
    FLYOVER_PIERS_BY_SECTOR.set(key, list);
  }
  list.push(pier);
}

(function initFlyoverSpatialIndex() {
  for (const fo of GIS_FLYOVERS) {
    // CRITICAL provenance rule: never build proposed DPR corridors as operational geometry
    if (fo.status === 'proposed') continue;

    for (const arm of fo.arms) {
      if (arm.points.length < 2) continue;
      const vecs = arm.points.map((p) => new THREE.Vector3(p.worldX, 0, p.worldZ));
      const curve =
        vecs.length >= 3
          ? new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.35)
          : new THREE.LineCurve3(vecs[0], vecs[1]);

      const totalLen = Math.max(10, curve.getLength());
      const segCount = Math.max(4, Math.min(180, Math.round(totalLen / 18)));
      const spaced = curve.getSpacedPoints(segCount);

      const armSegs: FlyoverDeckSegment[] = [];
      const armPiers: FlyoverPierNode[] = [];
      const halfW = arm.widthM * 0.5;
      const rampFrac = Math.min(0.26, 95 / totalLen);

      let accLen = 0;
      let nextPierAt = Math.max(18, fo.pierSpacingM * 0.8);
      let cableTowerPlaced = false;

      const heights: number[] = [];
      const worldYs: number[] = [];
      const arcLens: number[] = [0];

      for (let i = 0; i < spaced.length; i++) {
        if (i > 0) {
          accLen += Math.hypot(spaced[i].x - spaced[i - 1].x, spaced[i].z - spaced[i - 1].z);
          arcLens.push(accLen);
        }
        const u = arcLens[i] / totalLen;
        const fStart = arm.rampStart ? Math.min(1, u / rampFrac) : 1;
        const fEnd = arm.rampEnd ? Math.min(1, (1 - u) / rampFrac) : 1;
        const h = arm.deckHeightM * smoothStep(Math.min(fStart, fEnd));
        const gy = getGeo1mTerrainY(spaced[i].x, spaced[i].z);
        heights.push(h);
        worldYs.push(gy + h);
      }

      for (let i = 0; i < spaced.length - 1; i++) {
        const a = spaced[i];
        const b = spaced[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) continue;
        const yaw = Math.atan2(dx, dz);
        const seg: FlyoverDeckSegment = {
          armId: arm.id,
          flyoverId: fo.id,
          x1: a.x,
          z1: a.z,
          y1: worldYs[i],
          h1: heights[i],
          x2: b.x,
          z2: b.z,
          y2: worldYs[i + 1],
          h2: heights[i + 1],
          halfW,
          len,
          yaw,
          rampStartEdge: arm.rampStart && i === 0,
          rampEndEdge: arm.rampEnd && i === spaced.length - 2,
        };
        armSegs.push(seg);
        ALL_FLYOVER_SEGMENTS.push(seg);
        registerSegToSectors(seg);

        const midArc = (arcLens[i] + arcLens[i + 1]) * 0.5;
        const midH = (heights[i] + heights[i + 1]) * 0.5;
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        if (midH > 2.6 && midArc >= nextPierAt && midArc <= totalLen - 14) {
          const isCableTower =
            fo.style === 'cable_stayed' && !cableTowerPlaced && midArc >= totalLen * 0.44;
          if (isCableTower) cableTowerPlaced = true;
          const pier: FlyoverPierNode = {
            x: midX,
            z: midZ,
            groundY: getGeo1mTerrainY(midX, midZ),
            deckY: (worldYs[i] + worldYs[i + 1]) * 0.5,
            yaw,
            widthM: arm.widthM,
            isCableTower,
          };
          armPiers.push(pier);
          registerPierToSector(pier);
          nextPierAt = midArc + Math.max(22, fo.pierSpacingM);
        }
      }

      FLYOVER_ARM_DATA.push({
        flyover: fo,
        arm,
        segments: armSegs,
        piers: armPiers,
        centerWorldY: getGeo1mTerrainY(fo.center.worldX, fo.center.worldZ),
      });
    }
  }
})();

const _unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const _unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10).toNonIndexed();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _sc = new THREE.Vector3();

function pushRotatedBox(
  arr: THREE.BufferGeometry[],
  lx: number,
  ly: number,
  lz: number,
  sx: number,
  sy: number,
  sz: number,
  yaw: number,
  pitch = 0,
  tileU = 1,
  tileV = 1
): void {
  const g = _unitBox.clone();
  _e.set(pitch, yaw, 0, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(lx, ly, lz);
  _sc.set(sx, sy, sz);
  _m4.compose(_p, _q, _sc);
  g.applyMatrix4(_m4);
  if ((tileU !== 1 || tileV !== 1) && g.attributes.uv) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * tileU, uv.getY(i) * tileV);
    }
  }
  arr.push(g);
}

function pushPierCyl(
  arr: THREE.BufferGeometry[],
  lx: number,
  ly: number,
  lz: number,
  diam: number,
  h: number
): void {
  const g = _unitCyl.clone();
  _e.set(0, 0, 0);
  _q.setFromEuler(_e);
  _p.set(lx, ly, lz);
  _sc.set(diam, h, diam);
  _m4.compose(_p, _q, _sc);
  g.applyMatrix4(_m4);
  arr.push(g);
}

function pushCableStay(
  arr: THREE.BufferGeometry[],
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  radius = 0.14
): void {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  if (len < 0.5) return;
  const g = _unitCyl.clone();
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  _p.addVectors(p0, p1).multiplyScalar(0.5);
  _sc.set(radius * 2, len, radius * 2);
  _m4.compose(_p, _q, _sc);
  g.applyMatrix4(_m4);
  arr.push(g);
}

function mergeGroup(
  arr: THREE.BufferGeometry[],
  mat: THREE.Material,
  group: THREE.Group,
  castShadow: boolean
): void {
  if (arr.length === 0) return;
  const merged = mergeGeometries(arr, false);
  arr.forEach((g) => g.dispose());
  if (!merged) return;
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  group.add(mesh);
}

export function buildSectorFlyovers(
  sx: number,
  sz: number,
  nearGroup: THREE.Group,
  midGroup: THREE.Group,
  mats: Geo1mFlyoverMaterials
): { segmentCount: number; colliders: BuildingCollider[] } {
  const minX = sx * SECTOR_SIZE_METERS;
  const minZ = sz * SECTOR_SIZE_METERS;
  const maxX = minX + SECTOR_SIZE_METERS;
  const maxZ = minZ + SECTOR_SIZE_METERS;
  const cx = minX + SECTOR_SIZE_METERS * 0.5;
  const cz = minZ + SECTOR_SIZE_METERS * 0.5;

  const segs = FLYOVER_SEGMENTS_BY_SECTOR.get(`${sx}_${sz}`) || [];
  const piers = FLYOVER_PIERS_BY_SECTOR.get(`${sx}_${sz}`) || [];

  const deckGeos: THREE.BufferGeometry[] = [];
  const girderGeos: THREE.BufferGeometry[] = [];
  const parapetGeos: THREE.BufferGeometry[] = [];
  const stripeGeos: THREE.BufferGeometry[] = [];
  const gantryGeos: THREE.BufferGeometry[] = [];
  const cableGeos: THREE.BufferGeometry[] = [];
  const jointGeos: THREE.BufferGeometry[] = [];
  const lampGeos: THREE.BufferGeometry[] = [];
  const attenuatorGeos: THREE.BufferGeometry[] = [];
  const midGeos: THREE.BufferGeometry[] = [];
  const colliders: BuildingCollider[] = [];

  let segmentCount = 0;

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const mx = (s.x1 + s.x2) * 0.5;
    const mz = (s.z1 + s.z2) * 0.5;
    if (mx < minX || mx >= maxX || mz < minZ || mz >= maxZ) continue;

    const my = (s.y1 + s.y2) * 0.5;
    const dy = s.y2 - s.y1;
    const len3D = Math.hypot(s.len, dy);
    const pitch = -Math.atan2(dy, s.len);
    const lx = mx - cx;
    const lz = mz - cz;
    const nx = Math.cos(s.yaw);
    const nz = -Math.sin(s.yaw);
    const w = s.halfW * 2;

    // Top asphalt riding surface
    pushRotatedBox(deckGeos, lx, my + 0.04, lz, w, 0.16, len3D + 0.45, s.yaw, pitch, 1, Math.max(1, len3D / 14));

    // Steel modular bridge expansion joint every 3 segments
    if (i % 3 === 0 && (s.h1 + s.h2) * 0.5 > 1.8) {
      pushRotatedBox(jointGeos, lx, my + 0.125, lz, w, 0.03, 0.24, s.yaw, pitch);
    }

    // Trapezoidal-feel stepped box girder concrete underside
    const girderH = (s.h1 + s.h2) * 0.5 < 1.3 ? 0.55 : 1.35;
    pushRotatedBox(girderGeos, lx, my - girderH * 0.5 - 0.04, lz, w * 0.78, girderH, len3D + 0.35, s.yaw, pitch);
    pushRotatedBox(girderGeos, lx, my - 0.16, lz, w + 0.55, 0.24, len3D + 0.35, s.yaw, pitch);

    // Outer New-Jersey crash parapets
    pushRotatedBox(parapetGeos, lx - nx * (s.halfW + 0.15), my + 0.52, lz - nz * (s.halfW + 0.15), 0.38, 0.96, len3D + 0.35, s.yaw, pitch);
    pushRotatedBox(parapetGeos, lx + nx * (s.halfW + 0.15), my + 0.52, lz + nz * (s.halfW + 0.15), 0.38, 0.96, len3D + 0.35, s.yaw, pitch);

    // Central median barrier & LED streetlight poles on wide >= 11m multi-lane flyovers
    if (w >= 11) {
      pushRotatedBox(parapetGeos, lx, my + 0.45, lz, 0.44, 0.82, len3D + 0.3, s.yaw, pitch);
      pushRotatedBox(stripeGeos, lx - nx * (s.halfW * 0.5), my + 0.135, lz - nz * (s.halfW * 0.5), 0.15, 0.02, len3D * 0.46, s.yaw, pitch);
      pushRotatedBox(stripeGeos, lx + nx * (s.halfW * 0.5), my + 0.135, lz + nz * (s.halfW * 0.5), 0.15, 0.02, len3D * 0.46, s.yaw, pitch);
      if (i % 3 === 1) {
        pushPierCyl(cableGeos, lx, my + 3.6, lz, 0.16, 5.8);
        pushRotatedBox(cableGeos, lx, my + 6.4, lz, 3.2, 0.14, 0.14, s.yaw);
        pushRotatedBox(lampGeos, lx - nx * 1.45, my + 6.3, lz - nz * 1.45, 0.48, 0.1, 0.24, s.yaw);
        pushRotatedBox(lampGeos, lx + nx * 1.45, my + 6.3, lz + nz * 1.45, 0.48, 0.1, 0.24, s.yaw);
      }
    } else {
      pushRotatedBox(stripeGeos, lx, my + 0.135, lz, 0.15, 0.02, len3D * 0.46, s.yaw, pitch);
      if (i % 4 === 1) {
        pushPierCyl(cableGeos, lx - nx * (s.halfW + 0.15), my + 3.4, lz - nz * (s.halfW + 0.15), 0.14, 5.2);
        pushRotatedBox(lampGeos, lx - nx * (s.halfW - 0.55), my + 5.9, lz - nz * (s.halfW - 0.55), 0.55, 0.1, 0.22, s.yaw);
      }
    }

    // Yellow/amber impact crash attenuators at ramp gore ends
    if (s.rampStartEdge || s.rampEndEdge) {
      pushRotatedBox(attenuatorGeos, lx - nx * (s.halfW + 0.2), my + 0.55, lz - nz * (s.halfW + 0.2), 0.55, 0.9, 1.4, s.yaw);
      pushRotatedBox(attenuatorGeos, lx + nx * (s.halfW + 0.2), my + 0.55, lz + nz * (s.halfW + 0.2), 0.55, 0.9, 1.4, s.yaw);
    }

    if (i % 2 === 0) {
      pushRotatedBox(midGeos, lx, my - 0.45, lz, w + 0.4, 1.4, len3D * 2 + 0.5, s.yaw, pitch);
    }
    segmentCount++;
  }

  for (let i = 0; i < piers.length; i++) {
    const p = piers[i];
    const lx = p.x - cx;
    const lz = p.z - cz;
    const clearH = Math.max(1.2, p.deckY - p.groundY - 1.35);

    // Main circular column pier + pedestal base + flared pier cap
    pushPierCyl(girderGeos, lx, p.groundY + clearH * 0.5, lz, 1.85, clearH);
    pushRotatedBox(girderGeos, lx, p.groundY + 0.35, lz, 2.7, 0.9, 2.7, p.yaw);
    pushRotatedBox(girderGeos, lx, p.deckY - 1.25, lz, Math.max(5.5, p.widthM * 0.74), 1.15, 2.35, p.yaw);

    // Ground collider for pier shaft only (leaves road underneath open!)
    colliders.push({
      minX: p.x - 1.35,
      maxX: p.x + 1.35,
      minZ: p.z - 1.35,
      maxZ: p.z + 1.35,
      minY: p.groundY - 1.0,
      height: p.deckY - 1.4,
      cx: p.x,
      cz: p.z,
      halfW: 1.35,
      halfD: 1.35,
      rotationY: p.yaw,
    });

    // Overhead directional sign gantry every 5th pier
    if (i % 5 === 1) {
      const nx = Math.cos(p.yaw);
      const nz = -Math.sin(p.yaw);
      pushPierCyl(parapetGeos, lx - nx * (p.widthM * 0.5 + 0.4), p.deckY + 3.2, lz - nz * (p.widthM * 0.5 + 0.4), 0.32, 6.4);
      pushPierCyl(parapetGeos, lx + nx * (p.widthM * 0.5 + 0.4), p.deckY + 3.2, lz + nz * (p.widthM * 0.5 + 0.4), 0.32, 6.4);
      pushRotatedBox(parapetGeos, lx, p.deckY + 6.2, lz, p.widthM + 1.0, 0.38, 0.38, p.yaw);
      pushRotatedBox(gantryGeos, lx, p.deckY + 5.65, lz, Math.min(8.5, p.widthM * 0.72), 1.85, 0.24, p.yaw);
    }

    // KR Puram Cable-Stayed A-Frame Tower & Stays
    if (p.isCableTower) {
      const nx = Math.cos(p.yaw);
      const nz = -Math.sin(p.yaw);
      const tx = Math.sin(p.yaw);
      const tz = Math.cos(p.yaw);
      const towerH = 44;
      const apexY = p.groundY + towerH;
      const legOffset = p.widthM * 0.55;
      // Left & Right inclined A-frame legs
      const legBotL = new THREE.Vector3(lx - nx * legOffset, p.groundY, lz - nz * legOffset);
      const legBotR = new THREE.Vector3(lx + nx * legOffset, p.groundY, lz + nz * legOffset);
      const legTop = new THREE.Vector3(lx, apexY, lz);
      pushCableStay(girderGeos, legBotL, legTop, 1.15);
      pushCableStay(girderGeos, legBotR, legTop, 1.15);
      pushRotatedBox(girderGeos, lx, apexY - 4.0, lz, 3.2, 9.0, 3.2, p.yaw);

      // Fanned stay cables anchoring along deck fore and aft
      const anchorApex = new THREE.Vector3(lx, apexY - 2.2, lz);
      for (const distAlong of [-68, -52, -36, -20, 20, 36, 52, 68]) {
        for (const side of [-1, 1]) {
          const edgeX = lx + tx * distAlong + nx * side * (p.widthM * 0.48);
          const edgeZ = lz + tz * distAlong + nz * side * (p.widthM * 0.48);
          pushCableStay(cableGeos, anchorApex, new THREE.Vector3(edgeX, p.deckY + 0.6, edgeZ), 0.13);
        }
      }
    }
  }

  mergeGroup(deckGeos, mats.deckAsphalt, nearGroup, false);
  mergeGroup(girderGeos, mats.concreteGirder, nearGroup, true);
  mergeGroup(parapetGeos, mats.parapetMat, nearGroup, true);
  mergeGroup(stripeGeos, mats.laneStripeMat, nearGroup, false);
  mergeGroup(gantryGeos, mats.gantryGreenMat, nearGroup, false);
  mergeGroup(cableGeos, mats.cableStayMat, nearGroup, false);
  mergeGroup(jointGeos, mats.expansionJointMat, nearGroup, false);
  mergeGroup(lampGeos, mats.lampGlowMat, nearGroup, false);
  mergeGroup(attenuatorGeos, mats.attenuatorMat, nearGroup, false);
  mergeGroup(midGeos, mats.concreteGirder, midGroup, false);

  return { segmentCount, colliders };
}

/**
 * Elevation-aware surface query:
 * - When player/vehicle is on ground road underneath (currentY < deckY - 1.9 and clear deck height > 2.2), returns null so terrain Y applies.
 * - When entering a ramp near ground or already driving on elevated deck, returns exact interpolated deck Y.
 */
export function getGeo1mFlyoverSurfaceY(
  wx: number,
  wz: number,
  currentY: number
): number | null {
  const sx = Math.floor(wx / SECTOR_SIZE_METERS);
  const sz = Math.floor(wz / SECTOR_SIZE_METERS);
  const segs = FLYOVER_SEGMENTS_BY_SECTOR.get(`${sx}_${sz}`);
  if (!segs || segs.length === 0) return null;

  let bestDeckY: number | null = null;
  let bestDistSq = Infinity;

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const vx = s.x2 - s.x1;
    const vz = s.z2 - s.z1;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((wx - s.x1) * vx + (wz - s.z1) * vz) / lenSq));
    const cx = s.x1 + vx * t;
    const cz = s.z1 + vz * t;
    const dSq = (wx - cx) * (wx - cx) + (wz - cz) * (wz - cz);
    const lim = s.halfW + 0.4;
    if (dSq > lim * lim) continue;

    const deckY = s.y1 + (s.y2 - s.y1) * t;
    const deckH = s.h1 + (s.h2 - s.h1) * t;

    // Hysteresis: on ramp mouth (deckH <= 2.3m) OR already near/above deck level (currentY >= deckY - 2.35)
    if (deckH <= 2.3 || currentY >= deckY - 2.35) {
      if (bestDeckY === null || dSq < bestDistSq || deckY > bestDeckY) {
        bestDeckY = deckY;
        bestDistSq = dSq;
      }
    }
  }

  return bestDeckY;
}

/**
 * Prevents vehicles driving on an elevated flyover span (height > 2.4m above ground) from steering over parapets.
 */
export function constrainGeo1mFlyoverGuardrails(
  wx: number,
  wz: number,
  wy: number,
  radius = 1.0
): [number, number] | null {
  const sx = Math.floor(wx / SECTOR_SIZE_METERS);
  const sz = Math.floor(wz / SECTOR_SIZE_METERS);
  const segs = FLYOVER_SEGMENTS_BY_SECTOR.get(`${sx}_${sz}`);
  if (!segs || segs.length === 0) return null;

  let closestSeg: FlyoverDeckSegment | null = null;
  let closestT = 0;
  let closestDist = Infinity;

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const vx = s.x2 - s.x1;
    const vz = s.z2 - s.z1;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((wx - s.x1) * vx + (wz - s.z1) * vz) / lenSq));
    const deckY = s.y1 + (s.y2 - s.y1) * t;
    const deckH = s.h1 + (s.h2 - s.h1) * t;
    if (deckH < 2.2 || Math.abs(wy - deckY) > 1.8) continue;
    const cx = s.x1 + vx * t;
    const cz = s.z1 + vz * t;
    const d = Math.hypot(wx - cx, wz - cz);
    if (d <= s.halfW + 3.2 && d < closestDist) {
      closestDist = d;
      closestSeg = s;
      closestT = t;
    }
  }

  if (!closestSeg) return null;
  const vx = closestSeg.x2 - closestSeg.x1;
  const vz = closestSeg.z2 - closestSeg.z1;
  const cx = closestSeg.x1 + vx * closestT;
  const cz = closestSeg.z1 + vz * closestT;
  const maxLat = Math.max(1.2, closestSeg.halfW - 0.35 - radius * 0.5);
  if (closestDist > maxLat && closestDist > 1e-4) {
    const scale = maxLat / closestDist;
    return [cx + (wx - cx) * scale, cz + (wz - cz) * scale];
  }
  return null;
}
