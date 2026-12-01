import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SECTOR_SIZE_METERS } from './bengaluruGeo';
import {
  CellGeometryAccumulator,
  CityMaterialLibrary,
  emitProceduralBuilding,
} from './cityBuildings';
import { CityBuildingType } from './cityDistricts';
import {
  getGeo1mTerrainY,
  isPointInGeo1mLake,
  isPointInGeo1mPark,
} from './geoDatasets';
import {
  CITY_1B_PROFILES,
  City1BNeighbourhoodProfile,
  city1BHash,
  isInsideLandmarkExclusion,
} from './geo1mData';
import {
  getGisStripsInSector,
  getSectorOrganicStreets,
  isNearGisArterial,
  isNearOrganicStreet,
} from './geo1mGisData';
import {
  SectorLocalGridSpec,
  isInsideVidhanaEstateBuffer,
  isNearGeo1mCorridorOrTrack,
} from './geo1mRoads';
import { BuildingCollider } from './types';

function makeObbCollider(
  wx: number,
  wz: number,
  w: number,
  d: number,
  topY: number,
  yaw: number,
  minY = -20
): BuildingCollider {
  const halfW = w * 0.5;
  const halfD = d * 0.5;
  const cos = Math.abs(Math.cos(yaw));
  const sin = Math.abs(Math.sin(yaw));
  const aabbHalfW = halfW * cos + halfD * sin;
  const aabbHalfD = halfW * sin + halfD * cos;
  return {
    minX: wx - aabbHalfW,
    maxX: wx + aabbHalfW,
    minZ: wz - aabbHalfD,
    maxZ: wz + aabbHalfD,
    minY,
    height: topY,
    cx: wx,
    cz: wz,
    halfW,
    halfD,
    rotationY: yaw,
  };
}

function pickTypologyBuildingType(
  weights: Record<string, number>,
  r: number
): CityBuildingType {
  const entries = Object.entries(weights);
  let total = 0;
  for (let i = 0; i < entries.length; i++) total += entries[i][1];
  let acc = 0;
  const target = r * (total || 1);
  for (let i = 0; i < entries.length; i++) {
    acc += entries[i][1];
    if (target <= acc) return entries[i][0] as CityBuildingType;
  }
  return (entries[0]?.[0] as CityBuildingType) || 'apartment';
}

function buildExtrudedWingGeometry(
  shapeKind: 'L' | 'U' | 'chamfer',
  w: number,
  d: number,
  h: number,
  lx: number,
  baseY: number,
  lz: number,
  yaw: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = w * 0.5;
  const hd = d * 0.5;
  if (shapeKind === 'L') {
    shape.moveTo(-hw, -hd);
    shape.lineTo(hw, -hd);
    shape.lineTo(hw, -hd * 0.08);
    shape.lineTo(-hw * 0.08, -hd * 0.08);
    shape.lineTo(-hw * 0.08, hd);
    shape.lineTo(-hw, hd);
    shape.closePath();
  } else if (shapeKind === 'U') {
    shape.moveTo(-hw, -hd);
    shape.lineTo(hw, -hd);
    shape.lineTo(hw, hd);
    shape.lineTo(hw * 0.36, hd);
    shape.lineTo(hw * 0.36, -hd * 0.15);
    shape.lineTo(-hw * 0.36, -hd * 0.15);
    shape.lineTo(-hw * 0.36, hd);
    shape.lineTo(-hw, hd);
    shape.closePath();
  } else {
    const ch = Math.min(hw, hd) * 0.32;
    shape.moveTo(-hw + ch, -hd);
    shape.lineTo(hw - ch, -hd);
    shape.lineTo(hw, -hd + ch);
    shape.lineTo(hw, hd - ch);
    shape.lineTo(hw - ch, hd);
    shape.lineTo(-hw + ch, hd);
    shape.lineTo(-hw, hd - ch);
    shape.lineTo(-hw, -hd + ch);
    shape.closePath();
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: false,
    curveSegments: 2,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.rotateY(yaw);
  geo.translate(lx, baseY, lz);
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) geo.dispose();
  return nonIdx;
}

export interface SectorBuildingsResult {
  buildingCount: number;
  colliders: BuildingCollider[];
}

