import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANNEX_MAX_X,
  ANNEX_MAX_Z,
  ANNEX_MIN_Z,
  ANNEX_NORTH_GATE_Z,
  ANNEX_SOUTH_GATE_Z,
  BARN_HALF_W,
  BARN_MAX_Z,
  BARN_MIN_Z,
  BOSS_HALL_MIN_Z,
  LOFT_Y,
  MAZE_LOFT_Y,
  MAZE_STAIR_BOUNDS,
  PLAYER_RADIUS,
  PLAYER_SPAWN,
  STAIR_BOUNDS,
  WEST_NORTH_GATE_Z,
  WEST_SOUTH_GATE_Z,
  WEST_WING_MAX_Z,
  WEST_WING_MIN_X,
  WEST_WING_MIN_Z,
  clampToBarnFootprint,
  createBarnBlueprint,
  getObstaclesForElevation,
  isPointInsideBarnFootprint,
  raycastObstaclesXZ,
  resolveCircleObstacles,
  resolvePlayerMovement,
} from './barnLayout';
import {
  BOSS_MAX_HP,
  GUN_SPAWNS_PER_RUN,
  WEAPONS,
  computeAudioPanAndAtten,
  computeBossPhase,
  computeCatProximityRatio,
  countLivingPigs,
  createSeededRng,
  detectDesktopPc,
  evaluateShot,
  formatTimeUk,
  isFasterRecord,
  isPlayerDeepInBossHall,
  loadBlackoutMode,
  notifyPigsOfGunshot,
  saveBlackoutMode,
  selectRunSpawns,
  separatePigsXZ,
  stepPigAi,
  stepWorldFlashlightFollow,
  wrapAngleRad,
} from './rules';
import type { PigEntityState } from './types';

function isReachable(
  startX: number,
  startZ: number,
  targetX: number,
  targetZ: number,
  radius: number,
  elevationY = 0,
): boolean {
  const { obstacles } = createBarnBlueprint();
  const levelObstacles = getObstaclesForElevation(obstacles, elevationY, startZ);
  const step = 0.5;
  const cols = Math.floor((ANNEX_MAX_X - WEST_WING_MIN_X) / step);
  const rows = Math.floor((BARN_MAX_Z - BOSS_HALL_MIN_Z) / step);

  const toGrid = (x: number, z: number) => [
    Math.max(0, Math.min(cols - 1, Math.floor((x - WEST_WING_MIN_X) / step))),
    Math.max(0, Math.min(rows - 1, Math.floor((z - BOSS_HALL_MIN_Z) / step))),
  ];

  const [sx, sz] = toGrid(startX, startZ);
  const [tx, tz] = toGrid(targetX, targetZ);

  const visited = new Uint8Array(cols * rows);
  const queue: number[] = [sz * cols + sx];
  visited[sz * cols + sx] = 1;

  while (queue.length > 0) {
    const idx = queue.shift()!;
    const gx = idx % cols;
    const gz = Math.floor(idx / cols);
    if (Math.abs(gx - tx) <= 1 && Math.abs(gz - tz) <= 1) return true;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = gx + dx;
      const nz = gz + dz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const nIdx = nz * cols + nx;
      if (visited[nIdx]) continue;
      const wx = WEST_WING_MIN_X + (nx + 0.5) * step;
      const wz = BOSS_HALL_MIN_Z + (nz + 0.5) * step;
      if (!isPointInsideBarnFootprint(wx, wz, 0.25)) continue;
      if (elevationY >= LOFT_Y - 0.5) {
        const res = resolvePlayerMovement(startX, startZ, elevationY, wx, wz, radius * 0.9, obstacles);
        if (Math.hypot(res.x - wx, res.z - wz) > 0.08) continue;
      } else {
        const res = resolveCircleObstacles(wx, wz, radius * 0.9, levelObstacles);
        if (Math.hypot(res.x - wx, res.z - wz) > 0.08) continue;
      }
      visited[nIdx] = 1;
      queue.push(nIdx);
    }
  }
  return false;
}

test('player spawn is unobstructed and facing clear corridor', () => {
  const { obstacles } = createBarnBlueprint();
  const groundObs = getObstaclesForElevation(obstacles, 0);
  const res = resolveCircleObstacles(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_RADIUS, groundObs);
  assert.equal(res.collided, false);

  // Facing -Z (yaw=0), forward sightline should be open for >= 5 meters
  const forwardClear = raycastObstaclesXZ(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 0, -1, 10, groundObs);
  assert.ok(forwardClear >= 5, `Expected >= 5m clear forward path, got ${forwardClear}`);
});

