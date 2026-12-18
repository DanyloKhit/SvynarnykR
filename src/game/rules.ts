import {
  clampToBarnFootprint,
  raycastCircleXZ,
  raycastObstaclesXZ,
  resolveCircleObstacles,
} from './barnLayout';
import type {
  AABB,
  GunPickupState,
  PigEntityState,
  SpawnPoint,
  WeaponId,
  WeaponSpec,
} from './types';

export const MAX_PLAYER_HP = 3;
export const BOSS_MAX_HP = 152;
export const BOSS_REWARD_BONUS_HP = 1;
export const CAT_INTERACT_RADIUS = 2.35;
export const TYRCHYK_INTERACT_RADIUS = 1.95;
export const GUN_INTERACT_RADIUS = 2.15;
export const GUN_SPAWNS_PER_RUN = 8;
export const BEST_TIME_STORAGE_KEY = 'svynarnyk_best_time_sec_v1';
export const AUDIO_VOLUME_STORAGE_KEY = 'svynarnyk_audio_vol_v1';
export const MOUSE_SENS_STORAGE_KEY = 'svynarnyk_mouse_sens_v1';
export const BLACKOUT_MODE_STORAGE_KEY = 'svynarnyk_blackout_mode_v1';

export function isPlayerDeepInBossHall(x: number, z: number): boolean {
  return Math.abs(x) <= 13.5 && z <= -64.5;
}

export function computeBossPhase(hp: number, maxHp: number): 1 | 2 | 3 | 4 {
  const safeMax = Math.max(1, maxHp);
  const ratio = hp / safeMax;
  if (ratio <= 0.25) return 4;
  if (ratio <= 0.5) return 3;
  if (ratio <= 0.75) return 2;
  return 1;
}

export interface DeviceEnvProbe {
  hasOntouchStart: boolean;
  maxTouchPoints: number;
  hasFinePointer: boolean;
  hasHover: boolean;
  userAgent: string;
  screenWidth: number;
  screenHeight: number;
}

/**
 * Distinguishes PCs/laptops (including touchscreen Windows/Linux laptops)
 * from mobile phones and tablets so PC-only graphics & flashlight mode gate accurately.
 */
export function detectDesktopPc(env: DeviceEnvProbe): boolean {
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(env.userAgent)) {
    return false;
  }
  if (env.hasFinePointer && env.hasHover) {
    return true;
  }
  const hasTouch = env.hasOntouchStart || env.maxTouchPoints > 0;
  if (hasTouch && Math.min(env.screenWidth, env.screenHeight) <= 1024) {
    return false;
  }
  return !hasTouch || env.screenWidth >= 1100;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  shotgun: {
    id: 'shotgun',
    nameUk: 'Обріз',
    roleUk: 'Потужний дріб',
    maxAmmo: 8,
    pellets: 6,
    spreadRad: 0.125,
    range: 12.5,
    cooldownSec: 0.62,
    damage: 2,
    knockback: 9.0,
    recoilKick: 0.95,
    colorHex: 0x8a522a,
  },
  revolver: {
    id: 'revolver',
    nameUk: 'Наган',
    roleUk: 'Точний постріл',
    maxAmmo: 10,
    pellets: 1,
    spreadRad: 0.01,
    range: 22,
    cooldownSec: 0.34,
    damage: 2,
    knockback: 6.0,
    recoilKick: 0.58,
    colorHex: 0x45494e,
  },
  carbine: {
    id: 'carbine',
    nameUk: 'Карабін',
    roleUk: 'Швидка черга',
    maxAmmo: 15,
    pellets: 1,
    spreadRad: 0.025,
    range: 24,
    cooldownSec: 0.22,
    damage: 1,
    knockback: 4.5,
    recoilKick: 0.38,
    colorHex: 0x6b4728,
  },
};

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Pick 1 randomized cat hiding spot, 1 concealed Тирчик spot, and 8 randomized gun spots.
 */
export function selectRunSpawns(
  catSpots: readonly SpawnPoint[],
  gunSpots: readonly SpawnPoint[],
  rng: () => number = Math.random,
  excludeCatSpotId?: string | null,
  tyrchykSpots?: readonly SpawnPoint[],
  excludeTyrchykSpotId?: string | null,
): { catSpot: SpawnPoint; gunPickups: GunPickupState[]; tyrchykSpot: SpawnPoint | null } {
  const catPool =
    excludeCatSpotId && catSpots.length > 1
      ? catSpots.filter((s) => s.id !== excludeCatSpotId)
      : [...catSpots];
  const catIdx = Math.floor(rng() * catPool.length);
  const catSpot = catPool[catIdx];

  let tyrchykSpot: SpawnPoint | null = null;
  if (tyrchykSpots && tyrchykSpots.length > 0) {
    const farFromCat = tyrchykSpots.filter(
      (t) =>
        t.id !== excludeTyrchykSpotId &&
        (Math.hypot(t.x - catSpot.x, t.z - catSpot.z) > 2.2 || Math.abs(t.y - catSpot.y) > 1.0),
    );
    const tPool =
      farFromCat.length > 0
        ? farFromCat
        : tyrchykSpots.filter((t) => t.id !== excludeTyrchykSpotId);
    const finalTPool = tPool.length > 0 ? tPool : tyrchykSpots;
    tyrchykSpot = finalTPool[Math.floor(rng() * finalTPool.length)];
  }

  const pool = [...gunSpots];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  // Randomized 6-weapon pool: all 3 archetypes shuffled + 3 random extra weapons
  const allWeapons: WeaponId[] = ['shotgun', 'revolver', 'carbine'];
  const weaponOrder: WeaponId[] = [...allWeapons];
  for (let i = weaponOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = weaponOrder[i];
    weaponOrder[i] = weaponOrder[j];
    weaponOrder[j] = tmp;
  }
  const count = Math.min(GUN_SPAWNS_PER_RUN, pool.length);
  while (weaponOrder.length < count) {
    weaponOrder.push(allWeapons[Math.floor(rng() * allWeapons.length)]);
  }

  const gunPickups: GunPickupState[] = [];
  for (let i = 0; i < count; i++) {
    const spot = pool[i];
    const wId = weaponOrder[i % weaponOrder.length];
    const spec = WEAPONS[wId];
    gunPickups.push({
      id: `pickup-${spot.id}`,
      weaponId: wId,
      x: spot.x,
      y: spot.y,
      z: spot.z,
      ammo: spec.maxAmmo,
      collected: false,
    });
  }

  return { catSpot, gunPickups, tyrchykSpot };
}

export function countLivingPigs(pigs: readonly PigEntityState[]): number {
  let alive = 0;
  for (let i = 0; i < pigs.length; i++) {
    if (pigs[i].aiState !== 'dead') alive += 1;
  }
  return alive;
}

export function computeCatProximityRatio(distance: number): number {
  // 0 when >= 22m away, 1 when <= 1.8m away
  const clamped = Math.max(0, Math.min(1, (22 - distance) / (22 - 1.8)));
  return clamped;
}

export function pickNextCatSpot(
  currentSpotId: string,
  catSpots: readonly SpawnPoint[],
  playerX: number,
  playerZ: number,
  rng: () => number = Math.random,
): SpawnPoint {
  const candidates = catSpots.filter(
    (s) => s.id !== currentSpotId && Math.hypot(s.x - playerX, s.z - playerZ) >= 7.0,
  );
  const pool = candidates.length > 0 ? candidates : catSpots.filter((s) => s.id !== currentSpotId);
  if (pool.length === 0) return catSpots[0];
  return pool[Math.floor(rng() * pool.length)];
}

export function formatTimeUk(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function loadBestTimeSec(): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(BEST_TIME_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

export function isFasterRecord(clearSec: number, prevBestSec: number | null): boolean {
  if (!Number.isFinite(clearSec) || clearSec <= 0) return false;
  return prevBestSec === null || clearSec < prevBestSec;
}

export function saveBestTimeIfFaster(clearSec: number): number {
  const prev = loadBestTimeSec();
  const next = prev === null ? clearSec : Math.min(prev, clearSec);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(BEST_TIME_STORAGE_KEY, next.toFixed(2));
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadAudioVolume(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0.85;
    const raw = window.localStorage.getItem(AUDIO_VOLUME_STORAGE_KEY);
    if (!raw) return 0.85;
    const val = Number(raw);
    return Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 0.85;
  } catch {
    return 0.85;
  }
}

export function saveAudioVolume(vol: number): number {
  const clamped = Math.max(0, Math.min(1, vol));
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AUDIO_VOLUME_STORAGE_KEY, clamped.toFixed(2));
    }
  } catch {
    // ignore storage errors
  }
  return clamped;
}

export function loadMouseSens(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 1.0;
    const raw = window.localStorage.getItem(MOUSE_SENS_STORAGE_KEY);
    if (!raw) return 1.0;
    const val = Number(raw);
    return Number.isFinite(val) ? Math.max(0.4, Math.min(2.2, val)) : 1.0;
  } catch {
    return 1.0;
  }
}

