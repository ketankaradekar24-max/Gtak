import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bus,
  Car,
  Compass,
  Crosshair,
  Database,
  Footprints,
  Globe,
  Layers,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  TrainFront,
  TrainTrack,
  Upload,
  X,
} from 'lucide-react';
import {
  COLLECTIBLES,
  DISTRICTS,
  LANDMARK_MARKERS,
  METRO_DEPOTS,
  METRO_LINE_COLORS,
  METRO_STATIONS,
  MISSIONS,
  RAIL_BUS_STATIONS,
  WATER_ZONES,
  WORLD_HALF_SIZE,
  computeMetroRoute,
  getStationWorldXZ,
} from '../game/bengaluruData';
import { geo1mToLatLon, geo1mToUtm43N, getSectorCoords, validateBengaluruGeography } from '../game/bengaluruGeo';
import {
  GEO_BOUNDARY,
  GEO_CHANNELS,
  GEO_CORRIDORS,
  GEO_LAKES,
  GEO_MANIFEST,
  GEO_METRO_LINES,
  GEO_NEIGHBOURHOODS,
  GEO_PARKS,
  GEO_RAIL_CORRIDORS,
  GEO_RAIL_STATIONS,
  GEO_REGISTRY,
  GEO_ZONE_COLORS,
  GEO_ZONE_SUMMARIES,
} from '../game/geoDatasets';
import { GIS_BUS_HUBS, GIS_FLYOVERS, GIS_QA_CHECKPOINTS, GIS_ROUNDABOUTS } from '../game/geo1mGisData';
import {
  DistrictId,
  GeoZoneId,
  HudSnapshot,
  MetroLineId,
  NavigationRoute,
  ObjectLifecycleStatus,
  RoadSegment,
  TransportMode,
} from '../game/types';

type TransportMapMode = 'road' | 'metro' | 'flyover' | 'combined';

interface CityMapModalProps {
  hud: HudSnapshot;
  allRoads: RoadSegment[];
  onClose: () => void;
  onSetWaypoint: (x: number, z: number, label: string) => void;
  onClearWaypoint: () => void;
  onFastTravel: (districtId: DistrictId | string) => void;
  onStartMission: (missionId: string) => void;
  onPlanRoute: (tx: number, tz: number, label: string, mode: TransportMode) => NavigationRoute;
  onStartNavigation: (route: NavigationRoute) => void;
  onTravelRoute: (route: NavigationRoute) => void;
  onCancelNavigation: () => void;
  onImportGeoJson: (rawJson: string) => {
    ok: boolean;
    roadsAdded: number;
    features: number;
    message: string;
  };
  onEnterMetroStation?: (stationId: string) => void;
}

interface SearchTarget {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  x: number;
  z: number;
  districtId?: string;
  sourceId?: string;
  verificationStatus?: string;
  sectorId?: string;
  zone?: GeoZoneId;
}

const REGION_ORDER: Array<'Central' | 'East' | 'South' | 'North' | 'West'> = [
  'Central',
  'East',
  'South',
  'North',
  'West',
];

const TRANSPORT_MODES: Array<{ id: TransportMode; label: string; icon: React.ReactNode }> = [
  { id: 'drive', label: 'Drive', icon: <Car className="h-3.5 w-3.5" /> },
  { id: 'auto', label: 'Auto', icon: <Compass className="h-3.5 w-3.5" /> },
  { id: 'metro', label: 'Metro', icon: <TrainFront className="h-3.5 w-3.5" /> },
  { id: 'bus', label: 'BMTC', icon: <Bus className="h-3.5 w-3.5" /> },
  { id: 'rail', label: 'Rail', icon: <TrainTrack className="h-3.5 w-3.5" /> },
  { id: 'walk', label: 'Walk', icon: <Footprints className="h-3.5 w-3.5" /> },
];

const SAMPLE_OSM_GEOJSON = JSON.stringify(
  {
    type: 'FeatureCollection',
    name: 'Custom Bengaluru OSM Export',
    features: [
      {
        type: 'Feature',
        id: 'custom_airport_link',
        properties: { name: 'Sadahalli–Devanahalli Link Rd', highway: 'primary', lanes: 4 },
        geometry: {
          type: 'LineString',
          coordinates: [
            [77.638, 13.152],
            [77.674, 13.175],
            [77.7066, 13.1986],
          ],
        },
      },
    ],
  },
  null,
  2
);

const WORLD_EXTENT_GEO1M = 56000;

function pickScaleBarMeters(pxPerMeter: number): { meters: number; px: number; label: string } {
  const candidates = [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];
  for (const m of candidates) {
    const px = m * pxPerMeter;
    if (px >= 48 && px <= 132) {
      return { meters: m, px, label: m >= 1000 ? `${m / 1000} km` : `${m} m` };
    }
  }
  const fallback = pxPerMeter < 0.01 ? 10000 : 100;
  return {
    meters: fallback,
    px: Math.max(24, Math.min(140, fallback * pxPerMeter)),
    label: fallback >= 1000 ? `${fallback / 1000} km` : `${fallback} m`,
  };
}

