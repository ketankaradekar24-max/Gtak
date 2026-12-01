import fs from 'fs';
import path from 'path';

/**
 * Reproducible GIS-to-Game Pipeline for Bengaluru Open-World Infrastructure
 * CRS: EPSG:32643 (WGS84 / UTM Zone 43N)
 * Datum Origin (0, 0): Vidhana Soudha (12.9797° N, 77.5907° E)
 * Scale: 1 Three.js unit = 1 metre (+X = East, -Z = North)
 * Sector size: 1000m x 1000m
 * Provenance: OpenStreetMap (ODbL), BMRCL Namma Metro, BBMP / BDA Civic GIS, NHAI
 */

const ORIGIN_LAT = 12.9797;
const ORIGIN_LON = 77.5907;
const SECTOR_SIZE = 1000;
const SOURCE_DATE = '2026-11-25';
const LICENCE = 'OpenStreetMap contributors (ODbL) / BMRCL / BBMP Civic Open Data Reference';

const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;
const UTM_LON0_RAD = (75.0 * Math.PI) / 180;

function latLonToUtm43N(lat: number, lon: number): { easting: number; northing: number } {
  const phi = (lat * Math.PI) / 180;
  const lambda = (lon * Math.PI) / 180;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const tanPhi = Math.tan(phi);
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  const T = tanPhi * tanPhi;
  const C = WGS84_EP2 * cosPhi * cosPhi;
  const A = cosPhi * (lambda - UTM_LON0_RAD);
  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;
  const M =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * WGS84_E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi));

  const easting =
    500000 +
    UTM_K0 *
      N *
      (A +
        ((1 - T + C) * A * A * A) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * WGS84_EP2) * Math.pow(A, 5)) / 120);
  const northing =
    UTM_K0 *
    (M +
      N *
        tanPhi *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * WGS84_EP2) * Math.pow(A, 6)) / 720));

  return { easting, northing };
}

const ORIGIN_UTM = latLonToUtm43N(ORIGIN_LAT, ORIGIN_LON);

export interface GisPoint {
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  sectorId: string;
}

function proj(lat: number, lon: number): GisPoint {
  const utm = latLonToUtm43N(lat, lon);
  const x = Number((utm.easting - ORIGIN_UTM.easting).toFixed(2));
  const z = Number((-(utm.northing - ORIGIN_UTM.northing)).toFixed(2));
  const sx = Math.floor(x / SECTOR_SIZE);
  const sz = Math.floor(z / SECTOR_SIZE);
  return { lat, lon, worldX: x, worldZ: z, sectorId: `${sx}_${sz}` };
}

export type RoadHierarchy =
  | 'expressway'
  | 'trunk_highway'
  | 'primary_arterial'
  | 'secondary_subarterial'
  | 'tertiary_collector'
  | 'local_street';

export type InfraStatus = 'operational' | 'under_construction' | 'proposed';

export interface GisMetadata {
  source_id: string;
  source_url: string;
  source_date: string;
  crs: 'EPSG:32643';
  licence: string;
  status: InfraStatus;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  inferred_fields: string[];
}

interface RoadSeed {
  id: string;
  name: string;
  hierarchy: RoadHierarchy;
  widthM: number;
  lanes: number;
  hasMedian: boolean;
  footpathWidthM: number;
  oneWay?: boolean;
  sourceId: string;
  confidence?: 'HIGH' | 'MEDIUM';
  inferred?: string[];
  coords: Array<[number, number]>;
}

