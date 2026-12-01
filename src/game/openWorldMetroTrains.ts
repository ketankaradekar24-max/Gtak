import * as THREE from 'three';
import { getGeo1mTerrainY } from './geoDatasets';
import { GIS_METRO_SEGMENTS, GisMetroSegmentRecord } from './geo1mGisData';
import {
  NAMMA_METRO_SPECS,
  SixCoachTrainHandles,
  createSixCoachMetroTrain,
} from './metroTrain';
import { LiveMetroTrainSnapshot, MetroLineId } from './types';

interface CorridorTrackDef {
  segId: string;
  line: MetroLineId;
  name: string;
  isTrialRun: boolean;
  curve: THREE.CatmullRomCurve3;
  lengthM: number;
  stationStops: Array<{ id: string; name: string; u: number; arcM: number }>;
}

interface ActiveOpenWorldTrain {
  id: string;
  line: MetroLineId;
  corridorName: string;
  isTrialRun: boolean;
  track: CorridorTrackDef;
  handles: SixCoachTrainHandles;
  dir: 1 | -1;
  arcM: number;
  speedMps: number;
  dwellTimer: number;
  lastStationStopIdx: number;
  doorOpen: number;
  targetDestName: string;
}

export interface OpenWorldMetroFleet {
  rootGroup: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    anchorWorldX: number,
    anchorWorldZ: number,
    nightFactor: number
  ) => void;
  getSnapshots: () => LiveMetroTrainSnapshot[];
  getTrainDebugPose: (
    line: MetroLineId
  ) => { x: number; y: number; z: number; yaw: number; trainId: string; corridor: string } | null;
  dispose: () => void;
}

const TRACK_OFFSET_M = 1.65; // +/-1.65 m from viaduct centerline for bidirectional UP/DOWN tracks
const CRUISE_SPEED_MPS = 19.5; // ~70 km/h urban BMRCL operating speed
const TRIAL_SPEED_MPS = 15.5; // ~56 km/h Blue Line trial run speed
const DWELL_SECONDS = 4.2;

function sampleClosestU(curve: THREE.CatmullRomCurve3, wx: number, wz: number): number {
  const samples = 140;
  let bestU = 0;
  let bestDistSq = Infinity;
  const p = new THREE.Vector3();
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    curve.getPointAt(u, p);
    const dSq = (p.x - wx) * (p.x - wx) + (p.z - wz) * (p.z - wz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestU = u;
    }
  }
  return bestU;
}

function buildCorridorTracks(): CorridorTrackDef[] {
  const tracks: CorridorTrackDef[] = [];
  for (const seg of GIS_METRO_SEGMENTS) {
    // Only elevated corridors that are operational (incl. Pink elevated south) or in active trials (Blue)
    if (!seg.elevated || seg.points.length < 2) continue;
    if (seg.status !== 'operational' && seg.status !== 'trials') continue;

    // Sample smoothed terrain height along alignment so trains match viaduct railhead (ground + deckHeightM + 0.82)
    const rawPts: THREE.Vector3[] = [];
    for (let i = 0; i < seg.points.length; i++) {
      const pt = seg.points[i];
      const gy = getGeo1mTerrainY(pt.worldX, pt.worldZ);
      rawPts.push(new THREE.Vector3(pt.worldX, gy + seg.deckHeightM + 0.84, pt.worldZ));
    }

    // Smooth intermediate Y elevations to eliminate terrain step bumps on viaducts
    const smoothedPts = rawPts.map((pt, idx) => {
      if (idx === 0 || idx === rawPts.length - 1) return pt.clone();
      const avgY = (rawPts[idx - 1].y + pt.y * 2 + rawPts[idx + 1].y) * 0.25;
      return new THREE.Vector3(pt.x, avgY, pt.z);
    });

    const curve = new THREE.CatmullRomCurve3(smoothedPts, false, 'centripetal', 0.35);
    const lengthM = Math.max(220, curve.getLength());

    const stationStops = seg.stations
      .filter((s) => !s.underground)
      .map((s) => {
        const u = THREE.MathUtils.clamp(sampleClosestU(curve, s.worldX, s.worldZ), 0.03, 0.97);
        return {
          id: s.id,
          name: s.name,
          u,
          arcM: u * lengthM,
        };
      })
      .sort((a, b) => a.arcM - b.arcM);

    tracks.push({
      segId: seg.id,
      line: seg.lineId,
      name: seg.name,
      isTrialRun: seg.status === 'trials',
      curve,
      lengthM,
      stationStops,
    });
  }
  return tracks;
}

