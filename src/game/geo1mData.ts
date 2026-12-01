import profilesJson from '../../data/city_1b_neighbourhood_profiles.json';
import landmarksJson from '../../data/city_1b_landmarks.json';
import manifestJson from '../../data/city_1b_manifest.json';
import { GeoZoneId } from './types';
import { isPointInDistrictBoundary1m } from './geoDatasets';

export type UrbanTypologyId =
  | 'cbd_civic'
  | 'high_street_retail'
  | 'heritage_market_pete'
  | 'old_planned_residential'
  | 'leafy_bungalow_estate'
  | 'upscale_mixed_urban'
  | 'it_corridor_campus'
  | 'industrial_logistics'
  | 'suburban_growth'
  | 'lakefront_residential'
  | 'university_institutional'
  | 'airport_corridor';

export interface TypologySpec {
  streetSpacingM: number;
  localRoadWidthM: number;
  densityPerKm2: number;
  minFloors: number;
  maxFloors: number;
  floorHeightM: number;
  plotMinM: number;
  plotMaxM: number;
  setbackM: number;
  treeDensityPerKm2: number;
  compoundWallRatio: number;
  slopedRoofRatio: number;
  weights: Record<string, number>;
  facadePalettes: number[];
}

export interface City1BNeighbourhoodProfile {
  id: string;
  name: string;
  zone: GeoZoneId;
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  sectorId: string;
  sectorX: number;
  sectorZ: number;
  verificationStatus: 'VERIFIED' | 'UNVERIFIED';
  typology: UrbanTypologyId;
  characterNote: string;
  radiusM: number;
  spec: TypologySpec;
  landmarkIds: string[];
  estimatedBuildingsPerSector: number;
  estimatedCoreBuildings: number;
  dataSourceStatus: string;
  heightVerification: string;
}

export interface City1BLandmark {
  id: string;
  name: string;
  zone: GeoZoneId;
  neighbourhoodId: string;
  lat: number;
  lon: number;
  utmEasting: number;
  utmNorthing: number;
  worldX: number;
  worldZ: number;
  sectorX: number;
  sectorZ: number;
  sectorId: string;
  yawDeg: number;
  footprintW_m: number;
  footprintD_m: number;
  height_m: number;
  heightVerification: 'VERIFIED' | 'ESTIMATED';
  architectureStyle: string;
  tier: 'vertical_slice' | 'priority_city';
  status: 'BUILT' | 'PARTIAL' | 'UNVERIFIED' | 'NOT DONE';
  confidence: 'HIGH' | 'MEDIUM';
  sources: Array<{ name: string; url: string }>;
  notes: string;
  retrievalDate: string;
  licence: string;
}

export const CITY_1B_PROFILES = profilesJson.profiles as City1BNeighbourhoodProfile[];
export const CITY_1B_TYPOLOGIES = profilesJson.typologies as Record<UrbanTypologyId, TypologySpec>;
export const CITY_1B_LANDMARKS = landmarksJson.landmarks as City1BLandmark[];
export const CITY_1B_MANIFEST = manifestJson;

const landmarksBySector = new Map<string, City1BLandmark[]>();
for (const lm of CITY_1B_LANDMARKS) {
  const arr = landmarksBySector.get(lm.sectorId) || [];
  arr.push(lm);
  landmarksBySector.set(lm.sectorId, arr);
}

export function getLandmarksInSector(sx: number, sz: number): City1BLandmark[] {
  return landmarksBySector.get(`${sx}_${sz}`) || [];
}

/**
 * Classifies any (x, z) metre coordinate into the nearest of the 88 Bengaluru neighbourhood profiles.
 * Returns null urban weight only when well outside the Bengaluru Urban district boundary.
 */
export function getUrbanProfileAtPoint(
  xMeters: number,
  zMeters: number
): {
  profile: City1BNeighbourhoodProfile;
  distMeters: number;
  urbanDensityFactor: number;
} {
  let nearest = CITY_1B_PROFILES[0];
  let bestDist = Infinity;
  for (let i = 0; i < CITY_1B_PROFILES.length; i++) {
    const p = CITY_1B_PROFILES[i];
    const d = Math.hypot(xMeters - p.worldX, zMeters - p.worldZ);
    if (d < bestDist) {
      bestDist = d;
      nearest = p;
    }
  }

  const inDistrict = isPointInDistrictBoundary1m(xMeters, zMeters);
  if (!inDistrict && bestDist > nearest.radiusM * 1.45) {
    return { profile: nearest, distMeters: bestDist, urbanDensityFactor: 0.14 };
  }

  // Core within radiusM gets full density; between 1x and 2.5x radius gently tapers into rural/peri-urban Deccan
  const ratio = bestDist / Math.max(800, nearest.radiusM);
  let factor = 1.0;
  if (ratio > 1.0) {
    factor = Math.max(inDistrict ? 0.42 : 0.18, 1.0 - (ratio - 1.0) * 0.36);
  }
  return { profile: nearest, distMeters: bestDist, urbanDensityFactor: factor };
}

/**
 * Checks whether (x, z) falls inside any landmark footprint + plaza setback.
 * Used across sectors so procedural buildings & local cross-streets never clip landmarks.
 */
export function isInsideLandmarkExclusion(xMeters: number, zMeters: number, padMeters = 18): City1BLandmark | null {
  for (let i = 0; i < CITY_1B_LANDMARKS.length; i++) {
    const lm = CITY_1B_LANDMARKS[i];
    const halfW = lm.footprintW_m * 0.5 + padMeters;
    const halfD = lm.footprintD_m * 0.5 + padMeters;
    const dx = xMeters - lm.worldX;
    const dz = zMeters - lm.worldZ;
    if (Math.abs(dx) > halfW + halfD || Math.abs(dz) > halfW + halfD) continue;
    const yaw = (lm.yawDeg * Math.PI) / 180;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfD) {
      return lm;
    }
  }
  return null;
}

export function city1BHash(seed: number): number {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}