const ROAD_SEEDS: RoadSeed[] = [
  // === CENTRAL BENGALURU CIVIC & COMMERCIAL ARTERIALS ===
  {
    id: 'rd_ambedkar_veedhi',
    name: 'Dr. B.R. Ambedkar Veedhi',
    hierarchy: 'primary_arterial',
    widthM: 21,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 3.6,
    sourceId: 'osm:way/ambedkar_veedhi',
    coords: [
      [12.9765, 77.5858], // KR Circle
      [12.9781, 77.5887], // Vikasa Soudha / GPO curve
      [12.9786, 77.5907], // Vidhana Soudha South Oval
      [12.9784, 77.5936], // High Court North Gate
      [12.9792, 77.5967], // Raj Bhavan / Mink Square
      [12.9789, 77.6004], // Chinnaswamy Gate / Queens Statue
      [12.9767, 77.6038], // Anil Kumble Circle approach
    ],
  },
  {
    id: 'rd_mg_road',
    name: 'Mahatma Gandhi (MG) Road',
    hierarchy: 'primary_arterial',
    widthM: 22,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 4.0,
    sourceId: 'osm:way/mg_road_blr',
    coords: [
      [12.9763, 77.5996], // Anil Kumble Circle
      [12.9756, 77.6032], // St. Mark's / Barton Centre
      [12.9755, 77.6066], // MG Road Metro / Church St Cross
      [12.9746, 77.6112], // Plaza / Webbs
      [12.9736, 77.6164], // Cauvery / Mayo Hall
      [12.9735, 77.6202], // Trinity Circle
    ],
  },
  {
    id: 'rd_church_street',
    name: 'Church Street',
    hierarchy: 'tertiary_collector',
    widthM: 10.5,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 3.2,
    oneWay: true,
    sourceId: 'osm:way/church_street_blr',
    coords: [
      [12.9752, 77.6012],
      [12.975, 77.6046],
      [12.9746, 77.6075],
      [12.9742, 77.6098],
    ],
  },
  {
    id: 'rd_brigade_road',
    name: 'Brigade Road',
    hierarchy: 'secondary_subarterial',
    widthM: 14,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 3.5,
    oneWay: true,
    sourceId: 'osm:way/brigade_road_blr',
    coords: [
      [12.9751, 77.6069], // Cauvery Emporium MG Rd junction
      [12.9731, 77.6072], // Mota Royal Arcade
      [12.9711, 77.6074], // Brigade Towers / Residency Cross
      [12.9682, 77.6077], // Vellara / Richmond junction
    ],
  },
  {
    id: 'rd_residency_road',
    name: 'Residency Road',
    hierarchy: 'primary_arterial',
    widthM: 17,
    lanes: 3,
    hasMedian: false,
    footpathWidthM: 3.0,
    sourceId: 'osm:way/residency_road_blr',
    coords: [
      [12.9718, 77.5966], // Cash Pharmacy / UB City corner
      [12.9714, 77.6014], // Bishop Cotton
      [12.9711, 77.6074], // Brigade Rd Cross
      [12.9708, 77.6134], // Opera House
      [12.9714, 77.6194], // Mayo Hall / Richmond
    ],
  },
  {
    id: 'rd_richmond_road',
    name: 'Richmond Road & Richmond Circle',
    hierarchy: 'primary_arterial',
    widthM: 18,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.8,
    sourceId: 'osm:way/richmond_road_blr',
    coords: [
      [12.9644, 77.5948], // Richmond Circle
      [12.9665, 77.6004], // Sacred Heart / Baldwin
      [12.9679, 77.6064], // Vellara Junction
      [12.9698, 77.6138], // Mother Teresa Rd
      [12.9735, 77.6202], // Trinity Circle
    ],
  },
  {
    id: 'rd_kasturba_queens',
    name: 'Kasturba Road – Queens Road',
    hierarchy: 'primary_arterial',
    widthM: 18,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 3.2,
    sourceId: 'osm:way/kasturba_queens_blr',
    coords: [
      [12.9912, 77.5978], // Queens Rd North / Cantt
      [12.9848, 77.5975], // Minsk / Indian Express
      [12.9789, 77.5978], // Queens Statue / Chinnaswamy
      [12.9746, 77.5965], // Cubbon Museum / Visvesvaraya
      [12.9716, 77.5955], // UB City / Kasturba
      [12.9672, 77.5939], // Hudson Circle
    ],
  },
  {
    id: 'rd_vittal_mallya',
    name: 'Vittal Mallya Road & Lavelle Road',
    hierarchy: 'secondary_subarterial',
    widthM: 14,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 2.8,
    sourceId: 'osm:way/vittal_mallya_blr',
    coords: [
      [12.9716, 77.5955], // Kasturba / UB City
      [12.9718, 77.5988], // Mallya Hospital / JW Marriott
      [12.9742, 77.5998], // Lavelle Rd North -> Anil Kumble
      [12.9763, 77.5996],
    ],
  },
  {
    id: 'rd_commercial_st_shivaji',
    name: 'Kamaraj Road – Commercial Street – Shivajinagar',
    hierarchy: 'secondary_subarterial',
    widthM: 13.5,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 3.0,
    sourceId: 'osm:way/commercial_st_blr',
    coords: [
      [12.9748, 77.6085], // Kamaraj Rd at MG Rd
      [12.9788, 77.6084], // Cubbon Rd Cross
      [12.9822, 77.6083], // Commercial Street spine
      [12.9857, 77.6057], // Shivajinagar Bus Terminus
      [12.9896, 77.6032], // Bamboo Bazaar / Coles Park
      [12.9937, 77.598],  // Cantonment Station
    ],
  },
  {
    id: 'rd_cubbon_nrupathunga_hudson',
    name: 'Nrupathunga Road – Hudson Circle – JC Road',
    hierarchy: 'primary_arterial',
    widthM: 19,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 3.0,
    sourceId: 'osm:way/nrupathunga_jc_blr',
    coords: [
      [12.9765, 77.5858], // KR Circle
      [12.972, 77.5872],  // RBI / Yavanika
      [12.9672, 77.5892], // Corporation / Hudson Circle
      [12.9648, 77.5855], // Town Hall
      [12.9633, 77.5764], // KR Market / City Market
    ],
  },
  {
    id: 'rd_sheshadri_majestic',
    name: 'Sheshadri Road – Majestic KBS – Anand Rao Circle',
    hierarchy: 'primary_arterial',
    widthM: 18,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 3.0,
    sourceId: 'osm:way/sheshadri_majestic_blr',
    coords: [
      [12.9765, 77.5858], // KR Circle
      [12.9776, 77.5818], // Freedom Park
      [12.9786, 77.5778], // Anand Rao Circle
      [12.9778, 77.5713], // Majestic / KSR Station
      [12.9757, 77.5642], // Okalipuram / Sujata
    ],
  },
  {
    id: 'rd_race_course_chalukya',
    name: 'Palace Road – Chalukya Circle – Race Course Road',
    hierarchy: 'primary_arterial',
    widthM: 19,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 3.2,
    sourceId: 'osm:way/race_course_blr',
    coords: [
      [12.9781, 77.5887], // Vidhana Soudha West Gate
      [12.9828, 77.5885], // Chalukya Circle (Basaveshwara Circle)
      [12.9834, 77.5825], // Race Course West
      [12.9866, 77.5795], // Shivananda Circle
      [12.9947, 77.5747], // Seshadripuram
    ],
  },

  // === NATIONAL HIGHWAYS & EXPRESSWAYS ===
  {
    id: 'rd_nh44_bellary',
    name: 'NH-44 Bellary Road & KIA Elevated Expressway',
    hierarchy: 'expressway',
    widthM: 25,
    lanes: 6,
    hasMedian: true,
    footpathWidthM: 2.5,
    sourceId: 'osm:way/nh44_bellary_blr',
    coords: [
      [12.9828, 77.5885], // Chalukya Circle
      [12.9921, 77.5902], // Windsor Manor / Raj Bhavan North
      [12.9988, 77.5904], // Bangalore Palace / Cauvery Theatre
      [13.0128, 77.5868], // Mekhri Circle
      [13.0252, 77.5888], // CBI / Ganga Nagar
      [13.0398, 77.5912], // Hebbal Interchange
      [13.0592, 77.5944], // Kodigehalli
      [13.0785, 77.5972], // Jakkur Aerodrome
      [13.1032, 77.6002], // Yelahanka Bypass
      [13.138, 77.622],   // Kogilu / Trumphet West
      [13.1822, 77.6416], // Doddajala / Trumpet
      [13.1986, 77.7066], // KIA Terminal T1/T2
    ],
  },
  {
    id: 'rd_nh44_hosur',
    name: 'NH-44 Hosur Road (Vellara – St. John’s – Silk Board – E-City – Attibele)',
    hierarchy: 'expressway',
    widthM: 24,
    lanes: 6,
    hasMedian: true,
    footpathWidthM: 2.5,
    sourceId: 'osm:way/nh44_hosur_blr',
    coords: [
      [12.9679, 77.6064], // Vellara
      [12.9565, 77.6085], // Anepalya
      [12.9422, 77.6145], // Adugodi / Dairy Link
      [12.9312, 77.6212], // St. John's / Madivala
      [12.9177, 77.6233], // Central Silk Board
      [12.9052, 77.6268], // Bommanahalli
      [12.8884, 77.6382], // Kudlu Gate
      [12.8665, 77.6512], // Hosa Road
      [12.8452, 77.6602], // Electronic City Phase 1
      [12.826, 77.681],   // Hebbagodi
      [12.8152, 77.6911], // Bommasandra
      [12.7809, 77.7714], // Attibele Border
    ],
  },
  {
    id: 'rd_nh48_tumkur',
    name: 'NH-48 Tumakuru Road (Majestic – Yeshwanthpur – Peenya – BIEC)',
    hierarchy: 'trunk_highway',
    widthM: 22,
    lanes: 6,
    hasMedian: true,
    footpathWidthM: 2.4,
    sourceId: 'osm:way/nh48_tumkur_blr',
    coords: [
      [12.9947, 77.5747], // Seshadripuram / Malleshwaram Link
      [13.0055, 77.5655], // Malleshwaram 18th Cross
      [13.0165, 77.5554], // Sandal Soap / Orion
      [13.0268, 77.5432], // Yeshwanthpur
      [13.0308, 77.5275], // Goraguntepalya
      [13.0329, 77.515],  // Peenya Industrial
      [13.041, 77.4985],  // Jalahalli / Dasarahalli
      [13.0623, 77.4754], // Madavara / BIEC
    ],
  },
  {
    id: 'rd_nh75_old_madras',
    name: 'NH-75 Old Madras Road (Trinity – Indiranagar – KR Puram – Hoskote)',
    hierarchy: 'trunk_highway',
    widthM: 21,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.5,
    sourceId: 'osm:way/nh75_omr_blr',
    coords: [
      [12.9735, 77.6202], // Trinity
      [12.9788, 77.6288], // Ulsoor / Murphy Town
      [12.9845, 77.6414], // Swami Vivekananda / Indiranagar North
      [12.9908, 77.6525], // Baiyappanahalli
      [12.9958, 77.674],  // Tin Factory / Benniganahalli
      [13.0012, 77.6961], // KR Puram Hanging Bridge
      [13.0124, 77.7215], // Bhattarahalli
      [13.028, 77.748],   // Hoskote Road
    ],
  },
  {
    id: 'rd_nh275_mysore',
    name: 'NH-275 Mysuru Road (KR Market – Sirsi Circle – Nayandahalli – Kengeri – Kumbalgodu)',
    hierarchy: 'trunk_highway',
    widthM: 21,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.4,
    sourceId: 'osm:way/nh275_mysore_blr',
    coords: [
      [12.9633, 77.5764], // KR Market
      [12.9602, 77.5648], // Sirsi Circle
      [12.9548, 77.5472], // Deepanjali Nagar / Satellite Bus Stand
      [12.9445, 77.5238], // Nayandahalli
      [12.9338, 77.5102], // Pantarpalya / RR Nagar Arch
      [12.9145, 77.4892], // Pattanagere
      [12.9078, 77.4765], // Kengeri
      [12.8799, 77.4465], // Kumbalgodu
    ],
  },
  {
    id: 'rd_nh948_kanakapura',
    name: 'NH-948 Kanakapura Road (KR Market – Lalbagh West – Banashankari – Silk Institute)',
    hierarchy: 'primary_arterial',
    widthM: 18,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.6,
    sourceId: 'osm:way/nh948_kanakapura_blr',
    coords: [
      [12.9633, 77.5764], // KR Market
      [12.9522, 77.5782], // Lalbagh West Gate
      [12.9388, 77.5792], // South End Circle
      [12.9296, 77.5802], // Jayanagar / RV Road North
      [12.9218, 77.5778], // RV Road Metro
      [12.9154, 77.5736], // Banashankari Temple
      [12.8935, 77.5582], // Konanakunte
      [12.8617, 77.5301], // Silk Institute
    ],
  },
  {
    id: 'rd_nice_peripheral',
    name: 'NICE Peripheral Ring Expressway',
    hierarchy: 'expressway',
    widthM: 24,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 1.5,
    sourceId: 'osm:way/nice_expressway_blr',
    coords: [
      [13.0623, 77.4754], // Madavara Tumkur Rd
      [13.012, 77.472],   // Magadi Rd NICE
      [12.944, 77.488],   // Mysuru Rd NICE
      [12.898, 77.52],    // RR Nagar / Hemmigepura
      [12.874, 77.551],   // Kanakapura Rd NICE
      [12.866, 77.596],   // Bannerghatta NICE
      [12.8452, 77.6602], // Electronic City NICE
    ],
  },

  // === OUTER RING ROAD (FULL CURVED 6-LANE LOOP) ===
  {
    id: 'rd_orr_south_east',
    name: 'Outer Ring Road (Silk Board – Agara – Iblur – Bellandur – Marathahalli – KR Puram)',
    hierarchy: 'expressway',
    widthM: 24,
    lanes: 6,
    hasMedian: true,
    footpathWidthM: 2.5,
    sourceId: 'osm:way/orr_se_blr',
    coords: [
      [12.9177, 77.6233], // Central Silk Board
      [12.9196, 77.6375], // HSR 27th Main
      [12.9228, 77.6495], // Agara Interchange
      [12.9215, 77.6648], // Iblur Junction
      [12.9279, 77.6762], // Bellandur Ecospace
      [12.9362, 77.6865], // Devarabeesanahalli
      [12.9455, 77.6945], // Kadubeesanahalli
      [12.9591, 77.6974], // Marathahalli Bridge
      [12.9795, 77.6945], // Doddanekundi
      [12.991, 77.687],   // Mahadevapura
      [13.0012, 77.6961], // KR Puram Tin Factory
    ],
  },
  {
    id: 'rd_orr_north',
    name: 'Outer Ring Road North (KR Puram – Horamavu – Lingarajapuram – Nagawara – Hebbal)',
    hierarchy: 'expressway',
    widthM: 23,
    lanes: 6,
    hasMedian: true,
    footpathWidthM: 2.4,
    sourceId: 'osm:way/orr_north_blr',
    coords: [
      [13.0012, 77.6961], // KR Puram
      [13.0145, 77.672],  // Kasturi Nagar / Ramamurthy Nagar
      [13.0218, 77.656],  // Horamavu Signal
      [13.0225, 77.6415], // Kalyan Nagar / HRBR
      [13.024, 77.6305],  // Hennur Cross
      [13.0358, 77.6205], // Nagawara / Manyata
      [13.0412, 77.608],  // Veerannapalya
      [13.0398, 77.5912], // Hebbal Interchange
    ],
  },
  {
    id: 'rd_orr_west_south',
    name: 'Outer Ring Road West & South (Hebbal – BEL – Goraguntepalya – Sumanahalli – Nayandahalli – BSK – Jayadeva – Silk Board)',
    hierarchy: 'expressway',
    widthM: 22,
    lanes: 6,
    hasMedian: true,
    footpathWidthM: 2.4,
    sourceId: 'osm:way/orr_ws_blr',
    coords: [
      [13.0398, 77.5912], // Hebbal
      [13.0372, 77.5682], // Lottegollahalli
      [13.0315, 77.5475], // BEL / Mathikere
      [13.0285, 77.5305], // Goraguntepalya
      [13.006, 77.523],   // Laggere
      [12.9815, 77.519],  // Sumanahalli / Magadi Rd ORR
      [12.9615, 77.518],  // Nagarbhavi Circle
      [12.9445, 77.5238], // Nayandahalli
      [12.9312, 77.5378], // Hosakerehalli / Ittamadu
      [12.9222, 77.554],  // Devegowda Petrol Bunk / Kattriguppe
      [12.9154, 77.5736], // Banashankari
      [12.9112, 77.5882], // JP Nagar 3rd Phase
      [12.9165, 77.6001], // Jayadeva Interchange
      [12.9166, 77.6115], // BTM 2nd Stage
      [12.9177, 77.6233], // Central Silk Board
    ],
  },

  // === MAJOR RADIAL & INNER ARTERIALS ===
  {
    id: 'rd_inner_ring_indira_kora',
    name: 'Indiranagar 100ft Road – Domlur – Koramangala Inner Ring Road',
    hierarchy: 'primary_arterial',
    widthM: 18,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 3.0,
    sourceId: 'osm:way/irr_indira_kora_blr',
    coords: [
      [12.9845, 77.6414], // Old Madras Rd / CMH
      [12.9784, 77.6408], // Indiranagar 100ft / 12th Main
      [12.9675, 77.6384], // Indiranagar BDA
      [12.9608, 77.6361], // Domlur Flyover
      [12.9502, 77.6322], // EGL / Ejipura
      [12.9388, 77.6272], // Sony World Signal Koramangala
      [12.9352, 77.6245], // Koramangala 4th/3rd Block
      [12.9265, 77.6228], // Koramangala Water Tank -> Hosur Rd
      [12.9177, 77.6233], // Silk Board
    ],
  },
  {
    id: 'rd_old_airport_varthur',
    name: 'Old Airport Road – Marathahalli – Varthur Main Road',
    hierarchy: 'primary_arterial',
    widthM: 19,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.6,
    sourceId: 'osm:way/old_airport_varthur_blr',
    coords: [
      [12.9735, 77.6202], // Trinity
      [12.9652, 77.6284], // Command Hospital / Victoria Rd
      [12.9608, 77.6361], // Domlur Flyover
      [12.9592, 77.6606], // HAL Aerospace Museum
      [12.9574, 77.6792], // Yemlur / Kempapura
      [12.9591, 77.6974], // Marathahalli
      [12.9558, 77.721],  // Kundalahalli Gate
      [12.9512, 77.737],  // Ramagondanahalli
      [12.9407, 77.7466], // Varthur Lake / Kodi
    ],
  },
  {
    id: 'rd_whitefield_itpl',
    name: 'ITPL Main Road – Whitefield – Hope Farm – Kadugodi',
    hierarchy: 'primary_arterial',
    widthM: 18,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.8,
    sourceId: 'osm:way/whitefield_itpl_blr',
    coords: [
      [12.9958, 77.698],  // KR Puram East
      [12.9895, 77.7137], // Hoodi Circle
      [12.9874, 77.7265], // Graphite India / Kundalahalli Link
      [12.9847, 77.735],  // ITPL Ascendas
      [12.9839, 77.7521], // Hope Farm Circle
      [12.9964, 77.761],  // Kadugodi / Whitefield Railway
    ],
  },
  {
    id: 'rd_whitefield_main_south',
    name: 'Whitefield Main Road – Brookefield – Kundalahalli',
    hierarchy: 'secondary_subarterial',
    widthM: 15,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 2.5,
    sourceId: 'osm:way/whitefield_main_blr',
    coords: [
      [12.9591, 77.6974], // Marathahalli
      [12.9657, 77.7188], // Brookefield AECS
      [12.9742, 77.7365], // Vydehi / Kundalahalli
      [12.9698, 77.75],   // Whitefield Forum / Main Rd
      [12.9839, 77.7521], // Hope Farm Circle
    ],
  },
  {
    id: 'rd_sarjapur_road',
    name: 'Sarjapur Road (Koramangala – Iblur – Carmelaram – Sarjapur)',
    hierarchy: 'primary_arterial',
    widthM: 18,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.5,
    sourceId: 'osm:way/sarjapur_road_blr',
    coords: [
      [12.9265, 77.6228], // Koramangala Water Tank
      [12.9235, 77.6435], // Jakkasandra / Agara North
      [12.9215, 77.6648], // Iblur Junction
      [12.912, 77.685],   // Kaikondrahalli / Doddakannelli
      [12.9045, 77.714],  // Carmelaram
      [12.8816, 77.7538], // Dommasandra
    ],
  },
  {
    id: 'rd_bannerghatta_dairy',
    name: 'Bannerghatta Road (Richmond – Dairy Circle – Jayadeva – IIM-B – NICE)',
    hierarchy: 'primary_arterial',
    widthM: 18,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.6,
    sourceId: 'osm:way/bannerghatta_blr',
    coords: [
      [12.9644, 77.5948], // Richmond Circle
      [12.9554, 77.5931], // Shantinagar
      [12.942, 77.5988],  // Dairy Circle
      [12.9295, 77.5998], // Sagar / Gurappanapalya
      [12.9165, 77.6001], // Jayadeva Interchange
      [12.8959, 77.5994], // IIM Bangalore / Bilekahalli
      [12.866, 77.596],   // NICE Bannerghatta
    ],
  },
  {
    id: 'rd_chord_road_west',
    name: 'Chord Road – Dr. Rajkumar Road (Yeshwanthpur – Rajajinagar – Vijayanagar – Attiguppe)',
    hierarchy: 'primary_arterial',
    widthM: 18.5,
    lanes: 4,
    hasMedian: true,
    footpathWidthM: 2.8,
    sourceId: 'osm:way/chord_road_blr',
    coords: [
      [13.0268, 77.5432], // Yeshwanthpur
      [13.0098, 77.5511], // ISKCON Rajajinagar
      [12.9982, 77.553],  // Rajajinagar Metro / 1st Block
      [12.9875, 77.5482], // Basaveshwaranagar / Modi Hospital
      [12.9742, 77.5455], // Hosahalli
      [12.9708, 77.5374], // Vijayanagar Metro
      [12.9602, 77.5395], // Attiguppe / Mysuru Rd link
    ],
  },
  {
    id: 'rd_magadi_road',
    name: 'Magadi Road (Majestic – Hosahalli – Tollgate – Sumanahalli)',
    hierarchy: 'secondary_subarterial',
    widthM: 15,
    lanes: 3,
    hasMedian: false,
    footpathWidthM: 2.5,
    sourceId: 'osm:way/magadi_road_blr',
    coords: [
      [12.9778, 77.5713], // Majestic
      [12.9765, 77.5588], // Magadi Rd Metro / Leprosy Hospital
      [12.9757, 77.5482], // Tollgate
      [12.9792, 77.535],  // Kamakshipalya
      [12.9815, 77.519],  // Sumanahalli
    ],
  },
  {
    id: 'rd_sankey_malleshwaram',
    name: 'Sankey Road – Margosa Road (Chalukya – Sadashivanagar – Malleshwaram – Mekhri)',
    hierarchy: 'secondary_subarterial',
    widthM: 15.5,
    lanes: 3,
    hasMedian: false,
    footpathWidthM: 2.8,
    sourceId: 'osm:way/sankey_road_blr',
    coords: [
      [12.9828, 77.5885], // Chalukya Circle
      [12.9942, 77.5825], // Bhashyam Circle / Sankey Tank South
      [13.0056, 77.575],  // Sadashivanagar
      [13.0128, 77.5868], // Mekhri Circle
    ],
  },
  {
    id: 'rd_jayanagar_grid_spines',
    name: 'Jayanagar 11th Main – South End – Ashoka Pillar Boulevard',
    hierarchy: 'secondary_subarterial',
    widthM: 14.5,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 3.0,
    sourceId: 'osm:way/jayanagar_4th_block_blr',
    coords: [
      [12.9417, 77.5755], // Basavanagudi Bull Temple / Bugle Rock
      [12.9388, 77.5828], // Ashoka Pillar
      [12.9299, 77.5838], // Jayanagar 4th Block Complex
      [12.9218, 77.5842], // East End Jayanagar
      [12.9165, 77.6001], // Jayadeva link
    ],
  },
  {
    id: 'rd_manyata_thanisandra',
    name: 'Tannery Road – Nagawara – Thanisandra Main Road',
    hierarchy: 'secondary_subarterial',
    widthM: 15,
    lanes: 3,
    hasMedian: false,
    footpathWidthM: 2.2,
    sourceId: 'osm:way/thanisandra_blr',
    coords: [
      [12.9937, 77.598],  // Cantonment
      [13.0055, 77.6115], // Frazer / Pottery Town
      [13.0215, 77.617],  // Tannery Rd North
      [13.0358, 77.6205], // Nagawara
      [13.0562, 77.623],  // Thanisandra
      [13.091, 77.638],   // Hegde Nagar
    ],
  },
  {
    id: 'rd_ecity_neeladri',
    name: 'Electronic City Phase 1 – Wipro Gate – Neeladri Road',
    hierarchy: 'secondary_subarterial',
    widthM: 15,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 2.6,
    sourceId: 'osm:way/ecity_neeladri_blr',
    coords: [
      [12.8452, 77.6602], // E-City Toll / Hosur Rd
      [12.8415, 77.6545], // Wipro / Infosys Gate
      [12.8385, 77.6462], // Neeladri Road Spine
      [12.8482, 77.6412], // Bettadasanapura Link
    ],
  },
  {
    id: 'rd_cmh_indiranagar',
    name: 'CMH Road & 12th Main Indiranagar',
    hierarchy: 'tertiary_collector',
    widthM: 13,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 2.8,
    sourceId: 'osm:way/cmh_indiranagar_blr',
    coords: [
      [12.9765, 77.6267], // Halasuru Metro
      [12.9784, 77.6386], // Indiranagar Metro / CMH
      [12.9784, 77.6468], // Chinmaya Mission Hospital East
      [12.9718, 77.6412], // 12th Main South
      [12.9675, 77.6384], // Indiranagar BDA
    ],
  },
  // === CONNECTING NEIGHBOURHOOD COLLECTOR ARCS (eliminating rectangular grid look) ===
  {
    id: 'rd_peenya_industrial_spine',
    name: 'Peenya 2nd Stage Industrial Estate Loop',
    hierarchy: 'tertiary_collector',
    widthM: 14,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 2.0,
    sourceId: 'osm:way/peenya_estate_blr',
    coords: [
      [13.0329, 77.515],  // Peenya NH-48
      [13.0225, 77.5112], // Peenya 2nd Stage
      [13.012, 77.5165],  // Rajagopal Nagar
      [13.006, 77.523],   // Laggere ORR
    ],
  },
  {
    id: 'rd_rajajinagar_west_of_chord',
    name: 'West of Chord Road & Mahalakshmi Layout',
    hierarchy: 'tertiary_collector',
    widthM: 13.5,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 2.4,
    sourceId: 'osm:way/west_of_chord_blr',
    coords: [
      [13.0125, 77.5415], // Mahalakshmi Layout
      [12.9995, 77.541],  // Rajajinagar 2nd Stage
      [12.9875, 77.5418], // Basaveshwaranagar 8th Main
      [12.9719, 77.533],  // Vijayanagar Bus Stand
    ],
  },
  {
    id: 'rd_hsr_27th_main',
    name: 'HSR Layout 27th Main & 19th Main Spine',
    hierarchy: 'tertiary_collector',
    widthM: 14,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 2.6,
    sourceId: 'osm:way/hsr_27th_main_blr',
    coords: [
      [12.9196, 77.6375], // ORR HSR 27th Main North
      [12.9102, 77.6388], // HSR Sector 1/2
      [12.9022, 77.6435], // Parangipalya / Haralur link
      [12.912, 77.6525],  // Agara East -> HSR Sector 2
    ],
  },
  {
    id: 'rd_yelahanka_new_town',
    name: 'Yelahanka New Town – Doddaballapur Road – Dairy Circle North',
    hierarchy: 'secondary_subarterial',
    widthM: 15,
    lanes: 2,
    hasMedian: false,
    footpathWidthM: 2.5,
    sourceId: 'osm:way/yelahanka_new_town_blr',
    coords: [
      [13.1032, 77.6002], // Yelahanka Old Town NH44
      [13.1012, 77.584],  // Yelahanka New Town
      [13.1155, 77.575],  // Doddaballapur Rd North
      [13.0845, 77.576],  // Vidyaranyapura North
    ],
  },
];

