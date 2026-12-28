import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFbxAscii,
  buildObjAndMtl,
  computeExportStats,
  encodeFbxPolygonIndices,
  ExportMaterialData,
  ExportMeshData,
} from './fbxExporter';
import {
  HUMANOID_BONES,
  LIGHTING_PRESETS,
  buildBoneIndexMap,
  cartesianToSphericalLight,
  getLocalBoneOffset,
  remapBoneNameForEngine,
  sphericalToCartesianLight,
} from './characterSpec';
import {
  buildSkinClustersFromWeights,
  computeVertexSkinWeights,
  fitHumanoidBonesToBounds,
} from './autoRig';
import {
  computeNormalizationTransform,
  isSupportedGlbFilename,
  isSupportedModelFilename,
  sanitizeModelName,
} from './uploadedModel';
import { POSE_ROTATIONS } from './characterSpec';
import { evaluateAnimationFrame } from './animations';
import {
  buildWeightHeatmapColors,
  paintSkinWeightsInRadius,
  smoothSkinWeightsPass,
  weightToHeatmapRgb,
} from './weightPaint';

const sampleMesh: ExportMeshData = {
  name: 'Jacket_Torso',
  materialName: 'Jacket_Black',
  boneName: 'Spine1',
  vertices: new Float32Array([
    0, 0, 0,
    1, 0, 0,
    0, 1, 0,
  ]),
  normals: new Float32Array([
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
  ]),
  uvs: new Float32Array([
    0, 0,
    1, 0,
    0, 1,
  ]),
  indices: new Uint32Array([0, 1, 2]),
};

const sampleMaterials: ExportMaterialData[] = [
  {
    name: 'Jacket_Black',
    diffuse: [0.08, 0.08, 0.09],
    specular: [0.4, 0.4, 0.42],
    emissive: [0, 0, 0],
    shininess: 28,
  },
];

test('encodeFbxPolygonIndices encodes last vertex of each triangle as bitwise negative', () => {
  const encoded = encodeFbxPolygonIndices(6, new Uint32Array([0, 1, 2, 2, 1, 3]));
  assert.deepEqual(encoded, [0, 1, -3, 2, 1, -4]);

  const unindexed = encodeFbxPolygonIndices(3, null);
  assert.deepEqual(unindexed, [0, 1, -3]);
});

test('buildFbxAscii emits balanced braces, FBX 7.4 header, valid counts, and connections', () => {
  const fbx = buildFbxAscii([sampleMesh], sampleMaterials, {
    modelName: 'FICTOR',
    unitScale: 'cm',
    upAxis: 'Y',
    includeSkeleton: true,
    includeSkinning: true,
    includeMaterials: true,
  });

  assert.match(fbx, /FBXVersion: 7400/);
  assert.match(fbx, /ObjectType: "Geometry"/);
  assert.match(fbx, /ObjectType: "NodeAttribute"/);
  assert.match(fbx, /ObjectType: "Deformer"/);
  assert.match(fbx, /Model::Hips/);
  assert.match(fbx, /Model::LeftHand/);
  assert.match(fbx, /SubDeformer::Spine1_Cluster/);

  // Verify every brace is balanced
  let depth = 0;
  for (const ch of fbx) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    assert.ok(depth >= 0, 'Closing brace appeared before matching opening brace');
  }
  assert.equal(depth, 0, 'Unbalanced braces in FBX ASCII output');

  // Verify every Connections ID references an existing object ID (or 0 root node)
  const definedIds = new Set<string>(['0']);
  const defMatches = fbx.matchAll(/^\t(?:Model|Geometry|NodeAttribute|Material|Deformer): (\d+),/gm);
  for (const m of defMatches) definedIds.add(m[1]);

  const connMatches = fbx.matchAll(/^\tC: "OO",(\d+),(\d+)/gm);
  let connCount = 0;
  for (const m of connMatches) {
    connCount++;
    assert.ok(definedIds.has(m[1]), `Missing source ID ${m[1]}`);
    assert.ok(definedIds.has(m[2]), `Missing target ID ${m[2]}`);
  }
  assert.ok(connCount > HUMANOID_BONES.length);
});

test('buildFbxAscii respects Z-up axis and meter unit scale options', () => {
  const fbx = buildFbxAscii([sampleMesh], sampleMaterials, {
    modelName: 'FICTOR_Z',
    unitScale: 'm',
    upAxis: 'Z',
    includeSkeleton: false,
    includeSkinning: false,
    includeMaterials: false,
  });

  assert.match(fbx, /P: "UpAxis", "int", "Integer", "",2/);
  assert.match(fbx, /P: "UnitScaleFactor", "double", "Number", "",100/);
  assert.doesNotMatch(fbx, /ObjectType: "NodeAttribute"/);
  assert.doesNotMatch(fbx, /ObjectType: "Material"/);
});