export function saveMouseSens(sens: number): number {
  const clamped = Math.max(0.4, Math.min(2.2, sens));
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MOUSE_SENS_STORAGE_KEY, clamped.toFixed(2));
    }
  } catch {
    // ignore storage errors
  }
  return clamped;
}

export function loadBlackoutMode(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const saved = window.localStorage.getItem(BLACKOUT_MODE_STORAGE_KEY);
    return saved === null ? true : saved !== '0';
  } catch {
    return true;
  }
}

export function saveBlackoutMode(enabled: boolean): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(BLACKOUT_MODE_STORAGE_KEY, enabled ? '1' : '0');
    }
  } catch {
    // ignore storage errors
  }
  return enabled;
}

export interface FlashlightWorldState {
  yaw: number;
  pitch: number;
}

export function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * True Granny-style weighted flashlight follow:
 * The flashlight holds its own world-space orientation and smoothly glides
 * behind camera movement with organic angular inertia (zero snap or reversal).
 */
export function stepWorldFlashlightFollow(
  flashYaw: number,
  flashPitch: number,
  targetYaw: number,
  targetPitch: number,
  dt: number,
): FlashlightWorldState {
  const maxYawLag = 0.52;
  const maxPitchLag = 0.32;
  const clampedYawDiff = Math.max(
    -maxYawLag,
    Math.min(maxYawLag, wrapAngleRad(targetYaw - flashYaw)),
  );
  const clampedPitchDiff = Math.max(
    -maxPitchLag,
    Math.min(maxPitchLag, targetPitch - flashPitch),
  );
  const baseYaw = targetYaw - clampedYawDiff;
  const basePitch = targetPitch - clampedPitchDiff;

  const safeDt = Math.max(0, dt);
  const alphaYaw = 1 - Math.exp(-3.85 * safeDt);
  const alphaPitch = 1 - Math.exp(-4.4 * safeDt);

  return {
    yaw: baseYaw + clampedYawDiff * alphaYaw,
    pitch: basePitch + clampedPitchDiff * alphaPitch,
  };
}

export function computeAudioPanAndAtten(
  listenerX: number,
  listenerZ: number,
  listenerYaw: number,
  srcX: number,
  srcZ: number,
  maxDist = 28,
): { pan: number; atten: number; dist: number } {
  const dx = srcX - listenerX;
  const dz = srcZ - listenerZ;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) {
    return { pan: 0, atten: 1, dist };
  }
  const rightX = Math.cos(listenerYaw);
  const rightZ = -Math.sin(listenerYaw);
  const dotRight = (dx / dist) * rightX + (dz / dist) * rightZ;
  const pan = Math.max(-1, Math.min(1, dotRight));
  const atten = Math.max(0, Math.min(1, 1 - dist / Math.max(1, maxDist)));
  return { pan, atten, dist };
}

export interface PigUpdateContext {
  playerX: number;
  playerY?: number;
  playerZ: number;
  obstacles: readonly AABB[];
  activeAttackTokens: number;
  maxAttackTokens: number;
  elapsedSec: number;
  rng: () => number;
  flashlight?: {
    x: number;
    z: number;
    yaw: number;
    active: boolean;
  };
}

export interface BossBarrageClod {
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  flightSec: number;
}

export interface PigStepResult {
  hitPlayer: boolean;
  startedWindup: boolean;
  startedCharge: boolean;
  collidedCharge: boolean;
  bossStunned?: boolean;
  bossIntroStarted?: boolean;
  bossStompWindup?: boolean;
  bossStompSlam?: boolean;
  bossHitStompPlayer?: boolean;
  bossQuakeRadius?: number;
  bossPounceLaunch?: boolean;
  bossPounceLand?: boolean;
  bossSpinStart?: boolean;
  bossFrenzyDash?: boolean;
  bossBellowWave?: boolean;
  bossBarrageVolley?: BossBarrageClod[];
}

function hasWideClearLos(
  ox: number,
  oz: number,
  tx: number,
  tz: number,
  dist: number,
  obstacles: readonly AABB[],
  halfWidth: number,
): boolean {
  if (dist <= 0.1) return true;
  const nx = (tx - ox) / dist;
  const nz = (tz - oz) / dist;
  const px = -nz;
  const pz = nx;
  for (const offset of [0, -halfWidth, halfWidth]) {
    const los = raycastObstaclesXZ(
      ox + px * offset,
      oz + pz * offset,
      nx,
      nz,
      dist,
      obstacles,
      0.45,
    );
    if (los < dist - 0.35) return false;
  }
  return true;
}

function probeWhiskerClear(
  x: number,
  z: number,
  dx: number,
  dz: number,
  probeDist: number,
  obstacles: readonly AABB[],
): number {
  const px = -dz;
  const pz = dx;
  let minClear = raycastObstaclesXZ(x, z, dx, dz, probeDist, obstacles, 0.45);
  for (const side of [-0.6, 0.6]) {
    const c = raycastObstaclesXZ(
      x + px * side,
      z + pz * side,
      dx,
      dz,
      probeDist,
      obstacles,
      0.45,
    );
    if (c < minClear) minClear = c;
  }
  return minClear;
}

/**
 * Steer wandering/stalking pigs around corners using shoulder-padded whisker probes
 * so they glide smoothly past fences & hay bales instead of clipping corners.
 */
function steerAroundObstacles(
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  obstacles: readonly AABB[],
): { x: number; z: number } {
  const probeDist = 2.05;
  const centerClear = probeWhiskerClear(x, z, dirX, dirZ, probeDist, obstacles);
  if (centerClear >= probeDist - 0.15) {
    return { x: dirX, z: dirZ };
  }
  const baseAngle = Math.atan2(dirZ, dirX);
  let bestAngle = baseAngle;
  let bestClear = centerClear;
  for (const offset of [0.58, -0.58, 1.08, -1.08]) {
    const ax = Math.cos(baseAngle + offset);
    const az = Math.sin(baseAngle + offset);
    const clear = probeWhiskerClear(x, z, ax, az, probeDist, obstacles);
    if (clear > bestClear + 0.12) {
      bestClear = clear;
      bestAngle = baseAngle + offset;
    }
  }
  return { x: Math.cos(bestAngle), z: Math.sin(bestAngle) };
}

/**
 * Startle nearby calm pigs and alert patrolling boars toward nearby gunshots.
 */
export function notifyPigsOfGunshot(
  pigs: PigEntityState[],
  shotX: number,
  shotZ: number,
  shooterY = 0,
  rng: () => number = Math.random,
): void {
  if (shooterY >= 1.5) return;
  for (let i = 0; i < pigs.length; i++) {
    const p = pigs[i];
    if (p.aiState === 'dead') continue;
    const dx = p.x - shotX;
    const dz = p.z - shotZ;
    const dist = Math.hypot(dx, dz);
    if (p.archetype === 'calm') {
      if (dist < 11.5 && dist > 0.2) {
        const fleeAngle = Math.atan2(dz, dx) + (rng() - 0.5) * 0.65;
        p.targetX = p.x + Math.cos(fleeAngle) * 4.2;
        p.targetZ = p.z + Math.sin(fleeAngle) * 4.2;
        p.pauseTimer = 0;
        p.panicTimer = 2.4;
        p.stateTimer = 2.2;
      }
    } else if (dist < 15.5 && p.aiState === 'wander') {
      p.lastAlertX = shotX;
      p.lastAlertZ = shotZ;
      p.alertTimer = 4.2;
      p.pauseTimer = 0;
    }
  }
}

function findClearestEscapeAngle(x: number, z: number, obstacles: readonly AABB[], rng: () => number): number {
  let bestAngle = rng() * Math.PI * 2;
  let bestClear = -1;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    const clear = raycastObstaclesXZ(x, z, Math.cos(a), Math.sin(a), 2.8, obstacles, 0.45);
    if (clear > bestClear) {
      bestClear = clear;
      bestAngle = a;
    }
  }
  return bestAngle;
}

