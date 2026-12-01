import fs from 'fs';
import path from 'path';

/**
 * Reproducible Bengaluru Geographical Data Pipeline (Phase 1)
 * CRS: EPSG:32643 (WGS84 / UTM Zone 43N)
 * World Scale: 1 Three.js world unit = 1 real metre
 * Origin Datum: Vidhana Soudha (12.9797° N, 77.5907° E)
 * Axes: +X = East (m), -Z = North (m)
 * Sector Size: 1000 m x 1000 m, Sector ID: `${Math.floor(x / 1000)}_${Math.floor(z / 1000)}`
 */

export type VerificationStatus = 'VERIFIED' | 'UNVERIFIED';
export type ObjectLifecycleStatus = 'BUILT' | 'PLANNED' | 'UNVERIFIED' | 'EXCLUDED';
export type GeoZone = 'North' | 'Central' | 'East' | 'South' | 'West';

const ORIGIN_LAT = 12.9797;
const ORIGIN_LON = 77.5907;
const SECTOR_SIZE = 1000;
const GENERATED_AT = '2026-11-23T09:45:00Z';
const PIPELINE_VERSION = '1.0.0-phase1';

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

function projectPoint(lat: number, lon: number) {
  const utm = latLonToUtm43N(lat, lon);
  const x = utm.easting - ORIGIN_UTM.easting;
  const z = -(utm.northing - ORIGIN_UTM.northing);
  const sectorX = Math.floor(x / SECTOR_SIZE);
  const sectorZ = Math.floor(z / SECTOR_SIZE);
  return {
    lat,
    lon,
    utmEasting: Number(utm.easting.toFixed(3)),
    utmNorthing: Number(utm.northing.toFixed(3)),
    worldX: Number(x.toFixed(3)),
    worldZ: Number(z.toFixed(3)),
    sectorX,
    sectorZ,
    sectorId: `${sectorX}_${sectorZ}`,
  };
}

interface NeighbourhoodSeed {
  id: string;
  name: string;
  zone: GeoZone;
  lat: number;
  lon: number;
  tier: 1 | 2 | 3;
  sourceId: string;
  verificationStatus: VerificationStatus;
  notes?: string;
}