export interface FlyoverSeed {
  id: string;
  name: string;
  corridorName: string;
  centerLat: number;
  centerLon: number;
  deckHeightM: number;
  widthM: number;
  status: InfraStatus;
  style: 'linear_flyover' | 'multi_arm_interchange' | 'cable_stayed' | 'elevated_expressway' | 'proposed_tunnel_dpr';
  pierSpacingM: number;
  hasRamps: boolean;
  arms: Array<{
    name: string;
    widthM?: number;
    deckHeightM?: number;
    rampStart?: boolean;
    rampEnd?: boolean;
    coords: Array<[number, number]>;
  }>;
  sourceId: string;
  notes: string;
}

const FLYOVER_SEEDS: FlyoverSeed[] = [
  {
    id: 'fly_hebbal',
    name: 'Hebbal Flyover & Interchange',
    corridorName: 'NH-44 Bellary Rd × Outer Ring Road',
    centerLat: 13.0398,
    centerLon: 77.5912,
    deckHeightM: 7.4,
    widthM: 13.5,
    status: 'operational',
    style: 'multi_arm_interchange',
    pierSpacingM: 32,
    hasRamps: true,
    sourceId: 'nhai:hebbal_interchange',
    notes: 'Multi-arm elevated interchange carrying NH-44 over ORR with curved airport/KR Puram/Tumakuru ramps.',
    arms: [
      {
        name: 'NH-44 Main Spine Overpass',
        widthM: 14.5,
        deckHeightM: 7.4,
        rampStart: true,
        rampEnd: true,
        coords: [
          [13.0315, 77.5898],
          [13.0358, 77.5906],
          [13.0398, 77.5912],
          [13.0445, 77.592],
          [13.049, 77.5928],
        ],
      },
      {
        name: 'ORR–Airport Curved Loop Ramp',
        widthM: 9.5,
        deckHeightM: 10.6,
        rampStart: true,
        rampEnd: true,
        coords: [
          [13.0408, 77.6015],
          [13.0402, 77.5955],
          [13.0398, 77.5918],
          [13.0425, 77.5916],
          [13.0472, 77.5925],
        ],
      },
      {
        name: 'Westbound ORR Flyover Loop',
        widthM: 9.2,
        deckHeightM: 6.4,
        rampStart: true,
        rampEnd: true,
        coords: [
          [13.0342, 77.5902],
          [13.0385, 77.5896],
          [13.0392, 77.585],
          [13.0384, 77.5795],
        ],
      },
    ],
  },
  {
    id: 'fly_silk_board',
    name: 'Central Silk Board Multi-Level Interchange',
    corridorName: 'Outer Ring Road × NH-44 Hosur Road',
    centerLat: 12.9177,
    centerLon: 77.6233,
    deckHeightM: 7.2,
    widthM: 13.0,
    status: 'operational',
    style: 'multi_arm_interchange',
    pierSpacingM: 32,
    hasRamps: true,
    sourceId: 'bmrcl_nhai:central_silk_board',
    notes: 'Multi-level ORR-Hosur Rd flyover with Ragigudda/BTM upper arm and HSR-HSR curved ramp.',
    arms: [
      {
        name: 'ORR East-West Overpass',
        widthM: 13.5,
        deckHeightM: 7.2,
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9168, 77.6145],
          [12.9173, 77.619],
          [12.9177, 77.6233],
          [12.9185, 77.629],
          [12.9192, 77.634],
        ],
      },
      {
        name: 'Hosur Rd – ORR HSR Loop Ramp',
        widthM: 9.2,
        deckHeightM: 10.4,
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9102, 77.6252],
          [12.9145, 77.6242],
          [12.9178, 77.6238],
          [12.9188, 77.6285],
          [12.9195, 77.6345],
        ],
      },
    ],
  },
  {
    id: 'fly_kr_puram',
    name: 'KR Puram Cable-Stayed & ORR Interchange',
    corridorName: 'NH-75 Old Madras Rd × ORR',
    centerLat: 13.0012,
    centerLon: 77.6961,
    deckHeightM: 8.6,
    widthM: 14.5,
    status: 'operational',
    style: 'cable_stayed',
    pierSpacingM: 36,
    hasRamps: true,
    sourceId: 'nhai:kr_puram_cable_bridge',
    notes: 'Iconic A-frame pylon cable-stayed bridge crossing railway & Old Madras Road junction.',
    arms: [
      {
        name: 'Cable-Stayed Main Span',
        widthM: 14.5,
        deckHeightM: 8.6,
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9965, 77.6845],
          [12.9992, 77.6905],
          [13.0012, 77.6961],
          [13.0038, 77.702],
          [13.0072, 77.709],
        ],
      },
      {
        name: 'ORR – Tin Factory Slip Ramp',
        widthM: 9.0,
        deckHeightM: 6.4,
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9922, 77.6878],
          [12.9975, 77.6902],
          [13.001, 77.6952],
          [13.0055, 77.6948],
        ],
      },
    ],
  },
  {
    id: 'fly_jayadeva',
    name: 'Jayadeva Grade-Separated Double-Decker Corridor',
    corridorName: 'ORR × Bannerghatta Road',
    centerLat: 12.9165,
    centerLon: 77.6001,
    deckHeightM: 7.4,
    widthM: 13.5,
    status: 'operational',
    style: 'multi_arm_interchange',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bmrcl:jayadeva_double_decker',
    notes: 'Integrated road flyover deck beneath Yellow/Pink Metro interchange corridor.',
    arms: [
      {
        name: 'Ragigudda – Silk Board Elevated Road',
        widthM: 13.5,
        deckHeightM: 7.4,
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9145, 77.5905],
          [12.9162, 77.5955],
          [12.9165, 77.6001],
          [12.9166, 77.6065],
          [12.9168, 77.6125],
        ],
      },
    ],
  },
  {
    id: 'fly_dairy_circle',
    name: 'Dairy Circle Flyover',
    corridorName: 'Bannerghatta Rd × Hosur Rd Link',
    centerLat: 12.942,
    centerLon: 77.5988,
    deckHeightM: 6.5,
    widthM: 12.0,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 28,
    hasRamps: true,
    sourceId: 'bbmp:dairy_circle_flyover',
    notes: 'North-South elevated arterial overpass along Bannerghatta Road.',
    arms: [
      {
        name: 'Dairy Circle Main Deck',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9475, 77.5982],
          [12.942, 77.5988],
          [12.9362, 77.5994],
        ],
      },
    ],
  },
  {
    id: 'fly_domlur',
    name: 'Domlur Flyover',
    corridorName: 'Old Airport Road × Inner Ring Road',
    centerLat: 12.9608,
    centerLon: 77.6361,
    deckHeightM: 6.8,
    widthM: 13.0,
    status: 'operational',
    style: 'multi_arm_interchange',
    pierSpacingM: 28,
    hasRamps: true,
    sourceId: 'bda:domlur_flyover',
    notes: 'Cross-grade elevated flyover at Old Airport Road and Inner Ring Road.',
    arms: [
      {
        name: 'Old Airport Overpass',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9628, 77.6298],
          [12.9608, 77.6361],
          [12.9598, 77.6435],
        ],
      },
      {
        name: 'IRR – Old Airport Ramp',
        widthM: 9.0,
        deckHeightM: 6.2,
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9542, 77.6338],
          [12.9595, 77.6358],
          [12.9604, 77.6412],
        ],
      },
    ],
  },
  {
    id: 'fly_agara',
    name: 'Agara Flyover',
    corridorName: 'ORR × Sarjapur-HSR Lake Junction',
    centerLat: 12.9228,
    centerLon: 77.6495,
    deckHeightM: 6.6,
    widthM: 13.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:agara_flyover',
    notes: '6-lane ORR elevated deck passing Agara Lake & HSR Sector 1 junction.',
    arms: [
      {
        name: 'Agara ORR Main Deck',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9206, 77.6415],
          [12.9228, 77.6495],
          [12.9222, 77.6572],
        ],
      },
    ],
  },
  {
    id: 'fly_iblur',
    name: 'Iblur Flyover',
    corridorName: 'ORR × Sarjapur Road Junction',
    centerLat: 12.9215,
    centerLon: 77.6648,
    deckHeightM: 6.8,
    widthM: 13.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:iblur_flyover',
    notes: 'Grade-separated ORR flyover over Sarjapur Road intersection.',
    arms: [
      {
        name: 'Iblur ORR Main Deck',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.922, 77.6582],
          [12.9215, 77.6648],
          [12.9248, 77.6715],
        ],
      },
    ],
  },
  {
    id: 'fly_bellandur',
    name: 'Bellandur Flyover',
    corridorName: 'ORR Bellandur Ecospace',
    centerLat: 12.9279,
    centerLon: 77.6762,
    deckHeightM: 6.6,
    widthM: 13.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:bellandur_flyover',
    notes: 'Elevated ORR bypass above Bellandur Lake / Ecospace signal.',
    arms: [
      {
        name: 'Bellandur ORR Overpass',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9242, 77.6712],
          [12.9279, 77.6762],
          [12.9318, 77.6815],
        ],
      },
    ],
  },
  {
    id: 'fly_devarabeesanahalli',
    name: 'Devarabeesanahalli Flyover',
    corridorName: 'ORR Ecoworld / Intel Junction',
    centerLat: 12.9362,
    centerLon: 77.6865,
    deckHeightM: 6.6,
    widthM: 13.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:devarabeesanahalli_flyover',
    notes: 'Elevated ORR viaduct over Devarabeesanahalli tech corridor junction.',
    arms: [
      {
        name: 'Devarabeesanahalli Deck',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9315, 77.6812],
          [12.9362, 77.6865],
          [12.9408, 77.6908],
        ],
      },
    ],
  },
  {
    id: 'fly_kadubeesanahalli',
    name: 'Kadubeesanahalli & Marathahalli ORR Flyover',
    corridorName: 'ORR × Panathur / Marathahalli Underpass–Flyover',
    centerLat: 12.9455,
    centerLon: 77.6945,
    deckHeightM: 6.8,
    widthM: 13.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:kadubeesanahalli_flyover',
    notes: 'Grade-separated ORR flyover leading toward Marathahalli Bridge.',
    arms: [
      {
        name: 'Kadubeesanahalli Deck',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9412, 77.6915],
          [12.9455, 77.6945],
          [12.9522, 77.6962],
        ],
      },
    ],
  },
  {
    id: 'fly_mahadevapura',
    name: 'Mahadevapura Flyover',
    corridorName: 'ORR North-East (Doddanekundi – Mahadevapura)',
    centerLat: 12.991,
    centerLon: 77.687,
    deckHeightM: 6.6,
    widthM: 13.0,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:mahadevapura_flyover',
    notes: 'ORR grade separator adjacent to Phoenix / Mahadevapura industrial hub.',
    arms: [
      {
        name: 'Mahadevapura Deck',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.985, 77.6902],
          [12.991, 77.687],
          [12.9968, 77.6908],
        ],
      },
    ],
  },
  {
    id: 'fly_nagavara',
    name: 'Nagawara Flyover',
    corridorName: 'ORR × Thanisandra / Manyata Gate',
    centerLat: 13.0358,
    centerLon: 77.6205,
    deckHeightM: 6.8,
    widthM: 13.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:nagawara_flyover',
    notes: 'Elevated ORR viaduct beside Nagawara Lake & Manyata Tech Park.',
    arms: [
      {
        name: 'Nagawara ORR Overpass',
        rampStart: true,
        rampEnd: true,
        coords: [
          [13.0298, 77.6258],
          [13.0358, 77.6205],
          [13.0398, 77.6135],
        ],
      },
    ],
  },
  {
    id: 'fly_lingarajapuram',
    name: 'Lingarajapuram / Hennur ORR Flyover',
    corridorName: 'ORR North × Hennur Main Rd',
    centerLat: 13.024,
    centerLon: 77.6305,
    deckHeightM: 6.5,
    widthM: 13.0,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 28,
    hasRamps: true,
    sourceId: 'bda:lingarajapuram_hennur_flyover',
    notes: 'ORR elevated flyover across Hennur Cross / Lingarajapuram corridor.',
    arms: [
      {
        name: 'Hennur ORR Overpass',
        rampStart: true,
        rampEnd: true,
        coords: [
          [13.0225, 77.6382],
          [13.024, 77.6305],
          [13.0285, 77.6262],
        ],
      },
    ],
  },
  {
    id: 'fly_nayandahalli',
    name: 'Nayandahalli Interchange',
    corridorName: 'ORR West × NH-275 Mysuru Road',
    centerLat: 12.9445,
    centerLon: 77.5238,
    deckHeightM: 7.0,
    widthM: 13.5,
    status: 'operational',
    style: 'multi_arm_interchange',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:nayandahalli_interchange',
    notes: 'Clover/ramp interchange linking Outer Ring Road with Mysuru Road.',
    arms: [
      {
        name: 'ORR Nayandahalli Deck',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9512, 77.5205],
          [12.9445, 77.5238],
          [12.9378, 77.5295],
        ],
      },
      {
        name: 'Mysuru Rd – ORR Loop',
        widthM: 9.0,
        deckHeightM: 6.0,
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9478, 77.5315],
          [12.9445, 77.5245],
          [12.9395, 77.519],
        ],
      },
    ],
  },
  {
    id: 'fly_pantarpalya',
    name: 'Pantarpalya / Mysuru Road Flyover',
    corridorName: 'NH-275 Mysuru Road near RR Nagar Arch',
    centerLat: 12.9338,
    centerLon: 77.5102,
    deckHeightM: 6.4,
    widthM: 12.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 28,
    hasRamps: true,
    sourceId: 'bbmp:pantarpalya_flyover',
    notes: 'Grade-separated Mysuru Rd viaduct outside Rajarajeshwari Nagar.',
    arms: [
      {
        name: 'Pantarpalya Overpass',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9388, 77.5158],
          [12.9338, 77.5102],
          [12.9288, 77.5045],
        ],
      },
    ],
  },
  {
    id: 'fly_sumanahalli',
    name: 'Sumanahalli Flyover',
    corridorName: 'ORR West × Magadi Road',
    centerLat: 12.9815,
    centerLon: 77.519,
    deckHeightM: 6.8,
    widthM: 13.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 30,
    hasRamps: true,
    sourceId: 'bda:sumanahalli_flyover',
    notes: 'Major western ORR flyover above Magadi Road intersection.',
    arms: [
      {
        name: 'Sumanahalli ORR Deck',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.989, 77.5205],
          [12.9815, 77.519],
          [12.9742, 77.5182],
        ],
      },
    ],
  },
  {
    id: 'fly_richmond_circle',
    name: 'Richmond Circle Flyover',
    corridorName: 'Richmond Road × Residency/Raja Ram Mohan Roy Rd',
    centerLat: 12.9644,
    centerLon: 77.5948,
    deckHeightM: 6.0,
    widthM: 10.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 26,
    hasRamps: true,
    sourceId: 'bbmp:richmond_circle_flyover',
    notes: 'Curved central city overpass connecting Double Rd toward Residency/Richmond Rd.',
    arms: [
      {
        name: 'Richmond Circle Curved Span',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9612, 77.5902],
          [12.9644, 77.5948],
          [12.966, 77.6002],
        ],
      },
    ],
  },
  {
    id: 'fly_sirsi_circle',
    name: 'Sirsi Circle Elevated Flyover',
    corridorName: 'NH-275 Mysuru Road – KR Market Spine',
    centerLat: 12.9602,
    centerLon: 77.5648,
    deckHeightM: 6.4,
    widthM: 12.0,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 26,
    hasRamps: true,
    sourceId: 'bbmp:sirsi_circle_flyover',
    notes: '2.6km historic elevated viaduct leading from Mysuru Rd tollgate into KR Market.',
    arms: [
      {
        name: 'Sirsi Circle Viaduct',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9565, 77.554],
          [12.9602, 77.5648],
          [12.9625, 77.5738],
        ],
      },
    ],
  },
  {
    id: 'fly_ananda_rao_circle',
    name: 'Ananda Rao Circle Flyover',
    corridorName: 'Sheshadri Road × Race Course / Subedar Chatram Rd',
    centerLat: 12.9786,
    centerLon: 77.5778,
    deckHeightM: 6.0,
    widthM: 10.5,
    status: 'operational',
    style: 'linear_flyover',
    pierSpacingM: 25,
    hasRamps: true,
    sourceId: 'bbmp:ananda_rao_flyover',
    notes: 'Elevated flyover linking Race Course/Maurya Hotel corridor over Sheshadri Rd.',
    arms: [
      {
        name: 'Ananda Rao Overpass',
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9825, 77.5782],
          [12.9786, 77.5778],
          [12.9742, 77.5785],
        ],
      },
    ],
  },
  {
    id: 'fly_ecity_elevated',
    name: 'Electronic City Elevated Expressway (BETL)',
    corridorName: 'NH-44 Hosur Road (Silk Board – E-City)',
    centerLat: 12.885,
    centerLon: 77.642,
    deckHeightM: 8.2,
    widthM: 15.0,
    status: 'operational',
    style: 'elevated_expressway',
    pierSpacingM: 34,
    hasRamps: true,
    sourceId: 'nhai_betl:hosur_elevated',
    notes: 'Operational tolled elevated highway above Hosur Road connecting Silk Board to Electronic City.',
    arms: [
      {
        name: 'BETL Elevated Mainline',
        widthM: 15.0,
        deckHeightM: 8.2,
        rampStart: true,
        rampEnd: true,
        coords: [
          [12.9135, 77.6248],
          [12.902, 77.629],
          [12.8884, 77.6382],
          [12.8665, 77.6512],
          [12.8485, 77.6588],
        ],
      },
    ],
  },
  {
    id: 'prop_hebbal_baptist_tunnel',
    name: 'Hebbal–Baptist Hospital Proposed Tunnel/Corridor (DPR Reference)',
    corridorName: 'NH-44 Bellary Road',
    centerLat: 13.0358,
    centerLon: 77.5905,
    deckHeightM: 0,
    widthM: 12,
    status: 'proposed',
    style: 'proposed_tunnel_dpr',
    pierSpacingM: 0,
    hasRamps: false,
    sourceId: 'dpr_ref:hebbal_baptist_tunnel',
    notes: 'PROPOSED / NON-OPERATIONAL: Retained in GIS metadata only; NOT rendered as completed operational road.',
    arms: [],
  },
];

