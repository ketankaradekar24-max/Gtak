import * as THREE from 'three';
import { WorldPartitionManager } from './GeoJsonWorldPartition';
import { SECTOR_SIZE_METERS, getSectorCoords } from './bengaluruGeo';
import { createCityMaterialLibrary } from './cityBuildings';
import {
  GEO_BOUNDARY,
  GEO_CORRIDORS,
  GEO_LAKES,
  GEO_METRO_LINES,
  GEO_PARKS,
  GEO_RAIL_CORRIDORS,
  getGeo1mTerrainY,
  isPointInDistrictBoundary1m,
  isPointInGeo1mLake,
  isPointInGeo1mPark,
} from './geoDatasets';
import {
  CITY_1B_MANIFEST,
  getLandmarksInSector,
  getUrbanProfileAtPoint,
} from './geo1mData';
import {
  createGeo1mSharedRoadMaterials,
  createSectorLocalRoadGridSpec,
  generateSectorRoadsAndFoliage,
} from './geo1mRoads';
import {
  buildBengaluruFarSkyline,
  buildSectorBuildings,
} from './geo1mBuildings';
import {
  buildGeo1mLandmark,
  createLandmarkMaterialLibrary,
} from './geo1mLandmarks';
import {
  buildSectorFlyovers,
  constrainGeo1mFlyoverGuardrails,
  createGeo1mFlyoverMaterials,
  getGeo1mFlyoverSurfaceY,
} from './geo1mFlyovers';
import {
  buildSectorMetroAndHubs,
  createGeo1mMetroMaterials,
} from './geo1mMetro';
import { createOpenWorldMetroFleet } from './openWorldMetroTrains';
import { VidhanaSoudhaHandles } from './vidhanaSoudha';
import { AtmosphericSkySystem } from './atmosphericSky';
import { TextureBundle } from './textures';
import { BuildingCollider, GraphicsQuality, MetroLineId, WeatherMode } from './types';
import { WorldHandles } from './world';

interface StreamedSectorTile {
  key: string;
  sx: number;
  sz: number;
  group: THREE.Group;
  nearGroup: THREE.Group;
  midGroup: THREE.Group;
  buildingCount: number;
  landmarkCount: number;
  colliders: BuildingCollider[];
}

const SECTOR_STREAM_RADIUS = 2; // 5x5 grid = 25 active 1km sectors around player (3x3 near + 16 mid)

