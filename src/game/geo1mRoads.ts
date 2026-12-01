import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SECTOR_SIZE_METERS } from './bengaluruGeo';
import {
  GEO_RAIL_CORRIDORS,
  getGeo1mTerrainY,
  isPointInGeo1mLake,
  isPointInGeo1mPark,
} from './geoDatasets';
import {
  City1BNeighbourhoodProfile,
  city1BHash,
  isInsideLandmarkExclusion,
} from './geo1mData';
import {
  GIS_ROUNDABOUTS,
  getGisStripsInSector,
  getSectorOrganicStreets,
  isNearGisArterial,
  isNearOrganicStreet,
} from './geo1mGisData';
import { TextureBundle } from './textures';

export interface Geo1mRoadSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfW: number;
  kind: 'highway' | 'ring_road' | 'arterial' | 'rail';
}

export interface SectorLocalGridSpec {
  minX: number;
  minZ: number;
  cx: number;
  cz: number;
  spacing: number;
  roadW: number;
  offsetX: number;
  offsetZ: number;
  xs: number[];
  zs: number[];
}

export interface Geo1mSharedRoadMaterials {
  asphaltArterial: THREE.MeshStandardMaterial;
  asphaltLocal: THREE.MeshStandardMaterial;
  laneLineWhite: THREE.MeshStandardMaterial;
  medianYellowMat: THREE.MeshStandardMaterial;
  sidewalkMat: THREE.MeshStandardMaterial;
  curbMat: THREE.MeshStandardMaterial;
  medianTurfMat: THREE.MeshStandardMaterial;
  railBallastMat: THREE.MeshStandardMaterial;
  railSteelMat: THREE.MeshStandardMaterial;
  metroPierMat: THREE.MeshStandardMaterial;
  lampPoleMat: THREE.MeshStandardMaterial;
  lampBulbMat: THREE.MeshStandardMaterial;
  treeTrunkMat: THREE.MeshStandardMaterial;
  treeCrownMat: THREE.MeshStandardMaterial;
  treeBlossomMat: THREE.MeshStandardMaterial;
  waterFountainMat: THREE.MeshStandardMaterial;
  allMaterials: Set<THREE.Material>;
  dispose: () => void;
}

export function createGeo1mSharedRoadMaterials(
  textures: TextureBundle,
  streetLampBulbMat: THREE.MeshStandardMaterial
): Geo1mSharedRoadMaterials {
  const asphaltArterial = new THREE.MeshStandardMaterial({
    map: textures.asphaltHighway,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.84,
    metalness: 0.04,
  });
  const asphaltLocal = new THREE.MeshStandardMaterial({
    map: textures.asphaltSecondary,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.86,
    metalness: 0.04,
  });
  const laneLineWhite = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.62,
    metalness: 0.02,
  });
  const medianYellowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.58,
    metalness: 0.02,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    normalMap: textures.sidewalkNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: 0x9ca3af,
    roughness: 0.88,
    metalness: 0.03,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.82,
    metalness: 0.08,
  });
  const medianTurfMat = new THREE.MeshStandardMaterial({
    color: 0x2f7d44,
    roughness: 0.9,
    metalness: 0.0,
  });
  const railBallastMat = new THREE.MeshStandardMaterial({
    color: 0x57534e,
    roughness: 0.95,
    metalness: 0.02,
  });
  const railSteelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.42,
    metalness: 0.72,
  });
  const metroPierMat = new THREE.MeshStandardMaterial({
    map: textures.metroConcrete,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xcbd5e1,
    roughness: 0.78,
    metalness: 0.06,
  });
  const lampPoleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.65,
  });
  const treeTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x5c3d28,
    normalMap: textures.treeBarkNormal,
    roughness: 0.92,
    metalness: 0.02,
  });
  const treeCrownMat = new THREE.MeshStandardMaterial({
    color: 0x2f6b3c,
    roughness: 0.88,
    metalness: 0.02,
  });
  const treeBlossomMat = new THREE.MeshStandardMaterial({
    color: 0xd946ef,
    roughness: 0.82,
    metalness: 0.02,
  });
  const waterFountainMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.16,
    metalness: 0.15,
    transparent: true,
    opacity: 0.84,
  });

  const allMaterials = new Set<THREE.Material>([
    asphaltArterial,
    asphaltLocal,
    laneLineWhite,
    medianYellowMat,
    sidewalkMat,
    curbMat,
    medianTurfMat,
    railBallastMat,
    railSteelMat,
    metroPierMat,
    lampPoleMat,
    streetLampBulbMat,
    treeTrunkMat,
    treeCrownMat,
    treeBlossomMat,
    waterFountainMat,
  ]);

  return {
    asphaltArterial,
    asphaltLocal,
    laneLineWhite,
    medianYellowMat,
    sidewalkMat,
    curbMat,
    medianTurfMat,
    railBallastMat,
    railSteelMat,
    metroPierMat,
    lampPoleMat,
    lampBulbMat: streetLampBulbMat,
    treeTrunkMat,
    treeCrownMat,
    treeBlossomMat,
    waterFountainMat,
    allMaterials,
    dispose: () => {
      allMaterials.forEach((m) => {
        if (m !== streetLampBulbMat) m.dispose();
      });
    },
  };
}

