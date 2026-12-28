import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import {
  BoneSpec,
  POSE_ROTATIONS,
  PoseId,
  getLocalBoneOffset,
} from './characterSpec';
import {
  buildSkinClustersFromWeights,
  computeVertexSkinWeights,
  fitHumanoidBonesToBounds,
} from './autoRig';
import { AddonId, BUILTIN_ADDONS, SocketName, buildAddonMesh, disposeAddonGroup } from './addons';
import type { ExportMaterialData, ExportMeshData } from './fbxExporter';
import {
  WeightBrushMode,
  buildWeightHeatmapColors,
  findBoneIndexByName,
  paintSkinWeightsInRadius,
  smoothSkinWeightsPass,
} from './weightPaint';

export interface UploadedModelStats {
  vertices: number;
  triangles: number;
  meshes: number;
  bones: number;
  materials: number;
}

export interface NormalizationTransform {
  scale: number;
  offset: [number, number, number];
}

export interface AutoRigResult {
  bones: number;
  skinnedMeshes: number;
}

export interface UploadedModelHandle {
  name: string;
  fileName: string;
  root: THREE.Group;
  skeletonOverlay: THREE.SkeletonHelper | null;
  hasSkeleton: boolean;
  isAutoRigged: boolean;
  stats: UploadedModelStats;
  getFittedBones: () => BoneSpec[] | null;
  autoRig: () => AutoRigResult;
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
  paintAtWorldPoint: (
    hitObject: THREE.Object3D,
    worldPoint: THREE.Vector3,
    boneName: string,
    mode: WeightBrushMode,
    radius: number,
    strength: number,
  ) => boolean;
  smoothRigWeights: (boneName?: string) => boolean;
  setActiveAddons: (ids: AddonId[]) => void;
  attachCustomAddon: (group: THREE.Group, socket: SocketName) => void;
  clearCustomAddons: () => void;
  setWireframe: (enabled: boolean) => void;
  setSkeletonVisible: (visible: boolean) => void;
  setExportMode: (exporting: boolean) => void;
  extractExportData: (useActivePose?: boolean) => {
    meshes: ExportMeshData[];
    materials: ExportMaterialData[];
    bones: BoneSpec[] | null;
  };
  dispose: () => void;
}

export function isSupportedModelFilename(fileName: string): boolean {
  return /\.(glb|gltf|fbx|obj)$/i.test(fileName.trim());
}

type ModelFileFormat = 'glb' | 'gltf' | 'fbx' | 'obj';

async function detectModelFormat(file: File, buffer: ArrayBuffer): Promise<ModelFileFormat> {
  const name = file.name.trim().toLowerCase();
  const byExtension = name.match(/\.(glb|gltf|fbx|obj)$/i)?.[1]?.toLowerCase() as ModelFileFormat | undefined;
  if (byExtension) return byExtension;

  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 4 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) {
    return 'glb';
  }
  const mime = (file.type || '').toLowerCase();
  if (mime.includes('gltf-binary')) return 'glb';
  if (mime.includes('gltf+json')) return 'gltf';
  if (mime.includes('fbx')) return 'fbx';
  if (mime.includes('obj')) return 'obj';

  const sample = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 8192))).trimStart();
  if (/^(?:#.*\n\s*)*(?:mtllib|o |g |v |vn |vt |f |usemtl)\s/m.test(sample)) return 'obj';
  if (sample.startsWith('{') && /"asset"\s*:\s*\{/.test(sample)) return 'gltf';
  if (sample.startsWith('; FBX') || sample.includes('FBXHeaderExtension') || sample.includes('Kaydara FBX')) return 'fbx';
  throw new Error('Format file tidak dikenali. Pilih file .OBJ, .FBX, .GLB, atau .GLTF yang asli.');
}

export function isSupportedGlbFilename(fileName: string): boolean {
  return /\.(glb|gltf)$/i.test(fileName.trim());
}

export function sanitizeModelName(fileName: string): string {
  const withoutExt = fileName.trim().replace(/\.(glb|gltf|fbx|obj)$/i, '');
  const cleaned = withoutExt.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || 'Uploaded_Model';
}

/**
 * Computes uniform scale and translation so any uploaded model rests
 * centered on X/Z with its lowest vertex flush on the turntable floor (y = 0)
 * and its largest dimension fitted nicely inside the studio viewport.
 */
export function computeNormalizationTransform(
  min: [number, number, number],
  max: [number, number, number],
  targetHeight = 1.62,
  maxExtent = 1.65,
): NormalizationTransform {
  const sizeX = Math.max(0, max[0] - min[0]);
  const sizeY = Math.max(0, max[1] - min[1]);
  const sizeZ = Math.max(0, max[2] - min[2]);

  const safeHeight = sizeY > 1e-4 ? sizeY : Math.max(sizeX, sizeZ, 1);
  let scale = targetHeight / safeHeight;

  const maxScaledHorizontal = Math.max(sizeX * scale, sizeZ * scale);
  if (maxScaledHorizontal > maxExtent && maxScaledHorizontal > 1e-4) {
    scale = maxExtent / Math.max(sizeX, sizeZ);
  }

  const centerX = (min[0] + max[0]) * 0.5;
  const centerZ = (min[2] + max[2]) * 0.5;

  return {
    scale,
    offset: [-centerX * scale, -min[1] * scale, -centerZ * scale],
  };
}

function colorToTuple(color: THREE.Color | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!color) return fallback;
  return [color.r, color.g, color.b];
}

async function parseModelFileToGroup(file: File): Promise<THREE.Group> {
  const buffer = await file.arrayBuffer();
  const format = await detectModelFormat(file, buffer);

  if (format === 'fbx') {
    const loader = new FBXLoader();
    const obj = loader.parse(buffer, '');
    const g = new THREE.Group();
    g.add(obj);
    return g;
  }

  if (format === 'obj') {
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    const obj = loader.parse(text);
    const defaultMat = new THREE.MeshStandardMaterial({
      color: 0xc2c8d4,
      roughness: 0.65,
      metalness: 0.08,
    });
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && !child.material) {
        child.material = defaultMat;
      }
    });
    const g = new THREE.Group();
    g.add(obj);
    return g;
  }

  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (result) => resolve(result),
      (err) => reject(err instanceof Error ? err : new Error('Could not parse this GLB/GLTF file.')),
    );
  });
  return gltf.scene;
}

