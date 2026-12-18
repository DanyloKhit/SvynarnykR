export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type GameOutcome = 'victory' | 'defeat' | 'easter_egg' | null;

export type WeaponId = 'shotgun' | 'revolver' | 'carbine';

export interface WeaponSpec {
  id: WeaponId;
  nameUk: string;
  roleUk: string;
  maxAmmo: number;
  pellets: number;
  spreadRad: number;
  range: number;
  cooldownSec: number;
  damage: number;
  knockback: number;
  recoilKick: number;
  colorHex: number;
}

export type PigArchetype = 'calm' | 'charger' | 'flanker' | 'brute' | 'king';

export type PigAiState = 'wander' | 'windup' | 'charge' | 'recover' | 'dead';

export interface AABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'wall' | 'fence' | 'hay' | 'trough' | 'crate' | 'barrel' | 'post' | 'cart' | 'sack';
  floor?: 'ground' | 'loft' | 'maze_loft' | 'both';
}

export interface SpawnPoint {
  id: string;
  x: number;
  y: number;
  z: number;
  labelUk: string;
}

export interface GunPickupState {
  id: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  ammo: number;
  collected: boolean;
}

export type BossAttackType =
  | 'none'
  | 'intro'
  | 'windup'
  | 'charge'
  | 'stomp'
  | 'pounce'
  | 'spin'
  | 'barrage'
  | 'frenzy'
  | 'quake'
  | 'bellow';

export interface PigEntityState {
  id: string;
  archetype: PigArchetype;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  aiState: PigAiState;
  stateTimer: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  hitFlashTimer: number;
  walkPhase: number;
  hasAttackToken: boolean;
  pauseTimer?: number;
  flankSide?: number;
  aggroCooldown?: number;
  stuckTimer?: number;
  lastCheckX?: number;
  lastCheckZ?: number;
  alertTimer?: number;
  lastAlertX?: number;
  lastAlertZ?: number;
  panicTimer?: number;
  isBoss?: boolean;
  bossPhase?: 1 | 2 | 3 | 4;
  bossAttack?: BossAttackType;
  bossIntroStarted?: boolean;
  bossIntroTimer?: number;
  bossAttackCycle?: number;
  stunTimer?: number;
  stompCooldown?: number;
  stompWindup?: number;
  pounceCooldown?: number;
  pounceStartX?: number;
  pounceStartZ?: number;
  pounceTargetX?: number;
  pounceTargetZ?: number;
  pounceProgress?: number;
  spinCooldown?: number;
  barrageCooldown?: number;
  bellowCooldown?: number;
  frenzyCooldown?: number;
  frenzyRemaining?: number;
  quakeCooldown?: number;
  quakePulses?: number;
  chargeChain?: number;
}

export type MissionStage = 'find_cat' | 'kill_pigs' | 'find_tyrchyk';

export interface InteractPrompt {
  kind: 'cat' | 'gun' | 'tyrchyk';
  labelUk: string;
  sublabelUk?: string;
  targetId: string;
}

export interface HudBossStatus {
  nameUk: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3 | 4;
  stunned: boolean;
  introActive?: boolean;
  attackLabelUk?: string | null;
}

export interface HudSnapshot {
  phase: GamePhase;
  outcome: GameOutcome;
  missionStage: MissionStage;
  catFound: boolean;
  pigsAlive: number;
  pigsTotal: number;
  kingDefeated: boolean;
  kingRewardClaimed: boolean;
  hp: number;
  maxHp: number;
  elapsedSec: number;
  bestTimeSec: number | null;
  isNewRecord: boolean;
  catAngered: boolean;
  catShotsTaken: number;
  activeWeapon: WeaponId | null;
  ownedWeapons: WeaponId[];
  ammo: number;
  maxAmmo: number;
  weaponAmmo: Partial<Record<WeaponId, number>>;
  weaponMaxAmmo: Partial<Record<WeaponId, number>>;
  gunsFound: number;
  totalGunsInRun: number;
  boarsKilled: number;
  hitMarkerKind: 'hit' | 'kill' | null;
  sprinting: boolean;
  interactPrompt: InteractPrompt | null;
  damageFlash: number;
  muted: boolean;
  masterVolume: number;
  mouseSensitivity: number;
  isTouchDevice: boolean;
  isPcDevice: boolean;
  blackoutMode: boolean;
  bannerTextUk: string | null;
  boss: HudBossStatus | null;
}