const NEIGHBOURHOOD_SEEDS: NeighbourhoodSeed[] = [
  // NORTH (15)
  { id: 'yelahanka', name: 'Yelahanka', zone: 'North', lat: 13.1139, lon: 77.5983, tier: 1, sourceId: 'wiki:Yelahanka', verificationStatus: 'VERIFIED' },
  { id: 'hebbal', name: 'Hebbal', zone: 'North', lat: 13.0400, lon: 77.5900, tier: 1, sourceId: 'wiki:Hebbal', verificationStatus: 'VERIFIED' },
  { id: 'nagawara', name: 'Nagawara', zone: 'North', lat: 13.0360, lon: 77.6226, tier: 1, sourceId: 'mindat:Nagawara', verificationStatus: 'VERIFIED' },
  { id: 'jakkur', name: 'Jakkur', zone: 'North', lat: 13.0785, lon: 77.6069, tier: 2, sourceId: 'mapcarta:Jakkur', verificationStatus: 'VERIFIED' },
  { id: 'kogilu', name: 'Kogilu', zone: 'North', lat: 13.1040, lon: 77.6168, tier: 3, sourceId: 'mapcarta:Kogilu', verificationStatus: 'VERIFIED' },
  { id: 'thanisandra', name: 'Thanisandra', zone: 'North', lat: 13.0562, lon: 77.6230, tier: 2, sourceId: 'housing:Thanisandra', verificationStatus: 'VERIFIED' },
  { id: 'kempapura', name: 'Kempapura', zone: 'North', lat: 13.0485, lon: 77.5940, tier: 3, sourceId: 'gazetteer:Hebbal_Kempapura', verificationStatus: 'VERIFIED' },
  { id: 'veerannapalya', name: 'Veerannapalya', zone: 'North', lat: 13.0412, lon: 77.6181, tier: 3, sourceId: 'wiki:Veerannapalya', verificationStatus: 'VERIFIED' },
  { id: 'hbr_layout', name: 'HBR Layout', zone: 'North', lat: 13.0385, lon: 77.6281, tier: 2, sourceId: 'mapcarta:HBR_Layout', verificationStatus: 'VERIFIED' },
  { id: 'kalyan_nagar', name: 'Kalyan Nagar', zone: 'North', lat: 13.0244, lon: 77.6430, tier: 2, sourceId: 'housing:Kalyan_Nagar', verificationStatus: 'VERIFIED' },
  { id: 'hrbr_layout', name: 'HRBR Layout', zone: 'North', lat: 13.0225, lon: 77.6474, tier: 3, sourceId: 'wiki:HRBR_Layout', verificationStatus: 'VERIFIED' },
  { id: 'horamavu', name: 'Horamavu', zone: 'North', lat: 13.0266, lon: 77.6608, tier: 2, sourceId: 'wikiedit:Horamavu', verificationStatus: 'VERIFIED' },
  { id: 'airport_corridor', name: 'Airport corridor', zone: 'North', lat: 13.1450, lon: 77.6300, tier: 1, sourceId: 'unverified:corridor_nh44_kia', verificationStatus: 'UNVERIFIED', notes: 'Linear corridor between Yelahanka and KIA Terminal (13.1986, 77.7066).' },
  { id: 'bagalur', name: 'Bagalur', zone: 'North', lat: 13.1330, lon: 77.6680, tier: 2, sourceId: 'gazetteer:Bagalur_BLR', verificationStatus: 'VERIFIED' },
  { id: 'doddajala', name: 'Doddajala', zone: 'North', lat: 13.1822, lon: 77.6416, tier: 2, sourceId: 'gazetteer:Doddajala', verificationStatus: 'VERIFIED' },

  // CENTRAL (23)
  { id: 'majestic', name: 'Majestic', zone: 'Central', lat: 12.9778, lon: 77.5713, tier: 1, sourceId: 'bmrcl:Majestic_Hub', verificationStatus: 'VERIFIED' },
  { id: 'kr_market', name: 'KR Market', zone: 'Central', lat: 12.9633, lon: 77.5764, tier: 1, sourceId: 'bmrcl:KR_Market', verificationStatus: 'VERIFIED' },
  { id: 'chickpete', name: 'Chickpete', zone: 'Central', lat: 12.9697, lon: 77.5756, tier: 2, sourceId: 'bmrcl:Chickpete', verificationStatus: 'VERIFIED' },
  { id: 'shivajinagar', name: 'Shivajinagar', zone: 'Central', lat: 12.9857, lon: 77.6057, tier: 1, sourceId: 'bbmp:Shivajinagar', verificationStatus: 'VERIFIED' },
  { id: 'cubbon_park', name: 'Cubbon Park', zone: 'Central', lat: 12.9764, lon: 77.5929, tier: 1, sourceId: 'bmrcl:Cubbon_Park', verificationStatus: 'VERIFIED' },
  { id: 'mg_road', name: 'MG Road', zone: 'Central', lat: 12.9756, lon: 77.6066, tier: 1, sourceId: 'bmrcl:MG_Road', verificationStatus: 'VERIFIED' },
  { id: 'vidhana_soudha', name: 'Vidhana Soudha', zone: 'Central', lat: 12.9797, lon: 77.5907, tier: 1, sourceId: 'wiki:Vidhana_Soudha', verificationStatus: 'VERIFIED' },
  { id: 'high_court', name: 'High Court', zone: 'Central', lat: 12.9769, lon: 77.5936, tier: 2, sourceId: 'wikimedia:Karnataka_High_Court', verificationStatus: 'VERIFIED' },
  { id: 'richmond_town', name: 'Richmond Town', zone: 'Central', lat: 12.9625, lon: 77.6039, tier: 2, sourceId: 'wiki:Richmond_Town', verificationStatus: 'VERIFIED' },
  { id: 'frazer_town', name: 'Frazer Town', zone: 'Central', lat: 12.9972, lon: 77.6143, tier: 2, sourceId: 'gazetteer:Frazer_Town', verificationStatus: 'VERIFIED' },
  { id: 'cantonment', name: 'Cantonment', zone: 'Central', lat: 12.9937, lon: 77.5980, tier: 2, sourceId: 'mapcarta:Bengaluru_Cantonment', verificationStatus: 'VERIFIED' },
  { id: 'chinnaswamy_stadium', name: 'Chinnaswamy Stadium', zone: 'Central', lat: 12.9788, lon: 77.5995, tier: 2, sourceId: 'mapcarta:M_Chinnaswamy_Stadium', verificationStatus: 'VERIFIED' },
  { id: 'rajajinagar', name: 'Rajajinagar', zone: 'Central', lat: 12.9982, lon: 77.5530, tier: 1, sourceId: 'bbmp:Rajajinagar', verificationStatus: 'VERIFIED' },
  { id: 'malleshwaram', name: 'Malleshwaram', zone: 'Central', lat: 13.0055, lon: 77.5692, tier: 1, sourceId: 'bbmp:Malleshwaram', verificationStatus: 'VERIFIED' },
  { id: 'basavanagudi', name: 'Basavanagudi', zone: 'Central', lat: 12.9417, lon: 77.5755, tier: 1, sourceId: 'gazetteer:Basavanagudi', verificationStatus: 'VERIFIED' },
  { id: 'gandhinagar', name: 'Gandhinagar', zone: 'Central', lat: 12.9772, lon: 77.5800, tier: 3, sourceId: 'mapcarta:Gandhinagar_BLR', verificationStatus: 'VERIFIED' },
  { id: 'chamarajpet', name: 'Chamarajpet', zone: 'Central', lat: 12.9604, lon: 77.5673, tier: 2, sourceId: 'gazetteer:Chamarajpet', verificationStatus: 'VERIFIED' },
  { id: 'seshadripuram', name: 'Seshadripuram', zone: 'Central', lat: 12.9947, lon: 77.5747, tier: 3, sourceId: 'gazetteer:Seshadripuram', verificationStatus: 'VERIFIED' },
  { id: 'sadashivanagar', name: 'Sadashivanagar', zone: 'Central', lat: 13.0056, lon: 77.5750, tier: 2, sourceId: 'gazetteer:Sadashivanagar', verificationStatus: 'VERIFIED' },
  { id: 'vasanth_nagar', name: 'Vasanth Nagar', zone: 'Central', lat: 12.9921, lon: 77.5914, tier: 2, sourceId: 'gazetteer:Vasanth_Nagar', verificationStatus: 'VERIFIED' },
  { id: 'ulsoor', name: 'Ulsoor', zone: 'Central', lat: 12.9778, lon: 77.6246, tier: 2, sourceId: 'gazetteer:Ulsoor', verificationStatus: 'VERIFIED' },
  { id: 'halasuru', name: 'Halasuru', zone: 'Central', lat: 12.9765, lon: 77.6267, tier: 3, sourceId: 'unverified:bmrcl_halasuru_ward', verificationStatus: 'UNVERIFIED', notes: 'Official Kannada/BMRCL name for Ulsoor metro/precinct; distinct ward polygon unverified.' },
  { id: 'lalbagh_surroundings', name: 'Lalbagh surroundings', zone: 'Central', lat: 12.9500, lon: 77.5900, tier: 1, sourceId: 'unverified:precinct_lalbagh', verificationStatus: 'UNVERIFIED', notes: 'Anchored on verified Lalbagh Botanical Garden centroid; outer precinct extent unverified.' },

  // EAST (19)
  { id: 'indiranagar', name: 'Indiranagar', zone: 'East', lat: 12.9784, lon: 77.6408, tier: 1, sourceId: 'bbmp:Indiranagar', verificationStatus: 'VERIFIED' },
  { id: 'domlur', name: 'Domlur', zone: 'East', lat: 12.9608, lon: 77.6361, tier: 2, sourceId: 'gazetteer:Domlur', verificationStatus: 'VERIFIED' },
  { id: 'cv_raman_nagar', name: 'CV Raman Nagar', zone: 'East', lat: 12.9856, lon: 77.6639, tier: 2, sourceId: 'wiki:CV_Raman_Nagar', verificationStatus: 'VERIFIED' },
  { id: 'old_airport_road', name: 'Old Airport Road', zone: 'East', lat: 12.9592, lon: 77.6606, tier: 2, sourceId: 'unverified:corridor_hal_old_airport', verificationStatus: 'UNVERIFIED', notes: 'Linear corridor reference at HAL heritage precinct.' },
  { id: 'marathahalli', name: 'Marathahalli', zone: 'East', lat: 12.9591, lon: 77.6974, tier: 1, sourceId: 'bbmp:Marathahalli', verificationStatus: 'VERIFIED' },
  { id: 'bellandur', name: 'Bellandur', zone: 'East', lat: 12.9279, lon: 77.6762, tier: 1, sourceId: 'bbmp:Bellandur', verificationStatus: 'VERIFIED' },
  { id: 'sarjapur_road_east', name: 'Sarjapur Road', zone: 'East', lat: 12.9120, lon: 77.6850, tier: 2, sourceId: 'unverified:corridor_sarjapur_east', verificationStatus: 'UNVERIFIED', notes: 'East-zone arterial stretch between Iblur and Carmelaram.' },
  { id: 'varthur', name: 'Varthur', zone: 'East', lat: 12.9407, lon: 77.7466, tier: 2, sourceId: 'wiki:Varthur', verificationStatus: 'VERIFIED' },
  { id: 'whitefield', name: 'Whitefield', zone: 'East', lat: 12.9698, lon: 77.7500, tier: 1, sourceId: 'wiki:Whitefield_BLR', verificationStatus: 'VERIFIED' },
  { id: 'kadugodi', name: 'Kadugodi', zone: 'East', lat: 12.9986, lon: 77.7610, tier: 2, sourceId: 'bmrcl:Whitefield_Kadugodi', verificationStatus: 'VERIFIED' },
  { id: 'itpl', name: 'ITPL', zone: 'East', lat: 12.9847, lon: 77.7350, tier: 2, sourceId: 'latitude:ITPL_Whitefield', verificationStatus: 'VERIFIED' },
  { id: 'hopefarm', name: 'Hopefarm', zone: 'East', lat: 12.9839, lon: 77.7521, tier: 3, sourceId: 'wiki:Hope_Farm_Circle', verificationStatus: 'VERIFIED' },
  { id: 'kr_puram', name: 'KR Puram', zone: 'East', lat: 13.0012, lon: 77.6961, tier: 1, sourceId: 'bmrcl:KR_Pura', verificationStatus: 'VERIFIED' },
  { id: 'mahadevapura', name: 'Mahadevapura', zone: 'East', lat: 12.9910, lon: 77.6870, tier: 2, sourceId: 'unverified:ward_mahadevapura', verificationStatus: 'UNVERIFIED', notes: 'Approximate industrial/ORR node between Benniganahalli and KR Puram.' },
  { id: 'hoodi', name: 'Hoodi', zone: 'East', lat: 12.9870, lon: 77.7137, tier: 2, sourceId: 'bmrcl:Hoodi', verificationStatus: 'VERIFIED' },
  { id: 'brookefield', name: 'Brookefield', zone: 'East', lat: 12.9657, lon: 77.7188, tier: 3, sourceId: 'wiki:Brookefield', verificationStatus: 'VERIFIED' },
  { id: 'budigere', name: 'Budigere', zone: 'East', lat: 13.0633, lon: 77.7448, tier: 2, sourceId: 'gazetteer:Budigere_Cross', verificationStatus: 'VERIFIED' },
  { id: 'hoskote_road', name: 'Hoskote Road', zone: 'East', lat: 13.0280, lon: 77.7480, tier: 2, sourceId: 'unverified:corridor_nh75_hoskote', verificationStatus: 'UNVERIFIED', notes: 'NH-75 / Old Madras Rd eastern corridor point.' },
  { id: 'ramagondanahalli', name: 'Ramagondanahalli', zone: 'East', lat: 12.9558, lon: 77.7409, tier: 3, sourceId: 'housing:Ramagondanahalli', verificationStatus: 'VERIFIED' },

  // SOUTH (18)
  { id: 'koramangala', name: 'Koramangala', zone: 'South', lat: 12.9352, lon: 77.6245, tier: 1, sourceId: 'bbmp:Koramangala', verificationStatus: 'VERIFIED' },
  { id: 'hsr_layout', name: 'HSR Layout', zone: 'South', lat: 12.9100, lon: 77.6400, tier: 1, sourceId: 'bbmp:HSR_Layout', verificationStatus: 'VERIFIED' },
  { id: 'btm_layout', name: 'BTM Layout', zone: 'South', lat: 12.9166, lon: 77.6101, tier: 1, sourceId: 'bbmp:BTM_Layout', verificationStatus: 'VERIFIED' },
  { id: 'jp_nagar', name: 'JP Nagar', zone: 'South', lat: 12.9063, lon: 77.5857, tier: 1, sourceId: 'bbmp:JP_Nagar', verificationStatus: 'VERIFIED' },
  { id: 'jayanagar', name: 'Jayanagar', zone: 'South', lat: 12.9299, lon: 77.5838, tier: 1, sourceId: 'bbmp:Jayanagar', verificationStatus: 'VERIFIED' },
  { id: 'banashankari', name: 'Banashankari', zone: 'South', lat: 12.9255, lon: 77.5468, tier: 1, sourceId: 'bbmp:Banashankari', verificationStatus: 'VERIFIED' },
  { id: 'bannerghatta_road', name: 'Bannerghatta Road', zone: 'South', lat: 12.8959, lon: 77.5994, tier: 2, sourceId: 'unverified:corridor_bannerghatta', verificationStatus: 'UNVERIFIED', notes: 'Southern arterial corridor point near IIM-B / Hulimavu.' },
  { id: 'bommanahalli', name: 'Bommanahalli', zone: 'South', lat: 12.9089, lon: 77.6239, tier: 2, sourceId: 'bmrcl:Bommanahalli', verificationStatus: 'VERIFIED' },
  { id: 'begur', name: 'Begur', zone: 'South', lat: 12.8748, lon: 77.6227, tier: 2, sourceId: 'gazetteer:Begur', verificationStatus: 'VERIFIED' },
  { id: 'hongasandra', name: 'Hongasandra', zone: 'South', lat: 12.8975, lon: 77.6251, tier: 3, sourceId: 'mapcarta:Hongasandra', verificationStatus: 'VERIFIED' },
  { id: 'electronic_city', name: 'Electronic City', zone: 'South', lat: 12.8452, lon: 77.6602, tier: 1, sourceId: 'wiki:Electronic_City', verificationStatus: 'VERIFIED' },
  { id: 'konappana_agrahara', name: 'Konappana Agrahara', zone: 'South', lat: 12.8529, lon: 77.6682, tier: 3, sourceId: 'mapcarta:Konappana_Agrahara', verificationStatus: 'VERIFIED' },
  { id: 'hosur_road', name: 'Hosur Road', zone: 'South', lat: 12.8850, lon: 77.6420, tier: 2, sourceId: 'unverified:corridor_nh44_hosur', verificationStatus: 'UNVERIFIED', notes: 'NH-44 Elevated Expressway corridor reference.' },
  { id: 'bommasandra', name: 'Bommasandra', zone: 'South', lat: 12.8152, lon: 77.6911, tier: 2, sourceId: 'bmrcl:Bommasandra', verificationStatus: 'VERIFIED' },
  { id: 'anekal', name: 'Anekal', zone: 'South', lat: 12.7111, lon: 77.6956, tier: 1, sourceId: 'wiki:Anekal', verificationStatus: 'VERIFIED' },
  { id: 'sarjapur_road_south', name: 'Sarjapur Road', zone: 'South', lat: 12.8543, lon: 77.7943, tier: 2, sourceId: 'unverified:corridor_sarjapur_town', verificationStatus: 'UNVERIFIED', notes: 'South-eastern Sarjapur town/corridor terminus reference.' },
  { id: 'hebbagodi', name: 'Hebbagodi', zone: 'South', lat: 12.8260, lon: 77.6810, tier: 2, sourceId: 'wiki:Hebbagodi', verificationStatus: 'VERIFIED' },
  { id: 'huskur', name: 'Huskur', zone: 'South', lat: 12.8608, lon: 77.7071, tier: 3, sourceId: 'mapcarta:Huskur', verificationStatus: 'VERIFIED' },

  // WEST (13)
  { id: 'vijayanagar', name: 'Vijayanagar', zone: 'West', lat: 12.9719, lon: 77.5330, tier: 1, sourceId: 'bmrcl:Vijayanagar', verificationStatus: 'VERIFIED' },
  { id: 'nagarbhavi', name: 'Nagarbhavi', zone: 'West', lat: 12.9801, lon: 77.5113, tier: 1, sourceId: 'gazetteer:Nagarbhavi', verificationStatus: 'VERIFIED' },
  { id: 'kengeri', name: 'Kengeri', zone: 'West', lat: 12.9100, lon: 77.4800, tier: 1, sourceId: 'wiki:Kengeri', verificationStatus: 'VERIFIED' },
  { id: 'magadi_road', name: 'Magadi Road', zone: 'West', lat: 12.9757, lon: 77.5568, tier: 2, sourceId: 'mapcarta:Magadi_Road', verificationStatus: 'VERIFIED' },
  { id: 'rajarajeshwari_nagar', name: 'Rajarajeshwari Nagar', zone: 'West', lat: 12.9299, lon: 77.5360, tier: 1, sourceId: 'gazetteer:RR_Nagar', verificationStatus: 'VERIFIED' },
  { id: 'mysuru_road', name: 'Mysuru Road', zone: 'West', lat: 12.9440, lon: 77.5150, tier: 2, sourceId: 'unverified:corridor_nh275_mysuru', verificationStatus: 'UNVERIFIED', notes: 'NH-275 Mysuru Road corridor reference near Nayandahalli/RR Nagar.' },
  { id: 'basaveshwaranagar', name: 'Basaveshwaranagar', zone: 'West', lat: 12.9867, lon: 77.5386, tier: 2, sourceId: 'wiki:Basaveshwaranagar', verificationStatus: 'VERIFIED' },
  { id: 'kamakshipalya', name: 'Kamakshipalya', zone: 'West', lat: 12.9838, lon: 77.5293, tier: 2, sourceId: 'mapcarta:Kamakshipalya', verificationStatus: 'VERIFIED' },
  { id: 'hosahalli', name: 'Hosahalli', zone: 'West', lat: 12.9742, lon: 77.5455, tier: 3, sourceId: 'bmrcl:Hosahalli', verificationStatus: 'VERIFIED' },
  { id: 'chandra_layout', name: 'Chandra Layout', zone: 'West', lat: 12.9577, lon: 77.5262, tier: 2, sourceId: 'bbmp:Chandra_Layout', verificationStatus: 'VERIFIED' },
  { id: 'kumbalgodu', name: 'Kumbalgodu', zone: 'West', lat: 12.8799, lon: 77.4465, tier: 1, sourceId: 'gazetteer:Kumbalgodu', verificationStatus: 'VERIFIED' },
  { id: 'ramohalli', name: 'Ramohalli', zone: 'West', lat: 12.9070, lon: 77.4185, tier: 2, sourceId: 'mapcarta:Ramohalli', verificationStatus: 'VERIFIED' },
  { id: 'kanakapura_road', name: 'Kanakapura Road', zone: 'West', lat: 12.9112, lon: 77.5729, tier: 2, sourceId: 'mapcarta:Kanakapura_Road', verificationStatus: 'VERIFIED' },
];

