import * as THREE from 'three';
import { getBengaluruSolarTimes } from './saveSystem';
import { GraphicsQuality, WeatherMode } from './types';

export interface AtmosphericLightingTargets {
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  streetLampBulbMat: THREE.MeshStandardMaterial;
  windowEmissiveMaterials: THREE.MeshStandardMaterial[];
  puddleMat: THREE.MeshPhysicalMaterial;
  roadMaterials: THREE.MeshStandardMaterial[];
  onLightningFlash?: () => void;
}

export interface AtmosphericUpdateInput {
  timeHours: number;
  dayOfYear: number;
  weather: WeatherMode;
  anchorX: number;
  anchorZ: number;
  worldX: number;
  worldZ: number;
  elapsed: number;
  dt: number;
  inPocket: boolean;
  graphicsQuality: GraphicsQuality;
  useLegacySky?: boolean;
  snapTransitions?: boolean;
  onThunder?: () => void;
}

export interface AtmosphericSnapshot {
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  cloudCover: number;
  cloudDarkness: number;
  cloudShadowFactor: number;
  rainStrength: number;
  fogDensity: number;
  wetness: number;
  nightFactor: number;
  twilightFactor: number;
  timePeriod: 'sunrise' | 'daytime' | 'sunset' | 'night';
  isMobileOptimized: boolean;
  useLegacySky: boolean;
  shaderCompileOk: boolean;
}

interface WeatherTargetProfile {
  cloudCover: number;
  cloudDarkness: number;
  cloudSpeed: number;
  rainStrength: number;
  wetness: number;
  fogScale: number;
  sunDim: number;
  turbidity: number;
}

const WEATHER_PROFILES: Record<WeatherMode, WeatherTargetProfile> = {
  clear: {
    cloudCover: 0.24,
    cloudDarkness: 0.04,
    cloudSpeed: 0.0042,
    rainStrength: 0.0,
    wetness: 0.0,
    fogScale: 1.0,
    sunDim: 1.0,
    turbidity: 2.2,
  },
  partly_cloudy: {
    cloudCover: 0.50,
    cloudDarkness: 0.14,
    cloudSpeed: 0.0055,
    rainStrength: 0.0,
    wetness: 0.0,
    fogScale: 1.25,
    sunDim: 0.88,
    turbidity: 2.8,
  },
  cloudy: {
    cloudCover: 0.84,
    cloudDarkness: 0.48,
    cloudSpeed: 0.0072,
    rainStrength: 0.0,
    wetness: 0.06,
    fogScale: 2.2,
    sunDim: 0.45,
    turbidity: 4.4,
  },
  light_rain: {
    cloudCover: 0.89,
    cloudDarkness: 0.62,
    cloudSpeed: 0.0095,
    rainStrength: 0.46,
    wetness: 0.62,
    fogScale: 3.4,
    sunDim: 0.38,
    turbidity: 5.2,
  },
  monsoon: {
    cloudCover: 0.96,
    cloudDarkness: 0.84,
    cloudSpeed: 0.0135,
    rainStrength: 1.0,
    wetness: 1.0,
    fogScale: 5.2,
    sunDim: 0.24,
    turbidity: 6.4,
  },
  thunderstorm: {
    cloudCover: 0.98,
    cloudDarkness: 0.92,
    cloudSpeed: 0.016,
    rainStrength: 1.0,
    wetness: 1.0,
    fogScale: 6.0,
    sunDim: 0.18,
    turbidity: 7.0,
  },
  fog: {
    cloudCover: 0.58,
    cloudDarkness: 0.28,
    cloudSpeed: 0.0032,
    rainStrength: 0.0,
    wetness: 0.25,
    fogScale: 11.5,
    sunDim: 0.50,
    turbidity: 6.8,
  },
};

// Module-scope pre-allocated math scratch objects (zero per-frame GC allocations)
const _sunDir = new THREE.Vector3();
const _moonDir = new THREE.Vector3();
const _lightningDir = new THREE.Vector3(0.3, 0.45, -0.84).normalize();
const _zenithCol = new THREE.Color();
const _horizonCol = new THREE.Color();
const _midSkyCol = new THREE.Color();
const _sunLightCol = new THREE.Color();
const _sunDiscCol = new THREE.Color();
const _moonLightCol = new THREE.Color('#8cb4f5');
const _hemiSkyCol = new THREE.Color();
const _hemiGroundCol = new THREE.Color();
const _fogCol = new THREE.Color();
const _cloudLitCol = new THREE.Color();
const _cloudShadowCol = new THREE.Color();
const _overcastTint = new THREE.Color('#475569');
const _stormTint = new THREE.Color('#273244');
const _fogTint = new THREE.Color('#cbd5e1');
const _flashTint = new THREE.Color('#dbeafe');
const _pocketBg = new THREE.Color('#090d16');
const _tmpCol = new THREE.Color();
const _tmpCol2 = new THREE.Color();

// Palette anchors tuned to match GTA 5 / GTA 6 reference sky environments
const COL_DAY_ZENITH = new THREE.Color('#2265c8');
const COL_DAY_MID = new THREE.Color('#5ca6f2');
const COL_DAY_HORIZON = new THREE.Color('#d6edfe');

const COL_SUNRISE_ZENITH = new THREE.Color('#255bb5');
const COL_SUNRISE_MID = new THREE.Color('#c98ab6');
const COL_SUNRISE_HORIZON = new THREE.Color('#ffbb64');

const COL_SUNSET_ZENITH = new THREE.Color('#28276b');
const COL_SUNSET_MID = new THREE.Color('#de588d');
const COL_SUNSET_HORIZON = new THREE.Color('#ff7538');

const COL_TWILIGHT_ZENITH = new THREE.Color('#0c1436');
const COL_TWILIGHT_MID = new THREE.Color('#422b70');
const COL_TWILIGHT_HORIZON = new THREE.Color('#a6507a');

