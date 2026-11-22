import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WorldPartitionManager } from './GeoJsonWorldPartition';
import {
  COLLECTIBLES,
  DISTRICTS,
  LANDMARK_MARKERS,
  ROAD_SEGMENTS,
  SILK_BOARD_FLYOVER_LOOP,
  WATER_ZONES,
  WORLD_HALF_SIZE,
  getDistrictCenter,
  getGradedTerrainY,
  isPointInWater,
  isPointOnRoad,
} from './bengaluruData';
import { createMetroTrain } from './entities';
import { CityGenerationReport, generateBengaluruCityBlocks } from './cityBlocks';
import { classifyCityZone } from './cityDistricts';
import { buildBengaluruLandmarksAndStations } from './landmarks';
import {
  RoadJunction,
  detectSurfaceRoadJunctions,
  getSampledRoadSpine,
  getSilkBoardFlyoverSpine,
  queryNearestCurvedRoad,
} from './roadGeometry';
import { TextureBundle } from './textures';
import { BuildingCollider, MetroLineId, RoadSegment, WeatherMode } from './types';

export interface TrafficSignalObj {
  x: number;
  z: number;
  nsRed: THREE.Mesh;
  nsYellow: THREE.Mesh;
  nsGreen: THREE.Mesh;
  ewRed: THREE.Mesh;
  ewYellow: THREE.Mesh;
  ewGreen: THREE.Mesh;
}

export interface WorldHandles {
  colliders: BuildingCollider[];
  partition: WorldPartitionManager;
  metroTrainPurple: THREE.Group;
  metroTrainGreen: THREE.Group;
  metroTrainYellow: THREE.Group;
  collectibleMeshes: Map<string, THREE.Group>;
  missionBeacon: THREE.Group;
  navigationLine: THREE.Line;
  trafficSignals: TrafficSignalObj[];
  rainPoints: THREE.Points;
  rainPositions: Float32Array;
  dustPoints: THREE.Points;
  puddles: THREE.Mesh[];
  puddleMat: THREE.MeshPhysicalMaterial;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  roadMaterial: THREE.MeshStandardMaterial;
  streetLampBulbMat: THREE.MeshStandardMaterial;
  windowEmissiveMaterials: THREE.MeshStandardMaterial[];
  waterMeshes: THREE.Mesh[];
  cityStats?: CityGenerationReport;
  rebuildCustomRoads: (extraRoads: RoadSegment[]) => void;
  updateAtmosphere: (
    timeHours: number,
    weather: WeatherMode,
    playerX: number,
    playerZ: number,
    elapsed: number,
    dt: number,
    onThunder?: () => void,
    inPocket?: boolean
  ) => void;
}


