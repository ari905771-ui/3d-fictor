import { BoneSpec } from './characterSpec';

export type WeightBrushMode = 'add' | 'subtract' | 'smooth';

/**
 * Blender-standard 5-stop Weight Paint heatmap gradient:
 * 0.00 = Blue -> 0.25 = Cyan -> 0.50 = Green -> 0.75 = Yellow -> 1.00 = Red
 */
export function weightToHeatmapRgb(rawWeight: number): [number, number, number] {
  const w = Math.max(0, Math.min(1, Number.isFinite(rawWeight) ? rawWeight : 0));
  if (w < 0.25) {
    const t = w / 0.25;
    return [0.02, 0.12 + t * 0.76, 0.92 + t * 0.08];
  }
  if (w < 0.5) {
    const t = (w - 0.25) / 0.25;
    return [0.02 + t * 0.1, 0.88 - t * 0.04, 1.0 - t * 0.68];
  }
  if (w < 0.75) {
    const t = (w - 0.5) / 0.25;
    return [0.12 + t * 0.86, 0.84 + t * 0.08, 0.32 - t * 0.28];
  }
  const t = (w - 0.75) / 0.25;
  return [0.98, 0.92 - t * 0.78, 0.04 + t * 0.04];
}

/**
 * Builds an RGB vertex color buffer representing how strongly each vertex is
 * influenced by `targetBoneIdx` inside 4-influence skinIndex / skinWeight arrays.
 */
export function buildWeightHeatmapColors(
  skinIndices: ArrayLike<number>,
  skinWeights: ArrayLike<number>,
  targetBoneIdx: number,
): Float32Array {
  const vCount = Math.floor(skinIndices.length / 4);
  const colors = new Float32Array(vCount * 3);

  for (let v = 0; v < vCount; v++) {
    const base4 = v * 4;
    let total = 0;
    for (let k = 0; k < 4; k++) {
      if (skinIndices[base4 + k] === targetBoneIdx && skinWeights[base4 + k] > 0) {
        total += skinWeights[base4 + k];
      }
    }
    const [r, g, b] = weightToHeatmapRgb(total);
    colors[v * 3] = r;
    colors[v * 3 + 1] = g;
    colors[v * 3 + 2] = b;
  }

  return colors;
}

/**
 * Applies a 3D spherical Weight Paint brush stroke onto skinIndices/skinWeights
 * around `brushCenter` in world/mesh space, always keeping weights normalized to 1.0.
 */
export function paintSkinWeightsInRadius(
  positions: ArrayLike<number>,
  skinIndices: Uint16Array,
  skinWeights: Float32Array,
  targetBoneIdx: number,
  brushCenter: [number, number, number],
  radius: number,
  strength: number,
  mode: WeightBrushMode,
  fallbackBoneIdx = 0,
): number {
  const vCount = Math.floor(positions.length / 3);
  const safeRadius = Math.max(0.02, radius);
  const rSq = safeRadius * safeRadius;
  const cx = brushCenter[0];
  const cy = brushCenter[1];
  const cz = brushCenter[2];
  let modified = 0;

  // For smooth mode, precompute neighbor average weight of targetBoneIdx within radius
  let smoothedAvgWeight = 0;
  if (mode === 'smooth') {
    let wSum = 0;
    let count = 0;
    for (let v = 0; v < vCount; v++) {
      const dx = positions[v * 3] - cx;
      const dy = positions[v * 3 + 1] - cy;
      const dz = positions[v * 3 + 2] - cz;
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        const b4 = v * 4;
        for (let k = 0; k < 4; k++) {
          if (skinIndices[b4 + k] === targetBoneIdx) wSum += skinWeights[b4 + k];
        }
        count++;
      }
    }
    smoothedAvgWeight = count > 0 ? wSum / count : 0;
  }

  for (let v = 0; v < vCount; v++) {
    const dx = positions[v * 3] - cx;
    const dy = positions[v * 3 + 1] - cy;
    const dz = positions[v * 3 + 2] - cz;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq > rSq) continue;

    const distNorm = Math.sqrt(dSq) / safeRadius;
    const falloff = 1 - distNorm * distNorm;
    const delta = Math.max(0.01, Math.min(1, strength)) * falloff;
    const b4 = v * 4;

    // Extract 4 slots into dense map
    const weights = new Map<number, number>();
    for (let k = 0; k < 4; k++) {
      const b = skinIndices[b4 + k];
      const w = skinWeights[b4 + k];
      if (w > 0) weights.set(b, (weights.get(b) ?? 0) + w);
    }

    const curTarget = weights.get(targetBoneIdx) ?? 0;
    let nextTarget = curTarget;

    if (mode === 'add') {
      nextTarget = Math.min(1, curTarget + delta * (1 - curTarget * 0.35));
    } else if (mode === 'subtract') {
      nextTarget = Math.max(0, curTarget - delta);
    } else {
      nextTarget = curTarget + (smoothedAvgWeight - curTarget) * Math.min(1, delta * 0.85);
    }

    // Scale other weights so total remains 1.0
    const otherSum = Array.from(weights.entries())
      .filter(([b]) => b !== targetBoneIdx)
      .reduce((acc, [, val]) => acc + val, 0);

    const remaining = Math.max(0, 1 - nextTarget);
    const updated: Array<[number, number]> = [];
    if (nextTarget > 0.002) {
      updated.push([targetBoneIdx, nextTarget]);
    }

    if (remaining > 0.002) {
      if (otherSum > 1e-4) {
        for (const [b, val] of weights.entries()) {
          if (b === targetBoneIdx) continue;
          const scaled = (val / otherSum) * remaining;
          if (scaled > 0.002) updated.push([b, scaled]);
        }
      } else {
        const fb = targetBoneIdx === fallbackBoneIdx ? 1 : fallbackBoneIdx;
        updated.push([fb, remaining]);
      }
    }

    updated.sort((a, b) => b[1] - a[1]);
    const top4 = updated.slice(0, 4);
    const normSum = top4.reduce((acc, [, val]) => acc + val, 0) || 1;

    for (let k = 0; k < 4; k++) {
      if (k < top4.length) {
        skinIndices[b4 + k] = top4[k][0];
        skinWeights[b4 + k] = top4[k][1] / normSum;
      } else {
        skinIndices[b4 + k] = 0;
        skinWeights[b4 + k] = 0;
      }
    }
    modified++;
  }

  return modified;
}

