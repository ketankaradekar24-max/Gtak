import * as THREE from 'three';
import { WorldPartitionManager } from './GeoJsonWorldPartition';
import {
  COLLECTIBLES,
  DISTRICTS,
  LANDMARK_MARKERS,
  METRO_STATIONS,
  MISSIONS,
  RAIL_BUS_STATIONS,
  ROAD_SEGMENTS,
  SILK_BOARD_FLYOVER_LOOP,
  WATER_ZONES,
  WORLD_HALF_SIZE,
  getDistrictCenter,
  getGradedTerrainY,
  isPointInWater,
  isPointOnRoad,
} from './bengaluruData';
import {
  BuildingPlacementSpec,
  CellGeometryAccumulator,
  CityMaterialLibrary,
  createCityMaterialLibrary,
  emitProceduralBuilding,
} from './cityBuildings';
import {
  CityBuildingType,
  DISTRICT_ARCHETYPES,
  classifyCityZone,
  hashCoords2D,
  mulberry32,
  pickBuildingTypeForProfile,
} from './cityDistricts';
import {
  RoadJunction,
  SampledRoadSpine,
  getSampledRoadSpine,
  getSilkBoardFlyoverSpine,
} from './roadGeometry';
import { TextureBundle } from './textures';
import { BuildingCollider, DistrictId } from './types';

export interface CityTreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  isBlossom: boolean;
}

export interface CityPalmInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
}

export interface CityBushInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
}

export interface CityGrassInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
}

export interface CityGenerationReport {
  totalBuildings: number;
  totalCells: number;
  mergedDrawCalls: number;
  districtBreakdown: Record<DistrictId, number>;
  archetypeBreakdown: Record<string, number>;
  buildingTypeBreakdown: Record<string, number>;
  treeCount: number;
  palmCount: number;
  bushCount: number;
  grassCount: number;
  placedBuildings: BuildingPlacementSpec[];
}

interface ProtectedCircle {
  x: number;
  z: number;
  radius: number;
}