interface RoundaboutSeed {
  id: string;
  name: string;
  lat: number;
  lon: number;
  outerRadiusM: number;
  islandRadiusM: number;
  kind: 'landscaped_circle' | 'fountain_plaza' | 'signal_junction';
  sourceId: string;
}

const ROUNDABOUT_SEEDS: RoundaboutSeed[] = [
  {
    id: 'junc_vidhana_roundabout',
    name: 'Dr. Ambedkar Veedhi Oval Plaza & Fountain',
    lat: 12.9786,
    lon: 77.5907,
    outerRadiusM: 18,
    islandRadiusM: 8.5,
    kind: 'fountain_plaza',
    sourceId: 'bbmp:vidhana_plaza_roundabout',
  },
  {
    id: 'junc_anil_kumble',
    name: 'Anil Kumble Circle (MG Rd – Queens Rd – St. Mark’s)',
    lat: 12.9763,
    lon: 77.5996,
    outerRadiusM: 22,
    islandRadiusM: 8.5,
    kind: 'landscaped_circle',
    sourceId: 'osm:node/anil_kumble_circle',
  },
  {
    id: 'junc_trinity_circle',
    name: 'Trinity Circle',
    lat: 12.9735,
    lon: 77.6202,
    outerRadiusM: 21,
    islandRadiusM: 7.5,
    kind: 'landscaped_circle',
    sourceId: 'osm:node/trinity_circle',
  },
  {
    id: 'junc_kr_circle',
    name: 'KR Circle',
    lat: 12.9765,
    lon: 77.5858,
    outerRadiusM: 22,
    islandRadiusM: 8.5,
    kind: 'landscaped_circle',
    sourceId: 'osm:node/kr_circle',
  },
  {
    id: 'junc_hudson_circle',
    name: 'Hudson Circle',
    lat: 12.9672,
    lon: 77.5892,
    outerRadiusM: 22,
    islandRadiusM: 8.5,
    kind: 'landscaped_circle',
    sourceId: 'osm:node/hudson_circle',
  },
  {
    id: 'junc_chalukya_circle',
    name: 'Basaveshwara (Chalukya) Circle',
    lat: 12.9828,
    lon: 77.5885,
    outerRadiusM: 21,
    islandRadiusM: 8.0,
    kind: 'landscaped_circle',
    sourceId: 'osm:node/chalukya_circle',
  },
  {
    id: 'junc_mekhri_circle',
    name: 'Mekhri Circle',
    lat: 13.0128,
    lon: 77.5868,
    outerRadiusM: 24,
    islandRadiusM: 9.0,
    kind: 'landscaped_circle',
    sourceId: 'osm:node/mekhri_circle',
  },
  {
    id: 'junc_hope_farm',
    name: 'Hope Farm Circle (Whitefield)',
    lat: 12.9839,
    lon: 77.7521,
    outerRadiusM: 23,
    islandRadiusM: 8.5,
    kind: 'landscaped_circle',
    sourceId: 'osm:node/hope_farm_circle',
  },
  {
    id: 'junc_sony_world',
    name: 'Sony World Signal (Koramangala)',
    lat: 12.9388,
    lon: 77.6272,
    outerRadiusM: 18,
    islandRadiusM: 0,
    kind: 'signal_junction',
    sourceId: 'osm:node/sony_world_signal',
  },
  {
    id: 'junc_mg_brigade',
    name: 'MG Road – Brigade Road Junction',
    lat: 12.9751,
    lon: 77.6069,
    outerRadiusM: 17,
    islandRadiusM: 0,
    kind: 'signal_junction',
    sourceId: 'osm:node/mg_brigade_signal',
  },
  {
    id: 'junc_cubbon_rajbhavan',
    name: 'Queens Statue / Chinnaswamy Gate',
    lat: 12.9789,
    lon: 77.5978,
    outerRadiusM: 19,
    islandRadiusM: 6.5,
    kind: 'landscaped_circle',
    sourceId: 'osm:node/queens_statue_circle',
  },
];

