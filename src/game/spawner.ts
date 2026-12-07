import type { LevelConfig, ObstacleKind, PowerupKind } from '../types/game';

export const LANE_WIDTH = 2.45;
export const LANES = [-LANE_WIDTH, 0, LANE_WIDTH] as const;

export interface SpawnedObstacleSpec {
  kind: ObstacleKind;
  laneIndex: 0 | 1 | 2;
  z: number;
  width: number;
  height: number;
  depth: number;
  baseY: number;
  /** Moving roller properties */
  movePhase?: number;
  moveSpeed?: number;
}

export interface SpawnedCoinSpec {
  laneIndex: 0 | 1 | 2;
  x: number;
  y: number;
  z: number;
  value: number;
  isChakra: boolean;
}

export interface SpawnedPowerupSpec {
  kind: PowerupKind;
  laneIndex: 0 | 1 | 2;
  x: number;
  y: number;
  z: number;
}

export interface LevelSpawnPlan {
  obstacles: SpawnedObstacleSpec[];
  coins: SpawnedCoinSpec[];
  powerups: SpawnedPowerupSpec[];
}

function pickRandom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function generateLevelSpawns(
  level: LevelConfig,
  rng: () => number = Math.random
): LevelSpawnPlan {
  const obstacles: SpawnedObstacleSpec[] = [];
  const coins: SpawnedCoinSpec[] = [];
  const powerups: SpawnedPowerupSpec[] = [];

  // Safe runway at start (0m..28m) and finish zone before Shrine Gate (distance-24m..distance)
  let zCursor = -28;
  const zEnd = -(level.distanceMeters - 26);

  // Opening welcome coin line on center lane so player gets immediate feedback
  for (let i = 0; i < 4; i++) {
    coins.push({
      laneIndex: 1,
      x: LANES[1],
      y: 0.9,
      z: -12 - i * 2.5,
      value: 1,
      isChakra: false,
    });
  }

  let prevChasm = false;
  let rowIndex = 0;

  while (zCursor > zEnd) {
    rowIndex++;
    const step = level.spawnInterval * (0.88 + rng() * 0.24);

    // Chasm row (Level 7+): full-width gap requiring jump, with guiding coin arc!
    const canChasm = level.unlockedObstacles.includes('chasm') && !prevChasm && rowIndex > 2;
    if (canChasm && rng() < level.chasmChance) {
      obstacles.push({
        kind: 'chasm',
        laneIndex: 1,
        z: zCursor,
        width: LANE_WIDTH * 3.2,
        height: 2.0,
        depth: 3.4,
        baseY: -1.0,
      });

      // High jump coin arc over the chasm on a random lane
      const arcLane = Math.floor(rng() * 3) as 0 | 1 | 2;
      for (let i = -2; i <= 2; i++) {
        const t = i / 2;
        const arcY = 1.0 + (1 - t * t) * 1.45;
        const isPeak = i === 0 && rng() < level.chakraCoinChance + 0.25;
        coins.push({
          laneIndex: arcLane,
          x: LANES[arcLane],
          y: arcY,
          z: zCursor - i * 1.35,
          value: isPeak ? 5 : 1,
          isChakra: isPeak,
        });
      }

      prevChasm = true;
      zCursor -= step + 4;
      continue;
    }

    prevChasm = false;

    // Non-chasm obstacle candidates
    const nonChasmKinds = level.unlockedObstacles.filter((k) => k !== 'chasm');
    const isDouble = rng() < level.doubleLaneChance;
    const lanesShuffled: (0 | 1 | 2)[] = [0, 1, 2];
    for (let i = lanesShuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [lanesShuffled[i], lanesShuffled[j]] = [lanesShuffled[j], lanesShuffled[i]];
    }

    // Always keep at least 1 guaranteed clear lane (or jumpable/slideable path)
    const blockedCount = isDouble ? 2 : 1;
    const safeLane = lanesShuffled[2];
    const usedLanes = lanesShuffled.slice(0, blockedCount);

    for (const lane of usedLanes) {
      let kind: ObstacleKind;
      if (nonChasmKinds.includes('roller') && rng() < level.movingHazardChance && !isDouble) {
        kind = 'roller';
      } else {
        const staticKinds = nonChasmKinds.filter((k) => k !== 'roller');
        kind = pickRandom(staticKinds.length ? staticKinds : ['log'], rng);
      }

      obstacles.push(makeObstacleSpec(kind, lane, zCursor, level.id, rng));

      // Reward coins for jumping logs/spikes or sliding under branches!
      if (kind === 'log' || kind === 'spikes') {
        if (rng() < 0.65) {
          const isChakra = rng() < level.chakraCoinChance;
          coins.push({
            laneIndex: lane,
            x: LANES[lane],
            y: 2.25,
            z: zCursor,
            value: isChakra ? 5 : 1,
            isChakra,
          });
        }
      } else if (kind === 'branch') {
        if (rng() < 0.65) {
          const isChakra = rng() < level.chakraCoinChance;
          coins.push({
            laneIndex: lane,
            x: LANES[lane],
            y: 0.65,
            z: zCursor,
            value: isChakra ? 5 : 1,
            isChakra,
          });
        }
      }
    }

    // Spawn a ribbon of coins along the safe lane or diagonal weave
    const ribbonCount = 3 + Math.floor(rng() * 3);
    for (let c = 0; c < ribbonCount; c++) {
      const cz = zCursor + 4.0 - c * 2.3;
      if (cz <= zEnd) break;
      const isChakra = c === Math.floor(ribbonCount / 2) && rng() < level.chakraCoinChance * 0.65;
      coins.push({
        laneIndex: safeLane,
        x: LANES[safeLane],
        y: 0.9,
        z: cz,
        value: isChakra ? 5 : 1,
        isChakra,
      });
    }

    // Occasional power-up between obstacle rows
    if (rng() < level.powerupChance && zCursor - step * 0.5 > zEnd) {
      const pLane = Math.floor(rng() * 3) as 0 | 1 | 2;
      const pKind = pickRandom<PowerupKind>(['magnet', 'shield', 'multiplier'], rng);
      powerups.push({
        kind: pKind,
        laneIndex: pLane,
        x: LANES[pLane],
        y: 1.05,
        z: zCursor - step * 0.5,
      });
    }

    zCursor -= step;
  }

  return { obstacles, coins, powerups };
}