const COL_NIGHT_ZENITH = new THREE.Color('#030817');
const COL_NIGHT_MID = new THREE.Color('#081430');
const COL_NIGHT_HORIZON = new THREE.Color('#16294f');

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDiscColor;
  uniform vec3 uCloudLitColor;
  uniform vec3 uCloudShadowColor;
  uniform float uDayFactor;
  uniform float uTwilightFactor;
  uniform float uSunsetBias;
  uniform float uNightFactor;
  uniform float uCloudCover;
  uniform float uCloudDarkness;
  uniform float uCloudPhase;
  uniform float uTurbidity;
  uniform float uLightningFlash;
  uniform vec3 uLightningDir;
  uniform float uTime;
  uniform float uQualityTier;
  uniform float uEnvOnly;

  varying vec3 vWorldDir;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    float amp = 0.54;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    v += amp * valueNoise(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    amp *= 0.5;
    v += amp * valueNoise(p);
    p = rot * p * 2.07 + vec2(8.3, 2.8);
    amp *= 0.5;
    v += amp * valueNoise(p);
    return v;
  }

  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.04);
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
  }

  float cloudShape(vec2 uv, float cover, float highDetail) {
    vec2 warp = vec2(
      valueNoise(uv * 0.44 + vec2(uCloudPhase * 0.35, 1.3)),
      valueNoise(uv * 0.44 + vec2(4.2, -uCloudPhase * 0.25))
    );
    vec2 warpedUv = uv + (warp - 0.5) * 1.45;
    float base = fbm3(warpedUv) / 0.945;
    float billow = 1.0 - abs(valueNoise(warpedUv * 2.25 + vec2(5.1, 2.4)) * 2.0 - 1.0);
    float detailWeight = highDetail > 0.5 ? 0.20 : 0.14;
    float combined = base * (1.0 - detailWeight * 0.5) + billow * detailWeight;
    float threshold = mix(0.63, 0.23, clamp(cover, 0.0, 1.0));
    float softness = mix(0.14, 0.21, clamp(cover, 0.0, 1.0));
    return smoothstep(threshold - softness * 0.42, threshold + softness, combined);
  }

  vec3 computeStarsAndMilkyWay(vec3 dir) {
    if (uNightFactor < 0.02 || dir.y < 0.0) return vec3(0.0);
    float horizonFade = smoothstep(0.03, 0.32, dir.y);
    float cloudClear = 1.0 - smoothstep(0.35, 0.92, uCloudCover);

    float phi = atan(dir.z, dir.x);
    float theta = acos(clamp(dir.y, -1.0, 1.0));
    vec2 skyUv = vec2(phi * 1.59155, theta * 3.1831);

    float bandAxis = dot(dir, normalize(vec3(0.55, 0.62, -0.56)));
    float milkyBand = exp(-bandAxis * bandAxis * 14.0);
    float dustRift = valueNoise(skyUv * 7.5 + vec2(2.1, 4.4));
    vec3 milkyColor = vec3(0.11, 0.16, 0.28) * milkyBand * smoothstep(0.28, 0.85, dustRift);

    vec2 grid1 = skyUv * 95.0;
    vec2 id1 = floor(grid1);
    vec2 f1 = fract(grid1) - 0.5;
    vec2 rnd1 = hash22(id1);
    float star1 = 0.0;
    vec3 starTint1 = vec3(1.0);
    if (rnd1.x > 0.94) {
      vec2 offset = (rnd1 - 0.5) * 0.65;
      float d1 = length(f1 - offset);
      float twinkle = 0.72 + 0.28 * sin(uTime * (1.8 + rnd1.y * 3.2) + rnd1.x * 62.0);
      star1 = smoothstep(0.15, 0.015, d1) * twinkle * (0.6 + 0.85 * rnd1.y);
      starTint1 = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.91, 0.76), fract(rnd1.x * 19.3));
    }

    vec2 grid2 = skyUv * 195.0;
    vec2 id2 = floor(grid2);
    vec2 f2 = fract(grid2) - 0.5;
    vec2 rnd2 = hash22(id2 + 41.7);
    float star2 = 0.0;
    if (rnd2.x > 0.90) {
      vec2 offset2 = (rnd2 - 0.5) * 0.7;
      float d2 = length(f2 - offset2);
      float tw2 = 0.78 + 0.22 * sin(uTime * (1.2 + rnd2.y * 2.5) + rnd2.x * 47.0);
      star2 = smoothstep(0.12, 0.01, d2) * tw2 * (0.28 + 0.45 * rnd2.y);
    }

    vec3 stars = milkyColor + star1 * starTint1 * 1.2 + vec3(0.82, 0.88, 1.0) * star2 * 0.65;
    return stars * horizonFade * uNightFactor * (0.35 + 0.65 * cloudClear);
  }

  void main() {
    vec3 d = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);
    vec3 moonDir = normalize(uMoonDir);

    float yUp = max(d.y, 0.0);
    float sunCos = dot(d, sunDir);
    float moonCos = dot(d, moonDir);

    // Optical air-mass approximation (Kasten & Young 1989)
    float zenithCos = clamp(d.y, 0.012, 1.0);
    float zenithDeg = degrees(acos(zenithCos));
    float airMass = 1.0 / (zenithCos + 0.15 * pow(max(93.885 - zenithDeg, 0.1), -1.253));
    float horizonScatter = clamp(1.0 - exp(-airMass * 0.095 * uTurbidity), 0.0, 1.0);

    // Multi-band Rayleigh atmospheric gradient
    float midBand = smoothstep(0.0, 0.24, yUp);
    float highBand = smoothstep(0.14, 0.88, yUp);
    vec3 skyCol = mix(uHorizonColor, uMidSkyColor, pow(max(midBand, 1e-5), 0.78));
    skyCol = mix(skyCol, uZenithColor, pow(max(highBand, 1e-5), 0.95));

    // Horizon warm twilight bloom toward sun azimuth
    float forwardSun = max(sunCos, 0.0);
    float sunHorizonSpread = pow(max(forwardSun, 1e-5), 2.5) * (1.0 - smoothstep(0.0, 0.48, yUp));
    vec3 twilightGlowCol = mix(vec3(1.0, 0.68, 0.28), vec3(1.0, 0.42, 0.48), uSunsetBias);
    skyCol += twilightGlowCol * sunHorizonSpread * (0.28 + 1.05 * uTwilightFactor) * (1.0 - uCloudDarkness * 0.78);

    // Rayleigh + Mie forward sun aureole
    float rayleighPhase = 0.05968 * (1.0 + sunCos * sunCos);
    float mieAureole = hgPhase(sunCos, 0.76);
    float sunVis = smoothstep(-0.08, 0.06, sunDir.y) * (1.0 - uCloudDarkness * 0.82);
    skyCol += uSunDiscColor * (rayleighPhase * 0.16 + mieAureole * 0.32) * sunVis * (0.65 + 0.35 * horizonScatter);

    // Sun disc + corona
    float sunDisc = smoothstep(0.99935, 0.99982, sunCos) * smoothstep(-0.02, 0.03, sunDir.y);
    float sunCorona = pow(max(sunCos, 1e-5), 140.0) * smoothstep(-0.05, 0.05, sunDir.y);
    vec3 sunEmission = uSunDiscColor * (sunDisc * 5.6 + sunCorona * 1.05) * (1.0 - uCloudDarkness * 0.88);

    // Stars, Milky Way & Moon
    vec3 celestialNight = computeStarsAndMilkyWay(d);
    vec3 moonDiscEmission = vec3(0.0);
    float moonMask = 0.0;
    float moonVis = uNightFactor * smoothstep(-0.06, 0.08, moonDir.y);
    if (moonVis > 0.01) {
      float moonHalo = pow(max(moonCos, 1e-5), 24.0) * 0.28 + pow(max(moonCos, 1e-5), 160.0) * 0.72;
      celestialNight += vec3(0.62, 0.78, 1.0) * moonHalo * moonVis * (1.0 - uCloudDarkness * 0.72);

      moonMask = smoothstep(0.99905, 0.99940, moonCos) * moonVis;
      if (moonMask > 0.001) {
        vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir));
        vec3 mUp = cross(moonDir, mRight);
        vec2 mUv = vec2(dot(d, mRight), dot(d, mUp)) / 0.0435;
        float r2 = clamp(dot(mUv, mUv), 0.0, 1.0);
        float limb = sqrt(max(1.0 - r2, 0.0));
        float mare1 = valueNoise(mUv * 3.4 + vec2(1.7, 2.3));
        float mare2 = valueNoise(mUv * 8.2 - vec2(4.1, 1.2));
        float craters = mix(0.68, 1.05, smoothstep(0.32, 0.72, mare1 * 0.7 + mare2 * 0.3));
        vec3 surfNorm = normalize(moonDir * limb + mRight * mUv.x + mUp * mUv.y);
        float phaseLight = smoothstep(-0.22, 0.42, dot(surfNorm, normalize(sunDir + vec3(0.15, 0.35, 0.25))));
        vec3 moonCol = vec3(0.94, 0.97, 1.0) * craters * (0.34 + 0.66 * phaseLight) * (0.76 + 0.24 * limb);
        moonDiscEmission = moonCol * 2.45;
      }
    }

    vec3 skyWithStars = skyCol + celestialNight;
    vec3 finalSky = mix(skyWithStars, moonDiscEmission, moonMask * (1.0 - uCloudDarkness * 0.75)) + sunEmission;

    // Multi-layer Curved Spherical Cloud Rendering
    if (d.y > -0.015) {
      float cloudHorizonFade = smoothstep(0.004, 0.11, max(d.y, 0.0));
      float highDetail = step(1.5, uQualityTier);

      // Layer 1: High-altitude wispy cirrus streaks
      if (uCloudDarkness < 0.75) {
        float tCirrus = 0.56 / (max(d.y, 0.0) + 0.14);
        vec2 cirrusUv = d.xz * tCirrus * 1.45 + vec2(uCloudPhase * 0.45, uCloudPhase * 0.18);
        vec2 stretchedUv = vec2(cirrusUv.x * 0.55 + cirrusUv.y * 0.35, cirrusUv.y * 2.1);
        float c1 = valueNoise(stretchedUv * 1.25);
        float c2 = valueNoise(stretchedUv * 2.8 + vec2(3.4, 1.9));
        float cirrusDens = smoothstep(0.54, 0.84, c1 * 0.65 + c2 * 0.35) * (0.32 + 0.44 * clamp(uCloudCover, 0.0, 0.75));
        vec3 cirrusCol = mix(uCloudLitColor, vec3(1.0, 0.70, 0.78), uTwilightFactor * 0.72);
        cirrusCol = mix(cirrusCol, vec3(0.40, 0.52, 0.70), uNightFactor * 0.85);
        finalSky = mix(finalSky, cirrusCol, cirrusDens * cloudHorizonFade * 0.48 * (1.0 - uCloudDarkness * 0.65));
      }

      // Layer 2: Primary Cumulus / Stratocumulus layer with directional self-shadowing
      float tCumulus = 0.24 / (max(d.y, 0.0) + 0.125);
      vec2 cloudUv = d.xz * tCumulus * 1.18 + vec2(uCloudPhase, uCloudPhase * 0.38);
      float density = cloudShape(cloudUv, uCloudCover, highDetail);

      if (density > 0.004) {
        vec3 primaryLightDir = mix(sunDir, moonDir, uNightFactor);
        vec2 lightStep = primaryLightDir.xz * 0.22;

        float sNear = fbm3(cloudUv + lightStep * 0.7) / 0.945;
        float sFar = uQualityTier >= 1.5 ? fbm3(cloudUv + lightStep * 1.65) / 0.945 : sNear;
        float shadowOptical = smoothstep(0.32, 0.76, sNear * 0.6 + sFar * 0.4) * (0.4 + 0.6 * uCloudCover);

        float lightTransmission = exp(-shadowOptical * mix(1.35, 2.25, uCloudDarkness));
        float topGradient = smoothstep(0.05, 0.85, density);
        float directLit = clamp(lightTransmission * (0.50 + 0.62 * (1.0 - topGradient * 0.40)), 0.0, 1.0);

        float lightCos = dot(d, primaryLightDir);
        float silverLining = hgPhase(lightCos, 0.66) * (1.0 - density * 0.52) * (1.0 - uCloudDarkness * 0.65);
        vec3 liningCol = mix(uSunDiscColor, vec3(0.82, 0.90, 1.0), uNightFactor) * silverLining * (0.48 + 0.65 * uTwilightFactor + 0.45 * uNightFactor);

        vec3 cloudCol = mix(uCloudShadowColor, uCloudLitColor, directLit) + liningCol;

        float underRim = (1.0 - topGradient) * uTwilightFactor * (0.35 + 0.65 * max(sunCos, 0.0));
        cloudCol += mix(vec3(1.0, 0.58, 0.22), vec3(1.0, 0.38, 0.48), uSunsetBias) * underRim * 0.58 * (1.0 - uCloudDarkness);

        if (uLightningFlash > 0.005) {
          float flashGlow = pow(max(dot(d, normalize(uLightningDir)), 1e-5), 3.0) * 0.85 + 0.25;
          cloudCol += vec3(0.68, 0.82, 1.0) * uLightningFlash * flashGlow * (1.25 - density * 0.45);
        }

        float cloudAlpha = clamp(density * (0.88 + 0.12 * uCloudDarkness), 0.0, 0.98) * cloudHorizonFade;
        cloudCol = mix(uHorizonColor, cloudCol, smoothstep(0.015, 0.18, max(d.y, 0.0)));
        finalSky = mix(finalSky, cloudCol, cloudAlpha);
      }
    }

    if (uLightningFlash > 0.005) {
      finalSky += vec3(0.45, 0.58, 0.85) * uLightningFlash * 0.38;
    }

    if (d.y < 0.0) {
      float below = clamp(-d.y * 5.0, 0.0, 1.0);
      vec3 groundHaze = mix(uHorizonColor, uHorizonColor * 0.52, below);
      finalSky = mix(finalSky, groundHaze, smoothstep(0.0, -0.04, d.y));
    }

    gl_FragColor = vec4(finalSky, 1.0);
  }
