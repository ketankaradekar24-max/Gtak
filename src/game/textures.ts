import * as THREE from 'three';

export interface SkinMaps {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  dispose: () => void;
}

export interface TextureBundle {
  asphalt: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltHighway: THREE.CanvasTexture;
  asphaltSecondary: THREE.CanvasTexture;
  asphaltJunction: THREE.CanvasTexture;
  asphaltRamp: THREE.CanvasTexture;
  laneArrow: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  terrainDetail: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  foliageLeafTex: THREE.CanvasTexture;
  grassTuftTex: THREE.CanvasTexture;
  treeBarkNormal: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  sidewalkNormal: THREE.CanvasTexture;
  vidhanaGranite: THREE.CanvasTexture;
  commercialFacade: THREE.CanvasTexture;
  commercialFacadeAlt: THREE.CanvasTexture;
  commercialFacadeNormal: THREE.CanvasTexture;
  commercialEmissive: THREE.CanvasTexture;
  itGlassFacade: THREE.CanvasTexture;
  itGlassFacadeAlt: THREE.CanvasTexture;
  itGlassNormal: THREE.CanvasTexture;
  itGlassRoughness: THREE.CanvasTexture;
  itGlassEmissive: THREE.CanvasTexture;
  residentialFacade: THREE.CanvasTexture;
  residentialFacadeAlt: THREE.CanvasTexture;
  residentialFacadeNormal: THREE.CanvasTexture;
  residentialEmissive: THREE.CanvasTexture;
  plasterNormal: THREE.CanvasTexture;
  roofTileNormal: THREE.CanvasTexture;
  industrialCorrugated: THREE.CanvasTexture;
  industrialNormal: THREE.CanvasTexture;
  parkPath: THREE.CanvasTexture;
  marketAwning: THREE.CanvasTexture;
  metroConcrete: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  bmtcStopSign: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  darshiniSign: THREE.CanvasTexture;
  metroSign: THREE.CanvasTexture;
  nammaMartSign: THREE.CanvasTexture;
  armorySign: THREE.CanvasTexture;
  villaSign: THREE.CanvasTexture;
  kannadaRoadSign: THREE.CanvasTexture;
  silkBoardGantry: THREE.CanvasTexture;
  denimFabric: THREE.CanvasTexture;
  cottonFabric: THREE.CanvasTexture;
  silkSareeFabric: THREE.CanvasTexture;
  suitWoolFabric: THREE.CanvasTexture;
  streetShirtFabric: THREE.CanvasTexture;
  fabricNormal: THREE.CanvasTexture;
  hairStrandTexture: THREE.CanvasTexture;
  createSkinTexture: (
    baseHex: string,
    ageGroup: 'young' | 'middle' | 'elder',
    seed: number,
    hasStubbleShade?: boolean
  ) => THREE.CanvasTexture;
  createSkinMaps: (
    baseHex: string,
    ageGroup: 'young' | 'middle' | 'elder',
    seed: number,
    hasStubbleShade?: boolean
  ) => SkinMaps;
  createIrisTexture: (irisHex: number) => THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Derives tangent-space PBR normal and linear roughness textures from a source canvas height signal.
 */
function buildNormalAndRoughnessMaps(
  srcCanvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX: number,
  repeatY: number,
  strength: number,
  baseRoughness: number,
  roughVariance: number,
  invertHeight = false
): { normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const w = Math.min(256, srcCanvas.width || 256);
  const h = Math.min(256, srcCanvas.height || 256);
  const [tmpC, tmpCtx] = makeCanvas(w, h);
  tmpCtx.drawImage(srcCanvas, 0, 0, w, h);
  const srcData = tmpCtx.getImageData(0, 0, w, h).data;

  const [nC, nCtx] = makeCanvas(w, h);
  const nImg = nCtx.createImageData(w, h);
  const [rC, rCtx] = makeCanvas(w, h);
  const rImg = rCtx.createImageData(w, h);

  const lumAt = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    const idx = (wy * w + wx) * 4;
    const l = (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
    return invertHeight ? 1 - l : l;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = lumAt(x - 1, y - 1);
      const t = lumAt(x, y - 1);
      const tr = lumAt(x + 1, y - 1);
      const l = lumAt(x - 1, y);
      const c = lumAt(x, y);
      const r = lumAt(x + 1, y);
      const bl = lumAt(x - 1, y + 1);
      const b = lumAt(x, y + 1);
      const br = lumAt(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      const rough = Math.max(0.06, Math.min(0.98, baseRoughness + (c - 0.5) * roughVariance));
      const rv = Math.round(rough * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    normal: finalizeTexture(nC, anisotropy, repeatX, repeatY, false),
    roughness: finalizeTexture(rC, anisotropy, repeatX, repeatY, false),
  };
}

export function createProceduralTextures(maxAnisotropy: number): TextureBundle {
  const all: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    all.push(t);
    return t;
  };

  // Deterministic pseudo-random helper so procedural textures never depend on unseeded patterns
  let texSeed = 13379;
  const nextRand = () => {
    texSeed = (texSeed * 1664525 + 1013904223) >>> 0;
    return texSeed / 4294967296;
  };

  // 1. Realistic Bengaluru Asphalt: fine basalt aggregate, tire-polished wheel tracks, edge weathering
  const [baseAsphC, baseAsphCtx] = makeCanvas(512, 512);
  baseAsphCtx.fillStyle = '#262930';
  baseAsphCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    const x = nextRand() * 512;
    const y = nextRand() * 512;
    const v = 28 + Math.floor(nextRand() * 28);
    baseAsphCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    baseAsphCtx.fillRect(x, y, 1.5, 1.5);
  }
  // Subtle wheel-track wear sheen along carriageways (soft gradient, zero harsh repeating patches)
  const addWheelWear = (cx: number) => {
    const wg = baseAsphCtx.createLinearGradient(cx - 42, 0, cx + 42, 0);
    wg.addColorStop(0, 'rgba(18, 20, 25, 0)');
    wg.addColorStop(0.5, 'rgba(16, 18, 23, 0.28)');
    wg.addColorStop(1, 'rgba(18, 20, 25, 0)');
    baseAsphCtx.fillStyle = wg;
    baseAsphCtx.fillRect(cx - 42, 0, 84, 512);
  };
  addWheelWear(130);
  addWheelWear(382);
  // Subtle gutter edge darkening near curbs
  const gL = baseAsphCtx.createLinearGradient(0, 0, 26, 0);
  gL.addColorStop(0, 'rgba(12, 14, 18, 0.55)');
  gL.addColorStop(1, 'rgba(12, 14, 18, 0)');
  baseAsphCtx.fillStyle = gL;
  baseAsphCtx.fillRect(0, 0, 26, 512);
  const gR = baseAsphCtx.createLinearGradient(486, 0, 512, 0);
  gR.addColorStop(0, 'rgba(12, 14, 18, 0)');
  gR.addColorStop(1, 'rgba(12, 14, 18, 0.55)');
  baseAsphCtx.fillStyle = gR;
  baseAsphCtx.fillRect(486, 0, 26, 512);

  // Clean Hairline micro-cracks (low-contrast so tiling is invisible)
  baseAsphCtx.strokeStyle = 'rgba(14, 16, 20, 0.36)';
  baseAsphCtx.lineWidth = 1.1;
  for (let c = 0; c < 4; c++) {
    let cx = 60 + ((c * 117) % 380);
    let cy = (c * 127) % 420;
    baseAsphCtx.beginPath();
    baseAsphCtx.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += Math.sin(c * 2.1 + s * 1.9) * 10;
      cy += 16;
      baseAsphCtx.lineTo(cx, cy);
    }
    baseAsphCtx.stroke();
  }

