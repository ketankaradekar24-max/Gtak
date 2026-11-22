import { DISTRICTS, getDistrictCenter } from './bengaluruData';
import { DistrictDef, DistrictId } from './types';

export type DistrictArchetype =
  | 'commercial'
  | 'it_park'
  | 'residential'
  | 'industrial'
  | 'suburban'
  | 'park_civic';

export type CityBuildingType =
  | 'commercial_block'
  | 'shophouse'
  | 'hotel_office'
  | 'it_glass_tower'
  | 'tech_campus_low'
  | 'apartment'
  | 'independent_house'
  | 'suburban_villa'
  | 'industrial_warehouse'
  | 'factory'
  | 'market_pavilion'
  | 'park_pavilion';

export interface DistrictArchetypeProfile {
  archetype: DistrictArchetype;
  density: number; // 0..1 plot fill probability
  frontageSpacing: number; // meters along road spine between plots
  secondaryRows: number; // neighborhood depth rows behind road frontage
  minHeight: number;
  maxHeight: number;
  setbackMin: number;
  setbackMax: number;
  treeDensity: number; // 0..1 greenery along avenues/yards
  buildingMix: Array<{ type: CityBuildingType; weight: number }>;
}

export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashCoords2D(ix: number, iz: number, salt = 0): number {
  let h = (ix * 374761393 + iz * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const DISTRICT_ARCHETYPES: Record<DistrictId, DistrictArchetypeProfile> = {
  // CENTRAL BENGALURU (8)
  mg_road: {
    archetype: 'commercial',
    density: 0.94,
    frontageSpacing: 24,
    secondaryRows: 3,
    minHeight: 14,
    maxHeight: 38,
    setbackMin: 2.6,
    setbackMax: 5.5,
    treeDensity: 0.65,
    buildingMix: [
      { type: 'commercial_block', weight: 45 },
      { type: 'hotel_office', weight: 30 },
      { type: 'shophouse', weight: 25 },
    ],
  },
  brigade_road: {
    archetype: 'commercial',
    density: 0.95,
    frontageSpacing: 20,
    secondaryRows: 3,
    minHeight: 11,
    maxHeight: 28,
    setbackMin: 2.0,
    setbackMax: 4.2,
    treeDensity: 0.45,
    buildingMix: [
      { type: 'shophouse', weight: 52 },
      { type: 'commercial_block', weight: 36 },
      { type: 'hotel_office', weight: 12 },
    ],
  },
  commercial_street: {
    archetype: 'commercial',
    density: 0.96,
    frontageSpacing: 19,
    secondaryRows: 3,
    minHeight: 9,
    maxHeight: 22,
    setbackMin: 1.8,
    setbackMax: 3.6,
    treeDensity: 0.35,
    buildingMix: [
      { type: 'shophouse', weight: 64 },
      { type: 'commercial_block', weight: 28 },
      { type: 'market_pavilion', weight: 8 },
    ],
  },
  shivajinagar: {
    archetype: 'commercial',
    density: 0.92,
    frontageSpacing: 21,
    secondaryRows: 3,
    minHeight: 9,
    maxHeight: 24,
    setbackMin: 2.2,
    setbackMax: 4.5,
    treeDensity: 0.4,
    buildingMix: [
      { type: 'shophouse', weight: 50 },
      { type: 'commercial_block', weight: 35 },
      { type: 'apartment', weight: 15 },
    ],
  },
  cubbon_park: {
    archetype: 'park_civic',
    density: 0.16,
    frontageSpacing: 52,
    secondaryRows: 1,
    minHeight: 4,
    maxHeight: 7,
    setbackMin: 12.0,
    setbackMax: 22.0,
    treeDensity: 1.0,
    buildingMix: [{ type: 'park_pavilion', weight: 100 }],
  },
  vidhana_soudha: {
    archetype: 'park_civic',
    density: 0.32,
    frontageSpacing: 44,
    secondaryRows: 1,
    minHeight: 9,
    maxHeight: 18,
    setbackMin: 10.0,
    setbackMax: 18.0,
    treeDensity: 0.9,
    buildingMix: [
      { type: 'commercial_block', weight: 55 },
      { type: 'park_pavilion', weight: 45 },
    ],
  },
  kr_market: {
    archetype: 'commercial',
    density: 0.94,
    frontageSpacing: 19,
    secondaryRows: 3,
    minHeight: 6,
    maxHeight: 19,
    setbackMin: 1.8,
    setbackMax: 3.8,
    treeDensity: 0.25,
    buildingMix: [
      { type: 'market_pavilion', weight: 40 },
      { type: 'shophouse', weight: 45 },
      { type: 'commercial_block', weight: 15 },
    ],
  },
  majestic: {
    archetype: 'commercial',
    density: 0.92,
    frontageSpacing: 22,
    secondaryRows: 3,
    minHeight: 12,
    maxHeight: 32,
    setbackMin: 2.5,
    setbackMax: 5.0,
    treeDensity: 0.35,
    buildingMix: [
      { type: 'commercial_block', weight: 45 },
      { type: 'hotel_office', weight: 30 },
      { type: 'shophouse', weight: 25 },
    ],
  },

  // SOUTH BENGALURU (9 + NICE)
  jayanagar: {
    archetype: 'residential',
    density: 0.84,
    frontageSpacing: 23,
    secondaryRows: 3,
    minHeight: 7,
    maxHeight: 20,
    setbackMin: 4.0,
    setbackMax: 7.5,
    treeDensity: 0.92,
    buildingMix: [
      { type: 'apartment', weight: 42 },
      { type: 'independent_house', weight: 40 },
      { type: 'shophouse', weight: 18 },
    ],
  },
  jp_nagar: {
    archetype: 'residential',
    density: 0.82,
    frontageSpacing: 24,
    secondaryRows: 3,
    minHeight: 7,
    maxHeight: 24,
    setbackMin: 4.2,
    setbackMax: 8.0,
    treeDensity: 0.8,
    buildingMix: [
      { type: 'apartment', weight: 52 },
      { type: 'independent_house', weight: 34 },
      { type: 'shophouse', weight: 14 },
    ],
  },
  btm_layout: {
    archetype: 'residential',
    density: 0.9,
    frontageSpacing: 21,
    secondaryRows: 3,
    minHeight: 10,
    maxHeight: 26,
    setbackMin: 2.8,
    setbackMax: 5.5,
    treeDensity: 0.55,
    buildingMix: [
      { type: 'apartment', weight: 55 },
      { type: 'shophouse', weight: 28 },
      { type: 'commercial_block', weight: 17 },
    ],
  },
  koramangala: {
    archetype: 'residential',
    density: 0.88,
    frontageSpacing: 23,
    secondaryRows: 3,
    minHeight: 9,
    maxHeight: 28,
    setbackMin: 3.5,
    setbackMax: 7.0,
    treeDensity: 0.82,
    buildingMix: [
      { type: 'apartment', weight: 40 },
      { type: 'commercial_block', weight: 30 },
      { type: 'independent_house', weight: 20 },
      { type: 'shophouse', weight: 10 },
    ],
  },
  basavanagudi: {
    archetype: 'residential',
    density: 0.84,
    frontageSpacing: 22,
    secondaryRows: 3,
    minHeight: 6,
    maxHeight: 16,
    setbackMin: 3.5,
    setbackMax: 6.5,
    treeDensity: 0.88,
    buildingMix: [
      { type: 'independent_house', weight: 54 },
      { type: 'shophouse', weight: 24 },
      { type: 'apartment', weight: 22 },
    ],
  },
  banashankari: {
    archetype: 'suburban',
    density: 0.72,
    frontageSpacing: 26,
    secondaryRows: 2,
    minHeight: 6,
    maxHeight: 18,
    setbackMin: 4.5,
    setbackMax: 8.5,
    treeDensity: 0.72,
    buildingMix: [
      { type: 'independent_house', weight: 44 },
      { type: 'apartment', weight: 36 },
      { type: 'suburban_villa', weight: 20 },
    ],
  },
  silk_board: {
    archetype: 'it_park',
    density: 0.9,
    frontageSpacing: 26,
    secondaryRows: 3,
    minHeight: 16,
    maxHeight: 44,
    setbackMin: 5.0,
    setbackMax: 10.0,
    treeDensity: 0.4,
    buildingMix: [
      { type: 'it_glass_tower', weight: 42 },
      { type: 'commercial_block', weight: 34 },
      { type: 'hotel_office', weight: 24 },
    ],
  },
  electronic_city: {
    archetype: 'it_park',
    density: 0.84,
    frontageSpacing: 32,
    secondaryRows: 3,
    minHeight: 18,
    maxHeight: 62,
    setbackMin: 8.0,
    setbackMax: 14.0,
    treeDensity: 0.62,
    buildingMix: [
      { type: 'it_glass_tower', weight: 60 },
      { type: 'tech_campus_low', weight: 30 },
      { type: 'hotel_office', weight: 10 },
    ],
  },
  bannerghatta: {
    archetype: 'suburban',
    density: 0.56,
    frontageSpacing: 30,
    secondaryRows: 2,
    minHeight: 6,
    maxHeight: 20,
    setbackMin: 6.0,
    setbackMax: 12.0,
    treeDensity: 0.9,
    buildingMix: [
      { type: 'suburban_villa', weight: 42 },
      { type: 'apartment', weight: 38 },
      { type: 'tech_campus_low', weight: 20 },
    ],
  },
  nice_road: {
    archetype: 'suburban',
    density: 0.42,
    frontageSpacing: 38,
    secondaryRows: 1,
    minHeight: 5,
    maxHeight: 14,
    setbackMin: 8.5,
    setbackMax: 16.0,
    treeDensity: 0.72,
    buildingMix: [
      { type: 'suburban_villa', weight: 40 },
      { type: 'industrial_warehouse', weight: 35 },
      { type: 'independent_house', weight: 25 },
    ],
  },

  // EAST BENGALURU (7)
  indiranagar: {
    archetype: 'residential',
    density: 0.88,
    frontageSpacing: 22,
    secondaryRows: 3,
    minHeight: 8,
    maxHeight: 24,
    setbackMin: 3.5,
    setbackMax: 6.5,
    treeDensity: 0.86,
    buildingMix: [
      { type: 'independent_house', weight: 32 },
      { type: 'commercial_block', weight: 30 },
      { type: 'apartment', weight: 26 },
      { type: 'shophouse', weight: 12 },
    ],
  },
  hal: {
    archetype: 'industrial',
    density: 0.76,
    frontageSpacing: 28,
    secondaryRows: 2,
    minHeight: 8,
    maxHeight: 18,
    setbackMin: 5.5,
    setbackMax: 11.0,
    treeDensity: 0.65,
    buildingMix: [
      { type: 'industrial_warehouse', weight: 40 },
      { type: 'factory', weight: 26 },
      { type: 'tech_campus_low', weight: 22 },
      { type: 'apartment', weight: 12 },
    ],
  },
  marathahalli: {
    archetype: 'it_park',
    density: 0.88,
    frontageSpacing: 26,
    secondaryRows: 3,
    minHeight: 14,
    maxHeight: 46,
    setbackMin: 5.0,
    setbackMax: 10.0,
    treeDensity: 0.42,
    buildingMix: [
      { type: 'it_glass_tower', weight: 42 },
      { type: 'commercial_block', weight: 32 },
      { type: 'apartment', weight: 26 },
    ],
  },
  bellandur: {
    archetype: 'it_park',
    density: 0.85,
    frontageSpacing: 30,
    secondaryRows: 3,
    minHeight: 16,
    maxHeight: 54,
    setbackMin: 6.5,
    setbackMax: 12.5,
    treeDensity: 0.56,
    buildingMix: [
      { type: 'it_glass_tower', weight: 52 },
      { type: 'tech_campus_low', weight: 26 },
      { type: 'apartment', weight: 22 },
    ],
  },
  whitefield: {
    archetype: 'it_park',
    density: 0.86,
    frontageSpacing: 32,
    secondaryRows: 3,
    minHeight: 18,
    maxHeight: 64,
    setbackMin: 7.5,
    setbackMax: 14.0,
    treeDensity: 0.64,
    buildingMix: [
      { type: 'it_glass_tower', weight: 56 },
      { type: 'tech_campus_low', weight: 26 },
      { type: 'apartment', weight: 18 },
    ],
  },
  kr_puram: {
    archetype: 'industrial',
    density: 0.8,
    frontageSpacing: 25,
    secondaryRows: 3,
    minHeight: 8,
    maxHeight: 20,
    setbackMin: 4.0,
    setbackMax: 8.5,
    treeDensity: 0.48,
    buildingMix: [
      { type: 'industrial_warehouse', weight: 38 },
      { type: 'factory', weight: 24 },
      { type: 'apartment', weight: 22 },
      { type: 'shophouse', weight: 16 },
    ],
  },
  orr: {
    archetype: 'it_park',
    density: 0.86,
    frontageSpacing: 30,
    secondaryRows: 3,
    minHeight: 18,
    maxHeight: 56,
    setbackMin: 7.0,
    setbackMax: 13.0,
    treeDensity: 0.52,
    buildingMix: [
      { type: 'it_glass_tower', weight: 58 },
      { type: 'tech_campus_low', weight: 28 },
      { type: 'hotel_office', weight: 14 },
    ],
  },

  // NORTH BENGALURU (5 + KIA)
  hebbal: {
    archetype: 'residential',
    density: 0.82,
    frontageSpacing: 25,
    secondaryRows: 3,
    minHeight: 11,
    maxHeight: 34,
    setbackMin: 4.5,
    setbackMax: 8.5,
    treeDensity: 0.7,
    buildingMix: [
      { type: 'apartment', weight: 46 },
      { type: 'hotel_office', weight: 28 },
      { type: 'it_glass_tower', weight: 26 },
    ],
  },
  yelahanka: {
    archetype: 'suburban',
    density: 0.68,
    frontageSpacing: 28,
    secondaryRows: 2,
    minHeight: 6,
    maxHeight: 18,
    setbackMin: 5.5,
    setbackMax: 10.5,
    treeDensity: 0.84,
    buildingMix: [
      { type: 'suburban_villa', weight: 42 },
      { type: 'apartment', weight: 36 },
      { type: 'independent_house', weight: 22 },
    ],
  },
  jakkur: {
    archetype: 'suburban',
    density: 0.62,
    frontageSpacing: 30,
    secondaryRows: 2,
    minHeight: 6,
    maxHeight: 16,
    setbackMin: 6.0,
    setbackMax: 11.5,
    treeDensity: 0.82,
    buildingMix: [
      { type: 'suburban_villa', weight: 48 },
      { type: 'independent_house', weight: 32 },
      { type: 'apartment', weight: 20 },
    ],
  },
  manyata_tech_park: {
    archetype: 'it_park',
    density: 0.86,
    frontageSpacing: 32,
    secondaryRows: 3,
    minHeight: 20,
    maxHeight: 60,
    setbackMin: 8.0,
    setbackMax: 14.0,
    treeDensity: 0.64,
    buildingMix: [
      { type: 'it_glass_tower', weight: 62 },
      { type: 'tech_campus_low', weight: 28 },
      { type: 'hotel_office', weight: 10 },
    ],
  },
  yeshwanthpur: {
    archetype: 'industrial',
    density: 0.84,
    frontageSpacing: 26,
    secondaryRows: 3,
    minHeight: 8,
    maxHeight: 22,
    setbackMin: 4.5,
    setbackMax: 9.0,
    treeDensity: 0.44,
    buildingMix: [
      { type: 'industrial_warehouse', weight: 42 },
      { type: 'factory', weight: 32 },
      { type: 'commercial_block', weight: 26 },
    ],
  },
  kia_airport: {
    archetype: 'suburban',
    density: 0.36,
    frontageSpacing: 42,
    secondaryRows: 1,
    minHeight: 7,
    maxHeight: 16,
    setbackMin: 11.0,
    setbackMax: 18.0,
    treeDensity: 0.74,
    buildingMix: [
      { type: 'tech_campus_low', weight: 45 },
      { type: 'industrial_warehouse', weight: 35 },
      { type: 'hotel_office', weight: 20 },
    ],
  },

  // WEST BENGALURU (4)
  rajajinagar: {
    archetype: 'industrial',
    density: 0.86,
    frontageSpacing: 24,
    secondaryRows: 3,
    minHeight: 8,
    maxHeight: 22,
    setbackMin: 3.5,
    setbackMax: 7.5,
    treeDensity: 0.54,
    buildingMix: [
      { type: 'factory', weight: 32 },
      { type: 'industrial_warehouse', weight: 28 },
      { type: 'apartment', weight: 24 },
      { type: 'commercial_block', weight: 16 },
    ],
  },
  vijayanagar: {
    archetype: 'residential',
    density: 0.86,
    frontageSpacing: 22,
    secondaryRows: 3,
    minHeight: 7,
    maxHeight: 18,
    setbackMin: 3.2,
    setbackMax: 6.5,
    treeDensity: 0.72,
    buildingMix: [
      { type: 'independent_house', weight: 44 },
      { type: 'apartment', weight: 34 },
      { type: 'shophouse', weight: 22 },
    ],
  },
  malleshwaram: {
    archetype: 'residential',
    density: 0.86,
    frontageSpacing: 22,
    secondaryRows: 3,
    minHeight: 6,
    maxHeight: 17,
    setbackMin: 3.5,
    setbackMax: 6.8,
    treeDensity: 0.94,
    buildingMix: [
      { type: 'independent_house', weight: 50 },
      { type: 'shophouse', weight: 26 },
      { type: 'apartment', weight: 24 },
    ],
  },
  chandra_layout: {
    archetype: 'residential',
    density: 0.78,
    frontageSpacing: 24,
    secondaryRows: 2,
    minHeight: 7,
    maxHeight: 18,
    setbackMin: 4.0,
    setbackMax: 7.5,
    treeDensity: 0.68,
    buildingMix: [
      { type: 'independent_house', weight: 48 },
      { type: 'apartment', weight: 38 },
      { type: 'suburban_villa', weight: 14 },
    ],
  },
};

const _cubbonCenter = getDistrictCenter('cubbon_park');
const _lalbaghCenter = { x: -85, z: 185 };

export interface ZonedDistrictInfo {
  district: DistrictDef;
  profile: DistrictArchetypeProfile;
  urbanBlend: number; // 1.0 at urban core -> 0.35 in distant inter-corridor belt
  isParkPreserve: boolean;
}

export function isInsideParkPreserve(x: number, z: number): boolean {
  if (Math.hypot(x - _cubbonCenter.x, z - _cubbonCenter.z) < 92) return true;
  if (Math.hypot(x - _lalbaghCenter.x, z - _lalbaghCenter.z) < 96) return true;
  return false;
}

export function classifyCityZone(x: number, z: number): ZonedDistrictInfo {
  let closest = DISTRICTS[0];
  let bestDistSq = Infinity;
  for (let i = 0; i < DISTRICTS.length; i++) {
    const d = DISTRICTS[i];
    const dx = x - d.x;
    const dz = z - d.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      closest = d;
    }
  }
  const dist = Math.sqrt(bestDistSq);
  const parkPreserve = isInsideParkPreserve(x, z);
  const profile = parkPreserve
    ? DISTRICT_ARCHETYPES.cubbon_park
    : DISTRICT_ARCHETYPES[closest.id];
  const falloffRadius = closest.radius * 2.1;
  const urbanBlend = Math.max(0.32, Math.min(1.0, 1.0 - Math.max(0, dist - closest.radius * 0.45) / falloffRadius));
  return {
    district: closest,
    profile,
    urbanBlend,
    isParkPreserve: parkPreserve,
  };
}

export function pickBuildingTypeForProfile(
  profile: DistrictArchetypeProfile,
  randVal: number,
  isFrontage: boolean
): CityBuildingType {
  // Bias commercial shopfronts onto road frontage and apartments/villas into secondary rows
  const adjusted = profile.buildingMix.map((entry) => {
    let w = entry.weight;
    if (isFrontage && (entry.type === 'shophouse' || entry.type === 'commercial_block')) {
      w *= 1.4;
    } else if (!isFrontage && (entry.type === 'apartment' || entry.type === 'independent_house' || entry.type === 'suburban_villa')) {
      w *= 1.5;
    }
    return { type: entry.type, weight: w };
  });
  const total = adjusted.reduce((acc, cur) => acc + cur.weight, 0) || 1;
  let cursor = randVal * total;
  for (let i = 0; i < adjusted.length; i++) {
    cursor -= adjusted[i].weight;
    if (cursor <= 0) return adjusted[i].type;
  }
  return adjusted[0].type;
}