function buildStripGeometry(
  leftPts: Array<[number, number, number]>,
  rightPts: Array<[number, number, number]>,
  uLeft: number,
  uRight: number,
  arcLens: number[],
  vScale: number,
  flipWinding = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < leftPts.length; i++) {
    positions.push(leftPts[i][0], leftPts[i][1], leftPts[i][2]);
    positions.push(rightPts[i][0], rightPts[i][1], rightPts[i][2]);
    const v = arcLens[i] / vScale;
    uvs.push(uLeft, v, uRight, v);
    if (i < leftPts.length - 1) {
      const b = i * 2;
      if (flipWinding) {
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      } else {
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function isInsideSurfaceJunction(x: number, z: number, junctions: RoadJunction[], extraPad = 0): boolean {
  for (let i = 0; i < junctions.length; i++) {
    const j = junctions[i];
    if (Math.hypot(x - j.x, z - j.z) <= j.radius + extraPad) return true;
  }
  return false;
}

function buildCurvedRoadCorridor(
  seg: RoadSegment,
  baseMat: THREE.Material,
  junctions: RoadJunction[],
  sidewalkMat: THREE.Material,
  curbMat: THREE.Material,
  medianMat: THREE.Material,
  parapetMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const spine = getSampledRoadSpine(seg);
  const sampled = spine.points;
  const halfW = seg.width * 0.5;
  const isMetro = seg.kind === 'metro';
  const isFlyover = Boolean(seg.elevated && seg.kind === 'flyover');
  const isSurface = !isMetro && !seg.elevated;

  const deckPriorityOffset =
    seg.kind === 'highway' ? 0.072 : seg.kind === 'arterial' ? 0.064 : seg.kind === 'secondary' ? 0.056 : 0.085;

  const leftDeck: Array<[number, number, number]> = [];
  const rightDeck: Array<[number, number, number]> = [];
  const arcLens: number[] = [];

  for (let i = 0; i < sampled.length; i++) {
    const pt = sampled[i];
    let elev = pt.terrainY + deckPriorityOffset;
    if (isFlyover) {
      const ramp = pt.u < 0.14 ? pt.u / 0.14 : pt.u > 0.86 ? (1 - pt.u) / 0.14 : 1;
      elev = pt.terrainY + 0.085 + ramp * 6.8;
    } else if (isMetro) {
      elev = pt.terrainY + (seg.metroStatus === 'under_construction' ? 8.2 : 10.2);
    }
    leftDeck.push([pt.x + pt.nx * halfW, elev, pt.z + pt.nz * halfW]);
    rightDeck.push([pt.x - pt.nx * halfW, elev, pt.z - pt.nz * halfW]);
    arcLens.push(pt.arcLen);
  }

  const deckGeo = buildStripGeometry(leftDeck, rightDeck, 0, 1, arcLens, 22);
  const deckMesh = new THREE.Mesh(deckGeo, baseMat);
  deckMesh.receiveShadow = true;
  if (seg.elevated) deckMesh.castShadow = true;
  group.add(deckMesh);

  // Surface roads get raised granite curbs, tiled sidewalks, and terrain-sealing outer skirts (suppressed at junctions)
  if (isSurface) {
    const curbW = 0.4;
    const swW = seg.kind === 'highway' ? 2.6 : seg.kind === 'arterial' ? 2.4 : 2.0;

    let runPts: Array<{
      x: number;
      z: number;
      nx: number;
      nz: number;
      elev: number;
      arcLen: number;
    }> = [];

    const flushSideRun = () => {
      if (runPts.length < 2) {
        runPts = [];
        return;
      }
      const rArc = runPts.map((p) => p.arcLen);
      for (const side of [1, -1] as const) {
        const curbIn: Array<[number, number, number]> = [];
        const curbOut: Array<[number, number, number]> = [];
        const swIn: Array<[number, number, number]> = [];
        const swOut: Array<[number, number, number]> = [];
        const skirtOut: Array<[number, number, number]> = [];

        for (const p of runPts) {
          const sx = p.nx * side;
          const sz = p.nz * side;
          curbIn.push([p.x + sx * halfW, p.elev + 0.12, p.z + sz * halfW]);
          curbOut.push([p.x + sx * (halfW + curbW), p.elev + 0.12, p.z + sz * (halfW + curbW)]);
          swIn.push([p.x + sx * (halfW + curbW), p.elev + 0.1, p.z + sz * (halfW + curbW)]);
          swOut.push([p.x + sx * (halfW + swW), p.elev + 0.1, p.z + sz * (halfW + swW)]);
          skirtOut.push([p.x + sx * (halfW + swW + 1.15), p.elev - 0.65, p.z + sz * (halfW + swW + 1.15)]);
        }

        const flip = side < 0;
        const curbMesh = new THREE.Mesh(buildStripGeometry(curbIn, curbOut, 0, 0.25, rArc, 8, flip), curbMat);
        curbMesh.receiveShadow = true;
        const swMesh = new THREE.Mesh(buildStripGeometry(swIn, swOut, 0, 1, rArc, 6, flip), sidewalkMat);
        swMesh.receiveShadow = true;
        const skirtMesh = new THREE.Mesh(buildStripGeometry(swOut, skirtOut, 0, 0.5, rArc, 8, flip), curbMat);
        group.add(curbMesh, swMesh, skirtMesh);
      }

      // Divided highways also get a central raised concrete median (gapped cleanly at junctions)
      if (seg.kind === 'highway' && seg.width >= 19) {
        const medL: Array<[number, number, number]> = [];
        const medR: Array<[number, number, number]> = [];
        for (const p of runPts) {
          medL.push([p.x + p.nx * 0.42, p.elev + 0.19, p.z + p.nz * 0.42]);
          medR.push([p.x - p.nx * 0.42, p.elev + 0.19, p.z - p.nz * 0.42]);
        }
        const medMesh = new THREE.Mesh(buildStripGeometry(medL, medR, 0, 1, rArc, 10), medianMat);
        medMesh.receiveShadow = true;
        group.add(medMesh);
      }

      runPts = [];
    };

    for (let i = 0; i < sampled.length; i++) {
      const pt = sampled[i];
      if (isInsideSurfaceJunction(pt.x, pt.z, junctions, 0.6)) {
        flushSideRun();
      } else {
        runPts.push({
          x: pt.x,
          z: pt.z,
          nx: pt.nx,
          nz: pt.nz,
          elev: pt.terrainY + deckPriorityOffset,
          arcLen: pt.arcLen,
        });
      }
    }
    flushSideRun();
  }

  // Elevated flyover & operational metro viaducts get solid concrete box-girder undersides & acoustic crash parapets
  if (isFlyover || (isMetro && seg.metroStatus !== 'under_construction')) {
    for (const side of [1, -1] as const) {
      const railIn: Array<[number, number, number]> = [];
      const railOut: Array<[number, number, number]> = [];
      const wallBot: Array<[number, number, number]> = [];
      for (let i = 0; i < sampled.length; i++) {
        const pt = sampled[i];
        let elev = pt.terrainY + 10.2;
        let railH = 0.72;
        let dropH = 1.05;
        if (isFlyover) {
          const ramp = pt.u < 0.14 ? pt.u / 0.14 : pt.u > 0.86 ? (1 - pt.u) / 0.14 : 1;
          elev = pt.terrainY + 0.085 + ramp * 6.8;
          railH = ramp > 0.05 ? 0.88 : 0.2;
          dropH = 1.15;
        }
        const sx = pt.nx * side;
        const sz = pt.nz * side;
        railIn.push([pt.x + sx * (halfW - 0.1), elev + railH, pt.z + sz * (halfW - 0.1)]);
        railOut.push([pt.x + sx * (halfW + 0.35), elev + railH, pt.z + sz * (halfW + 0.35)]);
        wallBot.push([pt.x + sx * (halfW + 0.35), elev - dropH, pt.z + sz * (halfW + 0.35)]);
      }
      const flip = side < 0;
      const pMat = isMetro ? concreteViaductMatForSeg(baseMat, parapetMat) : parapetMat;
      const topRail = new THREE.Mesh(buildStripGeometry(railIn, railOut, 0, 1, arcLens, 10, flip), pMat);
      const outerWall = new THREE.Mesh(buildStripGeometry(railOut, wallBot, 0, 1, arcLens, 10, flip), pMat);
      topRail.castShadow = true;
      group.add(topRail, outerWall);
    }
  }

  return group;
}

function concreteViaductMatForSeg(_baseMat: THREE.Material, parapetMat: THREE.Material): THREE.Material {
  return parapetMat;
}

function metroColorHex(line?: MetroLineId): number {
  switch (line) {
    case 'green':
      return 0x15803d;
    case 'yellow':
      return 0xca8a04;
    case 'pink':
      return 0xdb2777;
    case 'blue':
      return 0x2563eb;
    default:
      return 0x7e22ce;
  }
}

export function buildBengaluruWorld(
  scene: THREE.Scene,
  textures: TextureBundle
): WorldHandles {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const partition = new WorldPartitionManager();
  partition.setImportCounts(ROAD_SEGMENTS.length, ROAD_SEGMENTS.length + WATER_ZONES.length);

  const colliders: BuildingCollider[] = [];
  const windowEmissiveMaterials: THREE.MeshStandardMaterial[] = [];

  // Lighting Rig (Deccan Sun + Sky/Ground Hemisphere — balanced ACES exposure)
  const hemiLight = new THREE.HemisphereLight(0x9ecbff, 0x3b4938, 0.56);
  hemiLight.position.set(0, 140, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.52);
  sunLight.position.set(110, 160, 80);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 3072;
  sunLight.shadow.mapSize.height = 3072;
  sunLight.shadow.radius = 2.4;
  const d = 175;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 480;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.022;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Graded Bengaluru Terrain Heightfield (224x224 = 24m grid + road corridor leveling + urban/park ground zoning)
  const terrainGeo = new THREE.PlaneGeometry(5400, 5400, 224, 224);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tColors = new Float32Array(tPos.count * 3);

  const cubCenter = getDistrictCenter('cubbon_park');
  const banCenter = getDistrictCenter('bannerghatta');
  const parkCol = new THREE.Color(0x3a6b35);
  const lakeBankCol = new THREE.Color(0x4b7043);
  const commercialPlazaCol = new THREE.Color(0x525761);
  const itCampusCol = new THREE.Color(0x4c5856);
  const residentialYardCol = new THREE.Color(0x58664e);
  const industrialYardCol = new THREE.Color(0x5f5a53);
  const outskirtGreenCol = new THREE.Color(0x48693b);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    tPos.setY(i, getGradedTerrainY(x, z));

    // District & Urban Corridor Ground Zoning
    const dCub = Math.hypot(x - cubCenter.x, z - cubCenter.z);
    const dLal = Math.hypot(x - -85, z - 185);
    const dBan = Math.hypot(x - banCenter.x, z - banCenter.z);
    const inPark = dCub < 115 || dLal < 120 || dBan < 210;

    let nearWater = false;
    for (let wIdx = 0; wIdx < WATER_ZONES.length; wIdx++) {
      const wz = WATER_ZONES[wIdx];
      const nr = Math.hypot((x - wz.x) / (wz.rx * 1.38), (z - wz.z) / (wz.rz * 1.38));
      if (nr < 1.0) {
        nearWater = true;
        break;
      }
    }

    const nearRoadCorridor = !inPark && isPointOnRoad(x, z, 36);
    const zone = classifyCityZone(x, z);

    if (inPark) {
      tmpCol.copy(parkCol);
    } else if (nearWater) {
      tmpCol.copy(lakeBankCol);
    } else if (zone.urbanBlend > 0.45 || nearRoadCorridor) {
      switch (zone.profile.archetype) {
        case 'commercial':
          tmpCol.copy(commercialPlazaCol);
          break;
        case 'it_park':
          tmpCol.copy(itCampusCol);
          break;
        case 'industrial':
          tmpCol.copy(industrialYardCol);
          break;
        case 'residential':
          tmpCol.copy(residentialYardCol);
          break;
        default:
          tmpCol.copy(outskirtGreenCol);
          break;
      }
    } else {
      tmpCol.copy(outskirtGreenCol);
    }

    // Subtle organic spatial modulation across Deccan terrain
    const tintMod = 0.93 + Math.sin(x * 0.017 + z * 0.013) * 0.07;
    tColors[i * 3] = tmpCol.r * tintMod;
    tColors[i * 3 + 1] = tmpCol.g * tintMod;
    tColors[i * 3 + 2] = tmpCol.b * tintMod;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
  terrainGeo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.terrainDetail,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(terrainGeo, groundMat);
  ground.receiveShadow = true;
  worldGroup.add(ground);

  // District urban ground zoning is handled cleanly by graded terrain vertex colors and per-building plinth aprons.

  // Real Georeferenced GeoJSON Curved Road & 5-Line Namma Metro Network + Junction Aprons
  const surfaceJunctions = detectSurfaceRoadJunctions(ROAD_SEGMENTS);

  const roadMaterial = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const highwayRoadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltHighway,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.76,
    metalness: 0.07,
    side: THREE.DoubleSide,
  });
  const secondaryRoadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltSecondary,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.8,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const junctionRoadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltJunction,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.78,
    metalness: 0.06,
  });
  const sidewalkSurfaceMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    normalMap: textures.sidewalkNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.86,
    metalness: 0.03,
  });
  const curbConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.82,
    metalness: 0.05,
  });
  const medianConcreteMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.76,
    metalness: 0.06,
  });
  const concreteViaductMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.78,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const flyoverMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.8,
    metalness: 0.08,
  });
  const railSteelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.88 });
  const rampRoadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltRamp,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.76,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const bearingPadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.2 });
  const formworkSteelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.52, metalness: 0.55 });
  const bmrclBarricadeBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.62, metalness: 0.18 });
  const bmrclBarricadeYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
  const thirdRailMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.75 });

  const renderRoadList = (list: RoadSegment[], targetGroup: THREE.Group) => {
    list.forEach((seg) => {
      if (seg.points.length < 2) return;
      if (seg.kind === 'metro') {
        const isUnderConst = seg.metroStatus === 'under_construction';
        const colHex = metroColorHex(seg.metroLine);
        const lineTrimMat = new THREE.MeshStandardMaterial({
          color: isUnderConst ? 0x334155 : colHex,
          roughness: 0.45,
          metalness: 0.22,
        });

        const deckMat = concreteViaductMat;
        targetGroup.add(
          buildCurvedRoadCorridor(
            seg,
            deckMat,
            surfaceJunctions,
            sidewalkSurfaceMat,
            curbConcreteMat,
            medianConcreteMat,
            flyoverMat
          )
        );

        const curve = new THREE.CatmullRomCurve3(
          seg.points.map((p) => new THREE.Vector3(p.x, getGradedTerrainY(p.x, p.z), p.z))
        );
        const curveLen = curve.getLength();
        const elevH = isUnderConst ? 8.2 : 10.2;
        const count = Math.max(8, Math.floor(curveLen / 58));
        for (let i = 0; i <= count; i++) {
          const u = i / count;
          const pt = curve.getPointAt(u);
          const tan = curve.getTangentAt(u);
          const yaw = Math.atan2(tan.x, tan.z);

          const pierGroup = new THREE.Group();
          pierGroup.position.set(pt.x, pt.y, pt.z);
          pierGroup.rotation.y = yaw;
          const pierConcrete = flyoverMat;
          const footingMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.75, 2.9), concreteViaductMat);
          footingMesh.position.y = 0.375;
          const colMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.92, 1.16, elevH - 1.0, 10),
            pierConcrete
          );
          colMesh.position.y = (elevH - 1.0) * 0.5 + 0.35;
          colMesh.castShadow = true;
          const capNeck = new THREE.Mesh(new THREE.BoxGeometry(seg.width * 0.65, 0.6, 2.1), pierConcrete);
          capNeck.position.y = elevH - 1.25;
          const capMesh = new THREE.Mesh(new THREE.BoxGeometry(seg.width + 0.9, 0.85, 2.3), concreteViaductMat);
          capMesh.position.y = elevH - 0.55;
          // Elastomeric bearing pads between pier crosshead and viaduct deck
          const bearingL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 1.2), bearingPadMat);
          bearingL.position.set(-seg.width * 0.26, elevH - 0.04, 0);
          const bearingR = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 1.2), bearingPadMat);
          bearingR.position.set(seg.width * 0.26, elevH - 0.04, 0);
          const trimMesh = new THREE.Mesh(
            new THREE.BoxGeometry(seg.width + 1.05, 0.34, 2.38),
            isUnderConst ? formworkSteelMat : lineTrimMat
          );
          trimMesh.position.y = elevH + 0.06;
          pierGroup.add(footingMesh, colMesh, capNeck, capMesh, bearingL, bearingR, trimMesh);

          if (isUnderConst) {
            // BMRCL construction-blue steel safety barricades + yellow hazard cap around pier base
            for (const sideZ of [-1.85, 1.85]) {
              const barBody = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.25, 0.22), bmrclBarricadeBlueMat);
              barBody.position.set(0, 0.625, sideZ);
              const barStripe = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.16, 0.24), bmrclBarricadeYellowMat);
              barStripe.position.set(0, 1.18, sideZ);
              pierGroup.add(barBody, barStripe);
            }
          }
          targetGroup.add(pierGroup);
          partition.registerObject(pt.x, pt.z, pierGroup, 'medium');
          colliders.push({
            minX: pt.x - 1.85,
            maxX: pt.x + 1.85,
            minZ: pt.z - 1.85,
            maxZ: pt.z + 1.85,
            height: pt.y + elevH + 0.6,
            cx: pt.x,
            cz: pt.z,
            halfW: 1.35,
            halfD: 1.35,
            rotationY: yaw,
          });
        }

        if (!isUnderConst) {
          // 3D Concrete Sleepers + Twin Steel Rails + Third-Rail Power Bar
          const sleeperSpacing = 4.6;
          const sleeperCount = Math.max(16, Math.floor(curveLen / sleeperSpacing));
          const sleeperGeo = new THREE.BoxGeometry(3.4, 0.14, 0.42);
          const railStepLen = curveLen / Math.max(24, Math.floor(curveLen / 10));
          const railCount = Math.max(24, Math.floor(curveLen / 10));
          const railSegGeo = new THREE.BoxGeometry(0.14, 0.18, railStepLen + 0.25);

          const sleepersInst = new THREE.InstancedMesh(sleeperGeo, concreteViaductMat, sleeperCount + 1);
          const railsInst = new THREE.InstancedMesh(railSegGeo, railSteelMat, (railCount + 1) * 2);
          const thirdRailInst = new THREE.InstancedMesh(railSegGeo, thirdRailMat, railCount + 1);
          const mDummy = new THREE.Object3D();

          for (let s = 0; s <= sleeperCount; s++) {
            const u = s / sleeperCount;
            const pt = curve.getPointAt(u);
            const tan = curve.getTangentAt(u);
            mDummy.position.set(pt.x, pt.y + elevH + 0.07, pt.z);
            mDummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
            mDummy.scale.set(1, 1, 1);
            mDummy.updateMatrix();
            sleepersInst.setMatrixAt(s, mDummy.matrix);
          }
          sleepersInst.instanceMatrix.needsUpdate = true;
          sleepersInst.computeBoundingSphere();

          let rIdx = 0;
          let trIdx = 0;
          for (let r = 0; r <= railCount; r++) {
            const u = r / railCount;
            const pt = curve.getPointAt(u);
            const tan = curve.getTangentAt(u);
            const nx = -tan.z;
            const nz = tan.x;
            const nLen = Math.hypot(nx, nz) || 1;
            const ryaw = Math.atan2(tan.x, tan.z);
            for (const side of [-1.05, 1.05]) {
              mDummy.position.set(pt.x + (nx / nLen) * side, pt.y + elevH + 0.2, pt.z + (nz / nLen) * side);
              mDummy.rotation.set(0, ryaw, 0);
              mDummy.scale.set(1, 1, 1);
              mDummy.updateMatrix();
              railsInst.setMatrixAt(rIdx++, mDummy.matrix);
            }
            mDummy.position.set(pt.x + (nx / nLen) * 1.62, pt.y + elevH + 0.24, pt.z + (nz / nLen) * 1.62);
            mDummy.rotation.set(0, ryaw, 0);
            mDummy.scale.set(1, 1, 1);
            mDummy.updateMatrix();
            thirdRailInst.setMatrixAt(trIdx++, mDummy.matrix);
          }
          railsInst.count = rIdx;
          railsInst.instanceMatrix.needsUpdate = true;
          railsInst.computeBoundingSphere();
          thirdRailInst.count = trIdx;
          thirdRailInst.instanceMatrix.needsUpdate = true;
          thirdRailInst.computeBoundingSphere();
          targetGroup.add(sleepersInst, railsInst, thirdRailInst);
        }
      } else {
        const chosenMat =
          seg.elevated && seg.kind === 'flyover'
            ? rampRoadMat
            : seg.kind === 'highway'
            ? highwayRoadMat
            : seg.kind === 'secondary'
            ? secondaryRoadMat
            : roadMaterial;
        targetGroup.add(
          buildCurvedRoadCorridor(
            seg,
            chosenMat,
            surfaceJunctions,
            sidewalkSurfaceMat,
            curbConcreteMat,
            medianConcreteMat,
            flyoverMat
          )
        );
        if (seg.elevated && seg.kind === 'flyover') {
          const spine = getSampledRoadSpine(seg);
          const step = Math.max(1, Math.floor(spine.points.length / 16));
          for (let i = step; i < spine.points.length - step; i += step) {
            const pt = spine.points[i];
            const ramp = pt.u < 0.14 ? pt.u / 0.14 : pt.u > 0.86 ? (1 - pt.u) / 0.14 : 1;
            const h = Math.max(0.5, ramp * 6.8);
            const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.15, h, 10), flyoverMat);
            pier.position.set(pt.x, pt.terrainY + h * 0.5, pt.z);
            const cap = new THREE.Mesh(new THREE.BoxGeometry(seg.width * 0.92, 0.7, 2.0), concreteViaductMat);
            cap.position.set(pt.x, pt.terrainY + h - 0.35, pt.z);
            cap.rotation.y = Math.atan2(pt.tx, pt.tz);
            targetGroup.add(pier, cap);
            partition.registerObject(pt.x, pt.z, pier, 'medium');
            colliders.push({
              minX: pt.x - 1.25,
              maxX: pt.x + 1.25,
              minZ: pt.z - 1.25,
              maxZ: pt.z + 1.25,
              height: pt.terrainY + h,
              cx: pt.x,
              cz: pt.z,
              halfW: 1.15,
              halfD: 1.15,
            });
          }
        }
      }
    });
  };

  renderRoadList(ROAD_SEGMENTS, worldGroup);

  // Clean Intersection Aprons + Road-Aligned Crosswalks, Directional Arrows & Stop Lines
  const stopLineMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const zebraMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const laneArrowMat = new THREE.MeshStandardMaterial({
    map: textures.laneArrow,
    transparent: true,
    alphaTest: 0.1,
    depthWrite: false,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const islandMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });

  surfaceJunctions.forEach((j) => {
    const jY = getGradedTerrainY(j.x, j.z);
    // Solid cylindrical intersection apron sitting cleanly above all incoming road decks (y = jY + 0.080)
    const apron = new THREE.Mesh(
      new THREE.CylinderGeometry(j.radius, j.radius + 0.7, 0.32, 20),
      junctionRoadMat
    );
    apron.position.set(j.x, jY + 0.08 - 0.16, j.z);
    apron.receiveShadow = true;
    worldGroup.add(apron);

    // Painted central yellow junction ring for large multi-arm hubs
    if (j.arms.length >= 4) {
      const centerRing = new THREE.Mesh(
        new THREE.RingGeometry(2.6, 3.05, 24),
        new THREE.MeshStandardMaterial({
          color: 0xeab308,
          roughness: 0.65,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      centerRing.rotation.x = -Math.PI / 2;
      centerRing.position.set(j.x, jY + 0.095, j.z);
      worldGroup.add(centerRing);
      const centerDot = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.16, 12), islandMat);
      centerDot.position.set(j.x, jY + 0.08, j.z);
      worldGroup.add(centerDot);
    }

    // Road-aligned zebra crosswalks, stop lines & directional lane arrows on every incoming junction arm
    j.arms.forEach((arm) => {
      const yaw = Math.atan2(arm.dirX, arm.dirZ);
      const nx = -arm.dirZ;
      const nz = arm.dirX;
      const crossDist = j.radius + 0.6;
      const cx = j.x + arm.dirX * crossDist;
      const cz = j.z + arm.dirZ * crossDist;
      const cY = getGradedTerrainY(cx, cz) + 0.095;

      // Stop bar aligned perpendicular to arm direction
      const stopW = Math.min(arm.halfW * 0.85, 7.5);
      const stopBar = new THREE.Mesh(new THREE.PlaneGeometry(stopW, 0.55), stopLineMat);
      stopBar.rotation.order = 'YXZ';
      stopBar.rotation.y = yaw;
      stopBar.rotation.x = -Math.PI / 2;
      stopBar.position.set(
        j.x + arm.dirX * (crossDist + 2.7) + nx * (arm.halfW * 0.42),
        cY,
        j.z + arm.dirZ * (crossDist + 2.7) + nz * (arm.halfW * 0.42)
      );
      worldGroup.add(stopBar);

      // White directional lane arrow pointing into the intersection ahead of stop bar
      const arrowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 3.6), laneArrowMat);
      arrowPlane.rotation.order = 'YXZ';
      arrowPlane.rotation.y = yaw + Math.PI;
      arrowPlane.rotation.x = -Math.PI / 2;
      const ax = j.x + arm.dirX * (crossDist + 7.2) + nx * (arm.halfW * 0.42);
      const az = j.z + arm.dirZ * (crossDist + 7.2) + nz * (arm.halfW * 0.42);
      arrowPlane.position.set(ax, getGradedTerrainY(ax, az) + 0.095, az);
      worldGroup.add(arrowPlane);

      // Zebra crosswalk stripes spanning incoming road width
      const stripeCount = Math.max(3, Math.floor(arm.halfW / 1.8));
      for (let s = -stripeCount; s <= stripeCount; s++) {
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 3.2), zebraMat);
        stripe.rotation.order = 'YXZ';
        stripe.rotation.y = yaw;
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(cx + nx * (s * 1.65), cY, cz + nz * (s * 1.65));
        worldGroup.add(stripe);
      }
    });
  });

  // Silk Board Multi-Level ORR Elevated Flyover Ramp + Box-Girder Deck + Jersey Crash Parapets + Parapet LEDs
  (() => {
    const sbGroup = new THREE.Group();
    const { points: sampled } = getSilkBoardFlyoverSpine(SILK_BOARD_FLYOVER_LOOP);
    const halfW = 5.4;
    const deckL: Array<[number, number, number]> = [];
    const deckR: Array<[number, number, number]> = [];
    const arcLens: number[] = [];
    const railLIn: Array<[number, number, number]> = [];
    const railLOut: Array<[number, number, number]> = [];
    const railLBot: Array<[number, number, number]> = [];
    const railRIn: Array<[number, number, number]> = [];
    const railROut: Array<[number, number, number]> = [];
    const railRBot: Array<[number, number, number]> = [];
    const flyLampSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];

    for (let i = 0; i < sampled.length; i++) {
      const curr = sampled[i];
      const ramp = curr.u < 0.22 ? curr.u / 0.22 : curr.u > 0.78 ? (1 - curr.u) / 0.22 : 1;
      const elev = curr.terrainY + 0.08 + ramp * 5.6;
      const railH = ramp > 0.05 ? 0.85 : 0.2;

      deckL.push([curr.x + curr.nx * halfW, elev, curr.z + curr.nz * halfW]);
      deckR.push([curr.x - curr.nx * halfW, elev, curr.z - curr.nz * halfW]);
      arcLens.push(curr.arcLen);

      railLIn.push([curr.x + curr.nx * (halfW - 0.1), elev + railH, curr.z + curr.nz * (halfW - 0.1)]);
      railLOut.push([curr.x + curr.nx * (halfW + 0.34), elev + railH, curr.z + curr.nz * (halfW + 0.34)]);
      railLBot.push([curr.x + curr.nx * (halfW + 0.34), elev - 1.05, curr.z + curr.nz * (halfW + 0.34)]);

      railRIn.push([curr.x - curr.nx * (halfW - 0.1), elev + railH, curr.z - curr.nz * (halfW - 0.1)]);
      railROut.push([curr.x - curr.nx * (halfW + 0.34), elev + railH, curr.z - curr.nz * (halfW + 0.34)]);
      railRBot.push([curr.x - curr.nx * (halfW + 0.34), elev - 1.05, curr.z - curr.nz * (halfW + 0.34)]);

      if (i > 1 && i < sampled.length - 2 && i % 4 === 0) {
        const pierH = Math.max(0.6, ramp * 5.6);
        const pCol = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, pierH, 10), flyoverMat);
        pCol.position.set(curr.x, elev - pierH * 0.5, curr.z);
        const pCap = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.9, 0.65, 1.8), concreteViaductMat);
        pCap.position.set(curr.x, elev - 0.35, curr.z);
        pCap.rotation.y = Math.atan2(curr.tx, curr.tz);
        const pBearing = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.2, 0.2, 1.1), bearingPadMat);
        pBearing.position.set(curr.x, elev - 0.06, curr.z);
        pBearing.rotation.y = pCap.rotation.y;
        sbGroup.add(pCol, pCap, pBearing);
      }
      if (ramp > 0.25 && i % 6 === 0) {
        flyLampSpots.push({
          x: curr.x + curr.nx * (halfW + 0.18),
          y: elev + railH,
          z: curr.z + curr.nz * (halfW + 0.18),
          yaw: Math.atan2(-curr.nx, -curr.nz),
        });
      }
    }

    const deck = new THREE.Mesh(buildStripGeometry(deckL, deckR, 0, 1, arcLens, 20), rampRoadMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    const pRailL = new THREE.Mesh(buildStripGeometry(railLIn, railLOut, 0, 1, arcLens, 10, false), flyoverMat);
    const pWallL = new THREE.Mesh(buildStripGeometry(railLOut, railLBot, 0, 1, arcLens, 10, false), flyoverMat);
    const pRailR = new THREE.Mesh(buildStripGeometry(railRIn, railROut, 0, 1, arcLens, 10, true), flyoverMat);
    const pWallR = new THREE.Mesh(buildStripGeometry(railROut, railRBot, 0, 1, arcLens, 10, true), flyoverMat);
    sbGroup.add(deck, pRailL, pWallL, pRailR, pWallR);

    if (flyLampSpots.length > 0) {
      const fPoleGeo = new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6);
      fPoleGeo.translate(0, 2.1, 0);
      const fPoleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.75 });
      const fInst = new THREE.InstancedMesh(fPoleGeo, fPoleMat, flyLampSpots.length);
      const fDum = new THREE.Object3D();
      flyLampSpots.forEach((fl, idx) => {
        fDum.position.set(fl.x, fl.y, fl.z);
        fDum.rotation.set(0, fl.yaw, 0);
        fDum.scale.set(1, 1, 1);
        fDum.updateMatrix();
        fInst.setMatrixAt(idx, fDum.matrix);
      });
      fInst.instanceMatrix.needsUpdate = true;
      fInst.computeBoundingSphere();
      sbGroup.add(fInst);
    }

    const sb = getDistrictCenter('silk_board');
    const sbY = getGradedTerrainY(sb.x, sb.z);
    const gantryPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 9.5, 8), flyoverMat);
    gantryPostL.position.set(sb.x - 16, sbY + 4.75, sb.z - 12);
    const gantryPostR = gantryPostL.clone();
    gantryPostR.position.set(sb.x - 2, sbY + 4.75, sb.z - 18);
    const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(16, 0.42, 0.42), flyoverMat);
    gantryBeam.position.set(sb.x - 9, sbY + 9.2, sb.z - 15);
    gantryBeam.rotation.y = -0.38;
    const gantryBoard = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 2.8, 0.24),
      new THREE.MeshStandardMaterial({ map: textures.silkBoardGantry, roughness: 0.32 })
    );
    gantryBoard.position.set(sb.x - 9, sbY + 8.4, sb.z - 14.8);
    gantryBoard.rotation.y = -0.38;
    sbGroup.add(gantryPostL, gantryPostR, gantryBeam, gantryBoard);

    worldGroup.add(sbGroup);
    partition.registerObject(sb.x, sb.z, sbGroup, 'medium');
  })();

  const customRoadsGroup = new THREE.Group();
  worldGroup.add(customRoadsGroup);
  const rebuildCustomRoads = (extraRoads: RoadSegment[]) => {
    while (customRoadsGroup.children.length > 0) {
      customRoadsGroup.remove(customRoadsGroup.children[0]);
    }
    renderRoadList(extraRoads, customRoadsGroup);
  };

  // Reflective Rain Puddles on Central & South Roads
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    roughness: 0.04,
    metalness: 0.15,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const puddles: THREE.Mesh[] = [];
  const mg = getDistrictCenter('mg_road');
  const ind = getDistrictCenter('indiranagar');
  const kor = getDistrictCenter('koramangala');
  const sb = getDistrictCenter('silk_board');
  const krm = getDistrictCenter('kr_market');
  [
    [mg.x + 8, mg.z + 4, 4.4],
    [mg.x - 16, mg.z + 2, 3.8],
    [ind.x - 10, ind.z + 5, 4.6],
    [kor.x + 6, kor.z - 8, 4.8],
    [sb.x - 8, sb.z + 6, 5.2],
    [krm.x + 12, krm.z - 6, 4.1],
  ].forEach(([px, pz, pr]) => {
    const pGeo = new THREE.CircleGeometry(pr, 16);
    pGeo.rotateX(-Math.PI / 2);
    const pMesh = new THREE.Mesh(pGeo, puddleMat);
    pMesh.position.set(px, getGradedTerrainY(px, pz) + 0.088, pz);
    worldGroup.add(pMesh);
    puddles.push(pMesh);
  });

  // Animated Operational 5-Car Metro Trains (Purple, Green & Yellow)
  const metroTrainPurple = createMetroTrain(0x7e22ce);
  const metroTrainGreen = createMetroTrain(0x16a34a);
  const metroTrainYellow = createMetroTrain(0xeab308);
  worldGroup.add(metroTrainPurple, metroTrainGreen, metroTrainYellow);

  // Build All 15 Famous Landmarks + 29 Metro Stations + 8 Rail/Bus Hubs
  buildBengaluruLandmarksAndStations(worldGroup, colliders, textures, partition);

  // Real Bengaluru Lakes (6 Lakes inside sculpted basins + stone retaining banks)
  const waterMeshes: THREE.Mesh[] = [];
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.84,
  });
  WATER_ZONES.forEach((wz) => {
    const lakeY = getGradedTerrainY(wz.x, wz.z) + 0.16;
    const geo = new THREE.CircleGeometry(1, 32);
    geo.rotateX(-Math.PI / 2);
    geo.scale(wz.rx, 1, wz.rz);
    const lake = new THREE.Mesh(geo, waterMat);
    lake.position.set(wz.x, lakeY, wz.z);
    worldGroup.add(lake);
    waterMeshes.push(lake);
  });

  // Phase 2 Bengaluru City Generation: District Archetypes, Road-Aligned Corridors, Multi-Row Blocks, HLOD & Terrain Zoning
  const generatedCity = generateBengaluruCityBlocks(
    worldGroup,
    colliders,
    partition,
    textures,
    surfaceJunctions,
    windowEmissiveMaterials
  );

  // Authentic Bengaluru Street Props: Darshinis, ATMs, Park Benches, Construction Zones, Power Poles
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 });
  const binMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 });

  const nudgeOffRoad = (px: number, pz: number, clearance = 2.0, maxPush = 18): { x: number; z: number; yaw: number } => {
    const near = queryNearestCurvedRoad(px, pz, ROAD_SEGMENTS, false);
    if (!near) return { x: px, z: pz, yaw: 0 };
    const roadYaw = Math.atan2(near.closestX - px, near.closestZ - pz);
    if (near.dist >= near.halfWidth + clearance) return { x: px, z: pz, yaw: roadYaw };
    const side = (px - near.closestX) * near.normalX + (pz - near.closestZ) * near.normalZ >= 0 ? 1 : -1;
    const pushDist = Math.min(near.dist + maxPush, near.halfWidth + clearance);
    const nx = near.closestX + near.normalX * side * pushDist;
    const nz = near.closestZ + near.normalZ * side * pushDist;
    return { x: nx, z: nz, yaw: Math.atan2(near.closestX - nx, near.closestZ - nz) };
  };

  LANDMARK_MARKERS.forEach((lm) => {
    const pos = nudgeOffRoad(lm.x, lm.z, 2.2, 5.2);
    const ly = getGradedTerrainY(pos.x, pos.z);
    if (lm.type === 'darshini') {
      const stall = new THREE.Group();
      stall.position.set(pos.x, ly, pos.z);
      stall.rotation.y = pos.yaw;
      const counter = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.15, 2.4), woodMat);
      counter.position.y = 0.58;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.3, 3.2), new THREE.MeshStandardMaterial({ color: 0xb91c1c }));
      roof.position.y = 3.2;
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(4.8, 1.4, 0.15),
        new THREE.MeshStandardMaterial({ map: textures.darshiniSign, emissive: 0x78350f, emissiveIntensity: 0.3 })
      );
      sign.position.set(0, 2.5, 1.55);
      [-2.3, 2.3].forEach((px) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6), poleMat);
        post.position.set(px, 1.6, 1.2);
        stall.add(post);
      });
      stall.add(counter, roof, sign);
      worldGroup.add(stall);
      partition.registerObject(pos.x, pos.z, stall, 'high');
    } else if (lm.type === 'atm') {
      const kiosk = new THREE.Group();
      kiosk.position.set(pos.x, ly, pos.z);
      kiosk.rotation.y = pos.yaw;
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.9, 2.2), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }));
      box.position.y = 1.45;
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.7, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x38bdf8, emissiveIntensity: 0.9 })
      );
      screen.position.set(0, 1.55, 1.11);
      kiosk.add(box, screen);
      worldGroup.add(kiosk);
      partition.registerObject(pos.x, pos.z, kiosk, 'high');
    } else if (lm.type === 'bench') {
      const bench = new THREE.Group();
      bench.position.set(pos.x, ly, pos.z);
      bench.rotation.y = pos.yaw;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.65), woodMat);
      seat.position.y = 0.5;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 0.12), woodMat);
      back.position.set(0, 0.85, -0.28);
      bench.add(seat, back);
      worldGroup.add(bench);
      partition.registerObject(pos.x, pos.z, bench, 'high');
    }
  });

  // Roadside Bins & Silk Board Construction Barriers (snapped to sidewalks)
  [
    [mg.x + 14, mg.z + 10],
    [ind.x - 14, ind.z + 12],
    [kor.x + 10, kor.z - 12],
    [krm.x + 8, krm.z + 10],
  ].forEach(([bx, bz]) => {
    const pos = nudgeOffRoad(bx, bz, 1.4, 16);
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.95, 10), binMat);
    bin.position.set(pos.x, getGradedTerrainY(pos.x, pos.z) + 0.48, pos.z);
    worldGroup.add(bin);
    partition.registerObject(pos.x, pos.z, bin, 'high');
  });

  const barrierMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
  for (let c = 0; c < 4; c++) {
    const pos = nudgeOffRoad(sb.x - 12 + c * 4.5, sb.z + 14, 1.2, 14);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.95, 0.45), barrierMat);
    bar.position.set(pos.x, getGradedTerrainY(pos.x, pos.z) + 0.48, pos.z);
    bar.rotation.y = pos.yaw;
    worldGroup.add(bar);
    partition.registerObject(pos.x, pos.z, bar, 'high');
  }

  // Overhead Electric Poles & Power Cables along Indiranagar sidewalk edge
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
  const poleCoords = [0, 1, 2, 3, 4].map((i) => nudgeOffRoad(ind.x - 60 + i * 32, ind.z - 22, 1.8, 16));
  poleCoords.forEach((p, i) => {
    const py = getGradedTerrainY(p.x, p.z);
    const ePole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 8.2, 8), poleMat);
    ePole.position.set(p.x, py + 4.1, p.z);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.12), poleMat);
    arm.position.set(p.x, py + 7.9, p.z);
    worldGroup.add(ePole, arm);
    partition.registerObject(p.x, p.z, ePole, 'high');
    if (i < poleCoords.length - 1) {
      const next = poleCoords[i + 1];
      const ny = getGradedTerrainY(next.x, next.z);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(p.x, py + 7.8, p.z),
        new THREE.Vector3((p.x + next.x) * 0.5, (py + ny) * 0.5 + 6.8, (p.z + next.z) * 0.5),
        new THREE.Vector3(next.x, ny + 7.8, next.z),
      ]);
      const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(10)), wireMat);
      worldGroup.add(wire);
      partition.registerObject(p.x, p.z, wire, 'high');
    }
  });

  // Traffic Signals & Police Podiums placed safely at Junction Corners outside road asphalt
  const trafficSignals: TrafficSignalObj[] = [];
  const signalDistricts: Array<typeof DISTRICTS[number]['id']> = [
    'mg_road',
    'brigade_road',
    'indiranagar',
    'koramangala',
    'silk_board',
    'kr_market',
    'majestic',
    'hebbal',
  ];
  const podiumBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
  const podiumWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });

  signalDistricts.forEach((dId) => {
    const c = getDistrictCenter(dId);
    // Snap to closest surface junction if nearby so signal aligns with intersection geometry
    let jx = c.x;
    let jz = c.z;
    let cornerDist = 13.5;
    let bestJ: RoadJunction | null = null;
    let bestJDist = Infinity;
    for (const j of surfaceJunctions) {
      const dj = Math.hypot(j.x - c.x, j.z - c.z);
      if (dj < 95 && dj < bestJDist) {
        bestJDist = dj;
        bestJ = j;
      }
    }
    if (bestJ) {
      jx = bestJ.x;
      jz = bestJ.z;
      cornerDist = bestJ.maxHalfW + 1.8;
    }

    const postSpot = nudgeOffRoad(jx + cornerDist * 0.72, jz + cornerDist * 0.72, 1.5, 14);
    const iy = getGradedTerrainY(postSpot.x, postSpot.z);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6.4, 8), poleMat);
    post.position.set(postSpot.x, iy + 3.2, postSpot.z);
    // Horizontal cantilever mast arm pointing toward junction center
    const toCenterX = jx - postSpot.x;
    const toCenterZ = jz - postSpot.z;
    const armLen = Math.min(4.6, Math.max(2.2, Math.hypot(toCenterX, toCenterZ) * 0.35));
    const armYaw = Math.atan2(toCenterX, toCenterZ);
    const mastArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, armLen), poleMat);
    mastArm.rotation.y = armYaw;
    mastArm.position.set(
      postSpot.x + Math.sin(armYaw) * armLen * 0.45,
      iy + 6.25,
      postSpot.z + Math.cos(armYaw) * armLen * 0.45
    );
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.35, 1.18), poleMat);
    box.position.set(postSpot.x, iy + 6.3, postSpot.z);
    const visorCap = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.16, 1.32), poleMat);
    visorCap.position.set(postSpot.x, iy + 7.52, postSpot.z);
    worldGroup.add(post, mastArm, box, visorCap);

    const makeBulb = (col: number, ox: number, oy: number, oz: number) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.15 })
      );
      m.position.set(postSpot.x + ox, iy + 6.3 + oy, postSpot.z + oz);
      worldGroup.add(m);
      return m;
    };
    trafficSignals.push({
      x: jx,
      z: jz,
      nsRed: makeBulb(0xef4444, 0, 0.62, -0.6),
      nsYellow: makeBulb(0xf59e0b, 0, 0, -0.6),
      nsGreen: makeBulb(0x22c55e, 0, -0.62, -0.6),
      ewRed: makeBulb(0xef4444, -0.6, 0.62, 0),
      ewYellow: makeBulb(0xf59e0b, -0.6, 0, 0),
      ewGreen: makeBulb(0x22c55e, -0.6, -0.62, 0),
    });

    // Bengaluru Traffic Police Junction Podium on opposite safe sidewalk corner
    const podSpot = nudgeOffRoad(jx - cornerDist * 0.72, jz - cornerDist * 0.72, 1.8, 14);
    const py = getGradedTerrainY(podSpot.x, podSpot.z);
    const podiumBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.42, 12), podiumBlueMat);
    podiumBase.position.set(podSpot.x, py + 0.21, podSpot.z);
    const podiumTrim = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.14, 0.14, 12), podiumWhiteMat);
    podiumTrim.position.set(podSpot.x, py + 0.36, podSpot.z);
    const podiumCanopyPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.7, 6), poleMat);
    podiumCanopyPole.position.set(podSpot.x, py + 1.55, podSpot.z);
    const podiumUmbrella = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.45, 10), podiumBlueMat);
    podiumUmbrella.position.set(podSpot.x, py + 2.95, podSpot.z);
    worldGroup.add(podiumBase, podiumTrim, podiumCanopyPole, podiumUmbrella);
  });

  // Kannada Directional Road Gantry Signs aligned perpendicular to true curved roads
  const gantryMat = new THREE.MeshStandardMaterial({ map: textures.kannadaRoadSign, roughness: 0.35 });
  const gantryDistricts: Array<typeof DISTRICTS[number]['id']> = [
    'mg_road',
    'indiranagar',
    'koramangala',
    'silk_board',
    'hebbal',
    'majestic',
  ];
  gantryDistricts.forEach((dId) => {
    const c = getDistrictCenter(dId);
    const near = queryNearestCurvedRoad(c.x, c.z, ROAD_SEGMENTS, false);
    const gx = near ? near.closestX + near.tangentX * 24 : c.x + 15;
    const gz = near ? near.closestZ + near.tangentZ * 24 : c.z - 16;
    const span = near ? near.halfWidth * 2 + 2.2 : 14.4;
    const yaw = near ? Math.atan2(near.tangentX, near.tangentZ) : 0;
    const iy = getGradedTerrainY(gx, gz);
    const gantry = new THREE.Group();
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 7.2, 8), poleMat);
    postL.position.set(-span * 0.5, 3.6, 0);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 7.2, 8), poleMat);
    postR.position.set(span * 0.5, 3.6, 0);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.35, 0.35), poleMat);
    beam.position.set(0, 7.0, 0);
    const board = new THREE.Mesh(new THREE.BoxGeometry(Math.min(10.5, span * 0.65), 2.2, 0.22), gantryMat);
    board.position.set(0, 6.2, 0.2);
    gantry.add(postL, postR, beam, board);
    gantry.position.set(gx, iy, gz);
    gantry.rotation.y = yaw;
    worldGroup.add(gantry);
    partition.registerObject(gx, gz, gantry, 'medium');
  });

  // Multi-Species Instanced Bengaluru Trees (Rain Trees, Gulmohar Blossoms, Royal Palms, Shrubs & Grass Tufts)
  const mergeGeoParts = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const normalized = parts.map((p) => {
      const g = p.index ? p.toNonIndexed() : p.clone();
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName);
        }
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      p.dispose();
      return g;
    });
    const merged = BufferGeometryUtils.mergeGeometries(normalized, false);
    normalized.forEach((g) => g.dispose());
    return merged ?? new THREE.BoxGeometry(1, 1, 1);
  };

  // Rain Tree & Gulmohar Trunk: root flare + main stem + 4 asymmetric diverging canopy limbs
  const trunkParts: THREE.BufferGeometry[] = [];
  const rootFlare = new THREE.CylinderGeometry(0.46, 0.72, 1.15, 7);
  rootFlare.translate(0, 0.57, 0);
  trunkParts.push(rootFlare);
  const mainStem = new THREE.CylinderGeometry(0.26, 0.48, 3.85, 8);
  mainStem.translate(0, 2.35, 0);
  trunkParts.push(mainStem);
  [
    { rx: 0.42, rz: -0.38, ox: 0.55, oy: 4.3, oz: 0.52, len: 2.35, r1: 0.12, r2: 0.22 },
    { rx: -0.36, rz: 0.44, ox: -0.62, oy: 4.4, oz: -0.45, len: 2.45, r1: 0.11, r2: 0.22 },
    { rx: 0.34, rz: 0.48, ox: -0.58, oy: 4.1, oz: 0.42, len: 2.1, r1: 0.1, r2: 0.19 },
    { rx: -0.44, rz: -0.32, ox: 0.46, oy: 4.5, oz: -0.58, len: 2.2, r1: 0.11, r2: 0.2 },
  ].forEach((b) => {
    const limb = new THREE.CylinderGeometry(b.r1, b.r2, b.len, 6);
    limb.rotateX(b.rx);
    limb.rotateZ(b.rz);
    limb.translate(b.ox, b.oy, b.oz);
    trunkParts.push(limb);
  });
  const trunkGeo = mergeGeoParts(trunkParts);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x563c2d,
    normalMap: textures.treeBarkNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.92,
  });

  // Deterministic organic foliage vertex perturbation so subdivided canopies never look polyhedral
  const perturbFoliageGeo = (geo: THREE.BufferGeometry, amp = 0.14) => {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const noise = Math.sin(vx * 3.1 + vy * 4.3 + vz * 2.7) * 0.55 + Math.cos(vx * 5.7 - vz * 4.1) * 0.45;
      const scale = 1 + noise * amp;
      pos.setXYZ(i, vx * scale, vy * (1 + noise * amp * 0.65), vz * scale);
    }
    geo.computeVertexNormals();
    return geo;
  };

  // Organic subdivided multi-lobe lower canopy spanning spreading Rain Tree boughs
  const canopyParts: THREE.BufferGeometry[] = [];
  [
    { x: 0, y: 5.55, z: 0, r: 2.35, sx: 1.38, sy: 0.68, sz: 1.32 },
    { x: 1.55, y: 5.15, z: 1.15, r: 1.75, sx: 1.25, sy: 0.66, sz: 1.18 },
    { x: -1.65, y: 5.25, z: -0.95, r: 1.85, sx: 1.28, sy: 0.64, sz: 1.22 },
    { x: -1.35, y: 4.95, z: 1.2, r: 1.55, sx: 1.2, sy: 0.68, sz: 1.15 },
    { x: 1.2, y: 5.35, z: -1.3, r: 1.65, sx: 1.24, sy: 0.66, sz: 1.2 },
  ].forEach((c) => {
    const lobe = perturbFoliageGeo(new THREE.IcosahedronGeometry(c.r, 2), 0.14);
    lobe.scale(c.sx, c.sy, c.sz);
    lobe.translate(c.x, c.y, c.z);
    canopyParts.push(lobe);
  });
  const canopyGeo = mergeGeoParts(canopyParts);
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageLeafTex,
    roughness: 0.86,
    metalness: 0.02,
  });

  // Asymmetric upper foliage / Gulmohar blossom crown clusters
  const upperParts: THREE.BufferGeometry[] = [];
  [
    { x: 0.35, y: 6.75, z: -0.25, r: 1.85, sx: 1.26, sy: 0.7, sz: 1.2 },
    { x: -0.95, y: 6.45, z: 0.55, r: 1.35, sx: 1.18, sy: 0.68, sz: 1.12 },
    { x: 1.05, y: 6.3, z: 0.65, r: 1.25, sx: 1.15, sy: 0.65, sz: 1.15 },
  ].forEach((c) => {
    const lobe = perturbFoliageGeo(new THREE.IcosahedronGeometry(c.r, 2), 0.15);
    lobe.scale(c.sx, c.sy, c.sz);
    lobe.translate(c.x, c.y, c.z);
    upperParts.push(lobe);
  });
  const crownUpperGeo = mergeGeoParts(upperParts);

  const treeInstances = generatedCity.treeInstances;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeInstances.length));
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, Math.max(1, treeInstances.length));
  const crownUpperInst = new THREE.InstancedMesh(crownUpperGeo, canopyMat, Math.max(1, treeInstances.length));
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = true;
  crownUpperInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();
  treeInstances.forEach((tr, idx) => {
    dummy.position.set(tr.x, tr.y, tr.z);
    dummy.rotation.set(0, tr.yaw, 0);
    dummy.scale.set(tr.scale, tr.scale, tr.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    canopyInst.setMatrixAt(idx, dummy.matrix);
    crownUpperInst.setMatrixAt(idx, dummy.matrix);

    const shade = 0.76 + ((idx * 17) % 24) / 100;
    if (tr.isBlossom) {
      cColor.setRGB(0.88 * shade, 0.31 * shade, 0.13 * shade);
      crownUpperInst.setColorAt(idx, cColor);
      cColor.setRGB(0.2 * shade, 0.49 * shade, 0.19 * shade);
      canopyInst.setColorAt(idx, cColor);
    } else {
      cColor.setRGB(0.16 * shade, 0.47 * shade, 0.18 * shade);
      canopyInst.setColorAt(idx, cColor);
      cColor.setRGB(0.22 * shade, 0.56 * shade, 0.22 * shade);
      crownUpperInst.setColorAt(idx, cColor);
    }
  });
  trunkInst.count = treeInstances.length;
  canopyInst.count = treeInstances.length;
  crownUpperInst.count = treeInstances.length;
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  crownUpperInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  if (crownUpperInst.instanceColor) crownUpperInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  canopyInst.computeBoundingSphere();
  crownUpperInst.computeBoundingSphere();
  worldGroup.add(trunkInst, canopyInst, crownUpperInst);

  // Avenue & Campus Royal Palms: curved 3-tier ringed trunk + smooth arched 4-segment pinnate fronds
  const palmInstances = generatedCity.palmInstances;
  if (palmInstances.length > 0) {
    const pSeg1 = new THREE.CylinderGeometry(0.24, 0.34, 2.4, 8);
    pSeg1.translate(0, 1.2, 0);
    const pSeg2 = new THREE.CylinderGeometry(0.19, 0.24, 2.4, 8);
    pSeg2.rotateZ(-0.06);
    pSeg2.translate(0.08, 3.55, 0);
    const pSeg3 = new THREE.CylinderGeometry(0.14, 0.19, 2.3, 8);
    pSeg3.rotateZ(-0.11);
    pSeg3.translate(0.26, 5.75, 0);
    const palmTrunkGeo = mergeGeoParts([pSeg1, pSeg2, pSeg3]);
    const palmTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x7c746b,
      normalMap: textures.treeBarkNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.9,
    });

    const frondParts: THREE.BufferGeometry[] = [];
    const crownHeart = new THREE.CylinderGeometry(0.22, 0.18, 0.85, 8);
    crownHeart.translate(0.38, 6.95, 0);
    frondParts.push(crownHeart);
    const frondCount = 10;
    for (let f = 0; f < frondCount; f++) {
      const ang = (f / frondCount) * Math.PI * 2;
      const tier = f % 2 === 0 ? 0.34 : 0.68;
      // Smooth 4-segment arching pinnate blade tapering along its curve
      for (let seg = 0; seg < 4; seg++) {
        const w = 0.56 - seg * 0.11;
        const len = 0.78 - seg * 0.06;
        const pitch = -tier + seg * 0.32;
        const rDist = 0.32 + seg * 0.62;
        const lift = Math.sin(tier) * (seg * 0.42) - seg * seg * 0.09;
        const leafSeg = new THREE.PlaneGeometry(w, len);
        leafSeg.rotateX(-Math.PI * 0.5 + pitch);
        leafSeg.translate(0, lift, rDist);
        leafSeg.rotateY(ang);
        leafSeg.translate(0.38, 7.25, 0);
        frondParts.push(leafSeg);
      }
    }
    const palmCrownGeo = mergeGeoParts(frondParts);
    const palmCrownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.foliageLeafTex,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });

    const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmInstances.length);
    const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmInstances.length);
    palmTrunks.castShadow = true;
    palmCrowns.castShadow = true;
    palmInstances.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      palmTrunks.setMatrixAt(idx, dummy.matrix);
      palmCrowns.setMatrixAt(idx, dummy.matrix);
      const shade = 0.8 + ((idx * 13) % 20) / 100;
      cColor.setRGB(0.17 * shade, 0.46 * shade, 0.17 * shade);
      palmCrowns.setColorAt(idx, cColor);
    });
    palmTrunks.instanceMatrix.needsUpdate = true;
    palmCrowns.instanceMatrix.needsUpdate = true;
    if (palmCrowns.instanceColor) palmCrowns.instanceColor.needsUpdate = true;
    palmTrunks.computeBoundingSphere();
    palmCrowns.computeBoundingSphere();
    worldGroup.add(palmTrunks, palmCrowns);
  }

  // Park & Promenade Multi-Cluster Subdivided Shrubs
  const bushInstances = generatedCity.bushInstances;
  if (bushInstances.length > 0) {
    const bushParts: THREE.BufferGeometry[] = [];
    [
      { x: 0, y: 0.56, z: 0, r: 0.88, sx: 1.22, sy: 0.74, sz: 1.15 },
      { x: 0.62, y: 0.44, z: 0.35, r: 0.62, sx: 1.15, sy: 0.7, sz: 1.1 },
      { x: -0.58, y: 0.46, z: -0.32, r: 0.65, sx: 1.18, sy: 0.72, sz: 1.08 },
      { x: -0.25, y: 0.72, z: 0.3, r: 0.56, sx: 1.1, sy: 0.76, sz: 1.1 },
    ].forEach((b) => {
      const cl = perturbFoliageGeo(new THREE.IcosahedronGeometry(b.r, 2), 0.14);
      cl.scale(b.sx, b.sy, b.sz);
      cl.translate(b.x, b.y, b.z);
      bushParts.push(cl);
    });
    const bushGeo = mergeGeoParts(bushParts);
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.foliageLeafTex,
      roughness: 0.88,
    });
    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushInstances.length);
    bushInst.castShadow = true;
    bushInst.receiveShadow = true;
    bushInstances.forEach((b, idx) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(b.scale, b.scale, b.scale);
      dummy.updateMatrix();
      bushInst.setMatrixAt(idx, dummy.matrix);
      const shade = 0.78 + ((idx * 19) % 22) / 100;
      cColor.setRGB(0.18 * shade, 0.44 * shade, 0.2 * shade);
      bushInst.setColorAt(idx, cColor);
    });
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    bushInst.computeBoundingSphere();
    worldGroup.add(bushInst);
  }

  // Instanced Alpha-Cutout Grass Blade Tufts across Parks, Lakeshores & Tree Basins (1 draw call)
  const grassInstances = generatedCity.grassInstances;
  if (grassInstances.length > 0) {
    const tuftParts: THREE.BufferGeometry[] = [];
    for (let b = 0; b < 3; b++) {
      const yawB = (b / 3) * Math.PI;
      const bladeL = new THREE.PlaneGeometry(0.38, 0.42, 1, 2);
      bladeL.translate(0, 0.21, 0);
      bladeL.rotateX(0.16);
      bladeL.rotateY(yawB);
      tuftParts.push(bladeL);

      const bladeR = new THREE.PlaneGeometry(0.32, 0.36, 1, 2);
      bladeR.translate(0, 0.18, 0);
      bladeR.rotateX(-0.2);
      bladeR.rotateY(yawB + 0.52);
      bladeR.translate(Math.cos(yawB) * 0.14, 0, Math.sin(yawB) * 0.14);
      tuftParts.push(bladeR);
    }
    const grassGeo = mergeGeoParts(tuftParts);
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.grassTuftTex,
      alphaTest: 0.42,
      transparent: false,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassInstances.length);
    grassInst.receiveShadow = true;
    grassInstances.forEach((gr, idx) => {
      dummy.position.set(gr.x, gr.y, gr.z);
      dummy.rotation.set(0, gr.yaw, 0);
      dummy.scale.set(gr.scale, gr.scale, gr.scale);
      dummy.updateMatrix();
      grassInst.setMatrixAt(idx, dummy.matrix);
      const shade = 0.75 + ((idx * 23) % 25) / 100;
      cColor.setRGB(0.24 * shade, 0.48 * shade, 0.17 * shade);
      grassInst.setColorAt(idx, cColor);
    });
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    grassInst.computeBoundingSphere();
    worldGroup.add(grassInst);
  }

  // Arched Bengaluru LED Streetlights, Sidewalk Bollards & Highway Median Reflectors (Instanced)
  const lampSpots: Array<{ x: number; z: number; y: number; yaw: number }> = [];
  const bollardSpots: Array<{ x: number; z: number; y: number; yaw: number }> = [];
  const medianReflectors: Array<{ x: number; z: number; y: number; yaw: number }> = [];

  ROAD_SEGMENTS.forEach((seg) => {
    if (seg.kind === 'metro' || seg.elevated) return;
    const spine = getSampledRoadSpine(seg);
    const step = Math.max(2, Math.round(48 / Math.max(10, spine.totalLength / spine.points.length)));
    for (let i = 1; i < spine.points.length - 1; i += step) {
      const pt = spine.points[i];
      if (isInsideSurfaceJunction(pt.x, pt.z, surfaceJunctions, 2.8)) continue;
      const side = (i / step) % 2 === 0 ? 1 : -1;
      const lx = pt.x + pt.nx * side * (spine.halfWidth + 0.95);
      const lz = pt.z + pt.nz * side * (spine.halfWidth + 0.95);
      const inwardYaw = Math.atan2(-side * pt.nx, -side * pt.nz);
      if (!isPointOnRoad(lx, lz, 0.3) && !isPointInWater(lx, lz)) {
        lampSpots.push({ x: lx, z: lz, y: pt.terrainY, yaw: inwardYaw });
      }
      // Alternating concrete sidewalk bollards on arterial & highway curbs
      if (seg.kind === 'arterial' || seg.kind === 'highway') {
        const bSide = -side;
        const bx = pt.x + pt.nx * bSide * (spine.halfWidth + 0.62);
        const bz = pt.z + pt.nz * bSide * (spine.halfWidth + 0.62);
        if (!isPointOnRoad(bx, bz, 0.25) && !isPointInWater(bx, bz)) {
          bollardSpots.push({ x: bx, z: bz, y: pt.terrainY + 0.1, yaw: Math.atan2(pt.tx, pt.tz) });
        }
      }
      // Median reflector posts on divided highways
      if (seg.kind === 'highway' && seg.width >= 19) {
        medianReflectors.push({ x: pt.x, z: pt.z, y: pt.terrainY + 0.22, yaw: Math.atan2(pt.tx, pt.tz) });
      }
    }
  });

  const lampFlange = new THREE.CylinderGeometry(0.24, 0.28, 0.42, 8);
  lampFlange.translate(0, 0.21, 0);
  const lampShaft = new THREE.CylinderGeometry(0.08, 0.13, 6.7, 7);
  lampShaft.translate(0, 3.35, 0);
  const lampArm = new THREE.BoxGeometry(0.11, 0.11, 1.75);
  lampArm.rotateX(-0.18);
  lampArm.translate(0, 6.82, 0.78);
  const lampHood = new THREE.BoxGeometry(0.38, 0.14, 0.88);
  lampHood.translate(0, 6.96, 1.52);
  const lampPoleGeo = mergeGeoParts([lampFlange, lampShaft, lampArm, lampHood]);

  const lampBulbGeo = new THREE.BoxGeometry(0.3, 0.08, 0.72);
  lampBulbGeo.translate(0, 6.87, 1.52);
  const streetLampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.1,
    roughness: 0.2,
  });
  const lampPoles = new THREE.InstancedMesh(lampPoleGeo, poleMat, Math.max(1, lampSpots.length));
  const lampBulbs = new THREE.InstancedMesh(lampBulbGeo, streetLampBulbMat, Math.max(1, lampSpots.length));
  lampSpots.forEach((ls, i) => {
    dummy.position.set(ls.x, ls.y, ls.z);
    dummy.rotation.set(0, ls.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPoles.setMatrixAt(i, dummy.matrix);
    lampBulbs.setMatrixAt(i, dummy.matrix);
  });
  lampPoles.count = lampSpots.length;
  lampBulbs.count = lampSpots.length;
  lampPoles.instanceMatrix.needsUpdate = true;
  lampBulbs.instanceMatrix.needsUpdate = true;
  lampPoles.computeBoundingSphere();
  lampBulbs.computeBoundingSphere();
  worldGroup.add(lampPoles, lampBulbs);

  if (bollardSpots.length > 0) {
    const bolPost = new THREE.CylinderGeometry(0.11, 0.13, 0.85, 8);
    bolPost.translate(0, 0.425, 0);
    const bolCap = new THREE.CylinderGeometry(0.08, 0.11, 0.12, 8);
    bolCap.translate(0, 0.9, 0);
    const bollardGeo = mergeGeoParts([bolPost, bolCap]);
    const bollardMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      normalMap: textures.concreteNormal,
      roughness: 0.72,
      metalness: 0.25,
    });
    const bollardInst = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardSpots.length);
    bollardSpots.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardInst.setMatrixAt(i, dummy.matrix);
    });
    bollardInst.instanceMatrix.needsUpdate = true;
    bollardInst.computeBoundingSphere();
    worldGroup.add(bollardInst);
  }

  if (medianReflectors.length > 0) {
    const refPostGeo = new THREE.BoxGeometry(0.12, 0.72, 0.08);
    refPostGeo.translate(0, 0.36, 0);
    const refPostMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    const refInst = new THREE.InstancedMesh(refPostGeo, refPostMat, medianReflectors.length);
    medianReflectors.forEach((m, i) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      refInst.setMatrixAt(i, dummy.matrix);
    });
    refInst.instanceMatrix.needsUpdate = true;
    refInst.computeBoundingSphere();
    worldGroup.add(refInst);
  }

  // 8 BMTC Bus Shelters (arched stainless roof, Kannada stop sign, bench & glass back)
  const bmtcMat = new THREE.MeshStandardMaterial({
    map: textures.bmtcStopSign,
    roughness: 0.35,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.16,
  });
  const shelterGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.5,
  });
  const steelFrameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.78 });
  const bmtcStops: Array<typeof DISTRICTS[number]['id']> = [
    'mg_road',
    'indiranagar',
    'koramangala',
    'silk_board',
    'majestic',
    'jayanagar',
    'hebbal',
    'whitefield',
  ];
  bmtcStops.forEach((dId, sIdx) => {
    const dc = getDistrictCenter(dId);
    const near = queryNearestCurvedRoad(dc.x + (sIdx % 2 === 0 ? 18 : -18), dc.z - 12, ROAD_SEGMENTS, false);
    if (!near) return;
    const side = sIdx % 2 === 0 ? 1 : -1;
    const sx = near.closestX + near.normalX * side * (near.halfWidth + 2.85);
    const sz = near.closestZ + near.normalZ * side * (near.halfWidth + 2.85);
    if (isPointOnRoad(sx, sz, 0.8) || isPointInWater(sx, sz) || isInsideSurfaceJunction(sx, sz, surfaceJunctions, 6)) return;
    const collidesBuilding = colliders.some(
      (c) => sx + 2.8 > c.minX && sx - 2.8 < c.maxX && sz + 2.8 > c.minZ && sz - 2.8 < c.maxZ
    );
    if (collidesBuilding) return;

    const sy = getGradedTerrainY(sx, sz);
    const shelter = new THREE.Group();
    shelter.position.set(sx, sy, sz);
    shelter.rotation.y = Math.atan2(-side * near.normalX, -side * near.normalZ);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 2.2), curbConcreteMat);
    plinth.position.y = 0.08;
    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.35, 0.08), shelterGlassMat);
    backGlass.position.set(0, 1.45, -0.82);
    const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.14, 2.45), steelFrameMat);
    canopyRoof.position.set(0, 2.75, 0.1);
    canopyRoof.rotation.x = 0.08;
    canopyRoof.castShadow = true;
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.72, 0.14), bmtcMat);
    signBoard.position.set(0, 3.16, 0.95);
    const seatBench = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 0.56), steelFrameMat);
    seatBench.position.set(0, 0.58, -0.35);
    [-2.4, 0, 2.4].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.75, 8), steelFrameMat);
      post.position.set(px, 1.38, -0.82);
      shelter.add(post);
    });
    shelter.add(plinth, backGlass, canopyRoof, signBoard, seatBench);
    worldGroup.add(shelter);
    partition.registerObject(sx, sz, shelter, 'high');
  });

  // BESCOM Sidewalk Utility Cabinets
  const bescomMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, metalness: 0.45 });
  [
    [mg.x - 18, mg.z - 12],
    [ind.x + 14, ind.z - 16],
    [kor.x - 16, kor.z + 14],
    [sb.x + 14, sb.z - 14],
    [krm.x - 14, krm.z + 12],
  ].forEach(([ux, uz]) => {
    const pos = nudgeOffRoad(ux, uz, 1.8, 16);
    if (isPointOnRoad(pos.x, pos.z, 0.5) || isPointInWater(pos.x, pos.z)) return;
    const uy = getGradedTerrainY(pos.x, pos.z);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.45, 0.75), bescomMat);
    cab.position.set(pos.x, uy + 0.72, pos.z);
    cab.rotation.y = pos.yaw;
    cab.castShadow = true;
    worldGroup.add(cab);
    partition.registerObject(pos.x, pos.z, cab, 'high');
  });

  // BBMP Cast-Iron Manhole Covers & Curbed Stormwater Drain Grates along Surface Roads (Instanced)
  const manholeSpots: Array<{ x: number; y: number; z: number }> = [];
  const grateSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  ROAD_SEGMENTS.forEach((seg, rIdx) => {
    if (seg.kind === 'metro' || seg.elevated) return;
    const spine = getSampledRoadSpine(seg);
    const step = Math.max(4, Math.round(54 / Math.max(10, spine.totalLength / spine.points.length)));
    for (let i = 2; i < spine.points.length - 2; i += step) {
      const pt = spine.points[i];
      if (isInsideSurfaceJunction(pt.x, pt.z, surfaceJunctions, 3.0)) continue;
      const side = (i + rIdx) % 2 === 0 ? 1 : -1;
      const mx = pt.x + pt.nx * side * (spine.halfWidth * 0.42);
      const mz = pt.z + pt.nz * side * (spine.halfWidth * 0.42);
      manholeSpots.push({ x: mx, y: pt.terrainY + 0.088, z: mz });

      const gx = pt.x + pt.nx * -side * (spine.halfWidth - 0.55);
      const gz = pt.z + pt.nz * -side * (spine.halfWidth - 0.55);
      grateSpots.push({ x: gx, y: pt.terrainY + 0.086, z: gz, yaw: Math.atan2(pt.tx, pt.tz) });
    }
  });
  if (manholeSpots.length > 0) {
    const manholeGeo = new THREE.CylinderGeometry(0.46, 0.48, 0.03, 12);
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.65, metalness: 0.68 });
    const manholeInst = new THREE.InstancedMesh(manholeGeo, ironMat, manholeSpots.length);
    manholeSpots.forEach((m, i) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      manholeInst.setMatrixAt(i, dummy.matrix);
    });
    manholeInst.instanceMatrix.needsUpdate = true;
    manholeInst.computeBoundingSphere();
    worldGroup.add(manholeInst);
  }
  if (grateSpots.length > 0) {
    const grateGeo = new THREE.BoxGeometry(0.48, 0.03, 0.85);
    const grateMat = new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.68, metalness: 0.62 });
    const grateInst = new THREE.InstancedMesh(grateGeo, grateMat, grateSpots.length);
    grateSpots.forEach((g, i) => {
      dummy.position.set(g.x, g.y, g.z);
      dummy.rotation.set(0, g.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      grateInst.setMatrixAt(i, dummy.matrix);
    });
    grateInst.instanceMatrix.needsUpdate = true;
    grateInst.computeBoundingSphere();
    worldGroup.add(grateInst);
  }

  // Subtle Ground Threshold Service Rings (compact, low-alpha, off-road)
  LANDMARK_MARKERS.forEach((lm) => {
    if (lm.type === 'landmark' || lm.type === 'metro' || lm.type === 'bus_hub' || lm.type === 'rail') return;
    const color =
      lm.type === 'garage'
        ? 0x0891b2
        : lm.type === 'safehouse'
        ? 0x16a34a
        : lm.type === 'petrol'
        ? 0xd97706
        : lm.type === 'darshini'
        ? 0xea580c
        : lm.type === 'atm'
        ? 0x0284c7
        : lm.type === 'bench'
        ? 0x65a30d
        : lm.type === 'interior'
        ? 0xd97706
        : 0x64748b;
    const spot = isPointOnRoad(lm.x, lm.z, 0.4) ? nudgeOffRoad(lm.x, lm.z, 1.4, 14) : { x: lm.x, z: lm.z };
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.32, 24),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(spot.x, getGradedTerrainY(spot.x, spot.z) + 0.04, spot.z);
    worldGroup.add(ring);
  });

  // Collectibles
  const collectibleMeshes = new Map<string, THREE.Group>();
  const tokenMat = new THREE.MeshPhysicalMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.5,
    metalness: 0.9,
    roughness: 0.15,
    clearcoat: 1,
  });
  COLLECTIBLES.forEach((col) => {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), tokenMat);
    disc.position.y = 1.4;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.15, 20),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.09;
    g.add(disc, halo);
    g.position.set(col.x, getGradedTerrainY(col.x, col.z), col.z);
    worldGroup.add(g);
    collectibleMeshes.set(col.id, g);
  });

  // Grounded Mission Waypoint Marker (compact street-scale ring + floating gold chevron, <= 2.3m height)
  const missionBeacon = new THREE.Group();
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(2.1, 2.75, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.1;
  const beaconInnerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.32, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  beaconInnerRing.rotation.x = -Math.PI / 2;
  beaconInnerRing.position.y = 0.11;
  const beaconCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(2.55, 2.75, 0.65, 28, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beaconCollar.position.y = 0.36;
  const beaconChevron = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.38, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.55,
    })
  );
  beaconChevron.scale.set(0.85, 1.35, 0.85);
  beaconChevron.position.y = 1.9;
  missionBeacon.add(beaconRing, beaconInnerRing, beaconCollar, beaconChevron);
  missionBeacon.visible = false;
  worldGroup.add(missionBeacon);

  // 3D Active GPS Route Line in World Space
  const navGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const navigationLine = new THREE.Line(
    navGeo,
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })
  );
  navigationLine.visible = false;
  navigationLine.frustumCulled = false;
  worldGroup.add(navigationLine);

  // Rain Particle System
  const rainCount = 1800;
  const rainPositions = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 140;
    rainPositions[i * 3 + 1] = Math.random() * 45;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 140;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.36, transparent: true, opacity: 0.65 });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.visible = false;
  rainPoints.frustumCulled = false;
  scene.add(rainPoints);

  // Sunlight Dust Motes
  const dustCount = 260;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 70;
    dustPositions[i * 3 + 1] = 0.5 + Math.random() * 8;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 70;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ color: 0xfef3c7, size: 0.14, transparent: true, opacity: 0.38 })
  );
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);

  // Precompute Operational Metro Curves (Purple, Green, Yellow)
  const makeMetroCurve = (id: string) => {
    const seg = ROAD_SEGMENTS.find((r) => r.id === id);
    if (!seg || seg.points.length < 2) {
      return new THREE.CatmullRomCurve3([new THREE.Vector3(0, 11, 0), new THREE.Vector3(20, 11, 0)]);
    }
    return new THREE.CatmullRomCurve3(
      seg.points.map((p) => new THREE.Vector3(p.x, getGradedTerrainY(p.x, p.z) + 11.0, p.z))
    );
  };
  const purpleCurve = makeMetroCurve('metro_purple');
  const greenCurve = makeMetroCurve('metro_green');
  const yellowCurve = makeMetroCurve('metro_yellow');

  const skyColor = new THREE.Color();
  const skyZenith = new THREE.Color(0x2563eb);
  const skyHorizon = new THREE.Color(0xbae6fd);
  const skySunCol = new THREE.Color(0xfff3d1);
  const dayZenith = new THREE.Color(0x2d74c4);
  const dayHorizon = new THREE.Color(0xc5e3f6);
  const sunsetZenith = new THREE.Color(0x3b4d7a);
  const sunsetHorizon = new THREE.Color(0xfb923c);
  const nightZenith = new THREE.Color(0x050914);
  const nightHorizon = new THREE.Color(0x172542);
  const rainZenith = new THREE.Color(0x334155);
  const rainHorizon = new THREE.Color(0x64748b);

  const skyUniforms = {
    uZenith: { value: dayZenith.clone() },
    uHorizon: { value: dayHorizon.clone() },
    uSunColor: { value: skySunCol.clone() },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
    uNightFactor: { value: 0.0 },
  };
  const skyDomeMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uNightFactor;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float horizonBlend = pow(1.0 - h, 2.6);
        vec3 col = mix(uZenith, uHorizon, horizonBlend);
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 22.0) * (1.0 - uNightFactor * 0.85) * 0.48;
        col += uSunColor * smoothstep(0.9965, 0.9994, sunDot) * (1.0 - uNightFactor * 0.9) * 1.35;
        if (dir.y < 0.0) {
          col = mix(uHorizon, uHorizon * 0.55, clamp(-dir.y * 5.0, 0.0, 1.0));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1420, 32, 20), skyDomeMat);
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  const daySky = new THREE.Color(0x8bc5ef);
  const sunsetSky = new THREE.Color(0xf97316);
  const nightSky = new THREE.Color(0x0b132b);
  const rainSky = new THREE.Color(0x475569);
  const fogSky = new THREE.Color(0xcbd5e1);
  const _mPos = new THREE.Vector3();
  const _mTan = new THREE.Vector3();

  let nextLightningAt = 6;
  let lightningFlash = 0;

  const pocketBg = new THREE.Color(0x0b1220);

  const syncRoadSurfaceFinish = (roughness: number, metalness: number) => {
    roadMaterial.roughness = roughness;
    roadMaterial.metalness = metalness;
    highwayRoadMat.roughness = roughness;
    highwayRoadMat.metalness = metalness;
    secondaryRoadMat.roughness = roughness;
    secondaryRoadMat.metalness = metalness;
    junctionRoadMat.roughness = roughness;
    junctionRoadMat.metalness = metalness;
    rampRoadMat.roughness = roughness;
    rampRoadMat.metalness = metalness;
  };

  const updateAtmosphere = (
    timeHours: number,
    weather: WeatherMode,
    playerX: number,
    playerZ: number,
    elapsed: number,
    dt: number,
    onThunder?: () => void,
    inPocket = false
  ) => {
    const isNight = timeHours < 6 || timeHours >= 19;
    const isGolden = (timeHours >= 6 && timeHours < 8.5) || (timeHours >= 16.8 && timeHours < 19);

    if (isNight) {
      skyColor.copy(nightHorizon);
      skyZenith.copy(nightZenith);
      skyHorizon.copy(nightHorizon);
      skySunCol.setHex(0x93c5fd);
      sunLight.intensity = 0.18;
      sunLight.color.setHex(0x6b8cce);
      hemiLight.color.setHex(0x1b2744);
      hemiLight.groundColor.setHex(0x090c14);
      hemiLight.intensity = 0.16;
      streetLampBulbMat.emissiveIntensity = 2.4;
      windowEmissiveMaterials.forEach((m) => (m.emissiveIntensity = 0.95));
      dustPoints.visible = false;
    } else if (isGolden) {
      skyColor.copy(sunsetSky).lerp(daySky, 0.35);
      skyZenith.copy(sunsetZenith);
      skyHorizon.copy(sunsetHorizon).lerp(dayHorizon, 0.28);
      skySunCol.setHex(0xffedd5);
      sunLight.intensity = 1.42;
      sunLight.color.setHex(0xfdba74);
      hemiLight.color.setHex(0xfed7aa);
      hemiLight.groundColor.setHex(0x42332a);
      hemiLight.intensity = 0.5;
      streetLampBulbMat.emissiveIntensity = 1.15;
      windowEmissiveMaterials.forEach((m) => (m.emissiveIntensity = 0.45));
      dustPoints.visible = weather === 'clear' && !inPocket;
    } else {
      skyColor.copy(dayHorizon);
      skyZenith.copy(dayZenith);
      skyHorizon.copy(dayHorizon);
      skySunCol.setHex(0xfff7e0);
      sunLight.intensity = 1.52;
      sunLight.color.setHex(0xfff5e0);
      hemiLight.color.setHex(0x9ecbff);
      hemiLight.groundColor.setHex(0x3d4b3a);
      hemiLight.intensity = 0.56;
      streetLampBulbMat.emissiveIntensity = 0.05;
      windowEmissiveMaterials.forEach((m) => (m.emissiveIntensity = 0.02));
      dustPoints.visible = weather === 'clear' && !inPocket;
    }

    const isRaining = weather === 'light_rain' || weather === 'monsoon' || weather === 'thunderstorm';
    if (isRaining && !inPocket) {
      const darkFactor = weather === 'light_rain' ? 0.48 : weather === 'monsoon' ? 0.74 : 0.86;
      skyColor.lerp(rainHorizon, darkFactor);
      skyZenith.lerp(rainZenith, darkFactor);
      skyHorizon.lerp(rainHorizon, darkFactor);
      sunLight.intensity *= weather === 'light_rain' ? 0.72 : 0.48;
      syncRoadSurfaceFinish(0.18, 0.24);
      puddleMat.opacity = weather === 'light_rain' ? 0.45 : 0.78;
      rainPoints.visible = true;
      rainPoints.position.set(playerX, 0, playerZ);
      const dropSpeed = weather === 'light_rain' ? 28 : 45;
      const windX = weather === 'thunderstorm' ? 9 : 2;
      for (let i = 0; i < rainCount; i++) {
        rainPositions[i * 3] += dt * windX;
        rainPositions[i * 3 + 1] -= dt * dropSpeed;
        if (rainPositions[i * 3 + 1] < 0) {
          rainPositions[i * 3] = (Math.random() - 0.5) * 140;
          rainPositions[i * 3 + 1] = 42;
        }
      }
      rainGeo.attributes.position.needsUpdate = true;

      if (weather === 'thunderstorm') {
        if (elapsed > nextLightningAt) {
          lightningFlash = 1.0;
          nextLightningAt = elapsed + 6 + Math.random() * 8;
          onThunder?.();
        }
        if (lightningFlash > 0) {
          lightningFlash = Math.max(0, lightningFlash - dt * 4.5);
          sunLight.intensity += lightningFlash * 2.8;
          skyColor.lerp(fogSky, lightningFlash * 0.5);
          skyZenith.lerp(fogSky, lightningFlash * 0.45);
          skyHorizon.lerp(fogSky, lightningFlash * 0.5);
        }
      }
    } else if (weather === 'cloudy' && !inPocket) {
      skyColor.lerp(rainHorizon, 0.42);
      skyZenith.lerp(rainZenith, 0.48);
      skyHorizon.lerp(rainHorizon, 0.42);
      sunLight.intensity *= 0.75;
      syncRoadSurfaceFinish(0.7, 0.08);
      puddleMat.opacity = 0;
      rainPoints.visible = false;
    } else if (weather === 'fog' && !inPocket) {
      skyColor.lerp(fogSky, 0.78);
      skyZenith.lerp(fogSky, 0.72);
      skyHorizon.lerp(fogSky, 0.84);
      sunLight.intensity *= 0.65;
      syncRoadSurfaceFinish(0.62, 0.1);
      puddleMat.opacity = 0.18;
      rainPoints.visible = false;
    } else {
      syncRoadSurfaceFinish(0.78, 0.06);
      puddleMat.opacity = 0;
      rainPoints.visible = false;
    }

    if (dustPoints.visible) {
      dustPoints.position.set(playerX, 0, playerZ);
      dustPoints.rotation.y = elapsed * 0.04;
    }

    canopyInst.rotation.z = Math.sin(elapsed * 1.1) * (isRaining ? 0.012 : 0.004);

    if (inPocket) {
      skyDome.visible = false;
      scene.background = pocketBg;
      scene.fog = null;
      hemiLight.intensity = 1.05;
    } else {
      skyDome.visible = true;
      skyDome.position.set(playerX, 0, playerZ);
      skyUniforms.uZenith.value.copy(skyZenith);
      skyUniforms.uHorizon.value.copy(skyHorizon);
      skyUniforms.uSunColor.value.copy(skySunCol);
      skyUniforms.uNightFactor.value = isNight ? 1.0 : 0.0;
      scene.background = skyHorizon;
      const fogDensity =
        weather === 'fog'
          ? 0.0058
          : weather === 'thunderstorm'
          ? 0.0034
          : weather === 'monsoon'
          ? 0.0024
          : isNight
          ? 0.0018
          : 0.00085;
      if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
        scene.fog = new THREE.FogExp2(skyHorizon.getHex(), fogDensity);
      } else {
        scene.fog.color.copy(skyHorizon);
        scene.fog.density = fogDensity;
      }
    }

    // Bengaluru solar elevation from local solar noon (~12:20 IST)
    const sunAngle = ((timeHours - 6.25) / 12.15) * Math.PI;
    const sunY = isNight ? 95 : Math.max(32, Math.sin(sunAngle) * 150);
    const sunX = isNight ? -80 : Math.cos(sunAngle) * 125;
    sunLight.position.set(playerX + sunX, sunY, playerZ + 70);
    sunLight.target.position.set(playerX, getGradedTerrainY(playerX, playerZ), playerZ);
    sunLight.target.updateMatrixWorld();
    skyUniforms.uSunDir.value.set(sunX, sunY, 70).normalize();

    // Animate Operational Namma Metro Trains (Purple, Green & Yellow)
    const uP = (elapsed * 0.024) % 1;
    purpleCurve.getPointAt(uP, _mPos);
    purpleCurve.getTangentAt(uP, _mTan);
    metroTrainPurple.position.copy(_mPos);
    metroTrainPurple.rotation.y = Math.atan2(_mTan.x, _mTan.z) - Math.PI * 0.5;

    const uG = (elapsed * 0.028 + 0.35) % 1;
    greenCurve.getPointAt(uG, _mPos);
    greenCurve.getTangentAt(uG, _mTan);
    metroTrainGreen.position.copy(_mPos);
    metroTrainGreen.rotation.y = Math.atan2(_mTan.x, _mTan.z) - Math.PI * 0.5;

    const uY = (elapsed * 0.032 + 0.7) % 1;
    yellowCurve.getPointAt(uY, _mPos);
    yellowCurve.getTangentAt(uY, _mTan);
    metroTrainYellow.position.copy(_mPos);
    metroTrainYellow.rotation.y = Math.atan2(_mTan.x, _mTan.z) - Math.PI * 0.5;

    collectibleMeshes.forEach((g) => {
      if (g.visible) {
        g.children[0].rotation.y = elapsed * 2.2;
        g.children[0].position.y = 1.45 + Math.sin(elapsed * 3.1) * 0.25;
      }
    });

    if (missionBeacon.visible && missionBeacon.children.length >= 4) {
      const chevron = missionBeacon.children[3];
      chevron.rotation.y = elapsed * 1.9;
      chevron.position.y = 1.85 + Math.sin(elapsed * 2.8) * 0.16;
      const pulse = 1 + Math.sin(elapsed * 3.5) * 0.06;
      missionBeacon.children[0].scale.set(pulse, pulse, 1);
    }
  };

  void WORLD_HALF_SIZE;

  return {
    colliders,
    partition,
    metroTrainPurple,
    metroTrainGreen,
    metroTrainYellow,
    collectibleMeshes,
    missionBeacon,
    navigationLine,
    trafficSignals,
    rainPoints,
    rainPositions,
    dustPoints,
    puddles,
    puddleMat,
    sunLight,
    hemiLight,
    roadMaterial,
    streetLampBulbMat,
    windowEmissiveMaterials,
    waterMeshes,
    cityStats: generatedCity.report,
    rebuildCustomRoads,
    updateAtmosphere,
  };
}
