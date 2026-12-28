import { useState } from 'react';
import {
  Bone,
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  Download,
  LogIn,
  LogOut,
  Move,
  PackagePlus,
  Paintbrush,
  Pause,
  PersonStanding,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CAMERA_PRESETS,
  CameraPresetId,
  FbxUnitScale,
  FbxUpAxis,
  GAME_ENGINE_PRESETS,
  GameEnginePresetId,
  LIGHTING_PRESETS,
  LightingPresetId,
  PoseId,
} from '../three/characterSpec';
import { ANIMATION_CLIPS, AnimationClipId, EDITABLE_BONES } from '../three/animations';
import { AddonId, BUILTIN_ADDONS, SocketName } from '../three/addons';
import { WeightBrushMode } from '../three/weightPaint';
import { CharacterStats, GizmoMode } from './CharacterViewport';
import { CloudStudioPreset } from '../services/presetCloudService';

export type DockTabId = 'camera' | 'pose' | 'addons' | 'display' | 'export' | 'cloud';
export type ExportFormatId = 'fbx' | 'glb' | 'obj';

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: DockTabId;
  onTabChange: (tab: DockTabId) => void;
  activeCamera: CameraPresetId;
  onSelectCamera: (id: CameraPresetId) => void;
  pose: PoseId;
  onPoseChange: (pose: PoseId) => void;
  animClip: AnimationClipId;
  onAnimClipChange: (clip: AnimationClipId) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  animSpeed: number;
  onAnimSpeedChange: (speed: number) => void;
  selectedBone: string;
  onSelectBone: (bone: string) => void;
  gizmoMode: GizmoMode;
  onGizmoModeChange: (mode: GizmoMode) => void;
  boneOverrides: Record<string, [number, number, number]>;
  bonePosOverrides: Record<string, [number, number, number]>;
  onBoneOverrideChange: (bone: string, rotRad: [number, number, number]) => void;
  onBonePosOverrideChange: (bone: string, posOffset: [number, number, number]) => void;
  onResetBone: (bone: string) => void;
  onResetAllBones: () => void;
  weightPaintEnabled: boolean;
  onToggleWeightPaint: () => void;
  weightBrushMode: WeightBrushMode;
  onWeightBrushModeChange: (mode: WeightBrushMode) => void;
  weightBrushRadius: number;
  onWeightBrushRadiusChange: (r: number) => void;
  weightBrushStrength: number;
  onWeightBrushStrengthChange: (s: number) => void;
  onSmoothWeights: () => void;
  activeAddons: AddonId[];
  onToggleAddon: (id: AddonId) => void;
  addonSocket: SocketName;
  onAddonSocketChange: (socket: SocketName) => void;
  customAddonCount: number;
  onUploadAddonClick: () => void;
  onClearCustomAddons: () => void;
  lighting: LightingPresetId;
  onLightingChange: (id: LightingPresetId) => void;
  keyLightAzimuth: number;
  onKeyLightAzimuthChange: (deg: number) => void;
  keyLightElevation: number;
  onKeyLightElevationChange: (deg: number) => void;
  keyLightIntensity: number;
  onKeyLightIntensityChange: (val: number) => void;
  onResetKeyLight: () => void;
  wireframe: boolean;
  onToggleWireframe: () => void;
  showSkeleton: boolean;
  onToggleSkeleton: () => void;
  showFloor: boolean;
  onToggleFloor: () => void;
  showReference: boolean;
  onToggleReference: () => void;
  stats: CharacterStats;
  fbxUnitScale: FbxUnitScale;
  onFbxUnitScaleChange: (scale: FbxUnitScale) => void;
  fbxUpAxis: FbxUpAxis;
  onFbxUpAxisChange: (axis: FbxUpAxis) => void;
  includeSkeleton: boolean;
  onToggleIncludeSkeleton: () => void;
  includeSkinning: boolean;
  onToggleIncludeSkinning: () => void;
  exportCurrentPose: boolean;
  onToggleExportCurrentPose: () => void;
  isExportingGlb: boolean;
  uploadedModelName: string | null;
  uploadedHasSkeleton: boolean;
  uploadedIsAutoRigged: boolean;
  isLoadingModel: boolean;
  exportFormat: ExportFormatId;
  onExportFormatChange: (format: ExportFormatId) => void;
  gameEngine: GameEnginePresetId;
  onGameEngineChange: (engine: GameEnginePresetId) => void;
  onAutoRig: () => void;
  onUploadGlbClick: () => void;
  onResetModel: () => void;
  onExportSelected: () => void;
  onExportTextures: () => void;
  cloudUser: { uid: string; displayName: string | null; email: string | null } | null;
  cloudAuthReady: boolean;
  cloudPresets: CloudStudioPreset[];
  cloudBusy: boolean;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onSaveCloudPreset: (name: string) => void;
  onLoadCloudPreset: (preset: CloudStudioPreset) => void;
  onDeleteCloudPreset: (presetId: string) => void;
  onRefreshCloudPresets: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