function stepBossPigAi(
  pig: PigEntityState,
  dt: number,
  ctx: PigUpdateContext,
): PigStepResult {
  let hitPlayer = false;
  let startedWindup = false;
  let startedCharge = false;
  let collidedCharge = false;
  let bossStunned = false;
  let bossIntroStarted = false;
  let bossStompWindup = false;
  let bossStompSlam = false;
  let bossHitStompPlayer = false;
  let bossQuakeRadius: number | undefined;
  let bossPounceLaunch = false;
  let bossPounceLand = false;
  let bossSpinStart = false;
  let bossFrenzyDash = false;
  let bossBellowWave = false;
  let bossBarrageVolley: BossBarrageClod[] | undefined;

  const bossRadius = 0.96;
  const phase = computeBossPhase(pig.hp, pig.maxHp);
  pig.bossPhase = phase;
  pig.stompCooldown = Math.max(0, (pig.stompCooldown ?? 0) - dt);
  pig.pounceCooldown = Math.max(0, (pig.pounceCooldown ?? 0) - dt);
  pig.spinCooldown = Math.max(0, (pig.spinCooldown ?? 0) - dt);
  pig.barrageCooldown = Math.max(0, (pig.barrageCooldown ?? 0) - dt);
  pig.bellowCooldown = Math.max(0, (pig.bellowCooldown ?? 0) - dt);
  pig.frenzyCooldown = Math.max(0, (pig.frenzyCooldown ?? 0) - dt);
  pig.quakeCooldown = Math.max(0, (pig.quakeCooldown ?? 0) - dt);

  const dxToPlayer = ctx.playerX - pig.x;
  const dzToPlayer = ctx.playerZ - pig.z;
  const distToPlayer = Math.hypot(dxToPlayer, dzToPlayer);
  const playerOnGround = (ctx.playerY ?? 0) < 1.25;
  const playerInHall = isPlayerDeepInBossHall(ctx.playerX, ctx.playerZ);

  // Opening Boss Hall confrontation animation
  if (!pig.bossIntroStarted && playerInHall && playerOnGround) {
    pig.bossIntroStarted = true;
    pig.bossIntroTimer = 1.65;
    pig.bossAttack = 'intro';
    pig.aiState = 'wander';
    pig.stateTimer = 1.65;
    pig.vx = 0;
    pig.vz = 0;
    pig.stunTimer = 0;
    pig.stompWindup = 0;
    if (distToPlayer > 0.08) {
      pig.yaw = Math.atan2(dxToPlayer, dzToPlayer);
    }
    bossIntroStarted = true;
    return {
      hitPlayer,
      startedWindup,
      startedCharge,
      collidedCharge,
      bossIntroStarted,
    };
  }

  if ((pig.bossIntroTimer ?? 0) > 0) {
    pig.bossIntroTimer = Math.max(0, (pig.bossIntroTimer ?? 0) - dt);
    pig.bossAttack = 'intro';
    pig.vx *= Math.exp(-10 * dt);
    pig.vz *= Math.exp(-10 * dt);
    if (distToPlayer > 0.08) {
      pig.yaw = Math.atan2(dxToPlayer, dzToPlayer);
    }
    if (pig.bossIntroTimer === 0) {
      pig.bossAttack = 'none';
      pig.aiState = 'wander';
      pig.aggroCooldown = 0.25;
      pig.stateTimer = 0.25;
    }
    return {
      hitPlayer: false,
      startedWindup: false,
      startedCharge: false,
      collidedCharge: false,
    };
  }

  // Stunned state (after crashing into a pillar or hall wall)
  if ((pig.stunTimer ?? 0) > 0) {
    pig.stunTimer = Math.max(0, (pig.stunTimer ?? 0) - dt);
    pig.bossAttack = 'none';
    pig.pounceProgress = 0;
    pig.frenzyRemaining = 0;
    pig.quakePulses = 0;
    pig.vx *= Math.exp(-7 * dt);
    pig.vz *= Math.exp(-7 * dt);
    const nextX = pig.x + pig.vx * dt;
    const nextZ = pig.z + pig.vz * dt;
    const resolved = resolveCircleObstacles(nextX, nextZ, bossRadius, ctx.obstacles);
    const clamped = clampToBarnFootprint(resolved.x, resolved.z, 0.95);
    pig.x = clamped.x;
    pig.z = Math.min(-61.2, clamped.z);
    if (pig.stunTimer === 0) {
      pig.aiState = 'wander';
      pig.bossAttack = 'none';
      pig.stateTimer = 0.48;
      pig.aggroCooldown = 0.4;
      pig.hasAttackToken = false;
    }
    return {
      hitPlayer: false,
      startedWindup: false,
      startedCharge: false,
      collidedCharge: false,
      bossStunned: false,
    };
  }

  // Telegraphed Seismic Hoof Stomp & Double Quake Slam
  if ((pig.stompWindup ?? 0) > 0) {
    pig.stompWindup = Math.max(0, (pig.stompWindup ?? 0) - dt);
    const isQuake = pig.bossAttack === 'quake';
    if (!isQuake) pig.bossAttack = 'stomp';
    pig.vx *= Math.exp(-10 * dt);
    pig.vz *= Math.exp(-10 * dt);
    if (distToPlayer > 0.1) {
      pig.yaw = Math.atan2(dxToPlayer, dzToPlayer);
    }
    if (pig.stompWindup === 0) {
      bossStompSlam = true;
      if (isQuake && (pig.quakePulses ?? 1) > 1) {
        const pulsesLeft = (pig.quakePulses ?? 1) - 1;
        pig.quakePulses = pulsesLeft;
        bossQuakeRadius = 4.05;
        if (playerOnGround && distToPlayer <= bossQuakeRadius) {
          bossHitStompPlayer = true;
        }
        // Queue immediate wider second shockwave pulse
        pig.stompWindup = phase === 4 ? 0.34 : 0.4;
        pig.bossAttack = 'quake';
      } else if (isQuake) {
        pig.quakePulses = 0;
        bossQuakeRadius = phase >= 4 ? 5.65 : 5.25;
        if (playerOnGround && distToPlayer <= bossQuakeRadius) {
          bossHitStompPlayer = true;
        }
        pig.quakeCooldown = phase >= 4 ? 3.8 : phase === 3 ? 4.4 : 5.2;
        pig.stompCooldown = 2.4;
        pig.aggroCooldown = phase >= 4 ? 0.38 : 0.52;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = phase >= 4 ? 0.36 : 0.46;
      } else {
        pig.stompCooldown = phase === 4 ? 2.6 : phase === 3 ? 3.1 : phase === 2 ? 3.8 : 4.8;
        pig.aggroCooldown = phase >= 3 ? 0.48 : 0.72;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = phase === 4 ? 0.38 : phase === 3 ? 0.44 : phase === 2 ? 0.56 : 0.7;
        bossQuakeRadius = 3.75;
        if (playerOnGround && distToPlayer <= 3.75) {
          bossHitStompPlayer = true;
        }
      }
    }
    return {
      hitPlayer,
      startedWindup,
      startedCharge,
      collidedCharge,
      bossStunned,
      bossStompWindup,
      bossStompSlam,
      bossHitStompPlayer,
      bossQuakeRadius,
    };
  }

  if (pig.aiState === 'windup') {
    pig.stateTimer -= dt;
    pig.vx *= 0.76;
    pig.vz *= 0.76;
    if (distToPlayer > 0.05 && pig.bossAttack !== 'pounce') {
      pig.yaw = Math.atan2(dxToPlayer, dzToPlayer);
    }
    if (pig.stateTimer <= 0) {
      if (pig.bossAttack === 'pounce') {
        pig.aiState = 'charge';
        pig.pounceStartX = pig.x;
        pig.pounceStartZ = pig.z;
        pig.pounceProgress = 0;
        pig.stateTimer = phase >= 4 ? 0.48 : phase === 3 ? 0.54 : 0.62;
        pig.vx = 0;
        pig.vz = 0;
        bossPounceLaunch = true;
      } else if (pig.bossAttack === 'spin') {
        pig.aiState = 'charge';
        pig.stateTimer = phase >= 4 ? 1.15 : phase === 3 ? 1.05 : 0.92;
        const nx = distToPlayer > 0.05 ? dxToPlayer / distToPlayer : Math.sin(pig.yaw);
        const nz = distToPlayer > 0.05 ? dzToPlayer / distToPlayer : Math.cos(pig.yaw);
        const spinSpd = phase >= 4 ? 5.65 : phase === 3 ? 5.15 : phase === 2 ? 4.4 : 3.75;
        pig.vx = nx * spinSpd;
        pig.vz = nz * spinSpd;
        bossSpinStart = true;
      } else if (pig.bossAttack === 'frenzy') {
        pig.aiState = 'charge';
        pig.stateTimer = phase >= 4 ? 0.56 : 0.62;
        const nx = distToPlayer > 0.05 ? dxToPlayer / distToPlayer : Math.sin(pig.yaw);
        const nz = distToPlayer > 0.05 ? dzToPlayer / distToPlayer : Math.cos(pig.yaw);
        const frenzySpd = phase >= 4 ? 11.8 : phase === 3 ? 11.0 : 10.2;
        pig.vx = nx * frenzySpd;
        pig.vz = nz * frenzySpd;
        bossFrenzyDash = true;
      } else if (pig.bossAttack === 'bellow') {
        const ringCount = phase >= 4 ? 8 : 6;
        const volley: BossBarrageClod[] = [];
        const throwRadius = phase >= 4 ? 7.6 : 6.4;
        const offsetAng = (pig.bossAttackCycle ?? 0) * 0.45;
        for (let i = 0; i < ringCount; i++) {
          const ang = offsetAng + (i / ringCount) * Math.PI * 2;
          const tx = Math.max(-12.4, Math.min(12.4, pig.x + Math.sin(ang) * throwRadius));
          const tz = Math.max(-82.2, Math.min(-61.8, pig.z + Math.cos(ang) * throwRadius));
          volley.push({
            startX: pig.x + Math.sin(ang) * 0.9,
            startZ: pig.z + Math.cos(ang) * 0.9,
            targetX: tx,
            targetZ: tz,
            flightSec: phase >= 4 ? 0.68 : 0.78,
          });
        }
        bossBarrageVolley = volley;
        bossBellowWave = true;
        if (playerOnGround && distToPlayer <= 4.15) {
          bossHitStompPlayer = true;
        }
        pig.bellowCooldown = phase >= 4 ? 3.8 : phase === 3 ? 4.4 : 5.4;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = phase >= 4 ? 0.36 : 0.48;
        pig.aggroCooldown = phase >= 4 ? 0.38 : 0.56;
        pig.hasAttackToken = false;
      } else if (pig.bossAttack === 'barrage') {
        const count = phase >= 4 ? 6 : phase === 3 ? 5 : phase === 2 ? 3 : 2;
        const baseYaw = distToPlayer > 0.05 ? Math.atan2(dxToPlayer, dzToPlayer) : pig.yaw;
        const volley: BossBarrageClod[] = [];
        const throwDist = Math.max(4.5, Math.min(16.5, distToPlayer + 0.6));
        const spreadHalf = count >= 6 ? 0.52 : count >= 5 ? 0.44 : count === 3 ? 0.3 : 0.18;
        for (let i = 0; i < count; i++) {
          const frac = (i / (count - 1)) * 2 - 1;
          const ang = baseYaw + frac * spreadHalf;
          const tx = Math.max(-12.2, Math.min(12.2, pig.x + Math.sin(ang) * throwDist));
          const tz = Math.max(-82.0, Math.min(-62.0, pig.z + Math.cos(ang) * throwDist));
          volley.push({
            startX: pig.x + Math.sin(ang) * 0.85,
            startZ: pig.z + Math.cos(ang) * 0.85,
            targetX: tx,
            targetZ: tz,
            flightSec: phase >= 4 ? 0.66 : phase === 3 ? 0.72 : 0.86,
          });
        }
        bossBarrageVolley = volley;
        pig.barrageCooldown = phase >= 4 ? 2.7 : phase === 3 ? 3.2 : phase === 2 ? 4.2 : 5.4;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = phase >= 4 ? 0.36 : phase === 3 ? 0.42 : 0.56;
        pig.aggroCooldown = phase >= 4 ? 0.38 : phase === 3 ? 0.45 : 0.65;
        pig.hasAttackToken = false;
      } else {
        // Default: furious Charge
        pig.bossAttack = 'charge';
        pig.aiState = 'charge';
        startedCharge = true;
        pig.stateTimer = phase >= 4 ? 1.12 : phase === 3 ? 1.18 : phase === 2 ? 1.28 : 1.38;
        const nx = distToPlayer > 0.05 ? dxToPlayer / distToPlayer : Math.sin(pig.yaw);
        const nz = distToPlayer > 0.05 ? dzToPlayer / distToPlayer : Math.cos(pig.yaw);
        const rushSpeed = phase >= 4 ? 10.6 : phase === 3 ? 9.8 : phase === 2 ? 8.7 : 7.4;
        pig.vx = nx * rushSpeed;
        pig.vz = nz * rushSpeed;
      }
    }
  } else if (pig.aiState === 'charge') {
    pig.stateTimer -= dt;

    if (pig.bossAttack === 'pounce') {
      const totalDur = phase >= 4 ? 0.48 : phase === 3 ? 0.54 : 0.62;
      const prog = Math.min(1, 1 - Math.max(0, pig.stateTimer) / totalDur);
      pig.pounceProgress = prog;
      const sx = pig.pounceStartX ?? pig.x;
      const sz = pig.pounceStartZ ?? pig.z;
      const tx = pig.pounceTargetX ?? ctx.playerX;
      const tz = pig.pounceTargetZ ?? ctx.playerZ;
      const lx = sx + (tx - sx) * prog;
      const lz = sz + (tz - sz) * prog;
      const resolvedLeap = resolveCircleObstacles(lx, lz, bossRadius, ctx.obstacles);
      const clampedLeap = clampToBarnFootprint(resolvedLeap.x, resolvedLeap.z, 0.95);
      pig.x = clampedLeap.x;
      pig.z = Math.min(-61.2, clampedLeap.z);
      pig.vx = 0;
      pig.vz = 0;
      if (prog >= 1 || pig.stateTimer <= 0) {
        pig.pounceProgress = 0;
        pig.pounceCooldown = phase >= 4 ? 3.2 : phase === 3 ? 3.8 : phase === 2 ? 4.8 : 6.2;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = phase >= 4 ? 0.36 : phase === 3 ? 0.45 : phase === 2 ? 0.58 : 0.72;
        pig.aggroCooldown = phase >= 4 ? 0.38 : phase === 3 ? 0.48 : 0.68;
        pig.hasAttackToken = false;
        bossPounceLand = true;
        if (playerOnGround && Math.hypot(ctx.playerX - pig.x, ctx.playerZ - pig.z) <= 3.1) {
          bossHitStompPlayer = true;
        }
      }
      pig.walkPhase += dt * 4.5;
      return {
        hitPlayer,
        startedWindup,
        startedCharge,
        collidedCharge,
        bossStunned,
        bossStompWindup,
        bossStompSlam,
        bossHitStompPlayer,
        bossPounceLaunch,
        bossPounceLand,
        bossSpinStart,
        bossFrenzyDash,
        bossBellowWave,
        bossBarrageVolley,
      };
    }

    if (pig.bossAttack === 'spin') {
      pig.yaw = wrapAngleRad(pig.yaw + 17.5 * dt);
      if (playerOnGround && distToPlayer > 0.35) {
        const spinSpd = phase >= 4 ? 5.65 : phase === 3 ? 5.15 : phase === 2 ? 4.4 : 3.75;
        const nx = dxToPlayer / distToPlayer;
        const nz = dzToPlayer / distToPlayer;
        pig.vx += (nx * spinSpd - pig.vx) * Math.min(1, 4.4 * dt);
        pig.vz += (nz * spinSpd - pig.vz) * Math.min(1, 4.4 * dt);
      }
      if (playerOnGround && distToPlayer < 2.1) {
        hitPlayer = true;
        pig.spinCooldown = phase >= 4 ? 3.0 : phase === 3 ? 3.6 : 4.8;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = 0.75;
        pig.hasAttackToken = false;
        pig.aggroCooldown = 0.65;
        pig.vx *= -0.25;
        pig.vz *= -0.25;
      } else if (pig.stateTimer <= 0) {
        pig.spinCooldown = phase >= 4 ? 3.0 : phase === 3 ? 3.6 : 4.8;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = phase >= 4 ? 0.38 : phase === 3 ? 0.45 : 0.62;
        pig.hasAttackToken = false;
        pig.aggroCooldown = 0.48;
      }
    } else if (pig.bossAttack === 'frenzy') {
      if (playerOnGround && distToPlayer > 0.5 && distToPlayer < 16.5) {
        const targetYaw = Math.atan2(dxToPlayer, dzToPlayer);
        const diff = wrapAngleRad(targetYaw - pig.yaw);
        const maxSteer = (phase >= 4 ? 1.55 : 1.25) * dt;
        pig.yaw += Math.max(-maxSteer, Math.min(maxSteer, diff));
        const spd = Math.hypot(pig.vx, pig.vz) || (phase >= 4 ? 11.8 : 10.6);
        pig.vx = Math.sin(pig.yaw) * spd;
        pig.vz = Math.cos(pig.yaw) * spd;
      }
      if (playerOnGround && distToPlayer < 1.38) {
        hitPlayer = true;
        pig.frenzyRemaining = 0;
        pig.frenzyCooldown = phase >= 4 ? 4.2 : 5.2;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = 0.88;
        pig.hasAttackToken = false;
        pig.aggroCooldown = 0.68;
        pig.vx *= -0.35;
        pig.vz *= -0.35;
      } else if (pig.stateTimer <= 0) {
        const left = pig.frenzyRemaining ?? 0;
        if (left > 0 && playerInHall && playerOnGround) {
          pig.frenzyRemaining = left - 1;
          pig.aiState = 'windup';
          pig.bossAttack = 'frenzy';
          pig.stateTimer = phase >= 4 ? 0.22 : 0.27;
          startedWindup = true;
        } else {
          pig.frenzyCooldown = phase >= 4 ? 4.2 : 5.2;
          pig.aiState = 'recover';
          pig.bossAttack = 'none';
          pig.stateTimer = phase >= 4 ? 0.42 : 0.54;
          pig.hasAttackToken = false;
          pig.aggroCooldown = 0.48;
        }
      }
    } else {
      // Gentle tracking during charge so pillars remain tactical cover
      if (playerOnGround && distToPlayer > 0.6 && distToPlayer < 16.5) {
        const targetYaw = Math.atan2(dxToPlayer, dzToPlayer);
        const diff = wrapAngleRad(targetYaw - pig.yaw);
        const maxSteer = (phase >= 4 ? 1.25 : phase === 3 ? 1.15 : phase === 2 ? 0.95 : 0.68) * dt;
        pig.yaw += Math.max(-maxSteer, Math.min(maxSteer, diff));
        const spd = Math.hypot(pig.vx, pig.vz) || (phase >= 4 ? 10.6 : phase === 3 ? 9.8 : phase === 2 ? 8.7 : 7.4);
        pig.vx = Math.sin(pig.yaw) * spd;
        pig.vz = Math.cos(pig.yaw) * spd;
      }

      if (playerOnGround && distToPlayer < 1.35) {
        hitPlayer = true;
        pig.aiState = 'recover';
        pig.bossAttack = 'none';
        pig.stateTimer = 0.95;
        pig.hasAttackToken = false;
        pig.aggroCooldown = 0.78;
        pig.chargeChain = 0;
        pig.vx *= -0.35;
        pig.vz *= -0.35;
      } else if (pig.stateTimer <= 0) {
        const maxChains = phase >= 4 ? 2 : phase === 3 ? 2 : phase === 2 ? 1 : 0;
        if (maxChains > 0 && (pig.chargeChain ?? 0) < maxChains && playerInHall && playerOnGround) {
          pig.chargeChain = (pig.chargeChain ?? 0) + 1;
          pig.aiState = 'windup';
          pig.bossAttack = 'charge';
          pig.stateTimer = phase >= 4 ? 0.32 : phase === 3 ? 0.36 : 0.44;
          startedWindup = true;
        } else {
          pig.aiState = 'recover';
          pig.bossAttack = 'none';
          pig.stateTimer = phase >= 4 ? 0.42 : phase === 3 ? 0.52 : phase === 2 ? 0.68 : 0.9;
          pig.hasAttackToken = false;
          pig.aggroCooldown = 0.52;
          pig.chargeChain = 0;
        }
      }
    }
  } else if (pig.aiState === 'recover') {
    pig.stateTimer -= dt;
    pig.bossAttack = 'none';
    pig.pounceProgress = 0;
    pig.frenzyRemaining = 0;
    pig.vx *= Math.exp(-6 * dt);
    pig.vz *= Math.exp(-6 * dt);
    if (pig.stateTimer <= 0) {
      pig.aiState = 'wander';
      pig.stateTimer = 0.28 + ctx.rng() * 0.28;
      pig.aggroCooldown = Math.max(pig.aggroCooldown ?? 0, 0.22);
    }
  } else {
    // 'wander' / aggressive Boss Hall stalking
    pig.stateTimer -= dt;
    pig.bossAttack = 'none';
    pig.pounceProgress = 0;
    const engaged = playerOnGround && (playerInHall || (pig.alertTimer ?? 0) > 0);
    if (engaged && (pig.aggroCooldown ?? 0) <= 0) {
      const cycle = (pig.bossAttackCycle ?? 0) % 8;
      const clearCharge =
        distToPlayer > 2.2 &&
        distToPlayer < 17.5 &&
        hasWideClearLos(pig.x, pig.z, ctx.playerX, ctx.playerZ, distToPlayer, ctx.obstacles, 0.55);

      if (distToPlayer <= 3.7 && phase >= 2 && (pig.quakeCooldown ?? 0) <= 0 && cycle % 2 === 0) {
        pig.stompWindup = phase >= 4 ? 0.46 : 0.54;
        pig.quakePulses = phase >= 3 ? 2 : 1;
        pig.bossAttack = 'quake';
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        bossStompWindup = true;
      } else if (distToPlayer <= 3.55 && (pig.spinCooldown ?? 0) <= 0 && cycle % 2 === 1) {
        pig.aiState = 'windup';
        pig.bossAttack = 'spin';
        pig.stateTimer = phase >= 4 ? 0.36 : phase === 3 ? 0.42 : 0.52;
        pig.hasAttackToken = true;
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        startedWindup = true;
      } else if (distToPlayer <= 4.3 && (pig.bellowCooldown ?? 0) <= 0 && (cycle === 3 || cycle === 7)) {
        pig.aiState = 'windup';
        pig.bossAttack = 'bellow';
        pig.stateTimer = phase >= 4 ? 0.44 : 0.54;
        pig.hasAttackToken = true;
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        startedWindup = true;
      } else if (distToPlayer <= 3.6 && (pig.stompCooldown ?? 0) <= 0) {
        pig.stompWindup = phase >= 4 ? 0.42 : phase === 3 ? 0.48 : phase === 2 ? 0.56 : 0.72;
        pig.bossAttack = 'stomp';
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        bossStompWindup = true;
      } else if (
        phase >= 2 &&
        clearCharge &&
        (pig.frenzyCooldown ?? 0) <= 0 &&
        (cycle === 1 || cycle === 6)
      ) {
        pig.aiState = 'windup';
        pig.bossAttack = 'frenzy';
        pig.frenzyRemaining = phase >= 3 ? 2 : 1;
        pig.stateTimer = phase >= 4 ? 0.38 : 0.46;
        pig.hasAttackToken = true;
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        startedWindup = true;
      } else if (
        distToPlayer >= 4.2 &&
        distToPlayer <= 16.5 &&
        (pig.pounceCooldown ?? 0) <= 0 &&
        (cycle === 2 || cycle === 5)
      ) {
        pig.aiState = 'windup';
        pig.bossAttack = 'pounce';
        pig.stateTimer = phase >= 4 ? 0.4 : phase === 3 ? 0.46 : 0.58;
        pig.pounceTargetX = Math.max(-11.8, Math.min(11.8, ctx.playerX));
        pig.pounceTargetZ = Math.max(-81.5, Math.min(-62.5, ctx.playerZ));
        pig.yaw = Math.atan2(pig.pounceTargetX - pig.x, pig.pounceTargetZ - pig.z);
        pig.hasAttackToken = true;
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        startedWindup = true;
      } else if (
        distToPlayer >= 4.0 &&
        (pig.barrageCooldown ?? 0) <= 0 &&
        (phase >= 2 || !clearCharge) &&
        cycle === 4
      ) {
        pig.aiState = 'windup';
        pig.bossAttack = 'barrage';
        pig.stateTimer = phase >= 4 ? 0.38 : phase === 3 ? 0.44 : 0.56;
        pig.hasAttackToken = true;
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        startedWindup = true;
      } else if (clearCharge) {
        pig.aiState = 'windup';
        pig.bossAttack = 'charge';
        pig.stateTimer = phase >= 4 ? 0.38 : phase === 3 ? 0.44 : phase === 2 ? 0.52 : 0.7;
        pig.chargeChain = 0;
        pig.hasAttackToken = true;
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        startedWindup = true;
      } else if ((pig.barrageCooldown ?? 0) <= 0 && distToPlayer >= 3.8) {
        pig.aiState = 'windup';
        pig.bossAttack = 'barrage';
        pig.stateTimer = phase >= 4 ? 0.38 : phase === 3 ? 0.44 : 0.56;
        pig.hasAttackToken = true;
        pig.bossAttackCycle = (pig.bossAttackCycle ?? 0) + 1;
        startedWindup = true;
      }
    }

    if (pig.aiState === 'wander' && (pig.stompWindup ?? 0) <= 0) {
      let tx = pig.targetX;
      let tz = pig.targetZ;
      if (engaged) {
        tx = ctx.playerX;
        tz = ctx.playerZ;
      } else if (pig.stateTimer <= 0) {
        pig.stateTimer = 2.2 + ctx.rng() * 1.6;
        const a = ctx.rng() * Math.PI * 2;
        tx = pig.homeX + Math.cos(a) * 3.8;
        tz = Math.min(-65.0, Math.max(-80.0, pig.homeZ + Math.sin(a) * 2.8));
        pig.targetX = tx;
        pig.targetZ = tz;
      }
      const tdx = tx - pig.x;
      const tdz = tz - pig.z;
      const tDist = Math.hypot(tdx, tdz);
      const speed = engaged ? (phase >= 4 ? 4.35 : phase === 3 ? 3.85 : phase === 2 ? 3.35 : 2.7) : 1.45;
      if (tDist > 0.55) {
        const steered = steerAroundObstacles(pig.x, pig.z, tdx / tDist, tdz / tDist, ctx.obstacles);
        pig.vx += (steered.x * speed - pig.vx) * Math.min(1, 5.5 * dt);
        pig.vz += (steered.z * speed - pig.vz) * Math.min(1, 5.5 * dt);
        pig.yaw = Math.atan2(pig.vx, pig.vz);
      } else {
        pig.vx *= Math.exp(-6 * dt);
        pig.vz *= Math.exp(-6 * dt);
      }
    }
  }

  const nextX = pig.x + pig.vx * dt;
  const nextZ = pig.z + pig.vz * dt;
  const resolved = resolveCircleObstacles(nextX, nextZ, bossRadius, ctx.obstacles);
  const clamped = clampToBarnFootprint(resolved.x, resolved.z, 0.95);
  // Keep Boss confined to the North Boss Hall (prevents getting trapped in maze corridors)
  const boundedZ = Math.min(-61.2, clamped.z);
  const hitWallBoundary = boundedZ !== clamped.z || clamped.x !== resolved.x;
  pig.x = clamped.x;
  pig.z = boundedZ;

  if (
    (resolved.collided || hitWallBoundary) &&
    pig.aiState === 'charge' &&
    (pig.bossAttack === 'charge' || pig.bossAttack === 'frenzy')
  ) {
    collidedCharge = true;
    bossStunned = true;
    pig.stunTimer = phase >= 4 ? 1.55 : phase === 3 ? 1.75 : phase === 2 ? 2.0 : 2.4;
    pig.aiState = 'recover';
    pig.bossAttack = 'none';
    pig.stateTimer = pig.stunTimer;
    pig.hasAttackToken = false;
    pig.aggroCooldown = 0.8;
    pig.chargeChain = 0;
    pig.frenzyRemaining = 0;
    pig.vx *= -0.28;
    pig.vz *= -0.28;
  } else if (resolved.collided && pig.aiState === 'wander') {
    const esc = findClearestEscapeAngle(pig.x, pig.z, ctx.obstacles, ctx.rng);
    pig.targetX = pig.x + Math.cos(esc) * 3.0;
    pig.targetZ = Math.min(-62.5, pig.z + Math.sin(esc) * 3.0);
    pig.vx *= 0.4;
    pig.vz *= 0.4;
  }

  const spd = Math.hypot(pig.vx, pig.vz);
  pig.walkPhase += spd * dt * 2.2;

  return {
    hitPlayer,
    startedWindup,
    startedCharge,
    collidedCharge,
    bossStunned,
    bossIntroStarted,
    bossStompWindup,
    bossStompSlam,
    bossHitStompPlayer,
    bossQuakeRadius,
    bossPounceLaunch,
    bossPounceLand,
    bossSpinStart,
    bossFrenzyDash,
    bossBellowWave,
    bossBarrageVolley,
  };
}

