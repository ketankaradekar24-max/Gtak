import boundaryJson from '../../data/boundary_bengaluru_urban.json';
import manifestJson from '../../data/manifest.json';
import metroJson from '../../data/metro_network.json';
import registryJson from '../../data/object_registry.json';
import parksJson from '../../data/parks_forests.json';
import railwaysJson from '../../data/railways.json';
import corridorsJson from '../../data/roads_corridors.json';
import waterJson from '../../data/water_drainage.json';
import zonesJson from '../../data/zones_neighbourhoods.json';
import {
  GeoZoneId,
  MetroLineId,
  ObjectLifecycleStatus,
  VerificationStatus,
} from './types';

export interface ProjectedGeoPoint {
  lat: number;
  lon: number;
  utmEasting: number;
  utmNorthing: number;
  worldX: number;
  worldZ: number;
  sectorX: number;
  sectorZ: number;
  sectorId: string;
}

export interface GeoNeighbourhoodRecord extends ProjectedGeoPoint {
  id: string;
  name: string;
  zone: GeoZoneId;
  tier: number;
  sourceId: string;
  verificationStatus: VerificationStatus;
  objectStatus: ObjectLifecycleStatus;
}

export interface GeoZoneSummary {
  zone: GeoZoneId;
  total: number;
  verified: number;
  unverified: number;
}

export interface GeoCorridorRecord {
  id: string;
  name: string;
  ref: string;
  category: string;
  sourceId: string;
  verificationStatus: VerificationStatus;
  objectStatus: ObjectLifecycleStatus;
  points: ProjectedGeoPoint[];
}

export interface GeoLakeRecord extends ProjectedGeoPoint {
  id: string;
  name: string;
  approxRadiusX_m: number;
  approxRadiusZ_m: number;
  sourceId: string;
  verificationStatus: VerificationStatus;
  objectStatus: ObjectLifecycleStatus;
}

export interface GeoChannelRecord {
  id: string;
  name: string;
  sourceId: string;
  verificationStatus: VerificationStatus;
  objectStatus: ObjectLifecycleStatus;
  points: ProjectedGeoPoint[];
}

export interface GeoParkRecord extends ProjectedGeoPoint {
  id: string;
  name: string;
  approxRadiusX_m: number;
  approxRadiusZ_m: number;
  sourceId: string;
  verificationStatus: VerificationStatus;
  objectStatus: ObjectLifecycleStatus;
}

export interface GeoRailStationRecord extends ProjectedGeoPoint {
  id: string;
  name: string;
  sourceId: string;
  verificationStatus: VerificationStatus;
  objectStatus: ObjectLifecycleStatus;
}

export interface GeoRailCorridorRecord {
  id: string;
  name: string;
  sourceId: string;
  verificationStatus: VerificationStatus;
  objectStatus: ObjectLifecycleStatus;
  points: ProjectedGeoPoint[];
}

export interface GeoMetroStationRecord extends ProjectedGeoPoint {
  id: string;
  name: string;
  kannadaName?: string;
  line: MetroLineId;
  elevated?: boolean;
  status?: 'operational' | 'partly_operational' | 'trials' | 'under_construction';
  verificationStatus: VerificationStatus;
  interchangeLines: string[] | null;
}

export interface GeoMetroDepotRecord {
  id: string;
  name: string;
  line: MetroLineId;
  status: 'operational' | 'trials' | 'under_construction';
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  sectorId: string;
}

export interface GeoMetroLineRecord {
  id: MetroLineId;
  name: string;
  colorHex?: string;
  status: 'operational' | 'partly_operational' | 'trials' | 'under_construction' | 'under_construction_unresolved' | 'planned_only';
  objectStatus: ObjectLifecycleStatus;
  stations: GeoMetroStationRecord[];
}

export interface ObjectRegistryEntry {
  id: string;
  name: string;
  category: string;
  phase: number;
  status: ObjectLifecycleStatus;
  verificationStatus: VerificationStatus;
  sourceId: string;
  sectorId: string;
  notes: string;
}

export const GEO_MANIFEST = manifestJson;
export const GEO_BOUNDARY = {
  schemaVersion: boundaryJson.schemaVersion,
  generatedAt: boundaryJson.generatedAt,
  crs: boundaryJson.crs,
  licence: boundaryJson.licence,
  sourceId: boundaryJson.sourceId,
  bbmpSourceId: boundaryJson.bbmpSourceId,
  verificationStatus: boundaryJson.verificationStatus as VerificationStatus,
  verificationNote: boundaryJson.verificationNote,
  extentLatLon: boundaryJson.extentLatLon,
  polygon: boundaryJson.polygon as ProjectedGeoPoint[],
};

