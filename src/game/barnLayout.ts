import type { AABB, PigArchetype, SpawnPoint } from './types';

export const BARN_HALF_W = 30;
export const BARN_MIN_Z = -60;
export const BARN_MAX_Z = 24;
export const BARN_DEPTH = BARN_MAX_Z - BARN_MIN_Z; // 84m total depth (42m barn + 42m maze wing)
export const BARN_CENTER_Z = (BARN_MIN_Z + BARN_MAX_Z) / 2; // -18
export const BARN_WALL_H = 6.6;
export const PLAYER_RADIUS = 0.42;
export const PLAYER_SPAWN = { x: 0, z: 20.5, yaw: 0 };

// Interconnected Mid-Sized East Feed Mill & Barrel Annex (18m x 36m = 648 m^2)
export const ANNEX_MIN_X = BARN_HALF_W; // 30
export const ANNEX_MAX_X = 48;
export const ANNEX_MIN_Z = -28;
export const ANNEX_MAX_Z = 8;
export const ANNEX_WALL_H = 5.4;
export const ANNEX_SOUTH_GATE_Z = 1.0; // 4.2m archway into Main Barn cross-aisle
export const ANNEX_NORTH_GATE_Z = -25.5; // 4.2m archway into North Maze Wing
export const ANNEX_TRUSS_Z_LINES = [4.5, -1.5, -7.5, -13.5, -19.5, -25.5];

// Interconnected Mid-Sized West Hay-Press & Root-Cellar Wing (16m x 34m = 544 m^2)
export const WEST_WING_MIN_X = -46;
export const WEST_WING_MAX_X = -BARN_HALF_W; // -30
export const WEST_WING_MIN_Z = -26;
export const WEST_WING_MAX_Z = 8;
export const WEST_WING_WALL_H = 5.4;
export const WEST_SOUTH_GATE_Z = 1.0; // 4.2m archway into Main Barn cross-aisle
export const WEST_NORTH_GATE_Z = -22.2; // 4.2m archway into North Maze west corridor
export const WEST_WING_TRUSS_Z_LINES = [4.5, -1.5, -7.5, -13.5, -19.5, -24.5];

// Interconnected Mid-Sized North Boar King Hall (28m x 24m = 672 m^2)
export const BOSS_HALL_MIN_X = -14;
export const BOSS_HALL_MAX_X = 14;
export const BOSS_HALL_MIN_Z = -84;
export const BOSS_HALL_MAX_Z = BARN_MIN_Z; // -60
export const BOSS_HALL_WALL_H = BARN_WALL_H;
export const BOSS_GATE_MIN_X = -2.4;
export const BOSS_GATE_MAX_X = 2.4;
export const BOSS_TRUSS_Z_LINES = [-64.5, -72.5, -80.5];
export const BOSS_WINDOW_Z_LINES = [-68.5, -76.5];

// Primary 2nd-floor hayloft in main barn (balcony + west alcove)
export const LOFT_Y = 3.4;
export const LOFT_MAIN_BOUNDS = { minX: -10.4, maxX: 10.4, minZ: -17.7, maxZ: -11.9 };
export const LOFT_WEST_ALCOVE = { minX: -15.0, maxX: -10.4, minZ: -17.7, maxZ: -13.2 };
export const STAIR_BOUNDS = {
  minX: -7.1,
  maxX: -5.3,
  topZ: -11.9,
  startZ: -6.0,
};

// Second tiny 2nd-floor lookout hideout tucked in the North-East corner of the maze wing
export const MAZE_LOFT_Y = 3.1;
export const MAZE_LOFT_BOUNDS = { minX: 24.4, maxX: 29.7, minZ: -59.7, maxZ: -54.8 };
export const MAZE_STAIR_BOUNDS = {
  minX: 28.2,
  maxX: 29.7,
  topZ: -54.8,
  startZ: -49.8,
};

// Synchronized structural bay Z grid across Main Barn & Maze Wing:
export const TRUSS_Z_LINES = [-52.5, -43.5, -34.5, -25.5, -18.0, -12.0, -5.5, 2.0, 9.5, 17.0];
export const WINDOW_Z_LINES = [-56.25, -48.0, -39.0, -30.0, -21.75, -8.75, -1.75, 5.75, 13.25];

export interface PigSpawnSpec {
  id: string;
  archetype: PigArchetype;
  x: number;
  z: number;
}

export interface BarnBlueprint {
  obstacles: AABB[];
  catSpots: SpawnPoint[];
  tyrchykSpots: SpawnPoint[];
  gunSpots: SpawnPoint[];
  pigSpawns: PigSpawnSpec[];
  lanternPositions: Array<{ x: number; y: number; z: number }>;
  annexLanternPositions: Array<{ x: number; y: number; z: number }>;
  westLanternPositions: Array<{ x: number; y: number; z: number }>;
  bossLanternPositions: Array<{ x: number; y: number; z: number }>;
}

function box(
  id: string,
  cx: number,
  cz: number,
  w: number,
  d: number,
  height: number,
  kind: AABB['kind'],
  floor: AABB['floor'] = 'ground',
): AABB {
  return {
    id,
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    height,
    kind,
    floor,
  };
}

function segmentX(
  id: string,
  x1: number,
  x2: number,
  cz: number,
  thickness: number,
  height: number,
  kind: AABB['kind'],
  floor: AABB['floor'] = 'ground',
): AABB {
  return box(id, (x1 + x2) / 2, cz, Math.abs(x2 - x1), thickness, height, kind, floor);
}

function segmentZ(
  id: string,
  cx: number,
  z1: number,
  z2: number,
  thickness: number,
  height: number,
  kind: AABB['kind'],
  floor: AABB['floor'] = 'ground',
): AABB {
  return box(id, cx, (z1 + z2) / 2, thickness, Math.abs(z2 - z1), height, kind, floor);
}

/**
 * Clamp a ground-level entity safely inside the 5-section barn union
 * (Main Barn + North Maze Wing + East Feed Mill Annex + West Hay-Press Wing + North Boar King Hall).
 */
export function clampToBarnFootprint(
  x: number,
  z: number,
  margin: number,
): { x: number; z: number } {
  if (z < BARN_MIN_Z) {
    return {
      x: Math.max(BOSS_HALL_MIN_X + margin, Math.min(BOSS_HALL_MAX_X - margin, x)),
      z: Math.max(BOSS_HALL_MIN_Z + margin, z),
    };
  }
  if (x >= ANNEX_MIN_X) {
    return {
      x: Math.min(ANNEX_MAX_X - margin, x),
      z: Math.max(ANNEX_MIN_Z + margin, Math.min(ANNEX_MAX_Z - margin, z)),
    };
  }
  if (x <= WEST_WING_MAX_X) {
    return {
      x: Math.max(WEST_WING_MIN_X + margin, x),
      z: Math.max(WEST_WING_MIN_Z + margin, Math.min(WEST_WING_MAX_Z - margin, z)),
    };
  }
  const inEastGate =
    Math.abs(z - ANNEX_SOUTH_GATE_Z) <= 2.05 || Math.abs(z - ANNEX_NORTH_GATE_Z) <= 2.05;
  const inWestGate =
    Math.abs(z - WEST_SOUTH_GATE_Z) <= 2.05 || Math.abs(z - WEST_NORTH_GATE_Z) <= 2.05;
  const inBossGate = x >= BOSS_GATE_MIN_X + margin * 0.5 && x <= BOSS_GATE_MAX_X - margin * 0.5;
  const maxMainX = inEastGate ? ANNEX_MIN_X + 0.5 : BARN_HALF_W - margin;
  const minMainX = inWestGate ? WEST_WING_MAX_X - 0.5 : -BARN_HALF_W + margin;
  const minMainZ = inBossGate ? BARN_MIN_Z - 0.5 : BARN_MIN_Z + margin;
  return {
    x: Math.max(minMainX, Math.min(maxMainX, x)),
    z: Math.max(minMainZ, Math.min(BARN_MAX_Z - margin, z)),
  };
}

export function isPointInsideBarnFootprint(x: number, z: number, margin = 0.2): boolean {
  const inMainOrMaze =
    x >= -BARN_HALF_W + margin &&
    x <= BARN_HALF_W - margin &&
    z >= BARN_MIN_Z + margin &&
    z <= BARN_MAX_Z - margin;
  const inAnnex =
    x >= ANNEX_MIN_X - margin &&
    x <= ANNEX_MAX_X - margin &&
    z >= ANNEX_MIN_Z + margin &&
    z <= ANNEX_MAX_Z - margin;
  const inWestWing =
    x >= WEST_WING_MIN_X + margin &&
    x <= WEST_WING_MAX_X + margin &&
    z >= WEST_WING_MIN_Z + margin &&
    z <= WEST_WING_MAX_Z - margin;
  const inBossHall =
    x >= BOSS_HALL_MIN_X + margin &&
    x <= BOSS_HALL_MAX_X - margin &&
    z >= BOSS_HALL_MIN_Z + margin &&
    z <= BOSS_HALL_MAX_Z + margin;
  return inMainOrMaze || inAnnex || inWestWing || inBossHall;
}

export function isOnLoftDeck(x: number, z: number): boolean {
  const inMain =
    x >= LOFT_MAIN_BOUNDS.minX &&
    x <= LOFT_MAIN_BOUNDS.maxX &&
    z >= LOFT_MAIN_BOUNDS.minZ &&
    z <= LOFT_MAIN_BOUNDS.maxZ;
  const inWest =
    x >= LOFT_WEST_ALCOVE.minX &&
    x <= LOFT_WEST_ALCOVE.maxX &&
    z >= LOFT_WEST_ALCOVE.minZ &&
    z <= LOFT_WEST_ALCOVE.maxZ;
  return inMain || inWest;
}

export function isOnMazeLoftDeck(x: number, z: number): boolean {
  return (
    x >= MAZE_LOFT_BOUNDS.minX &&
    x <= MAZE_LOFT_BOUNDS.maxX &&
    z >= MAZE_LOFT_BOUNDS.minZ &&
    z <= MAZE_LOFT_BOUNDS.maxZ
  );
}

export function isOnStairSpan(x: number, z: number): boolean {
  return (
    x >= STAIR_BOUNDS.minX - 0.12 &&
    x <= STAIR_BOUNDS.maxX + 0.12 &&
    z >= STAIR_BOUNDS.topZ - 0.05 &&
    z <= STAIR_BOUNDS.startZ + 0.15
  );
}

export function isOnMazeStairSpan(x: number, z: number): boolean {
  return (
    x >= MAZE_STAIR_BOUNDS.minX - 0.12 &&
    x <= MAZE_STAIR_BOUNDS.maxX + 0.12 &&
    z >= MAZE_STAIR_BOUNDS.topZ - 0.05 &&
    z <= MAZE_STAIR_BOUNDS.startZ + 0.15
  );
}

