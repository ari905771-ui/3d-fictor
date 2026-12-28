export interface BoneSpec {
  name: string;
  parent: string | null;
  position: [number, number, number];
}

export type PoseId = 'tpose' | 'apose' | 'idle' | 'aimRifle' | 'driveCar';
export type CameraPresetId = 'front' | 'threeQuarter' | 'head' | 'jacket' | 'boots' | 'side' | 'back';
export type LightingPresetId = 'studio' | 'dramatic' | 'daylight';
export type FbxUpAxis = 'Y' | 'Z';
export type FbxUnitScale = 'cm' | 'm';
export type GameEnginePresetId = 'unity' | 'unreal' | 'godot' | 'blender';

export interface GameEnginePreset {
  id: GameEnginePresetId;
  label: string;
  unitScale: FbxUnitScale;
  upAxis: FbxUpAxis;
  recommendedFormat: 'FBX' | 'GLB';
  hint: string;
}

export const GAME_ENGINE_PRESETS: GameEnginePreset[] = [
  {
    id: 'unity',
    label: 'Unity',
    unitScale: 'cm',
    upAxis: 'Y',
    recommendedFormat: 'FBX',
    hint: 'Humanoid · cm · Y-Up',
  },
  {
    id: 'unreal',
    label: 'Unreal',
    unitScale: 'cm',
    upAxis: 'Z',
    recommendedFormat: 'FBX',
    hint: 'Mannequin names · cm · Z-Up',
  },
  {
    id: 'godot',
    label: 'Godot',
    unitScale: 'm',
    upAxis: 'Y',
    recommendedFormat: 'GLB',
    hint: 'GLB / Skeleton3D · m · Y-Up',
  },
  {
    id: 'blender',
    label: 'Blender',
    unitScale: 'm',
    upAxis: 'Z',
    recommendedFormat: 'FBX',
    hint: 'Standard rig · m · Z-Up',
  },
];

const UNREAL_BONE_MAP: Record<string, string> = {
  Hips: 'pelvis',
  Spine: 'spine_01',
  Spine1: 'spine_02',
  Spine2: 'spine_03',
  Neck: 'neck_01',
  Head: 'head',
  HeadTop_End: 'head_end',
  LeftShoulder: 'clavicle_l',
  LeftArm: 'upperarm_l',
  LeftForeArm: 'lowerarm_l',
  LeftHand: 'hand_l',
  LeftHandMiddle4: 'middle_03_l',
  RightShoulder: 'clavicle_r',
  RightArm: 'upperarm_r',
  RightForeArm: 'lowerarm_r',
  RightHand: 'hand_r',
  RightHandMiddle4: 'middle_03_r',
  LeftUpLeg: 'thigh_l',
  LeftLeg: 'calf_l',
  LeftFoot: 'foot_l',
  LeftToeBase: 'ball_l',
  LeftToe_End: 'ball_end_l',
  RightUpLeg: 'thigh_r',
  RightLeg: 'calf_r',
  RightFoot: 'foot_r',
  RightToeBase: 'ball_r',
  RightToe_End: 'ball_end_r',
  RightHand_Weapon: 'weapon_r',
  LeftHand_Weapon: 'weapon_l',
  Spine_BackSocket: 'holster_back',
  Hips_SeatSocket: 'seat_root',
};

const GODOT_BONE_MAP: Record<string, string> = {
  LeftArm: 'LeftUpperArm',
  LeftForeArm: 'LeftLowerArm',
  RightArm: 'RightUpperArm',
  RightForeArm: 'RightLowerArm',
  LeftUpLeg: 'LeftUpperLeg',
  LeftLeg: 'LeftLowerLeg',
  RightUpLeg: 'RightUpperLeg',
  RightLeg: 'RightLowerLeg',
};

export function remapBoneNameForEngine(boneName: string, engine: GameEnginePresetId): string {
  if (engine === 'unreal') return UNREAL_BONE_MAP[boneName] ?? boneName;
  if (engine === 'godot') return GODOT_BONE_MAP[boneName] ?? boneName;
  return boneName;
}