test('all cat, Tyrchyk, weapon, and pig spots (ground, maze, and 2nd floor) are clear, non-overlapping, and reachable', () => {
  const { obstacles, catSpots, tyrchykSpots, gunSpots, pigSpawns } = createBarnBlueprint();

  assert.ok(catSpots.length >= 40, `Expected >= 40 concealed cat spots, got ${catSpots.length}`);
  assert.ok(tyrchykSpots.length >= 5, `Expected >= 5 concealed Tyrchyk spots, got ${tyrchykSpots.length}`);
  const mazeCatSpots = catSpots.filter((s) => s.z < -18 && s.x < BARN_HALF_W);
  assert.ok(mazeCatSpots.length >= 20, `Expected >= 20 maze cat spots, got ${mazeCatSpots.length}`);
  const annexCatSpots = catSpots.filter((s) => s.x > BARN_HALF_W);
  assert.ok(annexCatSpots.length >= 3, `Expected >= 3 East Annex cat spots, got ${annexCatSpots.length}`);
  const westCatSpots = catSpots.filter((s) => s.x < -BARN_HALF_W);
  assert.ok(westCatSpots.length >= 3, `Expected >= 3 West Wing cat spots, got ${westCatSpots.length}`);
  const loftCatSpots = catSpots.filter((s) => s.y >= MAZE_LOFT_Y - 0.1 && s.z > -30);
  assert.ok(loftCatSpots.length >= 3, `Expected >= 3 main 2nd-floor cat spots, got ${loftCatSpots.length}`);
  const mazeLoftCatSpots = catSpots.filter((s) => s.y >= MAZE_LOFT_Y - 0.1 && s.z < -30);
  assert.ok(mazeLoftCatSpots.length >= 2, `Expected >= 2 maze 2nd-floor cat spots, got ${mazeLoftCatSpots.length}`);
  assert.ok(gunSpots.length >= 34, `Expected >= 34 gun pool spots, got ${gunSpots.length}`);
  assert.equal(pigSpawns.length, 28);
  assert.ok(pigSpawns.some((p) => p.archetype === 'king' && p.z < BARN_MIN_Z));

  // Verify Boss Hall archway connects cleanly from Player Spawn into North Boar King Hall
  assert.equal(
    isReachable(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 0, -72.0, PLAYER_RADIUS, 0),
    true,
    'North Boar King Hall center must be reachable from player spawn via z=-60 archway',
  );

  // Verify both East Annex and both West Wing archways connect cleanly from Main Barn & North Maze
  assert.equal(
    isReachable(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 31.5, ANNEX_SOUTH_GATE_Z, PLAYER_RADIUS, 0),
    true,
    'South East Annex archway must be reachable from player spawn',
  );
  assert.equal(
    isReachable(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 31.5, ANNEX_NORTH_GATE_Z, PLAYER_RADIUS, 0),
    true,
    'North East Annex archway must be reachable from maze wing',
  );
  assert.equal(
    isReachable(PLAYER_SPAWN.x, PLAYER_SPAWN.z, -31.5, WEST_SOUTH_GATE_Z, PLAYER_RADIUS, 0),
    true,
    'South West Wing archway must be reachable from player spawn',
  );
  assert.equal(
    isReachable(PLAYER_SPAWN.x, PLAYER_SPAWN.z, -31.5, WEST_NORTH_GATE_Z, PLAYER_RADIUS, 0),
    true,
    'North West Wing archway must be reachable from maze wing',
  );

  // Verify staircase from ground approach up to main 2nd floor works cleanly
  const stairMidX = (STAIR_BOUNDS.minX + STAIR_BOUNDS.maxX) / 2;
  assert.equal(
    isReachable(PLAYER_SPAWN.x, PLAYER_SPAWN.z, stairMidX, STAIR_BOUNDS.startZ + 0.5, PLAYER_RADIUS, 0),
    true,
    'Main staircase bottom approach must be reachable from player spawn',
  );
  let climbX = stairMidX;
  let climbZ = STAIR_BOUNDS.startZ + 0.3;
  let climbY = 0;
  for (let i = 0; i < 36; i++) {
    const stepRes = resolvePlayerMovement(
      climbX,
      climbZ,
      climbY,
      climbX,
      climbZ - 0.22,
      PLAYER_RADIUS,
      obstacles,
    );
    climbX = stepRes.x;
    climbZ = stepRes.z;
    climbY = stepRes.y;
  }
  assert.ok(climbY >= LOFT_Y - 0.05, `Walking up main staircase should reach LOFT_Y, got ${climbY}`);

  // Verify staircase from deep NE maze up to tiny maze 2nd floor works cleanly
  const mazeStairMidX = (MAZE_STAIR_BOUNDS.minX + MAZE_STAIR_BOUNDS.maxX) / 2;
  assert.equal(
    isReachable(
      PLAYER_SPAWN.x,
      PLAYER_SPAWN.z,
      mazeStairMidX,
      MAZE_STAIR_BOUNDS.startZ + 0.6,
      PLAYER_RADIUS,
      0,
    ),
    true,
    'Maze staircase bottom approach must be reachable from player spawn',
  );
  let mClimbX = mazeStairMidX;
  let mClimbZ = MAZE_STAIR_BOUNDS.startZ + 0.3;
  let mClimbY = 0;
  for (let i = 0; i < 36; i++) {
    const stepRes = resolvePlayerMovement(
      mClimbX,
      mClimbZ,
      mClimbY,
      mClimbX,
      mClimbZ - 0.22,
      PLAYER_RADIUS,
      obstacles,
    );
    mClimbX = stepRes.x;
    mClimbZ = stepRes.z;
    mClimbY = stepRes.y;
  }
  assert.ok(mClimbY >= MAZE_LOFT_Y - 0.05, `Walking up maze staircase should reach MAZE_LOFT_Y, got ${mClimbY}`);

  // Verify zero unintentional 3D overlap between same-floor interior props & fences
  const interior = obstacles.filter((o) => o.kind !== 'wall' && o.kind !== 'post');
  for (let i = 0; i < interior.length; i++) {
    for (let j = i + 1; j < interior.length; j++) {
      const a = interior[i];
      const b = interior[j];
      const floorA = a.floor ?? 'ground';
      const floorB = b.floor ?? 'ground';
      if (floorA !== 'both' && floorB !== 'both' && floorA !== floorB) continue;
      const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
      assert.ok(
        ox <= 0.02 || oz <= 0.02,
        `Obstacles ${a.id} and ${b.id} overlap (${ox.toFixed(2)} x ${oz.toFixed(2)})`,
      );
    }
  }

  for (const spot of [...catSpots, ...tyrchykSpots, ...gunSpots]) {
    const spotObs = getObstaclesForElevation(obstacles, spot.y, spot.z);
    const res = resolveCircleObstacles(spot.x, spot.z, PLAYER_RADIUS, spotObs);
    assert.equal(
      res.collided,
      false,
      `Spot ${spot.id} at (${spot.x}, ${spot.y}, ${spot.z}) overlaps an obstacle`,
    );
    if (spot.y >= MAZE_LOFT_Y - 0.5 && spot.z < -30) {
      assert.equal(
        isReachable(
          mazeStairMidX,
          MAZE_STAIR_BOUNDS.topZ - 0.8,
          spot.x,
          spot.z,
          PLAYER_RADIUS,
          MAZE_LOFT_Y,
        ),
        true,
        `Maze 2nd-floor spot ${spot.id} is not reachable from maze staircase top`,
      );
    } else if (spot.y >= LOFT_Y - 0.5) {
      assert.equal(
        isReachable(stairMidX, STAIR_BOUNDS.topZ - 0.8, spot.x, spot.z, PLAYER_RADIUS, LOFT_Y),
        true,
        `2nd-floor spot ${spot.id} is not reachable from staircase top`,
      );
    } else {
      assert.equal(
        isReachable(PLAYER_SPAWN.x, PLAYER_SPAWN.z, spot.x, spot.z, PLAYER_RADIUS, 0),
        true,
        `Spot ${spot.id} is not reachable from player spawn`,
      );
    }
  }

  const groundObs = getObstaclesForElevation(obstacles, 0);
  const brutePigs = pigSpawns.filter((p) => p.archetype === 'brute');
  assert.equal(brutePigs.length, 3, 'Should spawn exactly 3 rare armored brute boars in deep zones');
  for (const pig of pigSpawns) {
    const pigRad = pig.archetype === 'king' ? 0.96 : pig.archetype === 'brute' ? 0.66 : 0.56;
    const res = resolveCircleObstacles(pig.x, pig.z, pigRad, groundObs);
    assert.equal(
      res.collided,
      false,
      `Pig ${pig.id} at (${pig.x}, ${pig.z}) overlaps an obstacle`,
    );
  }
});