const RAIL_CORRIDORS_BY_SECTOR = new Map<string, Geo1mRoadSegment[]>();

function registerRailSeg(seg: Geo1mRoadSegment): void {
  const pad = seg.halfW + 18;
  const minSx = Math.floor((Math.min(seg.x1, seg.x2) - pad) / SECTOR_SIZE_METERS);
  const maxSx = Math.floor((Math.max(seg.x1, seg.x2) + pad) / SECTOR_SIZE_METERS);
  const minSz = Math.floor((Math.min(seg.z1, seg.z2) - pad) / SECTOR_SIZE_METERS);
  const maxSz = Math.floor((Math.max(seg.z1, seg.z2) + pad) / SECTOR_SIZE_METERS);
  for (let sx = minSx; sx <= maxSx; sx++) {
    for (let sz = minSz; sz <= maxSz; sz++) {
      const key = `${sx}_${sz}`;
      let list = RAIL_CORRIDORS_BY_SECTOR.get(key);
      if (!list) {
        list = [];
        RAIL_CORRIDORS_BY_SECTOR.set(key, list);
      }
      list.push(seg);
    }
  }
}

(function initRailIndex() {
  for (const r of GEO_RAIL_CORRIDORS) {
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const dx = b.worldX - a.worldX;
      const dz = b.worldZ - a.worldZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 1) continue;
      const subs = Math.max(1, Math.ceil(dist / 40));
      for (let s = 0; s < subs; s++) {
        const t0 = s / subs;
        const t1 = (s + 1) / subs;
        registerRailSeg({
          x1: a.worldX + dx * t0,
          z1: a.worldZ + dz * t0,
          x2: a.worldX + dx * t1,
          z2: a.worldZ + dz * t1,
          halfW: 5.5,
          kind: 'rail',
        });
      }
    }
  }
})();

function distPointToSegSq(px: number, pz: number, s: { x1: number; z1: number; x2: number; z2: number }): number {
  const vx = s.x2 - s.x1;
  const vz = s.z2 - s.z1;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((px - s.x1) * vx + (pz - s.z1) * vz) / lenSq)) : 0;
  const cx = s.x1 + vx * t;
  const cz = s.z1 + vz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

export function isNearGeo1mCorridorOrTrack(
  wx: number,
  wz: number,
  padMeters = 6
): boolean {
  if (isNearGisArterial(wx, wz, padMeters)) return true;
  const sx = Math.floor(wx / SECTOR_SIZE_METERS);
  const sz = Math.floor(wz / SECTOR_SIZE_METERS);
  const list = RAIL_CORRIDORS_BY_SECTOR.get(`${sx}_${sz}`);
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const limit = s.halfW + padMeters;
    if (distPointToSegSq(wx, wz, s) <= limit * limit) return true;
  }
  return false;
}