interface MetroSegmentSeed {
  lineId: 'purple' | 'green' | 'yellow' | 'pink' | 'blue';
  name: string;
  colorHex: string;
  status: 'operational' | 'under_construction';
  elevated: boolean;
  deckHeightM: number;
  coords: Array<[number, number]>;
  stations: Array<{
    id: string;
    name: string;
    lat: number;
    lon: number;
    underground: boolean;
    interchange?: string[];
  }>;
}

const METRO_SEGMENTS_SEED: MetroSegmentSeed[] = [
  {
    lineId: 'purple',
    name: 'Purple Line West (Challaghatta – Magadi Rd Portal)',
    colorHex: '#9333ea',
    status: 'operational',
    elevated: true,
    deckHeightM: 9.2,
    coords: [
      [12.9016, 77.4638],
      [12.9078, 77.4765],
      [12.9338, 77.5102],
      [12.9548, 77.5472],
      [12.9708, 77.5374],
      [12.9742, 77.5455],
      [12.9757, 77.5568],
      [12.9762, 77.5625],
    ],
    stations: [
      { id: 'mp_kengeri', name: 'Kengeri Metro', lat: 12.9078, lon: 77.4765, underground: false },
      { id: 'mp_vijayanagar', name: 'Vijayanagar Metro', lat: 12.9708, lon: 77.5374, underground: false },
      { id: 'mp_hosahalli', name: 'Hosahalli Metro', lat: 12.9742, lon: 77.5455, underground: false },
      { id: 'mp_magadi_rd', name: 'Magadi Road Metro', lat: 12.9757, lon: 77.5568, underground: false },
    ],
  },
  {
    lineId: 'purple',
    name: 'Purple Line Underground Core (Majestic – Central College – Vidhana Soudha – Cubbon Park)',
    colorHex: '#9333ea',
    status: 'operational',
    elevated: false,
    deckHeightM: -12,
    coords: [
      [12.9762, 77.5625],
      [12.9756, 77.5728],
      [12.9758, 77.5848],
      [12.9788, 77.5912],
      [12.9808, 77.5975],
      [12.9782, 77.6018],
    ],
    stations: [
      { id: 'mp_majestic_ug', name: 'Nadaprabhu Kempegowda Majestic', lat: 12.9756, lon: 77.5728, underground: true, interchange: ['purple', 'green'] },
      { id: 'mp_central_college_ug', name: 'Sir M. Visvesvaraya Central College', lat: 12.9758, lon: 77.5848, underground: true },
      { id: 'mp_vidhana_soudha_ug', name: 'Dr. B.R. Ambedkar Vidhana Soudha', lat: 12.9788, lon: 77.5912, underground: true },
      { id: 'mp_cubbon_park_ug', name: 'Cubbon Park Metro', lat: 12.9808, lon: 77.5975, underground: true },
    ],
  },
  {
    lineId: 'purple',
    name: 'Purple Line East (MG Rd – Indiranagar – KR Pura – Whitefield Kadugodi)',
    colorHex: '#9333ea',
    status: 'operational',
    elevated: true,
    deckHeightM: 9.4,
    coords: [
      [12.9782, 77.6018],
      [12.9756, 77.6066],
      [12.9735, 77.6202],
      [12.9765, 77.6267],
      [12.9784, 77.6386],
      [12.9908, 77.6525],
      [12.9999, 77.6776],
      [13.0012, 77.6961],
      [12.9895, 77.7137],
      [12.9847, 77.735],
      [12.9839, 77.7521],
      [12.9964, 77.761],
    ],
    stations: [
      { id: 'mp_mg_road', name: 'MG Road Metro', lat: 12.9756, lon: 77.6066, underground: false, interchange: ['purple', 'pink'] },
      { id: 'mp_trinity', name: 'Trinity Metro', lat: 12.9735, lon: 77.6202, underground: false },
      { id: 'mp_halasuru', name: 'Halasuru Metro', lat: 12.9765, lon: 77.6267, underground: false },
      { id: 'mp_indiranagar', name: 'Indiranagar Metro', lat: 12.9784, lon: 77.6386, underground: false },
      { id: 'mp_baiyappanahalli', name: 'Baiyappanahalli Metro', lat: 12.9908, lon: 77.6525, underground: false },
      { id: 'mp_kr_puram', name: 'KR Pura Metro', lat: 12.9999, lon: 77.6776, underground: false, interchange: ['purple', 'blue'] },
      { id: 'mp_hoodi', name: 'Hoodi Metro', lat: 12.9895, lon: 77.7137, underground: false },
      { id: 'mp_whitefield_kadugodi', name: 'Whitefield (Kadugodi)', lat: 12.9964, lon: 77.761, underground: false },
    ],
  },
  {
    lineId: 'green',
    name: 'Green Line North (Madavara – Peenya – Yeshwanthpur – Rajajinagar – Sampige Rd)',
    colorHex: '#16a34a',
    status: 'operational',
    elevated: true,
    deckHeightM: 9.2,
    coords: [
      [13.0623, 77.4754],
      [13.048, 77.5],
      [13.0329, 77.5197],
      [13.0268, 77.5432],
      [13.0005, 77.5496],
      [12.9905, 77.5705],
    ],
    stations: [
      { id: 'mg_madavara', name: 'Madavara Metro', lat: 13.0623, lon: 77.4754, underground: false },
      { id: 'mg_peenya', name: 'Peenya Metro', lat: 13.0329, lon: 77.5197, underground: false },
      { id: 'mg_yeshwanthpur', name: 'Yeshwanthpur Metro', lat: 13.0268, lon: 77.5432, underground: false },
      { id: 'mg_rajajinagar', name: 'Rajajinagar Metro', lat: 13.0005, lon: 77.5496, underground: false },
    ],
  },
  {
    lineId: 'green',
    name: 'Green Line Underground (Majestic – Chickpete – KR Market)',
    colorHex: '#16a34a',
    status: 'operational',
    elevated: false,
    deckHeightM: -12,
    coords: [
      [12.9905, 77.5705],
      [12.9756, 77.5728],
      [12.9697, 77.5756],
      [12.9633, 77.5764],
      [12.9562, 77.5778],
    ],
    stations: [
      { id: 'mg_chickpete', name: 'Chickpete Metro', lat: 12.9697, lon: 77.5756, underground: true },
      { id: 'mg_kr_market', name: 'KR Market Metro', lat: 12.9633, lon: 77.5764, underground: true },
    ],
  },
  {
    lineId: 'green',
    name: 'Green Line South (Lalbagh – Jayanagar – RV Road – Banashankari – Silk Institute)',
    colorHex: '#16a34a',
    status: 'operational',
    elevated: true,
    deckHeightM: 9.2,
    coords: [
      [12.9562, 77.5778],
      [12.9464, 77.58],
      [12.9296, 77.5802],
      [12.9215, 77.5803],
      [12.9154, 77.5736],
      [12.9063, 77.5857],
      [12.8617, 77.5301],
    ],
    stations: [
      { id: 'mg_lalbagh', name: 'Lalbagh Metro', lat: 12.9464, lon: 77.58, underground: false },
      { id: 'mg_jayanagar', name: 'Jayanagar Metro', lat: 12.9296, lon: 77.5802, underground: false },
      { id: 'mg_rv_road', name: 'RV Road Interchange', lat: 12.9215, lon: 77.5803, underground: false, interchange: ['green', 'yellow'] },
      { id: 'mg_banashankari', name: 'Banashankari Metro', lat: 12.9154, lon: 77.5736, underground: false },
      { id: 'mg_silk_institute', name: 'Silk Institute', lat: 12.8617, lon: 77.5301, underground: false },
    ],
  },
  {
    lineId: 'yellow',
    name: 'Yellow Line (RV Road – Jayadeva Double-Decker – Silk Board – E-City – Bommasandra)',
    colorHex: '#eab308',
    status: 'operational',
    elevated: true,
    deckHeightM: 12.8,
    coords: [
      [12.9215, 77.5803],
      [12.9165, 77.6001],
      [12.9166, 77.6101],
      [12.9177, 77.6233],
      [12.9052, 77.6268],
      [12.8884, 77.6382],
      [12.8452, 77.6602],
      [12.826, 77.681],
      [12.8152, 77.6911],
    ],
    stations: [
      { id: 'my_jayadeva', name: 'Jayadeva Hospital Metro', lat: 12.9165, lon: 77.6001, underground: false, interchange: ['yellow', 'pink'] },
      { id: 'my_btm', name: 'BTM Layout Metro', lat: 12.9166, lon: 77.6101, underground: false },
      { id: 'my_silk_board', name: 'Central Silk Board Metro', lat: 12.9177, lon: 77.6233, underground: false, interchange: ['yellow', 'blue'] },
      { id: 'my_ecity', name: 'Electronic City Metro', lat: 12.8452, lon: 77.6602, underground: false },
      { id: 'my_bommasandra', name: 'Bommasandra Metro', lat: 12.8152, lon: 77.6911, underground: false },
    ],
  },
  {
    lineId: 'pink',
    name: 'Pink Line Elevated South (Kalena Agrahara – IIM-B – Jayadeva – Dairy Circle)',
    colorHex: '#ec4899',
    status: 'under_construction',
    elevated: true,
    deckHeightM: 10.6,
    coords: [
      [12.8788, 77.596],
      [12.8959, 77.5994],
      [12.9165, 77.6001],
      [12.942, 77.5988],
    ],
    stations: [
      { id: 'mpk_iimb', name: 'IIM Bangalore (Under Const.)', lat: 12.8959, lon: 77.5994, underground: false },
    ],
  },
  {
    lineId: 'pink',
    name: 'Pink Line Underground North (Dairy Circle – MG Rd – Shivajinagar – Cantt – Nagawara)',
    colorHex: '#ec4899',
    status: 'under_construction',
    elevated: false,
    deckHeightM: -14,
    coords: [
      [12.942, 77.5988],
      [12.9756, 77.6066],
      [12.9857, 77.6057],
      [12.9937, 77.598],
      [13.036, 77.6226],
    ],
    stations: [
      { id: 'mpk_shivajinagar', name: 'Shivajinagar UG (Under Const.)', lat: 12.9857, lon: 77.6057, underground: true },
      { id: 'mpk_cantt', name: 'Cantonment UG (Under Const.)', lat: 12.9937, lon: 77.598, underground: true },
    ],
  },
  {
    lineId: 'blue',
    name: 'Blue Line Airport & ORR Corridor (Silk Board – Bellandur – KR Puram – Nagawara – Hebbal – KIA)',
    colorHex: '#0ea5e9',
    status: 'under_construction',
    elevated: true,
    deckHeightM: 11.4,
    coords: [
      [12.9177, 77.6233],
      [12.9228, 77.6495],
      [12.9279, 77.6762],
      [12.9591, 77.6974],
      [13.0012, 77.6961],
      [13.0266, 77.6608],
      [13.0358, 77.6205],
      [13.0398, 77.5912],
      [13.0785, 77.5972],
      [13.1032, 77.6002],
      [13.1822, 77.6416],
      [13.1986, 77.7066],
    ],
    stations: [
      { id: 'mbl_bellandur', name: 'Bellandur ORR (Under Const.)', lat: 12.9279, lon: 77.6762, underground: false },
      { id: 'mbl_marathahalli', name: 'Marathahalli (Under Const.)', lat: 12.9591, lon: 77.6974, underground: false },
      { id: 'mbl_hebbal', name: 'Hebbal (Under Const.)', lat: 13.0398, lon: 77.5912, underground: false },
      { id: 'mbl_kia', name: 'KIA Terminal (Under Const.)', lat: 13.1986, lon: 77.7066, underground: false },
    ],
  },
];

