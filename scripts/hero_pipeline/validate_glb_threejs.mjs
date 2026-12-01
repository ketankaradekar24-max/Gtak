#!/usr/bin/env node
/**
 * Phase 2 Three.js GLB Validator:
 * Bundles an in-page Three.js validation harness via esbuild so bare 'three' imports resolve cleanly,
 * then runs inside headless Chromium WebGL2 against http://127.0.0.1:3000/assets/models/hero_virat.glb.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as esbuild from 'esbuild';

const require = createRequire('/usr/local/share/bun-global/node_modules/playwright-core/package.json');
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright-core');

const PREVIEW_DIR = path.resolve('assets_src/hero_virat/previews');
const ART_DIR = '/.aistudio/artifacts/brain/97df040e-93b0-498f-a820-b55375c20e11';
fs.mkdirSync(PREVIEW_DIR, { recursive: true });
fs.mkdirSync(ART_DIR, { recursive: true });

const CLIENT_HARNESS = `
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

window.__runGlbAudit = async (glbUrl) => {
  document.body.innerHTML = '';
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(960, 720);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x282b30);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xdce6f5, 0x3b3532, 0.85);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff4ea, 2.3);
  key.position.set(2.2, 3.0, 2.8);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd3ff, 1.3);
  rim.position.set(-2.0, 2.4, -2.5);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(2.5, 48),
    new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.88 })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const loader = new GLTFLoader();
  const gltf = await new Promise((resolve, reject) => loader.load(glbUrl, resolve, undefined, reject));
  const model = gltf.scene;
  scene.add(model);
  model.updateMatrixWorld(true);

  const bbox = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  bbox.getSize(size);

  const bones = new Set();
  const skinnedMeshes = [];
  const morphMeshes = [];
  const materialNames = new Set();
  let totalVerts = 0;
  let totalTris = 0;
  let maxWeightError = 0;
  let nanVerts = 0;

  model.traverse((obj) => {
    if (obj.isBone) bones.add(obj.name);
    if (obj.isMesh) {
      const geo = obj.geometry;
      const pos = geo.attributes.position;
      totalVerts += pos.count;
      totalTris += geo.index ? geo.index.count / 3 : pos.count / 3;
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          nanVerts++;
        }
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m && materialNames.add(m.name || m.type));

      if (obj.isSkinnedMesh) {
        skinnedMeshes.push({
          name: obj.name,
          bones: obj.skeleton?.bones?.length || 0,
          morphCount: obj.morphTargetInfluences ? obj.morphTargetInfluences.length : 0,
        });
        const sw = geo.attributes.skinWeight;
        if (sw) {
          for (let i = 0; i < sw.count; i++) {
            const s = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
            maxWeightError = Math.max(maxWeightError, Math.abs(s - 1.0));
          }
        }
      }
      if (obj.morphTargetDictionary) {
        morphMeshes.push({
          name: obj.name,
          morphs: Object.keys(obj.morphTargetDictionary),
        });
      }
    }
  });

  const mixer = new THREE.AnimationMixer(model);
  const clipNames = gltf.animations.map((c) => c.name + '(' + c.duration.toFixed(2) + 's)');

  const cam = new THREE.PerspectiveCamera(42, 960 / 720, 0.05, 50);
  cam.position.set(-0.85, 1.05, 2.75);
  cam.lookAt(0, 0.90, 0);
  renderer.render(scene, cam);
  const snap34 = renderer.domElement.toDataURL('image/png');

  const walkClip = THREE.AnimationClip.findByName(gltf.animations, 'Walk');
  if (walkClip) {
    const act = mixer.clipAction(walkClip);
    act.play();
    mixer.setTime(0.32);
    model.updateMatrixWorld(true);
  }
  cam.position.set(1.55, 1.05, 2.15);
  cam.lookAt(0, 0.88, 0);
  renderer.render(scene, cam);
  const snapWalk = renderer.domElement.toDataURL('image/png');

  mixer.stopAllAction();
  model.traverse((obj) => {
    if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
      const idx = obj.morphTargetDictionary['mouthSmile'];
      if (idx !== undefined) obj.morphTargetInfluences[idx] = 0.85;
    }
  });
  cam.fov = 30;
  cam.updateProjectionMatrix();
  cam.position.set(-0.18, 1.66, 0.72);
  cam.lookAt(0, 1.62, 0.02);
  renderer.render(scene, cam);
  const snapFace = renderer.domElement.toDataURL('image/png');

  return {
    bboxMinY: Number(bbox.min.y.toFixed(4)),
    bboxMaxY: Number(bbox.max.y.toFixed(4)),
    heightMeters: Number(size.y.toFixed(4)),
    uniqueBones: bones.size,
    boneListSample: Array.from(bones).slice(0, 20),
    skinnedMeshCount: skinnedMeshes.length,
    totalVerts,
    totalTris: Math.round(totalTris),
    nanVerts,
    maxWeightError: Number(maxWeightError.toFixed(6)),
    materialCount: materialNames.size,
    morphMeshes,
    clipNames,
    snap34,
    snapWalk,
    snapFace,
  };
};
`;

async function main() {
  const bundled = await esbuild.build({
    stdin: { contents: CLIENT_HARNESS, resolveDir: process.cwd(), loader: 'js' },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
  });
  const harnessJs = bundled.outputFiles[0].text;

  const browser = await chromium.launch({
    executablePath: '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
  });

  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ content: harnessJs });

  const audit = await page.evaluate(async () => {
    return await window.__runGlbAudit('http://127.0.0.1:3000/assets/models/hero_virat.glb');
  });

  const saveB64 = (name, dataUrl) => {
    const buf = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
    fs.writeFileSync(path.join(PREVIEW_DIR, name), buf);
    fs.writeFileSync(path.join(ART_DIR, name), buf);
  };
  saveB64('phase2_threejs_threequarter.png', audit.snap34);
  saveB64('phase2_threejs_walk.png', audit.snapWalk);
  saveB64('phase2_threejs_face.png', audit.snapFace);

  delete audit.snap34;
  delete audit.snapWalk;
  delete audit.snapFace;

  console.log('THREEJS_GLB_AUDIT:', JSON.stringify(audit, null, 2));
  console.log('ERRORS:', errors.length, errors);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