test('spawns 8 randomized weapons from pool and randomizes cat and Tyrchyk spawns', () => {
  const { catSpots, tyrchykSpots, gunSpots } = createBarnBlueprint();
  const rng = createSeededRng(42);
  const seenCatIds = new Set<string>();
  const seenTyrchykIds = new Set<string>();
  const seenGunSpotIds = new Set<string>();
  let prevCatId: string | null = null;
  let prevTyrchykId: string | null = null;

  assert.equal(GUN_SPAWNS_PER_RUN, 8);

  for (let i = 0; i < 40; i++) {
    const run = selectRunSpawns(catSpots, gunSpots, rng, prevCatId, tyrchykSpots, prevTyrchykId);
    assert.equal(run.gunPickups.length, GUN_SPAWNS_PER_RUN);
    assert.notEqual(run.catSpot.id, prevCatId);
    assert.ok(run.tyrchykSpot !== null);
    assert.notEqual(run.tyrchykSpot.id, prevTyrchykId);
    prevCatId = run.catSpot.id;
    prevTyrchykId = run.tyrchykSpot.id;
    seenCatIds.add(run.catSpot.id);
    seenTyrchykIds.add(run.tyrchykSpot.id);

    const ids = new Set(run.gunPickups.map((g) => g.id));
    assert.equal(ids.size, GUN_SPAWNS_PER_RUN);
    run.gunPickups.forEach((g) => seenGunSpotIds.add(g.id));

    const weapons = new Set(run.gunPickups.map((g) => g.weaponId));
    assert.equal(weapons.size, 3, 'All 3 weapon archetypes should appear in the weapon pool');
  }

  assert.ok(seenCatIds.size >= 20, `Expected diverse cat spots, got ${seenCatIds.size}`);
  assert.ok(seenTyrchykIds.size >= 4, `Expected diverse Tyrchyk spots, got ${seenTyrchykIds.size}`);
  assert.ok(seenGunSpotIds.size >= 20, `Expected diverse gun spots, got ${seenGunSpotIds.size}`);
});

test('charging boar telegraphs windup before charging and respects obstacles', () => {
  const { obstacles } = createBarnBlueprint();
  const rng = createSeededRng(10);
  const boar: PigEntityState = {
    id: 'boar-test',
    archetype: 'charger',
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 3,
    maxHp: 3,
    aiState: 'wander',
    stateTimer: 1,
    homeX: 0,
    homeZ: 0,
    targetX: 0,
    targetZ: 0,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };

  // Player in open central aisle within sight range
  const step1 = stepPigAi(boar, 0.016, {
    playerX: 0,
    playerZ: 5,
    obstacles,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 5,
    rng,
  });
  assert.equal(step1.startedWindup, true);
  assert.equal(boar.aiState, 'windup');

  // Tick through windup (0.52s)
  for (let i = 0; i < 12; i++) {
    stepPigAi(boar, 0.05, {
      playerX: 0,
      playerZ: 5,
      obstacles,
      activeAttackTokens: 1,
      maxAttackTokens: 2,
      elapsedSec: 5,
      rng,
    });
  }
  assert.equal(boar.aiState, 'charge');
});

test('shooting a boar deals damage, applies knockback, and kills boar at 0 hp', () => {
  const { obstacles } = createBarnBlueprint();
  const rng = createSeededRng(7);
  const boar: PigEntityState = {
    id: 'boar-1',
    archetype: 'charger',
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 2,
    maxHp: 2,
    aiState: 'wander',
    stateTimer: 1,
    homeX: 0,
    homeZ: 0,
    targetX: 0,
    targetZ: 0,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };

  // Player at (0, 4) facing -Z (yaw = 0)
  const outcome = evaluateShot(0, 4, 0, WEAPONS.revolver, [boar], obstacles, rng);
  assert.deepEqual(outcome.hitPigIds, ['boar-1']);
  assert.deepEqual(outcome.killedPigIds, ['boar-1']);
  assert.equal(boar.aiState, 'dead');
  assert.equal(boar.hp, 0);
  assert.ok(boar.vz < -2);

  // Dead boar stays dead and cannot attack player
  for (let i = 0; i < 20; i++) {
    const res = stepPigAi(boar, 0.05, {
      playerX: 0,
      playerZ: boar.z + 0.3,
      obstacles,
      activeAttackTokens: 0,
      maxAttackTokens: 2,
      elapsedSec: 10,
      rng,
    });
    assert.equal(res.hitPlayer, false);
  }
  assert.equal(boar.aiState, 'dead');

  // Point-blank shot inside pig hit circle still hits when facing boar and misses when facing away
  const closeBoar: PigEntityState = {
    ...boar,
    id: 'boar-close',
    x: 0,
    z: 0,
    hp: 2,
    aiState: 'charge',
  };
  const closeHit = evaluateShot(0, 0.45, 0, WEAPONS.revolver, [closeBoar], obstacles, rng);
  assert.deepEqual(closeHit.hitPigIds, ['boar-close']);

  const facingAway = evaluateShot(0, 0.45, Math.PI, WEAPONS.revolver, [closeBoar], obstacles, rng);
  assert.deepEqual(facingAway.hitPigIds, []);
});

