import type { DifficultySnapshot, ObstacleKind, PowerupKind } from '../types/game';
import { getDifficultyAtDistance } from './levels';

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

export interface ChunkSpawnPlan {
  chunkIndex: number;
  zStart: number;
  zEnd: number;
  hasChasm: boolean;
  obstacles: SpawnedObstacleSpec[];
  coins: SpawnedCoinSpec[];
  powerups: SpawnedPowerupSpec[];
}

function pickRandom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

/**
 * Generates fair, solvable obstacle rows, coin ribbons, and power-ups for one 30m chunk.
 * Chunk 0 starts at z = 0 going toward z = -30. Chunk N covers [-N*30 .. -(N+1)*30].
 */
export function generateChunkSpawns(
  chunkIndex: number,
  chunkLength: number,
  rng: () => number = Math.random
): ChunkSpawnPlan {
  const zStart = -chunkIndex * chunkLength;
  const zEnd = zStart - chunkLength;
  const obstacles: SpawnedObstacleSpec[] = [];
  const coins: SpawnedCoinSpec[] = [];
  const powerups: SpawnedPowerupSpec[] = [];

  // Opening safe runway in Chunk 0 so player enters smoothly
  if (chunkIndex === 0) {
    for (let i = 0; i < 5; i++) {
      coins.push({
        laneIndex: 1,
        x: LANES[1],
        y: 0.9,
        z: -10 - i * 2.6,
        value: 1,
        isChakra: false,
      });
    }
    return { chunkIndex, zStart, zEnd, hasChasm: false, obstacles, coins, powerups };
  }

  let zCursor = zStart - 4.0;
  let prevChasm = false;
  let hasChasm = false;

  while (zCursor > zEnd + 4.0) {
    const meters = Math.abs(zCursor);
    const diff: DifficultySnapshot = getDifficultyAtDistance(meters);

    // Chasm spawns centered inside the chunk so ground gap aligns cleanly
    const canChasm =
      diff.unlockedObstacles.includes('chasm') &&
      !prevChasm &&
      zCursor <= zStart - 8 &&
      zCursor >= zEnd + 10;

    if (canChasm && rng() < diff.chasmChance) {
      obstacles.push({
        kind: 'chasm',
        laneIndex: 1,
        z: zCursor,
        width: LANE_WIDTH * 3.3,
        height: 2.0,
        depth: 3.4,
        baseY: -1.0,
      });
      hasChasm = true;

      const arcLane = Math.floor(rng() * 3) as 0 | 1 | 2;
      for (let i = -2; i <= 2; i++) {
        const t = i / 2;
        const arcY = 1.0 + (1 - t * t) * 1.45;
        const isPeak = i === 0 && rng() < diff.chakraCoinChance + 0.25;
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
      zCursor -= diff.spawnInterval + 3.5;
      continue;
    }

    prevChasm = false;
    const nonChasmKinds = diff.unlockedObstacles.filter((k) => k !== 'chasm');
    const isDouble = rng() < diff.doubleLaneChance;

    const lanesShuffled: (0 | 1 | 2)[] = [0, 1, 2];
    for (let i = lanesShuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [lanesShuffled[i], lanesShuffled[j]] = [lanesShuffled[j], lanesShuffled[i]];
    }

    const blockedCount = isDouble ? 2 : 1;
    const safeLane = lanesShuffled[2];
    const usedLanes = lanesShuffled.slice(0, blockedCount);

    for (const lane of usedLanes) {
      let kind: ObstacleKind;
      if (nonChasmKinds.includes('roller') && rng() < diff.movingHazardChance && !isDouble) {
        kind = 'roller';
      } else {
        const staticKinds = nonChasmKinds.filter((k) => k !== 'roller');
        kind = pickRandom(staticKinds.length ? staticKinds : ['log'], rng);
      }

      obstacles.push(makeObstacleSpec(kind, lane, zCursor, diff.speed, rng));

      // Reward coins for daring jumps/slides
      if (kind === 'log' || kind === 'spikes') {
        if (rng() < 0.7) {
          const isChakra = rng() < diff.chakraCoinChance;
          coins.push({
            laneIndex: lane,
            x: LANES[lane],
            y: 2.2,
            z: zCursor,
            value: isChakra ? 5 : 1,
            isChakra,
          });
        }
      } else if (kind === 'branch') {
        if (rng() < 0.7) {
          const isChakra = rng() < diff.chakraCoinChance;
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

    // Coin line along safe lane
    const ribbonCount = 3 + Math.floor(rng() * 3);
    for (let c = 0; c < ribbonCount; c++) {
      const cz = zCursor + 3.8 - c * 2.3;
      if (cz <= zEnd + 1.5 || cz >= zStart - 0.5) continue;
      const isChakra = c === Math.floor(ribbonCount / 2) && rng() < diff.chakraCoinChance * 0.6;
      coins.push({
        laneIndex: safeLane,
        x: LANES[safeLane],
        y: 0.9,
        z: cz,
        value: isChakra ? 5 : 1,
        isChakra,
      });
    }

    const step = diff.spawnInterval * (0.9 + rng() * 0.2);
    if (rng() < diff.powerupChance && zCursor - step * 0.5 > zEnd + 2.5) {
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

  return { chunkIndex, zStart, zEnd, hasChasm, obstacles, coins, powerups };
}

function makeObstacleSpec(
  kind: ObstacleKind,
  laneIndex: 0 | 1 | 2,
  z: number,
  speed: number,
  rng: () => number
): SpawnedObstacleSpec {
  switch (kind) {
    case 'log':
      return { kind, laneIndex, z, width: 1.9, height: 0.85, depth: 0.9, baseY: 0.42 };
    case 'spikes':
      return { kind, laneIndex, z, width: 1.85, height: 0.95, depth: 1.0, baseY: 0.48 };
    case 'branch':
      return { kind, laneIndex, z, width: 2.15, height: 1.1, depth: 0.95, baseY: 1.65 };
    case 'boulder':
      return { kind, laneIndex, z, width: 1.85, height: 2.35, depth: 1.75, baseY: 1.15 };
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
        moveSpeed: 1.6 + (speed - 13) * 0.08,
      };
    case 'chasm':
      return {
        kind,
        laneIndex: 1,
        z,
        width: LANE_WIDTH * 3.3,
        height: 2.0,
        depth: 3.4,
        baseY: -1.0,
      };
  }
}