function createSectorGroundTile(
  sx: number,
  sz: number,
  terrainMat: THREE.MeshStandardMaterial,
  gridLineMat: THREE.LineBasicMaterial,
  waterMat: THREE.MeshStandardMaterial,
  parkMat: THREE.MeshStandardMaterial
): {
  group: THREE.Group;
  nearGroup: THREE.Group;
  midGroup: THREE.Group;
  waterMeshes: THREE.Mesh[];
} {
  const group = new THREE.Group();
  const minX = sx * SECTOR_SIZE_METERS;
  const minZ = sz * SECTOR_SIZE_METERS;
  const cx = minX + SECTOR_SIZE_METERS * 0.5;
  const cz = minZ + SECTOR_SIZE_METERS * 0.5;

  const segs = 16;
  const geo = new THREE.PlaneGeometry(SECTOR_SIZE_METERS, SECTOR_SIZE_METERS, segs, segs);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const wx = cx + pos.getX(i);
    const wz = cz + pos.getZ(i);
    const wy = getGeo1mTerrainY(wx, wz);
    pos.setY(i, wy);

    const inDist = isPointInDistrictBoundary1m(wx, wz);
    const inLake = isPointInGeo1mLake(wx, wz);
    const inPark = isPointInGeo1mPark(wx, wz);

    if (inLake) {
      c.set('#3f5e56');
    } else if (inPark) {
      c.set('#316e42');
    } else if (inDist) {
      const n = Math.sin(wx * 0.004) * Math.cos(wz * 0.004) * 0.025;
      c.setRGB(0.41 + n, 0.44 + n, 0.36 + n);
    } else {
      c.set('#565446');
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.receiveShadow = true;
  group.add(mesh);

  // Subtle 1km sector boundary perimeter
  const borderPts: THREE.Vector3[] = [];
  const half = SECTOR_SIZE_METERS * 0.5;
  const step = 250;
  for (let d = -half; d < half; d += step) {
    const x1 = d;
    const x2 = d + step;
    borderPts.push(
      new THREE.Vector3(x1, getGeo1mTerrainY(cx + x1, cz - half) + 0.14, -half),
      new THREE.Vector3(x2, getGeo1mTerrainY(cx + x2, cz - half) + 0.14, -half),
      new THREE.Vector3(-half, getGeo1mTerrainY(cx - half, cz + x1) + 0.14, x1),
      new THREE.Vector3(-half, getGeo1mTerrainY(cx - half, cz + x2) + 0.14, x2)
    );
  }
  const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
  group.add(new THREE.LineSegments(borderGeo, gridLineMat));

  // Water surface patch for lakes centered in this sector
  const waterMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < GEO_LAKES.length; i++) {
    const lk = GEO_LAKES[i];
    if (Math.floor(lk.worldX / SECTOR_SIZE_METERS) === sx && Math.floor(lk.worldZ / SECTOR_SIZE_METERS) === sz) {
      const lakeGeo = new THREE.CircleGeometry(1, 28);
      lakeGeo.rotateX(-Math.PI * 0.5);
      lakeGeo.scale(lk.approxRadiusX_m, 1, lk.approxRadiusZ_m);
      const lakeMesh = new THREE.Mesh(lakeGeo, waterMat);
      lakeMesh.position.set(lk.worldX - cx, -0.32, lk.worldZ - cz);
      group.add(lakeMesh);
      waterMeshes.push(lakeMesh);
    }
  }

  // Park zones use continuous vertex-colored terrain elevation so roads & player feet never submerge
  void parkMat;

  const nearGroup = new THREE.Group();
  nearGroup.name = `sector_near_${sx}_${sz}`;
  const midGroup = new THREE.Group();
  midGroup.name = `sector_mid_${sx}_${sz}`;
  midGroup.visible = false;
  group.add(nearGroup, midGroup);

  return { group, nearGroup, midGroup, waterMeshes };
}

function disposeObjectTree(obj: THREE.Object3D, sharedMaterials: Set<THREE.Material>): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh | THREE.Line;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => {
        if (!sharedMaterials.has(m)) m.dispose();
      });
    } else if (mat && !sharedMaterials.has(mat)) {
      mat.dispose();
    }
  });
}