const EXPORT_FORMATS: Array<{ id: ExportFormatId; label: string; buttonLabel: string }> = [
  { id: 'fbx', label: 'FBX', buttonLabel: 'Download FBX 7.4 (.fbx)' },
  { id: 'glb', label: 'GLB', buttonLabel: 'Download GLB (.glb)' },
  { id: 'obj', label: 'OBJ', buttonLabel: 'Download OBJ + MTL' },
];

const TABS: Array<{ id: DockTabId; label: string; icon: typeof Camera }> = [
  { id: 'camera', label: 'Camera', icon: Camera },
  { id: 'pose', label: 'Pose', icon: PersonStanding },
  { id: 'addons', label: 'Add-ons', icon: PackagePlus },
  { id: 'display', label: 'Light', icon: Sun },
  { id: 'export', label: 'Export', icon: Download },
  { id: 'cloud', label: 'Cloud', icon: Cloud },
];

const POSES: Array<{ id: PoseId; label: string }> = [
  { id: 'tpose', label: 'T-Pose' },
  { id: 'apose', label: 'A-Pose' },
  { id: 'idle', label: 'Relaxed' },
  { id: 'aimRifle', label: 'Aim Rifle' },
  { id: 'driveCar', label: 'Drive Car' },
];

const SOCKET_OPTIONS: Array<{ id: SocketName; label: string }> = [
  { id: 'RightHand_Weapon', label: 'Right Hand' },
  { id: 'LeftHand_Weapon', label: 'Left Hand' },
  { id: 'Spine_BackSocket', label: 'Back Holster' },
  { id: 'Hips_SeatSocket', label: 'Car Seat' },
];

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

