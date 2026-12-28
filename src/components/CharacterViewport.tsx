import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  CAMERA_PRESETS,
  CameraPresetId,
  LIGHTING_PRESETS,
  LightingPresetId,
  POSE_ROTATIONS,
  PoseId,
  cartesianToSphericalLight,
  sphericalToCartesianLight,
} from '../three/characterSpec';
import { AnimationClipId, evaluateAnimationFrame } from '../three/animations';
import { AddonId, SocketName } from '../three/addons';
import { WeightBrushMode } from '../three/weightPaint';
import { createCharacterTextures, CharacterTextureSet } from '../three/textures';
import { buildFictorCharacter, FictorCharacterRig } from '../three/buildCharacter';
import { buildFbxAscii, buildObjAndMtl, FbxExportOptions } from '../three/fbxExporter';
import { loadAddonPropFile, loadUploadedGlb, UploadedModelHandle } from '../three/uploadedModel';
import { triggerCrossPlatformDownload } from '../utils/fileExport';
import { Crosshair, Hand, Move3d, ZoomIn, ZoomOut } from 'lucide-react';

export type CameraMode = 'orbit' | 'pan';
export type GizmoMode = 'none' | 'rotate' | 'translate';

export interface CharacterViewportHandle {
  setCameraPreset: (id: CameraPresetId) => void;
  resetCamera: () => void;
  zoomBy: (factor: number) => void;
  loadGlbFile: (file: File) => Promise<{ name: string; fileName: string; stats: CharacterStats; hasSkeleton: boolean }>;
  attachCustomAddonFile: (file: File, socket: SocketName) => Promise<{ name: string }>;
  clearCustomAddons: () => void;
  autoRigUploadedModel: () => { bones: number; skinnedMeshes: number; stats: CharacterStats };
  smoothUploadedWeights: () => boolean;
  resetToDefaultModel: () => void;
  downloadFbx: (options: FbxExportOptions, exportCurrentPose: boolean) => { bytes: number; filename: string };
  downloadGlb: () => Promise<{ bytes: number; filename: string }>;
  downloadObj: (exportCurrentPose: boolean) => { bytes: number; filename: string };
  downloadTextures: () => void;
  captureScreenshot: () => void;
}

export interface CharacterStats {
  vertices: number;
  triangles: number;
  meshes: number;
  bones: number;
  materials: number;
}

interface CharacterViewportProps {
  pose: PoseId;
  animClip: AnimationClipId;
  isPlaying: boolean;
  animSpeed: number;
  boneOverrides: Record<string, [number, number, number]>;
  bonePosOverrides: Record<string, [number, number, number]>;
  gizmoMode: GizmoMode;
  selectedBone: string;
  onSelectBone: (boneName: string) => void;
  onBoneTransformChange: (
    boneName: string,
    rotOverride: [number, number, number],
    posOverride: [number, number, number],
  ) => void;
  weightPaintEnabled: boolean;
  weightBrushMode: WeightBrushMode;
  weightBrushRadius: number;
  weightBrushStrength: number;
  activeAddons: AddonId[];
  cameraMode: CameraMode;
  onCameraModeChange: (mode: CameraMode) => void;
  lighting: LightingPresetId;
  keyLightAzimuth: number;
  keyLightElevation: number;
  keyLightIntensity: number;
  wireframe: boolean;
  showSkeleton: boolean;
  showFloor: boolean;
  onStatsReady: (stats: CharacterStats) => void;
  onModelDrop?: (file: File) => void;
  onContextLost?: () => void;
}

function triggerDownload(blob: Blob, filename: string) {
  triggerCrossPlatformDownload(blob, filename);
}

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