interface ObbRect {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function makeObbRect(cx: number, cz: number, halfW: number, halfD: number, yaw: number): ObbRect {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const aabbHalfW = Math.abs(halfW * cos) + Math.abs(halfD * sin);
  const aabbHalfD = Math.abs(halfW * sin) + Math.abs(halfD * cos);
  return {
    cx,
    cz,
    halfW,
    halfD,
    cos,
    sin,
    minX: cx - aabbHalfW,
    maxX: cx + aabbHalfW,
    minZ: cz - aabbHalfD,
    maxZ: cz + aabbHalfD,
  };
}

function obbOverlaps(a: ObbRect, b: ObbRect, pad: number): boolean {
  if (
    a.maxX + pad < b.minX ||
    a.minX - pad > b.maxX ||
    a.maxZ + pad < b.minZ ||
    a.minZ - pad > b.maxZ
  ) {
    return false;
  }

  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  const axes: Array<[number, number]> = [
    [a.cos, -a.sin],
    [a.sin, a.cos],
    [b.cos, -b.sin],
    [b.sin, b.cos],
  ];

  for (let i = 0; i < 4; i++) {
    const [ax, az] = axes[i];
    const distProj = Math.abs(dx * ax + dz * az);
    const aProj =
      a.halfW * Math.abs(a.cos * ax - a.sin * az) +
      a.halfD * Math.abs(a.sin * ax + a.cos * az);
    const bProj =
      b.halfW * Math.abs(b.cos * ax - b.sin * az) +
      b.halfD * Math.abs(b.sin * ax + b.cos * az);
    if (distProj > aProj + bProj + pad) {
      return false;
    }
  }
  return true;
}

function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export class CityOccupancyIndex {
  private readonly bucketSize = 64;
  private obbGrid = new Map<string, ObbRect[]>();
  private protectedCircles: ProtectedCircle[] = [];
  private metroSpines: SampledRoadSpine[] = [];
  private silkBoardPts: Array<{ x: number; z: number }>;
  private surfaceJunctions: RoadJunction[];

  constructor(existingColliders: BuildingCollider[], surfaceJunctions: RoadJunction[]) {
    this.surfaceJunctions = surfaceJunctions;
    this.metroSpines = ROAD_SEGMENTS.filter((r) => r.kind === 'metro' && r.points.length >= 2).map((r) =>
      getSampledRoadSpine(r)
    );
    this.silkBoardPts = getSilkBoardFlyoverSpine(SILK_BOARD_FLYOVER_LOOP).points;

    for (let i = 0; i < existingColliders.length; i++) {
      const c = existingColliders[i];
      const cx = c.cx ?? (c.minX + c.maxX) * 0.5;
      const cz = c.cz ?? (c.minZ + c.maxZ) * 0.5;
      const hw = c.halfW ?? (c.maxX - c.minX) * 0.5;
      const hd = c.halfD ?? (c.maxZ - c.minZ) * 0.5;
      this.insertObb(makeObbRect(cx, cz, hw, hd, c.rotationY ?? 0));
    }

    // Protected interactive markers, landmarks, hubs, missions, hero vehicle spawns
    for (const lm of LANDMARK_MARKERS) {
      let r = 12;
      if (lm.id === 'lm_kia_airport') r = 105;
      else if (lm.id === 'lm_biec') r = 64;
      else if (lm.id === 'lm_vidhana_soudha' || lm.id === 'lm_attara_kacheri') r = 52;
      else if (lm.id === 'lm_chinnaswamy' || lm.id === 'lm_bangalore_palace') r = 46;
      else if (lm.type === 'landmark' || lm.type === 'rail' || lm.type === 'bus_hub') r = 26;
      else if (lm.type === 'metro') r = 22;
      else if (
        lm.type === 'interior' ||
        lm.type === 'garage' ||
        lm.type === 'petrol' ||
        lm.type === 'safehouse' ||
        lm.type === 'shop'
      ) {
        r = 18;
      } else {
        r = 9;
      }
      this.protectedCircles.push({ x: lm.x, z: lm.z, radius: r });
    }

    for (const st of METRO_STATIONS) {
      this.protectedCircles.push({ x: st.x, z: st.z, radius: 19 });
    }
    for (const hub of RAIL_BUS_STATIONS) {
      this.protectedCircles.push({ x: hub.x, z: hub.z, radius: 26 });
    }
    for (const col of COLLECTIBLES) {
      this.protectedCircles.push({ x: col.x, z: col.z, radius: 7.5 });
    }
    for (const m of MISSIONS) {
      this.protectedCircles.push({ x: m.startX, z: m.startZ, radius: 12 });
      this.protectedCircles.push({ x: m.targetX, z: m.targetZ, radius: 12 });
      if (m.checkpoints) {
        for (const cp of m.checkpoints) {
          this.protectedCircles.push({ x: cp.x, z: cp.z, radius: 10 });
        }
      }
    }

    // Player spawn + 10 hero showcase vehicle spawns
    const mg = getDistrictCenter('mg_road');
    const ind = getDistrictCenter('indiranagar');
    const maj = getDistrictCenter('majestic');
    const kor = getDistrictCenter('koramangala');
    const heroSpawns: Array<[number, number, number]> = [
      [mg.x - 6, mg.z + 10, 14],
      [mg.x + 8, mg.z + 8, 10],
      [mg.x - 16, mg.z + 12, 10],
      [mg.x + 16, mg.z - 6, 10],
      [mg.x - 22, mg.z - 8, 10],
      [ind.x - 8, ind.z + 12, 10],
      [ind.x + 18, ind.z - 10, 10],
      [ind.x + 10, ind.z + 8, 10],
      [maj.x + 12, maj.z + 10, 11],
      [maj.x - 16, maj.z + 14, 11],
      [kor.x - 10, kor.z + 10, 10],
    ];
    for (const [sx, sz, sr] of heroSpawns) {
      this.protectedCircles.push({ x: sx, z: sz, radius: sr });
    }
  }

  private insertObb(obb: ObbRect): void {
    const gx0 = Math.floor(obb.minX / this.bucketSize);
    const gx1 = Math.floor(obb.maxX / this.bucketSize);
    const gz0 = Math.floor(obb.minZ / this.bucketSize);
    const gz1 = Math.floor(obb.maxZ / this.bucketSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx}_${gz}`;
        let list = this.obbGrid.get(key);
        if (!list) {
          list = [];
          this.obbGrid.set(key, list);
        }
        list.push(obb);
      }
    }
  }

  public isNearMetroOrSilkFlyover(x: number, z: number, radius: number): boolean {
    const metroClear = radius + 4.8;
    for (let s = 0; s < this.metroSpines.length; s++) {
      const sp = this.metroSpines[s];
      if (
        x < sp.minX - metroClear ||
        x > sp.maxX + metroClear ||
        z < sp.minZ - metroClear ||
        z > sp.maxZ + metroClear
      ) {
        continue;
      }
      const pts = sp.points;
      for (let i = 0; i < pts.length - 1; i++) {
        if (distToSegment2D(x, z, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z) <= sp.halfWidth + metroClear) {
          return true;
        }
      }
    }

    const sbClear = radius + 7.2;
    for (let i = 0; i < this.silkBoardPts.length - 1; i++) {
      const a = this.silkBoardPts[i];
      const b = this.silkBoardPts[i + 1];
      if (distToSegment2D(x, z, a.x, a.z, b.x, b.z) <= 5.6 + sbClear) {
        return true;
      }
    }
    return false;
  }

  public isNearWater(x: number, z: number, radius: number): boolean {
    if (isPointInWater(x, z)) return true;
    for (let i = 0; i < WATER_ZONES.length; i++) {
      const w = WATER_ZONES[i];
      const rx = w.rx * 1.12 + radius;
      const rz = w.rz * 1.12 + radius;
      const nx = (x - w.x) / rx;
      const nz = (z - w.z) / rz;
      if (nx * nx + nz * nz <= 1.0) return true;
    }
    return false;
  }

  public isSpotClearForBuilding(
    cx: number,
    cz: number,
    w: number,
    d: number,
    yaw: number,
    buildingGap: number,
    roadSetback = 3.2
  ): { ok: boolean; minCornerY: number; maxCornerY: number } {
    if (Math.abs(cx) > WORLD_HALF_SIZE - 45 || Math.abs(cz) > WORLD_HALF_SIZE - 45) {
      return { ok: false, minCornerY: 0, maxCornerY: 0 };
    }
    const hw = w * 0.5;
    const hd = d * 0.5;
    const halfDiag = Math.hypot(hw, hd);

    // Check center + corners against curved roads (with exact corner setback!)
    if (isPointOnRoad(cx, cz, halfDiag + roadSetback)) {
      return { ok: false, minCornerY: 0, maxCornerY: 0 };
    }
    if (this.isNearMetroOrSilkFlyover(cx, cz, halfDiag + 1.5)) {
      return { ok: false, minCornerY: 0, maxCornerY: 0 };
    }

    // Surface junction corner visibility padding
    for (let i = 0; i < this.surfaceJunctions.length; i++) {
      const j = this.surfaceJunctions[i];
      if (Math.hypot(cx - j.x, cz - j.z) <= j.radius + halfDiag + 5.2) {
        return { ok: false, minCornerY: 0, maxCornerY: 0 };
      }
    }

    // Water & shoreline embankment check
    if (this.isNearWater(cx, cz, halfDiag + 2.5)) {
      return { ok: false, minCornerY: 0, maxCornerY: 0 };
    }

    // Landmarks, hubs, missions, hero spawns
    for (let i = 0; i < this.protectedCircles.length; i++) {
      const pc = this.protectedCircles[i];
      if (Math.hypot(cx - pc.x, cz - pc.z) < pc.radius + halfDiag) {
        return { ok: false, minCornerY: 0, maxCornerY: 0 };
      }
    }

    // 5-point terrain slope check so buildings never float or sit on cliff extremes
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const pts: Array<[number, number]> = [
      [cx, cz],
      [cx + hw * cos + hd * sin, cz - hw * sin + hd * cos],
      [cx - hw * cos + hd * sin, cz + hw * sin + hd * cos],
      [cx + hw * cos - hd * sin, cz - hw * sin - hd * cos],
      [cx - hw * cos - hd * sin, cz + hw * sin - hd * cos],
    ];
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const py = getGradedTerrainY(pts[i][0], pts[i][1]);
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    if (maxY - minY > 3.2) {
      return { ok: false, minCornerY: minY, maxCornerY: maxY };
    }

    // OBB vs OBB spatial hash test against existing colliders
    const candidate = makeObbRect(cx, cz, hw, hd, yaw);
    const gx0 = Math.floor((candidate.minX - buildingGap) / this.bucketSize);
    const gx1 = Math.floor((candidate.maxX + buildingGap) / this.bucketSize);
    const gz0 = Math.floor((candidate.minZ - buildingGap) / this.bucketSize);
    const gz1 = Math.floor((candidate.maxZ + buildingGap) / this.bucketSize);

    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = this.obbGrid.get(`${gx}_${gz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          if (obbOverlaps(candidate, list[i], buildingGap)) {
            return { ok: false, minCornerY: minY, maxCornerY: maxY };
          }
        }
      }
    }