/**
 * Spatial smoothing pass over all vertices of a SkinnedMesh to soften sharp
 * clothing/armpit/hip weight transitions (eliminates harsh tearing creases).
 */
export function smoothSkinWeightsPass(
  positions: ArrayLike<number>,
  skinIndices: Uint16Array,
  skinWeights: Float32Array,
  radius = 0.08,
  blend = 0.45,
): void {
  const vCount = Math.floor(positions.length / 3);
  if (vCount === 0) return;

  const cellSize = Math.max(0.03, radius);
  const grid = new Map<string, number[]>();
  const cellKey = (x: number, y: number, z: number) =>
    `${Math.floor(x / cellSize)}_${Math.floor(y / cellSize)}_${Math.floor(z / cellSize)}`;

  for (let v = 0; v < vCount; v++) {
    const key = cellKey(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
    let arr = grid.get(key);
    if (!arr) {
      arr = [];
      grid.set(key, arr);
    }
    arr.push(v);
  }

  const nextIdx = new Uint16Array(skinIndices.length);
  const nextW = new Float32Array(skinWeights.length);
  const rSq = radius * radius;

  for (let v = 0; v < vCount; v++) {
    const vx = positions[v * 3];
    const vy = positions[v * 3 + 1];
    const vz = positions[v * 3 + 2];
    const gx = Math.floor(vx / cellSize);
    const gy = Math.floor(vy / cellSize);
    const gz = Math.floor(vz / cellSize);

    const accum = new Map<number, number>();
    let totalWeight = 0;

    // Own vertex weight with (1 - blend)
    const selfB4 = v * 4;
    for (let k = 0; k < 4; k++) {
      const w = skinWeights[selfB4 + k];
      if (w > 0) {
        const b = skinIndices[selfB4 + k];
        accum.set(b, (accum.get(b) ?? 0) + w * (1 - blend));
        totalWeight += w * (1 - blend);
      }
    }

    // Neighbor contribution
    const neighborAccum = new Map<number, number>();
    let neighborCount = 0;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        for (let oz = -1; oz <= 1; oz++) {
          const list = grid.get(`${gx + ox}_${gy + oy}_${gz + oz}`);
          if (!list) continue;
          for (let li = 0; li < list.length; li++) {
            const nv = list[li];
            if (nv === v) continue;
            const dx = positions[nv * 3] - vx;
            const dy = positions[nv * 3 + 1] - vy;
            const dz = positions[nv * 3 + 2] - vz;
            if (dx * dx + dy * dy + dz * dz <= rSq) {
              const nb4 = nv * 4;
              for (let k = 0; k < 4; k++) {
                const nw = skinWeights[nb4 + k];
                if (nw > 0) {
                  const nb = skinIndices[nb4 + k];
                  neighborAccum.set(nb, (neighborAccum.get(nb) ?? 0) + nw);
                }
              }
              neighborCount++;
              if (neighborCount >= 16) break;
            }
          }
          if (neighborCount >= 16) break;
        }
        if (neighborCount >= 16) break;
      }
      if (neighborCount >= 16) break;
    }

    if (neighborCount > 0) {
      for (const [b, sumVal] of neighborAccum.entries()) {
        const contrib = (sumVal / neighborCount) * blend;
        accum.set(b, (accum.get(b) ?? 0) + contrib);
        totalWeight += contrib;
      }
    }

    const sorted = Array.from(accum.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const norm = sorted.reduce((acc, [, val]) => acc + val, 0) || totalWeight || 1;
    for (let k = 0; k < 4; k++) {
      if (k < sorted.length) {
        nextIdx[selfB4 + k] = sorted[k][0];
        nextW[selfB4 + k] = sorted[k][1] / norm;
      }
    }
  }

  skinIndices.set(nextIdx);
  skinWeights.set(nextW);
}

/**
 * Helper to look up bone index safely by name in BoneSpec[].
 */
export function findBoneIndexByName(bones: BoneSpec[] | null | undefined, boneName: string): number {
  if (!bones) return -1;
  return bones.findIndex((b) => b.name === boneName);
}