export interface CharacterProportions {
  totalHeight: number;
  hipY: number;
  waistY: number;
  chestY: number;
  shoulderY: number;
  neckBaseY: number;
  headCenterY: number;
  headRadius: number;
  shoulderX: number;
  elbowX: number;
  wristX: number;
  handTipX: number;
  hipX: number;
  kneeY: number;
  ankleY: number;
  soleHeight: number;
}

export const FICTOR_PROPORTIONS: CharacterProportions = {
  totalHeight: 1.79,
  hipY: 0.89,
  waistY: 0.96,
  chestY: 1.28,
  shoulderY: 1.375,
  neckBaseY: 1.445,
  headCenterY: 1.605,
  headRadius: 0.105,
  shoulderX: 0.195,
  elbowX: 0.455,
  wristX: 0.71,
  handTipX: 0.885,
  hipX: 0.105,
  kneeY: 0.48,
  ankleY: 0.145,
  soleHeight: 0.072,
};

/**
 * Standard Mixamo / Unreal / Blender compatible humanoid skeleton hierarchy.
 * All positions are in meters, Y-up, facing +Z (character's left = +X).
 */
export const HUMANOID_BONES: BoneSpec[] = [
  { name: 'Hips', parent: null, position: [0, 0.89, 0] },
  { name: 'Spine', parent: 'Hips', position: [0, 1.01, 0] },
  { name: 'Spine1', parent: 'Spine', position: [0, 1.15, 0] },
  { name: 'Spine2', parent: 'Spine1', position: [0, 1.31, 0] },
  { name: 'Neck', parent: 'Spine2', position: [0, 1.445, 0] },
  { name: 'Head', parent: 'Neck', position: [0, 1.54, 0.005] },
  { name: 'HeadTop_End', parent: 'Head', position: [0, 1.79, 0] },

  // Character Left Arm (+X side, viewer's right)
  { name: 'LeftShoulder', parent: 'Spine2', position: [0.075, 1.375, 0] },
  { name: 'LeftArm', parent: 'LeftShoulder', position: [0.195, 1.375, 0] },
  { name: 'LeftForeArm', parent: 'LeftArm', position: [0.455, 1.375, 0] },
  { name: 'LeftHand', parent: 'LeftForeArm', position: [0.71, 1.375, 0] },
  { name: 'LeftHandMiddle4', parent: 'LeftHand', position: [0.885, 1.375, 0] },

  // Character Right Arm (-X side, viewer's left)
  { name: 'RightShoulder', parent: 'Spine2', position: [-0.075, 1.375, 0] },
  { name: 'RightArm', parent: 'RightShoulder', position: [-0.195, 1.375, 0] },
  { name: 'RightForeArm', parent: 'RightArm', position: [-0.455, 1.375, 0] },
  { name: 'RightHand', parent: 'RightForeArm', position: [-0.71, 1.375, 0] },
  { name: 'RightHandMiddle4', parent: 'RightHand', position: [-0.885, 1.375, 0] },

  // Character Left Leg (+X side)
  { name: 'LeftUpLeg', parent: 'Hips', position: [0.105, 0.85, 0] },
  { name: 'LeftLeg', parent: 'LeftUpLeg', position: [0.112, 0.48, 0.008] },
  { name: 'LeftFoot', parent: 'LeftLeg', position: [0.115, 0.145, -0.01] },
  { name: 'LeftToeBase', parent: 'LeftFoot', position: [0.118, 0.04, 0.125] },
  { name: 'LeftToe_End', parent: 'LeftToeBase', position: [0.118, 0.03, 0.21] },

  // Character Right Leg (-X side)
  { name: 'RightUpLeg', parent: 'Hips', position: [-0.105, 0.85, 0] },
  { name: 'RightLeg', parent: 'RightUpLeg', position: [-0.112, 0.48, 0.008] },
  { name: 'RightFoot', parent: 'RightLeg', position: [-0.115, 0.145, -0.01] },
  { name: 'RightToeBase', parent: 'RightFoot', position: [-0.118, 0.04, 0.125] },
  { name: 'RightToe_End', parent: 'RightToeBase', position: [-0.118, 0.03, 0.21] },
];

export const POSE_ROTATIONS: Record<
  PoseId,
  Record<string, [number, number, number]>
