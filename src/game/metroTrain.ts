import * as THREE from 'three';
import { NpcArchetype, createArchetypeHuman, HumanRig, updateHumanAnimation } from './humans';
import { TextureBundle } from './textures';
import { BuildingCollider, LanguageId, MetroLineId, MetroTrainPhase } from './types';

// Exact 6-Coach Namma Metro (BMRCL) Formation: DMC - TC - MC - MC - TC - DMC
// Overall Length: 130.3 m | Coach Width: 2.88 m | Max Height: 3.88 m | Gauge: 1,435 mm (750V DC Third Rail)
export const NAMMA_METRO_SPECS = {
  overallLengthM: 130.3,
  coachWidthM: 2.88,
  maxHeightM: 3.88,
  trackGaugeM: 1.435,
  formation: ['DMC', 'TC', 'MC', 'MC', 'TC', 'DMC'] as const,
  carCentersX: [-53.25, -31.95, -10.65, 10.65, 31.95, 53.25] as const,
  gangwayCentersX: [-42.6, -21.3, 0, 21.3, 42.6] as const,
};

// 12 aligned platform doors across 6 coaches (each car center +/- 4.8 m)
export const METRO_DOOR_X = [
  -58.05, -48.45,
  -36.75, -27.15,
  -15.45, -5.85,
  5.85, 15.45,
  27.15, 36.75,
  48.45, 58.05,
] as const;

// 6 connected walkable riding coaches inside the coach simulation pocket
export const METRO_COACH_OFFSETS = [-45, -27, -9, 9, 27, 45] as const;

export function getActiveCoachIndex(pz: number): number {
  const relZ = pz - (-1200);
  if (relZ < -36) return 1;
  if (relZ < -18) return 2;
  if (relZ < 0) return 3;
  if (relZ < 18) return 4;
  if (relZ < 36) return 5;
  return 6;
}

export const METRO_LINE_HEX: Record<MetroLineId, string> = {
  purple: '#7546A8',
  green: '#168B4B',
  yellow: '#E8BD16',
  pink: '#E94E9B',
  blue: '#39A9DB',
};

export interface MetroConversationLine {
  id: string;
  speaker: string;
  kn: string;
  en: string;
  hi: string;
  ta: string;
  te: string;
}

export const METRO_PASSENGER_CONVERSATIONS: MetroConversationLine[] = [
  {
    id: 'conv_crowded',
    speaker: 'Commuter Ramesh',
    kn: 'ಇವತ್ತು ಮೆಟ್ರೋ ತುಂಬಾ ಜನ ಇದೆ.',
    en: 'Metro is very crowded today.',
    hi: 'आज मेट्रो में बहुत भीड़ है।',
    ta: 'இன்று மெட்ரோவில் கூட்டம் அதிகமாக உள்ளது.',
    te: 'ఈరోజు మెட்్రోలో చాలా రద్దీగా ఉంది.',
  },
  {
    id: 'conv_office',
    speaker: 'IT Engineer Ananya',
    kn: 'ಹೌದು, ಆಫೀಸ್ ಸಮಯ ಅಲ್ವಾ.',
    en: 'Yes, it is office rush hour.',
    hi: 'हाँ, ऑफिस का समय है ना।',
    ta: 'ஆம், அலுவலக நேரம் அல்லவா.',
    te: 'అవును, ఆఫీసు సమయం కదా.',
  },
  {
    id: 'conv_college',
    speaker: 'Student Karthik',
    kn: 'ನೀನು ಯಾವ ಕಾಲೇಜಿಗೆ ಹೋಗ್ತಿದ್ದೀಯ?',
    en: 'Which college are you going to?',
    hi: 'तुम किस कॉलेज जा रहे हो?',
    ta: 'நீங்கள் எந்த கல்லூரிக்குச் செல்கிறீர்கள்?',
    te: 'మీరు ఏ కాలేజీకి వెళుతున్నారు?',
  },
  {
    id: 'conv_mg_road',
    speaker: 'Student Kavya',
    kn: 'ನಾನು ಎಂಜಿ ರಸ್ತೆಗೆ ಹೋಗ್ತಿದ್ದೀನಿ.',
    en: 'I am going to MG Road.',
    hi: 'मैं एमजी रोड जा रही हूँ।',
    ta: 'நான் எம்.ஜி சாலைக்குச் செல்கிறேன்.',
    te: 'నేను ఎంజీ రోడ్డుకు వెళ్తున్నాను.',
  },
  {
    id: 'conv_pink_elevated',
    speaker: 'Senior Citizen Narayan',
    kn: 'ಪಿಂಕ್ ಲೈನ್ ಜಯದೇವ–ಕಲೆನ ಅಗ್ರಹಾರ ಎಲಿವೇಟೆಡ್ ತುಂಬಾ ಚೆನ್ನಾಗಿದೆ.',
    en: 'The new Pink Line elevated stretch from Jayadeva to Kalena Agrahara is super smooth.',
    hi: 'जयदेव से कलेना अग्रहारा तक नई पिंक लाइन एलिवेटेड बहुत शानदार है।',
    ta: 'ஜெயதேவ முதல் கலேனா அக்ரஹாரா வரை புதிய பிங்க் லைன் மிகவும் சிறப்பாக உள்ளது.',
    te: 'జయదేవ నుండి కలెన అగ్రహార వరకు కొత్త పింక్ లైన్ ఎలివేటెడ్ చాలా బాగుంది.',
  },
  {
    id: 'conv_way',
    speaker: 'Office Commuter Deepa',
    kn: 'ಸ್ವಲ್ಪ ದಾರಿ ಬಿಡಿ ಸರ್, ಮುಂದಿನ ಸ್ಟಾಪ್ ಜಯದೇವ ಇಂಟರ್‌ಚೇಂಜ್.',
    en: 'Please make a little way sir, next stop is Jayadeva Interchange.',
    hi: 'कृपया थोड़ा रास्ता दीजिए सर, अगला स्टॉप जयदेव इंटरचेंज है।',
    ta: 'கொஞ்சம் வழி விடுங்கள் சார், அடுத்த நிறுத்தம் ஜெயதேவா.',
    te: 'దయచేసి కొంచెం దారి ఇవ్వండి సర్, తదుపరి స్టాప్ జయదేవ.',
  },
];

export function formatMetroDialogue(entry: MetroConversationLine, lang: LanguageId): string {
  if (lang === 'kn') return `${entry.kn} (${entry.en})`;
  if (lang === 'hi') return `${entry.kn} · ${entry.hi}`;
  if (lang === 'ta') return `${entry.kn} · ${entry.ta}`;
  if (lang === 'te') return `${entry.kn} · ${entry.te}`;
  return `${entry.kn} — "${entry.en}"`;
}

