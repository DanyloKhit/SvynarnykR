import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  abs,
  clamp,
  dot,
  emissive,
  exp,
  float,
  int,
  interleavedGradientNoise,
  ivec2,
  lightPosition,
  luminance,
  max,
  mix,
  mrt,
  normalViewGeometry,
  normalize,
  output,
  pass,
  perspectiveDepthToViewZ,
  positionWorld,
  pow,
  renderOutput,
  screenCoordinate,
  screenSize,
  smoothstep,
  texture,
  textureLoad,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  vogelDiskSample,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { ssao } from 'three/addons/tsl/display/SSAONode.js';
import { sss } from 'three/addons/tsl/display/SSSNode.js';
import {
  ANNEX_MAX_X,
  ANNEX_MAX_Z,
  ANNEX_MIN_X,
  ANNEX_MIN_Z,
  ANNEX_NORTH_GATE_Z,
  ANNEX_SOUTH_GATE_Z,
  ANNEX_TRUSS_Z_LINES,
  BARN_CENTER_Z,
  BARN_DEPTH,
  BARN_HALF_W,
  BARN_MAX_Z,
  BARN_MIN_Z,
  BARN_WALL_H,
  BOSS_HALL_MAX_X,
  BOSS_HALL_MAX_Z,
  BOSS_HALL_MIN_X,
  BOSS_HALL_MIN_Z,
  BOSS_TRUSS_Z_LINES,
  BOSS_WINDOW_Z_LINES,
  LOFT_MAIN_BOUNDS,
  LOFT_WEST_ALCOVE,
  LOFT_Y,
  MAZE_LOFT_BOUNDS,
  MAZE_LOFT_Y,
  MAZE_STAIR_BOUNDS,
  PLAYER_RADIUS,
  PLAYER_SPAWN,
  STAIR_BOUNDS,
  TRUSS_Z_LINES,
  WEST_NORTH_GATE_Z,
  WEST_SOUTH_GATE_Z,
  WEST_WING_MAX_X,
  WEST_WING_MAX_Z,
  WEST_WING_MIN_X,
  WEST_WING_MIN_Z,
  WEST_WING_TRUSS_Z_LINES,
  WINDOW_Z_LINES,
  clampToBarnFootprint,
  createBarnBlueprint,
  getObstaclesForElevation,
  isPointInsideBarnFootprint,
  raycastObstaclesXZ,
  resolveCircleObstacles,
  resolvePlayerMovement,
} from './barnLayout';
import { BarnAudio } from './audio';
import {
  type CatModelHandle,
  type PigModelHandle,
  type TyrchykModelHandle,
  buildCrateParts,
  buildFeedCartParts,
  buildFeedTroughParts,
  buildGrainSackParts,
  buildLanternParts,
  buildOakBarrelParts,
  buildStaircaseParts,
  createBoxWithWorldUVs,
  createCatModel,
  createCylinderWithWorldUVs,
  createFlashlightBeamTexture,
  createFlashlightModel,
  createGunModel,
  createPigModel,
  createProceduralBumpTexture,
  createProceduralSurfaceTexture,
  createRadialShadowTexture,
  createSunbeamTexture,
  createTyrchykModel,
  createVolumetricBeamTexture,
  disposeSharedModelCaches,
  mergePartGeometries,
  scaleExtrudeWorldUVs,
  setPigFurTexture,
} from './models';
import {
  BOSS_MAX_HP,
  BOSS_REWARD_BONUS_HP,
  CAT_INTERACT_RADIUS,
  GUN_INTERACT_RADIUS,
  MAX_PLAYER_HP,
  TYRCHYK_INTERACT_RADIUS,
  WEAPONS,
  computeAudioPanAndAtten,
  computeCatProximityRatio,
  countLivingPigs,
  detectDesktopPc,
  evaluateShot,
  isFasterRecord,
  isPlayerDeepInBossHall,
  loadBestTimeSec,
  loadBlackoutMode,
  loadMouseSens,
  notifyPigsOfGunshot,
  saveBestTimeIfFaster,
  saveBlackoutMode,
  saveMouseSens,
  selectRunSpawns,
  separatePigsXZ,
  stepPigAi,
  stepWorldFlashlightFollow,
  wrapAngleRad,
} from './rules';
import type {
  AABB,
  GameOutcome,
  GamePhase,
  GunPickupState,
  HudBossStatus,
  HudSnapshot,
  InteractPrompt,
  MissionStage,
  PigEntityState,
  SpawnPoint,
  WeaponId,
} from './types';

const TEX_WOOD_URL = '/src/assets/images/tex_barn_wood_1797326554379.jpg';
const TEX_STRAW_URL = '/src/assets/images/tex_straw_earth_1797326552811.jpg';
const TEX_PLASTER_URL = '/src/assets/images/tex_barn_plaster_1797326554888.jpg';
const TEX_HAY_URL = '/src/assets/images/tex_hay_bales_1797355960921.jpg';
const TEX_STONE_URL = '/src/assets/images/tex_stone_wall_1797355961537.jpg';
const TEX_BURLAP_URL = '/src/assets/images/tex_burlap_sack_1797355962570.jpg';
const TEX_CRATE_URL = '/src/assets/images/tex_crate_wood_1797355962878.jpg';
const TEX_IRON_URL = '/src/assets/images/tex_forged_iron_1797355964215.jpg';
const TEX_BOAR_URL = '/src/assets/images/tex_boar_fur_1797355963987.jpg';

const PARTICLE_COUNT = 96;
const TRACER_COUNT = 16;
const BOSS_CLOD_COUNT = 8;
const FLASHLIGHT_LEFT_AIM_YAW = 0.038;

// Scratch objects outside render loop (zero GC)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const _drawingSize = new THREE.Vector2();
const _tmpMat = new THREE.Matrix4();
const _tmpMat2 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpVec = new THREE.Vector3();
const _tmpScaleOne = new THREE.Vector3(1, 1, 1);
const _tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

type StaticPartEntry = Parameters<typeof mergePartGeometries>[0][number];

interface TracerSlot {
  active: boolean;
  life: number;
  maxLife: number;
  mx: number;
  my: number;
  mz: number;
  yaw: number;
  pitch: number;
  length: number;
}

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  colorHex: number;
}

interface BossClodSlot {
  active: boolean;
  life: number;
  maxLife: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  x: number;
  y: number;
  z: number;
}

interface GunVisualSlot {
  state: GunPickupState;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
}

interface PigActor {
  state: PigEntityState;
  model: PigModelHandle;
  lastVisualMode?: 'hit' | 'windup' | 'stunned' | 'stomp' | 'enraged' | 'dead' | 'normal';
  lastCastShadow?: boolean;
  collapseDone?: boolean;
}

export class BarnSceneController {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private audio = new BarnAudio();

  private isSoftwareGl = false;
  private isPcDevice = false;
  private isPcHigh = false;
  private blackoutMode = true;
  private ready = false;
  private pendingStart = false;
  private renderer!: THREE.WebGPURenderer;
  private renderPipeline: THREE.RenderPipeline | null = null;
  private sssStrengthUniform: { value: number } | null = null;
  private vignetteStrengthUniform: { value: number } | null = null;
  private bloomHdrMixUniform: { value: number } | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private disposables: Array<{ dispose: () => void }> = [];

  private blueprint = createBarnBlueprint();
  private groundObstacles: readonly AABB[] = [];
  private shadowTex!: THREE.CanvasTexture;
  private pickupRingGeo!: THREE.RingGeometry;
  private pickupRingMat!: THREE.MeshBasicMaterial;

  private phase: GamePhase = 'title';
  private outcome: GameOutcome = null;
  private missionStage: MissionStage = 'find_cat';
  private catFound = false;
  private bestTimeSec: number | null = loadBestTimeSec();
  private isNewRecord = false;
  private mouseSensitivity = loadMouseSens();
  private isTouchDevice = false;
  private spawnMode: 'barn' | 'maze' | 'loft' | 'mazeloft' | 'annex' | 'west' | 'boss' = 'barn';
  private baseFov = 66;
  private currentFov = 66;

  // Player state
  private playerX = PLAYER_SPAWN.x;
  private playerY = 0;
  private playerZ = PLAYER_SPAWN.z;
  private playerYaw = PLAYER_SPAWN.yaw;
  private playerPitch = -0.04;
  private playerMaxHp = MAX_PLAYER_HP;
  private playerHp = MAX_PLAYER_HP;
  private playerDead = false;
  private defeatCollapseTimer = 0;
  private invulnTimer = 0;
  private stepAccum = 0;
  private walkSwayPhase = 0;
  private lookSwayX = 0;
  private lookSwayY = 0;
  private flashYaw = PLAYER_SPAWN.yaw;
  private flashPitch = -0.04;
  private trauma = 0;
  private damageFlash = 0;
  private hitstopTimer = 0;
  private elapsedSec = 0;

  // Weapon state
  private activeWeapon: WeaponId | null = null;
  private ownedWeapons: WeaponId[] = [];
  private weaponAmmo: Partial<Record<WeaponId, number>> = {};
  private weaponMaxAmmo: Partial<Record<WeaponId, number>> = {};
  private fireCooldown = 0;
  private gunsFound = 0;
  private totalGunsInRun = 8;
  private boarsKilled = 0;
  private hitMarkerTimer = 0;
  private hitMarkerKind: 'hit' | 'kill' | null = null;
  private recoilAmount = 0;
  private equipAnim = 0;
  private muzzleFlashTimer = 0;
  private viewModelRoot!: THREE.Group;
  private viewModels: Partial<Record<WeaponId, THREE.Group>> = {};

  // Entities, Cat Easter egg & Тирчик
  private catSpot!: SpawnPoint;
  private lastCatSpotId: string | null = null;
  private catModel!: CatModelHandle;
  private catMeowTimer = 2.4;
  private catShotsTaken = 0;
  private catAngered = false;
  private catDead = false;
  private catCollapseTimer = 0;
  private tyrchykSpot!: SpawnPoint;
  private lastTyrchykSpotId: string | null = null;
  private tyrchykModel!: TyrchykModelHandle;
  private emergencyAmmoDropped = false;
  private bossEnteredHall = false;
  private bossAmmoDropCount = 0;
  private bossPhase2Announced = false;
  private bossPhase3Announced = false;
  private bossPhase4Announced = false;
  private kingDefeated = false;
  private kingRewardClaimed = false;
  private gunSlots: GunVisualSlot[] = [];
  private pigs: PigActor[] = [];
  private pigById = new Map<string, PigActor>();
  private pigStates: PigEntityState[] = [];

  // Particle, tracer & boss barrage/telegraph pools
  private particles: ParticleSlot[] = [];
  private particleMesh!: THREE.InstancedMesh;
  private particleCursor = 0;
  private activeParticles = 0;
  private tracers: TracerSlot[] = [];
  private tracerMesh!: THREE.InstancedMesh;
  private tracerCursor = 0;
  private activeTracers = 0;
  private bossClods: BossClodSlot[] = [];
  private bossClodMesh!: THREE.InstancedMesh;
  private bossClodCursor = 0;
  private activeBossClods = 0;
  private bossTelegraphRing!: THREE.Mesh;
  private bossTelegraphRingMat!: THREE.MeshBasicMaterial;

  // Input state
  private keysHeld = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private sprinting = false;
  private pendingLookYaw = 0;
  private pendingLookPitch = 0;
  private quickTurnRemaining = 0;
  private mouseDragging = false;
  private dragButton = 0;
  private mouseFireHeld = false;
  private lastWheelCycleMs = 0;
  private mouseDownX = 0;
  private mouseDownY = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Pooled lighting (sun shadow tracker + closest lanterns + rare flicker + flashlight + muzzle flash)
  private hemiLight!: THREE.HemisphereLight;
  private rimFillLight: THREE.DirectionalLight | null = null;
  private bounceFillLight: THREE.DirectionalLight | null = null;
  private sunLight!: THREE.DirectionalLight;
  private sssLightProxy = new THREE.DirectionalLight(0xffffff, 0);
  private lastSssSyncSig = '';
  private lastFlashRayX = NaN;
  private lastFlashRayY = NaN;
  private lastFlashRayZ = NaN;
  private lastFlashRayYaw = NaN;
  private lastFlashRayClear = 9.5;
  private muzzleLight!: THREE.PointLight;
  private muzzlePeakIntensity = 0;
  private flashlightBeamPivot!: THREE.Group;
  private flashlightHandGroup!: THREE.Group;
  private flashlightSpot!: THREE.SpotLight;
  private flashlightBounce!: THREE.PointLight;
  private flashlightModel!: THREE.Group;
  private flashlightBeamTex: THREE.CanvasTexture | null = null;
  private flashlightBeamCone: THREE.Mesh | null = null;
  private flashlightBeamConeMat: THREE.MeshBasicMaterial | null = null;
  private skylightMat!: THREE.MeshStandardMaterial;
  private lanternGlassMat!: THREE.MeshStandardMaterial;
  private sunbeamMat!: THREE.MeshBasicMaterial;
  private lanternPool: THREE.PointLight[] = [];
  private readonly allLanternPositions = [
    ...this.blueprint.lanternPositions,
    ...this.blueprint.annexLanternPositions,
    ...this.blueprint.westLanternPositions,
    ...this.blueprint.bossLanternPositions,
  ];
  private topLanternIndices: number[] = [-1, -1, -1, -1];
  private topLanternDistSq: number[] = [Infinity, Infinity, Infinity, Infinity];
  private lastLanternAnchorX = Infinity;
  private lastLanternAnchorZ = Infinity;
  private lastLanternFlickerActive = false;
  private nextFlickerTimer = 58;
  private flickerTimer = 0;
  private flickerDuration = 0.36;
  private flickerSlot = 0;
  private calmGruntTimer = 4.5;

  // UI & loop
  private bannerTextUk: string | null = null;
  private bannerTimer = 0;
  private lastPromptKey = '';
  private lastHudSig = '';
  private hudSyncTimer = 0;
  private titlePanTime = 0;
  private frameId = 0;
  private lastTimeMs = 0;
  private lastCanvasW = 0;
  private lastCanvasH = 0;
  private resizeObserver: ResizeObserver | null = null;
  private boundCanvas: HTMLCanvasElement | null = null;
  private sceneDirty = true;
  private destroyed = false;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    autostart: boolean,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.pendingStart = autostart;
    const finePtr =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(pointer: fine)').matches);
    const hoverCapable =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(hover: hover)').matches);
    this.isPcDevice =
      typeof window !== 'undefined'
        ? detectDesktopPc({
            hasOntouchStart: 'ontouchstart' in window,
            maxTouchPoints: navigator.maxTouchPoints ?? 0,
            hasFinePointer: finePtr,
            hasHover: hoverCapable,
            userAgent: navigator.userAgent || '',
            screenWidth: window.innerWidth || 1280,
            screenHeight: window.innerHeight || 720,
          })
        : true;
    this.isTouchDevice = !this.isPcDevice;

    const searchParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const blackoutParam = searchParams?.get('blackout');
    this.blackoutMode =
      blackoutParam === '1' ? true : blackoutParam === '0' ? false : loadBlackoutMode();

    const spawnParam = searchParams?.get('spawn') ?? null;
    this.spawnMode =
      spawnParam === 'maze'
        ? 'maze'
        : spawnParam === 'loft'
          ? 'loft'
          : spawnParam === 'mazeloft'
            ? 'mazeloft'
            : spawnParam === 'annex'
              ? 'annex'
              : spawnParam === 'west'
                ? 'west'
                : spawnParam === 'boss'
                  ? 'boss'
                  : 'barn';

    this.initRendererSync();
    this.bindEvents();
    void this.initAsync();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private createConfiguredRenderer(forceWebGL: boolean): THREE.WebGPURenderer {
    const renderer = new THREE.WebGPURenderer({
      antialias: !this.isSoftwareGl,
      forceWebGL,
      powerPreference: 'high-performance',
      reversedDepthBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = this.isPcHigh ? 1.22 : 1.12;
    const maxDpr = this.isPcHigh ? 2 : 1.5;
    renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.max(1, Math.min(window.devicePixelRatio || 1, maxDpr)),
    );
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.onDeviceLost = (info) => {
      if (!this.destroyed && info.reason !== 'destroyed') {
        console.warn('GPU device lost:', info.reason);
      }
    };

    const rawW = this.container.clientWidth || window.innerWidth;
    const rawH = this.container.clientHeight || window.innerHeight;
    const w = Math.max(1, Math.floor(rawW || 1));
    const h = Math.max(1, Math.floor(rawH || 1));
    this.lastCanvasW = w;
    this.lastCanvasH = h;
    renderer.setSize(w, h, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'barn-canvas');
    this.container.appendChild(renderer.domElement);
    return renderer;
  }

  private initRendererSync(): void {
    this.isSoftwareGl = this.detectSoftwareGl();
    this.isPcHigh = this.isPcDevice && !this.isSoftwareGl;
    this.renderer = this.createConfiguredRenderer(false);

    const aspect = this.lastCanvasW / Math.max(1, this.lastCanvasH);
    this.baseFov = this.computeFovForAspect(aspect);
    this.currentFov = this.baseFov;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.1, 130);
    this.camera.rotation.order = 'YXZ';
  }

  private async initAsync(): Promise<void> {
    try {
      await this.renderer.init();
    } catch {
      if (this.destroyed) return;
      // Fallback safely to WebGL2 backend inside WebGPURenderer if WebGPU adapter init failed
      const oldRenderer = this.renderer;
      const oldCanvas = oldRenderer.domElement;
      this.unbindCanvasEvents(oldCanvas);
      if (oldCanvas.parentElement === this.container) {
        this.container.removeChild(oldCanvas);
      }
      if (oldRenderer.hasInitialized()) {
        void oldRenderer.dispose();
      }
      this.renderer = this.createConfiguredRenderer(true);
      this.bindCanvasEvents(this.renderer.domElement);
      await this.renderer.init();
    }

    if (this.destroyed) {
      void this.renderer.dispose();
      return;
    }

    const maxAniso = Math.max(
      1,
      Math.min(this.isPcHigh ? 8 : 4, this.renderer.getMaxAnisotropy() || 1),
    );
    const [
      strawMap,
      plasterMap,
      woodMap,
      hayMap,
      stoneMap,
      burlapMap,
      crateMap,
      ironMap,
      boarMap,
    ] = await Promise.all([
      this.loadColorTextureAsync(TEX_STRAW_URL, maxAniso),
      this.loadColorTextureAsync(TEX_PLASTER_URL, maxAniso),
      this.loadColorTextureAsync(TEX_WOOD_URL, maxAniso),
      this.loadColorTextureAsync(TEX_HAY_URL, maxAniso),
      this.loadColorTextureAsync(TEX_STONE_URL, maxAniso),
      this.loadColorTextureAsync(TEX_BURLAP_URL, maxAniso),
      this.loadColorTextureAsync(TEX_CRATE_URL, maxAniso),
      this.loadColorTextureAsync(TEX_IRON_URL, maxAniso),
      this.loadColorTextureAsync(TEX_BOAR_URL, maxAniso),
    ]);

    const loadedList = [
      strawMap,
      plasterMap,
      woodMap,
      hayMap,
      stoneMap,
      burlapMap,
      crateMap,
      ironMap,
      boarMap,
    ];
    if (this.destroyed) {
      loadedList.forEach((t) => t?.dispose());
      void this.renderer.dispose();
      return;
    }

    loadedList.forEach((t) => {
      if (t) this.disposables.push(t);
    });
    setPigFurTexture(boarMap);

    this.initScene({
      strawMap,
      plasterMap,
      woodMap,
      hayMap,
      stoneMap,
      burlapMap,
      crateMap,
      ironMap,
    });
    this.setupRun();
    this.initPcPostProcessing();
    this.applyLightingMode();
    this.ready = true;
    this.syncRendererSize();

    if (!this.isSoftwareGl) {
      await this.renderer.compileAsync(this.scene, this.camera);
      if (this.destroyed) return;
    }

    if (this.pendingStart) {
      this.startGame();
    } else {
      this.setPhase('title');
      this.emitHud(true);
    }

    this.syncRendererSize();
    this.sceneDirty = true;
    this.lastTimeMs = performance.now();
    this.tick();
  }

  private computeFovForAspect(aspect: number): number {
    if (aspect >= 1) return 66;
    const targetHalfHFovRad = (36 * Math.PI) / 180;
    const vFovRad = 2 * Math.atan(Math.tan(targetHalfHFovRad) / Math.max(0.42, aspect));
    const vFovDeg = (vFovRad * 180) / Math.PI;
    return Math.max(66, Math.min(94, vFovDeg));
  }

  private async loadColorTextureAsync(
    url: string,
    maxAniso: number,
  ): Promise<THREE.Texture | null> {
    try {
      const loader = new THREE.TextureLoader();
      const tex = await loader.loadAsync(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, 1);
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
      return tex;
    } catch {
      return null;
    }
  }

