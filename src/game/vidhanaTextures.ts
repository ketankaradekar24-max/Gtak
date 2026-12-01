import * as THREE from 'three';

export interface VidhanaMaterialSet {
  graniteWall: THREE.MeshStandardMaterial;
  graniteTrim: THREE.MeshStandardMaterial;
  pinkGranite: THREE.MeshStandardMaterial;
  blackGranite: THREE.MeshStandardMaterial;
  marbleFoyer: THREE.MeshStandardMaterial;
  teakPanel: THREE.MeshStandardMaterial;
  assemblyGreen: THREE.MeshStandardMaterial;
  councilRed: THREE.MeshStandardMaterial;
  banquetStone: THREE.MeshStandardMaterial;
  goldGilt: THREE.MeshStandardMaterial;
  brassBronze: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
  interiorCeiling: THREE.MeshStandardMaterial;
  gardenTurf: THREE.MeshStandardMaterial;
  flowerBed: THREE.MeshStandardMaterial;
  hedgeGreen: THREE.MeshStandardMaterial;
  ironFence: THREE.MeshStandardMaterial;
  pavingStone: THREE.MeshStandardMaterial;
  fountainWater: THREE.MeshStandardMaterial;
  inscriptionBoard: THREE.MeshStandardMaterial;
  tricolourFlag: THREE.MeshStandardMaterial;
  warmGlowMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export function createVidhanaMaterialSet(): VidhanaMaterialSet {
  const textures: THREE.Texture[] = [];
  const mats: THREE.Material[] = [];
  const trackT = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackM = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  let seed = 54321;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1. Bengaluru Ashlar Granite Masonry (creamy warm grey-buff granite blocks with mortar seams)
  const [gC, gCtx] = makeCanvas(512, 512);
  gCtx.fillStyle = '#c8beab';
  gCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row++) {
    const y = row * 32;
    const off = (row % 2) * 32;
    for (let col = -1; col < 9; col++) {
      const x = col * 64 + off;
      const v = 188 + Math.floor((rand() - 0.5) * 24);
      gCtx.fillStyle = `rgb(${v + 8}, ${v}, ${v - 14})`;
      gCtx.fillRect(x + 1, y + 1, 62, 30);
    }
  }
  for (let i = 0; i < 9000; i++) {
    const shade = 140 + Math.floor(rand() * 80);
    gCtx.fillStyle = `rgba(${shade},${shade - 6},${shade - 15},0.18)`;
    gCtx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }
  const graniteTex = trackT(toTex(gC, 6, 3, true));

  // 2. Magadi Pink Granite Trim Texture
  const [pC, pCtx] = makeCanvas(256, 256);
  pCtx.fillStyle = '#c79e85';
  pCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    pCtx.fillStyle = rand() > 0.5 ? 'rgba(155,105,82,0.22)' : 'rgba(230,205,185,0.22)';
    pCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const pinkTex = trackT(toTex(pC, 4, 2, true));