test('humanoid skeleton hierarchy is complete, symmetric, and has valid parent offsets', () => {
  const map = buildBoneIndexMap(HUMANOID_BONES);
  assert.ok(map.has('Hips'));
  assert.ok(map.has('Head'));
  assert.ok(map.has('LeftArm'));
  assert.ok(map.has('RightArm'));

  const leftArm = HUMANOID_BONES[map.get('LeftArm')!];
  const rightArm = HUMANOID_BONES[map.get('RightArm')!];
  assert.equal(leftArm.position[0], -rightArm.position[0]);
  assert.equal(leftArm.position[1], rightArm.position[1]);

  const spineLocal = getLocalBoneOffset(HUMANOID_BONES[map.get('Spine')!], HUMANOID_BONES);
  assert.ok(spineLocal[1] > 0);
});

test('buildObjAndMtl emits valid OBJ geometry and MTL definitions', () => {
  const { obj, mtl } = buildObjAndMtl([sampleMesh], sampleMaterials, 'FICTOR');
  assert.match(obj, /mtllib FICTOR\.mtl/);
  assert.match(obj, /o Jacket_Torso/);
  assert.match(obj, /f 1\/1\/1 2\/2\/2 3\/3\/3/);
  assert.match(mtl, /newmtl Jacket_Black/);
  const stats = computeExportStats([sampleMesh], sampleMaterials);
  assert.equal(stats.vertices, 3);
  assert.equal(stats.triangles, 1);
  assert.equal(stats.bones, HUMANOID_BONES.length);
});

test('directional light spherical/cartesian conversion round-trips lighting presets accurately', () => {
  for (const preset of LIGHTING_PRESETS) {
    const { azimuthDeg, elevationDeg, radius } = cartesianToSphericalLight(preset.keyPos);
    assert.ok(azimuthDeg >= 0 && azimuthDeg <= 360);
    assert.ok(elevationDeg >= 10 && elevationDeg <= 85);
    assert.ok(radius > 0);
    const [rx, ry, rz] = sphericalToCartesianLight(azimuthDeg, elevationDeg, radius);
    assert.ok(Math.abs(rx - preset.keyPos[0]) < 0.15);
    assert.ok(Math.abs(ry - preset.keyPos[1]) < 0.15);
    assert.ok(Math.abs(rz - preset.keyPos[2]) < 0.15);
  }

  // Azimuth 0° points straight from +Z, +90° points from +X
  const front = sphericalToCartesianLight(0, 45, 4);
  assert.ok(Math.abs(front[0]) < 1e-4);
  assert.ok(front[2] > 2.8);
  const side = sphericalToCartesianLight(90, 45, 4);
  assert.ok(side[0] > 2.8);
  assert.ok(Math.abs(side[2]) < 1e-4);
});

test('uploaded GLB helpers validate extensions, sanitize names, and normalize bounds onto floor', () => {
  assert.equal(isSupportedGlbFilename('hero_rig.glb'), true);
  assert.equal(isSupportedGlbFilename('scene.GLTF'), true);
  assert.equal(isSupportedGlbFilename('character.fbx'), false);
  assert.equal(isSupportedGlbFilename('texture.png'), false);

  assert.equal(sanitizeModelName('My Hero (v2).glb'), 'My_Hero_v2');
  assert.equal(sanitizeModelName('...glb'), 'Uploaded_Model');

  // Tall off-center model: min Y = 2, max Y = 6 (height 4), center X = 3, Z = -2
  const norm = computeNormalizationTransform([2, 2, -3], [4, 6, -1], 2.0, 3.0);
  assert.equal(norm.scale, 0.5);
  assert.ok(Math.abs(norm.offset[0] - -1.5) < 1e-6);
  assert.ok(Math.abs(norm.offset[1] - -1.0) < 1e-6);
  assert.ok(Math.abs(norm.offset[2] - 1.0) < 1e-6);

  // Very wide model gets clamped by maxExtent
  const wide = computeNormalizationTransform([-10, 0, -1], [10, 1, 1], 1.8, 2.6);
  assert.ok(20 * wide.scale <= 2.600001);
});

