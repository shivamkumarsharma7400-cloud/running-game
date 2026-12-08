import type {
  BiomePalette,
  CharacterDefinition,
  CharacterId,
  DifficultySnapshot,
  ObstacleKind,
  UpgradeDefinition,
  UpgradeId,
  ZoneDefinition,
} from '../types/game';

export const CHARACTERS: CharacterDefinition[] = [
  {
    id: 'tanjiro',
    name: 'Tanjiro',
    subtitle: 'Sun & Water Form',
    modelPath: './models/tanjiro.glb',
  },
  {
    id: 'sasuke',
    name: 'Sasuke',
    subtitle: 'Sharingan Shinobi',
    modelPath: './models/sasuke.glb',
  },
];

export function getCharacterConfig(id: CharacterId): CharacterDefinition {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}

const BIOMES: Record<string, BiomePalette> = {
  dawn: {
    name: 'Dawn Woods',
    skyTop: '#244b48',
    skyBottom: '#a7cbb0',
    fogColor: '#8db39a',
    groundTint: '#4f3f30',
    grassTint: '#2b5b34',
    foliageTint: '#265c36',
    foliageAccent: '#397c48',
    sunColor: '#fff0c8',
    ambientColor: '#b7dcc4',
    lanternGlow: '#ffb347',
  },
  cedar: {
    name: 'Cedar Grove',
    skyTop: '#1d5669',
    skyBottom: '#9fd0ac',
    fogColor: '#86bba3',
    groundTint: '#574231',
    grassTint: '#2e6635',
    foliageTint: '#2a6c3e',
    foliageAccent: '#3c8650',
    sunColor: '#ffe7b3',
    ambientColor: '#bce0c8',
    lanternGlow: '#ffc257',
  },
  bamboo: {
    name: 'Bamboo Crossing',
    skyTop: '#164d3b',
    skyBottom: '#82cc94',
    fogColor: '#6cb37f',
    groundTint: '#453929',
    grassTint: '#236639',
    foliageTint: '#257343',
    foliageAccent: '#3b9459',
    sunColor: '#e8ffd9',
    ambientColor: '#a2e0b2',
    lanternGlow: '#ffd166',
  },
  twilight: {
    name: 'Twilight Torii',
    skyTop: '#291e47',
    skyBottom: '#c26c5d',
    fogColor: '#774c61',
    groundTint: '#3c2e2b',
    grassTint: '#234434',
    foliageTint: '#224739',
    foliageAccent: '#375c48',
    sunColor: '#ffa273',
    ambientColor: '#a884ad',
    lanternGlow: '#ff7b3b',
  },
  crimson: {
    name: 'Crimson Thicket',
    skyTop: '#472128',
    skyBottom: '#d67e49',
    fogColor: '#9d5943',
    groundTint: '#4d3528',
    grassTint: '#4f4824',
    foliageTint: '#873324',
    foliageAccent: '#b54d2b',
    sunColor: '#ffc58a',
    ambientColor: '#d49a7c',
    lanternGlow: '#ffaa44',
  },
  gorge: {
    name: 'Mist Gorge',
    skyTop: '#172b3b',
    skyBottom: '#5e8499',
    fogColor: '#4b6c80',
    groundTint: '#38383d',
    grassTint: '#224a43',
    foliageTint: '#214f47',
    foliageAccent: '#336b61',
    sunColor: '#cfe8ff',
    ambientColor: '#82a7bd',
    lanternGlow: '#52e3ff',
  },
  moonlit: {
    name: 'Moonlit Shadow',
    skyTop: '#070f24',
    skyBottom: '#1c3559',
    fogColor: '#152844',
    groundTint: '#23262e',
    grassTint: '#14322c',
    foliageTint: '#12332c',
    foliageAccent: '#1f4f45',
    sunColor: '#a8cbff',
    ambientColor: '#5477a6',
    lanternGlow: '#56d8ff',
    isNight: true,
  },
};

export const ZONES: ZoneDefinition[] = [
  { id: 1, name: 'Dawn Woods', startMeters: 0, biome: BIOMES.dawn },
  { id: 2, name: 'Cedar Grove', startMeters: 220, biome: BIOMES.cedar },
  { id: 3, name: 'Bamboo Crossing', startMeters: 520, biome: BIOMES.bamboo },
  { id: 4, name: 'Twilight Torii', startMeters: 900, biome: BIOMES.twilight },
  { id: 5, name: 'Crimson Thicket', startMeters: 1350, biome: BIOMES.crimson },
  { id: 6, name: 'Mist Gorge', startMeters: 1850, biome: BIOMES.gorge },
  { id: 7, name: 'Moonlit Shadow', startMeters: 2450, biome: BIOMES.moonlit },
];

