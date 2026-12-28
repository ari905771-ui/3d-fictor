import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../firebase';
import { AnimationClipId } from '../three/animations';
import { AddonId } from '../three/addons';
import { LightingPresetId, PoseId } from '../three/characterSpec';

export interface CloudStudioPreset {
  id: string;
  ownerId: string;
  name: string;
  modelName: string;
  pose: PoseId;
  animClip: AnimationClipId;
  animSpeed: number;
  boneOverrides: Record<string, [number, number, number]>;
  bonePosOverrides: Record<string, [number, number, number]>;
  activeAddons: AddonId[];
  lighting: LightingPresetId;
  keyLightAzimuth: number;
  keyLightElevation: number;
  keyLightIntensity: number;
  updatedAtLabel: string;
}

export interface SavePresetPayload {
  name: string;
  modelName: string;
  pose: PoseId;
  animClip: AnimationClipId;
  animSpeed: number;
  boneOverrides: Record<string, [number, number, number]>;
  bonePosOverrides: Record<string, [number, number, number]>;
  activeAddons: AddonId[];
  lighting: LightingPresetId;
  keyLightAzimuth: number;
  keyLightElevation: number;
  keyLightIntensity: number;
}

function sanitizeBoneMap(
  map: Record<string, [number, number, number]>,
): Record<string, [number, number, number]> {
  const out: Record<string, [number, number, number]> = {};
  const entries = Object.entries(map).slice(0, 40);
  for (const [k, v] of entries) {
    if (!/^[a-zA-Z0-9_\-]+$/.test(k)) continue;
    if (Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n))) {
      out[k] = [Number(v[0].toFixed(4)), Number(v[1].toFixed(4)), Number(v[2].toFixed(4))];
    }
  }
  return out;
}

export async function listUserPresets(): Promise<CloudStudioPreset[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const colPath = 'studioPresets';
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(25),
    );
    const snap = await getDocs(q);
    const items: CloudStudioPreset[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const ts = data.updatedAt && typeof data.updatedAt.toDate === 'function'
        ? (data.updatedAt.toDate() as Date).toLocaleDateString()
        : 'Saved';
      items.push({
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        name: String(data.name ?? 'Untitled Preset'),
        modelName: String(data.modelName ?? 'FICTOR'),
        pose: (data.pose ?? 'tpose') as PoseId,
        animClip: (data.animClip ?? 'none') as AnimationClipId,
        animSpeed: typeof data.animSpeed === 'number' ? data.animSpeed : 1,
        boneOverrides: (data.boneOverrides ?? {}) as Record<string, [number, number, number]>,
        bonePosOverrides: (data.bonePosOverrides ?? {}) as Record<string, [number, number, number]>,
        activeAddons: Array.isArray(data.activeAddons) ? (data.activeAddons as AddonId[]) : [],
        lighting: (data.lighting ?? 'studio') as LightingPresetId,
        keyLightAzimuth: typeof data.keyLightAzimuth === 'number' ? data.keyLightAzimuth : 36,
        keyLightElevation: typeof data.keyLightElevation === 'number' ? data.keyLightElevation : 44,
        keyLightIntensity: typeof data.keyLightIntensity === 'number' ? data.keyLightIntensity : 2.8,
        updatedAtLabel: ts,
      });
    });
    return items.sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveUserPreset(payload: SavePresetPayload): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in with Google to save presets to Firebase.');
  }
  const presetId = `preset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `studioPresets/${presetId}`;
  const cleanName = payload.name.trim().slice(0, 64) || 'Studio Pose';
  const cleanModel = payload.modelName.trim().slice(0, 80) || 'FICTOR';
  const safeSpeed = Math.max(0.25, Math.min(2.5, Number(payload.animSpeed) || 1));
  const safeAddons = payload.activeAddons.slice(0, 6);

  try {
    await setDoc(doc(db, 'studioPresets', presetId), {
      ownerId: uid,
      name: cleanName,
      modelName: cleanModel,
      pose: payload.pose,
      animClip: payload.animClip,
      animSpeed: safeSpeed,
      boneOverrides: sanitizeBoneMap(payload.boneOverrides),
      bonePosOverrides: sanitizeBoneMap(payload.bonePosOverrides),
      activeAddons: safeAddons,
      lighting: payload.lighting,
      keyLightAzimuth: Math.max(0, Math.min(360, Math.round(payload.keyLightAzimuth))),
      keyLightElevation: Math.max(10, Math.min(85, Math.round(payload.keyLightElevation))),
      keyLightIntensity: Math.max(0, Math.min(5, Number(payload.keyLightIntensity) || 2.8)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return presetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserPreset(presetId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `studioPresets/${presetId}`;
  try {
    await deleteDoc(doc(db, 'studioPresets', presetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