> = {
  tpose: {},
  apose: {
    LeftArm: [0, 0, -0.56],
    RightArm: [0, 0, 0.56],
    LeftForeArm: [0, -0.08, -0.06],
    RightForeArm: [0, 0.08, 0.06],
    LeftUpLeg: [0, 0, 0.03],
    RightUpLeg: [0, 0, -0.03],
  },
  idle: {
    Spine: [0.02, -0.04, 0],
    Spine2: [0.02, 0.05, 0],
    Head: [-0.03, -0.04, 0.02],
    LeftArm: [0.06, -0.08, -1.24],
    RightArm: [0.08, 0.1, 1.22],
    // Right-hand rule: LeftForeArm (+X) bends forward with -Y; RightForeArm (-X) with +Y
    LeftForeArm: [0.04, -0.26, -0.06],
    RightForeArm: [0.04, 0.28, 0.06],
    LeftHand: [0, 0, -0.08],
    RightHand: [0, 0, 0.08],
    LeftUpLeg: [-0.03, 0.06, 0.04],
    RightUpLeg: [0.04, -0.08, -0.04],
    LeftLeg: [0.05, 0, 0],
    RightLeg: [0.03, 0, 0],
  },
  // Two-handed rifle aiming stance — level shoulder-height right trigger arm, left elbow bent across supporting foregrip (+Z forward)
  aimRifle: {
    Spine: [0.03, -0.08, 0],
    Spine1: [0.02, -0.08, 0],
    Spine2: [0.03, -0.1, 0],
    Neck: [0, 0.12, 0],
    Head: [-0.04, 0.16, 0.03],
    RightShoulder: [0, 0.08, 0],
    RightArm: [0.0, 1.44, 0.08],
    RightForeArm: [0.0, 0.18, 0.04],
    RightHand: [0, -0.12, 0],
    LeftShoulder: [0, -0.22, 0],
    LeftArm: [0.0, -0.86, -0.06],
    LeftForeArm: [0.0, -1.24, -0.02],
    LeftHand: [0.0, 0.18, 0.0],
    LeftUpLeg: [-0.14, 0.14, 0.05],
    LeftLeg: [0.18, 0, 0],
    LeftFoot: [-0.04, 0, 0],
    RightUpLeg: [0.12, -0.12, -0.05],
    RightLeg: [0.1, 0, 0],
    RightFoot: [-0.18, 0, 0],
  },
  // Seated car driving pose — 90 deg hip & knee bend, both hands level forward (+Z) gripping steering wheel
  driveCar: {
    Spine: [-0.08, 0, 0],
    Spine1: [-0.04, 0, 0],
    Spine2: [0.03, 0, 0],
    Neck: [0.05, 0, 0],
    Head: [0.02, 0, 0],
    LeftArm: [0.0, -1.22, -0.18],
    LeftForeArm: [0.0, -0.34, -0.04],
    LeftHand: [0, 0, 0.08],
    RightArm: [0.0, 1.22, 0.18],
    RightForeArm: [0.0, 0.34, 0.04],
    RightHand: [0, 0, -0.08],
    LeftUpLeg: [-1.42, 0.1, 0.06],
    LeftLeg: [1.46, 0, 0],
    LeftFoot: [-0.16, 0, 0],
    RightUpLeg: [-1.42, -0.1, -0.06],
    RightLeg: [1.46, 0, 0],
    RightFoot: [-0.16, 0, 0],
  },
};

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CameraPreset[] = [
  { id: 'front', label: 'Front', position: [0, 0.98, 4.35], target: [0, 0.74, 0] },
  { id: 'threeQuarter', label: '3/4 View', position: [2.4, 1.24, 3.3], target: [0, 0.78, 0] },
  { id: 'head', label: 'Head', position: [0.14, 1.62, 0.78], target: [0, 1.59, 0.02] },
  { id: 'jacket', label: 'Jacket', position: [0.22, 1.26, 1.32], target: [0.02, 1.21, 0.04] },
  { id: 'boots', label: 'Boots', position: [0.62, 0.34, 1.15], target: [0, 0.14, 0.05] },
  { id: 'side', label: 'Side', position: [3.85, 0.98, 0.05], target: [0, 0.76, 0] },
  { id: 'back', label: 'Back', position: [0, 1.02, -4.35], target: [0, 0.76, 0] },
];