export interface MetroCoachTrigger {
  id: 'leave_train' | 'train_seat' | 'hold_rail' | 'talk_passenger';
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface SixCoachTrainOptions {
  line: MetroLineId;
  cabStyle?: 'classic' | 'newgen';
  isTrialRun?: boolean;
  detailedDoors?: boolean;
  steelMat?: THREE.Material;
  darkMetalMat?: THREE.Material;
  glassMat?: THREE.Material;
}

export interface SixCoachTrainHandles {
  group: THREE.Group;
  cars: THREE.Group[];
  gangways: THREE.Group[];
  stripeMat: THREE.MeshStandardMaterial;
  cabinGlowMat: THREE.MeshStandardMaterial;
  headlightMats: THREE.MeshStandardMaterial[];
  taillightMats: THREE.MeshStandardMaterial[];
  slidingLeftDoors: THREE.Mesh[];
  slidingRightDoors: THREE.Mesh[];
  doorStatusMats: THREE.MeshStandardMaterial[];
  bogieWheels: THREE.Mesh[];
  setNightLights: (nightFactor: number) => void;
  updateLedHeader: (line: MetroLineId, destText: string, trainPhase: MetroTrainPhase, isTrialRun?: boolean) => void;
}

export interface PlatformTrainHandles extends SixCoachTrainHandles {}

const sharedShellMat = new THREE.MeshPhysicalMaterial({
  color: 0xe6ecf3,
  roughness: 0.2,
  metalness: 0.82,
  clearcoat: 0.92,
  clearcoatRoughness: 0.14,
});
const sharedRoofMat = new THREE.MeshStandardMaterial({
  color: 0xcfd8e3,
  roughness: 0.34,
  metalness: 0.68,
});
const sharedWindowBandMat = new THREE.MeshStandardMaterial({
  color: 0x0f172a,
  roughness: 0.24,
  metalness: 0.35,
});
const sharedRubberMat = new THREE.MeshStandardMaterial({
  color: 0x111827,
  roughness: 0.88,
});
const sharedSteelFallback = new THREE.MeshStandardMaterial({
  color: 0xcbd5e1,
  roughness: 0.28,
  metalness: 0.85,
});
const sharedDarkFallback = new THREE.MeshStandardMaterial({
  color: 0x1e293b,
  roughness: 0.48,
  metalness: 0.65,
});
const sharedGlassFallback = new THREE.MeshPhysicalMaterial({
  color: 0x1e293b,
  roughness: 0.08,
  metalness: 0.25,
  transparent: true,
  opacity: 0.56,
});

function createSideBrandedTexture(line: MetroLineId, isTrialRun: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 512, 128);
  const hex = METRO_LINE_HEX[line];
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillRect(0, 110, 512, 18);
  // Stylized Namma Metro double-knot emblem
  ctx.strokeStyle = line === 'yellow' ? '#eab308' : '#22c55e';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(64, 64, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = hex;
  ctx.beginPath();
  ctx.arc(82, 64, 20, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ನಮ್ಮ ಮೆಟ್ರೋ  ·  NAMMA METRO', 118, 56);
  ctx.fillStyle = isTrialRun ? '#38bdf8' : '#fde047';
  ctx.font = 'bold 19px monospace';
  ctx.fillText(
    isTrialRun
      ? 'TRIAL RUN – NO PASSENGERS · BLUE LINE'
      : `BMRCL ${line.toUpperCase()} LINE · 6-COACH BEML`,
    118,
    88
  );
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an authentic 130.3 m × 2.88 m × 3.88 m 6-coach Namma Metro trainset
 * (DMC - TC - MC - MC - TC - DMC) on 1,435 mm standard gauge with articulated
 * cars[] & gangways[] so it works seamlessly both in-station and on curved open-world viaducts.
 */
export function createSixCoachMetroTrain(opts: SixCoachTrainOptions): SixCoachTrainHandles {
  const group = new THREE.Group();
  const steelMat = opts.steelMat || sharedSteelFallback;
  const darkMetalMat = opts.darkMetalMat || sharedDarkFallback;
  const glassMat = opts.glassMat || sharedGlassFallback;
  const cabStyle =
    opts.cabStyle || (opts.line === 'purple' || opts.line === 'green' ? 'classic' : 'newgen');
  const isTrialRun = Boolean(opts.isTrialRun || opts.line === 'blue');
  const detailedDoors = opts.detailedDoors !== false;

  const lineColor = new THREE.Color(METRO_LINE_HEX[opts.line]);
  const stripeMat = new THREE.MeshStandardMaterial({
    color: lineColor,
    roughness: 0.28,
    metalness: 0.22,
  });
  const cabinGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });

  // Dynamic LED destination & line header
  const liveryCanvas = document.createElement('canvas');
  liveryCanvas.width = 512;
  liveryCanvas.height = 96;
  const liveryTex = new THREE.CanvasTexture(liveryCanvas);
  liveryTex.colorSpace = THREE.SRGBColorSpace;
  const liveryMat = new THREE.MeshStandardMaterial({
    map: liveryTex,
    emissive: 0xffffff,
    emissiveMap: liveryTex,
    emissiveIntensity: 0.5,
    roughness: 0.25,
  });

  const sideTex = createSideBrandedTexture(opts.line, isTrialRun);
  const sideBrandingMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    emissive: 0xffffff,
    emissiveMap: sideTex,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });

  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const taillightMats: THREE.MeshStandardMaterial[] = [];
  const slidingLeftDoors: THREE.Mesh[] = [];
  const slidingRightDoors: THREE.Mesh[] = [];
  const doorStatusMats: THREE.MeshStandardMaterial[] = [];
  const bogieWheels: THREE.Mesh[] = [];
  const cars: THREE.Group[] = [];
  const gangways: THREE.Group[] = [];

  // Exact 1,435 mm standard track gauge -> wheel rail center at +/- 0.7175 m
  const wheelHalfGauge = 0.72;

  NAMMA_METRO_SPECS.carCentersX.forEach((carX, carIdx) => {
    const formationType = NAMMA_METRO_SPECS.formation[carIdx];
    const isFrontDmc = carIdx === 5; // facing +X
    const isRearDmc = carIdx === 0;  // facing -X
    const isEndDmc = isFrontDmc || isRearDmc;
    const isMc = formationType === 'MC';

    const car = new THREE.Group();
    car.position.set(carX, 0, 0);

    // Body dimensions: 2.88 m wide × 3.88 m top above railhead
    // Intermediate car body = 20.1 m; DMC body base = 19.8 m + 2.15 m nose overhang (total trainset = 130.3 m)
    const bodyLen = isEndDmc ? 19.7 : 20.15;
    const w = NAMMA_METRO_SPECS.coachWidthM; // 2.88 m

    // Bogie suspension + underframe skirt (railhead at y=0; floor ~1.05m; roof ~3.68m; HVAC ~3.88m)
    const underFrame = new THREE.Mesh(new THREE.BoxGeometry(bodyLen, 0.58, w - 0.08), darkMetalMat);
    underFrame.position.y = 0.76;

    // Underbody traction equipment / battery boxes
    for (const ux of [-3.4, 0, 3.4]) {
      const equip = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.44, w - 0.36), darkMetalMat);
      equip.position.set(ux, 0.52, 0);
      car.add(equip);
    }

    // Brushed stainless-steel lower skirt & waist
    const lowerSide = new THREE.Mesh(new THREE.BoxGeometry(bodyLen, 0.74, w), sharedShellMat);
    lowerSide.position.y = 1.42;

    // Signature Namma Metro horizontal corridor accent stripe (lower waist)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(bodyLen + 0.04, 0.28, w + 0.03), stripeMat);
    stripe.position.y = 1.32;

    // Continuous dark tinted window band mask
    const windowMask = new THREE.Mesh(new THREE.BoxGeometry(bodyLen + 0.02, 1.18, w - 0.02), sharedWindowBandMat);
    windowMask.position.y = 2.38;

    // Upper stainless header & rounded roof crown
    const upperHeader = new THREE.Mesh(new THREE.BoxGeometry(bodyLen, 0.42, w), sharedShellMat);
    upperHeader.position.y = 3.18;
    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(bodyLen - 0.3, 0.24, w - 0.34), sharedRoofMat);
    roofDeck.position.y = 3.5;

    // Rooftop HVAC low-profile twin units (max height 3.88 m)
    [-4.8, 4.8].forEach((hx) => {
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.26, 1.88), steelMat);
      hvac.position.set(hx, 3.75, 0);
      const grille = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 1.4), darkMetalMat);
      grille.position.set(hx, 3.88, 0);
      car.add(hvac, grille);
    });
    if (isMc) {
      // MC car center roof VVVF / braking resistor cowling
      const mcUnit = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 1.5), steelMat);
      mcUnit.position.set(0, 3.72, 0);
      car.add(mcUnit);
    }

    // Warm glowing cabin core visible behind panoramic windows
    const cabinGlow = new THREE.Mesh(new THREE.BoxGeometry(bodyLen - 1.2, 1.06, w - 0.45), cabinGlowMat);
    cabinGlow.position.y = 2.36;

    // Glass window strip on both sides
    const glassSideL = new THREE.Mesh(new THREE.BoxGeometry(bodyLen - 1.0, 1.04, 0.06), glassMat);
    glassSideL.position.set(0, 2.38, -w * 0.5 + 0.02);
    const glassSideR = glassSideL.clone();
    glassSideR.position.z = w * 0.5 - 0.02;

    // Side Namma Metro logo & LED display plate
    const sideSignF = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.38), sideBrandingMat);
    sideSignF.position.set(0, 1.62, w * 0.5 + 0.022);
    const sideSignB = sideSignF.clone();
    sideSignB.position.z = -w * 0.5 - 0.022;
    sideSignB.rotation.y = Math.PI;

    car.add(
      underFrame,
      lowerSide,
      stripe,
      windowMask,
      upperHeader,
      roofDeck,
      cabinGlow,
      glassSideL,
      glassSideR,
      sideSignF,
      sideSignB
    );

    // Side Stainless Window Mullions & Door Pockets (4 door bays per side -> 2 doors facing platform at +/-4.8)
    for (let px = -7.6; px <= 7.6; px += 2.2) {
      if (Math.abs(Math.abs(px) - 4.8) < 1.05) continue;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.2, w + 0.02), sharedShellMat);
      pillar.position.set(px, 2.38, 0);
      car.add(pillar);
    }

    // Platform-facing (+Z) & Far-side (-Z) metallic double passenger doors
    [-4.8, 4.8].forEach((dx) => {
      // Far side (-Z) static metallic doors
      const farDoor = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.15, 0.08), steelMat);
      farDoor.position.set(dx, 2.12, -w * 0.5 + 0.01);
      car.add(farDoor);

      if (detailedDoors) {
        const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.05, 2.24, 0.08), darkMetalMat);
        doorFrame.position.set(dx, 2.12, w * 0.5 - 0.01);
        car.add(doorFrame);

        const dL = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.1, 0.09), steelMat);
        dL.position.set(dx - 0.45, 2.1, w * 0.5 + 0.02);
        dL.userData.baseX = dx - 0.45;
        const dWinL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.94, 0.11), glassMat);
        dWinL.position.set(0, 0.34, 0);
        dL.add(dWinL);

        const dR = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.1, 0.09), steelMat);
        dR.position.set(dx + 0.45, 2.1, w * 0.5 + 0.02);
        dR.userData.baseX = dx + 0.45;
        dR.add(dWinL.clone());

        const statusMat = new THREE.MeshStandardMaterial({
          color: 0x22c55e,
          emissive: 0x22c55e,
          emissiveIntensity: 0.95,
        });
        const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.1), statusMat);
        statusLed.position.set(dx, 3.24, w * 0.5 + 0.03);

        car.add(dL, dR, statusLed);
        slidingLeftDoors.push(dL);
        slidingRightDoors.push(dR);
        doorStatusMats.push(statusMat);
      } else {
        const doorPlate = new THREE.Mesh(new THREE.BoxGeometry(1.86, 2.14, 0.08), steelMat);
        doorPlate.position.set(dx, 2.1, w * 0.5 + 0.02);
        const winL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.92, 0.1), sharedWindowBandMat);
        winL.position.set(-0.42, 0.32, 0);
        const winR = winL.clone();
        winR.position.x = 0.42;
        doorPlate.add(winL, winR);
        car.add(doorPlate);
      }
    });

    // Dual Bogies on 1,435 mm gauge + third-rail collector shoes
    [-6.6, 6.6].forEach((bx) => {
      const bogieFrame = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.32, 1.85), darkMetalMat);
      bogieFrame.position.set(bx, 0.36, 0);
      car.add(bogieFrame);

      // 750V DC third-rail collector shoe beam on outer side
      if (formationType === 'DMC' || formationType === 'MC') {
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.24), darkMetalMat);
        shoe.position.set(bx, 0.22, 1.06);
        car.add(shoe);
      }

      [-0.92, 0.92].forEach((wx) => {
        for (const wz of [-wheelHalfGauge, wheelHalfGauge]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.16, 14), steelMat);
          wheel.rotation.x = Math.PI * 0.5;
          wheel.position.set(bx + wx, 0.41, wz);
          car.add(wheel);
          bogieWheels.push(wheel);
        }
      });
    });

    // Authentic BEML Aerodynamic Cab Noses (Classic Rounded vs New-Gen Angular) on End DMCs
    if (isEndDmc) {
      const signX = isFrontDmc ? 1 : -1;
      const noseBaseX = signX * (bodyLen * 0.5); // +/- 9.85 m -> extends +2.05 m to +/-11.9 m (total = 130.3 m)

      const cabApron = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.92, w - 0.12), sharedShellMat);
      cabApron.position.set(noseBaseX + signX * 0.72, 1.18, 0);

      // Painted wraparound corridor color cowl around front fascia (matches BEML reference photo!)
      const cabColorRing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.38, w - 0.16), stripeMat);
      cabColorRing.position.set(noseBaseX + signX * 0.58, 2.14, 0);
      cabColorRing.rotation.z = -signX * (cabStyle === 'newgen' ? 0.24 : 0.16);

      const cabBlackMask = new THREE.Mesh(new THREE.BoxGeometry(1.38, 2.14, w - 0.48), sharedWindowBandMat);
      cabBlackMask.position.set(noseBaseX + signX * 0.72, 2.18, 0);
      cabBlackMask.rotation.z = -signX * (cabStyle === 'newgen' ? 0.24 : 0.16);

      const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.16, w - 0.64), glassMat);
      windshield.position.set(noseBaseX + signX * 1.24, 2.45, 0);
      windshield.rotation.z = -signX * (cabStyle === 'newgen' ? 0.24 : 0.16);

      const roofSlope = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.34, w - 0.32), sharedRoofMat);
      roofSlope.position.set(noseBaseX + signX * 0.62, 3.38, 0);
      roofSlope.rotation.z = -signX * 0.18;

      const destHeader = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 1.85), liveryMat);
      destHeader.position.set(noseBaseX + signX * 1.15, 3.08, 0);
      destHeader.rotation.y = signX > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;

      // Front chin bumper & Scharfenberg automatic coupler
      const frontChin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, w - 0.24), sharedShellMat);
      frontChin.position.set(noseBaseX + signX * 0.92, 0.88, 0);
      const couplerHead = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.3, 0.44), darkMetalMat);
      couplerHead.position.set(noseBaseX + signX * 1.72, 0.58, 0);
      const obstacleDeflector = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.26, 2.15), darkMetalMat);
      obstacleDeflector.position.set(noseBaseX + signX * 1.38, 0.36, 0);

      // Headlights & Red Taillights
      const hlMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: cabStyle === 'classic' ? 0xfef08a : 0xe0f2fe,
        emissiveIntensity: 1.8,
      });
      headlightMats.push(hlMat);
      const tlMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 1.25,
      });
      taillightMats.push(tlMat);

      if (cabStyle === 'classic') {
        // Rounded twin circular warm lights (Purple / Green BEML stock)
        for (const sz of [-0.74, 0.74]) {
          const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 12), hlMat);
          hl.rotation.z = Math.PI * 0.5;
          hl.position.set(noseBaseX + signX * 1.48, 1.36, sz);
          car.add(hl);
        }
      } else {
        // Sharp diagonal V-LED clusters (Pink / Blue / Yellow BEML New-Gen stock)
        for (const sz of [-0.78, 0.78]) {
          const vLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.58), hlMat);
          vLed.position.set(noseBaseX + signX * 1.46, 1.42, sz);
          vLed.rotation.x = sz > 0 ? 0.34 : -0.34;
          car.add(vLed);
        }
      }

      const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.28), tlMat);
      tailL.position.set(noseBaseX + signX * 1.48, 1.18, -0.92);
      const tailR = tailL.clone();
      tailR.position.z = 0.92;

      car.add(
        cabApron,
        cabColorRing,
        cabBlackMask,
        windshield,
        roofSlope,
        destHeader,
        frontChin,
        couplerHead,
        obstacleDeflector,
        tailL,
        tailR
      );
    }

    group.add(car);
    cars.push(car);
  });

  // 5 Articulated Inter-Car Accordion Gangways + Semi-Permanent Couplers
  NAMMA_METRO_SPECS.gangwayCentersX.forEach((gx) => {
    const gw = new THREE.Group();
    gw.position.set(gx, 0, 0);
    const bellows = new THREE.Mesh(new THREE.BoxGeometry(1.22, 2.72, 2.28), sharedRubberMat);
    bellows.position.y = 2.08;
    const ribA = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.78, 2.34), darkMetalMat);
    ribA.position.set(-0.32, 2.08, 0);
    const ribB = ribA.clone();
    ribB.position.x = 0.32;
    const couplerBar = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 0.34), darkMetalMat);
    couplerBar.position.y = 0.65;
    gw.add(bellows, ribA, ribB, couplerBar);
    group.add(gw);
    gangways.push(gw);
  });

  const setNightLights = (nightFactor: number) => {
    const nf = THREE.MathUtils.clamp(nightFactor, 0, 1);
    cabinGlowMat.emissiveIntensity = 0.38 + nf * 0.95;
    const hlBoost = 1.15 + nf * 2.1;
    headlightMats.forEach((m) => (m.emissiveIntensity = hlBoost));
    taillightMats.forEach((m) => (m.emissiveIntensity = 0.8 + nf * 1.1));
  };

  let lastKey = '';
  const updateLedHeader = (
    line: MetroLineId,
    destText: string,
    trainPhase: MetroTrainPhase,
    trial = isTrialRun
  ) => {
    const key = `${line}|${destText}|${trainPhase}|${trial}`;
    if (key === lastKey) return;
    lastKey = key;

    const hex = METRO_LINE_HEX[line];
    const ctx = liveryCanvas.getContext('2d')!;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 512, 16);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 23px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ನಮ್ಮ ಮೆಟ್ರೋ  ·  NAMMA METRO', 256, 44);
    ctx.fillStyle = trial ? '#38bdf8' : trainPhase === 'boarding' ? '#4ade80' : '#f8fafc';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(
      trial
        ? 'TRIAL RUN – NO PASSENGERS'
        : `${line.toUpperCase()} → ${destText.slice(0, 22).toUpperCase()}`,
      256,
      78
    );
    liveryTex.needsUpdate = true;
  };

  updateLedHeader(opts.line, opts.line === 'blue' ? 'KIA AIRPORT TRIAL' : 'NAMMA METRO', 'boarding', isTrialRun);

  return {
    group,
    cars,
    gangways,
    stripeMat,
    cabinGlowMat,
    headlightMats,
    taillightMats,
    slidingLeftDoors,
    slidingRightDoors,
    doorStatusMats,
    bogieWheels,
    setNightLights,
    updateLedHeader,
  };
}