    return { ok: true, minCornerY: minY, maxCornerY: maxY };
  }

  public registerBuildingObb(cx: number, cz: number, w: number, d: number, yaw: number): void {
    this.insertObb(makeObbRect(cx, cz, w * 0.5, d * 0.5, yaw));
  }

  public isPointClearForProp(x: number, z: number, minPad: number, roadPad = 2.4): boolean {
    if (Math.abs(x) > WORLD_HALF_SIZE - 25 || Math.abs(z) > WORLD_HALF_SIZE - 25) return false;
    if (isPointOnRoad(x, z, roadPad)) return false;
    if (this.isNearWater(x, z, minPad)) return false;
    for (let i = 0; i < this.surfaceJunctions.length; i++) {
      const j = this.surfaceJunctions[i];
      if (Math.hypot(x - j.x, z - j.z) <= j.radius + Math.max(4.8, roadPad + 2.2)) return false;
    }
    for (let i = 0; i < this.protectedCircles.length; i++) {
      const pc = this.protectedCircles[i];
      if (Math.hypot(x - pc.x, z - pc.z) < Math.min(pc.radius, 14) + minPad) return false;
    }
    const gx = Math.floor(x / this.bucketSize);
    const gz = Math.floor(z / this.bucketSize);
    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iz = gz - 1; iz <= gz + 1; iz++) {
        const list = this.obbGrid.get(`${ix}_${iz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (
            x + minPad >= b.minX &&
            x - minPad <= b.maxX &&
            z + minPad >= b.minZ &&
            z - minPad <= b.maxZ
          ) {
            return false;
          }
        }
      }
    }
    return true;
  }
}

function chooseFootprintAndHeight(
  type: CityBuildingType,
  minH: number,
  maxH: number,
  rand: () => number
): { w: number; d: number; h: number } {
  const r1 = rand();
  const r2 = rand();
  const r3 = rand();
  const clampedH = (lo: number, hi: number) => lo + r3 * (hi - lo);

  switch (type) {
    case 'it_glass_tower':
      return {
        w: 18 + r1 * 12,
        d: 15 + r2 * 10,
        h: clampedH(Math.max(20, minH), Math.max(28, maxH)),
      };
    case 'tech_campus_low':
      return {
        w: 22 + r1 * 12,
        d: 16 + r2 * 8,
        h: clampedH(11, Math.min(24, maxH)),
      };
    case 'hotel_office':
      return {
        w: 16 + r1 * 8,
        d: 14 + r2 * 6,
        h: clampedH(Math.max(15, minH), Math.max(24, maxH)),
      };
    case 'commercial_block':
      return {
        w: 14 + r1 * 8,
        d: 12 + r2 * 6,
        h: clampedH(Math.max(10, minH), Math.min(26, maxH)),
      };
    case 'shophouse':
      return {
        w: 10 + r1 * 5,
        d: 10 + r2 * 4,
        h: clampedH(7.5, Math.min(16, maxH)),
      };
    case 'apartment':
      return {
        w: 14 + r1 * 8,
        d: 12 + r2 * 6,
        h: clampedH(Math.max(10, minH), Math.min(26, maxH)),
      };
    case 'independent_house':
      return {
        w: 10 + r1 * 4.5,
        d: 9 + r2 * 4,
        h: clampedH(6.2, 10.5),
      };
    case 'suburban_villa':
      return {
        w: 10.5 + r1 * 5,
        d: 9.5 + r2 * 4.5,
        h: clampedH(6.0, 9.8),
      };
    case 'industrial_warehouse':
      return {
        w: 18 + r1 * 12,
        d: 14 + r2 * 8,
        h: clampedH(7.5, 13.5),
      };
    case 'factory':
      return {
        w: 18 + r1 * 10,
        d: 14 + r2 * 7,
        h: clampedH(8.0, 14.5),
      };
    case 'market_pavilion':
      return {
        w: 11 + r1 * 5,
        d: 9 + r2 * 4,
        h: clampedH(4.8, 7.2),
      };
    case 'park_pavilion':
      return {
        w: 6.5 + r1 * 2.5,
        d: 6.5 + r2 * 2.5,
        h: clampedH(4.0, 5.4),
      };
  }
}

export interface GeneratedCityAssets {
  materialLibrary: CityMaterialLibrary;
  treeInstances: CityTreeInstance[];
  palmInstances: CityPalmInstance[];
  bushInstances: CityBushInstance[];
  grassInstances: CityGrassInstance[];
  report: CityGenerationReport;
}

export function generateBengaluruCityBlocks(
  worldGroup: THREE.Group,
  colliders: BuildingCollider[],
  partition: WorldPartitionManager,
  textures: TextureBundle,
  surfaceJunctions: RoadJunction[],
  windowEmissiveMaterials: THREE.MeshStandardMaterial[]
): GeneratedCityAssets {
  const matLib = createCityMaterialLibrary(textures);
  windowEmissiveMaterials.push(...matLib.emissiveMaterials);

  const occupancy = new CityOccupancyIndex(colliders, surfaceJunctions);
  const cellSize = 240;
  const cells = new Map<string, CellGeometryAccumulator>();
  const cellDistrictVotes = new Map<string, Map<DistrictId, number>>();

  const districtBreakdown = Object.keys(DISTRICT_ARCHETYPES).reduce((acc, k) => {
    acc[k as DistrictId] = 0;
    return acc;
  }, {} as Record<DistrictId, number>);
  const archetypeBreakdown: Record<string, number> = {};
  const buildingTypeBreakdown: Record<string, number> = {};
  const placedBuildings: BuildingPlacementSpec[] = [];

  const getCellAcc = (x: number, z: number, districtId: DistrictId): CellGeometryAccumulator => {
    const gx = Math.floor(x / cellSize);
    const gz = Math.floor(z / cellSize);
    const key = `${gx}_${gz}`;
    let acc = cells.get(key);
    if (!acc) {
      acc = new CellGeometryAccumulator((gx + 0.5) * cellSize, (gz + 0.5) * cellSize);
      cells.set(key, acc);
    }
    let votes = cellDistrictVotes.get(key);
    if (!votes) {
      votes = new Map();
      cellDistrictVotes.set(key, votes);
    }
    votes.set(districtId, (votes.get(districtId) ?? 0) + 1);
    return acc;
  };

  const commitBuilding = (
    spec: BuildingPlacementSpec,
    districtId: DistrictId,
    archetype: string
  ) => {
    const acc = getCellAcc(spec.x, spec.z, districtId);
    emitProceduralBuilding(acc, spec);
    occupancy.registerBuildingObb(spec.x, spec.z, spec.w, spec.d, spec.yaw);

    const cos = Math.cos(spec.yaw);
    const sin = Math.sin(spec.yaw);
    const hw = spec.w * 0.5;
    const hd = spec.d * 0.5;
    const aabbHalfW = Math.abs(hw * cos) + Math.abs(hd * sin);
    const aabbHalfD = Math.abs(hw * sin) + Math.abs(hd * cos);
    colliders.push({
      minX: spec.x - aabbHalfW,
      maxX: spec.x + aabbHalfW,
      minZ: spec.z - aabbHalfD,
      maxZ: spec.z + aabbHalfD,
      height: spec.maxCornerY + spec.h,
      cx: spec.x,
      cz: spec.z,
      halfW: hw,
      halfD: hd,
      rotationY: spec.yaw,
    });

    placedBuildings.push(spec);
    districtBreakdown[districtId] = (districtBreakdown[districtId] ?? 0) + 1;
    archetypeBreakdown[archetype] = (archetypeBreakdown[archetype] ?? 0) + 1;
    buildingTypeBreakdown[spec.type] = (buildingTypeBreakdown[spec.type] ?? 0) + 1;
  };

  const tryPlacePlot = (
    x: number,
    z: number,
    yaw: number,
    isFrontage: boolean,
    salt: number
  ): boolean => {
    const zone = classifyCityZone(x, z);
    if (zone.isParkPreserve) return false;

    const rand = mulberry32(
      ((Math.round(x) * 73856093) ^ (Math.round(z) * 19349663) ^ (salt * 83492791)) >>> 0
    );
    const densityGate = zone.profile.density * (0.62 + 0.38 * zone.urbanBlend);
    if (rand() > densityGate) return false;

    const type = pickBuildingTypeForProfile(zone.profile, rand(), isFrontage);
    const dims = chooseFootprintAndHeight(
      type,
      zone.profile.minHeight * (0.75 + 0.25 * zone.urbanBlend),
      zone.profile.maxHeight * (0.58 + 0.42 * zone.urbanBlend),
      rand
    );
    const gap =
      zone.profile.archetype === 'commercial'
        ? 2.2
        : zone.profile.archetype === 'it_park' || zone.profile.archetype === 'suburban'
        ? 4.6
        : 3.0;
    const roadSetback =
      zone.profile.archetype === 'commercial' ? 2.8 : zone.profile.archetype === 'it_park' ? 5.2 : 3.6;

    const check = occupancy.isSpotClearForBuilding(x, z, dims.w, dims.d, yaw, gap, roadSetback);
    if (!check.ok) return false;

    commitBuilding(
      {
        type,
        x,
        z,
        w: dims.w,
        d: dims.d,
        h: dims.h,
        yaw,
        minCornerY: check.minCornerY,
        maxCornerY: check.maxCornerY,
        variant: rand(),
      },
      zone.district.id,
      zone.profile.archetype
    );
    return true;
  };

  // PASS 1 & 2: Continuous Road-Aligned Frontage + Multi-Row Neighborhood Depth Blocks
  const surfaceRoads = ROAD_SEGMENTS.filter((r) => r.kind !== 'metro' && !r.elevated && r.points.length >= 2);
  surfaceRoads.forEach((road, roadIdx) => {
    const spine = getSampledRoadSpine(road);
    const isPeripheralExpressway = road.id === 'rd_nice_expressway';
    const sidewalkW = road.kind === 'highway' ? 2.6 : road.kind === 'arterial' ? 2.4 : 2.0;

    let cursorArc = 14;
    let plotIndex = 0;
    while (cursorArc < spine.totalLength - 14) {
      // Sample point on spine matching cursorArc
      let pt = spine.points[0];
      for (let i = 0; i < spine.points.length - 1; i++) {
        if (spine.points[i + 1].arcLen >= cursorArc) {
          pt = spine.points[i];
          break;
        }
      }
      const zone = classifyCityZone(pt.x, pt.z);
      const step = isPeripheralExpressway
        ? 48
        : Math.max(19, zone.profile.frontageSpacing * (1.22 - 0.25 * zone.urbanBlend));

      for (const side of [1, -1] as const) {
        const randVal = hashCoords2D(Math.round(pt.x), Math.round(pt.z), roadIdx * 31 + side + plotIndex);
        const setback =
          zone.profile.setbackMin +
          randVal * (zone.profile.setbackMax - zone.profile.setbackMin);
        const frontageDist = spine.halfWidth + sidewalkW + setback + 7.5;
        const fx = pt.x + pt.nx * side * frontageDist;
        const fz = pt.z + pt.nz * side * frontageDist;
        // Front (+Z) faces directly back toward the road centerline
        const faceYaw = Math.atan2(-side * pt.nx, -side * pt.nz);

        if (!isPeripheralExpressway || randVal < 0.45) {
          tryPlacePlot(fx, fz, faceYaw, true, roadIdx * 101 + plotIndex * 7 + (side > 0 ? 1 : 2));
        }

        // Secondary neighborhood rows behind frontage
        const maxRows = isPeripheralExpressway
          ? 0
          : zone.urbanBlend > 0.65
          ? zone.profile.secondaryRows
          : Math.max(1, zone.profile.secondaryRows - 1);

        for (let row = 1; row <= maxRows; row++) {
          const rowDepth = frontageDist + row * 28 + (row - 1) * 5;
          const jitterAlong = (hashCoords2D(plotIndex, row, roadIdx * 17 + side) - 0.5) * 10;
          const rx = pt.x + pt.nx * side * rowDepth + pt.tx * jitterAlong;
          const rz = pt.z + pt.nz * side * rowDepth + pt.tz * jitterAlong;
          const rowYaw = row % 2 === 0 ? faceYaw : faceYaw + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          tryPlacePlot(rx, rz, rowYaw, false, roadIdx * 997 + row * 53 + plotIndex);
        }
      }

      cursorArc += step;
      plotIndex++;
    }
  });

  // PASS 3: District Inner-Block Grid Infill (ensures full neighborhood depth around all non-park districts)
  DISTRICTS.forEach((dist, dIdx) => {
    const prof = DISTRICT_ARCHETYPES[dist.id];
    if (prof.archetype === 'park_civic' || dist.id === 'kia_airport') return;

    const radius = Math.min(185, dist.radius * 1.38);
    const gridStep = prof.archetype === 'it_park' ? 34 : prof.archetype === 'commercial' ? 25 : 27;
    const baseAngle = ((dIdx * 29) % 90) * (Math.PI / 180) * 0.35;
    const ca = Math.cos(baseAngle);
    const sa = Math.sin(baseAngle);

    for (let u = -radius; u <= radius; u += gridStep) {
      for (let v = -radius; v <= radius; v += gridStep) {
        if (Math.hypot(u, v) > radius) continue;
        const wx = dist.x + u * ca - v * sa;
        const wz = dist.z + u * sa + v * ca;
        const yaw = baseAngle + ((Math.round(u + v) % 4) * Math.PI) * 0.5;
        tryPlacePlot(wx, wz, yaw, false, 5000 + dIdx * 313 + Math.round(u + v));
      }
    }
  });

  // PASS 4: Cubbon Park & Lalbagh Heritage Pavilions + Laterite Walking Paths + Lakeshore Stone Embankments
  const cub = getDistrictCenter('cubbon_park');
  const parkHubs: Array<{ cx: number; cz: number; dId: DistrictId; targetCount: number }> = [
    { cx: cub.x, cz: cub.z, dId: 'cubbon_park', targetCount: 2 },
    { cx: -85, cz: 185, dId: 'jayanagar', targetCount: 2 },
  ];
  parkHubs.forEach((hub, hIdx) => {
    const placedHere: Array<{ x: number; z: number }> = [];
    for (let r = 28; r <= 78 && placedHere.length < hub.targetCount; r += 8) {
      for (let step = 0; step < 18 && placedHere.length < hub.targetCount; step++) {
        const ang = (step / 18) * Math.PI * 2 + hIdx * 0.55;
        const px = hub.cx + Math.cos(ang) * r;
        const pz = hub.cz + Math.sin(ang) * r;
        if (placedHere.some((p) => Math.hypot(px - p.x, pz - p.z) < 34)) continue;
        const yaw = ang + Math.PI * 0.5;
        const chk = occupancy.isSpotClearForBuilding(px, pz, 7.5, 7.5, yaw, 4.0, 4.5);
        if (!chk.ok) continue;
        commitBuilding(
          {
            type: 'park_pavilion',
            x: px,
            z: pz,
            w: 7.2,
            d: 7.2,
            h: 4.5,
            yaw,
            minCornerY: chk.minCornerY,
            maxCornerY: chk.maxCornerY,
            variant: ((placedHere.length + hIdx) % 3) * 0.33,
          },
          hub.dId,
          'park_civic'
        );
        placedHere.push({ x: px, z: pz });
      }
    }
  });

  // Laterite Park Walking Tracks in Cubbon Park & Lalbagh + Dressed Granite Border Curbs
  const parkPathMat = new THREE.MeshStandardMaterial({
    map: textures.parkPath,
    normalMap: textures.sidewalkNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.9,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const parkCurbMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.82,
    metalness: 0.05,
  });
  const flowerBedMat = new THREE.MeshStandardMaterial({
    color: 0x3b281c,
    roughness: 0.94,
    metalness: 0.01,
  });
  [
    { cx: cub.x, cz: cub.z, r: 44 },
    { cx: -85, cz: 185, r: 46 },
  ].forEach((pk) => {
    const trackGeo = new THREE.RingGeometry(pk.r - 1.5, pk.r + 1.5, 56);
    trackGeo.rotateX(-Math.PI / 2);
    const pos = trackGeo.attributes.position;
    const uv = trackGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const vx = pk.cx + lx;
      const vz = pk.cz + lz;
      pos.setY(i, getGradedTerrainY(vx, vz) + 0.048);
      const ang = Math.atan2(lz, lx);
      const radNorm = (Math.hypot(lx, lz) - (pk.r - 1.5)) / 3.0;
      uv.setXY(i, ((ang + Math.PI) / (Math.PI * 2)) * 28, radNorm);
    }
    uv.needsUpdate = true;
    trackGeo.computeVertexNormals();
    const trackMesh = new THREE.Mesh(trackGeo, parkPathMat);
    trackMesh.position.set(pk.cx, 0, pk.cz);
    trackMesh.receiveShadow = true;
    worldGroup.add(trackMesh);
    partition.registerObject(pk.cx, pk.cz, trackMesh, 'medium');

    // Dressed stone inner & outer border curbs flanking walking loop
    for (const [rIn, rOut] of [
      [pk.r - 1.78, pk.r - 1.48],
      [pk.r + 1.48, pk.r + 1.78],
    ]) {
      const curbGeo = new THREE.RingGeometry(rIn, rOut, 56);
      curbGeo.rotateX(-Math.PI / 2);
      const cPos = curbGeo.attributes.position;
      for (let i = 0; i < cPos.count; i++) {
        const vx = pk.cx + cPos.getX(i);
        const vz = pk.cz + cPos.getZ(i);
        cPos.setY(i, getGradedTerrainY(vx, vz) + 0.085);
      }
      curbGeo.computeVertexNormals();
      const curbMesh = new THREE.Mesh(curbGeo, parkCurbMat);
      curbMesh.position.set(pk.cx, 0, pk.cz);
      curbMesh.receiveShadow = true;
      worldGroup.add(curbMesh);
      partition.registerObject(pk.cx, pk.cz, curbMesh, 'medium');
    }

    // Landscaped radial soil flowerbed ring inside main lawn
    const bedGeo = new THREE.RingGeometry(11.5, 13.6, 36);
    bedGeo.rotateX(-Math.PI / 2);
    const bPos = bedGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const vx = pk.cx + bPos.getX(i);
      const vz = pk.cz + bPos.getZ(i);
      bPos.setY(i, getGradedTerrainY(vx, vz) + 0.055);
    }
    bedGeo.computeVertexNormals();
    const bedMesh = new THREE.Mesh(bedGeo, flowerBedMat);
    bedMesh.position.set(pk.cx, 0, pk.cz);
    bedMesh.receiveShadow = true;
    worldGroup.add(bedMesh);
    partition.registerObject(pk.cx, pk.cz, bedMesh, 'medium');
  });

  // Stone Lakeshore Embankments around all 6 Bengaluru Lakes
  const bundMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.88,
    metalness: 0.05,
  });
  WATER_ZONES.forEach((wz) => {
    const rimGeo = new THREE.RingGeometry(0.98, 1.07, 44);
    rimGeo.rotateX(-Math.PI / 2);
    rimGeo.scale(wz.rx, 1, wz.rz);
    const pos = rimGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = wz.x + pos.getX(i);
      const wzz = wz.z + pos.getZ(i);
      pos.setY(i, getGradedTerrainY(wx, wzz) + 0.14);
    }
    rimGeo.computeVertexNormals();
    const rimMesh = new THREE.Mesh(rimGeo, bundMat);
    rimMesh.position.set(wz.x, 0, wz.z);
    rimMesh.receiveShadow = true;
    worldGroup.add(rimMesh);
    partition.registerObject(wz.x, wz.z, rimMesh, 'medium');
  });

  // Finalize Merged Partition Cells & Register HLOD into WorldPartitionManager
  let mergedDrawCalls = 0;
  cells.forEach((acc, key) => {
    if (acc.buildingCount === 0) return;
    const { highGroup, hlodGroup, drawCalls } = acc.finalizeCellGroups(matLib);
    mergedDrawCalls += drawCalls;

    let topDistrict: DistrictId = 'mg_road';
    let topVotes = -1;
    const votes = cellDistrictVotes.get(key);
    if (votes) {
      votes.forEach((count, dId) => {
        if (count > topVotes) {
          topVotes = count;
          topDistrict = dId;
        }
      });
    }

    worldGroup.add(highGroup, hlodGroup);
    partition.registerDistrictHlod(topDistrict, acc.cellCx, acc.cellCz, highGroup, hlodGroup);
  });

  // PASS 5: Multi-Species Urban & Park Vegetation Spot Generation
  const treeInstances: CityTreeInstance[] = [];
  const palmInstances: CityPalmInstance[] = [];
  const bushInstances: CityBushInstance[] = [];
  const grassInstances: CityGrassInstance[] = [];

  const pushTreeIfClear = (
    tx: number,
    tz: number,
    scale: number,
    yaw: number,
    isBlossom: boolean,
    pad = 2.6,
    roadPad = 2.6
  ) => {
    if (!occupancy.isPointClearForProp(tx, tz, pad, roadPad)) return;
    treeInstances.push({ x: tx, y: getGradedTerrainY(tx, tz), z: tz, scale, yaw, isBlossom });
  };
  const pushPalmIfClear = (px: number, pz: number, scale: number, yaw: number, roadPad = 2.4) => {
    if (!occupancy.isPointClearForProp(px, pz, 1.8, roadPad)) return;
    palmInstances.push({ x: px, y: getGradedTerrainY(px, pz), z: pz, scale, yaw });
  };
  const pushBushIfClear = (bx: number, bz: number, scale: number, yaw: number, roadPad = 2.2) => {
    if (!occupancy.isPointClearForProp(bx, bz, 1.2, roadPad)) return;
    bushInstances.push({ x: bx, y: getGradedTerrainY(bx, bz), z: bz, scale, yaw });
  };
  const pushGrassIfClear = (gx: number, gz: number, scale: number, yaw: number, roadPad = 2.0) => {
    if (!occupancy.isPointClearForProp(gx, gz, 0.35, roadPad)) return;
    grassInstances.push({ x: gx, y: getGradedTerrainY(gx, gz), z: gz, scale, yaw });
  };

  // A. Park Groves (Cubbon Park, Lalbagh, Bannerghatta)
  const jay = getDistrictCenter('jayanagar');
  const ban = getDistrictCenter('bannerghatta');
  for (let i = 0; i < 110; i++) {
    const r = 10 + (i % 9) * 9.5;
    const ang = i * 2.39996;
    pushTreeIfClear(cub.x + Math.cos(ang) * r, cub.z + Math.sin(ang) * r, 0.9 + (i % 5) * 0.1, i * 0.7, i % 6 === 0);
    if (i % 3 === 0) {
      pushBushIfClear(cub.x + Math.cos(ang + 0.2) * (r + 2), cub.z + Math.sin(ang + 0.2) * (r + 2), 0.85 + (i % 4) * 0.15, i);
    }
  }
  for (let i = 0; i < 95; i++) {
    const r = 12 + (i % 8) * 10.2;
    const ang = i * 2.39996 + 0.5;
    pushTreeIfClear(jay.x + Math.cos(ang) * r, jay.z - 88 + Math.sin(ang) * r, 0.88 + (i % 5) * 0.11, i * 0.9, i % 5 === 0);
    if (i % 3 === 0) {
      pushBushIfClear(jay.x + Math.cos(ang + 0.15) * (r + 1.8), jay.z - 88 + Math.sin(ang + 0.15) * (r + 1.8), 0.9 + (i % 3) * 0.18, i);
    }
  }
  for (let i = 0; i < 65; i++) {
    const r = 20 + (i % 9) * 15;
    const ang = i * 2.39996;
    pushTreeIfClear(ban.x + Math.cos(ang) * r, ban.z + Math.sin(ang) * r, 0.95 + (i % 4) * 0.12, i * 1.1, i % 8 === 0);
  }

  // B. Lake Shore Tree & Palm Promenades around all 6 WATER_ZONES
  WATER_ZONES.forEach((wz, wIdx) => {
    const ringCount = Math.min(34, Math.max(14, Math.round((wz.rx + wz.rz) * 0.25)));
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + wIdx * 0.4;
      const lx = wz.x + Math.cos(ang) * (wz.rx * 1.13 + 3.5);
      const lz = wz.z + Math.sin(ang) * (wz.rz * 1.13 + 3.5);
      if (i % 3 === 0) {
        pushPalmIfClear(lx, lz, 0.9 + (i % 4) * 0.12, ang);
      } else {
        pushTreeIfClear(lx, lz, 0.85 + (i % 4) * 0.08, ang, i % 7 === 0, 2.2);
      }
      if (i % 2 === 0) {
        pushBushIfClear(lx + Math.cos(ang + 0.08) * 2.0, lz + Math.sin(ang + 0.08) * 2.0, 0.9, ang);
      }
    }
  });

  // C. Leafy Avenue Trees & Palms flanking Curved Arterial & Residential Roads
  surfaceRoads.forEach((road, rIdx) => {
    const spine = getSampledRoadSpine(road);
    const step = road.kind === 'highway' ? 38 : 26;
    let arc = 22;
    let idx = 0;
    while (arc < spine.totalLength - 22) {
      let pt = spine.points[0];
      for (let i = 0; i < spine.points.length - 1; i++) {
        if (spine.points[i + 1].arcLen >= arc) {
          pt = spine.points[i];
          break;
        }
      }
      const zone = classifyCityZone(pt.x, pt.z);
      const rnd = hashCoords2D(Math.round(pt.x), Math.round(pt.z), rIdx * 41 + idx);
      if (rnd <= zone.profile.treeDensity) {
        const side = idx % 2 === 0 ? 1 : -1;
        const offset = spine.halfWidth + 3.8;
        const tx = pt.x + pt.nx * side * offset;
        const tz = pt.z + pt.nz * side * offset;
        if (zone.profile.archetype === 'it_park' || road.kind === 'highway') {
          if (idx % 3 === 0) {
            pushPalmIfClear(tx, tz, 0.9 + (idx % 3) * 0.14, idx, 2.2);
          } else {
            pushTreeIfClear(tx, tz, 0.82 + (idx % 4) * 0.08, idx, idx % 6 === 0, 2.0, 2.2);
          }
        } else {
          pushTreeIfClear(tx, tz, 0.85 + (idx % 4) * 0.09, idx, idx % 5 === 0, 2.0, 2.2);
        }
      }
      arc += step;
      idx++;
    }
  });

  // D. Ground Landscaping Grass Tufts across Parks, Lakeshores & Tree Basins
  for (let i = 0; i < 220; i++) {
    const r = 6 + (i % 16) * 5.2;
    const ang = i * 2.39996 + 0.3;
    pushGrassIfClear(cub.x + Math.cos(ang) * r, cub.z + Math.sin(ang) * r, 0.8 + (i % 5) * 0.14, ang);
  }
  for (let i = 0; i < 180; i++) {
    const r = 8 + (i % 14) * 5.6;
    const ang = i * 2.39996 + 1.1;
    pushGrassIfClear(jay.x + Math.cos(ang) * r, jay.z - 88 + Math.sin(ang) * r, 0.82 + (i % 4) * 0.15, ang);
  }
  for (let i = 0; i < 140; i++) {
    const r = 12 + (i % 14) * 9.5;
    const ang = i * 2.39996 + 0.7;
    pushGrassIfClear(ban.x + Math.cos(ang) * r, ban.z + Math.sin(ang) * r, 0.85 + (i % 5) * 0.15, ang);
  }
  WATER_ZONES.forEach((wz, wIdx) => {
    const reedCount = Math.min(48, Math.max(20, Math.round((wz.rx + wz.rz) * 0.38)));
    for (let i = 0; i < reedCount; i++) {
      const ang = (i / reedCount) * Math.PI * 2 + wIdx * 0.25;
      const rx = wz.x + Math.cos(ang) * (wz.rx * 1.09 + 1.8);
      const rz = wz.z + Math.sin(ang) * (wz.rz * 1.09 + 1.8);
      pushGrassIfClear(rx, rz, 0.95 + (i % 4) * 0.16, ang);
    }
  });
  treeInstances.forEach((tr, idx) => {
    const ang1 = idx * 1.7;
    pushGrassIfClear(tr.x + Math.cos(ang1) * 1.15, tr.z + Math.sin(ang1) * 1.15, 0.75 + (idx % 3) * 0.15, ang1);
    if (idx % 2 === 0) {
      const ang2 = ang1 + 2.5;
      pushGrassIfClear(tr.x + Math.cos(ang2) * 1.45, tr.z + Math.sin(ang2) * 1.45, 0.7 + (idx % 4) * 0.12, ang2);
    }
  });

  return {
    materialLibrary: matLib,
    treeInstances,
    palmInstances,
    bushInstances,
    grassInstances,
    report: {
      totalBuildings: placedBuildings.length,
      totalCells: cells.size,
      mergedDrawCalls,
      districtBreakdown,
      archetypeBreakdown,
      buildingTypeBreakdown,
      treeCount: treeInstances.length,
      palmCount: palmInstances.length,
      bushCount: bushInstances.length,
      grassCount: grassInstances.length,
      placedBuildings,
    },
  };
}
