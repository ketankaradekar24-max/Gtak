import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getGeo1mTerrainY } from './geoDatasets';
import { BuildingCollider } from './types';
import { VidhanaMaterialSet, createVidhanaMaterialSet } from './vidhanaTextures';

export interface VidhanaTrigger {
  id: string;
  label: string;
  kind: 'elevator' | 'seat' | 'inspect';
  x: number; // world X
  y: number; // world Y
  z: number; // world Z
  radius: number;
  floorIndex?: number;
  message?: string;
}

export interface VidhanaSoudhaHandles {
  root: THREE.Group;
  exteriorGroup: THREE.Group;
  interiorGroup: THREE.Group;
  surroundingsGroup: THREE.Group;
  colliders: BuildingCollider[];
  triggers: VidhanaTrigger[];
  baseY: number;
  originWorldX: number;
  originWorldZ: number;
  getSurfaceY: (wx: number, wz: number, currentY: number) => number | null;
  getFloorLabel: (wy: number) => string;
  teleportToFloor: (elevatorIdx: number, floorIdx: number) => { x: number; y: number; z: number };
  updateLighting: (
    isNight: boolean,
    isGolden: boolean,
    elapsed: number,
    playerWorldX: number,
    playerWorldZ: number,
    nightWeight?: number,
    goldenWeight?: number
  ) => void;
  dispose: () => void;
}

export const VIDHANA_FLOOR_LEVELS = [
  { id: 'B', label: 'Basement (Archives & Utility)', relY: -2.0 },
  { id: 'G', label: 'Ground Floor (Foyer & State Banquet Hall)', relY: 3.0 },
  { id: '1F', label: '1st Floor (Assembly & Council Chambers)', relY: 8.4 },
  { id: '2F', label: '2nd Floor (Galleries & Committee Rooms)', relY: 13.8 },
  { id: '3F', label: '3rd Floor (Secretariat Departments)', relY: 19.2 },
  { id: 'R', label: 'Rooftop Promenade & Central Dome Terrace', relY: 24.6 },
] as const;

const _unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const _unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 12).toNonIndexed();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _sc = new THREE.Vector3();

function pushGeoBox(
  bucket: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw = 0
): void {
  const g = _unitBox.clone();
  _e.set(0, yaw, 0);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _sc.set(w, h, d);
  _m4.compose(_p, _q, _sc);
  g.applyMatrix4(_m4);
  bucket.push(g);
}

function pushGeoCyl(
  bucket: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  rTop: number,
  rBot: number,
  h: number,
  segs = 10
): void {
  const useUnit = Math.abs(rTop - rBot) < 0.01 && segs === 12;
  const g = useUnit
    ? _unitCyl.clone()
    : new THREE.CylinderGeometry(rTop, rBot, 1, segs).toNonIndexed();
  _e.set(0, 0, 0);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _sc.set(useUnit ? rBot * 2 : 1, h, useUnit ? rBot * 2 : 1);
  _m4.compose(_p, _q, _sc);
  g.applyMatrix4(_m4);
  bucket.push(g);
}

function pushGeoDome(
  bucket: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  radius: number,
  hScale = 1.0,
  segs = 18
): void {
  const g = new THREE.SphereGeometry(
    radius,
    segs,
    10,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5
  ).toNonIndexed();
  g.scale(1, hScale, 1);
  g.translate(x, y, z);
  bucket.push(g);
}

