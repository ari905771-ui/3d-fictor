import * as THREE from 'three';
import { HUMANOID_BONES, POSE_ROTATIONS, PoseId } from './characterSpec';
import { CharacterTextureSet } from './textures';
import { ExportMaterialData, ExportMeshData } from './fbxExporter';
import { AddonId, BUILTIN_ADDONS, SocketName, buildAddonMesh, disposeAddonGroup } from './addons';

import { weightToHeatmapRgb } from './weightPaint';

export interface FictorCharacterRig {
  root: THREE.Group;
  bones: Record<string, THREE.Group>;
  skeletonOverlay: THREE.Group;
  setPose: (pose: PoseId) => void;
  applyFrame: (
    pose: PoseId,
    rotations: Record<string, [number, number, number]>,
    hipsOffsetY: number,
    boneOverrides: Record<string, [number, number, number]>,
    bonePosOverrides?: Record<string, [number, number, number]>,
  ) => void;
  getBoneObject: (boneName: string) => THREE.Object3D | null;
  setSelectedBone: (boneName: string | null) => void;
  setWeightPaintMode: (enabled: boolean, boneName: string) => void;
  setActiveAddons: (ids: AddonId[]) => void;
  attachCustomAddon: (group: THREE.Group, socket: SocketName) => void;
  clearCustomAddons: () => void;
  setExportMode: (exporting: boolean) => void;
  setWireframe: (enabled: boolean) => void;
  setSkeletonVisible: (visible: boolean) => void;
  extractExportData: (useCurrentPose?: boolean) => {
    meshes: ExportMeshData[];
    materials: ExportMaterialData[];
  };
  getMeshStats: () => {
    vertices: number;
    triangles: number;
    meshes: number;
    bones: number;
    materials: number;
  };
  dispose: () => void;
}

interface MaterialCatalogEntry {
  key: string;
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
}

function registerMesh(
  mesh: THREE.Mesh,
  name: string,
  materialKey: string,
  boneName: string,
  castShadow = true,
): THREE.Mesh {
  mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.userData.exportable = true;
  mesh.userData.materialKey = materialKey;
  mesh.userData.boneName = boneName;
  return mesh;
}

/**
 * Deforms a high-res sphere into a realistic youthful stylized male head
 * with tapered jaw, subtle cheekbones, defined chin, and slight brow contour.
 */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.104, 48, 36);
  // Move UV u = 0.5 directly to front (+Z) so the face canvas centers accurately
  geo.rotateY(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / 0.104; // -1 (chin) to +1 (crown)
    const nz = z / 0.104;

    // Taller head proportions
    y *= 1.24;

    // Slight narrowing across temples & cheeks
    x *= 0.88;

    // Taper lower half toward sharp youthful jawline & chin
    if (ny < 0.05) {
      const t = Math.min(1, (-ny + 0.05) / 1.05);
      const jawPinch = 1 - t * t * 0.34;
      x *= jawPinch;
      if (nz > 0) {
        // Project chin subtly forward
        z += Math.pow(t, 1.8) * Math.max(0, nz) * 0.014;
      } else {
        // Tuck back under-jaw cleanly
        z += t * 0.018 * (-nz);
      }
    }

    // Cheekbone projection
    if (ny > -0.25 && ny < 0.25 && nz > 0.2) {
      const cBand = Math.cos(((ny - 0.0) / 0.25) * (Math.PI / 2));
      const sideFactor = Math.min(1, Math.abs(x) / 0.068);
      z += cBand * sideFactor * 0.008;
      x *= 1 + cBand * 0.03;
    }

    // Brow ridge & subtle eye socket indent
    if (ny > 0.08 && ny < 0.32 && nz > 0.45) {
      const eyeSocketY = Math.exp(-Math.pow((ny - 0.17) / 0.08, 2));
      const eyeSocketX = Math.exp(-Math.pow((Math.abs(x) - 0.032) / 0.022, 2));
      z -= eyeSocketY * eyeSocketX * 0.01;
    }

    // Subtle nose bridge bump right on the front midline
    if (ny > -0.22 && ny < 0.18 && nz > 0.65) {
      const midX = Math.exp(-Math.pow(x / 0.017, 2));
      const noseH = Math.sin(Math.max(0, Math.min(1, (ny + 0.22) / 0.4)) * Math.PI);
      const tipBoost = ny < -0.05 ? Math.exp(-Math.pow((ny + 0.13) / 0.075, 2)) * 0.011 : 0;
      z += midX * (noseH * 0.016 + tipBoost);
    }

    // Slight lip puff contour
    if (ny > -0.45 && ny < -0.24 && nz > 0.55) {
      const lipX = Math.exp(-Math.pow(x / 0.032, 2));
      const lipY = Math.sin(((ny + 0.45) / 0.21) * Math.PI);
      z += lipX * lipY * 0.007;
    }

    // Flatten back of skull slightly for natural silhouette
    if (z < 0) {
      z *= 1.05;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds sculpted torso shell geometry (used for inner shirt and outer jacket halves)
 * with realistic chest/waist/shoulder taper and slight organic creases.
 */
function createTorsoProfileGeo(
  bottomY: number,
  topY: number,
  widthScale: number,
  depthScale: number,
  thetaStart = 0,
  thetaLength = Math.PI * 2,
  radialSegs = 28,
  heightSegs = 16,
  bulgeFactor = 0.0,
): THREE.BufferGeometry {
  const height = topY - bottomY;
  const geo = new THREE.CylinderGeometry(1, 1, height, radialSegs, heightSegs, true, thetaStart, thetaLength);
  // Shift seam to back (-Z)
  geo.rotateY(Math.PI);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // -h/2 .. h/2
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (y + height / 2) / height)); // 0 bottom -> 1 top

    // Broad athletic shoulders, slightly narrower waist
    const shoulderCurve = 0.86 + 0.24 * Math.pow(t, 0.9) - 0.06 * Math.sin(t * Math.PI);
    const bomberPuff = bulgeFactor > 0 ? Math.sin(Math.pow(t, 0.72) * Math.PI) * bulgeFactor : 0;

    // Natural chest & back fullness
    const rx = (0.175 * shoulderCurve + bomberPuff) * widthScale;
    const rz = (0.118 * (0.9 + 0.16 * Math.sin(t * Math.PI)) + bomberPuff * 0.82) * depthScale;

    // Subtle fabric vertical ripples on outer jacket
    const ang = Math.atan2(x, z);
    const ripple = bulgeFactor > 0 ? Math.sin(ang * 7 + t * 5.2) * 0.004 * Math.sin(t * Math.PI) : 0;

    pos.setXYZ(i, x * (rx + ripple), y, z * (rz + ripple));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds sculpted leg geometry with realistic thigh taper, knee bend contour,
 * calf fullness, and stacked ankle denim folds.
 */
function createLegGeo(
  length: number,
  topRx: number,
  topRz: number,
  botRx: number,
  botRz: number,
  isUpper: boolean,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, length, 24, 18, false);
  // Rotate so u = 0.5 sits directly on +Z (front of leg)
  geo.rotateY(Math.PI);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + length / 2) / length; // 0 bottom -> 1 top

    let rx = THREE.MathUtils.lerp(botRx, topRx, t);
    let rz = THREE.MathUtils.lerp(botRz, topRz, t);

    if (isUpper) {
      // Subtle quadriceps fullness
      const quad = Math.sin(t * Math.PI) * 0.009;
      rx += quad;
      rz += quad * 1.1;
    } else {
      // Calf swell upper half + stacked denim ripples near ankle
      const calf = Math.exp(-Math.pow((t - 0.62) / 0.24, 2)) * 0.011;
      const stack = t < 0.34 ? Math.sin(t * 42) * 0.0055 * (1 - t / 0.34) : 0;
      rx += calf * 0.8 + stack;
      rz += calf + stack;
    }

    pos.setXYZ(i, x * rx, y, z * rz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single articulated T-pose sleeve extending horizontally along +X (mirror for -X).
 */
function createSleeveGeo(length: number, startR: number, endR: number, isUpper: boolean): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(startR, endR, length, 22, 14, false);
  // Align cylinder length along X axis: top -> -X (shoulder), bottom -> +X (wrist)
  geo.rotateZ(Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -length/2 (shoulder) -> +length/2 (wrist)
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (x + length / 2) / length; // 0 shoulder -> 1 wrist

    // Bomber sleeve drape & slight droop + subtle crease folds
    const puff = isUpper ? Math.sin(t * Math.PI) * 0.013 : Math.sin(t * Math.PI) * 0.01;
    const crease = Math.sin(t * 22 + z * 12) * 0.0032;
    const scaleY = 1 + puff / Math.max(0.05, startR) + crease;
    const scaleZ = 0.94 + puff / Math.max(0.05, startR) + crease;
    // Slight gravity drape under sleeve
    const droop = y < 0 ? -puff * 0.45 : 0;

    pos.setXYZ(i, x, y * scaleY + droop, z * scaleZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildCurlyHairCluster(
  radiusList: { pos: [number, number, number]; r: number; scale: [number, number, number] }[],
  parent: THREE.Group,
  material: THREE.MeshStandardMaterial,
  groupName: string,
) {
  if (radiusList.length === 0) return null;
  const baseGeo = new THREE.SphereGeometry(1, 10, 8);
  // Slightly organic crinkled curl lobe
  const bp = baseGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const vx = bp.getX(i);
    const vy = bp.getY(i);
    const vz = bp.getZ(i);
    const n = 1 + 0.16 * Math.sin(vx * 5.2 + vy * 4.1) * Math.cos(vz * 4.8);
    bp.setXYZ(i, vx * n, vy * n, vz * n);
  }
  baseGeo.computeVertexNormals();

  const bPos = baseGeo.attributes.position;
  const bNorm = baseGeo.attributes.normal;
  const bUv = baseGeo.attributes.uv;
  const bIdx = baseGeo.index;
  const idxPerItem = bIdx ? bIdx.count : bPos.count;

  const totalVerts = radiusList.length * bPos.count;
  const totalIdx = radiusList.length * idxPerItem;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIdx);

  const tmpMat = new THREE.Matrix4();
  const tmpNMat = new THREE.Matrix3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpVec = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();

  let vOffset = 0;
  let iOffset = 0;
  radiusList.forEach((item, idx) => {
    tmpEuler.set(idx * 1.13, idx * 2.17, idx * 0.71);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(item.r * item.scale[0], item.r * item.scale[1], item.r * item.scale[2]);
    tmpMat.compose(new THREE.Vector3(item.pos[0], item.pos[1], item.pos[2]), tmpQuat, tmpScale);
    tmpNMat.getNormalMatrix(tmpMat);

    for (let v = 0; v < bPos.count; v++) {
      tmpVec.fromBufferAttribute(bPos, v).applyMatrix4(tmpMat);
      positions[(vOffset + v) * 3] = tmpVec.x;
      positions[(vOffset + v) * 3 + 1] = tmpVec.y;
      positions[(vOffset + v) * 3 + 2] = tmpVec.z;

      tmpVec.fromBufferAttribute(bNorm, v).applyMatrix3(tmpNMat).normalize();
      normals[(vOffset + v) * 3] = tmpVec.x;
      normals[(vOffset + v) * 3 + 1] = tmpVec.y;
      normals[(vOffset + v) * 3 + 2] = tmpVec.z;

      uvs[(vOffset + v) * 2] = bUv.getX(v);
      uvs[(vOffset + v) * 2 + 1] = bUv.getY(v);
    }

    if (bIdx) {
      for (let k = 0; k < bIdx.count; k++) {
        indices[iOffset + k] = bIdx.getX(k) + vOffset;
      }
    } else {
      for (let k = 0; k < bPos.count; k++) {
        indices[iOffset + k] = k + vOffset;
      }
    }

    vOffset += bPos.count;
    iOffset += idxPerItem;
  });

  baseGeo.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));

  const mesh = new THREE.Mesh(merged, material);
  registerMesh(mesh, groupName, groupName, 'Head', true);
  parent.add(mesh);
  return mesh;
}

