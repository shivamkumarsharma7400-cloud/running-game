export type GameScreen = 'loading' | 'lobby' | 'playing' | 'paused' | 'result';

export type CharacterAnimState = 'Idle' | 'Run' | 'Jump' | 'Slide' | 'Victory';

export type ObstacleKind =
  | 'log'      // Low fallen log -> jump over or switch lane
  | 'branch'   // High overhanging branch / torii beam -> slide under or switch lane
  | 'boulder'  // Tall mossy boulder -> must switch lane
  | 'roller'   // Moving spiked rolling log across lanes
  | 'spikes'   // Root spike cluster -> jump or switch lane
  | 'chasm';   // Full-width broken bridge gap -> must jump!

export type PowerupKind = 'magnet' | 'shield' | 'multiplier';

export type UpgradeId = 'magnet' | 'shield' | 'multiplier' | 'agility';

export interface BiomePalette {
  name: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  groundTint: string;
  grassTint: string;
  foliageTint: string;
  sunColor: string;
  ambientColor: string;
  lanternGlow: string;
  isNight?: boolean;
}

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  biome: BiomePalette;
  targetCoins: number;
  distanceMeters: number;
  baseSpeed: number;
  maxSpeed: number;
  spawnInterval: number; // meters between hazard rows
  doubleLaneChance: number;
  movingHazardChance: number;
  chasmChance: number;
  powerupChance: number;
  chakraCoinChance: number;
  unlockedObstacles: ObstacleKind[];
  tutorialHint?: string;
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  icon: string;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
}

export interface LevelProgress {
  bestCoins: number;
  stars: number; // 0..3
  completed: boolean;
}

export interface GameSettings {
  sfx: boolean;
  music: boolean;
  haptics: boolean;
  touchButtons: boolean;
  quality: 'high' | 'balanced';
}

export interface SaveData {
  version: number;
  totalCoins: number;
  unlockedLevel: number;
  selectedLevel: number;
  levels: Record<number, LevelProgress>;
  upgrades: Record<UpgradeId, number>;
  settings: GameSettings;
}

export interface RunSummary {
  levelId: number;
  levelName: string;
  victory: boolean;
  targetMet: boolean;
  coinsCollected: number;
  bonusCoins: number;
  totalCoinsNow: number;
  distanceMeters: number;
  targetDistance: number;
  starsEarned: number;
  heartsRemaining: number;
  reason: string;
}

export interface ActivePowerups {
  magnetRemaining: number;
  shieldCharges: number;
  multiplierRemaining: number;
}