function mergeBucket(
  bucket: THREE.BufferGeometry[],
  mat: THREE.Material,
  parent: THREE.Group,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh | null {
  if (bucket.length === 0) return null;
  const merged = mergeGeometries(bucket, false);
  bucket.forEach((g) => g.dispose());
  if (!merged) return null;
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

export function buildVidhanaSoudhaLandmark(
  originWorldX: number,
  originWorldZ: number,
  localX: number,
  localZ: number
): VidhanaSoudhaHandles {
  const baseY = getGeo1mTerrainY(originWorldX, originWorldZ);
  const mats: VidhanaMaterialSet = createVidhanaMaterialSet();

  const root = new THREE.Group();
  root.name = 'vidhana_soudha_complete';
  root.position.set(localX, baseY, localZ);

  const exteriorGroup = new THREE.Group();
  exteriorGroup.name = 'vidhana_exterior';
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'vidhana_interior';
  const surroundingsGroup = new THREE.Group();
  surroundingsGroup.name = 'vidhana_surroundings';
  root.add(exteriorGroup, interiorGroup, surroundingsGroup);

  const colliders: BuildingCollider[] = [];
  const triggers: VidhanaTrigger[] = [];

  const addWallCollider = (
    rx: number,
    rz: number,
    w: number,
    d: number,
    relMinY: number,
    relMaxY: number
  ) => {
    const wx = originWorldX + rx;
    const wz = originWorldZ + rz;
    colliders.push({
      minX: wx - w * 0.5,
      maxX: wx + w * 0.5,
      minZ: wz - d * 0.5,
      maxZ: wz + d * 0.5,
      minY: baseY + relMinY,
      height: baseY + relMaxY,
      cx: wx,
      cz: wz,
      halfW: w * 0.5,
      halfD: d * 0.5,
      rotationY: 0,
    });
  };

  // CRITICAL invariant for verifyWorldSystems.ts: colliders[0] must have height > groundY + 5!
  // Put central dome drum shaft collider first (cannot be walked into directly; sits above roof y=24.6..58m)
  addWallCollider(0, 4, 24, 24, 25.0, 58.0);

  // Geometry Buckets
  const extGranite: THREE.BufferGeometry[] = [];
  const extTrim: THREE.BufferGeometry[] = [];
  const extPink: THREE.BufferGeometry[] = [];
  const extBlack: THREE.BufferGeometry[] = [];
  const extGlass: THREE.BufferGeometry[] = [];
  const extGold: THREE.BufferGeometry[] = [];
  const extGlow: THREE.BufferGeometry[] = [];

  const intMarble: THREE.BufferGeometry[] = [];
  const intGranite: THREE.BufferGeometry[] = [];
  const intTeak: THREE.BufferGeometry[] = [];
  const intGreen: THREE.BufferGeometry[] = [];
  const intRed: THREE.BufferGeometry[] = [];
  const intCeiling: THREE.BufferGeometry[] = [];
  const intGold: THREE.BufferGeometry[] = [];
  const intGlow: THREE.BufferGeometry[] = [];
  const intGlass: THREE.BufferGeometry[] = [];

  const surTurf: THREE.BufferGeometry[] = [];
  const surFlower: THREE.BufferGeometry[] = [];
  const surHedge: THREE.BufferGeometry[] = [];
  const surFence: THREE.BufferGeometry[] = [];
  const surPaving: THREE.BufferGeometry[] = [];
  const surWater: THREE.BufferGeometry[] = [];

  // =========================================================================
  // 1. MONUMENTAL NEO-DRAVIDIAN EXTERIOR (~213m x 105m, Ground+3+Domes ~60m)
  // =========================================================================
  // Main Granite Plinth Platform (z = -46 .. +42, x = -106.5 .. +106.5) with cut-out openings for Courtyards & Basement Ramp
  // North plinth bar, South plinth bar, Center spine, East/West outer wings
  pushGeoBox(extGranite, 0, 1.5, -34, 213, 3.0, 24);
  pushGeoBox(extGranite, 0, 1.5, 29, 213, 3.0, 26);
  pushGeoBox(extGranite, 0, 1.5, -2, 68, 3.0, 40);
  pushGeoBox(extGranite, -90, 1.5, -2, 33, 3.0, 40);
  pushGeoBox(extGranite, 90, 1.5, -2, 33, 3.0, 40);
  // Courtyard floors inside plinth (at y = 3.0m ground level)
  pushGeoBox(surTurf, -55.5, 2.95, -2, 34, 0.3, 34);
  pushGeoBox(surTurf, 55.5, 2.95, -2, 34, 0.3, 34);

  // 45 Ceremonial Front Granite Steps (z = 42 .. 60, y = 0 .. 3.0m, 44m wide)
  const stepCount = 45;
  for (let s = 0; s < stepCount; s++) {
    const f = s / stepCount;
    const stepY = 0.04 + f * 2.96;
    const stepZ = 60.0 - f * 18.0;
    const stepW = 46 - f * 3.5;
    pushGeoBox(extTrim, 0, stepY * 0.5, stepZ, stepW, stepY, 0.48);
  }
  // Stepped marble/granite side cheek-walls framing the 45 steps
  pushGeoBox(extTrim, -22.8, 1.6, 51, 1.4, 3.2, 18.5);
  pushGeoBox(extTrim, 22.8, 1.6, 51, 1.4, 3.2, 18.5);
  addWallCollider(-22.8, 51, 1.4, 18.5, 0, 3.5);
  addWallCollider(22.8, 51, 1.4, 18.5, 0, 3.5);

  // Grand Front Portico Deck (z = 26 .. 42.5, x = -24 .. 24) + 12 Monumental Fluted Columns
  pushGeoBox(extGranite, 0, 1.5, 34.5, 48, 3.0, 16.5);
  pushGeoBox(extTrim, 0, 21.8, 33.8, 50, 2.8, 18.5); // Portico upper entablature slab
  pushGeoBox(extPink, 0, 23.6, 42.2, 46, 1.1, 1.0); // Portico frieze trim
  // Triangular stepped Dravidian Pediment & Crest above Portico
  pushGeoBox(extGranite, 0, 25.0, 38.0, 28, 2.6, 8.0);
  pushGeoBox(extGold, 0, 26.8, 41.2, 4.2, 2.2, 1.2); // State Emblem Relief above inscription

  // Portico Inscription Board Mesh
  const insMesh = new THREE.Mesh(new THREE.BoxGeometry(28, 2.1, 0.25), mats.inscriptionBoard);
  insMesh.position.set(0, 21.8, 43.15);
  exteriorGroup.add(insMesh);

  // 12 Portico Columns (6 front row at z=41.2 + 6 inner row at z=34.0)
  const porticoColX = [-20, -12, -4.8, 4.8, 12, 20];
  for (const px of porticoColX) {
    for (const pz of [41.0, 34.0]) {
      pushGeoBox(extBlack, px, 3.35, pz, 1.9, 0.7, 1.9);
      pushGeoCyl(extGranite, px, 12.1, pz, 0.72, 0.86, 16.8, 12);
      pushGeoBox(extPink, px, 20.6, pz, 2.0, 0.75, 2.0);
      addWallCollider(px, pz, 1.7, 1.7, 3.0, 21.5);
    }
  }

  // Facade Colonnade Bays Generator (recessed arched windows + colonnade piers + pink chajja eaves across Ground + 3 floors)
  const floorBaseYs = [3.0, 8.4, 13.8, 19.2];
  const floorH = 5.4;

  const buildArchedFacadeBay = (
    bx: number,
    bz: number,
    width: number,
    isHorizontalX: boolean,
    outwardSign: number
  ) => {
    for (let f = 0; f < floorBaseYs.length; f++) {
      const fy = floorBaseYs[f];
      // Pier pilasters flanking each bay
      if (isHorizontalX) {
        pushGeoBox(extGranite, bx - width * 0.45, fy + floorH * 0.5, bz, 0.85, floorH, 1.3);
        pushGeoBox(extGranite, bx + width * 0.45, fy + floorH * 0.5, bz, 0.85, floorH, 1.3);
        // Spandrel arch lintel + chajja overhang + balustrade sill
        pushGeoBox(extPink, bx, fy + floorH - 0.65, bz + outwardSign * 0.15, width, 1.3, 1.35);
        pushGeoBox(extTrim, bx, fy + floorH - 0.1, bz + outwardSign * 0.65, width + 0.2, 0.35, 1.2);
        pushGeoBox(extTrim, bx, fy + 0.48, bz + outwardSign * 0.2, width * 0.9, 0.95, 0.7);
        // Deeply recessed window glass
        pushGeoBox(extGlass, bx, fy + 2.5, bz - outwardSign * 0.45, width * 0.68, 3.1, 0.28);
        // Warm glow strip inside upper window reveal for night beauty
        if (f > 0) {
          pushGeoBox(extGlow, bx, fy + 3.6, bz - outwardSign * 0.55, width * 0.55, 0.45, 0.18);
        }
      } else {
        pushGeoBox(extGranite, bx, fy + floorH * 0.5, bz - width * 0.45, 1.3, floorH, 0.85);
        pushGeoBox(extGranite, bx, fy + floorH * 0.5, bz + width * 0.45, 1.3, floorH, 0.85);
        pushGeoBox(extPink, bx + outwardSign * 0.15, fy + floorH - 0.65, bz, 1.35, 1.3, width);
        pushGeoBox(extTrim, bx + outwardSign * 0.65, fy + floorH - 0.1, bz, 1.2, 0.35, width + 0.2);
        pushGeoBox(extTrim, bx + outwardSign * 0.2, fy + 0.48, bz, 0.7, 0.95, width * 0.9);
        pushGeoBox(extGlass, bx - outwardSign * 0.45, fy + 2.5, bz, 0.28, 3.1, width * 0.68);
      }
    }
  };

  // Front (+Z = 40.5) & Rear (-Z = -44.5) Wing Arched Facade Bays (East & West wings)
  for (const sign of [-1, 1] as const) {
    for (let b = 0; b < 9; b++) {
      const bx = sign * (27 + b * 6.4);
      buildArchedFacadeBay(bx, 40.5, 6.2, true, 1);
      buildArchedFacadeBay(bx, -44.5, 6.2, true, -1);
    }
  }
  // Rear Central Pavilion Facade Bays (z = -44.5, x = -18..18)
  for (let bx = -16; bx <= 16; bx += 6.4) {
    buildArchedFacadeBay(bx, -44.5, 6.2, true, -1);
  }
  // East (+X = 104.5) & West (-X = -104.5) Side Elevation Bays
  for (let bz = -24; bz <= 24; bz += 6.4) {
    buildArchedFacadeBay(104.5, bz, 6.2, false, 1);
    buildArchedFacadeBay(-104.5, bz, 6.2, false, -1);
  }

  // Continuous roofline balustrade pinnacles along East & West wings (front & rear)
  for (const sign of [-1, 1] as const) {
    for (let px = 26; px <= 80; px += 3.2) {
      pushGeoBox(extTrim, sign * px, 25.1, 41.0, 0.7, 1.1, 0.7);
      pushGeoBox(extTrim, sign * px, 25.1, -45.0, 0.7, 1.1, 0.7);
    }
  }

  // 4 Monumental Corner Dravidian Chhatri Towers (x = +-93, z = -34 & +31)
  for (const cx of [-93, 93]) {
    const outX = cx > 0 ? 1 : -1;
    for (const cz of [-34, 31]) {
      const outZ = cz > 0 ? 1 : -1;
      pushGeoBox(extGranite, cx, 13.8, cz, 22, 21.6, 22);
      // Horizontal floor cornice bands wrapping corner pavilions
      for (const fy of [8.4, 13.8, 19.2]) {
        pushGeoBox(extPink, cx, fy, cz, 22.8, 0.65, 22.8);
      }
      // Tall recessed Neo-Dravidian window bays + stone pilasters on outward Z & X faces
      for (const f of [0, 1, 2, 3]) {
        const fy = 3.0 + f * 5.4;
        // Outer Z face (+Z front / -Z rear)
        pushGeoBox(extGlass, cx, fy + 2.5, cz + outZ * 11.02, 6.2, 3.2, 0.25);
        pushGeoBox(extTrim, cx - 4.2, fy + 2.7, cz + outZ * 11.18, 1.1, 4.6, 0.5);
        pushGeoBox(extTrim, cx + 4.2, fy + 2.7, cz + outZ * 11.18, 1.1, 4.6, 0.5);
        pushGeoBox(extPink, cx, fy + 4.7, cz + outZ * 11.28, 10.2, 0.75, 0.75);
        // Outer X face (+X east / -X west)
        pushGeoBox(extGlass, cx + outX * 11.02, fy + 2.5, cz, 0.25, 3.2, 6.2);
        pushGeoBox(extTrim, cx + outX * 11.18, fy + 2.7, cz - 4.2, 0.5, 4.6, 1.1);
        pushGeoBox(extTrim, cx + outX * 11.18, fy + 2.7, cz + 4.2, 0.5, 4.6, 1.1);
        pushGeoBox(extPink, cx + outX * 11.28, fy + 4.7, cz, 0.75, 0.75, 10.2);
      }
      pushGeoBox(extPink, cx, 25.2, cz, 23.2, 1.4, 23.2);
      pushGeoBox(extTrim, cx, 27.6, cz, 16, 4.2, 16);
      pushGeoBox(extPink, cx, 29.8, cz, 17.0, 0.7, 17.0);
      pushGeoCyl(extGranite, cx, 31.2, cz, 5.6, 6.2, 3.6, 8);
      pushGeoDome(extTrim, cx, 33.0, cz, 5.8, 0.85, 14);
      pushGeoCyl(extGold, cx, 39.2, cz, 0.25, 0.55, 2.8, 8);
    }
  }

  // 2 Intermediate Flanking Domes framing the Central Dome (x = +-28, z = 6)
  for (const sx of [-28, 28]) {
    pushGeoBox(extGranite, sx, 26.8, 6, 13, 4.4, 13);
    pushGeoCyl(extGranite, sx, 30.8, 6, 4.8, 5.4, 3.6, 12);
    pushGeoDome(extTrim, sx, 32.6, 6, 5.0, 0.92, 14);
    pushGeoCyl(extGold, sx, 38.4, 6, 0.22, 0.5, 2.4, 8);
  }

  // Central Drum Colonnade + Ribbed Lotus Dome + Golden Ashoka 4-Lion Capital (~60m Peak!)
  pushGeoBox(extGranite, 0, 27.2, 4, 34, 5.2, 32);
  pushGeoCyl(extGranite, 0, 34.5, 4, 14.5, 15.6, 9.6, 24);
  // Ring of 16 drum pilasters around central dome
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    pushGeoCyl(extPink, Math.cos(a) * 14.8, 34.5, 4 + Math.sin(a) * 14.8, 0.55, 0.62, 9.2, 8);
  }
  pushGeoCyl(extPink, 0, 39.6, 4, 15.2, 15.2, 1.1, 24);
  pushGeoDome(extTrim, 0, 40.0, 4, 14.2, 0.95, 24); // Main Lotus Dome reaching ~53.5m
  pushGeoDome(extGold, 0, 52.8, 4, 3.2, 0.75, 16); // Inverted lotus cap
  pushGeoCyl(extGold, 0, 55.6, 4, 1.4, 1.8, 2.4, 14); // Ashoka Abacus pedestal
  // Four-Lion Ashoka Capital Silhouette (sculpted golden lions + crowning Chakra sphere)
  for (let l = 0; l < 4; l++) {
    const la = (l / 4) * Math.PI * 2;
    pushGeoBox(extGold, Math.cos(la) * 0.75, 57.6, 4 + Math.sin(la) * 0.75, 0.95, 2.2, 0.95, la);
  }
  pushGeoCyl(extGold, 0, 59.3, 4, 0.55, 0.8, 1.1, 12);

  // National Tricolour Flag Mast above Front Drum Balustrade
  pushGeoCyl(extTrim, 0, 32.5, 24.5, 0.14, 0.22, 14.5, 8);
  const flagMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.6, 8, 2), mats.tricolourFlag);
  flagMesh.position.set(2.85, 37.8, 24.5);
  exteriorGroup.add(flagMesh);

  // =========================================================================
  // 2. FULL CONNECTED MULTI-FLOOR EXPLORABLE INTERIORS (B, G, 1F, 2F, 3F, R)
  // =========================================================================
  // --- Floor Slabs & Ceilings (solid interior planes with Courtyard cutouts + Assembly double-height void + Stairwells) ---
  const addFloorDeckWithCourtyardHoles = (
    relY: number,
    includeAssemblyFloor: boolean,
    centerBucket: THREE.BufferGeometry[]
  ) => {
    // North spine strip (z: -42 .. -18), South corridor & Foyer strip (z: 14 .. 39), West wing outer (x: -102..-74), East wing outer (x: 74..102)
    pushGeoBox(intGranite, 0, relY - 0.25, -30, 204, 0.5, 24);
    pushGeoBox(intMarble, 0, relY - 0.25, 26.5, 204, 0.5, 25);
    pushGeoBox(intGranite, -88, relY - 0.25, -2, 28, 0.5, 36);
    pushGeoBox(intGranite, 88, relY - 0.25, -2, 28, 0.5, 36);
    // Inner spines flanking Central Hall vs Courtyards (x: -38..-24 & +24..+38) — leave Stairwells at x=+-33, z=-10..0 open above basement/lower floors!
    pushGeoBox(intGranite, -31, relY - 0.25, 4, 14, 0.5, 24);
    pushGeoBox(intGranite, 31, relY - 0.25, 4, 14, 0.5, 24);
    // Central Hall Core (x: -24..24, z: -18..14) — present on Ground (Banquet), 1F (Assembly floor), Roof, omitted on 2F/3F for double-height Assembly Atrium!
    if (includeAssemblyFloor) {
      pushGeoBox(centerBucket, 0, relY - 0.25, -2, 48, 0.5, 32);
    }
  };

  // Basement floor slab (y = -2.0m)
  pushGeoBox(intGranite, 0, -2.25, -4, 160, 0.5, 38);
  // Ground floor (y = 3.0m) -> Banquet Hall stone
  addFloorDeckWithCourtyardHoles(3.0, true, intMarble);
  // 1st Floor (y = 8.4m) -> Assembly Chamber floor & Council Chamber floor
  addFloorDeckWithCourtyardHoles(8.4, true, intGreen);
  // 2nd Floor (y = 13.8m) -> Visitor Galleries surrounding double-height Assembly Hall
  addFloorDeckWithCourtyardHoles(13.8, false, intCeiling);
  // 3rd Floor (y = 19.2m) -> Upper Secretariat wings + Assembly acoustic ceiling
  addFloorDeckWithCourtyardHoles(19.2, true, intCeiling);
  // Rooftop Promenade Deck (y = 24.6m)
  addFloorDeckWithCourtyardHoles(24.6, true, intGranite);

  // --- Exterior Enclosure Shell Walls (with wide open Ground Portico Entrance x: -5..+5, z: 26..40!) ---
  // North Rear Wall (z = -43)
  addWallCollider(0, -43, 206, 2.2, -2.0, 25.0);
  pushGeoBox(intGranite, 0, 13.8, -42.5, 204, 21.6, 1.2);
  // East & West Outer Walls
  addWallCollider(-103, -2, 2.2, 82, -2.0, 25.0);
  addWallCollider(103, -2, 2.2, 82, -2.0, 25.0);
  pushGeoBox(intGranite, -102.5, 13.8, -2, 1.2, 21.6, 80);
  pushGeoBox(intGranite, 102.5, 13.8, -2, 1.2, 21.6, 80);
  // South Front Wall (z = 38.8) — left & right of 10m-wide open Ground Main Portico Entrance!
  pushGeoBox(intGranite, -54, 13.8, 38.8, 96, 21.6, 1.2);
  pushGeoBox(intGranite, 54, 13.8, 38.8, 96, 21.6, 1.2);
  pushGeoBox(intGranite, 0, 16.5, 38.8, 12, 16.2, 1.2); // Wall above Ground Floor doorway (open y=3..8.4m!)
  addWallCollider(-54, 38.8, 96, 1.5, 3.0, 25.0);
  addWallCollider(54, 38.8, 96, 1.5, 3.0, 25.0);
  addWallCollider(0, 38.8, 12, 1.5, 8.2, 25.0); // Upper portal lintel only above ground doorway

  // Monumental Open Brass-Studded Entrance Doors folded back cleanly against jambs
  pushGeoBox(intTeak, -5.6, 5.6, 37.6, 0.45, 5.0, 3.2);
  pushGeoBox(intTeak, 5.6, 5.6, 37.6, 0.45, 5.0, 3.2);
  pushGeoBox(intGold, -5.3, 5.6, 37.6, 0.08, 4.6, 2.8);
  pushGeoBox(intGold, 5.3, 5.6, 37.6, 0.08, 4.6, 2.8);

  // Courtyard Inner Arched Arcade Balustrades (on x=+-39 & +-72, z=-18 & +14) — keeps walkways open-air to courtyards!
  for (const sign of [-1, 1] as const) {
    for (const fy of floorBaseYs) {
      // Balustrade guardrails around Open Quadrangles (x = +-38.5..-72.5, z = -18..14)
      pushGeoBox(extTrim, sign * 55.5, fy + 0.55, -18.2, 34, 1.1, 0.5);
      pushGeoBox(extTrim, sign * 55.5, fy + 0.55, 14.2, 34, 1.1, 0.5);
      pushGeoBox(extTrim, sign * 38.4, fy + 0.55, -2, 0.5, 1.1, 32.5);
      pushGeoBox(extTrim, sign * 72.6, fy + 0.55, -2, 0.5, 1.1, 32.5);
      addWallCollider(sign * 55.5, -18.2, 34, 0.6, fy, fy + 1.3);
      addWallCollider(sign * 55.5, 14.2, 34, 0.6, fy, fy + 1.3);
      addWallCollider(sign * 38.4, -2, 0.6, 32.5, fy, fy + 1.3);
      addWallCollider(sign * 72.6, -2, 0.6, 32.5, fy, fy + 1.3);
    }
    // Two Courtyard Lotus Fountains at Ground Level (y = 3.0m)
    pushGeoCyl(extTrim, sign * 55.5, 3.45, -2, 4.6, 4.8, 0.7, 18);
    pushGeoCyl(surWater, sign * 55.5, 3.65, -2, 4.1, 4.1, 0.35, 18);
    pushGeoCyl(extGold, sign * 55.5, 4.35, -2, 0.45, 0.85, 1.4, 12);
    // Courtyard gravel paths
    pushGeoBox(surPaving, sign * 55.5, 3.06, -2, 32, 0.14, 3.2);
    pushGeoBox(surPaving, sign * 55.5, 3.06, -2, 3.2, 0.14, 32);
  }

  // --- GROUND FLOOR (y = 3.0m): GRAND FOYER + STATE BANQUET HALL ---
  // Grand Foyer Colonade Pillars (x = +-14, z = 20 & 28)
  for (const fx of [-15, -8, 8, 15]) {
    for (const fz of [20, 28]) {
      pushGeoCyl(intGranite, fx, 5.7, fz, 0.58, 0.68, 5.4, 10);
      addWallCollider(fx, fz, 1.3, 1.3, 3.0, 8.4);
    }
  }
  // Foyer Scale Architectural Model Display Pedestal (x=0, z=21)
  pushGeoBox(intTeak, 0, 3.55, 21.5, 4.6, 1.1, 2.8);
  pushGeoBox(intGranite, 0, 4.35, 21.5, 3.4, 0.45, 1.7);
  pushGeoCyl(intGold, 0, 4.8, 21.5, 0.35, 0.35, 0.55, 10);
  addWallCollider(0, 21.5, 4.6, 2.8, 3.0, 5.0);
  triggers.push({
    id: 'vs_scale_model',
    label: 'Inspect Vidhana Soudha 1:50 Scale Model (Built 1951–1956, K. Hanumanthaiah)',
    kind: 'inspect',
    x: originWorldX,
    y: baseY + 3.0,
    z: originWorldZ + 24.0,
    radius: 3.4,
    message: 'Vidhana Soudha: 60.96m Neo-Dravidian granite monument designed under Chief Minister Kengal Hanumanthaiah.',
  });

  // Grand Foyer Chandeliers
  for (const cz of [21, 30]) {
    pushGeoCyl(intGold, 0, 7.6, cz, 1.4, 0.4, 1.1, 10);
    pushGeoCyl(intGlow, 0, 7.2, cz, 1.2, 1.2, 0.35, 10);
  }

  // State Banquet Hall (directly beneath Assembly Chamber: x = -22..22, z = -15..12, y = 3.0m)
  // Partition walls with 6m wide doorway from Foyer at z=14!
  pushGeoBox(intGranite, -14.5, 5.7, 14, 19, 5.4, 0.8);
  pushGeoBox(intGranite, 14.5, 5.7, 14, 19, 5.4, 0.8);
  addWallCollider(-14.5, 14, 19, 0.9, 3.0, 8.4);
  addWallCollider(14.5, 14, 19, 0.9, 3.0, 8.4);
  // Long Royal State Banquet Tables + Crimson Chairs + Chandeliers
  for (const tx of [-9.5, 9.5]) {
    pushGeoBox(intTeak, tx, 3.45, -1, 2.8, 0.9, 18.0);
    pushGeoBox(intMarble, tx, 3.92, -1, 2.6, 0.08, 17.6);
    addWallCollider(tx, -1, 2.8, 18.0, 3.0, 4.5);
    for (let cz = -9; cz <= 7; cz += 2.0) {
      pushGeoBox(intRed, tx - 2.0, 3.45, cz, 0.65, 0.9, 0.65);
      pushGeoBox(intRed, tx + 2.0, 3.45, cz, 0.65, 0.9, 0.65);
    }
    pushGeoCyl(intGold, tx, 7.5, -1, 1.3, 0.4, 1.0, 10);
    pushGeoCyl(intGlow, tx, 7.1, -1, 1.1, 1.1, 0.3, 10);
  }
  // Head Dignitary Banquet Table at North end (z = -12)
  pushGeoBox(intTeak, 0, 3.48, -12.5, 12.0, 0.95, 2.2);
  pushGeoBox(intRed, 0, 3.6, -14.2, 1.1, 1.2, 0.9);
  triggers.push({
    id: 'vs_banquet_seat',
    label: 'Take Seat at State Banquet Hall Head Table',
    kind: 'seat',
    x: originWorldX,
    y: baseY + 3.0,
    z: originWorldZ - 10.2,
    radius: 3.2,
    message: 'State Banquet Hall — Hosts official Karnataka state dinners & national delegations.',
  });

  // --- GRAND CENTRAL MARBLE STAIRCASE (Ground y=3.0m -> 1F y=8.4m at x: -5..5, z: -28..-16) ---
  for (let s = 0; s < 18; s++) {
    const f = s / 18;
    const sy = 3.0 + f * 5.4;
    const sz = -16.5 - f * 11.5;
    pushGeoBox(intMarble, 0, sy - 0.15, sz, 9.2, 0.32, 0.72);
  }
  pushGeoBox(intTeak, -4.8, 6.2, -22.2, 0.35, 1.2, 12.0);
  pushGeoBox(intTeak, 4.8, 6.2, -22.2, 0.35, 1.2, 12.0);

  // --- WING STAIRWELLS (East & West: x = +-33, z = -14..-4) connecting B (-2) -> G (3) -> 1F (8.4) -> 2F (13.8) -> 3F (19.2) -> R (24.6) ---
  const stairFlights: Array<{ y0: number; y1: number }> = [
    { y0: -2.0, y1: 3.0 },
    { y0: 3.0, y1: 8.4 },
    { y0: 8.4, y1: 13.8 },
    { y0: 13.8, y1: 19.2 },
    { y0: 19.2, y1: 24.6 },
  ];
  for (const sign of [-1, 1] as const) {
    const sx = sign * 33;
    for (const fl of stairFlights) {
      const steps = 16;
      for (let s = 0; s < steps; s++) {
        const f = s / steps;
        const sy = fl.y0 + f * (fl.y1 - fl.y0);
        const sz = -4.5 - f * 9.5;
        pushGeoBox(intGranite, sx, sy - 0.14, sz, 4.2, 0.28, 0.68);
      }
    }
  }

  // --- TWIN WORKING ELEVATORS (x = +-26, z = 14) serving B, G, 1F, 2F, 3F, R ---
  for (let ei = 0; ei < 2; ei++) {
    const ex = ei === 0 ? -26 : 26;
    const ez = 14;
    // Elevator framing pillars leaving front (+Z) entrance open
    pushGeoBox(intGold, ex - 2.0, 11.3, ez, 0.4, 26.6, 3.4);
    pushGeoBox(intGold, ex + 2.0, 11.3, ez, 0.4, 26.6, 3.4);
    pushGeoBox(intTeak, ex, 11.3, ez - 1.6, 3.6, 26.6, 0.4);
    addWallCollider(ex - 2.0, ez, 0.4, 3.4, -2.0, 25.5);
    addWallCollider(ex + 2.0, ez, 0.4, 3.4, -2.0, 25.5);
    addWallCollider(ex, ez - 1.6, 3.6, 0.4, -2.0, 25.5);

    for (let f = 0; f < VIDHANA_FLOOR_LEVELS.length; f++) {
      const fl = VIDHANA_FLOOR_LEVELS[f];
      triggers.push({
        id: `vs_elevator_${ei}_${fl.id}`,
        label: `Lift (${fl.id}): Cycle Floor [B / G / 1F / 2F / 3F / Roof]`,
        kind: 'elevator',
        x: originWorldX + ex,
        y: baseY + fl.relY,
        z: originWorldZ + ez + 2.4,
        radius: 2.6,
        floorIndex: f,
      });
    }
  }

  // --- FIRST FLOOR (y = 8.4m): KARNATAKA LEGISLATIVE ASSEMBLY CHAMBER (VIDHANA SABHA) ---
  // Carved Teak Side Acoustic Walls around Double-Height Assembly Hall (with wide entryways z=14 & z=-18)
  pushGeoBox(intTeak, -23.5, 13.8, -2, 0.9, 10.6, 30);
  pushGeoBox(intTeak, 23.5, 13.8, -2, 0.9, 10.6, 30);
  addWallCollider(-23.5, -2, 0.9, 30, 8.4, 19.2);
  addWallCollider(23.5, -2, 0.9, 30, 8.4, 19.2);
  // Coffered glowing acoustic ceiling over Assembly Chamber (y = 19.0m)
  pushGeoBox(intTeak, 0, 18.8, -2, 46, 0.45, 30);
  pushGeoBox(intGlow, 0, 18.55, -2, 22, 0.2, 16);

  // Speaker's Elevated Carved Teak Dais & Canopy (North wall z = -13.5, y = 8.4m)
  pushGeoBox(intTeak, 0, 9.1, -13.5, 9.5, 1.4, 4.2);
  pushGeoBox(intGold, 0, 10.6, -14.8, 4.2, 3.2, 0.6); // Throne backrest & golden canopy
  pushGeoBox(intTeak, 0, 12.6, -13.5, 6.5, 0.4, 3.6);
  // Secretary-General Central Well Table (z = -7.5)
  pushGeoBox(intTeak, 0, 8.85, -7.5, 6.2, 0.9, 2.8);
  addWallCollider(0, -13.5, 9.5, 4.2, 8.4, 12.0);
  addWallCollider(0, -7.5, 6.2, 2.8, 8.4, 10.0);

  // Curved Semi-Circular Tiered Green Member Benches & Teak Desks (3 concentric horseshoe arcs!)
  for (let tier = 0; tier < 3; tier++) {
    const rad = 8.2 + tier * 3.6;
    const seats = 11 + tier * 4;
    const tierY = 8.45 + tier * 0.38;
    for (let s = 0; s < seats; s++) {
      const a = 0.14 * Math.PI + (s / (seats - 1)) * (0.72 * Math.PI);
      const sx = Math.cos(a) * rad;
      const sz = -8.5 + Math.sin(a) * rad;
      const yaw = Math.atan2(-sx, -8.5 - sz);
      pushGeoBox(intTeak, sx, tierY + 0.42, sz, 1.45, 0.85, 0.72, yaw);
      pushGeoBox(intGreen, sx - Math.sin(yaw) * 0.68, tierY + 0.38, sz - Math.cos(yaw) * 0.68, 1.35, 0.78, 0.62, yaw);
    }
  }
  triggers.push({
    id: 'vs_assembly_speaker',
    label: 'Inspect Speaker Throne — Karnataka Legislative Assembly (Vidhana Sabha)',
    kind: 'seat',
    x: originWorldX,
    y: baseY + 8.4,
    z: originWorldZ - 4.2,
    radius: 3.4,
    message: 'Karnataka Legislative Assembly (224 Members) — Emerald green horseshoe chamber directly above the State Banquet Hall.',
  });

  // --- FIRST FLOOR WEST WING (y = 8.4m): KARNATAKA LEGISLATIVE COUNCIL CHAMBER (VIDHANA PARISHAT) ---
  // Distinct Crimson Red Carpet & Curved Velvet Member Seats (x = -96 .. -76, z = -22 .. 10)
  pushGeoBox(intRed, -86, 8.45, -6, 20, 0.12, 26);
  pushGeoBox(intTeak, -86, 9.0, -16, 7.5, 1.2, 3.2); // Chairman's Dais
  pushGeoBox(intGold, -86, 10.4, -17.2, 3.2, 2.6, 0.5);
  for (let tier = 0; tier < 2; tier++) {
    const rad = 5.4 + tier * 3.0;
    const seats = 9 + tier * 3;
    for (let s = 0; s < seats; s++) {
      const a = 0.16 * Math.PI + (s / (seats - 1)) * (0.68 * Math.PI);
      const sx = -86 + Math.cos(a) * rad;
      const sz = -11 + Math.sin(a) * rad;
      const yaw = Math.atan2(-86 - sx, -11 - sz);
      pushGeoBox(intTeak, sx, 8.85 + tier * 0.25, sz, 1.25, 0.8, 0.65, yaw);
      pushGeoBox(intRed, sx - Math.sin(yaw) * 0.6, 8.8 + tier * 0.25, sz - Math.cos(yaw) * 0.6, 1.15, 0.75, 0.55, yaw);
    }
  }
  triggers.push({
    id: 'vs_council_chamber',
    label: 'Inspect Karnataka Legislative Council (Vidhana Parishat — Crimson Hall)',
    kind: 'seat',
    x: originWorldX - 86,
    y: baseY + 8.4,
    z: originWorldZ - 2.0,
    radius: 3.5,
    message: 'Karnataka Legislative Council (Upper House, 75 MLCs) — Distinguished by crimson-red seating and carved teak Chairman dais.',
  });

  // --- FIRST FLOOR EAST WING (y = 8.4m): CABINET & CHIEF MINISTER CONFERENCE SUITE ---
  pushGeoBox(intTeak, 86, 8.88, -6, 5.2, 0.9, 14.0);
  for (let cz = -12; cz <= 0; cz += 2.4) {
    pushGeoBox(intTeak, 82.6, 8.85, cz, 0.75, 0.9, 0.75);
    pushGeoBox(intTeak, 89.4, 8.85, cz, 0.75, 0.9, 0.75);
  }
  triggers.push({
    id: 'vs_cabinet_room',
    label: 'Cabinet Conference Chamber (East Wing 1F)',
    kind: 'seat',
    x: originWorldX + 86,
    y: baseY + 8.4,
    z: originWorldZ + 2.5,
    radius: 3.4,
    message: 'Cabinet & Ministerial Conference Room — East Wing 1st Floor.',
  });

  // --- 2ND & 3RD FLOORS (y = 13.8m, 19.2m): VISITOR GALLERIES, COMMITTEE ROOMS & SECRETARIAT OFFICES ---
  // Visitor Galleries overlooking Assembly Chamber (y = 13.8m, x = +-24, z = -16..14)
  pushGeoBox(intTeak, -22.2, 14.35, -2, 0.4, 1.1, 28);
  pushGeoBox(intTeak, 22.2, 14.35, -2, 0.4, 1.1, 28);
  pushGeoBox(intTeak, 0, 14.35, 13.8, 44, 1.1, 0.4);
  addWallCollider(-22.2, -2, 0.5, 28, 13.8, 15.2);
  addWallCollider(22.2, -2, 0.5, 28, 13.8, 15.2);
  addWallCollider(0, 13.8, 44, 0.5, 13.8, 15.2);

  // Secretariat Offices & Committee Rooms across 2F & 3F Wings + Ground Wings + Basement Archives
  for (const fy of [13.8, 19.2]) {
    for (const wx of [-88, -55, 55, 88]) {
      const wz = -28;
      // Office desks & computer screens
      pushGeoBox(intTeak, wx, fy + 0.42, wz, 3.2, 0.84, 1.4);
      pushGeoBox(intGlass, wx, fy + 1.05, wz - 0.3, 0.95, 0.58, 0.14);
      pushGeoBox(intTeak, wx + 4.2, fy + 0.42, wz, 1.6, 1.8, 0.9); // File cabinet / bookcase
      pushGeoBox(intGlow, wx, fy + 4.9, wz, 2.2, 0.12, 0.6); // Ceiling light panel
    }
  }
  // Basement Archive Vault Shelving (y = -2.0m)
  for (let bx = -60; bx <= 60; bx += 15) {
    if (Math.abs(bx) < 20) continue;
    pushGeoBox(intTeak, bx, -0.6, -12, 1.2, 2.8, 8.0);
    pushGeoBox(intGlow, bx, 2.2, -4, 1.8, 0.12, 0.8);
    addWallCollider(bx, -12, 1.2, 8.0, -2.0, 1.2);
  }
  triggers.push({
    id: 'vs_basement_archives',
    label: 'Inspect State Legislative Archives Vault (Basement)',
    kind: 'inspect',
    x: originWorldX - 45,
    y: baseY - 2.0,
    z: originWorldZ - 5,
    radius: 3.5,
    message: 'Basement Legislative Archives — Houses bound Karnataka Gazette & Assembly proceedings since 1956.',
  });

  // --- ROOFTOP PROMENADE PARAPETS (y = 24.6m) ---
  pushGeoBox(extTrim, 0, 25.25, -43.5, 206, 1.3, 1.1);
  pushGeoBox(extTrim, 0, 25.25, 39.5, 206, 1.3, 1.1);
  pushGeoBox(extTrim, -103.5, 25.25, -2, 1.1, 1.3, 82);
  pushGeoBox(extTrim, 103.5, 25.25, -2, 1.1, 1.3, 82);
  addWallCollider(0, -43.5, 206, 1.2, 24.6, 26.5);
  addWallCollider(0, 39.5, 206, 1.2, 24.6, 26.5);
  addWallCollider(-103.5, -2, 1.2, 82, 24.6, 26.5);
  addWallCollider(103.5, -2, 1.2, 82, 24.6, 26.5);

  // =========================================================================
  // 3. SURROUNDING FORMAL GARDENS, PERIMETER HERITAGE FENCE & APPROACH PLAZA
  // =========================================================================
  // Symmetrical Front Gardens (z = 61 .. 108, x = -104 .. 104)
  pushGeoBox(surTurf, -62, 0.08, 84, 78, 0.16, 44);
  pushGeoBox(surTurf, 62, 0.08, 84, 78, 0.16, 44);
  // Central Ceremonial Approach Stone Promenade (x = -19 .. 19, z = 60 .. 114)
  pushGeoBox(surPaving, 0, 0.09, 86, 38, 0.18, 52);
  // Decorative Symmetrical Flower Beds & Hedges inside Gardens
  for (const sign of [-1, 1] as const) {
    pushGeoBox(surFlower, sign * 58, 0.22, 84, 34, 0.28, 12);
    pushGeoBox(surFlower, sign * 34, 0.22, 72, 16, 0.28, 8);
    pushGeoBox(surFlower, sign * 82, 0.22, 95, 22, 0.28, 10);
    pushGeoBox(surHedge, sign * 22, 0.45, 84, 1.2, 0.9, 44);
  }

  // Front Perimeter Heritage Iron Fence (z = 109) with 42m Central Ceremonial Gate Opening + Side Gates
  for (const [fx, fw] of [
    [-76, 56],
    [76, 56],
    [-33, 18],
    [33, 18],
  ] as Array<[number, number]>) {
    pushGeoBox(extBlack, fx, 0.45, 109, fw, 0.9, 0.55);
    pushGeoBox(surFence, fx, 1.45, 109, fw, 1.35, 0.18);
    addWallCollider(fx, 109, fw, 0.7, 0, 2.5);
  }
  // Ornate Heritage Gate Pillars flanking Main Entrance (x = +-20, z = 109)
  for (const gx of [-20, 20, -44, 44]) {
    pushGeoBox(extGranite, gx, 1.8, 109, 1.8, 3.6, 1.8);
    pushGeoDome(extGold, gx, 3.7, 109, 0.75, 1.0, 10);
    addWallCollider(gx, 109, 1.8, 1.8, 0, 4.0);
  }

  // Merge all geometry buckets cleanly for blazing-fast GPU rendering
  mergeBucket(extGranite, mats.graniteWall, exteriorGroup, true, true);
  mergeBucket(extTrim, mats.graniteTrim, exteriorGroup, true, true);
  mergeBucket(extPink, mats.pinkGranite, exteriorGroup, true, true);
  mergeBucket(extBlack, mats.blackGranite, exteriorGroup, true, true);
  mergeBucket(extGlass, mats.windowGlass, exteriorGroup, false, false);
  mergeBucket(extGold, mats.goldGilt, exteriorGroup, true, true);
  mergeBucket(extGlow, mats.warmGlowMat, exteriorGroup, false, false);

  mergeBucket(intMarble, mats.marbleFoyer, interiorGroup, false, true);
  mergeBucket(intGranite, mats.graniteWall, interiorGroup, false, true);
  mergeBucket(intTeak, mats.teakPanel, interiorGroup, false, true);
  mergeBucket(intGreen, mats.assemblyGreen, interiorGroup, false, true);
  mergeBucket(intRed, mats.councilRed, interiorGroup, false, true);
  mergeBucket(intCeiling, mats.interiorCeiling, interiorGroup, false, true);
  mergeBucket(intGold, mats.goldGilt, interiorGroup, false, true);
  mergeBucket(intGlow, mats.warmGlowMat, interiorGroup, false, false);
  mergeBucket(intGlass, mats.windowGlass, interiorGroup, false, false);

  mergeBucket(surTurf, mats.gardenTurf, surroundingsGroup, false, true);
  mergeBucket(surFlower, mats.flowerBed, surroundingsGroup, false, true);
  mergeBucket(surHedge, mats.hedgeGreen, surroundingsGroup, true, true);
  mergeBucket(surFence, mats.ironFence, surroundingsGroup, true, true);
  mergeBucket(surPaving, mats.pavingStone, surroundingsGroup, false, true);
  mergeBucket(surWater, mats.fountainWater, surroundingsGroup, false, false);

  // Nighttime Architectural Uplight & Interior Warm Illumination
  const floodLightCenter = new THREE.PointLight('#ffd28a', 0, 145, 1.4);
  floodLightCenter.position.set(0, 18, 52);
  const floodLightDome = new THREE.PointLight('#ffe4b5', 0, 110, 1.4);
  floodLightDome.position.set(0, 44, 24);
  const interiorLightMain = new THREE.PointLight('#fff0d4', 0, 95, 1.3);
  interiorLightMain.position.set(0, 15, 2);
  exteriorGroup.add(floodLightCenter, floodLightDome);
  interiorGroup.add(interiorLightMain);

  // =========================================================================
  // 4. ACCURATE SURFACE HEIGHT QUERY (45 Steps + B / G / 1F / 2F / 3F / Roof)
  // =========================================================================
  const getSurfaceY = (wx: number, wz: number, currentY: number): number | null => {
    const rx = wx - originWorldX;
    const rz = wz - originWorldZ;
    if (Math.abs(rx) > 108 || rz < -48 || rz > 62) return null;

    // 45 Ceremonial Front Steps (z = 42 .. 60, x = -23 .. 23)
    if (Math.abs(rx) <= 22.8 && rz >= 42.0 && rz <= 60.2) {
      const f = Math.max(0, Math.min(1, (60.0 - rz) / 18.0));
      return baseY + f * 3.0;
    }

    // Outside the main building shell footprint on plinth edge
    if (Math.abs(rx) > 105 || rz < -45 || rz > 42.5) {
      return null;
    }

    // Open-to-sky Inner Quadrangles (x = +-55.5, z = -18..14) always drop to ground garden court (y=3.0m) unless on roof overhang
    const inCourtyard =
      Math.abs(Math.abs(rx) - 55.5) < 16.5 && rz > -17.5 && rz < 13.5;

    const relCur = currentY - baseY;

    // Grand Central Marble Staircase (x = -4.6..4.6, z = -28..-16.5) connecting G (3.0) <-> 1F (8.4)
    if (Math.abs(rx) <= 4.6 && rz <= -16.5 && rz >= -28.2 && relCur >= 2.2 && relCur <= 9.6) {
      const f = Math.max(0, Math.min(1, (-16.5 - rz) / 11.5));
      return baseY + 3.0 + f * 5.4;
    }

    // East & West Wing Stairwells (x = +-33 +- 2.2, z = -14.2..-4.4) connecting B -> G -> 1F -> 2F -> 3F -> R
    if (Math.abs(Math.abs(rx) - 33.0) <= 2.2 && rz >= -14.2 && rz <= -4.4) {
      // Pick flight matching current elevation
      let bestFlight = stairFlights[1];
      let bestDist = Infinity;
      for (const fl of stairFlights) {
        const mid = (fl.y0 + fl.y1) * 0.5;
        const d = Math.abs(relCur - mid);
        if (d < bestDist) {
          bestDist = d;
          bestFlight = fl;
        }
      }
      const f = Math.max(0, Math.min(1, (-4.5 - rz) / 9.5));
      return baseY + bestFlight.y0 + f * (bestFlight.y1 - bestFlight.y0);
    }

    // Inside Front Portico outside entrance walls (z = 38.8 .. 42.5): Ground floor plinth y = 3.0m
    if (rz > 39.2 && Math.abs(rx) <= 24) {
      return baseY + 3.0;
    }

    if (inCourtyard && relCur < 23.0) {
      return baseY + 3.0;
    }

    // Double-height Assembly Hall central core: no 2F floor over (|rx| < 23, rz -18..14)
    const inAssemblyVoid = Math.abs(rx) < 23 && rz > -17.5 && rz < 13.5;

    // Pick nearest floor deck <= currentY + 1.5 (supports walking on B, G, 1F, 2F, 3F, Roof!)
    let chosenRelY = 3.0;
    if (relCur >= 23.2) chosenRelY = 24.6;
    else if (relCur >= 17.8) chosenRelY = 19.2;
    else if (relCur >= 12.4 && !inAssemblyVoid) chosenRelY = 13.8;
    else if (relCur >= 7.0) chosenRelY = 8.4;
    else if (relCur < 1.2 && Math.abs(rx) < 80 && rz > -23 && rz < 15) chosenRelY = -2.0;
    else chosenRelY = 3.0;

    return baseY + chosenRelY;
  };

  const getFloorLabel = (wy: number): string => {
    const rel = wy - baseY;
    if (rel < 0.8) return 'Basement (Archives)';
    if (rel < 6.0) return 'Ground Floor (Foyer / Banquet)';
    if (rel < 11.4) return '1st Floor (Assembly / Council)';
    if (rel < 16.8) return '2nd Floor (Galleries)';
    if (rel < 22.5) return '3rd Floor (Secretariat)';
    return 'Rooftop & Dome Terrace';
  };

  const teleportToFloor = (elevatorIdx: number, floorIdx: number) => {
    const idx = ((floorIdx % VIDHANA_FLOOR_LEVELS.length) + VIDHANA_FLOOR_LEVELS.length) % VIDHANA_FLOOR_LEVELS.length;
    const ex = elevatorIdx === 0 ? -26 : 26;
    return {
      x: originWorldX + ex,
      y: baseY + VIDHANA_FLOOR_LEVELS[idx].relY,
      z: originWorldZ + 16.4,
    };
  };

  const updateLighting = (
    isNight: boolean,
    isGolden: boolean,
    elapsed: number,
    playerWorldX: number,
    playerWorldZ: number,
    nightWeight?: number,
    goldenWeight?: number
  ) => {
    const dx = Math.abs(playerWorldX - originWorldX);
    const dz = Math.abs(playerWorldZ - originWorldZ);
    const insideOrNear = dx < 155 && dz < 145;
    interiorGroup.visible = insideOrNear;

    // Gentle breeze ripple on tricolour flag
    flagMesh.rotation.y = Math.sin(elapsed * 2.6) * 0.14;

    const nw = typeof nightWeight === 'number' ? THREE.MathUtils.clamp(nightWeight, 0, 1) : isNight ? 1 : 0;
    const gw = typeof goldenWeight === 'number' ? THREE.MathUtils.clamp(goldenWeight, 0, 1) : isGolden ? 1 : 0;
    const dw = Math.max(0, 1 - nw - gw);

    floodLightCenter.intensity = nw * 22.0 + gw * 10.0;
    floodLightDome.intensity = nw * 18.0 + gw * 8.0;
    interiorLightMain.intensity = insideOrNear ? (nw * 12.0 + gw * 10.0 + dw * 9.5) : 0;
    mats.warmGlowMat.emissiveIntensity = nw * 1.6 + gw * 1.1 + dw * 0.75;
    mats.windowGlass.emissiveIntensity = nw * 0.45 + gw * 0.25 + dw * 0.14;
    mats.goldGilt.emissiveIntensity = nw * 0.55 + gw * 0.38 + dw * 0.25;
  };

  return {
    root,
    exteriorGroup,
    interiorGroup,
    surroundingsGroup,
    colliders,
    triggers,
    baseY,
    originWorldX,
    originWorldZ,
    getSurfaceY,
    getFloorLabel,
    teleportToFloor,
    updateLighting,
    dispose: () => {
      root.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
      mats.dispose();
    },
  };
}
