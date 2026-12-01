import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getGeo1mTerrainY } from './geoDatasets';
import { City1BLandmark } from './geo1mData';
import { TextureBundle } from './textures';
import { BuildingCollider } from './types';
import {
  VidhanaSoudhaHandles,
  buildVidhanaSoudhaLandmark,
} from './vidhanaSoudha';

export interface LandmarkMaterialLibrary {
  graniteCream: THREE.MeshStandardMaterial;
  graniteDark: THREE.MeshStandardMaterial;
  redHeritage: THREE.MeshStandardMaterial;
  terracottaRoof: THREE.MeshStandardMaterial;
  teakWood: THREE.MeshStandardMaterial;
  goldGilt: THREE.MeshStandardMaterial;
  marbleWhite: THREE.MeshStandardMaterial;
  glassCyan: THREE.MeshStandardMaterial;
  glassDark: THREE.MeshStandardMaterial;
  glassConservatory: THREE.MeshStandardMaterial;
  ironDark: THREE.MeshStandardMaterial;
  concretePrecast: THREE.MeshStandardMaterial;
  sandstoneWarm: THREE.MeshStandardMaterial;
  turfGreen: THREE.MeshStandardMaterial;
  waterSacred: THREE.MeshStandardMaterial;
  solarCanopy: THREE.MeshStandardMaterial;
  allMaterials: Set<THREE.Material>;
  dispose: () => void;
}

export function createLandmarkMaterialLibrary(
  textures: TextureBundle
): LandmarkMaterialLibrary {
  const graniteCream = new THREE.MeshStandardMaterial({
    map: textures.vidhanaGranite,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xd9cfc1,
    roughness: 0.78,
    metalness: 0.05,
  });
  const graniteDark = new THREE.MeshStandardMaterial({
    color: 0x475569,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.85,
    metalness: 0.08,
  });
  const redHeritage = new THREE.MeshStandardMaterial({
    color: 0xa63a2b,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.74,
    metalness: 0.04,
  });
  const terracottaRoof = new THREE.MeshStandardMaterial({
    color: 0x9a3412,
    normalMap: textures.roofTileNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.78,
    metalness: 0.05,
  });
  const teakWood = new THREE.MeshStandardMaterial({
    color: 0x6d3b1e,
    roughness: 0.72,
    metalness: 0.04,
  });
  const goldGilt = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x78350f,
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.84,
  });
  const marbleWhite = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.55,
    metalness: 0.06,
  });
  const glassCyan = new THREE.MeshStandardMaterial({
    map: textures.itGlassFacade,
    normalMap: textures.itGlassNormal,
    roughnessMap: textures.itGlassRoughness,
    emissive: 0x7dd3fc,
    emissiveMap: textures.itGlassEmissive,
    emissiveIntensity: 0.06,
    roughness: 0.22,
    metalness: 0.8,
    envMapIntensity: 1.0,
  });
  const glassDark = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    map: textures.itGlassFacadeAlt,
    emissive: 0x93c5fd,
    emissiveMap: textures.itGlassEmissive,
    emissiveIntensity: 0.06,
    roughness: 0.2,
    metalness: 0.84,
    envMapIntensity: 1.0,
  });
  const glassConservatory = new THREE.MeshStandardMaterial({
    color: 0xcffafe,
    roughness: 0.16,
    metalness: 0.25,
    transparent: true,
    opacity: 0.74,
  });
  const ironDark = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.72,
  });
  const concretePrecast = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    normalMap: textures.concreteNormal,
    roughness: 0.76,
    metalness: 0.06,
  });
  const sandstoneWarm = new THREE.MeshStandardMaterial({
    color: 0xd6b588,
    normalMap: textures.plasterNormal,
    roughness: 0.8,
    metalness: 0.03,
  });
  const turfGreen = new THREE.MeshStandardMaterial({
    color: 0x2f7d44,
    roughness: 0.9,
    metalness: 0.0,
  });
  const waterSacred = new THREE.MeshStandardMaterial({
    color: 0x0e7490,
    roughness: 0.18,
    metalness: 0.2,
  });
  const solarCanopy = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.22,
    metalness: 0.78,
  });

  const allMaterials = new Set<THREE.Material>([
    graniteCream,
    graniteDark,
    redHeritage,
    terracottaRoof,
    teakWood,
    goldGilt,
    marbleWhite,
    glassCyan,
    glassDark,
    glassConservatory,
    ironDark,
    concretePrecast,
    sandstoneWarm,
    turfGreen,
    waterSacred,
    solarCanopy,
  ]);

  return {
    graniteCream,
    graniteDark,
    redHeritage,
    terracottaRoof,
    teakWood,
    goldGilt,
    marbleWhite,
    glassCyan,
    glassDark,
    glassConservatory,
    ironDark,
    concretePrecast,
    sandstoneWarm,
    turfGreen,
    waterSacred,
    solarCanopy,
    allMaterials,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
    },
  };
}

