import { BoneSpec, FICTOR_PROPORTIONS, HUMANOID_BONES } from './characterSpec';
import { smoothSkinWeightsPass } from './weightPaint';

export interface SkinClusterData {
  boneName: string;
  indices: number[];
  weights: number[];
}

export interface ComputedSkinWeights {
  skinIndices: Uint16Array;
  skinWeights: Float32Array;
  primaryBoneIndex: Uint16Array;
}

/**
 * Fits the 27-bone Mixamo/Unreal humanoid skeleton template to any character's
 * world-space bounding box and (optionally) sampled vertex positions so bones
 * land squarely inside the head, torso, arms (T-Pose or A-Pose), and legs.
 */
export function fitHumanoidBonesToBounds(
  min: [number, number, number],
  max: [number, number, number],
  vertices?: Float32Array,
): BoneSpec[] {
  const height = Math.max(max[1] - min[1], 0.1);
  const centerX = (min[0] + max[0]) * 0.5;
  const centerZ = (min[2] + max[2]) * 0.5;
  const baseY = min[1];
  const scaleY = height / FICTOR_PROPORTIONS.totalHeight;
  const halfWidth = Math.max((max[0] - min[0]) * 0.5, 0.12 * height);

  // Detect actual arm reach, arm slope, and leg stance from vertices when available
  let armHalfSpan = Math.min(halfWidth, FICTOR_PROPORTIONS.handTipX * scaleY);
  let armDropY = 0; // Negative when arms slope down (A-Pose)
  let legOffsetX = FICTOR_PROPORTIONS.hipX * scaleY;

  if (vertices && vertices.length >= 12) {
    const vCount = Math.floor(vertices.length / 3);
    const stride = Math.max(1, Math.floor(vCount / 4000));
    const shoulderY = baseY + height * 0.77;
    const armBandMinY = baseY + height * 0.48;
    const armBandMaxY = baseY + height * 0.85;
    const legBandMinY = baseY + height * 0.05;
    const legBandMaxY = baseY + height * 0.32;

    let maxAbsX = 0;
    let outerArmYSum = 0;
    let outerArmCount = 0;
    let legAbsXSum = 0;
    let legCount = 0;

    for (let i = 0; i < vCount; i += stride) {
      const x = vertices[i * 3] - centerX;
      const y = vertices[i * 3 + 1];
      const absX = Math.abs(x);

      if (y >= armBandMinY && y <= armBandMaxY && absX > maxAbsX) {
        maxAbsX = absX;
      }
      if (y >= legBandMinY && y <= legBandMaxY && absX > height * 0.015 && absX < height * 0.25) {
        legAbsXSum += absX;
        legCount += 1;
      }
    }

    if (maxAbsX > height * 0.18) {
      armHalfSpan = maxAbsX;
      // Measure average Y of the outer 20% arm band to detect A-pose tilt
      for (let i = 0; i < vCount; i += stride) {
        const x = vertices[i * 3] - centerX;
        const y = vertices[i * 3 + 1];
        const absX = Math.abs(x);
        if (y >= armBandMinY && y <= armBandMaxY && absX >= maxAbsX * 0.78) {
          outerArmYSum += y;
          outerArmCount += 1;
        }
      }
      if (outerArmCount >= 3) {
        const avgOuterY = outerArmYSum / outerArmCount;
        const rawDrop = avgOuterY - shoulderY;
        // Only apply gentle downward slope when clearly an A-pose or slight droop
        armDropY = Math.max(-height * 0.28, Math.min(height * 0.06, rawDrop));
      }
    }

    if (legCount >= 4) {
      legOffsetX = Math.max(height * 0.04, Math.min(height * 0.15, legAbsXSum / legCount));
    }
  }

  const baseShoulderX = FICTOR_PROPORTIONS.shoulderX * scaleY;
  const maxReach = Math.max(armHalfSpan, baseShoulderX + height * 0.12);
  const armSpanRatio =
    (maxReach - baseShoulderX) /
    Math.max(1e-4, (FICTOR_PROPORTIONS.handTipX - FICTOR_PROPORTIONS.shoulderX) * scaleY);

  const fittedCore: BoneSpec[] = HUMANOID_BONES.map((bone) => {
    const [tx, ty, tz] = bone.position;
    let x = tx * scaleY;
    let y = baseY + ty * scaleY;
    let z = centerZ + tz * scaleY;

    // Fit arms laterally & match A-Pose / T-Pose height
    if (
      bone.name.startsWith('LeftArm') ||
      bone.name.startsWith('LeftForeArm') ||
      bone.name.startsWith('LeftHand') ||
      bone.name.startsWith('RightArm') ||
      bone.name.startsWith('RightForeArm') ||
      bone.name.startsWith('RightHand')
    ) {
      const sign = bone.name.startsWith('Left') ? 1 : -1;
      const distFromShoulder = Math.max(0, Math.abs(tx) - FICTOR_PROPORTIONS.shoulderX) * scaleY;
      const t =
        distFromShoulder /
        Math.max(1e-4, (FICTOR_PROPORTIONS.handTipX - FICTOR_PROPORTIONS.shoulderX) * scaleY);
      x = sign * (baseShoulderX + distFromShoulder * armSpanRatio);
      y += armDropY * t;
    }

    // Fit leg spacing horizontally to detected stance
    if (
      bone.name.startsWith('LeftUpLeg') ||
      bone.name.startsWith('LeftLeg') ||
      bone.name.startsWith('LeftFoot') ||
      bone.name.startsWith('LeftToe') ||
      bone.name.startsWith('RightUpLeg') ||
      bone.name.startsWith('RightLeg') ||
      bone.name.startsWith('RightFoot') ||
      bone.name.startsWith('RightToe')
    ) {
      const sign = bone.name.startsWith('Left') ? 1 : -1;
      const legRatio = legOffsetX / Math.max(1e-4, FICTOR_PROPORTIONS.hipX * scaleY);
      x = sign * Math.abs(tx) * scaleY * legRatio;
    }

    return {
      name: bone.name,
      parent: bone.parent,
      position: [centerX + x, y, z],
    };
  });

  // Append 4 pure attachment socket bones for weapons, holsters, and vehicle seating
  const byName = new Map<string, BoneSpec>();
  fittedCore.forEach((b) => byName.set(b.name, b));
  const rHand = byName.get('RightHand')!;
  const rTip = byName.get('RightHandMiddle4')!;
  const lHand = byName.get('LeftHand')!;
  const lTip = byName.get('LeftHandMiddle4')!;
  const spine2 = byName.get('Spine2')!;
  const hips = byName.get('Hips')!;

  const socketBones: BoneSpec[] = [
    {
      name: 'RightHand_Weapon',
      parent: 'RightHand',
      position: [
        rHand.position[0] + (rTip.position[0] - rHand.position[0]) * 0.48,
        rHand.position[1] + (rTip.position[1] - rHand.position[1]) * 0.48,
        rHand.position[2] + 0.025 * scaleY,
      ],
    },
    {
      name: 'LeftHand_Weapon',
      parent: 'LeftHand',
      position: [
        lHand.position[0] + (lTip.position[0] - lHand.position[0]) * 0.48,
        lHand.position[1] + (lTip.position[1] - lHand.position[1]) * 0.48,
        lHand.position[2] + 0.025 * scaleY,
      ],
    },
    {
      name: 'Spine_BackSocket',
      parent: 'Spine2',
      position: [
        spine2.position[0],
        spine2.position[1] + 0.02 * scaleY,
        spine2.position[2] - 0.14 * scaleY,
      ],
    },
    {
      name: 'Hips_SeatSocket',
      parent: 'Hips',
      position: [hips.position[0], hips.position[1] - 0.06 * scaleY, hips.position[2]],
    },
  ];

  return [...fittedCore, ...socketBones];
}

function distToSegmentSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-8) {
    const dx = px - ax;
    const dy = py - ay;
    const dz = pz - az;
    return dx * dx + dy * dy + dz * dz;
  }
  let t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

const LEAF_SKIP = new Set([
  'HeadTop_End',
  'LeftHandMiddle4',
  'RightHandMiddle4',
  'LeftToe_End',
  'RightToe_End',
  'RightHand_Weapon',
  'LeftHand_Weapon',
  'Spine_BackSocket',
  'Hips_SeatSocket',
]);

/**
 * Computes smooth, anatomically isolated 4-influence skinning weights per vertex.
 * Tighter joint falloff + wrist/arm/leg gating prevents torso bleed onto hands
 * (weapon grip distortion) and cross-leg pull (seated car pose tearing).
 */
export function computeVertexSkinWeights(
  vertices: Float32Array,
  bones: BoneSpec[],
): ComputedSkinWeights {
  const vCount = Math.floor(vertices.length / 3);
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);
  const primaryBoneIndex = new Uint16Array(vCount);

  const byName = new Map<string, number>();
  bones.forEach((b, idx) => byName.set(b.name, idx));

  const hipsBone = bones[byName.get('Hips') ?? 0];
  const headBone = bones[byName.get('Head') ?? 0];
  const leftShoulderBone = bones[byName.get('LeftArm') ?? 0];
  const leftWristBone = bones[byName.get('LeftHand') ?? 0];
  const centerX = hipsBone ? hipsBone.position[0] : 0;
  const hipsY = hipsBone ? hipsBone.position[1] : 0.89;
  const shoulderX = leftShoulderBone ? Math.abs(leftShoulderBone.position[0] - centerX) : 0.195;
  const wristX = leftWristBone ? Math.abs(leftWristBone.position[0] - centerX) : 0.71;
  const shoulderY = leftShoulderBone ? leftShoulderBone.position[1] : hipsY + 0.48;
  const height = Math.max(0.2, headBone ? (headBone.position[1] - hipsY) * 2.5 : 1.78);
  const sideGate = height * 0.012;

  // Build deformation segments (parent -> child) for every non-leaf, non-socket bone
  const segments: Array<{
    boneIdx: number;
    name: string;
    side: -1 | 0 | 1;
    zone: 'torso' | 'arm' | 'hand' | 'leg' | 'head';
    ax: number;
    ay: number;
    az: number;
    bx: number;
    by: number;
    bz: number;
  }> = [];

  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    if (LEAF_SKIP.has(b.name)) continue;

    // Pick primary child for segment direction (never pick weapon sockets as segment tips)
    const child = bones.find(
      (c) =>
        c.parent === b.name &&
        !c.name.includes('Socket') &&
        !c.name.includes('Weapon') &&
        !c.name.includes('Shoulder') &&
        !c.name.includes('UpLeg'),
    );
    const a = b.position;
    const end = child ? child.position : b.position;
    const side: -1 | 0 | 1 = b.name.startsWith('Left') ? 1 : b.name.startsWith('Right') ? -1 : 0;
    let zone: 'torso' | 'arm' | 'hand' | 'leg' | 'head' = 'torso';
    if (b.name.includes('Hand')) zone = 'hand';
    else if (b.name.includes('Arm') || b.name.includes('ForeArm')) zone = 'arm';
    else if (b.name.includes('Leg') || b.name.includes('Foot') || b.name.includes('Toe')) zone = 'leg';
    else if (b.name.includes('Head') || b.name.includes('Neck')) zone = 'head';

    segments.push({
      boneIdx: i,
      name: b.name,
      side,
      zone,
      ax: a[0],
      ay: a[1],
      az: a[2],
      bx: end[0],
      by: end[1],
      bz: end[2],
    });
  }

  const eps = Math.pow(height * 0.016, 2);
  const topIdx = [0, 0, 0, 0];
  const topW = [0, 0, 0, 0];

  for (let v = 0; v < vCount; v++) {
    const vx = vertices[v * 3];
    const vy = vertices[v * 3 + 1];
    const vz = vertices[v * 3 + 2];
    const dxCenter = vx - centerX;
    const absX = Math.abs(dxCenter);

    const isHandZone = absX > wristX * 0.94 && vy > hipsY + height * 0.04;
    const isOuterArmZone = absX > shoulderX * 1.12 && vy > hipsY + height * 0.04 && vy < shoulderY + height * 0.14;
    const isLegZone = vy < hipsY + height * 0.02;

    topIdx[0] = topIdx[1] = topIdx[2] = topIdx[3] = 0;
    topW[0] = topW[1] = topW[2] = topW[3] = 0;

    for (let s = 0; s < segments.length; s++) {
      const seg = segments[s];

      // Strict left/right separation so weapons & seated knees never pull the opposite side
      if (isLegZone) {
        if (seg.side === 1 && dxCenter < -sideGate * 0.6) continue;
        if (seg.side === -1 && dxCenter > sideGate * 0.6) continue;
      } else {
        if (seg.side === 1 && dxCenter < -sideGate * 1.2) continue;
        if (seg.side === -1 && dxCenter > sideGate * 1.2) continue;
      }

      const dSq = distToSegmentSq(vx, vy, vz, seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz);
      const baseInv = 1 / (dSq + eps);
      // Cubic falloff over d^2 (= 1/d^6) produces crisp elbow/knee/wrist deformation for games
      let w = baseInv * baseInv * baseInv;

      // Boost matching anatomical zone to prevent torso bleed on hands/arms & hip bleed on thighs
      if (isHandZone) {
        if (seg.zone === 'hand') w *= 6.5;
        else if (seg.zone === 'torso' || seg.zone === 'head') w *= 0.015;
      } else if (isOuterArmZone) {
        if (seg.zone === 'arm' || seg.zone === 'hand') w *= 3.2;
        else if (seg.zone === 'torso') w *= 0.05;
      } else if (absX < shoulderX * 0.88 && vy > hipsY + height * 0.05) {
        // Keep central chest/jacket firmly bound to spine/neck rather than clavicle/arms
        if (seg.zone === 'arm' || seg.zone === 'hand') w *= 0.08;
      } else if (isLegZone && vy < hipsY - height * 0.06) {
        if (seg.zone === 'leg') w *= 3.2;
        else if (seg.zone === 'torso') w *= 0.05;
      }

      if (w > topW[3]) {
        topW[3] = w;
        topIdx[3] = seg.boneIdx;
        for (let k = 2; k >= 0; k--) {
          if (topW[k + 1] > topW[k]) {
            const tw = topW[k];
            topW[k] = topW[k + 1];
            topW[k + 1] = tw;
            const ti = topIdx[k];
            topIdx[k] = topIdx[k + 1];
            topIdx[k + 1] = ti;
          }
        }
      }
    }

    const sum = topW[0] + topW[1] + topW[2] + topW[3];
    const base = v * 4;
    if (sum > 0) {
      for (let k = 0; k < 4; k++) {
        skinIndices[base + k] = topIdx[k];
        skinWeights[base + k] = topW[k] / sum;
      }
      primaryBoneIndex[v] = topIdx[0];
    } else {
      skinIndices[base] = 0;
      skinWeights[base] = 1;
      primaryBoneIndex[v] = 0;
    }
  }

  // Smooth jagged transitions at armpits/hips/collar on real meshes (skip tiny synthetic fixtures)
  if (vCount >= 24) {
    smoothSkinWeightsPass(vertices, skinIndices, skinWeights, height * 0.042, 0.32);
    for (let v = 0; v < vCount; v++) {
      primaryBoneIndex[v] = skinIndices[v * 4];
    }
  }

  return { skinIndices, skinWeights, primaryBoneIndex };
}

/**
 * Converts per-vertex 4-influence skin arrays into FBX Cluster lists per bone.
 */
export function buildSkinClustersFromWeights(
  skinIndices: Uint16Array,
  skinWeights: Float32Array,
  bones: BoneSpec[],
  minWeight = 0.01,
): SkinClusterData[] {
  const vCount = Math.floor(skinIndices.length / 4);
  const buckets = new Map<number, { indices: number[]; weights: number[] }>();

  for (let v = 0; v < vCount; v++) {
    const base = v * 4;
    for (let k = 0; k < 4; k++) {
      const w = skinWeights[base + k];
      if (w < minWeight) continue;
      const bIdx = skinIndices[base + k];
      let bucket = buckets.get(bIdx);
      if (!bucket) {
        bucket = { indices: [], weights: [] };
        buckets.set(bIdx, bucket);
      }
      bucket.indices.push(v);
      bucket.weights.push(Number(w.toFixed(5)));
    }
  }

  const clusters: SkinClusterData[] = [];
  buckets.forEach((data, bIdx) => {
    const spec = bones[bIdx];
    if (spec && data.indices.length > 0) {
      clusters.push({
        boneName: spec.name,
        indices: data.indices,
        weights: data.weights,
      });
    }
  });
  return clusters;
}