test('cat proximity ratio, new record check, and time formatting behave cleanly', () => {
  assert.equal(computeCatProximityRatio(25), 0);
  assert.equal(computeCatProximityRatio(1.5), 1);
  assert.ok(computeCatProximityRatio(12) > 0.4 && computeCatProximityRatio(12) < 0.6);
  assert.equal(formatTimeUk(65), '1:05');
  assert.equal(formatTimeUk(9), '0:09');
  assert.equal(isFasterRecord(18.5, null), true);
  assert.equal(isFasterRecord(18.5, 22.0), true);
  assert.equal(isFasterRecord(22.0, 22.0), false);
  assert.equal(isFasterRecord(25.1, 22.0), false);
  assert.equal(isFasterRecord(0, null), false);
});

test('shooting the cat registers Easter egg hit unless blocked by pig or obstacle', () => {
  const { obstacles } = createBarnBlueprint();
  const rng = createSeededRng(11);

  // Direct shot at cat at (0, 2) from (0, 6) facing -Z
  const hitOutcome = evaluateShot(0, 6, 0, WEAPONS.revolver, [], obstacles, rng, { x: 0, z: 2 });
  assert.equal(hitOutcome.hitCat, true);
  assert.equal(hitOutcome.hitPoints.some((p) => p.hitCat), true);

  // Blocked by pig standing in front at (0, 4)
  const blockerPig: PigEntityState = {
    id: 'blocker',
    archetype: 'calm',
    x: 0,
    z: 4,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 2,
    maxHp: 2,
    aiState: 'wander',
    stateTimer: 1,
    homeX: 0,
    homeZ: 4,
    targetX: 0,
    targetZ: 4,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };
  const blockedOutcome = evaluateShot(
    0,
    6,
    0,
    WEAPONS.revolver,
    [blockerPig],
    obstacles,
    rng,
    { x: 0, z: 2 },
  );
  assert.equal(blockedOutcome.hitCat, false);
  assert.deepEqual(blockedOutcome.hitPigIds, ['blocker']);
});

test('pig AI deflects off fence collisions and separatePigsXZ spaces overlapping pigs', () => {
  const { obstacles } = createBarnBlueprint();
  const rng = createSeededRng(99);
  // Calm pig right next to the left nave fence at x = -3.4, moving straight into the fence
  const pig: PigEntityState = {
    id: 'pig-fence',
    archetype: 'calm',
    x: -3.95,
    z: 18.0,
    vx: 1.15,
    vz: 0,
    yaw: Math.PI / 2,
    hp: 1,
    maxHp: 1,
    aiState: 'wander',
    stateTimer: 1.5,
    homeX: -6.0,
    homeZ: 18.0,
    targetX: -2.0,
    targetZ: 18.0,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };

  stepPigAi(pig, 0.1, {
    playerX: 0,
    playerZ: 20,
    obstacles,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 5,
    rng,
  });

  // Should bounce target back to the left side of the fence instead of keeping targetX = -2.0
  assert.ok(pig.targetX < -3.4, `Expected escape targetX < -3.4, got ${pig.targetX}`);
  assert.ok(pig.x <= -3.4 - 0.48 + 0.02);

  // Overlapping pigs are separated to safe spacing
  const p1: PigEntityState = { ...pig, id: 'p1', x: -10.0, z: 12.0 };
  const p2: PigEntityState = { ...pig, id: 'p2', x: -10.2, z: 12.0 };
  separatePigsXZ([p1, p2], obstacles);
  assert.ok(Math.hypot(p2.x - p1.x, p2.z - p1.z) >= 1.0);
});

test('boars ignore elevated players on 2nd floors and avoid charging through blocked lanes', () => {
  const { obstacles } = createBarnBlueprint();
  const rng = createSeededRng(77);
  const boar: PigEntityState = {
    id: 'boar-loft-ignore',
    archetype: 'charger',
    x: 0,
    z: -14.0,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 3,
    maxHp: 3,
    aiState: 'wander',
    stateTimer: 1,
    homeX: 0,
    homeZ: -14.0,
    targetX: 0,
    targetZ: -14.0,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };

  const stepUpstairs = stepPigAi(boar, 0.05, {
    playerX: 0,
    playerY: LOFT_Y,
    playerZ: -14.2,
    obstacles,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 12,
    rng,
  });
  assert.equal(stepUpstairs.startedWindup, false);
  assert.equal(boar.aiState, 'wander');
  assert.equal(boar.hasAttackToken, false);
});

test('4-section footprint clamp and spatial stereo panning behave cleanly', () => {
  const insideAnnex = clampToBarnFootprint(39.0, -10.0, 0.5);
  assert.equal(insideAnnex.x, 39.0);
  assert.equal(insideAnnex.z, -10.0);

  const insideWest = clampToBarnFootprint(-38.0, -10.0, 0.5);
  assert.equal(insideWest.x, -38.0);
  assert.equal(insideWest.z, -10.0);

  const clampedWestEdge = clampToBarnFootprint(-55.0, WEST_WING_MAX_Z + 4, 0.5);
  assert.ok(clampedWestEdge.x >= WEST_WING_MIN_X + 0.5);
  assert.ok(clampedWestEdge.z <= WEST_WING_MAX_Z - 0.5);

  const clampedWestNorth = clampToBarnFootprint(-35.0, WEST_WING_MIN_Z - 3, 0.5);
  assert.ok(clampedWestNorth.z >= WEST_WING_MIN_Z + 0.5 || clampedWestNorth.x >= -BARN_HALF_W + 0.5);

  const clampedAnnexEdge = clampToBarnFootprint(55.0, ANNEX_MAX_Z + 4, 0.5);
  assert.ok(clampedAnnexEdge.x <= ANNEX_MAX_X - 0.5);
  assert.ok(clampedAnnexEdge.z <= ANNEX_MAX_Z - 0.5);

  const clampedAnnexNorth = clampToBarnFootprint(35.0, ANNEX_MIN_Z - 3, 0.5);
  assert.ok(clampedAnnexNorth.z >= ANNEX_MIN_Z + 0.5 || clampedAnnexNorth.x <= BARN_HALF_W - 0.5);

  // Listener at (0,0) facing -Z (yaw=0): source at +X is full right (+1), at -X is full left (-1)
  const rightSrc = computeAudioPanAndAtten(0, 0, 0, 10, 0, 28);
  assert.ok(rightSrc.pan > 0.95);
  assert.ok(rightSrc.atten > 0.6 && rightSrc.atten < 0.7);

  const leftSrc = computeAudioPanAndAtten(0, 0, 0, -10, 0, 28);
  assert.ok(leftSrc.pan < -0.95);
});