export const CityMapModal: React.FC<CityMapModalProps> = ({
  hud,
  allRoads,
  onClose,
  onSetWaypoint,
  onClearWaypoint,
  onFastTravel,
  onStartMission,
  onPlanRoute,
  onStartNavigation,
  onTravelRoute,
  onCancelNavigation,
  onImportGeoJson,
  onEnterMetroStation,
}) => {
  const isGeo1m = hud.worldMode === 'geo_1m';
  const maxZoom = isGeo1m ? 45 : 7;
  const minZoom = isGeo1m ? 0.7 : 0.75;
  const worldSpan = isGeo1m ? WORLD_EXTENT_GEO1M : WORLD_HALF_SIZE * 2;
  const mapSize = 620;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mapMode, setMapMode] = useState<TransportMapMode>('road');
  const [metroLineFilter, setMetroLineFilter] = useState<'all' | MetroLineId>('all');
  const [selectedFlyoverId, setSelectedFlyoverId] = useState<string | null>(null);
  const operationalMetroStations = useMemo(
    () => METRO_STATIONS.filter((s) => s.status === 'operational'),
    []
  );
  const [metroOriginId, setMetroOriginId] = useState<string>(
    operationalMetroStations.find((s) => s.id === 'mp_majestic')?.id ||
      operationalMetroStations[0]?.id ||
      'mp_mg_road'
  );
  const [metroDestId, setMetroDestId] = useState<string>(
    operationalMetroStations.find((s) => s.id === 'my_electronic_city')?.id ||
      operationalMetroStations.find((s) => s.id === 'mp_whitefield')?.id ||
      operationalMetroStations[1]?.id ||
      'mp_indiranagar'
  );
  const plannedMetroRoute = useMemo(
    () => computeMetroRoute(metroOriginId, metroDestId, METRO_STATIONS),
    [metroOriginId, metroDestId]
  );

  const [selectedDistrict, setSelectedDistrict] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'atlas' | 'gis'>('atlas');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState<'ALL' | GeoZoneId>('ALL');
  const [registryFilter, setRegistryFilter] = useState<'ALL' | ObjectLifecycleStatus>('ALL');
  const [registrySearch, setRegistrySearch] = useState('');
  const [transportMode, setTransportMode] = useState<TransportMode>('drive');
  const [selectedTarget, setSelectedTarget] = useState<{
    x: number;
    z: number;
    label: string;
    subtitle?: string;
    sourceId?: string;
    verificationStatus?: string;
    sectorId?: string;
    fastTravelId?: string;
  } | null>(null);
  const [previewRoute, setPreviewRoute] = useState<NavigationRoute | null>(hud.activeRoute);

  // Layer toggles for Geo 1:1m Atlas
  const [layers, setLayers] = useState({
    boundaryZones: true,
    sectors: true,
    roads: true,
    waterParks: true,
    railMetro: true,
    labels: true,
  });

  // Interactive map view controls (zoom, pan, rotate)
  const [zoom, setZoom] = useState(isGeo1m ? 1.15 : 1.25);
  const [panX, setPanX] = useState(isGeo1m ? hud.playerX * 0.25 : 0);
  const [panZ, setPanZ] = useState(isGeo1m ? hud.playerZ * 0.25 : 0);
  const [rotationDeg, setRotationDeg] = useState(0);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; moved: number }>({
    active: false,
    startX: 0,
    startY: 0,
    moved: 0,
  });

  // GeoJSON importer state
  const [geoJsonInput, setGeoJsonInput] = useState(SAMPLE_OSM_GEOJSON);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const geoReport = useMemo(() => validateBengaluruGeography(), []);
  const activeFlyovers = useMemo(
    () => GIS_FLYOVERS.filter((f) => f.status !== 'proposed'),
    []
  );

  const searchDirectory = useMemo<SearchTarget[]>(() => {
    if (isGeo1m) {
      const items: SearchTarget[] = [];
      GEO_NEIGHBOURHOODS.forEach((nb) =>
        items.push({
          id: nb.id,
          name: nb.name,
          subtitle: `${nb.zone} Zone · Sector ${nb.sectorId} · ${nb.verificationStatus}`,
          category: nb.zone,
          x: nb.worldX,
          z: nb.worldZ,
          districtId: nb.id,
          sourceId: nb.sourceId,
          verificationStatus: nb.verificationStatus,
          sectorId: nb.sectorId,
          zone: nb.zone,
        })
      );
      GEO_PARKS.forEach((pk) =>
        items.push({
          id: pk.id,
          name: pk.name,
          subtitle: `Park/Forest · Sector ${pk.sectorId} · ${pk.verificationStatus}`,
          category: 'Park',
          x: pk.worldX,
          z: pk.worldZ,
          sourceId: pk.sourceId,
          verificationStatus: pk.verificationStatus,
          sectorId: pk.sectorId,
        })
      );
      GEO_LAKES.forEach((lk) =>
        items.push({
          id: lk.id,
          name: lk.name,
          subtitle: `Lake · Sector ${lk.sectorId} · ${lk.verificationStatus}`,
          category: 'Lake',
          x: lk.worldX,
          z: lk.worldZ,
          sourceId: lk.sourceId,
          verificationStatus: lk.verificationStatus,
          sectorId: lk.sectorId,
        })
      );
      GEO_RAIL_STATIONS.forEach((rs) =>
        items.push({
          id: rs.id,
          name: rs.name,
          subtitle: `SWR Railway Station · Sector ${rs.sectorId}`,
          category: 'Rail',
          x: rs.worldX,
          z: rs.worldZ,
          sourceId: rs.sourceId,
          verificationStatus: rs.verificationStatus,
          sectorId: rs.sectorId,
        })
      );
      GEO_METRO_LINES.forEach((line) =>
        line.stations.forEach((st) =>
          items.push({
            id: `${line.id}_${st.id}`,
            name: `${st.name} Metro`,
            subtitle: `${line.name} (${line.status.toUpperCase()}) · Sector ${st.sectorId}`,
            category: 'Metro',
            x: st.worldX,
            z: st.worldZ,
            verificationStatus: st.verificationStatus,
            sectorId: st.sectorId,
          })
        )
      );
      GIS_FLYOVERS.filter((f) => f.status !== 'proposed').forEach((fo) =>
        items.push({
          id: fo.id,
          name: fo.name,
          subtitle: `${fo.corridorName} · ${fo.status.toUpperCase()} · Sector ${fo.center.sectorId}`,
          category: 'Flyover',
          x: fo.center.worldX,
          z: fo.center.worldZ,
          sectorId: fo.center.sectorId,
        })
      );
      GIS_BUS_HUBS.forEach((bh) =>
        items.push({
          id: bh.id,
          name: bh.name,
          subtitle: `BMTC ${bh.kind === 'ttmc_terminal' ? 'TTMC Terminal' : 'Bus Hub'} (${bh.bays} bays) · Sector ${bh.sectorId}`,
          category: 'Bus Hub',
          x: bh.worldX,
          z: bh.worldZ,
          sectorId: bh.sectorId,
        })
      );
      GIS_QA_CHECKPOINTS.forEach((cp) =>
        items.push({
          id: cp.id,
          name: cp.name,
          subtitle: `Bengaluru Landmark / Vista · Sector ${cp.sectorId}`,
          category: 'Landmark',
          x: cp.worldX,
          z: cp.worldZ,
          sectorId: cp.sectorId,
        })
      );
      return items;
    }

    const items: SearchTarget[] = [];
    DISTRICTS.forEach((d) =>
      items.push({
        id: `d_${d.id}`,
        name: d.name,
        subtitle: `${d.region} Bengaluru · ${d.kannadaName}`,
        category: 'District',
        x: d.x,
        z: d.z,
        districtId: d.id,
      })
    );
    LANDMARK_MARKERS.filter((l) => l.type === 'landmark').forEach((l) =>
      items.push({
        id: `l_${l.id}`,
        name: l.name,
        subtitle: l.description,
        category: 'Landmark',
        x: l.x,
        z: l.z,
        districtId: l.district,
      })
    );
    METRO_STATIONS.forEach((m) =>
      items.push({
        id: `m_${m.id}`,
        name: `${m.name} Metro`,
        subtitle: `${m.line.toUpperCase()} Line · ${
          m.status === 'operational' ? 'Operational' : 'Under Construction'
        }`,
        category: 'Metro',
        x: m.x,
        z: m.z,
      })
    );
    RAIL_BUS_STATIONS.forEach((r) =>
      items.push({
        id: `r_${r.id}`,
        name: r.name,
        subtitle: `${r.kind === 'rail' ? 'Railway Terminal' : 'BMTC Hub'} · ${r.platforms} Platforms`,
        category: 'Rail/Bus',
        x: r.x,
        z: r.z,
        districtId: r.district,
      })
    );
    return items;
  }, [isGeo1m]);

  const filteredSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return searchDirectory
      .filter((item) => item.name.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q))
      .slice(0, 14);
  }, [searchDirectory, searchQuery]);

  const filteredNeighbourhoods = useMemo(() => {
    return GEO_NEIGHBOURHOODS.filter((nb) => zoneFilter === 'ALL' || nb.zone === zoneFilter);
  }, [zoneFilter]);

  const filteredRegistry = useMemo(() => {
    const q = registrySearch.trim().toLowerCase();
    return GEO_REGISTRY.entries.filter((entry) => {
      if (registryFilter !== 'ALL' && entry.status !== registryFilter) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.sourceId.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.sectorId.toLowerCase().includes(q)
      );
    });
  }, [registryFilter, registrySearch]);

  // Recompute preview route in legacy_compact whenever target or transportMode changes
  useEffect(() => {
    if (isGeo1m || !selectedTarget) return;
    const route = onPlanRoute(selectedTarget.x, selectedTarget.z, selectedTarget.label, transportMode);
    setPreviewRoute(route);
  }, [isGeo1m, selectedTarget, transportMode, onPlanRoute]);

  const selectGeoTarget = (item: {
    x: number;
    z: number;
    label: string;
    subtitle?: string;
    sourceId?: string;
    verificationStatus?: string;
    sectorId?: string;
    fastTravelId?: string;
  }) => {
    setSelectedTarget(item);
    if (item.fastTravelId) setSelectedDistrict(item.fastTravelId);
    setPanX(item.x);
    setPanZ(item.z);
    if (isGeo1m && zoom < 3.0) setZoom(3.5);
    if (!isGeo1m && zoom < 1.8) setZoom(2.1);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const half = mapSize * 0.5;
    const baseScale = mapSize / worldSpan;
    const pxPerUnit = baseScale * zoom;
    const rad = (rotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);

    const toPx = (wx: number, wz: number): [number, number] => {
      const dx = (wx - panX) * pxPerUnit;
      const dz = (wz - panZ) * pxPerUnit;
      return [half + dx * cosR - dz * sinR, half + dx * sinR + dz * cosR];
    };

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, mapSize, mapSize);

    const drawMetroNetworkLayer = (isMetroFocused: boolean, showLiveTrains: boolean) => {
      const linesOrder: MetroLineId[] = ['purple', 'green', 'yellow', 'pink', 'blue'];
      linesOrder.forEach((lineId) => {
        if (isMetroFocused && metroLineFilter !== 'all' && metroLineFilter !== lineId) return;
        const lineStations = METRO_STATIONS.filter((s) => s.line === lineId).sort((a, b) => a.order - b.order);
        if (lineStations.length < 2) return;
        const color = METRO_LINE_COLORS[lineId];

        for (let i = 0; i < lineStations.length - 1; i++) {
          const a = lineStations[i];
          const b = lineStations[i + 1];
          const pa = getStationWorldXZ(a, hud.worldMode);
          const pb = getStationWorldXZ(b, hud.worldMode);
          const [ax, ay] = toPx(pa.x, pa.z);
          const [bx, by] = toPx(pb.x, pb.z);
          const isOperationalSeg = a.status === 'operational' && b.status === 'operational';
          const isTrialsSeg = a.status === 'trials' || b.status === 'trials';

          ctx.strokeStyle = isOperationalSeg
            ? color
            : isTrialsSeg
            ? 'rgba(57, 169, 219, 0.85)'
            : 'rgba(233, 78, 155, 0.72)';
          ctx.lineWidth = isMetroFocused ? (isOperationalSeg ? 3.8 : 2.5) : isOperationalSeg ? 2.6 : 1.9;
          ctx.setLineDash(isOperationalSeg ? [] : isTrialsSeg ? [7, 5] : [4, 5]);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      });

      // Highlight planned Metro Route
      if (isMetroFocused && plannedMetroRoute && plannedMetroRoute.stations.length >= 2) {
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < plannedMetroRoute.stations.length - 1; i++) {
          const a = plannedMetroRoute.stations[i];
          const b = plannedMetroRoute.stations[i + 1];
          if (a.line !== b.line) continue;
          const pa = getStationWorldXZ(a, hud.worldMode);
          const pb = getStationWorldXZ(b, hud.worldMode);
          const [ax, ay] = toPx(pa.x, pa.z);
          const [bx, by] = toPx(pb.x, pb.z);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3.2;
        for (let i = 0; i < plannedMetroRoute.stations.length - 1; i++) {
          const a = plannedMetroRoute.stations[i];
          const b = plannedMetroRoute.stations[i + 1];
          if (a.line !== b.line) continue;
          const pa = getStationWorldXZ(a, hud.worldMode);
          const pb = getStationWorldXZ(b, hud.worldMode);
          const [ax, ay] = toPx(pa.x, pa.z);
          const [bx, by] = toPx(pb.x, pb.z);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Station nodes + interchange white rings + zoom-decluttered names
      const placedLabelBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      METRO_STATIONS.forEach((st) => {
        if (isMetroFocused && metroLineFilter !== 'all' && metroLineFilter !== st.line) return;
        const pos = getStationWorldXZ(st, hud.worldMode);
        const [sx, sy] = toPx(pos.x, pos.z);
        if (sx < -24 || sx > mapSize + 24 || sy < -24 || sy > mapSize + 24) return;
        const color = METRO_LINE_COLORS[st.line];
        const isInterchange = Boolean(st.interchangeWith && st.interchangeWith.length > 0);
        const isOrigin = isMetroFocused && st.id === metroOriginId;
        const isDest = isMetroFocused && st.id === metroDestId;

        if (isOrigin || isDest) {
          ctx.strokeStyle = isOrigin ? '#22c55e' : '#f59e0b';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(sx, sy, 8.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (isInterchange) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(sx, sy, isMetroFocused ? 5.6 : 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(sx, sy, isMetroFocused ? 3.5 : 2.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (st.status === 'operational') {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(sx, sy, isMetroFocused ? 3.6 : 2.6, 0, Math.PI * 2);
          ctx.fill();
          if (isMetroFocused) {
            ctx.fillStyle = '#090d16';
            ctx.beginPath();
            ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = '#090d16';
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(sx, sy, isMetroFocused ? 3.2 : 2.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (isMetroFocused && (isInterchange || isOrigin || isDest || zoom >= 2.1)) {
          const cleanLabel = st.name
            .replace(/\s*\((Purple|Green|Yellow|Pink|Blue|Pink UG|Blue UG)\)\s*$/i, '')
            .replace('Kempegowda Stn. Majestic', 'Majestic')
            .replace('Dr. B.R. Ambedkar (Vidhana Soudha)', 'Vidhana Soudha')
            .replace('Mahatma Gandhi Road', 'MG Road')
            .replace('Rashtreeya Vidyalaya Road', 'RV Road');
          ctx.font = isInterchange || isOrigin || isDest ? '700 9.5px sans-serif' : '500 8.5px sans-serif';
          const tw = ctx.measureText(cleanLabel).width;
          const lx = sx + 8;
          const ly = sy + 3;
          const box = { x1: lx - 2, y1: ly - 10, x2: lx + tw + 4, y2: ly + 3 };
          const overlaps =
            !isOrigin &&
            !isDest &&
            placedLabelBoxes.some(
              (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
            );
          if (!overlaps) {
            placedLabelBoxes.push(box);
            ctx.textAlign = 'left';
            ctx.strokeStyle = 'rgba(9, 13, 22, 0.94)';
            ctx.lineWidth = 3.2;
            ctx.strokeText(cleanLabel, lx, ly);
            ctx.fillStyle = isOrigin ? '#86efac' : isDest ? '#fde68a' : isInterchange ? '#ffffff' : '#cbd5e1';
            ctx.fillText(cleanLabel, lx, ly);
          }
        }
      });

      // 8 BMRCL Depots (diamond markers)
      if (isMetroFocused && isGeo1m) {
        METRO_DEPOTS.forEach((dep) => {
          if (metroLineFilter !== 'all' && metroLineFilter !== dep.line) return;
          const [dx, dy] = toPx(dep.worldX, dep.worldZ);
          if (dx < -20 || dx > mapSize + 20 || dy < -20 || dy > mapSize + 20) return;
          ctx.save();
          ctx.translate(dx, dy);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = METRO_LINE_COLORS[dep.line];
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.3;
          ctx.fillRect(-4, -4, 8, 8);
          ctx.strokeRect(-4, -4, 8, 8);
          ctx.restore();
          if (zoom >= 1.7) {
            ctx.font = '600 8.5px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#e2e8f0';
            ctx.fillText(`${dep.name}`, dx, dy - 8);
          }
        });
      }

      // Live Animated 6-Coach Trains
      if (showLiveTrains && isGeo1m && hud.liveMetroTrains && hud.liveMetroTrains.length > 0) {
        hud.liveMetroTrains.forEach((tr) => {
          if (isMetroFocused && metroLineFilter !== 'all' && metroLineFilter !== tr.line) return;
          const [tx, ty] = toPx(tr.worldX, tr.worldZ);
          if (tx < -24 || tx > mapSize + 24 || ty < -24 || ty > mapSize + 24) return;
          const lenPx = Math.max(10, Math.min(24, 130.3 * pxPerUnit));
          const widPx = Math.max(4, Math.min(8, 3.2 * pxPerUnit));
          ctx.save();
          ctx.translate(tx, ty);
          ctx.rotate(-tr.yaw + rad);
          ctx.fillStyle = METRO_LINE_COLORS[tr.line];
          ctx.strokeStyle = tr.isTrialRun ? '#facc15' : '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.fillRect(-lenPx * 0.5, -widPx * 0.5, lenPx, widPx);
          ctx.strokeRect(-lenPx * 0.5, -widPx * 0.5, lenPx, widPx);
          ctx.restore();
          if (isMetroFocused && zoom >= 2.0) {
            ctx.font = '600 8px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = tr.isTrialRun ? '#fde047' : '#f8fafc';
            ctx.fillText(tr.isTrialRun ? 'TRIAL' : `${Math.round(tr.speedKmh)}km/h`, tx, ty - 7);
          }
        });
      }
    };

    const drawFlyoverLayer = (isFlyoverFocused: boolean) => {
      if (!isGeo1m) return;
      activeFlyovers.forEach((fo) => {
        const isSelected = selectedFlyoverId === fo.id;
        const strokeColor =
          fo.style === 'cable_stayed'
            ? '#38bdf8'
            : fo.style === 'multi_arm_interchange'
            ? '#f59e0b'
            : fo.style === 'elevated_expressway'
            ? '#fb923c'
            : '#facc15';
        fo.arms.forEach((arm) => {
          if (arm.points.length < 2) return;
          ctx.strokeStyle = isSelected ? '#ffffff' : 'rgba(15, 23, 42, 0.9)';
          ctx.lineWidth = isFlyoverFocused ? (isSelected ? 7 : 5) : 3.4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          arm.points.forEach((pt, idx) => {
            const [ax, ay] = toPx(pt.worldX, pt.worldZ);
            if (idx === 0) ctx.moveTo(ax, ay);
            else ctx.lineTo(ax, ay);
          });
          ctx.stroke();

          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = isFlyoverFocused ? (isSelected ? 4.2 : 3.0) : 1.8;
          ctx.beginPath();
          arm.points.forEach((pt, idx) => {
            const [ax, ay] = toPx(pt.worldX, pt.worldZ);
            if (idx === 0) ctx.moveTo(ax, ay);
            else ctx.lineTo(ax, ay);
          });
          ctx.stroke();
        });

        const [cx, cy] = toPx(fo.center.worldX, fo.center.worldZ);
        if (cx < -30 || cx > mapSize + 30 || cy < -30 || cy > mapSize + 30) return;
        ctx.fillStyle = strokeColor;
        ctx.beginPath();
        ctx.arc(cx, cy, isSelected ? 5.2 : isFlyoverFocused ? 3.8 : 2.4, 0, Math.PI * 2);
        ctx.fill();
        if (isFlyoverFocused && (isSelected || fo.style === 'cable_stayed' || zoom >= 1.35)) {
          ctx.font = isSelected ? '700 10px sans-serif' : '600 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.strokeStyle = 'rgba(9, 13, 22, 0.92)';
          ctx.lineWidth = 3;
          const label = fo.style === 'cable_stayed' ? `${fo.name} (Cable-Stayed)` : fo.name;
          ctx.strokeText(label, cx, cy - 8);
          ctx.fillStyle = isSelected ? '#ffffff' : '#fde68a';
          ctx.fillText(label, cx, cy - 8);
        }
      });

      if (isFlyoverFocused) {
        GIS_ROUNDABOUTS.forEach((rb) => {
          const [rx, ry] = toPx(rb.worldX, rb.worldZ);
          if (rx < -20 || rx > mapSize + 20 || ry < -20 || ry > mapSize + 20) return;
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(rx, ry, Math.max(3.5, rb.outerRadiusM * pxPerUnit), 0, Math.PI * 2);
          ctx.stroke();
        });
      }
    };

    if (isGeo1m) {
      const showMetroFocused = mapMode === 'metro';
      const showFlyoverFocused = mapMode === 'flyover';
      const showCombined = mapMode === 'combined';

      // 1 km Sector Grid
      if (layers.sectors && !showMetroFocused) {
        const step = zoom >= 1.7 ? 1000 : 5000;
        ctx.strokeStyle = step === 1000 ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.09)';
        ctx.lineWidth = 1;
        for (let g = -28000; g <= 28000; g += step) {
          const [x1, y1] = toPx(g, -28000);
          const [x2, y2] = toPx(g, 28000);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          const [x3, y3] = toPx(-28000, g);
          const [x4, y4] = toPx(28000, g);
          ctx.beginPath();
          ctx.moveTo(x3, y3);
          ctx.lineTo(x4, y4);
          ctx.stroke();
        }

        const activeSec = getSectorCoords(hud.playerX, hud.playerZ);
        const sx0 = activeSec.sx * 1000;
        const sz0 = activeSec.sz * 1000;
        const corners = [
          toPx(sx0, sz0),
          toPx(sx0 + 1000, sz0),
          toPx(sx0 + 1000, sz0 + 1000),
          toPx(sx0, sz0 + 1000),
        ];
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        corners.forEach(([cx, cy], idx) => {
          if (idx === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Boundary Polygon
      if (layers.boundaryZones && GEO_BOUNDARY.polygon.length >= 3) {
        ctx.fillStyle = showMetroFocused ? 'rgba(15, 23, 42, 0.45)' : 'rgba(30, 41, 59, 0.36)';
        ctx.strokeStyle = showMetroFocused ? 'rgba(148, 163, 184, 0.35)' : '#f59e0b';
        ctx.lineWidth = showMetroFocused ? 1.1 : 1.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        GEO_BOUNDARY.polygon.forEach((pt, idx) => {
          const [bx, by] = toPx(pt.worldX, pt.worldZ);
          if (idx === 0) ctx.moveTo(bx, by);
          else ctx.lineTo(bx, by);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Parks & Lakes (subdued in metro/flyover focus modes)
      if (layers.waterParks) {
        ctx.fillStyle = showMetroFocused ? 'rgba(22, 163, 74, 0.16)' : 'rgba(22, 163, 74, 0.42)';
        ctx.strokeStyle = showMetroFocused ? 'rgba(74, 222, 128, 0.25)' : 'rgba(74, 222, 128, 0.7)';
        ctx.lineWidth = 1;
        GEO_PARKS.forEach((pk) => {
          const [px, py] = toPx(pk.worldX, pk.worldZ);
          const rx = Math.max(3, pk.approxRadiusX_m * pxPerUnit);
          const rz = Math.max(3, pk.approxRadiusZ_m * pxPerUnit);
          ctx.beginPath();
          ctx.ellipse(px, py, rx, rz, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });

        ctx.strokeStyle = showMetroFocused ? 'rgba(56, 189, 248, 0.2)' : 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = Math.max(1.2, 120 * pxPerUnit);
        GEO_CHANNELS.forEach((ch) => {
          if (ch.points.length < 2) return;
          ctx.beginPath();
          ch.points.forEach((pt, idx) => {
            const [cx, cy] = toPx(pt.worldX, pt.worldZ);
            if (idx === 0) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
          });
          ctx.stroke();
        });

        ctx.fillStyle = showMetroFocused ? 'rgba(2, 132, 199, 0.35)' : '#0284c7';
        GEO_LAKES.forEach((lk) => {
          const [lx, ly] = toPx(lk.worldX, lk.worldZ);
          const rx = Math.max(3, lk.approxRadiusX_m * pxPerUnit);
          const rz = Math.max(3, lk.approxRadiusZ_m * pxPerUnit);
          ctx.beginPath();
          ctx.ellipse(lx, ly, rx, rz, rad, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // Major Highways & Corridors
      if (layers.roads || showFlyoverFocused || showCombined) {
        GEO_CORRIDORS.forEach((cor) => {
          if (cor.points.length < 2) return;
          if (showMetroFocused) {
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
            ctx.lineWidth = 1.1;
          } else {
            ctx.strokeStyle =
              cor.category === 'national_highway'
                ? '#eab308'
                : cor.category === 'ring_road'
                ? '#fb923c'
                : cor.category === 'state_highway'
                ? '#94a3b8'
                : '#64748b';
            ctx.lineWidth =
              cor.category === 'national_highway'
                ? Math.max(2.2, 2.5 * Math.sqrt(zoom))
                : cor.category === 'ring_road'
                ? Math.max(1.9, 2.2 * Math.sqrt(zoom))
                : Math.max(1.4, 1.5 * Math.sqrt(zoom));
          }
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();
          cor.points.forEach((pt, idx) => {
            const [px, py] = toPx(pt.worldX, pt.worldZ);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
        });
      }

      // Flyovers & Expressways
      if (showFlyoverFocused || showCombined) {
        drawFlyoverLayer(showFlyoverFocused);
      }

      // Rail Corridors, SWR Stations & BMTC Bus Hubs
      if ((layers.railMetro && mapMode === 'road') || showCombined) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = showCombined ? 1.8 : 1.4;
        ctx.setLineDash([4, 4]);
        GEO_RAIL_CORRIDORS.forEach((rc) => {
          if (rc.points.length < 2) return;
          ctx.beginPath();
          rc.points.forEach((pt, idx) => {
            const [px, py] = toPx(pt.worldX, pt.worldZ);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
        });
        ctx.setLineDash([]);

        GEO_RAIL_STATIONS.forEach((rs) => {
          const [rx, ry] = toPx(rs.worldX, rs.worldZ);
          ctx.fillStyle = '#facc15';
          ctx.fillRect(rx - 3, ry - 3, 6, 6);
        });

        if (showCombined) {
          GIS_BUS_HUBS.forEach((bh) => {
            const [bx, by] = toPx(bh.worldX, bh.worldZ);
            ctx.fillStyle = bh.kind === 'ttmc_terminal' ? '#fb923c' : '#fdba74';
            ctx.beginPath();
            ctx.arc(bx, by, bh.kind === 'ttmc_terminal' ? 4.2 : 2.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#090d16';
            ctx.lineWidth = 1;
            ctx.stroke();
          });
        }
      }

      // 5 Namma Metro Lines + Live Moving Trains
      if ((layers.railMetro && !showFlyoverFocused) || showMetroFocused || showCombined) {
        drawMetroNetworkLayer(showMetroFocused, showMetroFocused || showCombined);
      }

      // 88 Neighbourhood Markers & Labels (hide in Metro focus mode so station names stay crisp)
      if (!showMetroFocused) {
        GEO_NEIGHBOURHOODS.forEach((nb) => {
          if (zoneFilter !== 'ALL' && nb.zone !== zoneFilter) return;
          const [nx, ny] = toPx(nb.worldX, nb.worldZ);
          if (nx < -30 || nx > mapSize + 30 || ny < -20 || ny > mapSize + 20) return;

          const isSelected = selectedDistrict === nb.id;
          const color = isSelected ? '#fbbf24' : GEO_ZONE_COLORS[nb.zone];
          const showLabel =
            layers.labels &&
            !showFlyoverFocused &&
            (isSelected ||
              nb.tier === 1 ||
              (zoom >= 1.5 && nb.tier <= 2) ||
              zoom >= 2.8);

          if (nb.verificationStatus === 'VERIFIED') {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(nx, ny, isSelected ? 4.8 : nb.tier === 1 ? 3.2 : 2.3, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = '#090d16';
            ctx.strokeStyle = isSelected ? '#fbbf24' : '#f97316';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(nx, ny, isSelected ? 4.8 : 2.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          if (showLabel) {
            ctx.font = isSelected ? '700 10.5px sans-serif' : '600 9.5px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = isSelected ? '#fde68a' : 'rgba(241, 245, 249, 0.9)';
            ctx.fillText(nb.name, nx, ny - 6);
          }
        });
      }

      // Origin Datum Marker: Vidhana Soudha (0, 0)
      const [ox, oy] = toPx(0, 0);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(ox - 5, oy - 5, 10, 10);
    } else {
      // LEGACY COMPACT CANVAS RENDERING
      ctx.strokeStyle = 'rgba(148,163,184,0.07)';
      ctx.lineWidth = 1;
      for (let g = -2400; g <= 2400; g += 400) {
        const [x1, y1] = toPx(g, -2400);
        const [x2, y2] = toPx(g, 2400);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const [x3, y3] = toPx(-2400, g);
        const [x4, y4] = toPx(2400, g);
        ctx.beginPath();
        ctx.moveTo(x3, y3);
        ctx.lineTo(x4, y4);
        ctx.stroke();
      }

      ctx.fillStyle = '#0284c7';
      WATER_ZONES.forEach((w) => {
        const [x, y] = toPx(w.x, w.z);
        const rx = Math.max(3, w.rx * pxPerUnit);
        const rz = Math.max(3, w.rz * pxPerUnit);
        ctx.beginPath();
        ctx.ellipse(x, y, rx, rz, rad, 0, Math.PI * 2);
        ctx.fill();
      });

      allRoads.forEach((r) => {
        if (r.kind === 'metro' || r.points.length < 2) return;
        ctx.strokeStyle = r.elevated
          ? '#f59e0b'
          : r.kind === 'highway'
          ? '#64748b'
          : r.kind === 'arterial'
          ? '#475569'
          : '#334155';
        ctx.lineWidth = Math.max(1.8, (r.kind === 'highway' ? 3.5 : 2.2) * Math.sqrt(zoom));
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        r.points.forEach((pt, idx) => {
          const [px, py] = toPx(pt.x, pt.z);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      });

      drawMetroNetworkLayer(mapMode === 'metro', false);

      RAIL_BUS_STATIONS.forEach((rb) => {
        const [rx, ry] = toPx(rb.x, rb.z);
        ctx.fillStyle = rb.kind === 'rail' ? '#facc15' : '#fb923c';
        ctx.fillRect(rx - 3.5, ry - 3.5, 7, 7);
      });

      LANDMARK_MARKERS.forEach((lm) => {
        const [lx, ly] = toPx(lm.x, lm.z);
        if (lm.type === 'landmark') {
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.moveTo(lx, ly - 5);
          ctx.lineTo(lx + 4, ly + 3);
          ctx.lineTo(lx - 4, ly + 3);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(lx - 2.5, ly - 2.5, 5, 5);
        }
      });

      ctx.font = '600 9.5px sans-serif';
      ctx.textAlign = 'center';
      DISTRICTS.forEach((d) => {
        const [dx, dy] = toPx(d.x, d.z);
        if (dx < -40 || dx > mapSize + 40 || dy < -20 || dy > mapSize + 20) return;
        const discovered = hud.discoveredDistricts.includes(d.id);
        const isSelected = selectedDistrict === d.id;
        ctx.fillStyle = isSelected
          ? '#fbbf24'
          : discovered
          ? 'rgba(248, 250, 252, 0.92)'
          : 'rgba(148, 163, 184, 0.65)';
        ctx.fillText(d.name, dx, dy - 7);
        ctx.beginPath();
        ctx.arc(dx, dy, isSelected ? 4 : 2.2, 0, Math.PI * 2);
        ctx.fill();
      });

      COLLECTIBLES.forEach((c) => {
        if (hud.collectedIds.includes(c.id)) return;
        const [cx, cy] = toPx(c.x, c.z);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(cx, cy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      });

      MISSIONS.forEach((m) => {
        if (hud.completedMissions.includes(m.id)) return;
        const [mx, my] = toPx(m.startX, m.startZ);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.font = 'bold 8px sans-serif';
        ctx.fillText('M', mx, my + 3);
      });
    }

    // Active Route or Waypoint Marker
    const routeToDraw = !isGeo1m ? previewRoute || hud.activeRoute : null;
    if (routeToDraw && routeToDraw.pathPoints.length >= 2) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      routeToDraw.pathPoints.forEach((pt, idx) => {
        const [rx, ry] = toPx(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const pinTarget = hud.waypoint || selectedTarget;
    if (pinTarget) {
      const [wx, wy] = toPx(pinTarget.x, pinTarget.z);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(wx, wy, 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player Position + Heading Triangle
    const [px, py] = toPx(hud.playerX, hud.playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rad - hud.playerHeading + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Compass North indicator (top-left of canvas)
    ctx.save();
    ctx.translate(28, 28);
    ctx.rotate(rad);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(4, -2);
    ctx.lineTo(-4, -2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, 9);
    ctx.restore();

    // Metric Scale Bar (bottom-left of canvas)
    if (isGeo1m) {
      const bar = pickScaleBarMeters(pxPerUnit);
      ctx.fillStyle = 'rgba(9, 13, 22, 0.86)';
      ctx.fillRect(14, mapSize - 38, bar.px + 20, 26);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1;
      ctx.strokeRect(14, mapSize - 38, bar.px + 20, 26);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(24, mapSize - 20);
      ctx.lineTo(24, mapSize - 15);
      ctx.lineTo(24 + bar.px, mapSize - 15);
      ctx.lineTo(24 + bar.px, mapSize - 20);
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(bar.label, 24, mapSize - 24);
    }
  }, [
    hud,
    allRoads,
    selectedDistrict,
    selectedTarget,
    zoom,
    panX,
    panZ,
    rotationDeg,
    previewRoute,
    isGeo1m,
    worldSpan,
    layers,
    zoneFilter,
    mapMode,
    metroLineFilter,
    plannedMetroRoute,
    metroOriginId,
    metroDestId,
    selectedFlyoverId,
    activeFlyovers,
  ]);

  const screenToWorld = (clientX: number, clientY: number, rect: DOMRect): [number, number] => {
    const sx = ((clientX - rect.left) / rect.width) * mapSize - mapSize * 0.5;
    const sy = ((clientY - rect.top) / rect.height) * mapSize - mapSize * 0.5;
    const baseScale = mapSize / worldSpan;
    const pxPerUnit = baseScale * zoom;
    const rad = (-rotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    const wx = panX + (sx * cosR - sy * sinR) / pxPerUnit;
    const wz = panZ + (sx * sinR + sy * cosR) / pxPerUnit;
    return [wx, wz];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, moved: 0 };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    dragRef.current.startX = e.clientX;
    dragRef.current.startY = e.clientY;
    dragRef.current.moved += Math.hypot(dx, dy);

    const baseScale = mapSize / worldSpan;
    const pxPerUnit = baseScale * zoom;
    const rad = (-rotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    setPanX((p) => p - (dx * cosR - dy * sinR) / pxPerUnit);
    setPanZ((p) => p - (dx * sinR + dy * cosR) / pxPerUnit);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    if (moved < 6) {
      const rect = e.currentTarget.getBoundingClientRect();
      const [wx, wz] = screenToWorld(e.clientX, e.clientY, rect);
      const sec = getSectorCoords(wx, wz);
      const ll = geo1mToLatLon(wx, wz);
      setSelectedTarget({
        x: wx,
        z: wz,
        label: 'Custom GPS Pin',
        subtitle: `${ll.lat.toFixed(4)}°N, ${ll.lon.toFixed(4)}°E · Sector ${sec.id}`,
        sectorId: sec.id,
      });
      onSetWaypoint(wx, wz, 'Custom GPS Pin');
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    setZoom((z) => Math.max(minZoom, Math.min(maxZoom, Number((z * factor).toFixed(2)))));
  };

  const handleImportGeoJsonClick = () => {
    const res = onImportGeoJson(geoJsonInput);
    setImportStatus(res.message);
  };

  const activeDistrictObj = !isGeo1m ? DISTRICTS.find((d) => d.id === selectedDistrict) : null;
  const activeGeoNb = isGeo1m ? GEO_NEIGHBOURHOODS.find((n) => n.id === selectedDistrict) : null;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/92 p-2 sm:p-4 md:p-6">
      <div className="flex max-h-[95vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 sm:px-6 py-2.5 sm:py-3.5">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-xl font-bold text-white truncate">
              {isGeo1m
                ? 'Bengaluru Geographical Atlas · 88 Neighbourhoods & 5 Zones'
                : 'Bengaluru City Atlas · 35 Districts & 5 Metro Lines'}
            </h2>
            <p className="font-mono-hud text-[10px] sm:text-xs text-slate-400 truncate">
              GPS: <span className="text-amber-300">{hud.playerLat.toFixed(5)}°N, {hud.playerLon.toFixed(5)}°E</span>
              {' · '}UTM 43N: <span className="text-slate-300">{hud.utmEasting}E {hud.utmNorthing}N</span>
              {isGeo1m ? ` · Sector ${hud.sectorId}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {(hud.waypoint || hud.activeRoute) && (
              <button
                type="button"
                onClick={() => {
                  onClearWaypoint();
                  onCancelNavigation();
                  setPreviewRoute(null);
                  setSelectedTarget(null);
                }}
                className="rounded-md border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Clear GPS
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              <X className="h-4 w-4" />
              Resume [M]
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-3 sm:p-5 lg:grid-cols-[620px_1fr]">
          {/* Interactive Map Canvas + Controls */}
          <div className="flex flex-col gap-2">
            {/* 4-Mode Transport Switcher */}
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1 sm:grid-cols-4">
              {(
                [
                  ['road', 'Road Atlas'],
                  ['metro', 'Metro Network'],
                  ['flyover', 'Flyover & Highway'],
                  ['combined', 'Combined Transport'],
                ] as const
              ).map(([modeId, label]) => (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => {
                    setMapMode(modeId);
                    setRightTab('atlas');
                  }}
                  className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    mapMode === modeId
                      ? modeId === 'metro'
                        ? 'bg-purple-500 text-white'
                        : modeId === 'flyover'
                        ? 'bg-amber-500 text-slate-950'
                        : modeId === 'combined'
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-200 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(maxZoom, Number((z * 1.35).toFixed(2))))}
                  className="rounded border border-slate-700 bg-slate-900 p-1.5 text-slate-200 hover:bg-slate-800"
                  title="Zoom In"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(minZoom, Number((z / 1.35).toFixed(2))))}
                  className="rounded border border-slate-700 bg-slate-900 p-1.5 text-slate-200 hover:bg-slate-800"
                  title="Zoom Out"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="ml-0.5 font-mono-hud text-[11px] text-slate-300">{zoom.toFixed(1)}x</span>
                <button
                  type="button"
                  onClick={() => {
                    setPanX(hud.playerX);
                    setPanZ(hud.playerZ);
                    if (isGeo1m && zoom < 4) setZoom(4.5);
                  }}
                  className="ml-1 flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-sky-300 hover:bg-slate-800"
                  title="Center on Player"
                >
                  <LocateFixed className="h-3 w-3" />
                  Me
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(isGeo1m ? 1.15 : 1.25);
                    setPanX(0);
                    setPanZ(0);
                    setRotationDeg(0);
                  }}
                  className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Rot {rotationDeg}°</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={rotationDeg}
                  onChange={(e) => setRotationDeg(Number(e.target.value))}
                  className="h-1.5 w-20 sm:w-28 accent-amber-400"
                />
              </div>
            </div>

            {isGeo1m && (
              <div className="flex flex-wrap items-center gap-1 text-[10px]">
                <span className="inline-flex items-center gap-1 mr-1 text-slate-400">
                  <Layers className="h-3 w-3" /> Layers:
                </span>
                {(
                  [
                    ['boundaryZones', 'Boundary'],
                    ['sectors', '1km Sectors'],
                    ['roads', 'Highways'],
                    ['waterParks', 'Lakes/Parks'],
                    ['railMetro', 'Rail/Metro'],
                    ['labels', '88 Labels'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                    className={`rounded border px-2 py-0.5 font-medium ${
                      layers[key]
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                        : 'border-slate-700 bg-slate-950 text-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <canvas
              ref={canvasRef}
              width={mapSize}
              height={mapSize}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onWheel={handleWheel}
              className="aspect-square w-full max-w-[620px] touch-none cursor-grab rounded-lg border border-slate-700 bg-[#090d16] active:cursor-grabbing"
            />

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] sm:text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-white ring-2 ring-red-500" />
                You
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-1 w-3.5" style={{ backgroundColor: METRO_LINE_COLORS.purple }} />
                Purple
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-1 w-3.5" style={{ backgroundColor: METRO_LINE_COLORS.green }} />
                Green
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-1 w-3.5" style={{ backgroundColor: METRO_LINE_COLORS.yellow }} />
                Yellow
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-1 w-3.5" style={{ backgroundColor: METRO_LINE_COLORS.pink }} />
                Pink (S. Op / N. UG)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-1 w-3.5 border-b-2 border-dashed border-[#39A9DB]" />
                Blue (Trials)
              </span>
              {(mapMode === 'metro' || mapMode === 'combined') && (
                <span className="inline-flex items-center gap-1 text-slate-200">
                  <span className="inline-block h-2 w-3.5 border border-white bg-purple-500" />
                  Live Train
                </span>
              )}
              {(mapMode === 'flyover' || mapMode === 'combined') && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <span className="inline-block h-1 w-3.5 bg-amber-400" />
                  Flyover / Cable-Stayed
                </span>
              )}
            </div>
          </div>

          {/* Right Panel: Atlas / Object Registry & GIS */}
          <div className="flex flex-col gap-3 overflow-y-auto pr-0.5">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setRightTab('atlas')}
                className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  rightTab === 'atlas'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                {isGeo1m ? '88 Neighbourhoods' : 'Travel & 35 Districts'}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('gis')}
                className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  rightTab === 'gis'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {isGeo1m ? <Database className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}
                {isGeo1m ? 'Dataset & Registry' : 'GeoJSON & GIS'}
              </button>
            </div>

            {rightTab === 'atlas' ? (
              mapMode === 'metro' ? (
                <div className="space-y-3">
                  {/* Line Filter & Nearest Operational Station */}
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        Namma Metro · 5 Corridors
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          let best = operationalMetroStations[0];
                          let bestDist = Infinity;
                          for (const st of operationalMetroStations) {
                            const p = getStationWorldXZ(st, hud.worldMode);
                            const d = Math.hypot(p.x - hud.playerX, p.z - hud.playerZ);
                            if (d < bestDist) {
                              bestDist = d;
                              best = st;
                            }
                          }
                          if (best) {
                            const p = getStationWorldXZ(best, hud.worldMode);
                            setMetroOriginId(best.id);
                            setMetroLineFilter('all');
                            setPanX(p.x);
                            setPanZ(p.z);
                            setZoom(isGeo1m ? 4.2 : 2.2);
                            onSetWaypoint(p.x, p.z, `${best.name} Metro`);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                      >
                        <LocateFixed className="h-3 w-3" />
                        Nearest Operational Station
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ['all', 'All Lines'],
                          ['purple', 'Purple'],
                          ['green', 'Green'],
                          ['yellow', 'Yellow'],
                          ['pink', 'Pink'],
                          ['blue', 'Blue (Trials)'],
                        ] as const
                      ).map(([ln, label]) => (
                        <button
                          key={ln}
                          type="button"
                          onClick={() => setMetroLineFilter(ln)}
                          className={`rounded border px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${
                            metroLineFilter === ln
                              ? 'border-white bg-slate-800 text-white'
                              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {ln !== 'all' && (
                            <span
                              className="mr-1.5 inline-block h-2 w-2 rounded-full"
                              style={{ backgroundColor: METRO_LINE_COLORS[ln] }}
                            />
                          )}
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Status (25 Nov 2026): Purple, Green, Yellow &amp; Pink South Elevated operational · Pink North UG under construction · Blue Line trials only (no boarding).
                    </div>
                  </div>

                  {/* Origin -> Destination Metro Route Planner */}
                  <div className="rounded-lg border border-purple-500/40 bg-slate-950 p-3 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-purple-300">
                        Metro Route Planner
                      </span>
                      <TrainFront className="h-4 w-4 text-purple-400" />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400">Origin Station</label>
                        <select
                          value={metroOriginId}
                          onChange={(e) => setMetroOriginId(e.target.value)}
                          className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                        >
                          {operationalMetroStations.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.line.toUpperCase()})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400">Destination Station</label>
                        <select
                          value={metroDestId}
                          onChange={(e) => setMetroDestId(e.target.value)}
                          className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                        >
                          {operationalMetroStations
                            .filter((s) => s.id !== metroOriginId)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.line.toUpperCase()})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {plannedMetroRoute ? (
                      <div className="space-y-2 border-t border-slate-800 pt-2">
                        <div className="grid grid-cols-4 gap-2 text-[11px] tabular-nums">
                          <div>
                            <div className="text-slate-400">Distance</div>
                            <div className="font-mono font-bold text-white">
                              {plannedMetroRoute.distanceKm.toFixed(1)} km
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400">Stops</div>
                            <div className="font-mono font-bold text-white">{plannedMetroRoute.stops}</div>
                          </div>
                          <div>
                            <div className="text-slate-400">ETA</div>
                            <div className="font-mono font-bold text-sky-300">
                              ~{plannedMetroRoute.estimatedMin}m
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400">Fare</div>
                            <div className="font-mono font-bold text-emerald-400">
                              ₹{plannedMetroRoute.fare} / ₹{plannedMetroRoute.smartCardFare}
                            </div>
                          </div>
                        </div>
                        {plannedMetroRoute.interchanges.length > 0 && (
                          <div className="text-[11px] text-sky-300">
                            Interchange: <span className="font-semibold text-white">{plannedMetroRoute.interchanges.join(' · ')}</span>
                          </div>
                        )}
                        <div className="max-h-24 overflow-y-auto text-[10px] text-slate-300 leading-relaxed">
                          {plannedMetroRoute.stations.map((s) => s.name).join(' → ')}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-300">
                        Pink South Elevated (Kalena Agrahara – Tavarekere) is not yet rail-linked to Purple/Green/Yellow until the Pink UG section opens.
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const orig = operationalMetroStations.find((s) => s.id === metroOriginId);
                          if (orig) {
                            const p = getStationWorldXZ(orig, hud.worldMode);
                            setPanX(p.x);
                            setPanZ(p.z);
                            setZoom(isGeo1m ? 4.5 : 2.2);
                            onSetWaypoint(p.x, p.z, `${orig.name} Metro`);
                          }
                        }}
                        className="flex-1 rounded bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                      >
                        Pin Origin GPS
                      </button>
                      {onEnterMetroStation && (
                        <button
                          type="button"
                          onClick={() => {
                            onEnterMetroStation(metroOriginId);
                            onClose();
                          }}
                          className="flex-1 rounded bg-purple-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-purple-400"
                        >
                          Walk Into Origin Station
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Live Running 6-Coach Trains */}
                  {isGeo1m && hud.liveMetroTrains && hud.liveMetroTrains.length > 0 && (
                    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-display font-bold text-white">
                          Live 6-Coach Fleet ({hud.liveMetroTrains.length} active)
                        </span>
                        <span className="text-[10px] text-slate-400">130.3 m · 1,435 mm</span>
                      </div>
                      <div className="max-h-48 space-y-1 overflow-y-auto">
                        {hud.liveMetroTrains.map((tr) => (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => {
                              setPanX(tr.worldX);
                              setPanZ(tr.worldZ);
                              setZoom(7.5);
                            }}
                            className="flex w-full items-center justify-between rounded border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-left text-[11px] hover:border-slate-600"
                          >
                            <div className="min-w-0 pr-2">
                              <div className="flex items-center gap-1.5 font-semibold text-white">
                                <span
                                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: METRO_LINE_COLORS[tr.line] }}
                                />
                                <span className="truncate capitalize">
                                  {tr.line} {tr.isTrialRun ? '(Trial Run)' : ''} → {tr.nextStation}
                                </span>
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-sky-300 tabular-nums">
                              {tr.stoppedAtStation ? 'At Stn' : `${Math.round(tr.speedKmh)} km/h`}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : mapMode === 'flyover' && isGeo1m ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
                    <div className="font-display text-sm font-bold text-amber-300">
                      Bengaluru Flyovers, Interchanges &amp; Expressways ({activeFlyovers.length})
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Click any flyover or cable-stayed bridge to focus the map and set a GPS destination pin.
                    </p>
                  </div>
                  <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-0.5">
                    {activeFlyovers.map((fo) => {
                      const active = selectedFlyoverId === fo.id;
                      return (
                        <button
                          key={fo.id}
                          type="button"
                          onClick={() => {
                            setSelectedFlyoverId(fo.id);
                            setPanX(fo.center.worldX);
                            setPanZ(fo.center.worldZ);
                            setZoom(5.5);
                            onSetWaypoint(fo.center.worldX, fo.center.worldZ, fo.name);
                          }}
                          className={`w-full rounded-lg border p-2.5 text-left text-xs transition-colors ${
                            active
                              ? 'border-amber-400 bg-slate-800 text-white'
                              : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white">{fo.name}</span>
                            <span className="font-mono text-[10px] text-amber-300 tabular-nums">
                              {fo.deckHeightM}m deck
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            {fo.corridorName} · {fo.style.replace(/_/g, ' ')} · Sector {fo.center.sectorId}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
              <>
                {/* Search Bar */}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isGeo1m
                        ? 'Search 88 neighbourhoods, lakes, parks, SWR rail, Metro...'
                        : 'Search 35 districts, Vidhana Soudha, Metro, KIA Airport...'
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  {filteredSearch.length > 0 && (
                    <div className="mt-1.5 max-h-48 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 divide-y divide-slate-800">
                      {filteredSearch.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            selectGeoTarget({
                              x: item.x,
                              z: item.z,
                              label: item.name,
                              subtitle: item.subtitle,
                              sourceId: item.sourceId,
                              verificationStatus: item.verificationStatus,
                              sectorId: item.sectorId,
                              fastTravelId: item.districtId,
                            });
                            setSearchQuery('');
                          }}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-900"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">{item.name}</div>
                            <div className="truncate text-[10px] text-slate-400">{item.subtitle}</div>
                          </div>
                          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            {item.category}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {isGeo1m ? (
                  <>
                    {/* Zone Summary Filter */}
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setZoneFilter('ALL')}
                        className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                          zoneFilter === 'ALL'
                            ? 'border-amber-400 bg-amber-500 text-slate-950'
                            : 'border-slate-700 bg-slate-950 text-slate-300'
                        }`}
                      >
                        All (88)
                      </button>
                      {GEO_ZONE_SUMMARIES.map((zs) => (
                        <button
                          key={zs.zone}
                          type="button"
                          onClick={() => setZoneFilter(zs.zone)}
                          className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                            zoneFilter === zs.zone
                              ? 'border-sky-400 bg-sky-500 text-slate-950'
                              : 'border-slate-700 bg-slate-950 text-slate-300'
                          }`}
                        >
                          {zs.zone} ({zs.total})
                        </button>
                      ))}
                    </div>

                    {/* Selected Neighbourhood / Target Card */}
                    {(activeGeoNb || selectedTarget) && (
                      <div className="rounded-lg border border-amber-500/45 bg-slate-950 p-3 text-xs">
                        {(() => {
                          const tx = activeGeoNb ? activeGeoNb.worldX : selectedTarget!.x;
                          const tz = activeGeoNb ? activeGeoNb.worldZ : selectedTarget!.z;
                          const label = activeGeoNb ? activeGeoNb.name : selectedTarget!.label;
                          const ll = geo1mToLatLon(tx, tz);
                          const utm = geo1mToUtm43N(tx, tz);
                          const sec = getSectorCoords(tx, tz);
                          return (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-display text-sm font-bold text-white">{label}</span>
                                <span className="font-mono-hud text-[10px] text-sky-400">
                                  Sector {sec.id}
                                </span>
                              </div>
                              <div className="mt-1 font-mono-hud text-[10px] text-slate-400">
                                {ll.lat.toFixed(5)}°N, {ll.lon.toFixed(5)}°E · EPSG:32643 {utm.easting.toFixed(0)}E{' '}
                                {utm.northing.toFixed(0)}N
                              </div>
                              {(activeGeoNb || selectedTarget?.sourceId) && (
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-300">
                                  <span>
                                    Status:{' '}
                                    <strong
                                      className={
                                        (activeGeoNb?.verificationStatus || selectedTarget?.verificationStatus) ===
                                        'VERIFIED'
                                          ? 'text-emerald-400'
                                          : 'text-orange-400'
                                      }
                                    >
                                      {activeGeoNb?.verificationStatus || selectedTarget?.verificationStatus}
                                    </strong>
                                  </span>
                                  <span>·</span>
                                  <span className="font-mono-hud text-slate-400">
                                    {activeGeoNb?.sourceId || selectedTarget?.sourceId}
                                  </span>
                                </div>
                              )}
                              <div className="mt-2.5 flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => onSetWaypoint(tx, tz, label)}
                                  className="flex flex-1 items-center justify-center gap-1.5 rounded bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                                >
                                  <MapPin className="h-3.5 w-3.5 text-sky-400" />
                                  Set GPS Pin
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (activeGeoNb) {
                                      onFastTravel(activeGeoNb.id);
                                    } else {
                                      onSetWaypoint(tx, tz, label);
                                    }
                                    onClose();
                                  }}
                                  className="flex flex-1 items-center justify-center gap-1.5 rounded bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                                >
                                  <Navigation className="h-3.5 w-3.5" />
                                  {activeGeoNb ? 'Fast Travel' : 'Close Map'}
                                </button>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}

                    {/* 88 Neighbourhood Grid */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {filteredNeighbourhoods.map((nb) => {
                        const active = selectedDistrict === nb.id;
                        return (
                          <button
                            key={nb.id}
                            type="button"
                            onClick={() =>
                              selectGeoTarget({
                                x: nb.worldX,
                                z: nb.worldZ,
                                label: nb.name,
                                sourceId: nb.sourceId,
                                verificationStatus: nb.verificationStatus,
                                sectorId: nb.sectorId,
                                fastTravelId: nb.id,
                              })
                            }
                            className={`rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                              active
                                ? 'border-amber-400 bg-slate-800 text-white'
                                : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate font-medium">{nb.name}</span>
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  nb.verificationStatus === 'VERIFIED' ? 'bg-emerald-400' : 'bg-orange-400'
                                }`}
                              />
                            </div>
                            <div className="font-mono-hud text-[10px] text-slate-500">
                              {nb.zone} · S:{nb.sectorId}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <>
                    {/* Legacy Mode Transport & Routing */}
                    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                      <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Transport Mode
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                        {TRANSPORT_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setTransportMode(m.id)}
                            className={`flex flex-col items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                              transportMode === m.id
                                ? 'bg-sky-500 text-slate-950'
                                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {m.icon}
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {previewRoute && (
                      <div className="rounded-lg border border-sky-500/45 bg-slate-950 p-3.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display text-sm font-bold text-white">
                            {previewRoute.destinationName}
                          </span>
                          <span className="font-mono-hud text-xs font-bold text-sky-400">
                            {previewRoute.distanceKm.toFixed(2)} km · {previewRoute.etaMinutes} min
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-300">{previewRoute.summary}</p>
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onStartNavigation(previewRoute);
                              onClose();
                            }}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            Start GPS Navigation
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onTravelRoute(previewRoute);
                              onClose();
                            }}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                            Travel Now
                          </button>
                        </div>
                      </div>
                    )}

                    {activeDistrictObj && !previewRoute && (
                      <div className="rounded-lg border border-amber-500/40 bg-slate-950 p-3.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display font-bold text-white">{activeDistrictObj.name}</span>
                          <span className="text-xs text-amber-400">{activeDistrictObj.kannadaName}</span>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              selectGeoTarget({
                                x: activeDistrictObj.x,
                                z: activeDistrictObj.z,
                                label: activeDistrictObj.name,
                                fastTravelId: activeDistrictObj.id,
                              })
                            }
                            className="flex flex-1 items-center justify-center gap-1.5 rounded bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                          >
                            <MapPin className="h-3.5 w-3.5 text-sky-400" />
                            Plan Route
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onFastTravel(activeDistrictObj.id);
                              onClose();
                            }}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                            Fast Travel
                          </button>
                        </div>
                      </div>
                    )}

                    {REGION_ORDER.map((region) => {
                      const items = DISTRICTS.filter((d) => d.region === region);
                      return (
                        <div key={region}>
                          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            {region} Bengaluru ({items.length})
                          </h3>
                          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                            {items.map((d) => {
                              const active = selectedDistrict === d.id;
                              return (
                                <button
                                  key={d.id}
                                  type="button"
                                  onClick={() =>
                                    selectGeoTarget({
                                      x: d.x,
                                      z: d.z,
                                      label: d.name,
                                      fastTravelId: d.id,
                                    })
                                  }
                                  className={`rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    active
                                      ? 'border-amber-400 bg-slate-800 text-white'
                                      : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                                  }`}
                                >
                                  <div className="truncate font-medium">{d.name}</div>
                                  <div className="text-[10px] text-slate-500">
                                    {d.lat.toFixed(2)}°N {d.lon.toFixed(2)}°E
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Storyline &amp; Race Missions
                      </h3>
                      <div className="mt-2 flex flex-col gap-2">
                        {MISSIONS.map((m) => {
                          const done = hud.completedMissions.includes(m.id);
                          return (
                            <div
                              key={m.id}
                              className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-950/70 px-3 py-2"
                            >
                              <div className="min-w-0 pr-2">
                                <div className="truncate text-xs font-semibold text-slate-100">{m.title}</div>
                                <div className="text-[11px] text-slate-400">
                                  Reward ₹{m.rewardCash.toLocaleString('en-IN')} · {done ? 'Completed' : 'Ready'}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  onStartMission(m.id);
                                  onClose();
                                }}
                                className="shrink-0 flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs font-medium text-amber-400 hover:bg-amber-500 hover:text-slate-950"
                              >
                                <Crosshair className="h-3 w-3" />
                                Launch
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </>
              )
            ) : (
              <div className="space-y-3">
                {/* Coordinate & Sector Architecture Diagnostics */}
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5 text-xs">
                  <div className="font-display text-sm font-bold text-white">
                    {isGeo1m ? 'Phase 1 Geodata & Floating Origin' : 'World Partition & HLOD Streaming'}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-y-1 text-[11px]">
                    <span className="text-slate-400">Coordinate CRS</span>
                    <span className="font-mono-hud text-sky-300">
                      {isGeo1m ? `${GEO_MANIFEST.crs} (1u = 1m)` : 'Legacy 1:12.5 Compact'}
                    </span>
                    <span className="text-slate-400">Origin Datum</span>
                    <span className="font-mono-hud text-amber-300">Vidhana Soudha (0, 0)</span>
                    <span className="text-slate-400">Active Sector / Origin</span>
                    <span className="font-mono-hud text-slate-200">
                      {hud.sectorId} · ({hud.floatingOriginX.toFixed(0)}, {hud.floatingOriginZ.toFixed(0)}) m
                    </span>
                    <span className="text-slate-400">Spatial Partition</span>
                    <span className="font-mono-hud text-emerald-400">
                      {hud.partitionStats.totalCells} cells ({isGeo1m ? '1000m' : '320u'} grid)
                    </span>
                  </div>
                </div>

                {/* Phase 1 Object Registry Inspector */}
                {isGeo1m && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        Object Registry ({GEO_REGISTRY.counts.TOTAL})
                      </span>
                      <span className="font-mono-hud text-[10px] text-slate-400">
                        Schema {GEO_MANIFEST.schemaVersion}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
                      {(['ALL', 'BUILT', 'PLANNED', 'UNVERIFIED', 'EXCLUDED'] as const).map((status) => {
                        const cnt =
                          status === 'ALL' ? GEO_REGISTRY.counts.TOTAL : GEO_REGISTRY.counts[status];
                        return (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setRegistryFilter(status)}
                            className={`rounded border px-2 py-0.5 font-semibold ${
                              registryFilter === status
                                ? 'border-amber-400 bg-amber-500 text-slate-950'
                                : 'border-slate-700 bg-slate-900 text-slate-300'
                            }`}
                          >
                            {status} ({cnt})
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      value={registrySearch}
                      onChange={(e) => setRegistrySearch(e.target.value)}
                      placeholder="Filter registry by name, source ID, sector..."
                      className="mt-2 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />

                    <div className="mt-2 max-h-56 overflow-y-auto rounded border border-slate-800">
                      <table className="w-full text-left text-[10px]">
                        <thead className="sticky top-0 bg-slate-900 text-slate-400">
                          <tr>
                            <th className="px-2 py-1.5">Object</th>
                            <th className="px-2 py-1.5">Status</th>
                            <th className="px-2 py-1.5">Source ID</th>
                            <th className="px-2 py-1.5 text-right">Sector</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredRegistry.slice(0, 140).map((entry) => (
                            <tr key={entry.id} className="hover:bg-slate-900/80">
                              <td className="px-2 py-1 font-medium text-slate-200">{entry.name}</td>
                              <td
                                className={`px-2 py-1 font-mono-hud ${
                                  entry.status === 'BUILT'
                                    ? 'text-emerald-400'
                                    : entry.status === 'PLANNED'
                                    ? 'text-sky-400'
                                    : entry.status === 'UNVERIFIED'
                                    ? 'text-orange-400'
                                    : 'text-slate-500'
                                }`}
                              >
                                {entry.status}
                              </td>
                              <td className="px-2 py-1 font-mono-hud text-slate-400">{entry.sourceId}</td>
                              <td className="px-2 py-1 text-right font-mono-hud text-slate-300">
                                {entry.sectorId}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Live OSM GeoJSON Importer */}
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-white">
                      OSM GeoJSON Importer (WGS84 → 3D)
                    </span>
                    <span className="font-mono-hud text-[10px] text-sky-400">EPSG:4326</span>
                  </div>
                  <textarea
                    value={geoJsonInput}
                    onChange={(e) => setGeoJsonInput(e.target.value)}
                    rows={4}
                    className="mt-2 w-full rounded border border-slate-700 bg-slate-900 p-2 font-mono-hud text-[10px] text-slate-200 focus:border-sky-400 focus:outline-none"
                  />
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleImportGeoJsonClick}
                      className="flex items-center gap-1.5 rounded bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Import GeoJSON
                    </button>
                    {importStatus && <span className="text-[11px] text-emerald-400">{importStatus}</span>}
                  </div>
                </div>

                {!isGeo1m && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5 text-xs">
                    <div className="font-display text-sm font-bold text-white">
                      WGS84 Verification ({geoReport.entries.length} Zones) · Mean Error{' '}
                      <span className="text-emerald-400">{geoReport.meanScaleErrorPct}%</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