export function getSurfaceElevationY(x: number, z: number, currentY: number): number {
  const inMazeZone = z < -30;

  if (inMazeZone) {
    if (currentY >= 1.1) {
      if (isOnMazeStairSpan(x, z) && z >= MAZE_STAIR_BOUNDS.topZ) {
        const t = Math.max(
          0,
          Math.min(
            1,
            (MAZE_STAIR_BOUNDS.startZ - z) / (MAZE_STAIR_BOUNDS.startZ - MAZE_STAIR_BOUNDS.topZ),
          ),
        );
        return t * MAZE_LOFT_Y;
      }
      if (isOnMazeLoftDeck(x, z)) return MAZE_LOFT_Y;
    }

    if (
      currentY > 0.05 &&
      x >= MAZE_STAIR_BOUNDS.minX &&
      x <= MAZE_STAIR_BOUNDS.maxX &&
      z >= MAZE_STAIR_BOUNDS.topZ - 0.35 &&
      z <= MAZE_STAIR_BOUNDS.startZ + 0.1
    ) {
      if (z < MAZE_STAIR_BOUNDS.topZ) return MAZE_LOFT_Y;
      const t = Math.max(
        0,
        Math.min(
          1,
          (MAZE_STAIR_BOUNDS.startZ - z) / (MAZE_STAIR_BOUNDS.startZ - MAZE_STAIR_BOUNDS.topZ),
        ),
      );
      return t * MAZE_LOFT_Y;
    }

    const atMazeStairEntry =
      x >= MAZE_STAIR_BOUNDS.minX &&
      x <= MAZE_STAIR_BOUNDS.maxX &&
      z >= MAZE_STAIR_BOUNDS.startZ - 1.2 &&
      z <= MAZE_STAIR_BOUNDS.startZ + 0.05;
    if (atMazeStairEntry) {
      const t = Math.max(
        0,
        Math.min(
          1,
          (MAZE_STAIR_BOUNDS.startZ - z) / (MAZE_STAIR_BOUNDS.startZ - MAZE_STAIR_BOUNDS.topZ),
        ),
      );
      return t * MAZE_LOFT_Y;
    }

    return 0;
  }

  // Main Barn Loft
  if (currentY >= 1.2) {
    if (isOnStairSpan(x, z) && z >= STAIR_BOUNDS.topZ) {
      const t = Math.max(
        0,
        Math.min(1, (STAIR_BOUNDS.startZ - z) / (STAIR_BOUNDS.startZ - STAIR_BOUNDS.topZ)),
      );
      return t * LOFT_Y;
    }
    if (isOnLoftDeck(x, z)) return LOFT_Y;
  }

  if (
    currentY > 0.05 &&
    x >= STAIR_BOUNDS.minX &&
    x <= STAIR_BOUNDS.maxX &&
    z >= STAIR_BOUNDS.topZ - 0.35 &&
    z <= STAIR_BOUNDS.startZ + 0.1
  ) {
    if (z < STAIR_BOUNDS.topZ) return LOFT_Y;
    const t = Math.max(
      0,
      Math.min(1, (STAIR_BOUNDS.startZ - z) / (STAIR_BOUNDS.startZ - STAIR_BOUNDS.topZ)),
    );
    return t * LOFT_Y;
  }

  const atStairBottomEntry =
    x >= STAIR_BOUNDS.minX &&
    x <= STAIR_BOUNDS.maxX &&
    z >= STAIR_BOUNDS.startZ - 1.2 &&
    z <= STAIR_BOUNDS.startZ + 0.05;

  if (atStairBottomEntry) {
    const t = Math.max(
      0,
      Math.min(1, (STAIR_BOUNDS.startZ - z) / (STAIR_BOUNDS.startZ - STAIR_BOUNDS.topZ)),
    );
    return t * LOFT_Y;
  }

  return 0;
}

interface ElevationBuckets {
  ground: AABB[];
  groundUnderStairFree: AABB[];
  loft: AABB[];
  mazeLoft: AABB[];
}

const elevationCache = new WeakMap<readonly AABB[], ElevationBuckets>();

function buildElevationBuckets(obstacles: readonly AABB[]): ElevationBuckets {
  const ground: AABB[] = [];
  const groundUnderStairFree: AABB[] = [];
  const loft: AABB[] = [];
  const mazeLoft: AABB[] = [];

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const layer = obs.floor ?? 'ground';
    const isUnderStair = obs.id === 'stair-under-block' || obs.id === 'maze-stair-under-block';

    if (layer === 'both') {
      ground.push(obs);
      if (!isUnderStair) {
        groundUnderStairFree.push(obs);
        loft.push(obs);
        mazeLoft.push(obs);
      }
    } else if (layer === 'ground') {
      ground.push(obs);
      if (!isUnderStair) {
        groundUnderStairFree.push(obs);
      }
    } else if (layer === 'loft') {
      if (!isUnderStair) loft.push(obs);
    } else if (layer === 'maze_loft') {
      if (!isUnderStair) mazeLoft.push(obs);
    }
  }

  return { ground, groundUnderStairFree, loft, mazeLoft };
}

export function getObstaclesForElevation(
  obstacles: readonly AABB[],
  elevationY: number,
  zPos?: number,
): AABB[] {
  let buckets = elevationCache.get(obstacles);
  if (!buckets) {
    buckets = buildElevationBuckets(obstacles);
    elevationCache.set(obstacles, buckets);
  }
  if (elevationY >= 1.5) {
    return zPos !== undefined && zPos < -30 ? buckets.mazeLoft : buckets.loft;
  }
  return elevationY >= 0.35 ? buckets.groundUnderStairFree : buckets.ground;
}