export const GEO_ZONE_SUMMARIES = zonesJson.zoneSummary as GeoZoneSummary[];
export const GEO_NEIGHBOURHOODS = zonesJson.neighbourhoods as GeoNeighbourhoodRecord[];
export const GEO_CORRIDORS = corridorsJson.corridors as GeoCorridorRecord[];
export const GEO_LAKES = waterJson.lakes as GeoLakeRecord[];
export const GEO_CHANNELS = waterJson.drainageChannels as GeoChannelRecord[];
export const GEO_PARKS = parksJson.parks as GeoParkRecord[];
export const GEO_RAIL_STATIONS = railwaysJson.stations as GeoRailStationRecord[];
export const GEO_RAIL_CORRIDORS = railwaysJson.corridors as GeoRailCorridorRecord[];
export const GEO_METRO_LINES = metroJson.lines as GeoMetroLineRecord[];
export const GEO_METRO_DEPOTS = ((metroJson as { depots?: GeoMetroDepotRecord[] }).depots || []) as GeoMetroDepotRecord[];
export const GEO_REGISTRY = {
  counts: registryJson.counts as Record<ObjectLifecycleStatus | 'TOTAL', number>,
  entries: registryJson.entries as ObjectRegistryEntry[],
};

export const GEO_ZONE_COLORS: Record<GeoZoneId, string> = {
  North: '#38bdf8',
  Central: '#f59e0b',
  East: '#a855f7',
  South: '#22c55e',
  West: '#fb7185',
};

export function classifyGeoZone1m(
  xMeters: number,
  zMeters: number
): { zone: GeoZoneId; nearest: GeoNeighbourhoodRecord; distMeters: number } {
  let nearest = GEO_NEIGHBOURHOODS[0];
  let bestDist = Infinity;
  for (let i = 0; i < GEO_NEIGHBOURHOODS.length; i++) {
    const nb = GEO_NEIGHBOURHOODS[i];
    const d = Math.hypot(xMeters - nb.worldX, zMeters - nb.worldZ);
    if (d < bestDist) {
      bestDist = d;
      nearest = nb;
    }
  }
  return { zone: nearest.zone, nearest, distMeters: bestDist };
}

export function isPointInGeo1mLake(xMeters: number, zMeters: number): GeoLakeRecord | null {
  for (let i = 0; i < GEO_LAKES.length; i++) {
    const lk = GEO_LAKES[i];
    const dx = (xMeters - lk.worldX) / lk.approxRadiusX_m;
    const dz = (zMeters - lk.worldZ) / lk.approxRadiusZ_m;
    if (dx * dx + dz * dz <= 1.0) {
      return lk;
    }
  }
  return null;
}

export function isPointInGeo1mPark(xMeters: number, zMeters: number): GeoParkRecord | null {
  for (let i = 0; i < GEO_PARKS.length; i++) {
    const pk = GEO_PARKS[i];
    const dx = (xMeters - pk.worldX) / pk.approxRadiusX_m;
    const dz = (zMeters - pk.worldZ) / pk.approxRadiusZ_m;
    if (dx * dx + dz * dz <= 1.0) {
      return pk;
    }
  }
  return null;
}

export function isPointInDistrictBoundary1m(xMeters: number, zMeters: number): boolean {
  const poly = GEO_BOUNDARY.polygon;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].worldX;
    const zi = poly[i].worldZ;
    const xj = poly[j].worldX;
    const zj = poly[j].worldZ;
    const intersect =
      zi > zMeters !== zj > zMeters &&
      xMeters < ((xj - xi) * (zMeters - zi)) / (zj - zi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Deterministic Bengaluru Deccan plateau elevation in real metres relative to Vidhana Soudha datum (y ≈ 0).
 * Keeps Vidhana Soudha / Cubbon survey plaza level and gently depresses verified lake basins.
 */
export function getGeo1mTerrainY(xMeters: number, zMeters: number): number {
  const originFlatten = Math.min(1, Math.hypot(xMeters, zMeters) / 260);
  const macroWave =
    (Math.sin(xMeters * 0.00055) * Math.cos(zMeters * 0.00048) * 1.45 +
      Math.sin((xMeters + zMeters) * 0.0014) * 0.55) *
    originFlatten;

  let lakeCut = 0;
  for (let i = 0; i < GEO_LAKES.length; i++) {
    const lk = GEO_LAKES[i];
    const dx = (xMeters - lk.worldX) / lk.approxRadiusX_m;
    const dz = (zMeters - lk.worldZ) / lk.approxRadiusZ_m;
    const r2 = dx * dx + dz * dz;
    if (r2 < 1.35) {
      const blend = Math.max(0, 1 - r2 / 1.35);
      lakeCut = Math.min(lakeCut, -1.25 * blend * blend);
    }
  }

  return Math.max(-1.4, macroWave + lakeCut);
}
