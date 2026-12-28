import {
  BoneSpec,
  FbxUnitScale,
  FbxUpAxis,
  GameEnginePresetId,
  HUMANOID_BONES,
  getLocalBoneOffset,
  remapBoneNameForEngine,
} from './characterSpec';

export interface ExportMeshData {
  name: string;
  materialName: string;
  boneName: string;
  vertices: Float32Array;
  normals: Float32Array;
  uvs: Float32Array | null;
  indices: Uint32Array | Uint16Array | null;
  skinClusters?: Array<{
    boneName: string;
    indices: number[];
    weights: number[];
  }>;
}

export interface ExportMaterialData {
  name: string;
  diffuse: [number, number, number];
  specular: [number, number, number];
  emissive: [number, number, number];
  shininess: number;
  opacity?: number;
  metalness?: number;
  roughness?: number;
}

export interface FbxExportOptions {
  modelName: string;
  unitScale: FbxUnitScale;
  upAxis: FbxUpAxis;
  includeSkeleton: boolean;
  includeSkinning: boolean;
  includeMaterials: boolean;
  bones?: BoneSpec[];
  gameEngine?: GameEnginePresetId;
}

export interface ExportStats {
  vertices: number;
  triangles: number;
  meshes: number;
  bones: number;
  materials: number;
  estimatedBytes: number;
}

/**
 * FBX stores the last vertex index of each polygon as bitwise-inverted (-idx - 1).
 * For triangles [a, b, c] => [a, b, -c - 1].
 */
export function encodeFbxPolygonIndices(
  vertexCount: number,
  indices: Uint32Array | Uint16Array | null,
): number[] {
  const result: number[] = [];
  if (indices && indices.length >= 3) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      result.push(indices[i], indices[i + 1], -indices[i + 2] - 1);
    }
  } else {
    for (let i = 0; i + 2 < vertexCount; i += 3) {
      result.push(i, i + 1, -(i + 2) - 1);
    }
  }
  return result;
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.abs(n) < 1e-6 ? 0 : n;
  return Number(rounded.toFixed(6)).toString();
}

function convertPoint(
  x: number,
  y: number,
  z: number,
  scale: number,
  upAxis: FbxUpAxis,
): [number, number, number] {
  if (upAxis === 'Z') {
    // Rotate +90 deg around X: Y-up -> Z-up (Blender native)
    return [x * scale, -z * scale, y * scale];
  }
  return [x * scale, y * scale, z * scale];
}

function convertNormal(
  nx: number,
  ny: number,
  nz: number,
  upAxis: FbxUpAxis,
): [number, number, number] {
  if (upAxis === 'Z') {
    return [nx, -nz, ny];
  }
  return [nx, ny, nz];
}

function sanitizeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_]/g, '_') || 'Node';
}

function formatArrayLines(values: number[] | string[], perLine = 12): string {
  const lines: string[] = [];
  for (let i = 0; i < values.length; i += perLine) {
    lines.push('\t\t\t\t' + values.slice(i, i + perLine).join(','));
  }
  return lines.join(',\n');
}

function buildIdentityMatrix16(): string {
  return '1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1';
}

function buildTranslationMatrix16(tx: number, ty: number, tz: number): string {
  return `1,0,0,0,0,1,0,0,0,0,1,0,${fmt(tx)},${fmt(ty)},${fmt(tz)},1`;
}

export function computeExportStats(
  meshes: ExportMeshData[],
  materials: ExportMaterialData[],
  bones: BoneSpec[] = HUMANOID_BONES,
  fbxByteSize = 0,
): ExportStats {
  let vertices = 0;
  let triangles = 0;
  for (const m of meshes) {
    const vCount = Math.floor(m.vertices.length / 3);
    vertices += vCount;
    if (m.indices && m.indices.length > 0) {
      triangles += Math.floor(m.indices.length / 3);
    } else {
      triangles += Math.floor(vCount / 3);
    }
  }
  return {
    vertices,
    triangles,
    meshes: meshes.length,
    bones: bones.length,
    materials: materials.length,
    estimatedBytes: fbxByteSize,
  };
}

/**
 * Exports pure mesh/material/bone data to standards-compliant Autodesk FBX 7.4.0 ASCII.
 * Directly importable by Blender, Autodesk Maya, Unreal Engine, Unity, and Cinema 4D.
 */