function createSkeletonVisualizer(bones: Record<string, THREE.Group>): THREE.Group {
  const overlay = new THREE.Group();
  overlay.name = 'FBX_Skeleton_Visualizer';
  overlay.visible = false;

  const jointGeo = new THREE.SphereGeometry(0.02, 12, 10);
  const vizNodes: THREE.Object3D[] = [];
  const boneJoints = new Map<string, THREE.Mesh>();
  const boneRods = new Map<string, THREE.Mesh[]>();

  for (const spec of HUMANOID_BONES) {
    const boneGrp = bones[spec.name];
    if (!boneGrp) continue;

    const jointMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      depthTest: false,
      transparent: true,
      opacity: 0.94,
    });
    const joint = new THREE.Mesh(jointGeo, jointMat);
    joint.renderOrder = 999;
    joint.userData.isSkeletonViz = true;
    joint.userData.pickBoneName = spec.name;
    boneGrp.add(joint);
    vizNodes.push(joint);
    boneJoints.set(spec.name, joint);

    if (spec.parent && bones[spec.parent]) {
      const parentGrp = bones[spec.parent];
      const offset = boneGrp.position.clone();
      const len = offset.length();
      if (len > 0.01) {
        const rodGeo = new THREE.ConeGeometry(0.016, len, 6);
        rodGeo.translate(0, len / 2, 0);
        const rodMat = new THREE.MeshBasicMaterial({
          color: 0xf43f5e,
          depthTest: false,
          transparent: true,
          opacity: 0.85,
        });
        const rod = new THREE.Mesh(rodGeo, rodMat);
        rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), offset.clone().normalize());
        rod.renderOrder = 998;
        rod.userData.isSkeletonViz = true;
        // Clicking a bone rod (batang) selects its parent bone so rotating/moving swings the rod naturally
        rod.userData.pickBoneName = spec.parent;
        parentGrp.add(rod);
        vizNodes.push(rod);
        const arr = boneRods.get(spec.parent) ?? [];
        arr.push(rod);
        boneRods.set(spec.parent, arr);
      }
    }
  }

  overlay.userData.vizNodes = vizNodes;
  overlay.userData.boneJoints = boneJoints;
  overlay.userData.boneRods = boneRods;
  return overlay;
}