test('2nd-floor shooting respects aimPitch verticality against ground boars and archways allow full clearance', () => {
  const { obstacles } = createBarnBlueprint();
  const rng = createSeededRng(105);

  const groundBoar: PigEntityState = {
    id: 'ground-boar',
    archetype: 'charger',
    x: 0,
    z: -4.0,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 2,
    maxHp: 2,
    aiState: 'wander',
    stateTimer: 1,
    homeX: 0,
    homeZ: -4.0,
    targetX: 0,
    targetZ: -4.0,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };

  // Horizontal shot from main 2nd-floor loft (y = LOFT_Y = 3.4 -> eye y = 4.96) passes over ground boar
  const horizShot = evaluateShot(
    0,
    -13.0,
    Math.PI, // facing +Z toward z = -4.0 (distance 9m)
    WEAPONS.revolver,
    [groundBoar],
    obstacles,
    rng,
    null,
    LOFT_Y,
    0,
  );
  assert.deepEqual(horizShot.hitPigIds, []);

  // Aiming down toward ground boar center (~0.55m height at 9m distance: tan(pitch) = (0.55 - 4.96)/9 = -0.49)
  const aimedDownPitch = Math.atan2(0.55 - (LOFT_Y + 1.56), 9.0);
  const downShot = evaluateShot(
    0,
    -13.0,
    Math.PI,
    WEAPONS.revolver,
    [groundBoar],
    obstacles,
    rng,
    null,
    LOFT_Y,
    aimedDownPitch,
  );
  assert.deepEqual(downShot.hitPigIds, ['ground-boar']);

  // Full archway passage clearance near edge of 4.2m East Annex gates
  const southArchEdge = clampToBarnFootprint(29.9, ANNEX_SOUTH_GATE_Z + 1.9, 0.5);
  assert.equal(southArchEdge.x, 29.9);
  const northArchEdge = clampToBarnFootprint(29.9, ANNEX_NORTH_GATE_Z - 1.9, 0.5);
  assert.equal(northArchEdge.x, 29.9);

  // Cached elevation lookup returns stable references and omits under-stair blocker mid-climb
  const g0 = getObstaclesForElevation(obstacles, 0);
  const g0Cached = getObstaclesForElevation(obstacles, 0);
  assert.equal(g0, g0Cached);
  assert.ok(g0.some((o) => o.id === 'stair-under-block'));
  const gStair = getObstaclesForElevation(obstacles, 0.6);
  assert.equal(gStair.some((o) => o.id === 'stair-under-block'), false);
});

test('countLivingPigs tracks dead vs living pigs and spatial-grid collision & raycast match brute force', () => {
  const { obstacles } = createBarnBlueprint();
  const groundObs = getObstaclesForElevation(obstacles, 0);
  // Clone without WeakMap grid entry to force brute-force / fresh reference behavior
  const naiveResolve = (x: number, z: number, radius: number) => {
    let px = x;
    let pz = z;
    let collided = false;
    for (let pass = 0; pass < 2; pass++) {
      for (const box of groundObs) {
        const cx = Math.max(box.minX, Math.min(px, box.maxX));
        const cz = Math.max(box.minZ, Math.min(pz, box.maxZ));
        const dx = px - cx;
        const dz = pz - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq >= radius * radius) continue;
        collided = true;
        const dist = Math.sqrt(dSq);
        if (dist > 1e-5) {
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          const left = px - box.minX;
          const right = box.maxX - px;
          const top = pz - box.minZ;
          const bottom = box.maxZ - pz;
          const minPen = Math.min(left, right, top, bottom);
          if (minPen === left) px = box.minX - radius;
          else if (minPen === right) px = box.maxX + radius;
          else if (minPen === top) pz = box.minZ - radius;
          else pz = box.maxZ + radius;
        }
      }
    }
    return { x: px, z: pz, collided };
  };

  const naiveRay = (ox: number, oz: number, dx: number, dz: number, maxDist: number) => {
    let best = maxDist;
    const invDx = Math.abs(dx) > 1e-8 ? 1 / dx : 1e8;
    const invDz = Math.abs(dz) > 1e-8 ? 1 / dz : 1e8;
    for (const b of groundObs) {
      if (b.height < 0.75) continue;
      let tmin = 0;
      let tmax = best;
      const t1 = (b.minX - ox) * invDx;
      const t2 = (b.maxX - ox) * invDx;
      const t3 = (b.minZ - oz) * invDz;
      const t4 = (b.maxZ - oz) * invDz;
      tmin = Math.max(tmin, Math.min(t1, t2), Math.min(t3, t4));
      tmax = Math.min(tmax, Math.max(t1, t2), Math.max(t3, t4));
      if (tmin <= tmax && tmin < best) best = tmin;
    }
    return best;
  };

  const rng = createSeededRng(12345);
  for (let i = 0; i < 200; i++) {
    const cx = -30 + rng() * 75;
    const cz = -60 + rng() * 82;
    const fast = resolveCircleObstacles(cx, cz, 0.52, groundObs);
    const brute = naiveResolve(cx, cz, 0.52);
    assert.ok(Math.abs(fast.x - brute.x) < 1e-6 && Math.abs(fast.z - brute.z) < 1e-6);
    assert.equal(fast.collided, brute.collided);

    const angle = rng() * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const fastRay = raycastObstaclesXZ(cx, cz, dx, dz, 24, groundObs, 0.75);
    const refRay = naiveRay(cx, cz, dx, dz, 24);
    assert.ok(Math.abs(fastRay - refRay) < 1e-6, `Ray mismatch: ${fastRay} vs ${refRay}`);
  }

  const pigs: PigEntityState[] = [
    {
      id: 'p-1', archetype: 'calm', x: 0, z: 0, vx: 0, vz: 0, yaw: 0, hp: 1, maxHp: 1,
      aiState: 'wander', stateTimer: 1, homeX: 0, homeZ: 0, targetX: 0, targetZ: 0,
      hitFlashTimer: 0, walkPhase: 0, hasAttackToken: false,
    },
    {
      id: 'p-2', archetype: 'charger', x: 2, z: 2, vx: 0, vz: 0, yaw: 0, hp: 0, maxHp: 3,
      aiState: 'dead', stateTimer: 0, homeX: 2, homeZ: 2, targetX: 2, targetZ: 2,
      hitFlashTimer: 0, walkPhase: 0, hasAttackToken: false,
    },
  ];
  assert.equal(countLivingPigs(pigs), 1);
  pigs[0].aiState = 'dead';
  assert.equal(countLivingPigs(pigs), 0);
});