export interface LightingPreset {
  id: LightingPresetId;
  label: string;
  background: string;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
}

export const LIGHTING_PRESETS: LightingPreset[] = [
  {
    id: 'studio',
    label: 'Studio',
    background: '#0d1015',
    keyColor: '#fff1dc',
    keyIntensity: 2.05,
    keyPos: [2.4, 3.4, 3.4],
    fillColor: '#98b4dc',
    fillIntensity: 0.78,
    rimColor: '#c4b5fd',
    rimIntensity: 1.55,
    hemiSky: '#b7c7df',
    hemiGround: '#1a181e',
    hemiIntensity: 0.45,
    exposure: 0.96,
  },
  {
    id: 'dramatic',
    label: 'Rim',
    background: '#07080b',
    keyColor: '#ffe0ba',
    keyIntensity: 1.85,
    keyPos: [2.9, 2.8, 1.6],
    fillColor: '#5c7296',
    fillIntensity: 0.42,
    rimColor: '#ff3b60',
    rimIntensity: 2.35,
    hemiSky: '#6d7894',
    hemiGround: '#100e12',
    hemiIntensity: 0.3,
    exposure: 0.95,
  },
  {
    id: 'daylight',
    label: 'Daylight',
    background: '#222730',
    keyColor: '#fff6ea',
    keyIntensity: 2.25,
    keyPos: [2.2, 4.4, 3.6],
    fillColor: '#b8d0ef',
    fillIntensity: 0.95,
    rimColor: '#e2e8f0',
    rimIntensity: 0.95,
    hemiSky: '#cfdced',
    hemiGround: '#32353d',
    hemiIntensity: 0.65,
    exposure: 0.94,
  },
];

/**
 * Resolves the parent bone index map for fast lookups and validation.
 */
export function buildBoneIndexMap(bones: BoneSpec[] = HUMANOID_BONES): Map<string, number> {
  const map = new Map<string, number>();
  bones.forEach((b, i) => map.set(b.name, i));
  return map;
}

/**
 * Computes local offset of a bone relative to its parent in rest T-pose.
 */
export function getLocalBoneOffset(bone: BoneSpec, bones: BoneSpec[] = HUMANOID_BONES): [number, number, number] {
  if (!bone.parent) return [...bone.position];
  const parent = bones.find((b) => b.name === bone.parent);
  if (!parent) return [...bone.position];
  return [
    bone.position[0] - parent.position[0],
    bone.position[1] - parent.position[1],
    bone.position[2] - parent.position[2],
  ];
}

export interface DirectionalLightAngles {
  azimuthDeg: number;
  elevationDeg: number;
  radius: number;
}

/**
 * Converts a Cartesian directional light position [x, y, z] around the origin
 * into horizontal rotation (azimuth 0-360°), vertical tilt (elevation 10-85°), and radius.
 * Azimuth 0° points straight from +Z toward origin; +90° points from +X.
 */
export function cartesianToSphericalLight(pos: [number, number, number]): DirectionalLightAngles {
  const [x, y, z] = pos;
  const radius = Math.sqrt(x * x + y * y + z * z) || 5.0;
  const rawAz = (Math.atan2(x, z) * 180) / Math.PI;
  const azimuthDeg = Math.round(((rawAz % 360) + 360) % 360);
  const sinEl = Math.max(-1, Math.min(1, y / radius));
  const rawEl = (Math.asin(sinEl) * 180) / Math.PI;
  const elevationDeg = Math.round(Math.max(10, Math.min(85, rawEl)));
  return { azimuthDeg, elevationDeg, radius };
}

/**
 * Converts horizontal rotation (azimuth), vertical tilt (elevation), and radius
 * back into a Cartesian directional light position [x, y, z] around the origin.
 */
export function sphericalToCartesianLight(
  azimuthDeg: number,
  elevationDeg: number,
  radius = 5.36,
): [number, number, number] {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (Math.max(10, Math.min(85, elevationDeg)) * Math.PI) / 180;
  const rHoriz = Math.cos(el) * radius;
  return [
    Number((Math.sin(az) * rHoriz).toFixed(4)),
    Number((Math.sin(el) * radius).toFixed(4)),
    Number((Math.cos(az) * rHoriz).toFixed(4)),
  ];
}