export function buildFictorCharacter(textures: CharacterTextureSet): FictorCharacterRig {
  const root = new THREE.Group();
  root.name = 'FICTOR_Character_Root';

  const materials: MaterialCatalogEntry[] = [];
  const registerMat = <T extends THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>(
    key: string,
    mat: T,
  ): T => {
    mat.name = key;
    materials.push({ key, material: mat });
    return mat;
  };

  // PBR Material Library calibrated for deep blacks, natural skin, and gleaming chrome
  const skinMat = registerMat(
    'Skin_FairWarm',
    new THREE.MeshStandardMaterial({
      color: 0xc9967a,
      roughness: 0.7,
      metalness: 0.0,
      envMapIntensity: 0.15,
      bumpMap: textures.skinBump,
      bumpScale: 0.001,
    }),
  );

  const faceMat = registerMat(
    'Face_Sculpted',
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.faceMap,
      roughness: 0.68,
      metalness: 0.0,
      envMapIntensity: 0.14,
      bumpMap: textures.skinBump,
      bumpScale: 0.0008,
    }),
  );

  const hairRedMat = registerMat(
    'Hair_Crimson_Roots',
    new THREE.MeshStandardMaterial({
      color: 0x940c24,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.22,
      bumpMap: textures.hairBump,
      bumpScale: 0.008,
    }),
  );

  const hairMidMat = registerMat(
    'Hair_Magenta_Mid',
    new THREE.MeshStandardMaterial({
      color: 0x6e1058,
      roughness: 0.8,
      metalness: 0.03,
      envMapIntensity: 0.22,
      bumpMap: textures.hairBump,
      bumpScale: 0.008,
    }),
  );

  const hairPurpleMat = registerMat(
    'Hair_Purple_Crown',
    new THREE.MeshStandardMaterial({
      color: 0x4b148c,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.25,
      bumpMap: textures.hairBump,
      bumpScale: 0.008,
    }),
  );

  const jacketBlackMat = registerMat(
    'Jacket_Black_Nylon',
    new THREE.MeshPhysicalMaterial({
      color: 0x6f7480,
      map: textures.jacketFabricMap,
      bumpMap: textures.jacketBump,
      bumpScale: 0.004,
      roughness: 0.56,
      metalness: 0.06,
      envMapIntensity: 0.28,
      sheen: 0.25,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color(0x282d38),
      side: THREE.DoubleSide,
    }),
  );

  const jacketRibMat = registerMat(
    'Jacket_Rib_Knit',
    new THREE.MeshStandardMaterial({
      color: 0x0b0c0f,
      bumpMap: textures.ribKnitBump,
      bumpScale: 0.008,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
  );

  const jacketRedMat = registerMat(
    'Jacket_Crimson_Accent',
    new THREE.MeshStandardMaterial({
      color: 0x991624,
      bumpMap: textures.jacketBump,
      bumpScale: 0.003,
      roughness: 0.55,
      metalness: 0.02,
      envMapIntensity: 0.24,
      side: THREE.DoubleSide,
    }),
  );

  const jacketGreenMat = registerMat(
    'Jacket_Emerald_Accent',
    new THREE.MeshStandardMaterial({
      color: 0x165e39,
      bumpMap: textures.jacketBump,
      bumpScale: 0.003,
      roughness: 0.55,
      metalness: 0.02,
      envMapIntensity: 0.24,
    }),
  );

  const jacketPipingMat = registerMat(
    'Jacket_White_Piping',
    new THREE.MeshStandardMaterial({
      color: 0xd0d5de,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.3,
    }),
  );

  const sleeveStripeMat = registerMat(
    'Jacket_Sleeve_Stripe',
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.sleeveStripeMap,
      roughness: 0.52,
      metalness: 0.03,
      envMapIntensity: 0.25,
    }),
  );

  const logoMat = registerMat(
    'Jacket_FICTOR_Logo',
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.fictorLogoMap,
      transparent: true,
      alphaTest: 0.25,
      roughness: 0.62,
      metalness: 0.0,
      envMapIntensity: 0.22,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const teeBlackMat = registerMat(
    'Tee_Black_Cotton',
    new THREE.MeshStandardMaterial({
      color: 0x090a0c,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.12,
    }),
  );

  const silverMetalMat = registerMat(
    'Accessory_Silver_Chrome',
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.14,
      metalness: 0.98,
      envMapIntensity: 1.45,
    }),
  );

  const jeansLeftMat = registerMat(
    'Jeans_Charcoal_Left',
    new THREE.MeshStandardMaterial({
      color: 0x9ca2ad,
      map: textures.jeansLeftMap,
      bumpMap: textures.jeansBump,
      bumpScale: 0.0055,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
  );

  const jeansRightMat = registerMat(
    'Jeans_Charcoal_Right',
    new THREE.MeshStandardMaterial({
      color: 0x9ca2ad,
      map: textures.jeansRightMap,
      bumpMap: textures.jeansBump,
      bumpScale: 0.0055,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
  );

  const jeansBackMat = registerMat(
    'Jeans_Charcoal_Pelvis',
    new THREE.MeshStandardMaterial({
      color: 0x9ca2ad,
      map: textures.jeansBackMap,
      bumpMap: textures.jeansBump,
      bumpScale: 0.0055,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
  );

  const bootLeatherMat = registerMat(
    'Boot_Black_Leather',
    new THREE.MeshStandardMaterial({
      color: 0x121316,
      bumpMap: textures.bootLeatherBump,
      bumpScale: 0.004,
      roughness: 0.46,
      metalness: 0.08,
      envMapIntensity: 0.36,
    }),
  );

  const bootMidsoleMat = registerMat(
    'Boot_Rubber_Midsole',
    new THREE.MeshStandardMaterial({
      color: 0x0e0f12,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.2,
    }),
  );

  const bootSoleTanMat = registerMat(
    'Boot_Tan_Lug_Sole',
    new THREE.MeshStandardMaterial({
      color: 0x6f5d42,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
  );

  const bootLaceMat = registerMat(
    'Boot_Black_Laces',
    new THREE.MeshStandardMaterial({
      color: 0x090a0c,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.14,
    }),
  );

  // Build exact bone transform hierarchy matching HUMANOID_BONES
  const bones: Record<string, THREE.Group> = {};
  const boneWorldPos: Record<string, THREE.Vector3> = {};
  for (const spec of HUMANOID_BONES) {
    const grp = new THREE.Group();
    grp.name = spec.name;
    boneWorldPos[spec.name] = new THREE.Vector3(...spec.position);
    if (spec.parent && bones[spec.parent]) {
      const pPos = boneWorldPos[spec.parent];
      grp.position.set(spec.position[0] - pPos.x, spec.position[1] - pPos.y, spec.position[2] - pPos.z);
      bones[spec.parent].add(grp);
    } else {
      grp.position.set(...spec.position);
      root.add(grp);
    }
    grp.userData.restPos = [grp.position.x, grp.position.y, grp.position.z];
    bones[spec.name] = grp;
  }

  // Helper to add a mesh positioned in world coordinates directly inside its owning bone
  const addToBone = (boneName: string, mesh: THREE.Mesh, wx: number, wy: number, wz: number) => {
    const bPos = boneWorldPos[boneName];
    mesh.position.set(wx - bPos.x, wy - bPos.y, wz - bPos.z);
    bones[boneName].add(mesh);
  };

  // =========================================================
  // 1. HEAD, FACE, EARS, NECK & DUAL SILVER CHAIN NECKLACES
  // =========================================================
  const headCenterY = 1.608;
  const headMesh = new THREE.Mesh(createSculptedHeadGeometry(), faceMat);
  registerMesh(headMesh, 'Head_Mesh', 'Face_Sculpted', 'Head');
  addToBone('Head', headMesh, 0, headCenterY, 0.008);

  // Subtle sculpted ears
  const earGeo = new THREE.SphereGeometry(0.024, 16, 12);
  earGeo.scale(0.45, 1.15, 0.72);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  registerMesh(leftEar, 'Ear_Left', 'Skin_FairWarm', 'Head');
  leftEar.rotation.set(0.08, -0.22, -0.18);
  addToBone('Head', leftEar, 0.094, 1.602, -0.006);

  const rightEar = new THREE.Mesh(earGeo, skinMat);
  registerMesh(rightEar, 'Ear_Right', 'Skin_FairWarm', 'Head');
  rightEar.rotation.set(0.08, 0.22, 0.18);
  addToBone('Head', rightEar, -0.094, 1.602, -0.006);

  // Neck cylinder
  const neckGeo = new THREE.CylinderGeometry(0.051, 0.058, 0.135, 22, 6);
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  registerMesh(neckMesh, 'Neck_Mesh', 'Skin_FairWarm', 'Neck');
  addToBone('Neck', neckMesh, 0, 1.462, -0.002);

  // Exposed upper chest skin V above tee collar
  const chestSkinGeo = new THREE.CylinderGeometry(0.058, 0.072, 0.075, 20);
  const chestSkin = new THREE.Mesh(chestSkinGeo, skinMat);
  registerMesh(chestSkin, 'UpperChest_Skin', 'Skin_FairWarm', 'Spine2');
  addToBone('Spine2', chestSkin, 0, 1.392, 0.02);

  // Layered Silver Chain Necklaces + Bar Pendant (draped cleanly forward of black tee!)
  const chainCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.068, 1.43, -0.01),
    new THREE.Vector3(-0.062, 1.375, 0.092),
    new THREE.Vector3(0.0, 1.318, 0.145),
    new THREE.Vector3(0.062, 1.375, 0.092),
    new THREE.Vector3(0.068, 1.43, -0.01),
  ]);
  const chain1 = new THREE.Mesh(new THREE.TubeGeometry(chainCurve1, 36, 0.0056, 8, false), silverMetalMat);
  registerMesh(chain1, 'Necklace_Inner_Chain', 'Accessory_Silver_Chrome', 'Spine2');
  addToBone('Spine2', chain1, 0, 0, 0);

  const chainCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.078, 1.432, -0.014),
    new THREE.Vector3(-0.074, 1.355, 0.102),
    new THREE.Vector3(0.0, 1.268, 0.158),
    new THREE.Vector3(0.074, 1.355, 0.102),
    new THREE.Vector3(0.078, 1.432, -0.014),
  ]);
  const chain2 = new THREE.Mesh(new THREE.TubeGeometry(chainCurve2, 40, 0.0072, 8, false), silverMetalMat);
  registerMesh(chain2, 'Necklace_Outer_Chain', 'Accessory_Silver_Chrome', 'Spine2');
  addToBone('Spine2', chain2, 0, 0, 0);

  // Vertical beveled silver bar pendant
  const pendantGeo = new THREE.BoxGeometry(0.015, 0.062, 0.012);
  const pendant = new THREE.Mesh(pendantGeo, silverMetalMat);
  registerMesh(pendant, 'Necklace_Bar_Pendant', 'Accessory_Silver_Chrome', 'Spine2');
  addToBone('Spine2', pendant, 0, 1.236, 0.16);

  const pendantBail = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0026, 8, 16), silverMetalMat);
  registerMesh(pendantBail, 'Necklace_Pendant_Bail', 'Accessory_Silver_Chrome', 'Spine2');
  pendantBail.rotation.y = Math.PI / 2;
  addToBone('Spine2', pendantBail, 0, 1.268, 0.159);

  // =========================================================
  // 2. VOLUMINOUS CURLY HAIR (Red Roots -> Magenta -> Purple Crown)
  // =========================================================
  const redCurls: { pos: [number, number, number]; r: number; scale: [number, number, number] }[] = [];
  const midCurls: { pos: [number, number, number]; r: number; scale: [number, number, number] }[] = [];
  const purpleCurls: { pos: [number, number, number]; r: number; scale: [number, number, number] }[] = [];

  // Deterministic pseudo-random curl placement forming the lush afro-perm crown from the reference
  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 235; i++) {
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(1 - v * 1.48); // Focus around upper 75% hemisphere

    // Keep face clear on front (+Z) lower section
    const xDir = Math.sin(phi) * Math.sin(theta);
    const yDir = Math.cos(phi);
    const zDir = Math.sin(phi) * Math.cos(theta);

    if (zDir > 0.36 && yDir < 0.34) continue;
    if (zDir > 0.15 && yDir < 0.05) continue;

    // Slight boxy-round stylish perm crown profile
    const rad = 0.112 + rng() * 0.024 + (yDir > 0.5 ? 0.014 : 0);
    const px = xDir * rad * 1.06;
    const py = headCenterY + 0.036 + yDir * rad * 0.96;
    const pz = 0.002 + zDir * rad * 1.02;

    const curl = {
      pos: [px, py, pz] as [number, number, number],
      r: 0.022 + rng() * 0.015,
      scale: [0.9 + rng() * 0.28, 0.88 + rng() * 0.26, 0.9 + rng() * 0.28] as [number, number, number],
    };

    if (yDir < 0.42 || (zDir > 0.2 && yDir < 0.56)) {
      redCurls.push(curl);
    } else if (yDir < 0.68) {
      midCurls.push(curl);
    } else {
      purpleCurls.push(curl);
    }
  }

  // Lush front red fringe bangs curling slightly down over forehead
  for (let i = 0; i < 24; i++) {
    const fx = THREE.MathUtils.lerp(-0.088, 0.088, i / 23);
    const arch = 1 - Math.pow(fx / 0.095, 2);
    redCurls.push({
      pos: [fx, headCenterY + 0.072 + arch * 0.02 + (rng() - 0.5) * 0.01, 0.086 + arch * 0.018],
      r: 0.02 + rng() * 0.009,
      scale: [1.0, 0.92, 1.0],
    });
  }

  // Inner dark crimson scalp cap so zero skin peeks through curls
  const scalpGeo = new THREE.SphereGeometry(0.109, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const scalp = new THREE.Mesh(scalpGeo, hairRedMat);
  registerMesh(scalp, 'Hair_Inner_Cap', 'Hair_Crimson_Roots', 'Head');
  scalp.rotation.x = -0.35;
  addToBone('Head', scalp, 0, headCenterY + 0.028, -0.006);

  buildCurlyHairCluster(redCurls, bones.Head, hairRedMat, 'Hair_Crimson_Roots');
  // Adjust merged hair cluster positions into Head local space (buildCurlyHairCluster placed in world Y)
  const hWorld = boneWorldPos.Head;
  for (const child of bones.Head.children) {
    if (child.name.startsWith('Hair_Crimson') || child.name.startsWith('Hair_Magenta') || child.name.startsWith('Hair_Purple')) {
      if (child.name !== 'Hair_Inner_Cap') {
        child.position.set(-hWorld.x, -hWorld.y, -hWorld.z);
      }
    }
  }
  buildCurlyHairCluster(midCurls, bones.Head, hairMidMat, 'Hair_Magenta_Mid');
  buildCurlyHairCluster(purpleCurls, bones.Head, hairPurpleMat, 'Hair_Purple_Crown');
  for (const child of bones.Head.children) {
    if (child.name === 'Hair_Magenta_Mid' || child.name === 'Hair_Purple_Crown') {
      child.position.set(-hWorld.x, -hWorld.y, -hWorld.z);
    }
  }

  // =========================================================
  // 3. INNER BLACK T-SHIRT & OPEN HOODED TRACK JACKET
  // =========================================================
  // Fitted inner matte black tee (extends slightly below jacket hem at y=0.918)
  const innerTee = new THREE.Mesh(
    createTorsoProfileGeo(0.918, 1.41, 0.89, 0.86, 0, Math.PI * 2, 28, 14, 0.0),
    teeBlackMat,
  );
  registerMesh(innerTee, 'Inner_Black_Tee', 'Tee_Black_Cotton', 'Spine1');
  addToBone('Spine1', innerTee, 0, 1.164, 0.0);

  // Crew neck collar ring on inner tee
  const teeCollar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.011, 10, 26), teeBlackMat);
  registerMesh(teeCollar, 'Tee_Collar', 'Tee_Black_Cotton', 'Spine2');
  teeCollar.rotation.x = Math.PI / 2 + 0.16;
  addToBone('Spine2', teeCollar, 0, 1.388, 0.016);

  // Outer Jacket main shell (open front gap from -0.27 rad to +0.27 rad around +Z)
  const openGap = 0.56;
  const jacketShell = new THREE.Mesh(
    createTorsoProfileGeo(1.01, 1.415, 1.07, 1.16, openGap / 2, Math.PI * 2 - openGap, 36, 18, 0.036),
    jacketBlackMat,
  );
  registerMesh(jacketShell, 'Jacket_Main_Shell', 'Jacket_Black_Nylon', 'Spine1');
  addToBone('Spine1', jacketShell, 0, 1.212, -0.002);

  // Jacket smooth rounded shoulder yoke merging organically into sleeves without upper humps
  const shoulderBridgeGeo = new THREE.CapsuleGeometry(0.088, 0.25, 10, 22);
  shoulderBridgeGeo.rotateZ(Math.PI / 2);
  shoulderBridgeGeo.scale(0.96, 0.56, 1.06);
  const shoulderBridge = new THREE.Mesh(shoulderBridgeGeo, jacketBlackMat);
  registerMesh(shoulderBridge, 'Jacket_Shoulder_Yoke', 'Jacket_Black_Nylon', 'Spine2');
  addToBone('Spine2', shoulderBridge, 0, 1.356, -0.008);

  // Ribbed black bottom waistband hem (open front gap aligned with jacket)
  const hemGeo = new THREE.CylinderGeometry(0.188, 0.18, 0.056, 36, 2, false, openGap / 2, Math.PI * 2 - openGap);
  hemGeo.rotateY(Math.PI);
  hemGeo.scale(1.05, 1, 0.72);
  const jacketHem = new THREE.Mesh(hemGeo, jacketRibMat);
  registerMesh(jacketHem, 'Jacket_Ribbed_Hem', 'Jacket_Rib_Knit', 'Spine');
  addToBone('Spine', jacketHem, 0, 0.985, -0.002);

  // Twin Silver Zipper Tracks running vertically flush down both open front edges + puller
  const makeZipperSide = (side: 1 | -1) => {
    const zipPts = [
      new THREE.Vector3(side * 0.054, 0.96, 0.126),
      new THREE.Vector3(side * 0.06, 1.08, 0.152),
      new THREE.Vector3(side * 0.062, 1.21, 0.16),
      new THREE.Vector3(side * 0.06, 1.335, 0.138),
      new THREE.Vector3(side * 0.066, 1.408, 0.102),
    ];
    const zipCurve = new THREE.CatmullRomCurve3(zipPts);
    const zipTrack = new THREE.Mesh(new THREE.TubeGeometry(zipCurve, 28, 0.0055, 6, false), silverMetalMat);
    registerMesh(zipTrack, side > 0 ? 'Jacket_Zipper_Left' : 'Jacket_Zipper_Right', 'Accessory_Silver_Chrome', 'Spine1');
    addToBone('Spine1', zipTrack, 0, 0, 0);

    // Subtle red inner piping right beside silver zipper
    const redEdgePts = zipPts.map((p) => new THREE.Vector3(p.x + side * 0.01, p.y, p.z - 0.002));
    const redEdge = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(redEdgePts), 24, 0.0058, 6, false),
      jacketRedMat,
    );
    registerMesh(redEdge, side > 0 ? 'Jacket_Red_Placket_Left' : 'Jacket_Red_Placket_Right', 'Jacket_Crimson_Accent', 'Spine1');
    addToBone('Spine1', redEdge, 0, 0, 0);
  };
  makeZipperSide(1);
  makeZipperSide(-1);

  // Silver zipper puller tag at lower right edge
  const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.026, 0.008), silverMetalMat);
  registerMesh(zipPull, 'Jacket_Zipper_Puller', 'Accessory_Silver_Chrome', 'Spine');
  zipPull.rotation.z = -0.15;
  addToBone('Spine', zipPull, 0.056, 0.968, 0.134);

  // Crimson Red Raglan Curving Side Accents computed strictly outside jacketShell contour
  for (const side of [1, -1] as const) {
    const raglanPts = [0.92, 0.68, 0.42, 0.14].map((t) => {
      const y = THREE.MathUtils.lerp(1.01, 1.415, t);
      const shoulderCurve = 0.86 + 0.24 * Math.pow(t, 0.9) - 0.06 * Math.sin(t * Math.PI);
      const bomberPuff = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.036;
      const rx = (0.175 * shoulderCurve + bomberPuff) * 1.07 + 0.006;
      const rz = (0.118 * (0.9 + 0.16 * Math.sin(t * Math.PI)) + bomberPuff * 0.82) * 1.16 + 0.006;
      const ang = THREE.MathUtils.lerp(0.95, 1.18, t);
      return new THREE.Vector3(side * Math.sin(ang) * rx, y, Math.cos(ang) * rz - 0.002);
    });
    const raglanStripe = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(raglanPts), 24, 0.01, 8, false),
      jacketRedMat,
    );
    registerMesh(raglanStripe, side > 0 ? 'Jacket_Raglan_Left' : 'Jacket_Raglan_Right', 'Jacket_Crimson_Accent', 'Spine1');
    addToBone('Spine1', raglanStripe, 0, 0, 0);
  }

  // Slanted Lower Welt Pockets with Red & Green Stripe Flaps seated flush on outer jacket front
  for (const side of [1, -1] as const) {
    const pGrp = new THREE.Group();
    const redStrip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.115, 0.01), jacketRedMat);
    redStrip.position.x = -side * 0.0065;
    registerMesh(redStrip, side > 0 ? 'Pocket_Red_Left' : 'Pocket_Red_Right', 'Jacket_Crimson_Accent', 'Spine1');
    const greenStrip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.115, 0.01), jacketGreenMat);
    greenStrip.position.x = side * 0.0065;
    registerMesh(greenStrip, side > 0 ? 'Pocket_Green_Left' : 'Pocket_Green_Right', 'Jacket_Emerald_Accent', 'Spine1');
    pGrp.add(redStrip, greenStrip);

    const bPos = boneWorldPos.Spine1;
    pGrp.position.set(side * 0.118 - bPos.x, 1.112 - bPos.y, 0.146 - bPos.z);
    pGrp.rotation.set(-0.08, side * 0.45, -side * 0.48);
    bones.Spine1.add(pGrp);
  }

  // FICTOR Crowned Wolf Emblem Chest Logo (Character's LEFT chest = +X, viewer's right!)
  const logoPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.112, 0.112), logoMat);
  logoPlane.rotation.set(-0.06, 0.28, 0.01);
  registerMesh(logoPlane, 'Jacket_FICTOR_Emblem', 'Jacket_FICTOR_Logo', 'Spine2', false);
  addToBone('Spine2', logoPlane, 0.112, 1.274, 0.144);

  // Hood Draped Snugly Around Collar Behind Neck with Vivid Crimson Red Inner Lining
  const hoodOuterGeo = new THREE.TorusGeometry(0.106, 0.036, 16, 28, Math.PI * 1.42);
  const hoodOuter = new THREE.Mesh(hoodOuterGeo, jacketBlackMat);
  registerMesh(hoodOuter, 'Jacket_Hood_Outer', 'Jacket_Black_Nylon', 'Spine2');
  hoodOuter.rotation.set(Math.PI / 2 - 0.24, 0, Math.PI * 0.79);
  hoodOuter.scale.set(1.12, 0.98, 1.04);
  addToBone('Spine2', hoodOuter, 0, 1.42, -0.012);

  const hoodLiningGeo = new THREE.TorusGeometry(0.094, 0.022, 12, 24, Math.PI * 1.32);
  const hoodLining = new THREE.Mesh(hoodLiningGeo, jacketRedMat);
  registerMesh(hoodLining, 'Jacket_Hood_Red_Lining', 'Jacket_Crimson_Accent', 'Spine2');
  hoodLining.rotation.set(Math.PI / 2 - 0.18, 0, Math.PI * 0.84);
  hoodLining.scale.set(1.06, 0.96, 1.0);
  addToBone('Spine2', hoodLining, 0, 1.422, -0.008);

  // Draped back hood pouch resting snugly against upper back (no detached floating bump)
  const hoodBackGeo = new THREE.SphereGeometry(0.106, 22, 16);
  hoodBackGeo.scale(1.08, 0.62, 0.42);
  const hoodBack = new THREE.Mesh(hoodBackGeo, jacketBlackMat);
  registerMesh(hoodBack, 'Jacket_Hood_Pouch', 'Jacket_Black_Nylon', 'Spine2');
  hoodBack.rotation.x = 0.16;
  addToBone('Spine2', hoodBack, 0, 1.384, -0.092);

  // =========================================================
  // 4. T-POSE ARMS, TRACK-STRIPE SLEEVES, CUFFS & HANDS
  // =========================================================
  const buildArm = (side: 1 | -1) => {
    const label = side > 0 ? 'Left' : 'Right';
    const shoulderBone = `${label}Arm`;
    const foreBone = `${label}ForeArm`;
    const handBone = `${label}Hand`;

    // Shoulder deltoid puff ball tucked inside jacket yoke so seams stay closed when posing
    const shCap = new THREE.Mesh(new THREE.SphereGeometry(0.084, 22, 16), jacketBlackMat);
    shCap.scale.set(1.06, 0.92, 0.9);
    registerMesh(shCap, `Sleeve_Shoulder_${label}`, 'Jacket_Black_Nylon', shoulderBone);
    addToBone(shoulderBone, shCap, side * 0.19, 1.368, 0);

    // Upper sleeve along X
    const upSleeve = new THREE.Mesh(createSleeveGeo(0.275, 0.084, 0.072, true), jacketBlackMat);
    registerMesh(upSleeve, `Sleeve_Upper_${label}`, 'Jacket_Black_Nylon', shoulderBone);
    addToBone(shoulderBone, upSleeve, side * 0.328, 1.368, 0);

    // Forearm sleeve
    const foreSleeve = new THREE.Mesh(createSleeveGeo(0.25, 0.073, 0.056, false), jacketBlackMat);
    registerMesh(foreSleeve, `Sleeve_Fore_${label}`, 'Jacket_Black_Nylon', foreBone);
    addToBone(foreBone, foreSleeve, side * 0.574, 1.368, 0);

    // Symmetric Continuous Red & Green Track Stripes with White Piping flush on TOP-FRONT of BOTH sleeves
    const addSymmetricSleeveStripes = (boneName: string, xStart: number, xEnd: number, radiusY: number, radiusZ: number) => {
      const midX = (xStart + xEnd) / 2;
      const len = Math.abs(xEnd - xStart);

      const whiteTop = new THREE.Mesh(new THREE.BoxGeometry(len, 0.005, 0.008), jacketPipingMat);
      registerMesh(whiteTop, `Sleeve_WhiteTop_${label}_${boneName}`, 'Jacket_White_Piping', boneName);
      addToBone(boneName, whiteTop, midX, 1.368 + radiusY * 0.94, radiusZ * 0.34);

      const redStripe = new THREE.Mesh(new THREE.BoxGeometry(len, 0.012, 0.016), jacketRedMat);
      registerMesh(redStripe, `Sleeve_RedStripe_${label}_${boneName}`, 'Jacket_Crimson_Accent', boneName);
      addToBone(boneName, redStripe, midX, 1.368 + radiusY * 0.84, radiusZ * 0.52);

      const greenStripe = new THREE.Mesh(new THREE.BoxGeometry(len, 0.012, 0.016), jacketGreenMat);
      registerMesh(greenStripe, `Sleeve_GreenStripe_${label}_${boneName}`, 'Jacket_Emerald_Accent', boneName);
      addToBone(boneName, greenStripe, midX, 1.368 + radiusY * 0.68, radiusZ * 0.72);

      const whiteBot = new THREE.Mesh(new THREE.BoxGeometry(len, 0.005, 0.008), jacketPipingMat);
      registerMesh(whiteBot, `Sleeve_WhiteBot_${label}_${boneName}`, 'Jacket_White_Piping', boneName);
      addToBone(boneName, whiteBot, midX, 1.368 + radiusY * 0.56, radiusZ * 0.84);
    };

    addSymmetricSleeveStripes(shoulderBone, side * 0.16, side * 0.46, 0.086, 0.082);
    addSymmetricSleeveStripes(foreBone, side * 0.452, side * 0.688, 0.068, 0.066);

    // Ribbed black wrist cuff
    const cuffGeo = new THREE.CylinderGeometry(0.045, 0.048, 0.048, 18);
    cuffGeo.rotateZ(Math.PI / 2);
    const cuff = new THREE.Mesh(cuffGeo, jacketRibMat);
    registerMesh(cuff, `Sleeve_Cuff_${label}`, 'Jacket_Rib_Knit', foreBone);
    addToBone(foreBone, cuff, side * 0.702, 1.368, 0);

    // Sculpted Hand (wrist, palm, angled thumb, 4 tapered fingers)
    const wristGeo = new THREE.CylinderGeometry(0.026, 0.03, 0.04, 14);
    wristGeo.rotateZ(Math.PI / 2);
    const wrist = new THREE.Mesh(wristGeo, skinMat);
    registerMesh(wrist, `Wrist_${label}`, 'Skin_FairWarm', handBone);
    addToBone(handBone, wrist, side * 0.73, 1.368, 0);

    const palmGeo = new THREE.BoxGeometry(0.078, 0.022, 0.074);
    const palm = new THREE.Mesh(palmGeo, skinMat);
    registerMesh(palm, `Palm_${label}`, 'Skin_FairWarm', handBone);
    addToBone(handBone, palm, side * 0.778, 1.368, 0.004);

    // Thumb angled forward & slightly down
    const thumbGeo = new THREE.CapsuleGeometry(0.0095, 0.046, 5, 8);
    thumbGeo.rotateX(Math.PI / 2);
    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.rotation.set(0.28, side * 0.65, 0);
    registerMesh(thumb, `Thumb_${label}`, 'Skin_FairWarm', handBone);
    addToBone(handBone, thumb, side * 0.778, 1.356, 0.056);

    // 4 Tapered Fingers splayed very subtly
    const fingerSpecs = [
      { z: 0.028, len: 0.068, r: 0.0078, name: 'Index' },
      { z: 0.009, len: 0.076, r: 0.008, name: 'Middle' },
      { z: -0.01, len: 0.071, r: 0.0076, name: 'Ring' },
      { z: -0.027, len: 0.056, r: 0.0068, name: 'Pinky' },
    ];
    for (const f of fingerSpecs) {
      const fGeo = new THREE.CapsuleGeometry(f.r, f.len, 5, 8);
      fGeo.rotateZ(Math.PI / 2);
      const fMesh = new THREE.Mesh(fGeo, skinMat);
      fMesh.rotation.y = side * (f.z * -0.5);
      registerMesh(fMesh, `${f.name}_${label}`, 'Skin_FairWarm', handBone);
      addToBone(handBone, fMesh, side * (0.818 + f.len * 0.48), 1.367, f.z);
    }
  };
  buildArm(1);
  buildArm(-1);

  // =========================================================
  // 5. DISTRESSED CHARCOAL RIPPED JEANS
  // =========================================================
  const pelvisGeo = new THREE.CylinderGeometry(0.168, 0.175, 0.185, 28, 6);
  pelvisGeo.rotateY(Math.PI);
  pelvisGeo.scale(1.06, 1, 0.74);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, jeansBackMat);
  registerMesh(pelvisMesh, 'Jeans_Pelvis', 'Jeans_Charcoal_Pelvis', 'Hips');
  addToBone('Hips', pelvisMesh, 0, 0.875, 0);

  // Fly seam & silver waist button
  const waistButton = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.006, 14), silverMetalMat);
  waistButton.rotation.x = Math.PI / 2;
  registerMesh(waistButton, 'Jeans_Waist_Button', 'Accessory_Silver_Chrome', 'Hips');
  addToBone('Hips', waistButton, 0, 0.915, 0.128);

  const buildLeg = (side: 1 | -1) => {
    const label = side > 0 ? 'Left' : 'Right';
    const upBone = `${label}UpLeg`;
    const lowBone = `${label}Leg`;
    const jeansMat = side > 0 ? jeansLeftMat : jeansRightMat;
    const matKey = side > 0 ? 'Jeans_Charcoal_Left' : 'Jeans_Charcoal_Right';

    // Rounded hip ball cap closing thigh-to-pelvis gap during Walk/Run/DriveCar
    const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.092, 18, 14), jeansMat);
    hipCap.scale.set(1.02, 0.88, 0.96);
    registerMesh(hipCap, `Jeans_HipCap_${label}`, matKey, upBone);
    addToBone(upBone, hipCap, side * 0.108, 0.858, 0.002);

    // Thigh (upper leg y: 0.49 -> 0.86)
    const thigh = new THREE.Mesh(createLegGeo(0.39, 0.098, 0.096, 0.078, 0.078, true), jeansMat);
    registerMesh(thigh, `Jeans_Thigh_${label}`, matKey, upBone);
    addToBone(upBone, thigh, side * 0.108, 0.675, 0.002);

    // Knee cap bridge joint
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.076, 18, 14), jeansMat);
    knee.scale.set(0.98, 0.88, 1.02);
    registerMesh(knee, `Jeans_Knee_${label}`, matKey, lowBone);
    addToBone(lowBone, knee, side * 0.112, 0.482, 0.008);

    // Exposed subtle 3D knee skin strip peeking slightly inside rip cutout
    const kneeSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.06, 0.06, 16), skinMat);
    registerMesh(kneeSkin, `Knee_Skin_${label}`, 'Skin_FairWarm', lowBone, false);
    addToBone(lowBone, kneeSkin, side * 0.112, 0.495, 0.015);

    // Shin / Calf (lower leg y: 0.17 -> 0.48)
    const shin = new THREE.Mesh(createLegGeo(0.325, 0.076, 0.078, 0.072, 0.072, false), jeansMat);
    registerMesh(shin, `Jeans_Shin_${label}`, matKey, lowBone);
    addToBone(lowBone, shin, side * 0.115, 0.332, 0.002);
  };
  buildLeg(1);
  buildLeg(-1);

  // =========================================================
  // 6. CHUNKY BLACK COMBAT BOOTS WITH TAN LUGGED OUTSOLES
  // =========================================================
  const buildBoot = (side: 1 | -1) => {
    const label = side > 0 ? 'Left' : 'Right';
    const footBone = `${label}Foot`;
    const cx = side * 0.116;

    // Ankle laced leather shaft (y: 0.072 -> 0.215)
    const shaftGeo = new THREE.CylinderGeometry(0.064, 0.062, 0.145, 22, 4);
    shaftGeo.scale(0.94, 1, 1.12);
    const shaft = new THREE.Mesh(shaftGeo, bootLeatherMat);
    registerMesh(shaft, `Boot_Shaft_${label}`, 'Boot_Black_Leather', footBone);
    addToBone(footBone, shaft, cx, 0.145, -0.012);

    // Padded collar rim
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.063, 0.012, 10, 22), bootLeatherMat);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(0.94, 1.12, 1);
    registerMesh(collar, `Boot_Collar_${label}`, 'Boot_Black_Leather', footBone);
    addToBone(footBone, collar, cx, 0.215, -0.012);

    // Rounded sculpted toe vamp & main foot body
    const vampGeo = new THREE.SphereGeometry(0.072, 22, 16);
    vampGeo.scale(0.94, 0.72, 1.88);
    const vamp = new THREE.Mesh(vampGeo, bootLeatherMat);
    registerMesh(vamp, `Boot_Vamp_${label}`, 'Boot_Black_Leather', footBone);
    addToBone(footBone, vamp, cx, 0.088, 0.056);

    // Thick matte black midsole (y: 0.034 -> 0.074)
    const midsoleShape = new THREE.Shape();
    const mw = 0.07;
    const mFront = 0.185;
    const mBack = -0.088;
    midsoleShape.moveTo(-mw * 0.85, mBack);
    midsoleShape.quadraticCurveTo(-mw * 1.02, 0.02, -mw * 0.96, 0.11);
    midsoleShape.quadraticCurveTo(-mw * 0.86, mFront, 0, mFront + 0.012);
    midsoleShape.quadraticCurveTo(mw * 0.86, mFront, mw * 0.96, 0.11);
    midsoleShape.quadraticCurveTo(mw * 1.02, 0.02, mw * 0.85, mBack);
    midsoleShape.quadraticCurveTo(0, mBack - 0.022, -mw * 0.85, mBack);

    const midsoleGeo = new THREE.ExtrudeGeometry(midsoleShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    midsoleGeo.rotateX(Math.PI / 2);
    const midsole = new THREE.Mesh(midsoleGeo, bootMidsoleMat);
    registerMesh(midsole, `Boot_Midsole_${label}`, 'Boot_Rubber_Midsole', footBone);
    addToBone(footBone, midsole, cx, 0.07, 0);

    // Rugged Tan / Ochre-Brown Lugged Outsole sitting flush at y = 0.000
    const outsoleGeo = new THREE.ExtrudeGeometry(midsoleShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.005,
      bevelSegments: 2,
    });
    outsoleGeo.rotateX(Math.PI / 2);
    const outsole = new THREE.Mesh(outsoleGeo, bootSoleTanMat);
    registerMesh(outsole, `Boot_TanOutsole_${label}`, 'Boot_Tan_Lug_Sole', footBone);
    addToBone(footBone, outsole, cx, 0.031, 0);

    // 3D Tan Perimeter Tread Lugs for crisp side/front combat boot silhouette
    const lugGeo = new THREE.BoxGeometry(0.016, 0.026, 0.018);
    const lugPositions: [number, number][] = [
      [-0.068, -0.055], [-0.072, -0.015], [-0.072, 0.035], [-0.072, 0.085], [-0.064, 0.135], [-0.04, 0.172],
      [0.068, -0.055], [0.072, -0.015], [0.072, 0.035], [0.072, 0.085], [0.064, 0.135], [0.04, 0.172],
      [0.0, 0.184], [-0.026, -0.086], [0.026, -0.086],
    ];
    lugPositions.forEach(([lx, lz], idx) => {
      const lug = new THREE.Mesh(lugGeo, bootSoleTanMat);
      registerMesh(lug, `Boot_Lug_${label}_${idx}`, 'Boot_Tan_Lug_Sole', footBone, false);
      addToBone(footBone, lug, cx + lx, 0.014, lz);
    });

    // Metallic Silver Lace Eyelets + Crossed Laces + Decorative Side Studs
    const eyeletGeo = new THREE.TorusGeometry(0.0065, 0.0022, 6, 12);
    for (let row = 0; row < 5; row++) {
      const ey = 0.118 + row * 0.021;
      const ez = 0.056 - row * 0.005;
      for (const eSide of [-1, 1]) {
        const eyelet = new THREE.Mesh(eyeletGeo, silverMetalMat);
        eyelet.rotation.y = Math.PI / 2 + eSide * 0.35;
        registerMesh(eyelet, `Boot_Eyelet_${label}_${row}_${eSide}`, 'Accessory_Silver_Chrome', footBone, false);
        addToBone(footBone, eyelet, cx + eSide * 0.028, ey, ez + 0.008);
      }

      // Crossed horizontal lace cord
      const laceBar = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.056, 6), bootLaceMat);
      laceBar.rotation.z = Math.PI / 2 + (row % 2 === 0 ? 0.14 : -0.14);
      registerMesh(laceBar, `Boot_Lace_${label}_${row}`, 'Boot_Black_Laces', footBone, false);
      addToBone(footBone, laceBar, cx, ey, ez + 0.014);
    }

    // Side silver rivet studs visible on outer combat boot profile
    const studGeo = new THREE.SphereGeometry(0.0068, 8, 8);
    const studOffsets: [number, number][] = [
      [0.068, 0.072], [0.066, 0.032], [0.064, -0.012], [0.058, -0.048],
    ];
    studOffsets.forEach(([sy, sz], i) => {
      const stud = new THREE.Mesh(studGeo, silverMetalMat);
      registerMesh(stud, `Boot_Stud_${label}_${i}`, 'Accessory_Silver_Chrome', footBone, false);
      addToBone(footBone, stud, cx + side * 0.066, sy, sz);
    });
  };
  buildBoot(1);
  buildBoot(-1);

  // 4 Game Engine Attachment Sockets (weapons, shield, backpack, car seat)
  const sockets: Record<SocketName, THREE.Group> = {
    RightHand_Weapon: new THREE.Group(),
    LeftHand_Weapon: new THREE.Group(),
    Spine_BackSocket: new THREE.Group(),
    Hips_SeatSocket: new THREE.Group(),
  };
  sockets.RightHand_Weapon.name = 'RightHand_Weapon';
  sockets.RightHand_Weapon.position.set(-0.072, -0.01, 0.01);
  bones.RightHand.add(sockets.RightHand_Weapon);

  sockets.LeftHand_Weapon.name = 'LeftHand_Weapon';
  sockets.LeftHand_Weapon.position.set(0.072, -0.01, 0.01);
  bones.LeftHand.add(sockets.LeftHand_Weapon);

  sockets.Spine_BackSocket.name = 'Spine_BackSocket';
  sockets.Spine_BackSocket.position.set(0, 0.04, -0.14);
  bones.Spine2.add(sockets.Spine_BackSocket);

  sockets.Hips_SeatSocket.name = 'Hips_SeatSocket';
  sockets.Hips_SeatSocket.position.set(0, -0.05, 0);
  bones.Hips.add(sockets.Hips_SeatSocket);

  const addonsRoot = new THREE.Group();
  addonsRoot.name = 'Preview_Addons_Root';
  addonsRoot.userData.isPreviewProp = true;
  root.add(addonsRoot);

  const addonMeshes = new Map<AddonId, THREE.Group>();
  for (const meta of BUILTIN_ADDONS) {
    const grp = buildAddonMesh(meta.id);
    grp.visible = false;
    addonsRoot.add(grp);
    addonMeshes.set(meta.id, grp);
  }

  const customAddons: Array<{ group: THREE.Group; socket: SocketName }> = [];
  let activeAddonIds: AddonId[] = [];
  let currentPose: PoseId = 'tpose';
  let exportModeActive = false;

  const _wpR = new THREE.Vector3();
  const _wpL = new THREE.Vector3();
  const _wq = new THREE.Quaternion();
  const _invRoot = new THREE.Matrix4();
  const _up = new THREE.Vector3(0, 1, 0);
  const _dir = new THREE.Vector3();
  const _lookMat = new THREE.Matrix4();

  const syncAddons = () => {
    if (exportModeActive) {
      addonsRoot.visible = false;
      for (const ca of customAddons) ca.group.visible = false;
      return;
    }
    addonsRoot.visible = true;
    root.updateMatrixWorld(true);
    _invRoot.copy(root.matrixWorld).invert();

    const effective = new Set<AddonId>(activeAddonIds);
    // Auto-show matching prop for Aim Rifle / Drive Car if user hasn't picked conflicting hand prop
    if (currentPose === 'aimRifle' && !effective.has('pistol') && !effective.has('sword')) {
      effective.add('rifle');
    }
    if (currentPose === 'driveCar' && !effective.has('rifle') && !effective.has('pistol') && !effective.has('sword')) {
      effective.add('steeringWheel');
    }

    for (const meta of BUILTIN_ADDONS) {
      const grp = addonMeshes.get(meta.id);
      if (!grp) continue;
      const show = effective.has(meta.id);
      grp.visible = show;
      if (!show) continue;

      if (meta.id === 'rifle') {
        sockets.RightHand_Weapon.getWorldPosition(_wpR).applyMatrix4(_invRoot);
        sockets.LeftHand_Weapon.getWorldPosition(_wpL).applyMatrix4(_invRoot);
        grp.position.copy(_wpR);
        _dir.subVectors(_wpL, _wpR);
        if (currentPose === 'aimRifle' && _dir.lengthSq() > 0.01 && _wpL.z > _wpR.z - 0.15) {
          // Point upright rifle +Z barrel directly from RightHand_Weapon toward LeftHand_Weapon
          _dir.normalize();
          _lookMat.lookAt(_dir, new THREE.Vector3(0, 0, 0), _up);
          grp.quaternion.setFromRotationMatrix(_lookMat);
        } else {
          grp.quaternion.setFromEuler(new THREE.Euler(0.0, 0.1, 0.0));
        }
      } else if (meta.id === 'steeringWheel') {
        sockets.RightHand_Weapon.getWorldPosition(_wpR).applyMatrix4(_invRoot);
        sockets.LeftHand_Weapon.getWorldPosition(_wpL).applyMatrix4(_invRoot);
        grp.position.lerpVectors(_wpR, _wpL, 0.5);
        grp.position.z += 0.04;
        grp.quaternion.setFromEuler(new THREE.Euler(-0.34, 0, 0));
      } else if (meta.id === 'backpack') {
        sockets.Spine_BackSocket.getWorldPosition(_wpR).applyMatrix4(_invRoot);
        sockets.Spine_BackSocket.getWorldQuaternion(_wq);
        grp.position.copy(_wpR);
        grp.quaternion.copy(_wq);
      } else if (meta.id === 'shield') {
        sockets.LeftHand_Weapon.getWorldPosition(_wpR).applyMatrix4(_invRoot);
        sockets.LeftHand_Weapon.getWorldQuaternion(_wq);
        grp.position.copy(_wpR);
        grp.quaternion.copy(_wq);
      } else {
        sockets.RightHand_Weapon.getWorldPosition(_wpR).applyMatrix4(_invRoot);
        sockets.RightHand_Weapon.getWorldQuaternion(_wq);
        grp.position.copy(_wpR);
        grp.quaternion.copy(_wq);
      }
    }

    for (const ca of customAddons) {
      ca.group.visible = true;
      const sock = sockets[ca.socket];
      sock.getWorldPosition(_wpR).applyMatrix4(_invRoot);
      sock.getWorldQuaternion(_wq);
      ca.group.position.copy(_wpR);
      ca.group.quaternion.copy(_wq);
    }
  };

  const skeletonOverlay = createSkeletonVisualizer(bones);
  root.add(skeletonOverlay);

  const weightPaintMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.04,
    envMapIntensity: 0.25,
    side: THREE.DoubleSide,
  });
  const savedOriginalMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  let weightPaintActive = false;

  const setWeightPaintMode = (enabled: boolean, boneName: string) => {
    weightPaintActive = enabled;
    const selectedSpec = HUMANOID_BONES.find((b) => b.name === boneName);
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.userData.exportable) return;
      if (!enabled) {
        const orig = savedOriginalMats.get(obj);
        if (orig) obj.material = orig;
        return;
      }
      if (!savedOriginalMats.has(obj)) {
        savedOriginalMats.set(obj, obj.material);
      }
      const meshBone = String(obj.userData.boneName || '');
      let w = 0.0;
      if (meshBone === boneName) {
        w = 1.0;
      } else if (
        selectedSpec &&
        (selectedSpec.parent === meshBone ||
          HUMANOID_BONES.some((b) => b.parent === boneName && b.name === meshBone))
      ) {
        w = 0.36;
      }
      const [r, g, b] = weightToHeatmapRgb(w);
      const posAttr = obj.geometry.getAttribute('position');
      if (posAttr) {
        const colArr = new Float32Array(posAttr.count * 3);
        for (let i = 0; i < posAttr.count; i++) {
          colArr[i * 3] = r;
          colArr[i * 3 + 1] = g;
          colArr[i * 3 + 2] = b;
        }
        obj.geometry.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      }
      obj.material = weightPaintMat;
    });
  };

  const setSelectedBone = (boneName: string | null) => {
    const joints = skeletonOverlay.userData.boneJoints as Map<string, THREE.Mesh> | undefined;
    const rods = skeletonOverlay.userData.boneRods as Map<string, THREE.Mesh[]> | undefined;
    if (joints) {
      joints.forEach((m, name) => {
        const mat = m.material as THREE.MeshBasicMaterial;
        const active = boneName === name;
        mat.color.setHex(active ? 0xfbbf24 : 0x38bdf8);
        m.scale.setScalar(active ? 1.45 : 1.0);
      });
    }
    if (rods) {
      rods.forEach((list, name) => {
        const active = boneName === name;
        for (const rod of list) {
          const mat = rod.material as THREE.MeshBasicMaterial;
          mat.color.setHex(active ? 0xfbbf24 : 0xf43f5e);
        }
      });
    }
  };

  const getBoneObject = (boneName: string): THREE.Object3D | null => bones[boneName] ?? null;

  const applyFrame = (
    pose: PoseId,
    rotations: Record<string, [number, number, number]>,
    hipsOffsetY: number,
    boneOverrides: Record<string, [number, number, number]>,
    bonePosOverrides?: Record<string, [number, number, number]>,
  ) => {
    currentPose = pose;
    for (const spec of HUMANOID_BONES) {
      const grp = bones[spec.name];
      const base = rotations[spec.name] ?? [0, 0, 0];
      const ov = boneOverrides[spec.name] ?? [0, 0, 0];
      grp.rotation.set(base[0] + ov[0], base[1] + ov[1], base[2] + ov[2]);
      const restPos = (grp.userData.restPos as [number, number, number]) ?? [0, 0, 0];
      const pOv = bonePosOverrides?.[spec.name] ?? [0, 0, 0];
      const extraY = spec.name === 'Hips' ? hipsOffsetY : 0;
      grp.position.set(restPos[0] + pOv[0], restPos[1] + extraY + pOv[1], restPos[2] + pOv[2]);
    }
    root.updateMatrixWorld(true);
    syncAddons();
  };

  const applyPose = (pose: PoseId) => {
    applyFrame(pose, POSE_ROTATIONS[pose] ?? {}, 0, {});
  };

  const setActiveAddons = (ids: AddonId[]) => {
    activeAddonIds = [...ids];
    syncAddons();
  };

  const attachCustomAddon = (group: THREE.Group, socket: SocketName) => {
    group.userData.isPreviewProp = true;
    group.traverse((o) => {
      o.userData.isPreviewProp = true;
    });
    addonsRoot.add(group);
    customAddons.push({ group, socket });
    syncAddons();
  };

  const clearCustomAddons = () => {
    for (const ca of customAddons) {
      addonsRoot.remove(ca.group);
      disposeAddonGroup(ca.group);
    }
    customAddons.length = 0;
  };

  const setExportMode = (exporting: boolean) => {
    exportModeActive = exporting;
    if (exporting) {
      root.remove(addonsRoot);
      root.remove(skeletonOverlay);
      if (weightPaintActive) {
        savedOriginalMats.forEach((orig, mesh) => {
          mesh.material = orig;
        });
      }
    } else {
      root.add(addonsRoot);
      root.add(skeletonOverlay);
      if (weightPaintActive) {
        savedOriginalMats.forEach((_orig, mesh) => {
          mesh.material = weightPaintMat;
        });
      }
      syncAddons();
    }
  };

  const setWireframe = (enabled: boolean) => {
    for (const entry of materials) {
      entry.material.wireframe = enabled;
    }
    weightPaintMat.wireframe = enabled;
  };

  const setSkeletonVisible = (visible: boolean) => {
    skeletonOverlay.visible = visible;
    const nodes: THREE.Object3D[] = skeletonOverlay.userData.vizNodes ?? [];
    for (const n of nodes) {
      n.visible = visible;
    }
  };
  setSkeletonVisible(false);

  const extractExportData = (useCurrentPose = false) => {
    const prevRotations: Record<string, THREE.Euler> = {};
    if (!useCurrentPose) {
      for (const spec of HUMANOID_BONES) {
        prevRotations[spec.name] = bones[spec.name].rotation.clone();
        bones[spec.name].rotation.set(0, 0, 0);
      }
    }
    root.updateMatrixWorld(true);

    const meshes: ExportMeshData[] = [];
    const tmpVec = new THREE.Vector3();
    const normalMat = new THREE.Matrix3();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!obj.userData.exportable) return;
      const geo = obj.geometry;
      const posAttr = geo.attributes.position;
      if (!posAttr) return;
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const normAttr = geo.attributes.normal;
      const uvAttr = geo.attributes.uv;

      const vertices = new Float32Array(posAttr.count * 3);
      const normals = new Float32Array(posAttr.count * 3);
      normalMat.getNormalMatrix(obj.matrixWorld);

      for (let i = 0; i < posAttr.count; i++) {
        tmpVec.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
        vertices[i * 3] = tmpVec.x;
        vertices[i * 3 + 1] = tmpVec.y;
        vertices[i * 3 + 2] = tmpVec.z;

        tmpVec.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
        normals[i * 3] = tmpVec.x;
        normals[i * 3 + 1] = tmpVec.y;
        normals[i * 3 + 2] = tmpVec.z;
      }

      let uvs: Float32Array | null = null;
      if (uvAttr) {
        uvs = new Float32Array(uvAttr.count * 2);
        for (let i = 0; i < uvAttr.count; i++) {
          uvs[i * 2] = uvAttr.getX(i);
          uvs[i * 2 + 1] = uvAttr.getY(i);
        }
      }

      let indices: Uint32Array | Uint16Array | null = null;
      if (geo.index) {
        const src = geo.index.array;
        indices = src instanceof Uint32Array ? new Uint32Array(src) : new Uint16Array(src);
      }

      meshes.push({
        name: obj.name,
        materialName: obj.userData.materialKey || 'Jacket_Black_Nylon',
        boneName: obj.userData.boneName || 'Hips',
        vertices,
        normals,
        uvs,
        indices,
      });
    });

    if (!useCurrentPose) {
      for (const spec of HUMANOID_BONES) {
        bones[spec.name].rotation.copy(prevRotations[spec.name]);
      }
      root.updateMatrixWorld(true);
    }

    const exportMaterials: ExportMaterialData[] = materials.map((entry) => {
      const m = entry.material;
      const c = m.color;
      // Provide rich base diffuse even when color uses a white-multiplied texture map
      let diff: [number, number, number] = [c.r, c.g, c.b];
      if (entry.key === 'Face_Sculpted') diff = [0.87, 0.70, 0.60];
      else if (entry.key === 'Jacket_Black_Nylon') diff = [0.09, 0.10, 0.12];
      else if (entry.key === 'Jacket_Sleeve_Stripe') diff = [0.72, 0.12, 0.18];
      else if (entry.key === 'Jeans_Charcoal_Left' || entry.key === 'Jeans_Charcoal_Right' || entry.key === 'Jeans_Charcoal_Pelvis') {
        diff = [0.16, 0.17, 0.19];
      } else if (entry.key === 'Jacket_FICTOR_Logo') {
        diff = [0.95, 0.95, 0.96];
      }

      const rough = m.roughness ?? 0.5;
      const metal = m.metalness ?? 0.0;
      const shininess = Math.max(4, Math.min(128, Math.round((1 - rough) * 110)));
      const specAmt = Math.min(1, 0.15 + metal * 0.8 + (1 - rough) * 0.25);

      return {
        name: entry.key,
        diffuse: diff,
        specular: [specAmt, specAmt, specAmt],
        emissive: [0, 0, 0],
        shininess,
        opacity: m.transparent ? 0.95 : 1.0,
        metalness: metal,
        roughness: rough,
      };
    });

    return { meshes, materials: exportMaterials };
  };

  const getMeshStats = () => {
    let vertices = 0;
    let triangles = 0;
    let meshCount = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData.exportable) {
        meshCount++;
        const vCount = obj.geometry.attributes.position?.count ?? 0;
        vertices += vCount;
        triangles += obj.geometry.index ? Math.floor(obj.geometry.index.count / 3) : Math.floor(vCount / 3);
      }
    });
    return {
      vertices,
      triangles,
      meshes: meshCount,
      bones: HUMANOID_BONES.length,
      materials: materials.length,
    };
  };

  const dispose = () => {
    clearCustomAddons();
    addonMeshes.forEach((grp) => disposeAddonGroup(grp));
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    for (const entry of materials) {
      entry.material.dispose();
    }
    weightPaintMat.dispose();
  };

  return {
    root,
    bones,
    skeletonOverlay,
    setPose: applyPose,
    applyFrame,
    getBoneObject,
    setSelectedBone,
    setWeightPaintMode,
    setActiveAddons,
    attachCustomAddon,
    clearCustomAddons,
    setExportMode,
    setWireframe,
    setSkeletonVisible,
    extractExportData,
    getMeshStats,
    dispose,
  };
}