export function buildDetailedPlatformTrain(
  steelMat: THREE.Material,
  darkMetalMat: THREE.Material,
  glassMat: THREE.Material
): PlatformTrainHandles {
  return createSixCoachMetroTrain({
    line: 'purple',
    cabStyle: 'classic',
    isTrialRun: false,
    detailedDoors: true,
    steelMat,
    darkMetalMat,
    glassMat,
  });
}

export interface CoachPassengerState {
  id: string;
  archetype: NpcArchetype;
  speaker: string;
  mode: 'sit' | 'stand_strap' | 'stand_door';
  homeX: number;
  homeY: number;
  homeZ: number;
  rotY: number;
  phase: number;
  conversationIdx: number;
  talkTimer: number;
  rig?: HumanRig;
}

export interface WalkableMetroCoachHandles {
  trainX: number;
  trainY: number;
  trainZ: number;
  coachCount: number;
  passengerCount: number;
  colliders: BuildingCollider[];
  triggers: MetroCoachTrigger[];
  passengers: CoachPassengerState[];
  interactNearestPassenger: (
    px: number,
    pz: number,
    lang: LanguageId
  ) => { speaker: string; text: string; passengerId: string } | null;
  getNearestPassengerPrompt: (px: number, pz: number) => string | null;
  update: (params: {
    dt: number;
    elapsed: number;
    isRiding: boolean;
    isArrived: boolean;
    trainSpeedKmh: number;
    coachDoorOpen: number;
    line: MetroLineId;
    destinationName: string;
    nextStopText: string;
    stopsRemaining: number;
    rideProgress: number;
  }) => void;
}