export function createBarnBlueprint(): BarnBlueprint {
  const obstacles: AABB[] = [
    // =========================================================================
    // PERIMETER WALLS (Main Barn + Maze + East Annex + West Wing + North Boss Hall)
    // =========================================================================
    // North wall split around central 4.8m Boss Hall archway (x = -2.4 .. +2.4)
    segmentX('wall-north-w', -BARN_HALF_W - 0.6, BOSS_GATE_MIN_X, BARN_MIN_Z - 0.3, 0.6, BARN_WALL_H, 'wall', 'both'),
    segmentX('wall-north-e', BOSS_GATE_MAX_X, BARN_HALF_W + 0.6, BARN_MIN_Z - 0.3, 0.6, BARN_WALL_H, 'wall', 'both'),
    box('wall-south', 0, BARN_MAX_Z + 0.3, BARN_HALF_W * 2 + 1.2, 0.6, BARN_WALL_H, 'wall', 'both'),

    // North Boar King Hall exterior walls (x: -14..+14, z: -84..-60)
    segmentX('wall-boss-n', BOSS_HALL_MIN_X - 0.6, BOSS_HALL_MAX_X + 0.6, BOSS_HALL_MIN_Z - 0.3, 0.6, BOSS_HALL_WALL_H, 'wall'),
    segmentZ('wall-boss-w', BOSS_HALL_MIN_X - 0.3, BOSS_HALL_MIN_Z - 0.6, BOSS_HALL_MAX_Z, 0.6, BOSS_HALL_WALL_H, 'wall'),
    segmentZ('wall-boss-e', BOSS_HALL_MAX_X + 0.3, BOSS_HALL_MIN_Z - 0.6, BOSS_HALL_MAX_Z, 0.6, BOSS_HALL_WALL_H, 'wall'),
    // West wall split around two 4.2m framed archways into the West Hay-Press Wing (z=+1.0 and z=-22.2)
    segmentZ('wall-west-s', -BARN_HALF_W - 0.3, 3.1, BARN_MAX_Z + 0.6, 0.6, BARN_WALL_H, 'wall', 'both'),
    segmentZ('wall-west-m', -BARN_HALF_W - 0.3, -20.1, -1.1, 0.6, BARN_WALL_H, 'wall', 'both'),
    segmentZ('wall-west-n', -BARN_HALF_W - 0.3, BARN_MIN_Z - 0.6, -24.3, 0.6, BARN_WALL_H, 'wall', 'both'),
    // East wall split around two 4.2m framed archways into the East Annex (z=+1.0 and z=-25.5)
    segmentZ('wall-east-s', BARN_HALF_W + 0.3, 3.1, BARN_MAX_Z + 0.6, 0.6, BARN_WALL_H, 'wall', 'both'),
    segmentZ('wall-east-m', BARN_HALF_W + 0.3, -23.4, -1.1, 0.6, BARN_WALL_H, 'wall', 'both'),
    segmentZ('wall-east-n', BARN_HALF_W + 0.3, BARN_MIN_Z - 0.6, -27.6, 0.6, BARN_WALL_H, 'wall', 'both'),

    // East Feed Mill & Barrel Annex exterior walls (x: 30..48, z: -28..+8)
    segmentX('wall-annex-s', ANNEX_MIN_X, ANNEX_MAX_X + 0.6, ANNEX_MAX_Z + 0.3, 0.6, ANNEX_WALL_H, 'wall'),
    segmentX('wall-annex-n', ANNEX_MIN_X, ANNEX_MAX_X + 0.6, ANNEX_MIN_Z - 0.3, 0.6, ANNEX_WALL_H, 'wall'),
    segmentZ('wall-annex-e', ANNEX_MAX_X + 0.3, ANNEX_MIN_Z - 0.6, ANNEX_MAX_Z + 0.6, 0.6, ANNEX_WALL_H, 'wall'),

    // West Hay-Press & Root-Cellar Wing exterior walls (x: -46..-30, z: -26..+8)
    segmentX('wall-westwing-s', WEST_WING_MIN_X - 0.6, WEST_WING_MAX_X, WEST_WING_MAX_Z + 0.3, 0.6, WEST_WING_WALL_H, 'wall'),
    segmentX('wall-westwing-n', WEST_WING_MIN_X - 0.6, WEST_WING_MAX_X, WEST_WING_MIN_Z - 0.3, 0.6, WEST_WING_WALL_H, 'wall'),
    segmentZ('wall-westwing-w', WEST_WING_MIN_X - 0.3, WEST_WING_MIN_Z - 0.6, WEST_WING_MAX_Z + 0.6, 0.6, WEST_WING_WALL_H, 'wall'),

    // Partition wall at z = -18.0 uniting Main Barn & Maze Wing with 3 wide 4.2m archways (x = -18, 0, +18)
    box('maze-gate-w', -25.05, -18.0, 9.9, 0.6, BARN_WALL_H, 'wall', 'both'),
    box('maze-gate-ml', -9.0, -18.0, 13.8, 0.6, BARN_WALL_H, 'wall', 'both'),
    box('maze-gate-mr', 9.0, -18.0, 13.8, 0.6, BARN_WALL_H, 'wall', 'both'),
    box('maze-gate-e', 25.05, -18.0, 9.9, 0.6, BARN_WALL_H, 'wall', 'both'),

    // =========================================================================
    // MAIN BARN ARCHITECTURAL FLOORPLAN (Aligned Stall Rows & Continuous Aisles)
    // Grid X: Central Nave (-3.4..+3.4), West Alley (-19.0..-14.8), East Alley (+15.0..+19.2)
    // Grid Z: Truss bays (17.0, 9.5, +3.2/-1.2 Cross-Aisle, -5.5, -12.0)
    // =========================================================================

    // --- Central Timber Nave Fences (x = -3.4 and x = +3.4) ---
    // Doorways align cleanly with South Bay (11.4..14.8), Main Cross-Aisle (-1.2..+3.2), North Hall (-11.5..-8.2)
    segmentZ('aisle-fl-s', -3.4, 14.8, 23.82, 0.24, 1.3, 'fence'),
    segmentZ('aisle-fl-n', -3.4, 9.74, 11.4, 0.24, 1.3, 'fence'),
    segmentZ('aisle-ml-s', -3.4, 3.2, 9.26, 0.24, 1.3, 'fence'),
    segmentZ('aisle-ml-n', -3.4, -5.26, -1.2, 0.24, 1.3, 'fence'),
    segmentZ('aisle-bl-s', -3.4, -8.2, -5.74, 0.24, 1.3, 'fence'),
    segmentZ('aisle-bl-n', -3.4, -17.58, -12.24, 0.24, 1.3, 'fence'),

    segmentZ('aisle-fr-s', 3.4, 14.8, 23.82, 0.24, 1.3, 'fence'),
    segmentZ('aisle-fr-n', 3.4, 9.74, 11.4, 0.24, 1.3, 'fence'),
    segmentZ('aisle-mr-s', 3.4, 3.2, 9.26, 0.24, 1.3, 'fence'),
    segmentZ('aisle-mr-n', 3.4, -5.26, -1.2, 0.24, 1.3, 'fence'),
    segmentZ('aisle-br-s', 3.4, -8.2, -5.74, 0.24, 1.3, 'fence'),
    segmentZ('aisle-br-n', 3.4, -17.58, -12.24, 0.24, 1.3, 'fence'),

    // --- West Wing: Outer Hog Stall Row (x = -29.82..-19.0) opening onto West Feeder Alley ---
    // Cross-partitions leave z = -1.2..+3.2 wide open straight into West Wing South Archway (x=-30, z=+1.0)
    segmentX('w-stall-d1', -29.82, -19.15, 17.0, 0.24, 1.3, 'fence'),
    segmentX('w-stall-d2', -29.82, -19.15, 9.5, 0.24, 1.3, 'fence'),
    segmentX('w-stall-d3', -29.82, -19.15, 3.2, 0.24, 1.3, 'fence'),
    segmentX('w-stall-d3n', -29.82, -19.15, -1.2, 0.24, 1.3, 'fence'),
    segmentX('w-stall-d4', -29.82, -19.15, -5.5, 0.24, 1.3, 'fence'),
    segmentX('w-stall-d5', -29.82, -19.15, -12.0, 0.24, 1.3, 'fence'),

    // West Feeder Alley West Rail (x = -19.0) with 3.2m stall gates & clean Cross-Aisle opening (-1.35..+3.35)
    segmentZ('w-alley-w6s', -19.0, 21.8, 23.82, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w6n', -19.0, 17.15, 18.6, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w5s', -19.0, 14.4, 16.85, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w5n', -19.0, 9.65, 11.2, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w4s', -19.0, 7.6, 9.35, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w4n', -19.0, 3.35, 4.4, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w3', -19.0, -5.35, -4.4, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w2s', -19.0, -7.0, -5.65, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w2n', -19.0, -11.85, -10.2, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w1s', -19.0, -13.2, -12.15, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-w1n', -19.0, -17.58, -16.4, 0.24, 1.3, 'fence'),

    // --- West Wing: Inner Farrowing Stalls & Stair Hall (x = -14.8..-3.4) ---
    // West Feeder Alley East Rail (x = -14.8), cleanly broken at the Cross-Aisle (-1.2..+3.2)
    segmentZ('w-alley-e5s', -14.8, 21.4, 23.82, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-e5n', -14.8, 17.15, 18.2, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-e4s', -14.8, 14.0, 16.85, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-e4n', -14.8, 9.65, 10.8, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-e3', -14.8, 3.35, 9.35, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-e2', -14.8, -5.35, -1.35, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-e1s', -14.8, -11.85, -5.65, 0.24, 1.3, 'fence'),
    segmentZ('w-alley-e1m', -14.8, -14.4, -12.15, 0.24, 1.3, 'fence'), // leaves wide north gate (-17.58..-14.4)

    // Inner West Stall Cross-Rails (z = 17.0, 9.5, +3.2, -1.2, -5.5, -12.0)
    segmentX('wi-row-17w', -14.65, -9.4, 17.0, 0.24, 1.3, 'fence'),
    segmentX('wi-row-17e', -6.2, -3.55, 17.0, 0.24, 1.3, 'fence'),
    segmentX('wi-row-9w', -14.65, -10.8, 9.5, 0.24, 1.3, 'fence'),
    segmentX('wi-row-9e', -7.4, -3.55, 9.5, 0.24, 1.3, 'fence'),
    segmentX('wi-row-3w', -14.65, -9.8, 3.2, 0.24, 1.3, 'fence'),
    segmentX('wi-row-3e', -6.6, -3.55, 3.2, 0.24, 1.3, 'fence'),
    segmentX('wi-row-m1w', -14.65, -10.4, -1.2, 0.24, 1.3, 'fence'),
    segmentX('wi-row-m1e', -7.2, -3.55, -1.2, 0.24, 1.3, 'fence'),
    // Staircase approach cleanly aligned to STAIR_BOUNDS (-7.1..-5.3)
    segmentX('wi-row-m5w', -14.65, -11.6, -5.5, 0.24, 1.3, 'fence'),
    segmentX('wi-row-m5m', -8.4, -7.15, -5.5, 0.24, 1.3, 'fence'),
    segmentX('wi-row-m5e', -5.25, -3.65, -5.5, 0.24, 1.3, 'fence'),
    // Tack Bay & Loft Stair Hall divider (x = -9.6, z = -12.0)
    segmentX('wi-row-m12', -14.65, -9.75, -12.0, 0.24, 1.3, 'fence'),
    segmentZ('wi-tack-div-s', -9.6, -11.85, -5.65, 0.24, 1.3, 'fence'),
    segmentZ('wi-tack-div-n', -9.6, -17.58, -14.8, 0.24, 1.3, 'fence'),

    // --- East Wing: Inner Granary & Wagon Bays (x = +3.4..+15.0) ---
    // East Feeder Alley West Rail (x = +15.0), open across Cross-Aisle (-1.2..+3.2)
    segmentZ('e-alley-w5s', 15.0, 21.4, 23.82, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-w5n', 15.0, 17.15, 18.2, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-w4s', 15.0, 14.0, 16.85, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-w4n', 15.0, 9.65, 10.8, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-w3', 15.0, 3.35, 9.35, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-w2', 15.0, -5.35, -1.35, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-w1s', 15.0, -11.85, -5.65, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-w1n', 15.0, -17.58, -15.2, 0.24, 1.3, 'fence'),

    // Inner East Stall Cross-Rails (z = 17.0, 9.5, +3.2, -1.2, -5.5, -12.0)
    segmentX('ei-row-17w', 3.55, 6.2, 17.0, 0.24, 1.3, 'fence'),
    segmentX('ei-row-17e', 9.4, 14.85, 17.0, 0.24, 1.3, 'fence'),
    segmentX('ei-row-9w', 3.55, 7.4, 9.5, 0.24, 1.3, 'fence'),
    segmentX('ei-row-9e', 10.8, 14.85, 9.5, 0.24, 1.3, 'fence'),
    segmentX('ei-row-3w', 3.55, 6.6, 3.2, 0.24, 1.3, 'fence'),
    segmentX('ei-row-3e', 9.8, 14.85, 3.2, 0.24, 1.3, 'fence'),
    segmentX('ei-row-m1w', 3.55, 7.2, -1.2, 0.24, 1.3, 'fence'),
    segmentX('ei-row-m1e', 10.4, 14.85, -1.2, 0.24, 1.3, 'fence'),
    segmentX('ei-row-m5w', 3.65, 7.4, -5.5, 0.24, 1.3, 'fence'),
    segmentX('ei-row-m5e', 10.6, 14.85, -5.5, 0.24, 1.3, 'fence'),
    segmentX('ei-row-m12w', 3.65, 8.6, -12.0, 0.24, 1.3, 'fence'),
    segmentX('ei-row-m12e', 11.8, 14.85, -12.0, 0.24, 1.3, 'fence'),

    // --- East Wing: Outer Livestock Stalls (x = +19.2..+29.82) ---
    // Cross-partitions leave z = -1.2..+3.2 wide open straight into South Annex Archway (x=30, z=+1.0)
    segmentX('e-stall-d1', 19.35, 29.82, 17.0, 0.24, 1.3, 'fence'),
    segmentX('e-stall-d2', 19.35, 29.82, 9.5, 0.24, 1.3, 'fence'),
    segmentX('e-stall-d3', 19.35, 29.82, 3.2, 0.24, 1.3, 'fence'),
    segmentX('e-stall-d4', 19.35, 29.82, -1.2, 0.24, 1.3, 'fence'),
    segmentX('e-stall-d5', 19.35, 29.82, -5.5, 0.24, 1.3, 'fence'),
    segmentX('e-stall-d6', 19.35, 29.82, -12.0, 0.24, 1.3, 'fence'),

    // East Feeder Alley East Rail (x = +19.2) with 3.2m stall gates into every Outer East Stall
    segmentZ('e-alley-e5s', 19.2, 21.8, 23.82, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e5n', 19.2, 17.15, 18.6, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e4s', 19.2, 14.4, 16.85, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e4n', 19.2, 9.65, 11.2, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e3s', 19.2, 7.6, 9.35, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e3n', 19.2, 3.35, 4.4, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e2', 19.2, -5.35, -4.4, 0.24, 1.3, 'fence'), // gate -4.4..-1.35 into NE-mid stall
    segmentZ('e-alley-e1s', 19.2, -7.0, -5.65, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e1m', 19.2, -11.85, -10.2, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e0s', 19.2, -13.2, -12.15, 0.24, 1.3, 'fence'),
    segmentZ('e-alley-e0n', 19.2, -17.58, -16.4, 0.24, 1.3, 'fence'),

    // Ground-floor underside blockers beneath staircases
    box('stair-under-block', -6.2, -10.05, 1.9, 3.7, 2.2, 'crate', 'ground'),
    box('maze-stair-under-block', 28.95, -53.0, 1.55, 3.6, 2.0, 'crate', 'ground'),

    // === TROUGHS & FEEDERS LINING THE HOG STALLS ===
    box('trough-ws-1', -24.2, 15.8, 3.8, 0.95, 0.6, 'trough'),
    box('trough-ws-2', -24.2, 8.2, 3.8, 0.95, 0.6, 'trough'),
    box('trough-ws-3', -24.2, -4.2, 3.8, 0.95, 0.6, 'trough'),
    box('trough-ws-4', -24.2, -13.2, 3.8, 0.95, 0.6, 'trough'),
    box('trough-es-1', 24.4, 15.8, 3.8, 0.95, 0.6, 'trough'),
    box('trough-es-2', 24.4, 8.2, 3.8, 0.95, 0.6, 'trough'),
    box('trough-es-3', 24.4, -6.8, 3.8, 0.95, 0.6, 'trough'),
    box('trough-granary', 9.2, -10.6, 3.6, 0.95, 0.6, 'trough'),

    // === MAIN BARN HAY STACKS & CORNER STALL BEDDING ===
    box('hay-ws-1', -27.4, 21.4, 3.2, 2.3, 1.45, 'hay'),
    box('hay-ws-2', -22.6, 22.0, 2.6, 1.9, 1.2, 'hay'),
    box('hay-ws-3', -27.2, 11.4, 2.8, 2.2, 1.35, 'hay'),
    box('hay-ws-4', -27.4, -3.3, 2.6, 2.1, 1.4, 'hay'),
    box('hay-ws-5', -27.2, -15.4, 3.4, 2.4, 1.65, 'hay'),
    box('hay-ws-6', -21.2, -15.6, 2.6, 2.0, 1.35, 'hay'),

    box('hay-wi-1', -12.6, 19.2, 2.6, 2.0, 1.35, 'hay'),
    box('hay-wi-2', -12.0, 5.4, 2.8, 2.1, 1.35, 'hay'),
    box('hay-wi-3', -12.0, -3.3, 2.5, 1.9, 1.35, 'hay'),
    box('hay-wi-4', -12.2, -15.6, 2.6, 2.0, 1.3, 'hay'),
    box('hay-north-w', -7.9, -16.1, 2.2, 1.8, 1.25, 'hay'),

    box('hay-ei-1', 12.2, 12.2, 2.6, 2.0, 1.35, 'hay'),
    box('hay-ei-2', 12.2, 5.6, 2.6, 2.0, 1.4, 'hay'),
    box('hay-ei-3', 12.2, -3.4, 2.6, 1.9, 1.35, 'hay'),
    box('hay-ei-4', 11.4, -15.4, 2.8, 2.0, 1.25, 'hay'),

    box('hay-es-1', 27.2, 21.4, 3.2, 2.2, 1.45, 'hay'),
    box('hay-es-2', 27.2, 5.4, 2.8, 2.2, 1.35, 'hay'),
    box('hay-es-3', 27.4, -3.2, 2.6, 2.1, 1.4, 'hay'),
    box('hay-es-4', 27.0, -15.4, 3.4, 2.4, 1.6, 'hay'),
    box('hay-es-5', 27.2, -10.2, 2.6, 2.0, 1.35, 'hay'),

    // === WOODEN FARM CARTS, CRATES, BARRELS & GRAIN SACKS (MAIN BARN) ===
    box('cart-nave', 0, -4.5, 1.6, 2.7, 1.12, 'cart'),
    box('cart-er', 9.2, 20.8, 2.6, 1.5, 1.08, 'cart'),
    box('cart-wl', -9.2, 20.8, 2.6, 1.5, 1.08, 'cart'),

    box('crate-ws-1', -28.0, -7.8, 1.5, 1.5, 1.25, 'crate'),
    box('crate-ws-2', -27.2, 4.2, 1.5, 1.5, 1.25, 'crate'),
    box('crate-wi-1', -5.4, 21.6, 1.45, 1.45, 0.98, 'crate'),
    box('crate-wi-2', -12.6, 12.4, 1.5, 1.5, 1.2, 'crate'),
    box('crate-wi-3', -12.4, -9.2, 1.5, 1.5, 1.15, 'crate'),
    box('crate-ei-1', 5.4, 21.6, 1.5, 1.5, 1.25, 'crate'),
    box('crate-ei-2', 6.4, -15.5, 1.35, 1.35, 1.05, 'crate'),
    box('crate-ei-3', 13.0, -8.2, 1.55, 1.55, 1.25, 'crate'),
    box('crate-es-1', 27.6, 18.2, 1.6, 1.6, 1.1, 'crate'),
    box('crate-es-2', 22.0, 11.4, 1.5, 1.5, 1.2, 'crate'),

    box('barrel-ws-1', -28.4, 18.8, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-ws-2', -28.2, 14.6, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-ws-3', -26.0, -7.6, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-es-1', 28.0, 14.4, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-es-2', 28.6, 19.6, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-es-3', 21.6, -15.6, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-ei-1', 5.2, 13.4, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-ei-2', 5.4, -9.6, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-aisle-w', -4.2, -3.8, 0.95, 0.95, 1.0, 'barrel'),
    box('barrel-aisle-e', 4.2, 7.6, 0.95, 0.95, 1.0, 'barrel'),

    box('sack-wi-1', -12.2, -13.2, 1.1, 1.1, 0.85, 'sack'),
    box('sack-ei-1', 5.2, -13.6, 1.1, 1.1, 0.85, 'sack'),
    box('sack-ei-2', 5.4, 6.2, 1.1, 1.1, 0.85, 'sack'),
    box('sack-es-1', 27.8, 11.6, 1.1, 1.1, 0.85, 'sack'),

    // =========================================================================
    // EAST FEED MILL & BARREL ANNEX INTERIOR (x: 30..48, z: -28..+8)
    // Connected via South Archway (z=+1.0) and North Archway (z=-25.5)
    // =========================================================================
    // Mill stall rails framing central plank runner (x = 37.0..41.2)
    segmentZ('annex-rail-w-s', 35.6, 4.4, 7.82, 0.24, 1.3, 'fence'),
    segmentZ('annex-rail-w-m', 35.6, -11.8, -5.6, 0.24, 1.3, 'fence'),
    segmentZ('annex-rail-w-n', 35.6, -17.34, -15.2, 0.24, 1.3, 'fence'),

    segmentZ('annex-rail-e-s', 42.6, 3.6, 7.82, 0.24, 1.3, 'fence'),
    segmentZ('annex-rail-e-m', 42.6, -10.8, -3.2, 0.24, 1.3, 'fence'),
    segmentZ('annex-rail-e-n', 42.6, -17.34, -14.2, 0.24, 1.3, 'fence'),

    // North Malt Buffer partition at z = -17.5 with clean 3.8m doorway at x = 37.2..41.0
    segmentX('annex-div-nw', 30.65, 37.2, -17.5, 0.24, 1.3, 'fence'),
    segmentX('annex-div-ne', 41.0, 47.82, -17.5, 0.24, 1.3, 'fence'),

    // Annex timber roof posts along central mill runner
    box('post-annex-1', 35.6, 4.4, 0.36, 0.36, ANNEX_WALL_H, 'post', 'ground'),
    box('post-annex-2', 35.6, -5.5, 0.36, 0.36, ANNEX_WALL_H, 'post', 'ground'),
    box('post-annex-3', 42.6, 3.5, 0.36, 0.36, ANNEX_WALL_H, 'post', 'ground'),
    box('post-annex-4', 42.6, -17.5, 0.36, 0.36, ANNEX_WALL_H, 'post', 'ground'),

    // Annex feed mill props: mill wagon, troughs, hay stacks, barrel cellar, crates & grain sacks
    box('annex-cart', 39.1, -9.8, 1.65, 2.6, 1.12, 'cart'),
    box('annex-trough-w', 33.2, -9.5, 0.95, 3.8, 0.6, 'trough'),
    box('annex-trough-e', 45.2, -6.5, 0.95, 3.8, 0.6, 'trough'),

    box('annex-hay-se', 46.2, 5.8, 2.8, 2.3, 1.45, 'hay'),
    box('annex-hay-sw', 32.8, 6.2, 2.8, 2.2, 1.35, 'hay'),
    box('annex-hay-m', 46.0, -13.8, 2.8, 2.4, 1.5, 'hay'),
    box('annex-hay-n1', 39.2, -25.4, 3.4, 2.4, 1.7, 'hay'),
    box('annex-hay-n2', 45.2, -23.6, 2.8, 2.2, 1.65, 'hay'),
    box('annex-hay-nw', 35.2, -21.2, 2.8, 2.0, 1.5, 'hay'),

    box('annex-crate-se', 44.8, 2.0, 1.5, 1.5, 1.25, 'crate'),
    box('annex-crate-mw', 32.4, -14.8, 1.55, 1.55, 1.25, 'crate'),
    box('annex-crate-ne', 46.2, -19.8, 1.5, 1.5, 1.25, 'crate'),

    box('annex-barrel-1', 46.8, -1.2, 0.95, 0.95, 1.0, 'barrel'),
    box('annex-barrel-2', 45.4, -1.4, 0.95, 0.95, 1.0, 'barrel'),
    box('annex-barrel-3', 46.8, -2.6, 0.95, 0.95, 1.0, 'barrel'),
    box('annex-barrel-4', 32.0, -3.4, 0.95, 0.95, 1.0, 'barrel'),
    box('annex-barrel-5', 41.6, -26.9, 0.95, 0.95, 1.0, 'barrel'),

    box('annex-sack-1', 43.9, 6.4, 1.1, 1.1, 0.85, 'sack'),
    box('annex-sack-2', 37.1, 6.5, 1.1, 1.1, 0.85, 'sack'),
    box('annex-sack-3', 44.2, -10.4, 1.1, 1.1, 0.85, 'sack'),

    // =========================================================================
    // WEST HAY-PRESS & ROOT-CELLAR SHED WING (x: -46..-30, z: -26..+8)
    // Connected via South Archway (z=+1.0) and North Archway (z=-22.2)
    // =========================================================================
    segmentZ('west-rail-e-s', -34.6, 4.4, 7.82, 0.24, 1.3, 'fence'),
    segmentZ('west-rail-e-m', -34.6, -11.8, -5.6, 0.24, 1.3, 'fence'),
    segmentZ('west-rail-e-n', -34.6, -16.8, -14.8, 0.24, 1.3, 'fence'),

    segmentZ('west-rail-w-s', -41.4, 3.6, 7.82, 0.24, 1.3, 'fence'),
    segmentZ('west-rail-w-m', -41.4, -10.8, -3.2, 0.24, 1.3, 'fence'),
    segmentZ('west-rail-w-n', -41.4, -16.8, -13.8, 0.24, 1.3, 'fence'),

    // Root-Cellar partition at z = -17.0 with 3.8m doorway across plank runner (x = -39.9..-36.1)
    segmentX('west-div-w', -45.82, -39.9, -17.0, 0.24, 1.3, 'fence'),
    segmentX('west-div-e', -36.1, -30.65, -17.0, 0.24, 1.3, 'fence'),

    // West wing structural roof posts
    box('post-west-1', -34.6, 4.4, 0.36, 0.36, WEST_WING_WALL_H, 'post', 'ground'),
    box('post-west-2', -34.6, -5.5, 0.36, 0.36, WEST_WING_WALL_H, 'post', 'ground'),
    box('post-west-3', -41.4, 3.5, 0.36, 0.36, WEST_WING_WALL_H, 'post', 'ground'),
    box('post-west-4', -41.4, -17.0, 0.36, 0.36, WEST_WING_WALL_H, 'post', 'ground'),

    // West wing props: central hay-press wagon, troughs, stacked bales, root-cellar barrels & sacks
    box('west-cart', -38.0, -9.8, 1.65, 2.6, 1.12, 'cart'),
    box('west-trough-w', -43.6, -6.8, 0.95, 3.8, 0.6, 'trough'),
    box('west-trough-e', -32.4, -8.8, 0.95, 3.8, 0.6, 'trough'),

    box('west-hay-sw', -44.4, 5.8, 2.8, 2.3, 1.45, 'hay'),
    box('west-hay-se', -32.4, 6.2, 2.6, 2.2, 1.35, 'hay'),
    box('west-hay-mw', -44.2, -13.8, 2.8, 2.4, 1.5, 'hay'),
    box('west-hay-n1', -38.0, -24.2, 3.2, 2.2, 1.65, 'hay'),
    box('west-hay-n2', -43.6, -23.0, 2.8, 2.2, 1.65, 'hay'),
    box('west-hay-ne', -33.4, -19.2, 2.6, 1.9, 1.45, 'hay'),

    box('west-crate-sw', -43.2, 1.6, 1.5, 1.5, 1.25, 'crate'),
    box('west-crate-me', -32.2, -14.6, 1.5, 1.5, 1.25, 'crate'),
    box('west-crate-nw', -44.6, -18.8, 1.5, 1.5, 1.25, 'crate'),

    box('west-barrel-1', -45.0, -1.2, 0.95, 0.95, 1.0, 'barrel'),
    box('west-barrel-2', -43.6, -1.4, 0.95, 0.95, 1.0, 'barrel'),
    box('west-barrel-3', -45.0, -2.6, 0.95, 0.95, 1.0, 'barrel'),
    box('west-barrel-4', -31.8, -3.4, 0.95, 0.95, 1.0, 'barrel'),
    box('west-barrel-5', -40.8, -25.1, 0.95, 0.95, 1.0, 'barrel'),

    box('west-sack-1', -42.2, 6.4, 1.1, 1.1, 0.85, 'sack'),
    box('west-sack-2', -36.2, 6.5, 1.1, 1.1, 0.85, 'sack'),
    box('west-sack-3', -42.6, -10.4, 1.1, 1.1, 0.85, 'sack'),

    // === STRUCTURAL TIMBER POSTS & LOFT PILLARS (Main Barn) ===
    box('post-lw-1', -3.4, 9.5, 0.38, 0.38, BARN_WALL_H, 'post', 'both'),
    box('post-lw-2', -3.4, -5.5, 0.38, 0.38, BARN_WALL_H, 'post', 'both'),
    box('post-lw-3', -3.4, -12.0, 0.38, 0.38, BARN_WALL_H, 'post', 'both'),
    box('post-rw-1', 3.4, 9.5, 0.38, 0.38, BARN_WALL_H, 'post', 'both'),
    box('post-rw-2', 3.4, -5.5, 0.38, 0.38, BARN_WALL_H, 'post', 'both'),
    box('post-rw-3', 3.4, -12.0, 0.38, 0.38, BARN_WALL_H, 'post', 'both'),
    box('post-loft-w', -10.1, -12.0, 0.38, 0.38, LOFT_Y - 0.24, 'post', 'ground'),
    box('post-loft-e', 10.1, -12.0, 0.38, 0.38, LOFT_Y - 0.24, 'post', 'ground'),
    box('post-loft-nw', -14.7, -13.3, 0.36, 0.36, LOFT_Y - 0.24, 'post', 'ground'),
    box('post-maze-loft', 24.6, -55.0, 0.34, 0.34, MAZE_LOFT_Y - 0.24, 'post', 'ground'),

    // === 2ND-FLOOR MAIN HAYLOFT PROPS ===
    box('loft-hay-1', -12.6, -15.3, 2.1, 1.8, 1.35, 'hay', 'loft'),
    box('loft-hay-2', 0.2, -16.1, 3.0, 1.9, 1.28, 'hay', 'loft'),
    box('loft-hay-3', 7.2, -15.6, 2.8, 2.1, 1.38, 'hay', 'loft'),
    box('loft-crate-w', -10.6, -16.4, 1.35, 1.35, 1.15, 'crate', 'loft'),
    box('loft-crate-e', 5.0, -13.4, 1.3, 1.3, 1.05, 'crate', 'loft'),
    box('loft-sack-1', -2.0, -16.4, 1.05, 1.05, 0.82, 'sack', 'loft'),
    box('loft-barrel-1', 8.8, -13.2, 0.92, 0.92, 0.98, 'barrel', 'loft'),

    // === TINY MAZE CORNER 2ND-FLOOR HIDEOUT PROPS ===
    box('maze-loft-hay', 26.1, -58.3, 2.2, 1.8, 1.25, 'hay', 'maze_loft'),
    box('maze-loft-crate', 25.4, -55.7, 1.15, 1.15, 0.98, 'crate', 'maze_loft'),

    // =========================================================================
    // COMPLEX ASYMMETRIC NORTH HAY-BALE LABYRINTH (60m x 42m)
    // =========================================================================
    // Band 1 (z = -22.2)
    segmentX('maze-b1-wl', -25.5, -13.5, -22.2, 1.5, 2.4, 'hay'),
    segmentX('maze-b1-c', -10.0, 4.0, -22.2, 1.5, 2.55, 'hay'),
    segmentX('maze-b1-er', 7.5, 22.5, -22.2, 1.5, 2.45, 'hay'),
    segmentX('maze-b1-e2', 26.2, 29.82, -22.2, 1.5, 2.35, 'hay'),

    // Verticals & Hook Baffles 1
    segmentZ('maze-v1-w1', -25.5, -28.1, -22.96, 1.5, 2.35, 'hay'),
    segmentZ('maze-v1-w2', -13.5, -28.1, -22.96, 1.5, 2.4, 'hay'),
    segmentZ('maze-v1-c1', -4.2, -28.44, -22.96, 1.5, 2.55, 'hay'),
    segmentZ('maze-v1-e2', 7.5, -28.1, -22.96, 1.5, 2.4, 'hay'),
    segmentZ('maze-v1-e1', 22.5, -28.44, -22.96, 1.5, 2.4, 'hay'),
    box('maze-hook-1w', -18.5, -25.6, 4.2, 1.5, 2.25, 'hay'),
    box('maze-hook-1e', 14.8, -25.8, 4.6, 1.5, 2.25, 'hay'),

    // Band 2 (z = -29.2)
    segmentX('maze-b2-w', -29.82, -22.5, -29.2, 1.5, 2.4, 'hay'),
    segmentX('maze-b2-wl', -19.2, -9.0, -29.2, 1.5, 2.45, 'hay'),
    segmentX('maze-b2-c', -5.5, 5.5, -29.2, 1.5, 2.55, 'hay'),
    segmentX('maze-b2-er', 10.2, 20.8, -29.2, 1.5, 2.45, 'hay'),
    segmentX('maze-b2-e', 24.4, 29.82, -29.2, 1.5, 2.4, 'hay'),

    // Central Courtyard & Asymmetric Side Wing Chambers
    box('maze-v2-w1', -25.0, -34.8, 1.5, 6.4, 2.4, 'hay'),
    box('maze-v2-w2', -19.5, -36.2, 1.5, 6.4, 2.45, 'hay'),
    box('maze-v2-w3', -11.5, -34.2, 1.5, 5.8, 2.45, 'hay'),
    box('maze-v2-e3', 11.5, -35.8, 1.5, 5.8, 2.45, 'hay'),
    box('maze-v2-e2', 18.5, -33.8, 1.5, 5.8, 2.45, 'hay'),
    box('maze-v2-e1', 25.0, -35.6, 1.5, 6.4, 2.4, 'hay'),
    box('maze-hook-2w', -15.4, -36.6, 3.6, 1.5, 2.3, 'hay'),
    box('maze-hook-2e', 14.8, -33.4, 3.6, 1.5, 2.3, 'hay'),

    // 4 Corner Hay Pillars around Central Courtyard Cart
    box('maze-pillar-sw', -5.4, -33.4, 2.2, 1.5, 2.5, 'hay'),
    box('maze-pillar-se', 5.4, -34.0, 2.2, 1.5, 2.5, 'hay'),
    box('maze-pillar-nw', -5.4, -37.2, 2.2, 1.5, 2.5, 'hay'),
    box('maze-pillar-ne', 5.4, -36.8, 2.2, 1.5, 2.5, 'hay'),

    // Band 3 (z = -40.5)
    segmentX('maze-b3-w', -27.0, -16.5, -40.5, 1.5, 2.45, 'hay'),
    segmentX('maze-b3-wl', -13.2, -4.2, -40.5, 1.5, 2.45, 'hay'),
    segmentX('maze-b3-c', -0.8, 10.2, -40.5, 1.5, 2.6, 'hay'),
    segmentX('maze-b3-e', 13.8, 26.8, -40.5, 1.5, 2.45, 'hay'),

    // Deep North Serpentine Switchbacks & Spurs
    box('maze-v3-w1', -24.0, -45.6, 1.5, 6.0, 2.4, 'hay'),
    box('maze-v3-w2', -16.5, -44.8, 1.5, 5.4, 2.45, 'hay'),
    box('maze-v3-w3', -8.5, -46.0, 1.5, 6.0, 2.45, 'hay'),
    box('maze-v3-c', -0.8, -44.8, 1.5, 5.4, 2.55, 'hay'),
    box('maze-v3-e3', 7.2, -46.0, 1.5, 6.0, 2.45, 'hay'),
    box('maze-v3-e2', 14.8, -44.8, 1.5, 5.4, 2.45, 'hay'),
    box('maze-v3-e1', 23.2, -45.6, 1.5, 6.0, 2.4, 'hay'),
    segmentX('maze-spur-3w', -20.5, -17.26, -47.2, 1.5, 2.3, 'hay'),
    segmentX('maze-spur-3c', 1.2, 4.8, -44.2, 1.5, 2.35, 'hay'),
    segmentX('maze-spur-3e', 17.2, 20.8, -47.2, 1.5, 2.3, 'hay'),

    // Band 4 (z = -50.2), leaving clean stair entry east of x = 27.6
    segmentX('maze-b4-w', -29.82, -21.0, -50.2, 1.5, 2.45, 'hay'),
    segmentX('maze-b4-wl', -17.6, -7.8, -50.2, 1.5, 2.45, 'hay'),
    segmentX('maze-b4-c', -4.4, 6.2, -50.2, 1.5, 2.55, 'hay'),
    segmentX('maze-b4-er', 9.6, 20.4, -50.2, 1.5, 2.45, 'hay'),
    segmentX('maze-b4-e', 23.8, 27.6, -50.2, 1.5, 2.45, 'hay'),

    // Northernmost Pocket Chambers & Dead-End Alcoves
    box('maze-v4-w1', -22.8, -56.2, 1.5, 5.6, 2.45, 'hay'),
    box('maze-v4-w2', -14.2, -54.0, 1.5, 5.0, 2.45, 'hay'),
    box('maze-v4-c', -3.8, -56.4, 1.5, 5.4, 2.55, 'hay'),
    box('maze-v4-e2', 6.8, -54.0, 1.5, 5.0, 2.45, 'hay'),
    box('maze-v4-e1', 17.5, -56.2, 1.5, 5.6, 2.45, 'hay'),
    box('maze-v4-e0', 23.4, -54.2, 1.5, 4.8, 2.45, 'hay'),
    box('maze-spur-4w', -9.0, -55.2, 4.0, 1.5, 2.3, 'hay'),
    box('maze-spur-4e', 12.2, -55.4, 4.0, 1.5, 2.3, 'hay'),

    // Maze landmarks, crates, barrels & sacks
    box('maze-cart-center', 0.0, -35.2, 1.7, 2.5, 1.12, 'cart'),
    box('maze-crate-sw', -10.8, -25.8, 1.4, 1.4, 1.25, 'crate'),
    box('maze-crate-se', 10.6, -25.8, 1.4, 1.4, 1.25, 'crate'),
    box('maze-crate-nw', -28.2, -58.4, 1.5, 1.5, 1.2, 'crate'),
    box('maze-crate-midw', -28.0, -38.0, 1.45, 1.45, 1.15, 'crate'),
    box('maze-crate-mide', 28.0, -38.0, 1.45, 1.45, 1.15, 'crate'),
    box('maze-barrel-w', -28.4, -25.8, 0.95, 0.95, 1.0, 'barrel'),
    box('maze-barrel-e', 28.4, -26.0, 0.95, 0.95, 1.0, 'barrel'),
    box('maze-barrel-nw2', -16.8, -58.5, 0.95, 0.95, 1.0, 'barrel'),
    box('maze-barrel-ne2', 14.4, -58.5, 0.95, 0.95, 1.0, 'barrel'),
    box('maze-sack-nw', -6.8, -58.5, 1.1, 1.1, 0.85, 'sack'),
    box('maze-sack-ne', 3.4, -58.5, 1.1, 1.1, 0.85, 'sack'),
    box('maze-sack-sw', -12.6, -48.2, 1.1, 1.1, 0.85, 'sack'),
    box('maze-sack-se', 11.2, -48.2, 1.1, 1.1, 0.85, 'sack'),

    // =========================================================================
    // NORTH BOAR KING HALL INTERIOR ARENA (x: -14..+14, z: -84..-60)
    // =========================================================================
    // Four heavy tactical arena pillars (baiting the King into these stuns him!)
    box('boss-pillar-sw', -6.8, -68.5, 0.96, 0.96, BOSS_HALL_WALL_H, 'post'),
    box('boss-pillar-se', 6.8, -68.5, 0.96, 0.96, BOSS_HALL_WALL_H, 'post'),
    box('boss-pillar-nw', -6.8, -76.5, 0.96, 0.96, BOSS_HALL_WALL_H, 'post'),
    box('boss-pillar-ne', 6.8, -76.5, 0.96, 0.96, BOSS_HALL_WALL_H, 'post'),

    // Throne dais backdrop & arena cover props
    box('boss-throne-hay-c', 0.0, -82.4, 5.6, 1.8, 1.65, 'hay'),
    box('boss-throne-hay-w', -11.6, -82.0, 3.6, 2.0, 1.85, 'hay'),
    box('boss-throne-hay-e', 11.6, -82.0, 3.6, 2.0, 1.85, 'hay'),
    box('boss-trough-w', -12.6, -72.5, 0.95, 4.2, 0.6, 'trough'),
    box('boss-trough-e', 12.6, -72.5, 0.95, 4.2, 0.6, 'trough'),
    box('boss-crate-sw', -11.8, -62.4, 1.6, 1.6, 1.35, 'crate'),
    box('boss-crate-se', 11.8, -62.4, 1.6, 1.6, 1.35, 'crate'),
    box('boss-barrel-sw1', -9.8, -61.8, 0.95, 0.95, 1.0, 'barrel'),
    box('boss-barrel-se1', 9.8, -61.8, 0.95, 0.95, 1.0, 'barrel'),
    box('boss-barrel-nw', -12.4, -79.4, 0.95, 0.95, 1.0, 'barrel'),
    box('boss-barrel-ne', 12.4, -79.4, 0.95, 0.95, 1.0, 'barrel'),
    box('boss-sack-w', -4.4, -82.3, 1.1, 1.1, 0.85, 'sack'),
    box('boss-sack-e', 4.4, -82.3, 1.1, 1.1, 0.85, 'sack'),
  ];

  // 42 HARD, well-occluded cat hiding spots (Main Barn stalls, East Mill Annex, both lofts, deep maze)
  const catSpots: SpawnPoint[] = [
    // Main Barn Stall Nooks (12 spots)
    { id: 'cat-hard-sw-wall', x: -27.2, y: 0, z: 18.4, labelUk: 'За тюками у південно-західному загоні' },
    { id: 'cat-hide-sw-pocket', x: -25.0, y: 0, z: 22.0, labelUk: 'У дальньому куті південно-західного загону' },
    { id: 'cat-hard-wl-trough', x: -24.2, y: 0, z: 6.4, labelUk: 'За годівницею у середньому загоні' },
    { id: 'cat-hide-nw-crates', x: -28.2, y: 0, z: -9.6, labelUk: 'За ящиком у північно-західному загоні' },
    { id: 'cat-nw-hay', x: -23.6, y: 0, z: -15.8, labelUk: 'За сінником на північному заході' },
    { id: 'cat-hide-wi-tack', x: -10.35, y: 0, z: -16.7, labelUk: 'У закутку за сіном у сідельні' },
    { id: 'cat-hard-se-bale', x: 25.0, y: 0, z: 21.8, labelUk: 'За тюками у кутку майстерні' },
    { id: 'cat-hard-ei-stall', x: 13.6, y: 0, z: 14.4, labelUk: 'У вузькому закутку правої комори' },
    { id: 'cat-mr-nook', x: 24.4, y: 0, z: 6.4, labelUk: 'За годівницею у східному загоні' },
    { id: 'cat-hide-mr-corner', x: 24.9, y: 0, z: -4.4, labelUk: 'У тіні за сіном біля проходу' },
    { id: 'cat-hide-ne-tack', x: 13.2, y: 0, z: -9.9, labelUk: 'За високим ящиком у зерновій коморі' },
    { id: 'cat-ne-crates', x: 13.8, y: 0, z: -15.8, labelUk: 'Між ящиками і сіном у коморі' },

    // East Feed Mill & Barrel Annex Nooks (4 spots)
    { id: 'cat-annex-se-hay', x: 46.2, y: 0, z: 3.4, labelUk: 'За тюками у східній коморі млина' },
    { id: 'cat-annex-barrels', x: 46.8, y: 0, z: 0.4, labelUk: 'За бочками у млиновому крилі' },
    { id: 'cat-annex-nw-crate', x: 32.0, y: 0, z: -16.2, labelUk: 'За ящиком біля млинової стіни' },
    { id: 'cat-annex-ne-corner', x: 46.4, y: 0, z: -26.8, labelUk: 'За сіном у північно-східному млині' },

    // West Hay-Press & Root-Cellar Wing Nooks (3 spots)
    { id: 'cat-west-sw-hay', x: -44.6, y: 0, z: 3.4, labelUk: 'За тюками у західному сінному складі' },
    { id: 'cat-west-barrels', x: -45.2, y: 0, z: 0.4, labelUk: 'За бочками у західній коморі' },
    { id: 'cat-west-nw-corner', x: -45.0, y: 0, z: -24.8, labelUk: 'У глухому куті західного складу' },

    // Main Barn 2nd Floor Hayloft Hard Nooks (4 spots)
    { id: 'cat-loft-nw-alcove', x: -13.6, y: LOFT_Y, z: -13.9, labelUk: 'За тюком у західному кутку 2-го поверху' },
    { id: 'cat-loft-crate-slot', x: -10.6, y: LOFT_Y, z: -14.8, labelUk: 'За ящиком на 2-му поверсі' },
    { id: 'cat-loft-back-gap', x: 2.5, y: LOFT_Y, z: -16.8, labelUk: 'За верхнім сінником біля стіни' },
    { id: 'cat-loft-ne-corner', x: 9.6, y: LOFT_Y, z: -16.9, labelUk: 'У дальньому східному кутку 2-го поверху' },

    // Tiny Maze-Corner 2nd-Floor Hideout Nooks (2 spots)
    { id: 'cat-maze-loft-corner', x: 27.9, y: MAZE_LOFT_Y, z: -58.9, labelUk: 'На сінному горищі в кутку лабіринту' },
    { id: 'cat-maze-loft-crate', x: 25.1, y: MAZE_LOFT_Y, z: -56.9, labelUk: 'За ящиком на горищі лабіринту' },

    // Deep Concealed North Labyrinth Nooks (20 spots)
    { id: 'cat-maze-sw-pocket', x: -22.4, y: 0, z: -25.6, labelUk: 'У західній кишені за ширмою' },
    { id: 'cat-hide-maze-hook-w', x: -18.5, y: 0, z: -27.4, labelUk: 'За західним згином сінного щита' },
    { id: 'cat-hide-maze-hook-e', x: 14.8, y: 0, z: -27.6, labelUk: 'За східним згином сінного щита' },
    { id: 'cat-maze-se-pocket', x: 19.6, y: 0, z: -25.8, labelUk: 'У східній кишені лабіринту' },
    { id: 'cat-maze-w-chamber', x: -22.2, y: 0, z: -34.5, labelUk: 'У західній камері за сінними стінами' },
    { id: 'cat-maze-mw-chamber', x: -15.4, y: 0, z: -33.2, labelUk: 'У середній лівій камері лабіринту' },
    { id: 'cat-hide-maze-pillar-sw', x: -5.4, y: 0, z: -35.2, labelUk: 'Між західними сінними колонами' },
    { id: 'cat-maze-me-chamber', x: 14.8, y: 0, z: -36.5, labelUk: 'У середній правій камері лабіринту' },
    { id: 'cat-maze-e-chamber', x: 21.8, y: 0, z: -34.5, labelUk: 'У східній камері за сінними стінами' },
    { id: 'cat-maze-sw-deep', x: -27.4, y: 0, z: -46.8, labelUk: 'У західному тупику глибокого лабіринту' },
    { id: 'cat-maze-cw-deep', x: -12.5, y: 0, z: -45.2, labelUk: 'За мішками у лівому зигзазі' },
    { id: 'cat-maze-nc-e', x: 3.0, y: 0, z: -46.2, labelUk: 'За островом у центрі північного валу' },
    { id: 'cat-maze-ce-deep', x: 11.2, y: 0, z: -45.2, labelUk: 'За мішками у правому зигзазі' },
    { id: 'cat-maze-se-deep', x: 26.8, y: 0, z: -46.8, labelUk: 'У східному тупику глибокого лабіринту' },
    { id: 'cat-hide-maze-nw-wall', x: -28.2, y: 0, z: -55.4, labelUk: 'У глибині за північно-західним ящиком' },
    { id: 'cat-maze-nw-alcove', x: -25.4, y: 0, z: -56.4, labelUk: 'У найдальшому північно-західному закутку' },
    { id: 'cat-maze-nw-nook', x: -18.5, y: 0, z: -55.2, labelUk: 'У північно-західній кишені біля бочки' },
    { id: 'cat-maze-nc-left', x: -9.0, y: 0, z: -57.4, labelUk: 'У північному глухому куті зліва' },
    { id: 'cat-maze-nc-right', x: 11.8, y: 0, z: -57.4, labelUk: 'У північному глухому куті справа' },
    { id: 'cat-hide-maze-ne-wall', x: 25.4, y: 0, z: -58.2, labelUk: 'У тіні під сінним горищем лабіринту' },

    // North Boar King Hall Nooks (2 spots behind south wing crates)
    { id: 'cat-boss-hall-sw', x: -12.8, y: 0, z: -64.8, labelUk: 'За ящиками у північній залі' },
    { id: 'cat-boss-hall-se', x: 12.8, y: 0, z: -64.8, labelUk: 'За ящиками у північній залі' },
  ];

  // 36 candidate weapon spots across Main Barn, East Annex, West Wing, lofts, maze & Boss Hall
  const gunSpots: SpawnPoint[] = [
    { id: 'gun-nw-hay', x: -20.2, y: 0.18, z: -13.2, labelUk: 'У кутку біля годівниці' },
    { id: 'gun-nw-crate', x: -23.0, y: 0.18, z: -8.6, labelUk: 'У північно-західному загоні' },
    { id: 'gun-ml-trough', x: -21.2, y: 0.18, z: 5.4, labelUk: 'Біля годівниці' },
    { id: 'gun-fl-hay', x: -24.2, y: 0.18, z: 18.8, labelUk: 'Біля передніх тюків' },
    { id: 'gun-fl-aisle', x: -6.8, y: 0.18, z: 13.2, labelUk: 'У лівому загоні' },
    { id: 'gun-nave-cart', x: 1.7, y: 0.18, z: -4.5, labelUk: 'Біля центрального воза' },
    { id: 'gun-ne-barrel', x: 24.4, y: 0.18, z: -14.8, labelUk: 'У східному загоні під сінником' },
    { id: 'gun-ne-sacks', x: 7.2, y: 0.18, z: -13.6, labelUk: 'Біля мішків у коморі' },
    { id: 'gun-mr-maze-1', x: 12.2, y: 0.18, z: -0.5, labelUk: 'У поперечному проході комори' },
    { id: 'gun-mr-maze-2', x: 24.4, y: 0.18, z: 0.8, labelUk: 'У східному проході до млина' },
    { id: 'gun-fr-barrel', x: 24.5, y: 0.18, z: 13.2, labelUk: 'Біля бочок у майстерні' },
    { id: 'gun-fr-corner', x: 11.4, y: 0.18, z: 19.6, labelUk: 'Біля воза правої комори' },
    { id: 'gun-loft-alcove', x: -11.2, y: LOFT_Y + 0.18, z: -14.0, labelUk: 'На 2-му поверсі в західному закутку' },
    { id: 'gun-loft-east', x: 6.8, y: LOFT_Y + 0.18, z: -13.4, labelUk: 'На 2-му поверсі балкону' },
    { id: 'gun-maze-loft', x: 27.1, y: MAZE_LOFT_Y + 0.18, z: -55.7, labelUk: 'На маленькому горищі лабіринту' },

    // East Feed Mill Annex Pool (3 spots)
    { id: 'gun-annex-cart', x: 40.9, y: 0.18, z: -9.8, labelUk: 'Біля воза у млиновому крилі' },
    { id: 'gun-annex-se', x: 39.2, y: 0.18, z: 5.8, labelUk: 'У південному проході млина' },
    { id: 'gun-annex-ne', x: 43.8, y: 0.18, z: -21.2, labelUk: 'У північному закапелку млина' },

    // West Hay-Press & Root-Cellar Wing Pool (3 spots)
    { id: 'gun-west-cart', x: -39.9, y: 0.18, z: -9.8, labelUk: 'Біля воза у західному складі' },
    { id: 'gun-west-south', x: -38.0, y: 0.18, z: 5.8, labelUk: 'У південному проході західного складу' },
    { id: 'gun-west-north', x: -33.4, y: 0.18, z: -22.2, labelUk: 'У північному переході західного складу' },

    // Complex North Labyrinth Pool (13 spots)
    { id: 'gun-maze-w-entry', x: -27.5, y: 0.18, z: -24.5, labelUk: 'На вході до західного лабіринту' },
    { id: 'gun-maze-e-entry', x: 24.6, y: 0.18, z: -20.2, labelUk: 'На вході до східного лабіринту' },
    { id: 'gun-maze-sw-crate', x: -10.8, y: 0.18, z: -27.5, labelUk: 'Біля ящика у західному лабіринті' },
    { id: 'gun-maze-se-crate', x: 10.6, y: 0.18, z: -27.5, labelUk: 'Біля ящика у східному лабіринті' },
    { id: 'gun-maze-center', x: -2.4, y: 0.18, z: -35.2, labelUk: 'У серці сінного лабіринту' },
    { id: 'gun-maze-w-wing', x: -22.2, y: 0.18, z: -37.2, labelUk: 'У західному проході лабіринту' },
    { id: 'gun-maze-e-wing', x: 21.8, y: 0.18, z: -37.2, labelUk: 'У східному проході лабіринту' },
    { id: 'gun-maze-w-switch', x: -20.8, y: 0.18, z: -48.5, labelUk: 'У західному зигзазі лабіринту' },
    { id: 'gun-maze-e-switch', x: 19.0, y: 0.18, z: -48.5, labelUk: 'У східному зигзазі лабіринту' },
    { id: 'gun-maze-nw-deep', x: -25.6, y: 0.18, z: -53.2, labelUk: 'У глибині північно-західного лабіринту' },
    { id: 'gun-maze-ne-deep', x: 26.2, y: 0.18, z: -52.2, labelUk: 'У глибині північно-східного лабіринту' },
    { id: 'gun-maze-nc-deep', x: 1.5, y: 0.18, z: -53.2, labelUk: 'На дальньому північному перехресті' },
    { id: 'gun-maze-nw-corner', x: -16.8, y: 0.18, z: -56.4, labelUk: 'У північно-західній коморі лабіринту' },

    // North Boar King Hall Pool (2 spots)
    { id: 'gun-boss-west', x: -9.8, y: 0.18, z: -65.2, labelUk: 'У західному крилі зали Короля Свиней' },
    { id: 'gun-boss-east', x: 9.8, y: 0.18, z: -72.5, labelUk: 'Біля східної годівниці зали Короля Свиней' },
  ];

  // 27 pigs & boars (incl. 3 rare armored 'brute' boars) + 1 Boss (Король Свиней) in his dedicated North Hall
  const pigSpawns: PigSpawnSpec[] = [
    { id: 'pig-calm-1', archetype: 'calm', x: -23.0, z: 12.8 },
    { id: 'pig-calm-2', archetype: 'calm', x: 23.0, z: 19.6 },
    { id: 'pig-calm-3', archetype: 'calm', x: -23.0, z: 5.5 },
    { id: 'pig-calm-4', archetype: 'calm', x: 24.4, z: -9.0 },
    { id: 'pig-calm-5', archetype: 'calm', x: -24.0, z: -9.5 },
    { id: 'pig-charger-1', archetype: 'charger', x: 0.0, z: 3.6 },
    { id: 'pig-charger-2', archetype: 'charger', x: -17.0, z: -13.5 },
    { id: 'pig-charger-3', archetype: 'charger', x: 17.0, z: -12.6 },
    { id: 'pig-charger-4', archetype: 'charger', x: -9.2, z: 13.0 },
    { id: 'pig-flanker-1', archetype: 'flanker', x: 17.0, z: 0.8 },
    { id: 'pig-flanker-2', archetype: 'flanker', x: 0.0, z: -10.5 },
    { id: 'pig-flanker-3', archetype: 'flanker', x: -17.0, z: 1.0 },
    { id: 'pig-flanker-4', archetype: 'flanker', x: 9.2, z: -3.2 },
    // East Feed Mill Annex patrols (1 flanker + 1 rare brute guardian)
    { id: 'pig-annex-1', archetype: 'flanker', x: 39.1, z: -3.2 },
    { id: 'pig-annex-2', archetype: 'brute', x: 39.1, z: -14.8 },
    // West Hay-Press Wing patrols (calm + flanker + charger + 1 rare brute guardian)
    { id: 'pig-west-1', archetype: 'calm', x: -42.9, z: 3.55 },
    { id: 'pig-west-2', archetype: 'flanker', x: -38.0, z: -3.2 },
    { id: 'pig-west-3', archetype: 'charger', x: -38.0, z: -14.6 },
    { id: 'pig-west-4', archetype: 'brute', x: -38.0, z: -21.0 },
    // North maze patrols (7 boars + 1 rare brute guardian)
    { id: 'pig-maze-1', archetype: 'charger', x: -18.5, z: -23.8 },
    { id: 'pig-maze-2', archetype: 'flanker', x: 14.8, z: -23.8 },
    { id: 'pig-maze-3', archetype: 'charger', x: 2.8, z: -35.2 },
    { id: 'pig-maze-4', archetype: 'flanker', x: -15.4, z: -33.2 },
    { id: 'pig-maze-5', archetype: 'flanker', x: 14.8, z: -36.5 },
    { id: 'pig-maze-6', archetype: 'brute', x: -12.5, z: -45.2 },
    { id: 'pig-maze-7', archetype: 'charger', x: 11.2, z: -45.2 },
    { id: 'pig-maze-8', archetype: 'flanker', x: 1.5, z: -53.2 },
    // North Hall Boss
    { id: 'pig-king-boss', archetype: 'king', x: 0.0, z: -78.2 },
  ];

  // Every lantern hangs directly beneath an exact TRUSS_Z_LINES tie-beam
  const lanternPositions = [
    { x: 0, y: 5.2, z: 17.0 },
    { x: 0, y: 5.2, z: 2.0 },
    { x: 0, y: 5.2, z: -12.0 },
    { x: -16.8, y: 4.85, z: -5.5 },
    { x: 17.0, y: 4.85, z: -5.5 },
    { x: -16.8, y: 4.85, z: 9.5 },
    { x: 17.0, y: 4.85, z: 9.5 },
    { x: -18.0, y: 3.96, z: -25.5 },
    { x: 18.0, y: 3.96, z: -25.5 },
    { x: 0.0, y: 3.96, z: -34.5 },
    { x: -21.5, y: 3.96, z: -34.5 },
    { x: 21.5, y: 3.96, z: -34.5 },
    { x: -12.5, y: 3.96, z: -43.5 },
    { x: 12.5, y: 3.96, z: -43.5 },
    { x: 0.0, y: 3.96, z: -52.5 },
  ];

  // 9 very hard, deeply concealed blind-pocket locations for Тирчик (unlocked after all pigs & Boss are defeated)
  const tyrchykSpots: SpawnPoint[] = [
    {
      id: 'tyrchyk-maze-loft',
      x: 28.9,
      y: MAZE_LOFT_Y,
      z: -58.9,
      labelUk: 'У найдальшому куті горища лабіринту',
    },
    {
      id: 'tyrchyk-nw-deadend',
      x: -26.3,
      y: 0,
      z: -58.7,
      labelUk: 'У глухому північно-західному тупику за ящиком',
    },
    {
      id: 'tyrchyk-loft-alcove',
      x: -13.9,
      y: LOFT_Y,
      z: -17.05,
      labelUk: 'У глухому кутку за тюком на 2-му поверсі',
    },
    {
      id: 'tyrchyk-annex-ne',
      x: 46.9,
      y: 0,
      z: -26.8,
      labelUk: 'У тісному закутку за сіном у північному млині',
    },
    {
      id: 'tyrchyk-maze-nw-pocket',
      x: -11.4,
      y: 0,
      z: -58.8,
      labelUk: 'У сліпій північній кишені за високим валом сіна',
    },
    {
      id: 'tyrchyk-ws-blind-stall',
      x: -28.8,
      y: 0,
      z: -17.15,
      labelUk: 'У найтемнішому закутку за північно-західним сінником',
    },
    {
      id: 'tyrchyk-maze-hook-hide',
      x: -20.8,
      y: 0,
      z: -27.5,
      labelUk: 'За західним сінним щитом у тіні лабіринту',
    },
    {
      id: 'tyrchyk-west-nw-pocket',
      x: -45.2,
      y: 0,
      z: -25.15,
      labelUk: 'У сліпому північно-західному закутку сінного складу',
    },
    {
      id: 'tyrchyk-boss-throne-nw',
      x: -12.6,
      y: 0,
      z: -77.6,
      labelUk: 'У тіні за колоною у північній залі',
    },
  ];

  // Lanterns hanging cleanly under Annex, West Wing & Boss Hall rafters
  const annexLanternPositions = [
    { x: 39.1, y: 4.16, z: -1.5 },
    { x: 39.1, y: 4.16, z: -19.5 },
  ];
  const westLanternPositions = [
    { x: -38.0, y: 4.16, z: -1.5 },
    { x: -38.0, y: 4.16, z: -19.5 },
  ];
  const bossLanternPositions = [
    { x: 0.0, y: 5.05, z: -64.5 },
    { x: -6.8, y: 5.05, z: -72.5 },
    { x: 6.8, y: 5.05, z: -72.5 },
    { x: 0.0, y: 5.05, z: -80.5 },
  ];

  return {
    obstacles,
    catSpots,
    tyrchykSpots,
    gunSpots,
    pigSpawns,
    lanternPositions,
    annexLanternPositions,
    westLanternPositions,
    bossLanternPositions,
  };
}

/**
 * Resolve player movement across ground floor (Main Barn + Maze + East Annex + West Wing),
 * both staircases, and both 2nd-floor lofts.
 */
export function resolvePlayerMovement(
  prevX: number,
  prevZ: number,
  prevY: number,
  nextX: number,
  nextZ: number,
  radius: number,
  obstacles: readonly AABB[],
): { x: number; z: number; y: number; collided: boolean } {
  const activeObs = getObstaclesForElevation(obstacles, prevY, prevZ);
  const res = resolveCircleObstacles(nextX, nextZ, radius, activeObs);
  const clamped = clampToBarnFootprint(res.x, res.z, 0.5);
  let px = clamped.x;
  let pz = clamped.z;
  let collided = res.collided || clamped.x !== res.x || clamped.z !== res.z;

  const inMazeZone = prevZ < -30;

  if (!inMazeZone) {
    // Keep player safely inside main stair rails while ascending/descending
    const onSlope = prevY > 0.25 && prevY < LOFT_Y - 0.15;
    if (onSlope) {
      const clampedX = Math.max(STAIR_BOUNDS.minX + radius, Math.min(STAIR_BOUNDS.maxX - radius, px));
      if (clampedX !== px) {
        px = clampedX;
        collided = true;
      }
    }

    // Keep player safely behind main 2nd-floor balcony railings
    if (prevY >= LOFT_Y - 0.25) {
      const stairEntryGate =
        px >= STAIR_BOUNDS.minX - 0.05 &&
        px <= STAIR_BOUNDS.maxX + 0.05 &&
        pz >= LOFT_MAIN_BOUNDS.maxZ - 0.45 &&
        pz <= STAIR_BOUNDS.startZ;

      if (!stairEntryGate) {
        if (!isOnLoftDeck(px, pz)) {
          if (pz < LOFT_WEST_ALCOVE.maxZ && px < LOFT_MAIN_BOUNDS.minX) {
            px = Math.max(LOFT_WEST_ALCOVE.minX + radius, px);
            pz = Math.max(LOFT_WEST_ALCOVE.minZ + radius, Math.min(LOFT_WEST_ALCOVE.maxZ - radius, pz));
          } else {
            px = Math.max(LOFT_MAIN_BOUNDS.minX + radius, Math.min(LOFT_MAIN_BOUNDS.maxX - radius, px));
            pz = Math.max(LOFT_MAIN_BOUNDS.minZ + radius, Math.min(LOFT_MAIN_BOUNDS.maxZ - radius, pz));
          }
          collided = true;
        } else if (px >= LOFT_MAIN_BOUNDS.minX) {
          const maxZ =
            pz > LOFT_MAIN_BOUNDS.maxZ - radius &&
            px >= STAIR_BOUNDS.minX &&
            px <= STAIR_BOUNDS.maxX
              ? LOFT_MAIN_BOUNDS.maxZ + 0.4
              : LOFT_MAIN_BOUNDS.maxZ - radius;
          const minZ = LOFT_MAIN_BOUNDS.minZ + radius;
          const maxX = LOFT_MAIN_BOUNDS.maxX - radius;
          const cx = Math.min(maxX, px);
          const cz = Math.max(minZ, Math.min(maxZ, pz));
          if (cx !== px || cz !== pz) {
            px = cx;
            pz = cz;
            collided = true;
          }
        } else {
          const cx = Math.max(LOFT_WEST_ALCOVE.minX + radius, px);
          const cz = Math.max(
            LOFT_WEST_ALCOVE.minZ + radius,
            Math.min(LOFT_WEST_ALCOVE.maxZ - radius, pz),
          );
          if (cx !== px || cz !== pz) {
            px = cx;
            pz = cz;
            collided = true;
          }
        }
      }
    }

    // Prevent walking sideways through main stair railings from ground floor
    if (prevY <= 0.25 && pz < STAIR_BOUNDS.startZ - 0.3 && pz > STAIR_BOUNDS.topZ - 0.1) {
      if (prevX < STAIR_BOUNDS.minX && px > STAIR_BOUNDS.minX - radius && pz < STAIR_BOUNDS.startZ - 0.45) {
        px = STAIR_BOUNDS.minX - radius;
        collided = true;
      } else if (
        prevX > STAIR_BOUNDS.maxX &&
        px < STAIR_BOUNDS.maxX + radius &&
        pz < STAIR_BOUNDS.startZ - 0.45
      ) {
        px = STAIR_BOUNDS.maxX + radius;
        collided = true;
      }
    }
  } else {
    // Tiny maze-corner 2nd-floor hideout & stair guardrails
    const onMazeSlope = prevY > 0.25 && prevY < MAZE_LOFT_Y - 0.15;
    if (onMazeSlope) {
      const clampedX = Math.max(
        MAZE_STAIR_BOUNDS.minX + radius,
        Math.min(MAZE_STAIR_BOUNDS.maxX - radius, px),
      );
      if (clampedX !== px) {
        px = clampedX;
        collided = true;
      }
    }

    if (prevY >= MAZE_LOFT_Y - 0.25) {
      const mazeStairGate =
        px >= MAZE_STAIR_BOUNDS.minX - 0.05 &&
        px <= MAZE_STAIR_BOUNDS.maxX + 0.05 &&
        pz >= MAZE_LOFT_BOUNDS.maxZ - 0.45 &&
        pz <= MAZE_STAIR_BOUNDS.startZ;

      if (!mazeStairGate) {
        const allowMaxZ =
          pz > MAZE_LOFT_BOUNDS.maxZ - radius &&
          px >= MAZE_STAIR_BOUNDS.minX &&
          px <= MAZE_STAIR_BOUNDS.maxX
            ? MAZE_LOFT_BOUNDS.maxZ + 0.4
            : MAZE_LOFT_BOUNDS.maxZ - radius;
        const cx = Math.max(
          MAZE_LOFT_BOUNDS.minX + radius,
          Math.min(MAZE_LOFT_BOUNDS.maxX - radius, px),
        );
        const cz = Math.max(MAZE_LOFT_BOUNDS.minZ + radius, Math.min(allowMaxZ, pz));
        if (cx !== px || cz !== pz) {
          px = cx;
          pz = cz;
          collided = true;
        }
      }
    }

    if (
      prevY <= 0.25 &&
      pz < MAZE_STAIR_BOUNDS.startZ - 0.3 &&
      pz > MAZE_STAIR_BOUNDS.topZ - 0.1 &&
      prevX < MAZE_STAIR_BOUNDS.minX &&
      px > MAZE_STAIR_BOUNDS.minX - radius &&
      pz < MAZE_STAIR_BOUNDS.startZ - 0.45
    ) {
      px = MAZE_STAIR_BOUNDS.minX - radius;
      collided = true;
    }
  }

  const py = getSurfaceElevationY(px, pz, prevY);
  return { x: px, z: pz, y: py, collided };
}

interface ObstacleSpatialGrid {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  cellSize: number;
  cols: number;
  rows: number;
  cells: Int32Array[];
  stamps: Uint32Array;
  stamp: number;
}

const spatialGridCache = new WeakMap<readonly AABB[], ObstacleSpatialGrid>();

function getSpatialGrid(obstacles: readonly AABB[]): ObstacleSpatialGrid {
  const existing = spatialGridCache.get(obstacles);
  if (existing) return existing;

  const cellSize = 8;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < obstacles.length; i++) {
    const b = obstacles[i];
    if (b.minX < minX) minX = b.minX;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  minX -= 1;
  minZ -= 1;
  maxX += 1;
  maxZ += 1;

  const cols = Math.max(1, Math.ceil((maxX - minX) / cellSize));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / cellSize));
  const buckets: number[][] = Array.from({ length: cols * rows }, () => []);

  for (let i = 0; i < obstacles.length; i++) {
    const b = obstacles[i];
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor((b.minX - minX) / cellSize)));
    const c1 = Math.max(0, Math.min(cols - 1, Math.floor((b.maxX - minX) / cellSize)));
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor((b.minZ - minZ) / cellSize)));
    const r1 = Math.max(0, Math.min(rows - 1, Math.floor((b.maxZ - minZ) / cellSize)));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        buckets[r * cols + c].push(i);
      }
    }
  }

  const grid: ObstacleSpatialGrid = {
    minX,
    minZ,
    maxX: minX + cols * cellSize,
    maxZ: minZ + rows * cellSize,
    cellSize,
    cols,
    rows,
    cells: buckets.map((arr) => Int32Array.from(arr)),
    stamps: new Uint32Array(obstacles.length),
    stamp: 0,
  };
  spatialGridCache.set(obstacles, grid);
  return grid;
}