`;

const ENV_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDiscColor;
  uniform float uNightFactor;
  uniform float uCloudDarkness;
  varying vec3 vWorldDir;
  void main() {
    vec3 d = normalize(vWorldDir);
    float yUp = max(d.y, 0.0);
    float midBand = smoothstep(0.0, 0.28, yUp);
    float highBand = smoothstep(0.14, 0.85, yUp);
    vec3 col = mix(uHorizonColor, uMidSkyColor, pow(max(midBand, 1e-5), 0.72));
    col = mix(col, uZenithColor, pow(max(highBand, 1e-5), 0.82));
    float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunDiscColor * pow(max(sunAmt, 1e-5), 24.0) * (1.0 - uNightFactor * 0.85) * (1.0 - uCloudDarkness * 0.75) * 0.9;
    if (d.y < 0.0) {
      col = mix(uHorizonColor * 0.7, vec3(0.16, 0.19, 0.16) * (1.0 - uNightFactor * 0.75), clamp(-d.y * 2.5, 0.0, 1.0));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const LEGACY_SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LEGACY_SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uNightFactor;
  varying vec3 vWorldDir;
  void main() {
    vec3 d = normalize(vWorldDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(max(h, 1e-5), 0.58));
    float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunColor * (pow(max(sunDot, 1e-5), 16.0) * 0.22 + pow(max(sunDot, 1e-5), 220.0) * 1.1) * (1.0 - uNightFactor * 0.85);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function detectMobilePerformanceProfile(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function jsHash12(ix: number, iy: number): number {
  let px = (ix * 0.1031) % 1;
  let py = (iy * 0.1031) % 1;
  let pz = (ix * 0.1031) % 1;
  if (px < 0) px += 1;
  if (py < 0) py += 1;
  if (pz < 0) pz += 1;
  const dot = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += dot;
  py += dot;
  pz += dot;
  return ((px + py) * pz) % 1;
}

function jsValueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = jsHash12(ix, iy);
  const b = jsHash12(ix + 1, iy);
  const c = jsHash12(ix, iy + 1);
  const d = jsHash12(ix + 1, iy + 1);
  return (a + (b - a) * ux) + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export class AtmosphericSkySystem {
  public readonly skyDome: THREE.Mesh;
  public readonly legacySkyDome: THREE.Mesh;
  public readonly rainLines: THREE.LineSegments;
  public readonly rainPositions: Float32Array;
  public readonly rainCount: number;

  private readonly scene: THREE.Scene;
  private readonly isMobile: boolean;
  private readonly isSoftwareGl: boolean;
  private readonly baseFogScale: number;
  private readonly sunIntensityScale: number;
  private readonly hemiIntensityScale: number;
  private readonly skyUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uMoonDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uMidSkyColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDiscColor: { value: THREE.Color };
    uCloudLitColor: { value: THREE.Color };
    uCloudShadowColor: { value: THREE.Color };
    uDayFactor: { value: number };
    uTwilightFactor: { value: number };
    uSunsetBias: { value: number };
    uNightFactor: { value: number };
    uCloudCover: { value: number };
    uCloudDarkness: { value: number };
    uCloudPhase: { value: number };
    uTurbidity: { value: number };
    uLightningFlash: { value: number };
    uLightningDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uQualityTier: { value: number };
    uEnvOnly: { value: number };
  };
  private readonly legacyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uNightFactor: { value: number };
  };
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly legacyMat: THREE.ShaderMaterial;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainSeeds: Float32Array;

  // Dynamic sky PMREM environment scene (reused with zero per-frame allocations)
  private envScene: THREE.Scene | null = null;
  private envMesh: THREE.Mesh | null = null;
  private envMat: THREE.ShaderMaterial | null = null;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private currentEnvRenderTarget: THREE.WebGLRenderTarget | null = null;
  private lastEnvUpdateElapsed = -10;
  private lastEnvSunY = Number.NaN;
  private lastEnvCloudCover = Number.NaN;
  private lastEnvNight = Number.NaN;

  // Smoothly damped state
  private curCloudCover = 0.24;
  private curCloudDarkness = 0.04;
  private curCloudSpeed = 0.0042;
  private curRainStrength = 0.0;
  private curWetness = 0.0;
  private curFogScale = 1.0;
  private curSunDim = 1.0;
  private curTurbidity = 2.2;
  private cloudPhase = 0.0;

  // Thunderstorm state
  private nextLightningAt = 4.5;
  private lightningFlash = 0.0;

  // Last computed snapshot for HUD/debug telemetry
  private lastSnapshot: AtmosphericSnapshot = {
    sunElevationDeg: 45,
    sunAzimuthDeg: 110,
    cloudCover: 0.24,
    cloudDarkness: 0.04,
    cloudShadowFactor: 1.0,
    rainStrength: 0,
    fogDensity: 0.0002,
    wetness: 0,
    nightFactor: 0,
    twilightFactor: 0,
    timePeriod: 'daytime',
    isMobileOptimized: false,
    useLegacySky: false,
    shaderCompileOk: true,
  };

  constructor(
    scene: THREE.Scene,
    options: {
      domeRadius: number;
      baseFogDensity: number;
      isSoftwareGl?: boolean;
      sunIntensityScale?: number;
      hemiIntensityScale?: number;
    }
  ) {
    this.scene = scene;
    this.isMobile = detectMobilePerformanceProfile();
    this.isSoftwareGl = Boolean(options.isSoftwareGl);
    this.baseFogScale = options.baseFogDensity;
    this.sunIntensityScale = options.sunIntensityScale ?? 1.0;
    this.hemiIntensityScale = options.hemiIntensityScale ?? 1.0;

    const initialTier = this.isMobile ? 0 : 2;
    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.35).normalize() },
      uMoonDir: { value: new THREE.Vector3(-0.45, 0.52, -0.35).normalize() },
      uZenithColor: { value: COL_DAY_ZENITH.clone() },
      uMidSkyColor: { value: COL_DAY_MID.clone() },
      uHorizonColor: { value: COL_DAY_HORIZON.clone() },
      uSunDiscColor: { value: new THREE.Color('#fff6dd') },
      uCloudLitColor: { value: new THREE.Color('#ffffff') },
      uCloudShadowColor: { value: new THREE.Color('#94a3b8') },
      uDayFactor: { value: 1.0 },
      uTwilightFactor: { value: 0.0 },
      uSunsetBias: { value: 0.0 },
      uNightFactor: { value: 0.0 },
      uCloudCover: { value: 0.24 },
      uCloudDarkness: { value: 0.04 },
      uCloudPhase: { value: 0.0 },
      uTurbidity: { value: 2.2 },
      uLightningFlash: { value: 0.0 },
      uLightningDir: { value: new THREE.Vector3(0.3, 0.45, -0.84).normalize() },
      uTime: { value: 0.0 },
      uQualityTier: { value: initialTier },
      uEnvOnly: { value: 0.0 },
    };

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
    });

    const segW = this.isMobile ? 24 : 36;
    const segH = this.isMobile ? 16 : 24;
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(options.domeRadius, segW, segH),
      this.skyMat
    );
    this.skyDome.name = 'namma_atmospheric_sky_dome';
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    scene.add(this.skyDome);

    // Fallback legacy gradient sky dome (hidden unless useLegacySky = true)
    this.legacyUniforms = {
      uZenith: { value: new THREE.Color('#2563eb') },
      uHorizon: { value: new THREE.Color('#c7e1f7') },
      uSunColor: { value: new THREE.Color('#fff1d6') },
      uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.35).normalize() },
      uNightFactor: { value: 0.0 },
    };
    this.legacyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.legacyUniforms,
      vertexShader: LEGACY_SKY_VERTEX_SHADER,
      fragmentShader: LEGACY_SKY_FRAGMENT_SHADER,
    });
    this.legacySkyDome = new THREE.Mesh(
      new THREE.SphereGeometry(options.domeRadius, 24, 16),
      this.legacyMat
    );
    this.legacySkyDome.name = 'namma_legacy_sky_dome';
    this.legacySkyDome.frustumCulled = false;
    this.legacySkyDome.visible = false;
    scene.add(this.legacySkyDome);

    // Angled Volumetric-Look Rain Streaks (1 draw call LineSegments)
    this.rainCount = this.isMobile ? 420 : 1200;
    this.rainPositions = new Float32Array(this.rainCount * 6);
    this.rainSeeds = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 130;
      const ry = Math.random() * 44;
      const rz = (Math.random() - 0.5) * 130;
      this.rainSeeds[i * 3] = rx;
      this.rainSeeds[i * 3 + 1] = ry;
      this.rainSeeds[i * 3 + 2] = rz;
      this.rainPositions[i * 6] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx;
      this.rainPositions[i * 6 + 4] = ry - 1.35;
      this.rainPositions[i * 6 + 5] = rz;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);
  }

  public getSnapshot(): AtmosphericSnapshot {
    return { ...this.lastSnapshot };
  }

  public update(input: AtmosphericUpdateInput, targets: AtmosphericLightingTargets): void {
    const {
      timeHours,
      dayOfYear,
      weather,
      anchorX,
      anchorZ,
      worldX,
      worldZ,
      elapsed,
      dt,
      inPocket,
      graphicsQuality,
      useLegacySky = false,
      snapTransitions = false,
      onThunder,
    } = input;

    // 1. Quality Tier (mobile & software-GL aware)
    const qualityTier = this.isSoftwareGl
      ? 0
      : this.isMobile
      ? graphicsQuality === 'ultra'
        ? 1
        : 0
      : graphicsQuality === 'low'
      ? 0
      : graphicsQuality === 'medium'
      ? 1
      : 2;
    this.skyUniforms.uQualityTier.value = qualityTier;
    this.skyUniforms.uTime.value = elapsed;

    // 2. Real Bengaluru Solar & Lunar Ephemeris
    const solar = getBengaluruSolarTimes(timeHours, dayOfYear);
    const elevDeg = solar.elevationDeg;
    const elevRad = (elevDeg * Math.PI) / 180;
    const isAfternoon = timeHours >= 12.327;
    // Azimuth sweeps smoothly East (+X) -> South/Overhead -> West (-X)
    const dayPhase = ((timeHours - 6.25) / 12.2) * Math.PI;
    const sunHorizCos = Math.cos(elevRad);
    const sunX = Math.cos(dayPhase) * sunHorizCos;
    const sunY = Math.sin(elevRad);
    const sunZ = (0.34 + 0.16 * Math.sin(dayPhase)) * sunHorizCos;
    _sunDir.set(sunX, sunY, sunZ).normalize();

    // Moon orbits at scenic low-mid skyline altitude (~14°–23° above horizon)
    const moonPhaseAngle = dayPhase + Math.PI + 0.25;
    const moonElev = THREE.MathUtils.clamp(0.27 + 0.11 * Math.sin(moonPhaseAngle * 0.5), 0.22, 0.39);
    _moonDir
      .set(Math.cos(moonPhaseAngle) * 0.88, moonElev, -0.58 + 0.22 * Math.cos(moonPhaseAngle))
      .normalize();

    // 3. Smooth Continuous Time-of-Day Regime Weights (no sudden thresholds!)
    // Sunrise / Sunset twilight peaks around elev -1..10 deg; Night < -6.5 deg; Day > 20 deg
    const nightWeight = smoothstep(3.0, -7.5, elevDeg);
    const dayWeight = smoothstep(4.5, 24.0, elevDeg);
    const twilightWeight = THREE.MathUtils.clamp(
      smoothstep(-8.0, 1.5, elevDeg) * (1.0 - smoothstep(4.5, 24.5, elevDeg)),
      0,
      1
    );
    const sunsetBias = smoothstep(11.0, 14.2, timeHours) * (1.0 - smoothstep(20.0, 23.0, timeHours));

    const timePeriod: AtmosphericSnapshot['timePeriod'] =
      nightWeight > 0.65
        ? 'night'
        : twilightWeight > 0.28
        ? isAfternoon
          ? 'sunset'
          : 'sunrise'
        : 'daytime';

    // 4. Smoothly Damped Weather Transitions
    const wp = WEATHER_PROFILES[weather] ?? WEATHER_PROFILES.clear;
    const dampLambda = snapTransitions ? 999 : 1.45;
    if (snapTransitions) {
      this.curCloudCover = wp.cloudCover;
      this.curCloudDarkness = wp.cloudDarkness;
      this.curCloudSpeed = wp.cloudSpeed;
      this.curRainStrength = wp.rainStrength;
      this.curWetness = wp.wetness;
      this.curFogScale = wp.fogScale;
      this.curSunDim = wp.sunDim;
      this.curTurbidity = wp.turbidity;
    } else {
      this.curCloudCover = THREE.MathUtils.damp(this.curCloudCover, wp.cloudCover, dampLambda, dt);
      this.curCloudDarkness = THREE.MathUtils.damp(this.curCloudDarkness, wp.cloudDarkness, dampLambda, dt);
      this.curCloudSpeed = THREE.MathUtils.damp(this.curCloudSpeed, wp.cloudSpeed, dampLambda, dt);
      this.curRainStrength = THREE.MathUtils.damp(this.curRainStrength, wp.rainStrength, dampLambda * 1.2, dt);
      this.curWetness = THREE.MathUtils.damp(this.curWetness, wp.wetness, dampLambda * 0.65, dt);
      this.curFogScale = THREE.MathUtils.damp(this.curFogScale, wp.fogScale, dampLambda, dt);
      this.curSunDim = THREE.MathUtils.damp(this.curSunDim, wp.sunDim, dampLambda, dt);
      this.curTurbidity = THREE.MathUtils.damp(this.curTurbidity, wp.turbidity, dampLambda, dt);
    }
    this.cloudPhase += dt * this.curCloudSpeed;

    // 5. Lightning Flash Logic (Thunderstorm)
    if (weather === 'thunderstorm' && !inPocket) {
      if (elapsed > this.nextLightningAt) {
        this.lightningFlash = 1.0;
        this.nextLightningAt = elapsed + 5.5 + Math.random() * 8.5;
        const lAngle = Math.random() * Math.PI * 2;
        _lightningDir.set(Math.cos(lAngle), 0.35 + Math.random() * 0.35, Math.sin(lAngle)).normalize();
        onThunder?.();
        targets.onLightningFlash?.();
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.2);
      }
    } else {
      this.lightningFlash = THREE.MathUtils.damp(this.lightningFlash, 0, 8.0, dt);
    }

    // 6. Compute Continuous Sky Scattering Colors (Sunrise -> Day -> Sunset -> Twilight -> Night)
    _tmpCol.copy(COL_SUNRISE_ZENITH).lerp(COL_SUNSET_ZENITH, sunsetBias);
    _zenithCol
      .copy(COL_DAY_ZENITH)
      .lerp(_tmpCol, twilightWeight)
      .lerp(COL_TWILIGHT_ZENITH, smoothstep(-1.5, -6.5, elevDeg) * (1 - nightWeight * 0.5))
      .lerp(COL_NIGHT_ZENITH, nightWeight);

    _tmpCol.copy(COL_SUNRISE_MID).lerp(COL_SUNSET_MID, sunsetBias);
    _midSkyCol
      .copy(COL_DAY_MID)
      .lerp(_tmpCol, twilightWeight)
      .lerp(COL_TWILIGHT_MID, smoothstep(-1.0, -5.5, elevDeg) * (1 - nightWeight * 0.45))
      .lerp(COL_NIGHT_MID, nightWeight);

    _tmpCol.copy(COL_SUNRISE_HORIZON).lerp(COL_SUNSET_HORIZON, sunsetBias);
    _horizonCol
      .copy(COL_DAY_HORIZON)
      .lerp(_tmpCol, twilightWeight)
      .lerp(COL_TWILIGHT_HORIZON, smoothstep(-2.0, -7.0, elevDeg) * (1 - nightWeight * 0.65))
      .lerp(COL_NIGHT_HORIZON, nightWeight);

    // Apply overcast / storm / fog tint smoothly to sky & horizon
    const overcastBlend = smoothstep(0.15, 0.92, this.curCloudDarkness);
    _tmpCol.copy(_overcastTint).lerp(_stormTint, smoothstep(0.55, 0.95, this.curCloudDarkness));
    if (nightWeight > 0.5) {
      _tmpCol.multiplyScalar(0.32);
    }
    _zenithCol.lerp(_tmpCol, overcastBlend * 0.78);
    _midSkyCol.lerp(_tmpCol, overcastBlend * 0.72);
    _horizonCol.lerp(_tmpCol, overcastBlend * 0.64);

    // Natural fog tinting
    const fogWeatherBlend = smoothstep(3.5, 10.5, this.curFogScale) * (weather === 'fog' ? 1.0 : 0.35);
    _tmpCol2.copy(_fogTint).multiplyScalar(1.0 - nightWeight * 0.78);
    _zenithCol.lerp(_tmpCol2, fogWeatherBlend * 0.68);
    _midSkyCol.lerp(_tmpCol2, fogWeatherBlend * 0.75);
    _horizonCol.lerp(_tmpCol2, fogWeatherBlend * 0.84);

    // Sun Disc & Cloud Lit/Shadow Colors
    _sunDiscCol
      .set('#fff7e2')
      .lerp(_tmpCol.set('#ffaa55').lerp(_tmpCol2.set('#ff6e3a'), sunsetBias), twilightWeight * 0.92);

    _cloudLitCol
      .set('#ffffff')
      .lerp(_tmpCol.set('#ffc58c').lerp(_tmpCol2.set('#ff8f70'), sunsetBias), twilightWeight * 0.90)
      .lerp(_tmpCol.set('#6f86ab'), nightWeight * 0.92);
    _cloudLitCol.lerp(_tmpCol.set('#758396'), overcastBlend * 0.65);

    _cloudShadowCol
      .set('#96a8bf')
      .lerp(_tmpCol.set('#604f7c').lerp(_tmpCol2.set('#4c2f63'), sunsetBias), twilightWeight * 0.85)
      .lerp(_tmpCol.set('#162139'), nightWeight * 0.92);
    _cloudShadowCol.lerp(_tmpCol.set('#2c384a'), overcastBlend * 0.7);

    // 7. Natural Cloud Shadows (CPU-matched to sky shader cumulus FBM at anchor)
    const cloudSampleX = worldX * 0.00055 + this.cloudPhase;
    const cloudSampleZ = worldZ * 0.00055 + this.cloudPhase * 0.38;
    const n1 = jsValueNoise(cloudSampleX * 1.18, cloudSampleZ * 1.18);
    const n2 = jsValueNoise(cloudSampleX * 2.4 + 1.7, cloudSampleZ * 2.4 + 9.2);
    const cloudPatch = n1 * 0.65 + n2 * 0.35;
    const cloudDensityAtSun = smoothstep(
      0.63 - this.curCloudCover * 0.40,
      0.84 - this.curCloudCover * 0.26,
      cloudPatch
    );
    const cloudShadowFactor = 1.0 - cloudDensityAtSun * (0.28 * (1.0 - overcastBlend * 0.6));

    // 8. Synchronized Directional Sun / Moon Light & Hemisphere Ambient
    const activeShadowVec = nightWeight > 0.65 ? _moonDir : _sunDir;
    const dirDist = 185;
    const lightY = Math.max(30, activeShadowVec.y * dirDist);
    targets.sunLight.position.set(
      anchorX + activeShadowVec.x * dirDist,
      lightY,
      anchorZ + activeShadowVec.z * dirDist
    );
    targets.sunLight.target.position.set(anchorX, 0, anchorZ);
    targets.sunLight.target.updateMatrixWorld();

    _sunLightCol
      .set('#fff5e2')
      .lerp(_tmpCol.set('#ffae63').lerp(_tmpCol2.set('#ff7b47'), sunsetBias), twilightWeight * 0.88);
    _sunLightCol.lerp(_moonLightCol, nightWeight);
    targets.sunLight.color.copy(_sunLightCol);

    const solarIntensityBase = (2.45 * dayWeight + 1.65 * twilightWeight + 0.58 * nightWeight) * this.sunIntensityScale;
    const lightningBoost = this.lightningFlash * 2.85;
    targets.sunLight.intensity =
      Math.max(0.18, solarIntensityBase * this.curSunDim * cloudShadowFactor) + lightningBoost;

    _hemiSkyCol
      .set('#b9dcff')
      .lerp(_tmpCol.set('#f6b28b').lerp(_tmpCol2.set('#d484a6'), sunsetBias), twilightWeight * 0.72)
      .lerp(_tmpCol.set('#22355c'), nightWeight * 0.92);
    _hemiSkyCol.lerp(_tmpCol.set('#64748b'), overcastBlend * 0.55);

    _hemiGroundCol
      .set('#475242')
      .lerp(_tmpCol.set('#4a3731'), twilightWeight * 0.75)
      .lerp(_tmpCol.set('#0e1524'), nightWeight * 0.92);

    targets.hemiLight.color.copy(_hemiSkyCol);
    targets.hemiLight.groundColor.copy(_hemiGroundCol);
    targets.hemiLight.intensity =
      (1.18 * dayWeight + 0.92 * twilightWeight + 0.64 * nightWeight) *
        this.hemiIntensityScale *
        (1.0 - overcastBlend * 0.14) +
      this.lightningFlash * 0.55;

    // 9. City Streetlights, Building Windows, Wet Roads & Rain Puddles
    const cityLightsRamp = smoothstep(17.2, 18.8, timeHours) + (1.0 - smoothstep(5.5, 6.8, timeHours));
    const darkWeatherBoost = Math.max(0, this.curCloudDarkness - 0.55) * 0.75;
    const nightLampPower = THREE.MathUtils.clamp(Math.max(cityLightsRamp, darkWeatherBoost), 0, 1);

    targets.streetLampBulbMat.emissiveIntensity = nightLampPower * 2.15;
    const winEmissive = 0.03 + nightLampPower * 0.72;
    for (let i = 0; i < targets.windowEmissiveMaterials.length; i++) {
      targets.windowEmissiveMaterials[i].emissiveIntensity = winEmissive;
    }

    // Wet road sheen & puddles (creates GTA 6 sunset/night reflections on wet asphalt)
    const roadRough = THREE.MathUtils.lerp(0.84, 0.16, this.curWetness);
    const roadMetal = THREE.MathUtils.lerp(0.04, 0.28, this.curWetness);
    for (let i = 0; i < targets.roadMaterials.length; i++) {
      targets.roadMaterials[i].roughness = roadRough;
      targets.roadMaterials[i].metalness = roadMetal;
    }
    targets.puddleMat.opacity = this.curWetness * 0.72;

    // 10. Rain Streaks Update
    if (this.curRainStrength > 0.03 && !inPocket) {
      this.rainLines.visible = true;
      this.rainLines.position.set(anchorX, 0, anchorZ);
      const isStorm = weather === 'thunderstorm';
      const dropSpeed = 28 + this.curRainStrength * 22;
      const windX = isStorm ? 8.5 : 2.8 * this.curRainStrength;
      const windZ = isStorm ? 3.5 : 1.1;
      const streakLen = 0.036;
      const activeStreaks = Math.max(
        60,
        Math.floor(this.rainCount * THREE.MathUtils.clamp(this.curRainStrength, 0.15, 1.0))
      );
      this.rainGeo.setDrawRange(0, activeStreaks * 2);
      this.rainMat.opacity = 0.22 + this.curRainStrength * 0.32;
      this.rainMat.color
        .copy(_horizonCol)
        .lerp(_tmpCol.set('#dbeafe'), 0.65);

      for (let i = 0; i < activeStreaks; i++) {
        let rx = this.rainSeeds[i * 3] + windX * dt;
        let ry = this.rainSeeds[i * 3 + 1] - dropSpeed * dt;
        let rz = this.rainSeeds[i * 3 + 2] + windZ * dt;
        if (ry < 0) {
          ry += 44;
          rx = (Math.random() - 0.5) * 130;
          rz = (Math.random() - 0.5) * 130;
        }
        if (rx > 65) rx -= 130;
        else if (rx < -65) rx += 130;
        if (rz > 65) rz -= 130;
        else if (rz < -65) rz += 130;

        this.rainSeeds[i * 3] = rx;
        this.rainSeeds[i * 3 + 1] = ry;
        this.rainSeeds[i * 3 + 2] = rz;

        const base = i * 6;
        this.rainPositions[base] = rx;
        this.rainPositions[base + 1] = ry;
        this.rainPositions[base + 2] = rz;
        this.rainPositions[base + 3] = rx - windX * streakLen;
        this.rainPositions[base + 4] = ry + dropSpeed * streakLen;
        this.rainPositions[base + 5] = rz - windZ * streakLen;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    // 11. Sky Uniforms, Legacy Fallback & Synchronized Distance Fog
    const fogDensity =
      this.baseFogScale *
      this.curFogScale *
      (1.0 + nightWeight * 0.32 + twilightWeight * 0.22);

    if (inPocket) {
      this.skyDome.visible = false;
      this.legacySkyDome.visible = false;
      this.scene.background = _pocketBg;
      this.scene.fog = null;
    } else {
      if (useLegacySky) {
        this.skyDome.visible = false;
        this.legacySkyDome.visible = true;
        this.legacySkyDome.position.set(anchorX, 0, anchorZ);
        this.legacyUniforms.uZenith.value.copy(_zenithCol);
        this.legacyUniforms.uHorizon.value.copy(_horizonCol);
        this.legacyUniforms.uSunColor.value.copy(_sunDiscCol);
        this.legacyUniforms.uSunDir.value.copy(_sunDir);
        this.legacyUniforms.uNightFactor.value = nightWeight;
      } else {
        this.legacySkyDome.visible = false;
        this.skyDome.visible = true;
        this.skyDome.position.set(anchorX, 0, anchorZ);

        this.skyUniforms.uSunDir.value.copy(_sunDir);
        this.skyUniforms.uMoonDir.value.copy(_moonDir);
        this.skyUniforms.uZenithColor.value.copy(_zenithCol);
        this.skyUniforms.uMidSkyColor.value.copy(_midSkyCol);
        this.skyUniforms.uHorizonColor.value.copy(_horizonCol);
        this.skyUniforms.uSunDiscColor.value.copy(_sunDiscCol);
        this.skyUniforms.uCloudLitColor.value.copy(_cloudLitCol);
        this.skyUniforms.uCloudShadowColor.value.copy(_cloudShadowCol);
        this.skyUniforms.uDayFactor.value = dayWeight;
        this.skyUniforms.uTwilightFactor.value = twilightWeight;
        this.skyUniforms.uSunsetBias.value = sunsetBias;
        this.skyUniforms.uNightFactor.value = nightWeight;
        this.skyUniforms.uCloudCover.value = this.curCloudCover;
        this.skyUniforms.uCloudDarkness.value = this.curCloudDarkness;
        this.skyUniforms.uCloudPhase.value = this.cloudPhase;
        this.skyUniforms.uTurbidity.value = this.curTurbidity;
        this.skyUniforms.uLightningFlash.value = this.lightningFlash;
        this.skyUniforms.uLightningDir.value.copy(_lightningDir);
      }

      _fogCol.copy(_horizonCol);
      if (this.lightningFlash > 0.01) {
        _fogCol.lerp(_flashTint, this.lightningFlash * 0.45);
      }
      this.scene.background = _fogCol;
      if (!this.scene.fog || !(this.scene.fog instanceof THREE.FogExp2)) {
        this.scene.fog = new THREE.FogExp2(_fogCol.getHex(), fogDensity);
      } else {
        this.scene.fog.color.copy(_fogCol);
        this.scene.fog.density = fogDensity;
      }
    }

    // 12. Update Snapshot
    const sunAzimuthDeg = Math.round(((Math.atan2(_sunDir.x, _sunDir.z) * 180) / Math.PI + 360) % 360);
    this.lastSnapshot = {
      sunElevationDeg: elevDeg,
      sunAzimuthDeg,
      cloudCover: Math.round(this.curCloudCover * 100) / 100,
      cloudDarkness: Math.round(this.curCloudDarkness * 100) / 100,
      cloudShadowFactor: Math.round(cloudShadowFactor * 1000) / 1000,
      rainStrength: Math.round(this.curRainStrength * 100) / 100,
      fogDensity: Number(fogDensity.toFixed(6)),
      wetness: Math.round(this.curWetness * 100) / 100,
      nightFactor: Math.round(nightWeight * 100) / 100,
      twilightFactor: Math.round(twilightWeight * 100) / 100,
      timePeriod,
      isMobileOptimized: this.isMobile || qualityTier === 0,
      useLegacySky,
      shaderCompileOk: true,
    };
  }

  /**
   * Periodically bakes a lightweight sky PMREM environment map whenever sun elevation
   * or cloud cover changes significantly so vehicles, water, and glass reflect the real sky.
   */
  public syncEnvironmentReflection(
    renderer: THREE.WebGLRenderer,
    elapsed: number,
    force = false
  ): void {
    const sunY = this.skyUniforms.uSunDir.value.y;
    const cover = this.skyUniforms.uCloudCover.value;
    const night = this.skyUniforms.uNightFactor.value;

    const deltaSun = Math.abs(sunY - this.lastEnvSunY);
    const deltaCover = Math.abs(cover - this.lastEnvCloudCover);
    const deltaNight = Math.abs(night - this.lastEnvNight);

    if (!force) {
      if (this.isSoftwareGl && this.currentEnvRenderTarget) return;
      if (elapsed - this.lastEnvUpdateElapsed < 1.8) return;
      if (deltaSun < 0.06 && deltaCover < 0.14 && deltaNight < 0.08) return;
    }

    if (!this.envScene || !this.envMat || !this.envMesh || !this.pmremGenerator) {
      this.envScene = new THREE.Scene();
      this.envMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uSunDir: { value: this.skyUniforms.uSunDir.value.clone() },
          uZenithColor: { value: this.skyUniforms.uZenithColor.value.clone() },
          uMidSkyColor: { value: this.skyUniforms.uMidSkyColor.value.clone() },
          uHorizonColor: { value: this.skyUniforms.uHorizonColor.value.clone() },
          uSunDiscColor: { value: this.skyUniforms.uSunDiscColor.value.clone() },
          uNightFactor: { value: this.skyUniforms.uNightFactor.value },
          uCloudDarkness: { value: this.skyUniforms.uCloudDarkness.value },
        },
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: ENV_FRAGMENT_SHADER,
      });
      this.envMesh = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 10), this.envMat);
      this.envScene.add(this.envMesh);
      this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    }

    const eu = this.envMat.uniforms;
    eu.uSunDir.value.copy(this.skyUniforms.uSunDir.value);
    eu.uZenithColor.value.copy(this.skyUniforms.uZenithColor.value);
    eu.uMidSkyColor.value.copy(this.skyUniforms.uMidSkyColor.value);
    eu.uHorizonColor.value.copy(this.skyUniforms.uHorizonColor.value);
    eu.uSunDiscColor.value.copy(this.skyUniforms.uSunDiscColor.value);
    eu.uNightFactor.value = this.skyUniforms.uNightFactor.value;
    eu.uCloudDarkness.value = this.skyUniforms.uCloudDarkness.value;

    const prevTarget = this.currentEnvRenderTarget;
    const nextTarget = this.pmremGenerator.fromScene(this.envScene, 0.03);
    this.currentEnvRenderTarget = nextTarget;
    this.scene.environment = nextTarget.texture;
    if (prevTarget) prevTarget.dispose();

    this.lastEnvUpdateElapsed = elapsed;
    this.lastEnvSunY = sunY;
    this.lastEnvCloudCover = cover;
    this.lastEnvNight = night;
  }

  public dispose(): void {
    this.skyDome.geometry.dispose();
    this.skyMat.dispose();
    this.legacySkyDome.geometry.dispose();
    this.legacyMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    if (this.envMesh) {
      this.envMesh.geometry.dispose();
      this.envMesh = null;
    }
    if (this.envMat) {
      this.envMat.dispose();
      this.envMat = null;
    }
    if (this.currentEnvRenderTarget) {
      this.currentEnvRenderTarget.dispose();
      this.currentEnvRenderTarget = null;
    }
    if (this.pmremGenerator) {
      this.pmremGenerator.dispose();
      this.pmremGenerator = null;
    }
  }
}