  // 3. Foyer Geometric Inlaid Marble Floor
  const [mC, mCtx] = makeCanvas(512, 512);
  mCtx.fillStyle = '#ece6da';
  mCtx.fillRect(0, 0, 512, 512);
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const bx = gx * 128;
      const by = gy * 128;
      mCtx.strokeStyle = '#9b8568';
      mCtx.lineWidth = 4;
      mCtx.strokeRect(bx + 6, by + 6, 116, 116);
      mCtx.fillStyle = (gx + gy) % 2 === 0 ? '#dfd4bf' : '#d2c2a8';
      mCtx.fillRect(bx + 18, by + 18, 92, 92);
      mCtx.fillStyle = '#8b5e3c';
      mCtx.beginPath();
      mCtx.moveTo(bx + 64, by + 26);
      mCtx.lineTo(bx + 102, by + 64);
      mCtx.lineTo(bx + 64, by + 102);
      mCtx.lineTo(bx + 26, by + 64);
      mCtx.closePath();
      mCtx.fill();
    }
  }
  const marbleTex = trackT(toTex(mC, 5, 4, true));

  // 4. Carved Teak Wood Panelling
  const [tC, tCtx] = makeCanvas(256, 256);
  tCtx.fillStyle = '#5c3317';
  tCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 32) {
    tCtx.fillStyle = '#47250e';
    tCtx.fillRect(x, 0, 3, 256);
    tCtx.strokeStyle = '#7c4824';
    tCtx.lineWidth = 2;
    tCtx.strokeRect(x + 5, 10, 22, 236);
  }
  const teakTex = trackT(toTex(tC, 4, 2, true));

  // 5. Formal Garden Flower Bed (Marigold Gold, Crimson Rose, Lush Green)
  const [fC, fCtx] = makeCanvas(256, 256);
  fCtx.fillStyle = '#255c2e';
  fCtx.fillRect(0, 0, 256, 256);
  const flowerCols = ['#ef4444', '#f59e0b', '#facc15', '#fb7185', '#fde047'];
  for (let i = 0; i < 650; i++) {
    fCtx.fillStyle = flowerCols[Math.floor(rand() * flowerCols.length)];
    fCtx.beginPath();
    fCtx.arc(rand() * 256, rand() * 256, 2.5 + rand() * 2.5, 0, Math.PI * 2);
    fCtx.fill();
  }
  const flowerTex = trackT(toTex(fC, 4, 2, true));

  // 6. Stone Courtyard Paving
  const [pvC, pvCtx] = makeCanvas(256, 256);
  pvCtx.fillStyle = '#b4aa99';
  pvCtx.fillRect(0, 0, 256, 256);
  pvCtx.strokeStyle = '#8b8170';
  pvCtx.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      pvCtx.strokeRect(x + ((y / 32) % 2) * 16 - 16, y, 32, 32);
    }
  }
  const pavingTex = trackT(toTex(pvC, 8, 8, true));

  // 7. Historic Portico Inscription Board ("GOVERNMENT'S WORK IS GOD'S WORK")
  const [insC, insCtx] = makeCanvas(1024, 160);
  insCtx.fillStyle = '#d6cab6';
  insCtx.fillRect(0, 0, 1024, 160);
  insCtx.strokeStyle = '#8b6f47';
  insCtx.lineWidth = 10;
  insCtx.strokeRect(8, 8, 1008, 144);
  insCtx.fillStyle = '#291c0e';
  insCtx.font = 'bold 42px Georgia, serif';
  insCtx.textAlign = 'center';
  insCtx.textBaseline = 'middle';
  insCtx.fillText("GOVERNMENT'S WORK IS GOD'S WORK", 512, 62);
  insCtx.font = 'bold 30px Georgia, serif';
  insCtx.fillStyle = '#78350f';
  insCtx.fillText('ಸರ್ಕಾರದ ಕೆಲಸ ದೇವರ ಕೆಲಸ  |  VIDHANA SOUDHA', 512, 114);
  const insTex = trackT(toTex(insC, 1, 1, true));

  // 8. Indian National Tricolour Flag
  const [flC, flCtx] = makeCanvas(256, 160);
  flCtx.fillStyle = '#ff9933';
  flCtx.fillRect(0, 0, 256, 53);
  flCtx.fillStyle = '#ffffff';
  flCtx.fillRect(0, 53, 256, 54);
  flCtx.fillStyle = '#138808';
  flCtx.fillRect(0, 107, 256, 53);
  flCtx.strokeStyle = '#000080';
  flCtx.lineWidth = 3;
  flCtx.beginPath();
  flCtx.arc(128, 80, 20, 0, Math.PI * 2);
  flCtx.stroke();
  for (let s = 0; s < 12; s++) {
    const a = (s / 12) * Math.PI * 2;
    flCtx.beginPath();
    flCtx.moveTo(128, 80);
    flCtx.lineTo(128 + Math.cos(a) * 19, 80 + Math.sin(a) * 19);
    flCtx.stroke();
  }
  const flagTex = trackT(toTex(flC, 1, 1, true));

  const graniteWall = trackM(
    new THREE.MeshStandardMaterial({
      map: graniteTex,
      color: 0xe6dccb,
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  const graniteTrim = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xd4c7b0,
      roughness: 0.7,
      metalness: 0.06,
    })
  );
  const pinkGranite = trackM(
    new THREE.MeshStandardMaterial({
      map: pinkTex,
      color: 0xd8b4a0,
      roughness: 0.74,
      metalness: 0.05,
    })
  );
  const blackGranite = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x262930,
      roughness: 0.42,
      metalness: 0.14,
    })
  );
  const marbleFoyer = trackM(
    new THREE.MeshStandardMaterial({
      map: marbleTex,
      roughness: 0.34,
      metalness: 0.08,
    })
  );
  const teakPanel = trackM(
    new THREE.MeshStandardMaterial({
      map: teakTex,
      color: 0x8b4c24,
      roughness: 0.62,
      metalness: 0.05,
    })
  );
  const assemblyGreen = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x156839,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const councilRed = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.86,
      metalness: 0.03,
    })
  );
  const banquetStone = trackM(
    new THREE.MeshStandardMaterial({
      map: marbleTex,
      color: 0xede6da,
      roughness: 0.45,
      metalness: 0.06,
    })
  );
  const goldGilt = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x78350f,
      emissiveIntensity: 0.28,
      roughness: 0.24,
      metalness: 0.88,
    })
  );
  const brassBronze = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.36,
      metalness: 0.78,
    })
  );
  const windowGlass = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x1e3a4c,
      emissive: 0x334155,
      emissiveIntensity: 0.18,
      roughness: 0.18,
      metalness: 0.72,
    })
  );
  const interiorCeiling = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xf4efe6,
      roughness: 0.75,
      metalness: 0.04,
    })
  );
  const gardenTurf = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x2f7c42,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const flowerBed = trackM(
    new THREE.MeshStandardMaterial({
      map: flowerTex,
      roughness: 0.88,
      metalness: 0.0,
    })
  );
  const hedgeGreen = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x1e562b,
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  const ironFence = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x1c222b,
      roughness: 0.42,
      metalness: 0.76,
    })
  );
  const pavingStone = trackM(
    new THREE.MeshStandardMaterial({
      map: pavingTex,
      color: 0xc8bfb0,
      roughness: 0.82,
      metalness: 0.03,
    })
  );
  const fountainWater = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.14,
      metalness: 0.2,
      transparent: true,
      opacity: 0.86,
    })
  );
  const inscriptionBoard = trackM(
    new THREE.MeshStandardMaterial({
      map: insTex,
      roughness: 0.55,
      metalness: 0.08,
    })
  );
  const tricolourFlag = trackM(
    new THREE.MeshStandardMaterial({
      map: flagTex,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
    })
  );
  const warmGlowMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.1,
    })
  );

  return {
    graniteWall,
    graniteTrim,
    pinkGranite,
    blackGranite,
    marbleFoyer,
    teakPanel,
    assemblyGreen,
    councilRed,
    banquetStone,
    goldGilt,
    brassBronze,
    windowGlass,
    interiorCeiling,
    gardenTurf,
    flowerBed,
    hedgeGreen,
    ironFence,
    pavingStone,
    fountainWater,
    inscriptionBoard,
    tricolourFlag,
    warmGlowMat,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
