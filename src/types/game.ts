export type GameScreen = 'loading' | 'lobby' | 'playing' | 'paused' | 'result';

export type CharacterId = 'tanjiro' | 'sasuke';

export interface CharacterDefinition {
  id: CharacterId;
  name: string;
  subtitle: string;
  modelPath: string;
}

export type CharacterAnimState = 'Idle' | 'Run' | 'Jump' | 'Slide' | 'Victory';

export type ObstacleKind =
  | 'log'      // Fallen log -> jump over or switch lane
  | 'branch'   // High overhanging beam -> slide under or switch lane
  | 'boulder'  // Tall mossy boulder -> switch lane
  | 'roller'   // Moving rolling spiked trap across lanes
  | 'spikes'   // Root spike cluster -> jump or switch lane
  | 'chasm';   // Full-width broken bridge gap -> jump!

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
  foliageAccent: string;
  sunColor: string;
  ambientColor: string;
  lanternGlow: string;
  isNight?: boolean;
}

export interface ZoneDefinition {
  id: number;
  name: string;
  startMeters: number;
  biome: BiomePalette;
}

export interface DifficultySnapshot {
  distanceMeters: number;
  zone: ZoneDefinition;
  speed: number;
  spawnInterval: number;
  doubleLaneChance: number;
  movingHazardChance: number;
  chasmChance: number;
  powerupChance: number;
  chakraCoinChance: number;
  unlockedObstacles: ObstacleKind[];
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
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
  selectedCharacter: CharacterId;
  totalCoins: number;
  bestDistance: number;
  bestRunCoins: number;
  highestZone: number;
  totalRuns: number;
  upgrades: Record<UpgradeId, number>;
  settings: GameSettings;
}

export interface RunSummary {
  coinsCollected: number;
  bonusCoins: number;
  totalCoinsNow: number;
  distanceMeters: number;
  bestDistance: number;
  isNewRecord: boolean;
  zoneReached: ZoneDefinition;
  reason: string;
}

export interface ActivePowerups {
  magnetRemaining: number;
  shieldCharges: number;
  multiplierRemaining: number;
}