test('auto-rig fits 27 humanoid bones to bounds, normalizes skin weights, and emits valid multi-bone FBX clusters', () => {
  // Synthetic T-pose sample vertices (head, torso, left/right outstretched arms, left/right legs)
  const sampleVerts = new Float32Array([
    0, 1.75, 0,
    -0.8, 1.38, 0,
    0.8, 1.38, 0,
    -0.12, 0.2, 0,
    0.12, 0.2, 0,
    0, 0.9, 0,
  ]);
  const bones = fitHumanoidBonesToBounds([-0.8, 0, -0.2], [0.8, 1.8, 0.2], sampleVerts);
  assert.equal(bones.length, HUMANOID_BONES.length + 4);
  assert.ok(bones.some((b) => b.name === 'RightHand_Weapon'));
  assert.ok(bones.some((b) => b.name === 'LeftHand_Weapon'));
  assert.ok(bones.some((b) => b.name === 'Spine_BackSocket'));
  assert.ok(bones.some((b) => b.name === 'Hips_SeatSocket'));

  const leftHand = bones.find((b) => b.name === 'LeftHandMiddle4')!;
  const rightHand = bones.find((b) => b.name === 'RightHandMiddle4')!;
  assert.ok(leftHand.position[0] > 0.7);
  assert.ok(rightHand.position[0] < -0.7);

  const weights = computeVertexSkinWeights(sampleVerts, bones);
  const vCount = sampleVerts.length / 3;
  for (let v = 0; v < vCount; v++) {
    const sum =
      weights.skinWeights[v * 4] +
      weights.skinWeights[v * 4 + 1] +
      weights.skinWeights[v * 4 + 2] +
      weights.skinWeights[v * 4 + 3];
    assert.ok(Math.abs(sum - 1) < 1e-4, `Vertex ${v} weight sum expected 1, got ${sum}`);
  }

  // Vertex on character's left arm (+X) must drive cleanly from LeftHand (never torso/Right)
  const leftArmBoneName = bones[weights.primaryBoneIndex[2]].name;
  assert.equal(leftArmBoneName, 'LeftHand', `Expected LeftHand on +X hand vertex, got ${leftArmBoneName}`);
  const rightArmBoneName = bones[weights.primaryBoneIndex[1]].name;
  assert.equal(rightArmBoneName, 'RightHand', `Expected RightHand on -X hand vertex, got ${rightArmBoneName}`);
  assert.equal(remapBoneNameForEngine('RightHand_Weapon', 'unreal'), 'weapon_r');
  assert.equal(remapBoneNameForEngine('Hips_SeatSocket', 'unreal'), 'seat_root');

  const clusters = buildSkinClustersFromWeights(weights.skinIndices, weights.skinWeights, bones);
  assert.ok(clusters.length >= 3);

  const fbxUnreal = buildFbxAscii(
    [
      {
        name: 'AutoRigged_Hero',
        materialName: 'Jacket_Black',
        boneName: 'Hips',
        vertices: sampleVerts,
        normals: new Float32Array(sampleVerts.length).fill(0),
        uvs: null,
        indices: new Uint32Array([0, 1, 5, 0, 5, 2]),
        skinClusters: clusters,
      },
    ],
    sampleMaterials,
    {
      modelName: 'Hero',
      unitScale: 'cm',
      upAxis: 'Z',
      includeSkeleton: true,
      includeSkinning: true,
      includeMaterials: true,
      bones,
      gameEngine: 'unreal',
    },
  );

  assert.match(fbxUnreal, /Model::pelvis/);
  assert.match(fbxUnreal, /Model::upperarm_l/);
  assert.match(fbxUnreal, /SubDeformer::/);
  assert.equal(remapBoneNameForEngine('LeftArm', 'unreal'), 'upperarm_l');
  assert.equal(remapBoneNameForEngine('LeftArm', 'godot'), 'LeftUpperArm');
  assert.equal(remapBoneNameForEngine('LeftArm', 'unity'), 'LeftArm');
  assert.equal(remapBoneNameForEngine('LeftArm', 'blender'), 'LeftArm');

  let depth = 0;
  for (const ch of fbxUnreal) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    assert.ok(depth >= 0);
  }
  assert.equal(depth, 0);
});

test('isSupportedModelFilename accepts glb/gltf/fbx/obj and rejects non-3D files', () => {
  assert.equal(isSupportedModelFilename('hero.glb'), true);
  assert.equal(isSupportedModelFilename('hero.GLTF'), true);
  assert.equal(isSupportedModelFilename('hero.fbx'), true);
  assert.equal(isSupportedModelFilename('hero.OBJ'), true);
  assert.equal(isSupportedModelFilename('photo.png'), false);
  assert.equal(isSupportedModelFilename('notes.txt'), false);
});