function addBox(
  root: THREE.Group,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  root.add(m);
  return m;
}

function addCyl(
  root: THREE.Group,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rTop: number,
  rBot: number,
  h: number,
  segs = 14,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  root.add(m);
  return m;
}

function addDome(
  root: THREE.Group,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  radius: number,
  segs = 16
): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(radius, segs, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mat
  );
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  root.add(m);
  return m;
}

function addColonnadeRow(
  root: THREE.Group,
  mat: THREE.Material,
  x0: number,
  x1: number,
  yBase: number,
  z: number,
  count: number,
  radius: number,
  h: number
): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    addCyl(root, mat, x0 + (x1 - x0) * t, yBase + h * 0.5, z, radius * 0.9, radius, h, 8);
  }
}

function addGopuramTower(
  root: THREE.Group,
  bodyMat: THREE.Material,
  giltMat: THREE.Material,
  x: number,
  yBase: number,
  z: number,
  baseW: number,
  baseD: number,
  totalH: number,
  tiers = 5
): void {
  const tierH = totalH / (tiers + 0.5);
  for (let t = 0; t < tiers; t++) {
    const s = 1 - t * 0.14;
    addBox(root, bodyMat, x, yBase + (t + 0.5) * tierH, z, baseW * s, tierH * 0.9, baseD * s);
  }
  const topY = yBase + tiers * tierH;
  addCyl(root, giltMat, x, topY + tierH * 0.4, z, baseW * 0.12, baseW * 0.25, tierH * 0.8, 8);
}

function addCableStaySpan(
  root: THREE.Group,
  mat: THREE.Material,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  radius = 0.14
): void {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  if (len < 0.2) return;
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), mat);
  m.position.copy(mid);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  root.add(m);
}

function mergeLandmarkByMaterial(root: THREE.Group): void {
  const buckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; castShadow: boolean }>();
  root.updateMatrixWorld(true);
  const children = [...root.children];
  for (const child of children) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) continue;
    const mat = mesh.material as THREE.Material;
    mesh.updateMatrix();
    const cloned = mesh.geometry.clone();
    cloned.applyMatrix4(mesh.matrix);
    const nonIdx = cloned.index ? cloned.toNonIndexed() : cloned;
    if (nonIdx !== cloned) cloned.dispose();
    // Ensure consistent attributes for merging
    if (!nonIdx.attributes.uv) {
      const cnt = nonIdx.attributes.position.count;
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    if (nonIdx.attributes.color) {
      nonIdx.deleteAttribute('color');
    }
    let entry = buckets.get(mat);
    if (!entry) {
      entry = { geos: [], castShadow: false };
      buckets.set(mat, entry);
    }
    if (mesh.castShadow) entry.castShadow = true;
    entry.geos.push(nonIdx);
    root.remove(mesh);
    mesh.geometry.dispose();
  }

  buckets.forEach((entry, mat) => {
    if (entry.geos.length === 0) return;
    const merged = mergeGeometries(entry.geos, false);
    entry.geos.forEach((g) => g.dispose());
    if (!merged) return;
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = entry.castShadow;
    m.receiveShadow = true;
    root.add(m);
  });
}

export interface BuiltLandmarkResult {
  colliders: BuildingCollider[];
  vidhanaHandles?: VidhanaSoudhaHandles;
}

