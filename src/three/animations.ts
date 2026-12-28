import { POSE_ROTATIONS, PoseId } from './characterSpec';

export type AnimationClipId = 'none' | 'idle' | 'walk' | 'run' | 'wave' | 'aimRifle' | 'driveCar';

export interface AnimationClipMeta {
  id: AnimationClipId;
  label: string;
}

export const ANIMATION_CLIPS: AnimationClipMeta[] = [
  { id: 'none', label: 'Off' },
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'wave', label: 'Wave' },
  { id: 'aimRifle', label: 'Aim' },
  { id: 'driveCar', label: 'Drive' },
];

export interface AnimationFrame {
  rotations: Record<string, [number, number, number]>;
  hipsOffsetY: number;
}

/**
 * Pure procedural humanoid animation evaluator returning Euler bone rotations
 * and vertical hip bounce for any compatible Mixamo/Unreal rig at time `t` seconds.
 */
export function evaluateAnimationFrame(clip: AnimationClipId, t: number): AnimationFrame {
  const rotations: Record<string, [number, number, number]> = {};
  let hipsOffsetY = 0;

  if (clip === 'none') {
    return { rotations, hipsOffsetY };
  }

  if (clip === 'idle') {
    const breath = Math.sin(t * 2.1);
    const sway = Math.sin(t * 1.05);
    const base = POSE_ROTATIONS.idle;
    for (const [k, v] of Object.entries(base)) {
      rotations[k] = [v[0], v[1], v[2]];
    }
    rotations.Spine = [0.02 + breath * 0.025, sway * 0.02, 0];
    rotations.Spine2 = [0.02 + breath * 0.03, -sway * 0.025, 0];
    rotations.Head = [-0.02 - breath * 0.02, sway * 0.04, 0];
    rotations.LeftArm = [0.06, -0.08, -1.24 + breath * 0.03];
    rotations.RightArm = [0.08, 0.12, 1.22 - breath * 0.03];
    hipsOffsetY = breath * 0.008;
    return { rotations, hipsOffsetY };
  }

  if (clip === 'walk' || clip === 'run') {
    const isRun = clip === 'run';
    const freq = isRun ? 10.2 : 5.8;
    const phase = t * freq;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const legAmp = isRun ? 0.72 : 0.42;
    const kneeAmp = isRun ? 0.88 : 0.44;
    const armSwing = isRun ? 0.76 : 0.38;
    const armZ = isRun ? 1.18 : 1.26;
    const lean = isRun ? 0.16 : 0.04;

    rotations.Spine = [lean, -s * (isRun ? 0.11 : 0.05), 0];
    rotations.Spine2 = [lean * 0.45, -s * (isRun ? 0.13 : 0.06), 0];
    rotations.Head = [-lean * 0.75, s * 0.04, 0];

    // Right-hand rule: negative X swings leg forward (+Z), positive X bends knee backward (-Z)
    rotations.LeftUpLeg = [-s * legAmp, 0, 0.03];
    rotations.LeftLeg = [Math.max(0.06, c * kneeAmp + (isRun ? 0.32 : 0.12)), 0, 0];
    rotations.LeftFoot = [s * 0.14, 0, 0];

    rotations.RightUpLeg = [s * legAmp, 0, -0.03];
    rotations.RightLeg = [Math.max(0.06, -c * kneeAmp + (isRun ? 0.32 : 0.12)), 0, 0];
    rotations.RightFoot = [-s * 0.14, 0, 0];

    // Hanging arms swing around X (negative X -> forward +Z when arm hangs along -Y)
    // Contra-lateral: when LeftUpLeg swings forward (s > 0), RightArm swings forward (Rx < 0)
    rotations.Hips = [0, s * (isRun ? 0.055 : 0.03), c * (isRun ? 0.03 : 0.015)];
    rotations.LeftArm = [s * armSwing, 0, -armZ];
    rotations.LeftForeArm = [0, (isRun ? -0.95 : -0.36) + s * (isRun ? 0.22 : 0.12), 0];

    rotations.RightArm = [-s * armSwing, 0, armZ];
    rotations.RightForeArm = [0, (isRun ? 0.95 : 0.36) - s * (isRun ? 0.22 : 0.12), 0];

    hipsOffsetY = Math.abs(s) * (isRun ? 0.06 : 0.025) - (isRun ? 0.018 : 0.008);
    return { rotations, hipsOffsetY };
  }

  if (clip === 'wave') {
    const wave = Math.sin(t * 7.2);
    const breath = Math.sin(t * 2.2);
    rotations.Spine = [0.02 + breath * 0.015, -0.05, 0.02];
    rotations.Spine2 = [0.02, -0.04, 0.02];
    rotations.Head = [-0.04, 0.08, -0.04];
    rotations.LeftArm = [0.06, -0.08, -1.24];
    rotations.LeftForeArm = [0.04, -0.24, -0.06];
    // RightArm (-X) raises UP with negative Z; RightForeArm bends UP sharply with negative Z
    rotations.RightArm = [0, 0.18, -0.58];
    rotations.RightForeArm = [0, 0.12, -1.18 + wave * 0.28];
    rotations.RightHand = [0, 0, wave * 0.2];
    hipsOffsetY = breath * 0.006;
    return { rotations, hipsOffsetY };
  }

  if (clip === 'aimRifle' || clip === 'driveCar') {
    const base = POSE_ROTATIONS[clip as PoseId];
    const pulse = Math.sin(t * 2.4);
    for (const [k, v] of Object.entries(base)) {
      rotations[k] = [v[0], v[1], v[2]];
    }
    if (clip === 'aimRifle') {
      rotations.Spine2 = [base.Spine2[0] + pulse * 0.02, base.Spine2[1], 0];
      hipsOffsetY = pulse * 0.005;
    } else {
      const steer = Math.sin(t * 1.8) * 0.09;
      rotations.LeftArm = [base.LeftArm[0] + steer * 0.3, base.LeftArm[1], base.LeftArm[2]];
      rotations.RightArm = [base.RightArm[0] - steer * 0.3, base.RightArm[1], base.RightArm[2]];
      hipsOffsetY = Math.sin(t * 12) * 0.004; // subtle car engine rumble
    }
    return { rotations, hipsOffsetY };
  }

  return { rotations, hipsOffsetY };
}

export const EDITABLE_BONES = [
  { id: 'Hips', label: 'Hips' },
  { id: 'Spine', label: 'Waist' },
  { id: 'Spine1', label: 'Mid Torso' },
  { id: 'Spine2', label: 'Chest' },
  { id: 'Neck', label: 'Neck' },
  { id: 'Head', label: 'Head' },
  { id: 'RightShoulder', label: 'R Clavicle' },
  { id: 'RightArm', label: 'R Arm' },
  { id: 'RightForeArm', label: 'R Elbow' },
  { id: 'RightHand', label: 'R Hand' },
  { id: 'LeftShoulder', label: 'L Clavicle' },
  { id: 'LeftArm', label: 'L Arm' },
  { id: 'LeftForeArm', label: 'L Elbow' },
  { id: 'LeftHand', label: 'L Hand' },
  { id: 'RightUpLeg', label: 'R Thigh' },
  { id: 'RightLeg', label: 'R Knee' },
  { id: 'RightFoot', label: 'R Foot' },
  { id: 'LeftUpLeg', label: 'L Thigh' },
  { id: 'LeftLeg', label: 'L Knee' },
  { id: 'LeftFoot', label: 'L Foot' },
] as const;

export type EditableBoneId = (typeof EDITABLE_BONES)[number]['id'];