test('procedural animations and aimRifle obey right-hand rule arm/leg directions', () => {
  // Aim Rifle holds arms nearly level (small Z droop) and aimed forward (+Z)
  const aim = POSE_ROTATIONS.aimRifle;
  assert.ok(aim.RightArm[1] > 1.2, 'RightArm must swing forward (+Y) in aimRifle');
  assert.ok(aim.LeftArm[1] < -0.6, 'LeftArm must swing forward (-Y) in aimRifle');
  assert.ok(Math.abs(aim.RightArm[2]) < 0.15, 'RightArm must stay level horizontally in aimRifle');
  assert.ok(Math.abs(aim.LeftArm[2]) < 0.15, 'LeftArm must stay level horizontally in aimRifle');

  // Walk cycle alternates left/right legs and swings arms contra-laterally
  const walkFrame = evaluateAnimationFrame('walk', 0.25);
  assert.ok(walkFrame.rotations.LeftUpLeg[0] * walkFrame.rotations.RightUpLeg[0] < 0);
  assert.ok(walkFrame.rotations.LeftArm[0] * walkFrame.rotations.RightArm[0] < 0);
  assert.ok(walkFrame.rotations.LeftUpLeg[0] * walkFrame.rotations.LeftArm[0] < 0);

  // Wave raises right arm UP (negative Z for -X bone)
  const waveFrame = evaluateAnimationFrame('wave', 0.2);
  assert.ok(waveFrame.rotations.RightArm[2] < 0, 'RightArm must raise upward (-Z) when waving');
  assert.ok(waveFrame.rotations.RightForeArm[2] < -0.5, 'RightForeArm must bend upward when waving');

  // Every clip emits finite rotations
  for (const clip of ['idle', 'walk', 'run', 'wave', 'aimRifle', 'driveCar'] as const) {
    const frame = evaluateAnimationFrame(clip, 0.4);
    assert.ok(Number.isFinite(frame.hipsOffsetY));
    assert.ok(Object.keys(frame.rotations).length > 0);
    for (const rot of Object.values(frame.rotations)) {
      assert.ok(rot.every(Number.isFinite), `Non-finite rotation in ${clip}`);
    }
  }
});

test('weightPaint generates Blender heatmap colors, normalizes painted strokes, and smooths skin seams', () => {
  const blue = weightToHeatmapRgb(0);
  const green = weightToHeatmapRgb(0.5);
  const red = weightToHeatmapRgb(1);
  assert.ok(blue[2] > 0.85 && blue[0] < 0.1, '0.0 weight must map to deep blue');
  assert.ok(green[1] > 0.75, '0.5 weight must map to bright green');
  assert.ok(red[0] > 0.9 && red[2] < 0.15, '1.0 weight must map to bright red');

  const positions = new Float32Array([
    0, 0, 0,
    0.05, 0, 0,
    0.5, 0, 0,
  ]);
  const skinIndices = new Uint16Array([
    0, 1, 0, 0,
    0, 1, 0, 0,
    1, 0, 0, 0,
  ]);
  const skinWeights = new Float32Array([
    0.2, 0.8, 0, 0,
    0.2, 0.8, 0, 0,
    1.0, 0, 0, 0,
  ]);

  const heatmap = buildWeightHeatmapColors(skinIndices, skinWeights, 0);
  assert.equal(heatmap.length, 9);
  assert.ok(heatmap[6] < 0.1 && heatmap[8] > 0.85, 'Vertex 2 with zero bone-0 weight must render blue');

  // Paint bone 0 at origin with radius 0.15 -> modifies vertices 0 and 1, leaves vertex 2 untouched
  const modified = paintSkinWeightsInRadius(
    positions,
    skinIndices,
    skinWeights,
    0,
    [0, 0, 0],
    0.15,
    0.6,
    'add',
    1,
  );
  assert.equal(modified, 2);

  for (let v = 0; v < 3; v++) {
    const sum =
      skinWeights[v * 4] + skinWeights[v * 4 + 1] + skinWeights[v * 4 + 2] + skinWeights[v * 4 + 3];
    assert.ok(Math.abs(sum - 1) < 1e-4, `Vertex ${v} weight sum must remain normalized to 1.0`);
  }

  // Subtract brush reduces target bone weight and stays normalized
  paintSkinWeightsInRadius(positions, skinIndices, skinWeights, 0, [0, 0, 0], 0.15, 0.8, 'subtract', 1);
  const v0Bone0Weight = [0, 1, 2, 3].reduce(
    (acc, k) => (skinIndices[k] === 0 ? acc + skinWeights[k] : acc),
    0,
  );
  assert.ok(v0Bone0Weight < 0.7);

  // Spatial smoothing pass blends neighboring vertices and preserves weight normalization
  smoothSkinWeightsPass(positions, skinIndices, skinWeights, 0.1, 0.5);
  for (let v = 0; v < 3; v++) {
    const sum =
      skinWeights[v * 4] + skinWeights[v * 4 + 1] + skinWeights[v * 4 + 2] + skinWeights[v * 4 + 3];
    assert.ok(Math.abs(sum - 1) < 1e-4, `Smoothed vertex ${v} weight sum must equal 1.0`);
  }
});