export function buildBengaluruGeo1mWorld(
  scene: THREE.Scene,
  textures: TextureBundle,
  options?: { isSoftwareGl?: boolean }
): WorldHandles {
  const colliders: WorldHandles['colliders'] = [];
  const partition = new WorldPartitionManager(SECTOR_SIZE_METERS);
  const waterMeshes: THREE.Mesh[] = [];
  const puddles: THREE.Mesh[] = [];
  const trafficSignals: WorldHandles['trafficSignals'] = [];
  const collectibleMeshes = new Map<string, THREE.Group>();

  // Lighting
  const hemiLight = new THREE.HemisphereLight('#d4e8ff', '#4b5545', 1.2);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff2da', 2.45);
  sunLight.position.set(80, 140, 60);
  sunLight.castShadow = true;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.04;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 480;
  sunLight.shadow.camera.left = -140;
  sunLight.shadow.camera.right = 140;
  sunLight.shadow.camera.top = 140;
  sunLight.shadow.camera.bottom = -140;
  sunLight.shadow.mapSize.set(2048, 2048);
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Physically-inspired Dynamic Atmospheric Sky, Volumetric-style Clouds & Rain System
  const skySystem = new AtmosphericSkySystem(scene, {
    domeRadius: 4000,
    baseFogDensity: 0.00018,
    isSoftwareGl: options?.isSoftwareGl,
  });

  // Floating-origin rooted 1km world container
  const geoWorldGroup = new THREE.Group();
  geoWorldGroup.name = 'bengaluru_geo1m_world_root';
  scene.add(geoWorldGroup);

  const puddleMat = new THREE.MeshPhysicalMaterial({ color: '#475569', roughness: 0.08, transparent: true, opacity: 0 });
  const roadMaterial = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.78 });
  const streetLampBulbMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.0,
  });

  // Shared PBR material libraries (never disposed on per-sector unload)
  const cityMatLib = createCityMaterialLibrary(textures);
  const roadMats = createGeo1mSharedRoadMaterials(textures, streetLampBulbMat);
  const landmarkMats = createLandmarkMaterialLibrary(textures);
  const flyoverMats = createGeo1mFlyoverMaterials(textures);
  const metroMats = createGeo1mMetroMaterials(textures);
  const windowEmissiveMaterials: THREE.MeshStandardMaterial[] = [
    ...cityMatLib.emissiveMaterials,
    landmarkMats.glassCyan,
    landmarkMats.glassDark,
  ];

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrainDetail,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const gridLineMat = new THREE.LineBasicMaterial({
    color: '#94a3b8',
    transparent: true,
    opacity: 0.14,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#1d6f8a',
    roughness: 0.2,
    metalness: 0.16,
    transparent: true,
    opacity: 0.88,
  });
  const parkMat = new THREE.MeshStandardMaterial({
    color: '#2d6a3e',
    roughness: 0.94,
    metalness: 0.0,
  });

  const sharedMaterials = new Set<THREE.Material>([
    terrainMat,
    gridLineMat,
    waterMat,
    parkMat,
    streetLampBulbMat,
    ...Object.values(cityMatLib.materials),
    ...roadMats.allMaterials,
    ...landmarkMats.allMaterials,
    ...flyoverMats.allMaterials,
    ...metroMats.allMaterials,
  ]);

  // Far-horizon Bengaluru metropolitan skyline silhouettes across all 88 neighbourhoods (1 draw call)
  const farSkyline = buildBengaluruFarSkyline(cityMatLib);
  geoWorldGroup.add(farSkyline);

  // Subtle Phase 1 Reference Vectors (district boundary, planned metro dashed lines)
  const refVectorsGroup = new THREE.Group();
  geoWorldGroup.add(refVectorsGroup);

  if (GEO_BOUNDARY.polygon.length >= 3) {
    const bPts = [...GEO_BOUNDARY.polygon, GEO_BOUNDARY.polygon[0]].map(
      (p) => new THREE.Vector3(p.worldX, getGeo1mTerrainY(p.worldX, p.worldZ) + 0.45, p.worldZ)
    );
    refVectorsGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(bPts),
        new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.4 })
      )
    );
  }

  // Keep reference rail/metro line guides subtle (operational alignments also have 3D viaduct context)
  GEO_CORRIDORS.forEach((c) => {
    const pts = c.points.map((p) => new THREE.Vector3(p.worldX, getGeo1mTerrainY(p.worldX, p.worldZ) + 0.3, p.worldZ));
    if (pts.length >= 2) {
      refVectorsGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: '#eab308', transparent: true, opacity: 0.18 })
        )
      );
    }
  });
  GEO_RAIL_CORRIDORS.forEach((r) => {
    const pts = r.points.map((p) => new THREE.Vector3(p.worldX, getGeo1mTerrainY(p.worldX, p.worldZ) + 0.34, p.worldZ));
    if (pts.length >= 2) {
      refVectorsGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.28 })
        )
      );
    }
  });
  GEO_METRO_LINES.forEach((line) => {
    const pts = line.stations.map(
      (s) => new THREE.Vector3(s.worldX, getGeo1mTerrainY(s.worldX, s.worldZ) + 0.42, s.worldZ)
    );
    if (pts.length >= 2) {
      const hex =
        line.id === 'purple'
          ? '#a855f7'
          : line.id === 'green'
          ? '#22c55e'
          : line.id === 'yellow'
          ? '#facc15'
          : line.id === 'pink'
          ? '#f472b6'
          : '#38bdf8';
      const lGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lMat = new THREE.LineDashedMaterial({
        color: hex,
        dashSize: 35,
        gapSize: 22,
        transparent: true,
        opacity: line.status === 'operational' ? 0.35 : 0.45,
      });
      const lineObj = new THREE.Line(lGeo, lMat);
      lineObj.computeLineDistances();
      refVectorsGroup.add(lineObj);
    }
  });

  // Streamed 1km Sector Pool
  const activeSectors = new Map<string, StreamedSectorTile>();
  let activeVidhanaHandles: VidhanaSoudhaHandles | null = null;
  let currentFloatingOriginX = 0;
  let currentFloatingOriginZ = 0;
  let lastCenterSx = Number.NaN;
  let lastCenterSz = Number.NaN;
  let loadedBuildingCount = 0;
  let visibleLandmarkCount = 0;
  let nearSectorCount = 0;
  let midSectorCount = 0;
  let lastSectorLoadMs = 0;

  const buildSectorFullTile = (sx: number, sz: number): StreamedSectorTile => {
    const cx = (sx + 0.5) * SECTOR_SIZE_METERS;
    const cz = (sz + 0.5) * SECTOR_SIZE_METERS;
    const tileBase = createSectorGroundTile(sx, sz, terrainMat, gridLineMat, waterMat, parkMat);
    tileBase.group.position.set(cx, 0, cz);

    const { profile, urbanDensityFactor } = getUrbanProfileAtPoint(cx, cz);
    const grid = createSectorLocalRoadGridSpec(sx, sz, profile);
    generateSectorRoadsAndFoliage(sx, sz, profile, urbanDensityFactor, grid, tileBase.nearGroup, roadMats);

    const foBuilt = buildSectorFlyovers(sx, sz, tileBase.nearGroup, tileBase.midGroup, flyoverMats);
    const metroBuilt = buildSectorMetroAndHubs(sx, sz, tileBase.nearGroup, tileBase.midGroup, metroMats);

    const bRes = buildSectorBuildings(
      sx,
      sz,
      profile,
      urbanDensityFactor,
      grid,
      tileBase.nearGroup,
      tileBase.midGroup,
      cityMatLib
    );

    const sectorColliders: BuildingCollider[] = [
      ...bRes.colliders,
      ...foBuilt.colliders,
      ...metroBuilt.colliders,
    ];
    const sectorLandmarks = getLandmarksInSector(sx, sz);
    for (let i = 0; i < sectorLandmarks.length; i++) {
      const lm = sectorLandmarks[i];
      const lmBuilt = buildGeo1mLandmark(
        lm,
        lm.worldX - cx,
        lm.worldZ - cz,
        tileBase.nearGroup,
        tileBase.midGroup,
        landmarkMats
      );
      if (lmBuilt.vidhanaHandles) {
        activeVidhanaHandles = lmBuilt.vidhanaHandles;
      }
      sectorColliders.push(...lmBuilt.colliders);
    }

    waterMeshes.push(...tileBase.waterMeshes);

    return {
      key: `${sx}_${sz}`,
      sx,
      sz,
      group: tileBase.group,
      nearGroup: tileBase.nearGroup,
      midGroup: tileBase.midGroup,
      buildingCount: bRes.buildingCount,
      landmarkCount: sectorLandmarks.length,
      colliders: sectorColliders,
    };
  };

  const syncFloatingOrigin = (simAnchorX: number, simAnchorZ: number) => {
    const { sx: centerSx, sz: centerSz } = getSectorCoords(simAnchorX, simAnchorZ);
    const nextFx = centerSx * SECTOR_SIZE_METERS;
    const nextFz = centerSz * SECTOR_SIZE_METERS;
    let collidersChanged = false;

    if (centerSx !== lastCenterSx || centerSz !== lastCenterSz) {
      const t0 = performance.now();
      lastCenterSx = centerSx;
      lastCenterSz = centerSz;
      currentFloatingOriginX = nextFx;
      currentFloatingOriginZ = nextFz;

      geoWorldGroup.position.set(-currentFloatingOriginX, 0, -currentFloatingOriginZ);

      const needed = new Set<string>();
      for (let dz = -SECTOR_STREAM_RADIUS; dz <= SECTOR_STREAM_RADIUS; dz++) {
        for (let dx = -SECTOR_STREAM_RADIUS; dx <= SECTOR_STREAM_RADIUS; dx++) {
          const sx = centerSx + dx;
          const sz = centerSz + dz;
          const key = `${sx}_${sz}`;
          needed.add(key);
          if (!activeSectors.has(key)) {
            const tile = buildSectorFullTile(sx, sz);
            geoWorldGroup.add(tile.group);
            activeSectors.set(key, tile);
          }
        }
      }

      activeSectors.forEach((tile, key) => {
        if (!needed.has(key)) {
          if (key === '0_0' && activeVidhanaHandles) {
            activeVidhanaHandles.dispose();
            activeVidhanaHandles = null;
          }
          geoWorldGroup.remove(tile.group);
          disposeObjectTree(tile.group, sharedMaterials);
          activeSectors.delete(key);
        }
      });

      // Rebuild active colliders (3x3 near ring) & update LOD tier visibility (near vs mid)
      colliders.length = 0;
      loadedBuildingCount = 0;
      visibleLandmarkCount = 0;
      nearSectorCount = 0;
      midSectorCount = 0;

      activeSectors.forEach((tile) => {
        const distCheb = Math.max(Math.abs(tile.sx - centerSx), Math.abs(tile.sz - centerSz));
        const isNear = distCheb <= 1;
        const isCenter = distCheb === 0;
        tile.nearGroup.visible = isNear;
        tile.midGroup.visible = !isNear;
        // Shadow frustum spans +/-140m around player; only cast shadows from central sector
        tile.nearGroup.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh && m.castShadow !== isCenter) {
            m.castShadow = isCenter;
          }
        });
        loadedBuildingCount += tile.buildingCount;
        if (isNear) {
          nearSectorCount++;
          visibleLandmarkCount += tile.landmarkCount;
          for (let i = 0; i < tile.colliders.length; i++) {
            colliders.push(tile.colliders[i]);
          }
        } else {
          midSectorCount++;
        }
      });

      collidersChanged = true;
      lastSectorLoadMs = Math.round((performance.now() - t0) * 10) / 10;
    }

    return {
      floatingOriginX: currentFloatingOriginX,
      floatingOriginZ: currentFloatingOriginZ,
      activeSectors: activeSectors.size,
      collidersChanged,
    };
  };

  // Seed initial sectors around Vidhana Soudha (0, 0)
  syncFloatingOrigin(0, 0);

  // Live 16-train 6-coach (130.3m) Namma Metro fleet across all elevated corridors (incl. Pink South operational & Blue trials)
  const openWorldMetroFleet = createOpenWorldMetroFleet();
  geoWorldGroup.add(openWorldMetroFleet.rootGroup);

  // Legacy handle placeholders kept for compatibility
  const metroTrainPurple = new THREE.Group();
  const metroTrainGreen = new THREE.Group();
  const metroTrainYellow = new THREE.Group();
  metroTrainPurple.visible = false;
  metroTrainGreen.visible = false;
  metroTrainYellow.visible = false;

  // Compact GPS Waypoint Marker & Route Line
  const missionBeacon = new THREE.Group();
  missionBeacon.visible = false;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.38, 24),
    new THREE.MeshBasicMaterial({ color: '#f97316', side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
  );
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.08;
  missionBeacon.add(ring);
  scene.add(missionBeacon);

  const navigationLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]),
    new THREE.LineBasicMaterial({ color: '#22d3ee' })
  );
  navigationLine.visible = false;
  scene.add(navigationLine);

  // Legacy dummy rainPoints handle kept for WorldHandles compatibility; skySystem.rainLines renders real streaks
  const rainCount = 1;
  const rainPositions = new Float32Array(3);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainPoints = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: '#bae6fd', size: 0.25, transparent: true, opacity: 0.0 })
  );
  rainPoints.visible = false;

  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 90;
    dustPos[i * 3 + 1] = 0.5 + Math.random() * 14;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ color: '#fef3c7', size: 0.14, transparent: true, opacity: 0.3 })
  );
  scene.add(dustPoints);

  const roadMaterials: THREE.MeshStandardMaterial[] = [
    roadMaterial,
    roadMats.asphaltArterial,
    roadMats.asphaltLocal,
    flyoverMats.deckAsphalt,
  ];

  const updateAtmosphere = (
    timeHours: number,
    weather: WeatherMode,
    localAnchorX: number,
    localAnchorZ: number,
    elapsed: number,
    dt: number,
    onThunder?: () => void,
    inPocket = false,
    graphicsQuality: GraphicsQuality = 'high',
    useLegacySky = false,
    snapTransitions = false,
    dayOfYear = 172,
    worldX = localAnchorX + currentFloatingOriginX,
    worldZ = localAnchorZ + currentFloatingOriginZ
  ) => {
    skySystem.update(
      {
        timeHours,
        dayOfYear,
        weather,
        anchorX: localAnchorX,
        anchorZ: localAnchorZ,
        worldX,
        worldZ,
        elapsed,
        dt,
        inPocket,
        graphicsQuality,
        useLegacySky,
        snapTransitions,
        onThunder,
      },
      {
        sunLight,
        hemiLight,
        streetLampBulbMat,
        windowEmissiveMaterials,
        puddleMat,
        roadMaterials,
      }
    );

    const snap = skySystem.getSnapshot();
    const isDryDay = snap.nightFactor < 0.5 && snap.rainStrength < 0.15;
    dustPoints.visible = !inPocket && isDryDay && weather !== 'fog';
    if (dustPoints.visible) {
      dustPoints.position.set(localAnchorX, 0, localAnchorZ);
      dustPoints.rotation.y = elapsed * 0.03;
    }

    if (activeVidhanaHandles) {
      activeVidhanaHandles.updateLighting(
        snap.nightFactor >= 0.5,
        snap.twilightFactor >= 0.35,
        elapsed,
        worldX,
        worldZ,
        snap.nightFactor,
        snap.twilightFactor
      );
    }
  };

  const getSurfaceYGeo1m = (wx: number, wz: number, currentY: number): number => {
    if (activeVidhanaHandles) {
      const vy = activeVidhanaHandles.getSurfaceY(wx, wz, currentY);
      if (vy !== null) return vy;
    }
    const fy = getGeo1mFlyoverSurfaceY(wx, wz, currentY);
    if (fy !== null) return fy;
    return getGeo1mTerrainY(wx, wz);
  };

  const getCity1BStats = () => ({
    loadedSectorCount: activeSectors.size,
    loadedBuildingCount,
    visibleLandmarkCount,
    activeLodTierSummary: `Near:${nearSectorCount} Mid:${midSectorCount} Far:88`,
    geoDataSourceStatus: CITY_1B_MANIFEST.overpassStatus,
    lastSectorLoadMs,
  });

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
    skySystem,
    syncFloatingOrigin,
    getCity1BStats,
    getSurfaceYGeo1m,
    constrainFlyoverGuardrails: constrainGeo1mFlyoverGuardrails,
    getVidhanaHandles: () => activeVidhanaHandles,
    updateOpenWorldTrains: (dt, elapsed, anchorWorldX, anchorWorldZ, nightFactor) =>
      openWorldMetroFleet.update(dt, elapsed, anchorWorldX, anchorWorldZ, nightFactor),
    getOpenWorldTrainSnapshots: () => openWorldMetroFleet.getSnapshots(),
    getOpenWorldTrainDebugPose: (line: MetroLineId) => openWorldMetroFleet.getTrainDebugPose(line),
    rebuildCustomRoads: () => undefined,
    updateAtmosphere,
  };
}