export function buildFbxAscii(
  meshes: ExportMeshData[],
  materials: ExportMaterialData[],
  options: FbxExportOptions,
): string {
  const bones = options.bones ?? HUMANOID_BONES;
  const scale = options.unitScale === 'cm' ? 100.0 : 1.0;
  const unitScaleFactor = options.unitScale === 'cm' ? 1.0 : 100.0;
  const upAxisInt = options.upAxis === 'Z' ? 2 : 1;
  const frontAxisInt = options.upAxis === 'Z' ? 1 : 2;
  const frontAxisSign = options.upAxis === 'Z' ? -1 : 1;
  const coordAxisInt = 0;

  let nextId = 100000000;
  const allocId = () => nextId++;

  const documentId = allocId();
  const rootNodeId = 0;
  const modelRootId = allocId();
  const modelName = sanitizeName(options.modelName);

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();
  const hour = now.getUTCHours();
  const minute = now.getUTCMinutes();
  const second = now.getUTCSeconds();

  const materialIds = new Map<string, number>();
  const exportedMaterials = options.includeMaterials ? materials : [];
  for (const mat of exportedMaterials) {
    materialIds.set(mat.name, allocId());
  }

  const boneEntries = options.includeSkeleton
    ? bones.map((b) => ({
        spec: b,
        attrId: allocId(),
        modelId: allocId(),
      }))
    : [];
  const boneIdByName = new Map<string, number>();
  for (const entry of boneEntries) {
    boneIdByName.set(entry.spec.name, entry.modelId);
  }

  const useSkinning = options.includeSkeleton && options.includeSkinning;
  const meshEntries = meshes.map((m) => {
    const geomId = allocId();
    const modelId = allocId();
    const hasMulti = Boolean(m.skinClusters && m.skinClusters.length > 0);
    const canSkin = useSkinning && (hasMulti || boneIdByName.has(m.boneName));
    const skinId = canSkin ? allocId() : null;
    const clusterEntries: Array<{
      boneName: string;
      clusterId: number;
      indices: number[];
      weights: number[];
    }> = [];

    if (canSkin && skinId !== null) {
      if (m.skinClusters && m.skinClusters.length > 0) {
        for (const c of m.skinClusters) {
          if (boneIdByName.has(c.boneName) && c.indices.length > 0) {
            clusterEntries.push({
              boneName: c.boneName,
              clusterId: allocId(),
              indices: c.indices,
              weights: c.weights,
            });
          }
        }
      } else if (boneIdByName.has(m.boneName)) {
        const vCount = Math.floor(m.vertices.length / 3);
        const idxList: number[] = [];
        const wList: number[] = [];
        for (let vi = 0; vi < vCount; vi++) {
          idxList.push(vi);
          wList.push(1);
        }
        clusterEntries.push({
          boneName: m.boneName,
          clusterId: allocId(),
          indices: idxList,
          weights: wList,
        });
      }
    }

    return { mesh: m, geomId, modelId, skinId, clusterEntries };
  });

  const deformerCount = meshEntries.reduce(
    (acc, e) => acc + (e.skinId !== null ? 1 : 0) + e.clusterEntries.length,
    0,
  );
  const totalModels = 1 + meshEntries.length + boneEntries.length;

  const lines: string[] = [];

  // Header
  lines.push('; FBX 7.4.0 project file');
  lines.push('; Generated by FICTOR 3D Model Studio');
  lines.push('; ----------------------------------------------------');
  lines.push('');
  lines.push('FBXHeaderExtension:  {');
  lines.push('\tFBXHeaderVersion: 1003');
  lines.push('\tFBXVersion: 7400');
  lines.push('\tCreationTimeStamp:  {');
  lines.push('\t\tVersion: 1000');
  lines.push(`\t\tYear: ${year}`);
  lines.push(`\t\tMonth: ${month}`);
  lines.push(`\t\tDay: ${day}`);
  lines.push(`\t\tHour: ${hour}`);
  lines.push(`\t\tMinute: ${minute}`);
  lines.push(`\t\tSecond: ${second}`);
  lines.push('\t\tMillisecond: 0');
  lines.push('\t}');
  lines.push('\tCreator: "FICTOR 3D Model Studio (FBX ASCII 7.4)"');
  lines.push('\tSceneInfo: "SceneInfo::GlobalInfo", "UserData" {');
  lines.push('\t\tType: "UserData"');
  lines.push('\t\tVersion: 100');
  lines.push('\t\tMetaData:  {');
  lines.push('\t\t\tVersion: 100');
  lines.push(`\t\t\tTitle: "${modelName}"`);
  lines.push('\t\t\tSubject: "Streetwear Humanoid Character Rig"');
  lines.push('\t\t\tAuthor: "FICTOR 3D Model Studio"');
  lines.push('\t\t}');
  lines.push('\t}');
  lines.push('}');
  lines.push('');

  // GlobalSettings
  lines.push('GlobalSettings:  {');
  lines.push('\tVersion: 1000');
  lines.push('\tProperties70:  {');
  lines.push(`\t\tP: "UpAxis", "int", "Integer", "",${upAxisInt}`);
  lines.push('\t\tP: "UpAxisSign", "int", "Integer", "",1');
  lines.push(`\t\tP: "FrontAxis", "int", "Integer", "",${frontAxisInt}`);
  lines.push(`\t\tP: "FrontAxisSign", "int", "Integer", "",${frontAxisSign}`);
  lines.push(`\t\tP: "CoordAxis", "int", "Integer", "",${coordAxisInt}`);
  lines.push('\t\tP: "CoordAxisSign", "int", "Integer", "",1');
  lines.push(`\t\tP: "OriginalUpAxis", "int", "Integer", "",${upAxisInt}`);
  lines.push('\t\tP: "OriginalUpAxisSign", "int", "Integer", "",1');
  lines.push(`\t\tP: "UnitScaleFactor", "double", "Number", "",${fmt(unitScaleFactor)}`);
  lines.push(`\t\tP: "OriginalUnitScaleFactor", "double", "Number", "",${fmt(unitScaleFactor)}`);
  lines.push('\t\tP: "AmbientColor", "ColorRGB", "Color", "",0.08,0.08,0.1');
  lines.push('\t\tP: "DefaultCamera", "KString", "", "", "Producer Perspective"');
  lines.push('\t}');
  lines.push('}');
  lines.push('');

  // Documents
  lines.push('Documents:  {');
  lines.push('\tCount: 1');
  lines.push(`\tDocument: ${documentId}, "Scene", "Scene" {`);
  lines.push('\t\tProperties70:  {');
  lines.push('\t\t\tP: "SourceObject", "object", "", ""');
  lines.push('\t\t\tP: "ActiveAnimStackName", "KString", "", "", ""');
  lines.push('\t\t}');
  lines.push('\t\tRootNode: 0');
  lines.push('\t}');
  lines.push('}');
  lines.push('');

  // References
  lines.push('References:  {');
  lines.push('}');
  lines.push('');

  // Definitions
  const defTypesCount =
    1 + // GlobalSettings
    (meshEntries.length > 0 ? 1 : 0) + // Geometry
    1 + // Model
    (boneEntries.length > 0 ? 1 : 0) + // NodeAttribute
    (exportedMaterials.length > 0 ? 1 : 0) + // Material
    (deformerCount > 0 ? 1 : 0); // Deformer

  const totalObjects =
    1 +
    meshEntries.length +
    totalModels +
    boneEntries.length +
    exportedMaterials.length +
    deformerCount;

  lines.push('Definitions:  {');
  lines.push('\tVersion: 100');
  lines.push(`\tCount: ${totalObjects}`);
  lines.push('\tObjectType: "GlobalSettings" {');
  lines.push('\t\tCount: 1');
  lines.push('\t}');
  if (meshEntries.length > 0) {
    lines.push('\tObjectType: "Geometry" {');
    lines.push(`\t\tCount: ${meshEntries.length}`);
    lines.push('\t}');
  }
  lines.push('\tObjectType: "Model" {');
  lines.push(`\t\tCount: ${totalModels}`);
  lines.push('\t}');
  if (boneEntries.length > 0) {
    lines.push('\tObjectType: "NodeAttribute" {');
    lines.push(`\t\tCount: ${boneEntries.length}`);
    lines.push('\t}');
  }
  if (exportedMaterials.length > 0) {
    lines.push('\tObjectType: "Material" {');
    lines.push(`\t\tCount: ${exportedMaterials.length}`);
    lines.push('\t}');
  }
  if (deformerCount > 0) {
    lines.push('\tObjectType: "Deformer" {');
    lines.push(`\t\tCount: ${deformerCount}`);
    lines.push('\t}');
  }
  // Suppress unused variable note
  void defTypesCount;
  lines.push('}');
  lines.push('');

  // Objects
  lines.push('Objects:  {');

  // Root Armature/Group Null node
  lines.push(`\tModel: ${modelRootId}, "Model::${modelName}_Rig", "Null" {`);
  lines.push('\t\tVersion: 232');
  lines.push('\t\tProperties70:  {');
  lines.push('\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",0,0,0');
  lines.push('\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0');
  lines.push('\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1');
  lines.push('\t\t}');
  lines.push('\t\tShading: T');
  lines.push('\t\tCulling: "CullingOff"');
  lines.push('\t}');

  // Bone NodeAttributes and LimbNode Models
  for (const entry of boneEntries) {
    const rawBoneName = options.gameEngine
      ? remapBoneNameForEngine(entry.spec.name, options.gameEngine)
      : entry.spec.name;
    const bName = sanitizeName(rawBoneName);
    const local = getLocalBoneOffset(entry.spec, bones);
    const [lx, ly, lz] = convertPoint(local[0], local[1], local[2], scale, options.upAxis);

    lines.push(`\tNodeAttribute: ${entry.attrId}, "NodeAttribute::${bName}", "LimbNode" {`);
    lines.push('\t\tTypeFlags: "Skeleton"');
    lines.push('\t\tProperties70:  {');
    lines.push(`\t\t\tP: "Size", "double", "Number", "",${fmt(0.06 * scale)}`);
    lines.push('\t\t}');
    lines.push('\t}');

    lines.push(`\tModel: ${entry.modelId}, "Model::${bName}", "LimbNode" {`);
    lines.push('\t\tVersion: 232');
    lines.push('\t\tProperties70:  {');
    lines.push(`\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",${fmt(lx)},${fmt(ly)},${fmt(lz)}`);
    lines.push('\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0');
    lines.push('\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1');
    lines.push('\t\t\tP: "InheritType", "enum", "", "",1');
    lines.push('\t\t}');
    lines.push('\t\tShading: Y');
    lines.push('\t\tCulling: "CullingOff"');
    lines.push('\t}');
  }

  // Geometries and Mesh Models
  for (const entry of meshEntries) {
    const { mesh, geomId, modelId } = entry;
    const gName = sanitizeName(mesh.name);
    const vCount = Math.floor(mesh.vertices.length / 3);

    const verts: string[] = [];
    for (let i = 0; i < vCount; i++) {
      const [vx, vy, vz] = convertPoint(
        mesh.vertices[i * 3],
        mesh.vertices[i * 3 + 1],
        mesh.vertices[i * 3 + 2],
        scale,
        options.upAxis,
      );
      verts.push(fmt(vx), fmt(vy), fmt(vz));
    }

    const polyIndices = encodeFbxPolygonIndices(vCount, mesh.indices);
    const triCornerIndices: number[] = [];
    for (let i = 0; i < polyIndices.length; i++) {
      triCornerIndices.push(polyIndices[i] < 0 ? -polyIndices[i] - 1 : polyIndices[i]);
    }

    const norms: string[] = [];
    for (const vi of triCornerIndices) {
      const [nx, ny, nz] = convertNormal(
        mesh.normals[vi * 3] ?? 0,
        mesh.normals[vi * 3 + 1] ?? 1,
        mesh.normals[vi * 3 + 2] ?? 0,
        options.upAxis,
      );
      norms.push(fmt(nx), fmt(ny), fmt(nz));
    }

    lines.push(`\tGeometry: ${geomId}, "Geometry::${gName}", "Mesh" {`);
    lines.push(`\t\tVertices: *${verts.length} {`);
    lines.push('\t\t\ta:');
    lines.push(formatArrayLines(verts, 12));
    lines.push('\t\t}');
    lines.push(`\t\tPolygonVertexIndex: *${polyIndices.length} {`);
    lines.push('\t\t\ta:');
    lines.push(formatArrayLines(polyIndices, 15));
    lines.push('\t\t}');
    lines.push('\t\tGeometryVersion: 124');

    // Normals
    lines.push('\t\tLayerElementNormal: 0 {');
    lines.push('\t\t\tVersion: 101');
    lines.push('\t\t\tName: ""');
    lines.push('\t\t\tMappingInformationType: "ByPolygonVertex"');
    lines.push('\t\t\tReferenceInformationType: "Direct"');
    lines.push(`\t\t\tNormals: *${norms.length} {`);
    lines.push('\t\t\t\ta:');
    lines.push(formatArrayLines(norms, 12));
    lines.push('\t\t\t}');
    lines.push('\t\t}');

    // UVs
    if (mesh.uvs && mesh.uvs.length >= vCount * 2) {
      const uvFlat: string[] = [];
      for (let i = 0; i < vCount; i++) {
        uvFlat.push(fmt(mesh.uvs[i * 2]), fmt(mesh.uvs[i * 2 + 1]));
      }
      lines.push('\t\tLayerElementUV: 0 {');
      lines.push('\t\t\tVersion: 101');
      lines.push('\t\t\tName: "UVMap"');
      lines.push('\t\t\tMappingInformationType: "ByPolygonVertex"');
      lines.push('\t\t\tReferenceInformationType: "IndexToDirect"');
      lines.push(`\t\t\tUV: *${uvFlat.length} {`);
      lines.push('\t\t\t\ta:');
      lines.push(formatArrayLines(uvFlat, 12));
      lines.push('\t\t\t}');
      lines.push(`\t\t\tUVIndex: *${triCornerIndices.length} {`);
      lines.push('\t\t\t\ta:');
      lines.push(formatArrayLines(triCornerIndices, 18));
      lines.push('\t\t\t}');
      lines.push('\t\t}');
    }

    // Material mapping
    if (options.includeMaterials) {
      lines.push('\t\tLayerElementMaterial: 0 {');
      lines.push('\t\t\tVersion: 101');
      lines.push('\t\t\tName: ""');
      lines.push('\t\t\tMappingInformationType: "AllSame"');
      lines.push('\t\t\tReferenceInformationType: "IndexToDirect"');
      lines.push('\t\t\tMaterials: *1 {');
      lines.push('\t\t\t\ta: 0');
      lines.push('\t\t\t}');
      lines.push('\t\t}');
    }

    // Layer definition
    lines.push('\t\tLayer: 0 {');
    lines.push('\t\t\tVersion: 100');
    lines.push('\t\t\tLayerElement:  {');
    lines.push('\t\t\t\tType: "LayerElementNormal"');
    lines.push('\t\t\t\tTypedIndex: 0');
    lines.push('\t\t\t}');
    if (mesh.uvs && mesh.uvs.length >= vCount * 2) {
      lines.push('\t\t\tLayerElement:  {');
      lines.push('\t\t\t\tType: "LayerElementUV"');
      lines.push('\t\t\t\tTypedIndex: 0');
      lines.push('\t\t\t}');
    }
    if (options.includeMaterials) {
      lines.push('\t\t\tLayerElement:  {');
      lines.push('\t\t\t\tType: "LayerElementMaterial"');
      lines.push('\t\t\t\tTypedIndex: 0');
      lines.push('\t\t\t}');
    }
    lines.push('\t\t}');
    lines.push('\t}');

    // Mesh Model node
    lines.push(`\tModel: ${modelId}, "Model::${gName}", "Mesh" {`);
    lines.push('\t\tVersion: 232');
    lines.push('\t\tProperties70:  {');
    lines.push('\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",0,0,0');
    lines.push('\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0');
    lines.push('\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1');
    lines.push('\t\t\tP: "DefaultAttributeIndex", "int", "Integer", "",0');
    lines.push('\t\t\tP: "InheritType", "enum", "", "",1');
    lines.push('\t\t}');
    lines.push('\t\tShading: T');
    lines.push('\t\tCulling: "CullingOff"');
    lines.push('\t}');

    // Skin Deformer + Cluster(s) binding mesh vertices to humanoid bones
    if (entry.skinId !== null && entry.clusterEntries.length > 0) {
      lines.push(`\tDeformer: ${entry.skinId}, "Deformer::${gName}_Skin", "Skin" {`);
      lines.push('\t\tVersion: 101');
      lines.push('\t\tLink_DeformAcuracy: 50');
      lines.push('\t}');

      for (const cluster of entry.clusterEntries) {
        const boneSpec = bones.find((b) => b.name === cluster.boneName);
        const [bx, by, bz] = boneSpec
          ? convertPoint(boneSpec.position[0], boneSpec.position[1], boneSpec.position[2], scale, options.upAxis)
          : [0, 0, 0];
        const displayBoneName = options.gameEngine
          ? remapBoneNameForEngine(cluster.boneName, options.gameEngine)
          : cluster.boneName;
        const wList = cluster.weights.map((w) => fmt(w));

        lines.push(`\tDeformer: ${cluster.clusterId}, "SubDeformer::${sanitizeName(displayBoneName)}_Cluster", "Cluster" {`);
        lines.push('\t\tVersion: 100');
        lines.push('\t\tUserData: "", ""');
        lines.push(`\t\tIndexes: *${cluster.indices.length} {`);
        lines.push('\t\t\ta:');
        lines.push(formatArrayLines(cluster.indices, 20));
        lines.push('\t\t}');
        lines.push(`\t\tWeights: *${wList.length} {`);
        lines.push('\t\t\ta:');
        lines.push(formatArrayLines(wList, 20));
        lines.push('\t\t}');
        lines.push('\t\tTransform: *16 {');
        lines.push(`\t\t\ta: ${buildIdentityMatrix16()}`);
        lines.push('\t\t}');
        lines.push('\t\tTransformLink: *16 {');
        lines.push(`\t\t\ta: ${buildTranslationMatrix16(bx, by, bz)}`);
        lines.push('\t\t}');
        lines.push('\t}');
      }
    }
  }

  // Materials
  for (const mat of exportedMaterials) {
    const mId = materialIds.get(mat.name)!;
    const mName = sanitizeName(mat.name);
    lines.push(`\tMaterial: ${mId}, "Material::${mName}", "" {`);
    lines.push('\t\tVersion: 102');
    lines.push('\t\tShadingModel: "phong"');
    lines.push('\t\tMultiLayer: 0');
    lines.push('\t\tProperties70:  {');
    lines.push(`\t\t\tP: "EmissiveColor", "Color", "", "A",${fmt(mat.emissive[0])},${fmt(mat.emissive[1])},${fmt(mat.emissive[2])}`);
    lines.push(`\t\t\tP: "AmbientColor", "Color", "", "A",0.08,0.08,0.09`);
    lines.push(`\t\t\tP: "DiffuseColor", "Color", "", "A",${fmt(mat.diffuse[0])},${fmt(mat.diffuse[1])},${fmt(mat.diffuse[2])}`);
    lines.push(`\t\t\tP: "SpecularColor", "Color", "", "A",${fmt(mat.specular[0])},${fmt(mat.specular[1])},${fmt(mat.specular[2])}`);
    lines.push(`\t\t\tP: "Shininess", "Number", "", "A",${fmt(mat.shininess)}`);
    lines.push(`\t\t\tP: "ShininessExponent", "Number", "", "A",${fmt(mat.shininess)}`);
    lines.push(`\t\t\tP: "Opacity", "Number", "", "A",${fmt(mat.opacity ?? 1)}`);
    lines.push('\t\t}');
    lines.push('\t}');
  }

  lines.push('}');
  lines.push('');

  // Connections
  lines.push('Connections:  {');
  lines.push(`\tC: "OO",${modelRootId},${rootNodeId}`);

  // Bone hierarchy connections
  for (const entry of boneEntries) {
    lines.push(`\tC: "OO",${entry.attrId},${entry.modelId}`);
    const parentId = entry.spec.parent ? boneIdByName.get(entry.spec.parent) ?? modelRootId : modelRootId;
    lines.push(`\tC: "OO",${entry.modelId},${parentId}`);
  }

  // Mesh, Geometry, Material, and Skin connections
  for (const entry of meshEntries) {
    lines.push(`\tC: "OO",${entry.modelId},${modelRootId}`);
    lines.push(`\tC: "OO",${entry.geomId},${entry.modelId}`);
    if (options.includeMaterials) {
      const matId = materialIds.get(entry.mesh.materialName);
      if (matId !== undefined) {
        lines.push(`\tC: "OO",${matId},${entry.modelId}`);
      }
    }
    if (entry.skinId !== null && entry.clusterEntries.length > 0) {
      lines.push(`\tC: "OO",${entry.skinId},${entry.geomId}`);
      for (const cluster of entry.clusterEntries) {
        const boneId = boneIdByName.get(cluster.boneName);
        if (boneId !== undefined) {
          lines.push(`\tC: "OO",${cluster.clusterId},${entry.skinId}`);
          lines.push(`\tC: "OO",${boneId},${cluster.clusterId}`);
        }
      }
    }
  }

  lines.push('}');
  lines.push('');

  return lines.join('\n');
}

