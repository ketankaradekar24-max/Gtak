import * as THREE from 'three';
import gisJson from '../../data/gis/bengaluru_gis_infrastructure.json';
import { SECTOR_SIZE_METERS } from './bengaluruGeo';
import { getGeo1mTerrainY } from './geoDatasets';
import { City1BNeighbourhoodProfile, city1BHash } from './geo1mData';

export interface GisCoordPoint {
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  sectorId: string;
}

export type GisRoadHierarchy =
  | 'expressway'
  | 'trunk_highway'
  | 'primary_arterial'
  | 'secondary_subarterial'
  | 'tertiary_collector'
  | 'local_street';

export interface GisRoadRecord {
  id: string;
  name: string;
  hierarchy: GisRoadHierarchy;
  widthM: number;
  lanes: number;
  hasMedian: boolean;
  footpathWidthM: number;
  oneWay: boolean;
  points: GisCoordPoint[];
}

export interface GisFlyoverArm {
  id: string;
  name: string;
  widthM: number;
  deckHeightM: number;
  rampStart: boolean;
  rampEnd: boolean;
  points: GisCoordPoint[];
}

export interface GisFlyoverRecord {
  id: string;
  name: string;
  corridorName: string;
  center: GisCoordPoint;
  deckHeightM: number;
  widthM: number;
  status: 'operational' | 'under_construction' | 'proposed';
  style: 'linear_flyover' | 'multi_arm_interchange' | 'cable_stayed' | 'elevated_expressway' | 'proposed_tunnel_dpr';
  pierSpacingM: number;
  hasRamps: boolean;
  notes: string;
  arms: GisFlyoverArm[];
}

export interface GisRoundaboutRecord extends GisCoordPoint {
  id: string;
  name: string;
  outerRadiusM: number;
  islandRadiusM: number;
  kind: 'landscaped_circle' | 'fountain_plaza' | 'signal_junction';
}

export interface GisMetroStationNode extends GisCoordPoint {
  id: string;
  name: string;
  underground: boolean;
  interchange?: string[];
}

export interface GisMetroSegmentRecord {
  id: string;
  lineId: 'purple' | 'green' | 'yellow' | 'pink' | 'blue';
  name: string;
  colorHex: string;
  status: 'operational' | 'trials' | 'under_construction';
  elevated: boolean;
  deckHeightM: number;
  points: GisCoordPoint[];
  stations: GisMetroStationNode[];
}

export interface GisMetroDepotRecord {
  id: string;
  name: string;
  line: 'purple' | 'green' | 'yellow' | 'pink' | 'blue';
  status: 'operational' | 'trials' | 'under_construction';
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  sectorId: string;
}

export interface GisBusHubRecord extends GisCoordPoint {
  id: string;
  name: string;
  kind: 'ttmc_terminal' | 'major_bus_bay';
  bays: number;
}

export interface GisSampledStrip {
  roadId: string;
  hierarchy: GisRoadHierarchy;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfW: number;
  hasMedian: boolean;
  footpathW: number;
  arcLen0: number;
  arcLen1: number;
}