function nextGridStamp(grid: ObstacleSpatialGrid): number {
  grid.stamp = (grid.stamp + 1) >>> 0;
  if (grid.stamp === 0) {
    grid.stamps.fill(0);
    grid.stamp = 1;
  }
  return grid.stamp;
}

/**
 * Push a circle (player or pig) smoothly out of overlapping AABB obstacles.
 */
export function resolveCircleObstacles(
  x: number,
  z: number,
  radius: number,
  obstacles: readonly AABB[],
): { x: number; z: number; collided: boolean } {
  let px = x;
  let pz = z;
  let collided = false;
  const rSq = radius * radius;

  const resolveSingle = (b: AABB) => {
    const closestX = Math.max(b.minX, Math.min(px, b.maxX));
    const closestZ = Math.max(b.minZ, Math.min(pz, b.maxZ));
    const dx = px - closestX;
    const dz = pz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < rSq) {
      collided = true;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        px += (dx / dist) * overlap;
        pz += (dz / dist) * overlap;
      } else {
        const leftPen = px - b.minX;
        const rightPen = b.maxX - px;
        const topPen = pz - b.minZ;
        const botPen = b.maxZ - pz;
        const minPen = Math.min(leftPen, rightPen, topPen, botPen);
        if (minPen === leftPen) px = b.minX - radius;
        else if (minPen === rightPen) px = b.maxX + radius;
        else if (minPen === topPen) pz = b.minZ - radius;
        else pz = b.maxZ + radius;
      }
    }
  };

  if (obstacles.length <= 16) {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < obstacles.length; i++) {
        resolveSingle(obstacles[i]);
      }
    }
    return { x: px, z: pz, collided };
  }

  const grid = getSpatialGrid(obstacles);
  for (let pass = 0; pass < 2; pass++) {
    const c0 = Math.max(0, Math.min(grid.cols - 1, Math.floor((px - radius - grid.minX) / grid.cellSize)));
    const c1 = Math.max(0, Math.min(grid.cols - 1, Math.floor((px + radius - grid.minX) / grid.cellSize)));
    const r0 = Math.max(0, Math.min(grid.rows - 1, Math.floor((pz - radius - grid.minZ) / grid.cellSize)));
    const r1 = Math.max(0, Math.min(grid.rows - 1, Math.floor((pz + radius - grid.minZ) / grid.cellSize)));
    const stamp = nextGridStamp(grid);

    for (let r = r0; r <= r1; r++) {
      const rowOff = r * grid.cols;
      for (let c = c0; c <= c1; c++) {
        const cell = grid.cells[rowOff + c];
        for (let k = 0; k < cell.length; k++) {
          const idx = cell[k];
          if (grid.stamps[idx] === stamp) continue;
          grid.stamps[idx] = stamp;
          resolveSingle(obstacles[idx]);
        }
      }
    }
  }

  return { x: px, z: pz, collided };
}