export function stepPigAi(
  pig: PigEntityState,
  dt: number,
  ctx: PigUpdateContext,
): PigStepResult {
  let hitPlayer = false;
  let startedWindup = false;
  let startedCharge = false;
  let collidedCharge = false;

  if (pig.hitFlashTimer > 0) {
    pig.hitFlashTimer = Math.max(0, pig.hitFlashTimer - dt);
  }
  if ((pig.aggroCooldown ?? 0) > 0) {
    pig.aggroCooldown = Math.max(0, (pig.aggroCooldown ?? 0) - dt);
  }
  if ((pig.alertTimer ?? 0) > 0) {
    pig.alertTimer = Math.max(0, (pig.alertTimer ?? 0) - dt);
  }
  if ((pig.panicTimer ?? 0) > 0) {
    pig.panicTimer = Math.max(0, (pig.panicTimer ?? 0) - dt);
  }

  if (pig.aiState === 'dead') {
    if (pig.stateTimer > 0) {
      pig.stateTimer = Math.max(0, pig.stateTimer - dt);
      pig.vx *= Math.exp(-8 * dt);
      pig.vz *= Math.exp(-8 * dt);
      const deadRadius = pig.isBoss || pig.archetype === 'king' ? 0.96 : pig.archetype === 'calm' ? 0.48 : 0.56;
      const nextX = pig.x + pig.vx * dt;
      const nextZ = pig.z + pig.vz * dt;
      const resolved = resolveCircleObstacles(nextX, nextZ, deadRadius, ctx.obstacles);
      const clampedDead = clampToBarnFootprint(resolved.x, resolved.z, 0.6);
      pig.x = clampedDead.x;
      pig.z = clampedDead.z;
    } else {
      pig.vx = 0;
      pig.vz = 0;
    }
    return { hitPlayer: false, startedWindup: false, startedCharge: false, collidedCharge: false };
  }

  if (pig.isBoss || pig.archetype === 'king') {
    return stepBossPigAi(pig, dt, ctx);
  }

  if (!pig.flankSide) {
    pig.flankSide = ctx.rng() < 0.5 ? -1 : 1;
  }

  const dxToPlayer = ctx.playerX - pig.x;
  const dzToPlayer = ctx.playerZ - pig.z;
  const distToPlayer = Math.hypot(dxToPlayer, dzToPlayer);
  const playerOnGround = (ctx.playerY ?? 0) < 1.25;
  const pigRadius =
    pig.archetype === 'brute' ? 0.66 : pig.archetype === 'calm' ? 0.48 : 0.56;

  // Difficulty scales gently over 0..90s
  const aggroScale = 1 + Math.min(0.22, ctx.elapsedSec / 380);

  if (pig.aiState === 'windup') {
    if (!playerOnGround) {
      pig.aiState = 'wander';
      pig.stateTimer = 1.2;
      pig.hasAttackToken = false;
      pig.aggroCooldown = 0.8;
    } else {
      pig.stateTimer -= dt;
      pig.vx *= 0.78;
      pig.vz *= 0.78;
      if (distToPlayer > 0.05) {
        pig.yaw = Math.atan2(dxToPlayer, dzToPlayer);
      }
      if (pig.stateTimer <= 0) {
        const stillClear =
          distToPlayer < 12.5 &&
          hasWideClearLos(pig.x, pig.z, ctx.playerX, ctx.playerZ, distToPlayer, ctx.obstacles, 0.36);
        if (!stillClear) {
          pig.aiState = 'wander';
          pig.stateTimer = 1.1;
          pig.hasAttackToken = false;
          pig.aggroCooldown = 0.65;
        } else {
          pig.aiState = 'charge';
          startedCharge = true;
          pig.stateTimer =
            pig.archetype === 'brute' ? 1.08 : pig.archetype === 'flanker' ? 0.96 : 0.88;
          const nx = distToPlayer > 0.05 ? dxToPlayer / distToPlayer : Math.sin(pig.yaw);
          const nz = distToPlayer > 0.05 ? dzToPlayer / distToPlayer : Math.cos(pig.yaw);
          const chargeSpeed =
            (pig.archetype === 'brute' ? 6.45 : pig.archetype === 'flanker' ? 5.85 : 5.65) *
            aggroScale;
          pig.vx = nx * chargeSpeed;
          pig.vz = nz * chargeSpeed;
        }
      }
    }
  } else if (pig.aiState === 'charge') {
    pig.stateTimer -= dt;
    // Flankers & brutes curve cleanly while LoS stays clear
    if (
      (pig.archetype === 'flanker' || pig.archetype === 'brute') &&
      playerOnGround &&
      distToPlayer > 0.5 &&
      distToPlayer < 11.5 &&
      hasWideClearLos(pig.x, pig.z, ctx.playerX, ctx.playerZ, distToPlayer, ctx.obstacles, 0.35)
    ) {
      const nx = dxToPlayer / distToPlayer;
      const nz = dzToPlayer / distToPlayer;
      const steer = (pig.archetype === 'brute' ? 1.65 : 2.1) * dt;
      const targetSpd = (pig.archetype === 'brute' ? 6.45 : 5.65) * aggroScale;
      pig.vx += (nx * targetSpd - pig.vx) * steer;
      pig.vz += (nz * targetSpd - pig.vz) * steer;
      pig.yaw = Math.atan2(pig.vx, pig.vz);
    }

    const hitDist = pig.archetype === 'brute' ? 1.08 : 0.96;
    if (playerOnGround && distToPlayer < hitDist) {
      hitPlayer = true;
      pig.aiState = 'recover';
      pig.stateTimer = pig.archetype === 'brute' ? 1.1 : 1.45;
      pig.hasAttackToken = false;
      pig.aggroCooldown = pig.archetype === 'brute' ? 0.72 : 1.0;
      pig.vx *= -0.35;
      pig.vz *= -0.35;
    } else if (pig.stateTimer <= 0) {
      pig.aiState = 'recover';
      pig.stateTimer = pig.archetype === 'brute' ? 0.88 : 1.15;
      pig.hasAttackToken = false;
      pig.aggroCooldown = pig.archetype === 'brute' ? 0.62 : 0.85;
    }
  } else if (pig.aiState === 'recover') {
    pig.stateTimer -= dt;
    pig.vx *= Math.exp(-5 * dt);
    pig.vz *= Math.exp(-5 * dt);
    if (pig.stateTimer <= 0) {
      pig.aiState = 'wander';
      pig.stateTimer = 1.0 + ctx.rng() * 1.4;
      pig.pauseTimer = 0;
      pig.aggroCooldown = Math.max(pig.aggroCooldown ?? 0, 0.75);
      pig.stuckTimer = 0;
    }
  } else {
    // 'wander'
    pig.stateTimer -= dt;
    const baseSightRange =
      pig.archetype === 'brute' ? 10.5 : pig.archetype === 'charger' ? 8.8 : 8.0;
    let hasClearLos = false;
    let litByFlashlight = false;

    if (ctx.flashlight?.active && playerOnGround && distToPlayer < 14.5 && distToPlayer > 0.35) {
      const fdx = pig.x - ctx.flashlight.x;
      const fdz = pig.z - ctx.flashlight.z;
      const fDist = Math.hypot(fdx, fdz);
      if (fDist <= 14.5 && fDist > 0.25) {
        const fwdX = -Math.sin(ctx.flashlight.yaw);
        const fwdZ = -Math.cos(ctx.flashlight.yaw);
        const coneDot = (fdx / fDist) * fwdX + (fdz / fDist) * fwdZ;
        if (coneDot >= 0.76 && hasWideClearLos(pig.x, pig.z, ctx.playerX, ctx.playerZ, distToPlayer, ctx.obstacles, 0.36)) {
          litByFlashlight = true;
          hasClearLos = true;
          if (pig.archetype === 'calm') {
            if (fDist < 6.8 && (pig.panicTimer ?? 0) <= 0.1) {
              const fleeAngle = Math.atan2(fdz, fdx) + (ctx.rng() - 0.5) * 0.6;
              pig.targetX = pig.x + Math.cos(fleeAngle) * 3.6;
              pig.targetZ = pig.z + Math.sin(fleeAngle) * 3.6;
              pig.panicTimer = 1.6;
              pig.pauseTimer = 0;
              pig.stateTimer = 1.5;
            }
          } else {
            pig.lastAlertX = ctx.playerX;
            pig.lastAlertZ = ctx.playerZ;
            pig.alertTimer = 4.4;
            pig.pauseTimer = 0;
          }
        }
      }
    }

    const effectiveSightRange = litByFlashlight ? baseSightRange + 2.5 : baseSightRange;
    if (
      pig.archetype !== 'calm' &&
      playerOnGround &&
      (pig.aggroCooldown ?? 0) <= 0 &&
      distToPlayer < 12.8 &&
      distToPlayer > 0.4
    ) {
      if (!hasClearLos) {
        hasClearLos = hasWideClearLos(
          pig.x,
          pig.z,
          ctx.playerX,
          ctx.playerZ,
          distToPlayer,
          ctx.obstacles,
          0.4,
        );
      }
      if (hasClearLos) {
        pig.lastAlertX = ctx.playerX;
        pig.lastAlertZ = ctx.playerZ;
        pig.alertTimer = pig.archetype === 'brute' ? 5.4 : 3.8;
      }
      if (
        hasClearLos &&
        distToPlayer < effectiveSightRange &&
        distToPlayer > 0.8 &&
        ctx.activeAttackTokens < ctx.maxAttackTokens
      ) {
        pig.aiState = 'windup';
        pig.stateTimer =
          pig.archetype === 'brute' ? 0.62 : pig.archetype === 'charger' ? 0.56 : 0.5;
        pig.pauseTimer = 0;
        pig.hasAttackToken = true;
        startedWindup = true;
      }
    }

    if (pig.aiState === 'wander') {
      if ((pig.pauseTimer ?? 0) > 0) {
        pig.pauseTimer = Math.max(0, (pig.pauseTimer ?? 0) - dt);
        pig.vx *= Math.exp(-8 * dt);
        pig.vz *= Math.exp(-8 * dt);
        pig.stuckTimer = 0;
      } else {
        if (pig.stateTimer <= 0) {
          pig.stateTimer = 2.0 + ctx.rng() * 2.2;
          const angle = ctx.rng() * Math.PI * 2;
          const wanderRadius = pig.archetype === 'calm' ? 2.5 : 3.6;
          pig.targetX = pig.homeX + Math.cos(angle) * wanderRadius;
          pig.targetZ = pig.homeZ + Math.sin(angle) * wanderRadius;
        }

        // Flanker stalks with flanking curve; alerted patrols investigate last seen/heard spot
        let tx = pig.targetX;
        let tz = pig.targetZ;
        const isAlertInvestigating =
          pig.archetype !== 'calm' &&
          (pig.alertTimer ?? 0) > 0 &&
          pig.lastAlertX !== undefined &&
          pig.lastAlertZ !== undefined;

        if (
          pig.archetype === 'flanker' &&
          playerOnGround &&
          hasClearLos &&
          distToPlayer < 9.5 &&
          distToPlayer > 2.4
        ) {
          const perpX = (-dzToPlayer / distToPlayer) * (pig.flankSide ?? 1);
          const perpZ = (dxToPlayer / distToPlayer) * (pig.flankSide ?? 1);
          const rawTx = ctx.playerX * 0.45 + pig.homeX * 0.55 + perpX * 2.6;
          const rawTz = ctx.playerZ * 0.45 + pig.homeZ * 0.55 + perpZ * 2.6;
          if (Math.hypot(rawTx - pig.homeX, rawTz - pig.homeZ) <= 6.5) {
            tx = rawTx;
            tz = rawTz;
          }
        } else if (isAlertInvestigating) {
          const alertDistHome = Math.hypot(
            (pig.lastAlertX ?? pig.homeX) - pig.homeX,
            (pig.lastAlertZ ?? pig.homeZ) - pig.homeZ,
          );
          if (alertDistHome <= 8.5) {
            tx = pig.lastAlertX!;
            tz = pig.lastAlertZ!;
          }
        }

        const tdx = tx - pig.x;
        const tdz = tz - pig.z;
        const tDist = Math.hypot(tdx, tdz);
        const isCalmPanic = pig.archetype === 'calm' && (pig.panicTimer ?? 0) > 0;
        const wanderSpeed =
          pig.archetype === 'calm'
            ? isCalmPanic
              ? 2.85
              : 1.15
            : (isAlertInvestigating ? 2.25 : 1.9) * aggroScale;

        if (tDist > 0.45) {
          const steered = steerAroundObstacles(
            pig.x,
            pig.z,
            tdx / tDist,
            tdz / tDist,
            ctx.obstacles,
          );
          pig.vx += (steered.x * wanderSpeed - pig.vx) * Math.min(1, 5.2 * dt);
          pig.vz += (steered.z * wanderSpeed - pig.vz) * Math.min(1, 5.2 * dt);
          pig.yaw = Math.atan2(pig.vx, pig.vz);
        } else {
          if (isAlertInvestigating) {
            pig.alertTimer = 0;
          }
          pig.vx *= Math.exp(-6 * dt);
          pig.vz *= Math.exp(-6 * dt);
          if (!isCalmPanic && ctx.rng() < 0.45) {
            pig.pauseTimer = 0.75 + ctx.rng() * 1.15;
          }
          pig.stateTimer = 0;
        }
      }
    }
  }

  const prevX = pig.x;
  const prevZ = pig.z;

  // Integrate position & resolve barn collisions
  const nextX = pig.x + pig.vx * dt;
  const nextZ = pig.z + pig.vz * dt;
  const resolved = resolveCircleObstacles(nextX, nextZ, pigRadius, ctx.obstacles);
  const clampedPig = clampToBarnFootprint(resolved.x, resolved.z, 0.6);
  pig.x = clampedPig.x;
  pig.z = clampedPig.z;

  if (resolved.collided && pig.aiState === 'charge') {
    collidedCharge = true;
    pig.aiState = 'recover';
    pig.stateTimer = 1.05;
    pig.hasAttackToken = false;
    pig.aggroCooldown = 0.95;
    pig.vx *= -0.3;
    pig.vz *= -0.3;
  } else if (resolved.collided && pig.aiState === 'wander') {
    const bounceAngle = findClearestEscapeAngle(pig.x, pig.z, ctx.obstacles, ctx.rng);
    const distStep = pig.archetype === 'calm' ? 2.1 : 2.9;
    pig.targetX = pig.x + Math.cos(bounceAngle) * distStep;
    pig.targetZ = pig.z + Math.sin(bounceAngle) * distStep;
    pig.stateTimer = 1.5 + ctx.rng() * 1.0;
    pig.pauseTimer = 0;
    pig.vx *= 0.35;
    pig.vz *= 0.35;
  }

  // Anti-stuck watchdog during active wandering so pigs never vibrate in stall corners
  if (pig.aiState === 'wander' && (pig.pauseTimer ?? 0) <= 0) {
    if (pig.lastCheckX === undefined || pig.lastCheckZ === undefined) {
      pig.lastCheckX = prevX;
      pig.lastCheckZ = prevZ;
      pig.stuckTimer = 0;
    } else {
      pig.stuckTimer = (pig.stuckTimer ?? 0) + dt;
      if (pig.stuckTimer >= 0.55) {
        const progressed = Math.hypot(pig.x - pig.lastCheckX, pig.z - pig.lastCheckZ);
        if (progressed < 0.16) {
          const escapeAngle = findClearestEscapeAngle(pig.x, pig.z, ctx.obstacles, ctx.rng);
          pig.targetX = pig.x + Math.cos(escapeAngle) * 2.8;
          pig.targetZ = pig.z + Math.sin(escapeAngle) * 2.8;
          pig.stateTimer = 1.4;
          pig.vx = Math.cos(escapeAngle) * 1.35;
          pig.vz = Math.sin(escapeAngle) * 1.35;
        }
        pig.lastCheckX = pig.x;
        pig.lastCheckZ = pig.z;
        pig.stuckTimer = 0;
      }
    }
  } else {
    pig.stuckTimer = 0;
    pig.lastCheckX = pig.x;
    pig.lastCheckZ = pig.z;
  }

  const speed = Math.hypot(pig.vx, pig.vz);
  pig.walkPhase += speed * dt * 2.8;

  return { hitPlayer, startedWindup, startedCharge, collidedCharge };
}