export function buildWalkableMetroCoach(
  group: THREE.Group,
  steelMat: THREE.Material,
  darkMetalMat: THREE.Material,
  _graniteMat: THREE.Material,
  wallMat: THREE.Material,
  glassMat: THREE.Material,
  ledBoardMat: THREE.Material,
  textures?: TextureBundle
): WalkableMetroCoachHandles {
  const trainX = 300;
  const trainY = -140;
  const trainZ = -1200;

  const coachGroup = new THREE.Group();
  group.add(coachGroup);

  const floorRibMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72, metalness: 0.14 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.08 });
  const seatBlueMat = new THREE.MeshStandardMaterial({ color: 0x6d28d9, roughness: 0.48 }); // Namma Metro stainless/purple-slate cushion
  const seatPriorityMat = new THREE.MeshStandardMaterial({ color: 0xdb2777, roughness: 0.44 });
  const yellowStrapMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
  const gangwayRubberMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const emergencyRedMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });

  // Dynamic Bilingual LED Route Progress Strip & Bengaluru Ad Posters
  const routeLedCanvas = document.createElement('canvas');
  routeLedCanvas.width = 512;
  routeLedCanvas.height = 96;
  const routeLedTex = new THREE.CanvasTexture(routeLedCanvas);
  routeLedTex.colorSpace = THREE.SRGBColorSpace;
  const routeLedMat = new THREE.MeshStandardMaterial({
    map: routeLedTex,
    emissive: 0xffffff,
    emissiveMap: routeLedTex,
    emissiveIntensity: 0.75,
  });

  const adCanvas = document.createElement('canvas');
  adCanvas.width = 256;
  adCanvas.height = 96;
  const adCtx = adCanvas.getContext('2d')!;
  adCtx.fillStyle = '#7c2d12';
  adCtx.fillRect(0, 0, 256, 96);
  adCtx.strokeStyle = '#facc15';
  adCtx.lineWidth = 4;
  adCtx.strokeRect(4, 4, 248, 88);
  adCtx.fillStyle = '#fef08a';
  adCtx.font = 'bold 20px sans-serif';
  adCtx.textAlign = 'center';
  adCtx.fillText('ಕಾವೇರಿ ಫಿಲ್ಟರ್ ಕಾಫಿ', 128, 42);
  adCtx.fillStyle = '#ffffff';
  adCtx.font = '14px sans-serif';
  adCtx.fillText('NAMMA BENGALURU HERITAGE', 128, 72);
  const adTex = new THREE.CanvasTexture(adCanvas);
  adTex.colorSpace = THREE.SRGBColorSpace;
  const adMat = new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.4 });

  const doorPanels: Array<{ left: THREE.Mesh; right: THREE.Mesh; baseZ: number }> = [];
  const hangingStraps: Array<{ mesh: THREE.Mesh; baseRot: number; phase: number }> = [];
  const triggers: MetroCoachTrigger[] = [];

  const makeBench = (x: number, z: number, len: number, priority = false) => {
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.48, len),
      priority ? seatPriorityMat : seatBlueMat
    );
    b.position.set(x, trainY + 0.28, z);
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.58, len),
      priority ? seatPriorityMat : seatBlueMat
    );
    back.position.set(x + (x > trainX ? 0.34 : -0.34), trainY + 0.72, z);
    coachGroup.add(b, back);
  };

  // Build ALL 6 Connected Walkable Coaches (DMC-TC-MC-MC-TC-DMC at Z offsets [-45, -27, -9, +9, +27, +45])
  METRO_COACH_OFFSETS.forEach((offsetZ, cIdx) => {
    const cz = trainZ + offsetZ;
    const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.32, 16.6), floorRibMat);
    cabinFloor.position.set(trainX, trainY - 0.16, cz);
    const centerTactile = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 16.0), yellowStrapMat);
    centerTactile.position.set(trainX, trainY + 0.01, cz);
    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.3, 16.6), ceilingMat);
    cabinRoof.position.set(trainX, trainY + 3.28, cz);
    coachGroup.add(cabinFloor, centerTactile, cabinRoof);

    // Recessed LED light strips & AC diffuser grilles
    [-4.5, 4.5].forEach((lz) => {
      const ledStripL = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.06, 4.6),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf8fafc, emissiveIntensity: 1.25 })
      );
      ledStripL.position.set(trainX - 0.95, trainY + 3.1, cz + lz);
      const ledStripR = ledStripL.clone();
      ledStripR.position.x = trainX + 0.95;
      const acVent = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.07, 2.2), darkMetalMat);
      acVent.position.set(trainX, trainY + 3.12, cz + lz);
      coachGroup.add(ledStripL, ledStripR, acVent);
    });

    // Side Walls + Panoramic Windows + 2 Door Portals per Coach at cz - 4.2 and cz + 4.2
    [-2.16, 2.16].forEach((ox) => {
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.04, 16.6), wallMat);
      lower.position.set(trainX + ox, trainY + 0.52, cz);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 16.6), wallMat);
      upper.position.set(trainX + ox, trainY + 2.9, cz);
      coachGroup.add(lower, upper);

      const winSegments: Array<[number, number]> =
        ox < 0
          ? [
              [-6.6, 2.4],
              [0, 5.8],
              [6.6, 2.4],
            ]
          : [[0, 15.6]];
      winSegments.forEach(([wz, len]) => {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.54, len), glassMat);
        glass.position.set(trainX + ox, trainY + 1.82, cz + wz);
        coachGroup.add(glass);
      });

      for (let mz = -7.0; mz <= 7.0; mz += 2.35) {
        if (ox < 0 && (Math.abs(mz + 4.2) < 1.15 || Math.abs(mz - 4.2) < 1.15)) continue;
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.6, 0.24), steelMat);
        mullion.position.set(trainX + ox, trainY + 1.82, cz + mz);
        coachGroup.add(mullion);
      }
    });

    // Bi-parting Coach Doors on left boarding side (cz - 4.2, cz + 4.2)
    [-4.2, 4.2].forEach((dz) => {
      const dL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.38, 1.1), steelMat);
      dL.position.set(trainX - 2.12, trainY + 1.24, cz + dz - 0.55);
      const dR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.38, 1.1), steelMat);
      dR.position.set(trainX - 2.12, trainY + 1.24, cz + dz + 0.55);
      const dGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.72), glassMat);
      dGlassL.position.set(0, 0.35, 0);
      dL.add(dGlassL);
      const dGlassR = dGlassL.clone();
      dR.add(dGlassR);
      coachGroup.add(dL, dR);
      doorPanels.push({ left: dL, right: dR, baseZ: cz + dz });

      triggers.push({
        id: 'leave_train',
        label: 'Alight Metro Train [F]',
        x: trainX - 1.4,
        y: trainY,
        z: cz + dz,
        radius: 3.1,
      });
    });

    // Cushioned Priority (DMC Women/Senior) & General Longitudinal Benches
    makeBench(trainX - 1.56, cz - 6.7, 2.5, cIdx === 0 || cIdx === 5);
    makeBench(trainX - 1.56, cz, 5.4, false);
    makeBench(trainX - 1.56, cz + 6.7, 2.5, false);
    makeBench(trainX + 1.56, cz - 6.7, 2.5, cIdx === 0 || cIdx === 5);
    makeBench(trainX + 1.56, cz, 5.4, false);
    makeBench(trainX + 1.56, cz + 6.7, 2.5, false);

    // Overhead Handrail Bars, Swaying Straps & Vertical Stanchion Poles
    [-1.08, 1.08].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 15.6, 8), steelMat);
      rail.rotation.x = Math.PI * 0.5;
      rail.position.set(trainX + rx, trainY + 2.26, cz);
      coachGroup.add(rail);
      for (let sz = -6.2; sz <= 6.2; sz += 2.4) {
        const strap = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 6, 12), yellowStrapMat);
        strap.position.set(trainX + rx, trainY + 2.04, cz + sz);
        coachGroup.add(strap);
        hangingStraps.push({ mesh: strap, baseRot: 0, phase: (offsetZ + sz) * 0.4 + rx });
      }
    });
    [-4.8, 0, 4.8].forEach((pz) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 3.1, 8), steelMat);
      pole.position.set(trainX, trainY + 1.55, cz + pz);
      coachGroup.add(pole);
    });

    // Emergency Stop Handle, Dynamic Route Strip, Ad Panel & Lighting
    const emergencyBox = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.32), emergencyRedMat);
    emergencyBox.position.set(trainX - 1.98, trainY + 1.65, cz - 2.6);
    const sideRouteStrip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 3.8), routeLedMat);
    sideRouteStrip.position.set(trainX + 2.04, trainY + 2.68, cz);
    const adPanel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 2.2), adMat);
    adPanel.position.set(trainX - 2.02, trainY + 2.68, cz);
    const coachLight = new THREE.PointLight(0xfef9c3, 2.1, 22);
    coachLight.position.set(trainX, trainY + 2.85, cz);
    coachGroup.add(emergencyBox, sideRouteStrip, adPanel, coachLight);

    triggers.push(
      { id: 'train_seat', label: 'Sit / Stand in Metro Seat [F]', x: trainX + 1.25, y: trainY, z: cz - 0.8, radius: 2.3 },
      { id: 'train_seat', label: 'Sit / Stand in Metro Seat [F]', x: trainX - 1.25, y: trainY, z: cz + 0.8, radius: 2.3 },
      { id: 'hold_rail', label: 'Hold Overhead Handrail [F]', x: trainX, y: trainY, z: cz, radius: 2.1 }
    );
  });

  // 5 Walkable Open Accordion Gangway Tunnels linking all 6 coaches at Z offsets [-36, -18, 0, +18, +36]
  [-36, -18, 0, 18, 36].forEach((gzRel) => {
    const gz = trainZ + gzRel;
    const gFloor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, 1.5), floorRibMat);
    gFloor.position.set(trainX, trainY - 0.15, gz);
    const gRoof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 1.5), gangwayRubberMat);
    gRoof.position.set(trainX, trainY + 2.85, gz);
    const gWallL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.9, 1.5), gangwayRubberMat);
    gWallL.position.set(trainX - 1.25, trainY + 1.45, gz);
    const gWallR = gWallL.clone();
    gWallR.position.set(trainX + 1.25, trainY + 1.45, gz);
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(1.0, 3.3, 0.35), wallMat);
    trimL.position.set(trainX - 1.72, trainY + 1.65, gz);
    const trimR = trimL.clone();
    trimR.position.set(trainX + 1.72, trainY + 1.65, gz);
    coachGroup.add(gFloor, gRoof, gWallL, gWallR, trimL, trimR);
  });

  // Front Operator Cab Bulkhead (trainZ - 53.3) & Rear Cab Bulkhead (trainZ + 53.3)
  const frontCab = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.3, 0.42), wallMat);
  frontCab.position.set(trainX, trainY + 1.65, trainZ - 53.3);
  const cabWindow = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.46), glassMat);
  cabWindow.position.set(trainX, trainY + 1.85, trainZ - 53.3);
  const frontRouteStrip = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.52, 0.12), ledBoardMat);
  frontRouteStrip.position.set(trainX, trainY + 2.66, trainZ - 53.02);
  const cctvDome = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), darkMetalMat);
  cctvDome.position.set(trainX, trainY + 3.08, trainZ - 52.2);
  const rearCab = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.3, 0.42), wallMat);
  rearCab.position.set(trainX, trainY + 1.65, trainZ + 53.3);
  coachGroup.add(frontCab, cabWindow, frontRouteStrip, cctvDome, rearCab);

  // Exterior Scrolling Bengaluru Skyline, Elevated Viaduct Piers & Trees outside windows
  const scrollingScenery = new THREE.Group();
  const concretePierMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
  for (let i = -24; i <= 24; i++) {
    const zPos = trainZ + i * 7.5;
    const viaductPillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 11, 0.85), concretePierMat);
    viaductPillar.position.set(trainX - 6.6, trainY + 1.0, zPos);
    const treeCrown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.4, 0), foliageMat);
    treeCrown.position.set(trainX + 8.5, trainY + 0.5, zPos + 2.5);
    const towerL = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 18 + ((Math.abs(i) * 5) % 14), 4.6),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: i % 2 === 0 ? 0xf59e0b : 0x38bdf8,
        emissiveIntensity: 0.42,
      })
    );
    towerL.position.set(trainX - 18, trainY + 2.5, zPos);
    const towerR = towerL.clone();
    towerR.position.set(trainX + 18, trainY + 2.5, zPos + 3.5);
    scrollingScenery.add(viaductPillar, treeCrown, towerL, towerR);
  }
  coachGroup.add(scrollingScenery);

  // 22 Distinct Animated Metro Coach Passengers Distributed Across All 6 Coaches
  const passengerSpecs: Array<{
    id: string;
    arch: NpcArchetype;
    speaker: string;
    mode: 'sit' | 'stand_strap' | 'stand_door';
    x: number;
    z: number;
    rotY: number;
    convIdx: number;
  }> = [
    // Coach 1 (-45) DMC
    { id: 'mpax_1', arch: 'kurta_citizen', speaker: 'Commuter Ramesh', mode: 'sit', x: trainX - 1.48, z: trainZ - 51.4, rotY: Math.PI * 0.5, convIdx: 0 },
    { id: 'mpax_2', arch: 'saree_woman', speaker: 'Senior Rider Kamala', mode: 'sit', x: trainX + 1.48, z: trainZ - 51.2, rotY: -Math.PI * 0.5, convIdx: 4 },
    { id: 'mpax_3', arch: 'student', speaker: 'Student Karthik', mode: 'stand_strap', x: trainX - 0.72, z: trainZ - 44.5, rotY: 0.2, convIdx: 2 },
    // Coach 2 (-27) TC
    { id: 'mpax_4', arch: 'it_pro', speaker: 'Techie Meera', mode: 'sit', x: trainX + 1.48, z: trainZ - 32.2, rotY: -Math.PI * 0.5, convIdx: 1 },
    { id: 'mpax_5', arch: 'it_pro', speaker: 'IT Engineer Ananya', mode: 'sit', x: trainX + 1.48, z: trainZ - 26.4, rotY: -Math.PI * 0.5, convIdx: 1 },
    { id: 'mpax_6', arch: 'saree_woman', speaker: 'Student Kavya', mode: 'sit', x: trainX - 1.48, z: trainZ - 23.2, rotY: Math.PI * 0.5, convIdx: 3 },
    // Coach 3 (-9) MC - Spawn Coach
    { id: 'mpax_7', arch: 'elder', speaker: 'Senior Citizen Narayan', mode: 'sit', x: trainX + 1.48, z: trainZ - 14.2, rotY: -Math.PI * 0.5, convIdx: 4 },
    { id: 'mpax_8', arch: 'student', speaker: 'College Rider Vivek', mode: 'stand_door', x: trainX - 0.85, z: trainZ - 8.2, rotY: 2.8, convIdx: 2 },
    { id: 'mpax_9', arch: 'vendor', speaker: 'Trader Manjunath', mode: 'sit', x: trainX - 1.48, z: trainZ - 4.4, rotY: Math.PI * 0.5, convIdx: 0 },
    // Coach 4 (+9) MC
    { id: 'mpax_10', arch: 'it_pro', speaker: 'Office Commuter Deepa', mode: 'stand_strap', x: trainX + 0.72, z: trainZ + 5.5, rotY: -0.35, convIdx: 5 },
    { id: 'mpax_11', arch: 'saree_woman', speaker: 'Shopper Lakshmi', mode: 'sit', x: trainX + 1.48, z: trainZ + 9.4, rotY: -Math.PI * 0.5, convIdx: 0 },
    { id: 'mpax_12', arch: 'delivery_rider', speaker: 'Commuter Arun', mode: 'stand_strap', x: trainX - 0.68, z: trainZ + 12.8, rotY: 0.8, convIdx: 1 },
    { id: 'mpax_13', arch: 'student', speaker: 'Student Sneha', mode: 'sit', x: trainX - 1.48, z: trainZ + 14.1, rotY: Math.PI * 0.5, convIdx: 3 },
    // Coach 5 (+27) TC
    { id: 'mpax_14', arch: 'kurta_citizen', speaker: 'Commuter Harish', mode: 'stand_door', x: trainX - 0.88, z: trainZ + 22.1, rotY: 2.5, convIdx: 5 },
    { id: 'mpax_15', arch: 'it_pro', speaker: 'Architect Vikram', mode: 'sit', x: trainX + 1.48, z: trainZ + 27.2, rotY: -Math.PI * 0.5, convIdx: 1 },
    { id: 'mpax_16', arch: 'saree_woman', speaker: 'Teacher Savitha', mode: 'sit', x: trainX - 1.48, z: trainZ + 32.4, rotY: Math.PI * 0.5, convIdx: 4 },
    // Coach 6 (+45) DMC
    { id: 'mpax_17', arch: 'student', speaker: 'Runner Sanjay', mode: 'stand_strap', x: trainX + 0.65, z: trainZ + 38.2, rotY: -0.5, convIdx: 2 },
    { id: 'mpax_18', arch: 'elder', speaker: 'Elder Govind', mode: 'sit', x: trainX + 1.48, z: trainZ + 43.1, rotY: -Math.PI * 0.5, convIdx: 0 },
    { id: 'mpax_19', arch: 'it_pro', speaker: 'Analyst Priya', mode: 'sit', x: trainX - 1.48, z: trainZ + 46.8, rotY: Math.PI * 0.5, convIdx: 4 },
    { id: 'mpax_20', arch: 'kurta_citizen', speaker: 'Professor Rao', mode: 'sit', x: trainX + 1.48, z: trainZ + 50.4, rotY: -Math.PI * 0.5, convIdx: 5 },
  ];

  const passengers: CoachPassengerState[] = passengerSpecs.map((spec, idx) => {
    const state: CoachPassengerState = {
      id: spec.id,
      archetype: spec.arch,
      speaker: spec.speaker,
      mode: spec.mode,
      homeX: spec.x,
      homeY: trainY,
      homeZ: spec.z,
      rotY: spec.rotY,
      phase: idx * 1.15,
      conversationIdx: spec.convIdx,
      talkTimer: 0,
    };
    if (textures) {
      const rig = createArchetypeHuman(spec.arch, 740 + idx, textures);
      rig.group.position.set(spec.x, trainY, spec.z);
      rig.group.rotation.y = spec.rotY;
      coachGroup.add(rig.group);
      state.rig = rig;
    }
    return state;
  });

  // Multi-Coach Wall & Gangway Shoulder Colliders across all 6 coaches (Coaches 1–6)
  const colliders: BuildingCollider[] = [
    { minX: trainX - 2.45, maxX: trainX - 1.92, minZ: trainZ - 53.8, maxZ: trainZ + 53.8, height: trainY + 4 },
    { minX: trainX + 1.92, maxX: trainX + 2.45, minZ: trainZ - 53.8, maxZ: trainZ + 53.8, height: trainY + 4 },
    { minX: trainX - 2.45, maxX: trainX + 2.45, minZ: trainZ - 53.9, maxZ: trainZ - 53.0, height: trainY + 4 },
    { minX: trainX - 2.45, maxX: trainX + 2.45, minZ: trainZ + 53.0, maxZ: trainZ + 53.9, height: trainY + 4 },
  ];
  [-36, -18, 0, 18, 36].forEach((gzRel) => {
    const gz = trainZ + gzRel;
    colliders.push(
      { minX: trainX - 2.3, maxX: trainX - 1.15, minZ: gz - 0.65, maxZ: gz + 0.65, height: trainY + 4 },
      { minX: trainX + 1.15, maxX: trainX + 2.3, minZ: gz - 0.65, maxZ: gz + 0.65, height: trainY + 4 }
    );
  });

  const interactNearestPassenger = (
    px: number,
    pz: number,
    lang: LanguageId
  ): { speaker: string; text: string; passengerId: string } | null => {
    let best: CoachPassengerState | null = null;
    let bestD = 3.6;
    for (const p of passengers) {
      const d = Math.hypot(px - p.homeX, pz - p.homeZ);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (!best) return null;
    const conv = METRO_PASSENGER_CONVERSATIONS[best.conversationIdx % METRO_PASSENGER_CONVERSATIONS.length];
    best.conversationIdx = (best.conversationIdx + 1) % METRO_PASSENGER_CONVERSATIONS.length;
    best.talkTimer = 3.2;
    return {
      passengerId: best.id,
      speaker: best.speaker,
      text: formatMetroDialogue(conv, lang),
    };
  };

  const getNearestPassengerPrompt = (px: number, pz: number): string | null => {
    for (const p of passengers) {
      if (Math.hypot(px - p.homeX, pz - p.homeZ) < 3.4) {
        return `Talk to ${p.speaker} [F]`;
      }
    }
    return null;
  };

  let scrollOffset = 0;
  let lastRouteKey = '';

  const update: WalkableMetroCoachHandles['update'] = ({
    dt,
    elapsed,
    isRiding,
    isArrived,
    trainSpeedKmh,
    coachDoorOpen,
    line,
    destinationName,
    nextStopText,
    stopsRemaining,
    rideProgress,
  }) => {
    const scrollRate = isRiding ? Math.max(0.5, trainSpeedKmh * 0.42) : 0;
    if (scrollRate > 0) {
      scrollOffset = (scrollOffset + dt * scrollRate) % 15;
      scrollingScenery.position.z = scrollOffset;
    }

    const doorOffset = (isArrived ? 1 : coachDoorOpen) * 1.05;
    doorPanels.forEach((dp) => {
      dp.left.position.z = dp.baseZ - 0.56 - doorOffset;
      dp.right.position.z = dp.baseZ + 0.56 + doorOffset;
    });

    const swayAmp = isRiding && trainSpeedKmh > 5 ? 0.14 : 0.025;
    hangingStraps.forEach((st) => {
      st.mesh.rotation.z = Math.sin(elapsed * 2.4 + st.phase) * swayAmp;
    });

    const routeKey = `${line}|${nextStopText}|${stopsRemaining}|${Math.round(trainSpeedKmh)}|${Math.round(rideProgress * 20)}`;
    if (routeKey !== lastRouteKey) {
      lastRouteKey = routeKey;
      const rCtx = routeLedCanvas.getContext('2d')!;
      rCtx.fillStyle = '#020617';
      rCtx.fillRect(0, 0, 512, 96);
      rCtx.strokeStyle = METRO_LINE_HEX[line];
      rCtx.lineWidth = 4;
      rCtx.strokeRect(2, 2, 508, 92);
      rCtx.fillStyle = '#38bdf8';
      rCtx.font = 'bold 20px monospace';
      rCtx.textAlign = 'left';
      rCtx.fillText(
        isArrived
          ? `ARRIVED: ${destinationName.toUpperCase()}`
          : `NEXT: ${nextStopText.toUpperCase()} (${stopsRemaining} LEFT)`,
        16,
        34
      );
      rCtx.fillStyle = '#facc15';
      rCtx.textAlign = 'right';
      rCtx.fillText(`${Math.round(trainSpeedKmh)} KM/H`, 494, 34);
      rCtx.fillStyle = '#1e293b';
      rCtx.fillRect(16, 54, 480, 14);
      rCtx.fillStyle = '#22c55e';
      rCtx.fillRect(16, 54, Math.max(12, Math.round(480 * rideProgress)), 14);
      routeLedTex.needsUpdate = true;
    }

    const trainVibration = isRiding && trainSpeedKmh > 6 ? Math.sin(elapsed * 14) * 0.008 : 0;
    passengers.forEach((p) => {
      if (p.talkTimer > 0) p.talkTimer = Math.max(0, p.talkTimer - dt);
      if (!p.rig) return;

      const doorShift = p.mode === 'stand_door' && coachDoorOpen > 0.2 ? -coachDoorOpen * 0.48 : 0;
      const swayX = p.mode !== 'sit' && isRiding && trainSpeedKmh > 6 ? Math.sin(elapsed * 2.1 + p.phase) * 0.045 : 0;
      p.rig.group.position.set(p.homeX + doorShift + swayX, p.homeY + trainVibration, p.homeZ);

      updateHumanAnimation(p.rig, {
        pose: p.mode === 'sit' ? 'sit' : p.talkTimer > 0 ? 'talk' : 'idle',
        speedNorm: 0,
        stridePhase: 0,
        elapsed: elapsed + p.phase,
        dt,
        expression: p.talkTimer > 0 ? 'happy' : 'neutral',
        lookYaw: p.talkTimer > 0 ? Math.sin(elapsed * 3.5) * 0.3 : Math.sin(elapsed * 0.65 + p.phase) * 0.22,
        lookPitch: 0,
        holdingUmbrella: false,
        holdingPhone: p.mode === 'stand_strap' && p.talkTimer <= 0 && (p.phase % 2 > 0.8),
        simulateCloth: false,
      });
    });
  };

  return {
    trainX,
    trainY,
    trainZ,
    coachCount: METRO_COACH_OFFSETS.length,
    passengerCount: passengers.length,
    colliders,
    triggers,
    passengers,
    interactNearestPassenger,
    getNearestPassengerPrompt,
    update,
  };
}
