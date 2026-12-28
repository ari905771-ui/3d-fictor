import { useCallback, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { Bone, Camera, Download, Image as ImageIcon, RotateCcw, Upload } from 'lucide-react';
import {
  CameraMode,
  CharacterStats,
  CharacterViewport,
  CharacterViewportHandle,
  GizmoMode,
} from './components/CharacterViewport';
import { ControlDock, DockTabId, ExportFormatId } from './components/ControlDock';
import { ReferenceOverlay } from './components/ReferenceOverlay';
import { VirtualMouse } from './components/VirtualMouse';
import {
  CameraPresetId,
  FbxUnitScale,
  FbxUpAxis,
  GAME_ENGINE_PRESETS,
  GameEnginePresetId,
  LIGHTING_PRESETS,
  LightingPresetId,
  PoseId,
  cartesianToSphericalLight,
} from './three/characterSpec';
import { AnimationClipId } from './three/animations';
import { AddonId, SocketName } from './three/addons';
import { WeightBrushMode } from './three/weightPaint';
import { auth, googleProvider, syncUserProfile } from './firebase';
import {
  CloudStudioPreset,
  deleteUserPreset,
  listUserPresets,
  saveUserPreset,
} from './services/presetCloudService';
import { usePWAInstall } from './hooks/usePWAInstall';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function App() {
  const viewportRef = useRef<CharacterViewportHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addonInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const defaultLightPreset = LIGHTING_PRESETS[0];
  const defaultLightAngles = cartesianToSphericalLight(defaultLightPreset.keyPos);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTabId>('camera');
  const [activeCamera, setActiveCamera] = useState<CameraPresetId>('front');
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [pose, setPose] = useState<PoseId>('tpose');
  const [animClip, setAnimClip] = useState<AnimationClipId>('none');
  const [isPlaying, setIsPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);

  const [selectedBone, setSelectedBone] = useState<string>('RightArm');
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('none');
  const [boneOverrides, setBoneOverrides] = useState<Record<string, [number, number, number]>>({});
  const [bonePosOverrides, setBonePosOverrides] = useState<Record<string, [number, number, number]>>({});

  const [weightPaintEnabled, setWeightPaintEnabled] = useState(false);
  const [weightBrushMode, setWeightBrushMode] = useState<WeightBrushMode>('add');
  const [weightBrushRadius, setWeightBrushRadius] = useState(0.14);
  const [weightBrushStrength, setWeightBrushStrength] = useState(0.45);

  const [activeAddons, setActiveAddons] = useState<AddonId[]>([]);
  const [addonSocket, setAddonSocket] = useState<SocketName>('RightHand_Weapon');
  const [customAddonCount, setCustomAddonCount] = useState(0);
  const [lighting, setLighting] = useState<LightingPresetId>('studio');
  const [keyLightAzimuth, setKeyLightAzimuth] = useState<number>(defaultLightAngles.azimuthDeg);
  const [keyLightElevation, setKeyLightElevation] = useState<number>(defaultLightAngles.elevationDeg);
  const [keyLightIntensity, setKeyLightIntensity] = useState<number>(defaultLightPreset.keyIntensity);
  const [wireframe, setWireframe] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showFloor, setShowFloor] = useState(true);
  const [showReference, setShowReference] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const [exportFormat, setExportFormat] = useState<ExportFormatId>('fbx');
  const [gameEngine, setGameEngine] = useState<GameEnginePresetId>('unity');
  const [fbxUnitScale, setFbxUnitScale] = useState<FbxUnitScale>('cm');
  const [fbxUpAxis, setFbxUpAxis] = useState<FbxUpAxis>('Y');
  const [includeSkeleton, setIncludeSkeleton] = useState(true);
  const [includeSkinning, setIncludeSkinning] = useState(true);
  const [exportCurrentPose, setExportCurrentPose] = useState(false);
  const [isExportingGlb, setIsExportingGlb] = useState(false);
  const [uploadedModelName, setUploadedModelName] = useState<string | null>(null);
  const [uploadedHasSkeleton, setUploadedHasSkeleton] = useState(false);
  const [uploadedIsAutoRigged, setUploadedIsAutoRigged] = useState(false);
  const [isLoadingModel, setIsLoadingModel] = useState(false);

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudAuthReady, setCloudAuthReady] = useState(false);
  const [cloudPresets, setCloudPresets] = useState<CloudStudioPreset[]>([]);
  const [cloudBusy, setCloudBusy] = useState(false);

  const { isInstallable, isInstalled, installApp } = usePWAInstall();

  const [stats, setStats] = useState<CharacterStats>({
    vertices: 0,
    triangles: 0,
    meshes: 0,
    bones: 27,
    materials: 18,
  });
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      toastTimerRef.current = null;
    }, 3600);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Firebase Auth listener & automatic profile/presets sync
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setCloudUser(user);
      setCloudAuthReady(true);
      if (user) {
        try {
          await syncUserProfile(user);
          const list = await listUserPresets();
          if (active) setCloudPresets(list);
        } catch {
          if (active) setCloudPresets([]);
        }
      } else {
        setCloudPresets([]);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleSelectCamera = useCallback((id: CameraPresetId) => {
    setActiveCamera(id);
    viewportRef.current?.setCameraPreset(id);
  }, []);

  const applyPresetLightValues = useCallback((id: LightingPresetId) => {
    const preset = LIGHTING_PRESETS.find((p) => p.id === id) ?? LIGHTING_PRESETS[0];
    const angles = cartesianToSphericalLight(preset.keyPos);
    setKeyLightAzimuth(angles.azimuthDeg);
    setKeyLightElevation(angles.elevationDeg);
    setKeyLightIntensity(preset.keyIntensity);
  }, []);

  const handleLightingChange = useCallback(
    (id: LightingPresetId) => {
      setLighting(id);
      applyPresetLightValues(id);
    },
    [applyPresetLightValues],
  );

  const handleResetKeyLight = useCallback(() => {
    applyPresetLightValues(lighting);
  }, [applyPresetLightValues, lighting]);

  const handleGameEngineChange = useCallback(
    (engine: GameEnginePresetId) => {
      setGameEngine(engine);
      const preset = GAME_ENGINE_PRESETS.find((p) => p.id === engine);
      if (preset) {
        setFbxUnitScale(preset.unitScale);
        setFbxUpAxis(preset.upAxis);
        setExportFormat(preset.recommendedFormat === 'GLB' ? 'glb' : 'fbx');
        showNotice(`Export preset: ${preset.label} (${preset.hint})`);
      }
    },
    [showNotice],
  );

  const handleExportFbx = useCallback(() => {
    const handle = viewportRef.current;
    if (!handle) return;
    const result = handle.downloadFbx(
      {
        modelName: 'FICTOR_Character',
        unitScale: fbxUnitScale,
        upAxis: fbxUpAxis,
        includeSkeleton,
        includeSkinning: includeSkeleton && includeSkinning,
        includeMaterials: true,
        gameEngine,
      },
      exportCurrentPose,
    );
    if (result.bytes > 0) {
      showNotice(`Downloaded ${result.filename} (${formatBytes(result.bytes)})`);
    }
  }, [exportCurrentPose, fbxUnitScale, fbxUpAxis, gameEngine, includeSkeleton, includeSkinning, showNotice]);

  const handleExportGlb = useCallback(async () => {
    const handle = viewportRef.current;
    if (!handle) return;
    setIsExportingGlb(true);
    try {
      const result = await handle.downloadGlb();
      if (result.bytes > 0) {
        showNotice(`Downloaded ${result.filename} (${formatBytes(result.bytes)})`);
      }
    } catch {
      showNotice('GLB export failed in this browser context.');
    } finally {
      setIsExportingGlb(false);
    }
  }, [showNotice]);

  const handleExportObj = useCallback(() => {
    const handle = viewportRef.current;
    if (!handle) return;
    const result = handle.downloadObj(exportCurrentPose);
    if (result.bytes > 0) {
      showNotice(`Downloaded ${result.filename} and MTL (${formatBytes(result.bytes)})`);
    }
  }, [exportCurrentPose, showNotice]);

  const handleExportSelected = useCallback(() => {
    if (exportFormat === 'glb') {
      void handleExportGlb();
    } else if (exportFormat === 'obj') {
      handleExportObj();
    } else {
      handleExportFbx();
    }
  }, [exportFormat, handleExportFbx, handleExportGlb, handleExportObj]);

  const handleExportTextures = useCallback(() => {
    viewportRef.current?.downloadTextures();
    showNotice('Saving 5 PNG texture maps (face, emblem, stripes, jeans)');
  }, [showNotice]);

  const handleScreenshot = useCallback(() => {
    viewportRef.current?.captureScreenshot();
    showNotice('Saved viewport snapshot');
  }, [showNotice]);

  const handlePoseChange = useCallback((nextPose: PoseId) => {
    setAnimClip('none');
    setPose(nextPose);
  }, []);

  const handleAnimClipChange = useCallback((clip: AnimationClipId) => {
    setAnimClip(clip);
    if (clip !== 'none') {
      setIsPlaying(true);
    }
  }, []);

  const handleSelectBone = useCallback(
    (boneName: string) => {
      setSelectedBone(boneName);
      if (gizmoMode === 'none' && !weightPaintEnabled) {
        setGizmoMode('rotate');
      }
    },
    [gizmoMode, weightPaintEnabled],
  );

  const handleBoneOverrideChange = useCallback((bone: string, rotRad: [number, number, number]) => {
    setBoneOverrides((prev) => ({ ...prev, [bone]: rotRad }));
  }, []);

  const handleBonePosOverrideChange = useCallback((bone: string, posOffset: [number, number, number]) => {
    setBonePosOverrides((prev) => ({ ...prev, [bone]: posOffset }));
  }, []);

  const handleBoneTransformChange = useCallback(
    (bone: string, rotOv: [number, number, number], posOv: [number, number, number]) => {
      setBoneOverrides((prev) => ({ ...prev, [bone]: rotOv }));
      setBonePosOverrides((prev) => ({ ...prev, [bone]: posOv }));
    },
    [],
  );

  const handleResetBone = useCallback((bone: string) => {
    setBoneOverrides((prev) => {
      const next = { ...prev };
      delete next[bone];
      return next;
    });
    setBonePosOverrides((prev) => {
      const next = { ...prev };
      delete next[bone];
      return next;
    });
  }, []);

  const handleResetAllBones = useCallback(() => {
    setBoneOverrides({});
    setBonePosOverrides({});
  }, []);

  const handleToggleWeightPaint = useCallback(() => {
    setWeightPaintEnabled((prev) => {
      const next = !prev;
      if (next) {
        setGizmoMode('none');
        setAnimClip('none');
      }
      return next;
    });
  }, []);

  const handleSmoothWeights = useCallback(() => {
    const ok = viewportRef.current?.smoothUploadedWeights();
    if (ok) {
      showNotice('Smoothed skin weights across mesh seams');
    } else {
      showNotice('Auto-Rig an uploaded character first to smooth weights.');
    }
  }, [showNotice]);

  const handleToggleAddon = useCallback((id: AddonId) => {
    setActiveAddons((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  const handleAddonFileSelected = useCallback(
    async (file: File) => {
      const handle = viewportRef.current;
      if (!handle) return;
      try {
        const res = await handle.attachCustomAddonFile(file, addonSocket);
        setCustomAddonCount((c) => c + 1);
        showNotice(`Attached ${res.name} to ${addonSocket}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to attach add-on file.';
        showNotice(msg);
      }
    },
    [addonSocket, showNotice],
  );

  const handleClearCustomAddons = useCallback(() => {
    viewportRef.current?.clearCustomAddons();
    setCustomAddonCount(0);
    showNotice('Cleared custom add-ons');
  }, [showNotice]);

  const handleGlbFileSelected = useCallback(
    async (file: File) => {
      const handle = viewportRef.current;
      if (!handle) return;
      setIsLoadingModel(true);
      try {
        const result = await handle.loadGlbFile(file);
        setUploadedModelName(result.fileName);
        setUploadedHasSkeleton(result.hasSkeleton);
        setUploadedIsAutoRigged(false);
        setPose('tpose');
        setAnimClip('none');
        setBoneOverrides({});
        setBonePosOverrides({});
        setGizmoMode('none');
        setWeightPaintEnabled(false);
        setCustomAddonCount(0);
        setActiveCamera('threeQuarter');
        showNotice(`Loaded ${result.fileName} (${result.stats.triangles.toLocaleString()} tris)`);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load 3D model file.';
        showNotice(message);
      } finally {
        setIsLoadingModel(false);
      }
    },
    [showNotice],
  );

  const handleAutoRig = useCallback(() => {
    const handle = viewportRef.current;
    if (!handle) return;
    try {
      const result = handle.autoRigUploadedModel();
      setUploadedHasSkeleton(true);
      setUploadedIsAutoRigged(true);
      setShowSkeleton(true);
      setPose('tpose');
      setAnimClip('none');
      setBoneOverrides({});
      setBonePosOverrides({});
      setActiveTab('pose');
      showNotice(`Auto-rigged with ${result.bones} bones (incl. weapon & car sockets)`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Auto-rig failed for this model.';
      showNotice(message);
    }
  }, [showNotice]);

  const handleUploadGlbClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleUploadAddonClick = useCallback(() => {
    addonInputRef.current?.click();
  }, []);

  const handleResetModel = useCallback(() => {
    viewportRef.current?.resetToDefaultModel();
    setUploadedModelName(null);
    setUploadedHasSkeleton(false);
    setUploadedIsAutoRigged(false);
    setShowSkeleton(false);
    setPose('tpose');
    setAnimClip('none');
    setBoneOverrides({});
    setBonePosOverrides({});
    setGizmoMode('none');
    setWeightPaintEnabled(false);
    setCustomAddonCount(0);
    setActiveCamera('front');
    showNotice('Switched back to FICTOR 3D character');
  }, [showNotice]);

  const handleSignInGoogle = useCallback(async () => {
    setCloudBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showNotice('Signed in to Firebase Studio Cloud');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showNotice('Sign-in popup closed.');
      } else if (code === 'auth/popup-blocked') {
        showNotice('Sign-in popup was blocked. Allow popups to sign in.');
      } else {
        showNotice('Google Sign-In unavailable in this WebView context.');
      }
    } finally {
      setCloudBusy(false);
    }
  }, [showNotice]);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    setCloudPresets([]);
    showNotice('Signed out from Firebase Cloud');
  }, [showNotice]);

  const handleRefreshCloudPresets = useCallback(async () => {
    setCloudBusy(true);
    try {
      const items = await listUserPresets();
      setCloudPresets(items);
    } catch {
      showNotice('Failed to refresh cloud presets.');
    } finally {
      setCloudBusy(false);
    }
  }, [showNotice]);

  const handleSaveCloudPreset = useCallback(
    async (name: string) => {
      setCloudBusy(true);
      try {
        await saveUserPreset({
          name,
          modelName: uploadedModelName ?? 'FICTOR',
          pose,
          animClip,
          animSpeed,
          boneOverrides,
          bonePosOverrides,
          activeAddons,
          lighting,
          keyLightAzimuth,
          keyLightElevation,
          keyLightIntensity,
        });
        const items = await listUserPresets();
        setCloudPresets(items);
        showNotice(`Saved "${name.trim()}" to Firebase`);
      } catch {
        showNotice('Could not save cloud preset.');
      } finally {
        setCloudBusy(false);
      }
    },
    [
      activeAddons,
      animClip,
      animSpeed,
      boneOverrides,
      bonePosOverrides,
      keyLightAzimuth,
      keyLightElevation,
      keyLightIntensity,
      lighting,
      pose,
      showNotice,
      uploadedModelName,
    ],
  );

  const handleLoadCloudPreset = useCallback(
    (preset: CloudStudioPreset) => {
      setPose(preset.pose);
      setAnimClip(preset.animClip);
      setAnimSpeed(preset.animSpeed);
      setBoneOverrides(preset.boneOverrides);
      setBonePosOverrides(preset.bonePosOverrides);
      setActiveAddons(preset.activeAddons);
      setLighting(preset.lighting);
      setKeyLightAzimuth(preset.keyLightAzimuth);
      setKeyLightElevation(preset.keyLightElevation);
      setKeyLightIntensity(preset.keyLightIntensity);
      showNotice(`Loaded preset "${preset.name}"`);
    },
    [showNotice],
  );

  const handleDeleteCloudPreset = useCallback(
    async (presetId: string) => {
      setCloudBusy(true);
      try {
        await deleteUserPreset(presetId);
        setCloudPresets((prev) => prev.filter((p) => p.id !== presetId));
        showNotice('Deleted cloud preset');
      } catch {
        showNotice('Failed to delete preset.');
      } finally {
        setCloudBusy(false);
      }
    },
    [showNotice],
  );

  const handleInstallPwa = useCallback(async () => {
    const installed = await installApp();
    if (installed) {
      showNotice('Installed 3D Fictor App');
    }
  }, [installApp, showNotice]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0d0f13]">
      {/* Hidden 3D Model File Picker (.glb, .gltf, .fbx, .obj) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,.fbx,.obj,model/gltf-binary,model/gltf+json"
        aria-label="Upload GLB, GLTF, FBX, or OBJ 3D model"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleGlbFileSelected(file);
          }
          e.target.value = '';
        }}
      />

      {/* Hidden Custom Add-on Prop File Picker */}
      <input
        ref={addonInputRef}
        type="file"
        accept=".glb,.gltf,.fbx,.obj,model/gltf-binary,model/gltf+json"
        aria-label="Upload custom 3D add-on prop"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleAddonFileSelected(file);
          }
          e.target.value = '';
        }}
      />

      {/* Responsive Minimal Top Bar (Zero Overflow on 390px Mobile) */}
      <header className="fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-5 py-2.5 sm:py-3 pointer-events-none">
        <div className="pointer-events-auto flex items-baseline gap-2.5 min-w-0">
          <h1
            className="text-base sm:text-lg font-semibold tracking-tight text-[#f5f7fa] whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span className="sm:hidden">FICTOR</span>
            <span className="hidden sm:inline">FICTOR 3D Studio</span>
          </h1>
          <span className="hidden md:inline text-xs text-[#8d97a8] whitespace-nowrap max-w-[220px] truncate">
            {uploadedModelName ? `Viewing: ${uploadedModelName}` : 'T-Pose · Rigged FBX 7.4'}
          </span>
        </div>

        <nav className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0" aria-label="Quick actions">
          {uploadedModelName && (
            <>
              <button
                type="button"
                onClick={handleAutoRig}
                aria-label={uploadedIsAutoRigged ? 'Re-run Auto-Rig' : 'Auto-Rig uploaded model'}
                title={uploadedIsAutoRigged ? 'Re-Rig' : 'Auto-Rig'}
                className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md bg-[#102622] border border-[#34d399]/50 text-xs font-semibold text-[#6ee7b7] hover:text-white hover:bg-[#14332d] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bone className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{uploadedIsAutoRigged ? 'Re-Rig' : 'Auto-Rig'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetModel}
                aria-label="Reset back to default FICTOR character"
                title="Reset to FICTOR"
                className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md bg-[#161920] border border-[#2a303c] text-xs font-medium text-[#cbd2de] hover:text-white hover:bg-[#202530] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden md:inline">FICTOR</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleUploadGlbClick}
            disabled={isLoadingModel}
            aria-label="Upload OBJ, FBX, GLB, or GLTF 3D model"
            title="Upload 3D Model: .OBJ · .FBX · .GLB · .GLTF"
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md bg-[#161920] border border-[#38bdf8]/40 text-xs font-medium text-[#bae6fd] hover:text-white hover:bg-[#1e293b] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isLoadingModel ? 'Loading...' : 'Upload'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowReference((prev) => !prev)}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#161920] border border-[#2a303c] text-xs font-medium text-[#cbd2de] hover:text-white hover:bg-[#202530] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{showReference ? 'Hide Reference' : 'Reference'}</span>
          </button>

          <button
            type="button"
            onClick={handleScreenshot}
            aria-label="Save preview screenshot"
            title="Snapshot"
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md bg-[#161920] border border-[#2a303c] text-xs font-medium text-[#cbd2de] hover:text-white hover:bg-[#202530] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Snapshot</span>
          </button>

          <div className="flex items-center rounded-md overflow-hidden border border-[#e11d48]/70 bg-[#161920] shrink-0">
            <select
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as ExportFormatId)}
              aria-label="Choose export format"
              className="bg-[#161920] text-[#f5f7fa] text-[11px] sm:text-xs font-semibold pl-1.5 sm:pl-2.5 pr-0.5 sm:pr-1.5 py-1.5 focus:outline-none cursor-pointer"
            >
              <option value="fbx">FBX</option>
              <option value="glb">GLB</option>
              <option value="obj">OBJ</option>
            </select>
            <button
              type="button"
              onClick={handleExportSelected}
              disabled={exportFormat === 'glb' && isExportingGlb}
              aria-label={`Export ${exportFormat.toUpperCase()}`}
              className="flex items-center gap-1 px-2 sm:px-3 py-1.5 bg-[#e11d48] hover:bg-[#f43f5e] text-[11px] sm:text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {exportFormat === 'glb' && isExportingGlb
                  ? 'Exporting...'
                  : `Export ${exportFormat.toUpperCase()}`}
              </span>
            </button>
          </div>
        </nav>
      </header>

      {/* Main Unobstructed 3D Viewport */}
      <main className="w-full h-full">
        {contextLost ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-center px-6">
            <p className="text-base font-medium text-white">WebGL context was interrupted</p>
            <p className="text-xs text-[#8e98aa] max-w-sm">
              Reload the page to restore the interactive 3D viewport and FBX exporter.
            </p>
          </div>
        ) : (
          <CharacterViewport
            ref={viewportRef}
            pose={pose}
            animClip={animClip}
            isPlaying={isPlaying}
            animSpeed={animSpeed}
            boneOverrides={boneOverrides}
            bonePosOverrides={bonePosOverrides}
            gizmoMode={gizmoMode}
            selectedBone={selectedBone}
            onSelectBone={handleSelectBone}
            onBoneTransformChange={handleBoneTransformChange}
            weightPaintEnabled={weightPaintEnabled}
            weightBrushMode={weightBrushMode}
            weightBrushRadius={weightBrushRadius}
            weightBrushStrength={weightBrushStrength}
            activeAddons={activeAddons}
            cameraMode={cameraMode}
            onCameraModeChange={setCameraMode}
            lighting={lighting}
            keyLightAzimuth={keyLightAzimuth}
            keyLightElevation={keyLightElevation}
            keyLightIntensity={keyLightIntensity}
            wireframe={wireframe}
            showSkeleton={showSkeleton}
            showFloor={showFloor}
            onStatsReady={setStats}
            onModelDrop={(file) => void handleGlbFileSelected(file)}
            onContextLost={() => setContextLost(true)}
          />
        )}
      </main>

      {/* Optional Reference Comparison Panel */}
      {showReference && <ReferenceOverlay onClose={() => setShowReference(false)} />}

      {/* Download Notification */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-30 max-w-[92vw] px-3.5 py-2 rounded-md bg-[#161b24] border border-[#364152] text-[11px] sm:text-xs font-medium text-[#f1f5f9] shadow-[0_8px_24px_rgba(0,0,0,0.45)] truncate"
        >
          {notice}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        activeCamera={activeCamera}
        onSelectCamera={handleSelectCamera}
        pose={pose}
        onPoseChange={handlePoseChange}
        animClip={animClip}
        onAnimClipChange={handleAnimClipChange}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        animSpeed={animSpeed}
        onAnimSpeedChange={setAnimSpeed}
        selectedBone={selectedBone}
        onSelectBone={handleSelectBone}
        gizmoMode={gizmoMode}
        onGizmoModeChange={setGizmoMode}
        boneOverrides={boneOverrides}
        bonePosOverrides={bonePosOverrides}
        onBoneOverrideChange={handleBoneOverrideChange}
        onBonePosOverrideChange={handleBonePosOverrideChange}
        onResetBone={handleResetBone}
        onResetAllBones={handleResetAllBones}
        weightPaintEnabled={weightPaintEnabled}
        onToggleWeightPaint={handleToggleWeightPaint}
        weightBrushMode={weightBrushMode}
        onWeightBrushModeChange={setWeightBrushMode}
        weightBrushRadius={weightBrushRadius}
        onWeightBrushRadiusChange={setWeightBrushRadius}
        weightBrushStrength={weightBrushStrength}
        onWeightBrushStrengthChange={setWeightBrushStrength}
        onSmoothWeights={handleSmoothWeights}
        activeAddons={activeAddons}
        onToggleAddon={handleToggleAddon}
        addonSocket={addonSocket}
        onAddonSocketChange={setAddonSocket}
        customAddonCount={customAddonCount}
        onUploadAddonClick={handleUploadAddonClick}
        onClearCustomAddons={handleClearCustomAddons}
        lighting={lighting}
        onLightingChange={handleLightingChange}
        keyLightAzimuth={keyLightAzimuth}
        onKeyLightAzimuthChange={setKeyLightAzimuth}
        keyLightElevation={keyLightElevation}
        onKeyLightElevationChange={setKeyLightElevation}
        keyLightIntensity={keyLightIntensity}
        onKeyLightIntensityChange={setKeyLightIntensity}
        onResetKeyLight={handleResetKeyLight}
        wireframe={wireframe}
        onToggleWireframe={() => setWireframe((prev) => !prev)}
        showSkeleton={showSkeleton}
        onToggleSkeleton={() => setShowSkeleton((prev) => !prev)}
        showFloor={showFloor}
        onToggleFloor={() => setShowFloor((prev) => !prev)}
        showReference={showReference}
        onToggleReference={() => setShowReference((prev) => !prev)}
        stats={stats}
        fbxUnitScale={fbxUnitScale}
        onFbxUnitScaleChange={setFbxUnitScale}
        fbxUpAxis={fbxUpAxis}
        onFbxUpAxisChange={setFbxUpAxis}
        includeSkeleton={includeSkeleton}
        onToggleIncludeSkeleton={() => setIncludeSkeleton((prev) => !prev)}
        includeSkinning={includeSkinning}
        onToggleIncludeSkinning={() => setIncludeSkinning((prev) => !prev)}
        exportCurrentPose={exportCurrentPose}
        onToggleExportCurrentPose={() => setExportCurrentPose((prev) => !prev)}
        isExportingGlb={isExportingGlb}
        uploadedModelName={uploadedModelName}
        uploadedHasSkeleton={uploadedHasSkeleton}
        uploadedIsAutoRigged={uploadedIsAutoRigged}
        isLoadingModel={isLoadingModel}
        exportFormat={exportFormat}
        onExportFormatChange={setExportFormat}
        gameEngine={gameEngine}
        onGameEngineChange={handleGameEngineChange}
        onAutoRig={handleAutoRig}
        onUploadGlbClick={handleUploadGlbClick}
        onResetModel={handleResetModel}
        onExportSelected={handleExportSelected}
        onExportTextures={handleExportTextures}
        cloudUser={cloudUser ? { uid: cloudUser.uid, displayName: cloudUser.displayName, email: cloudUser.email } : null}
        cloudAuthReady={cloudAuthReady}
        cloudPresets={cloudPresets}
        cloudBusy={cloudBusy}
        onSignInGoogle={() => void handleSignInGoogle()}
        onSignOut={() => void handleSignOut()}
        onSaveCloudPreset={(name) => void handleSaveCloudPreset(name)}
        onLoadCloudPreset={handleLoadCloudPreset}
        onDeleteCloudPreset={(id) => void handleDeleteCloudPreset(id)}
        onRefreshCloudPresets={() => void handleRefreshCloudPresets()}
        canInstallPwa={isInstallable && !isInstalled}
        onInstallPwa={() => void handleInstallPwa()}
      />
      <VirtualMouse />
    </div>
  );
}