/**
 * Softly separate overlapping living pigs so patrolling boars never stack into one mesh.
 */
export function separatePigsXZ(pigs: PigEntityState[], obstacles: readonly AABB[]): void {
  const radiusOf = (p: PigEntityState) =>
    p.isBoss || p.archetype === 'king'
      ? 0.96
      : p.archetype === 'brute'
        ? 0.66
        : p.archetype === 'calm'
          ? 0.48
          : 0.56;
  for (let i = 0; i < pigs.length; i++) {
    const a = pigs[i];
    if (a.aiState === 'dead') continue;
    const radA = radiusOf(a);
    for (let j = i + 1; j < pigs.length; j++) {
      const b = pigs[j];
      if (b.aiState === 'dead') continue;
      const radB = radiusOf(b);
      const minSep = Math.max(1.06, radA + radB);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dSq = dx * dx + dz * dz;
      if (dSq >= minSep * minSep) continue;

      const d = Math.sqrt(dSq);
      const push = (minSep - d) * 0.5;
      const nx = d > 1e-4 ? dx / d : 1;
      const nz = d > 1e-4 ? dz / d : 0;

      const rA = resolveCircleObstacles(a.x - nx * push, a.z - nz * push, radA, obstacles);
      const rB = resolveCircleObstacles(b.x + nx * push, b.z + nz * push, radB, obstacles);
      const cA = clampToBarnFootprint(rA.x, rA.z, 0.6);
      const cB = clampToBarnFootprint(rB.x, rB.z, 0.6);
      a.x = cA.x;
      a.z = cA.z;
      b.x = cB.x;
      b.z = cB.z;
    }
  }
}