  const [roadC, roadCtx] = makeCanvas(512, 512);
  roadCtx.drawImage(baseAsphC, 0, 0);
  roadCtx.fillStyle = '#d4a017';
  roadCtx.fillRect(250, 0, 4, 512);
  roadCtx.fillRect(258, 0, 4, 512);
  roadCtx.fillStyle = 'rgba(226, 232, 240, 0.84)';
  for (let y = 16; y < 512; y += 64) {
    roadCtx.fillRect(126, y, 4, 30);
    roadCtx.fillRect(382, y, 4, 30);
  }
  roadCtx.fillStyle = 'rgba(241,245,249,0.58)';
  roadCtx.fillRect(14, 0, 4, 512);
  roadCtx.fillRect(494, 0, 4, 512);
  const asphalt = track(finalizeTexture(roadC, maxAnisotropy, 1, 1, true));

  // 1b. Clean Intersection Apron Asphalt
  const [juncC, juncCtx] = makeCanvas(512, 512);
  juncCtx.fillStyle = '#25282f';
  juncCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const x = nextRand() * 512;
    const y = nextRand() * 512;
    const v = 27 + Math.floor(nextRand() * 26);
    juncCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    juncCtx.fillRect(x, y, 1.5, 1.5);
  }
  const asphaltJunction = track(finalizeTexture(juncC, maxAnisotropy, 2, 2, true));

  // 1c. 4-Lane Divided Highway Asphalt (NH-44, ORR, NICE, Hosur)
  const [hwC, hwCtx] = makeCanvas(512, 512);
  hwCtx.drawImage(baseAsphC, 0, 0);
  hwCtx.fillStyle = '#eab308';
  hwCtx.fillRect(236, 0, 5, 512);
  hwCtx.fillRect(271, 0, 5, 512);
  hwCtx.fillStyle = 'rgba(241, 245, 249, 0.86)';
  for (let y = 16; y < 512; y += 64) {
    hwCtx.fillRect(126, y, 4, 30);
    hwCtx.fillRect(382, y, 4, 30);
  }
  hwCtx.fillStyle = 'rgba(248, 250, 252, 0.75)';
  hwCtx.fillRect(14, 0, 5, 512);
  hwCtx.fillRect(493, 0, 5, 512);
  const asphaltHighway = track(finalizeTexture(hwC, maxAnisotropy, 1, 1, true));

  // 1d. 2-Lane Secondary Street Asphalt (Brigade, Commercial St, Cantonment)
  const [secC, secCtx] = makeCanvas(512, 512);
  secCtx.drawImage(baseAsphC, 0, 0);
  secCtx.fillStyle = 'rgba(234, 179, 8, 0.86)';
  for (let y = 14; y < 512; y += 64) {
    secCtx.fillRect(253, y, 5, 34);
  }
  secCtx.fillStyle = 'rgba(241, 245, 249, 0.6)';
  secCtx.fillRect(16, 0, 4, 512);
  secCtx.fillRect(492, 0, 4, 512);
  const asphaltSecondary = track(finalizeTexture(secC, maxAnisotropy, 1, 1, true));

  // 1e. Unidirectional Flyover Ramp Asphalt (Silk Board & Elevated Ramps: dashed white lane split, solid shoulders)
  const [rampC, rampCtx] = makeCanvas(512, 512);
  rampCtx.drawImage(baseAsphC, 0, 0);
  rampCtx.fillStyle = 'rgba(241, 245, 249, 0.86)';
  for (let y = 16; y < 512; y += 64) {
    rampCtx.fillRect(253, y, 5, 34);
  }
  rampCtx.fillStyle = 'rgba(250, 204, 21, 0.72)';
  rampCtx.fillRect(16, 0, 5, 512);
  rampCtx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  rampCtx.fillRect(491, 0, 5, 512);
  const asphaltRamp = track(finalizeTexture(rampC, maxAnisotropy, 1, 1, true));

  // 1f. Road-Painted White Directional Lane Arrow Decal
  const [arrC, arrCtx] = makeCanvas(128, 256);
  arrCtx.clearRect(0, 0, 128, 256);
  arrCtx.fillStyle = 'rgba(241, 245, 249, 0.88)';
  arrCtx.beginPath();
  arrCtx.moveTo(64, 16);
  arrCtx.lineTo(106, 92);
  arrCtx.lineTo(78, 92);
  arrCtx.lineTo(78, 232);
  arrCtx.lineTo(50, 232);
  arrCtx.lineTo(50, 92);
  arrCtx.lineTo(22, 92);
  arrCtx.closePath();
  arrCtx.fill();
  const laneArrow = track(finalizeTexture(arrC, maxAnisotropy, 1, 1, true));

  // 2. Cubbon / Lalbagh Grass & Soil Variation
  const [grassC, grassCtx] = makeCanvas(512, 512);
  grassCtx.fillStyle = '#2d4c2b';
  grassCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const x = nextRand() * 512;
    const y = nextRand() * 512;
    const g = 52 + Math.floor(nextRand() * 46);
    grassCtx.fillStyle = `rgb(${Math.floor(g * 0.56)},${g},${Math.floor(g * 0.44)})`;
    grassCtx.fillRect(x, y, 3, 3);
  }
  const grass = track(finalizeTexture(grassC, maxAnisotropy, 120, 120, true));

  // 2b. Ground micro-grain (subtle non-chalky value range so terrain doesn't over-brighten)
  const [terC, terCtx] = makeCanvas(256, 256);
  terCtx.fillStyle = '#b4b4b4';
  terCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = nextRand() * 256;
    const y = nextRand() * 256;
    const lum = 148 + Math.floor(nextRand() * 64);
    terCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
    terCtx.fillRect(x, y, 2, 2);
  }
  const terrainDetail = track(finalizeTexture(terC, maxAnisotropy, 140, 140, true));

  // 2c. Botanical Foliage Leaf-Cluster Texture & Grass-Blade Alpha Cutout Texture
  const [leafC, leafCtx] = makeCanvas(512, 512);
  leafCtx.fillStyle = '#2f5e2c';
  leafCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 680; i++) {
    const lx = nextRand() * 512;
    const ly = nextRand() * 512;
    const ang = nextRand() * Math.PI * 2;
    const radX = 10 + nextRand() * 16;
    const radY = 6 + nextRand() * 8;
    const shade = 0.65 + nextRand() * 0.55;
    leafCtx.save();
    leafCtx.translate(lx, ly);
    leafCtx.rotate(ang);
    leafCtx.fillStyle = `rgb(${Math.round(52 * shade)},${Math.round(108 * shade)},${Math.round(44 * shade)})`;
    leafCtx.beginPath();
    leafCtx.ellipse(0, 0, radX, radY, 0, 0, Math.PI * 2);
    leafCtx.fill();
    leafCtx.restore();
  }
  const foliageLeafTex = track(finalizeTexture(leafC, maxAnisotropy, 2, 2, true));

  const [tuftC, tuftCtx] = makeCanvas(256, 256);
  tuftCtx.clearRect(0, 0, 256, 256);
  for (let b = 0; b < 26; b++) {
    const bx = 26 + (b / 25) * 204 + (nextRand() - 0.5) * 12;
    const tipX = bx + (nextRand() - 0.5) * 44;
    const tipY = 18 + nextRand() * 88;
    const w = 6 + nextRand() * 6;
    const gr = tuftCtx.createLinearGradient(bx, 256, tipX, tipY);
    gr.addColorStop(0, '#1e4220');
    gr.addColorStop(0.55, '#3b7432');
    gr.addColorStop(1, '#7ab048');
    tuftCtx.fillStyle = gr;
    tuftCtx.beginPath();
    tuftCtx.moveTo(bx - w, 256);
    tuftCtx.quadraticCurveTo(bx - w * 0.2, (256 + tipY) * 0.5, tipX, tipY);
    tuftCtx.quadraticCurveTo(bx + w * 0.2, (256 + tipY) * 0.5, bx + w, 256);
    tuftCtx.closePath();
    tuftCtx.fill();
  }
  const grassTuftTex = track(finalizeTexture(tuftC, maxAnisotropy, 1, 1, true));
  grassTuftTex.wrapS = THREE.ClampToEdgeWrapping;
  grassTuftTex.wrapT = THREE.ClampToEdgeWrapping;

  const [barkC, barkCtx] = makeCanvas(256, 256);
  barkCtx.fillStyle = '#6b5b4e';
  barkCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 6) {
    const shade = 75 + Math.floor(nextRand() * 48);
    barkCtx.fillStyle = `rgb(${shade + 12},${shade + 4},${shade - 6})`;
    barkCtx.fillRect(x + nextRand() * 2, 0, 3 + nextRand() * 3, 256);
  }
  const treeBarkNormal = track(buildNormalAndRoughnessMaps(barkC, maxAnisotropy, 1, 2, 3.0, 0.9, 0.1).normal);

  // 3. Bengaluru Concrete Interlock & Granite Sidewalk Pavers
  const [sideC, sideCtx] = makeCanvas(256, 256);
  sideCtx.fillStyle = '#5e646d';
  sideCtx.fillRect(0, 0, 256, 256);
  for (let tx = 0; tx < 256; tx += 64) {
    for (let ty = 0; ty < 256; ty += 64) {
      const shade = 92 + Math.floor(nextRand() * 18);
      sideCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      sideCtx.fillRect(tx + 2, ty + 2, 60, 60);
      sideCtx.fillStyle = 'rgba(255,255,255,0.06)';
      sideCtx.fillRect(tx + 2, ty + 2, 60, 2);
      sideCtx.fillStyle = 'rgba(15,23,42,0.14)';
      sideCtx.fillRect(tx + 2, ty + 59, 60, 3);
    }
  }
  const sidewalk = track(finalizeTexture(sideC, maxAnisotropy, 2, 2, true));

  // 4. Vidhana Soudha Neo-Dravidian Granite Facade
  const [vidC, vidCtx] = makeCanvas(512, 512);
  vidCtx.fillStyle = '#bfaa90';
  vidCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) {
    vidCtx.fillStyle = y % 64 === 0 ? 'rgba(110, 80, 55, 0.28)' : 'rgba(255,255,255,0.1)';
    vidCtx.fillRect(0, y, 512, 3);
  }
  for (let x = 20; x < 512; x += 64) {
    vidCtx.fillStyle = '#a48c70';
    vidCtx.fillRect(x, 36, 22, 440);
    vidCtx.fillStyle = '#8b7358';
    vidCtx.fillRect(x + 22, 36, 4, 440);
    vidCtx.fillStyle = '#241e19';
    vidCtx.fillRect(x + 30, 82, 24, 108);
    vidCtx.fillRect(x + 30, 242, 24, 128);
  }
  const vidhanaGranite = track(finalizeTexture(vidC, maxAnisotropy, 2, 1, true));

  // Helper to paint a realistic recessed glass window with aluminum mullions, blind gradients & chajja shadow
  const paintDetailedWindow = (
    ctx: CanvasRenderingContext2D,
    emCtx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    ww: number,
    wh: number,
    isLit: boolean,
    frameCol: string,
    sillCol: string
  ) => {
    // Upper chajja / lintel drop shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.fillRect(wx - 4, wy - 7, ww + 8, 7);
    // Rain drip streak under sill
    const drip = ctx.createLinearGradient(0, wy + wh, 0, wy + wh + 26);
    drip.addColorStop(0, 'rgba(30, 41, 59, 0.22)');
    drip.addColorStop(1, 'rgba(30, 41, 59, 0)');
    ctx.fillStyle = drip;
    ctx.fillRect(wx, wy + wh, ww, 26);

    // Outer aluminum/concrete window frame recess
    ctx.fillStyle = frameCol;
    ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

    // Interior glass depth gradient
    const gl = ctx.createLinearGradient(wx, wy, wx, wy + wh);
    if (isLit) {
      gl.addColorStop(0, '#fed7aa');
      gl.addColorStop(0.55, '#fbbf24');
      gl.addColorStop(1, '#b45309');
    } else {
      gl.addColorStop(0, '#1e293b');
      gl.addColorStop(0.5, '#0f172a');
      gl.addColorStop(1, '#334155');
    }
    ctx.fillStyle = gl;
    ctx.fillRect(wx, wy, ww, wh);

    // Diagonal sky reflection highlight across glass
    ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(wx + ww * 0.58, wy);
    ctx.lineTo(wx, wy + wh * 0.65);
    ctx.closePath();
    ctx.fill();

    // Window vertical mullion + horizontal transom bar
    ctx.fillStyle = frameCol;
    ctx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
    ctx.fillRect(wx, wy + wh * 0.42 - 1, ww, 2);

    // Protruding concrete sill
    ctx.fillStyle = sillCol;
    ctx.fillRect(wx - 5, wy + wh + 2, ww + 10, 7);

    // Separate emissive mask (ONLY lit glass emits warm glow at night!)
    if (isLit) {
      emCtx.fillStyle = '#ffd584';
      emCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
    }
  };

  // 5. MG Road / Brigade Commercial Storefront + Commercial Office Masonry
  const [comC, comCtx] = makeCanvas(512, 512);
  const [comEmC, comEmCtx] = makeCanvas(512, 512);
  comEmCtx.fillStyle = '#000000';
  comEmCtx.fillRect(0, 0, 512, 512);
  comCtx.fillStyle = '#474e59';
  comCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3600; i++) {
    const shade = 62 + Math.floor(nextRand() * 24);
    comCtx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
    comCtx.fillRect(nextRand() * 512, nextRand() * 512, 2, 2);
  }
  for (let row = 0; row < 4; row++) {
    comCtx.fillStyle = '#333a45';
    comCtx.fillRect(0, row * 96 + 86, 512, 8);
    for (let col = 0; col < 5; col++) {
      const wx = 20 + col * 98;
      const wy = 20 + row * 96;
      const isLit = (row * 5 + col * 3) % 4 === 0;
      paintDetailedWindow(comCtx, comEmCtx, wx, wy, 66, 56, isLit, '#64748b', '#94a3b8');
    }
  }
  // Ground-floor rolling shop shutter + storefront fascia signage
  comCtx.fillStyle = '#111827';
  comCtx.fillRect(0, 398, 512, 114);
  for (let sy = 468; sy < 512; sy += 6) {
    comCtx.fillStyle = sy % 12 === 0 ? '#334155' : '#1e293b';
    comCtx.fillRect(14, sy, 232, 4);
    comCtx.fillRect(264, sy, 234, 4);
  }
  comCtx.fillStyle = '#d97706';
  comCtx.fillRect(14, 408, 232, 46);
  comCtx.fillStyle = '#0f172a';
  comCtx.font = 'bold 17px sans-serif';
  comCtx.fillText('ನಮ್ಮ ದರ್ಶಿನಿ · DARSHINI', 22, 437);
  comCtx.fillStyle = '#0891b2';
  comCtx.fillRect(264, 408, 234, 46);
  comCtx.fillStyle = '#0f172a';
  comCtx.fillText('ಬೆಂಗಳೂರು ಸಿಲ್ಕ್ಸ್ · SILKS', 272, 437);
  comEmCtx.fillStyle = '#f59e0b';
  comEmCtx.fillRect(18, 412, 224, 38);
  comEmCtx.fillStyle = '#22d3ee';
  comEmCtx.fillRect(268, 412, 226, 38);
  const commercialFacade = track(finalizeTexture(comC, maxAnisotropy, 1, 1, true));
  const commercialEmissive = track(finalizeTexture(comEmC, maxAnisotropy, 1, 1, true));

  // 6. Electronic City / Whitefield / Manyata IT Park Double-Glazed Curtain Wall
  const [itC, itCtx] = makeCanvas(512, 512);
  const [itEmC, itEmCtx] = makeCanvas(512, 512);
  itEmCtx.fillStyle = '#000000';
  itEmCtx.fillRect(0, 0, 512, 512);
  itCtx.fillStyle = '#142a44';
  itCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) {
    // Structural spandrel panel band per floor
    itCtx.fillStyle = '#0f1e30';
    itCtx.fillRect(0, row * 64, 512, 11);
    for (let col = 0; col < 8; col++) {
      const gx = col * 64 + 3;
      const gy = row * 64 + 11;
      const lit = (row * 5 + col * 3) % 7 === 0;
      const gl = itCtx.createLinearGradient(gx, gy, gx, gy + 50);
      if (lit) {
        gl.addColorStop(0, '#7dd3fc');
        gl.addColorStop(1, '#38bdf8');
        itEmCtx.fillStyle = '#bae6fd';
        itEmCtx.fillRect(gx + 2, gy + 2, 54, 46);
      } else {
        gl.addColorStop(0, '#2a567a');
        gl.addColorStop(0.55, '#1d3c59');
        gl.addColorStop(1, '#12293e');
      }
      itCtx.fillStyle = gl;
      itCtx.fillRect(gx, gy, 58, 50);
      // Subtle interior ceiling baffle silhouette
      itCtx.fillStyle = 'rgba(255,255,255,0.12)';
      itCtx.fillRect(gx, gy, 58, 7);
      // Crisp aluminum mullion cap
      itCtx.fillStyle = '#64748b';
      itCtx.fillRect(gx - 2, gy - 2, 2, 54);
    }
  }
  const itGlassFacade = track(finalizeTexture(itC, maxAnisotropy, 1, 2, true));
  const itGlassEmissive = track(finalizeTexture(itEmC, maxAnisotropy, 1, 2, true));

  // 7. Indiranagar / Koramangala / Jayanagar Residential Concrete & Window Facade
  const [resC, resCtx] = makeCanvas(512, 512);
  const [resEmC, resEmCtx] = makeCanvas(512, 512);
  resEmCtx.fillStyle = '#000000';
  resEmCtx.fillRect(0, 0, 512, 512);
  resCtx.fillStyle = '#c8bfb3';
  resCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const shade = 185 + Math.floor(nextRand() * 24);
    resCtx.fillStyle = `rgb(${shade},${shade - 6},${shade - 14})`;
    resCtx.fillRect(nextRand() * 512, nextRand() * 512, 2, 2);
  }
  for (let row = 0; row < 5; row++) {
    resCtx.fillStyle = '#9c7e63';
    resCtx.fillRect(0, row * 102 + 88, 512, 14);
    resCtx.fillStyle = 'rgba(15,23,42,0.16)';
    resCtx.fillRect(0, row * 102 + 100, 512, 3);
    for (let col = 0; col < 4; col++) {
      const rx = 22 + col * 124;
      const ry = 18 + row * 102;
      const isLit = (row * 3 + col * 2) % 5 === 0;
      paintDetailedWindow(resCtx, resEmCtx, rx, ry, 80, 54, isLit, '#475569', '#64748b');
    }
  }
  const residentialFacade = track(finalizeTexture(resC, maxAnisotropy, 1, 1, true));
  const residentialEmissive = track(finalizeTexture(resEmC, maxAnisotropy, 1, 1, true));

  // 7b. Terracotta / Sandstone Commercial Storefront Variation
  const [comAltC, comAltCtx] = makeCanvas(512, 512);
  comAltCtx.fillStyle = '#c5b097';
  comAltCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 4; row++) {
    comAltCtx.fillStyle = '#8d6e52';
    comAltCtx.fillRect(0, row * 96 + 86, 512, 8);
    for (let col = 0; col < 5; col++) {
      const wx = 18 + col * 98;
      const wy = 18 + row * 96;
      const isLit = (row * 3 + col) % 4 === 0;
      paintDetailedWindow(comAltCtx, comEmCtx, wx, wy, 70, 56, isLit, '#78716c', '#a8a29e');
    }
  }
  comAltCtx.fillStyle = '#1f2937';
  comAltCtx.fillRect(0, 398, 512, 114);
  for (let sy = 468; sy < 512; sy += 6) {
    comAltCtx.fillStyle = sy % 12 === 0 ? '#374151' : '#1e293b';
    comAltCtx.fillRect(16, sy, 224, 4);
    comAltCtx.fillRect(260, sy, 236, 4);
  }
  comAltCtx.fillStyle = '#dc2626';
  comAltCtx.fillRect(16, 408, 224, 44);
  comAltCtx.fillStyle = '#fef2f2';
  comAltCtx.font = 'bold 17px sans-serif';
  comAltCtx.fillText('ಬೆಂಗಳೂರು ಬೇಕರಿ · BAKERY', 24, 436);
  comAltCtx.fillStyle = '#059669';
  comAltCtx.fillRect(260, 408, 236, 44);
  comAltCtx.fillStyle = '#ecfdf5';
  comAltCtx.fillText('ಟೆಕ್ ಪ್ಲಾಜಾ · CAFE', 284, 436);
  const commercialFacadeAlt = track(finalizeTexture(comAltC, maxAnisotropy, 1, 1, true));

  // 7c. Modern Emerald / Slate IT Park Curtain Wall with Structural Fins
  const [itAltC, itAltCtx] = makeCanvas(512, 512);
  itAltCtx.fillStyle = '#0f293a';
  itAltCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 8; col++) {
      const gx = col * 64 + 3;
      const gy = row * 51 + 4;
      const lit = (row * 7 + col * 5) % 9 === 0;
      const gl = itAltCtx.createLinearGradient(gx, gy, gx, gy + 43);
      if (lit) {
        gl.addColorStop(0, '#a7f3d0');
        gl.addColorStop(1, '#34d399');
      } else {
        gl.addColorStop(0, row % 2 === 0 ? '#185469' : '#13635c');
        gl.addColorStop(1, '#0c3342');
      }
      itAltCtx.fillStyle = gl;
      itAltCtx.fillRect(gx, gy, 58, 43);
      itAltCtx.fillStyle = 'rgba(255,255,255,0.16)';
      itAltCtx.fillRect(gx, gy, 58, 7);
    }
    itAltCtx.fillStyle = '#334155';
    itAltCtx.fillRect(0, row * 51, 512, 4);
  }
  const itGlassFacadeAlt = track(finalizeTexture(itAltC, maxAnisotropy, 1, 1, true));

  // 7d. Warm Bengaluru Apartment Stucco & Balcony Grille Facade
  const [resAltC, resAltCtx] = makeCanvas(512, 512);
  resAltCtx.fillStyle = '#d7cebf';
  resAltCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3600; i++) {
    const shade = 200 + Math.floor(nextRand() * 20);
    resAltCtx.fillStyle = `rgb(${shade},${shade - 6},${shade - 14})`;
    resAltCtx.fillRect(nextRand() * 512, nextRand() * 512, 2, 2);
  }
  for (let row = 0; row < 5; row++) {
    resAltCtx.fillStyle = '#aa8c72';
    resAltCtx.fillRect(0, row * 102 + 88, 512, 14);
    for (let col = 0; col < 4; col++) {
      const rx = 20 + col * 124;
      const ry = 16 + row * 102;
      const isLit = (row + col) % 5 === 0;
      paintDetailedWindow(resAltCtx, resEmCtx, rx, ry, 84, 54, isLit, '#475569', '#94a3b8');
      resAltCtx.fillStyle = '#475569';
      for (let b = 0; b < 5; b++) {
        resAltCtx.fillRect(rx + b * 20, ry + 40, 3, 20);
      }
    }
  }
  const residentialFacadeAlt = track(finalizeTexture(resAltC, maxAnisotropy, 1, 1, true));

  // 7e. Peenya / Yeshwanthpur / KR Puram Industrial Corrugated & Clerestory Facade
  const [indC, indCtx] = makeCanvas(256, 256);
  indCtx.fillStyle = '#606c7a';
  indCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    indCtx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.18)';
    indCtx.fillRect(x, 0, 4, 256);
  }
  indCtx.fillStyle = '#475569';
  indCtx.fillRect(0, 176, 256, 80);
  indCtx.fillStyle = '#94a3b8';
  indCtx.fillRect(0, 172, 256, 5);
  for (let x = 16; x < 256; x += 48) {
    indCtx.fillStyle = '#1e293b';
    indCtx.fillRect(x, 28, 34, 22);
    indCtx.fillStyle = 'rgba(186,230,253,0.22)';
    indCtx.fillRect(x + 2, 30, 30, 8);
  }
  const industrialCorrugated = track(finalizeTexture(indC, maxAnisotropy, 1, 1, true));

  // 7f. Dedicated Plaster Micro-Relief & Mangalore Clay Roof Tile Normals
  const [plC, plCtx] = makeCanvas(256, 256);
  plCtx.fillStyle = '#808080';
  plCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const lum = 108 + Math.floor(nextRand() * 44);
    plCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
    plCtx.fillRect(nextRand() * 256, nextRand() * 256, 2, 2);
  }
  const plasterNormal = track(buildNormalAndRoughnessMaps(plC, maxAnisotropy, 2, 2, 1.8, 0.85, 0.1).normal);

  const [rtC, rtCtx] = makeCanvas(256, 256);
  rtCtx.fillStyle = '#7c2d12';
  rtCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    rtCtx.fillStyle = 'rgba(0,0,0,0.28)';
    rtCtx.fillRect(0, y + 20, 256, 4);
    for (let x = 0; x < 256; x += 24) {
      rtCtx.fillStyle = (x / 24 + y / 24) % 2 === 0 ? '#9a3412' : '#7c2d12';
      rtCtx.fillRect(x + 2, y + 2, 20, 17);
    }
  }
  const roofTileNormal = track(buildNormalAndRoughnessMaps(rtC, maxAnisotropy, 3, 3, 2.8, 0.78, 0.15).normal);

  // 7g. Red Laterite / Decomposed Granite Park Walking Path
  const [ppC, ppCtx] = makeCanvas(256, 256);
  ppCtx.fillStyle = '#92674b';
  ppCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = nextRand() * 256;
    const y = nextRand() * 256;
    const lum = Math.floor(nextRand() * 26);
    ppCtx.fillStyle = `rgb(${128 + lum},${90 + Math.floor(lum * 0.7)},${66 + Math.floor(lum * 0.5)})`;
    ppCtx.fillRect(x, y, 2, 2);
  }
  const parkPath = track(finalizeTexture(ppC, maxAnisotropy, 1, 1, true));

  // 8. KR Market Vibrant Canopy Stripes
  const [mktC, mktCtx] = makeCanvas(256, 256);
  const stripes = ['#ea580c', '#facc15', '#16a34a', '#2563eb'];
  for (let i = 0; i < 8; i++) {
    mktCtx.fillStyle = stripes[i % stripes.length];
    mktCtx.fillRect(i * 32, 0, 32, 256);
  }
  const marketAwning = track(finalizeTexture(mktC, maxAnisotropy, 2, 1, true));

  const asphaltPbr = buildNormalAndRoughnessMaps(juncC, maxAnisotropy, 1, 1, 2.1, 0.8, -0.3);
  const asphaltNormal = track(asphaltPbr.normal);
  const asphaltRoughness = track(asphaltPbr.roughness);
  const terrainNormal = track(buildNormalAndRoughnessMaps(terC, maxAnisotropy, 140, 140, 1.4, 0.9, 0.1).normal);
  const sidewalkNormal = track(buildNormalAndRoughnessMaps(sideC, maxAnisotropy, 2, 2, 2.6, 0.85, 0.15).normal);
  const commercialFacadeNormal = track(buildNormalAndRoughnessMaps(comC, maxAnisotropy, 1, 1, 2.8, 0.65, 0.3).normal);
  const itGlassPbr = buildNormalAndRoughnessMaps(itC, maxAnisotropy, 1, 2, 2.4, 0.24, -0.32, true);
  const itGlassNormal = track(itGlassPbr.normal);
  const itGlassRoughness = track(itGlassPbr.roughness);
  const residentialFacadeNormal = track(buildNormalAndRoughnessMaps(resC, maxAnisotropy, 1, 1, 2.5, 0.78, 0.2).normal);
  const industrialNormal = track(buildNormalAndRoughnessMaps(indC, maxAnisotropy, 1, 1, 3.0, 0.68, 0.2).normal);

  // 9. Namma Metro Concrete Viaduct Formwork & Pier Grain (clean architectural grey concrete, no purple stripe bake)
  const [metC, metCtx] = makeCanvas(256, 256);
  metCtx.fillStyle = '#9aa1aa';
  metCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const x = nextRand() * 256;
    const y = nextRand() * 256;
    const v = 132 + Math.floor(nextRand() * 38);
    metCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    metCtx.fillRect(x, y, 2, 2);
  }
  for (let y = 0; y < 256; y += 64) {
    metCtx.fillStyle = 'rgba(30, 41, 59, 0.18)';
    metCtx.fillRect(0, y, 256, 3);
  }
  const metroConcrete = track(finalizeTexture(metC, maxAnisotropy, 4, 1, true));
  const concreteNormal = track(buildNormalAndRoughnessMaps(metC, maxAnisotropy, 4, 1, 2.0, 0.8, 0.15).normal);

  // 9b. BMTC Bus Shelter Kannada Route Signage
  const [bmtcC, bmtcCtx] = makeCanvas(512, 128);
  bmtcCtx.fillStyle = '#0f3d7a';
  bmtcCtx.fillRect(0, 0, 512, 128);
  bmtcCtx.fillStyle = '#facc15';
  bmtcCtx.fillRect(0, 104, 512, 24);
  bmtcCtx.fillStyle = '#ffffff';
  bmtcCtx.font = 'bold 30px sans-serif';
  bmtcCtx.textAlign = 'center';
  bmtcCtx.fillText('ಬಿಎಂಟಿಸಿ ಬಸ್ ನಿಲ್ದಾಣ · BMTC STOP', 256, 52);
  bmtcCtx.fillStyle = '#bfdbfe';
  bmtcCtx.font = 'bold 19px sans-serif';
  bmtcCtx.fillText('500D · 335E · VAYU VAJRA KIA', 256, 86);
  const bmtcStopSign = track(finalizeTexture(bmtcC, maxAnisotropy, 1, 1, true));

  // 10. Soft Radial Contact Shadow
  const [shC, shCtx] = makeCanvas(128, 128);
  const grad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = track(finalizeTexture(shC, 1, 1, 1, true));
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Authentic Kannada Darshini & Metro Signs
  const [dSignC, dSignCtx] = makeCanvas(512, 160);
  dSignCtx.fillStyle = '#7c2d12';
  dSignCtx.fillRect(0, 0, 512, 160);
  dSignCtx.strokeStyle = '#facc15';
  dSignCtx.lineWidth = 6;
  dSignCtx.strokeRect(8, 8, 496, 144);
  dSignCtx.fillStyle = '#fef08a';
  dSignCtx.font = 'bold 34px sans-serif';
  dSignCtx.textAlign = 'center';
  dSignCtx.fillText('ಶ್ರೀ ಗಣೇಶ್ ದರ್ಶಿನಿ · ಕಾಫಿ', 256, 72);
  dSignCtx.fillStyle = '#ffffff';
  dSignCtx.font = 'bold 22px sans-serif';
  dSignCtx.fillText('HOT MASALA DOSA & FILTER KAAPI', 256, 118);
  const darshiniSign = track(finalizeTexture(dSignC, maxAnisotropy, 1, 1, true));

  const [mSignC, mSignCtx] = makeCanvas(512, 160);
  mSignCtx.fillStyle = '#4c1d95';
  mSignCtx.fillRect(0, 0, 512, 160);
  mSignCtx.fillStyle = '#10b981';
  mSignCtx.fillRect(0, 134, 512, 26);
  mSignCtx.fillStyle = '#ffffff';
  mSignCtx.font = 'bold 34px sans-serif';
  mSignCtx.textAlign = 'center';
  mSignCtx.fillText('ನಮ್ಮ ಮೆಟ್ರೋ · ಎಂ.ಜಿ ರಸ್ತೆ', 256, 68);
  mSignCtx.fillStyle = '#e9d5ff';
  mSignCtx.font = 'bold 22px sans-serif';
  mSignCtx.fillText('NAMMA METRO · BENGALURU RAIL', 256, 112);
  const metroSign = track(finalizeTexture(mSignC, maxAnisotropy, 1, 1, true));

  const [martC, martCtx] = makeCanvas(512, 160);
  martCtx.fillStyle = '#065f46';
  martCtx.fillRect(0, 0, 512, 160);
  martCtx.fillStyle = '#facc15';
  martCtx.fillRect(0, 134, 512, 26);
  martCtx.fillStyle = '#ffffff';
  martCtx.font = 'bold 34px sans-serif';
  martCtx.textAlign = 'center';
  martCtx.fillText('ನಮ್ಮ ಮಾರ್ಟ್ · ಸೂಪರ್ ಮಾರ್ಕೆಟ್', 256, 68);
  martCtx.fillStyle = '#a7f3d0';
  martCtx.font = 'bold 21px sans-serif';
  martCtx.fillText('NAMMA MART · FRESH GROCERIES & DAIRY', 256, 112);
  const nammaMartSign = track(finalizeTexture(martC, maxAnisotropy, 1, 1, true));

  const [armC, armCtx] = makeCanvas(512, 160);
  armCtx.fillStyle = '#18181b';
  armCtx.fillRect(0, 0, 512, 160);
  armCtx.strokeStyle = '#ef4444';
  armCtx.lineWidth = 6;
  armCtx.strokeRect(8, 8, 496, 144);
  armCtx.fillStyle = '#fca5a5';
  armCtx.font = 'bold 32px sans-serif';
  armCtx.textAlign = 'center';
  armCtx.fillText('ಕನ್ನಡ ರಕ್ಷಣಾ ಶಸ್ತ್ರಾಗಾರ', 256, 68);
  armCtx.fillStyle = '#ffffff';
  armCtx.font = 'bold 20px sans-serif';
  armCtx.fillText('BENGALURU TACTICAL & ARMORY SHOP', 256, 114);
  const armorySign = track(finalizeTexture(armC, maxAnisotropy, 1, 1, true));

  const [vilC, vilCtx] = makeCanvas(512, 160);
  vilCtx.fillStyle = '#1e293b';
  vilCtx.fillRect(0, 0, 512, 160);
  vilCtx.strokeStyle = '#d97706';
  vilCtx.lineWidth = 5;
  vilCtx.strokeRect(8, 8, 496, 144);
  vilCtx.fillStyle = '#fde68a';
  vilCtx.font = 'bold 32px sans-serif';
  vilCtx.textAlign = 'center';
  vilCtx.fillText('ನಮ್ಮ ನಿವಾಸ · LUXURY HOMES', 256, 68);
  vilCtx.fillStyle = '#e2e8f0';
  vilCtx.font = 'bold 20px sans-serif';
  vilCtx.fillText('PRESS [F] TO ENTER RESIDENCE', 256, 114);
  const villaSign = track(finalizeTexture(vilC, maxAnisotropy, 1, 1, true));

  const [roadSignC, roadSignCtx] = makeCanvas(512, 192);
  roadSignCtx.fillStyle = '#14532d';
  roadSignCtx.fillRect(0, 0, 512, 192);
  roadSignCtx.strokeStyle = '#f8fafc';
  roadSignCtx.lineWidth = 7;
  roadSignCtx.strokeRect(10, 10, 492, 172);
  roadSignCtx.fillStyle = '#ffffff';
  roadSignCtx.font = 'bold 30px sans-serif';
  roadSignCtx.textAlign = 'center';
  roadSignCtx.fillText('ಎಂ.ಜಿ ರಸ್ತೆ ↑  ಇಂದಿರಾನಗರ →', 256, 66);
  roadSignCtx.fillStyle = '#fde047';
  roadSignCtx.font = 'bold 24px sans-serif';
  roadSignCtx.fillText('MG ROAD ↑   INDIRANAGAR →', 256, 114);
  roadSignCtx.fillStyle = '#cbd5e1';
  roadSignCtx.font = 'bold 18px sans-serif';
  roadSignCtx.fillText('ಬೆಂಗಳೂರು ಸಂಚಾರ ಪೊಲೀಸ್ · BTP', 256, 154);
  const kannadaRoadSign = track(finalizeTexture(roadSignC, maxAnisotropy, 1, 1, true));

  const [sbSignC, sbSignCtx] = makeCanvas(640, 192);
  sbSignCtx.fillStyle = '#075985';
  sbSignCtx.fillRect(0, 0, 640, 192);
  sbSignCtx.strokeStyle = '#f8fafc';
  sbSignCtx.lineWidth = 7;
  sbSignCtx.strokeRect(10, 10, 620, 172);
  sbSignCtx.fillStyle = '#ffffff';
  sbSignCtx.font = 'bold 28px sans-serif';
  sbSignCtx.textAlign = 'center';
  sbSignCtx.fillText('ಸಿಲ್ಕ್ ಬೋರ್ಡ್ ಜಂಕ್ಷನ್  ·  SILK BOARD FLYOVER', 320, 64);
  sbSignCtx.fillStyle = '#fde047';
  sbSignCtx.font = 'bold 24px sans-serif';
  sbSignCtx.fillText('↑ OUTER RING RD / HSR     → ELECTRONIC CITY', 320, 114);
  sbSignCtx.fillStyle = '#bae6fd';
  sbSignCtx.font = 'bold 17px sans-serif';
  sbSignCtx.fillText('BMRCL YELLOW & BLUE LINE INTERCHANGE · KEEP LANE', 320, 156);
  const silkBoardGantry = track(finalizeTexture(sbSignC, maxAnisotropy, 1, 1, true));

  // 12. Woven Denim, Cotton, Suit Wool, Street Shirt & Silk Saree Fabric Micro-Textures
  const [denC, denCtx] = makeCanvas(128, 128);
  denCtx.fillStyle = '#cbd5e1';
  denCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const diag = (x + y) % 6 === 0 ? 185 : 215;
      denCtx.fillStyle = `rgb(${diag},${diag + 4},${diag + 12})`;
      denCtx.fillRect(x, y, 2, 2);
    }
  }
  const denimFabric = track(finalizeTexture(denC, maxAnisotropy, 3, 3, true));

  const [cotC, cotCtx] = makeCanvas(128, 128);
  cotCtx.fillStyle = '#e5e7eb';
  cotCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 3) {
    cotCtx.fillStyle = 'rgba(0,0,0,0.045)';
    cotCtx.fillRect(0, y, 128, 1);
    cotCtx.fillRect(y, 0, 1, 128);
  }
  const cottonFabric = track(finalizeTexture(cotC, maxAnisotropy, 2, 2, true));

  const [woolC, woolCtx] = makeCanvas(128, 128);
  woolCtx.fillStyle = '#e2e8f0';
  woolCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) {
    woolCtx.fillStyle = 'rgba(15,23,42,0.06)';
    woolCtx.fillRect(x, 0, 2, 128);
  }
  const suitWoolFabric = track(finalizeTexture(woolC, maxAnisotropy, 3, 3, true));

  const [stC, stCtx] = makeCanvas(256, 256);
  stCtx.fillStyle = '#ffffff';
  stCtx.fillRect(0, 0, 256, 256);
  stCtx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 16; i++) {
    stCtx.beginPath();
    stCtx.arc((i * 47) % 240 + 8, (i * 73) % 240 + 8, 14, 0, Math.PI * 2);
    stCtx.fill();
  }
  stCtx.strokeStyle = 'rgba(0,0,0,0.12)';
  stCtx.lineWidth = 3;
  for (let y = 16; y < 256; y += 32) {
    stCtx.beginPath();
    stCtx.moveTo(0, y);
    stCtx.lineTo(256, y);
    stCtx.stroke();
  }
  const streetShirtFabric = track(finalizeTexture(stC, maxAnisotropy, 2, 2, true));

  const [sareeC, sareeCtx] = makeCanvas(256, 256);
  sareeCtx.fillStyle = '#ffffff';
  sareeCtx.fillRect(0, 0, 256, 256);
  sareeCtx.fillStyle = '#eab308';
  sareeCtx.fillRect(0, 212, 256, 44);
  sareeCtx.fillStyle = '#b45309';
  for (let x = 0; x < 256; x += 16) {
    sareeCtx.fillRect(x, 220, 8, 24);
  }
  const silkSareeFabric = track(finalizeTexture(sareeC, maxAnisotropy, 1, 1, true));
  const fabricNormal = track(buildNormalAndRoughnessMaps(denC, maxAnisotropy, 4, 4, 1.5, 0.8, 0.1).normal);

  // 13. Anisotropic Hair Strand Micro-Texture
  const [hairC, hairCtx] = makeCanvas(256, 256);
  hairCtx.fillStyle = '#d4d4d8';
  hairCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 2) {
    const lum = 155 + Math.floor(Math.sin(x * 0.45) * 35 + Math.random() * 28);
    hairCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
    hairCtx.fillRect(x, 0, 1.5, 256);
  }
  const hairStrandTexture = track(finalizeTexture(hairC, maxAnisotropy, 2, 1, true));

  // 14. 1024x1024 PBR Skin Maps (Albedo + Pore/Wrinkle Normal Map + T-Zone Roughness Map)
  const createSkinMaps = (
    baseHex: string,
    ageGroup: 'young' | 'middle' | 'elder',
    seed: number,
    hasStubbleShade = false
  ): SkinMaps => {
    const sz = 1024;
    const [sc, sctx] = makeCanvas(sz, sz);
    const [nc, nctx] = makeCanvas(sz, sz);
    const [rc, rctx] = makeCanvas(sz, sz);

    const col = new THREE.Color(baseHex);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);

    // Base Albedo
    sctx.fillStyle = `rgb(${r},${g},${b})`;
    sctx.fillRect(0, 0, sz, sz);

    // Base Neutral Normal (128, 128, 255)
    nctx.fillStyle = 'rgb(128,128,255)';
    nctx.fillRect(0, 0, sz, sz);

    // Base Skin Roughness (~0.52 = 133)
    rctx.fillStyle = 'rgb(138,138,138)';
    rctx.fillRect(0, 0, sz, sz);

    let rng = (seed * 9301 + 49297) % 233280;
    const rand = () => {
      rng = (rng * 9301 + 49297) % 233280;
      return rng / 233280;
    };

    // High-resolution skin pores & melanin micro-variation across albedo, normal & roughness
    for (let i = 0; i < 28000; i++) {
      const px = rand() * sz;
      const py = rand() * sz;
      const delta = Math.floor((rand() - 0.5) * 18);
      sctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r + delta))},${Math.max(
        0,
        Math.min(255, g + delta)
      )},${Math.max(0, Math.min(255, b + delta))})`;
      sctx.fillRect(px, py, 2, 2);

      // Subtle tangent normal pore dimple
      if (i % 2 === 0) {
        const nx = 128 + Math.floor((rand() - 0.5) * 44);
        const ny = 128 + Math.floor((rand() - 0.5) * 44);
        nctx.fillStyle = `rgb(${nx},${ny},235)`;
        nctx.fillRect(px, py, 2, 2);
      }

      // Micro-roughness pore sparkle variation
      if (i % 3 === 0) {
        const rv = 112 + Math.floor(rand() * 58);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(px, py, 2.5, 2.5);
      }
    }

    const addFlush = (cx: number, cy: number, rad: number, alpha: number) => {
      const fg = sctx.createRadialGradient(cx, cy, 8, cx, cy, rad);
      fg.addColorStop(0, `rgba(186, 66, 48, ${alpha})`);
      fg.addColorStop(1, 'rgba(186, 66, 48, 0)');
      sctx.fillStyle = fg;
      sctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    };
    // Micro-pores, melanin variation & subtle nasolabial/lip tint alignment
    addFlush(340, 580, 140, 0.25);
    addFlush(684, 580, 140, 0.25);
    addFlush(512, 520, 90, 0.2);

    // Dewy T-zone roughness contrast (forehead center, nose ridge, cheekbones slightly shinier)
    const addGlossZone = (cx: number, cy: number, rad: number, val: number) => {
      const gg = rctx.createRadialGradient(cx, cy, 6, cx, cy, rad);
      gg.addColorStop(0, `rgba(${val},${val},${val},0.72)`);
      gg.addColorStop(1, `rgba(${val},${val},${val},0)`);
      rctx.fillStyle = gg;
      rctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    };
    addGlossZone(512, 520, 75, 86);  // Nose bridge/tip
    addGlossZone(512, 340, 130, 95); // Forehead
    addGlossZone(350, 560, 80, 98);  // Left cheek
    addGlossZone(674, 560, 80, 98);  // Right cheek

    // Under-eye & orbital socket shading
    const addShadow = (cx: number, cy: number, rad: number, alpha: number) => {
      const sg = sctx.createRadialGradient(cx, cy, 6, cx, cy, rad);
      sg.addColorStop(0, `rgba(42, 22, 15, ${alpha})`);
      sg.addColorStop(1, 'rgba(42, 22, 15, 0)');
      sctx.fillStyle = sg;
      sctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    };
    addShadow(390, 450, 76, 0.2);
    addShadow(634, 450, 76, 0.2);

    // Subtle vermilion lip & nasolabial crease shadow alignment
    const lipGrad = sctx.createRadialGradient(512, 668, 12, 512, 668, 72);
    lipGrad.addColorStop(0, 'rgba(155, 62, 58, 0.28)');
    lipGrad.addColorStop(1, 'rgba(155, 62, 58, 0)');
    sctx.fillStyle = lipGrad;
    sctx.fillRect(430, 595, 164, 145);

    // Beard follicle stubble texture along lower jaw
    if (hasStubbleShade) {
      for (let i = 0; i < 4600; i++) {
        const fx = 250 + rand() * 524;
        const fy = 615 + rand() * 300;
        sctx.fillStyle = 'rgba(22, 16, 14, 0.26)';
        sctx.fillRect(fx, fy, 2.2, 3.0);
        nctx.fillStyle = 'rgb(142, 116, 232)';
        nctx.fillRect(fx, fy, 2.0, 2.5);
      }
    }

    // Natural skin imperfection / asymmetric mole
    sctx.fillStyle = 'rgba(54, 28, 18, 0.52)';
    sctx.beginPath();
    sctx.arc(316 + (seed % 70), 610 + (seed % 50), 3.6, 0, Math.PI * 2);
    sctx.fill();

    // Forehead & crow's feet wrinkles (Albedo + Normal crease!)
    const drawWrinkle = (x1: number, y1: number, cx: number, cy: number, x2: number, y2: number, alpha: number) => {
      sctx.strokeStyle = `rgba(54, 28, 18, ${alpha})`;
      sctx.lineWidth = ageGroup === 'elder' ? 3.2 : 2.1;
      sctx.beginPath();
      sctx.moveTo(x1, y1);
      sctx.quadraticCurveTo(cx, cy, x2, y2);
      sctx.stroke();

      nctx.strokeStyle = 'rgb(128, 90, 238)';
      nctx.lineWidth = 3.0;
      nctx.beginPath();
      nctx.moveTo(x1, y1);
      nctx.quadraticCurveTo(cx, cy, x2, y2);
      nctx.stroke();
    };

    if (ageGroup !== 'young') {
      const wAlpha = ageGroup === 'elder' ? 0.36 : 0.22;
      [270, 304, 336].forEach((fy) => {
        drawWrinkle(330, fy, 512, fy - 12, 694, fy, wAlpha);
      });
      [-1, 1].forEach((side) => {
        const ex = 512 + side * 190;
        for (let k = -1; k <= 1; k++) {
          drawWrinkle(ex, 440 + k * 14, ex + side * 18, 436 + k * 17, ex + side * 34, 434 + k * 20, wAlpha);
        }
      });
    }

    // Rig-owned textures (disposed via disposeHumanRig to avoid GPU memory leaks)
    const albedo = finalizeTexture(sc, maxAnisotropy, 1, 1, true);
    const normal = finalizeTexture(nc, maxAnisotropy, 1, 1, false);
    const roughness = finalizeTexture(rc, maxAnisotropy, 1, 1, false);
    albedo.wrapS = THREE.ClampToEdgeWrapping;
    albedo.wrapT = THREE.ClampToEdgeWrapping;
    normal.wrapS = THREE.ClampToEdgeWrapping;
    normal.wrapT = THREE.ClampToEdgeWrapping;
    roughness.wrapS = THREE.ClampToEdgeWrapping;
    roughness.wrapT = THREE.ClampToEdgeWrapping;

    return {
      albedo,
      normal,
      roughness,
      dispose: () => {
        albedo.dispose();
        normal.dispose();
        roughness.dispose();
      },
    };
  };

  const createSkinTexture = (
    baseHex: string,
    ageGroup: 'young' | 'middle' | 'elder',
    seed: number,
    hasStubbleShade = false
  ): THREE.CanvasTexture => createSkinMaps(baseHex, ageGroup, seed, hasStubbleShade).albedo;

  // 15. Detailed 256x256 Eye Iris Texture (Dark Limbal Ring + Radial Fibers + Pupil + Specular Catchlight)
  const createIrisTexture = (irisHex: number): THREE.CanvasTexture => {
    const [ic, ictx] = makeCanvas(256, 256);
    const col = new THREE.Color(irisHex);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);

    ictx.fillStyle = '#070709';
    ictx.fillRect(0, 0, 256, 256);
    ictx.fillStyle = `rgb(${r},${g},${b})`;
    ictx.beginPath();
    ictx.arc(128, 128, 108, 0, Math.PI * 2);
    ictx.fill();

    // Limbal ring gradient
    ictx.strokeStyle = 'rgba(10, 6, 4, 0.72)';
    ictx.lineWidth = 10;
    ictx.beginPath();
    ictx.arc(128, 128, 104, 0, Math.PI * 2);
    ictx.stroke();

    for (let a = 0; a < 110; a++) {
      const ang = (a / 110) * Math.PI * 2;
      ictx.strokeStyle = a % 2 === 0 ? 'rgba(255,215,170,0.26)' : 'rgba(15,10,8,0.34)';
      ictx.lineWidth = 2.2;
      ictx.beginPath();
      ictx.moveTo(128 + Math.cos(ang) * 34, 128 + Math.sin(ang) * 34);
      ictx.lineTo(128 + Math.cos(ang) * 100, 128 + Math.sin(ang) * 100);
      ictx.stroke();
    }
    ictx.fillStyle = '#030305';
    ictx.beginPath();
    ictx.arc(128, 128, 40, 0, Math.PI * 2);
    ictx.fill();
    ictx.fillStyle = 'rgba(255,255,255,0.92)';
    ictx.beginPath();
    ictx.arc(104, 100, 11, 0, Math.PI * 2);
    ictx.fill();

    return finalizeTexture(ic, 2, 1, 1, true);
  };

  return {
    asphalt,
    asphaltNormal,
    asphaltRoughness,
    asphaltHighway,
    asphaltSecondary,
    asphaltJunction,
    asphaltRamp,
    laneArrow,
    grass,
    terrainDetail,
    terrainNormal,
    foliageLeafTex,
    grassTuftTex,
    treeBarkNormal,
    sidewalk,
    sidewalkNormal,
    vidhanaGranite,
    commercialFacade,
    commercialFacadeAlt,
    commercialFacadeNormal,
    commercialEmissive,
    itGlassFacade,
    itGlassFacadeAlt,
    itGlassNormal,
    itGlassRoughness,
    itGlassEmissive,
    residentialFacade,
    residentialFacadeAlt,
    residentialFacadeNormal,
    residentialEmissive,
    plasterNormal,
    roofTileNormal,
    industrialCorrugated,
    industrialNormal,
    parkPath,
    marketAwning,
    metroConcrete,
    concreteNormal,
    bmtcStopSign,
    contactShadow,
    darshiniSign,
    metroSign,
    nammaMartSign,
    armorySign,
    villaSign,
    kannadaRoadSign,
    silkBoardGantry,
    denimFabric,
    cottonFabric,
    silkSareeFabric,
    suitWoolFabric,
    streetShirtFabric,
    fabricNormal,
    hairStrandTexture,
    createSkinTexture,
    createSkinMaps,
    createIrisTexture,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