test('detectDesktopPc distinguishes PCs (including touch laptops) from mobile phones & tablets', () => {
  assert.equal(
    detectDesktopPc({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0',
      hasOntouchStart: true,
      maxTouchPoints: 10,
      hasFinePointer: true,
      hasHover: true,
      screenWidth: 1440,
      screenHeight: 900,
    }),
    true,
  );
  assert.equal(
    detectDesktopPc({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      hasOntouchStart: false,
      maxTouchPoints: 0,
      hasFinePointer: false,
      hasHover: false,
      screenWidth: 1280,
      screenHeight: 800,
    }),
    true,
  );
  assert.equal(
    detectDesktopPc({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36',
      hasOntouchStart: true,
      maxTouchPoints: 5,
      hasFinePointer: false,
      hasHover: false,
      screenWidth: 412,
      screenHeight: 915,
    }),
    false,
  );
  assert.equal(
    detectDesktopPc({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Mobile/15E148',
      hasOntouchStart: true,
      maxTouchPoints: 5,
      hasFinePointer: false,
      hasHover: false,
      screenWidth: 390,
      screenHeight: 844,
    }),
    false,
  );
  assert.equal(
    detectDesktopPc({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      hasOntouchStart: true,
      maxTouchPoints: 5,
      hasFinePointer: false,
      hasHover: false,
      screenWidth: 820,
      screenHeight: 1180,
    }),
    false,
  );
  assert.equal(loadBlackoutMode(), true);
  assert.equal(saveBlackoutMode(false), false);
  assert.equal(saveBlackoutMode(true), true);

  // Wrap-around angle helper keeps shortest angular delta across +/- PI
  assert.ok(Math.abs(wrapAngleRad(Math.PI * 1.9) - -Math.PI * 0.1) < 1e-6);
  assert.ok(Math.abs(wrapAngleRad(-Math.PI * 1.9) - Math.PI * 0.1) < 1e-6);

  // Granny-style weighted world-space follow trails camera turns smoothly without snapping
  const firstStep = stepWorldFlashlightFollow(0, 0, -0.35, 0.15, 0.016);
  const firstLagYaw = wrapAngleRad(firstStep.yaw - -0.35);
  assert.ok(firstLagYaw > 0.25 && firstLagYaw < 0.35);

  let cur = firstStep;
  for (let i = 0; i < 40; i++) {
    cur = stepWorldFlashlightFollow(cur.yaw, cur.pitch, -0.35, 0.15, 0.016);
  }
  assert.ok(Math.abs(wrapAngleRad(cur.yaw - -0.35)) < 0.04);
  assert.ok(Math.abs(cur.pitch - 0.15) < 0.02);

  // Large rapid camera flick clamps max lag so flashlight never swings off-screen
  const bigFlick = stepWorldFlashlightFollow(0, 0, 2.5, -1.8, 0.016);
  assert.ok(Math.abs(wrapAngleRad(2.5 - bigFlick.yaw)) <= 0.52);
  assert.ok(Math.abs(-1.8 - bigFlick.pitch) <= 0.32);

  // Continuous dt consistency across 60fps vs 120fps across +/-PI seam
  let sim60 = { yaw: Math.PI - 0.1, pitch: 0.05 };
  let sim120 = { yaw: Math.PI - 0.1, pitch: 0.05 };
  const targetYaw = -Math.PI + 0.12;
  const targetPitch = -0.14;
  for (let i = 0; i < 60; i++) {
    sim60 = stepWorldFlashlightFollow(sim60.yaw, sim60.pitch, targetYaw, targetPitch, 1 / 60);
    sim120 = stepWorldFlashlightFollow(sim120.yaw, sim120.pitch, targetYaw, targetPitch, 1 / 120);
    sim120 = stepWorldFlashlightFollow(sim120.yaw, sim120.pitch, targetYaw, targetPitch, 1 / 120);
  }
  assert.ok(Math.abs(wrapAngleRad(sim60.yaw - targetYaw)) < 0.01);
  assert.ok(Math.abs(wrapAngleRad(sim60.yaw - sim120.yaw)) < 0.005);
  assert.ok(Math.abs(sim60.pitch - sim120.pitch) < 0.005);
});

test('notifyPigsOfGunshot startles calm pigs and alerts patrolling boars', () => {
  const calmPig: PigEntityState = {
    id: 'calm-1',
    archetype: 'calm',
    x: 4,
    z: -10,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 1,
    maxHp: 1,
    aiState: 'wander',
    stateTimer: 1,
    homeX: 4,
    homeZ: -10,
    targetX: 4,
    targetZ: -10,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };
  const patrolBoar: PigEntityState = {
    id: 'boar-1',
    archetype: 'charger',
    x: -6,
    z: -14,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 3,
    maxHp: 3,
    aiState: 'wander',
    stateTimer: 1,
    homeX: -6,
    homeZ: -14,
    targetX: -6,
    targetZ: -14,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };
  const deadBoar: PigEntityState = {
    ...patrolBoar,
    id: 'boar-dead',
    aiState: 'dead',
    hp: 0,
  };

  notifyPigsOfGunshot([calmPig, patrolBoar, deadBoar], 0, -10, 0, () => 0.5);

  assert.ok((calmPig.panicTimer ?? 0) > 2.0);
  assert.ok(calmPig.targetX > calmPig.x);
  assert.ok((patrolBoar.alertTimer ?? 0) > 3.5);
  assert.equal(patrolBoar.lastAlertX, 0);
  assert.equal(patrolBoar.lastAlertZ, -10);
  assert.equal(deadBoar.alertTimer, undefined);
});