export interface ShotOutcome {
  hitPigIds: string[];
  killedPigIds: string[];
  hitCat: boolean;
  hitPoints: Array<{ x: number; z: number; hitPig: boolean; hitCat?: boolean; hitKind?: AABB['kind'] | null }>;
}

/**
 * Evaluate a weapon discharge in XZ plane (with gentle vertical tolerance / pellet spread).
 */
export function evaluateShot(
  originX: number,
  originZ: number,
  yaw: number,
  weapon: WeaponSpec,
  pigs: PigEntityState[],
  obstacles: readonly AABB[],
  rng: () => number = Math.random,
  catTarget?: { x: number; y?: number; z: number } | null,
  originY = 0,
  aimPitch = 0,
): ShotOutcome {
  const hitPigIds: string[] = [];
  const killedPigIds: string[] = [];
  let hitCat = false;
  const hitPoints: ShotOutcome['hitPoints'] = [];

  // Filter obstacles by shooter elevation (shooting down from 2nd floor clears ground fences)
  const shotObstacles =
    originY >= 1.5
      ? obstacles.filter((o) => {
          const layer = o.floor ?? 'ground';
          return layer === 'loft' || layer === 'maze_loft' || layer === 'both';
        })
      : obstacles.filter((o) => {
          const layer = o.floor ?? 'ground';
          return layer !== 'loft' && layer !== 'maze_loft';
        });

  // Forward unit vector matching Three.js camera yaw: yaw=0 -> (0, -1)
  const baseSin = -Math.sin(yaw);
  const baseCos = -Math.cos(yaw);
  const baseAngle = Math.atan2(baseSin, baseCos);

  for (let p = 0; p < weapon.pellets; p++) {
    const spread = (rng() - 0.5) * 2 * weapon.spreadRad;
    const angle = baseAngle + spread;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);

    const wallDist = raycastObstaclesXZ(originX, originZ, dx, dz, weapon.range, shotObstacles, 0.75);
    let wallKind: AABB['kind'] | null = null;
    if (wallDist < weapon.range - 0.01) {
      const hx = originX + dx * wallDist;
      const hz = originZ + dz * wallDist;
      let bestObsDist = 0.2;
      for (let i = 0; i < shotObstacles.length; i++) {
        const b = shotObstacles[i];
        if (b.height < 0.75) continue;
        const cx = Math.max(b.minX, Math.min(hx, b.maxX));
        const cz = Math.max(b.minZ, Math.min(hz, b.maxZ));
        const d = Math.hypot(hx - cx, hz - cz);
        if (d < bestObsDist) {
          bestObsDist = d;
          wallKind = b.kind;
        }
      }
    }

    let bestPig: PigEntityState | null = null;
    let bestDist = wallDist;

    for (let i = 0; i < pigs.length; i++) {
      const pig = pigs[i];
      if (pig.aiState === 'dead') continue;
      const hitRadius =
        pig.isBoss || pig.archetype === 'king'
          ? 1.12
          : pig.archetype === 'brute'
            ? 0.9
            : 0.78;
      const t = raycastCircleXZ(originX, originZ, dx, dz, pig.x, pig.z, hitRadius, bestDist);
      if (t !== null && t < bestDist) {
        if (originY >= 1.5) {
          const hitWorldY = originY + 1.56 + Math.tan(aimPitch) * t;
          const maxH =
            pig.isBoss || pig.archetype === 'king'
              ? 2.25
              : pig.archetype === 'brute'
                ? 1.78
                : 1.55;
          if (hitWorldY < -0.35 || hitWorldY > maxH) continue;
        }
        bestDist = t;
        bestPig = pig;
      }
    }

    // Check if the shot cleanly hits the Cat before any pig or obstacle (respecting 2nd-floor verticality)
    let pelletHitCat = false;
    if (catTarget) {
      const catY = catTarget.y ?? 0;
      const sameFloor = Math.abs(catY - originY) < 1.5;
      const catT = raycastCircleXZ(
        originX,
        originZ,
        dx,
        dz,
        catTarget.x,
        catTarget.z,
        0.52,
        bestDist,
      );
      if (catT !== null && catT < bestDist) {
        const hitWorldY = originY + 1.56 + Math.tan(aimPitch) * catT;
        if (sameFloor || Math.abs(hitWorldY - (catY + 0.28)) <= 0.75) {
          bestDist = catT;
          bestPig = null;
          pelletHitCat = true;
          hitCat = true;
        }
      }
    }

    if (pelletHitCat) {
      hitPoints.push({
        x: originX + dx * bestDist,
        z: originZ + dz * bestDist,
        hitPig: false,
        hitCat: true,
      });
    } else if (bestPig) {
      hitPoints.push({
        x: originX + dx * bestDist,
        z: originZ + dz * bestDist,
        hitPig: true,
      });
      if (!hitPigIds.includes(bestPig.id)) {
        hitPigIds.push(bestPig.id);
      }
      const isBoss = Boolean(bestPig.isBoss || bestPig.archetype === 'king');
      const isBrute = bestPig.archetype === 'brute';
      const rawDmg = isBoss && (bestPig.stunTimer ?? 0) > 0 ? weapon.damage * 2 : weapon.damage;
      const dmg =
        isBoss && bestPig.bossPhase === 4
          ? Math.round((rawDmg / 1.5) * 1000) / 1000
          : rawDmg;
      bestPig.hp = Math.max(0, bestPig.hp - dmg);
      bestPig.hitFlashTimer = 0.09;
      const kbScale = isBoss ? 0.22 : isBrute ? 0.42 : 1.0;
      bestPig.vx += dx * weapon.knockback * kbScale;
      bestPig.vz += dz * weapon.knockback * kbScale;
      if (!isBoss && !isBrute) {
        bestPig.vx = dx * weapon.knockback;
        bestPig.vz = dz * weapon.knockback;
      }

      if (bestPig.hp <= 0) {
        bestPig.aiState = 'dead';
        bestPig.stateTimer = isBoss ? 0.72 : 0.42;
        bestPig.stunTimer = 0;
        bestPig.stompWindup = 0;
        bestPig.bossIntroTimer = 0;
        bestPig.pounceProgress = 0;
        bestPig.bossAttack = 'none';
        bestPig.hasAttackToken = false;
        if (!killedPigIds.includes(bestPig.id)) {
          killedPigIds.push(bestPig.id);
        }
      } else if (isBoss) {
        bestPig.bossPhase = computeBossPhase(bestPig.hp, bestPig.maxHp);
      } else if (bestPig.aiState !== 'windup' && !isBrute) {
        bestPig.aiState = 'recover';
        bestPig.stateTimer = 0.4;
        bestPig.hasAttackToken = false;
      } else if (isBrute && bestPig.aiState === 'wander') {
        bestPig.lastAlertX = originX;
        bestPig.lastAlertZ = originZ;
        bestPig.alertTimer = 5.4;
      }
    } else {
      hitPoints.push({
        x: originX + dx * wallDist,
        z: originZ + dz * wallDist,
        hitPig: false,
        hitKind: wallKind,
      });
    }
  }

  return { hitPigIds, killedPigIds, hitCat, hitPoints };
}