interface BusHubSeed {
  id: string;
  name: string;
  kind: 'ttmc_terminal' | 'major_bus_bay';
  lat: number;
  lon: number;
  bays: number;
}

const BUS_HUB_SEEDS: BusHubSeed[] = [
  { id: 'bmtc_kbs_majestic', name: 'Kempegowda Bus Station (Majestic KBS)', kind: 'ttmc_terminal', lat: 12.977, lon: 77.5724, bays: 28 },
  { id: 'bmtc_shivajinagar', name: 'Shivajinagar BMTC Terminal', kind: 'ttmc_terminal', lat: 12.9857, lon: 77.6057, bays: 16 },
  { id: 'bmtc_shantinagar', name: 'Shantinagar TTMC', kind: 'ttmc_terminal', lat: 12.9554, lon: 77.5931, bays: 14 },
  { id: 'bmtc_banashankari', name: 'Banashankari TTMC', kind: 'ttmc_terminal', lat: 12.9154, lon: 77.5736, bays: 12 },
  { id: 'bmtc_jayanagar', name: 'Jayanagar 4th Block TTMC', kind: 'ttmc_terminal', lat: 12.9299, lon: 77.5838, bays: 10 },
  { id: 'bmtc_whitefield', name: 'Whitefield TTMC (Vydehi)', kind: 'ttmc_terminal', lat: 12.9742, lon: 77.7365, bays: 10 },
  { id: 'bmtc_yeshwanthpur', name: 'Yeshwanthpur TTMC', kind: 'ttmc_terminal', lat: 13.0268, lon: 77.5432, bays: 12 },
  { id: 'bmtc_silk_board', name: 'Silk Board Bus Bays', kind: 'major_bus_bay', lat: 12.9177, lon: 77.6248, bays: 6 },
  { id: 'bmtc_kr_puram', name: 'KR Puram Bus Bays', kind: 'major_bus_bay', lat: 13.0012, lon: 77.6945, bays: 6 },
  { id: 'bmtc_hebbal', name: 'Hebbal KIA Shuttle Bay', kind: 'major_bus_bay', lat: 13.038, lon: 77.591, bays: 6 },
  { id: 'bmtc_ecity', name: 'Electronic City Bus Hub', kind: 'major_bus_bay', lat: 12.8452, lon: 77.659, bays: 6 },
];

