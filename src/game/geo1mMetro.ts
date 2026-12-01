import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SECTOR_SIZE_METERS } from './bengaluruGeo';
import { getGeo1mTerrainY } from './geoDatasets';
import {
  GIS_BUS_HUBS,
  GIS_METRO_DEPOTS,
  GIS_METRO_SEGMENTS,
  GisBusHubRecord,
  GisMetroDepotRecord,
  GisMetroSegmentRecord,
  GisMetroStationNode,
} from './geo1mGisData';
import { TextureBundle } from './textures';
import { BuildingCollider } from './types';

interface MetroViaductStrip {
  lineId: GisMetroSegmentRecord['lineId'];
  colorHex: string;
  status: GisMetroSegmentRecord['status'];
  elevated: boolean;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  deckHeightM: number;
  index: number;
}

interface TunnelPortalMarker {
  lineId: GisMetroSegmentRecord['lineId'];
  status: GisMetroSegmentRecord['status'];
  worldX: number;
  worldZ: number;
  yaw: number;
  deckHeightM: number;
}

export interface Geo1mMetroMaterials {
  concreteViaduct: THREE.MeshStandardMaterial;
  steelRail: THREE.MeshStandardMaterial;
  thirdRailMat: THREE.MeshStandardMaterial;
  sleeperDarkMat: THREE.MeshStandardMaterial;
  stationGlass: THREE.MeshStandardMaterial;
  canopyRoof: THREE.MeshStandardMaterial;
  constructionOrange: THREE.MeshStandardMaterial;
  hoardingBlue: THREE.MeshStandardMaterial;
  bmtcRed: THREE.MeshStandardMaterial;
  signalGreenMat: THREE.MeshStandardMaterial;
  tunnelMouthMat: THREE.MeshStandardMaterial;
  lineStripes: Record<GisMetroSegmentRecord['lineId'], THREE.MeshStandardMaterial>;
  allMaterials: Set<THREE.Material>;
  dispose: () => void;
}

export function createGeo1mMetroMaterials(
  textures: TextureBundle
): Geo1mMetroMaterials {
  const concreteViaduct = new THREE.MeshStandardMaterial({
    map: textures.metroConcrete,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xcbd5e1,
    roughness: 0.78,
    metalness: 0.06,
  });
  const steelRail = new THREE.MeshStandardMaterial({
    color: 0xb0bec5,
    roughness: 0.34,
    metalness: 0.84,
  });
  const thirdRailMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.48,
    metalness: 0.32,
  });
  const sleeperDarkMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.85,
    metalness: 0.1,
  });
  const stationGlass = new THREE.MeshStandardMaterial({
    map: textures.itGlassFacade,
    color: 0xbae6fd,
    roughness: 0.18,
    metalness: 0.65,
  });
  const canopyRoof = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.48,
    metalness: 0.28,
  });
  const constructionOrange = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.65,
    metalness: 0.08,
  });
  const hoardingBlue = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.68,
    metalness: 0.14,
  });
  const bmtcRed = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.58,
    metalness: 0.12,
  });
  const signalGreenMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });
  const tunnelMouthMat = new THREE.MeshStandardMaterial({
    color: 0x050811,
    roughness: 0.95,
    metalness: 0.05,
  });

  const lineStripes: Record<GisMetroSegmentRecord['lineId'], THREE.MeshStandardMaterial> = {
    purple: new THREE.MeshStandardMaterial({ color: 0x7546a8, roughness: 0.4, metalness: 0.18 }),
    green: new THREE.MeshStandardMaterial({ color: 0x168b4b, roughness: 0.4, metalness: 0.18 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xe8bd16, roughness: 0.4, metalness: 0.18 }),
    pink: new THREE.MeshStandardMaterial({ color: 0xe94e9b, roughness: 0.42, metalness: 0.16 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x39a9db, roughness: 0.42, metalness: 0.16 }),
  };

  const allMaterials = new Set<THREE.Material>([
    concreteViaduct,
    steelRail,
    thirdRailMat,
    sleeperDarkMat,
    stationGlass,
    canopyRoof,
    constructionOrange,
    hoardingBlue,
    bmtcRed,
    signalGreenMat,
    tunnelMouthMat,
    ...Object.values(lineStripes),
  ]);

  return {
    concreteViaduct,
    steelRail,
    thirdRailMat,
    sleeperDarkMat,
    stationGlass,
    canopyRoof,
    constructionOrange,
    hoardingBlue,
    bmtcRed,
    signalGreenMat,
    tunnelMouthMat,
    lineStripes,
    allMaterials,
    dispose: () => allMaterials.forEach((m) => m.dispose()),
  };
}

