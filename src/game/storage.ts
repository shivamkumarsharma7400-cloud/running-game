import type { GameSettings, SaveData, UpgradeId } from '../types/game';
import { LEVELS, UPGRADES, getUpgradeCost } from './levels';

const STORAGE_KEY = 'shinobi_trail_save_v1';

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    totalCoins: 0,
    unlockedLevel: 1,
    selectedLevel: 1,
    levels: {},
    upgrades: {
      magnet: 0,
      shield: 0,
      multiplier: 0,
      agility: 0,
    },
    settings: {
      sfx: true,
      music: true,
      haptics: true,
      touchButtons: true,
      quality: 'high',
    },
  };
}

export function loadSaveData(): SaveData {
  const defaults = createDefaultSave();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      version: 1,
      totalCoins: typeof parsed.totalCoins === 'number' && parsed.totalCoins >= 0 ? Math.floor(parsed.totalCoins) : 0,
      unlockedLevel:
        typeof parsed.unlockedLevel === 'number'
          ? Math.max(1, Math.min(LEVELS.length, Math.floor(parsed.unlockedLevel)))
          : 1,
      selectedLevel:
        typeof parsed.selectedLevel === 'number'
          ? Math.max(1, Math.min(LEVELS.length, Math.floor(parsed.selectedLevel)))
          : 1,
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
      upgrades: {
        magnet: parsed.upgrades?.magnet ?? 0,
        shield: parsed.upgrades?.shield ?? 0,
        multiplier: parsed.upgrades?.multiplier ?? 0,
        agility: parsed.upgrades?.agility ?? 0,
      },
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in private WebViews
  }
}

export function recordRunProgress(
  save: SaveData,
  levelId: number,
  coinsEarned: number,
  starsEarned: number,
  victory: boolean
): SaveData {
  const prev = save.levels[levelId] ?? { bestCoins: 0, stars: 0, completed: false };
  const nextUnlocked =
    victory && levelId >= save.unlockedLevel
      ? Math.min(LEVELS.length, levelId + 1)
      : save.unlockedLevel;

  const updated: SaveData = {
    ...save,
    totalCoins: save.totalCoins + Math.max(0, Math.floor(coinsEarned)),
    unlockedLevel: nextUnlocked,
    levels: {
      ...save.levels,
      [levelId]: {
        bestCoins: Math.max(prev.bestCoins, coinsEarned),
        stars: Math.max(prev.stars, starsEarned),
        completed: prev.completed || victory,
      },
    },
  };
  persistSaveData(updated);
  return updated;
}

export function purchaseUpgrade(save: SaveData, id: UpgradeId): {
  success: boolean;
  save: SaveData;
} {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) return { success: false, save };
  const currentLvl = save.upgrades[id] ?? 0;
  if (currentLvl >= def.maxLevel) return { success: false, save };
  const cost = getUpgradeCost(def, currentLvl);
  if (save.totalCoins < cost) return { success: false, save };

  const updated: SaveData = {
    ...save,
    totalCoins: save.totalCoins - cost,
    upgrades: {
      ...save.upgrades,
      [id]: currentLvl + 1,
    },
  };
  persistSaveData(updated);
  return { success: true, save: updated };
}

export function updateSettings(save: SaveData, settings: Partial<GameSettings>): SaveData {
  const updated: SaveData = {
    ...save,
    settings: {
      ...save.settings,
      ...settings,
    },
  };
  persistSaveData(updated);
  return updated;
}