export function ControlDock(props: ControlDockProps) {
  const {
    collapsed,
    onToggleCollapse,
    activeTab,
    onTabChange,
    activeCamera,
    onSelectCamera,
    pose,
    onPoseChange,
    animClip,
    onAnimClipChange,
    isPlaying,
    onTogglePlay,
    animSpeed,
    onAnimSpeedChange,
    selectedBone,
    onSelectBone,
    gizmoMode,
    onGizmoModeChange,
    boneOverrides,
    bonePosOverrides,
    onBoneOverrideChange,
    onBonePosOverrideChange,
    onResetBone,
    onResetAllBones,
    weightPaintEnabled,
    onToggleWeightPaint,
    weightBrushMode,
    onWeightBrushModeChange,
    weightBrushRadius,
    onWeightBrushRadiusChange,
    weightBrushStrength,
    onWeightBrushStrengthChange,
    onSmoothWeights,
    activeAddons,
    onToggleAddon,
    addonSocket,
    onAddonSocketChange,
    customAddonCount,
    onUploadAddonClick,
    onClearCustomAddons,
    lighting,
    onLightingChange,
    keyLightAzimuth,
    onKeyLightAzimuthChange,
    keyLightElevation,
    onKeyLightElevationChange,
    keyLightIntensity,
    onKeyLightIntensityChange,
    onResetKeyLight,
    wireframe,
    onToggleWireframe,
    showSkeleton,
    onToggleSkeleton,
    showFloor,
    onToggleFloor,
    showReference,
    onToggleReference,
    stats,
    fbxUnitScale,
    onFbxUnitScaleChange,
    fbxUpAxis,
    onFbxUpAxisChange,
    includeSkeleton,
    onToggleIncludeSkeleton,
    includeSkinning,
    onToggleIncludeSkinning,
    exportCurrentPose,
    onToggleExportCurrentPose,
    isExportingGlb,
    uploadedModelName,
    uploadedHasSkeleton,
    uploadedIsAutoRigged,
    isLoadingModel,
    exportFormat,
    onExportFormatChange,
    gameEngine,
    onGameEngineChange,
    onAutoRig,
    onUploadGlbClick,
    onResetModel,
    onExportSelected,
    onExportTextures,
    cloudUser,
    cloudAuthReady,
    cloudPresets,
    cloudBusy,
    onSignInGoogle,
    onSignOut,
    onSaveCloudPreset,
    onLoadCloudPreset,
    onDeleteCloudPreset,
    onRefreshCloudPresets,
    canInstallPwa,
    onInstallPwa,
  } = props;

  const [showBoneTuner, setShowBoneTuner] = useState(false);
  const [presetNameDraft, setPresetNameDraft] = useState('Combat Aim Setup');

  const isCustomModel = uploadedModelName !== null;
  const posesUnlocked = !isCustomModel || uploadedIsAutoRigged;
  const rigExportUnlocked = !isCustomModel || uploadedIsAutoRigged;
  const activeEngine = GAME_ENGINE_PRESETS.find((g) => g.id === gameEngine) ?? GAME_ENGINE_PRESETS[0];
  const activeFormat = EXPORT_FORMATS.find((f) => f.id === exportFormat) ?? EXPORT_FORMATS[0];
  const curBoneRot = boneOverrides[selectedBone] ?? [0, 0, 0];
  const curBonePos = bonePosOverrides[selectedBone] ?? [0, 0, 0];
  const hasAnyOverride =
    Object.keys(boneOverrides).length > 0 || Object.keys(bonePosOverrides).length > 0;

  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none"
      style={{ width: 'min(920px, calc(100vw - 24px))' }}
    >
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show controls dock' : 'Hide controls dock'}
        className="pointer-events-auto mb-1.5 flex items-center gap-1.5 px-3 py-1.5 rounded-t-md bg-[#161920] border border-[#2a303c] text-xs font-medium text-[#d4dae4] hover:text-white hover:bg-[#1e222c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>{collapsed ? 'Show Controls' : 'Hide Controls'}</span>
      </button>

      {!collapsed && (
        <div
          className="pointer-events-auto w-full rounded-lg bg-[#14171d] border border-[#282e3a] shadow-[0_14px_40px_rgba(0,0,0,0.55)] overflow-hidden"
          role="region"
          aria-label="3D Studio Controls"
        >
          {/* Tab Strip */}
          <div className="flex items-center justify-between gap-2 px-2 sm:px-3 py-2 border-b border-[#232833] overflow-x-auto">
            <div className="flex items-center gap-0.5 sm:gap-1" role="tablist" aria-label="Control sections">
              {TABS.map(({ id, label, icon: Icon }) => {
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onTabChange(id)}
                    className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#e11d48] text-white'
                        : 'text-[#a3adbd] hover:text-white hover:bg-[#202530]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="hidden sm:flex items-center gap-2 text-[11px] font-mono text-[#8e98aa] tabular-nums whitespace-nowrap shrink-0">
              {uploadedModelName && (
                <>
                  <span className="text-[#e5e9f0] max-w-[140px] truncate" title={uploadedModelName}>
                    {uploadedModelName}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{stats.triangles.toLocaleString()} tris</span>
              <span aria-hidden="true">/</span>
              <span>{stats.bones} bones</span>
              <span aria-hidden="true">/</span>
              <span>{stats.materials} mats</span>
            </div>
          </div>

          {/* Panel Body */}
          <div className="px-4 py-3">
            {activeTab === 'camera' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CAMERA_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectCamera(preset.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeCamera === preset.id
                          ? 'bg-[#2a3140] text-white border border-[#4b5568]'
                          : 'bg-[#1b1f27] text-[#b4bcc9] border border-[#262c37] hover:text-white hover:bg-[#232833]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-[#7c8698] whitespace-nowrap">
                  Drag to orbit · Scroll to zoom
                </span>
              </div>
            )}

            {activeTab === 'pose' && (
              <div className="flex flex-col gap-2.5 max-h-[38vh] overflow-y-auto">
                {/* Static Pose Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-md bg-[#0f1116] border border-[#252a35]">
                      {POSES.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          disabled={!posesUnlocked}
                          onClick={() => onPoseChange(p.id)}
                          className={`px-2 py-1 rounded text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            !posesUnlocked
                              ? 'text-[#5b6474] cursor-not-allowed'
                              : pose === p.id && animClip === 'none'
                                ? 'bg-[#2a3140] text-white cursor-pointer'
                                : 'text-[#9aa4b5] hover:text-white cursor-pointer'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    {isCustomModel && (
                      <button
                        type="button"
                        onClick={onAutoRig}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[#102622] border border-[#34d399]/50 text-[#6ee7b7] hover:bg-[#14332d] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Bone className="w-3.5 h-3.5" />
                        <span>{uploadedIsAutoRigged ? 'Re-Rig' : 'Auto-Rig'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isCustomModel && !uploadedHasSkeleton}
                      onClick={onToggleSkeleton}
                      aria-pressed={showSkeleton}
                      className={`px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        isCustomModel && !uploadedHasSkeleton
                          ? 'bg-[#171a21] text-[#5b6474] border-[#222732] cursor-not-allowed'
                          : showSkeleton
                            ? 'bg-[#202d3b] text-[#7dd3fc] border-[#38bdf8] cursor-pointer'
                            : 'bg-[#1b1f27] text-[#b4bcc9] border-[#262c37] hover:text-white cursor-pointer'
                      }`}
                    >
                      {showSkeleton ? 'Hide Rig' : 'Show Rig'}
                    </button>
                    <button
                      type="button"
                      onClick={onToggleWireframe}
                      aria-pressed={wireframe}
                      className={`px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        wireframe
                          ? 'bg-[#2c1d24] text-[#fda4af] border-[#e11d48]'
                          : 'bg-[#1b1f27] text-[#b4bcc9] border-[#262c37] hover:text-white'
                      }`}
                    >
                      Wire
                    </button>
                    <button
                      type="button"
                      disabled={!posesUnlocked}
                      onClick={() => setShowBoneTuner((prev) => !prev)}
                      aria-expanded={showBoneTuner}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        !posesUnlocked
                          ? 'bg-[#171a21] text-[#5b6474] border-[#222732] cursor-not-allowed'
                          : showBoneTuner || hasAnyOverride || gizmoMode !== 'none'
                            ? 'bg-[#272036] text-[#d8b4fe] border-[#a855f7] cursor-pointer'
                            : 'bg-[#1b1f27] text-[#b4bcc9] border-[#262c37] hover:text-white cursor-pointer'
                      }`}
                    >
                      <Sliders className="w-3 h-3" />
                      <span>Fix Bone</span>
                    </button>
                    <button
                      type="button"
                      disabled={!posesUnlocked}
                      onClick={onToggleWeightPaint}
                      aria-pressed={weightPaintEnabled}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        !posesUnlocked
                          ? 'bg-[#171a21] text-[#5b6474] border-[#222732] cursor-not-allowed'
                          : weightPaintEnabled
                            ? 'bg-[#1f2c1b] text-[#bef264] border-[#84cc16] cursor-pointer'
                            : 'bg-[#1b1f27] text-[#b4bcc9] border-[#262c37] hover:text-white cursor-pointer'
                      }`}
                    >
                      <Paintbrush className="w-3 h-3" />
                      <span>Weight Paint</span>
                    </button>
                  </div>
                </div>

                {/* Live Procedural Animation Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#222732]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!posesUnlocked || animClip === 'none'}
                      onClick={onTogglePlay}
                      aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        !posesUnlocked || animClip === 'none'
                          ? 'bg-[#171a21] text-[#5b6474] border-[#222732] cursor-not-allowed'
                          : 'bg-[#102622] text-[#6ee7b7] border-[#34d399]/50 hover:bg-[#14332d] cursor-pointer'
                      }`}
                    >
                      {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-md bg-[#0f1116] border border-[#252a35]">
                      {ANIMATION_CLIPS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          disabled={!posesUnlocked}
                          onClick={() => onAnimClipChange(c.id)}
                          className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                            !posesUnlocked
                              ? 'text-[#5b6474] cursor-not-allowed'
                              : animClip === c.id
                                ? 'bg-[#e11d48] text-white cursor-pointer'
                                : 'text-[#9aa4b5] hover:text-white cursor-pointer'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-[#9aa4b5] whitespace-nowrap">
                    <span>Speed</span>
                    <input
                      type="range"
                      min={0.25}
                      max={2.5}
                      step={0.05}
                      value={animSpeed}
                      disabled={!posesUnlocked || animClip === 'none'}
                      onChange={(e) => onAnimSpeedChange(Number(e.target.value))}
                      aria-label="Animation speed"
                      className="studio-range w-20 cursor-pointer disabled:opacity-40"
                    />
                    <span className="font-mono text-[#e5e9f0] tabular-nums w-8">{animSpeed.toFixed(1)}x</span>
                  </label>
                </div>

                {/* Blender-Style Weight Paint Editor & Rig Heatmap */}
                {weightPaintEnabled && posesUnlocked && (
                  <div className="pt-2 border-t border-[#222732] flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="flex items-center gap-1.5 text-xs text-[#b4bcc9]">
                          <span>Bone</span>
                          <select
                            value={selectedBone}
                            onChange={(e) => onSelectBone(e.target.value)}
                            aria-label="Weight paint target bone"
                            className="bg-[#0f1116] border border-[#2a303c] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#84cc16]"
                          >
                            {EDITABLE_BONES.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        {uploadedIsAutoRigged && (
                          <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#0f1116] border border-[#252a35]">
                            {(
                              [
                                { id: 'add', label: 'Add +' },
                                { id: 'subtract', label: 'Sub -' },
                                { id: 'smooth', label: 'Smooth' },
                              ] as const
                            ).map((bm) => (
                              <button
                                key={bm.id}
                                type="button"
                                onClick={() => onWeightBrushModeChange(bm.id)}
                                className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                                  weightBrushMode === bm.id
                                    ? 'bg-[#84cc16] text-[#0d0f13]'
                                    : 'text-[#9aa4b5] hover:text-white'
                                }`}
                              >
                                {bm.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {uploadedIsAutoRigged ? (
                        <button
                          type="button"
                          onClick={onSmoothWeights}
                          className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-[#1a291a] border border-[#84cc16]/50 text-[#d9f99d] hover:text-white cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Auto-Smooth Rig</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#9aa4b5]">
                          Heatmap preview · Upload & Auto-Rig GLB/FBX for live brush
                        </span>
                      )}
                    </div>

                    {uploadedIsAutoRigged && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                        <label className="flex flex-col gap-1 text-[11px] text-[#b4bcc9]">
                          <span className="flex items-center justify-between">
                            <span>Brush Size</span>
                            <span className="font-mono text-[#e5e9f0] tabular-nums">{weightBrushRadius.toFixed(2)}m</span>
                          </span>
                          <input
                            type="range"
                            min={0.04}
                            max={0.35}
                            step={0.01}
                            value={weightBrushRadius}
                            onChange={(e) => onWeightBrushRadiusChange(Number(e.target.value))}
                            aria-label="Weight brush radius"
                            className="studio-range w-full cursor-pointer"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[11px] text-[#b4bcc9]">
                          <span className="flex items-center justify-between">
                            <span>Strength</span>
                            <span className="font-mono text-[#e5e9f0] tabular-nums">{Math.round(weightBrushStrength * 100)}%</span>
                          </span>
                          <input
                            type="range"
                            min={0.1}
                            max={1.0}
                            step={0.05}
                            value={weightBrushStrength}
                            onChange={(e) => onWeightBrushStrengthChange(Number(e.target.value))}
                            aria-label="Weight brush strength"
                            className="studio-range w-full cursor-pointer"
                          />
                        </label>
                        <div className="flex items-center gap-2 text-[10px] font-mono text-[#9aa4b5]">
                          <span>0.0</span>
                          <div
                            className="flex-1 h-2 rounded-sm"
                            style={{
                              background:
                                'linear-gradient(90deg, #051feb 0%, #05e0ff 25%, #1fd652 50%, #fceb0a 75%, #fa2414 100%)',
                            }}
                          />
                          <span>1.0</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Collapsible Blender-Style Bone Gizmo (Rotate / Geser) & Manual Sliders */}
                {showBoneTuner && posesUnlocked && (
                  <div className="pt-2 border-t border-[#222732] flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5 text-xs text-[#b4bcc9]">
                          <span>Bone</span>
                          <select
                            value={selectedBone}
                            onChange={(e) => onSelectBone(e.target.value)}
                            aria-label="Select bone to adjust"
                            className="bg-[#0f1116] border border-[#2a303c] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#a855f7]"
                          >
                            {EDITABLE_BONES.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#0f1116] border border-[#252a35]">
                          <button
                            type="button"
                            onClick={() => onGizmoModeChange('none')}
                            className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                              gizmoMode === 'none' ? 'bg-[#2a3140] text-white' : 'text-[#9aa4b5] hover:text-white'
                            }`}
                          >
                            Off
                          </button>
                          <button
                            type="button"
                            onClick={() => onGizmoModeChange('rotate')}
                            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                              gizmoMode === 'rotate' ? 'bg-[#a855f7] text-white' : 'text-[#9aa4b5] hover:text-white'
                            }`}
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>Rotet</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onGizmoModeChange('translate')}
                            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                              gizmoMode === 'translate' ? 'bg-[#38bdf8] text-[#0d0f13]' : 'text-[#9aa4b5] hover:text-white'
                            }`}
                          >
                            <Move className="w-3 h-3" />
                            <span>Geser</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onResetBone(selectedBone)}
                          className="px-2 py-1 rounded text-[11px] bg-[#1b1f27] border border-[#2a303c] text-[#cbd2de] hover:text-white cursor-pointer"
                        >
                          Reset Bone
                        </button>
                        <button
                          type="button"
                          onClick={onResetAllBones}
                          className="px-2 py-1 rounded text-[11px] bg-[#1b1f27] border border-[#2a303c] text-[#cbd2de] hover:text-white cursor-pointer"
                        >
                          Reset All
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
                        const deg = Math.round(curBoneRot[idx] * RAD_TO_DEG);
                        return (
                          <label key={`rot_${axis}`} className="flex flex-col gap-1 text-[11px] text-[#b4bcc9]">
                            <span className="flex items-center justify-between">
                              <span>Rot {axis}</span>
                              <span className="font-mono text-[#e5e9f0] tabular-nums">{deg}°</span>
                            </span>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={1}
                              value={deg}
                              onChange={(e) => {
                                const next: [number, number, number] = [
                                  curBoneRot[0],
                                  curBoneRot[1],
                                  curBoneRot[2],
                                ];
                                next[idx] = Number(e.target.value) * DEG_TO_RAD;
                                onBoneOverrideChange(selectedBone, next);
                              }}
                              aria-label={`${selectedBone} rotation ${axis}`}
                              className="studio-range w-full cursor-pointer"
                            />
                          </label>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
                        const val = Number(curBonePos[idx].toFixed(2));
                        return (
                          <label key={`pos_${axis}`} className="flex flex-col gap-1 text-[11px] text-[#b4bcc9]">
                            <span className="flex items-center justify-between">
                              <span>Pos {axis}</span>
                              <span className="font-mono text-[#7dd3fc] tabular-nums">{val.toFixed(2)}m</span>
                            </span>
                            <input
                              type="range"
                              min={-0.35}
                              max={0.35}
                              step={0.01}
                              value={val}
                              onChange={(e) => {
                                const next: [number, number, number] = [
                                  curBonePos[0],
                                  curBonePos[1],
                                  curBonePos[2],
                                ];
                                next[idx] = Number(e.target.value);
                                onBonePosOverrideChange(selectedBone, next);
                              }}
                              aria-label={`${selectedBone} position ${axis}`}
                              className="studio-range w-full cursor-pointer"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'addons' && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {BUILTIN_ADDONS.map((addon) => {
                    const active = activeAddons.includes(addon.id);
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        disabled={!posesUnlocked}
                        aria-pressed={active}
                        onClick={() => onToggleAddon(addon.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                          !posesUnlocked
                            ? 'bg-[#171a21] text-[#5b6474] border-[#222732] cursor-not-allowed'
                            : active
                              ? 'bg-[#e11d48] text-white border-[#fb7185] cursor-pointer'
                              : 'bg-[#1b1f27] text-[#b4bcc9] border-[#262c37] hover:text-white hover:bg-[#232833] cursor-pointer'
                        }`}
                      >
                        {addon.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#222732]">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-[#9aa4b5]">
                      <span>Socket</span>
                      <select
                        value={addonSocket}
                        onChange={(e) => onAddonSocketChange(e.target.value as SocketName)}
                        aria-label="Choose attachment socket for custom add-on"
                        className="bg-[#0f1116] border border-[#2a303c] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#38bdf8]"
                      >
                        {SOCKET_OPTIONS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={!posesUnlocked}
                      onClick={onUploadAddonClick}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1f242f] hover:bg-[#2a3140] border border-[#38bdf8]/40 text-[#bae6fd] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Add-on</span>
                    </button>
                  </div>

                  {customAddonCount > 0 && (
                    <button
                      type="button"
                      onClick={onClearCustomAddons}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#2a1d22] border border-[#e11d48]/50 text-[#fda4af] text-xs font-medium hover:text-white cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear Custom ({customAddonCount})</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'display' && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Sun className="w-3.5 h-3.5 text-[#8e98aa]" />
                    <span className="text-xs text-[#8e98aa]">Preset</span>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0f1116] border border-[#252a35]">
                      {LIGHTING_PRESETS.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => onLightingChange(l.id)}
                          className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            lighting === l.id
                              ? 'bg-[#2a3140] text-white'
                              : 'text-[#9aa4b5] hover:text-white'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onResetKeyLight}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#1b1f27] text-[#b4bcc9] border border-[#262c37] hover:text-white hover:bg-[#232833] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Light</span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleFloor}
                      aria-pressed={showFloor}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showFloor
                          ? 'bg-[#2a3140] text-white border-[#4b5568]'
                          : 'bg-[#1b1f27] text-[#9aa4b5] border-[#262c37] hover:text-white'
                      }`}
                    >
                      Turntable Floor
                    </button>
                    <button
                      type="button"
                      onClick={onToggleReference}
                      aria-pressed={showReference}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showReference
                          ? 'bg-[#2c1d24] text-[#fda4af] border-[#e11d48]'
                          : 'bg-[#1b1f27] text-[#b4bcc9] border-[#262c37] hover:text-white'
                      }`}
                    >
                      Reference Image
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2.5 border-t border-[#222732]">
                  <label className="flex flex-col gap-1.5 text-xs text-[#b4bcc9]">
                    <span className="flex items-center justify-between">
                      <span>Light Rotation</span>
                      <span className="font-mono text-[#e5e9f0] tabular-nums">{keyLightAzimuth}°</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      value={keyLightAzimuth}
                      onChange={(e) => onKeyLightAzimuthChange(Number(e.target.value))}
                      aria-label="Directional light rotation"
                      className="studio-range w-full cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs text-[#b4bcc9]">
                    <span className="flex items-center justify-between">
                      <span>Light Elevation</span>
                      <span className="font-mono text-[#e5e9f0] tabular-nums">{keyLightElevation}°</span>
                    </span>
                    <input
                      type="range"
                      min={10}
                      max={85}
                      step={1}
                      value={keyLightElevation}
                      onChange={(e) => onKeyLightElevationChange(Number(e.target.value))}
                      aria-label="Directional light elevation"
                      className="studio-range w-full cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs text-[#b4bcc9]">
                    <span className="flex items-center justify-between">
                      <span>Light Intensity</span>
                      <span className="font-mono text-[#e5e9f0] tabular-nums">{keyLightIntensity.toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={0.05}
                      value={keyLightIntensity}
                      onChange={(e) => onKeyLightIntensityChange(Number(e.target.value))}
                      aria-label="Directional light intensity"
                      className="studio-range w-full cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}

            {activeTab === 'export' && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-[#8e98aa]">Format</span>
                    <div
                      className="flex items-center gap-1 p-0.5 rounded-md bg-[#0f1116] border border-[#252a35]"
                      role="group"
                      aria-label="Export file format"
                    >
                      {EXPORT_FORMATS.map((fmt) => (
                        <button
                          key={fmt.id}
                          type="button"
                          aria-pressed={exportFormat === fmt.id}
                          onClick={() => onExportFormatChange(fmt.id)}
                          className={`px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            exportFormat === fmt.id
                              ? 'bg-[#e11d48] text-white'
                              : 'text-[#9aa4b5] hover:text-white'
                          }`}
                        >
                          {fmt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[#8e98aa]">Game Engine</span>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0f1116] border border-[#252a35]">
                      {GAME_ENGINE_PRESETS.map((eng) => (
                        <button
                          key={eng.id}
                          type="button"
                          onClick={() => onGameEngineChange(eng.id)}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            gameEngine === eng.id
                              ? 'bg-[#2a3140] text-white'
                              : 'text-[#9aa4b5] hover:text-white'
                          }`}
                        >
                          {eng.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {exportFormat === 'fbx' && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                    <label className="flex items-center gap-2 text-[#b4bcc9]">
                      <span>Scale</span>
                      <select
                        value={fbxUnitScale}
                        onChange={(e) => onFbxUnitScaleChange(e.target.value as FbxUnitScale)}
                        className="bg-[#0f1116] border border-[#2a303c] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#e11d48]"
                      >
                        <option value="cm">Centimeters (Unity / Unreal)</option>
                        <option value="m">Meters (Godot / Blender)</option>
                      </select>
                    </label>

                    <label className="flex items-center gap-2 text-[#b4bcc9]">
                      <span>Axis</span>
                      <select
                        value={fbxUpAxis}
                        onChange={(e) => onFbxUpAxisChange(e.target.value as FbxUpAxis)}
                        className="bg-[#0f1116] border border-[#2a303c] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#e11d48]"
                      >
                        <option value="Y">Y-Up (Unity / Godot)</option>
                        <option value="Z">Z-Up (Unreal / Blender)</option>
                      </select>
                    </label>

                    <label className="flex items-center gap-1.5 text-[#c5ccd8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rigExportUnlocked && includeSkeleton}
                        disabled={!rigExportUnlocked}
                        onChange={onToggleIncludeSkeleton}
                        className="accent-[#e11d48] disabled:opacity-40"
                      />
                      <span className={!rigExportUnlocked ? 'opacity-50' : ''}>
                        {isCustomModel && uploadedIsAutoRigged ? 'Rig + Sockets (31)' : 'Rig (27 Bones)'}
                      </span>
                    </label>

                    <label className="flex items-center gap-1.5 text-[#c5ccd8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rigExportUnlocked && includeSkinning}
                        disabled={!rigExportUnlocked || !includeSkeleton}
                        onChange={onToggleIncludeSkinning}
                        className="accent-[#e11d48] disabled:opacity-40"
                      />
                      <span className={!rigExportUnlocked ? 'opacity-50' : ''}>Skin Weights</span>
                    </label>

                    <label className="flex items-center gap-1.5 text-[#c5ccd8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rigExportUnlocked && exportCurrentPose}
                        disabled={!rigExportUnlocked}
                        onChange={onToggleExportCurrentPose}
                        className="accent-[#e11d48] disabled:opacity-40"
                      />
                      <span className={!rigExportUnlocked ? 'opacity-50' : ''}>Use Active Pose</span>
                    </label>
                  </div>
                )}

                {exportFormat === 'glb' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#9aa4b5]">
                    <span>
                      Binary GLB 2.0 with embedded PBR materials, textures, and skeleton rig ({activeEngine.label}: {activeEngine.hint}).
                    </span>
                  </div>
                )}

                {exportFormat === 'obj' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="text-[#9aa4b5]">
                      Downloads Wavefront .obj geometry and .mtl material library (static mesh).
                    </span>
                    <label className="flex items-center gap-1.5 text-[#c5ccd8] cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={rigExportUnlocked && exportCurrentPose}
                        disabled={!rigExportUnlocked}
                        onChange={onToggleExportCurrentPose}
                        className="accent-[#e11d48] disabled:opacity-40"
                      />
                      <span className={!rigExportUnlocked ? 'opacity-50' : ''}>Use Active Pose</span>
                    </label>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#222732]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onExportSelected}
                      disabled={exportFormat === 'glb' && isExportingGlb}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#e11d48] hover:bg-[#f43f5e] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {exportFormat === 'glb' && isExportingGlb ? 'Exporting GLB...' : activeFormat.buttonLabel}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onUploadGlbClick}
                      disabled={isLoadingModel}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#1f242f] hover:bg-[#2a3140] border border-[#38bdf8]/40 text-[#bae6fd] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isLoadingModel ? 'Loading...' : 'Upload GLB / FBX'}</span>
                    </button>

                    {isCustomModel ? (
                      <button
                        type="button"
                        onClick={onResetModel}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#1b1f27] hover:bg-[#262c37] border border-[#2a303c] text-[#cbd2de] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset to FICTOR</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onExportTextures}
                        className="px-3.5 py-2 rounded-md bg-[#1b1f27] hover:bg-[#262c37] border border-[#2a303c] text-[#b8c1d1] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Save Texture Maps (PNG)
                      </button>
                    )}
                  </div>

                  <span className="hidden md:inline text-[11px] font-mono text-[#7c8698] whitespace-nowrap">
                    {activeEngine.hint}
                  </span>
                </div>
              </div>
            )}

            {activeTab === 'cloud' && (
              <div className="flex flex-col gap-2.5 max-h-[34vh] overflow-y-auto">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Cloud className="w-4 h-4 text-[#38bdf8] shrink-0" />
                    {!cloudAuthReady ? (
                      <span className="text-xs text-[#9aa4b5]">Connecting to Firebase...</span>
                    ) : cloudUser ? (
                      <span className="text-xs text-[#e5e9f0] truncate">
                        Signed in as <strong>{cloudUser.displayName || cloudUser.email || 'Creator'}</strong>
                      </span>
                    ) : (
                      <span className="text-xs text-[#9aa4b5]">
                        Sign in to sync poses, bone edits, add-ons, and lighting across devices.
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canInstallPwa && (
                      <button
                        type="button"
                        onClick={onInstallPwa}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1f242f] border border-[#38bdf8]/40 text-[#bae6fd] text-xs font-medium hover:text-white cursor-pointer"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Install App</span>
                      </button>
                    )}

                    {cloudUser ? (
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1b1f27] border border-[#2a303c] text-xs font-medium text-[#cbd2de] hover:text-white cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onSignInGoogle}
                        disabled={!cloudAuthReady || cloudBusy}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#e11d48] hover:bg-[#f43f5e] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Sign in with Google</span>
                      </button>
                    )}
                  </div>
                </div>

                {cloudUser && (
                  <>
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#222732]">
                      <input
                        type="text"
                        maxLength={64}
                        value={presetNameDraft}
                        onChange={(e) => setPresetNameDraft(e.target.value)}
                        placeholder="Preset name (e.g. Rifle Combat)"
                        aria-label="Cloud preset name"
                        className="flex-1 min-w-[160px] bg-[#0f1116] border border-[#2a303c] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38bdf8]"
                      />
                      <button
                        type="button"
                        disabled={cloudBusy || !presetNameDraft.trim()}
                        onClick={() => onSaveCloudPreset(presetNameDraft)}
                        className="px-3 py-1.5 rounded-md bg-[#102622] border border-[#34d399]/50 text-[#6ee7b7] hover:text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {cloudBusy ? 'Saving...' : 'Save Preset'}
                      </button>
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={onRefreshCloudPresets}
                        aria-label="Refresh saved presets"
                        className="p-1.5 rounded-md bg-[#1b1f27] border border-[#2a303c] text-[#cbd2de] hover:text-white cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {cloudPresets.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {cloudPresets.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#0f1116] border border-[#232833] text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-white truncate">{p.name}</div>
                              <div className="text-[10px] text-[#7c8698] truncate">
                                {p.modelName} · {p.pose} · {p.updatedAtLabel}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onLoadCloudPreset(p)}
                                className="px-2 py-1 rounded bg-[#2a3140] text-white text-[11px] font-medium hover:bg-[#374151] cursor-pointer"
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCloudPreset(p.id)}
                                aria-label={`Delete ${p.name}`}
                                className="p-1 rounded text-[#9aa4b5] hover:text-[#fda4af] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#7c8698]">
                        No saved cloud presets yet. Pose your character and click Save Preset.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