/**
 * Loads a custom add-on prop (.glb/.gltf/.fbx/.obj) normalized to a comfortable handheld/gear scale.
 */
export async function loadAddonPropFile(file: File, targetExtent = 0.65): Promise<THREE.Group> {
  const raw = await parseModelFileToGroup(file);
  raw.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(raw);
  const wrapper = new THREE.Group();
  wrapper.name = `CustomAddon_${sanitizeModelName(file.name)}`;
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const scale = targetExtent / maxDim;
    raw.scale.setScalar(scale);
    raw.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
  }
  raw.traverse((obj) => {
    obj.userData.isPreviewProp = true;
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
      obj.material.envMapIntensity = Math.min(obj.material.envMapIntensity, 0.6);
    }
  });
  wrapper.userData.isPreviewProp = true;
  wrapper.add(raw);
  return wrapper;
}

export async function loadUploadedGlb(
  file: File,
  isSoftwareGl: boolean,
): Promise<UploadedModelHandle> {
  const content = await parseModelFileToGroup(file);
  const modelName = sanitizeModelName(file.name);
  content.name = `${modelName}_Content`;
  content.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(content);
  const wrapper = new THREE.Group();
  wrapper.name = `${modelName}_Root`;

  if (!rawBox.isEmpty() && Number.isFinite(rawBox.min.y) && Number.isFinite(rawBox.max.y)) {
    const transform = computeNormalizationTransform(
      [rawBox.min.x, rawBox.min.y, rawBox.min.z],
      [rawBox.max.x, rawBox.max.y, rawBox.max.z],
    );
    content.scale.setScalar(transform.scale);
    content.position.set(transform.offset[0], transform.offset[1], transform.offset[2]);
  }
  wrapper.add(content);
  wrapper.updateMatrixWorld(true);

  const materialsSet = new Set<THREE.Material>();
  const bonesSet = new Set<THREE.Bone>();
  const originalWireframes = new Map<THREE.Material, boolean>();
  let vertices = 0;
  let triangles = 0;
  let meshes = 0;
  let firstSkinnedMesh: THREE.SkinnedMesh | null = null;

  content.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      bonesSet.add(obj);
    }
    if (obj instanceof THREE.Mesh) {
      meshes += 1;
      obj.castShadow = !isSoftwareGl;
      obj.receiveShadow = true;

      if (obj instanceof THREE.SkinnedMesh && !firstSkinnedMesh && obj.skeleton) {
        firstSkinnedMesh = obj;
        obj.skeleton.bones.forEach((b) => bonesSet.add(b));
      }

      const geo = obj.geometry;
      if (geo) {
        const pos = geo.getAttribute('position');
        if (pos) {
          vertices += pos.count;
          triangles += geo.index ? geo.index.count / 3 : pos.count / 3;
        }
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat) => {
        if (!mat) return;
        materialsSet.add(mat);
        if ('wireframe' in mat && typeof mat.wireframe === 'boolean' && !originalWireframes.has(mat)) {
          originalWireframes.set(mat, mat.wireframe);
        }
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.envMapIntensity = Math.min(mat.envMapIntensity, 0.55);
        }
      });
    }
  });

  let skeletonOverlay: THREE.SkeletonHelper | null = null;
  if (firstSkinnedMesh) {
    skeletonOverlay = new THREE.SkeletonHelper(content);
    skeletonOverlay.visible = false;
    wrapper.add(skeletonOverlay);
  }

  let autoRigGroup: THREE.Group | null = null;
  let autoSkeleton: THREE.Skeleton | null = null;
  let autoBoneMap = new Map<string, THREE.Bone>();
  let fittedBones: BoneSpec[] | null = null;
  let autoRigged = false;
  let currentPose: PoseId = 'tpose';
  let activeAddonIds: AddonId[] = [];
  const customAddons: Array<{ group: THREE.Group; socket: SocketName }> = [];
  let activeSkinnedMeshes: THREE.SkinnedMesh[] = [];
  let selectedBoneName: string | null = null;

  const previewPropsGroup = new THREE.Group();
  previewPropsGroup.name = 'Preview_Action_Props';
  previewPropsGroup.userData.isPreviewProp = true;
  wrapper.add(previewPropsGroup);

  const addonMeshes = new Map<AddonId, THREE.Group>();
  for (const meta of BUILTIN_ADDONS) {
    const grp = buildAddonMesh(meta.id);
    grp.visible = false;
    previewPropsGroup.add(grp);
    addonMeshes.set(meta.id, grp);
  }

  let socketMarkersGroup: THREE.Group | null = null;
  let interactiveSkeletonGroup: THREE.Group | null = null;
  let interactiveJoints = new Map<string, THREE.Mesh>();
  let interactiveRods: Array<{ parent: string; child: string; mesh: THREE.Mesh }> = [];
  let skeletonVisibleFlag = Boolean(skeletonOverlay?.visible);
  let exportModeActive = false;

  const weightPaintMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.04,
    envMapIntensity: 0.25,
    side: THREE.DoubleSide,
  });
  const savedMeshMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  let weightPaintActive = false;
  let weightPaintBone = 'RightArm';

  const _wpR = new THREE.Vector3();
  const _wpL = new THREE.Vector3();
  const _wq = new THREE.Quaternion();
  const _invWrapper = new THREE.Matrix4();
  const _dir = new THREE.Vector3();
  const _origin = new THREE.Vector3(0, 0, 0);
  const _up = new THREE.Vector3(0, 1, 0);
  const _lookMat = new THREE.Matrix4();

  const syncPreviewProps = () => {
    if (exportModeActive || !autoRigged) {
      addonMeshes.forEach((grp) => {
        grp.visible = false;
      });
      for (const ca of customAddons) ca.group.visible = false;
      if (socketMarkersGroup) socketMarkersGroup.visible = false;
      return;
    }

    autoRigGroup?.updateMatrixWorld(true);
    _invWrapper.copy(wrapper.matrixWorld).invert();

    const effective = new Set<AddonId>(activeAddonIds);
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
        const rWeapon = autoBoneMap.get('RightHand_Weapon');
        const lWeapon = autoBoneMap.get('LeftHand_Weapon');
        if (rWeapon) {
          rWeapon.getWorldPosition(_wpR).applyMatrix4(_invWrapper);
          grp.position.copy(_wpR);
          if (lWeapon && currentPose === 'aimRifle') {
            lWeapon.getWorldPosition(_wpL).applyMatrix4(_invWrapper);
            _dir.subVectors(_wpL, _wpR);
            if (_dir.lengthSq() > 0.01 && _wpL.z > _wpR.z - 0.15) {
              _dir.normalize();
              _lookMat.lookAt(_dir, _origin, _up);
              grp.quaternion.setFromRotationMatrix(_lookMat);
            } else {
              grp.quaternion.setFromEuler(new THREE.Euler(0.0, 0.12, 0));
            }
          } else {
            grp.quaternion.setFromEuler(new THREE.Euler(0.0, 0.12, 0));
          }
        }
      } else if (meta.id === 'steeringWheel') {
        const rWeapon = autoBoneMap.get('RightHand_Weapon');
        const lWeapon = autoBoneMap.get('LeftHand_Weapon');
        if (rWeapon && lWeapon) {
          rWeapon.getWorldPosition(_wpR).applyMatrix4(_invWrapper);
          lWeapon.getWorldPosition(_wpL).applyMatrix4(_invWrapper);
          grp.position.lerpVectors(_wpR, _wpL, 0.5);
          grp.position.z += 0.04;
          grp.quaternion.setFromEuler(new THREE.Euler(-0.34, 0, 0));
        }
      } else {
        const sock = autoBoneMap.get(meta.socket);
        if (sock) {
          sock.getWorldPosition(_wpR).applyMatrix4(_invWrapper);
          sock.getWorldQuaternion(_wq);
          grp.position.copy(_wpR);
          grp.quaternion.copy(_wq);
        }
      }
    }

    for (const ca of customAddons) {
      const sock = autoBoneMap.get(ca.socket);
      if (sock) {
        ca.group.visible = true;
        sock.getWorldPosition(_wpR).applyMatrix4(_invWrapper);
        sock.getWorldQuaternion(_wq);
        ca.group.position.copy(_wpR);
        ca.group.quaternion.copy(_wq);
      } else {
        ca.group.visible = false;
      }
    }

    if (socketMarkersGroup) {
      socketMarkersGroup.visible = Boolean(skeletonOverlay?.visible);
      if (socketMarkersGroup.visible) {
        const socketNames = ['RightHand_Weapon', 'LeftHand_Weapon', 'Spine_BackSocket', 'Hips_SeatSocket'];
        socketNames.forEach((sName, idx) => {
          const bone = autoBoneMap.get(sName);
          const marker = socketMarkersGroup!.children[idx];
          if (bone && marker) {
            bone.getWorldPosition(_wpR).applyMatrix4(_invWrapper);
            marker.position.copy(_wpR);
          }
        });
      }
    }

    if (interactiveSkeletonGroup) {
      interactiveSkeletonGroup.visible = skeletonVisibleFlag && !exportModeActive;
      if (interactiveSkeletonGroup.visible) {
        interactiveJoints.forEach((joint, bName) => {
          const bone = autoBoneMap.get(bName);
          if (bone) {
            bone.getWorldPosition(_wpR).applyMatrix4(_invWrapper);
            joint.position.copy(_wpR);
          }
        });
        for (const rodInfo of interactiveRods) {
          const pBone = autoBoneMap.get(rodInfo.parent);
          const cBone = autoBoneMap.get(rodInfo.child);
          if (!pBone || !cBone) {
            rodInfo.mesh.visible = false;
            continue;
          }
          pBone.getWorldPosition(_wpR).applyMatrix4(_invWrapper);
          cBone.getWorldPosition(_wpL).applyMatrix4(_invWrapper);
          _dir.subVectors(_wpL, _wpR);
          const len = _dir.length();
          if (len > 1e-4) {
            rodInfo.mesh.visible = true;
            rodInfo.mesh.position.copy(_wpR);
            rodInfo.mesh.scale.set(1, len, 1);
            rodInfo.mesh.quaternion.setFromUnitVectors(_up, _dir.normalize());
          } else {
            rodInfo.mesh.visible = false;
          }
        }
      }
    }
  };

  const applyBoneHighlight = (boneName: string | null) => {
    selectedBoneName = boneName;
    interactiveJoints.forEach((joint, name) => {
      const mat = joint.material as THREE.MeshBasicMaterial;
      const active = boneName === name;
      mat.color.setHex(active ? 0xfbbf24 : 0x38bdf8);
      joint.scale.setScalar(active ? 1.45 : 1.0);
    });
    for (const rodInfo of interactiveRods) {
      const mat = rodInfo.mesh.material as THREE.MeshBasicMaterial;
      const active = boneName === rodInfo.parent;
      mat.color.setHex(active ? 0xfbbf24 : 0xf43f5e);
    }
  };

  const refreshWeightHeatmap = (boneName: string) => {
    if (!weightPaintActive) return;
    const boneIdx = findBoneIndexByName(fittedBones, boneName);
    for (const sm of activeSkinnedMeshes) {
      const skinIdx = sm.geometry.getAttribute('skinIndex');
      const skinW = sm.geometry.getAttribute('skinWeight');
      if (!skinIdx || !skinW) continue;
      const colors = buildWeightHeatmapColors(
        skinIdx.array as Uint16Array | Float32Array,
        skinW.array as Float32Array,
        boneIdx,
      );
      sm.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
  };

  const stats: UploadedModelStats = {
    vertices: Math.round(vertices),
    triangles: Math.round(triangles),
    meshes,
    bones: bonesSet.size,
    materials: materialsSet.size,
  };

  const handle: UploadedModelHandle = {
    name: modelName,
    fileName: file.name,
    root: wrapper,
    skeletonOverlay,
    hasSkeleton: skeletonOverlay !== null,
    isAutoRigged: false,
    stats,

    getFittedBones: () => fittedBones,

    autoRig: () => {
      // Collect all static/existing meshes in world space relative to wrapper
      wrapper.updateMatrixWorld(true);
      const sourceMeshes: THREE.Mesh[] = [];
      const activeSource = autoRigGroup ?? content;
      activeSource.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry?.getAttribute('position')) {
          sourceMeshes.push(obj);
        }
      });

      if (sourceMeshes.length === 0) {
        throw new Error('No 3D mesh geometry found to auto-rig.');
      }

      // Compute combined world bounds & sample all vertices for arm/leg silhouette detection
      const box = new THREE.Box3();
      let totalVerts = 0;
      const vTmp = new THREE.Vector3();
      const nTmp = new THREE.Vector3();
      const normalMat = new THREE.Matrix3();

      const bakedData: Array<{
        name: string;
        material: THREE.Material | THREE.Material[];
        positions: Float32Array;
        normals: Float32Array;
        uvs: Float32Array | null;
        indices: Uint32Array | Uint16Array | null;
      }> = [];

      for (const mesh of sourceMeshes) {
        const pos = mesh.geometry.getAttribute('position');
        const norm = mesh.geometry.getAttribute('normal');
        const uv = mesh.geometry.getAttribute('uv');
        const idx = mesh.geometry.getIndex();

        const positions = new Float32Array(pos.count * 3);
        const normals = new Float32Array(pos.count * 3);
        normalMat.getNormalMatrix(mesh.matrixWorld);

        for (let i = 0; i < pos.count; i++) {
          vTmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          positions[i * 3] = vTmp.x;
          positions[i * 3 + 1] = vTmp.y;
          positions[i * 3 + 2] = vTmp.z;
          box.expandByPoint(vTmp);

          if (norm) {
            nTmp.fromBufferAttribute(norm, i).applyMatrix3(normalMat).normalize();
          } else {
            nTmp.set(0, 1, 0);
          }
          normals[i * 3] = nTmp.x;
          normals[i * 3 + 1] = nTmp.y;
          normals[i * 3 + 2] = nTmp.z;
        }

        let uvs: Float32Array | null = null;
        if (uv) {
          uvs = new Float32Array(uv.count * 2);
          for (let i = 0; i < uv.count; i++) {
            uvs[i * 2] = uv.getX(i);
            uvs[i * 2 + 1] = uv.getY(i);
          }
        }

        const indices = idx
          ? idx.array instanceof Uint32Array
            ? new Uint32Array(idx.array)
            : new Uint16Array(idx.array)
          : null;

        totalVerts += pos.count;
        bakedData.push({
          name: mesh.name || `AutoRig_Mesh_${bakedData.length + 1}`,
          material: mesh.material,
          positions,
          normals,
          uvs,
          indices,
        });
      }

      // Concatenate sampled vertices for silhouette detection
      const allVerts = new Float32Array(totalVerts * 3);
      let cursor = 0;
      for (const item of bakedData) {
        allVerts.set(item.positions, cursor);
        cursor += item.positions.length;
      }

      // Fit 27 humanoid bones to model silhouette
      const bonesSpec = fitHumanoidBonesToBounds(
        [box.min.x, box.min.y, box.min.z],
        [box.max.x, box.max.y, box.max.z],
        allVerts,
      );
      fittedBones = bonesSpec;

      // Clear previous auto-rig group and overlay if re-running
      if (skeletonOverlay) {
        wrapper.remove(skeletonOverlay);
        skeletonOverlay.dispose();
        skeletonOverlay = null;
      }
      if (autoRigGroup) {
        wrapper.remove(autoRigGroup);
        autoRigGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.geometry?.dispose();
        });
        autoRigGroup = null;
      }

      // Hide raw static content once replaced with live SkinnedMeshes
      content.visible = false;

      const rigGroup = new THREE.Group();
      rigGroup.name = `${modelName}_AutoRig`;

      // Construct Three.js Bone hierarchy matching fitted world offsets
      const threeBones: THREE.Bone[] = [];
      const boneMap = new Map<string, THREE.Bone>();

      for (const spec of bonesSpec) {
        const bone = new THREE.Bone();
        bone.name = spec.name;
        const local = getLocalBoneOffset(spec, bonesSpec);
        bone.position.set(local[0], local[1], local[2]);
        bone.userData.restPos = [local[0], local[1], local[2]];
        boneMap.set(spec.name, bone);
        threeBones.push(bone);
      }

      let rootBone: THREE.Bone | null = null;
      for (const spec of bonesSpec) {
        const bone = boneMap.get(spec.name)!;
        if (spec.parent && boneMap.has(spec.parent)) {
          boneMap.get(spec.parent)!.add(bone);
        } else {
          rootBone = bone;
        }
      }
      if (rootBone) rigGroup.add(rootBone);

      // Build live SkinnedMeshes with real smooth 4-influence skin weights
      const skinnedMeshes: THREE.SkinnedMesh[] = [];
      for (const item of bakedData) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(item.positions, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(item.normals, 3));
        if (item.uvs) {
          geo.setAttribute('uv', new THREE.BufferAttribute(item.uvs, 2));
        }
        if (item.indices) {
          geo.setIndex(new THREE.BufferAttribute(item.indices, 1));
        }
        if (!item.normals.some((n) => Math.abs(n) > 1e-4)) {
          geo.computeVertexNormals();
        }

        const { skinIndices, skinWeights } = computeVertexSkinWeights(item.positions, bonesSpec);
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

        const skinned = new THREE.SkinnedMesh(geo, item.material);
        skinned.name = item.name;
        skinned.castShadow = !isSoftwareGl;
        skinned.receiveShadow = true;
        skinned.userData.isAutoRiggedMesh = true;
        rigGroup.add(skinned);
        skinnedMeshes.push(skinned);
      }

      wrapper.add(rigGroup);
      rigGroup.updateMatrixWorld(true);

      const skeleton = new THREE.Skeleton(threeBones);
      for (const sm of skinnedMeshes) {
        sm.bind(skeleton);
      }

      autoRigGroup = rigGroup;
      autoSkeleton = skeleton;
      autoBoneMap = boneMap;
      activeSkinnedMeshes = skinnedMeshes;
      autoRigged = true;
      currentPose = 'tpose';

      // Create bright SkeletonHelper + clickable 3D joint & bone-rod overlay
      skeletonOverlay = new THREE.SkeletonHelper(rootBone ?? rigGroup);
      skeletonOverlay.visible = true;
      skeletonVisibleFlag = true;
      wrapper.add(skeletonOverlay);

      if (interactiveSkeletonGroup) {
        wrapper.remove(interactiveSkeletonGroup);
        disposeAddonGroup(interactiveSkeletonGroup);
      }
      interactiveSkeletonGroup = new THREE.Group();
      interactiveSkeletonGroup.name = 'Interactive_Bone_Picker';
      interactiveSkeletonGroup.userData.isPreviewProp = true;
      interactiveJoints = new Map();
      interactiveRods = [];

      const jointGeo = new THREE.SphereGeometry(0.02, 12, 10);
      const rodGeo = new THREE.ConeGeometry(0.015, 1.0, 6);
      rodGeo.translate(0, 0.5, 0);

      for (const spec of bonesSpec) {
        const isSocket = spec.name.includes('Socket') || spec.name.includes('Weapon');
        if (!isSocket) {
          const jMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            depthTest: false,
            transparent: true,
            opacity: 0.92,
          });
          const joint = new THREE.Mesh(jointGeo, jMat);
          joint.renderOrder = 999;
          joint.userData.isPreviewProp = true;
          joint.userData.pickBoneName = spec.name;
          interactiveSkeletonGroup.add(joint);
          interactiveJoints.set(spec.name, joint);

          if (spec.parent && boneMap.has(spec.parent)) {
            const rMat = new THREE.MeshBasicMaterial({
              color: 0xf43f5e,
              depthTest: false,
              transparent: true,
              opacity: 0.8,
            });
            const rod = new THREE.Mesh(rodGeo, rMat);
            rod.renderOrder = 998;
            rod.userData.isPreviewProp = true;
            rod.userData.pickBoneName = spec.parent;
            interactiveSkeletonGroup.add(rod);
            interactiveRods.push({ parent: spec.parent, child: spec.name, mesh: rod });
          }
        }
      }
      wrapper.add(interactiveSkeletonGroup);
      applyBoneHighlight(selectedBoneName);

      if (socketMarkersGroup) {
        wrapper.remove(socketMarkersGroup);
        disposeAddonGroup(socketMarkersGroup);
      }
      socketMarkersGroup = new THREE.Group();
      socketMarkersGroup.name = 'Socket_Markers';
      socketMarkersGroup.userData.isPreviewProp = true;
      const socketColors = [0xf43f5e, 0x38bdf8, 0xf59e0b, 0x34d399];
      for (let si = 0; si < 4; si++) {
        const dm = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.032, 0),
          new THREE.MeshBasicMaterial({ color: socketColors[si], depthTest: false, transparent: true, opacity: 0.92 }),
        );
        dm.renderOrder = 10;
        dm.userData.isPreviewProp = true;
        socketMarkersGroup.add(dm);
      }
      wrapper.add(socketMarkersGroup);

      handle.skeletonOverlay = skeletonOverlay;
      handle.hasSkeleton = true;
      handle.isAutoRigged = true;
      handle.stats = {
        ...stats,
        bones: bonesSpec.length,
        meshes: skinnedMeshes.length,
      };
      syncPreviewProps();
      if (weightPaintActive) {
        handle.setWeightPaintMode(true, weightPaintBone);
      }

      return {
        bones: bonesSpec.length,
        skinnedMeshes: skinnedMeshes.length,
      };
    },

    applyFrame: (
      pose: PoseId,
      rotations: Record<string, [number, number, number]>,
      hipsOffsetY: number,
      boneOverrides: Record<string, [number, number, number]>,
      bonePosOverrides?: Record<string, [number, number, number]>,
    ) => {
      currentPose = pose;
      if (!autoRigged || !autoSkeleton) return;
      autoBoneMap.forEach((bone, name) => {
        const base = rotations[name] ?? [0, 0, 0];
        const ov = boneOverrides[name] ?? [0, 0, 0];
        bone.rotation.set(base[0] + ov[0], base[1] + ov[1], base[2] + ov[2]);
        const restPos = (bone.userData.restPos as [number, number, number]) ?? [0, 0, 0];
        const pOv = bonePosOverrides?.[name] ?? [0, 0, 0];
        const extraY = name === 'Hips' ? hipsOffsetY : 0;
        bone.position.set(restPos[0] + pOv[0], restPos[1] + extraY + pOv[1], restPos[2] + pOv[2]);
      });
      autoRigGroup?.updateMatrixWorld(true);
      syncPreviewProps();
    },

    setPose: (pose: PoseId) => {
      handle.applyFrame(pose, POSE_ROTATIONS[pose] ?? {}, 0, {});
    },

    getBoneObject: (boneName: string): THREE.Object3D | null => autoBoneMap.get(boneName) ?? null,

    setSelectedBone: (boneName: string | null) => {
      applyBoneHighlight(boneName);
    },

    setWeightPaintMode: (enabled: boolean, boneName: string) => {
      weightPaintActive = enabled;
      weightPaintBone = boneName;
      for (const sm of activeSkinnedMeshes) {
        if (!enabled) {
          const orig = savedMeshMaterials.get(sm);
          if (orig) sm.material = orig;
        } else {
          if (!savedMeshMaterials.has(sm)) {
            savedMeshMaterials.set(sm, sm.material);
          }
          sm.material = weightPaintMat;
        }
      }
      if (enabled) {
        refreshWeightHeatmap(boneName);
      }
    },

    paintAtWorldPoint: (
      hitObject: THREE.Object3D,
      worldPoint: THREE.Vector3,
      boneName: string,
      mode: WeightBrushMode,
      radius: number,
      strength: number,
    ) => {
      if (!autoRigged || !fittedBones) return false;
      const boneIdx = findBoneIndexByName(fittedBones, boneName);
      if (boneIdx < 0) return false;

      const sm =
        hitObject instanceof THREE.SkinnedMesh
          ? hitObject
          : activeSkinnedMeshes[0] ?? null;
      if (!sm) return false;

      const posAttr = sm.geometry.getAttribute('position');
      const skinIdxAttr = sm.geometry.getAttribute('skinIndex');
      const skinWAttr = sm.geometry.getAttribute('skinWeight');
      if (!posAttr || !skinIdxAttr || !skinWAttr) return false;

      // Evaluate deformed world positions so strokes match the active pose accurately
      sm.updateMatrixWorld(true);
      const vTmp = new THREE.Vector3();
      const worldPositions = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        vTmp.fromBufferAttribute(posAttr, i);
        sm.applyBoneTransform(i, vTmp);
        vTmp.applyMatrix4(sm.matrixWorld);
        worldPositions[i * 3] = vTmp.x;
        worldPositions[i * 3 + 1] = vTmp.y;
        worldPositions[i * 3 + 2] = vTmp.z;
      }

      const fallbackIdx = Math.max(0, findBoneIndexByName(fittedBones, 'Spine1'));
      const modified = paintSkinWeightsInRadius(
        worldPositions,
        skinIdxAttr.array as Uint16Array,
        skinWAttr.array as Float32Array,
        boneIdx,
        [worldPoint.x, worldPoint.y, worldPoint.z],
        radius,
        strength,
        mode,
        fallbackIdx,
      );

      if (modified > 0) {
        skinIdxAttr.needsUpdate = true;
        skinWAttr.needsUpdate = true;
        refreshWeightHeatmap(boneName);
        return true;
      }
      return false;
    },

    smoothRigWeights: (boneName?: string) => {
      if (!autoRigged || activeSkinnedMeshes.length === 0) return false;
      for (const sm of activeSkinnedMeshes) {
        const posAttr = sm.geometry.getAttribute('position');
        const skinIdxAttr = sm.geometry.getAttribute('skinIndex');
        const skinWAttr = sm.geometry.getAttribute('skinWeight');
        if (!posAttr || !skinIdxAttr || !skinWAttr) continue;
        smoothSkinWeightsPass(
          posAttr.array as Float32Array,
          skinIdxAttr.array as Uint16Array,
          skinWAttr.array as Float32Array,
          0.075,
          0.42,
        );
        skinIdxAttr.needsUpdate = true;
        skinWAttr.needsUpdate = true;
      }
      refreshWeightHeatmap(boneName ?? weightPaintBone);
      return true;
    },

    setActiveAddons: (ids: AddonId[]) => {
      activeAddonIds = [...ids];
      syncPreviewProps();
    },

    attachCustomAddon: (group: THREE.Group, socket: SocketName) => {
      group.userData.isPreviewProp = true;
      group.traverse((o) => {
        o.userData.isPreviewProp = true;
      });
      previewPropsGroup.add(group);
      customAddons.push({ group, socket });
      syncPreviewProps();
    },

    clearCustomAddons: () => {
      for (const ca of customAddons) {
        previewPropsGroup.remove(ca.group);
        disposeAddonGroup(ca.group);
      }
      customAddons.length = 0;
    },

    setWireframe: (enabled: boolean) => {
      materialsSet.forEach((mat) => {
        if ('wireframe' in mat && typeof mat.wireframe === 'boolean') {
          mat.wireframe = enabled ? true : (originalWireframes.get(mat) ?? false);
        }
      });
      weightPaintMat.wireframe = enabled;
    },

    setSkeletonVisible: (visible: boolean) => {
      skeletonVisibleFlag = visible;
      if (skeletonOverlay) {
        skeletonOverlay.visible = visible;
      }
      syncPreviewProps();
    },

    setExportMode: (exporting: boolean) => {
      exportModeActive = exporting;
      if (exporting) {
        wrapper.remove(previewPropsGroup);
        if (socketMarkersGroup) wrapper.remove(socketMarkersGroup);
        if (skeletonOverlay) wrapper.remove(skeletonOverlay);
        if (interactiveSkeletonGroup) wrapper.remove(interactiveSkeletonGroup);
        if (weightPaintActive) {
          savedMeshMaterials.forEach((orig, mesh) => {
            mesh.material = orig;
          });
        }
      } else {
        wrapper.add(previewPropsGroup);
        if (socketMarkersGroup) wrapper.add(socketMarkersGroup);
        if (skeletonOverlay) wrapper.add(skeletonOverlay);
        if (interactiveSkeletonGroup) wrapper.add(interactiveSkeletonGroup);
        if (weightPaintActive) {
          savedMeshMaterials.forEach((_orig, mesh) => {
            mesh.material = weightPaintMat;
          });
        }
        syncPreviewProps();
      }
    },

    extractExportData: (useActivePose = false) => {
      wrapper.updateMatrixWorld(true);
      const exportMeshes: ExportMeshData[] = [];
      const materialMap = new Map<string, ExportMaterialData>();
      const vTmp = new THREE.Vector3();
      const nTmp = new THREE.Vector3();
      const normalMat = new THREE.Matrix3();
      const activeGroup = autoRigGroup ?? content;

      // Save and temporarily reset pose if exporting bind T-Pose
      const savedPose = currentPose;
      if (autoRigged && !useActivePose && savedPose !== 'tpose') {
        handle.setPose('tpose');
      }

      let meshCounter = 0;
      activeGroup.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.geometry || obj.userData?.isPreviewProp) return;
        const pos = obj.geometry.getAttribute('position');
        if (!pos) return;

        const norm = obj.geometry.getAttribute('normal');
        const uv = obj.geometry.getAttribute('uv');
        const indexAttr = obj.geometry.getIndex();
        const skinIdxAttr = obj.geometry.getAttribute('skinIndex');
        const skinWAttr = obj.geometry.getAttribute('skinWeight');

        const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const matName = rawMat?.name?.trim() || `Material_${materialMap.size + 1}`;

        if (!materialMap.has(matName)) {
          const std = rawMat as THREE.MeshStandardMaterial | undefined;
          const roughness = std && typeof std.roughness === 'number' ? std.roughness : 0.6;
          const metalness = std && typeof std.metalness === 'number' ? std.metalness : 0.0;
          materialMap.set(matName, {
            name: matName,
            diffuse: colorToTuple(std?.color, [0.75, 0.75, 0.78]),
            specular: [0.3 + metalness * 0.5, 0.3 + metalness * 0.5, 0.3 + metalness * 0.5],
            emissive: colorToTuple(std?.emissive, [0, 0, 0]),
            shininess: Math.max(4, Math.round((1 - roughness) * 96)),
            opacity: std && typeof std.opacity === 'number' ? std.opacity : 1,
            metalness,
            roughness,
          });
        }

        const vertArray = new Float32Array(pos.count * 3);
        const normArray = new Float32Array(pos.count * 3);
        const isSkinned = obj instanceof THREE.SkinnedMesh && useActivePose;
        normalMat.getNormalMatrix(obj.matrixWorld);

        for (let i = 0; i < pos.count; i++) {
          vTmp.fromBufferAttribute(pos, i);
          if (isSkinned) {
            obj.applyBoneTransform(i, vTmp);
          }
          vTmp.applyMatrix4(obj.matrixWorld);
          vertArray[i * 3] = vTmp.x;
          vertArray[i * 3 + 1] = vTmp.y;
          vertArray[i * 3 + 2] = vTmp.z;

          if (norm) {
            nTmp.fromBufferAttribute(norm, i).applyMatrix3(normalMat).normalize();
          } else {
            nTmp.set(0, 1, 0);
          }
          normArray[i * 3] = nTmp.x;
          normArray[i * 3 + 1] = nTmp.y;
          normArray[i * 3 + 2] = nTmp.z;
        }

        let uvArray: Float32Array | null = null;
        if (uv) {
          uvArray = new Float32Array(uv.count * 2);
          for (let i = 0; i < uv.count; i++) {
            uvArray[i * 2] = uv.getX(i);
            uvArray[i * 2 + 1] = uv.getY(i);
          }
        }

        let indices: Uint32Array | Uint16Array | null = null;
        if (indexAttr) {
          indices =
            indexAttr.array instanceof Uint32Array
              ? new Uint32Array(indexAttr.array)
              : new Uint16Array(indexAttr.array);
        }

        // Build real multi-bone skin clusters when auto-rigged
        let skinClusters: ExportMeshData['skinClusters'];
        if (autoRigged && fittedBones && skinIdxAttr && skinWAttr) {
          skinClusters = buildSkinClustersFromWeights(
            skinIdxAttr.array as Uint16Array,
            skinWAttr.array as Float32Array,
            fittedBones,
          );
        }

        meshCounter += 1;
        exportMeshes.push({
          name: obj.name?.trim() || `Mesh_${meshCounter}`,
          materialName: matName,
          boneName: 'Hips',
          vertices: vertArray,
          normals: normArray,
          uvs: uvArray,
          indices,
          skinClusters,
        });
      });

      if (autoRigged && !useActivePose && savedPose !== 'tpose') {
        handle.setPose(savedPose);
      }

      if (materialMap.size === 0) {
        materialMap.set('Default_Material', {
          name: 'Default_Material',
          diffuse: [0.75, 0.75, 0.78],
          specular: [0.25, 0.25, 0.25],
          emissive: [0, 0, 0],
          shininess: 24,
        });
      }

      return {
        meshes: exportMeshes,
        materials: Array.from(materialMap.values()),
        bones: autoRigged ? fittedBones : null,
      };
    },

    dispose: () => {
      handle.clearCustomAddons();
      disposeAddonGroup(previewPropsGroup);
      disposeAddonGroup(socketMarkersGroup);
      disposeAddonGroup(interactiveSkeletonGroup);
      weightPaintMat.dispose();
      if (skeletonOverlay) {
        skeletonOverlay.dispose();
      }
      if (autoRigGroup) {
        autoRigGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.geometry?.dispose();
        });
      }
      content.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
        }
      });
      materialsSet.forEach((mat) => {
        const record = mat as unknown as Record<string, unknown>;
        for (const value of Object.values(record)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        mat.dispose();
      });
    },
  };

  return handle;
}