export const CharacterViewport = forwardRef<CharacterViewportHandle, CharacterViewportProps>(
  function CharacterViewport(
    {
      pose,
      animClip,
      isPlaying,
      animSpeed,
      boneOverrides,
      bonePosOverrides,
      gizmoMode,
      selectedBone,
      onSelectBone,
      onBoneTransformChange,
      weightPaintEnabled,
      weightBrushMode,
      weightBrushRadius,
      weightBrushStrength,
      activeAddons,
      cameraMode,
      onCameraModeChange,
      lighting,
      keyLightAzimuth,
      keyLightElevation,
      keyLightIntensity,
      wireframe,
      showSkeleton,
      showFloor,
      onStatsReady,
      onModelDrop,
      onContextLost,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const rigRef = useRef<FictorCharacterRig | null>(null);
    const uploadedModelRef = useRef<UploadedModelHandle | null>(null);
    const isSoftwareGlRef = useRef(false);
    const texturesRef = useRef<CharacterTextureSet | null>(null);
    const floorGroupRef = useRef<THREE.Group | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const transformControlsRef = useRef<TransformControls | null>(null);
    const lightsRef = useRef<{
      key: THREE.DirectionalLight;
      fill: THREE.DirectionalLight;
      rim: THREE.DirectionalLight;
      hemi: THREE.HemisphereLight;
    } | null>(null);
    const requestRenderRef = useRef<() => void>(() => {});
    const animTimeRef = useRef(0);
    const poseRef = useRef<PoseId>(pose);
    const animClipRef = useRef<AnimationClipId>(animClip);
    const isPlayingRef = useRef(isPlaying);
    const animSpeedRef = useRef(animSpeed);
    const boneOverridesRef = useRef(boneOverrides);
    const bonePosOverridesRef = useRef(bonePosOverrides);
    const gizmoModeRef = useRef(gizmoMode);
    const selectedBoneRef = useRef(selectedBone);
    const activeAddonsRef = useRef(activeAddons);
    const weightPaintEnabledRef = useRef(weightPaintEnabled);
    const weightBrushModeRef = useRef(weightBrushMode);
    const weightBrushRadiusRef = useRef(weightBrushRadius);
    const weightBrushStrengthRef = useRef(weightBrushStrength);
    const currentBaseRotRef = useRef<Record<string, [number, number, number]>>({});
    const currentHipsOffsetYRef = useRef(0);
    const currentEffectivePoseRef = useRef<PoseId>('tpose');
    const transitionRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
      active: false,
      pos: new THREE.Vector3(0, 1.0, 3.35),
      target: new THREE.Vector3(0, 0.9, 0),
    });
    const onStatsReadyRef = useRef(onStatsReady);
    const onContextLostRef = useRef(onContextLost);
    const onSelectBoneRef = useRef(onSelectBone);
    const onBoneTransformChangeRef = useRef(onBoneTransformChange);
    const wireframeRef = useRef(wireframe);
    const showSkeletonRef = useRef(showSkeleton);

    onStatsReadyRef.current = onStatsReady;
    onContextLostRef.current = onContextLost;
    onSelectBoneRef.current = onSelectBone;
    onBoneTransformChangeRef.current = onBoneTransformChange;
    wireframeRef.current = wireframe;
    showSkeletonRef.current = showSkeleton;
    poseRef.current = pose;
    animClipRef.current = animClip;
    isPlayingRef.current = isPlaying;
    animSpeedRef.current = animSpeed;
    boneOverridesRef.current = boneOverrides;
    bonePosOverridesRef.current = bonePosOverrides;
    gizmoModeRef.current = gizmoMode;
    selectedBoneRef.current = selectedBone;
    activeAddonsRef.current = activeAddons;
    weightPaintEnabledRef.current = weightPaintEnabled;
    weightBrushModeRef.current = weightBrushMode;
    weightBrushRadiusRef.current = weightBrushRadius;
    weightBrushStrengthRef.current = weightBrushStrength;

    const applyCurrentFrame = (t: number) => {
      const clip = animClipRef.current;
      const basePose = poseRef.current;
      const effectivePose: PoseId =
        clip === 'aimRifle' ? 'aimRifle' : clip === 'driveCar' ? 'driveCar' : basePose;
      const frame =
        clip !== 'none'
          ? evaluateAnimationFrame(clip, t)
          : { rotations: POSE_ROTATIONS[basePose] ?? {}, hipsOffsetY: 0 };

      currentEffectivePoseRef.current = effectivePose;
      currentBaseRotRef.current = frame.rotations;
      currentHipsOffsetYRef.current = frame.hipsOffsetY;

      rigRef.current?.applyFrame(
        effectivePose,
        frame.rotations,
        frame.hipsOffsetY,
        boneOverridesRef.current,
        bonePosOverridesRef.current,
      );
      uploadedModelRef.current?.applyFrame(
        effectivePose,
        frame.rotations,
        frame.hipsOffsetY,
        boneOverridesRef.current,
        bonePosOverridesRef.current,
      );
    };

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();
      isSoftwareGlRef.current = isSoftwareGl;

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.setAttribute('data-testid', 'character-webgl-canvas');
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        onContextLostRef.current?.();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#111419');
      scene.fog = new THREE.Fog('#111419', 6.5, 16);
      sceneRef.current = scene;

      // Mandatory Studio RoomEnvironment PMREM reflections for crisp metallic silver chains/zippers
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
      camera.position.set(0, 0.98, 4.35);
      cameraRef.current = camera;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0.74, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 0.55;
      controls.maxDistance = 8.0;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.update();
      controlsRef.current = controls;

      const transformControls = new TransformControls(camera, renderer.domElement);
      transformControls.setSpace('local');
      transformControls.setSize(0.75);
      transformControls.enabled = false;
      const tcHelper = transformControls.getHelper();
      tcHelper.visible = false;
      tcHelper.userData.isGizmoHelper = true;
      scene.add(tcHelper);
      transformControlsRef.current = transformControls;

      // Warm/Cool 3-Point Studio Lighting Rig
      const hemi = new THREE.HemisphereLight('#c7d6ec', '#242228', 0.72);
      hemi.position.set(0, 8, 0);
      scene.add(hemi);

      const key = new THREE.DirectionalLight('#fff2e0', 2.8);
      key.position.set(2.4, 3.6, 3.2);
      key.castShadow = !isSoftwareGl;
      key.shadow.mapSize.width = 1024;
      key.shadow.mapSize.height = 1024;
      key.shadow.camera.near = 0.5;
      key.shadow.camera.far = 12;
      key.shadow.camera.left = -1.6;
      key.shadow.camera.right = 1.6;
      key.shadow.camera.top = 2.2;
      key.shadow.camera.bottom = -0.3;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
      scene.add(key);

      const fill = new THREE.DirectionalLight('#a8c4e8', 1.05);
      fill.position.set(-2.8, 1.9, 2.2);
      scene.add(fill);

      const rim = new THREE.DirectionalLight('#e9d5ff', 1.85);
      rim.position.set(-1.4, 2.6, -2.8);
      scene.add(rim);

      lightsRef.current = { key, fill, rim, hemi };

      // Optional RectAreaLight softbox highlights on real GPUs only
      let rectLight: THREE.RectAreaLight | null = null;
      if (!isSoftwareGl) {
        RectAreaLightUniformsLib.init();
        rectLight = new THREE.RectAreaLight(0xffffff, 2.4, 2.6, 3.4);
        rectLight.position.set(2.4, 2.2, 2.0);
        rectLight.lookAt(0, 1.05, 0);
        scene.add(rectLight);
      }

      // Procedural Textures & Character Model
      const textures = createCharacterTextures(renderer.capabilities.getMaxAnisotropy());
      texturesRef.current = textures;

      const rig = buildFictorCharacter(textures);
      scene.add(rig.root);
      rigRef.current = rig;
      onStatsReadyRef.current(rig.getMeshStats());

      // Grounded Architectural Studio Plinth & Contact Shadow Disc
      const floorGroup = new THREE.Group();
      floorGroup.name = 'Studio_Floor_Group';

      const plinthGeo = new THREE.CylinderGeometry(1.75, 1.82, 0.06, 64);
      const plinthMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.floorGridMap,
        roughness: 0.78,
        metalness: 0.14,
      });
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.y = -0.031;
      plinth.receiveShadow = true;
      floorGroup.add(plinth);

      // Subtle rim ring around turntable plinth
      const ringGeo = new THREE.RingGeometry(1.72, 1.75, 64);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x3b4252,
        transparent: true,
        opacity: 0.55,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.002;
      floorGroup.add(ring);

      // Wide distant floor plane fading into horizon fog
      const outerGeo = new THREE.CircleGeometry(14, 48);
      outerGeo.rotateX(-Math.PI / 2);
      const outerMat = new THREE.MeshStandardMaterial({
        color: 0x111419,
        roughness: 0.92,
        metalness: 0.02,
      });
      const outerFloor = new THREE.Mesh(outerGeo, outerMat);
      outerFloor.position.y = -0.062;
      outerFloor.receiveShadow = true;
      floorGroup.add(outerFloor);

      // Soft contact shadow directly under boots
      const shadowDiscGeo = new THREE.PlaneGeometry(0.95, 0.72);
      shadowDiscGeo.rotateX(-Math.PI / 2);
      const shadowDiscMat = new THREE.MeshBasicMaterial({
        map: textures.contactShadowMap,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const shadowDisc = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
      shadowDisc.position.set(0, 0.004, 0.04);
      floorGroup.add(shadowDisc);

      scene.add(floorGroup);
      floorGroupRef.current = floorGroup;

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // On-demand render scheduler with software-WebGL afterDraw() pacing
      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let lastTime = performance.now();
      let disposed = false;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const waitMs = () =>
          renderDirty ? 16 : animClipRef.current !== 'none' && isPlayingRef.current ? 90 : 60;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, waitMs());
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 4);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, waitMs());
          }
        };
        frameId = window.setTimeout(poll, 4);
      };

      const requestRender = () => {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          const now = performance.now();
          const dt = Math.min(0.05, (now - lastTime) / 1000);
          lastTime = now;

          let keepAnimating = false;

          if (animClipRef.current !== 'none' && isPlayingRef.current) {
            animTimeRef.current += (isSoftwareGl ? 0.08 : dt) * animSpeedRef.current;
            applyCurrentFrame(animTimeRef.current);
            keepAnimating = true;
          }

          if (transitionRef.current.active) {
            if (isSoftwareGl) {
              camera.position.copy(transitionRef.current.pos);
              controls.target.copy(transitionRef.current.target);
              transitionRef.current.active = false;
            } else {
              const lambda = 7.5;
              camera.position.x = THREE.MathUtils.damp(camera.position.x, transitionRef.current.pos.x, lambda, dt);
              camera.position.y = THREE.MathUtils.damp(camera.position.y, transitionRef.current.pos.y, lambda, dt);
              camera.position.z = THREE.MathUtils.damp(camera.position.z, transitionRef.current.pos.z, lambda, dt);
              controls.target.x = THREE.MathUtils.damp(controls.target.x, transitionRef.current.target.x, lambda, dt);
              controls.target.y = THREE.MathUtils.damp(controls.target.y, transitionRef.current.target.y, lambda, dt);
              controls.target.z = THREE.MathUtils.damp(controls.target.z, transitionRef.current.target.z, lambda, dt);

              const distPos = camera.position.distanceTo(transitionRef.current.pos);
              const distTgt = controls.target.distanceTo(transitionRef.current.target);
              if (distPos < 0.008 && distTgt < 0.008) {
                camera.position.copy(transitionRef.current.pos);
                controls.target.copy(transitionRef.current.target);
                transitionRef.current.active = false;
              } else {
                keepAnimating = true;
              }
            }
          }

          controls.update();
          renderer.render(scene, camera);

          const done = () => {
            renderBusy = false;
            if (renderDirty || keepAnimating) {
              requestRender();
            }
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      requestRenderRef.current = requestRender;

      const onControlStart = () => {
        transitionRef.current.active = false;
      };
      controls.addEventListener('start', onControlStart);
      controls.addEventListener('change', requestRender);

      const onTransformDraggingChanged = (event: { value?: unknown }) => {
        controls.enabled = !Boolean(event.value);
        requestRender();
      };
      const onTransformObjectChange = () => {
        const obj = transformControls.object;
        if (!obj) return;
        const bName = obj.name;
        const baseRot = currentBaseRotRef.current[bName] ?? [0, 0, 0];
        const rotOv: [number, number, number] = [
          obj.rotation.x - baseRot[0],
          obj.rotation.y - baseRot[1],
          obj.rotation.z - baseRot[2],
        ];
        const restPos = (obj.userData.restPos as [number, number, number]) ?? [0, 0, 0];
        const extraY = bName === 'Hips' ? currentHipsOffsetYRef.current : 0;
        const posOv: [number, number, number] = [
          obj.position.x - restPos[0],
          obj.position.y - restPos[1] - extraY,
          obj.position.z - restPos[2],
        ];
        const nextRotOverrides = { ...boneOverridesRef.current, [bName]: rotOv };
        const nextPosOverrides = { ...bonePosOverridesRef.current, [bName]: posOv };
        boneOverridesRef.current = nextRotOverrides;
        bonePosOverridesRef.current = nextPosOverrides;
        if (uploadedModelRef.current) {
          uploadedModelRef.current.applyFrame(
            currentEffectivePoseRef.current,
            currentBaseRotRef.current,
            currentHipsOffsetYRef.current,
            nextRotOverrides,
            nextPosOverrides,
          );
        } else if (rigRef.current) {
          rigRef.current.applyFrame(
            currentEffectivePoseRef.current,
            currentBaseRotRef.current,
            currentHipsOffsetYRef.current,
            nextRotOverrides,
            nextPosOverrides,
          );
        }
        onBoneTransformChangeRef.current(bName, rotOv, posOv);
        requestRender();
      };
      transformControls.addEventListener('dragging-changed', onTransformDraggingChanged);
      transformControls.addEventListener('change', requestRender);
      transformControls.addEventListener('objectChange', onTransformObjectChange);

      // Interactive pointer picking for 3D bones/rods AND Weight Paint brush strokes
      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      let pointerDownX = 0;
      let pointerDownY = 0;
      let isPainting = false;

      const updatePointerNdc = (clientX: number, clientY: number) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      };

      const isHierarchyVisible = (obj: THREE.Object3D | null): boolean => {
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (!cur.visible) return false;
          cur = cur.parent;
        }
        return true;
      };

      const tryPaintStroke = (clientX: number, clientY: number): boolean => {
        const uploaded = uploadedModelRef.current;
        if (!uploaded || !uploaded.isAutoRigged) return false;
        updatePointerNdc(clientX, clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObject(uploaded.root, true);
        for (const h of hits) {
          if (!isHierarchyVisible(h.object)) continue;
          if (h.object.userData?.isPreviewProp || h.object.userData?.isSkeletonViz) continue;
          if (h.object instanceof THREE.SkinnedMesh) {
            uploaded.paintAtWorldPoint(
              h.object,
              h.point,
              selectedBoneRef.current,
              weightBrushModeRef.current,
              weightBrushRadiusRef.current,
              weightBrushStrengthRef.current,
            );
            requestRender();
            return true;
          }
        }
        return false;
      };

      const onPointerDown = (e: PointerEvent) => {
        pointerDownX = e.clientX;
        pointerDownY = e.clientY;
        if (weightPaintEnabledRef.current && uploadedModelRef.current?.isAutoRigged) {
          const hitMesh = tryPaintStroke(e.clientX, e.clientY);
          if (hitMesh) {
            isPainting = true;
            controls.enabled = false;
          }
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (isPainting && weightPaintEnabledRef.current) {
          tryPaintStroke(e.clientX, e.clientY);
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (isPainting) {
          isPainting = false;
          controls.enabled = true;
          return;
        }
        if (transformControls.dragging || transformControls.axis) return;
        const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
        if (moveDist > 6) return;

        // Click on a 3D bone joint or bone rod (batang)
        const activeRoot = uploadedModelRef.current ? uploadedModelRef.current.root : rigRef.current?.root;
        if (!activeRoot) return;
        updatePointerNdc(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObject(activeRoot, true);
        for (const h of hits) {
          if (!isHierarchyVisible(h.object)) continue;
          const pickName = h.object.userData?.pickBoneName;
          if (typeof pickName === 'string' && pickName.length > 0) {
            onSelectBoneRef.current(pickName);
            requestRender();
            break;
          }
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      const handleResize = () => {
        if (!container || disposed) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      };
      window.addEventListener('resize', handleResize);

      // Initial render trigger
      requestRender();
      document.body.dataset.sceneReady = 'true';

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        window.removeEventListener('resize', handleResize);
        controls.removeEventListener('start', onControlStart);
        controls.removeEventListener('change', requestRender);
        controls.dispose();
        transformControls.removeEventListener('dragging-changed', onTransformDraggingChanged);
        transformControls.removeEventListener('change', requestRender);
        transformControls.removeEventListener('objectChange', onTransformObjectChange);
        transformControls.detach();
        scene.remove(tcHelper);
        tcHelper.dispose();
        transformControls.dispose();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        if (uploadedModelRef.current) {
          scene.remove(uploadedModelRef.current.root);
          uploadedModelRef.current.dispose();
          uploadedModelRef.current = null;
        }
        rig.dispose();
        textures.dispose();
        envTexture.dispose();
        plinthGeo.dispose();
        plinthMat.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        outerGeo.dispose();
        outerMat.dispose();
        shadowDiscGeo.dispose();
        shadowDiscMat.dispose();
        if (rectLight) rectLight.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    // Sync pose, animation clip, playback, speed & manual bone rotation/position overrides
    useEffect(() => {
      if (animClip !== 'none') {
        // Show an expressive mid-stride sample frame immediately (also works on SwiftShader)
        animTimeRef.current = animClip === 'walk' || animClip === 'run' ? 0.28 : 0.35;
      }
      applyCurrentFrame(animTimeRef.current);
      requestRenderRef.current();
    }, [pose, animClip, isPlaying, animSpeed, boneOverrides, bonePosOverrides]);

    // Sync active gizmo mode, selected bone highlight, and Weight Paint heatmap
    useEffect(() => {
      rigRef.current?.setSelectedBone(selectedBone);
      uploadedModelRef.current?.setSelectedBone(selectedBone);

      rigRef.current?.setWeightPaintMode(weightPaintEnabled, selectedBone);
      uploadedModelRef.current?.setWeightPaintMode(weightPaintEnabled, selectedBone);

      const tc = transformControlsRef.current;
      if (tc) {
        const helper = tc.getHelper();
        if (gizmoMode === 'none' || weightPaintEnabled) {
          tc.detach();
          tc.enabled = false;
          helper.visible = false;
        } else {
          const targetBone =
            uploadedModelRef.current?.getBoneObject(selectedBone) ??
            rigRef.current?.getBoneObject(selectedBone) ??
            null;
          if (targetBone) {
            tc.setMode(gizmoMode);
            tc.attach(targetBone);
            tc.enabled = true;
            helper.visible = true;
          } else {
            tc.detach();
            tc.enabled = false;
            helper.visible = false;
          }
        }
      }
      requestRenderRef.current();
    }, [gizmoMode, selectedBone, weightPaintEnabled, wireframe]);

    // Sync active add-on props (weapons, shield, backpack, car wheel)
    useEffect(() => {
      rigRef.current?.setActiveAddons(activeAddons);
      uploadedModelRef.current?.setActiveAddons(activeAddons);
      requestRenderRef.current();
    }, [activeAddons]);

    // Sync Orbit / Pan (Geser) camera mode on OrbitControls
    useEffect(() => {
      const controls = controlsRef.current;
      if (!controls) return;
      if (cameraMode === 'pan') {
        controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
        controls.touches.ONE = THREE.TOUCH.PAN;
      } else {
        controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
        controls.touches.ONE = THREE.TOUCH.ROTATE;
      }
      controls.update();
    }, [cameraMode]);

    // Sync wireframe mode
    useEffect(() => {
      rigRef.current?.setWireframe(wireframe);
      uploadedModelRef.current?.setWireframe(wireframe);
      requestRenderRef.current();
    }, [wireframe]);

    // Sync skeleton bone visualizer
    useEffect(() => {
      rigRef.current?.setSkeletonVisible(showSkeleton);
      uploadedModelRef.current?.setSkeletonVisible(showSkeleton);
      requestRenderRef.current();
    }, [showSkeleton]);

    // Sync floor plinth visibility
    useEffect(() => {
      if (floorGroupRef.current) {
        floorGroupRef.current.visible = showFloor;
      }
      requestRenderRef.current();
    }, [showFloor]);

    // Sync lighting preset and adjustable directional key light
    useEffect(() => {
      const preset = LIGHTING_PRESETS.find((p) => p.id === lighting) ?? LIGHTING_PRESETS[0];
      const scene = sceneRef.current;
      const renderer = rendererRef.current;
      const lights = lightsRef.current;
      if (!scene || !renderer || !lights) return;

      const { radius } = cartesianToSphericalLight(preset.keyPos);
      const [kx, ky, kz] = sphericalToCartesianLight(keyLightAzimuth, keyLightElevation, radius);

      scene.background = new THREE.Color(preset.background);
      scene.fog = new THREE.Fog(preset.background, 6.5, 16);
      lights.key.color.set(preset.keyColor);
      lights.key.intensity = keyLightIntensity;
      lights.key.position.set(kx, ky, kz);
      lights.fill.color.set(preset.fillColor);
      lights.fill.intensity = preset.fillIntensity;
      lights.rim.color.set(preset.rimColor);
      lights.rim.intensity = preset.rimIntensity;
      lights.hemi.color.set(preset.hemiSky);
      lights.hemi.groundColor.set(preset.hemiGround);
      lights.hemi.intensity = preset.hemiIntensity;
      renderer.toneMappingExposure = preset.exposure;
      requestRenderRef.current();
    }, [lighting, keyLightAzimuth, keyLightElevation, keyLightIntensity]);

    useImperativeHandle(ref, () => ({
      setCameraPreset: (id: CameraPresetId) => {
        const preset = CAMERA_PRESETS.find((p) => p.id === id);
        if (!preset) return;
        _camTargetPos.set(...preset.position);
        _camTargetLook.set(...preset.target);
        transitionRef.current = {
          active: true,
          pos: _camTargetPos.clone(),
          target: _camTargetLook.clone(),
        };
        requestRenderRef.current();
      },

      resetCamera: () => {
        const presetId: CameraPresetId = uploadedModelRef.current ? 'threeQuarter' : 'front';
        const preset = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0];
        transitionRef.current = {
          active: true,
          pos: new THREE.Vector3(...preset.position),
          target: new THREE.Vector3(...preset.target),
        };
        requestRenderRef.current();
      },

      zoomBy: (factor: number) => {
        const camera = cameraRef.current;
        const controls = controlsRef.current;
        if (!camera || !controls) return;
        const offset = camera.position.clone().sub(controls.target);
        const nextLen = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
        offset.setLength(nextLen);
        camera.position.copy(controls.target).add(offset);
        controls.update();
        requestRenderRef.current();
      },

      loadGlbFile: async (file: File) => {
        const scene = sceneRef.current;
        const rig = rigRef.current;
        if (!scene || !rig) {
          throw new Error('3D viewport is not ready yet.');
        }

        const loaded = await loadUploadedGlb(file, isSoftwareGlRef.current);

        if (uploadedModelRef.current) {
          scene.remove(uploadedModelRef.current.root);
          uploadedModelRef.current.dispose();
        }

        uploadedModelRef.current = loaded;
        rig.root.visible = false;
        loaded.setWireframe(wireframeRef.current);
        loaded.setSkeletonVisible(showSkeletonRef.current);
        loaded.setActiveAddons(activeAddonsRef.current);
        scene.add(loaded.root);

        onStatsReadyRef.current(loaded.stats);

        const box = new THREE.Box3().setFromObject(loaded.root);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.8);
        const fovRad = THREE.MathUtils.degToRad(cameraRef.current?.fov ?? 36);
        const dist = Math.max(3.1, (maxDim / (2 * Math.tan(fovRad / 2))) * 1.95);
        transitionRef.current = {
          active: true,
          pos: new THREE.Vector3(center.x + dist * 0.42, center.y + dist * 0.32, center.z + dist * 0.85),
          target: new THREE.Vector3(center.x, center.y - size.y * 0.08, center.z),
        };
        requestRenderRef.current();

        return {
          name: loaded.name,
          fileName: loaded.fileName,
          stats: loaded.stats,
          hasSkeleton: loaded.hasSkeleton,
        };
      },

      attachCustomAddonFile: async (file: File, socket: SocketName) => {
        const grp = await loadAddonPropFile(file);
        if (uploadedModelRef.current) {
          uploadedModelRef.current.attachCustomAddon(grp, socket);
        } else if (rigRef.current) {
          rigRef.current.attachCustomAddon(grp, socket);
        }
        requestRenderRef.current();
        return { name: file.name };
      },

      clearCustomAddons: () => {
        uploadedModelRef.current?.clearCustomAddons();
        rigRef.current?.clearCustomAddons();
        requestRenderRef.current();
      },

      autoRigUploadedModel: () => {
        const uploaded = uploadedModelRef.current;
        if (!uploaded) {
          throw new Error('Upload a GLB/FBX/OBJ character first to auto-rig it.');
        }
        const res = uploaded.autoRig();
        uploaded.setWireframe(wireframeRef.current);
        uploaded.setActiveAddons(activeAddonsRef.current);
        uploaded.setSelectedBone(selectedBoneRef.current);
        if (weightPaintEnabledRef.current) {
          uploaded.setWeightPaintMode(true, selectedBoneRef.current);
        }
        onStatsReadyRef.current(uploaded.stats);
        requestRenderRef.current();
        return { ...res, stats: uploaded.stats };
      },

      smoothUploadedWeights: () => {
        const uploaded = uploadedModelRef.current;
        if (!uploaded || !uploaded.isAutoRigged) return false;
        const ok = uploaded.smoothRigWeights(selectedBoneRef.current);
        requestRenderRef.current();
        return ok;
      },

      resetToDefaultModel: () => {
        const scene = sceneRef.current;
        const rig = rigRef.current;
        if (!scene || !rig) return;

        if (uploadedModelRef.current) {
          scene.remove(uploadedModelRef.current.root);
          uploadedModelRef.current.dispose();
          uploadedModelRef.current = null;
        }

        rig.root.visible = true;
        rig.setWireframe(wireframeRef.current);
        rig.setSkeletonVisible(showSkeletonRef.current);
        rig.setSelectedBone(selectedBoneRef.current);
        rig.setWeightPaintMode(weightPaintEnabledRef.current, selectedBoneRef.current);
        onStatsReadyRef.current(rig.getMeshStats());

        const frontPreset = CAMERA_PRESETS.find((p) => p.id === 'front') ?? CAMERA_PRESETS[0];
        transitionRef.current = {
          active: true,
          pos: new THREE.Vector3(...frontPreset.position),
          target: new THREE.Vector3(...frontPreset.target),
        };
        requestRenderRef.current();
      },

      downloadFbx: (options: FbxExportOptions, exportCurrentPose: boolean) => {
        const uploaded = uploadedModelRef.current;
        const rig = rigRef.current;
        if (!uploaded && !rig) return { bytes: 0, filename: '' };

        const modelName = uploaded ? uploaded.name : options.modelName;
        const isRiggedUploaded = Boolean(uploaded && uploaded.isAutoRigged);
        const extractedUploaded = uploaded ? uploaded.extractExportData(exportCurrentPose) : null;

        const safeOptions: FbxExportOptions = uploaded
          ? {
              ...options,
              modelName,
              includeSkeleton: isRiggedUploaded ? options.includeSkeleton : false,
              includeSkinning: isRiggedUploaded ? options.includeSkinning : false,
              bones: isRiggedUploaded ? (extractedUploaded?.bones ?? undefined) : undefined,
            }
          : options;

        const { meshes, materials } = uploaded
          ? extractedUploaded!
          : rig!.extractExportData(exportCurrentPose);

        const fbxText = buildFbxAscii(meshes, materials, safeOptions);
        const blob = new Blob([fbxText], { type: 'text/plain;charset=utf-8' });
        const suffix = safeOptions.includeSkeleton ? 'rigged' : 'mesh';
        const engineTag = options.gameEngine ? `_${options.gameEngine}` : '';
        const filename = `${modelName}_${suffix}${engineTag}_${safeOptions.upAxis}up.fbx`;
        triggerDownload(blob, filename);
        return { bytes: blob.size, filename };
      },

      downloadGlb: async () => {
        const uploaded = uploadedModelRef.current;
        const rig = rigRef.current;
        if (!uploaded && !rig) return { bytes: 0, filename: '' };

        const targetRoot = uploaded ? uploaded.root : rig!.root;
        const baseName = uploaded ? uploaded.name : 'FICTOR_Character';
        const wasSkelVisible = uploaded
          ? Boolean(uploaded.skeletonOverlay?.visible)
          : rig!.skeletonOverlay.visible;

        if (uploaded) uploaded.setExportMode(true);
        else rig!.setExportMode(true);

        const exporter = new GLTFExporter();
        let arrayBuffer: ArrayBuffer;
        try {
          arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
            exporter.parse(
              targetRoot,
              (result) => {
                if (result instanceof ArrayBuffer) resolve(result);
                else {
                  const json = JSON.stringify(result);
                  resolve(new TextEncoder().encode(json).buffer);
                }
              },
              (err) => reject(err),
              { binary: true },
            );
          });
        } finally {
          if (uploaded) {
            uploaded.setExportMode(false);
            uploaded.setSkeletonVisible(wasSkelVisible);
          } else {
            rig!.setExportMode(false);
            rig!.setSkeletonVisible(wasSkelVisible);
          }
        }

        const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });
        const filename = `${baseName}.glb`;
        triggerDownload(blob, filename);
        return { bytes: blob.size, filename };
      },

      downloadObj: (exportCurrentPose: boolean) => {
        const uploaded = uploadedModelRef.current;
        const rig = rigRef.current;
        if (!uploaded && !rig) return { bytes: 0, filename: '' };

        const baseName = uploaded ? uploaded.name : 'FICTOR_Character';
        const { meshes, materials } = uploaded
          ? uploaded.extractExportData()
          : rig!.extractExportData(exportCurrentPose);

        const { obj, mtl } = buildObjAndMtl(meshes, materials, baseName);
        const objBlob = new Blob([obj], { type: 'text/plain;charset=utf-8' });
        const mtlBlob = new Blob([mtl], { type: 'text/plain;charset=utf-8' });
        triggerDownload(objBlob, `${baseName}.obj`);
        window.setTimeout(() => triggerDownload(mtlBlob, `${baseName}.mtl`), 180);
        return { bytes: objBlob.size + mtlBlob.size, filename: `${baseName}.obj` };
      },

      downloadTextures: () => {
        const texSet = texturesRef.current;
        if (!texSet) return;
        const exports: Array<[HTMLCanvasElement, string]> = [
          [texSet.faceMap.image as HTMLCanvasElement, 'FICTOR_face_albedo.png'],
          [texSet.fictorLogoMap.image as HTMLCanvasElement, 'FICTOR_chest_emblem.png'],
          [texSet.sleeveStripeMap.image as HTMLCanvasElement, 'FICTOR_sleeve_stripes.png'],
          [texSet.jeansLeftMap.image as HTMLCanvasElement, 'FICTOR_jeans_left_leg.png'],
          [texSet.jeansRightMap.image as HTMLCanvasElement, 'FICTOR_jeans_right_leg.png'],
        ];
        exports.forEach(([canvas, name], i) => {
          window.setTimeout(() => {
            canvas.toBlob((blob) => {
              if (blob) triggerDownload(blob, name);
            }, 'image/png');
          }, i * 160);
        });
      },

      captureScreenshot: () => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        if (!renderer || !scene || !camera) return;
        renderer.render(scene, camera);
        const baseName = uploadedModelRef.current ? uploadedModelRef.current.name : 'FICTOR_3D';
        renderer.domElement.toBlob((blob) => {
          if (blob) triggerDownload(blob, `${baseName}_Preview.png`);
        }, 'image/png');
      },
    }));

    const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const file = e.dataTransfer.files?.[0];
      if (file && onModelDrop) {
        onModelDrop(file);
      }
    };

    const handleRailZoom = (factor: number) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      requestRenderRef.current();
    };

    const handleRailReset = () => {
      const presetId: CameraPresetId = uploadedModelRef.current ? 'threeQuarter' : 'front';
      const preset = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0];
      transitionRef.current = {
        active: true,
        pos: new THREE.Vector3(...preset.position),
        target: new THREE.Vector3(...preset.target),
      };
      requestRenderRef.current();
    };

    return (
      <div className="relative w-full h-full">
        <div
          ref={mountRef}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          className={`w-full h-full ${
            weightPaintEnabled
              ? 'cursor-crosshair'
              : cameraMode === 'pan'
                ? 'cursor-move'
                : 'cursor-grab active:cursor-grabbing'
          }`}
          aria-label="Interactive 3D viewport displaying the active 3D model"
        />

        {/* Floating Blender / Mobile 3D Viewer Camera Tool Rail */}
        <div
          className="fixed right-2.5 sm:right-3 top-16 sm:top-1/2 sm:-translate-y-1/2 z-10 flex flex-col gap-1.5"
          role="toolbar"
          aria-label="Camera navigation tools"
        >
          <button
            type="button"
            onClick={() => onCameraModeChange('orbit')}
            aria-pressed={cameraMode === 'orbit'}
            aria-label="Orbit camera mode"
            title="Orbit / Putar"
            className={`w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md border transition-colors cursor-pointer ${
              cameraMode === 'orbit'
                ? 'bg-[#e11d48] border-[#fb7185] text-white'
                : 'bg-[#151820] border-[#2d3340] text-[#b4bcc9] hover:text-white hover:bg-[#1f242f]'
            }`}
          >
            <Move3d className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onCameraModeChange('pan')}
            aria-pressed={cameraMode === 'pan'}
            aria-label="Pan camera mode"
            title="Pan / Geser"
            className={`w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md border transition-colors cursor-pointer ${
              cameraMode === 'pan'
                ? 'bg-[#e11d48] border-[#fb7185] text-white'
                : 'bg-[#151820] border-[#2d3340] text-[#b4bcc9] hover:text-white hover:bg-[#1f242f]'
            }`}
          >
            <Hand className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleRailZoom(0.8)}
            aria-label="Zoom in"
            title="Zoom In"
            className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md bg-[#151820] border border-[#2d3340] text-[#b4bcc9] hover:text-white hover:bg-[#1f242f] transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleRailZoom(1.25)}
            aria-label="Zoom out"
            title="Zoom Out"
            className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md bg-[#151820] border border-[#2d3340] text-[#b4bcc9] hover:text-white hover:bg-[#1f242f] transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRailReset}
            aria-label="Reset camera view"
            title="Reset View"
            className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md bg-[#151820] border border-[#2d3340] text-[#b4bcc9] hover:text-white hover:bg-[#1f242f] transition-colors cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  },
);