export function isInsideVidhanaEstateBuffer(wx: number, wz: number): boolean {
  return Math.abs(wx) < 142 && wz > -96 && wz < 172;
}

export function createSectorLocalRoadGridSpec(
  sx: number,
  sz: number,
  profile: City1BNeighbourhoodProfile
): SectorLocalGridSpec {
  const minX = sx * SECTOR_SIZE_METERS;
  const minZ = sz * SECTOR_SIZE_METERS;
  const cx = minX + SECTOR_SIZE_METERS * 0.5;
  const cz = minZ + SECTOR_SIZE_METERS * 0.5;
  const spacing = Math.max(95, Math.min(220, profile.spec.streetSpacingM));
  const roadW = Math.max(8, Math.min(14, profile.spec.localRoadWidthM));
  const seed = sx * 73856093 ^ sz * 19349663;
  const offsetX = Math.round(city1BHash(seed + 11) * (spacing * 0.45));
  const offsetZ = Math.round(city1BHash(seed + 29) * (spacing * 0.45));

  const xs: number[] = [];
  for (let x = minX + offsetX + spacing * 0.5; x < minX + SECTOR_SIZE_METERS - 24; x += spacing) {
    xs.push(x);
  }
  const zs: number[] = [];
  for (let z = minZ + offsetZ + spacing * 0.5; z < minZ + SECTOR_SIZE_METERS - 24; z += spacing) {
    zs.push(z);
  }

  return { minX, minZ, cx, cz, spacing, roadW, offsetX, offsetZ, xs, zs };
}

export function isOnSectorLocalStreet(
  wx: number,
  wz: number,
  grid: SectorLocalGridSpec,
  padMeters = 3.2
): boolean {
  const sx = Math.floor(grid.cx / SECTOR_SIZE_METERS);
  const sz = Math.floor(grid.cz / SECTOR_SIZE_METERS);
  const half = grid.roadW * 0.5 + padMeters;
  // Also preserve compatibility with curved organic street network
  for (let i = 0; i < grid.xs.length; i++) {
    if (Math.abs(wx - grid.xs[i]) <= half * 0.5) return true;
  }
  for (let i = 0; i < grid.zs.length; i++) {
    if (Math.abs(wz - grid.zs[i]) <= half * 0.5) return true;
  }
  void sx;
  void sz;
  return false;
}

const _unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const _unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8).toNonIndexed();
const _unitCone = new THREE.ConeGeometry(0.5, 1, 7).toNonIndexed();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _sc = new THREE.Vector3();

function pushBox(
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

function pushRingOrDisc(
  arr: THREE.BufferGeometry[],
  lx: number,
  ly: number,
  lz: number,
  radius: number,
  height: number,
  segs = 28
): void {
  const g = new THREE.CylinderGeometry(radius, radius, height, segs).toNonIndexed();
  g.translate(lx, ly, lz);
  arr.push(g);
}

function mergeIntoGroup(
  arr: THREE.BufferGeometry[],
  mat: THREE.Material,
  group: THREE.Group,
  receiveShadow = true,
  castShadow = false
): void {
  if (arr.length === 0) return;
  const merged = mergeGeometries(arr, false);
  arr.forEach((g) => g.dispose());
  if (!merged) return;
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, mat);
  mesh.receiveShadow = receiveShadow;
  mesh.castShadow = castShadow;
  group.add(mesh);
}

export interface SectorRoadsResult {
  streetSegmentsBuilt: number;
  treeCount: number;
  lampCount: number;
}