const buildMeta = (
  sourceId: string,
  status: InfraStatus = 'operational',
  confidence: 'HIGH' | 'MEDIUM' = 'HIGH',
  inferredFields: string[] = ['estimated_footpath_width', 'curb_profile']
): GisMetadata => ({
  source_id: sourceId,
  source_url: 'https://www.openstreetmap.org/',
  source_date: SOURCE_DATE,
  crs: 'EPSG:32643',
  licence: LICENCE,
  status,
  confidence,
  inferred_fields: inferredFields,
});

const payload = {
  schemaVersion: '2.0.0-gis-realworld',
  generatedAt: new Date().toISOString(),
  crs: 'EPSG:32643',
  origin: {
    name: 'Vidhana Soudha',
    ...proj(ORIGIN_LAT, ORIGIN_LON),
  },
  attribution: LICENCE,
  roads: ROAD_SEEDS.map((r) => ({
    id: r.id,
    name: r.name,
    hierarchy: r.hierarchy,
    widthM: r.widthM,
    lanes: r.lanes,
    hasMedian: r.hasMedian,
    footpathWidthM: r.footpathWidthM,
    oneWay: Boolean(r.oneWay),
    points: r.coords.map(([lat, lon]) => proj(lat, lon)),
    metadata: buildMeta(
      r.sourceId,
      'operational',
      r.confidence ?? 'HIGH',
      r.inferred ?? ['carriageway_width_m_estimate', 'lane_count_estimate']
    ),
  })),
  flyovers: FLYOVER_SEEDS.map((f) => ({
    id: f.id,
    name: f.name,
    corridorName: f.corridorName,
    center: proj(f.centerLat, f.centerLon),
    deckHeightM: f.deckHeightM,
    widthM: f.widthM,
    status: f.status,
    style: f.style,
    pierSpacingM: f.pierSpacingM,
    hasRamps: f.hasRamps,
    notes: f.notes,
    arms: f.arms.map((arm, idx) => ({
      id: `${f.id}_arm_${idx}`,
      name: arm.name,
      widthM: arm.widthM ?? f.widthM,
      deckHeightM: arm.deckHeightM ?? f.deckHeightM,
      rampStart: arm.rampStart ?? true,
      rampEnd: arm.rampEnd ?? true,
      points: arm.coords.map(([lat, lon]) => proj(lat, lon)),
    })),
    metadata: buildMeta(
      f.sourceId,
      f.status,
      f.status === 'proposed' ? 'MEDIUM' : 'HIGH',
      ['exact_pier_spacing_m', 'deck_elevation_profile']
    ),
  })),
  roundabouts: ROUNDABOUT_SEEDS.map((rb) => ({
    ...rb,
    ...proj(rb.lat, rb.lon),
    metadata: buildMeta(rb.sourceId, 'operational', 'HIGH', ['island_radius_estimate']),
  })),
  metroSegments: METRO_SEGMENTS_SEED.map((ms, idx) => ({
    id: `metro_seg_${ms.lineId}_${idx}`,
    lineId: ms.lineId,
    name: ms.name,
    colorHex: ms.colorHex,
    status: ms.status,
    elevated: ms.elevated,
    deckHeightM: ms.deckHeightM,
    points: ms.coords.map(([lat, lon]) => proj(lat, lon)),
    stations: ms.stations.map((s) => ({
      ...s,
      ...proj(s.lat, s.lon),
    })),
    metadata: buildMeta(
      `bmrcl:${ms.lineId}_seg_${idx}`,
      ms.status,
      'HIGH',
      ms.elevated ? ['viaduct_height_m'] : ['tunnel_portal_alignment']
    ),
  })),
  busHubs: BUS_HUB_SEEDS.map((bh) => ({
    ...bh,
    ...proj(bh.lat, bh.lon),
    metadata: buildMeta(`bmtc:${bh.id}`, 'operational', 'HIGH', ['bay_footprint']),
  })),
  qaCheckpoints: [
    { id: 'qa_vidhana_soudha', name: 'Vidhana Soudha (Central Civic)', ...proj(12.9797, 77.5907) },
    { id: 'qa_central_mg', name: 'Central Bengaluru (MG Rd / Brigade Rd)', ...proj(12.9751, 77.6069) },
    { id: 'qa_hebbal', name: 'Hebbal Interchange', ...proj(13.0398, 77.5912) },
    { id: 'qa_silk_board', name: 'Central Silk Board Interchange', ...proj(12.9177, 77.6233) },
    { id: 'qa_kr_puram', name: 'KR Puram Cable-Stayed & ORR', ...proj(13.0012, 77.6961) },
    { id: 'qa_jayadeva', name: 'Jayadeva Interchange', ...proj(12.9165, 77.6001) },
    { id: 'qa_orr_bellandur', name: 'ORR (Agara / Iblur / Bellandur)', ...proj(12.9279, 77.6762) },
    { id: 'qa_whitefield', name: 'Whitefield (ITPL / Hope Farm)', ...proj(12.9847, 77.735) },
    { id: 'qa_ecity', name: 'Electronic City (Phase 1 / BETL)', ...proj(12.8452, 77.6602) },
    { id: 'qa_rajajinagar', name: 'Rajajinagar (Chord Rd / Metro)', ...proj(12.9982, 77.553) },
  ],
};

const outDir = path.resolve(process.cwd(), 'data', 'gis');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'bengaluru_gis_infrastructure.json');
fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8');

console.log(
  `Generated GIS database -> ${outFile}: ${payload.roads.length} road polylines, ${payload.flyovers.length} flyover/interchange specs (${payload.flyovers.filter((f) => f.status === 'operational').length} operational, ${payload.flyovers.filter((f) => f.status === 'proposed').length} proposed-excluded), ${payload.roundabouts.length} roundabouts/signals, ${payload.metroSegments.length} metro alignments, ${payload.busHubs.length} BMTC hubs.`
);