const zonesData = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  crs: 'EPSG:32643',
  origin: { name: 'Vidhana Soudha', ...projectPoint(ORIGIN_LAT, ORIGIN_LON) },
  licence: 'OpenStreetMap contributors (ODbL) / BBMP / BMRCL Reference',
  zoneSummary: ['North', 'Central', 'East', 'South', 'West'].map((zone) => {
    const items = NEIGHBOURHOOD_SEEDS.filter((n) => n.zone === zone);
    return {
      zone,
      total: items.length,
      verified: items.filter((i) => i.verificationStatus === 'VERIFIED').length,
      unverified: items.filter((i) => i.verificationStatus === 'UNVERIFIED').length,
    };
  }),
  neighbourhoods: NEIGHBOURHOOD_SEEDS.map((n) => ({
    ...n,
    ...projectPoint(n.lat, n.lon),
    objectStatus: (n.verificationStatus === 'VERIFIED' ? 'BUILT' : 'UNVERIFIED') as ObjectLifecycleStatus,
  })),
};

// Bengaluru Urban District Boundary (OSM Relation 2020589; polygon vertices approximate envelope -> UNVERIFIED)
const boundaryCoordsLatLon: Array<[number, number]> = [
  [13.199, 77.585], // North (Doddajala / Airport West)
  [13.199, 77.710], // North-East (KIA / Devanahalli border)
  [13.133, 77.755], // Bagalur East
  [13.063, 77.785], // Budigere / Hoskote border
  [12.985, 77.792], // Whitefield / Kadugodi East
  [12.940, 77.798], // Varthur East
  [12.854, 77.805], // Sarjapur SE
  [12.781, 77.771], // Attibele
  [12.711, 77.696], // Anekal South
  [12.745, 77.585], // Bannerghatta South
  [12.810, 77.490], // Kaggalipura / Kanakapura Rd
  [12.879, 77.435], // Kumbalgodu SW
  [12.907, 77.405], // Ramohalli West
  [12.990, 77.415], // Magadi Rd West
  [13.065, 77.455], // Nelamangala / Madavara NW
  [13.140, 77.478], // Hesaraghatta NW
];