export function buildSectorBuildings(
  sx: number,
  sz: number,
  profile: City1BNeighbourhoodProfile,
  urbanDensityFactor: number,
  grid: SectorLocalGridSpec,
  nearGroup: THREE.Group,
  midGroup: THREE.Group,
  matLib: CityMaterialLibrary
): SectorBuildingsResult {
  const { minX, minZ, cx, cz } = grid;
  const maxX = minX + SECTOR_SIZE_METERS;
  const maxZ = minZ + SECTOR_SIZE_METERS;
  const acc = new CellGeometryAccumulator(cx, cz);
  const colliders: BuildingCollider[] = [];
  const extrudedStoneGeos: THREE.BufferGeometry[] = [];
  const extrudedGlassGeos: THREE.BufferGeometry[] = [];

  const targetCount = Math.min(
    132,
    Math.max(16, Math.round(profile.spec.densityPerKm2 * 0.78 * urbanDensityFactor))
  );

  const organicNet = getSectorOrganicStreets(sx, sz, profile);
  const gisStrips = getGisStripsInSector(sx, sz);
  const spec = profile.spec;

  // Build candidate parcels oriented along real GIS arterials + curved organic collector streets
  const candidates: Array<{ x: number; z: number; yaw: number }> = [];

  // A) Frontage parcels along GIS arterials (high-street retail, Indiranagar 100ft Rd, MG Rd, ORR tech)
  for (let i = 0; i < gisStrips.length; i += 2) {
    const s = gisStrips[i];
    const mx = (s.x1 + s.x2) * 0.5;
    const mz = (s.z1 + s.z2) * 0.5;
    if (mx < minX + 18 || mx > maxX - 18 || mz < minZ + 18 || mz > maxZ - 18) continue;
    const yawSeg = Math.atan2(s.x2 - s.x1, s.z2 - s.z1);
    const nx = Math.cos(yawSeg);
    const nz = -Math.sin(yawSeg);
    const frontOffset = s.halfW + s.footpathW + spec.setbackM + spec.plotMaxM * 0.58;
    for (const side of [-1, 1] as const) {
      candidates.push({
        x: mx + nx * side * frontOffset,
        z: mz + nz * side * frontOffset,
        yaw: side > 0 ? yawSeg - Math.PI * 0.5 : yawSeg + Math.PI * 0.5,
      });
    }
  }

  // B) Frontage parcels along curved district collector streets
  for (let i = 0; i < organicNet.parcelAnchors.length; i++) {
    const pa = organicNet.parcelAnchors[i];
    candidates.push({ x: pa.x, z: pa.z, yaw: pa.yaw });
  }

  // C) Controlled inner-block infill so suburban/urban blocks never feel hollow
  const infillStep = Math.max(44, (spec.plotMinM + spec.plotMaxM) * 1.45);
  for (let wx = minX + 34; wx <= maxX - 34; wx += infillStep) {
    for (let wz = minZ + 34; wz <= maxZ - 34; wz += infillStep) {
      const seed = sx * 49979687 ^ sz * 67867967 ^ Math.round(wx) * 131 ^ Math.round(wz) * 257;
      candidates.push({
        x: wx + (city1BHash(seed + 1) - 0.5) * 16,
        z: wz + (city1BHash(seed + 2) - 0.5) * 16,
        yaw: (Math.floor(city1BHash(seed + 3) * 4) * Math.PI) * 0.5 + (city1BHash(seed + 4) - 0.5) * 0.18,
      });
    }
  }

  const placedFootprints: Array<{ x: number; z: number; r: number }> = [];
  let placed = 0;

  for (let idx = 0; idx < candidates.length && placed < targetCount; idx++) {
    const cand = candidates[idx];
    const seed = sx * 19349663 ^ sz * 83492791 ^ ((idx + 1) * 2654435761);
    const rDensity = city1BHash(seed + 1);
    if (idx >= organicNet.parcelAnchors.length && rDensity > Math.min(0.92, 0.25 + urbanDensityFactor * 0.72)) {
      continue;
    }

    const rW = city1BHash(seed + 7);
    const rD = city1BHash(seed + 13);
    const rH = city1BHash(seed + 19);
    const rType = city1BHash(seed + 23);
    const rVar = city1BHash(seed + 31);

    const bType = pickTypologyBuildingType(spec.weights, rType);
    const wBase = spec.plotMinM + rW * (spec.plotMaxM - spec.plotMinM);
    const dBase = spec.plotMinM + rD * (spec.plotMaxM - spec.plotMinM);
    const w =
      bType === 'it_glass_tower' || bType === 'tech_campus_low'
        ? Math.min(34, wBase * 1.18)
        : bType === 'industrial_warehouse'
        ? Math.min(36, wBase * 1.25)
        : Math.min(26, wBase);
    const d =
      bType === 'it_glass_tower' || bType === 'tech_campus_low'
        ? Math.min(30, dBase * 1.1)
        : Math.min(24, dBase);

    const halfDiag = Math.hypot(w * 0.5, d * 0.5);
    const wx = cand.x;
    const wz = cand.z;
    if (wx - halfDiag < minX + 6 || wx + halfDiag > maxX - 6) continue;
    if (wz - halfDiag < minZ + 6 || wz + halfDiag > maxZ - 6) continue;

    // Strict exclusions: lakes, parks, GIS arterials/expressways, rail corridors, organic streets, Vidhana estate, landmarks
    if (isPointInGeo1mLake(wx, wz)) continue;
    if (isPointInGeo1mPark(wx, wz)) continue;
    if (isNearGisArterial(wx, wz, halfDiag + 3.2)) continue;
    if (isNearGeo1mCorridorOrTrack(wx, wz, halfDiag + 3.5)) continue;
    if (isNearOrganicStreet(wx, wz, organicNet, halfDiag + 1.8)) continue;
    if (isInsideVidhanaEstateBuffer(wx, wz)) continue;
    if (isInsideLandmarkExclusion(wx, wz, halfDiag + 10)) continue;
    if (Math.hypot(wx, wz) < 115 + halfDiag) continue;

    // Prevent building-on-building overlap along rotated frontage strips
    let overlaps = false;
    for (let k = 0; k < placedFootprints.length; k++) {
      const pf = placedFootprints[k];
      const minSep = pf.r + halfDiag + 2.5;
      if ((wx - pf.x) * (wx - pf.x) + (wz - pf.z) * (wz - pf.z) < minSep * minSep) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    const floors = Math.round(spec.minFloors + rH * (spec.maxFloors - spec.minFloors));
    const h = Math.max(
      4.2,
      floors * spec.floorHeightM * (bType === 'it_glass_tower' ? 1.18 : 1.0)
    );

    const c1 = getGeo1mTerrainY(wx - w * 0.5, wz - d * 0.5);
    const c2 = getGeo1mTerrainY(wx + w * 0.5, wz - d * 0.5);
    const c3 = getGeo1mTerrainY(wx - w * 0.5, wz + d * 0.5);
    const c4 = getGeo1mTerrainY(wx + w * 0.5, wz + d * 0.5);
    const minCornerY = Math.min(c1, c2, c3, c4);
    const maxCornerY = Math.max(c1, c2, c3, c4);

    const useExtrudedWing =
      w >= 13 &&
      d >= 13 &&
      h >= 11 &&
      (bType === 'commercial_block' ||
        bType === 'hotel_office' ||
        bType === 'apartment' ||
        bType === 'it_glass_tower') &&
      rVar > 0.68;

    if (useExtrudedWing) {
      const shapeKind = rVar > 0.89 ? 'U' : rVar > 0.78 ? 'L' : 'chamfer';
      const podiumH = Math.min(4.8, h * 0.26);
      const extBase = buildExtrudedWingGeometry(
        'chamfer',
        w,
        d,
        podiumH,
        wx - cx,
        minCornerY - 0.5,
        wz - cz,
        cand.yaw
      );
      extrudedStoneGeos.push(extBase);
      const extUpper = buildExtrudedWingGeometry(
        shapeKind,
        w * 0.88,
        d * 0.88,
        h - podiumH * 0.6,
        wx - cx,
        maxCornerY + podiumH * 0.6,
        wz - cz,
        cand.yaw
      );
      if (bType === 'it_glass_tower' || bType === 'hotel_office') {
        extrudedGlassGeos.push(extUpper);
      } else {
        extrudedStoneGeos.push(extUpper);
      }
      acc.pushHlodBox(wx, maxCornerY + h * 0.5, wz, w, h, d, cand.yaw, 0x94a3b8);
      acc.buildingCount++;
    } else {
      emitProceduralBuilding(acc, {
        type: bType,
        x: wx,
        z: wz,
        w,
        d,
        h,
        yaw: cand.yaw,
        minCornerY,
        maxCornerY,
        variant: rVar,
      });
    }

    placedFootprints.push({ x: wx, z: wz, r: halfDiag });
    colliders.push(makeObbCollider(wx, wz, w, d, maxCornerY + h, cand.yaw, minCornerY - 2.0));
    placed++;
  }

  const finalized = acc.finalizeCellGroups(matLib);
  while (finalized.highGroup.children.length > 0) {
    nearGroup.add(finalized.highGroup.children[0]);
  }
  while (finalized.hlodGroup.children.length > 0) {
    midGroup.add(finalized.hlodGroup.children[0]);
  }

  if (extrudedStoneGeos.length > 0) {
    const mergedStone = mergeGeometries(extrudedStoneGeos, false);
    extrudedStoneGeos.forEach((g) => g.dispose());
    if (mergedStone) {
      mergedStone.computeBoundingSphere();
      const m = new THREE.Mesh(mergedStone, matLib.materials.concreteUrban);
      m.castShadow = true;
      m.receiveShadow = true;
      nearGroup.add(m);
    }
  }
  if (extrudedGlassGeos.length > 0) {
    const mergedGlass = mergeGeometries(extrudedGlassGeos, false);
    extrudedGlassGeos.forEach((g) => g.dispose());
    if (mergedGlass) {
      mergedGlass.computeBoundingSphere();
      const m = new THREE.Mesh(mergedGlass, matLib.materials.itGlassBlue);
      m.castShadow = true;
      m.receiveShadow = true;
      nearGroup.add(m);
    }
  }

  return {
    buildingCount: acc.buildingCount,
    colliders,
  };
}

export function buildBengaluruFarSkyline(
  matLib: CityMaterialLibrary
): THREE.InstancedMesh {
  const towers: Array<{ x: number; y: number; z: number; w: number; h: number; d: number; color: number }> = [];
  for (let i = 0; i < CITY_1B_PROFILES.length; i++) {
    const nb = CITY_1B_PROFILES[i];
    const clusterCount =
      nb.typology === 'it_corridor_campus' || nb.typology === 'cbd_civic'
        ? 6
        : nb.typology === 'upscale_mixed_urban' || nb.typology === 'high_street_retail'
        ? 4
        : 2;
    for (let c = 0; c < clusterCount; c++) {
      const a = city1BHash(i * 131 + c * 17) * Math.PI * 2;
      const dist = 120 + city1BHash(i * 211 + c * 31) * 320;
      const wx = nb.worldX + Math.cos(a) * dist;
      const wz = nb.worldZ + Math.sin(a) * dist;
      if (Math.hypot(wx, wz) < 2200) continue;
      if (isPointInGeo1mLake(wx, wz) || isPointInGeo1mPark(wx, wz)) continue;
      const h =
        (nb.spec.minFloors +
          city1BHash(i * 73 + c * 43) * (nb.spec.maxFloors - nb.spec.minFloors + 4)) *
        nb.spec.floorHeightM;
      const w = 18 + city1BHash(i * 53 + c * 11) * 20;
      const d = 16 + city1BHash(i * 61 + c * 29) * 18;
      const y = getGeo1mTerrainY(wx, wz);
      const col =
        nb.typology === 'it_corridor_campus'
          ? 0x3b6e8c
          : nb.typology === 'cbd_civic'
          ? 0x94a3b8
          : 0x7c8594;
      towers.push({ x: wx, y, z: wz, w, h, d, color: col });
    }
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const inst = new THREE.InstancedMesh(boxGeo, matLib.materials.hlodMass, Math.max(1, towers.length));
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < towers.length; i++) {
    const t = towers[i];
    dummy.position.set(t.x, t.y + t.h * 0.5, t.z);
    dummy.scale.set(t.w, t.h, t.d);
    dummy.rotation.set(0, (i * 0.5) % Math.PI, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    col.setHex(t.color);
    inst.setColorAt(i, col);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.frustumCulled = false;
  return inst;
}