export function generateSectorRoadsAndFoliage(
  sx: number,
  sz: number,
  profile: City1BNeighbourhoodProfile,
  urbanDensityFactor: number,
  grid: SectorLocalGridSpec,
  nearGroup: THREE.Group,
  mats: Geo1mSharedRoadMaterials
): SectorRoadsResult {
  const { cx, cz, minX, minZ } = grid;
  const maxX = minX + SECTOR_SIZE_METERS;
  const maxZ = minZ + SECTOR_SIZE_METERS;

  const arterialGeos: THREE.BufferGeometry[] = [];
  const localGeos: THREE.BufferGeometry[] = [];
  const lineGeos: THREE.BufferGeometry[] = [];
  const yellowGeos: THREE.BufferGeometry[] = [];
  const sidewalkGeos: THREE.BufferGeometry[] = [];
  const curbGeos: THREE.BufferGeometry[] = [];
  const medianTurfGeos: THREE.BufferGeometry[] = [];
  const ballastGeos: THREE.BufferGeometry[] = [];
  const steelGeos: THREE.BufferGeometry[] = [];
  const fountainWaterGeos: THREE.BufferGeometry[] = [];

  const lampPlacements: Array<{ lx: number; y: number; lz: number; yaw: number }> = [];
  const treePlacements: Array<{ lx: number; y: number; lz: number; scale: number; blossom: boolean }> = [];

  let streetSegmentsBuilt = 0;

  // 1. Real GIS-Aligned Smooth Curved Arterials, Trunk Highways, Expressways & Collectors
  const gisStrips = getGisStripsInSector(sx, sz);
  for (let i = 0; i < gisStrips.length; i++) {
    const s = gisStrips[i];
    const mx = (s.x1 + s.x2) * 0.5;
    const mz = (s.z1 + s.z2) * 0.5;
    if (mx < minX || mx >= maxX || mz < minZ || mz >= maxZ) continue;
    if (isPointInGeo1mLake(mx, mz)) continue;

    // Keep Dr. Ambedkar Veedhi open in front of Vidhana Soudha (z ~ 122), block overlapping side streets
    const lm = isInsideLandmarkExclusion(mx, mz, -4);
    if (lm && lm.id === 'lm_vidhana_soudha' && mz < 105) continue;

    const dx = s.x2 - s.x1;
    const dz = s.z2 - s.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;

    const y0 = getGeo1mTerrainY(s.x1, s.z1);
    const y1 = getGeo1mTerrainY(s.x2, s.z2);
    const my = (y0 + y1) * 0.5;
    const dy = y1 - y0;
    const len3D = Math.hypot(len, dy);
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.atan2(dy, len);
    const lx = mx - cx;
    const lz = mz - cz;
    const nx = Math.cos(yaw);
    const nz = -Math.sin(yaw);

    const roadW = s.halfW * 2;
    const isMajor =
      s.hierarchy === 'expressway' ||
      s.hierarchy === 'trunk_highway' ||
      s.hierarchy === 'primary_arterial';

    pushBox(
      isMajor ? arterialGeos : localGeos,
      lx,
      my + 0.06,
      lz,
      roadW,
      0.16,
      len3D + 0.75,
      yaw,
      pitch,
      1,
      Math.max(1, len3D / 16)
    );

    // Granite kerbs + drainage edge + stone footpath sidewalks
    if (s.footpathW > 0.5) {
      const fpOff = s.halfW + s.footpathW * 0.5 + 0.28;
      pushBox(sidewalkGeos, lx - nx * fpOff, my + 0.12, lz - nz * fpOff, s.footpathW, 0.22, len3D + 0.6, yaw, pitch, 1, len3D / 5);
      pushBox(sidewalkGeos, lx + nx * fpOff, my + 0.12, lz + nz * fpOff, s.footpathW, 0.22, len3D + 0.6, yaw, pitch, 1, len3D / 5);
    }
    pushBox(curbGeos, lx - nx * (s.halfW + 0.16), my + 0.14, lz - nz * (s.halfW + 0.16), 0.3, 0.26, len3D + 0.6, yaw, pitch);
    pushBox(curbGeos, lx + nx * (s.halfW + 0.16), my + 0.14, lz + nz * (s.halfW + 0.16), 0.3, 0.26, len3D + 0.6, yaw, pitch);

    // Raised median with greenery/yellow edge lines on divided multi-lane corridors
    if (s.hasMedian && s.halfW >= 7.2) {
      pushBox(curbGeos, lx, my + 0.18, lz, 1.05, 0.28, len3D + 0.5, yaw, pitch);
      pushBox(medianTurfGeos, lx, my + 0.24, lz, 0.65, 0.22, len3D * 0.92, yaw, pitch);
      pushBox(yellowGeos, lx - nx * 0.62, my + 0.15, lz - nz * 0.62, 0.12, 0.02, len3D + 0.4, yaw, pitch);
      pushBox(yellowGeos, lx + nx * 0.62, my + 0.15, lz + nz * 0.62, 0.12, 0.02, len3D + 0.4, yaw, pitch);
      if (len3D >= 10) {
        pushBox(lineGeos, lx - nx * (s.halfW * 0.52), my + 0.15, lz - nz * (s.halfW * 0.52), 0.15, 0.02, len3D * 0.44, yaw, pitch);
        pushBox(lineGeos, lx + nx * (s.halfW * 0.52), my + 0.15, lz + nz * (s.halfW * 0.52), 0.15, 0.02, len3D * 0.44, yaw, pitch);
      }
    } else if (len3D >= 9) {
      pushBox(yellowGeos, lx, my + 0.15, lz, 0.16, 0.02, len3D * 0.48, yaw, pitch);
    }

    // Streetlights & Avenue Rain Trees
    if (i % 2 === 0 && !isPointInGeo1mPark(mx, mz)) {
      const side = i % 4 === 0 ? 1 : -1;
      lampPlacements.push({
        lx: lx + nx * side * (s.halfW + 0.9),
        y: my + 0.2,
        lz: lz + nz * side * (s.halfW + 0.9),
        yaw: side > 0 ? yaw + Math.PI * 0.5 : yaw - Math.PI * 0.5,
      });
    }
    if (i % 3 === 0 && !isInsideVidhanaEstateBuffer(mx, mz)) {
      const side = i % 2 === 0 ? 1 : -1;
      const tx = mx + nx * side * (s.halfW + s.footpathW + 1.8);
      const tz = mz + nz * side * (s.halfW + s.footpathW + 1.8);
      if (!isNearGisArterial(tx, tz, 1.5)) {
        treePlacements.push({
          lx: tx - cx,
          y: getGeo1mTerrainY(tx, tz),
          lz: tz - cz,
          scale: 0.95 + city1BHash(i * 29 + sx) * 0.5,
          blossom: city1BHash(i * 47 + sz) < 0.22,
        });
      }
    }

    streetSegmentsBuilt++;
  }

  // 2. Roundabouts, Landscaped Traffic Circles & Dr. Ambedkar Veedhi Fountain Plaza
  for (let i = 0; i < GIS_ROUNDABOUTS.length; i++) {
    const rb = GIS_ROUNDABOUTS[i];
    if (rb.worldX < minX || rb.worldX >= maxX || rb.worldZ < minZ || rb.worldZ >= maxZ) continue;
    const gy = getGeo1mTerrainY(rb.worldX, rb.worldZ);
    const lx = rb.worldX - cx;
    const lz = rb.worldZ - cz;

    // Circular asphalt apron + outer kerb collar
    pushRingOrDisc(arterialGeos, lx, gy + 0.07, lz, rb.outerRadiusM, 0.16, 32);
    // Raised central landscaped island
    pushRingOrDisc(curbGeos, lx, gy + 0.2, lz, rb.islandRadiusM + 0.45, 0.34, 28);
    pushRingOrDisc(medianTurfGeos, lx, gy + 0.26, lz, rb.islandRadiusM, 0.3, 28);

    if (rb.kind === 'fountain_plaza') {
      // Ornate circular stone basin & water disc in front of Vidhana Soudha
      pushRingOrDisc(curbGeos, lx, gy + 0.52, lz, rb.islandRadiusM * 0.58, 0.55, 24);
      pushRingOrDisc(fountainWaterGeos, lx, gy + 0.72, lz, rb.islandRadiusM * 0.5, 0.25, 24);
      pushRingOrDisc(curbGeos, lx, gy + 1.15, lz, 1.4, 1.4, 14);
    }
    streetSegmentsBuilt++;
  }

  // 3. Railway Corridors (ballast & twin steel tracks)
  const railSegs = RAIL_CORRIDORS_BY_SECTOR.get(`${sx}_${sz}`) || [];
  for (let i = 0; i < railSegs.length; i++) {
    const s = railSegs[i];
    const mx = (s.x1 + s.x2) * 0.5;
    const mz = (s.z1 + s.z2) * 0.5;
    if (mx < minX || mx >= maxX || mz < minZ || mz >= maxZ) continue;
    if (isPointInGeo1mLake(mx, mz)) continue;

    const dx = s.x2 - s.x1;
    const dz = s.z2 - s.z1;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const yaw = Math.atan2(dx, dz);
    const my = Math.max(getGeo1mTerrainY(s.x1, s.z1), getGeo1mTerrainY(s.x2, s.z2));
    const lx = mx - cx;
    const lz = mz - cz;
    const nx = Math.cos(yaw);
    const nz = -Math.sin(yaw);

    pushBox(ballastGeos, lx, my + 0.08, lz, s.halfW * 1.4, 0.22, len + 1.5, yaw);
    pushBox(steelGeos, lx - nx * 0.85, my + 0.24, lz - nz * 0.85, 0.14, 0.14, len + 1.0, yaw);
    pushBox(steelGeos, lx + nx * 0.85, my + 0.24, lz + nz * 0.85, 0.14, 0.14, len + 1.0, yaw);
    streetSegmentsBuilt++;
  }

  // 4. Curved / Angled Organic Neighbourhood Collector Streets (replaces repetitive uniform straight block grid!)
  const organicNet = getSectorOrganicStreets(sx, sz, profile);
  if (urbanDensityFactor > 0.14) {
    for (let i = 0; i < organicNet.segments.length; i++) {
      const seg = organicNet.segments[i];
      const mx = (seg.x1 + seg.x2) * 0.5;
      const mz = (seg.z1 + seg.z2) * 0.5;
      if (isPointInGeo1mLake(mx, mz) || isPointInGeo1mPark(mx, mz)) continue;
      if (isInsideVidhanaEstateBuffer(mx, mz)) continue;
      if (isInsideLandmarkExclusion(mx, mz, 4)) continue;
      if (isNearGisArterial(mx, mz, seg.halfW + 3)) continue;

      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz);
      if (len < 5) continue;
      const y0 = getGeo1mTerrainY(seg.x1, seg.z1);
      const y1 = getGeo1mTerrainY(seg.x2, seg.z2);
      const my = (y0 + y1) * 0.5;
      const dy = y1 - y0;
      const len3D = Math.hypot(len, dy);
      const yaw = Math.atan2(dx, dz);
      const pitch = -Math.atan2(dy, len);
      const lx = mx - cx;
      const lz = mz - cz;
      const nx = Math.cos(yaw);
      const nz = -Math.sin(yaw);

      pushBox(localGeos, lx, my + 0.04, lz, seg.halfW * 2, 0.14, len3D + 1.2, yaw, pitch, 1, Math.max(1, len3D / 14));
      pushBox(sidewalkGeos, lx - nx * (seg.halfW + 1.15), my + 0.09, lz - nz * (seg.halfW + 1.15), 2.0, 0.18, len3D + 0.9, yaw, pitch, 1, len3D / 5);
      pushBox(sidewalkGeos, lx + nx * (seg.halfW + 1.15), my + 0.09, lz + nz * (seg.halfW + 1.15), 2.0, 0.18, len3D + 0.9, yaw, pitch, 1, len3D / 5);
      pushBox(curbGeos, lx - nx * (seg.halfW + 0.12), my + 0.11, lz - nz * (seg.halfW + 0.12), 0.22, 0.22, len3D + 0.9, yaw, pitch);
      pushBox(curbGeos, lx + nx * (seg.halfW + 0.12), my + 0.11, lz + nz * (seg.halfW + 0.12), 0.22, 0.22, len3D + 0.9, yaw, pitch);

      if (i % 2 === 0 && len3D >= 10) {
        pushBox(lineGeos, lx, my + 0.125, lz, 0.15, 0.025, len3D * 0.42, yaw, pitch);
      }
      if (i % 3 === 0) {
        lampPlacements.push({
          lx: lx + nx * (seg.halfW + 0.85),
          y: my + 0.16,
          lz: lz + nz * (seg.halfW + 0.85),
          yaw: yaw + Math.PI * 0.5,
        });
      }
      if (city1BHash(i * 89 + sx * 17 + sz * 37) < Math.min(0.8, 0.35 + profile.spec.treeDensityPerKm2 / 650)) {
        const side = i % 2 === 0 ? 1 : -1;
        const tx = mx + nx * side * (seg.halfW + 1.8);
        const tz = mz + nz * side * (seg.halfW + 1.8);
        if (!isNearGisArterial(tx, tz, 2.0) && !isNearOrganicStreet(tx, tz, organicNet, 0.6)) {
          treePlacements.push({
            lx: tx - cx,
            y: getGeo1mTerrainY(tx, tz),
            lz: tz - cz,
            scale: 0.85 + city1BHash(i * 23 + 9) * 0.55,
            blossom: city1BHash(i * 41 + 5) < 0.16,
          });
        }
      }
      streetSegmentsBuilt++;
    }
  }

  // 5. Park & Avenue Canopy Trees (Cubbon Park, Lalbagh, Bungalow Gardens)
  const targetParkTrees = Math.min(
    280,
    Math.round(profile.spec.treeDensityPerKm2 * 0.32 * Math.max(0.35, urbanDensityFactor))
  );
  const scatterCount =
    Math.abs(cx) < 1600 && Math.abs(cz) < 1600
      ? Math.max(targetParkTrees, 210)
      : targetParkTrees;

  for (let i = 0; i < scatterCount; i++) {
    const h1 = city1BHash(sx * 92821 + sz * 68917 + i * 71 + 3);
    const h2 = city1BHash(sx * 41231 + sz * 15973 + i * 113 + 9);
    const wx = minX + 14 + h1 * (SECTOR_SIZE_METERS - 28);
    const wz = minZ + 14 + h2 * (SECTOR_SIZE_METERS - 28);
    if (isPointInGeo1mLake(wx, wz)) continue;
    if (isNearGeo1mCorridorOrTrack(wx, wz, 5.5)) continue;
    if (isNearOrganicStreet(wx, wz, organicNet, 2.8)) continue;
    if (isInsideVidhanaEstateBuffer(wx, wz)) continue;
    if (isInsideLandmarkExclusion(wx, wz, 14)) continue;

    const inPark = Boolean(isPointInGeo1mPark(wx, wz));
    if (!inPark && i % 2 === 1 && profile.typology !== 'leafy_bungalow_estate') continue;
    treePlacements.push({
      lx: wx - cx,
      y: getGeo1mTerrainY(wx, wz),
      lz: wz - cz,
      scale: (inPark ? 1.08 : 0.86) + city1BHash(i * 37 + sx) * 0.65,
      blossom: city1BHash(i * 59 + sz) < (inPark ? 0.25 : 0.14),
    });
  }

  mergeIntoGroup(arterialGeos, mats.asphaltArterial, nearGroup, true, false);
  mergeIntoGroup(localGeos, mats.asphaltLocal, nearGroup, true, false);
  mergeIntoGroup(lineGeos, mats.laneLineWhite, nearGroup, false, false);
  mergeIntoGroup(yellowGeos, mats.medianYellowMat, nearGroup, false, false);
  mergeIntoGroup(sidewalkGeos, mats.sidewalkMat, nearGroup, true, false);
  mergeIntoGroup(curbGeos, mats.curbMat, nearGroup, true, false);
  mergeIntoGroup(medianTurfGeos, mats.medianTurfMat, nearGroup, true, false);
  mergeIntoGroup(ballastGeos, mats.railBallastMat, nearGroup, true, false);
  mergeIntoGroup(steelGeos, mats.railSteelMat, nearGroup, false, false);
  mergeIntoGroup(fountainWaterGeos, mats.waterFountainMat, nearGroup, false, false);

  // Instanced Streetlamps
  if (lampPlacements.length > 0) {
    const poleInst = new THREE.InstancedMesh(_unitCyl.clone(), mats.lampPoleMat, lampPlacements.length);
    const bulbInst = new THREE.InstancedMesh(_unitBox.clone(), mats.lampBulbMat, lampPlacements.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < lampPlacements.length; i++) {
      const lp = lampPlacements[i];
      dummy.position.set(lp.lx, lp.y + 3.1, lp.lz);
      dummy.rotation.set(0, lp.yaw, 0);
      dummy.scale.set(0.18, 6.2, 0.18);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.lx + Math.sin(lp.yaw) * 0.65, lp.y + 6.1, lp.lz + Math.cos(lp.yaw) * 0.65);
      dummy.scale.set(0.42, 0.18, 1.35);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    }
    poleInst.instanceMatrix.needsUpdate = true;
    bulbInst.instanceMatrix.needsUpdate = true;
    poleInst.computeBoundingSphere();
    bulbInst.computeBoundingSphere();
    nearGroup.add(poleInst, bulbInst);
  }

  // Instanced Bengaluru Rain Trees & Tabebuia Blossoms
  if (treePlacements.length > 0) {
    const greenTrees = treePlacements.filter((t) => !t.blossom);
    const blossomTrees = treePlacements.filter((t) => t.blossom);
    const trunkInst = new THREE.InstancedMesh(_unitCyl.clone(), mats.treeTrunkMat, treePlacements.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < treePlacements.length; i++) {
      const tr = treePlacements[i];
      const h = 3.2 * tr.scale;
      dummy.position.set(tr.lx, tr.y + h * 0.5, tr.lz);
      dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
      dummy.scale.set(0.45 * tr.scale, h, 0.45 * tr.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    nearGroup.add(trunkInst);

    const buildCrownInst = (subset: typeof treePlacements, mat: THREE.Material) => {
      if (subset.length === 0) return;
      const inst = new THREE.InstancedMesh(_unitCone.clone(), mat, subset.length);
      for (let i = 0; i < subset.length; i++) {
        const tr = subset[i];
        dummy.position.set(tr.lx, tr.y + 4.8 * tr.scale, tr.lz);
        dummy.rotation.set(0, (i * 0.7) % (Math.PI * 2), 0);
        dummy.scale.set(5.4 * tr.scale, 4.4 * tr.scale, 5.4 * tr.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = true;
      inst.receiveShadow = true;
      nearGroup.add(inst);
    };
    buildCrownInst(greenTrees, mats.treeCrownMat);
    buildCrownInst(blossomTrees, mats.treeBlossomMat);
  }

  return {
    streetSegmentsBuilt,
    treeCount: treePlacements.length,
    lampCount: lampPlacements.length,
  };
}