const VIADUCT_BY_SECTOR = new Map<string, MetroViaductStrip[]>();
const STATIONS_BY_SECTOR = new Map<
  string,
  Array<{ seg: GisMetroSegmentRecord; st: GisMetroStationNode; yaw: number }>
>();
const BUS_HUBS_BY_SECTOR = new Map<string, GisBusHubRecord[]>();
const DEPOTS_BY_SECTOR = new Map<string, GisMetroDepotRecord[]>();
const PORTALS_BY_SECTOR = new Map<string, TunnelPortalMarker[]>();

function addPortalToSector(marker: TunnelPortalMarker) {
  const key = `${Math.floor(marker.worldX / SECTOR_SIZE_METERS)}_${Math.floor(marker.worldZ / SECTOR_SIZE_METERS)}`;
  let list = PORTALS_BY_SECTOR.get(key);
  if (!list) {
    list = [];
    PORTALS_BY_SECTOR.set(key, list);
  }
  list.push(marker);
}

(function initMetroSpatialIndex() {
  for (const seg of GIS_METRO_SEGMENTS) {
    if (seg.points.length >= 2) {
      const vecs = seg.points.map((p) => new THREE.Vector3(p.worldX, 0, p.worldZ));
      const curve =
        vecs.length >= 3
          ? new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.35)
          : new THREE.LineCurve3(vecs[0], vecs[1]);
      const totalLen = Math.max(10, curve.getLength());
      const steps = Math.max(4, Math.min(280, Math.round(totalLen / 30)));
      const pts = curve.getSpacedPoints(steps);

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        const key = `${Math.floor(mx / SECTOR_SIZE_METERS)}_${Math.floor(mz / SECTOR_SIZE_METERS)}`;
        let list = VIADUCT_BY_SECTOR.get(key);
        if (!list) {
          list = [];
          VIADUCT_BY_SECTOR.set(key, list);
        }
        list.push({
          lineId: seg.lineId,
          colorHex: seg.colorHex,
          status: seg.status,
          elevated: seg.elevated,
          x1: a.x,
          z1: a.z,
          x2: b.x,
          z2: b.z,
          deckHeightM: seg.deckHeightM,
          index: i,
        });
      }

      // Detect elevated-to-underground tunnel transition portals
      const addPortalAt = (idxEnd: number, idxPrev: number) => {
        const pEnd = pts[idxEnd];
        const pPrev = pts[idxPrev];
        const yaw = Math.atan2(pEnd.x - pPrev.x, pEnd.z - pPrev.z);
        addPortalToSector({
          lineId: seg.lineId,
          status: seg.status,
          worldX: pEnd.x,
          worldZ: pEnd.z,
          yaw,
          deckHeightM: seg.deckHeightM,
        });
      };
      if (seg.id === 'metro_seg_purple_0' || seg.id === 'metro_seg_green_3' || seg.id === 'metro_seg_pink_7') {
        addPortalAt(pts.length - 1, Math.max(0, pts.length - 2));
      } else if (seg.id === 'metro_seg_purple_2' || seg.id === 'metro_seg_green_5') {
        addPortalAt(0, Math.min(pts.length - 1, 1));
      }
    }

    for (let si = 0; si < seg.stations.length; si++) {
      const st = seg.stations[si];
      const next = seg.stations[Math.min(seg.stations.length - 1, si + 1)];
      const prev = seg.stations[Math.max(0, si - 1)];
      const dx = next.worldX - prev.worldX;
      const dz = next.worldZ - prev.worldZ;
      const yaw = Math.hypot(dx, dz) > 1 ? Math.atan2(dx, dz) : 0;
      const key = `${Math.floor(st.worldX / SECTOR_SIZE_METERS)}_${Math.floor(st.worldZ / SECTOR_SIZE_METERS)}`;
      let list = STATIONS_BY_SECTOR.get(key);
      if (!list) {
        list = [];
        STATIONS_BY_SECTOR.set(key, list);
      }
      list.push({ seg, st, yaw });
    }
  }

  for (const hub of GIS_BUS_HUBS) {
    const key = `${Math.floor(hub.worldX / SECTOR_SIZE_METERS)}_${Math.floor(hub.worldZ / SECTOR_SIZE_METERS)}`;
    let list = BUS_HUBS_BY_SECTOR.get(key);
    if (!list) {
      list = [];
      BUS_HUBS_BY_SECTOR.set(key, list);
    }
    list.push(hub);
  }

  for (const depot of GIS_METRO_DEPOTS) {
    const key = `${Math.floor(depot.worldX / SECTOR_SIZE_METERS)}_${Math.floor(depot.worldZ / SECTOR_SIZE_METERS)}`;
    let list = DEPOTS_BY_SECTOR.get(key);
    if (!list) {
      list = [];
      DEPOTS_BY_SECTOR.set(key, list);
    }
    list.push(depot);
  }
})();

