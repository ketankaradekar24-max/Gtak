import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HumanPoseState, HumanRig } from './humans';

export interface HumanoidBoneMap {
  pelvis?: THREE.Bone;
  spine?: THREE.Bone;
  chest?: THREE.Bone;
  neck?: THREE.Bone;
  head?: THREE.Bone;
  leftShoulder?: THREE.Bone;
  leftElbow?: THREE.Bone;
  rightShoulder?: THREE.Bone;
  rightElbow?: THREE.Bone;
  leftHip?: THREE.Bone;
  leftKnee?: THREE.Bone;
  leftAnkle?: THREE.Bone;
  rightHip?: THREE.Bone;
  rightKnee?: THREE.Bone;
  rightAnkle?: THREE.Bone;
}

export interface LoadedGlbCharacter {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  bones: HumanoidBoneMap;
  skinnedMeshes: THREE.SkinnedMesh[];
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<string, THREE.AnimationAction>>;
}

const BONE_ALIASES: Record<keyof HumanoidBoneMap, string[]> = {
  pelvis: ['mixamorigHips', 'Hips', 'pelvis', 'Pelvis', 'hips', 'root_hips'],
  spine: ['mixamorigSpine', 'Spine', 'spine', 'spine_01'],
  chest: ['mixamorigSpine2', 'mixamorigSpine1', 'Spine2', 'Spine1', 'chest', 'Chest', 'upperChest'],
  neck: ['mixamorigNeck', 'Neck', 'neck'],
  head: ['mixamorigHead', 'Head', 'head'],
  leftShoulder: ['mixamorigLeftArm', 'LeftArm', 'LeftUpperArm', 'upperArm_L', 'left_arm'],
  leftElbow: ['mixamorigLeftForeArm', 'LeftForeArm', 'LeftLowerArm', 'lowerArm_L', 'left_forearm'],
  rightShoulder: ['mixamorigRightArm', 'RightArm', 'RightUpperArm', 'upperArm_R', 'right_arm'],
  rightElbow: ['mixamorigRightForeArm', 'RightForeArm', 'RightLowerArm', 'lowerArm_R', 'right_forearm'],
  leftHip: ['mixamorigLeftUpLeg', 'LeftUpLeg', 'LeftUpperLeg', 'thigh_L', 'left_thigh'],
  leftKnee: ['mixamorigLeftLeg', 'LeftLeg', 'LeftLowerLeg', 'shin_L', 'left_shin'],
  leftAnkle: ['mixamorigLeftFoot', 'LeftFoot', 'foot_L', 'left_foot'],
  rightHip: ['mixamorigRightUpLeg', 'RightUpLeg', 'RightUpperLeg', 'thigh_R', 'right_thigh'],
  rightKnee: ['mixamorigRightLeg', 'RightLeg', 'RightLowerLeg', 'shin_R', 'right_shin'],
  rightAnkle: ['mixamorigRightFoot', 'RightFoot', 'foot_R', 'right_foot'],
};

const gltfCache = new Map<string, Promise<GLTF>>();
let sharedLoader: GLTFLoader | null = null;

function getGltfLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    sharedLoader.setDRACOLoader(draco);
  }
  return sharedLoader;
}

export function resolveHumanoidBoneMap(root: THREE.Object3D): {
  bones: HumanoidBoneMap;
  skinnedMeshes: THREE.SkinnedMesh[];
} {
  const byName = new Map<string, THREE.Bone>();
  const skinnedMeshes: THREE.SkinnedMesh[] = [];

  root.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      byName.set(obj.name, obj);
      byName.set(obj.name.toLowerCase(), obj);
    }
    if (obj instanceof THREE.SkinnedMesh) {
      skinnedMeshes.push(obj);
      obj.skeleton?.bones.forEach((b) => {
        byName.set(b.name, b);
        byName.set(b.name.toLowerCase(), b);
      });
    }
  });

  const bones: HumanoidBoneMap = {};
  (Object.keys(BONE_ALIASES) as Array<keyof HumanoidBoneMap>).forEach((key) => {
    for (const alias of BONE_ALIASES[key]) {
      const hit = byName.get(alias) ?? byName.get(alias.toLowerCase());
      if (hit) {
        bones[key] = hit;
        break;
      }
    }
  });

  return { bones, skinnedMeshes };
}

function classifyAnimationClipName(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('sprint')) return 'sprint';
  if (n.includes('run')) return 'run';
  if (n.includes('walk')) return 'walk';
  if (n.includes('sit') || n.includes('drive')) return 'sit';
  if (n.includes('jump')) return 'jump';
  if (n.includes('punch') || n.includes('fight') || n.includes('attack')) return 'fight';
  if (n.includes('kick')) return 'kick';
  if (n.includes('idle') || n.includes('stand') || n.includes('breath')) return 'idle';
  return n;
}