function makeObstacleSpec(
  kind: ObstacleKind,
  laneIndex: 0 | 1 | 2,
  z: number,
  levelId: number,
  rng: () => number
): SpawnedObstacleSpec {
  switch (kind) {
    case 'log':
      return {
        kind,
        laneIndex,
        z,
        width: 1.9,
        height: 0.85,
        depth: 0.9,
        baseY: 0.42,
      };
    case 'spikes':
      return {
        kind,
        laneIndex,
        z,
        width: 1.85,
        height: 0.95,
        depth: 1.0,
        baseY: 0.48,
      };
    case 'branch':
      return {
        kind,
        laneIndex,
        z,
        width: 2.15,
        height: 1.1,
        depth: 0.95,
        baseY: 1.65, // Gap underneath (0..1.1m) for Slide!
      };
    case 'boulder':
      return {
        kind,
        laneIndex,
        z,
        width: 1.85,
        height: 2.35,
        depth: 1.75,
        baseY: 1.15,
      };
    case 'roller':
      return {
        kind,
        laneIndex,
        z,
        width: 1.65,
        height: 0.95,
        depth: 0.95,
        baseY: 0.48,
        movePhase: rng() * Math.PI * 2,
        moveSpeed: 1.7 + levelId * 0.14,
      };
    case 'chasm':
      return {
        kind,
        laneIndex: 1,
        z,
        width: LANE_WIDTH * 3.2,
        height: 2.0,
        depth: 3.4,
        baseY: -1.0,
      };
  }
}