function testRayAABB(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  closest: number,
  b: AABB,
): number | null {
  let tmin = 0;
  let tmax = closest;

  if (Math.abs(dx) < 1e-8) {
    if (ox < b.minX || ox > b.maxX) return null;
  } else {
    const invD = 1 / dx;
    let t1 = (b.minX - ox) * invD;
    let t2 = (b.maxX - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < b.minZ || oz > b.maxZ) return null;
  } else {
    const invD = 1 / dz;
    let t1 = (b.minZ - oz) * invD;
    let t2 = (b.maxZ - oz) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin < closest ? tmin : null;
}

/**
 * 2D XZ slab-method raycast against obstacle AABBs (accelerated via 8m DDA spatial grid).
 */
export function raycastObstaclesXZ(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number,
  obstacles: readonly AABB[],
  minBlockHeight = 0.7,
): number {
  let closest = maxDist;
  if (obstacles.length <= 16) {
    for (let i = 0; i < obstacles.length; i++) {
      const b = obstacles[i];
      if (b.height < minBlockHeight) continue;
      const t = testRayAABB(ox, oz, dx, dz, closest, b);
      if (t !== null) closest = t;
    }
    return closest;
  }

  const grid = getSpatialGrid(obstacles);
  // Clip ray start/end to grid bounds so DDA starts cleanly inside [0..cols-1, 0..rows-1]
  let tEnter = 0;
  let tExit = maxDist;
  if (Math.abs(dx) < 1e-8) {
    if (ox < grid.minX || ox > grid.maxX) return maxDist;
  } else {
    const invD = 1 / dx;
    let t1 = (grid.minX - ox) * invD;
    let t2 = (grid.maxX - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tEnter = Math.max(tEnter, t1);
    tExit = Math.min(tExit, t2);
    if (tEnter > tExit) return maxDist;
  }
  if (Math.abs(dz) < 1e-8) {
    if (oz < grid.minZ || oz > grid.maxZ) return maxDist;
  } else {
    const invD = 1 / dz;
    let t1 = (grid.minZ - oz) * invD;
    let t2 = (grid.maxZ - oz) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tEnter = Math.max(tEnter, t1);
    tExit = Math.min(tExit, t2);
    if (tEnter > tExit) return maxDist;
  }

  const startX = ox + dx * tEnter;
  const startZ = oz + dz * tEnter;
  let col = Math.max(0, Math.min(grid.cols - 1, Math.floor((startX - grid.minX) / grid.cellSize)));
  let row = Math.max(0, Math.min(grid.rows - 1, Math.floor((startZ - grid.minZ) / grid.cellSize)));

  const stepC = dx > 1e-8 ? 1 : dx < -1e-8 ? -1 : 0;
  const stepR = dz > 1e-8 ? 1 : dz < -1e-8 ? -1 : 0;
  const tDeltaX = stepC !== 0 ? Math.abs(grid.cellSize / dx) : Infinity;
  const tDeltaZ = stepR !== 0 ? Math.abs(grid.cellSize / dz) : Infinity;

  let tMaxX =
    stepC > 0
      ? tEnter + (grid.minX + (col + 1) * grid.cellSize - startX) / dx
      : stepC < 0
        ? tEnter + (grid.minX + col * grid.cellSize - startX) / dx
        : Infinity;
  let tMaxZ =
    stepR > 0
      ? tEnter + (grid.minZ + (row + 1) * grid.cellSize - startZ) / dz
      : stepR < 0
        ? tEnter + (grid.minZ + row * grid.cellSize - startZ) / dz
        : Infinity;

  const stamp = nextGridStamp(grid);
  let curT = tEnter;
  const maxSteps = grid.cols + grid.rows + 4;

  for (let s = 0; s < maxSteps; s++) {
    if (curT > closest || curT > tExit) break;
    const cell = grid.cells[row * grid.cols + col];
    for (let k = 0; k < cell.length; k++) {
      const idx = cell[k];
      if (grid.stamps[idx] === stamp) continue;
      grid.stamps[idx] = stamp;
      const b = obstacles[idx];
      if (b.height < minBlockHeight) continue;
      const t = testRayAABB(ox, oz, dx, dz, closest, b);
      if (t !== null) closest = t;
    }

    if (tMaxX < tMaxZ) {
      curT = tMaxX;
      tMaxX += tDeltaX;
      col += stepC;
      if (col < 0 || col >= grid.cols) break;
    } else {
      curT = tMaxZ;
      tMaxZ += tDeltaZ;
      row += stepR;
      if (row < 0 || row >= grid.rows) break;
    }
  }

  return closest;
}

/**
 * Ray-circle intersection distance in XZ plane for shooting pigs.
 */
export function raycastCircleXZ(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  cx: number,
  cz: number,
  radius: number,
  maxDist: number,
): number | null {
  const fx = ox - cx;
  const fz = oz - cz;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) / 2;
  const t2 = (-b + sqrtDisc) / 2;
  if (t1 >= 0 && t1 <= maxDist) return t1;
  if (t1 < 0 && t2 >= 0 && fx * dx + fz * dz <= 0) return Math.min(0.05, maxDist);
  return null;
}
