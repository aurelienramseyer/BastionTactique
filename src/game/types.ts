import { Language } from './i18n';

export type GameMode = 'TITLE' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'DEFEAT';

export type Faction = 'player' | 'enemyA' | 'enemyB' | 'neutral';

export type TowerType = 'normal' | 'fortress' | 'factory';

export type ResourceKind = 'gold' | 'silver';

export type UpgradeKey = 'production' | 'defense' | 'speed' | 'artillery';

export interface UpgradeState {
  production: number; // 1..5
  defense: number;    // 1..5
  speed: number;      // 1..5
  artillery: number;  // 1..5
}

export interface SaveData {
  unlockedLevel: number;           // 1..N
  starsByLevel: Record<number, number>; // 1..3
  bestTimeByLevel: Record<number, number>; // seconds
  gold: number;
  upgrades: UpgradeState;
  muted: boolean;
  language: Language;
}

export interface ThemePalette {
  name: string;
  bgBase: string;
  bgAccent: string;
  contour: string;
  water: string;
  waterEdge: string;
  tree: string;
  treeDark: string;
  stone: string;
  road: string;
  roadBorder: string;
}

export interface TowerDef {
  id: string;
  x: number; // 0..1000
  y: number; // 0..600
  faction: Faction;
  type: TowerType;
  level: 1 | 2 | 3;
  troops: number;
}

export interface ResourceNodeDef {
  id: string;
  x: number;
  y: number;
  kind: ResourceKind;
  charges: number;
  bonus?: number; // troop value added to tower per pickup (default: 8 gold / 4 silver)
}

export interface ResourceNode {
  id: string;
  x: number;
  y: number;
  kind: ResourceKind;
  charges: number;
  maxCharges: number;
  bonus: number;
  radius: number;
  pulsePhase: number;
  hitFlash: number;
}

export interface MineDef {
  id: string;
  x: number;
  y: number;
  triggerRadius?: number;
}

export interface MinefieldDef {
  id: string;
  cx: number;
  cy: number;
  count: number;
  spreadX: number;
  spreadY: number;
  triggerRadius?: number;
}

export interface Mine {
  id: string;
  x: number;
  y: number;
  triggerRadius: number;
  armed: boolean;
  detonatedAt: number;
}

export interface DecorProp {
  kind: 'tree' | 'rock' | 'bush' | 'monolith';
  x: number;
  y: number;
  scale: number;
  rot: number;
}

export interface WaterZone {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  innerRx?: number; // optional dry island cutout for moat rings around special towers
  innerRy?: number;
  // Optional meandering river centerline (overrides ellipse shape for realistic flowing rivers)
  path?: { x: number; y: number }[];
  width?: number;   // full channel width in world pixels
}