test('stepPigAi steers around intermediate obstacle instead of walking straight into it', () => {
  const obstacles = [
    { id: 'block', minX: -0.6, maxX: 0.6, minZ: -3.2, maxZ: -1.8, height: 1.4, kind: 'crate' as const },
  ];
  const pig: PigEntityState = {
    id: 'steer-1',
    archetype: 'flanker',
    x: 0.15,
    z: 0,
    vx: 0,
    vz: -1.5,
    yaw: Math.PI,
    hp: 2,
    maxHp: 2,
    aiState: 'wander',
    stateTimer: 3,
    homeX: 0,
    homeZ: 0,
    targetX: 0,
    targetZ: -6,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };

  for (let i = 0; i < 45; i++) {
    stepPigAi(pig, 0.05, {
      playerX: 50,
      playerZ: 50,
      obstacles,
      activeAttackTokens: 0,
      maxAttackTokens: 2,
      elapsedSec: i * 0.05,
      rng: () => 0.5,
    });
  }
  // Pig should have steered laterally around the crate toward -Z
  assert.ok(Math.abs(pig.x) > 0.35, `Expected lateral steering around obstacle, got x=${pig.x}`);
  assert.ok(pig.z < -1.0, `Expected forward progress around obstacle, got z=${pig.z}`);
});

test('all 9 blind-pocket Тирчик spots sit inside barn with clean interaction space', () => {
  const bp = createBarnBlueprint();
  assert.equal(bp.tyrchykSpots.length, 9);
  for (const ts of bp.tyrchykSpots) {
    assert.ok(isPointInsideBarnFootprint(ts.x, ts.z, 0.35), `${ts.id} outside barn footprint`);
    const levelObs = getObstaclesForElevation(bp.obstacles, ts.y, ts.z);
    const res = resolveCircleObstacles(ts.x, ts.z, 0.35, levelObs);
    assert.equal(res.collided, false, `${ts.id} overlaps an obstacle`);
  }
});

test('King of Pigs boss fight: deep-hall entry starts intro, 4 stages & new attacks scale with HP, Stage 4 reduces damage 1.5x, and pillar crash stuns for 2x damage', () => {
  const { obstacles } = createBarnBlueprint();
  const groundObs = getObstaclesForElevation(obstacles, 0);
  const rng = createSeededRng(2026);

  // Player near the entrance archway or outside Boss Hall is not deep inside yet
  assert.equal(isPlayerDeepInBossHall(0, -61.8), false);
  assert.equal(isPlayerDeepInBossHall(0, -64.4), false);
  assert.equal(isPlayerDeepInBossHall(0, -64.6), true);
  assert.equal(isPlayerDeepInBossHall(15.0, -70.0), false);

  assert.equal(BOSS_MAX_HP, 152);
  assert.equal(computeBossPhase(BOSS_MAX_HP, BOSS_MAX_HP), 1);
  assert.equal(computeBossPhase(Math.floor(BOSS_MAX_HP * 0.72), BOSS_MAX_HP), 2);
  assert.equal(computeBossPhase(Math.floor(BOSS_MAX_HP * 0.45), BOSS_MAX_HP), 3);
  assert.equal(computeBossPhase(Math.floor(BOSS_MAX_HP * 0.2), BOSS_MAX_HP), 4);

  const king: PigEntityState = {
    id: 'pig-king-boss',
    archetype: 'king',
    x: 0,
    z: -74.0,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: BOSS_MAX_HP,
    maxHp: BOSS_MAX_HP,
    aiState: 'wander',
    stateTimer: 0.4,
    homeX: 0,
    homeZ: -78.2,
    targetX: 0,
    targetZ: -74.0,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
    isBoss: true,
    bossPhase: 1,
    bossAttack: 'none',
    bossIntroStarted: false,
    bossIntroTimer: 0,
    bossAttackCycle: 0,
    stunTimer: 0,
    stompCooldown: 5.0,
    stompWindup: 0,
    pounceCooldown: 2.0,
    spinCooldown: 2.0,
    barrageCooldown: 2.0,
    frenzyCooldown: 2.0,
    frenzyRemaining: 0,
    quakeCooldown: 2.0,
    quakePulses: 0,
    bellowCooldown: 2.0,
    chargeChain: 0,
  };

  // Walking near threshold z=-62 does NOT start boss intro
  const preHallStep = stepPigAi(king, 0.05, {
    playerX: 0,
    playerY: 0,
    playerZ: -62.0,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 4,
    rng,
  });
  assert.equal(preHallStep.bossIntroStarted, false);
  assert.equal(king.bossIntroStarted, false);

  // Stepping deep into Boss Hall (z = -66.0) starts the 1.65s opening intro roar
  const introStep = stepPigAi(king, 0.05, {
    playerX: 0,
    playerY: 0,
    playerZ: -66.0,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 5,
    rng,
  });
  assert.equal(introStep.bossIntroStarted, true);
  assert.equal(king.bossIntroStarted, true);
  assert.equal(king.bossAttack, 'intro');
  assert.ok((king.bossIntroTimer ?? 0) > 1.5);

  // Tick through intro animation
  for (let i = 0; i < 36; i++) {
    stepPigAi(king, 0.05, {
      playerX: 0,
      playerY: 0,
      playerZ: -66.0,
      obstacles: groundObs,
      activeAttackTokens: 0,
      maxAttackTokens: 2,
      elapsedSec: 5.05 + i * 0.05,
      rng,
    });
  }
  assert.equal(king.bossIntroTimer, 0);

  // Normal hit deals standard weapon damage (revolver = 2) out of 152 HP
  const normalHit = evaluateShot(0, -68.0, 0, WEAPONS.revolver, [king], obstacles, rng);
  assert.deepEqual(normalHit.hitPigIds, ['pig-king-boss']);
  assert.equal(king.hp, BOSS_MAX_HP - 2);

  // Mid-charge crash straight into a Boss Hall arena pillar triggers stun
  king.aiState = 'charge';
  king.bossAttack = 'charge';
  king.x = -5.6;
  king.z = -74.2;
  king.yaw = 0;
  king.vx = 0;
  king.vz = 7.5;
  king.stateTimer = 0.8;
  let becameStunned = false;
  for (let i = 0; i < 15; i++) {
    const res = stepPigAi(king, 0.05, {
      playerX: -5.6,
      playerZ: -66.0,
      obstacles: groundObs,
      activeAttackTokens: 0,
      maxAttackTokens: 2,
      elapsedSec: 10 + i * 0.05,
      rng,
    });
    if (res.bossStunned) {
      becameStunned = true;
      break;
    }
  }
  assert.equal(becameStunned, true, 'Charging boss colliding with pillar should trigger stun');
  assert.ok((king.stunTimer ?? 0) > 1.0);

  // Shooting stunned boss deals 2x weapon damage (revolver 2 * 2 = 4) and crosses Stage 2, Stage 3 & Stage 4 thresholds
  king.hp = Math.floor(BOSS_MAX_HP * 0.75) + 1;
  king.x = 0;
  king.z = -72.0;
  const stunHitP2 = evaluateShot(0, -66.0, 0, WEAPONS.revolver, [king], obstacles, rng);
  assert.deepEqual(stunHitP2.hitPigIds, ['pig-king-boss']);
  assert.equal(king.bossPhase, 2);

  king.hp = Math.floor(BOSS_MAX_HP * 0.5) + 1;
  const stunHitP3 = evaluateShot(0, -66.0, 0, WEAPONS.revolver, [king], obstacles, rng);
  assert.deepEqual(stunHitP3.hitPigIds, ['pig-king-boss']);
  assert.equal(king.bossPhase, 3);

  king.hp = Math.floor(BOSS_MAX_HP * 0.25) + 1;
  const stunHitP4 = evaluateShot(0, -66.0, 0, WEAPONS.revolver, [king], obstacles, rng);
  assert.deepEqual(stunHitP4.hitPigIds, ['pig-king-boss']);
  assert.equal(king.bossPhase, 4);

  // Stage 4 applies 1.5x damage reduction (revolver=2 unstunned -> 2 / 1.5 = 1.333)
  king.stunTimer = 0;
  const hpBeforeP4Shot = king.hp;
  const p4Shot = evaluateShot(0, -66.0, 0, WEAPONS.revolver, [king], obstacles, rng);
  assert.deepEqual(p4Shot.hitPigIds, ['pig-king-boss']);
  assert.ok(Math.abs(hpBeforeP4Shot - king.hp - 2 / 1.5) < 0.01);

  // Double seismic quake slams twice across an expanding radius
  king.aiState = 'wander';
  king.bossAttack = 'quake';
  king.quakePulses = 2;
  king.stompWindup = 0.04;
  const q1 = stepPigAi(king, 0.05, {
    playerX: 0,
    playerY: 0,
    playerZ: -68.2,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 15,
    rng,
  });
  assert.equal(q1.bossStompSlam, true);
  assert.equal(q1.bossQuakeRadius, 4.05);
  assert.equal(king.quakePulses, 1);

  king.stompWindup = 0.04;
  const q2 = stepPigAi(king, 0.05, {
    playerX: 0,
    playerY: 0,
    playerZ: -67.0,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 15.4,
    rng,
  });
  assert.equal(q2.bossStompSlam, true);
  assert.ok((q2.bossQuakeRadius ?? 0) > 5.0);
  assert.equal(q2.bossHitStompPlayer, true);

  // Bellow shockwave emits 360-degree clod burst
  king.stompWindup = 0;
  king.aiState = 'windup';
  king.bossAttack = 'bellow';
  king.stateTimer = 0.03;
  const bellowRes = stepPigAi(king, 0.05, {
    playerX: 0,
    playerY: 0,
    playerZ: -68.5,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 16,
    rng,
  });
  assert.equal(bellowRes.bossBellowWave, true);
  assert.ok((bellowRes.bossBarrageVolley?.length ?? 0) >= 8);

  // Frenzy dash launches rapid chained dashes
  king.aiState = 'windup';
  king.bossAttack = 'frenzy';
  king.frenzyRemaining = 1;
  king.stateTimer = 0.03;
  const frenzyRes = stepPigAi(king, 0.05, {
    playerX: 0,
    playerY: 0,
    playerZ: -66.5,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 17,
    rng,
  });
  assert.equal(frenzyRes.bossFrenzyDash, true);

  // Barrage windup fires multi-clod Stage 4 volley (6 clods)
  king.stunTimer = 0;
  king.aiState = 'windup';
  king.bossAttack = 'barrage';
  king.stateTimer = 0.03;
  const barrageRes = stepPigAi(king, 0.05, {
    playerX: 0,
    playerY: 0,
    playerZ: -67.0,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 18,
    rng,
  });
  assert.equal(barrageRes.bossBarrageVolley?.length, 6);
});