const _unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const _unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8).toNonIndexed();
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
  pitch = 0
): void {
  const g = _unitBox.clone();
  _e.set(pitch, yaw, 0, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(lx, ly, lz);
  _sc.set(sx, sy, sz);
  _m4.compose(_p, _q, _sc);
  g.applyMatrix4(_m4);
  arr.push(g);
}

function pushCyl(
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

export function buildSectorMetroAndHubs(
  sx: number,
  sz: number,
  nearGroup: THREE.Group,
  midGroup: THREE.Group,
  mats: Geo1mMetroMaterials
): { stationCount: number; viaductCount: number; colliders: BuildingCollider[] } {
  const cx = (sx + 0.5) * SECTOR_SIZE_METERS;
  const cz = (sz + 0.5) * SECTOR_SIZE_METERS;
  const key = `${sx}_${sz}`;

  const concreteGeos: THREE.BufferGeometry[] = [];
  const railGeos: THREE.BufferGeometry[] = [];
  const thirdRailGeos: THREE.BufferGeometry[] = [];
  const sleeperGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const canopyGeos: THREE.BufferGeometry[] = [];
  const orangeGeos: THREE.BufferGeometry[] = [];
  const hoardingGeos: THREE.BufferGeometry[] = [];
  const bmtcRedGeos: THREE.BufferGeometry[] = [];
  const signalGreenGeos: THREE.BufferGeometry[] = [];
  const tunnelMouthGeos: THREE.BufferGeometry[] = [];
  const midGeos: THREE.BufferGeometry[] = [];
  const stripeBuckets: Record<GisMetroSegmentRecord['lineId'], THREE.BufferGeometry[]> = {
    purple: [],
    green: [],
    yellow: [],
    pink: [],
    blue: [],
  };

  const colliders: BuildingCollider[] = [];
  let viaductCount = 0;

  // 1. Metro Viaducts (Elevated Operational + Blue Line Trial Corridor vs Under-Construction)
  const strips = VIADUCT_BY_SECTOR.get(key) || [];
  for (let i = 0; i < strips.length; i++) {
    const s = strips[i];
    const mx = (s.x1 + s.x2) * 0.5;
    const mz = (s.z1 + s.z2) * 0.5;
    const dx = s.x2 - s.x1;
    const dz = s.z2 - s.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const yaw = Math.atan2(dx, dz);
    const nx = Math.cos(yaw);
    const nz = -Math.sin(yaw);
    const my = Math.max(getGeo1mTerrainY(s.x1, s.z1), getGeo1mTerrainY(s.x2, s.z2));
    const lx = mx - cx;
    const lz = mz - cz;

    // Underground corridors stay subterranean (no elevated concrete viaduct across CBD)
    if (!s.elevated) {
      if (s.status === 'under_construction' && s.index % 3 === 0) {
        // Surface ventilation shaft / TBM construction hoarding for Pink North UG works
        pushBox(hoardingGeos, lx - nx * 4.5, my + 1.2, lz - nz * 4.5, 0.25, 2.4, len * 0.65, yaw);
        pushBox(hoardingGeos, lx + nx * 4.5, my + 1.2, lz + nz * 4.5, 0.25, 2.4, len * 0.65, yaw);
        pushBox(orangeGeos, lx, my + 0.55, lz, 4.2, 0.9, 0.65, yaw);
      }
      continue;
    }

    const deckY = my + s.deckHeightM;

    if (s.status === 'operational' || s.status === 'trials') {
      // Twin U-girder concrete box viaduct + outer parapet + acoustic barrier + center walkway + 1,435mm rails + 750V third rail
      pushBox(concreteGeos, lx, deckY, lz, 8.4, 1.38, len + 0.9, yaw);
      pushBox(concreteGeos, lx - nx * 4.05, deckY + 0.96, lz - nz * 4.05, 0.46, 0.96, len + 0.7, yaw);
      pushBox(concreteGeos, lx + nx * 4.05, deckY + 0.96, lz + nz * 4.05, 0.46, 0.96, len + 0.7, yaw);

      // Center maintenance catwalk & drainage gutter
      pushBox(sleeperGeos, lx, deckY + 0.78, lz, 0.76, 0.12, len + 0.5, yaw);

      // Line branding strip on viaduct fascia
      pushBox(stripeBuckets[s.lineId], lx - nx * 4.32, deckY + 0.36, lz - nz * 4.32, 0.14, 0.48, len + 0.6, yaw);
      pushBox(stripeBuckets[s.lineId], lx + nx * 4.32, deckY + 0.36, lz + nz * 4.32, 0.14, 0.48, len + 0.6, yaw);

      // Acoustic noise barriers along busy curves/corridors
      if (s.index % 4 < 2) {
        pushBox(glassGeos, lx - nx * 4.1, deckY + 1.85, lz - nz * 4.1, 0.12, 0.95, len + 0.4, yaw);
        pushBox(glassGeos, lx + nx * 4.1, deckY + 1.85, lz + nz * 4.1, 0.12, 0.95, len + 0.4, yaw);
      }

      // Twin 1,435 mm standard gauge tracks centered at +/-1.65 m (rails at +/-0.72 m around each centerline)
      pushBox(railGeos, lx - nx * 2.37, deckY + 0.80, lz - nz * 2.37, 0.13, 0.14, len + 0.5, yaw);
      pushBox(railGeos, lx - nx * 0.93, deckY + 0.80, lz - nz * 0.93, 0.13, 0.14, len + 0.5, yaw);
      pushBox(railGeos, lx + nx * 0.93, deckY + 0.80, lz + nz * 0.93, 0.13, 0.14, len + 0.5, yaw);
      pushBox(railGeos, lx + nx * 2.37, deckY + 0.80, lz + nz * 2.37, 0.13, 0.14, len + 0.5, yaw);

      // 750V DC third-rail power beams on outer side of both tracks
      pushBox(thirdRailGeos, lx - nx * 2.74, deckY + 0.84, lz - nz * 2.74, 0.14, 0.18, len + 0.4, yaw);
      pushBox(thirdRailGeos, lx + nx * 2.74, deckY + 0.84, lz + nz * 2.74, 0.14, 0.18, len + 0.4, yaw);

      // Cross sleepers & viaduct expansion joints every ~7m
      for (let t = -0.35; t <= 0.35; t += 0.35) {
        const sxOff = (dx * t);
        const szOff = (dz * t);
        pushBox(sleeperGeos, lx + sxOff - nx * 1.65, deckY + 0.72, lz + szOff - nz * 1.65, 2.25, 0.12, 0.35, yaw);
        pushBox(sleeperGeos, lx + sxOff + nx * 1.65, deckY + 0.72, lz + szOff + nz * 1.65, 2.25, 0.12, 0.35, yaw);
      }

      // Pier column + flared pier cap + pile pedestal + trackside signal mast
      if (s.index % 2 === 0) {
        pushCyl(concreteGeos, lx, my + (s.deckHeightM - 1.0) * 0.5, lz, 1.95, s.deckHeightM - 1.0);
        pushBox(concreteGeos, lx, my + 0.45, lz, 3.1, 0.9, 3.1, yaw);
        pushBox(concreteGeos, lx, deckY - 1.12, lz, 7.6, 1.05, 2.25, yaw);
        pushBox(sleeperGeos, lx, deckY + 0.68, lz, 8.5, 0.12, 0.2, yaw); // expansion joint plate

        colliders.push({
          minX: mx - 1.25,
          maxX: mx + 1.25,
          minZ: mz - 1.25,
          maxZ: mz + 1.25,
          minY: my - 1,
          height: deckY - 1.2,
          cx: mx,
          cz: mz,
          halfW: 1.25,
          halfD: 1.25,
          rotationY: yaw,
        });
      }
      if (s.index % 6 === 0) {
        // Wayside CBTC ATP signal mast
        pushBox(railGeos, lx - nx * 3.7, deckY + 2.1, lz - nz * 3.7, 0.16, 2.4, 0.16, yaw);
        pushBox(signalGreenGeos, lx - nx * 3.7, deckY + 3.05, lz - nz * 3.7, 0.28, 0.48, 0.24, yaw);
      }
      if (s.index % 2 === 0) {
        pushBox(midGeos, lx, deckY, lz, 8.4, 1.65, len * 2 + 0.9, yaw);
      }
    } else {
      // Bare under-construction viaduct
      if (s.index % 2 === 0) {
        pushCyl(concreteGeos, lx, my + (s.deckHeightM - 1.4) * 0.5, lz, 1.75, s.deckHeightM - 1.4);
        pushBox(concreteGeos, lx, deckY - 1.3, lz, 6.4, 0.95, 2.0, yaw);
        colliders.push({
          minX: mx - 1.4,
          maxX: mx + 1.4,
          minZ: mz - 1.4,
          maxZ: mz + 1.4,
          minY: my - 1,
          height: deckY - 1.2,
          cx: mx,
          cz: mz,
          halfW: 1.4,
          halfD: 1.4,
          rotationY: yaw,
        });
      }
      if (s.index % 5 < 2) {
        pushBox(concreteGeos, lx, deckY, lz, 7.6, 1.25, len + 0.4, yaw);
        pushBox(stripeBuckets[s.lineId], lx - nx * 3.85, deckY + 0.25, lz - nz * 3.85, 0.14, 0.38, len + 0.2, yaw);
      } else {
        pushBox(orangeGeos, lx, deckY - 0.6, lz, 2.4, 0.5, 2.4, yaw);
      }
      pushBox(hoardingGeos, lx - nx * 2.8, my + 1.15, lz - nz * 2.8, 0.18, 2.2, len * 0.88, yaw);
      pushBox(hoardingGeos, lx + nx * 2.8, my + 1.15, lz + nz * 2.8, 0.18, 2.2, len * 0.88, yaw);
      if (s.index % 3 === 0) {
        pushBox(orangeGeos, lx, my + 0.55, lz, 4.4, 0.95, 0.65, yaw);
      }
    }
    viaductCount++;
  }

  // 1b. Tunnel Portal Transitions (Elevated Ramp Down to Underground Portal)
  const portals = PORTALS_BY_SECTOR.get(key) || [];
  for (let i = 0; i < portals.length; i++) {
    const pt = portals[i];
    const gy = getGeo1mTerrainY(pt.worldX, pt.worldZ);
    const lx = pt.worldX - cx;
    const lz = pt.worldZ - cz;
    const nx = Math.cos(pt.yaw);
    const nz = -Math.sin(pt.yaw);
    const tx = Math.sin(pt.yaw);
    const tz = Math.cos(pt.yaw);

    // Concrete U-trough ramp descending from deck toward ground portal + portal box mouth
    pushBox(concreteGeos, lx - tx * 14, gy + pt.deckHeightM * 0.52, lz - tz * 14, 9.2, 1.4, 28, pt.yaw, -0.22);
    pushBox(concreteGeos, lx - nx * 4.5, gy + 2.6, lz - nz * 4.5, 0.7, 5.2, 14, pt.yaw);
    pushBox(concreteGeos, lx + nx * 4.5, gy + 2.6, lz + nz * 4.5, 0.7, 5.2, 14, pt.yaw);
    pushBox(concreteGeos, lx, gy + 5.1, lz, 9.7, 0.85, 14, pt.yaw);
    pushBox(tunnelMouthGeos, lx + tx * 2.5, gy + 2.4, lz + tz * 2.5, 8.2, 4.4, 9.5, pt.yaw);
    pushBox(stripeBuckets[pt.lineId], lx, gy + 5.1, lz - tz * 7.1, 9.8, 0.55, 0.25, pt.yaw);
    if (pt.status === 'under_construction' || pt.lineId === 'pink') {
      pushBox(orangeGeos, lx + tx * 7.5, gy + 1.1, lz + tz * 7.5, 8.5, 2.0, 0.5, pt.yaw);
    }
  }

  // 2. Metro Stations (142 m 6-Coach Elevated Stations vs Underground Street Entrance Pavilions)
  const stationEntries = STATIONS_BY_SECTOR.get(key) || [];
  for (let i = 0; i < stationEntries.length; i++) {
    const { seg, st, yaw } = stationEntries[i];
    const gy = getGeo1mTerrainY(st.worldX, st.worldZ);
    const lx = st.worldX - cx;
    const lz = st.worldZ - cz;
    const nx = Math.cos(yaw);
    const nz = -Math.sin(yaw);

    if (st.underground) {
      const offSide = st.id.includes('vidhana') ? 0 : 12;
      const ex = lx + nx * offSide;
      const ez = lz + nz * offSide;
      pushBox(concreteGeos, ex, gy + 0.28, ez, 13.5, 0.56, 9.5, yaw);
      pushBox(glassGeos, ex, gy + 2.4, ez, 12.2, 3.9, 8.4, yaw);
      pushBox(canopyGeos, ex, gy + 4.65, ez, 14.8, 0.52, 11.2, yaw);
      pushBox(stripeBuckets[seg.lineId], ex, gy + 4.3, ez, 15.0, 0.48, 11.3, yaw);
      // BMRCL Metro Totem Pylon
      pushBox(concreteGeos, ex + nx * 7.8, gy + 3.4, ez + nz * 7.8, 1.2, 6.8, 1.2, yaw);
      pushBox(stripeBuckets[seg.lineId], ex + nx * 7.8, gy + 6.1, ez + nz * 7.8, 1.5, 1.35, 1.5, yaw);

      if (seg.status === 'under_construction') {
        pushBox(hoardingGeos, ex, gy + 1.15, ez + 5.2, 13.5, 2.2, 0.25, yaw);
        pushBox(orangeGeos, ex, gy + 0.65, ez - 5.2, 12.0, 1.1, 0.45, yaw);
      }

      colliders.push({
        minX: st.worldX + nx * offSide - 6.5,
        maxX: st.worldX + nx * offSide + 6.5,
        minZ: st.worldZ + nz * offSide - 5.0,
        maxZ: st.worldZ + nz * offSide + 5.0,
        minY: gy - 1,
        height: gy + 4.8,
        cx: st.worldX + nx * offSide,
        cz: st.worldZ + nz * offSide,
        halfW: 6.5,
        halfD: 5.0,
        rotationY: yaw,
      });
    } else {
      // Full-length 142 m Elevated Station fitting 130.3 m 6-coach trains cleanly
      const deckY = gy + seg.deckHeightM;
      const stLen = seg.status === 'operational' || seg.status === 'trials' ? 142 : 76;
      const stW = 18.4;

      // Concourse girder slab + Glazed concourse/platform mezzanine + Winged canopy roof + Line color fascia
      pushBox(concreteGeos, lx, deckY - 3.1, lz, stW, 1.25, stLen * 0.72, yaw);
      pushBox(concreteGeos, lx, deckY + 0.1, lz, stW + 0.4, 0.55, stLen, yaw);
      pushBox(glassGeos, lx, deckY + 2.3, lz, stW + 0.6, 4.4, stLen - 4, yaw);
      pushBox(canopyGeos, lx, deckY + 5.4, lz, stW + 3.2, 0.9, stLen + 5, yaw);
      pushBox(stripeBuckets[seg.lineId], lx - nx * (stW * 0.5 + 0.45), deckY + 4.8, lz - nz * (stW * 0.5 + 0.45), 0.26, 0.85, stLen + 4.4, yaw);
      pushBox(stripeBuckets[seg.lineId], lx + nx * (stW * 0.5 + 0.45), deckY + 4.8, lz + nz * (stW * 0.5 + 0.45), 0.26, 0.85, stLen + 4.4, yaw);

      // Interchange double-deck canopy accent if multi-line hub (e.g. Jayadeva, RV Rd, KR Puram, CSB)
      if (st.interchange && st.interchange.length > 1) {
        const secondaryLine = st.interchange.find((l) => l !== seg.lineId) as GisMetroSegmentRecord['lineId'] | undefined;
        if (secondaryLine && stripeBuckets[secondaryLine]) {
          pushBox(stripeBuckets[secondaryLine], lx, deckY + 6.05, lz, stW + 1.8, 0.6, stLen * 0.45, yaw);
        }
      }

      // Street-level Entry/Exit Escalator & Stairwell Towers flanking roadway
      for (const side of [-1, 1]) {
        const sxOff = nx * side * (stW * 0.68);
        const szOff = nz * side * (stW * 0.68);
        pushBox(concreteGeos, lx + sxOff, gy + seg.deckHeightM * 0.44, lz + szOff, 4.6, seg.deckHeightM * 0.88, 10.5, yaw);
        pushBox(glassGeos, lx + sxOff, gy + seg.deckHeightM * 0.55, lz + szOff, 4.8, 3.2, 9.2, yaw);
        pushBox(stripeBuckets[seg.lineId], lx + sxOff, gy + 4.1, lz + szOff, 4.9, 0.52, 10.8, yaw);
        const cxW = st.worldX + sxOff;
        const czW = st.worldZ + szOff;
        colliders.push({
          minX: cxW - 4.6,
          maxX: cxW + 4.6,
          minZ: czW - 4.6,
          maxZ: czW + 4.6,
          minY: gy - 1,
          height: deckY,
          cx: cxW,
          cz: czW,
          halfW: 2.3,
          halfD: 5.2,
          rotationY: yaw,
        });
      }

      if (seg.status === 'trials') {
        // Blue Line trial-corridor street-level barriers & info band
        pushBox(hoardingGeos, lx - nx * 4.5, gy + 1.0, lz - nz * 4.5, 0.25, 1.8, 22, yaw);
      } else if (seg.status === 'under_construction') {
        pushBox(orangeGeos, lx, gy + 0.7, lz, stW * 0.8, 1.2, stLen * 0.5, yaw);
      }
    }
  }

  // 3. BMRCL Metro Depots (8 Yards: Sheds, Fan Tracks, Stabled Inspection Coaches)
  const depots = DEPOTS_BY_SECTOR.get(key) || [];
  for (let i = 0; i < depots.length; i++) {
    const d = depots[i];
    const gy = getGeo1mTerrainY(d.worldX, d.worldZ);
    const lx = d.worldX - cx;
    const lz = d.worldZ - cz;

    // Paved yard apron + 4-bay inspection shed + stabled 6-coach yard trains
    pushBox(sleeperGeos, lx, gy + 0.14, lz, 92, 0.28, 145, 0);
    pushBox(concreteGeos, lx - 14, gy + 5.2, lz - 18, 42, 10.4, 72, 0);
    pushBox(canopyGeos, lx - 14, gy + 10.6, lz - 18, 44, 0.8, 74, 0);
    pushBox(stripeBuckets[d.line], lx - 14, gy + 9.4, lz + 19.2, 44, 1.1, 0.4, 0);

    // 5 Parallel Yard Stabling Tracks + Stabled Coaches
    for (let t = 0; t < 5; t++) {
      const tx = lx - 28 + t * 14;
      pushBox(railGeos, tx - 0.72, gy + 0.34, lz + 6, 0.14, 0.14, 128, 0);
      pushBox(railGeos, tx + 0.72, gy + 0.34, lz + 6, 0.14, 0.14, 128, 0);
      if (t >= 2) {
        // Stabled silver/line-striped 6-coach trainset in yard
        pushBox(canopyGeos, tx, gy + 2.35, lz + 14, 2.88, 3.6, 118, 0);
        pushBox(stripeBuckets[d.line], tx, gy + 1.65, lz + 14, 2.94, 0.36, 118, 0);
      }
    }

    colliders.push({
      minX: d.worldX - 35,
      maxX: d.worldX + 7,
      minZ: d.worldZ - 54,
      maxZ: d.worldZ + 18,
      minY: gy - 1,
      height: gy + 11,
      cx: d.worldX - 14,
      cz: d.worldZ - 18,
      halfW: 21,
      halfD: 36,
      rotationY: 0,
    });
  }

  // 4. BMTC TTMC Terminals & Bus Shelters
  const hubs = BUS_HUBS_BY_SECTOR.get(key) || [];
  for (let i = 0; i < hubs.length; i++) {
    const h = hubs[i];
    const gy = getGeo1mTerrainY(h.worldX, h.worldZ);
    const lx = h.worldX - cx;
    const lz = h.worldZ - cz;

    if (h.kind === 'ttmc_terminal') {
      pushBox(concreteGeos, lx, gy + 5.5, lz - 10, 44, 11, 22, 0);
      pushBox(glassGeos, lx, gy + 6.0, lz + 1.2, 38, 7.5, 0.8, 0);
      pushBox(bmtcRedGeos, lx, gy + 11.3, lz - 10, 45.5, 1.1, 23.5, 0);
      pushBox(canopyGeos, lx, gy + 4.8, lz + 14, 52, 0.55, 18, 0);
      for (const px of [-20, -7, 7, 20]) {
        pushCyl(concreteGeos, lx + px, gy + 2.4, lz + 14, 0.75, 4.8);
      }
      colliders.push({
        minX: h.worldX - 22,
        maxX: h.worldX + 22,
        minZ: h.worldZ - 21,
        maxZ: h.worldZ + 1,
        minY: gy - 1,
        height: gy + 12,
        cx: h.worldX,
        cz: h.worldZ - 10,
        halfW: 22,
        halfD: 11,
        rotationY: 0,
      });
    } else {
      pushBox(concreteGeos, lx, gy + 0.16, lz, 12, 0.32, 3.6, 0);
      pushBox(canopyGeos, lx, gy + 3.1, lz, 12.6, 0.25, 3.8, 0);
      pushBox(bmtcRedGeos, lx, gy + 2.95, lz + 1.8, 12.6, 0.42, 0.18, 0);
      pushBox(glassGeos, lx, gy + 1.5, lz - 1.6, 11.4, 2.6, 0.16, 0);
    }
  }

  mergeGroup(concreteGeos, mats.concreteViaduct, nearGroup, true);
  mergeGroup(railGeos, mats.steelRail, nearGroup, false);
  mergeGroup(thirdRailGeos, mats.thirdRailMat, nearGroup, false);
  mergeGroup(sleeperGeos, mats.sleeperDarkMat, nearGroup, false);
  mergeGroup(glassGeos, mats.stationGlass, nearGroup, false);
  mergeGroup(canopyGeos, mats.canopyRoof, nearGroup, true);
  mergeGroup(orangeGeos, mats.constructionOrange, nearGroup, false);
  mergeGroup(hoardingGeos, mats.hoardingBlue, nearGroup, false);
  mergeGroup(bmtcRedGeos, mats.bmtcRed, nearGroup, false);
  mergeGroup(signalGreenGeos, mats.signalGreenMat, nearGroup, false);
  mergeGroup(tunnelMouthGeos, mats.tunnelMouthMat, nearGroup, false);
  mergeGroup(midGeos, mats.concreteViaduct, midGroup, false);
  (['purple', 'green', 'yellow', 'pink', 'blue'] as const).forEach((id) => {
    mergeGroup(stripeBuckets[id], mats.lineStripes[id], nearGroup, false);
  });

  return {
    stationCount: stationEntries.length,
    viaductCount,
    colliders,
  };
}