export interface BridgeProp {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

export interface BuildableBridge {
  key: string;
  idA: string;
  idB: string;
  tStart: number;
  tEnd: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fromA: number;
  fromB: number;
  segmentsBuilt: number;
  totalSegments: number;
  complete: boolean;
  builtFlash: number;
  lastBuiltSide?: 'A' | 'B';
}

export interface AiConfig {
  enemyA?: {
    thinkInterval: number; // seconds between decisions
    aggressiveness: number; // 0.3..1.0
    upgradeChance: number;  // 0..1
    productionMult: number; // 0.7..1.25
    startingDelay: number;  // seconds before first attack
  };
  enemyB?: {
    thinkInterval: number;
    aggressiveness: number;
    upgradeChance: number;
    productionMult: number;
    startingDelay: number;
  };
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  localizedNames?: Record<'fr' | 'de' | 'en', string>;
  localizedSubtitles?: Record<'fr' | 'de' | 'en', string>;
  theme: ThemePalette;
  parTime: number; // seconds for 3 stars
  goldReward: number;
  towers: TowerDef[];
  nodes?: ResourceNodeDef[];
  mines?: MineDef[];
  minefields?: MinefieldDef[];
  water?: WaterZone[];
  bridges?: BridgeProp[];
  requiresBridges?: boolean;
  decor?: DecorProp[];
  ai: AiConfig;
}

export interface Tower {
  id: string;
  x: number;
  y: number;
  faction: Faction;
  type: TowerType;
  level: 1 | 2 | 3;
  troops: number;
  radius: number;
  // Simulation timers & animation state
  spawnAccum: number;
  buildReserve: number; // newly built units waiting to deploy along outgoing lanes
  pendingTier: UnitTier; // next scheduled unit tier being built
  dispatchCooldown: number;
  turretAngle: number;
  turretCooldown: number;
  turretCharge: number; // 0..1 windup telegraph
  turretTargetX: number;
  turretTargetY: number;
  hitFlash: number;     // 0..1
  captureFlash: number; // 0..1
  upgradeFlash: number; // 0..1
  aiWindup: number;     // 0..1 pulse before AI opens lane
  squash: number;       // >0 vertical squash, <0 vertical stretch
  squashVel: number;
  pulsePhase: number;
}

export interface Lane {
  id: string;
  fromId: string;
  toId: string;
  toKind: 'tower' | 'node';
  faction: Faction;
  dispatchTimer: number;
  createdAt: number;
  flash: number;
  // Slight organic curve offset for bidirectional lanes
  curveOffset: number;
}

export type UnitTier = 1 | 2 | 3 | 4 | 5;

export interface UnitTierInfo {
  tier: UnitTier;
  name: string;
  shortName: string;
  cost: number;
  towerImpact: number;
  hp: number;
  speed: number;
  hitRadius: number;
  size: number;
  unlockHint: string;
}

export const UNIT_TIER_META: Record<UnitTier, UnitTierInfo> = {
  1: {
    tier: 1,
    name: 'Soldat',
    shortName: 'Soldat',
    cost: 1,
    towerImpact: 1,
    hp: 1,
    speed: 112,
    hitRadius: 12.5,
    size: 8.5,
    unlockHint: 'Tour Niv. 1',
  },
  2: {
    tier: 2,
    name: 'Soldat fort',
    shortName: 'Fort',
    cost: 2,
    towerImpact: 1,
    hp: 2.4,
    speed: 105,
    hitRadius: 14.5,
    size: 10.6,
    unlockHint: 'Tour Niv. 1–2',
  },
  3: {
    tier: 3,
    name: 'Voiture',
    shortName: 'Voiture',
    cost: 3,
    towerImpact: 2,
    hp: 3.6,
    speed: 138,
    hitRadius: 16.5,
    size: 12.6,
    unlockHint: 'Niv. 2 / Rapide',
  },
  4: {
    tier: 4,
    name: 'Char',
    shortName: 'Char',
    cost: 5,
    towerImpact: 2,
    hp: 6.4,
    speed: 86,
    hitRadius: 19.5,
    size: 15,
    unlockHint: 'Niv. 3 / Bastion',
  },
  5: {
    tier: 5,
    name: 'Char fort',
    shortName: 'Char fort',
    cost: 8,
    towerImpact: 2,
    hp: 11,
    speed: 74,
    hitRadius: 23,
    size: 18,
    unlockHint: 'Tour Niv. 3',
  },
};

export interface Unit {
  id: number;
  faction: Faction;
  fromId: string;
  toId: string;
  laneId: string;
  toKind: 'tower' | 'node';
  carrying: ResourceKind | null;
  carryingPlank?: boolean;
  buildingBridgeKey?: string | null;
  returning: boolean;
  tier: UnitTier;
  cost: number;
  t: number;        // 0..1 along path
  speed: number;    // units/sec in world pixels
  length: number;   // total curve length
  lateral: number;  // tiny offset so marching units form crisp squads
  bobPhase: number;
  x: number;
  y: number;
  angle: number;
  curveOffset: number;
  hp: number;
  maxHp: number;
  isHeavy: boolean;
  flash: number;
  fireCooldown: number;
  turretAngle: number;
  muzzleFlash: number;
  relayCount?: number;
}

export interface Projectile {
  id: number;
  faction: Faction;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  t: number; // 0..1
  duration: number;
  arcHeight: number;
  damage: number;
  splashRadius: number;
  targetUnitId: number | null;
  kind?: 'artillery' | 'tank';
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'triangle' | 'ring' | 'square' | 'spark';
  rot: number;
  vRot: number;
  gravity: number;
}

export interface FloatingPop {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface HudSnapshot {
  mode: GameMode;
  levelId: number;
  levelName: string;
  levelSubtitle: string;
  totalLevels: number;
  elapsedTime: number;
  parTime: number;
  playerTowers: number;
  enemyTowers: number;
  neutralTowers: number;
  totalTowers: number;
  playerTroops: number;
  enemyATroops: number;
  enemyBTroops: number;
  playerShare: number; // 0..1
  enemyAShare: number; // 0..1
  enemyBShare: number; // 0..1
  gold: number;
  lastRewardGold: number;
  lastStars: number;
  upgrades: UpgradeState;
  unlockedLevel: number;
  starsByLevel: Record<number, number>;
  bestTimeByLevel: Record<number, number>;
  muted: boolean;
  language: Language;
  upgradeableCount: number;
  selectedTowerId: string | null;
  selectedTowerCanUpgrade: boolean;
  selectedTowerCost: number;
  selectedTowerLevel: number;
  selectedTowerType: TowerType | null;
  capturesCount: number;
  lossesCount: number;
}

export const WORLD_W = 1000;
export const WORLD_H = 600;

export const MAX_UPGRADE_LEVEL = 10000;
export const UPGRADE_CURVE_K = 4;
export const UPGRADE_LOG_WEIGHT = 0.075;
export const UPGRADE_LOG_SCALE = 10;

// Unbounded progression: closely matches n/(n+4) for levels 1..15, then grows
// logarithmically without cap (~+100% around level 900 for Fortifications 0.75).
export function getAsymptoticBonus(level: number, base: number, k = UPGRADE_CURVE_K): number {
  const n = Math.max(0, Math.floor(level) - 1);
  if (n === 0) return 0;
  return base * (n / (n + k) + UPGRADE_LOG_WEIGHT * Math.log(1 + n / UPGRADE_LOG_SCALE));
}

export function formatUpgradePercent(fraction: number): string {
  const pct = Math.round(fraction * 1000) / 10;
  return `+${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

export const UPGRADE_META: Record<
  UpgradeKey,
  {
    label: string;
    shortDesc: string;
    baseCost: number;
    costGrowth: number;
    primaryCap: number;
    secondaryCap: number;
    effectLabel: (lvl: number) => string;
  }
> = {
  production: {
    label: 'Recrutement',
    shortDesc: 'Vitesse de génération des unités',
    baseCost: 50,
    costGrowth: 1.28,
    primaryCap: 0.7, // reference scale (~+93.4% at level 900, unbounded)
    secondaryCap: 0.45, // reference scale for dispatch cadence
    effectLabel: (lvl) => formatUpgradePercent(getAsymptoticBonus(lvl, 0.7)),
  },
  defense: {
    label: 'Fortifications',
    shortDesc: 'Résistance de toutes vos tours',
    baseCost: 55,
    costGrowth: 1.28,
    primaryCap: 0.75, // reference scale (+100.0% at level 900, unbounded)
    secondaryCap: 0,
    effectLabel: (lvl) => formatUpgradePercent(getAsymptoticBonus(lvl, 0.75)),
  },
  speed: {
    label: 'Marche Rapide',
    shortDesc: 'Déplacement des escouades',
    baseCost: 45,
    costGrowth: 1.28,
    primaryCap: 0.6, // reference scale (~+80.0% at level 900, unbounded)
    secondaryCap: 0,
    effectLabel: (lvl) => formatUpgradePercent(getAsymptoticBonus(lvl, 0.6)),
  },
  artillery: {
    label: 'Artillerie',
    shortDesc: 'Cadence & portée des bastions',
    baseCost: 60,
    costGrowth: 1.28,
    primaryCap: 0.85, // reference scale (~+113.4% at level 900, unbounded)
    secondaryCap: 0.45, // reference scale for artillery range
    effectLabel: (lvl) => formatUpgradePercent(getAsymptoticBonus(lvl, 0.85)),
  },
};

export function getUpgradeBonus(
  key: UpgradeKey,
  level: number
): { primary: number; secondary: number } {
  const meta = UPGRADE_META[key];
  return {
    primary: getAsymptoticBonus(level, meta.primaryCap),
    secondary: getAsymptoticBonus(level, meta.secondaryCap),
  };
}

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number {
  const meta = UPGRADE_META[key];
  if (currentLevel >= MAX_UPGRADE_LEVEL) return 0;
  const n = Math.max(0, Math.floor(currentLevel) - 1);
  // Matches early costs (L1: 50, L2: 65, L3: 80 for baseCost 50) then grows logarithmically
  const raw = meta.baseCost * (1 + 3.5 * Math.log(1 + 0.1 * n));
  return Math.max(5, Math.round(raw / 5) * 5);
}

export function getTowerUpgradeCost(level: 1 | 2 | 3): number {
  if (level === 1) return 14;
  if (level === 2) return 28;
  return 0;
}

export const MAX_TOWER_TROOPS = 50;

export function getTowerMaxTroops(_type: TowerType, _level: 1 | 2 | 3): number {
  return MAX_TOWER_TROOPS;
}

export function getTowerMaxLanes(level: 1 | 2 | 3): number {
  return level; // 1 lane at lvl 1, 2 at lvl 2, 3 at lvl 3
}

export function getFactionPalette(faction: Faction) {
  switch (faction) {
    case 'player':
      return {
        primary: '#2563EB',
        deep: '#1E40AF',
        light: '#60A5FA',
        tint: '#DBEAFE',
        ring: '#3B82F6',
        text: '#FFFFFF',
        name: 'Vous',
      };
    case 'enemyA':
      return {
        primary: '#DC2626',
        deep: '#991B1B',
        light: '#F87171',
        tint: '#FEE2E2',
        ring: '#EF4444',
        text: '#FFFFFF',
        name: 'Carmin',
      };
    case 'enemyB':
      return {
        primary: '#D97706',
        deep: '#92400E',
        light: '#FBBF24',
        tint: '#FEF3C7',
        ring: '#F59E0B',
        text: '#FFFFFF',
        name: 'Ambre',
      };
    default:
      return {
        primary: '#64748B',
        deep: '#475569',
        light: '#94A3B8',
        tint: '#E2E8F0',
        ring: '#94A3B8',
        text: '#1E293B',
        name: 'Neutre',
      };
  }
}
