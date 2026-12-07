import { describe, expect, it, beforeEach } from 'vitest';
import {
  LEVELS,
  UPGRADES,
  calculateStars,
  getLevelConfig,
  getUpgradeBonus,
  getUpgradeCost,
} from '../src/game/levels';
import { generateLevelSpawns } from '../src/game/spawner';
import { isObstacleFatalOrHit } from '../src/game/forestWorld';
import {
  createDefaultSave,
  loadSaveData,
  purchaseUpgrade,
  recordRunProgress,
} from '../src/game/storage';

function makeSeededRng(seed = 12345): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('Level progression & difficulty scaling', () => {
  it('defines 10 escalating levels with strictly increasing speed and coin targets', () => {
    expect(LEVELS).toHaveLength(10);
    for (let i = 1; i < LEVELS.length; i++) {
      expect(LEVELS[i].id).toBe(i + 1);
      expect(LEVELS[i].baseSpeed).toBeGreaterThan(LEVELS[i - 1].baseSpeed);
      expect(LEVELS[i].targetCoins).toBeGreaterThan(LEVELS[i - 1].targetCoins);
      expect(LEVELS[i].distanceMeters).toBeGreaterThan(LEVELS[i - 1].distanceMeters);
    }
  });

  it('always leaves at least one safe or solvable path in every spawned row', () => {
    for (const lvl of LEVELS) {
      const plan = generateLevelSpawns(lvl, makeSeededRng(lvl.id * 997));
      expect(plan.coins.length).toBeGreaterThanOrEqual(lvl.targetCoins * 0.6);
      expect(plan.obstacles.length).toBeGreaterThan(3);

      // Group non-chasm obstacles by approximate z row
      const byZ = new Map<number, typeof plan.obstacles>();
      for (const obs of plan.obstacles) {
        if (obs.kind === 'chasm') {
          expect(lvl.unlockedObstacles).toContain('chasm');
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
  });

  it('calculates stars accurately based on target coins and hearts', () => {
    expect(calculateStars(50, 30, 3, false)).toBe(0);
    expect(calculateStars(20, 30, 2, true)).toBe(1);
    expect(calculateStars(30, 30, 1, true)).toBe(2);
    expect(calculateStars(40, 30, 2, true)).toBe(3);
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

describe('Persistence, coin wallet & Shinobi Armory upgrades', () => {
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

  it('banks run coins and unlocks next level on victory', () => {
    let save = createDefaultSave();
    save = recordRunProgress(save, 1, 42, 3, true);
    expect(save.totalCoins).toBe(42);
    expect(save.unlockedLevel).toBe(2);
    expect(save.levels[1]).toEqual({ bestCoins: 42, stars: 3, completed: true });

    const reloaded = loadSaveData();
    expect(reloaded.totalCoins).toBe(42);
    expect(reloaded.unlockedLevel).toBe(2);
  });

  it('allows buying upgrades when coins are sufficient and refuses otherwise', () => {
    let save = createDefaultSave();
    const fail = purchaseUpgrade(save, 'magnet');
    expect(fail.success).toBe(false);

    save = recordRunProgress(save, 1, 100, 2, true);
    const magDef = UPGRADES.find((u) => u.id === 'magnet')!;
    const cost = getUpgradeCost(magDef, 0);
    const ok = purchaseUpgrade(save, 'magnet');
    expect(ok.success).toBe(true);
    expect(ok.save.upgrades.magnet).toBe(1);
    expect(ok.save.totalCoins).toBe(100 - cost);

    const bonus = getUpgradeBonus('magnet', ok.save.upgrades.magnet);
    expect(bonus.magnetDuration).toBeGreaterThan(6.5);
  });

  it('returns fallback level 1 for invalid level id', () => {
    expect(getLevelConfig(999).id).toBe(1);
  });
});