export interface GisTrafficSpine {
  id: string;
  name: string;
  halfW: number;
  isFlyover: boolean;
  deckHeightM: number;
  oneWay: boolean;
  pts: Array<{ x: number; z: number; y: number; tx: number; tz: number; nx: number; nz: number }>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const GIS_ROADS = gisJson.roads as GisRoadRecord[];
export const GIS_FLYOVERS = gisJson.flyovers as GisFlyoverRecord[];
export const GIS_ROUNDABOUTS = gisJson.roundabouts as GisRoundaboutRecord[];
export const GIS_METRO_SEGMENTS = gisJson.metroSegments as GisMetroSegmentRecord[];
export const GIS_BUS_HUBS = gisJson.busHubs as GisBusHubRecord[];
export const GIS_QA_CHECKPOINTS = gisJson.qaCheckpoints as Array<GisCoordPoint & { id: string; name: string }>;
export const GIS_METRO_DEPOTS = ((gisJson as { metroDepots?: GisMetroDepotRecord[] }).metroDepots || []) as GisMetroDepotRecord[];

const GIS_STRIPS_BY_SECTOR = new Map<string, GisSampledStrip[]>();
export const GIS_TRAFFIC_SPINES: GisTrafficSpine[] = [];

function registerStripToSector(strip: GisSampledStrip): void {
  const pad = strip.halfW + strip.footpathW + 14;
  const minSx = Math.floor((Math.min(strip.x1, strip.x2) - pad) / SECTOR_SIZE_METERS);
  const maxSx = Math.floor((Math.max(strip.x1, strip.x2) + pad) / SECTOR_SIZE_METERS);
  const minSz = Math.floor((Math.min(strip.z1, strip.z2) - pad) / SECTOR_SIZE_METERS);
  const maxSz = Math.floor((Math.max(strip.z1, strip.z2) + pad) / SECTOR_SIZE_METERS);
  for (let sx = minSx; sx <= maxSx; sx++) {
    for (let sz = minSz; sz <= maxSz; sz++) {
      const key = `${sx}_${sz}`;
      let list = GIS_STRIPS_BY_SECTOR.get(key);
      if (!list) {
        list = [];
        GIS_STRIPS_BY_SECTOR.set(key, list);
      }
      list.push(strip);
    }
  }
}

function sampleSmoothCurve(
  rawPts: Array<{ worldX: number; worldZ: number }>,
  stepMeters = 28
): Array<{ x: number; z: number; arcLen: number }> {
  if (rawPts.length < 2) return [];
  if (rawPts.length === 2) {
    const a = rawPts[0];
    const b = rawPts[1];
    const dist = Math.hypot(b.worldX - a.worldX, b.worldZ - a.worldZ);
    const n = Math.max(1, Math.ceil(dist / stepMeters));
    const out: Array<{ x: number; z: number; arcLen: number }> = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push({
        x: a.worldX + (b.worldX - a.worldX) * t,
        z: a.worldZ + (b.worldZ - a.worldZ) * t,
        arcLen: dist * t,
      });
    }
    return out;
  }

  const vecs = rawPts.map((p) => new THREE.Vector3(p.worldX, 0, p.worldZ));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.35);
  const totalLen = Math.max(1, curve.getLength());
  const count = Math.max(4, Math.min(720, Math.round(totalLen / stepMeters)));
  const spaced = curve.getSpacedPoints(count);
  const out: Array<{ x: number; z: number; arcLen: number }> = [];
  let acc = 0;
  for (let i = 0; i < spaced.length; i++) {
    const p = spaced[i];
    if (i > 0) acc += Math.hypot(p.x - spaced[i - 1].x, p.z - spaced[i - 1].z);
    out.push({ x: p.x, z: p.z, arcLen: acc });
  }
  return out;
}