  private createBarnEnvScene(): THREE.Scene {
    const env = new THREE.Scene();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    const roomMat = new THREE.MeshBasicMaterial({ color: 0x2a1f14, side: THREE.BackSide });
    const room = new THREE.Mesh(boxGeo, roomMat);
    room.scale.set(28, 22, 28);
    env.add(room);

    const panels: Array<{ pos: [number, number, number]; scale: [number, number, number]; color: number }> = [
      { pos: [0, 9.5, 0], scale: [14, 0.2, 16], color: 0xffe0ad }, // warm skylight overhead
      { pos: [-11, 4, 0], scale: [0.2, 6, 14], color: 0xc8daf0 }, // cool clerestory bounce left
      { pos: [11, 4, 0], scale: [0.2, 6, 14], color: 0xffd194 }, // warm sun bounce right
      { pos: [0, -9, 0], scale: [20, 0.2, 20], color: 0x5c4228 }, // straw ground bounce
    ];
    for (const p of panels) {
      const m = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: p.color }));
      m.position.set(...p.pos);
      m.scale.set(...p.scale);
      env.add(m);
    }
    return env;
  }

  private initScene(loadedMaps: {
    strawMap: THREE.Texture | null;
    plasterMap: THREE.Texture | null;
    woodMap: THREE.Texture | null;
    hayMap: THREE.Texture | null;
    stoneMap: THREE.Texture | null;
    burlapMap: THREE.Texture | null;
    crateMap: THREE.Texture | null;
    ironMap: THREE.Texture | null;
  }): void {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x282018);
    this.scene.fog = new THREE.FogExp2(0x282018, 0.0165);

    // Studio Environment Reflection built with three/webgpu primitives (requires renderer.init() first)
    const envScene = this.createBarnEnvScene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(envScene, 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = this.isPcHigh ? 0.78 : 0.56;
    this.disposables.push(envTex);
    pmrem.dispose();
    envScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });

    // Core lighting rig (mobile keeps fast forward path; PC overhauls fill/sun/shadows for SSAO + SSS + Bloom)
    this.hemiLight = new THREE.HemisphereLight(
      0xbcd4f0,
      this.isPcHigh ? 0x7d5836 : 0x6c4c2f,
      this.isPcHigh ? 1.18 : 1.02,
    );
    this.scene.add(this.hemiLight);

    if (this.isPcHigh) {
      this.rimFillLight = new THREE.DirectionalLight(0x9bc0f0, 0.62);
      this.rimFillLight.position.set(-16, 14, -18);
      this.scene.add(this.rimFillLight);

      // Warm straw/timber bounce fill lifting undersides & rafters cleanly under SSAO + SSS
      this.bounceFillLight = new THREE.DirectionalLight(0xdda66e, 0.48);
      this.bounceFillLight.position.set(6, -10, 8);
      this.scene.add(this.bounceFillLight);
    }

    const shadowRes = this.isPcHigh ? 2048 : 1024;
    const sun = new THREE.DirectionalLight(
      this.isPcHigh ? 0xffe5bd : 0xffe3b5,
      this.isPcHigh ? 2.58 : 1.92,
    );
    sun.position.set(16, 20, 12);
    // Mutual exclusivity: never allocate or render the Daylight shadow map when running Flashlight Mode
    sun.castShadow = !this.isSoftwareGl && !this.blackoutMode;
    sun.shadow.mapSize.set(shadowRes, shadowRes);
    sun.shadow.radius = this.isPcHigh ? 2.4 : 2.2;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 58;
    const d = this.isPcHigh ? 18 : 22;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = this.isPcHigh ? -0.00032 : -0.0004;
    sun.shadow.normalBias = this.isPcHigh ? 0.024 : 0.028;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sunLight = sun;
    this.updateSunShadowAnchor(PLAYER_SPAWN.x, PLAYER_SPAWN.z);

    // Muzzle flash PointLight illuminating nearby haystacks and boars during gunfire
    this.muzzleLight = new THREE.PointLight(0xffb454, 0, this.isPcHigh ? 14.0 : 10.5, 2);
    this.scene.add(this.muzzleLight);

    // Pooled Warm Lantern PointLights (4 on mobile, 6 on desktop GPU)
    const lanternSlots = this.isPcHigh ? 6 : 4;
    this.topLanternIndices = new Array<number>(lanternSlots).fill(-1);
    this.topLanternDistSq = new Array<number>(lanternSlots).fill(Infinity);
    this.lanternPool = [];
    for (let i = 0; i < lanternSlots; i++) {
      const light = new THREE.PointLight(
        0xffb860,
        this.isPcHigh ? 11.5 : 8.8,
        this.isPcHigh ? 32.0 : 25.0,
        this.isPcHigh ? 1.32 : 1.38,
      );
      this.scene.add(light);
      this.lanternPool.push(light);
    }
    this.updateLanternLightPool(PLAYER_SPAWN.x, PLAYER_SPAWN.z);

    this.shadowTex = createRadialShadowTexture();
    this.pickupRingGeo = new THREE.RingGeometry(0.28, 0.36, 16);
    this.pickupRingMat = new THREE.MeshBasicMaterial({
      color: 0xe6a83e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
    });
    this.disposables.push(this.shadowTex, this.pickupRingGeo, this.pickupRingMat);

    this.groundObstacles = getObstaclesForElevation(this.blueprint.obstacles, 0);
    this.buildBarnEnvironment(loadedMaps);
    this.buildParticlePool();
    this.buildTracerPool();
    this.buildBossFxPools();
    this.buildCatAndViewModel();
  }

  private syncSssProxyLight(): void {
    if (!this.isPcHigh) return;
    if (this.blackoutMode && this.flashlightSpot) {
      this.flashlightSpot.getWorldPosition(_v1);
      this.flashlightSpot.target.getWorldPosition(_v2);
      const px = _v1.x;
      const py = _v1.y + 1.25;
      const pz = _v1.z;
      const sig = `${Math.round(px * 500)},${Math.round(py * 500)},${Math.round(pz * 500)}|${Math.round(_v2.x * 200)},${Math.round(_v2.y * 200)},${Math.round(_v2.z * 200)}`;
      if (sig === this.lastSssSyncSig) return;
      this.lastSssSyncSig = sig;
      this.sssLightProxy.target.position.copy(_v2);
      // Elevate virtual SSS origin slightly above eye/lens axis so rays march downward/outward cleanly
      this.sssLightProxy.position.set(px, py, pz);
      this.sssLightProxy.target.updateMatrixWorld();
      this.sssLightProxy.updateMatrixWorld();
    } else if (this.sunLight) {
      const p = this.sunLight.position;
      const t = this.sunLight.target.position;
      const sig = `sun|${Math.round(p.x * 100)},${Math.round(p.y * 100)},${Math.round(p.z * 100)}|${Math.round(t.x * 100)},${Math.round(t.z * 100)}`;
      if (sig === this.lastSssSyncSig) return;
      this.lastSssSyncSig = sig;
      this.sssLightProxy.position.copy(p);
      this.sssLightProxy.target.position.copy(t);
      this.sssLightProxy.target.updateMatrixWorld();
      this.sssLightProxy.updateMatrixWorld();
    }
  }

  private initPcPostProcessing(): void {
    if (!this.isPcHigh) return;
    try {
      this.syncSssProxyLight();
      const scenePass = pass(this.scene, this.camera);
      // Use unbumped geometric view-space normals so SSAO & SSS never speckle on plank/stone bump maps
      scenePass.setMRT(mrt({ output, normal: normalViewGeometry, emissive }));
      const scenePassColor = scenePass.getTextureNode('output');
      const scenePassDepth = scenePass.getTextureNode('depth');
      const scenePassNormal = scenePass.getTextureNode('normal');
      const scenePassEmissive = scenePass.getTextureNode('emissive');

      const aoPass = ssao(scenePassDepth, scenePassNormal, this.camera);
      aoPass.resolutionScale = 0.75;
      aoPass.radius.value = 0.5;
      aoPass.intensity.value = 0.54;
      aoPass.bias.value = 0.068;
      aoPass.samples.value = 24;
      aoPass.blurSharpness.value = 3.8;

      const sssPass = sss(scenePassDepth, this.camera, this.sssLightProxy);
      sssPass.resolutionScale = 0.65;
      sssPass.maxDistance.value = 0.56;
      sssPass.thickness.value = 0.1;
      sssPass.shadowIntensity.value = 0.5;
      sssPass.quality.value = 0.75;

      const sssStrengthNode = uniform(this.blackoutMode ? 0.28 : 0.5);
      this.sssStrengthUniform = sssStrengthNode;
      const vignetteStrengthNode = uniform(this.blackoutMode ? 0.22 : 0.1);
      this.vignetteStrengthUniform = vignetteStrengthNode;
      const bloomHdrMixNode = uniform(this.blackoutMode ? 0.11 : 0.42);
      this.bloomHdrMixUniform = bloomHdrMixNode;

      // Finite sanitization for Scene Color & MRT Emissive
      const cLum = scenePassColor.r.add(scenePassColor.g).add(scenePassColor.b);
      const cValid = cLum.greaterThanEqual(0.0).and(cLum.lessThan(500.0));
      const safeSceneRgb = max(cValid.select(scenePassColor.rgb, vec3(0.02, 0.02, 0.02)), vec3(0.0));

      const eLum = scenePassEmissive.r.add(scenePassEmissive.g).add(scenePassEmissive.b);
      const eValid = eLum.greaterThanEqual(0.0).and(eLum.lessThan(200.0));
      const safeEmissive = vec4(eValid.select(scenePassEmissive.rgb, vec3(0.0)), 1.0);

      // Depth + Geometric-Normal bilateral 3x3 SSS filter (prevents corner crease bleed & edge halos)
      const sssTex = sssPass.getTextureNode();
      const sssTexel = vec2(1.35).div(max(screenSize, vec2(2.0)));
      const centerUv = uv();
      const camNear = float(0.1);
      const camFar = float(130.0);
      const centerViewZ = perspectiveDepthToViewZ(scenePassDepth.r, camNear, camFar);
      const centerNorm = normalize(scenePassNormal.rgb.add(vec3(0.0, 0.0, 0.0001)));
      const viewDist = centerViewZ.negate();

      let sssWeightedSum = float(0.0).mul(1.0);
      let sssWeightTotal = float(0.0001).mul(1.0);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const sampleUv = centerUv.add(vec2(ox, oy).mul(sssTexel)).clamp(0.0, 1.0);
          const tap = sssTex.sample(sampleUv).r;
          const tapSafe = tap.greaterThanEqual(0.0).and(tap.lessThanEqual(1.0)).select(tap, float(1.0));
          const tapViewZ = perspectiveDepthToViewZ(scenePassDepth.sample(sampleUv).r, camNear, camFar);
          const depthDiff = abs(tapViewZ.sub(centerViewZ));
          const tapNorm = normalize(scenePassNormal.sample(sampleUv).rgb.add(vec3(0.0, 0.0, 0.0001)));
          const normW = pow(max(float(0.0), dot(centerNorm, tapNorm)), float(6.0));
          const spatialW = float(ox === 0 && oy === 0 ? 1.0 : ox === 0 || oy === 0 ? 0.72 : 0.52);
          const w = spatialW.mul(exp(depthDiff.mul(-6.0))).mul(normW);
          sssWeightedSum = sssWeightedSum.add(tapSafe.mul(w));
          sssWeightTotal = sssWeightTotal.add(w);
        }
      }
      const sssBilateral = sssWeightedSum.div(sssWeightTotal).clamp(0.5, 1.0);
      const sssRangeMask = smoothstep(0.95, 1.85, viewDist).mul(smoothstep(28.0, 14.5, viewDist));
      const sceneLuma = luminance(safeSceneRgb);
      const sssLitMask = smoothstep(0.006, 0.065, sceneLuma);
      const sssFactor = mix(float(1.0), sssBilateral, sssStrengthNode.mul(sssRangeMask).mul(sssLitMask));

      // Finite sanitization for clean geometric SSAO
      const aoRaw = aoPass.r;
      const aoSafe = aoRaw.greaterThanEqual(0.0).and(aoRaw.lessThanEqual(1.0)).select(aoRaw, float(1.0));
      const aoFactor = mix(float(1.0), aoSafe.clamp(0.54, 1.0), float(0.62));

      // Selective emissive + clamped extreme HDR bloom so left-hand flashlight never blooms nearby walls
      const hdrHighlight = max(safeSceneRgb.sub(float(1.55)), vec3(0.0)).mul(bloomHdrMixNode);
      const bloomInput = vec4(safeEmissive.rgb.mul(0.88).add(hdrHighlight), 1.0);
      const bloomPass = bloom(bloomInput, 0.24, 0.46, 0.72);
      bloomPass.smoothWidth.value = 0.22;

      const litRgb = safeSceneRgb.mul(aoFactor).mul(sssFactor).add(bloomPass.rgb);

      const vignDist = uv().sub(0.5).length();
      const vignette = float(1.0).sub(
        smoothstep(0.44, 0.94, vignDist).mul(vignetteStrengthNode),
      );
      const finalOut = vec4(litRgb.mul(vignette), 1.0);

      // Tone-map in linear space -> SMAA before sRGB -> sRGB output transform
      const pipeline = new THREE.RenderPipeline(this.renderer);
      pipeline.outputColorTransform = false;
      const toneMapped = renderOutput(
        finalOut,
        this.renderer.toneMapping,
        THREE.NoColorSpace,
      );
      const aaOut = smaa(toneMapped);
      pipeline.outputNode = renderOutput(
        aaOut,
        THREE.NoToneMapping,
        this.renderer.outputColorSpace,
      );
      this.renderPipeline = pipeline;
    } catch (err) {
      console.warn('PC post-processing fallback to standard forward pass:', err);
      this.renderPipeline = null;
    }
  }

  private applyLightingMode(): void {
    if (!this.scene) return;
    const isBlackout = this.blackoutMode;
    const fog = this.scene.fog as THREE.FogExp2 | null;
    const bg = this.scene.background as THREE.Color | null;

    if (isBlackout) {
      bg?.setHex(0x040508);
      if (fog) {
        fog.color.setHex(0x040508);
        fog.density = this.isPcHigh ? 0.036 : 0.042;
      }
      this.scene.environmentIntensity = this.isPcHigh ? 0.065 : 0.055;
      this.hemiLight.color.setHex(0x526486);
      this.hemiLight.groundColor.setHex(0x18130e);
      this.hemiLight.intensity = this.isPcHigh ? 0.082 : 0.07;
      if (this.rimFillLight) {
        this.rimFillLight.intensity = 0;
        this.rimFillLight.visible = false;
      }
      if (this.bounceFillLight) {
        this.bounceFillLight.intensity = 0;
        this.bounceFillLight.visible = false;
      }
      this.sunLight.intensity = 0;
      this.sunLight.castShadow = false;
      this.sunLight.visible = false;
      this.skylightMat.color.setHex(0x101726);
      this.skylightMat.emissive.setHex(0x1a2844);
      this.skylightMat.emissiveIntensity = this.isPcHigh ? 0.16 : 0.04;
      this.lanternGlassMat.color.setHex(0x1b1713);
      this.lanternGlassMat.emissiveIntensity = 0;
      this.sunbeamMat.opacity = 0;
      this.sunbeamMat.visible = false;
      for (const l of this.lanternPool) {
        l.intensity = 0;
        l.visible = false;
      }
      if (this.flashlightSpot) {
        this.flashlightSpot.visible = true;
        this.flashlightSpot.castShadow = !this.isSoftwareGl;
        if (this.flashlightSpot.castShadow) {
          this.flashlightSpot.shadow.needsUpdate = true;
        }
      }
      if (this.flashlightBounce) this.flashlightBounce.visible = true;
      if (this.flashlightHandGroup) this.flashlightHandGroup.visible = this.phase === 'playing';
      if (this.flashlightModel) this.flashlightModel.visible = this.phase === 'playing';
      if (this.flashlightBeamCone) {
        this.flashlightBeamCone.visible = this.isPcHigh && this.phase === 'playing';
      }
      if (this.sssStrengthUniform) this.sssStrengthUniform.value = 0.28;
      if (this.vignetteStrengthUniform) this.vignetteStrengthUniform.value = 0.22;
      if (this.bloomHdrMixUniform) this.bloomHdrMixUniform.value = 0.11;
    } else {
      bg?.setHex(0x282018);
      if (fog) {
        fog.color.setHex(0x282018);
        fog.density = 0.0165;
      }
      this.scene.environmentIntensity = this.isPcHigh ? 0.78 : 0.56;
      this.hemiLight.color.setHex(0xbcd4f0);
      this.hemiLight.groundColor.setHex(0x7d5836);
      this.hemiLight.intensity = this.isPcHigh ? 1.18 : 1.02;
      if (this.rimFillLight) {
        this.rimFillLight.intensity = 0.62;
        this.rimFillLight.visible = true;
      }
      if (this.bounceFillLight) {
        this.bounceFillLight.intensity = 0.48;
        this.bounceFillLight.visible = true;
      }
      if (this.flashlightSpot) {
        this.flashlightSpot.visible = false;
        this.flashlightSpot.castShadow = false;
      }
      if (this.flashlightBounce) this.flashlightBounce.visible = false;
      if (this.flashlightHandGroup) this.flashlightHandGroup.visible = false;
      if (this.flashlightModel) this.flashlightModel.visible = false;
      if (this.flashlightBeamCone) this.flashlightBeamCone.visible = false;
      this.sunLight.intensity = this.isPcHigh ? 2.58 : 1.92;
      this.sunLight.castShadow = !this.isSoftwareGl;
      if (this.sunLight.castShadow) {
        this.sunLight.shadow.needsUpdate = true;
      }
      this.sunLight.visible = true;
      this.updateSunShadowAnchor(this.playerX, this.playerZ);
      this.skylightMat.color.setHex(0xffefc9);
      this.skylightMat.emissive.setHex(0xffdf9e);
      this.skylightMat.emissiveIntensity = this.isPcHigh ? 1.55 : 0.85;
      this.lanternGlassMat.color.setHex(0xffdf9e);
      this.lanternGlassMat.emissiveIntensity = this.isPcHigh ? 2.25 : 1.75;
      this.sunbeamMat.opacity = this.isPcHigh ? 0.29 : 0.24;
      this.sunbeamMat.visible = true;
      for (const l of this.lanternPool) {
        l.visible = true;
      }
      if (this.sssStrengthUniform) this.sssStrengthUniform.value = 0.5;
      if (this.vignetteStrengthUniform) this.vignetteStrengthUniform.value = 0.1;
      if (this.bloomHdrMixUniform) this.bloomHdrMixUniform.value = 0.42;
      this.lastLanternAnchorX = Infinity;
      this.lastLanternAnchorZ = Infinity;
      this.updateLanternLightPool(this.playerX, this.playerZ);
    }
    this.lastSssSyncSig = '';
    this.syncSssProxyLight();
    const shadowAnchorX = this.phase === 'title' ? this.camera.position.x : this.playerX;
    const shadowAnchorZ = this.phase === 'title' ? this.camera.position.z : this.playerZ;
    this.updatePigShadowCasters(shadowAnchorX, shadowAnchorZ);
    this.sceneDirty = true;
  }

  private buildBarnEnvironment(loadedMaps: {
    strawMap: THREE.Texture | null;
    plasterMap: THREE.Texture | null;
    woodMap: THREE.Texture | null;
    hayMap: THREE.Texture | null;
    stoneMap: THREE.Texture | null;
    burlapMap: THREE.Texture | null;
    crateMap: THREE.Texture | null;
    ironMap: THREE.Texture | null;
  }): void {
    const maxAniso = Math.max(
      1,
      Math.min(this.isPcHigh ? 8 : 4, this.renderer.getMaxAnisotropy() || 1),
    );

    const woodBump = createProceduralBumpTexture('wood', maxAniso);
    const strawBump = createProceduralBumpTexture('straw', maxAniso);
    const plasterBump = createProceduralBumpTexture('plaster', maxAniso);
    this.disposables.push(woodBump, strawBump, plasterBump);

    const floorMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.strawMap ? 0xffffff : 0x9c7c4e,
      map: loadedMaps.strawMap ?? undefined,
      bumpMap: strawBump,
      bumpScale: 0.018,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.2,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.plasterMap ? 0xffffff : 0x9e9180,
      map: loadedMaps.plasterMap ?? undefined,
      bumpMap: plasterBump,
      bumpScale: 0.016,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.2,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.woodMap ? 0xffffff : 0x7d5b3a,
      map: loadedMaps.woodMap ?? undefined,
      bumpMap: woodBump,
      bumpScale: 0.016,
      roughness: 0.74,
      metalness: 0.02,
      envMapIntensity: 0.28,
    });

    const darkTimberTex = loadedMaps.woodMap
      ? { map: loadedMaps.woodMap, bumpMap: woodBump }
      : createProceduralSurfaceTexture('darkTimber', maxAniso);
    const wainscotTex = loadedMaps.woodMap
      ? { map: loadedMaps.woodMap, bumpMap: woodBump }
      : createProceduralSurfaceTexture('wainscot', maxAniso);

    const hayTex = createProceduralSurfaceTexture('hay', maxAniso, {
      bumpOnly: Boolean(loadedMaps.hayMap),
    });
    const hayBandTex = createProceduralSurfaceTexture('hayBand', maxAniso, {
      bumpOnly: Boolean(loadedMaps.hayMap),
    });
    const burlapTex = createProceduralSurfaceTexture('burlap', maxAniso, {
      bumpOnly: Boolean(loadedMaps.burlapMap),
    });
    const twineTex = createProceduralSurfaceTexture('twine', maxAniso);
    const ironTex = createProceduralSurfaceTexture('iron', maxAniso, {
      bumpOnly: Boolean(loadedMaps.ironMap),
    });
    const feedTex = createProceduralSurfaceTexture('feed', maxAniso);
    const cobbleTex = createProceduralSurfaceTexture('cobble', maxAniso, {
      bumpOnly: Boolean(loadedMaps.stoneMap),
    });

    const registerProcTex = (t: { map: THREE.Texture | null; bumpMap: THREE.Texture }) => {
      if (t.map) this.disposables.push(t.map);
      this.disposables.push(t.bumpMap);
    };
    registerProcTex(hayTex);
    registerProcTex(hayBandTex);
    registerProcTex(burlapTex);
    registerProcTex(twineTex);
    registerProcTex(ironTex);
    registerProcTex(feedTex);
    registerProcTex(cobbleTex);
    if (!loadedMaps.woodMap) {
      registerProcTex(darkTimberTex);
      registerProcTex(wainscotTex);
    }

    // Use real barn wood photo texture tinted cleanly for aged dark structural timber & wainscot
    const darkTimberMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.woodMap ? 0x7b6047 : 0xffffff,
      map: darkTimberTex.map ?? undefined,
      bumpMap: darkTimberTex.bumpMap,
      bumpScale: 0.018,
      roughness: 0.84,
      metalness: 0.03,
      envMapIntensity: 0.22,
    });
    const hayMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.hayMap ? 0xf2e4cc : 0xffffff,
      map: loadedMaps.hayMap ?? hayTex.map ?? undefined,
      bumpMap: hayTex.bumpMap,
      bumpScale: 0.028,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.16,
    });
    const hayBandMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.hayMap ? 0xcab898 : 0xffffff,
      map: loadedMaps.hayMap ?? hayBandTex.map ?? undefined,
      bumpMap: hayBandTex.bumpMap,
      bumpScale: 0.03,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.16,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.crateMap ? 0xffffff : 0x8b6b49,
      map: loadedMaps.crateMap ?? woodMat.map,
      bumpMap: woodBump,
      bumpScale: 0.018,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.24,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.ironMap ? 0xd0d4d8 : 0xffffff,
      map: loadedMaps.ironMap ?? ironTex.map ?? undefined,
      bumpMap: ironTex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.38,
      metalness: 0.84,
      envMapIntensity: 1.05,
    });
    const feedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: feedTex.map ?? undefined,
      bumpMap: feedTex.bumpMap,
      bumpScale: 0.018,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.16,
    });
    const wainscotMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.woodMap ? 0x5c4734 : 0xffffff,
      map: wainscotTex.map ?? undefined,
      bumpMap: wainscotTex.bumpMap,
      bumpScale: 0.018,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.22,
    });
    const sackMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.burlapMap ? 0xede2d1 : 0xffffff,
      map: loadedMaps.burlapMap ?? burlapTex.map ?? undefined,
      bumpMap: burlapTex.bumpMap,
      bumpScale: 0.022,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.2,
    });
    const ropeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: twineTex.map ?? undefined,
      bumpMap: twineTex.bumpMap,
      bumpScale: 0.02,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.18,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: loadedMaps.stoneMap ? 0xe8e2d8 : 0xffffff,
      map: loadedMaps.stoneMap ?? cobbleTex.map ?? undefined,
      bumpMap: cobbleTex.bumpMap,
      bumpScale: 0.026,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.2,
    });
    const skylightMat = new THREE.MeshStandardMaterial({
      color: 0xffefc9,
      emissive: 0xffdf9e,
      emissiveIntensity: this.isPcHigh ? 1.55 : 0.85,
      roughness: 0.25,
      metalness: 0.0,
    });
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: 0xffa842,
      emissiveIntensity: this.isPcHigh ? 2.25 : 1.75,
      roughness: 0.15,
      metalness: 0.05,
    });
    const sunbeamTex = createSunbeamTexture();
    const sunbeamMat = new THREE.MeshBasicMaterial({
      map: sunbeamTex,
      transparent: true,
      opacity: this.isPcHigh ? 0.29 : 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.skylightMat = skylightMat;
    this.lanternGlassMat = lanternGlassMat;
    this.sunbeamMat = sunbeamMat;
    this.disposables.push(
      floorMat,
      wallMat,
      woodMat,
      darkTimberMat,
      crateMat,
      hayMat,
      hayBandMat,
      ironMat,
      feedMat,
      wainscotMat,
      sackMat,
      ropeMat,
      stoneMat,
      skylightMat,
      lanternGlassMat,
      sunbeamTex,
      sunbeamMat,
    );

    const scalePlaneUvs = (geo: THREE.PlaneGeometry, uRepeat: number, vRepeat: number) => {
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * uRepeat, uv.getY(i) * vRepeat);
      }
      uv.needsUpdate = true;
    };

    // Main Floor & Planked Nave Walkway with world-proportional UV tiling
    const floorW = BARN_HALF_W * 2 + 2;
    const floorD = BARN_DEPTH + 2;
    const floorGeo = new THREE.PlaneGeometry(floorW, floorD);
    scalePlaneUvs(floorGeo, floorW / 4.2, floorD / 4.2);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = BARN_CENTER_Z;
    floor.receiveShadow = true;
    floor.matrixAutoUpdate = false;
    floor.updateMatrix();
    this.scene.add(floor);

    const naveLen = BARN_MAX_Z - -17.7; // fits cleanly between south entrance and z=-18 divider wall
    const naveW = 6.64; // spans cleanly up to x=±3.32 nave fences (no floor gap)
    const naveGeo = new THREE.PlaneGeometry(naveW, naveLen);
    scalePlaneUvs(naveGeo, naveW / 2.4, naveLen / 2.4);
    const nave = new THREE.Mesh(naveGeo, woodMat);
    nave.rotation.x = -Math.PI / 2;
    nave.position.set(0, 0.015, (-17.7 + BARN_MAX_Z) / 2);
    nave.receiveShadow = true;
    nave.matrixAutoUpdate = false;
    nave.updateMatrix();
    this.scene.add(nave);

    // East Feed Mill Annex floor + central wooden mill runner
    const annexW = ANNEX_MAX_X - ANNEX_MIN_X + 0.8;
    const annexD = ANNEX_MAX_Z - ANNEX_MIN_Z + 0.8;
    const annexFloorGeo = new THREE.PlaneGeometry(annexW, annexD);
    scalePlaneUvs(annexFloorGeo, annexW / 4.2, annexD / 4.2);
    const annexFloor = new THREE.Mesh(annexFloorGeo, floorMat);
    annexFloor.rotation.x = -Math.PI / 2;
    annexFloor.position.set((ANNEX_MIN_X + ANNEX_MAX_X) / 2, 0.002, (ANNEX_MIN_Z + ANNEX_MAX_Z) / 2);
    annexFloor.receiveShadow = true;
    annexFloor.matrixAutoUpdate = false;
    annexFloor.updateMatrix();
    this.scene.add(annexFloor);

    const runnerW = 4.2;
    const runnerD = 33.0;
    const runnerGeo = new THREE.PlaneGeometry(runnerW, runnerD);
    scalePlaneUvs(runnerGeo, runnerW / 2.4, runnerD / 2.4);
    const runner = new THREE.Mesh(runnerGeo, woodMat);
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(39.1, 0.015, -10.0);
    runner.receiveShadow = true;
    runner.matrixAutoUpdate = false;
    runner.updateMatrix();
    this.scene.add(runner);

    // West Hay-Press & Root-Cellar Wing floor + central wooden runner
    const westFloorW = WEST_WING_MAX_X - WEST_WING_MIN_X + 0.8;
    const westFloorD = WEST_WING_MAX_Z - WEST_WING_MIN_Z + 0.8;
    const westFloorGeo = new THREE.PlaneGeometry(westFloorW, westFloorD);
    scalePlaneUvs(westFloorGeo, westFloorW / 4.2, westFloorD / 4.2);
    const westFloor = new THREE.Mesh(westFloorGeo, floorMat);
    westFloor.rotation.x = -Math.PI / 2;
    westFloor.position.set(
      (WEST_WING_MIN_X + WEST_WING_MAX_X) / 2,
      0.002,
      (WEST_WING_MIN_Z + WEST_WING_MAX_Z) / 2,
    );
    westFloor.receiveShadow = true;
    westFloor.matrixAutoUpdate = false;
    westFloor.updateMatrix();
    this.scene.add(westFloor);

    const westRunnerD = 31.0;
    const westRunnerGeo = new THREE.PlaneGeometry(runnerW, westRunnerD);
    scalePlaneUvs(westRunnerGeo, runnerW / 2.4, westRunnerD / 2.4);
    const westRunner = new THREE.Mesh(westRunnerGeo, woodMat);
    westRunner.rotation.x = -Math.PI / 2;
    westRunner.position.set(-38.0, 0.015, -9.0);
    westRunner.receiveShadow = true;
    westRunner.matrixAutoUpdate = false;
    westRunner.updateMatrix();
    this.scene.add(westRunner);

    // North Boar King Hall floor + central timber ceremonial aisle + low flush stone throne dais
    const bossFloorW = BOSS_HALL_MAX_X - BOSS_HALL_MIN_X + 0.8;
    const bossFloorD = BOSS_HALL_MAX_Z - BOSS_HALL_MIN_Z + 0.8;
    const bossCenterZ = (BOSS_HALL_MIN_Z + BOSS_HALL_MAX_Z) / 2;
    const bossFloorGeo = new THREE.PlaneGeometry(bossFloorW, bossFloorD);
    scalePlaneUvs(bossFloorGeo, bossFloorW / 4.2, bossFloorD / 4.2);
    const bossFloor = new THREE.Mesh(bossFloorGeo, floorMat);
    bossFloor.rotation.x = -Math.PI / 2;
    bossFloor.position.set(0, 0.003, bossCenterZ);
    bossFloor.receiveShadow = true;
    bossFloor.matrixAutoUpdate = false;
    bossFloor.updateMatrix();
    this.scene.add(bossFloor);

    const bossRunnerW = 4.6;
    const bossRunnerD = 20.5;
    const bossRunnerGeo = new THREE.PlaneGeometry(bossRunnerW, bossRunnerD);
    scalePlaneUvs(bossRunnerGeo, bossRunnerW / 2.4, bossRunnerD / 2.4);
    const bossRunner = new THREE.Mesh(bossRunnerGeo, woodMat);
    bossRunner.rotation.x = -Math.PI / 2;
    bossRunner.position.set(0, 0.015, -70.0);
    bossRunner.receiveShadow = true;
    bossRunner.matrixAutoUpdate = false;
    bossRunner.updateMatrix();
    this.scene.add(bossRunner);

    this.disposables.push(
      floorGeo,
      naveGeo,
      annexFloorGeo,
      runnerGeo,
      westFloorGeo,
      westRunnerGeo,
      bossFloorGeo,
      bossRunnerGeo,
    );

    // Static geometry batch buckets (~550 individual parts -> 16 merged draw calls!)
    const wallParts: StaticPartEntry[] = [];
    const roofWoodParts: StaticPartEntry[] = [];
    const woodParts: StaticPartEntry[] = [];
    const darkParts: StaticPartEntry[] = [];
    const crateParts: StaticPartEntry[] = [];
    const hayParts: StaticPartEntry[] = [];
    const hayBandParts: StaticPartEntry[] = [];
    const ironParts: StaticPartEntry[] = [];
    const feedParts: StaticPartEntry[] = [];
    const wainscotParts: StaticPartEntry[] = [];
    const sackParts: StaticPartEntry[] = [];
    const ropeParts: StaticPartEntry[] = [];
    const stoneParts: StaticPartEntry[] = [];
    const skylightParts: StaticPartEntry[] = [];
    const lanternGlassParts: StaticPartEntry[] = [];
    const sunbeamParts: StaticPartEntry[] = [];

    // Flush decorative stone throne dais inlay beneath the Boar King's alcove
    stoneParts.push({
      geo: createBoxWithWorldUVs(6.4, 0.055, 3.2, 1.8),
      pos: [0, 0.028, -80.4],
    });

    // Pitched Roof Deck (receiveShadow-only so interior trusses, lofts & hay cast crisp sunlight shadows)
    roofWoodParts.push(
      {
        geo: createBoxWithWorldUVs(31.8, 0.26, BARN_DEPTH + 1.8, 3.0),
        pos: [-15.2, BARN_WALL_H + 3.4, BARN_CENTER_Z],
        rot: [0, 0, 0.22],
      },
      {
        geo: createBoxWithWorldUVs(31.8, 0.26, BARN_DEPTH + 1.8, 3.0),
        pos: [15.2, BARN_WALL_H + 3.4, BARN_CENTER_Z],
        rot: [0, 0, -0.22],
      },
    );
    // North Boar King Hall pitched roof deck + ridge + sealed north gable
    const bossRoofSpanZ = BOSS_HALL_MAX_Z - BOSS_HALL_MIN_Z + 1.4;
    roofWoodParts.push(
      {
        geo: createBoxWithWorldUVs(15.2, 0.26, bossRoofSpanZ, 3.0),
        pos: [-7.2, BARN_WALL_H + 1.65, bossCenterZ],
        rot: [0, 0, 0.22],
      },
      {
        geo: createBoxWithWorldUVs(15.2, 0.26, bossRoofSpanZ, 3.0),
        pos: [7.2, BARN_WALL_H + 1.65, bossCenterZ],
        rot: [0, 0, -0.22],
      },
    );
    const bossGableShape = new THREE.Shape();
    bossGableShape.moveTo(BOSS_HALL_MIN_X - 0.3, BARN_WALL_H);
    bossGableShape.lineTo(BOSS_HALL_MAX_X + 0.3, BARN_WALL_H);
    bossGableShape.lineTo(0, BARN_WALL_H + 3.22);
    bossGableShape.closePath();
    const bossGableGeo = new THREE.ExtrudeGeometry(bossGableShape, {
      depth: 0.56,
      bevelEnabled: false,
    });
    bossGableGeo.translate(0, 0, BOSS_HALL_MIN_Z - 0.58);
    scaleExtrudeWorldUVs(bossGableGeo, 3.6);
    wallParts.push({ geo: bossGableGeo });
    darkParts.push({
      geo: createBoxWithWorldUVs(0.38, 0.4, bossRoofSpanZ, 2.5),
      pos: [0, BARN_WALL_H + 3.22, bossCenterZ],
    });

    // Seal triangular north & south gable walls cleanly up to roof ridge (prevents open sky gaps)
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-BARN_HALF_W - 0.3, BARN_WALL_H);
    gableShape.lineTo(BARN_HALF_W + 0.3, BARN_WALL_H);
    gableShape.lineTo(0, BARN_WALL_H + 6.82);
    gableShape.closePath();
    for (const gz of [BARN_MIN_Z - 0.58, BARN_MAX_Z + 0.02]) {
      const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.56, bevelEnabled: false });
      gableGeo.translate(0, 0, gz);
      scaleExtrudeWorldUVs(gableGeo, 3.6);
      wallParts.push({ geo: gableGeo });
    }
    darkParts.push({
      geo: createBoxWithWorldUVs(0.42, 0.44, BARN_DEPTH + 1.8, 2.5),
      pos: [0, BARN_WALL_H + 6.85, BARN_CENTER_Z],
    });

    // Unified structural roof trusses across both Part 1 (Main Barn) & Part 2 (Maze Wing)
    for (const z of TRUSS_Z_LINES) {
      darkParts.push({
        geo: createBoxWithWorldUVs(BARN_HALF_W * 2, 0.3, 0.3, 2.2),
        pos: [0, BARN_WALL_H - 0.15, z],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.26, 6.8, 0.26, 2.2),
        pos: [0, BARN_WALL_H + 3.3, z],
      });
      for (const side of [-1, 1]) {
        darkParts.push({
          geo: createBoxWithWorldUVs(0.2, 4.2, 0.2, 2.2),
          pos: [side * 2.1, BARN_WALL_H + 1.65, z],
          rot: [0, 0, side * 0.72],
        });
        // Perimeter timber pilasters sit cleanly ABOVE stone plinth (y=0.382..BARN_WALL_H) with zero overlap
        if (Math.abs(z + 18.0) > 0.2) {
          darkParts.push({
            geo: createBoxWithWorldUVs(0.22, BARN_WALL_H - 0.4, 0.28, 2.0),
            pos: [side * (BARN_HALF_W - 0.11), 0.385 + (BARN_WALL_H - 0.4) / 2, z],
          });
        }
      }
    }

    // North Boar King Hall timber trusses & pilasters
    for (const bz of BOSS_TRUSS_Z_LINES) {
      darkParts.push({
        geo: createBoxWithWorldUVs(BOSS_HALL_MAX_X - BOSS_HALL_MIN_X, 0.28, 0.28, 2.2),
        pos: [0, BARN_WALL_H - 0.15, bz],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.24, 3.15, 0.24, 2.2),
        pos: [0, BARN_WALL_H + 1.56, bz],
      });
      for (const side of [-1, 1]) {
        darkParts.push({
          geo: createBoxWithWorldUVs(0.18, 2.5, 0.18, 2.0),
          pos: [side * 1.4, BARN_WALL_H + 0.9, bz],
          rot: [0, 0, side * 0.74],
        });
        darkParts.push({
          geo: createBoxWithWorldUVs(0.22, BARN_WALL_H - 0.4, 0.26, 2.0),
          pos: [side * (BOSS_HALL_MAX_X - 0.11), 0.385 + (BARN_WALL_H - 0.4) / 2, bz],
        });
      }
    }

    // Timber knee-braces on main nave columns (aligned on truss grid z = 9.5, -5.5, -12.0)
    for (const pz of [9.5, -5.5, -12.0]) {
      for (const side of [-1, 1]) {
        darkParts.push({
          geo: createBoxWithWorldUVs(0.18, 1.45, 0.18, 1.6),
          pos: [side * 2.85, BARN_WALL_H - 0.78, pz],
          rot: [0, 0, side * -0.78],
        });
      }
    }

    // Overhead timber portal beams aligned to maze structural trusses
    for (const mz of [-25.5, -34.5, -43.5, -52.5]) {
      darkParts.push({
        geo: createBoxWithWorldUVs(BARN_HALF_W * 2 - 1.2, 0.26, 0.26, 2.2),
        pos: [0, 4.5, mz],
      });
    }

    // Framed 4.8m North Boss Hall Archway at z = -60.0
    wallParts.push({
      geo: createBoxWithWorldUVs(4.8, BARN_WALL_H - 3.8, 0.6, 3.6),
      pos: [0, 3.8 + (BARN_WALL_H - 3.8) / 2, BARN_MIN_Z],
    });
    darkParts.push({
      geo: createBoxWithWorldUVs(5.3, 0.28, 0.78, 2.0),
      pos: [0, 3.74, BARN_MIN_Z],
    });
    for (const side of [-1, 1]) {
      stoneParts.push({
        geo: createBoxWithWorldUVs(0.46, 0.92, 0.78, 1.4),
        pos: [side * 2.44, 0.46, BARN_MIN_Z],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.32, 2.7, 0.72, 2.0),
        pos: [side * 2.44, 0.92 + 1.35, BARN_MIN_Z],
      });
    }

    // Archway lintels, timber headers, and non-overlapping stone jamb plinths at z = -18.0 divider
    for (const ax of [-18.0, 0.0, 18.0]) {
      wallParts.push({
        geo: createBoxWithWorldUVs(4.2, BARN_WALL_H - 3.6, 0.6, 3.6),
        pos: [ax, 3.6 + (BARN_WALL_H - 3.6) / 2, -18.0],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(4.6, 0.24, 0.76, 2.0),
        pos: [ax, 3.56, -18.0],
      });
      for (const side of [-1, 1]) {
        stoneParts.push({
          geo: createBoxWithWorldUVs(0.42, 0.85, 0.76, 1.4),
          pos: [ax + side * 2.16, 0.425, -18.0],
        });
        // Timber jamb sits cleanly above stone plinth (y = 0.852 .. 3.44)
        darkParts.push({
          geo: createBoxWithWorldUVs(0.28, 2.58, 0.7, 2.0),
          pos: [ax + side * 2.16, 0.855 + 1.29, -18.0],
        });
      }
    }

    // =========================================================================
    // EAST FEED MILL & BARREL ANNEX STRUCTURE (Shed Roof, Rafters & 2 Archways)
    // =========================================================================
    const annexSpanX = ANNEX_MAX_X - ANNEX_MIN_X + 0.8;
    const annexCenterZ = (ANNEX_MIN_Z + ANNEX_MAX_Z) / 2;
    const annexSpanZ = ANNEX_MAX_Z - ANNEX_MIN_Z + 1.0;
    const annexCenterX = (ANNEX_MIN_X + ANNEX_MAX_X) / 2;
    const annexPitch = -0.048;
    roofWoodParts.push({
      geo: createBoxWithWorldUVs(annexSpanX + 0.6, 0.24, annexSpanZ, 3.0),
      pos: [annexCenterX, 5.48, annexCenterZ],
      rot: [0, 0, annexPitch],
    });
    // Seal sloped shed-roof gable edges flush above the north (z=-28) and south (z=+8) walls
    for (const gz of [ANNEX_MIN_Z, ANNEX_MAX_Z]) {
      wallParts.push({
        geo: createBoxWithWorldUVs(annexSpanX, 0.72, 0.56, 3.6),
        pos: [annexCenterX, 5.26, gz],
        rot: [0, 0, annexPitch],
      });
    }
    // West frieze cap bridging the main-barn east wall (5.8m) up to the annex high eave
    wallParts.push({
      geo: createBoxWithWorldUVs(0.6, 0.48, ANNEX_MAX_Z - ANNEX_MIN_Z + 0.6, 3.6),
      pos: [BARN_HALF_W + 0.3, 5.84, annexCenterZ],
    });
    for (const az of ANNEX_TRUSS_Z_LINES) {
      darkParts.push({
        geo: createBoxWithWorldUVs(annexSpanX - 0.6, 0.22, 0.26, 2.2),
        pos: [annexCenterX, 4.78, az],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.22, 4.5, 0.24, 2.0),
        pos: [ANNEX_MAX_X - 0.11, 0.385 + 2.25, az],
      });
    }
    // Framed 4.2m East-Wall Archways leading into East Mill Annex (z=+1.0 and z=-25.5)
    for (const gz of [ANNEX_SOUTH_GATE_Z, ANNEX_NORTH_GATE_Z]) {
      wallParts.push({
        geo: createBoxWithWorldUVs(0.6, BARN_WALL_H - 3.6, 4.2, 3.6),
        pos: [BARN_HALF_W + 0.3, 3.6 + (BARN_WALL_H - 3.6) / 2, gz],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.76, 0.24, 4.6, 2.0),
        pos: [BARN_HALF_W + 0.3, 3.56, gz],
      });
      for (const side of [-1, 1]) {
        stoneParts.push({
          geo: createBoxWithWorldUVs(0.76, 0.85, 0.42, 1.4),
          pos: [BARN_HALF_W + 0.3, 0.425, gz + side * 2.16],
        });
        darkParts.push({
          geo: createBoxWithWorldUVs(0.7, 2.58, 0.28, 2.0),
          pos: [BARN_HALF_W + 0.3, 0.855 + 1.29, gz + side * 2.16],
        });
      }
    }

    // =========================================================================
    // WEST HAY-PRESS & ROOT-CELLAR WING STRUCTURE (Shed Roof, Rafters & 2 Archways)
    // =========================================================================
    const westSpanX = WEST_WING_MAX_X - WEST_WING_MIN_X + 0.8;
    const westCenterZ = (WEST_WING_MIN_Z + WEST_WING_MAX_Z) / 2;
    const westSpanZ = WEST_WING_MAX_Z - WEST_WING_MIN_Z + 1.0;
    const westCenterX = (WEST_WING_MIN_X + WEST_WING_MAX_X) / 2;
    const westPitch = 0.048;
    roofWoodParts.push({
      geo: createBoxWithWorldUVs(westSpanX + 0.6, 0.24, westSpanZ, 3.0),
      pos: [westCenterX, 5.48, westCenterZ],
      rot: [0, 0, westPitch],
    });
    for (const gz of [WEST_WING_MIN_Z, WEST_WING_MAX_Z]) {
      wallParts.push({
        geo: createBoxWithWorldUVs(westSpanX, 0.72, 0.56, 3.6),
        pos: [westCenterX, 5.26, gz],
        rot: [0, 0, westPitch],
      });
    }
    wallParts.push({
      geo: createBoxWithWorldUVs(0.6, 0.48, WEST_WING_MAX_Z - WEST_WING_MIN_Z + 0.6, 3.6),
      pos: [-BARN_HALF_W - 0.3, 5.84, westCenterZ],
    });
    for (const wz of WEST_WING_TRUSS_Z_LINES) {
      darkParts.push({
        geo: createBoxWithWorldUVs(westSpanX - 0.6, 0.22, 0.26, 2.2),
        pos: [westCenterX, 4.78, wz],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.22, 4.5, 0.24, 2.0),
        pos: [WEST_WING_MIN_X + 0.11, 0.385 + 2.25, wz],
      });
    }
    // Framed 4.2m West-Wall Archways leading into West Hay-Press Wing (z=+1.0 and z=-22.2)
    for (const gz of [WEST_SOUTH_GATE_Z, WEST_NORTH_GATE_Z]) {
      wallParts.push({
        geo: createBoxWithWorldUVs(0.6, BARN_WALL_H - 3.6, 4.2, 3.6),
        pos: [-BARN_HALF_W - 0.3, 3.6 + (BARN_WALL_H - 3.6) / 2, gz],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.76, 0.24, 4.6, 2.0),
        pos: [-BARN_HALF_W - 0.3, 3.56, gz],
      });
      for (const side of [-1, 1]) {
        stoneParts.push({
          geo: createBoxWithWorldUVs(0.76, 0.85, 0.42, 1.4),
          pos: [-BARN_HALF_W - 0.3, 0.425, gz + side * 2.16],
        });
        darkParts.push({
          geo: createBoxWithWorldUVs(0.7, 2.58, 0.28, 2.0),
          pos: [-BARN_HALF_W - 0.3, 0.855 + 1.29, gz + side * 2.16],
        });
      }
    }

    // Partition wall wainscot & stone base uniting Part 1 & Part 2 cleanly around the 3 archways
    for (const seg of [
      [-29.9, -20.38],
      [-15.62, -2.38],
      [2.38, 15.62],
      [20.38, 29.9],
    ] as Array<[number, number]>) {
      const segW = seg[1] - seg[0];
      const segCx = (seg[0] + seg[1]) / 2;
      for (const sideZ of [-17.66, -18.34]) {
        stoneParts.push({
          geo: createBoxWithWorldUVs(segW, 0.38, 0.08, 2.2),
          pos: [segCx, 0.19, sideZ],
        });
        wainscotParts.push({
          geo: createBoxWithWorldUVs(segW, 0.82, 0.06, 2.2),
          pos: [segCx, 0.385 + 0.41, sideZ],
        });
      }
    }

    // =========================================================================
    // WALKABLE 2ND-FLOOR HAYLOFT (Balcony + Compact West Alcove) & STAIRCASE
    // =========================================================================
    const mainLoftW = LOFT_MAIN_BOUNDS.maxX - LOFT_MAIN_BOUNDS.minX;
    const mainLoftD = LOFT_MAIN_BOUNDS.maxZ - LOFT_MAIN_BOUNDS.minZ;
    woodParts.push({
      geo: createBoxWithWorldUVs(mainLoftW, 0.24, mainLoftD, 2.4),
      pos: [
        (LOFT_MAIN_BOUNDS.minX + LOFT_MAIN_BOUNDS.maxX) / 2,
        LOFT_Y - 0.12,
        (LOFT_MAIN_BOUNDS.minZ + LOFT_MAIN_BOUNDS.maxZ) / 2,
      ],
    });
    const alcoveW = LOFT_WEST_ALCOVE.maxX - LOFT_WEST_ALCOVE.minX;
    const alcoveD = LOFT_WEST_ALCOVE.maxZ - LOFT_WEST_ALCOVE.minZ;
    woodParts.push({
      geo: createBoxWithWorldUVs(alcoveW, 0.24, alcoveD, 2.4),
      pos: [
        (LOFT_WEST_ALCOVE.minX + LOFT_WEST_ALCOVE.maxX) / 2,
        LOFT_Y - 0.12,
        (LOFT_WEST_ALCOVE.minZ + LOFT_WEST_ALCOVE.maxZ) / 2,
      ],
    });

    // Support stringers strictly below slab bottom (top = 3.155 < slab bottom 3.16)
    darkParts.push({
      geo: createBoxWithWorldUVs(mainLoftW - 0.2, 0.22, 0.26, 2.0),
      pos: [0, LOFT_Y - 0.35, -12.0],
    });
    darkParts.push({
      geo: createBoxWithWorldUVs(alcoveW - 0.1, 0.22, 0.26, 2.0),
      pos: [(LOFT_WEST_ALCOVE.minX + LOFT_WEST_ALCOVE.maxX) / 2, LOFT_Y - 0.35, -13.3],
    });

    // 2nd-floor timber guardrails (butt cleanly into stair top newel posts without overlapping)
    const addLoftRailX = (
      x1: number,
      x2: number,
      rz: number,
      skipPostNearX: number[] = [],
    ) => {
      const len = Math.max(0.1, x2 - x1);
      const rcx = (x1 + x2) / 2;
      for (const ry of [LOFT_Y + 0.48, LOFT_Y + 0.96]) {
        darkParts.push({
          geo: createBoxWithWorldUVs(len, 0.11, 0.11, 2.0),
          pos: [rcx, ry, rz],
        });
      }
      const nPosts = Math.max(2, Math.round(len / 1.8) + 1);
      for (let i = 0; i < nPosts; i++) {
        const px = x1 + (i / (nPosts - 1)) * len;
        if (Math.abs(Math.abs(px) - 3.4) < 0.25 && Math.abs(rz + 12.0) < 0.25) continue;
        if (skipPostNearX.some((sx) => Math.abs(px - sx) < 0.18)) continue;
        darkParts.push({
          geo: createBoxWithWorldUVs(0.12, 1.04, 0.12, 1.8),
          pos: [px, LOFT_Y + 0.52, rz],
        });
      }
    };
    const addLoftRailZ = (rx: number, z1: number, z2: number) => {
      const len = z2 - z1;
      const rcz = (z1 + z2) / 2;
      for (const ry of [LOFT_Y + 0.48, LOFT_Y + 0.96]) {
        darkParts.push({
          geo: createBoxWithWorldUVs(0.11, 0.11, len, 2.0),
          pos: [rx, ry, rcz],
        });
      }
      const nPosts = Math.max(2, Math.round(len / 1.8) + 1);
      for (let i = 0; i < nPosts; i++) {
        const pz = z1 + (i / (nPosts - 1)) * len;
        darkParts.push({
          geo: createBoxWithWorldUVs(0.12, 1.04, 0.12, 1.8),
          pos: [rx, LOFT_Y + 0.52, pz],
        });
      }
    };
    addLoftRailX(LOFT_MAIN_BOUNDS.minX, STAIR_BOUNDS.minX, -11.96, [STAIR_BOUNDS.minX]);
    addLoftRailX(STAIR_BOUNDS.maxX, LOFT_MAIN_BOUNDS.maxX, -11.96, [STAIR_BOUNDS.maxX]);
    addLoftRailZ(LOFT_MAIN_BOUNDS.maxX - 0.06, -17.65, -12.0);
    addLoftRailX(LOFT_WEST_ALCOVE.minX, LOFT_WEST_ALCOVE.maxX, -13.26);
    addLoftRailZ(LOFT_WEST_ALCOVE.minX + 0.06, -17.65, -13.26);
    addLoftRailZ(LOFT_MAIN_BOUNDS.minX + 0.06, -13.2, -12.0);

    // Architectural Closed-Stringer Wooden Staircase climbing north from (z=-6.0, y=0) to 2nd floor
    const mainStairParts = buildStaircaseParts({
      minX: STAIR_BOUNDS.minX,
      maxX: STAIR_BOUNDS.maxX,
      startZ: STAIR_BOUNDS.startZ,
      topZ: STAIR_BOUNDS.topZ,
      topY: LOFT_Y,
      treadCount: 14,
      leftRail: true,
      rightRail: true,
      lanternSide: 'right',
    });
    woodParts.push(...mainStairParts.wood);
    darkParts.push(...mainStairParts.darkTimber);
    wainscotParts.push(...mainStairParts.wainscot);
    ironParts.push(...mainStairParts.iron);
    lanternGlassParts.push(...mainStairParts.glass);

    // =========================================================================
    // TINY 2ND-FLOOR HIDEOUT IN NORTH-EAST CORNER OF MAZE WING (MAZE_LOFT)
    // =========================================================================
    const mLoftW = MAZE_LOFT_BOUNDS.maxX - MAZE_LOFT_BOUNDS.minX;
    const mLoftD = MAZE_LOFT_BOUNDS.maxZ - MAZE_LOFT_BOUNDS.minZ;
    woodParts.push({
      geo: createBoxWithWorldUVs(mLoftW + 0.2, 0.22, mLoftD, 2.2),
      pos: [
        (MAZE_LOFT_BOUNDS.minX + MAZE_LOFT_BOUNDS.maxX) / 2 + 0.1,
        MAZE_LOFT_Y - 0.11,
        (MAZE_LOFT_BOUNDS.minZ + MAZE_LOFT_BOUNDS.maxZ) / 2,
      ],
    });
    // Under-slab support beams (strictly below y = MAZE_LOFT_Y - 0.22 = 2.88)
    darkParts.push(
      {
        geo: createBoxWithWorldUVs(mLoftW - 0.1, 0.22, 0.24, 1.8),
        pos: [(MAZE_LOFT_BOUNDS.minX + MAZE_LOFT_BOUNDS.maxX) / 2, MAZE_LOFT_Y - 0.34, -54.96],
      },
      {
        geo: createBoxWithWorldUVs(0.24, 0.22, mLoftD - 0.1, 1.8),
        pos: [MAZE_LOFT_BOUNDS.minX + 0.14, MAZE_LOFT_Y - 0.34, (MAZE_LOFT_BOUNDS.minZ + MAZE_LOFT_BOUNDS.maxZ) / 2],
      },
    );
    // Tiny maze-loft guardrails along south edge (left of stairs) and west edge
    const addMazeLoftRailX = (
      x1: number,
      x2: number,
      rz: number,
      skipPostNearX: number[] = [],
    ) => {
      const len = Math.max(0.1, x2 - x1);
      const rcx = (x1 + x2) / 2;
      for (const ry of [MAZE_LOFT_Y + 0.45, MAZE_LOFT_Y + 0.92]) {
        darkParts.push({ geo: createBoxWithWorldUVs(len, 0.1, 0.1, 1.8), pos: [rcx, ry, rz] });
      }
      const nP = Math.max(2, Math.round(len / 1.5) + 1);
      for (let i = 0; i < nP; i++) {
        const px = x1 + (i / (nP - 1)) * len;
        if (skipPostNearX.some((sx) => Math.abs(px - sx) < 0.18)) continue;
        darkParts.push({
          geo: createBoxWithWorldUVs(0.11, 1.0, 0.11, 1.6),
          pos: [px, MAZE_LOFT_Y + 0.5, rz],
        });
      }
    };
    addMazeLoftRailX(MAZE_LOFT_BOUNDS.minX + 0.08, MAZE_STAIR_BOUNDS.minX, -54.86, [
      MAZE_STAIR_BOUNDS.minX,
    ]);
    for (const ry of [MAZE_LOFT_Y + 0.45, MAZE_LOFT_Y + 0.92]) {
      darkParts.push({
        geo: createBoxWithWorldUVs(0.1, 0.1, mLoftD - 0.16, 1.8),
        pos: [MAZE_LOFT_BOUNDS.minX + 0.08, ry, (MAZE_LOFT_BOUNDS.minZ + MAZE_LOFT_BOUNDS.maxZ) / 2],
      });
    }
    for (let i = 0; i < 4; i++) {
      darkParts.push({
        geo: createBoxWithWorldUVs(0.11, 1.0, 0.11, 1.6),
        pos: [MAZE_LOFT_BOUNDS.minX + 0.08, MAZE_LOFT_Y + 0.5, MAZE_LOFT_BOUNDS.minZ + 0.12 + (i / 3) * (mLoftD - 0.24)],
      });
    }
    // Compact craftsman stair rising north flush against east wall wainscot (x = 28.2..29.7 -> ledger to 29.90)
    const mazeStairParts = buildStaircaseParts({
      minX: MAZE_STAIR_BOUNDS.minX,
      maxX: MAZE_STAIR_BOUNDS.maxX,
      startZ: MAZE_STAIR_BOUNDS.startZ,
      topZ: MAZE_STAIR_BOUNDS.topZ,
      topY: MAZE_LOFT_Y,
      treadCount: 12,
      leftRail: true,
      rightRail: false,
      lanternSide: 'left',
      eastWallLedgerMaxX: BARN_HALF_W - 0.1,
    });
    woodParts.push(...mazeStairParts.wood);
    darkParts.push(...mazeStairParts.darkTimber);
    wainscotParts.push(...mazeStairParts.wainscot);
    ironParts.push(...mazeStairParts.iron);
    lanternGlassParts.push(...mazeStairParts.glass);

    // South perimeter Stone foundation plinth + Timber wainscot split cleanly around the double main doors ([-2.38, +2.38])
    for (const segX of [
      [-BARN_HALF_W + 0.1, -2.38],
      [2.38, BARN_HALF_W - 0.1],
    ] as Array<[number, number]>) {
      const segW = segX[1] - segX[0];
      const segCx = (segX[0] + segX[1]) / 2;
      stoneParts.push({
        geo: createBoxWithWorldUVs(segW, 0.38, 0.12, 2.2),
        pos: [segCx, 0.19, BARN_MAX_Z - 0.06],
      });
      wainscotParts.push({
        geo: createBoxWithWorldUVs(segW, 0.82, 0.08, 2.2),
        pos: [segCx, 0.385 + 0.41, BARN_MAX_Z - 0.06],
      });
    }
    // North perimeter plinth & wainscot split around the Boss Hall archway ([-2.4, +2.4])
    for (const segX of [
      [-BARN_HALF_W + 0.1, -2.55],
      [2.55, BARN_HALF_W - 0.1],
    ] as Array<[number, number]>) {
      const segW = segX[1] - segX[0];
      const segCx = (segX[0] + segX[1]) / 2;
      stoneParts.push({
        geo: createBoxWithWorldUVs(segW, 0.38, 0.12, 2.2),
        pos: [segCx, 0.19, BARN_MIN_Z + 0.06],
      });
      wainscotParts.push({
        geo: createBoxWithWorldUVs(segW, 0.82, 0.08, 2.2),
        pos: [segCx, 0.385 + 0.41, BARN_MIN_Z + 0.06],
      });
    }
    // Boss Hall interior perimeter stone plinth + wainscot
    stoneParts.push({
      geo: createBoxWithWorldUVs(BOSS_HALL_MAX_X - BOSS_HALL_MIN_X - 0.2, 0.38, 0.12, 2.2),
      pos: [0, 0.19, BOSS_HALL_MIN_Z + 0.06],
    });
    wainscotParts.push({
      geo: createBoxWithWorldUVs(BOSS_HALL_MAX_X - BOSS_HALL_MIN_X - 0.2, 0.82, 0.08, 2.2),
      pos: [0, 0.385 + 0.41, BOSS_HALL_MIN_Z + 0.06],
    });
    for (const bxSide of [BOSS_HALL_MIN_X + 0.06, BOSS_HALL_MAX_X - 0.06]) {
      stoneParts.push({
        geo: createBoxWithWorldUVs(0.12, 0.38, BOSS_HALL_MAX_Z - BOSS_HALL_MIN_Z - 0.2, 2.2),
        pos: [bxSide, 0.19, bossCenterZ],
      });
      wainscotParts.push({
        geo: createBoxWithWorldUVs(0.08, 0.82, BOSS_HALL_MAX_Z - BOSS_HALL_MIN_Z - 0.2, 2.2),
        pos: [bxSide, 0.385 + 0.41, bossCenterZ],
      });
    }
    for (const segX of [
      [BOSS_HALL_MIN_X + 0.1, -2.55],
      [2.55, BOSS_HALL_MAX_X - 0.1],
    ] as Array<[number, number]>) {
      const segW = segX[1] - segX[0];
      const segCx = (segX[0] + segX[1]) / 2;
      stoneParts.push({
        geo: createBoxWithWorldUVs(segW, 0.38, 0.12, 2.2),
        pos: [segCx, 0.19, BOSS_HALL_MAX_Z - 0.06],
      });
      wainscotParts.push({
        geo: createBoxWithWorldUVs(segW, 0.82, 0.08, 2.2),
        pos: [segCx, 0.385 + 0.41, BOSS_HALL_MAX_Z - 0.06],
      });
    }
    // West Perimeter plinth & wainscot split around the two West Wing Archways
    for (const segZ of [
      [3.38, BARN_MAX_Z - 0.12],
      [-19.82, -1.38],
      [BARN_MIN_Z + 0.12, -24.58],
    ] as Array<[number, number]>) {
      const segLen = segZ[1] - segZ[0];
      const segCz = (segZ[0] + segZ[1]) / 2;
      stoneParts.push({
        geo: createBoxWithWorldUVs(0.12, 0.38, segLen, 2.2),
        pos: [-BARN_HALF_W + 0.06, 0.19, segCz],
      });
      wainscotParts.push({
        geo: createBoxWithWorldUVs(0.08, 0.82, segLen, 2.2),
        pos: [-BARN_HALF_W + 0.06, 0.385 + 0.41, segCz],
      });
    }
    // East Perimeter plinth & wainscot split around the two East Annex Archways
    for (const segZ of [
      [3.38, BARN_MAX_Z - 0.12],
      [-23.12, -1.38],
      [BARN_MIN_Z + 0.12, -27.88],
    ] as Array<[number, number]>) {
      const segLen = segZ[1] - segZ[0];
      const segCz = (segZ[0] + segZ[1]) / 2;
      stoneParts.push({
        geo: createBoxWithWorldUVs(0.12, 0.38, segLen, 2.2),
        pos: [BARN_HALF_W - 0.06, 0.19, segCz],
      });
      wainscotParts.push({
        geo: createBoxWithWorldUVs(0.08, 0.82, segLen, 2.2),
        pos: [BARN_HALF_W - 0.06, 0.385 + 0.41, segCz],
      });
    }
    // East Annex inner plinth & wainscot (east wall, north/south walls, and west pier)
    stoneParts.push({
      geo: createBoxWithWorldUVs(0.12, 0.38, ANNEX_MAX_Z - ANNEX_MIN_Z - 0.2, 2.2),
      pos: [ANNEX_MAX_X - 0.06, 0.19, (ANNEX_MIN_Z + ANNEX_MAX_Z) / 2],
    });
    wainscotParts.push({
      geo: createBoxWithWorldUVs(0.08, 0.82, ANNEX_MAX_Z - ANNEX_MIN_Z - 0.2, 2.2),
      pos: [ANNEX_MAX_X - 0.06, 0.385 + 0.41, (ANNEX_MIN_Z + ANNEX_MAX_Z) / 2],
    });
    for (const az of [ANNEX_MIN_Z + 0.06, ANNEX_MAX_Z - 0.06]) {
      stoneParts.push({
        geo: createBoxWithWorldUVs(ANNEX_MAX_X - ANNEX_MIN_X - 0.8, 0.38, 0.12, 2.2),
        pos: [(ANNEX_MIN_X + ANNEX_MAX_X) / 2 + 0.2, 0.19, az],
      });
      wainscotParts.push({
        geo: createBoxWithWorldUVs(ANNEX_MAX_X - ANNEX_MIN_X - 0.8, 0.82, 0.08, 2.2),
        pos: [(ANNEX_MIN_X + ANNEX_MAX_X) / 2 + 0.2, 0.385 + 0.41, az],
      });
    }
    stoneParts.push({
      geo: createBoxWithWorldUVs(0.12, 0.38, 21.7, 2.2),
      pos: [ANNEX_MIN_X + 0.66, 0.19, -12.25],
    });
    wainscotParts.push({
      geo: createBoxWithWorldUVs(0.08, 0.82, 21.7, 2.2),
      pos: [ANNEX_MIN_X + 0.66, 0.385 + 0.41, -12.25],
    });

    // West Wing inner plinth & wainscot (west wall, north/south walls, and east pier)
    stoneParts.push({
      geo: createBoxWithWorldUVs(0.12, 0.38, WEST_WING_MAX_Z - WEST_WING_MIN_Z - 0.2, 2.2),
      pos: [WEST_WING_MIN_X + 0.06, 0.19, (WEST_WING_MIN_Z + WEST_WING_MAX_Z) / 2],
    });
    wainscotParts.push({
      geo: createBoxWithWorldUVs(0.08, 0.82, WEST_WING_MAX_Z - WEST_WING_MIN_Z - 0.2, 2.2),
      pos: [WEST_WING_MIN_X + 0.06, 0.385 + 0.41, (WEST_WING_MIN_Z + WEST_WING_MAX_Z) / 2],
    });
    for (const wz of [WEST_WING_MIN_Z + 0.06, WEST_WING_MAX_Z - 0.06]) {
      stoneParts.push({
        geo: createBoxWithWorldUVs(WEST_WING_MAX_X - WEST_WING_MIN_X - 0.8, 0.38, 0.12, 2.2),
        pos: [(WEST_WING_MIN_X + WEST_WING_MAX_X) / 2 - 0.2, 0.19, wz],
      });
      wainscotParts.push({
        geo: createBoxWithWorldUVs(WEST_WING_MAX_X - WEST_WING_MIN_X - 0.8, 0.82, 0.08, 2.2),
        pos: [(WEST_WING_MIN_X + WEST_WING_MAX_X) / 2 - 0.2, 0.385 + 0.41, wz],
      });
    }
    stoneParts.push({
      geo: createBoxWithWorldUVs(0.12, 0.38, 18.4, 2.2),
      pos: [WEST_WING_MAX_X - 0.66, 0.19, -10.6],
    });
    wainscotParts.push({
      geo: createBoxWithWorldUVs(0.08, 0.82, 18.4, 2.2),
      pos: [WEST_WING_MAX_X - 0.66, 0.385 + 0.41, -10.6],
    });

    // Double wooden entrance doors (proud layering, zero coplanar face overlap or center slit)
    const dz = BARN_MAX_Z - 0.05;
    for (const side of [-1, 1]) {
      woodParts.push({
        geo: createBoxWithWorldUVs(2.3, 4.0, 0.1, 2.0),
        pos: [side * 1.18, 2.0, dz],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.15, 3.65, 0.03, 1.8),
        pos: [side * 1.18, 2.0, dz - 0.066],
        rot: [0, 0, side * 0.46],
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(0.18, 4.05, 0.18, 2.0),
        pos: [side * 2.36, 2.025, dz - 0.02],
      });
      for (const hy of [0.75, 3.2]) {
        ironParts.push({
          geo: createBoxWithWorldUVs(0.62, 0.09, 0.025, 0.8),
          pos: [side * 1.94, hy, dz - 0.088],
        });
      }
    }
    darkParts.push({
      geo: createBoxWithWorldUVs(0.14, 4.0, 0.13, 2.0),
      pos: [0, 2.0, dz - 0.012],
    });
    darkParts.push({
      geo: createBoxWithWorldUVs(5.0, 0.26, 0.18, 2.0),
      pos: [0, 4.12, dz - 0.02],
    });

    // Clerestory windows centered in bay midpoints + soft east sunbeams
    const addWindow = (x: number, y: number, z: number, ry: number) => {
      _tmpVec.set(x, y, z);
      _tmpEuler.set(0, ry, 0, 'YXZ');
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpMat.compose(_tmpVec, _tmpQuat, _tmpScaleOne);
      const mBase = _tmpMat.clone();
      skylightParts.push({ geo: new THREE.PlaneGeometry(2.3, 1.25), matrix: mBase.clone() });
      darkParts.push({
        geo: createBoxWithWorldUVs(2.48, 0.12, 0.12, 1.6),
        matrix: mBase.clone().multiply(_tmpMat2.makeTranslation(0, 0.62, 0)),
      });
      darkParts.push({
        geo: createBoxWithWorldUVs(2.48, 0.12, 0.12, 1.6),
        matrix: mBase.clone().multiply(_tmpMat2.makeTranslation(0, -0.62, 0)),
      });
      darkParts.push({ geo: createBoxWithWorldUVs(0.12, 1.34, 0.12, 1.6), matrix: mBase });
    };
    addWindow(0, 5.0, BOSS_HALL_MIN_Z + 0.06, 0);
    for (const bwz of BOSS_WINDOW_Z_LINES) {
      addWindow(BOSS_HALL_MIN_X + 0.06, 4.5, bwz, Math.PI / 2);
      addWindow(BOSS_HALL_MAX_X - 0.06, 4.5, bwz, -Math.PI / 2);
      const bossBeamMatrix = new THREE.Matrix4()
        .makeTranslation(BOSS_HALL_MAX_X - 2.15, 2.72, bwz)
        .multiply(_tmpMat2.makeRotationZ(-0.78))
        .multiply(_tmpMat.makeRotationY(Math.PI / 2));
      sunbeamParts.push({
        geo: new THREE.PlaneGeometry(2.15, 5.0),
        matrix: bossBeamMatrix,
      });
    }
    for (const wz of WINDOW_Z_LINES) {
      // Skip west windows where the West Wing attaches (-26..+8)
      if (wz > WEST_WING_MAX_Z + 1.5 || wz < WEST_WING_MIN_Z - 1.5) {
        addWindow(-BARN_HALF_W + 0.06, 4.5, wz, Math.PI / 2);
      }
      // Skip east windows where the East Annex attaches (-28..+8)
      if (wz > ANNEX_MAX_Z + 1.5 || wz < ANNEX_MIN_Z - 1.5) {
        addWindow(BARN_HALF_W - 0.06, 4.5, wz, -Math.PI / 2);
      }
      if (wz > ANNEX_MAX_Z + 1.5) {
        const beamMatrix = new THREE.Matrix4()
          .makeTranslation(27.85, 2.72, wz)
          .multiply(_tmpMat2.makeRotationZ(-0.78))
          .multiply(_tmpMat.makeRotationY(Math.PI / 2));
        sunbeamParts.push({
          geo: new THREE.PlaneGeometry(2.15, 5.0),
          matrix: beamMatrix,
        });
      }
    }
    // East Annex outer windows + warm slanting sunbeams
    for (const az of [2.5, -5.0, -14.0, -22.5]) {
      addWindow(ANNEX_MAX_X - 0.06, 3.85, az, -Math.PI / 2);
      const annexBeam = new THREE.Matrix4()
        .makeTranslation(ANNEX_MAX_X - 2.1, 2.25, az)
        .multiply(_tmpMat2.makeRotationZ(-0.78))
        .multiply(_tmpMat.makeRotationY(Math.PI / 2));
      sunbeamParts.push({
        geo: new THREE.PlaneGeometry(2.0, 4.4),
        matrix: annexBeam,
      });
    }
    // West Wing outer windows
    for (const wz of [2.5, -5.0, -13.0, -21.0]) {
      addWindow(WEST_WING_MIN_X + 0.06, 3.85, wz, Math.PI / 2);
    }

    // Hanging lanterns with rods reaching cleanly up to truss tie-beams or maze portal beams
    for (const lp of this.blueprint.lanternPositions) {
      const beamY = lp.z < -20 ? 4.52 : 6.35;
      const lParts = buildLanternParts(lp.x, lp.y, lp.z, beamY);
      ironParts.push(...lParts.iron);
      lanternGlassParts.push(...lParts.glass);
    }
    for (const alp of this.blueprint.annexLanternPositions) {
      const lParts = buildLanternParts(alp.x, alp.y, alp.z, 4.78);
      ironParts.push(...lParts.iron);
      lanternGlassParts.push(...lParts.glass);
    }
    for (const wlp of this.blueprint.westLanternPositions) {
      const lParts = buildLanternParts(wlp.x, wlp.y, wlp.z, 4.78);
      ironParts.push(...lParts.iron);
      lanternGlassParts.push(...lParts.glass);
    }
    for (const blp of this.blueprint.bossLanternPositions) {
      const lParts = buildLanternParts(blp.x, blp.y, blp.z, BARN_WALL_H - 0.15);
      ironParts.push(...lParts.iron);
      lanternGlassParts.push(...lParts.glass);
    }

    // Global deduplication set for fence posts so no two posts can ever overlap
    const placedPostKeys = new Set<string>();

    // Obstacles merged by material with world-scaled UVs
    for (const obs of this.blueprint.obstacles) {
      if (obs.id === 'stair-under-block' || obs.id === 'maze-stair-under-block') continue;
      const w = obs.maxX - obs.minX;
      const d = obs.maxZ - obs.minZ;
      const cx = (obs.minX + obs.maxX) / 2;
      const cz = (obs.minZ + obs.maxZ) / 2;
      const baseY = obs.floor === 'loft' ? LOFT_Y : obs.floor === 'maze_loft' ? MAZE_LOFT_Y : 0;

      if (obs.kind === 'wall') {
        wallParts.push({
          geo: createBoxWithWorldUVs(w, obs.height, d, 3.6),
          pos: [cx, obs.height / 2, cz],
        });
      } else if (obs.kind === 'post') {
        darkParts.push({
          geo: createBoxWithWorldUVs(w, obs.height, d, 2.0),
          pos: [cx, obs.height / 2, cz],
        });
        ironParts.push({
          geo: createBoxWithWorldUVs(w + 0.08, 0.24, d + 0.08, 0.8),
          pos: [cx, 0.12, cz],
        });
        if (obs.id.startsWith('boss-pillar-')) {
          for (const bandY of [1.45, 3.1]) {
            ironParts.push({
              geo: createBoxWithWorldUVs(w + 0.07, 0.16, d + 0.07, 0.8),
              pos: [cx, bandY, cz],
            });
          }
        }
        placedPostKeys.add(`${Math.round(cx * 5)}:${Math.round(cz * 5)}`);
      } else if (obs.kind === 'fence') {
        const horizontal = w > d;
        const length = Math.max(0.4, Math.max(w, d));
        const railLen = Math.max(0.25, length - 0.14);

        for (const ry of [0.34, 0.72, 1.12]) {
          woodParts.push({
            geo: horizontal
              ? createBoxWithWorldUVs(railLen, 0.11, 0.08, 2.0)
              : createBoxWithWorldUVs(0.08, 0.11, railLen, 2.0),
            pos: [cx, ry, cz],
          });
        }
        const postCount = Math.max(2, Math.round(length / 2.4) + 1);
        for (let p = 0; p < postCount; p++) {
          const t = postCount === 1 ? 0 : p / (postCount - 1) - 0.5;
          const px = horizontal ? t * (length - 0.22) : 0;
          const pz = horizontal ? 0 : t * (length - 0.22);
          const worldPx = cx + px;
          const worldPz = cz + pz;
          if (
            worldPx < WEST_WING_MIN_X + 0.28 ||
            worldPx > ANNEX_MAX_X - 0.28 ||
            worldPz > BARN_MAX_Z - 0.28 ||
            Math.abs(worldPz + 18.0) < 0.42
          ) {
            continue;
          }
          const pKey = `${Math.round(worldPx * 4)}:${Math.round(worldPz * 4)}`;
          if (placedPostKeys.has(pKey)) continue;
          placedPostKeys.add(pKey);
          darkParts.push({
            geo: createBoxWithWorldUVs(0.18, obs.height, 0.18, 1.8),
            pos: [worldPx, obs.height / 2, worldPz],
          });
        }
      } else if (obs.kind === 'hay') {
        const isTallMaze = obs.height >= 1.9;
        const isWideX = w >= d;
        if (isTallMaze) {
          const tier1H = obs.height * 0.36;
          const tier2H = obs.height * 0.34;
          const tier3H = obs.height * 0.3;
          hayBandParts.push({
            geo: createBoxWithWorldUVs(w, tier1H, d, 1.7),
            pos: [cx, baseY + tier1H / 2, cz],
          });
          hayParts.push({
            geo: createBoxWithWorldUVs(w * 0.97, tier2H, d * 0.97, 1.65),
            pos: [cx, baseY + tier1H + tier2H / 2, cz],
          });
          hayBandParts.push({
            geo: createBoxWithWorldUVs(w * 0.93, tier3H, d * 0.93, 1.6),
            pos: [cx, baseY + tier1H + tier2H + tier3H / 2, cz],
          });

          // Braided twine bindings wrapping around the bale stacks
          const span = isWideX ? w : d;
          const strapCount = Math.max(2, Math.round(span / 2.6));
          for (let s = 0; s < strapCount; s++) {
            const frac = strapCount === 1 ? 0 : (s + 0.5) / strapCount - 0.5;
            const offset = frac * span * 0.82;
            ropeParts.push({
              geo: isWideX
                ? createBoxWithWorldUVs(0.055, obs.height + 0.02, d + 0.03, 0.6)
                : createBoxWithWorldUVs(w + 0.03, obs.height + 0.02, 0.055, 0.6),
              pos: [cx + (isWideX ? offset : 0), baseY + obs.height / 2, cz + (isWideX ? 0 : offset)],
            });
          }

          // Top cylindrical accent roll on longer bale segments for authentic farm skyline
          if (span >= 4.5) {
            const rollR = 0.36;
            const rollL = Math.min(2.4, span * 0.42);
            hayParts.push({
              geo: createCylinderWithWorldUVs(rollR, rollR, rollL, 10, 1.4),
              pos: [cx, baseY + obs.height + rollR * 0.55, cz],
              rot: isWideX ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0],
            });
          }
        } else {
          const lowerH = obs.height * 0.56;
          hayBandParts.push({
            geo: createBoxWithWorldUVs(w, lowerH, d, 1.6),
            pos: [cx, baseY + lowerH / 2, cz],
          });
          const rollRadius = Math.min(w, d) * 0.27;
          const rollLen = Math.max(w, d) * 0.94;
          for (const offset of [-0.22, 0.22]) {
            hayParts.push({
              geo: createCylinderWithWorldUVs(rollRadius, rollRadius, rollLen, 10, 1.4),
              pos: [
                cx + (isWideX ? 0 : offset * w),
                baseY + lowerH + rollRadius * 0.72,
                cz + (isWideX ? offset * d : 0),
              ],
              rot: isWideX ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0],
            });
          }
          for (const offset of [-0.28, 0.28]) {
            ropeParts.push({
              geo: isWideX
                ? createBoxWithWorldUVs(0.05, lowerH + 0.02, d + 0.03, 0.6)
                : createBoxWithWorldUVs(w + 0.03, lowerH + 0.02, 0.05, 0.6),
              pos: [
                cx + (isWideX ? offset * w : 0),
                baseY + lowerH / 2,
                cz + (isWideX ? 0 : offset * d),
              ],
            });
          }
        }
      } else if (obs.kind === 'trough') {
        const tr = buildFeedTroughParts(cx, cz, w, obs.height, d, baseY);
        woodParts.push(...tr.wood);
        darkParts.push(...tr.darkTimber);
        ironParts.push(...tr.iron);
        feedParts.push(...tr.feed);
      } else if (obs.kind === 'crate') {
        if (obs.height >= 1.2) {
          const lowerH = obs.height * 0.56;
          const upperH = obs.height - lowerH - 0.004;
          const cLow = buildCrateParts(cx, cz, w, lowerH, d, baseY, 0);
          const cTop = buildCrateParts(cx, cz, w * 0.78, upperH, d * 0.78, baseY + lowerH + 0.004, 0.22);
          crateParts.push(...cLow.crate, ...cTop.crate);
          darkParts.push(...cLow.darkTimber, ...cTop.darkTimber);
          ironParts.push(...cLow.iron, ...cTop.iron);
        } else {
          const cSingle = buildCrateParts(cx, cz, w, obs.height, d, baseY, 0);
          crateParts.push(...cSingle.crate);
          darkParts.push(...cSingle.darkTimber);
          ironParts.push(...cSingle.iron);
        }
      } else if (obs.kind === 'barrel') {
        const b = buildOakBarrelParts(cx, cz, w, obs.height, d, baseY);
        woodParts.push(...b.wood);
        darkParts.push(...b.darkTimber);
        ironParts.push(...b.iron);
      } else if (obs.kind === 'cart') {
        const c = buildFeedCartParts(cx, cz, w, obs.height, d, baseY);
        woodParts.push(...c.wood);
        darkParts.push(...c.darkTimber);
        ironParts.push(...c.iron);
        hayParts.push(...c.hay);
      } else if (obs.kind === 'sack') {
        const s = buildGrainSackParts(cx, cz, obs.height, baseY);
        sackParts.push(...s.sack);
        ropeParts.push(...s.rope);
      }
    }

    // Leaning pitchfork resting directly against the divider wall (tine tips flush at y >= 0.02)
    const forkBase = new THREE.Matrix4().compose(
      new THREE.Vector3(-4.8, 0.02, -17.34),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0, 0.08)),
      new THREE.Vector3(1, 1, 1),
    );
    woodParts.push({
      geo: createCylinderWithWorldUVs(0.02, 0.022, 1.62, 6, 1.0),
      matrix: forkBase.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.06, 0)),
    });
    ironParts.push({
      geo: new THREE.BoxGeometry(0.24, 0.03, 0.03),
      matrix: forkBase.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.25, 0)),
    });
    for (const tx of [-0.1, 0, 0.1]) {
      ironParts.push({
        geo: new THREE.CylinderGeometry(0.008, 0.004, 0.24, 5),
        matrix: forkBase.clone().multiply(new THREE.Matrix4().makeTranslation(tx, 0.12, 0)),
      });
    }

    const addStaticBatch = (
      parts: StaticPartEntry[],
      mat: THREE.Material,
      castShadow: boolean,
      receiveShadow: boolean,
    ) => {
      if (parts.length === 0) return;
      const geo = mergePartGeometries(parts);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      this.disposables.push(geo);
    };

    addStaticBatch(wallParts, wallMat, true, true);
    addStaticBatch(roofWoodParts, woodMat, false, true);
    addStaticBatch(woodParts, woodMat, true, true);
    addStaticBatch(darkParts, darkTimberMat, true, true);
    addStaticBatch(crateParts, crateMat, true, true);
    addStaticBatch(hayParts, hayMat, true, true);
    addStaticBatch(hayBandParts, hayBandMat, true, true);
    addStaticBatch(ironParts, ironMat, true, true);
    addStaticBatch(feedParts, feedMat, true, true);
    addStaticBatch(wainscotParts, wainscotMat, false, true);
    addStaticBatch(sackParts, sackMat, true, true);
    addStaticBatch(ropeParts, ropeMat, false, false);
    addStaticBatch(stoneParts, stoneMat, true, true);
    addStaticBatch(skylightParts, skylightMat, false, false);
    addStaticBatch(lanternGlassParts, lanternGlassMat, false, false);
    addStaticBatch(sunbeamParts, sunbeamMat, false, false);

    // Instanced 3D muted dried-straw wisps across Main Barn, Maze, East Annex, West Wing & Boss Hall
    const groundObstacles = this.groundObstacles;
    const strawCount = 620;
    const wispGeo = new THREE.BoxGeometry(0.32, 0.015, 0.036);
    const wispMat = new THREE.MeshStandardMaterial({
      color: 0xb09458,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.14,
    });
    const strawInst = new THREE.InstancedMesh(wispGeo, wispMat, strawCount);
    let placedWisps = 0;
    for (let attempt = 0; attempt < strawCount * 5 && placedWisps < strawCount; attempt++) {
      const sampleBucket = attempt % 8;
      const inAnnexSample = sampleBucket === 0;
      const inWestSample = sampleBucket === 1;
      const inBossSample = sampleBucket === 2;
      const wx = inAnnexSample
        ? ANNEX_MIN_X + 0.8 + Math.random() * (ANNEX_MAX_X - ANNEX_MIN_X - 1.6)
        : inWestSample
          ? WEST_WING_MIN_X + 0.8 + Math.random() * (WEST_WING_MAX_X - WEST_WING_MIN_X - 1.6)
          : inBossSample
            ? BOSS_HALL_MIN_X + 0.8 + Math.random() * (BOSS_HALL_MAX_X - BOSS_HALL_MIN_X - 1.6)
            : (Math.random() - 0.5) * (BARN_HALF_W * 2 - 1.8);
      const wz = inAnnexSample
        ? ANNEX_MIN_Z + 0.8 + Math.random() * (ANNEX_MAX_Z - ANNEX_MIN_Z - 1.6)
        : inWestSample
          ? WEST_WING_MIN_Z + 0.8 + Math.random() * (WEST_WING_MAX_Z - WEST_WING_MIN_Z - 1.6)
          : inBossSample
            ? BOSS_HALL_MIN_Z + 0.8 + Math.random() * (BOSS_HALL_MAX_Z - BOSS_HALL_MIN_Z - 1.6)
            : BARN_MIN_Z + 1.0 + Math.random() * (BARN_DEPTH - 2.0);
      if (!isPointInsideBarnFootprint(wx, wz, 0.5)) continue;
      if (Math.abs(wx) < 3.45 && wz > -18.2) continue;
      if (Math.abs(wx) < 2.35 && wz < -60.0) continue;
      if (wx > 36.9 && wx < 41.3 && wz > -26.6 && wz < 6.6) continue;
      if (wx > -40.2 && wx < -35.8 && wz > -24.7 && wz < 6.7) continue;
      if (resolveCircleObstacles(wx, wz, 0.28, groundObstacles).collided) continue;

      _dummy.position.set(wx, 0.008, wz);
      _dummy.rotation.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.12);
      const sc = 0.68 + Math.random() * 0.72;
      _dummy.scale.set(sc, 1, sc);
      _dummy.updateMatrix();
      strawInst.setMatrixAt(placedWisps, _dummy.matrix);
      _color.setHSL(0.11 + (Math.random() - 0.5) * 0.02, 0.42, 0.42 + Math.random() * 0.1);
      strawInst.setColorAt(placedWisps, _color);
      placedWisps++;
    }
    strawInst.count = placedWisps;
    strawInst.instanceMatrix.needsUpdate = true;
    if (strawInst.instanceColor) strawInst.instanceColor.needsUpdate = true;
    strawInst.receiveShadow = true;
    strawInst.computeBoundingSphere();
    strawInst.matrixAutoUpdate = false;
    strawInst.updateMatrix();
    this.scene.add(strawInst);
    this.disposables.push(wispGeo, wispMat);

    // Floating warm dust motes confined below dark rafters so they don't read as white pixels
    const moteCount = this.isPcHigh ? 200 : 100;
    const moteGeo = new THREE.OctahedronGeometry(0.013, 0);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xe6be7e,
      transparent: true,
      opacity: this.isPcHigh ? 0.28 : 0.22,
      depthWrite: false,
    });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const annexThreshold = Math.floor(moteCount * 0.64);
    const westThreshold = Math.floor(moteCount * 0.76);
    const bossThreshold = Math.floor(moteCount * 0.88);
    for (let i = 0; i < moteCount; i++) {
      const inAnnexMote = i >= annexThreshold && i < westThreshold;
      const inWestMote = i >= westThreshold && i < bossThreshold;
      const inBossMote = i >= bossThreshold;
      _dummy.position.set(
        inAnnexMote
          ? ANNEX_MIN_X + 1.0 + Math.random() * (ANNEX_MAX_X - ANNEX_MIN_X - 2.0)
          : inWestMote
            ? WEST_WING_MIN_X + 1.0 + Math.random() * (WEST_WING_MAX_X - WEST_WING_MIN_X - 2.0)
            : inBossMote
              ? BOSS_HALL_MIN_X + 1.0 + Math.random() * (BOSS_HALL_MAX_X - BOSS_HALL_MIN_X - 2.0)
              : (Math.random() - 0.5) * (BARN_HALF_W * 2 - 2),
        0.9 + Math.random() * 2.8,
        inAnnexMote
          ? ANNEX_MIN_Z + 1.0 + Math.random() * (ANNEX_MAX_Z - ANNEX_MIN_Z - 2.0)
          : inWestMote
            ? WEST_WING_MIN_Z + 1.0 + Math.random() * (WEST_WING_MAX_Z - WEST_WING_MIN_Z - 2.0)
            : inBossMote
              ? BOSS_HALL_MIN_Z + 1.0 + Math.random() * (BOSS_HALL_MAX_Z - BOSS_HALL_MIN_Z - 2.0)
              : BARN_MIN_Z + 1.2 + Math.random() * (BARN_DEPTH - 2.4),
      );
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(0.7 + Math.random() * 0.6);
      _dummy.updateMatrix();
      motes.setMatrixAt(i, _dummy.matrix);
    }
    motes.instanceMatrix.needsUpdate = true;
    motes.computeBoundingSphere();
    motes.matrixAutoUpdate = false;
    motes.updateMatrix();
    this.scene.add(motes);
    this.disposables.push(moteGeo, moteMat);
  }

  private buildParticlePool(): void {
    const geo = new THREE.DodecahedronGeometry(0.06, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, PARTICLE_COUNT);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        colorHex: 0xffffff,
      });
      _dummy.position.set(0, -20, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(0xffffff);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.particleMesh);
    this.disposables.push(geo, mat);
  }

  private buildTracerPool(): void {
    const geo = new THREE.BoxGeometry(0.022, 0.022, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffdf88,
      transparent: true,
      opacity: 0.9,
    });
    this.tracerMesh = new THREE.InstancedMesh(geo, mat, TRACER_COUNT);
    this.tracerMesh.frustumCulled = false;

    for (let i = 0; i < TRACER_COUNT; i++) {
      this.tracers.push({
        active: false,
        life: 0,
        maxLife: 0.08,
        mx: 0,
        my: -20,
        mz: 0,
        yaw: 0,
        pitch: 0,
        length: 0,
      });
      _dummy.position.set(0, -20, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.tracerMesh);
    this.disposables.push(geo, mat);
  }

  private buildBossFxPools(): void {
    const clodGeo = new THREE.DodecahedronGeometry(0.24, 1);
    const clodMat = new THREE.MeshStandardMaterial({
      color: 0x4f3b28,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.18,
    });
    this.bossClodMesh = new THREE.InstancedMesh(clodGeo, clodMat, BOSS_CLOD_COUNT);
    this.bossClodMesh.frustumCulled = false;
    this.bossClodMesh.castShadow = !this.isSoftwareGl;
    for (let i = 0; i < BOSS_CLOD_COUNT; i++) {
      this.bossClods.push({
        active: false,
        life: 0,
        maxLife: 0.8,
        startX: 0,
        startZ: 0,
        targetX: 0,
        targetZ: 0,
        x: 0,
        y: -20,
        z: 0,
      });
      _dummy.position.set(0, -20, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.bossClodMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.bossClodMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.bossClodMesh);

    const ringGeo = new THREE.RingGeometry(0.86, 1.0, 32);
    this.bossTelegraphRingMat = new THREE.MeshBasicMaterial({
      color: 0xebb149,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bossTelegraphRing = new THREE.Mesh(ringGeo, this.bossTelegraphRingMat);
    this.bossTelegraphRing.rotation.x = -Math.PI / 2;
    this.bossTelegraphRing.visible = false;
    this.scene.add(this.bossTelegraphRing);
    this.disposables.push(clodGeo, clodMat, ringGeo, this.bossTelegraphRingMat);
  }

  private spawnBossClod(
    startX: number,
    startZ: number,
    targetX: number,
    targetZ: number,
    flightSec: number,
  ): void {
    const slot = this.bossClods[this.bossClodCursor];
    this.bossClodCursor = (this.bossClodCursor + 1) % BOSS_CLOD_COUNT;
    if (!slot.active) this.activeBossClods += 1;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = flightSec;
    slot.startX = startX;
    slot.startZ = startZ;
    slot.targetX = targetX;
    slot.targetZ = targetZ;
    slot.x = startX;
    slot.y = 1.35;
    slot.z = startZ;
  }

  private spawnTracer(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ): void {
    const slot = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % TRACER_COUNT;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.max(0.2, Math.hypot(dx, dy, dz));
    if (!slot.active) this.activeTracers += 1;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.085;
    slot.mx = (x0 + x1) * 0.5;
    slot.my = (y0 + y1) * 0.5;
    slot.mz = (z0 + z1) * 0.5;
    slot.yaw = Math.atan2(dx, dz);
    slot.pitch = -Math.asin(Math.max(-1, Math.min(1, dy / len)));
    slot.length = len;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed: number,
    scale: number,
  ): void {
    const finalCount = this.isPcHigh ? Math.round(count * 1.5) : count;
    _color.setHex(colorHex);
    for (let i = 0; i < finalCount; i++) {
      const idx = this.particleCursor;
      const slot = this.particles[idx];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_COUNT;
      const theta = Math.random() * Math.PI * 2;
      const up = 0.4 + Math.random() * 1.4;
      const spd = speed * (0.45 + Math.random() * 0.75);
      if (!slot.active) this.activeParticles += 1;
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.28 + Math.random() * 0.32;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = Math.cos(theta) * spd;
      slot.vy = up * spd * 0.65;
      slot.vz = Math.sin(theta) * spd;
      slot.scale = scale * (0.7 + Math.random() * 0.6);
      slot.colorHex = colorHex;
      if (this.particleMesh) {
        this.particleMesh.setColorAt(idx, _color);
      }
    }
    if (this.particleMesh?.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private buildCatAndViewModel(): void {
    this.catModel = createCatModel(this.shadowTex);
    this.scene.add(this.catModel.group);

    this.tyrchykModel = createTyrchykModel(this.shadowTex);
    this.tyrchykModel.group.visible = false;
    this.scene.add(this.tyrchykModel.group);

    this.scene.add(this.camera);
    this.viewModelRoot = new THREE.Group();
    this.viewModelRoot.position.set(0.24, -0.22, -0.44);
    this.camera.add(this.viewModelRoot);

    for (const wId of ['shotgun', 'revolver', 'carbine'] as WeaponId[]) {
      const m = createGunModel(wId);
      m.visible = false;
      this.viewModelRoot.add(m);
      this.viewModels[wId] = m;
    }

    // Decoupled world-space flashlight rig: off-axis lens offset produces dramatic geometric shadowmap projections
    this.flashlightBeamTex = createFlashlightBeamTexture(!this.isPcHigh);
    this.disposables.push(this.flashlightBeamTex);

    this.flashlightBeamPivot = new THREE.Group();
    this.camera.add(this.flashlightBeamPivot);

    const backend = this.renderer.backend as { isWebGLBackend?: boolean } | undefined;
    const isWebGLBackend = Boolean(backend?.isWebGLBackend);
    const flashShadowRes = this.isPcHigh ? 2048 : 1024;
    const flashFar = this.isPcHigh ? 46 : 42;
    const flashNear = 0.2;
    this.flashlightSpot = new THREE.SpotLight(
      0xfff2d6,
      this.isPcHigh ? 158 : 112,
      flashFar,
      this.isPcHigh ? 0.65 : 0.72,
      0.56,
      1.16,
    );
    this.flashlightSpot.map = this.flashlightBeamTex;
    // Forward & off-axis nozzle placement eliminates flashlight model light leak & projects visible oblique shadows
    this.flashlightSpot.position.set(-0.38, -0.24, -0.48);
    this.flashlightSpot.target.position.set(-0.62, -0.05, -9.0);
    this.flashlightSpot.castShadow = !this.isSoftwareGl && this.blackoutMode;

    // Special Flashlight Shadowmap with PCSS (WebGPU) / IGN Vogel PCF (WebGL2 fallback)
    this.flashlightSpot.shadow.mapSize.set(flashShadowRes, flashShadowRes);
    this.flashlightSpot.shadow.focus = 1.0;
    this.flashlightSpot.shadow.radius = this.isPcHigh ? 2.2 : 1.35;
    this.flashlightSpot.shadow.camera.near = flashNear;
    this.flashlightSpot.shadow.camera.far = flashFar;
    this.flashlightSpot.shadow.normalBias = 0.004;

    const flashDelta = positionWorld.sub(lightPosition(this.flashlightSpot));
    const flashDistSq = max(dot(flashDelta, flashDelta), float(0.12));
    this.flashlightSpot.shadow.biasNode = float(-0.0095 * flashNear).div(flashDistSq);

    const flashlightShadowFilter = Fn(
      ({
        depthTexture,
        shadowCoord,
        depthLayer,
      }: {
        depthTexture: THREE.DepthTexture;
        shadowCoord: ReturnType<typeof vec3>;
        depthLayer: number;
      }) => {
        const phi = interleavedGradientNoise(screenCoordinate.xy).mul(6.28318530718);
        const isArrayTex = Boolean(
          (depthTexture as THREE.DepthTexture & { isArrayTexture?: boolean }).isArrayTexture,
        );
        const compareTap = (tapUv: typeof shadowCoord.xy) => {
          const dNode = texture(depthTexture, tapUv);
          return isArrayTex
            ? dNode.depth(int(depthLayer)).compare(shadowCoord.z)
            : dNode.compare(shadowCoord.z);
        };

        if (this.isPcHigh && !isWebGLBackend) {
          // WebGPU PCSS: 9-tap blocker search -> view-space metric penumbra -> 12-tap adaptive Vogel PCF
          const receiverDist = perspectiveDepthToViewZ(
            shadowCoord.z,
            float(flashNear),
            float(flashFar),
          ).negate();
          const blockerStep = vec2(11.5 / flashShadowRes);
          const blockerSum = float(0).toVar();
          const blockerCount = float(0).toVar();
          const totalBlockerTaps = int(8);

          const accumBlocker = (tapUv: typeof shadowCoord.xy) => {
            const clampedPx = clamp(tapUv.mul(flashShadowRes), 0.0, flashShadowRes - 1);
            const texelCoord = ivec2(clampedPx);
            const dLoad = textureLoad(depthTexture, texelCoord);
            const rawDepth = isArrayTex ? dLoad.depth(int(depthLayer)).r : dLoad.r;
            const blockerDist = perspectiveDepthToViewZ(
              rawDepth,
              float(flashNear),
              float(flashFar),
            ).negate();
            If(blockerDist.add(0.06).lessThan(receiverDist), () => {
              blockerSum.addAssign(blockerDist);
              blockerCount.addAssign(1.0);
            });
          };

          accumBlocker(shadowCoord.xy);
          for (let i = 0; i < 8; i++) {
            accumBlocker(
              shadowCoord.xy.add(vogelDiskSample(int(i), totalBlockerTaps, phi).mul(blockerStep)),
            );
          }

          const outShadow = float(1.0).toVar();
          If(blockerCount.greaterThan(0.0), () => {
            const avgBlockerDist = blockerSum.div(blockerCount);
            const penumbraPx = clamp(
              receiverDist
                .sub(avgBlockerDist)
                .div(max(avgBlockerDist, 0.35))
                .mul(18.0)
                .add(1.1),
              1.1,
              9.5,
            );
            const filterScale = vec2(penumbraPx.div(flashShadowRes));
            const pcfSum = float(0.0).toVar();
            const pcfTaps = int(12);
            for (let t = 0; t < 12; t++) {
              const tapUv = clamp(
                shadowCoord.xy.add(vogelDiskSample(int(t), pcfTaps, phi).mul(filterScale)),
                vec2(0.0),
                vec2(1.0),
              );
              pcfSum.addAssign(compareTap(tapUv));
            }
            outShadow.assign(pcfSum.mul(1 / 12));
          });
          return outShadow;
        }

        const fallbackTapCount = this.isPcHigh ? 9 : 6;
        const totalTaps = int(fallbackTapCount);
        const radiusScaled = vec2((this.isPcHigh ? 1.85 : 1.35) / flashShadowRes);
        const sum = float(0).toVar();
        for (let t = 0; t < fallbackTapCount; t++) {
          sum.addAssign(
            compareTap(
              shadowCoord.xy.add(vogelDiskSample(int(t), totalTaps, phi).mul(radiusScaled)),
            ),
          );
        }
        return sum.mul(1 / fallbackTapCount);
      },
    );
    (this.flashlightSpot.shadow as THREE.SpotLightShadow & { filterNode?: unknown }).filterNode =
      flashlightShadowFilter;

    this.flashlightSpot.visible = false;
    this.flashlightBeamPivot.add(this.flashlightSpot, this.flashlightSpot.target);

    if (this.isPcHigh) {
      const coneGeo = new THREE.CylinderGeometry(0.036, 1.38, 9.5, 24, 1, true);
      coneGeo.rotateX(-Math.PI / 2);
      coneGeo.translate(0, 0, -4.75);
      const coneTex = createVolumetricBeamTexture();
      this.flashlightBeamConeMat = new THREE.MeshBasicMaterial({
        map: coneTex,
        color: 0xffe8bd,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      this.flashlightBeamCone = new THREE.Mesh(coneGeo, this.flashlightBeamConeMat);
      this.flashlightBeamCone.position.set(-0.32, -0.22, -0.46);
      this.flashlightBeamCone.rotation.y = FLASHLIGHT_LEFT_AIM_YAW;
      this.flashlightBeamCone.visible = false;
      this.flashlightBeamPivot.add(this.flashlightBeamCone);
      this.disposables.push(coneGeo, coneTex, this.flashlightBeamConeMat);
    }

    this.flashlightHandGroup = new THREE.Group();
    this.flashlightHandGroup.rotation.order = 'YXZ';
    this.flashlightHandGroup.position.set(-0.18, -0.17, -0.25);
    this.flashlightHandGroup.scale.setScalar(0.88);
    this.flashlightHandGroup.visible = false;
    this.camera.add(this.flashlightHandGroup);

    this.flashlightModel = createFlashlightModel();
    this.flashlightModel.rotation.set(0.02, 0.062, 0);
    this.flashlightModel.visible = false;
    this.flashlightHandGroup.add(this.flashlightModel);

    // Soft forward bounce well ahead of barrel so dark walls ease gently without leaking on the flashlight
    this.flashlightBounce = new THREE.PointLight(0xffe4b8, 0.11, 2.4, 1.8);
    this.flashlightBounce.position.set(-0.32, -0.24, -0.82);
    this.flashlightBounce.visible = false;
    this.camera.add(this.flashlightBounce);
  }

  private clearRunActors(): void {
    for (const slot of this.gunSlots) {
      this.scene.remove(slot.group);
    }
    this.gunSlots = [];

    for (const p of this.pigs) {
      this.scene.remove(p.model.group);
      p.model.bodyMat.dispose();
      p.model.eyeMat.dispose();
    }
    this.pigs = [];
    this.pigById.clear();
    this.pigStates = [];
  }

  private resetPoolsForNewRun(): void {
    _dummy.position.set(0, -20, 0);
    _dummy.scale.setScalar(0);
    _dummy.updateMatrix();
    if (this.particleMesh) {
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        this.particles[i].active = false;
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.tracerMesh) {
      for (let i = 0; i < TRACER_COUNT; i++) {
        this.tracers[i].active = false;
        this.tracerMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.tracerMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.bossClodMesh) {
      for (let i = 0; i < BOSS_CLOD_COUNT; i++) {
        this.bossClods[i].active = false;
        this.bossClodMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.bossClodMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.bossTelegraphRing) {
      this.bossTelegraphRing.visible = false;
    }
    this.particleCursor = 0;
    this.tracerCursor = 0;
    this.bossClodCursor = 0;
    this.activeParticles = 0;
    this.activeTracers = 0;
    this.activeBossClods = 0;
  }

  private setupRun(): void {
    this.clearRunActors();
    this.resetPoolsForNewRun();

    const startPose =
      this.spawnMode === 'maze'
        ? { x: -1.6, y: 0, z: -31.2, yaw: -0.22 }
        : this.spawnMode === 'loft'
          ? { x: -6.2, y: LOFT_Y, z: -13.6, yaw: Math.PI * 0.85 }
          : this.spawnMode === 'mazeloft'
            ? { x: 28.0, y: MAZE_LOFT_Y, z: -55.8, yaw: 0.75 }
            : this.spawnMode === 'annex'
              ? { x: 39.1, y: 0, z: 1.5, yaw: 0.1 }
              : this.spawnMode === 'west'
                ? { x: -38.0, y: 0, z: 1.5, yaw: -0.1 }
                : this.spawnMode === 'boss'
                  ? { x: 0, y: 0, z: -61.8, yaw: 0 }
                  : { ...PLAYER_SPAWN, y: 0 };
    this.playerX = startPose.x;
    this.playerY = startPose.y;
    this.playerZ = startPose.z;
    this.playerYaw = startPose.yaw;
    this.playerPitch = -0.04;
    this.playerMaxHp = MAX_PLAYER_HP;
    this.playerHp = this.playerMaxHp;
    this.playerDead = false;
    this.defeatCollapseTimer = 0;
    this.invulnTimer = 0;
    this.stepAccum = 0;
    this.walkSwayPhase = 0;
    this.lookSwayX = 0;
    this.lookSwayY = 0;
    this.flashYaw = startPose.yaw;
    this.flashPitch = -0.04;
    this.elapsedSec = 0;
    this.isNewRecord = false;
    this.activeWeapon = null;
    this.ownedWeapons = [];
    this.weaponAmmo = {};
    this.weaponMaxAmmo = {};
    this.fireCooldown = 0;
    this.gunsFound = 0;
    this.boarsKilled = 0;
    this.hitMarkerTimer = 0;
    this.hitMarkerKind = null;
    this.recoilAmount = 0;
    this.equipAnim = 0;
    this.muzzleFlashTimer = 0;
    if (this.muzzleLight) this.muzzleLight.intensity = 0;
    this.trauma = 0;
    this.damageFlash = 0;
    this.hitstopTimer = 0;
    this.sprinting = false;
    this.pendingLookYaw = 0;
    this.pendingLookPitch = 0;
    this.quickTurnRemaining = 0;
    this.keysHeld.clear();
    this.mouseFireHeld = false;
    this.mouseDragging = false;
    this.catMeowTimer = 2.6;
    this.catShotsTaken = 0;
    this.catAngered = false;
    this.catDead = false;
    this.catCollapseTimer = 0;
    this.missionStage = 'find_cat';
    this.catFound = false;
    this.emergencyAmmoDropped = false;
    this.bossEnteredHall = false;
    this.bossAmmoDropCount = 0;
    this.bossPhase2Announced = false;
    this.bossPhase3Announced = false;
    this.bossPhase4Announced = false;
    this.kingDefeated = false;
    this.kingRewardClaimed = false;
    this.lastFlashRayX = NaN;
    this.lastSssSyncSig = '';
    this.nextFlickerTimer = 50 + Math.random() * 55;
    this.flickerTimer = 0;
    this.calmGruntTimer = 4.5;
    this.outcome = null;
    this.bannerTextUk = null;
    this.bannerTimer = 0;
    this.lastPromptKey = '';
    this.lastHudSig = '';
    this.hudSyncTimer = 0;

    for (const wId of ['shotgun', 'revolver', 'carbine'] as WeaponId[]) {
      const vm = this.viewModels[wId];
      if (vm) {
        vm.visible = false;
        const mf = vm.userData.muzzleFlash as THREE.Object3D | undefined;
        if (mf) mf.visible = false;
      }
    }

    const { catSpot, gunPickups, tyrchykSpot } = selectRunSpawns(
      this.blueprint.catSpots,
      this.blueprint.gunSpots,
      Math.random,
      this.lastCatSpotId,
      this.blueprint.tyrchykSpots,
      this.lastTyrchykSpotId,
    );
    this.catSpot = catSpot;
    this.lastCatSpotId = catSpot.id;
    this.tyrchykSpot = tyrchykSpot ?? this.blueprint.tyrchykSpots[0];
    this.lastTyrchykSpotId = this.tyrchykSpot.id;

    this.catModel.group.visible = true;
    this.catModel.shadow.visible = true;
    this.catModel.group.position.set(catSpot.x, catSpot.y, catSpot.z);
    this.catModel.group.rotation.set(
      0,
      Math.atan2(PLAYER_SPAWN.x - catSpot.x, PLAYER_SPAWN.z - catSpot.z),
      0,
    );
    this.catModel.headGroup.rotation.set(0, 0, 0);
    this.catModel.tailPivot.rotation.set(0, 0, 0);
    this.catModel.eyeMat.color.setHex(0x8be046);
    this.catModel.eyeMat.emissive.setHex(0x3b6910);
    this.catModel.eyeMat.emissiveIntensity = 0.7;

    const ts = this.tyrchykSpot;
    const lookTarget =
      ts.id === 'tyrchyk-west-nw-pocket'
        ? { x: -45.0, z: -22.5 }
        : ts.id === 'tyrchyk-ws-blind-stall'
          ? { x: -24.5, z: -17.5 }
          : ts.id === 'tyrchyk-maze-hook-hide'
            ? { x: -16.5, z: -27.5 }
            : ts.id === 'tyrchyk-maze-nw-pocket'
              ? { x: -9.5, z: -55.0 }
              : ts.x > 34
                ? { x: 39.0, z: -18.0 }
                : ts.y >= 3.2
                  ? { x: -8.0, z: -14.5 }
                  : ts.z < -54 && ts.y >= 2.8
                    ? { x: 26.5, z: -55.2 }
                    : ts.z < -50
                      ? { x: ts.x * 0.5, z: -49.0 }
                      : { x: 0, z: -20.0 };
    this.tyrchykModel.group.visible = false;
    this.tyrchykModel.group.position.set(ts.x, ts.y, ts.z);
    this.tyrchykModel.group.rotation.set(
      0,
      Math.atan2(lookTarget.x - ts.x, lookTarget.z - ts.z),
      0,
    );

    this.updateSunShadowAnchor(this.playerX, this.playerZ);
    this.updateLanternLightPool(this.playerX, this.playerZ);

    // Spawn randomized weapons from the pool
    this.totalGunsInRun = gunPickups.length;

    for (const gp of gunPickups) {
      const group = new THREE.Group();
      group.position.set(gp.x, gp.y, gp.z);

      const gunMesh = createGunModel(gp.weaponId);
      gunMesh.position.y = 0.12;
      gunMesh.scale.setScalar(1.35);
      gunMesh.rotation.z = 0.18;
      gunMesh.traverse((c) => {
        c.matrixAutoUpdate = false;
        c.updateMatrix();
      });
      group.add(gunMesh);

      const ringMesh = new THREE.Mesh(this.pickupRingGeo, this.pickupRingMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = -0.158;
      ringMesh.updateMatrix();
      group.add(ringMesh);

      this.scene.add(group);
      this.gunSlots.push({ state: gp, group, ringMesh });
    }

    // Spawn pigs, boars & Король Свиней
    for (const sp of this.blueprint.pigSpawns) {
      const model = createPigModel(sp.archetype, this.shadowTex);
      model.group.position.set(sp.x, 0, sp.z);
      this.scene.add(model.group);
      const isKing = sp.archetype === 'king';
      const maxHp = isKing
        ? BOSS_MAX_HP
        : sp.archetype === 'brute'
          ? 7
          : sp.archetype === 'charger'
            ? 3
            : sp.archetype === 'flanker'
              ? 2
              : 1;
      const state: PigEntityState = {
        id: sp.id,
        archetype: sp.archetype,
        x: sp.x,
        z: sp.z,
        vx: 0,
        vz: 0,
        yaw: isKing ? 0 : Math.random() * Math.PI * 2,
        hp: maxHp,
        maxHp,
        aiState: 'wander',
        stateTimer: isKing ? 0.5 : 0.8 + Math.random() * 1.4,
        homeX: sp.x,
        homeZ: sp.z,
        targetX: sp.x,
        targetZ: sp.z,
        hitFlashTimer: 0,
        walkPhase: Math.random() * 6,
        hasAttackToken: false,
        ...(isKing
          ? {
              isBoss: true,
              bossPhase: 1 as const,
              bossAttack: 'none' as const,
              bossIntroStarted: false,
              bossIntroTimer: 0,
              bossAttackCycle: 0,
              stunTimer: 0,
              stompCooldown: 2.2,
              stompWindup: 0,
              pounceCooldown: 2.6,
              spinCooldown: 2.2,
              barrageCooldown: 2.8,
              frenzyCooldown: 3.4,
              frenzyRemaining: 0,
              quakeCooldown: 3.6,
              quakePulses: 0,
              bellowCooldown: 3.8,
              chargeChain: 0,
            }
          : {}),
      };
      const actor: PigActor = { model, state };
      this.pigs.push(actor);
      this.pigById.set(state.id, actor);
      this.pigStates.push(state);
    }
    this.updatePigShadowCasters(this.playerX, this.playerZ);
    this.sceneDirty = true;
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    this.sceneDirty = true;
    this.audio.setAmbienceActive(next === 'playing');
    const showFlashHand = this.blackoutMode && next === 'playing';
    if (this.flashlightHandGroup) {
      this.flashlightHandGroup.visible = showFlashHand;
    }
    if (this.flashlightModel) {
      this.flashlightModel.visible = showFlashHand;
    }
    if (this.flashlightBeamCone) {
      this.flashlightBeamCone.visible = showFlashHand && this.isPcHigh;
    }
    if (this.flashlightBeamPivot) {
      this.flashlightBeamPivot.rotation.set(0, 0, 0);
    }
    this.flashYaw = this.playerYaw;
    this.flashPitch = this.playerPitch;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next;
    }
    if (next !== 'playing') {
      this.keysHeld.clear();
      this.joyX = 0;
      this.joyY = 0;
      this.sprinting = false;
      this.pendingLookYaw = 0;
      this.pendingLookPitch = 0;
      this.mouseDragging = false;
      this.mouseFireHeld = false;
      this.muzzleFlashTimer = 0;
      if (this.muzzleLight) this.muzzleLight.intensity = 0;
      if (this.activeWeapon) {
        const mf = this.viewModels[this.activeWeapon]?.userData.muzzleFlash as
          | THREE.Object3D
          | undefined;
        if (mf) mf.visible = false;
      }
      if (next === 'gameover') {
        this.bannerTextUk = null;
        this.bannerTimer = 0;
        this.hitMarkerKind = null;
        this.hitMarkerTimer = 0;
      }
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
  }

  public startGame(): void {
    this.audio.unlock();
    if (!this.ready) {
      this.pendingStart = true;
      return;
    }
    this.setupRun();
    this.setPhase('playing');
    this.updateCameraPose(0.016);
    this.showBanner('Знайдіть кота у свинарнику', 3.2);
    this.emitHud(true);
  }

  public pauseGame(): void {
    if (this.phase !== 'playing' || this.playerDead || this.catDead) return;
    this.audio.playUiClick();
    this.setPhase('paused');
    this.emitHud(true);
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.audio.playUiClick();
    this.setPhase('playing');
    this.emitHud(true);
  }

  public restartGame(): void {
    this.audio.playUiClick();
    this.startGame();
  }

  public returnToTitle(): void {
    if (!this.ready) return;
    this.audio.playUiClick();
    this.setupRun();
    this.setPhase('title');
    this.emitHud(true);
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitHud(true);
  }

  public setMasterVolume(vol: number): void {
    this.audio.unlock();
    this.audio.setVolume(vol);
    this.emitHud(true);
  }

  public setMouseSensitivity(sens: number): void {
    this.mouseSensitivity = saveMouseSens(sens);
    this.emitHud(true);
  }

  public setBlackoutMode(enabled: boolean): void {
    this.blackoutMode = saveBlackoutMode(enabled);
    this.flashYaw = this.playerYaw;
    this.flashPitch = this.playerPitch;
    this.applyLightingMode();
    this.emitHud(true);
  }

  public toggleBlackoutMode(): void {
    this.setBlackoutMode(!this.blackoutMode);
  }

  public setJoystick(x: number, y: number): void {
    this.joyX = Math.max(-1, Math.min(1, x));
    this.joyY = Math.max(-1, Math.min(1, y));
  }

  public addLookDelta(dx: number, dy: number): void {
    if (this.phase !== 'playing') return;
    const isPortrait = this.camera.aspect < 1;
    const scale = this.mouseSensitivity;
    const yawSens = (isPortrait ? 0.0064 : 0.0046) * scale;
    const pitchSens = (isPortrait ? 0.0044 : 0.0036) * scale;
    this.pendingLookYaw -= dx * yawSens;
    this.pendingLookPitch -= dy * pitchSens;
  }

  public quickTurn180(): void {
    if (this.phase !== 'playing') return;
    if (this.quickTurnRemaining <= 0.05) {
      this.quickTurnRemaining = Math.PI;
    }
  }

  public cycleWeapon(): void {
    if (this.phase !== 'playing' || this.ownedWeapons.length <= 1) return;
    const idx = this.activeWeapon ? this.ownedWeapons.indexOf(this.activeWeapon) : -1;
    const next = this.ownedWeapons[(idx + 1) % this.ownedWeapons.length];
    this.selectWeapon(next);
  }

  public selectWeapon(wId: WeaponId): void {
    if (!this.ownedWeapons.includes(wId) || this.activeWeapon === wId) return;
    this.activeWeapon = wId;
    this.equipAnim = 1;
    for (const id of ['shotgun', 'revolver', 'carbine'] as WeaponId[]) {
      const vm = this.viewModels[id];
      if (vm) vm.visible = id === this.activeWeapon;
    }
    this.audio.playWeaponSwap();
    this.emitHud(true);
  }

  private showBanner(text: string, duration = 2.4): void {
    this.bannerTextUk = text;
    this.bannerTimer = duration;
  }

  private unlockTyrchykStage(bannerMsg: string): void {
    this.missionStage = 'find_tyrchyk';
    if (this.tyrchykModel) {
      this.tyrchykModel.group.visible = true;
    }
    this.audio.playStageUnlockCue();
    this.showBanner(bannerMsg, 4.0);
  }

  private getNearestInteractPrompt(): {
    prompt: InteractPrompt | null;
    gunSlot: GunVisualSlot | null;
    catDist: number;
  } {
    const catDist = Math.hypot(
      this.catSpot.x - this.playerX,
      this.catSpot.y - this.playerY,
      this.catSpot.z - this.playerZ,
    );
    if (
      !this.catFound &&
      !this.catDead &&
      catDist <= CAT_INTERACT_RADIUS &&
      Math.abs(this.catSpot.y - this.playerY) < 1.5
    ) {
      return {
        prompt: {
          kind: 'cat',
          labelUk: 'Взяти кота',
          sublabelUk: 'Кіт знайдений!',
          targetId: this.catSpot.id,
        },
        gunSlot: null,
        catDist,
      };
    }

    if (this.missionStage === 'find_tyrchyk') {
      const tDist = Math.hypot(
        this.tyrchykSpot.x - this.playerX,
        this.tyrchykSpot.y - this.playerY,
        this.tyrchykSpot.z - this.playerZ,
      );
      if (tDist <= TYRCHYK_INTERACT_RADIUS && Math.abs(this.tyrchykSpot.y - this.playerY) < 1.5) {
        return {
          prompt: {
            kind: 'tyrchyk',
            labelUk: 'Поговорити з Тирчиком',
            sublabelUk: 'Тирчик знайдений!',
            targetId: this.tyrchykSpot.id,
          },
          gunSlot: null,
          catDist,
        };
      }
    }

    let closestGun: GunVisualSlot | null = null;
    let bestGunDist = GUN_INTERACT_RADIUS;
    for (const slot of this.gunSlots) {
      if (slot.state.collected) continue;
      if (Math.abs((slot.state.y - 0.18) - this.playerY) > 1.5) continue;
      const d = Math.hypot(slot.state.x - this.playerX, slot.state.z - this.playerZ);
      if (d <= bestGunDist) {
        bestGunDist = d;
        closestGun = slot;
      }
    }

    if (closestGun) {
      const spec = WEAPONS[closestGun.state.weaponId];
      return {
        prompt: {
          kind: 'gun',
          labelUk: `Взяти ${spec.nameUk}`,
          sublabelUk: spec.roleUk,
          targetId: closestGun.state.id,
        },
        gunSlot: closestGun,
        catDist,
      };
    }

    return { prompt: null, gunSlot: null, catDist };
  }

  public triggerInteract(): void {
    if (this.phase !== 'playing' || !this.ready || this.catDead || this.playerDead) return;
    this.audio.unlock();
    const { prompt, gunSlot } = this.getNearestInteractPrompt();
    if (!prompt) return;

    if (prompt.kind === 'cat') {
      this.catFound = true;
      this.catModel.group.visible = false;
      this.catModel.shadow.visible = false;
      this.audio.playCatRescue();
      this.spawnBurst(this.catSpot.x, this.catSpot.y + 0.35, this.catSpot.z, 12, 0xe8b24c, 2.2, 0.85);

      const alivePigs = countLivingPigs(this.pigStates);
      if (alivePigs > 0) {
        this.missionStage = 'kill_pigs';
        this.showBanner(`Кота врятовано! Тепер перебийте всіх свиней (${alivePigs})`, 3.6);
      } else {
        this.unlockTyrchykStage('Кота врятовано і свиней немає! Знайдіть Тирчика');
      }
      this.emitHud(true);
    } else if (prompt.kind === 'tyrchyk') {
      this.outcome = 'victory';
      this.isNewRecord = isFasterRecord(this.elapsedSec, this.bestTimeSec);
      this.bestTimeSec = saveBestTimeIfFaster(this.elapsedSec);
      this.audio.playVictory();
      this.setPhase('gameover');
      this.emitHud(true);
    } else if (prompt.kind === 'gun' && gunSlot) {
      gunSlot.state.collected = true;
      gunSlot.group.visible = false;
      this.gunsFound += 1;

      const wId = gunSlot.state.weaponId;
      const spec = WEAPONS[wId];
      if (!this.ownedWeapons.includes(wId)) {
        this.ownedWeapons.push(wId);
      }
      const prevAmmo = this.weaponAmmo[wId] ?? 0;
      const nextAmmo = Math.min(spec.maxAmmo * 2, prevAmmo + spec.maxAmmo);
      this.weaponAmmo[wId] = nextAmmo;
      this.weaponMaxAmmo[wId] = Math.max(this.weaponMaxAmmo[wId] ?? spec.maxAmmo, nextAmmo);
      this.activeWeapon = wId;
      this.equipAnim = 1;

      for (const id of ['shotgun', 'revolver', 'carbine'] as WeaponId[]) {
        const vm = this.viewModels[id];
        if (vm) vm.visible = id === this.activeWeapon;
      }

      this.audio.playPickup();
      this.spawnBurst(gunSlot.state.x, gunSlot.state.y + 0.2, gunSlot.state.z, 12, 0xe8b24c, 2.4, 0.9);
      this.showBanner(`Знайдено: ${spec.nameUk} (${spec.roleUk})`, 2.5);
      this.emitHud(true);
    }
  }

  public triggerFire(): void {
    if (this.phase !== 'playing' || !this.ready || this.catDead || this.playerDead) return;
    this.audio.unlock();

    if (!this.activeWeapon) return;
    if (this.fireCooldown > 0) return;

    const currentAmmo = this.weaponAmmo[this.activeWeapon] ?? 0;
    if (currentAmmo <= 0) {
      // QoL: automatically switch to another owned loaded weapon if available
      const loadedFallback = this.ownedWeapons.find(
        (wId) => wId !== this.activeWeapon && (this.weaponAmmo[wId] ?? 0) > 0,
      );
      if (loadedFallback) {
        this.selectWeapon(loadedFallback);
        this.fireCooldown = 0.22;
        this.showBanner(`Перемикання: ${WEAPONS[loadedFallback].nameUk}`, 1.4);
        this.emitHud(true);
        return;
      }
      this.fireCooldown = 0.25;
      this.audio.playDryFire();
      this.showBanner('Набої закінчились', 1.6);
      this.emitHud(true);
      return;
    }

    const spec = WEAPONS[this.activeWeapon];
    this.weaponAmmo[this.activeWeapon] = currentAmmo - 1;
    this.fireCooldown = spec.cooldownSec;
    this.recoilAmount = Math.min(1.25, this.recoilAmount + spec.recoilKick);
    this.muzzleFlashTimer = 0.065;

    const activeVm = this.viewModels[this.activeWeapon];
    const mf = activeVm?.userData.muzzleFlash as THREE.Object3D | undefined;
    if (mf) {
      mf.visible = true;
      mf.rotation.z = Math.random() * Math.PI * 2;
    }

    // Gentle aim assist on touch devices ONLY (desktop shoots dead-center on crosshair)
    let aimYaw = this.playerYaw;
    const forwardX = -Math.sin(this.playerYaw);
    const forwardZ = -Math.cos(this.playerYaw);
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);

    if (this.muzzleLight) {
      this.muzzleLight.position.set(
        this.playerX + forwardX * 0.72 + rightX * 0.2,
        this.playerY + 1.42,
        this.playerZ + forwardZ * 0.72 + rightZ * 0.2,
      );
      this.muzzlePeakIntensity =
        (this.activeWeapon === 'shotgun' ? 6.8 : 4.4) * (this.isPcHigh ? 1.25 : 1);
      this.muzzleLight.intensity = this.muzzlePeakIntensity;
    }

    if (this.isTouchDevice) {
      let bestAlign = Math.cos((8 * Math.PI) / 180);
      for (const p of this.pigs) {
        if (p.state.aiState === 'dead') continue;
        const dx = p.state.x - this.playerX;
        const dz = p.state.z - this.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist > spec.range || dist < 0.4) continue;
        const dot = (dx / dist) * forwardX + (dz / dist) * forwardZ;
        if (dot > bestAlign) {
          bestAlign = dot;
          aimYaw = Math.atan2(-dx, -dz);
        }
      }
    }

    this.audio.playGunshot(this.activeWeapon);

    const outcome = evaluateShot(
      this.playerX,
      this.playerZ,
      aimYaw,
      spec,
      this.pigStates,
      this.blueprint.obstacles,
      Math.random,
      this.catFound ? null : { x: this.catSpot.x, y: this.catSpot.y, z: this.catSpot.z },
      this.playerY,
      this.playerPitch,
    );
    notifyPigsOfGunshot(this.pigStates, this.playerX, this.playerZ, this.playerY, Math.random);

    if (outcome.hitPigIds.length > 0) {
      const firstPig = this.pigById.get(outcome.hitPigIds[0]);
      const pSpatial = firstPig
        ? computeAudioPanAndAtten(this.playerX, this.playerZ, this.playerYaw, firstPig.state.x, firstPig.state.z, 26)
        : { pan: 0, atten: 1 };
      this.audio.playPigSqueal(pSpatial.pan, pSpatial.atten);
      this.hitstopTimer = this.activeWeapon === 'shotgun' ? 0.042 : 0.028;
      this.boarsKilled += outcome.killedPigIds.length;
      this.hitMarkerTimer = 0.16;
      this.hitMarkerKind = outcome.killedPigIds.length > 0 ? 'kill' : 'hit';
      if (firstPig?.state.isBoss && firstPig.state.hp > 0) {
        if (firstPig.state.bossPhase === 2 && !this.bossPhase2Announced) {
          this.bossPhase2Announced = true;
          this.audio.playBossRoar(pSpatial.pan, pSpatial.atten);
          this.trauma = Math.min(1, this.trauma + 0.45);
          this.showBanner('Етап II: Король Свиней лютує!', 3.2);
        } else if (firstPig.state.bossPhase === 3 && !this.bossPhase3Announced) {
          this.bossPhase3Announced = true;
          this.audio.playBossRoar(pSpatial.pan, pSpatial.atten);
          this.trauma = Math.min(1, this.trauma + 0.56);
          this.showBanner('Етап III: Безжальний натиск Короля!', 3.2);
        } else if (firstPig.state.bossPhase === 4 && !this.bossPhase4Announced) {
          this.bossPhase4Announced = true;
          this.audio.playBossBellowShock(pSpatial.pan, pSpatial.atten);
          this.trauma = Math.min(1, this.trauma + 0.68);
          this.showBanner('Етап IV: Смертельна лють Короля Свиней!', 3.4);
        }
      }
      if (outcome.killedPigIds.length > 0) {
        for (const kid of outcome.killedPigIds) {
          const kp = this.pigById.get(kid);
          if (kp) {
            this.spawnBurst(
              kp.state.x,
              kp.state.isBoss ? 0.95 : 0.55,
              kp.state.z,
              kp.state.isBoss ? 36 : 16,
              kp.state.isBoss ? 0xffa638 : 0xe8b24c,
              kp.state.isBoss ? 5.5 : 3.6,
              kp.state.isBoss ? 1.55 : 1.1,
            );
            if (kp.state.isBoss) {
              this.audio.playBossStomp(pSpatial.pan, pSpatial.atten);
              this.trauma = Math.min(1, this.trauma + 0.65);
              if (this.bossTelegraphRing) {
                this.bossTelegraphRing.visible = false;
              }
              this.grantKingReward();
            }
          }
        }
      }
    } else if (outcome.hitCat) {
      this.hitMarkerTimer = 0.2;
      this.hitMarkerKind = 'kill';
    } else {
      const impactPt = outcome.hitPoints.find((pt) => !pt.hitPig && !pt.hitCat && pt.hitKind);
      if (impactPt) {
        const sp = computeAudioPanAndAtten(this.playerX, this.playerZ, this.playerYaw, impactPt.x, impactPt.z, 24);
        this.audio.playImpact(impactPt.hitKind, sp.pan, sp.atten);
      }
    }

    const muzzleX = this.playerX + forwardX * 0.52 + rightX * 0.18;
    const muzzleY = this.playerY + 1.38;
    const muzzleZ = this.playerZ + forwardZ * 0.52 + rightZ * 0.18;

    for (const pt of outcome.hitPoints) {
      const targetY = pt.hitCat
        ? this.catSpot.y + 0.35
        : pt.hitPig
          ? 0.65
          : this.playerY + 1.05;
      this.spawnTracer(muzzleX, muzzleY, muzzleZ, pt.x, targetY, pt.z);
      this.spawnBurst(
        pt.x,
        pt.hitCat ? this.catSpot.y + 0.45 : pt.hitPig ? 0.55 : Math.max(0.35, this.playerY + 0.9),
        pt.z,
        pt.hitCat ? 18 : pt.hitPig ? 14 : 6,
        pt.hitCat ? 0xff6b43 : pt.hitPig ? 0xffbb66 : 0xd4b678,
        pt.hitCat ? 3.8 : pt.hitPig ? 3.5 : 2.1,
        pt.hitCat ? 1.15 : pt.hitPig ? 1.15 : 0.75,
      );
    }

    if (outcome.hitCat) {
      this.handleCatShot();
      return;
    }

    const remainingPigs = countLivingPigs(this.pigStates);
    if (this.missionStage === 'kill_pigs' && remainingPigs === 0) {
      this.unlockTyrchykStage('Усі свині знищені! Тепер знайдіть Тирчика');
    } else if (this.missionStage === 'kill_pigs' && remainingPigs > 0 && !this.emergencyAmmoDropped) {
      const totalOwnedAmmo = this.ownedWeapons.reduce(
        (sum, wId) => sum + (this.weaponAmmo[wId] ?? 0),
        0,
      );
      const anyUncollectedGun = this.gunSlots.some((slot) => !slot.state.collected);
      if (totalOwnedAmmo === 0 && !anyUncollectedGun) {
        this.spawnEmergencyCartShotgun();
      }
    }

    this.emitHud(true);
  }

  private spawnEmergencyCartShotgun(): void {
    this.emergencyAmmoDropped = true;
    const gp: GunPickupState = {
      id: 'emergency-cart-shotgun',
      weaponId: 'shotgun',
      x: 1.7,
      y: 0.18,
      z: -4.5,
      ammo: WEAPONS.shotgun.maxAmmo,
      collected: false,
    };
    const group = new THREE.Group();
    group.position.set(gp.x, gp.y, gp.z);
    const gunMesh = createGunModel(gp.weaponId);
    gunMesh.position.y = 0.12;
    gunMesh.scale.setScalar(1.35);
    gunMesh.rotation.z = 0.18;
    gunMesh.traverse((c) => {
      c.matrixAutoUpdate = false;
      c.updateMatrix();
    });
    group.add(gunMesh);

    const ringMesh = new THREE.Mesh(this.pickupRingGeo, this.pickupRingMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = -0.158;
    ringMesh.updateMatrix();
    group.add(ringMesh);

    this.scene.add(group);
    this.gunSlots.push({ state: gp, group, ringMesh });
    this.totalGunsInRun += 1;
    this.showBanner('Запасний обріз зʼявився на центральному возі!', 3.2);
  }

  private grantKingReward(): void {
    this.kingDefeated = true;
    if (this.kingRewardClaimed) return;
    this.kingRewardClaimed = true;
    this.playerMaxHp = MAX_PLAYER_HP + BOSS_REWARD_BONUS_HP;
    this.playerHp = this.playerMaxHp;
    for (const wId of this.ownedWeapons) {
      const spec = WEAPONS[wId];
      const cur = this.weaponAmmo[wId] ?? 0;
      const bonus = Math.ceil(spec.maxAmmo * 0.65);
      const next = Math.min(spec.maxAmmo * 2, cur + bonus);
      this.weaponAmmo[wId] = next;
      this.weaponMaxAmmo[wId] = Math.max(this.weaponMaxAmmo[wId] ?? spec.maxAmmo, next);
    }
    this.audio.playBossRewardFanfare();
    this.showBanner(
      'Короля Свиней подолано! Нагорода: +1 ❤️ макс., повне зцілення та набої!',
      4.4,
    );
  }

  private spawnBossArenaShotgun(): void {
    this.bossAmmoDropCount += 1;
    const gp: GunPickupState = {
      id: `boss-emergency-shotgun-${this.bossAmmoDropCount}`,
      weaponId: 'shotgun',
      x: 0,
      y: 0.18,
      z: -62.5,
      ammo: WEAPONS.shotgun.maxAmmo,
      collected: false,
    };
    const group = new THREE.Group();
    group.position.set(gp.x, gp.y, gp.z);
    const gunMesh = createGunModel(gp.weaponId);
    gunMesh.position.y = 0.12;
    gunMesh.scale.setScalar(1.35);
    gunMesh.rotation.z = 0.18;
    gunMesh.traverse((c) => {
      c.matrixAutoUpdate = false;
      c.updateMatrix();
    });
    group.add(gunMesh);

    const ringMesh = new THREE.Mesh(this.pickupRingGeo, this.pickupRingMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = -0.158;
    ringMesh.updateMatrix();
    group.add(ringMesh);

    this.scene.add(group);
    this.gunSlots.push({ state: gp, group, ringMesh });
    this.totalGunsInRun += 1;
    this.showBanner('У залі Боса зʼявився запасний обріз!', 2.6);
  }

  private handleCatShot(): void {
    if (this.catDead || this.playerDead) return;
    this.catShotsTaken += 1;
    this.catAngered = true;
    this.catDead = true;
    this.catCollapseTimer = 0.55;
    this.hitstopTimer = 0.045;
    this.trauma = Math.min(1, this.trauma + 0.52);
    this.catModel.shadow.visible = false;
    this.audio.playCatAngryYowl();

    // Eyes dim out as the cat collapses
    this.catModel.eyeMat.color.setHex(0x221c18);
    this.catModel.eyeMat.emissive.setHex(0x000000);
    this.catModel.eyeMat.emissiveIntensity = 0;

    this.showBanner('Ой! Ви застрелили кота...', 2.2);
    this.emitHud(true);
  }

  private bindCanvasEvents(canvas: HTMLCanvasElement): void {
    if (this.boundCanvas === canvas) return;
    if (this.boundCanvas) {
      this.unbindCanvasEvents(this.boundCanvas);
    }
    this.boundCanvas = canvas;
    canvas.addEventListener('mousedown', this.onCanvasMouseDown);
    canvas.addEventListener('wheel', this.onCanvasWheel, { passive: true });
    canvas.addEventListener('contextmenu', this.onCanvasContextMenu);
  }

  private unbindCanvasEvents(canvas: HTMLCanvasElement): void {
    canvas.removeEventListener('mousedown', this.onCanvasMouseDown);
    canvas.removeEventListener('wheel', this.onCanvasWheel);
    canvas.removeEventListener('contextmenu', this.onCanvasContextMenu);
    if (this.boundCanvas === canvas) {
      this.boundCanvas = null;
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.bindCanvasEvents(this.renderer.domElement);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('mousemove', this.onWindowMouseMove);
    window.addEventListener('mouseup', this.onWindowMouseUp);
  }

  private syncRendererSize(): boolean {
    if (!this.renderer || !this.camera || !this.container) return false;
    const w = Math.floor(this.container.clientWidth || 0);
    const h = Math.floor(this.container.clientHeight || 0);
    if (w <= 0 || h <= 0) {
      return false;
    }
    if (w !== this.lastCanvasW || h !== this.lastCanvasH) {
      const firstInit = this.lastCanvasW === 0;
      this.lastCanvasW = w;
      this.lastCanvasH = h;
      const aspect = w / Math.max(1, h);
      this.camera.aspect = aspect;
      this.baseFov = this.computeFovForAspect(aspect);
      if (firstInit) {
        this.currentFov = this.baseFov + (this.sprinting ? 3.5 : 0);
        this.camera.fov = this.currentFov;
      }
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.sceneDirty = true;
    }
    return true;
  }

  private canRenderFrame(): boolean {
    if (this.destroyed || !this.ready) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (!this.container.isConnected) return false;
    if (this.container.clientWidth <= 0 || this.container.clientHeight <= 0) return false;
    const canvas = this.renderer?.domElement;
    if (!canvas || !canvas.isConnected) return false;
    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return false;
    if (canvas.width <= 0 || canvas.height <= 0) return false;
    this.renderer.getDrawingBufferSize(_drawingSize);
    if (_drawingSize.x <= 0 || _drawingSize.y <= 0) return false;
    return true;
  }

  private onResize = (): void => {
    this.syncRendererSize();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      if (this.phase === 'playing' || this.phase === 'title' || this.phase === 'gameover') {
        e.preventDefault();
      }
    }

    this.keysHeld.add(e.code);

    if (e.repeat || !this.ready) return;

    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (this.phase === 'playing') {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.pauseGame();
      } else if (e.code === 'KeyR') {
        this.restartGame();
      } else if (e.code === 'KeyE' || e.code === 'KeyF') {
        this.triggerInteract();
      } else if (e.code === 'Space') {
        this.triggerFire();
      } else if (e.code === 'KeyQ') {
        this.cycleWeapon();
      } else if (e.code === 'KeyX') {
        this.quickTurn180();
      } else if (e.code === 'Digit1' && this.ownedWeapons[0]) {
        this.selectWeapon(this.ownedWeapons[0]);
      } else if (e.code === 'Digit2' && this.ownedWeapons[1]) {
        this.selectWeapon(this.ownedWeapons[1]);
      } else if (e.code === 'Digit3' && this.ownedWeapons[2]) {
        this.selectWeapon(this.ownedWeapons[2]);
      }
    } else if (this.phase === 'paused') {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.resumeGame();
      } else if (e.code === 'KeyR') {
        this.restartGame();
      }
    } else if (this.phase === 'gameover') {
      if (e.code === 'KeyR' || e.code === 'Enter' || e.code === 'Space') {
        this.restartGame();
      } else if (e.code === 'Escape') {
        this.returnToTitle();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private onBlur = (): void => {
    this.keysHeld.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.sprinting = false;
    this.pendingLookYaw = 0;
    this.pendingLookPitch = 0;
    this.mouseDragging = false;
    this.mouseFireHeld = false;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.onBlur();
      this.audio.setAmbienceActive(false);
    } else {
      this.lastTimeMs = performance.now();
      this.audio.setAmbienceActive(this.phase === 'playing');
    }
  };

  private onCanvasContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') {
      e.preventDefault();
    }
  };

  private onCanvasWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing' || !this.ready || this.ownedWeapons.length <= 1) return;
    const now = performance.now();
    if (now - this.lastWheelCycleMs < 140) return;
    if (Math.abs(e.deltaY) < 4) return;
    this.lastWheelCycleMs = now;
    this.cycleWeapon();
  };

  private onPointerLockChange = (): void => {
    if (document.pointerLockElement !== this.renderer?.domElement) {
      this.mouseFireHeld = false;
      this.mouseDragging = false;
      this.pendingLookYaw = 0;
      this.pendingLookPitch = 0;
    }
  };

  private onCanvasMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || !this.ready) return;
    this.audio.unlock();
    const canvas = this.renderer.domElement;

    if (e.button === 0) {
      if (!this.isTouchDevice && document.pointerLockElement !== canvas) {
        try {
          Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
        } catch {
          // Pointer lock may be blocked in sandboxed iframes; click/drag fallback stays active
        }
      }
      if (document.pointerLockElement === canvas) {
        this.mouseFireHeld = true;
        this.triggerFire();
        return;
      }
      this.mouseDragging = true;
      this.dragButton = 0;
      this.mouseDownX = e.clientX;
      this.mouseDownY = e.clientY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else if (e.button === 2) {
      this.mouseDragging = true;
      this.dragButton = 2;
      this.mouseDownX = e.clientX;
      this.mouseDownY = e.clientY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private onWindowMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (document.pointerLockElement === this.renderer.domElement) {
      const mx = Math.max(-140, Math.min(140, e.movementX));
      const my = Math.max(-140, Math.min(140, e.movementY));
      this.addLookDelta(mx, my);
    } else if (this.mouseDragging) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.addLookDelta(dx, dy);
    }
  };

  private onWindowMouseUp = (e: MouseEvent): void => {
    this.mouseFireHeld = false;
    if (this.mouseDragging && this.phase === 'playing') {
      const moved = Math.hypot(e.clientX - this.mouseDownX, e.clientY - this.mouseDownY);
      if (
        this.dragButton === 0 &&
        moved < 14 &&
        e.target === this.renderer.domElement &&
        document.pointerLockElement !== this.renderer.domElement &&
        this.activeWeapon
      ) {
        this.triggerFire();
      }
    }
    this.mouseDragging = false;
  };

  private stepSimulation(dt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) {
        this.bannerTextUk = null;
        this.emitHud(true);
      }
    }

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
      if (this.hitMarkerTimer === 0) {
        this.hitMarkerKind = null;
        this.emitHud(true);
      }
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.5);
    }
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 1.9);
    }
    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      if (this.muzzleLight) {
        this.muzzleLight.intensity =
          this.muzzleFlashTimer > 0
            ? (this.muzzleFlashTimer / 0.065) * this.muzzlePeakIntensity
            : 0;
      }
      if (this.muzzleFlashTimer === 0 && this.activeWeapon) {
        const mf = this.viewModels[this.activeWeapon]?.userData.muzzleFlash as
          | THREE.Object3D
          | undefined;
        if (mf) mf.visible = false;
      }
    }

    this.recoilAmount *= Math.exp(-14 * dt);
    this.equipAnim *= Math.exp(-12 * dt);
    this.lookSwayX *= Math.exp(-10 * dt);
    this.lookSwayY *= Math.exp(-10 * dt);

    // Hitstop pauses gameplay simulation while flashes/tracers continue
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateParticles(dt);
      this.updateTracers(dt);
      this.updateCameraPose(dt);
      return;
    }

    // Defeat collapse beat before showing EndModal so final boar hit feels visceral & clean
    if (this.playerDead) {
      this.defeatCollapseTimer = Math.max(0, this.defeatCollapseTimer - dt);
      this.updateParticles(dt);
      this.updateTracers(dt);
      this.updateCameraPose(dt);
      if (this.defeatCollapseTimer === 0) {
        this.outcome = 'defeat';
        this.audio.playDefeat();
        this.setPhase('gameover');
        this.emitHud(true);
      }
      return;
    }

    this.elapsedSec += dt;
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    // Cat death collapse sequence -> unlocks Secret Ending
    if (this.catDead) {
      if (this.catCollapseTimer > 0) {
        this.catCollapseTimer = Math.max(0, this.catCollapseTimer - dt);
        const t = 1 - this.catCollapseTimer / 0.55;
        this.catModel.group.rotation.z = t * (Math.PI / 2);
        this.catModel.group.position.y = this.catSpot.y + 0.12 * t;
        this.catModel.tailPivot.rotation.z = 0;
        if (this.catCollapseTimer === 0) {
          this.outcome = 'easter_egg';
          this.audio.playEasterEggSting();
          this.setPhase('gameover');
          this.emitHud(true);
          return;
        }
      }
      this.updateParticles(dt);
      this.updateTracers(dt);
      this.updateCameraPose(dt);
      return;
    }

    // Direct 1:1 camera look rotation (zero bounce / zero overshoot) + Granny-style world-space flashlight inertia
    if (this.pendingLookYaw !== 0 || this.pendingLookPitch !== 0) {
      this.playerYaw += this.pendingLookYaw;
      this.playerPitch = Math.max(-0.68, Math.min(0.58, this.playerPitch + this.pendingLookPitch));
      this.lookSwayX = Math.max(-0.025, Math.min(0.025, this.lookSwayX - this.pendingLookYaw * 0.16));
      this.lookSwayY = Math.max(-0.02, Math.min(0.02, this.lookSwayY - this.pendingLookPitch * 0.14));
      this.pendingLookYaw = 0;
      this.pendingLookPitch = 0;
    }

    if (this.quickTurnRemaining > 0) {
      const turnStep = Math.min(this.quickTurnRemaining, dt * 13.5);
      this.playerYaw += turnStep;
      this.quickTurnRemaining -= turnStep;
    }

    // Allow continuous fire when holding Space or left mouse (while pointer-locked)
    if (
      (this.keysHeld.has('Space') || this.mouseFireHeld) &&
      this.fireCooldown <= 0 &&
      this.activeWeapon
    ) {
      this.triggerFire();
    }

    // Smooth keyboard yaw turning with ArrowLeft / ArrowRight for comfortable PC play
    let turnInput = 0;
    if (this.keysHeld.has('ArrowLeft')) turnInput += 1;
    if (this.keysHeld.has('ArrowRight')) turnInput -= 1;
    if (turnInput !== 0) {
      this.playerYaw += turnInput * 2.25 * dt;
    }

    const follow = stepWorldFlashlightFollow(
      this.flashYaw,
      this.flashPitch,
      this.playerYaw,
      this.playerPitch,
      dt,
    );
    this.flashYaw = follow.yaw;
    this.flashPitch = follow.pitch;

    // Movement input (joystick with outer-ring sprint + WASD/ArrowUp/ArrowDown + Shift sprint)
    let moveForward = this.joyY;
    let moveRight = this.joyX;

    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) moveForward += 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) moveForward -= 1;
    if (this.keysHeld.has('KeyD')) moveRight += 1;
    if (this.keysHeld.has('KeyA')) moveRight -= 1;

    const rawMag = Math.hypot(moveForward, moveRight);
    const joyMag = Math.hypot(this.joyX, this.joyY);
    const shiftSprint = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight');
    this.sprinting = rawMag > 0.15 && (shiftSprint || joyMag > 0.86);

    if (rawMag > 1) {
      moveForward /= rawMag;
      moveRight /= rawMag;
    }

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);

    const moveSpeed = this.sprinting ? 6.15 : 4.7;
    const vx = (fwdX * moveForward + rightX * moveRight) * moveSpeed;
    const vz = (fwdZ * moveForward + rightZ * moveRight) * moveSpeed;

    const prevX = this.playerX;
    const prevZ = this.playerZ;
    const resolved = resolvePlayerMovement(
      this.playerX,
      this.playerZ,
      this.playerY,
      this.playerX + vx * dt,
      this.playerZ + vz * dt,
      PLAYER_RADIUS,
      this.blueprint.obstacles,
    );
    this.playerX = resolved.x;
    this.playerZ = resolved.z;
    this.playerY = resolved.y;

    const movedDist = Math.hypot(this.playerX - prevX, this.playerZ - prevZ);
    if (movedDist > 0.002) {
      this.stepAccum += movedDist;
      this.walkSwayPhase += movedDist * (this.sprinting ? 2.85 : 2.3);
      const stepStride = this.sprinting ? 1.15 : 1.35;
      if (this.stepAccum >= stepStride) {
        this.stepAccum = 0;
        const onWoodNave = Math.abs(this.playerX) < 3.45 && this.playerZ > -18.2;
        const onBossRunner = Math.abs(this.playerX) < 2.35 && this.playerZ < -60.0;
        const onAnnexRunner =
          this.playerX > 36.9 && this.playerX < 41.3 && this.playerZ > -26.6 && this.playerZ < 6.6;
        const onWestRunner =
          this.playerX > -40.2 && this.playerX < -35.8 && this.playerZ > -24.7 && this.playerZ < 6.7;
        const surface =
          this.playerY > 0.2 || onWoodNave || onBossRunner || onAnnexRunner || onWestRunner
            ? 'wood'
            : 'straw';
        this.audio.playFootstep(surface, this.sprinting);
      }
    }

    // North Boar King Hall deep-interior trigger & repeatable emergency boss arena resupply (up to 3 times)
    if (isPlayerDeepInBossHall(this.playerX, this.playerZ)) {
      const kingBoss = this.pigById.get('pig-king-boss');
      const bossAlive = Boolean(kingBoss && kingBoss.state.aiState !== 'dead');
      if (!this.bossEnteredHall && bossAlive) {
        this.bossEnteredHall = true;
      }
      if (this.bossAmmoDropCount < 3 && bossAlive) {
        const totalOwnedAmmo = this.ownedWeapons.reduce(
          (sum, wId) => sum + (this.weaponAmmo[wId] ?? 0),
          0,
        );
        const anyBossGun = this.gunSlots.some((slot) => !slot.state.collected && slot.state.z < -60);
        if (totalOwnedAmmo <= 2 && !anyBossGun) {
          this.spawnBossArenaShotgun();
        }
      }
    }

    // Animate rare gun pickups with subtle grounded hover
    const pickupBob = Math.sin(this.elapsedSec * 2.4) * 0.022;
    for (const slot of this.gunSlots) {
      if (slot.state.collected) continue;
      slot.group.rotation.y += dt * 1.35;
      slot.group.position.y = slot.state.y + pickupBob;
      slot.ringMesh.position.y = -0.158 - pickupBob;
    }

    // Animate idle Cat only while still hiding, and play subtle barn meows
    if (!this.catFound && !this.catDead) {
      this.catModel.tailPivot.rotation.z = Math.sin(this.elapsedSec * 3.2) * 0.25;
      this.catModel.headGroup.rotation.y = Math.sin(this.elapsedSec * 1.4) * 0.18;

      const catDist = Math.hypot(
        this.catSpot.x - this.playerX,
        this.catSpot.y - this.playerY,
        this.catSpot.z - this.playerZ,
      );
      const prox = computeCatProximityRatio(catDist);
      this.catMeowTimer -= dt;
      if (this.catMeowTimer <= 0) {
        this.catMeowTimer = 3.6 - prox * 1.4 + Math.random() * 1.8;
        if (catDist < 19) {
          const catSp = computeAudioPanAndAtten(
            this.playerX,
            this.playerZ,
            this.playerYaw,
            this.catSpot.x,
            this.catSpot.z,
            21,
          );
          this.audio.playCatMeow(prox, catSp.pan);
        }
      }
    }

    // Animate crouched teen Тирчик nervously glancing around once revealed (keep sneakers planted)
    if (this.missionStage === 'find_tyrchyk' && this.tyrchykModel.group.visible) {
      this.tyrchykModel.headGroup.rotation.y = Math.sin(this.elapsedSec * 1.1) * 0.16;
      this.tyrchykModel.headGroup.position.y = 0.99 + Math.sin(this.elapsedSec * 2.1) * 0.008;
      this.tyrchykModel.group.position.y = this.tyrchykSpot.y;
    }

    // Ultra-rare natural warm lamp filament flicker (once every 50–105 seconds)
    if (!this.blackoutMode) {
      if (this.flickerTimer > 0) {
        this.flickerTimer = Math.max(0, this.flickerTimer - dt);
      } else {
        this.nextFlickerTimer -= dt;
        if (this.nextFlickerTimer <= 0 && this.lanternPool.length > 0) {
          this.nextFlickerTimer = 50 + Math.random() * 55;
          this.flickerDuration = 0.28 + Math.random() * 0.22;
          this.flickerTimer = this.flickerDuration;
          this.flickerSlot = Math.floor(Math.random() * Math.min(2, this.lanternPool.length));
        }
      }
    }

    // Step pigs, boars & Король Свиней AI (ground floor only)
    const pigObstacles = this.groundObstacles;
    let activeTokens = 0;
    for (const p of this.pigs) {
      if (p.state.hasAttackToken) activeTokens += 1;
    }
    const flashlightCtx = {
      x: this.playerX,
      z: this.playerZ,
      yaw: this.flashYaw + FLASHLIGHT_LEFT_AIM_YAW,
      active: this.blackoutMode,
    };

    for (const p of this.pigs) {
      if (
        p.state.aiState === 'dead' &&
        p.state.stateTimer <= 0 &&
        p.state.hitFlashTimer <= 0 &&
        p.collapseDone
      ) {
        continue;
      }
      const res = stepPigAi(p.state, dt, {
        playerX: this.playerX,
        playerY: this.playerY,
        playerZ: this.playerZ,
        obstacles: pigObstacles,
        activeAttackTokens: activeTokens,
        maxAttackTokens: 2,
        elapsedSec: this.elapsedSec,
        rng: Math.random,
        flashlight: flashlightCtx,
      });
      if (res.bossIntroStarted) {
        this.bossEnteredHall = true;
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          36,
        );
        this.audio.playBossRoar(sp.pan, sp.atten);
        this.trauma = Math.min(1, this.trauma + 0.36);
        this.spawnBurst(p.state.x, 0.3, p.state.z, 16, 0xd4b678, 3.8, 1.15);
        this.showBanner('Король Свиней виходить на бій!', 3.2);
      }
      if (res.startedWindup) {
        if (!p.state.isBoss) activeTokens += 1;
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          28,
        );
        if (p.state.isBoss) {
          this.audio.playBossRoar(sp.pan, sp.atten);
        } else {
          this.audio.playPigSnort(true, sp.pan, sp.atten);
        }
      } else if (res.startedCharge) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          30,
        );
        this.audio.playPigChargeGrunt(sp.pan, sp.atten);
        this.spawnBurst(
          p.state.x,
          0.25,
          p.state.z,
          p.state.isBoss ? 12 : 6,
          0xcfae68,
          p.state.isBoss ? 3.2 : 2.2,
          p.state.isBoss ? 1.15 : 0.8,
        );
      } else if (res.collidedCharge) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          26,
        );
        this.audio.playFenceImpact(sp.pan, sp.atten);
      }

      if (res.bossPounceLaunch) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          34,
        );
        this.audio.playBossPounce(sp.pan, sp.atten);
        this.spawnBurst(p.state.x, 0.25, p.state.z, 14, 0xd4b678, 3.6, 1.15);
      }
      if (res.bossPounceLand) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          34,
        );
        this.audio.playBossStomp(sp.pan, sp.atten);
        this.trauma = Math.min(1, this.trauma + 0.58);
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2;
          this.spawnBurst(
            p.state.x + Math.cos(ang) * 1.25,
            0.18,
            p.state.z + Math.sin(ang) * 1.25,
            1,
            0xd4b678,
            4.2,
            1.2,
          );
        }
        if (res.bossHitStompPlayer && this.invulnTimer <= 0) {
          this.handlePlayerHit(p.state.x, p.state.z);
        }
      }
      if (res.bossSpinStart) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          32,
        );
        this.audio.playBossSpin(sp.pan, sp.atten);
      }
      if (res.bossFrenzyDash) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          34,
        );
        this.audio.playBossFrenzyDash(sp.pan, sp.atten);
        this.spawnBurst(p.state.x, 0.3, p.state.z, 12, 0xe8b24c, 4.4, 1.15);
      }
      if (res.bossBellowWave) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          36,
        );
        this.audio.playBossBellowShock(sp.pan, sp.atten);
        this.trauma = Math.min(1, this.trauma + 0.56);
        for (let k = 0; k < 20; k++) {
          const ang = (k / 20) * Math.PI * 2;
          this.spawnBurst(
            p.state.x + Math.cos(ang) * 1.6,
            0.38,
            p.state.z + Math.sin(ang) * 1.6,
            1,
            0xebb149,
            4.6,
            1.25,
          );
        }
        if (res.bossHitStompPlayer && this.invulnTimer <= 0) {
          this.handlePlayerHit(p.state.x, p.state.z);
        }
      }
      if (res.bossBarrageVolley && res.bossBarrageVolley.length > 0) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          34,
        );
        this.audio.playBossBarrageThrow(sp.pan, sp.atten);
        this.spawnBurst(p.state.x, 0.75, p.state.z, 10, 0x9b7e58, 3.0, 1.0);
        for (const clod of res.bossBarrageVolley) {
          this.spawnBossClod(clod.startX, clod.startZ, clod.targetX, clod.targetZ, clod.flightSec);
        }
      }

      if (res.bossStompWindup) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          30,
        );
        this.audio.playPigSnort(true, sp.pan, sp.atten);
      }
      if (res.bossStompSlam) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          34,
        );
        this.audio.playBossStomp(sp.pan, sp.atten);
        this.trauma = Math.min(1, this.trauma + 0.62);
        const slamRingRadius = Math.max(1.4, (res.bossQuakeRadius ?? 3.75) * 0.42);
        for (let k = 0; k < 18; k++) {
          const ang = (k / 18) * Math.PI * 2;
          this.spawnBurst(
            p.state.x + Math.cos(ang) * slamRingRadius,
            0.18,
            p.state.z + Math.sin(ang) * slamRingRadius,
            1,
            0xd4b678,
            4.2,
            1.25,
          );
        }
        if (res.bossHitStompPlayer && this.invulnTimer <= 0) {
          this.handlePlayerHit(p.state.x, p.state.z);
        }
      }
      if (res.bossStunned) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          p.state.x,
          p.state.z,
          34,
        );
        this.audio.playBossStunCrash(sp.pan, sp.atten);
        this.trauma = Math.min(1, this.trauma + 0.55);
        this.spawnBurst(p.state.x, 1.0, p.state.z, 20, 0xf2c864, 4.5, 1.25);
        this.showBanner('Король Свиней приголомшений! Подвійна шкода!', 2.3);
      }
      if (res.hitPlayer && this.invulnTimer <= 0 && this.playerY < 1.3) {
        this.handlePlayerHit(p.state.x, p.state.z);
      }
    }

    // Occasional calm pig grunt cue (also helps track the final few calm pigs in Stage 2)
    this.calmGruntTimer -= dt;
    if (this.calmGruntTimer <= 0) {
      this.calmGruntTimer = (this.missionStage === 'kill_pigs' ? 3.8 : 5.2) + Math.random() * 2.6;
      const hearDist = this.missionStage === 'kill_pigs' ? 42 : 22;
      let chosen: PigEntityState | null = null;
      let bestDist = Infinity;
      for (const ps of this.pigStates) {
        if (ps.aiState !== 'wander') continue;
        const d = Math.hypot(ps.x - this.playerX, ps.z - this.playerZ);
        if (d <= hearDist && d < bestDist && (this.missionStage === 'kill_pigs' || Math.random() < 0.45)) {
          bestDist = d;
          chosen = ps;
        }
      }
      if (chosen) {
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          chosen.x,
          chosen.z,
          hearDist,
        );
        this.audio.playPigSnort(false, sp.pan, sp.atten * 0.85);
      }
    }

    separatePigsXZ(this.pigStates, pigObstacles);

    for (const p of this.pigs) {
      if (p.collapseDone) continue;
      const isKing = p.state.archetype === 'king';
      const baseScale = isKing
        ? 1.88
        : p.state.archetype === 'brute'
          ? 1.38
          : p.state.archetype === 'charger'
            ? 1.16
            : p.state.archetype === 'flanker'
              ? 0.99
              : 0.94;

      // Sync pig 3D transform & animations
      if (p.state.aiState === 'dead') {
        const collapseDur = isKing ? 0.65 : 0.42;
        const collapseT = 1 - Math.min(1, p.state.stateTimer / collapseDur);
        p.model.group.position.set(p.state.x, (isKing ? 0.58 : 0.31) * collapseT, p.state.z);
        p.model.group.rotation.set(0, p.state.yaw, collapseT * (Math.PI / 2));
        if (p.model.shadow.visible) p.model.shadow.visible = false;
        p.model.bodyGroup.scale.setScalar(baseScale);

        const mode = p.state.hitFlashTimer > 0 ? 'hit' : 'dead';
        if (p.lastVisualMode !== mode) {
          p.lastVisualMode = mode;
          if (mode === 'hit') {
            p.model.bodyMat.emissive.setHex(0xffffff);
            p.model.bodyMat.emissiveIntensity = 0.7;
          } else {
            p.model.bodyMat.emissive.setHex(0x000000);
            p.model.bodyMat.emissiveIntensity = 0;
            p.model.eyeMat.color.setHex(0x1f1916);
            p.model.eyeMat.emissive.setHex(0x000000);
            p.model.eyeMat.emissiveIntensity = 0;
          }
        }
        if (p.state.stateTimer <= 0 && p.state.hitFlashTimer <= 0) {
          p.collapseDone = true;
        }
        continue;
      }

      const isStunned = (p.state.stunTimer ?? 0) > 0;
      const isStompWindup = (p.state.stompWindup ?? 0) > 0;
      const isWindup = p.state.aiState === 'windup';
      const isIntro = isKing && p.state.bossAttack === 'intro' && (p.state.bossIntroTimer ?? 0) > 0;
      const pounceProg = isKing ? (p.state.pounceProgress ?? 0) : 0;
      const isPounceAirborne = isKing && p.state.bossAttack === 'pounce' && pounceProg > 0;
      const isSpinActive = isKing && p.state.bossAttack === 'spin' && p.state.aiState === 'charge';

      let bodyLiftY = 0;
      let pitchTilt = 0;
      let rollTilt = 0;
      if (isIntro) {
        const introT = Math.min(1, 1 - (p.state.bossIntroTimer ?? 0) / 1.65);
        bodyLiftY = Math.abs(Math.sin(introT * Math.PI * 3)) * 0.28;
        pitchTilt = -0.34 * Math.sin(introT * Math.PI);
        rollTilt = Math.sin(introT * Math.PI * 6) * 0.08;
      } else if (isPounceAirborne) {
        bodyLiftY = Math.sin(pounceProg * Math.PI) * 3.1;
        pitchTilt = -0.44 * Math.cos(pounceProg * Math.PI);
      } else if (isStunned) {
        rollTilt = Math.sin(this.elapsedSec * 14) * 0.14;
        pitchTilt = 0.16;
      } else if (isStompWindup) {
        const wT = Math.min(1, 1 - (p.state.stompWindup ?? 0) / 0.72);
        bodyLiftY = Math.sin(wT * Math.PI * 0.5) * 0.24;
        pitchTilt = -0.22 * wT;
      } else if (isWindup && isKing && p.state.bossAttack === 'barrage') {
        pitchTilt = -0.2;
        bodyLiftY = 0.08;
      } else if (isWindup && isKing && p.state.bossAttack === 'pounce') {
        pitchTilt = 0.18;
      }

      p.model.group.position.set(p.state.x, bodyLiftY, p.state.z);
      p.model.group.rotation.set(pitchTilt, p.state.yaw, rollTilt);
      if (isPounceAirborne) {
        p.model.shadow.position.y = 0.024 - bodyLiftY;
      } else if (p.model.shadow.position.y !== 0.024) {
        p.model.shadow.position.y = 0.024;
      }

      const squashY = isWindup
        ? 0.84
        : isSpinActive
          ? 0.88
          : isStunned
            ? 0.92
            : 1 + Math.sin(p.state.walkPhase * 2) * 0.025;
      const squashXZ = isWindup ? 1.12 : isSpinActive ? 1.14 : isStompWindup ? 1.08 : 1;
      p.model.bodyGroup.scale.set(
        baseScale * squashXZ,
        baseScale * squashY,
        baseScale * squashXZ,
      );

      const swing = isStunned || isPounceAirborne ? 0.12 : Math.sin(p.state.walkPhase) * 0.45;
      if (p.model.legs.length >= 4) {
        p.model.legs[0].rotation.x = swing;
        p.model.legs[1].rotation.x = -swing;
        p.model.legs[2].rotation.x = -swing;
        p.model.legs[3].rotation.x = swing;
      }

      // Boss ground telegraph ring for stomp, quake, bellow, pounce landing zone, and tusk spin
      if (isKing && this.bossTelegraphRing) {
        if (isStompWindup) {
          this.bossTelegraphRing.visible = true;
          this.bossTelegraphRing.position.set(p.state.x, 0.045, p.state.z);
          this.bossTelegraphRing.scale.setScalar(
            p.state.bossAttack === 'quake' ? 5.25 : 3.65,
          );
          this.bossTelegraphRingMat.color.setHex(
            p.state.bossAttack === 'quake' ? 0xef6c3b : 0xebb149,
          );
          this.bossTelegraphRingMat.opacity = 0.44 + 0.28 * Math.sin(this.elapsedSec * 14);
        } else if (isWindup && p.state.bossAttack === 'bellow') {
          this.bossTelegraphRing.visible = true;
          this.bossTelegraphRing.position.set(p.state.x, 0.045, p.state.z);
          this.bossTelegraphRing.scale.setScalar(4.15);
          this.bossTelegraphRingMat.color.setHex(0xe85a3a);
          this.bossTelegraphRingMat.opacity = 0.48 + 0.22 * Math.sin(this.elapsedSec * 16);
        } else if (isPounceAirborne || (isWindup && p.state.bossAttack === 'pounce')) {
          this.bossTelegraphRing.visible = true;
          this.bossTelegraphRing.position.set(
            p.state.pounceTargetX ?? p.state.x,
            0.045,
            p.state.pounceTargetZ ?? p.state.z,
          );
          this.bossTelegraphRing.scale.setScalar(2.85);
          this.bossTelegraphRingMat.color.setHex(0xe88d3a);
          this.bossTelegraphRingMat.opacity = 0.55;
        } else if (isWindup && p.state.bossAttack === 'spin') {
          this.bossTelegraphRing.visible = true;
          this.bossTelegraphRing.position.set(p.state.x, 0.045, p.state.z);
          this.bossTelegraphRing.scale.setScalar(2.15);
          this.bossTelegraphRingMat.color.setHex(0xebb149);
          this.bossTelegraphRingMat.opacity = 0.5;
        } else {
          this.bossTelegraphRing.visible = false;
        }
      }

      // Zero red body emissive glow on all pigs/boars/boss; ultra-subtle King eye glint only
      const mode: 'hit' | 'windup' | 'stunned' | 'stomp' | 'enraged' | 'normal' =
        p.state.hitFlashTimer > 0
          ? 'hit'
          : isStunned
            ? 'stunned'
            : isStompWindup
              ? 'stomp'
              : isWindup
                ? 'windup'
                : isKing && (p.state.bossPhase ?? 1) >= 2
                  ? 'enraged'
                  : 'normal';

      if (p.lastVisualMode !== mode) {
        p.lastVisualMode = mode;
        if (mode === 'hit') {
          p.model.bodyMat.emissive.setHex(0xffffff);
          p.model.bodyMat.emissiveIntensity = 0.72;
        } else {
          p.model.bodyMat.emissive.setHex(0x000000);
          p.model.bodyMat.emissiveIntensity = 0;
          if (isKing) {
            p.model.eyeMat.color.setHex(0x4a1d14);
            p.model.eyeMat.emissive.setHex(0x3a0f08);
            p.model.eyeMat.emissiveIntensity = mode === 'stunned' ? 0.02 : 0.08;
          } else {
            p.model.eyeMat.color.setHex(
              p.state.archetype === 'brute'
                ? 0x422014
                : p.state.archetype === 'charger'
                  ? 0x3b2416
                  : p.state.archetype === 'flanker'
                    ? 0x2e2118
                    : 0x261a14,
            );
            p.model.eyeMat.emissive.setHex(0x000000);
            p.model.eyeMat.emissiveIntensity = 0;
          }
        }
      }
    }

    this.updatePigShadowCasters(this.playerX, this.playerZ);
    this.updateBossClods(dt);
    this.updateParticles(dt);
    this.updateTracers(dt);
    this.updateCameraPose(dt);
  }

  private updatePigShadowCasters(anchorX: number, anchorZ: number): void {
    const allowShadows = !this.isSoftwareGl;
    const shadowSpan = (this.isPcHigh ? 18 : 22) + 2.5;
    const flashFwdX = -Math.sin(this.flashYaw);
    const flashFwdZ = -Math.cos(this.flashYaw);
    const useFlashConeCull = this.blackoutMode && this.phase === 'playing';
    for (const p of this.pigs) {
      let shouldCast = allowShadows && !p.collapseDone;
      if (shouldCast) {
        if (this.blackoutMode) {
          const dx = p.state.x - anchorX;
          const dz = p.state.z - anchorZ;
          const dSq = dx * dx + dz * dz;
          const maxRangeSq = p.state.isBoss ? 48 * 48 : 45 * 45;
          if (dSq > maxRangeSq) {
            shouldCast = false;
          } else if (useFlashConeCull && !p.state.isBoss && dSq > 7 * 7) {
            const dist = Math.sqrt(dSq);
            const dotFwd = (dx * flashFwdX + dz * flashFwdZ) / dist;
            shouldCast = dotFwd >= 0.18;
          }
        } else {
          shouldCast =
            Math.abs(p.state.x - anchorX) <= shadowSpan &&
            Math.abs(p.state.z - anchorZ) <= shadowSpan;
        }
      }
      if (p.lastCastShadow !== shouldCast) {
        p.lastCastShadow = shouldCast;
        for (const m of p.model.shadowCasters) {
          m.castShadow = shouldCast;
        }
      }
    }
  }

  private handlePlayerHit(fromX: number, fromZ: number): void {
    if (this.playerDead || this.catDead) return;
    this.playerHp = Math.max(0, this.playerHp - 1);
    this.invulnTimer = 1.25;
    this.damageFlash = 1.0;
    this.trauma = 0.85;
    this.hitstopTimer = 0.04;
    this.audio.playPlayerHurt();

    const dx = this.playerX - fromX;
    const dz = this.playerZ - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    const pushed = resolveCircleObstacles(
      this.playerX + (dx / d) * 1.1,
      this.playerZ + (dz / d) * 1.1,
      PLAYER_RADIUS,
      getObstaclesForElevation(this.blueprint.obstacles, this.playerY, this.playerZ),
    );
    const clampedHit = clampToBarnFootprint(pushed.x, pushed.z, 0.5);
    this.playerX = clampedHit.x;
    this.playerZ = clampedHit.z;

    if (this.playerHp <= 0) {
      this.playerDead = true;
      this.defeatCollapseTimer = 0.48;
      this.trauma = 0.92;
      this.sprinting = false;
      this.bannerTextUk = null;
      this.bannerTimer = 0;
    } else {
      this.showBanner('Обережно! Кнур зачепив вас', 1.8);
    }
    this.emitHud(true);
  }

  private updateTracers(dt: number): void {
    if (this.activeTracers === 0) return;
    let anyModified = false;
    let remainingActive = 0;
    for (let i = 0; i < TRACER_COUNT; i++) {
      const tr = this.tracers[i];
      if (!tr.active) continue;
      anyModified = true;
      tr.life += dt;
      if (tr.life >= tr.maxLife) {
        tr.active = false;
        _dummy.position.set(0, -20, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      remainingActive += 1;
      const fade = 1 - tr.life / tr.maxLife;
      _dummy.position.set(tr.mx, tr.my, tr.mz);
      _dummy.rotation.set(tr.pitch, tr.yaw, 0, 'YXZ');
      _dummy.scale.set(fade, fade, tr.length);
      _dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.activeTracers = remainingActive;
    if (anyModified) {
      this.tracerMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateParticles(dt: number): void {
    if (this.activeParticles === 0) return;
    let anyModified = false;
    let remainingActive = 0;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const s = this.particles[i];
      if (!s.active) continue;
      anyModified = true;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        _dummy.position.set(0, -20, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      remainingActive += 1;
      s.vy -= 9.5 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.03, s.y + s.vy * dt);
      s.z += s.vz * dt;
      const t = 1 - s.life / s.maxLife;
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.scale.setScalar(s.scale * t);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.activeParticles = remainingActive;
    if (anyModified) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateBossClods(dt: number): void {
    if (this.activeBossClods === 0 || !this.bossClodMesh) return;
    let anyModified = false;
    let remaining = 0;
    for (let i = 0; i < BOSS_CLOD_COUNT; i++) {
      const c = this.bossClods[i];
      if (!c.active) continue;
      anyModified = true;
      c.life += dt;
      const u = Math.min(1, c.life / Math.max(0.05, c.maxLife));
      c.x = c.startX + (c.targetX - c.startX) * u;
      c.z = c.startZ + (c.targetZ - c.startZ) * u;
      c.y = 1.35 * (1 - u) + 0.18 * u + Math.sin(u * Math.PI) * 2.2;

      if (u >= 1) {
        c.active = false;
        _dummy.position.set(0, -20, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.bossClodMesh.setMatrixAt(i, _dummy.matrix);
        this.spawnBurst(c.targetX, 0.2, c.targetZ, 8, 0x8f7450, 3.2, 0.95);
        const sp = computeAudioPanAndAtten(
          this.playerX,
          this.playerZ,
          this.playerYaw,
          c.targetX,
          c.targetZ,
          28,
        );
        this.audio.playImpact('hay', sp.pan, sp.atten);
        if (
          this.playerY < 1.25 &&
          this.invulnTimer <= 0 &&
          Math.hypot(this.playerX - c.targetX, this.playerZ - c.targetZ) <= 1.3
        ) {
          this.handlePlayerHit(c.targetX, c.targetZ);
        }
        continue;
      }

      remaining += 1;
      _dummy.position.set(c.x, c.y, c.z);
      _dummy.rotation.set(c.life * 7.5, c.life * 5.2, 0);
      _dummy.scale.setScalar(1.0);
      _dummy.updateMatrix();
      this.bossClodMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.activeBossClods = remaining;
    if (anyModified) {
      this.bossClodMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateCameraPose(dt: number): void {
    const shake = this.trauma * this.trauma;
    const shakeYaw = (Math.random() - 0.5) * 0.06 * shake;
    const shakePitch = (Math.random() - 0.5) * 0.05 * shake;

    // Smooth sprint FOV kick
    const targetFov = this.baseFov + (this.sprinting ? 3.5 : 0);
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, 10 * dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.025) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Steady eye height above current floor/stair elevation (smooth collapse drop & roll on defeat)
    const collapseT = this.playerDead ? 1 - this.defeatCollapseTimer / 0.48 : 0;
    const eyeDrop = collapseT * 0.46;
    const rollAngle = collapseT * 0.24;
    this.camera.position.set(this.playerX, this.playerY + 1.56 - eyeDrop, this.playerZ);
    this.camera.rotation.set(this.playerPitch + shakePitch, this.playerYaw + shakeYaw, rollAngle);

    // Physical weapon sway (figure-8 walk + subtle idle breath + look inertia + recoil)
    const walkAmp = this.sprinting ? 0.011 : 0.007;
    const swayX = Math.cos(this.walkSwayPhase * 0.5) * walkAmp + this.lookSwayX;
    const swayY =
      Math.abs(Math.sin(this.walkSwayPhase)) * walkAmp * 0.9 +
      Math.sin(this.elapsedSec * 1.9) * 0.0022 +
      this.lookSwayY;
    this.viewModelRoot.position.set(
      0.24 + swayX,
      -0.22 + swayY - this.equipAnim * 0.14 + this.recoilAmount * 0.04,
      -0.44 + this.recoilAmount * 0.11,
    );
    this.viewModelRoot.rotation.set(
      this.recoilAmount * 0.34 - this.equipAnim * 0.45,
      -this.lookSwayX * 0.85,
      -swayX * 0.75,
    );
    if (this.blackoutMode && this.flashlightBeamPivot && this.flashlightHandGroup) {
      const flashOffsetScale = Math.min(1, Math.max(0.5, this.camera.aspect * 1.15));
      const flashX = -0.185 * flashOffsetScale;
      const flashSpotX = -0.38 * flashOffsetScale;
      const flashBounceX = -0.32 * flashOffsetScale;
      this.flashlightSpot.position.set(flashSpotX, -0.24, -0.48);
      if (this.flashlightBounce) this.flashlightBounce.position.set(flashBounceX, -0.24, -0.82);
      if (this.flashlightBeamCone) {
        this.flashlightBeamCone.position.set(flashBounceX, -0.22, -0.46);
        const needRayRefresh =
          Number.isNaN(this.lastFlashRayX) ||
          Math.abs(this.playerX - this.lastFlashRayX) > 0.04 ||
          Math.abs(this.playerY - this.lastFlashRayY) > 0.04 ||
          Math.abs(this.playerZ - this.lastFlashRayZ) > 0.04 ||
          Math.abs(wrapAngleRad(this.flashYaw - this.lastFlashRayYaw)) > 0.025;
        if (needRayRefresh) {
          this.lastFlashRayX = this.playerX;
          this.lastFlashRayY = this.playerY;
          this.lastFlashRayZ = this.playerZ;
          this.lastFlashRayYaw = this.flashYaw;
          const obs = getObstaclesForElevation(this.blueprint.obstacles, this.playerY, this.playerZ);
          const aimYaw = this.flashYaw + FLASHLIGHT_LEFT_AIM_YAW;
          this.lastFlashRayClear = raycastObstaclesXZ(
            this.playerX,
            this.playerZ,
            -Math.sin(aimYaw),
            -Math.cos(aimYaw),
            9.5,
            obs,
            0.9,
          );
        }
        const beamClear = this.lastFlashRayClear;
        this.flashlightBeamCone.scale.z = Math.max(0.08, Math.min(1, beamClear / 9.5));
        if (this.flashlightBeamConeMat) {
          this.flashlightBeamConeMat.opacity = 0.08 * Math.min(1, beamClear / 2.2);
        }
      }

      const breathX = Math.sin(this.elapsedSec * 1.35) * 0.0055;
      const breathY = Math.cos(this.elapsedSec * 1.85) * 0.0055;
      const handWalkX = Math.cos(this.walkSwayPhase * 0.5) * walkAmp * 1.15;
      const handWalkY = Math.abs(Math.sin(this.walkSwayPhase)) * walkAmp * 1.05;

      // World-space beam lag decoupled cleanly via quaternion relative to camera (zero Euler twist)
      _q1.copy(this.camera.quaternion).invert();
      _q2.setFromEuler(
        _e1.set(
          this.flashPitch + breathY * 0.45 + handWalkY * 0.65,
          this.flashYaw + breathX * 0.45,
          0,
          'YXZ',
        ),
      );
      this.flashlightBeamPivot.quaternion.multiplyQuaternions(_q1, _q2);

      // Hand flashlight stays anchored in lower-left corner and pivots around the wrist toward the lagging beam
      const relYaw = wrapAngleRad(this.flashYaw - this.playerYaw);
      const relPitch = this.flashPitch - this.playerPitch;
      const baseHandY = this.camera.aspect < 1 ? -0.155 : -0.17;
      this.flashlightHandGroup.position.set(
        flashX + handWalkX * 0.75,
        baseHandY + handWalkY * 0.75 + breathY * 0.25,
        -0.25 + this.recoilAmount * 0.02,
      );
      this.flashlightHandGroup.rotation.set(
        relPitch * 0.65 + handWalkY * 0.8 + breathY * 0.55 + this.recoilAmount * 0.04,
        relYaw * 0.55 - handWalkX * 0.65 + breathX * 0.5,
        -handWalkX * 0.85 - relYaw * 0.22,
      );
      if (this.isPcHigh) {
        this.camera.updateMatrixWorld();
        this.flashlightBeamPivot.updateMatrixWorld(true);
        this.syncSssProxyLight();
      }
    }
  }

  private stepTitleCamera(dt: number): void {
    this.titlePanTime += dt;
    const t = this.titlePanTime * 0.2;
    const cx = Math.sin(t) * 7.8;
    const cz = 14.2 - Math.cos(t * 0.7) * 9.0;
    this.camera.position.set(cx, 3.05, cz);
    _v1.set(0, 1.4, -7.0);
    this.camera.lookAt(_v1);

    if (this.blackoutMode && this.flashlightBeamPivot) {
      const scanYaw = Math.sin(this.titlePanTime * 0.85) * 0.18;
      const scanPitch = -0.04 + Math.cos(this.titlePanTime * 0.6) * 0.045;
      this.flashlightBeamPivot.rotation.set(scanPitch, scanYaw, 0, 'YXZ');
      if (this.isPcHigh) {
        this.camera.updateMatrixWorld();
        this.flashlightBeamPivot.updateMatrixWorld(true);
        this.syncSssProxyLight();
      }
    }

    this.catModel.tailPivot.rotation.z = Math.sin(this.titlePanTime * 2.8) * 0.22;
    for (const p of this.pigs) {
      p.state.walkPhase += dt * 1.8;
      p.model.group.rotation.y += dt * 0.2;
      if (p.model.legs.length >= 4) {
        const s = Math.sin(p.state.walkPhase) * 0.2;
        p.model.legs[0].rotation.x = s;
        p.model.legs[1].rotation.x = -s;
      }
    }
    for (const slot of this.gunSlots) {
      slot.group.rotation.y += dt * 1.1;
    }
  }

  private updateSunShadowAnchor(anchorX: number, anchorZ: number): void {
    if (!this.sunLight || !this.sunLight.castShadow) return;
    // Snap shadow camera target to shadow-texel grid so shadow edges never swim during motion
    const shadowRes = this.isPcHigh ? 2048 : 1024;
    const frustumSpan = this.isPcHigh ? 36 : 44;
    const texelStep = (frustumSpan / shadowRes) * 4;
    const sx = Math.round(anchorX / texelStep) * texelStep;
    const sz = Math.round(anchorZ / texelStep) * texelStep;
    if (
      Math.abs(sx - this.sunLight.target.position.x) < 0.01 &&
      Math.abs(sz - this.sunLight.target.position.z) < 0.01
    ) {
      return;
    }
    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.position.set(sx + 16, 20, sz + 12);
    this.sunLight.target.updateMatrixWorld();
    if (!this.blackoutMode) {
      this.syncSssProxyLight();
    }
  }

  private updateLanternLightPool(anchorX: number, anchorZ: number): void {
    const slots = this.lanternPool.length;
    if (slots === 0 || this.blackoutMode) return;

    const isFlickering = this.phase === 'playing' && this.flickerTimer > 0;
    const movedSq =
      (anchorX - this.lastLanternAnchorX) * (anchorX - this.lastLanternAnchorX) +
      (anchorZ - this.lastLanternAnchorZ) * (anchorZ - this.lastLanternAnchorZ);
    if (movedSq < 0.06 && !isFlickering && !this.lastLanternFlickerActive) {
      return;
    }

    if (movedSq >= 0.06) {
      this.lastLanternAnchorX = anchorX;
      this.lastLanternAnchorZ = anchorZ;
      for (let s = 0; s < slots; s++) {
        this.topLanternIndices[s] = -1;
        this.topLanternDistSq[s] = Infinity;
      }

      const list = this.allLanternPositions;
      for (let i = 0; i < list.length; i++) {
        const lp = list[i];
        const dx = lp.x - anchorX;
        const dz = lp.z - anchorZ;
        const dSq = dx * dx + dz * dz;
        for (let s = 0; s < slots; s++) {
          if (dSq < this.topLanternDistSq[s]) {
            for (let k = slots - 1; k > s; k--) {
              this.topLanternDistSq[k] = this.topLanternDistSq[k - 1];
              this.topLanternIndices[k] = this.topLanternIndices[k - 1];
            }
            this.topLanternDistSq[s] = dSq;
            this.topLanternIndices[s] = i;
            break;
          }
        }
      }
    }

    this.lastLanternFlickerActive = isFlickering;
    const list = this.allLanternPositions;
    const baseIntensity = this.isPcHigh ? 11.5 : 8.8;
    for (let s = 0; s < slots; s++) {
      const idx = this.topLanternIndices[s];
      const light = this.lanternPool[s];
      if (idx < 0) {
        light.intensity = 0;
        continue;
      }
      const lp = list[idx];
      const dist = Math.sqrt(this.topLanternDistSq[s]);
      light.position.set(lp.x, lp.y - 0.18, lp.z);
      let intensity = dist <= 22 ? baseIntensity : baseIntensity * Math.max(0.25, 1 - (dist - 22) / 14);
      if (isFlickering && s === this.flickerSlot) {
        const p = 1 - this.flickerTimer / Math.max(0.01, this.flickerDuration);
        const dip = 1 - 0.54 * Math.sin(p * Math.PI) * (0.62 + 0.38 * Math.cos(p * Math.PI * 3));
        intensity *= Math.max(0.32, dip);
      }
      light.intensity = intensity;
    }
  }

  private emitHud(force = false): void {
    if (!force && this.hudSyncTimer < 0.08) {
      return;
    }
    this.hudSyncTimer = 0;

    const { prompt } = this.getNearestInteractPrompt();
    const promptKey = prompt ? `${prompt.kind}:${prompt.targetId}` : '';

    this.lastPromptKey = promptKey;

    const currentAmmo = this.activeWeapon ? (this.weaponAmmo[this.activeWeapon] ?? 0) : 0;
    const currentMaxAmmo = this.activeWeapon ? (this.weaponMaxAmmo[this.activeWeapon] ?? 0) : 0;
    const pigsAlive = countLivingPigs(this.pigStates);
    const pigsTotal = this.pigStates.length;

    const kingActor = this.pigById.get('pig-king-boss');
    const kingPig = kingActor && kingActor.state.aiState !== 'dead' ? kingActor.state : null;
    const inBossHall = isPlayerDeepInBossHall(this.playerX, this.playerZ);
    let bossStatus: HudBossStatus | null = null;
    if (kingPig && (this.bossEnteredHall || inBossHall)) {
      const atk = kingPig.bossAttack ?? 'none';
      const attackLabelUk =
        (kingPig.bossIntroTimer ?? 0) > 0
          ? 'Вихід Короля'
          : atk === 'pounce'
            ? 'Стрибок'
            : atk === 'spin'
              ? 'Вихор іклами'
              : atk === 'barrage'
                ? 'Глиняний залп'
                : atk === 'stomp'
                  ? 'Сейсмічний тупіт'
                  : atk === 'quake'
                    ? 'Подвійний землетрус'
                    : atk === 'frenzy'
                      ? 'Шалений ривок'
                      : atk === 'bellow'
                        ? 'Оглушливий рев'
                        : atk === 'charge'
                          ? 'Таран'
                          : null;
      const displayHp = Math.max(0, Math.ceil(kingPig.hp));
      bossStatus = {
        nameUk: 'Король Свиней',
        hp: displayHp,
        maxHp: kingPig.maxHp,
        phase: kingPig.bossPhase ?? 1,
        stunned: (kingPig.stunTimer ?? 0) > 0,
        introActive: (kingPig.bossIntroTimer ?? 0) > 0,
        attackLabelUk,
      };
    }

    const bossSig = bossStatus
      ? `${bossStatus.hp}/${bossStatus.maxHp}|p${bossStatus.phase}|s${bossStatus.stunned ? 1 : 0}|a${bossStatus.attackLabelUk ?? ''}`
      : 'none';
    const hudSig = `${this.phase}|${this.outcome ?? ''}|${this.missionStage}|${this.catFound ? 1 : 0}|${this.kingDefeated ? 1 : 0}|${this.kingRewardClaimed ? 1 : 0}|${pigsAlive}|${pigsTotal}|${this.isNewRecord ? 1 : 0}|${this.playerHp}/${this.playerMaxHp}|${Math.round(this.elapsedSec)}|${Math.round(this.damageFlash * 20)}|${this.activeWeapon ?? ''}|${currentAmmo}|${this.gunsFound}|${this.boarsKilled}|${this.sprinting ? 1 : 0}|${promptKey}|${this.bannerTextUk ?? ''}|${this.hitMarkerKind ?? ''}|${this.audio.isMuted() ? 1 : 0}|${this.ownedWeapons.length}|${this.blackoutMode ? 1 : 0}|${bossSig}`;

    if (!force && hudSig === this.lastHudSig) {
      return;
    }
    this.lastHudSig = hudSig;

    this.onHudUpdate({
      phase: this.phase,
      outcome: this.outcome,
      missionStage: this.missionStage,
      catFound: this.catFound,
      pigsAlive,
      pigsTotal,
      kingDefeated: this.kingDefeated,
      kingRewardClaimed: this.kingRewardClaimed,
      hp: this.playerHp,
      maxHp: this.playerMaxHp,
      elapsedSec: this.elapsedSec,
      bestTimeSec: this.bestTimeSec,
      isNewRecord: this.isNewRecord,
      catAngered: this.catAngered,
      catShotsTaken: this.catShotsTaken,
      activeWeapon: this.activeWeapon,
      ownedWeapons: [...this.ownedWeapons],
      ammo: currentAmmo,
      maxAmmo: currentMaxAmmo,
      weaponAmmo: { ...this.weaponAmmo },
      weaponMaxAmmo: { ...this.weaponMaxAmmo },
      gunsFound: this.gunsFound,
      totalGunsInRun: this.totalGunsInRun,
      boarsKilled: this.boarsKilled,
      hitMarkerKind: this.hitMarkerKind,
      sprinting: this.sprinting,
      interactPrompt: prompt,
      damageFlash: this.damageFlash,
      muted: this.audio.isMuted(),
      masterVolume: this.audio.getVolume(),
      mouseSensitivity: this.mouseSensitivity,
      isTouchDevice: this.isTouchDevice,
      isPcDevice: this.isPcDevice,
      blackoutMode: this.blackoutMode,
      bannerTextUk: this.bannerTextUk,
      boss: bossStatus,
    });
  }

  private afterDraw(cb: () => void): void {
    const backend = this.renderer.backend as { isWebGLBackend?: boolean } | undefined;
    if (!backend?.isWebGLBackend) {
      this.frameId = requestAnimationFrame(cb);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext | null;
    const sync = gl && gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl?.flush?.();
    if (!sync || !gl) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.destroyed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.destroyed || !this.ready) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.phase === 'title') {
      this.stepTitleCamera(dt);
      this.updateSunShadowAnchor(this.camera.position.x, this.camera.position.z - 8);
      this.updateLanternLightPool(this.camera.position.x, this.camera.position.z);
      this.updatePigShadowCasters(this.camera.position.x, this.camera.position.z);
    } else if (this.phase === 'playing') {
      this.stepSimulation(dt);
      this.updateSunShadowAnchor(this.playerX, this.playerZ);
      this.updateLanternLightPool(this.playerX, this.playerZ);
      this.hudSyncTimer += dt;
      this.emitHud(false);
    }

    const canvasReady = this.syncRendererSize();
    if (this.phase === 'paused' || this.phase === 'gameover') {
      if (this.sceneDirty && canvasReady && this.canRenderFrame()) {
        if (this.renderPipeline) {
          this.renderPipeline.render();
        } else {
          this.renderer.render(this.scene, this.camera);
        }
        this.sceneDirty = false;
      }
    } else if (canvasReady && this.canRenderFrame()) {
      if (this.renderPipeline) {
        this.renderPipeline.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      this.sceneDirty = false;
    }

    const isWebGLBackend = Boolean(
      (this.renderer.backend as { isWebGLBackend?: boolean } | undefined)?.isWebGLBackend,
    );
    if (this.isSoftwareGl && isWebGLBackend) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    const canvas = this.renderer?.domElement;
    if (canvas) {
      this.unbindCanvasEvents(canvas);
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
    }
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousemove', this.onWindowMouseMove);
    window.removeEventListener('mouseup', this.onWindowMouseUp);

    this.renderPipeline?.dispose();
    this.renderPipeline = null;

    for (const d of this.disposables) {
      d.dispose();
    }
    if (this.scene) {
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
    }
    if (this.renderer && this.renderer.hasInitialized()) {
      void this.renderer.dispose();
    }
    disposeSharedModelCaches();
    setPigFurTexture(null);
    this.audio.dispose();
  }
}