const boundaryData = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  crs: 'EPSG:32643',
  licence: 'OpenStreetMap contributors (ODbL)',
  sourceId: 'osm:relation/2020589',
  bbmpSourceId: 'osm:relation/7902476',
  verificationStatus: 'UNVERIFIED' as VerificationStatus,
  verificationNote: 'OSM Relation ID 2020589 (Bengaluru Urban) and 7902476 (BBMP) verified; exact boundary node ring unavailable offline so coarse regional envelope polygon is stored and flagged UNVERIFIED.',
  extentLatLon: { minLat: 12.7111, maxLat: 13.199, minLon: 77.405, maxLon: 77.805 },
  polygon: boundaryCoordsLatLon.map(([lat, lon]) => projectPoint(lat, lon)),
};

interface CorridorSeed {
  id: string;
  name: string;
  ref?: string;
  category: 'national_highway' | 'ring_road' | 'arterial';
  sourceId: string;
  verificationStatus: VerificationStatus;
  coords: Array<[number, number]>;
}

const CORRIDOR_SEEDS: CorridorSeed[] = [
  { id: 'nh_44', name: 'NH 44 (Bellary Rd – Hebbal – Central – Silk Board – Hosur Rd – Attibele)', ref: 'NH 44', category: 'national_highway', sourceId: 'osm:corridor/nh44_unqueried', verificationStatus: 'UNVERIFIED', coords: [[13.1986, 77.7066], [13.1822, 77.6416], [13.1139, 77.5983], [13.0785, 77.6069], [13.0400, 77.5900], [13.0160, 77.5890], [12.9797, 77.5907], [12.9352, 77.6245], [12.9177, 77.6233], [12.8452, 77.6602], [12.8152, 77.6911], [12.7809, 77.7714]] },
  { id: 'nh_48', name: 'NH 48 (Tumkur Rd: Yeshwanthpur – Peenya – Madavara)', ref: 'NH 48', category: 'national_highway', sourceId: 'osm:corridor/nh48_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9778, 77.5713], [13.0055, 77.5692], [13.0285, 77.5409], [13.0270, 77.4941], [13.0623, 77.4754]] },
  { id: 'nh_75', name: 'NH 75 (Old Madras Rd: Indiranagar – KR Puram – Hoskote Rd)', ref: 'NH 75', category: 'national_highway', sourceId: 'osm:corridor/nh75_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9756, 77.6066], [12.9784, 77.6408], [13.0012, 77.6961], [13.0280, 77.7480], [13.0633, 77.7448]] },
  { id: 'nh_275', name: 'NH 275 (Mysuru Rd: KR Market – Vijayanagar – Kengeri – Kumbalgodu)', ref: 'NH 275', category: 'national_highway', sourceId: 'osm:corridor/nh275_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9633, 77.5764], [12.9556, 77.5446], [12.9440, 77.5150], [12.9100, 77.4800], [12.8799, 77.4465]] },
  { id: 'nh_648', name: 'NH 648 (Satellite Town Ring Rd East: Budigere – Whitefield – Sarjapur – Attibele)', ref: 'NH 648', category: 'national_highway', sourceId: 'osm:corridor/nh648_unqueried', verificationStatus: 'UNVERIFIED', coords: [[13.1330, 77.6680], [13.0633, 77.7448], [12.9986, 77.7610], [12.9407, 77.7466], [12.8816, 77.7538], [12.8543, 77.7943], [12.7809, 77.7714]] },
  { id: 'nh_948', name: 'NH 948 (Kanakapura Rd: KR Market – Banashankari – Kanakapura South)', ref: 'NH 948', category: 'national_highway', sourceId: 'osm:corridor/nh948_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9633, 77.5764], [12.9417, 77.5755], [12.9112, 77.5729], [12.8740, 77.5510], [12.8150, 77.5200]] },
  { id: 'outer_ring_road', name: 'Outer Ring Road (ORR)', ref: 'ORR', category: 'ring_road', sourceId: 'osm:corridor/orr_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9177, 77.6233], [12.9100, 77.6400], [12.9279, 77.6762], [12.9591, 77.6974], [13.0012, 77.6961], [13.0266, 77.6608], [13.0360, 77.6226], [13.0400, 77.5900], [13.0285, 77.5409], [12.9867, 77.5386], [12.9719, 77.5330], [12.9577, 77.5262], [12.9255, 77.5468], [12.9063, 77.5857], [12.9166, 77.6101], [12.9177, 77.6233]] },
  { id: 'hosur_road', name: 'Hosur Road', category: 'arterial', sourceId: 'osm:corridor/hosur_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9625, 77.6039], [12.9352, 77.6245], [12.9177, 77.6233], [12.8850, 77.6420], [12.8452, 77.6602], [12.8152, 77.6911]] },
  { id: 'mysore_road', name: 'Mysore Road', category: 'arterial', sourceId: 'osm:corridor/mysore_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9633, 77.5764], [12.9604, 77.5673], [12.9440, 77.5150], [12.9100, 77.4800]] },
  { id: 'tumkur_road', name: 'Tumkur Road', category: 'arterial', sourceId: 'osm:corridor/tumkur_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9778, 77.5713], [13.0055, 77.5692], [13.0285, 77.5409], [13.0270, 77.4941]] },
  { id: 'bellary_road', name: 'Bellary Road', category: 'arterial', sourceId: 'osm:corridor/bellary_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9797, 77.5907], [12.9921, 77.5914], [13.0400, 77.5900], [13.0785, 77.6069], [13.1139, 77.5983]] },
  { id: 'old_madras_road', name: 'Old Madras Road', category: 'arterial', sourceId: 'osm:corridor/old_madras_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9778, 77.6246], [12.9784, 77.6408], [13.0012, 77.6961], [13.0280, 77.7480]] },
  { id: 'magadi_road', name: 'Magadi Road', category: 'arterial', sourceId: 'osm:corridor/magadi_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9778, 77.5713], [12.9757, 77.5568], [12.9742, 77.5455], [12.9838, 77.5293]] },
  { id: 'kanakapura_road', name: 'Kanakapura Road', category: 'arterial', sourceId: 'osm:corridor/kanakapura_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9500, 77.5900], [12.9299, 77.5838], [12.9112, 77.5729], [12.8850, 77.5550]] },
  { id: 'sarjapur_road', name: 'Sarjapur Road', category: 'arterial', sourceId: 'osm:corridor/sarjapur_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9352, 77.6245], [12.9120, 77.6850], [12.8816, 77.7538], [12.8543, 77.7943]] },
  { id: 'bannerghatta_road', name: 'Bannerghatta Road', category: 'arterial', sourceId: 'osm:corridor/bannerghatta_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9566, 77.5997], [12.9299, 77.5990], [12.8959, 77.5994], [12.8300, 77.5850]] },
  { id: 'old_airport_road', name: 'Old Airport Road', category: 'arterial', sourceId: 'osm:corridor/old_airport_rd_unqueried', verificationStatus: 'UNVERIFIED', coords: [[12.9735, 77.6202], [12.9608, 77.6361], [12.9592, 77.6606], [12.9591, 77.6974], [12.9407, 77.7466]] },
  { id: 'airport_access_road', name: 'Kempegowda Airport Access Road', category: 'arterial', sourceId: 'osm:corridor/kia_access_unqueried', verificationStatus: 'UNVERIFIED', coords: [[13.1139, 77.5983], [13.1450, 77.6300], [13.1822, 77.6416], [13.1986, 77.7066]] },
];

const roadsData = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  crs: 'EPSG:32643',
  licence: 'OpenStreetMap contributors (ODbL)',
  note: 'Phase 1 schematic corridor alignments anchored on verified locality nodes; exact OSM way IDs and lane geometry deferred to Phase 2 Overpass sync and marked UNVERIFIED.',
  corridors: CORRIDOR_SEEDS.map((c) => ({
    ...c,
    objectStatus: 'UNVERIFIED' as ObjectLifecycleStatus,
    points: c.coords.map(([lat, lon]) => projectPoint(lat, lon)),
  })),
};

const waterData = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  crs: 'EPSG:32643',
  licence: 'OpenStreetMap contributors (ODbL) / BBMP Lakes',
  lakes: [
    { id: 'bellandur_lake', name: 'Bellandur Lake', lat: 12.9354, lon: 77.6679, approxRadiusX_m: 1250, approxRadiusZ_m: 700, sourceId: 'irjaeh:Bellandur_Lake', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'varthur_lake', name: 'Varthur Lake', lat: 12.9407, lon: 77.7466, approxRadiusX_m: 900, approxRadiusZ_m: 620, sourceId: 'wiki:Varthur_Lake', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'ulsoor_lake', name: 'Ulsoor Lake', lat: 12.9863, lon: 77.6202, approxRadiusX_m: 580, approxRadiusZ_m: 380, sourceId: 'wikimedia:Ulsoor_Lake', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'hebbal_lake', name: 'Hebbal Lake', lat: 13.0465, lon: 77.5871, approxRadiusX_m: 680, approxRadiusZ_m: 440, sourceId: 'researchgate:Hebbal_Lake', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'sankey_tank', name: 'Sankey Tank', lat: 13.0091, lon: 77.5755, approxRadiusX_m: 360, approxRadiusZ_m: 260, sourceId: 'wikimedia:Sankey_Tank', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'madiwala_lake', name: 'Madiwala Lake', lat: 12.9058, lon: 77.6147, approxRadiusX_m: 620, approxRadiusZ_m: 480, sourceId: 'wiki:Madiwala_Lake', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'agara_lake', name: 'Agara Lake', lat: 12.9210, lon: 77.6410, approxRadiusX_m: 460, approxRadiusZ_m: 340, sourceId: 'wiki:Agara_Lake', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'lalbagh_lake', name: 'Lalbagh Lake', lat: 12.9485, lon: 77.5815, approxRadiusX_m: 300, approxRadiusZ_m: 220, sourceId: 'bbmp:Lalbagh_Lake', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'hesaraghatta_reservoir', name: 'Hesaraghatta Reservoir', lat: 13.1394, lon: 77.4784, approxRadiusX_m: 1400, approxRadiusZ_m: 950, sourceId: 'gazetteer:Hesaraghatta', verificationStatus: 'VERIFIED' as VerificationStatus },
  ].map((l) => ({ ...l, ...projectPoint(l.lat, l.lon), objectStatus: 'BUILT' as ObjectLifecycleStatus })),
  drainageChannels: [
    { id: 'vrishabhavathi_channel', name: 'Vrishabhavathi River / Valley', sourceId: 'osm:waterway/vrishabhavathi_unqueried', verificationStatus: 'UNVERIFIED' as VerificationStatus, coords: [[12.9719, 77.5480], [12.9440, 77.5280], [12.9100, 77.4900], [12.8799, 77.4465]] },
    { id: 'koramangala_challaghatta_valley', name: 'Koramangala–Challaghatta (KC) Valley Channel', sourceId: 'osm:waterway/kc_valley_unqueried', verificationStatus: 'UNVERIFIED' as VerificationStatus, coords: [[12.9620, 77.6240], [12.9354, 77.6679], [12.9407, 77.7466]] },
    { id: 'hebbal_nagawara_valley', name: 'Hebbal–Nagawara Raja Kaluve', sourceId: 'osm:waterway/hebbal_valley_unqueried', verificationStatus: 'UNVERIFIED' as VerificationStatus, coords: [[13.0465, 77.5871], [13.0410, 77.6190], [13.0266, 77.6608]] },
  ].map((d) => ({
    ...d,
    objectStatus: 'UNVERIFIED' as ObjectLifecycleStatus,
    points: d.coords.map(([lat, lon]) => projectPoint(lat, lon)),
  })),
};

const parksData = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  crs: 'EPSG:32643',
  licence: 'OpenStreetMap contributors (ODbL) / Karnataka Forest Dept',
  parks: [
    { id: 'cubbon_park_area', name: 'Cubbon Park (Sri Chamarajendra Park)', lat: 12.9764, lon: 77.5929, approxRadiusX_m: 580, approxRadiusZ_m: 440, sourceId: 'bmrcl:Cubbon_Park', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'lalbagh_botanical_garden', name: 'Lalbagh Botanical Garden', lat: 12.9500, lon: 77.5900, approxRadiusX_m: 540, approxRadiusZ_m: 460, sourceId: 'wiki:Lal_Bagh', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'bannerghatta_forest', name: 'Bannerghatta National Park (North Edge)', lat: 12.8010, lon: 77.5780, approxRadiusX_m: 1800, approxRadiusZ_m: 1200, sourceId: 'unverified:park_bannerghatta_north', verificationStatus: 'UNVERIFIED' as VerificationStatus },
    { id: 'turahalli_forest', name: 'Turahalli Reserve Forest', lat: 12.8850, lon: 77.5300, approxRadiusX_m: 850, approxRadiusZ_m: 650, sourceId: 'unverified:park_turahalli', verificationStatus: 'UNVERIFIED' as VerificationStatus },
  ].map((p) => ({ ...p, ...projectPoint(p.lat, p.lon), objectStatus: (p.verificationStatus === 'VERIFIED' ? 'BUILT' : 'UNVERIFIED') as ObjectLifecycleStatus })),
};

const railwaysData = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  crs: 'EPSG:32643',
  licence: 'OpenStreetMap contributors (ODbL) / South Western Railway',
  stations: [
    { id: 'sbc_ksr', name: 'KSR Bengaluru City Junction (SBC)', lat: 12.9781, lon: 77.5698, sourceId: 'swr:SBC', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'ypr', name: 'Yesvantpur Junction (YPR)', lat: 13.0235, lon: 77.5504, sourceId: 'swr:YPR', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'bnc', name: 'Bengaluru Cantonment (BNC)', lat: 12.9937, lon: 77.5980, sourceId: 'mapcarta:BNC', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'byp_smvt', name: 'Baiyappanahalli / SMVT Bengaluru', lat: 12.9958, lon: 77.6540, sourceId: 'swr:SMVB', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'kjm', name: 'Krishnarajapuram (KJM)', lat: 13.0012, lon: 77.6961, sourceId: 'swr:KJM', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'wfd', name: 'Whitefield Railway Station (WFD)', lat: 12.9964, lon: 77.7555, sourceId: 'swr:WFD', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'ynk', name: 'Yelahanka Junction (YNK)', lat: 13.1008, lon: 77.6015, sourceId: 'swr:YNK', verificationStatus: 'VERIFIED' as VerificationStatus },
    { id: 'kgi', name: 'Kengeri Railway Station (KGI)', lat: 12.9082, lon: 77.4840, sourceId: 'swr:KGI', verificationStatus: 'VERIFIED' as VerificationStatus },
  ].map((s) => ({ ...s, ...projectPoint(s.lat, s.lon), objectStatus: 'BUILT' as ObjectLifecycleStatus })),
  corridors: [
    { id: 'rail_sbc_wfd', name: 'Bengaluru City – Cantonment – KR Puram – Whitefield Main Line', sourceId: 'osm:rail/sbc_wfd_unqueried', verificationStatus: 'UNVERIFIED' as VerificationStatus, coords: [[12.9781, 77.5698], [12.9937, 77.5980], [12.9958, 77.6540], [13.0012, 77.6961], [12.9964, 77.7555]] },
    { id: 'rail_sbc_ypr_ynk', name: 'Bengaluru City – Yesvantpur – Yelahanka – Doddajala Line', sourceId: 'osm:rail/sbc_ynk_unqueried', verificationStatus: 'UNVERIFIED' as VerificationStatus, coords: [[12.9781, 77.5698], [13.0235, 77.5504], [13.1008, 77.6015], [13.1822, 77.6416]] },
    { id: 'rail_sbc_kgi', name: 'Bengaluru City – Kengeri – Mysuru Line', sourceId: 'osm:rail/sbc_kgi_unqueried', verificationStatus: 'UNVERIFIED' as VerificationStatus, coords: [[12.9781, 77.5698], [12.9500, 77.5320], [12.9082, 77.4840], [12.8799, 77.4465]] },
    { id: 'rail_byp_hosur', name: 'Baiyappanahalli – Bellandur Rd – Carmelaram – Heelalige Line', sourceId: 'osm:rail/byp_hosur_unqueried', verificationStatus: 'UNVERIFIED' as VerificationStatus, coords: [[12.9958, 77.6540], [12.9360, 77.6980], [12.9080, 77.7050], [12.8250, 77.7100]] },
  ].map((c) => ({
    ...c,
    objectStatus: 'UNVERIFIED' as ObjectLifecycleStatus,
    points: c.coords.map(([lat, lon]) => projectPoint(lat, lon)),
  })),
};

// Complete Namma Metro alignment reference (station order from Namma Metro 2025 schematic)
const metroLinesSpec = [
  {
    id: 'purple',
    name: 'Purple Line (Challaghatta – Whitefield Kadugodi)',
    status: 'operational' as const,
    objectStatus: 'BUILT' as ObjectLifecycleStatus,
    stations: [
      { name: 'Challaghatta', lat: 12.9016, lon: 77.4638, v: 'UNVERIFIED' as VerificationStatus },
      { name: 'Kengeri', lat: 12.9078, lon: 77.4765, v: 'VERIFIED' as VerificationStatus },
      { name: 'Vijayanagar', lat: 12.9708, lon: 77.5374, v: 'VERIFIED' as VerificationStatus },
      { name: 'Hosahalli', lat: 12.9742, lon: 77.5455, v: 'VERIFIED' as VerificationStatus },
      { name: 'Magadi Road', lat: 12.9757, lon: 77.5568, v: 'VERIFIED' as VerificationStatus },
      { name: 'Majestic', lat: 12.9756, lon: 77.5728, v: 'VERIFIED' as VerificationStatus, interchange: ['purple', 'green'] },
      { name: 'Vidhana Soudha', lat: 12.9795, lon: 77.5905, v: 'VERIFIED' as VerificationStatus },
      { name: 'Cubbon Park', lat: 12.9809, lon: 77.5975, v: 'VERIFIED' as VerificationStatus },
      { name: 'Mahatma Gandhi Road', lat: 12.9756, lon: 77.6066, v: 'VERIFIED' as VerificationStatus, interchange: ['purple', 'pink'] },
      { name: 'Trinity', lat: 12.9735, lon: 77.6202, v: 'VERIFIED' as VerificationStatus },
      { name: 'Halasuru', lat: 12.9765, lon: 77.6267, v: 'VERIFIED' as VerificationStatus },
      { name: 'Indiranagar', lat: 12.9784, lon: 77.6386, v: 'VERIFIED' as VerificationStatus },
      { name: 'Baiyappanahalli', lat: 12.9908, lon: 77.6525, v: 'VERIFIED' as VerificationStatus },
      { name: 'KR Pura', lat: 12.9999, lon: 77.6776, v: 'VERIFIED' as VerificationStatus, interchange: ['purple', 'blue'] },
      { name: 'Hoodi', lat: 12.9870, lon: 77.7137, v: 'VERIFIED' as VerificationStatus },
      { name: 'Hopefarm Channasandra', lat: 12.9839, lon: 77.7521, v: 'VERIFIED' as VerificationStatus },
      { name: 'Whitefield (Kadugodi)', lat: 12.9964, lon: 77.7610, v: 'VERIFIED' as VerificationStatus },
    ],
  },
  {
    id: 'green',
    name: 'Green Line (Madavara – Silk Institute)',
    status: 'operational' as const,
    objectStatus: 'BUILT' as ObjectLifecycleStatus,
    stations: [
      { name: 'Madavara', lat: 13.0623, lon: 77.4754, v: 'VERIFIED' as VerificationStatus },
      { name: 'Nagasandra', lat: 13.0480, lon: 77.5000, v: 'VERIFIED' as VerificationStatus },
      { name: 'Peenya', lat: 13.0329, lon: 77.5197, v: 'VERIFIED' as VerificationStatus },
      { name: 'Yeshwanthpur', lat: 13.0232, lon: 77.5498, v: 'VERIFIED' as VerificationStatus },
      { name: 'Rajajinagar', lat: 13.0005, lon: 77.5496, v: 'VERIFIED' as VerificationStatus },
      { name: 'Majestic', lat: 12.9756, lon: 77.5728, v: 'VERIFIED' as VerificationStatus, interchange: ['purple', 'green'] },
      { name: 'Chickpete', lat: 12.9697, lon: 77.5756, v: 'VERIFIED' as VerificationStatus },
      { name: 'Krishna Rajendra Market', lat: 12.9633, lon: 77.5764, v: 'VERIFIED' as VerificationStatus },
      { name: 'Lalbagh', lat: 12.9464, lon: 77.5800, v: 'VERIFIED' as VerificationStatus },
      { name: 'Jayanagar', lat: 12.9296, lon: 77.5802, v: 'VERIFIED' as VerificationStatus },
      { name: 'Rashtreeya Vidyalaya Road', lat: 12.9215, lon: 77.5803, v: 'VERIFIED' as VerificationStatus, interchange: ['green', 'yellow'] },
      { name: 'Banashankari', lat: 12.9154, lon: 77.5736, v: 'VERIFIED' as VerificationStatus },
      { name: 'Silk Institute', lat: 12.8617, lon: 77.5301, v: 'VERIFIED' as VerificationStatus },
    ],
  },
  {
    id: 'yellow',
    name: 'Yellow Line (RV Road – Bommasandra)',
    status: 'operational' as const,
    objectStatus: 'BUILT' as ObjectLifecycleStatus,
    stations: [
      { name: 'Rashtreeya Vidyalaya Road', lat: 12.9215, lon: 77.5803, v: 'VERIFIED' as VerificationStatus, interchange: ['green', 'yellow'] },
      { name: 'Jayadeva Hospital', lat: 12.9165, lon: 77.6001, v: 'VERIFIED' as VerificationStatus, interchange: ['pink', 'yellow'] },
      { name: 'BTM Layout', lat: 12.9166, lon: 77.6101, v: 'VERIFIED' as VerificationStatus },
      { name: 'Central Silk Board', lat: 12.9177, lon: 77.6233, v: 'VERIFIED' as VerificationStatus, interchange: ['yellow', 'blue'] },
      { name: 'Bommanahalli', lat: 12.9089, lon: 77.6239, v: 'VERIFIED' as VerificationStatus },
      { name: 'Hongasandra', lat: 12.8975, lon: 77.6251, v: 'VERIFIED' as VerificationStatus },
      { name: 'Electronic City', lat: 12.8452, lon: 77.6602, v: 'VERIFIED' as VerificationStatus },
      { name: 'Konappana Agrahara', lat: 12.8529, lon: 77.6682, v: 'VERIFIED' as VerificationStatus },
      { name: 'Huskur Road', lat: 12.8608, lon: 77.7071, v: 'VERIFIED' as VerificationStatus },
      { name: 'Hebbagodi', lat: 12.8260, lon: 77.6810, v: 'VERIFIED' as VerificationStatus },
      { name: 'Bommasandra', lat: 12.8152, lon: 77.6911, v: 'VERIFIED' as VerificationStatus },
    ],
  },
  {
    id: 'pink',
    name: 'Pink Line (Kalena Agrahara – Nagawara) [STATUS UNRESOLVED]',
    status: 'under_construction_unresolved' as const,
    objectStatus: 'UNVERIFIED' as ObjectLifecycleStatus,
    stations: [
      { name: 'Kalena Agrahara', lat: 12.8788, lon: 77.5960, v: 'UNVERIFIED' as VerificationStatus },
      { name: 'IIM Bangalore', lat: 12.8959, lon: 77.5994, v: 'VERIFIED' as VerificationStatus },
      { name: 'Jayadeva Hospital', lat: 12.9165, lon: 77.6001, v: 'VERIFIED' as VerificationStatus, interchange: ['pink', 'yellow'] },
      { name: 'Mahatma Gandhi Road', lat: 12.9756, lon: 77.6066, v: 'VERIFIED' as VerificationStatus, interchange: ['purple', 'pink'] },
      { name: 'Shivajinagar', lat: 12.9857, lon: 77.6057, v: 'VERIFIED' as VerificationStatus },
      { name: 'Cantonment', lat: 12.9937, lon: 77.5980, v: 'VERIFIED' as VerificationStatus },
      { name: 'Nagawara', lat: 13.0360, lon: 77.6226, v: 'VERIFIED' as VerificationStatus, interchange: ['pink', 'blue'] },
    ],
  },
  {
    id: 'blue',
    name: 'Blue Line (Central Silk Board – KR Pura – KIA Airport) [PLANNED ONLY]',
    status: 'planned_only' as const,
    objectStatus: 'PLANNED' as ObjectLifecycleStatus,
    stations: [
      { name: 'Central Silk Board', lat: 12.9177, lon: 77.6233, v: 'VERIFIED' as VerificationStatus, interchange: ['yellow', 'blue'] },
      { name: 'HSR Layout', lat: 12.9100, lon: 77.6400, v: 'VERIFIED' as VerificationStatus },
      { name: 'Bellandur', lat: 12.9279, lon: 77.6762, v: 'VERIFIED' as VerificationStatus },
      { name: 'Marathahalli', lat: 12.9591, lon: 77.6974, v: 'VERIFIED' as VerificationStatus },
      { name: 'KR Pura', lat: 12.9999, lon: 77.6776, v: 'VERIFIED' as VerificationStatus, interchange: ['purple', 'blue'] },
      { name: 'Horamavu', lat: 13.0266, lon: 77.6608, v: 'VERIFIED' as VerificationStatus },
      { name: 'HRBR Layout', lat: 13.0225, lon: 77.6474, v: 'VERIFIED' as VerificationStatus },
      { name: 'Kalyan Nagar', lat: 13.0244, lon: 77.6430, v: 'VERIFIED' as VerificationStatus },
      { name: 'HBR Layout', lat: 13.0385, lon: 77.6281, v: 'VERIFIED' as VerificationStatus },
      { name: 'Nagawara', lat: 13.0360, lon: 77.6226, v: 'VERIFIED' as VerificationStatus, interchange: ['pink', 'blue'] },
      { name: 'Veerannapalya', lat: 13.0412, lon: 77.6181, v: 'VERIFIED' as VerificationStatus },
      { name: 'Kempapura', lat: 13.0485, lon: 77.5940, v: 'VERIFIED' as VerificationStatus },
      { name: 'Hebbal', lat: 13.0400, lon: 77.5900, v: 'VERIFIED' as VerificationStatus },
      { name: 'Jakkur Cross', lat: 13.0785, lon: 77.6069, v: 'VERIFIED' as VerificationStatus },
      { name: 'Yelahanka', lat: 13.1139, lon: 77.5983, v: 'VERIFIED' as VerificationStatus },
      { name: 'Bagalur Cross', lat: 13.1330, lon: 77.6680, v: 'VERIFIED' as VerificationStatus },
      { name: 'Doddajala', lat: 13.1822, lon: 77.6416, v: 'VERIFIED' as VerificationStatus },
      { name: 'Kempegowda International Airport', lat: 13.1986, lon: 77.7066, v: 'VERIFIED' as VerificationStatus },
    ],
  },
];

const metroData = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  crs: 'EPSG:32643',
  licence: 'BMRCL Reference / OpenStreetMap contributors (ODbL)',
  lines: metroLinesSpec.map((l) => ({
    ...l,
    stations: l.stations.map((s, idx) => ({
      id: `${l.id}_${idx}_${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: s.name,
      line: l.id,
      verificationStatus: s.v,
      interchangeLines: (s as { interchange?: string[] }).interchange ?? null,
      ...projectPoint(s.lat, s.lon),
    })),
  })),
};

const registryEntries = [
  {
    id: 'vidhana_soudha_origin',
    name: 'Vidhana Soudha Datum Origin (0, 0)',
    category: 'Datum',
    phase: 1,
    status: 'BUILT' as ObjectLifecycleStatus,
    verificationStatus: 'VERIFIED' as VerificationStatus,
    sourceId: 'wiki:Vidhana_Soudha',
    sectorId: '0_0',
    notes: '12.9797 N, 77.5907 E in EPSG:32643 (1 unit = 1m).',
  },
  {
    id: 'bengaluru_urban_boundary',
    name: 'Bengaluru Urban District Boundary',
    category: 'Boundary',
    phase: 1,
    status: 'UNVERIFIED' as ObjectLifecycleStatus,
    verificationStatus: 'UNVERIFIED' as VerificationStatus,
    sourceId: boundaryData.sourceId,
    sectorId: 'district_wide',
    notes: boundaryData.verificationNote,
  },
  ...zonesData.neighbourhoods.map((n) => ({
    id: `nb_${n.id}`,
    name: n.name,
    category: `Zone:${n.zone}`,
    phase: 1,
    status: n.objectStatus,
    verificationStatus: n.verificationStatus,
    sourceId: n.sourceId,
    sectorId: n.sectorId,
    notes: n.notes ?? `${n.zone} Bengaluru neighbourhood centroid.`,
  })),
  ...roadsData.corridors.map((r) => ({
    id: `corridor_${r.id}`,
    name: r.name,
    category: `Road:${r.category}`,
    phase: 1,
    status: r.objectStatus,
    verificationStatus: r.verificationStatus,
    sourceId: r.sourceId,
    sectorId: 'multi_sector',
    notes: 'Phase 1 schematic corridor polyline; full road graph deferred to Phase 2.',
  })),
  ...waterData.lakes.map((l) => ({
    id: `lake_${l.id}`,
    name: l.name,
    category: 'WaterBody',
    phase: 1,
    status: l.objectStatus,
    verificationStatus: l.verificationStatus,
    sourceId: l.sourceId,
    sectorId: l.sectorId,
    notes: 'Verified centroid; approximate elliptical extent until Phase 5 shoreline polygon import.',
  })),
  ...waterData.drainageChannels.map((d) => ({
    id: `drain_${d.id}`,
    name: d.name,
    category: 'Drainage',
    phase: 1,
    status: d.objectStatus,
    verificationStatus: d.verificationStatus,
    sourceId: d.sourceId,
    sectorId: 'multi_sector',
    notes: 'Valley drainage alignment unverified against BBMP storm-water GIS.',
  })),
  ...parksData.parks.map((p) => ({
    id: `park_${p.id}`,
    name: p.name,
    category: 'ParkForest',
    phase: 1,
    status: p.objectStatus,
    verificationStatus: p.verificationStatus,
    sourceId: p.sourceId,
    sectorId: p.sectorId,
    notes: 'Park/forest geospatial region.',
  })),
  ...railwaysData.stations.map((s) => ({
    id: `rail_stn_${s.id}`,
    name: s.name,
    category: 'RailwayStation',
    phase: 1,
    status: s.objectStatus,
    verificationStatus: s.verificationStatus,
    sourceId: s.sourceId,
    sectorId: s.sectorId,
    notes: 'South Western Railway station centroid.',
  })),
  ...metroData.lines.map((l) => ({
    id: `metro_line_${l.id}`,
    name: l.name,
    category: 'MetroLine',
    phase: 1,
    status: l.objectStatus,
    verificationStatus: l.id === 'pink' ? ('UNVERIFIED' as VerificationStatus) : ('VERIFIED' as VerificationStatus),
    sourceId: `bmrcl:line_${l.id}`,
    sectorId: 'multi_sector',
    notes:
      l.id === 'blue'
        ? 'PLANNED ONLY — dashed route, zero trains/service.'
        : l.id === 'pink'
        ? 'STATUS UNRESOLVED — awaiting official BMRCL verification.'
        : 'Operational alignment mapped for Phase 1; Phase 3 handles full station infrastructure.',
  })),
  {
    id: 'legacy_compact_city',
    name: 'Legacy Compact 1:12.5 Bengaluru City (Fallback)',
    category: 'FallbackMode',
    phase: 0,
    status: 'BUILT' as ObjectLifecycleStatus,
    verificationStatus: 'VERIFIED' as VerificationStatus,
    sourceId: 'internal:legacy_compact',
    sectorId: 'legacy',
    notes: 'Original 5400x5400 1:12.5 city preserved intact via ?worldMode=legacy or Settings toggle.',
  },
  {
    id: 'phase2_road_graph_excluded',
    name: 'Phase 2 Full OSM Road Graph & Left-Hand Traffic Simulation',
    category: 'Phase2Scope',
    phase: 2,
    status: 'EXCLUDED' as ObjectLifecycleStatus,
    verificationStatus: 'UNVERIFIED' as VerificationStatus,
    sourceId: 'spec:phase2',
    sectorId: 'pending',
    notes: 'Strictly excluded from Phase 1 per Phase Gating.',
  },
];

const registryData = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  counts: {
    BUILT: registryEntries.filter((e) => e.status === 'BUILT').length,
    PLANNED: registryEntries.filter((e) => e.status === 'PLANNED').length,
    UNVERIFIED: registryEntries.filter((e) => e.status === 'UNVERIFIED').length,
    EXCLUDED: registryEntries.filter((e) => e.status === 'EXCLUDED').length,
    TOTAL: registryEntries.length,
  },
  entries: registryEntries,
};

const manifest = {
  schemaVersion: PIPELINE_VERSION,
  generatedAt: GENERATED_AT,
  crs: 'EPSG:32643',
  worldScale: '1 unit = 1 metre',
  sectorSizeMeters: SECTOR_SIZE,
  origin: zonesData.origin,
  attribution: 'OpenStreetMap contributors (ODbL), BMRCL, South Western Railway, BBMP Civic Geography',
  datasets: [
    { file: 'boundary_bengaluru_urban.json', verificationStatus: boundaryData.verificationStatus, sourceId: boundaryData.sourceId },
    { file: 'zones_neighbourhoods.json', count: zonesData.neighbourhoods.length, verified: zonesData.neighbourhoods.filter((n) => n.verificationStatus === 'VERIFIED').length },
    { file: 'roads_corridors.json', count: roadsData.corridors.length, verificationStatus: 'UNVERIFIED' },
    { file: 'water_drainage.json', lakes: waterData.lakes.length, channels: waterData.drainageChannels.length },
    { file: 'parks_forests.json', count: parksData.parks.length },
    { file: 'railways.json', stations: railwaysData.stations.length, corridors: railwaysData.corridors.length },
    { file: 'metro_network.json', lines: metroData.lines.length },
    { file: 'object_registry.json', counts: registryData.counts },
  ],
};

const outDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(outDir, { recursive: true });

const files: Array<[string, unknown]> = [
  ['manifest.json', manifest],
  ['boundary_bengaluru_urban.json', boundaryData],
  ['zones_neighbourhoods.json', zonesData],
  ['roads_corridors.json', roadsData],
  ['water_drainage.json', waterData],
  ['parks_forests.json', parksData],
  ['railways.json', railwaysData],
  ['metro_network.json', metroData],
  ['object_registry.json', registryData],
];

for (const [filename, payload] of files) {
  fs.writeFileSync(path.join(outDir, filename), JSON.stringify(payload, null, 2) + '\n', 'utf8');
}

console.log(`Generated ${files.length} versioned datasets in ${outDir}`);
console.log('Zone breakdown:', JSON.stringify(zonesData.zoneSummary));
console.log('Registry counts:', JSON.stringify(registryData.counts));