/**
 * Exports pure mesh and material data to Wavefront OBJ + MTL strings.
 */
export function buildObjAndMtl(
  meshes: ExportMeshData[],
  materials: ExportMaterialData[],
  modelName = 'FICTOR_Character',
): { obj: string; mtl: string } {
  const safeName = sanitizeName(modelName);
  const mtlLines: string[] = [`# Material library for ${safeName}`];
  for (const m of materials) {
    const mName = sanitizeName(m.name);
    mtlLines.push(`newmtl ${mName}`);
    mtlLines.push(`Ka 0.08 0.08 0.09`);
    mtlLines.push(`Kd ${fmt(m.diffuse[0])} ${fmt(m.diffuse[1])} ${fmt(m.diffuse[2])}`);
    mtlLines.push(`Ks ${fmt(m.specular[0])} ${fmt(m.specular[1])} ${fmt(m.specular[2])}`);
    mtlLines.push(`Ns ${fmt(m.shininess)}`);
    mtlLines.push(`d ${fmt(m.opacity ?? 1)}`);
    mtlLines.push('');
  }

  const objLines: string[] = [
    `# ${safeName} exported by FICTOR 3D Model Studio`,
    `mtllib ${safeName}.mtl`,
    '',
  ];

  let vOffset = 1;
  let vtOffset = 1;
  let vnOffset = 1;

  for (const mesh of meshes) {
    const gName = sanitizeName(mesh.name);
    const mName = sanitizeName(mesh.materialName);
    const vCount = Math.floor(mesh.vertices.length / 3);
    const hasUv = Boolean(mesh.uvs && mesh.uvs.length >= vCount * 2);

    objLines.push(`o ${gName}`);
    objLines.push(`usemtl ${mName}`);

    for (let i = 0; i < vCount; i++) {
      objLines.push(
        `v ${fmt(mesh.vertices[i * 3])} ${fmt(mesh.vertices[i * 3 + 1])} ${fmt(mesh.vertices[i * 3 + 2])}`,
      );
    }
    if (hasUv && mesh.uvs) {
      for (let i = 0; i < vCount; i++) {
        objLines.push(`vt ${fmt(mesh.uvs[i * 2])} ${fmt(mesh.uvs[i * 2 + 1])}`);
      }
    }
    for (let i = 0; i < vCount; i++) {
      objLines.push(
        `vn ${fmt(mesh.normals[i * 3] ?? 0)} ${fmt(mesh.normals[i * 3 + 1] ?? 1)} ${fmt(mesh.normals[i * 3 + 2] ?? 0)}`,
      );
    }

    const triIndices = mesh.indices
      ? Array.from(mesh.indices)
      : Array.from({ length: vCount }, (_, idx) => idx);

    for (let i = 0; i + 2 < triIndices.length; i += 3) {
      const a = triIndices[i];
      const b = triIndices[i + 1];
      const c = triIndices[i + 2];
      if (hasUv) {
        objLines.push(
          `f ${a + vOffset}/${a + vtOffset}/${a + vnOffset} ${b + vOffset}/${b + vtOffset}/${b + vnOffset} ${c + vOffset}/${c + vtOffset}/${c + vnOffset}`,
        );
      } else {
        objLines.push(
          `f ${a + vOffset}//${a + vnOffset} ${b + vOffset}//${b + vnOffset} ${c + vOffset}//${c + vnOffset}`,
        );
      }
    }

    vOffset += vCount;
    if (hasUv) vtOffset += vCount;
    vnOffset += vCount;
    objLines.push('');
  }

  return { obj: objLines.join('\n'), mtl: mtlLines.join('\n') };
}