export function createOpenWorldMetroFleet(): OpenWorldMetroFleet {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'OpenWorldNammaMetroFleet';

  const tracks = buildCorridorTracks();
  const trains: ActiveOpenWorldTrain[] = [];

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.26, metalness: 0.84 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.28,
    transparent: true,
    opacity: 0.65,
  });

  const trainsPerTrack = (seg: CorridorTrackDef): number => {
    if (seg.segId.includes('purple')) return 3;
    if (seg.segId.includes('green')) return 2;
    return 2; // yellow, pink elevated south, blue trials
  };

  for (const track of tracks) {
    const count = trainsPerTrack(track);
    const usableMin = Math.min(track.lengthM * 0.2, 85);
    const usableMax = Math.max(usableMin + 100, track.lengthM - 85);

    for (let i = 0; i < count; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const frac = count === 1 ? 0.5 : (i + 0.35) / count;
      const startArc = THREE.MathUtils.lerp(usableMin, usableMax, frac);

      const handles = createSixCoachMetroTrain({
        line: track.line,
        cabStyle: track.line === 'purple' || track.line === 'green' ? 'classic' : 'newgen',
        isTrialRun: track.isTrialRun,
        detailedDoors: true,
        steelMat,
        darkMetalMat,
        glassMat,
      });

      const firstDest =
        dir === 1
          ? track.stationStops[track.stationStops.length - 1]?.name || track.name
          : track.stationStops[0]?.name || track.name;

      handles.updateLedHeader(track.line, firstDest, 'moving', track.isTrialRun);
      rootGroup.add(handles.group);

      trains.push({
        id: `${track.segId}_train_${i + 1}`,
        line: track.line,
        corridorName: track.name,
        isTrialRun: track.isTrialRun,
        track,
        handles,
        dir,
        arcM: startArc,
        speedMps: (track.isTrialRun ? TRIAL_SPEED_MPS : CRUISE_SPEED_MPS) * 0.7,
        dwellTimer: 0,
        lastStationStopIdx: -1,
        doorOpen: 0,
        targetDestName: firstDest,
      });
    }
  }

  const _pos = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _prevPos = new THREE.Vector3();

  const positionTrainAlongCurve = (train: ActiveOpenWorldTrain, dt: number) => {
    const { track, handles } = train;
    const len = track.lengthM;
    const trackSideSign = train.dir === 1 ? 1 : -1;
    const lateral = trackSideSign * TRACK_OFFSET_M;

    for (let cIdx = 0; cIdx < handles.cars.length; cIdx++) {
      const car = handles.cars[cIdx];
      const carArc = THREE.MathUtils.clamp(
        train.arcM + NAMMA_METRO_SPECS.carCentersX[cIdx],
        4,
        len - 4
      );
      const u = THREE.MathUtils.clamp(carArc / len, 0.002, 0.998);
      track.curve.getPointAt(u, _pos);
      track.curve.getTangentAt(u, _tan);

      const horizLen = Math.max(1e-4, Math.hypot(_tan.x, _tan.z));
      const nx = -_tan.z / horizLen;
      const nz = _tan.x / horizLen;
      const rotY = Math.atan2(-_tan.z, _tan.x);
      const pitch = Math.atan2(_tan.y, horizLen);

      car.position.set(_pos.x + nx * lateral, _pos.y, _pos.z + nz * lateral);
      car.rotation.set(0, rotY, pitch, 'YXZ');
    }

    // Position articulated gangways smoothly between adjacent cars
    for (let gIdx = 0; gIdx < handles.gangways.length; gIdx++) {
      const gw = handles.gangways[gIdx];
      const cA = handles.cars[gIdx];
      const cB = handles.cars[gIdx + 1];
      gw.position.lerpVectors(cA.position, cB.position, 0.5);
      _prevPos.subVectors(cB.position, cA.position);
      const horiz = Math.max(1e-4, Math.hypot(_prevPos.x, _prevPos.z));
      gw.rotation.set(
        0,
        Math.atan2(-_prevPos.z, _prevPos.x),
        Math.atan2(_prevPos.y, horiz),
        'YXZ'
      );
    }

    // Wheel rotation & sliding door state
    const wheelDelta = (train.speedMps * dt * train.dir) / 0.41;
    for (let w = 0; w < handles.bogieWheels.length; w++) {
      handles.bogieWheels[w].rotation.z -= wheelDelta;
    }

    const slide = train.isTrialRun ? 0 : train.doorOpen * 0.72;
    for (let d = 0; d < handles.slidingLeftDoors.length; d++) {
      const dl = handles.slidingLeftDoors[d];
      dl.position.x = (dl.userData.baseX as number) - slide;
    }
    for (let d = 0; d < handles.slidingRightDoors.length; d++) {
      const dr = handles.slidingRightDoors[d];
      dr.position.x = (dr.userData.baseX as number) + slide;
    }
  };

  // Initialize exact starting world coordinates immediately so first frame / QA checks have live poses
  for (const t of trains) {
    positionTrainAlongCurve(t, 0);
  }

  let _nightUpdateTimer = 0;

  const update: OpenWorldMetroFleet['update'] = (
    dt,
    _elapsed,
    anchorWorldX,
    anchorWorldZ,
    nightFactor
  ) => {
    const safeDt = Math.min(0.1, Math.max(0.001, dt));
    _nightUpdateTimer += safeDt;
    const shouldSyncLights = _nightUpdateTimer >= 0.25;
    if (shouldSyncLights) _nightUpdateTimer = 0;

    for (let i = 0; i < trains.length; i++) {
      const t = trains[i];
      const maxSpeed = t.isTrialRun ? TRIAL_SPEED_MPS : CRUISE_SPEED_MPS;
      const minArc = Math.min(t.track.lengthM * 0.16, 75);
      const maxArc = Math.max(minArc + 60, t.track.lengthM - 75);

      if (t.dwellTimer > 0) {
        t.dwellTimer = Math.max(0, t.dwellTimer - safeDt);
        t.speedMps = 0;
        const targetDoor = t.dwellTimer > 0.7 && !t.isTrialRun ? 1 : 0;
        t.doorOpen += (targetDoor - t.doorOpen) * Math.min(1, safeDt * 6);
        if (t.dwellTimer === 0) {
          t.doorOpen = 0;
          t.handles.updateLedHeader(t.line, t.targetDestName, 'moving', t.isTrialRun);
        }
      } else {
        t.doorOpen = Math.max(0, t.doorOpen - safeDt * 6);

        // Check upcoming station ahead within braking envelope
        let targetSpeed = maxSpeed;
        for (let sIdx = 0; sIdx < t.track.stationStops.length; sIdx++) {
          if (sIdx === t.lastStationStopIdx) continue;
          const st = t.track.stationStops[sIdx];
          const deltaAhead = (st.arcM - t.arcM) * t.dir;
          if (deltaAhead > 0 && deltaAhead < 95) {
            targetSpeed = Math.max(2.2, (deltaAhead / 95) * maxSpeed);
            if (deltaAhead < 3.5) {
              t.arcM = st.arcM;
              t.speedMps = 0;
              t.dwellTimer = DWELL_SECONDS;
              t.lastStationStopIdx = sIdx;
              t.handles.updateLedHeader(
                t.line,
                st.name,
                t.isTrialRun ? 'moving' : 'boarding',
                t.isTrialRun
              );
              break;
            }
          }
        }

        if (t.dwellTimer <= 0) {
          const accel = targetSpeed > t.speedMps ? 5.2 : 8.4;
          if (t.speedMps < targetSpeed) {
            t.speedMps = Math.min(targetSpeed, t.speedMps + accel * safeDt);
          } else {
            t.speedMps = Math.max(targetSpeed, t.speedMps - accel * safeDt);
          }
          t.arcM += t.dir * t.speedMps * safeDt;

          // Clear last station latch after moving 45m away
          if (t.lastStationStopIdx >= 0) {
            const lastSt = t.track.stationStops[t.lastStationStopIdx];
            if (lastSt && Math.abs(t.arcM - lastSt.arcM) > 45) {
              t.lastStationStopIdx = -1;
            }
          }

          // Reverse cleanly at corridor terminals
          if (t.arcM >= maxArc) {
            t.arcM = maxArc;
            t.dir = -1;
            t.speedMps = 0;
            t.dwellTimer = DWELL_SECONDS * 0.9;
            t.lastStationStopIdx = -1;
            t.targetDestName = t.track.stationStops[0]?.name || t.corridorName;
          } else if (t.arcM <= minArc) {
            t.arcM = minArc;
            t.dir = 1;
            t.speedMps = 0;
            t.dwellTimer = DWELL_SECONDS * 0.9;
            t.lastStationStopIdx = -1;
            t.targetDestName =
              t.track.stationStops[t.track.stationStops.length - 1]?.name || t.corridorName;
          }
        }
      }

      // Culling for distant corridors (> 5200 m from player/camera anchor), while always keeping closest train per line positioned
      const midCar = t.handles.cars[2] || t.handles.cars[0];
      const approxDist = midCar
        ? Math.hypot(midCar.position.x - anchorWorldX, midCar.position.z - anchorWorldZ)
        : 0;
      const visible = approxDist < 5200;
      t.handles.group.visible = visible;
      if (visible) {
        positionTrainAlongCurve(t, safeDt);
        if (shouldSyncLights) {
          t.handles.setNightLights(nightFactor);
        }
      }
    }
  };

  const getSnapshots = (): LiveMetroTrainSnapshot[] => {
    return trains.map((t) => {
      const centerCar = t.handles.cars[2] || t.handles.cars[0];
      const u = THREE.MathUtils.clamp(t.arcM / t.track.lengthM, 0, 1);
      t.track.curve.getPointAt(u, _pos);
      t.track.curve.getTangentAt(u, _tan);
      const yaw = Math.atan2(-_tan.z * t.dir, _tan.x * t.dir);
      const stName =
        t.lastStationStopIdx >= 0 ? t.track.stationStops[t.lastStationStopIdx]?.name || null : null;
      return {
        id: t.id,
        line: t.line,
        worldX: centerCar ? centerCar.position.x : _pos.x,
        worldZ: centerCar ? centerCar.position.z : _pos.z,
        yaw,
        speedKmh: Math.round(t.speedMps * 3.6),
        isTrialRun: t.isTrialRun,
        stoppedAtStation: t.dwellTimer > 0 ? stName || t.targetDestName : null,
        nextStation: t.targetDestName,
      };
    });
  };

  const getTrainDebugPose = (line: MetroLineId) => {
    const candidates = trains.filter((t) => t.line === line);
    if (candidates.length === 0) return null;
    // Prefer a train cruising on open viaduct outside station canopies
    let match = candidates[0];
    let bestClearance = -1;
    for (const c of candidates) {
      let minStopDist = Infinity;
      for (const stop of c.track.stationStops) {
        const d = Math.abs(c.arcM - stop.arcM);
        if (d < minStopDist) minStopDist = d;
      }
      const score = minStopDist + (c.dwellTimer <= 0 ? 500 : 0);
      if (score > bestClearance) {
        bestClearance = score;
        match = c;
      }
    }
    match.handles.group.visible = true;
    positionTrainAlongCurve(match, 0);
    const centerCar = match.handles.cars[2] || match.handles.cars[0];
    const u = THREE.MathUtils.clamp(match.arcM / match.track.lengthM, 0, 1);
    match.track.curve.getTangentAt(u, _tan);
    return {
      x: centerCar.position.x,
      y: centerCar.position.y,
      z: centerCar.position.z,
      yaw: Math.atan2(_tan.x, _tan.z),
      trainId: match.id,
      corridor: match.corridorName,
    };
  };

  const dispose = () => {
    steelMat.dispose();
    darkMetalMat.dispose();
    glassMat.dispose();
    trains.forEach((t) => {
      t.handles.stripeMat.dispose();
      t.handles.cabinGlowMat.dispose();
      t.handles.headlightMats.forEach((m) => m.dispose());
      t.handles.taillightMats.forEach((m) => m.dispose());
      t.handles.doorStatusMats.forEach((m) => m.dispose());
    });
  };

  return {
    rootGroup,
    update,
    getSnapshots,
    getTrainDebugPose,
    dispose,
  };
}
