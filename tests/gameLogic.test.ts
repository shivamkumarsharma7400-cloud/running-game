import { describe, expect, it, beforeEach } from 'vitest';
import {
  CHARACTERS,
  UPGRADES,
  ZONES,
  getCharacterConfig,
  getDifficultyAtDistance,
  getUpgradeBonus,
  getUpgradeCost,
  getZoneAtDistance,
} from '../src/game/levels';
import { generateChunkSpawns } from '../src/game/spawner';
import { CHUNK_LENGTH, isObstacleFatalOrHit } from '../src/game/forestWorld';
import {
  createDefaultSave,
  loadSaveData,
  purchaseUpgrade,
  recordInfiniteRun,
  setSelectedCharacter,
} from '../src/game/storage';

function makeSeededRng(seed = 12345): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('Infinite difficulty curve & zone progression', () => {
  it('starts easy and scales speed, spacing, and obstacle variety monotonically', () => {
    const start = getDifficultyAtDistance(0);
    const mid = getDifficultyAtDistance(850);
    const hard = getDifficultyAtDistance(2600);
    const extreme = getDifficultyAtDistance(10000);

    expect(start.speed).toBeLessThan(mid.speed);
    expect(mid.speed).toBeLessThan(hard.speed);
    expect(hard.speed).toBeLessThanOrEqual(extreme.speed);
    expect(extreme.speed).toBeLessThanOrEqual(33);

    expect(start.spawnInterval).toBeGreaterThan(mid.spawnInterval);
    expect(mid.spawnInterval).toBeGreaterThan(hard.spawnInterval);

    expect(start.unlockedObstacles).toEqual(['log']);
    expect(mid.unlockedObstacles).toContain('boulder');
    expect(mid.unlockedObstacles).toContain('roller');
    expect(hard.unlockedObstacles).toContain('chasm');
  });

  it('transitions smoothly across all 7 zones and loops infinitely past 3500m', () => {
    for (const z of ZONES) {
      expect(getZoneAtDistance(z.startMeters).id).toBe(z.id);
    }
    const looped = getZoneAtDistance(4500);
    expect(looped.id).toBeGreaterThan(7);
  });

  it('generates solvable chunks across 6,000 meters with zero 3-lane deadlocks', () => {
    const rng = makeSeededRng(4242);
    let totalCoins = 0;
    for (let chunk = 0; chunk < 200; chunk++) {
      const plan = generateChunkSpawns(chunk, CHUNK_LENGTH, rng);
      totalCoins += plan.coins.length;

      const byZ = new Map<number, typeof plan.obstacles>();
      for (const obs of plan.obstacles) {
        if (obs.kind === 'chasm') {
          expect(obs.z).toBeLessThanOrEqual(-1650);
          continue;
        }
        const bucket = Math.round(obs.z);
        const list = byZ.get(bucket) ?? [];
        list.push(obs);
        byZ.set(bucket, list);
      }

      for (const [, row] of byZ) {
        const distinctLanes = new Set(row.map((r) => r.laneIndex));
        expect(distinctLanes.size).toBeLessThan(3);
      }
    }
    expect(totalCoins).toBeGreaterThan(500);
  });
});

describe('Obstacle collision rules', () => {
  it('lets player jump over logs, spikes, and rollers', () => {
    expect(isObstacleFatalOrHit('log', 0.1, false)).toBe(true);
    expect(isObstacleFatalOrHit('log', 1.1, false)).toBe(false);
    expect(isObstacleFatalOrHit('spikes', 1.0, false)).toBe(false);
    expect(isObstacleFatalOrHit('roller', 1.0, false)).toBe(false);
  });

  it('lets player slide under hanging branches', () => {
    expect(isObstacleFatalOrHit('branch', 0.0, false)).toBe(true);
    expect(isObstacleFatalOrHit('branch', 0.0, true)).toBe(false);
  });

  it('requires lane switch for boulders and jump for chasms', () => {
    expect(isObstacleFatalOrHit('boulder', 1.0, true)).toBe(true);
    expect(isObstacleFatalOrHit('chasm', 0.0, false)).toBe(true);
    expect(isObstacleFatalOrHit('chasm', 0.6, false)).toBe(false);
  });
});

describe('Persistence, coin wallet & upgrades', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      configurable: true,
    });
  });

  it('records best distance, highest zone, and banks collected coins', () => {
    let save = createDefaultSave();
    const res1 = recordInfiniteRun(save, 65, 310, 2);
    save = res1.save;
    expect(res1.isNewRecord).toBe(true);
    expect(save.totalCoins).toBe(65);
    expect(save.bestDistance).toBe(310);
    expect(save.highestZone).toBe(2);

    const res2 = recordInfiniteRun(save, 20, 180, 1);
    expect(res2.isNewRecord).toBe(false);
    expect(res2.save.totalCoins).toBe(85);
    expect(res2.save.bestDistance).toBe(310);

    const reloaded = loadSaveData();
    expect(reloaded.totalCoins).toBe(85);
    expect(reloaded.selectedCharacter).toBe('tanjiro');

    const switched = setSelectedCharacter(reloaded, 'sasuke');
    expect(switched.selectedCharacter).toBe('sasuke');
    expect(loadSaveData().selectedCharacter).toBe('sasuke');
    expect(CHARACTERS).toHaveLength(2);
    expect(getCharacterConfig('sasuke').modelPath).toBe('./models/sasuke.glb');
  });

  it('buys upgrades when coins suffice and refuses otherwise', () => {
    let save = createDefaultSave();
    expect(purchaseUpgrade(save, 'magnet').success).toBe(false);

    save = recordInfiniteRun(save, 120, 400, 2).save;
    const magDef = UPGRADES.find((u) => u.id === 'magnet')!;
    const cost = getUpgradeCost(magDef, 0);
    const ok = purchaseUpgrade(save, 'magnet');
    expect(ok.success).toBe(true);
    expect(ok.save.upgrades.magnet).toBe(1);
    expect(ok.save.totalCoins).toBe(120 - cost);

    const bonus = getUpgradeBonus('magnet', ok.save.upgrades.magnet);
    expect(bonus.magnetDuration).toBeGreaterThan(6.5);
  });
});