// Precompute smooth GIS road polylines and AI traffic spines once on module load
(function initGisRoadSpatialIndex() {
  for (const r of GIS_ROADS) {
    const sampled = sampleSmoothCurve(r.points, r.hierarchy === 'expressway' ? 32 : 26);
    if (sampled.length < 2) continue;

    const halfW = r.widthM * 0.5;
    for (let i = 0; i < sampled.length - 1; i++) {
      const a = sampled[i];
      const b = sampled[i + 1];
      registerStripToSector({
        roadId: r.id,
        hierarchy: r.hierarchy,
        x1: a.x,
        z1: a.z,
        x2: b.x,
        z2: b.z,
        halfW,
        hasMedian: r.hasMedian,
        footpathW: r.footpathWidthM,
        arcLen0: a.arcLen,
        arcLen1: b.arcLen,
      });
    }

    // Build connected traffic spine
    const spinePts: GisTrafficSpine['pts'] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < sampled.length; i++) {
      const p = sampled[i];
      const prev = sampled[Math.max(0, i - 1)];
      const next = sampled[Math.min(sampled.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const dLen = Math.hypot(dx, dz) || 1;
      const tx = dx / dLen;
      const tz = dz / dLen;
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
      spinePts.push({
        x: p.x,
        z: p.z,
        y: getGeo1mTerrainY(p.x, p.z),
        tx,
        tz,
        nx: -tz,
        nz: tx,
      });
    }
    GIS_TRAFFIC_SPINES.push({
      id: r.id,
      name: r.name,
      halfW,
      isFlyover: false,
      deckHeightM: 0,
      oneWay: r.oneWay,
      pts: spinePts,
      minX,
      maxX,
      minZ,
      maxZ,
    });
  }

  // Also register operational flyover mainline traffic spines so AI vehicles drive up ramps onto flyovers
  for (const fo of GIS_FLYOVERS) {
    if (fo.status !== 'operational') continue;
    for (const arm of fo.arms) {
      const sampled = sampleSmoothCurve(arm.points, 22);
      if (sampled.length < 4) continue;
      const spinePts: GisTrafficSpine['pts'] = [];
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      const totalLen = sampled[sampled.length - 1].arcLen || 1;
      for (let i = 0; i < sampled.length; i++) {
        const p = sampled[i];
        const prev = sampled[Math.max(0, i - 1)];
        const next = sampled[Math.min(sampled.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const dLen = Math.hypot(dx, dz) || 1;
        const u = p.arcLen / totalLen;
        const rampFrac = 0.22;
        const startF = arm.rampStart ? Math.min(1, u / rampFrac) : 1;
        const endF = arm.rampEnd ? Math.min(1, (1 - u) / rampFrac) : 1;
        const rampSmooth = (f: number) => f * f * (3 - 2 * f);
        const h = arm.deckHeightM * rampSmooth(Math.min(startF, endF));
        const y = getGeo1mTerrainY(p.x, p.z) + h;
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z);
        maxZ = Math.max(maxZ, p.z);
        spinePts.push({
          x: p.x,
          z: p.z,
          y,
          tx: dx / dLen,
          tz: dz / dLen,
          nx: -dz / dLen,
          nz: dx / dLen,
        });
      }
      GIS_TRAFFIC_SPINES.push({
        id: arm.id,
        name: `${fo.name} — ${arm.name}`,
        halfW: arm.widthM * 0.5,
        isFlyover: true,
        deckHeightM: arm.deckHeightM,
        oneWay: arm.widthM < 10.5,
        pts: spinePts,
        minX,
        maxX,
        minZ,
        maxZ,
      });
    }
  }
})();

export function getGisStripsInSector(sx: number, sz: number): GisSampledStrip[] {
  return GIS_STRIPS_BY_SECTOR.get(`${sx}_${sz}`) || [];
}

export function distToStripSq(px: number, pz: number, s: { x1: number; z1: number; x2: number; z2: number }): number {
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

export function isNearGisArterial(wx: number, wz: number, padMeters = 4): boolean {
  const sx = Math.floor(wx / SECTOR_SIZE_METERS);
  const sz = Math.floor(wz / SECTOR_SIZE_METERS);
  const strips = GIS_STRIPS_BY_SECTOR.get(`${sx}_${sz}`);
  if (!strips) return false;
  for (let i = 0; i < strips.length; i++) {
    const s = strips[i];
    const limit = s.halfW + s.footpathW + padMeters;
    if (distToStripSq(wx, wz, s) <= limit * limit) return true;
  }
  return false;
}

export interface OrganicCollectorSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfW: number;
}

export interface SectorOrganicStreetNetwork {
  minX: number;
  minZ: number;
  cx: number;
  cz: number;
  segments: OrganicCollectorSegment[];
  parcelAnchors: Array<{ x: number; z: number; yaw: number; maxW: number; maxD: number }>;
}

const ORGANIC_SECTOR_CACHE = new Map<string, SectorOrganicStreetNetwork>();

/**
 * Generates realistic non-repetitive district collector & local streets aligned to the sector's typology
 * and nearest real arterial orientation, instead of a uniform rigid rectangular grid.
 */
export function getSectorOrganicStreets(
  sx: number,
  sz: number,
  profile: City1BNeighbourhoodProfile
): SectorOrganicStreetNetwork {
  const key = `${sx}_${sz}_${profile.typology}`;
  const cached = ORGANIC_SECTOR_CACHE.get(key);
  if (cached) return cached;

  const minX = sx * SECTOR_SIZE_METERS;
  const minZ = sz * SECTOR_SIZE_METERS;
  const cx = minX + SECTOR_SIZE_METERS * 0.5;
  const cz = minZ + SECTOR_SIZE_METERS * 0.5;
  const maxX = minX + SECTOR_SIZE_METERS;
  const maxZ = minZ + SECTOR_SIZE_METERS;

  const seed = sx * 73856093 ^ sz * 19349663 ^ profile.id.length * 83492791;
  const isPlannedGridDistrict =
    profile.typology === 'old_planned_residential' ||
    profile.typology === 'upscale_mixed_urban' ||
    profile.typology === 'high_street_retail';

  // Determine dominant district orientation from nearest GIS arterial or regional layout angle
  let dominantAngle = (city1BHash(seed + 3) - 0.5) * 0.42;
  const strips = GIS_STRIPS_BY_SECTOR.get(`${sx}_${sz}`);
  if (strips && strips.length > 0) {
    const ref = strips[Math.floor(city1BHash(seed + 5) * strips.length)];
    dominantAngle = Math.atan2(ref.z2 - ref.z1, ref.x2 - ref.x1);
  }
  // Keep Old Planned Bengaluru (Jayanagar / Indiranagar / Rajajinagar) slightly skewed real compass angles
  if (isPlannedGridDistrict && (!strips || strips.length === 0)) {
    dominantAngle = ((sx + sz) % 2 === 0 ? 0.08 : -0.11) + (city1BHash(seed + 9) - 0.5) * 0.08;
  }

  const spacing = Math.max(105, Math.min(230, profile.spec.streetSpacingM));
  const roadW = Math.max(7.5, Math.min(13.5, profile.spec.localRoadWidthM));
  const halfW = roadW * 0.5;

  const segments: OrganicCollectorSegment[] = [];
  const parcelAnchors: SectorOrganicStreetNetwork['parcelAnchors'] = [];

  const cosA = Math.cos(dominantAngle);
  const sinA = Math.sin(dominantAngle);
  const perpX = -sinA;
  const perpZ = cosA;

  // Build gently undulating curved main streets and cross streets anchored around rotated local axes
  const countMain = Math.max(2, Math.min(6, Math.floor(860 / spacing)));
  const countCross = Math.max(2, Math.min(5, Math.floor(860 / (spacing * 1.15))));

  const stepDist = 65;
  const spanHalf = 470;

  for (let m = 0; m < countMain; m++) {
    const lateral =
      -spanHalf + ((m + 0.5) / countMain) * (spanHalf * 2) + (city1BHash(seed + m * 17) - 0.5) * 28;
    const bendAmp = isPlannedGridDistrict ? 6 : 26 + city1BHash(seed + m * 31) * 24;
    const bendFreq = 0.0045 + city1BHash(seed + m * 43) * 0.003;
    const bendPhase = city1BHash(seed + m * 59) * Math.PI * 2;

    let prevPt: { x: number; z: number } | null = null;
    for (let u = -spanHalf; u <= spanHalf; u += stepDist) {
      const wave = Math.sin(u * bendFreq + bendPhase) * bendAmp;
      const px = cx + cosA * u + perpX * (lateral + wave);
      const pz = cz + sinA * u + perpZ * (lateral + wave);
      const clipped = px >= minX + 16 && px <= maxX - 16 && pz >= minZ + 16 && pz <= maxZ - 16;
      if (prevPt && clipped) {
        segments.push({ x1: prevPt.x, z1: prevPt.z, x2: px, z2: pz, halfW });
        // Generate building parcel anchors flanking both sides of this curved collector street
        const segDx = px - prevPt.x;
        const segDz = pz - prevPt.z;
        const segYaw = Math.atan2(segDx, segDz);
        const mx = (prevPt.x + px) * 0.5;
        const mz = (prevPt.z + pz) * 0.5;
        const nSideX = Math.cos(segYaw);
        const nSideZ = -Math.sin(segYaw);
        for (const side of [-1, 1] as const) {
          for (const rowDepth of [0, 1]) {
            const distFromCenter = halfW + 14 + rowDepth * (profile.spec.plotMaxM + 8);
            parcelAnchors.push({
              x: mx + nSideX * side * distFromCenter + (city1BHash(seed + segments.length * 7 + side + rowDepth) - 0.5) * 8,
              z: mz + nSideZ * side * distFromCenter + (city1BHash(seed + segments.length * 13 + side + rowDepth) - 0.5) * 8,
              yaw: side > 0 ? segYaw - Math.PI * 0.5 : segYaw + Math.PI * 0.5,
              maxW: profile.spec.plotMaxM,
              maxD: profile.spec.plotMaxM,
            });
          }
        }
      }
      prevPt = clipped ? { x: px, z: pz } : null;
    }
  }

  for (let c = 0; c < countCross; c++) {
    const along =
      -spanHalf + ((c + 0.5) / countCross) * (spanHalf * 2) + (city1BHash(seed + 500 + c * 23) - 0.5) * 32;
    const skew = isPlannedGridDistrict ? 0 : (city1BHash(seed + 700 + c * 19) - 0.5) * 0.35;
    const cCos = Math.cos(dominantAngle + Math.PI * 0.5 + skew);
    const cSin = Math.sin(dominantAngle + Math.PI * 0.5 + skew);
    const cPerpX = -cSin;
    const cPerpZ = cCos;
    const bendAmp = isPlannedGridDistrict ? 5 : 22 + city1BHash(seed + 800 + c * 29) * 18;
    const bendPhase = city1BHash(seed + 900 + c * 37) * Math.PI * 2;

    let prevPt: { x: number; z: number } | null = null;
    for (let v = -spanHalf; v <= spanHalf; v += stepDist) {
      const wave = Math.sin(v * 0.005 + bendPhase) * bendAmp;
      const px = cx + cCos * v + cosA * along + cPerpX * wave;
      const pz = cz + cSin * v + sinA * along + cPerpZ * wave;
      const clipped = px >= minX + 16 && px <= maxX - 16 && pz >= minZ + 16 && pz <= maxZ - 16;
      if (prevPt && clipped) {
        segments.push({ x1: prevPt.x, z1: prevPt.z, x2: px, z2: pz, halfW: Math.max(3.5, halfW * 0.85) });
      }
      prevPt = clipped ? { x: px, z: pz } : null;
    }
  }

  const out: SectorOrganicStreetNetwork = { minX, minZ, cx, cz, segments, parcelAnchors };
  ORGANIC_SECTOR_CACHE.set(key, out);
  return out;
}

export function isNearOrganicStreet(
  wx: number,
  wz: number,
  net: SectorOrganicStreetNetwork,
  padMeters = 3
): boolean {
  for (let i = 0; i < net.segments.length; i++) {
    const s = net.segments[i];
    const lim = s.halfW + padMeters;
    if (distToStripSq(wx, wz, s) <= lim * lim) return true;
  }
  return false;
}
