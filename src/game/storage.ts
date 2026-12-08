import type { CharacterId, GameSettings, SaveData, UpgradeId } from '../types/game';
import { UPGRADES, getUpgradeCost } from './levels';

const STORAGE_KEY = 'shinobi_trail_save_v2';

export function createDefaultSave(): SaveData {
  return {
    version: 2,
    selectedCharacter: 'tanjiro',
    totalCoins: 0,
    bestDistance: 0,
    bestRunCoins: 0,
    highestZone: 1,
    totalRuns: 0,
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
      touchButtons: false, // Clean full-screen swipes by default; optional touch buttons in Settings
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
      version: 2,
      selectedCharacter: parsed.selectedCharacter === 'sasuke' ? 'sasuke' : 'tanjiro',
      totalCoins:
        typeof parsed.totalCoins === 'number' && parsed.totalCoins >= 0
          ? Math.floor(parsed.totalCoins)
          : 0,
      bestDistance:
        typeof parsed.bestDistance === 'number' && parsed.bestDistance >= 0
          ? Math.floor(parsed.bestDistance)
          : 0,
      bestRunCoins:
        typeof parsed.bestRunCoins === 'number' && parsed.bestRunCoins >= 0
          ? Math.floor(parsed.bestRunCoins)
          : 0,
      highestZone:
        typeof parsed.highestZone === 'number' && parsed.highestZone >= 1
          ? Math.floor(parsed.highestZone)
          : 1,
      totalRuns:
        typeof parsed.totalRuns === 'number' && parsed.totalRuns >= 0
          ? Math.floor(parsed.totalRuns)
          : 0,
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
    // Ignore storage quota errors in restricted WebViews
  }
}

export function recordInfiniteRun(
  save: SaveData,
  coinsEarned: number,
  distanceMeters: number,
  zoneId: number
): { save: SaveData; isNewRecord: boolean } {
  const cleanCoins = Math.max(0, Math.floor(coinsEarned));
  const cleanDist = Math.max(0, Math.floor(distanceMeters));
  const isNewRecord = cleanDist > save.bestDistance;

  const updated: SaveData = {
    ...save,
    totalCoins: save.totalCoins + cleanCoins,
    bestDistance: Math.max(save.bestDistance, cleanDist),
    bestRunCoins: Math.max(save.bestRunCoins, cleanCoins),
    highestZone: Math.max(save.highestZone, zoneId),
    totalRuns: save.totalRuns + 1,
  };
  persistSaveData(updated);
  return { save: updated, isNewRecord };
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

export function setSelectedCharacter(save: SaveData, characterId: CharacterId): SaveData {
  const updated: SaveData = {
    ...save,
    selectedCharacter: characterId,
  };
  persistSaveData(updated);
  return updated;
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