export function buildGeo1mLandmark(
  lm: City1BLandmark,
  localX: number,
  localZ: number,
  nearGroup: THREE.Group,
  midGroup: THREE.Group,
  mats: LandmarkMaterialLibrary
): BuiltLandmarkResult {
  const yaw = (lm.yawDeg * Math.PI) / 180;
  const hw = lm.footprintW_m * 0.5;
  const hd = lm.footprintD_m * 0.5;
  const c1 = getGeo1mTerrainY(lm.worldX - hw, lm.worldZ - hd);
  const c2 = getGeo1mTerrainY(lm.worldX + hw, lm.worldZ - hd);
  const c3 = getGeo1mTerrainY(lm.worldX - hw, lm.worldZ + hd);
  const c4 = getGeo1mTerrainY(lm.worldX + hw, lm.worldZ + hd);
  const minY = Math.min(c1, c2, c3, c4);
  const maxY = Math.max(c1, c2, c3, c4);

  if (lm.id === 'lm_vidhana_soudha') {
    const vidhanaHandles = buildVidhanaSoudhaLandmark(lm.worldX, lm.worldZ, localX, localZ);
    nearGroup.add(vidhanaHandles.root);
    const hlod = new THREE.Mesh(
      new THREE.BoxGeometry(213, 32, 105),
      mats.graniteCream
    );
    hlod.position.set(localX, maxY + 16, localZ);
    midGroup.add(hlod);
    return {
      colliders: vidhanaHandles.colliders,
      vidhanaHandles,
    };
  }

  const root = new THREE.Group();
  root.name = lm.id;
  root.position.set(localX, maxY, localZ);
  root.rotation.y = yaw;

  // Grounded granite plaza skirt so landmark never floats on terrain slope
  const skirtH = Math.max(1.2, maxY - minY + 1.1);
  addBox(
    root,
    mats.graniteDark,
    0,
    -skirtH * 0.5 + 0.12,
    0,
    lm.footprintW_m + 6,
    skirtH,
    lm.footprintD_m + 6,
    false
  );

  switch (lm.id) {

    case 'lm_vikasa_soudha': {
      addBox(root, mats.graniteCream, 0, 1.2, 0, 110, 2.4, 66);
      addBox(root, mats.graniteCream, 0, 13.0, 0, 102, 22, 54);
      addBox(root, mats.sandstoneWarm, 0, 24.4, 0, 104, 1.2, 56);
      addColonnadeRow(root, mats.marbleWhite, -20, 20, 2.4, 28.5, 6, 0.68, 17);
      addBox(root, mats.graniteCream, 0, 13.0, 21, 44, 22, 14);
      addCyl(root, mats.graniteCream, 0, 27.5, 2, 10, 10.5, 6.0, 16);
      addDome(root, mats.marbleWhite, 0, 30.5, 2, 9.2, 16);
      addCyl(root, mats.goldGilt, 0, 39.8, 2, 0.25, 0.7, 2.6, 8);
      for (const sx of [-44, 44]) {
        addBox(root, mats.graniteCream, sx, 26.5, 0, 11, 4.5, 11);
        addDome(root, mats.sandstoneWarm, sx, 28.8, 0, 3.8, 10);
      }
      break;
    }

    case 'lm_attara_kacheri': {
      // Pompeian-red Neoclassical Karnataka High Court facing Vidhana Soudha
      addBox(root, mats.graniteDark, 0, 0.7, 0, 136, 1.4, 44);
      addBox(root, mats.redHeritage, 0, 7.5, 0, 130, 13.0, 34);
      addBox(root, mats.redHeritage, 0, 9.5, 16, 36, 16.5, 10);
      addColonnadeRow(root, mats.marbleWhite, -58, 58, 1.4, 18.2, 16, 0.45, 12);
      addColonnadeRow(root, mats.marbleWhite, -16, 16, 1.4, 21.5, 6, 0.56, 14.5);
      // Classical triangular pediment & terracotta pitched roof
      addBox(root, mats.marbleWhite, 0, 16.8, 20.5, 38, 1.4, 4.5);
      const ped = new THREE.Mesh(new THREE.ConeGeometry(16, 5.2, 4), mats.terracottaRoof);
      ped.rotation.y = Math.PI * 0.25;
      ped.scale.set(1.6, 1, 0.7);
      ped.position.set(0, 19.6, 16);
      root.add(ped);
      addBox(root, mats.terracottaRoof, 0, 15.8, -1, 134, 3.2, 36);
      break;
    }

    case 'lm_seshadri_iyer_hall': {
      // Red European classical State Central Library + Cubbon Bandstand Pavilion
      addBox(root, mats.turfGreen, 0, 0.2, 0, 72, 0.4, 48, false);
      addBox(root, mats.redHeritage, 0, 6.2, -3, 54, 11.2, 24);
      addColonnadeRow(root, mats.marbleWhite, -11, 11, 0.4, 11.5, 5, 0.44, 9.5);
      addBox(root, mats.terracottaRoof, 0, 13.2, -3, 56, 3.6, 26);
      addBox(root, mats.marbleWhite, 0, 12.2, 9.5, 24, 1.1, 4.5);
      // Victorian octagonal bandstand in adjacent garden lawn
      addCyl(root, mats.graniteCream, 26, 1.2, 13, 5.2, 5.5, 1.6, 8);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        addCyl(root, mats.marbleWhite, 26 + Math.cos(a) * 4.4, 4.1, 13 + Math.sin(a) * 4.4, 0.18, 0.2, 4.2, 6);
      }
      addCyl(root, mats.terracottaRoof, 26, 7.2, 13, 0.4, 5.6, 2.4, 8);
      break;
    }

    case 'lm_chinnaswamy_stadium': {
      // Elliptical cricket bowl, pitch, tiered stands, solar roof canopy & 4 floodlight masts
      const rx = 82;
      const rz = 74;
      addCyl(root, mats.turfGreen, 0, 0.4, 0, 58, 58, 0.8, 28, false);
      addBox(root, mats.sandstoneWarm, 0, 0.85, 0, 3.2, 0.15, 20, false);
      // Elliptical stepped seating bowl segments
      const segs = 24;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const standX = Math.cos(a) * rx * 0.82;
        const standZ = Math.sin(a) * rz * 0.82;
        const stand = addBox(root, mats.concretePrecast, standX, 8.5, standZ, 24, 16, 20);
        stand.rotation.y = -a + Math.PI * 0.5;
        const roof = addBox(
          root,
          i % 2 === 0 ? mats.solarCanopy : mats.marbleWhite,
          Math.cos(a) * rx * 0.88,
          20.5,
          Math.sin(a) * rz * 0.88,
          24,
          1.2,
          17
        );
        roof.rotation.y = -a + Math.PI * 0.5;
      }
      // 4 Iconic floodlight towers reaching 45m
      for (const [fx, fz] of [
        [-64, -56],
        [64, -56],
        [-64, 56],
        [64, 56],
      ]) {
        addCyl(root, mats.ironDark, fx, 22, fz, 1.1, 1.7, 44, 8);
        addBox(root, mats.marbleWhite, fx, 43.5, fz, 10, 4.5, 2.5);
      }
      break;
    }

    case 'lm_ub_city': {
      // Podium + 123m UB Tower (VERIFIED) + Concorde + Canberra luxury glass blocks
      addBox(root, mats.graniteCream, 0, 7.5, 0, 114, 15, 80);
      addBox(root, mats.glassDark, 0, 15.6, 0, 110, 1.2, 76);
      // UB Tower 123m signature spire-crowned glass high-rise
      addBox(root, mats.glassCyan, -22, 66, -12, 34, 104, 30);
      addBox(root, mats.concretePrecast, -22, 119.5, -12, 30, 3.2, 26);
      addCyl(root, mats.marbleWhite, -22, 121.4, -12, 7, 7, 0.5, 16); // Rooftop helipad
      addCyl(root, mats.ironDark, -22, 126, -12, 0.3, 0.6, 9, 8);
      // Concorde Block (72m) & Canberra Block (64m)
      addBox(root, mats.glassDark, 24, 42, -10, 34, 58, 30);
      addBox(root, mats.sandstoneWarm, 24, 72.2, -10, 36, 2.4, 32);
      addBox(root, mats.glassCyan, 16, 38, 22, 32, 50, 24);
      break;
    }

    case 'lm_mg_road_plaza': {
      // MG Road boulevard plaza, Public Utility / Barton modernist towers & promenade
      addBox(root, mats.concretePrecast, 0, 0.4, 0, 94, 0.8, 32, false);
      addBox(root, mats.sandstoneWarm, -26, 14, -4, 30, 28, 20);
      addBox(root, mats.glassCyan, 24, 11, -4, 34, 22, 20);
      addBox(root, mats.terracottaRoof, 0, 4.5, 8, 86, 0.8, 7);
      addColonnadeRow(root, mats.ironDark, -40, 40, 0.8, 10.5, 10, 0.25, 3.8);
      break;
    }

    case 'lm_bangalore_palace': {
      // Tudor/Gothic granite castle with 4 corner fortified cylindrical turrets
      addBox(root, mats.graniteDark, 0, 9.5, 0, 74, 18, 44);
      addBox(root, mats.graniteCream, 0, 12.0, 14, 28, 22, 18);
      addBox(root, mats.terracottaRoof, 0, 20.5, 0, 70, 5.5, 40);
      for (const tx of [-38, 38]) {
        for (const tz of [-23, 23]) {
          addCyl(root, mats.graniteDark, tx, 13, tz, 5.8, 6.2, 26, 12);
          addCyl(root, mats.terracottaRoof, tx, 27.5, tz, 0.4, 6.4, 4.5, 12);
        }
      }
      addBox(root, mats.sandstoneWarm, 0, 22.5, 22, 18, 5, 6);
      break;
    }

    case 'lm_tipu_palace': {
      addBox(root, mats.graniteCream, 0, 1.2, 0, 42, 2.4, 30);
      addBox(root, mats.sandstoneWarm, 0, 7.2, 0, 36, 9.5, 22);
      addColonnadeRow(root, mats.teakWood, -16, 16, 2.4, 12.5, 7, 0.38, 9.5);
      addBox(root, mats.teakWood, 0, 7.0, 12.2, 38, 0.7, 3.2);
      addBox(root, mats.terracottaRoof, 0, 12.6, 0, 39, 1.8, 25);
      break;
    }

    case 'lm_bangalore_fort': {
      // Curved granite rampart bastions + central arched Delhi Gate
      addBox(root, mats.graniteDark, -18, 5.5, 0, 22, 10.5, 26);
      addBox(root, mats.graniteDark, 18, 5.5, 0, 22, 10.5, 26);
      addBox(root, mats.graniteCream, 0, 6.5, 0, 18, 11.5, 18);
      addBox(root, mats.ironDark, 0, 3.8, 9.2, 7.5, 7.2, 1.4); // Gate arch opening
      addCyl(root, mats.graniteDark, -26, 6.0, 12, 6.5, 7.0, 11.5, 12);
      addCyl(root, mats.graniteDark, 26, 6.0, 12, 6.5, 7.0, 11.5, 12);
      break;
    }

    case 'lm_lalbagh_glasshouse': {
      // Crystal-Palace Victorian cast-iron & arched translucent glass conservatory
      addBox(root, mats.graniteCream, 0, 0.8, 0, 54, 1.6, 34);
      addBox(root, mats.glassConservatory, 0, 6.8, 0, 48, 10.5, 24);
      addCyl(root, mats.glassConservatory, 0, 12.0, 0, 11.5, 11.5, 48, 14).rotation.z = Math.PI * 0.5;
      addBox(root, mats.glassConservatory, 0, 7.5, 0, 18, 12.0, 32);
      // Cast-iron ribs along conservatory frame
      for (let rx = -22; rx <= 22; rx += 5.5) {
        addBox(root, mats.ironDark, rx, 7.2, 12.2, 0.45, 11, 0.5);
        addBox(root, mats.ironDark, rx, 7.2, -12.2, 0.45, 11, 0.5);
      }
      addDome(root, mats.glassConservatory, 0, 13.5, 0, 8.8, 14);
      break;
    }

    case 'lm_iskcon_temple': {
      // Terraced hillock stone plinth, glass temple hall + golden kalasha shikharas
      addBox(root, mats.graniteCream, 0, 3.5, 0, 70, 7, 58);
      addBox(root, mats.graniteCream, 0, 9.5, -4, 52, 6, 42);
      addBox(root, mats.glassCyan, 0, 17.5, -4, 38, 12, 30);
      addGopuramTower(root, mats.graniteCream, mats.goldGilt, 0, 23.5, -6, 15, 15, 12.5, 4);
      addGopuramTower(root, mats.sandstoneWarm, mats.goldGilt, -18, 13.0, 14, 9, 9, 11, 3);
      addGopuramTower(root, mats.sandstoneWarm, mats.goldGilt, 18, 13.0, 14, 9, 9, 11, 3);
      addCyl(root, mats.goldGilt, 0, 15.5, 22, 0.3, 0.45, 17, 8); // Dhvajastambha
      break;
    }

    case 'lm_bull_temple': {
      addBox(root, mats.graniteDark, 0, 1.8, 0, 44, 3.6, 40);
      addBox(root, mats.graniteCream, 0, 6.8, 4, 28, 7.0, 26);
      addColonnadeRow(root, mats.graniteDark, -11, 11, 3.6, 17.8, 5, 0.45, 6.2);
      addGopuramTower(root, mats.graniteCream, mats.goldGilt, 0, 10.3, -6, 13, 13, 10.5, 4);
      break;
    }

    case 'lm_ulsoor_someshwara': {
      addBox(root, mats.graniteCream, 0, 1.0, 0, 56, 2.0, 46);
      addBox(root, mats.graniteDark, -6, 5.2, -2, 32, 6.8, 28);
      addGopuramTower(root, mats.sandstoneWarm, mats.goldGilt, -6, 2.0, 18, 16, 10, 20, 5);
      // Sacred Kalyani stepped tank
      addBox(root, mats.graniteCream, 19, 1.2, -4, 16, 1.6, 20);
      addBox(root, mats.waterSacred, 19, 1.8, -4, 12, 0.6, 16, false);
      break;
    }

    case 'lm_kr_market': {
      // Multi-storey terraced market rotunda + colonial red clock-tower front
      addBox(root, mats.concretePrecast, 0, 6.5, -4, 84, 13, 56);
      addCyl(root, mats.concretePrecast, 0, 13.5, -4, 22, 24, 6, 16);
      addBox(root, mats.redHeritage, 0, 7.5, 28, 72, 14, 12);
      addBox(root, mats.redHeritage, 0, 16.5, 28, 12, 11, 12);
      addDome(root, mats.marbleWhite, 0, 22, 28, 5.2, 12);
      addBox(root, mats.terracottaRoof, -24, 4.5, 34, 22, 0.6, 4);
      addBox(root, mats.terracottaRoof, 24, 4.5, 34, 22, 0.6, 4);
      break;
    }

    case 'lm_majestic_kbs_ksr': {
      // 3 vaulted train concourse sheds + KSR clock tower + BMTC terminal canopy
      addBox(root, mats.concretePrecast, 0, 1.0, 0, 146, 2.0, 84);
      for (const rz of [-22, -6, 10]) {
        const shed = addCyl(root, mats.marbleWhite, -18, 9.0, rz, 7.5, 7.5, 96, 12);
        shed.rotation.z = Math.PI * 0.5;
      }
      addBox(root, mats.redHeritage, 50, 9.5, 16, 34, 17, 24);
      addBox(root, mats.redHeritage, 50, 20.5, 16, 10, 7, 10);
      addDome(root, mats.terracottaRoof, 50, 24, 16, 4.5, 10);
      addCyl(root, mats.solarCanopy, -28, 5.5, 30, 32, 34, 3.2, 16);
      break;
    }

    case 'lm_iisc_main': {
      // Renaissance-revival stone facade + iconic central clock tower + spire
      addBox(root, mats.graniteCream, 0, 6.5, 0, 90, 12.5, 28);
      addBox(root, mats.terracottaRoof, 0, 14.2, 0, 92, 3.2, 30);
      addColonnadeRow(root, mats.marbleWhite, -38, 38, 0.5, 15.2, 12, 0.42, 11.5);
      addBox(root, mats.graniteCream, 0, 17.5, 4, 13, 21, 13);
      addBox(root, mats.marbleWhite, 0, 28.5, 4, 11, 4.5, 11);
      addCyl(root, mats.terracottaRoof, 0, 34.5, 4, 0.4, 6.8, 7.5, 4).rotation.y = Math.PI * 0.25;
      break;
    }

    case 'lm_bangalore_university':
    case 'lm_rvce':
    case 'lm_msrit': {
      addBox(root, mats.concretePrecast, 0, 8.0, -14, 76, 16, 18);
      addBox(root, mats.concretePrecast, -28, 7.0, 8, 18, 14, 34);
      addBox(root, mats.concretePrecast, 28, 7.0, 8, 18, 14, 34);
      addBox(root, mats.glassCyan, 0, 11.0, -14, 24, 22, 20);
      addBox(root, mats.turfGreen, 0, 0.3, 8, 34, 0.6, 26, false);
      break;
    }

    case 'lm_iim_bangalore': {
      // B.V. Doshi interlocking exposed-granite walls & pergola beams
      addBox(root, mats.graniteDark, -28, 6.5, 0, 34, 13, 56);
      addBox(root, mats.graniteDark, 28, 6.5, 0, 34, 13, 56);
      addBox(root, mats.graniteCream, 0, 8.5, -18, 42, 17, 24);
      for (let bz = -10; bz <= 24; bz += 6) {
        addBox(root, mats.concretePrecast, 0, 13.5, bz, 30, 0.9, 1.4);
      }
      addBox(root, mats.turfGreen, 0, 0.3, 12, 28, 0.6, 30, false);
      break;
    }

    case 'lm_bmsce':
    case 'lm_pes_university': {
      addBox(root, mats.concretePrecast, 0, 5.5, 10, 68, 11, 22);
      addBox(root, mats.glassCyan, 0, lm.height_m * 0.5, -10, 44, lm.height_m, 22);
      addBox(root, mats.ironDark, 0, lm.height_m + 0.8, -10, 46, 1.6, 24);
      break;
    }

    case 'lm_orion_mall': {
      // 4-floor mall podium + lakefront promenade + 96m WTC glass tower
      addBox(root, mats.sandstoneWarm, -16, 10.5, 8, 78, 21, 52);
      addBox(root, mats.glassCyan, -16, 11.5, 34.5, 28, 20, 6);
      addBox(root, mats.glassDark, 34, 48, -8, 36, 96, 34);
      addBox(root, mats.concretePrecast, 34, 96.5, -8, 32, 3.0, 30);
      break;
    }

    case 'lm_phoenix_marketcity':
    case 'lm_lulu_mall': {
      addBox(root, mats.concretePrecast, 0, 10.5, -18, lm.footprintW_m * 0.88, 21, 24);
      addBox(root, mats.sandstoneWarm, -lm.footprintW_m * 0.34, 10.5, 10, 24, 21, 36);
      addBox(root, mats.sandstoneWarm, lm.footprintW_m * 0.34, 10.5, 10, 24, 21, 36);
      addCyl(root, mats.glassCyan, 0, 12.5, 18, 14, 14, 24, 16);
      break;
    }

    case 'lm_kr_puram_bridge': {
      // Iconic A-frame concrete cable-stayed pylon + elevated deck + fanned stay cables
      addBox(root, mats.concretePrecast, 0, 9.5, 0, 164, 2.2, 18);
      addBox(root, mats.graniteDark, -62, 4.5, 0, 8, 9, 14);
      addBox(root, mats.graniteDark, 62, 4.5, 0, 8, 9, 14);
      // Inclined A-frame legs meeting at Y = 44m
      const legL = addBox(root, mats.concretePrecast, 0, 22, -6.5, 3.8, 44, 3.8);
      legL.rotation.x = 0.24;
      const legR = addBox(root, mats.concretePrecast, 0, 22, 6.5, 3.8, 44, 3.8);
      legR.rotation.x = -0.24;
      addBox(root, mats.concretePrecast, 0, 36, 0, 4.0, 14, 4.2);
      const topAnchor = new THREE.Vector3(0, 42, 0);
      for (const sx of [-66, -50, -34, -18, 18, 34, 50, 66]) {
        addCableStaySpan(root, mats.marbleWhite, topAnchor, new THREE.Vector3(sx, 10.8, -7.8));
        addCableStaySpan(root, mats.marbleWhite, topAnchor, new THREE.Vector3(sx, 10.8, 7.8));
      }
      break;
    }

    case 'lm_itpl_whitefield':
    case 'lm_bagmane_tech_park':
    case 'lm_rmz_ecospace': {
      // Multi-tower Grade-A IT park cluster around landscaped courtyard
      addBox(root, mats.graniteCream, 0, 1.5, 0, lm.footprintW_m * 0.92, 3, lm.footprintD_m * 0.92);
      const h1 = lm.height_m;
      const h2 = lm.height_m * 0.85;
      const h3 = lm.height_m * 0.72;
      addBox(root, mats.glassCyan, -42, h1 * 0.5, -20, 38, h1, 34);
      addBox(root, mats.glassDark, 42, h2 * 0.5, -20, 38, h2, 34);
      addBox(root, mats.glassCyan, 0, h3 * 0.5, 28, 52, h3, 28);
      // Skybridge & crown ring
      addBox(root, mats.concretePrecast, 0, h3 * 0.55, -20, 56, 3.5, 8);
      addCyl(root, mats.turfGreen, 0, 3.2, 2, 16, 16, 0.6, 16, false);
      break;
    }

    case 'lm_ecity_infosys':
    default: {
      // Precast corporate software blocks (26-45m VERIFIED) + faceted glass innovation dome
      addBox(root, mats.concretePrecast, -48, 22.5, -16, 48, 45, 36);
      addBox(root, mats.glassCyan, -48, 22.5, -16, 50, 26, 20);
      addBox(root, mats.concretePrecast, 48, 17, -18, 50, 34, 34);
      addBox(root, mats.glassDark, 48, 17, 26, 52, 28, 30);
      addDome(root, mats.glassCyan, -14, 3.0, 26, 22, 12);
      addCyl(root, mats.concretePrecast, -14, 1.5, 26, 24, 25, 3.0, 16);
      break;
    }
  }

  mergeLandmarkByMaterial(root);
  nearGroup.add(root);

  // Mid-LOD silhouette for outer sector ring
  const hlod = new THREE.Mesh(
    new THREE.BoxGeometry(lm.footprintW_m * 0.85, lm.height_m * 0.82, lm.footprintD_m * 0.85),
    mats.concretePrecast
  );
  hlod.position.set(localX, maxY + lm.height_m * 0.41, localZ);
  hlod.rotation.y = yaw;
  midGroup.add(hlod);

  // Build OBB collider spanning the landmark main envelope
  const aabbHalfW = hw * Math.abs(Math.cos(yaw)) + hd * Math.abs(Math.sin(yaw));
  const aabbHalfD = hw * Math.abs(Math.sin(yaw)) + hd * Math.abs(Math.cos(yaw));
  const colliders: BuildingCollider[] = [];

  // KR Puram cable bridge is elevated at +9m above road/rail traffic underneath, so only pillars collide
  if (lm.id === 'lm_kr_puram_bridge') {
    const cosR = Math.cos(yaw);
    const sinR = Math.sin(yaw);
    for (const px of [-62, 0, 62]) {
      const wx = lm.worldX + px * cosR;
      const wz = lm.worldZ - px * sinR;
      colliders.push({
        minX: wx - 6,
        maxX: wx + 6,
        minZ: wz - 8,
        maxZ: wz + 8,
        height: maxY + lm.height_m,
      });
    }
  } else {
    colliders.push({
      minX: lm.worldX - aabbHalfW,
      maxX: lm.worldX + aabbHalfW,
      minZ: lm.worldZ - aabbHalfD,
      maxZ: lm.worldZ + aabbHalfD,
      height: maxY + lm.height_m,
      cx: lm.worldX,
      cz: lm.worldZ,
      halfW: hw,
      halfD: hd,
      rotationY: yaw,
    });
  }

  return { colliders };
}