export async function loadGlbCharacter(
  url: string,
  targetHeightMeters = 1.76
): Promise<LoadedGlbCharacter> {
  if (!gltfCache.has(url)) {
    const loader = getGltfLoader();
    const p = new Promise<GLTF>((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });
    gltfCache.set(url, p);
  }

  let gltf: GLTF;
  try {
    gltf = await gltfCache.get(url)!;
  } catch (err) {
    gltfCache.delete(url);
    throw err;
  }

  const cloned = SkeletonUtils.clone(gltf.scene);
  cloned.updateMatrixWorld(true);

  const bbox = new THREE.Box3().setFromObject(cloned);
  const rawHeight = bbox.max.y - bbox.min.y;
  if (rawHeight > 0.05 && Number.isFinite(rawHeight)) {
    const scaleFactor = targetHeightMeters / rawHeight;
    cloned.scale.multiplyScalar(scaleFactor);
    cloned.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(cloned);
    cloned.position.y -= scaledBox.min.y;
  }

  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m && 'envMapIntensity' in m) {
          (m as THREE.MeshStandardMaterial).envMapIntensity = 0.72;
        }
      });
    }
  });

  const { bones, skinnedMeshes } = resolveHumanoidBoneMap(cloned);
  const mixer = new THREE.AnimationMixer(cloned);
  const actions: Partial<Record<string, THREE.AnimationAction>> = {};
  for (const clip of gltf.animations) {
    const key = classifyAnimationClipName(clip.name);
    if (!actions[key]) {
      actions[key] = mixer.clipAction(clip);
    }
  }
  if (actions.idle) {
    actions.idle.play();
  } else if (gltf.animations.length > 0) {
    const firstKey = classifyAnimationClipName(gltf.animations[0].name);
    actions[firstKey]?.play();
  }

  return {
    scene: cloned,
    animations: gltf.animations,
    bones,
    skinnedMeshes,
    mixer,
    actions,
  };
}

/**
 * Attaches an external rigged GLB character mesh + AnimationMixer onto an existing HumanRig,
 * seamlessly preserving all gameplay colliders, camera anchors, and contact shadows,
 * while hiding the procedural body mesh only after the GLB resolves cleanly.
 */
export async function attachExternalGlbToHumanRig(
  url: string,
  rig: HumanRig,
  targetHeightMeters = 1.76
): Promise<boolean> {
  try {
    const loaded = await loadGlbCharacter(url, targetHeightMeters);

    if (rig.externalRoot && rig.externalRoot.parent === rig.group) {
      rig.externalMixer?.stopAllAction();
      rig.group.remove(rig.externalRoot);
    }

    // Hide procedural body hierarchy while keeping contactShadow and group transforms active
    rig.pelvis.visible = false;
    rig.externalRoot = loaded.scene;
    rig.externalMixer = loaded.mixer;
    rig.externalActions = loaded.actions;
    rig.externalActiveAction = loaded.actions.idle ? 'idle' : undefined;
    rig.isExternalGlb = true;
    rig.group.add(loaded.scene);
    return true;
  } catch {
    return false;
  }
}

export function stepExternalGlbAnimation(
  rig: HumanRig,
  pose: HumanPoseState,
  speedNorm: number,
  dt: number
): void {
  if (!rig.isExternalGlb || !rig.externalMixer || !rig.externalActions) return;

  const desired =
    pose === 'sprint' && rig.externalActions.sprint
      ? 'sprint'
      : (pose === 'run' || (pose === 'walk' && speedNorm > 0.6)) && rig.externalActions.run
      ? 'run'
      : (pose === 'walk' || pose === 'climb_stairs') && rig.externalActions.walk
      ? 'walk'
      : pose === 'sit' && rig.externalActions.sit
      ? 'sit'
      : pose === 'jump' && rig.externalActions.jump
      ? 'jump'
      : (pose === 'fight' || pose === 'kick') && rig.externalActions[pose]
      ? pose
      : 'idle';

  const targetAction = rig.externalActions[desired];
  if (targetAction && rig.externalActiveAction !== desired) {
    const prevAction = rig.externalActiveAction ? rig.externalActions[rig.externalActiveAction] : undefined;
    targetAction.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (prevAction && prevAction !== targetAction) {
      prevAction.crossFadeTo(targetAction, 0.2, true);
    }
    rig.externalActiveAction = desired;
  }

  rig.externalMixer.update(Math.min(0.05, Math.max(0.001, dt)));
}