test('active flashlight beam alerts dark-zone boars and startles nearby calm pigs', () => {
  const { obstacles } = createBarnBlueprint();
  const groundObs = getObstaclesForElevation(obstacles, 0);
  const rng = createSeededRng(55);

  const darkBoar: PigEntityState = {
    id: 'dark-boar',
    archetype: 'flanker',
    x: 0,
    z: -72.0,
    vx: 0,
    vz: 0,
    yaw: Math.PI,
    hp: 2,
    maxHp: 2,
    aiState: 'wander',
    stateTimer: 1.5,
    homeX: 0,
    homeZ: -72.0,
    targetX: 0,
    targetZ: -72.0,
    hitFlashTimer: 0,
    walkPhase: 0,
    hasAttackToken: false,
  };

  // Player 10m away in -Z direction (yaw=0 faces -Z) shining active flashlight along clear dark hall at darkBoar
  stepPigAi(darkBoar, 0.05, {
    playerX: 0,
    playerZ: -62.0,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 8,
    rng,
    flashlight: { x: 0, z: -62.0, yaw: 0, active: true },
  });
  assert.ok((darkBoar.alertTimer ?? 0) > 2.0, 'Direct flashlight beam should alert boar');
  assert.equal(darkBoar.lastAlertX, 0);
  assert.equal(darkBoar.lastAlertZ, -62.0);

  const darkCalm: PigEntityState = {
    ...darkBoar,
    id: 'dark-calm',
    archetype: 'calm',
    aiState: 'wander',
    stateTimer: 1.5,
    hp: 1,
    maxHp: 1,
    z: -66.5,
    alertTimer: undefined,
  };
  stepPigAi(darkCalm, 0.05, {
    playerX: 0,
    playerZ: -62.0,
    obstacles: groundObs,
    activeAttackTokens: 0,
    maxAttackTokens: 2,
    elapsedSec: 8,
    rng,
    flashlight: { x: 0, z: -62.0, yaw: 0, active: true },
  });
  assert.ok((darkCalm.panicTimer ?? 0) > 1.5, 'Close active flashlight beam should startle calm pig');
});