export function getZoneAtDistance(meters: number): ZoneDefinition {
  const m = Math.max(0, meters);
  // After 3500m, cycle biomes seamlessly every 900m while keeping high intensity
  if (m >= 3500) {
    const loopIdx = Math.floor((m - 3500) / 900) % ZONES.length;
    const base = ZONES[loopIdx];
    const cycle = Math.floor((m - 3500) / (900 * ZONES.length)) + 2;
    return {
      ...base,
      id: 7 + Math.floor((m - 3500) / 900) + 1,
      name: `${base.name} ${cycle > 2 ? `Tier ${cycle}` : 'II'}`,
    };
  }

  let active = ZONES[0];
  for (const z of ZONES) {
    if (m >= z.startMeters) active = z;
  }
  return active;
}

export function getDifficultyAtDistance(meters: number): DifficultySnapshot {
  const m = Math.max(0, meters);
  const zone = getZoneAtDistance(m);

  // Smooth asymptotic speed curve: starts easy at 13.0 m/s, reaches ~22 at 1200m, caps softly around 32.5 m/s
  const t = 1 - Math.exp(-m / 1350);
  const speed = 13.0 + 19.5 * t;

  // Obstacle spacing tightens gently from 23m (very forgiving) to 12.6m (intense)
  const spawnInterval = Math.max(12.6, 23.0 - 10.4 * (1 - Math.exp(-m / 1500)));

  // Gradual obstacle unlocks
  const unlockedObstacles: ObstacleKind[] = ['log'];
  if (m >= 180) unlockedObstacles.push('branch');
  if (m >= 420) unlockedObstacles.push('boulder');
  if (m >= 780) unlockedObstacles.push('roller');
  if (m >= 1150) unlockedObstacles.push('spikes');
  if (m >= 1650) unlockedObstacles.push('chasm');

  const doubleLaneChance =
    m < 280 ? 0 : Math.min(0.72, ((m - 280) / 2400) * 0.72);
  const movingHazardChance =
    m < 780 ? 0 : Math.min(0.42, ((m - 780) / 2200) * 0.42);
  const chasmChance =
    m < 1650 ? 0 : Math.min(0.28, ((m - 1650) / 2000) * 0.28);

  const powerupChance = 0.16 + Math.min(0.1, (m / 3000) * 0.1);
  const chakraCoinChance = 0.08 + Math.min(0.26, (m / 2500) * 0.26);

  return {
    distanceMeters: m,
    zone,
    speed,
    spawnInterval,
    doubleLaneChance,
    movingHazardChance,
    chasmChance,
    powerupChance,
    chakraCoinChance,
    unlockedObstacles,
  };
}

export const UPGRADES: UpgradeDefinition[] = [
  {
    id: 'magnet',
    name: 'Chakra Magnet',
    description: 'Pulls nearby forest coins toward Tanjiro and extends Magnet Orb duration.',
    maxLevel: 5,
    baseCost: 40,
    costMultiplier: 1.75,
  },
  {
    id: 'shield',
    name: 'Water Guard',
    description: 'Begin every run with protective Water Shield charges that absorb hits.',
    maxLevel: 3,
    baseCost: 75,
    costMultiplier: 2.0,
  },
  {
    id: 'multiplier',
    name: 'Hinokami Fortune',
    description: 'Grants lucky bonus coin drops and extends 2x Scroll duration.',
    maxLevel: 5,
    baseCost: 55,
    costMultiplier: 1.8,
  },
  {
    id: 'agility',
    name: 'Gale Step',
    description: 'Sharpens lane switching speed, jump height, and mid-air responsiveness.',
    maxLevel: 5,
    baseCost: 50,
    costMultiplier: 1.7,
  },
];

export function getUpgradeCost(def: UpgradeDefinition, currentLevel: number): number {
  if (currentLevel >= def.maxLevel) return 0;
  return Math.round((def.baseCost * Math.pow(def.costMultiplier, currentLevel)) / 5) * 5;
}

export function getUpgradeBonus(id: UpgradeId, level: number): {
  magnetRadius: number;
  magnetDuration: number;
  startShields: number;
  multiplierDuration: number;
  coinBonusChance: number;
  jumpBoost: number;
  laneSpeedBoost: number;
} {
  return {
    magnetRadius: 1.9 + (id === 'magnet' ? level * 0.5 : 0),
    magnetDuration: 6.5 + (id === 'magnet' ? level * 1.5 : 0),
    startShields: id === 'shield' ? Math.max(0, level) : 0,
    multiplierDuration: 7.0 + (id === 'multiplier' ? level * 1.6 : 0),
    coinBonusChance: id === 'multiplier' ? level * 0.08 : 0,
    jumpBoost: id === 'agility' ? 1 + level * 0.035 : 1,
    laneSpeedBoost: id === 'agility' ? 1 + level * 0.08 : 1,
  };
}
