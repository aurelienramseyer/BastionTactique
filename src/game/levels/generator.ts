import {
  BridgeProp,
  DecorProp,
  LevelDef,
  MineDef,
  MinefieldDef,
  ResourceNodeDef,
  TowerDef,
  TowerType,
  WaterZone,
} from '../types';
import { THEME_LIST } from './themes';

type Archetype =
  | 'twin_bridge'
  | 'crossroads'
  | 'triad'
  | 'siege'
  | 'archipelago'
  | 'corridor'
  | 'river_split'
  | 'river_island_neutral'
  | 'river_player_moat'
  | 'river_enemy_moat'
  | 'river_dual_moat';

// Fast deterministic PRNG (Mulberry32) so every level ID is identical on every device
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function round(v: number): number {
  return Math.round(v);
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function buildRiverPath(
  baseX: number,
  amp: number,
  freq: number,
  phase: number,
  skew = 0
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  const yMin = -320;
  const yMax = 920;
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = yMin + (yMax - yMin) * t;
    const x = baseX + Math.sin(t * Math.PI * 2 * freq + phase) * amp + ((y - 300) / 600) * skew;
    pts.push({ x: round(x), y: round(y) });
  }
  return pts;
}

function buildForkedArmPath(
  centerX: number,
  side: -1 | 1,
  bulge: number
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  const yMin = -320;
  const yMax = 920;
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = yMin + (yMax - yMin) * t;
    const dy = (y - 300) / 145;
    const split = Math.exp(-dy * dy); // smooth Gaussian split around island center (500, 300)
    const gentleMeander = Math.sin(t * Math.PI * 2 * 1.1) * 14 * (1 - split * 0.85);
    const x = centerX + side * bulge * split + gentleMeander;
    pts.push({ x: round(x), y: round(y) });
  }
  return pts;
}

function isPointInWaterZones(x: number, y: number, zones: WaterZone[], pad = 0): boolean {
  for (const w of zones) {
    if (w.path && w.path.length >= 2 && w.width) {
      const half = w.width * 0.5 + pad;
      for (let i = 0; i < w.path.length - 1; i++) {
        if (distToSegment(x, y, w.path[i].x, w.path[i].y, w.path[i + 1].x, w.path[i + 1].y) <= half) {
          return true;
        }
      }
      continue;
    }
    const dx = x - w.x;
    const dy = y - w.y;
    const cos = Math.cos(-w.rot);
    const sin = Math.sin(-w.rot);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const rx = w.rx + pad;
    const ry = w.ry + pad;
    if ((lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1) {
      if (w.innerRx && w.innerRy) {
        const irx = Math.max(8, w.innerRx - pad);
        const iry = Math.max(8, w.innerRy - pad);
        if ((lx * lx) / (irx * irx) + (ly * ly) / (iry * iry) < 1) {
          continue;
        }
      }
      return true;
    }
  }
  return false;
}

const FR_PREFIX = [
  'Bastion',
  'Fort',
  'Col',
  'Val',
  'Pont',
  'Citadelle',
  'Crête',
  'Plaine',
  'Gué',
  'Tour',
  'Rempart',
  'Passage',
] as const;

const FR_SUFFIX = [
  'du Nord',
  'des Vents',
  'd’Orage',
  'de Craie',
  'de Pierre',
  'd’Émeraude',
  'd’Ocre',
  'du Levant',
  'du Midi',
  'des Brumes',
  'd’Argent',
  'du Roi',
] as const;

const DE_PREFIX = [
  'Bastion',
  'Festung',
  'Pass',
  'Tal',
  'Brücke',
  'Zitadelle',
  'Kamm',
  'Ebene',
  'Furt',
  'Wacht',
  'Wall',
  'Tor',
] as const;

const DE_SUFFIX = [
  'des Nordens',
  'der Winde',
  'des Sturms',
  'aus Kreide',
  'aus Stein',
  'von Smaragd',
  'von Ocker',
  'des Ostens',
  'des Südens',
  'im Nebel',
  'von Silber',
  'der Krone',
] as const;

const EN_PREFIX = [
  'Bastion',
  'Keep',
  'Pass',
  'Vale',
  'Bridge',
  'Citadel',
  'Ridge',
  'Plain',
  'Ford',
  'Watch',
  'Rampart',
  'Gate',
] as const;

const EN_SUFFIX = [
  'North',
  'of Winds',
  'of Storms',
  'of Chalk',
  'of Stone',
  'Emerald',
  'of Ochre',
  'Dawn',
  'South',
  'of Mists',
  'Silver',
  'Crown',
] as const;

const ARCHETYPE_SUBTITLES: Record<Archetype, Record<'fr' | 'de' | 'en', string>> = {
  twin_bridge: {
    fr: 'Contrôlez les deux passages sur la rivière et sécurisez l’or.',
    de: 'Sichere beide Flussübergänge und sammle das Gold.',
    en: 'Hold both river crossings and claim the gold caches.',
  },
  crossroads: {
    fr: 'Verrouillez le carrefour central pour dominer toutes les lignes.',
    de: 'Kontrolliere das Zentrum, um alle Linien zu beherrschen.',
    en: 'Lock down the central crossroads to command every lane.',
  },
  triad: {
    fr: 'Deux factions rivales se disputent les tours neutres et les mines.',
    de: 'Zwei rivalisierende Fraktionen kämpfen um Türme und Minen.',
    en: 'Two rival factions contest neutral towers and minefields.',
  },
  siege: {
    fr: 'Encerclez les bastions fortifiés tout en évitant les mines cachées.',
    de: 'Umzingele die Festungen und meide versteckte Minen.',
    en: 'Encircle the enemy strongholds while dodging hidden mines.',
  },
  archipelago: {
    fr: 'Prenez l’îlot central et coupez les renforts adverses.',
    de: 'Erobere die Mittelinsel und trenne den Nachschub ab.',
    en: 'Seize the central island and cut enemy reinforcement lanes.',
  },
  corridor: {
    fr: 'Affrontement symétrique rapide autour des réserves d’or et d’argent.',
    de: 'Schnelles symmetrisches Duell um Gold- und Silbervorräte.',
    en: 'Fast mirrored clash around gold and silver supply caches.',
  },
  river_split: {
    fr: 'Bâtissez vos ponts sur la rivière pour lancer l’assaut sur la rive opposée.',
    de: 'Baue Brücken über den Fluss, um das andere Ufer anzugreifen.',
    en: 'Build bridges across the river to assault the far bank.',
  },
  river_island_neutral: {
    fr: 'Reliez l’îlot central par un pont pour conquérir la tour fortifiée.',
    de: 'Verbinde die Mittelinsel per Brücke und erobere den Spezialturm.',
    en: 'Bridge to the central island to capture its special tower.',
  },
  river_player_moat: {
    fr: 'Votre tour spéciale est isolée par les eaux : reliez-la par un pont.',
    de: 'Dein Spezialturm liegt auf einer Insel – verbinde ihn per Brücke.',
    en: 'Your special tower sits on a moated island—bridge it to connect.',
  },
  river_enemy_moat: {
    fr: 'Le bastion adverse est encerclé d’eau : franchissez la rivière et les douves.',
    de: 'Die feindliche Festung liegt im Wasser – baue Brücken für den Sturm.',
    en: 'The rival stronghold is moated—bridge the river and moat to siege it.',
  },
  river_dual_moat: {
    fr: 'Chaque camp possède un îlot fortifié relié uniquement par pont.',
    de: 'Beide Lager halten eine befestigte Insel, nur über Brücken erreichbar.',
    en: 'Each side guards a moated island tower reachable only by bridge.',
  },
};

function canPlace(
  x: number,
  y: number,
  existing: { x: number; y: number }[],
  minDist: number
): boolean {
  for (const item of existing) {
    if (Math.hypot(x - item.x, y - item.y) < minDist) return false;
  }
  return true;
}

function buildSafeDecor(
  rng: () => number,
  towers: TowerDef[],
  nodes: ResourceNodeDef[],
  water: WaterZone[]
): DecorProp[] {
  const obstacles = [...towers, ...nodes];
  const decor: DecorProp[] = [];
  const kinds: DecorProp['kind'][] = ['tree', 'tree', 'rock', 'bush', 'monolith'];

  for (let i = 0; i < 24 && decor.length < 6; i++) {
    const edge = i % 4;
    const x =
      edge === 0
        ? randRange(rng, 70, 105)
        : edge === 1
          ? randRange(rng, 895, 935)
          : randRange(rng, 140, 860);
    const y =
      edge === 2
        ? randRange(rng, 68, 96)
        : edge === 3
          ? randRange(rng, 508, 535)
          : randRange(rng, 100, 500);
    if (!canPlace(x, y, obstacles, 78)) continue;
    if (!canPlace(x, y, decor, 64)) continue;
    if (water.length > 0 && isPointInWaterZones(x, y, water, 18)) continue;
    decor.push({
      kind: pick(rng, kinds),
      x: round(x),
      y: round(y),
      scale: Math.round(randRange(rng, 0.78, 1.1) * 100) / 100,
      rot: Math.round(randRange(rng, 0, Math.PI * 2) * 100) / 100,
    });
  }
  return decor;
}

function maybeMirrorType(rng: () => number): TowerType {
  const v = rng();
  if (v < 0.32) return 'factory';
  if (v < 0.58) return 'fortress';
  return 'normal';
}

const DRY_ARCHETYPES: Archetype[] = [
  'twin_bridge',
  'crossroads',
  'triad',
  'siege',
  'archipelago',
  'corridor',
];

const LAND_ONLY_ARCHETYPES: Archetype[] = ['crossroads', 'triad', 'corridor'];

const RIVER_ARCHETYPES: Archetype[] = [
  'river_split',
  'river_island_neutral',
  'river_player_moat',
  'river_enemy_moat',
  'river_dual_moat',
];

export function generateLevel(id: number): LevelDef {
  // Deterministic seed tied strictly to level ID
  const rng = createRng(id * 2654435761 + 97531);
  const theme = THEME_LIST[(id - 1) % THEME_LIST.length];

  // Levels 1..10: strictly no rivers or water zones.
  // Levels 11..20 inclusive: 100% river/moat levels with buildable bridges.
  // Levels 21+: ~48% deterministic mix of river/moat levels and classic dry levels.
  const useRiver =
    id >= 11 && id <= 20
      ? true
      : id > 20
        ? ((id * 17 + Math.floor(rng() * 100)) % 100) < 48
        : false;

  const archetype = useRiver
    ? id >= 11 && id <= 20
      ? RIVER_ARCHETYPES[(id - 11) % RIVER_ARCHETYPES.length]
      : pick(rng, RIVER_ARCHETYPES)
    : id <= 10
      ? LAND_ONLY_ARCHETYPES[(id - 9 + Math.floor(rng() * 2)) % LAND_ONLY_ARCHETYPES.length]
      : DRY_ARCHETYPES[(id - 9 + Math.floor(rng() * 2)) % DRY_ARCHETYPES.length];

  // Rhythmic flat-ish difficulty curve: gentle oscillation every 5 levels for variety
  const cycleWave = ((id % 5) - 2) * 0.02; // -0.04 .. +0.04
  const isBossMilestone = id % 10 === 0;
  const thinkBase = isBossMilestone ? 1.55 : 1.72 - cycleWave * 1.6;
  const prodMult = Math.round((isBossMilestone ? 1.08 : 1.02 + cycleWave) * 100) / 100;

  const pIdx = useRiver ? (rng() > 0.5 ? 4 : 8) : Math.floor(rng() * FR_PREFIX.length);
  const sIdx = (id * 3 + Math.floor(rng() * FR_SUFFIX.length)) % FR_SUFFIX.length;
  const localizedNames = {
    fr: `${FR_PREFIX[pIdx]} ${FR_SUFFIX[sIdx]}`,
    de: `${DE_PREFIX[pIdx]} ${DE_SUFFIX[sIdx]}`,
    en: `${EN_PREFIX[pIdx]} ${EN_SUFFIX[sIdx]}`,
  };
  const localizedSubtitles = ARCHETYPE_SUBTITLES[archetype];

  const towers: TowerDef[] = [];
  const nodes: ResourceNodeDef[] = [];
  const mines: MineDef[] = [];
  const minefields: MinefieldDef[] = [];
  let water: WaterZone[] | undefined;
  let bridges: BridgeProp[] | undefined;
  let requiresBridges: boolean | undefined;

  const pushTower = (t: TowerDef) => {
    if (canPlace(t.x, t.y, towers, 108)) {
      towers.push(t);
    }
  };

  const pushNode = (x: number, y: number, kind: 'gold' | 'silver') => {
    if (!canPlace(x, y, towers, 70)) return;
    if (!canPlace(x, y, nodes, 68)) return;
    if (water && isPointInWaterZones(x, y, water, 18)) return;
    nodes.push({
      id: `r${nodes.length + 1}`,
      x: round(x),
      y: round(y),
      kind,
      charges: kind === 'gold' ? 3 : 4,
      bonus: kind === 'gold' ? 8 : 4,
    });
  };

  const pushMine = (x: number, y: number) => {
    if (!canPlace(x, y, towers, 62)) return;
    if (!canPlace(x, y, nodes, 46)) return;
    if (!canPlace(x, y, mines, 44)) return;
    if (water && isPointInWaterZones(x, y, water, 10)) return;
    mines.push({
      id: `m${mines.length + 1}`,
      x: round(x),
      y: round(y),
      triggerRadius: 19,
    });
  };

  const pushMinefield = (cx: number, cy: number, count: number, spreadX: number, spreadY: number) => {
    if (!canPlace(cx, cy, towers, 68)) return;
    if (water && isPointInWaterZones(cx, cy, water, 16)) return;
    minefields.push({
      id: `mf${minefields.length + 1}`,
      cx: round(cx),
      cy: round(cy),
      count,
      spreadX,
      spreadY,
      triggerRadius: 18,
    });
  };

  const jitterY = () => randRange(rng, -24, 24);
  const jitterX = () => randRange(rng, -18, 18);

  const hasEnemyB =
    archetype === 'triad' ||
    (isBossMilestone && id >= 20) ||
    (id % 4 === 0 && !useRiver && archetype !== 'twin_bridge');

  if (archetype === 'river_split') {
    requiresBridges = true;
    const phase = randRange(rng, 0, Math.PI * 2);
    const skew = randRange(rng, -34, 34);
    water = [
      {
        x: 500,
        y: 300,
        rx: 32,
        ry: 620,
        rot: 0,
        path: buildRiverPath(500, 26, 1.35, phase, skew),
        width: 62,
      },
    ];
    pushTower({ id: 'p1', x: 155, y: 195, faction: 'player', type: rng() > 0.5 ? 'factory' : 'normal', level: 2, troops: 19 });
    pushTower({ id: 'p2', x: 165, y: 405, faction: 'player', type: 'normal', level: 1, troops: 15 });
    pushTower({ id: 'n1', x: 345, y: 175 + jitterY() * 0.6, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n2', x: 340, y: 420 - jitterY() * 0.6, faction: 'neutral', type: maybeMirrorType(rng), level: 1, troops: 8 });
    pushTower({ id: 'n3', x: 660, y: 180 + jitterY() * 0.6, faction: 'neutral', type: maybeMirrorType(rng), level: 1, troops: 8 });
    pushTower({ id: 'n4', x: 655, y: 425 - jitterY() * 0.6, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'e1', x: 845, y: 195, faction: 'enemyA', type: 'fortress', level: 2, troops: 18 });
    pushTower({ id: 'e2', x: 835, y: 405, faction: 'enemyA', type: 'normal', level: 1, troops: 14 });
    pushNode(265, 300, 'gold');
    pushNode(735, 300, 'gold');
    pushNode(380, 300, 'silver');
    pushNode(620, 300, 'silver');
    pushMine(310, 235);
    pushMine(690, 365);
  } else if (archetype === 'river_island_neutral') {
    requiresBridges = true;
    const islandType: TowerType = rng() > 0.45 ? 'factory' : 'fortress';
    water = [
      // Graceful forked river splitting around the central island (like a real river island!)
      { x: 500, y: 300, rx: 28, ry: 620, rot: 0, path: buildForkedArmPath(500, -1, 66), width: 54 },
      { x: 500, y: 300, rx: 28, ry: 620, rot: 0, path: buildForkedArmPath(500, 1, 66), width: 54 },
      // Inner channel collar guarantees water wraps seamlessly around top/bottom of island
      { x: 500, y: 300, rx: 78, ry: 88, rot: 0, innerRx: 46, innerRy: 46 },
    ];
    pushTower({ id: 'p1', x: 150, y: 200, faction: 'player', type: 'normal', level: 2, troops: 19 });
    pushTower({ id: 'p2', x: 155, y: 400, faction: 'player', type: 'factory', level: 1, troops: 14 });
    pushTower({ id: 'n1', x: 315, y: 170, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n2', x: 315, y: 430, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n3', x: 500, y: 300, faction: 'neutral', type: islandType, level: 2, troops: 12 });
    pushTower({ id: 'n4', x: 685, y: 170, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n5', x: 685, y: 430, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'e1', x: 850, y: 200, faction: 'enemyA', type: 'fortress', level: 2, troops: 18 });
    pushTower({ id: 'e2', x: 845, y: 400, faction: 'enemyA', type: 'normal', level: 1, troops: 14 });
    pushNode(255, 300, 'gold');
    pushNode(745, 300, 'gold');
    pushNode(365, 95, 'silver');
    pushNode(635, 505, 'silver');
    pushMine(315, 300);
    pushMine(685, 300);
  } else if (archetype === 'river_player_moat') {
    requiresBridges = true;
    const moatY = rng() > 0.5 ? 185 : 415;
    const mainY = moatY < 300 ? 405 : 195;
    const phase = randRange(rng, 0, Math.PI * 2);
    water = [
      {
        x: 525,
        y: 300,
        rx: 32,
        ry: 620,
        rot: 0,
        path: buildRiverPath(525, 24, 1.3, phase, randRange(rng, -24, 24)),
        width: 60,
      },
      // Special player tower surrounded by a neat water moat on the player's bank!
      { x: 205, y: moatY, rx: 78, ry: 78, rot: 0, innerRx: 44, innerRy: 44 },
    ];
    pushTower({ id: 'p1', x: 165, y: mainY, faction: 'player', type: 'normal', level: 2, troops: 20 });
    pushTower({ id: 'p2', x: 205, y: moatY, faction: 'player', type: rng() > 0.4 ? 'factory' : 'fortress', level: 2, troops: 18 });
    pushTower({ id: 'n1', x: 375, y: mainY - (mainY < 300 ? 15 : -15), faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n2', x: 390, y: moatY, faction: 'neutral', type: 'normal', level: 1, troops: 8 });
    pushTower({ id: 'n3', x: 675, y: 180, faction: 'neutral', type: maybeMirrorType(rng), level: 1, troops: 8 });
    pushTower({ id: 'n4', x: 675, y: 420, faction: 'neutral', type: 'normal', level: 1, troops: 8 });
    pushTower({ id: 'e1', x: 850, y: 200, faction: 'enemyA', type: 'fortress', level: 2, troops: 18 });
    pushTower({ id: 'e2', x: 845, y: 405, faction: 'enemyA', type: 'factory', level: 1, troops: 15 });
    pushNode(345, 300, 'gold');
    pushNode(720, 300, 'gold');
    pushNode(640, 100, 'silver');
    pushMine(665, 300);
    pushMinefield(750, 300, 2, 24, 34);
  } else if (archetype === 'river_enemy_moat') {
    requiresBridges = true;
    const moatY = rng() > 0.5 ? 200 : 400;
    const openY = moatY < 300 ? 410 : 190;
    const phase = randRange(rng, 0, Math.PI * 2);
    water = [
      {
        x: 475,
        y: 300,
        rx: 32,
        ry: 620,
        rot: 0,
        path: buildRiverPath(475, 24, 1.3, phase, randRange(rng, -24, 24)),
        width: 60,
      },
      // Special enemy bastion surrounded by water on the rival's bank!
      { x: 795, y: moatY, rx: 78, ry: 78, rot: 0, innerRx: 44, innerRy: 44 },
    ];
    pushTower({ id: 'p1', x: 150, y: 195, faction: 'player', type: 'normal', level: 2, troops: 20 });
    pushTower({ id: 'p2', x: 155, y: 405, faction: 'player', type: 'factory', level: 1, troops: 15 });
    pushTower({ id: 'n1', x: 325, y: 180, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n2', x: 325, y: 420, faction: 'neutral', type: maybeMirrorType(rng), level: 1, troops: 8 });
    pushTower({ id: 'n3', x: 615, y: moatY, faction: 'neutral', type: 'normal', level: 1, troops: 8 });
    pushTower({ id: 'n4', x: 625, y: openY, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'e1', x: 795, y: moatY, faction: 'enemyA', type: 'fortress', level: 2, troops: 19 });
    pushTower({ id: 'e2', x: 840, y: openY, faction: 'enemyA', type: 'factory', level: 1, troops: 15 });
    pushNode(265, 300, 'gold');
    pushNode(655, 300, 'silver');
    pushNode(350, 95, 'silver');
    pushMine(310, 300);
    pushMine(635, 300);
  } else if (archetype === 'river_dual_moat') {
    requiresBridges = true;
    const pMoatY = 195;
    const eMoatY = 405;
    const phase = randRange(rng, 0, Math.PI * 2);
    water = [
      {
        x: 500,
        y: 300,
        rx: 32,
        ry: 620,
        rot: 0,
        path: buildRiverPath(500, 26, 1.35, phase, 0),
        width: 58,
      },
      // Isolated special tower on the player's side
      { x: 200, y: pMoatY, rx: 76, ry: 76, rot: 0, innerRx: 43, innerRy: 43 },
      // Isolated special tower on the enemy's side
      { x: 800, y: eMoatY, rx: 76, ry: 76, rot: 0, innerRx: 43, innerRy: 43 },
    ];
    pushTower({ id: 'p1', x: 200, y: pMoatY, faction: 'player', type: 'factory', level: 2, troops: 18 });
    pushTower({ id: 'p2', x: 155, y: 410, faction: 'player', type: 'normal', level: 2, troops: 19 });
    pushTower({ id: 'n1', x: 365, y: 300, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n2', x: 365, y: 455, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n3', x: 635, y: 145, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n4', x: 635, y: 300, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'e1', x: 845, y: 190, faction: 'enemyA', type: 'normal', level: 2, troops: 18 });
    pushTower({ id: 'e2', x: 800, y: eMoatY, faction: 'enemyA', type: 'fortress', level: 2, troops: 18 });
    pushNode(355, 130, 'gold');
    pushNode(645, 470, 'gold');
    pushNode(265, 315, 'silver');
    pushNode(735, 285, 'silver');
    pushMine(290, 415);
    pushMine(710, 185);
  } else if (archetype === 'twin_bridge') {
    water = [{ x: 500, y: 300, rx: 46, ry: 340, rot: randRange(rng, -0.05, 0.05) }];
    const b1y = round(randRange(rng, 145, 185));
    const b2y = round(600 - b1y);
    bridges = [
      { x1: 425, y1: b1y, x2: 575, y2: b1y, width: 34 },
      { x1: 425, y1: b2y, x2: 575, y2: b2y, width: 34 },
    ];
    pushTower({ id: 'p1', x: 145, y: 205, faction: 'player', type: rng() > 0.5 ? 'factory' : 'normal', level: 2, troops: 18 });
    pushTower({ id: 'p2', x: 155, y: 405, faction: 'player', type: 'normal', level: 1, troops: 14 });
    pushTower({ id: 'n1', x: 325, y: 300 + jitterY(), faction: 'neutral', type: maybeMirrorType(rng), level: 1, troops: 8 });
    pushTower({ id: 'n2', x: 500, y: b1y, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'n3', x: 500, y: b2y, faction: 'neutral', type: 'factory', level: 1, troops: 9 });
    pushTower({ id: 'n4', x: 675, y: 300 - jitterY(), faction: 'neutral', type: maybeMirrorType(rng), level: 1, troops: 8 });
    pushTower({ id: 'e1', x: 855, y: 205, faction: 'enemyA', type: 'fortress', level: 2, troops: 18 });
    pushTower({ id: 'e2', x: 845, y: 405, faction: 'enemyA', type: 'normal', level: 1, troops: 14 });
    if (rng() > 0.35) {
      pushTower({ id: 'n5', x: 335, y: 140, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
      pushTower({ id: 'n6', x: 665, y: 460, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    }
    pushNode(380, 460, 'gold');
    pushNode(620, 140, 'gold');
    pushNode(385, 225, 'silver');
    pushNode(615, 375, 'silver');
    pushMine(425, b1y);
    pushMine(575, b2y);
    pushMinefield(500, 300, 3, 28, 48);
  } else if (archetype === 'crossroads') {
    const midType: TowerType = rng() > 0.4 ? 'factory' : 'fortress';
    pushTower({ id: 'p1', x: 145, y: 200, faction: 'player', type: 'normal', level: 2, troops: 19 });
    pushTower({ id: 'p2', x: 145, y: 400, faction: 'player', type: rng() > 0.5 ? 'factory' : 'normal', level: 1, troops: 14 });
    pushTower({ id: 'n1', x: 315 + jitterX(), y: 165, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n2', x: 315 + jitterX(), y: 435, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n3', x: 500, y: 300, faction: 'neutral', type: midType, level: 2, troops: 14 });
    pushTower({ id: 'n4', x: 500, y: 125, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'n5', x: 500, y: 475, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'n6', x: 685 - jitterX(), y: 165, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n7', x: 685 - jitterX(), y: 435, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'e1', x: 855, y: 200, faction: hasEnemyB ? 'enemyB' : 'enemyA', type: 'normal', level: 2, troops: 18 });
    pushTower({ id: 'e2', x: 855, y: 400, faction: 'enemyA', type: 'factory', level: 2, troops: 18 });
    pushNode(335, 300, 'gold');
    pushNode(665, 300, 'gold');
    pushNode(255, 130, 'silver');
    pushNode(745, 470, 'silver');
    pushMine(415, 300);
    pushMine(585, 300);
    pushMinefield(410, 215, 3, 38, 24);
    pushMinefield(590, 385, 3, 38, 24);
  } else if (archetype === 'triad') {
    const flip = id % 2 === 0;
    const pY = flip ? 155 : 445;
    const bY = flip ? 445 : 155;
    pushTower({ id: 'p1', x: 150, y: pY, faction: 'player', type: 'normal', level: 2, troops: 20 });
    pushTower({ id: 'p2', x: 270, y: flip ? 280 : 320, faction: 'player', type: 'factory', level: 1, troops: 13 });
    pushTower({ id: 'n1', x: 400, y: flip ? 145 : 455, faction: 'neutral', type: 'fortress', level: 1, troops: 9 });
    pushTower({ id: 'n2', x: 500, y: 300, faction: 'neutral', type: 'factory', level: 2, troops: 14 });
    pushTower({ id: 'n3', x: 600, y: flip ? 455 : 145, faction: 'neutral', type: 'fortress', level: 1, troops: 9 });
    pushTower({ id: 'n4', x: 495, y: flip ? 465 : 135, faction: 'neutral', type: 'normal', level: 1, troops: 8 });
    pushTower({ id: 'n5', x: 655, y: flip ? 280 : 320, faction: 'neutral', type: 'normal', level: 1, troops: 8 });
    pushTower({ id: 'e1', x: 235, y: bY, faction: 'enemyB', type: 'normal', level: 2, troops: 17 });
    pushTower({ id: 'e2', x: 385, y: bY + (flip ? -25 : 25), faction: 'enemyB', type: 'factory', level: 1, troops: 13 });
    pushTower({ id: 'e3', x: 845, y: pY, faction: 'enemyA', type: 'fortress', level: 2, troops: 18 });
    pushTower({ id: 'e4', x: 845, y: bY, faction: 'enemyA', type: 'normal', level: 2, troops: 17 });
    pushNode(520, flip ? 135 : 465, 'gold');
    pushNode(380, flip ? 305 : 295, 'silver');
    pushNode(695, flip ? 145 : 455, 'gold');
    pushNode(745, flip ? 455 : 145, 'silver');
    pushMine(420, 225);
    pushMine(580, 375);
    pushMinefield(500, flip ? 195 : 405, 3, 46, 22);
    pushMinefield(500, flip ? 400 : 200, 3, 46, 22);
  } else if (archetype === 'siege') {
    water = [{ x: 500, y: 300, rx: 38, ry: 90, rot: 0 }];
    pushTower({ id: 'p1', x: 140, y: 185, faction: 'player', type: 'normal', level: 2, troops: 20 });
    pushTower({ id: 'p2', x: 140, y: 415, faction: 'player', type: 'factory', level: 1, troops: 15 });
    pushTower({ id: 'n1', x: 295, y: 300, faction: 'neutral', type: 'factory', level: 1, troops: 9 });
    pushTower({ id: 'n2', x: 325, y: 135, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n3', x: 325, y: 465, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n4', x: 500, y: 130, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'n5', x: 500, y: 470, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'e1', x: 660, y: 300, faction: 'enemyA', type: 'fortress', level: 2, troops: 20 });
    pushTower({ id: 'e2', x: 750, y: 145, faction: hasEnemyB ? 'enemyB' : 'enemyA', type: 'factory', level: 1, troops: 14 });
    pushTower({ id: 'e3', x: 750, y: 455, faction: 'enemyA', type: 'normal', level: 1, troops: 13 });
    pushTower({ id: 'e4', x: 865, y: 300, faction: 'enemyA', type: 'normal', level: 2, troops: 18 });
    pushNode(410, 215, 'silver');
    pushNode(410, 385, 'gold');
    pushNode(590, 215, 'gold');
    pushNode(590, 385, 'silver');
    pushMine(420, 300);
    pushMine(580, 300);
    pushMinefield(615, 130, 3, 40, 22);
    pushMinefield(615, 470, 3, 40, 22);
  } else if (archetype === 'archipelago') {
    water = [
      { x: 500, y: 135, rx: 46, ry: 175, rot: -0.05 },
      { x: 500, y: 475, rx: 46, ry: 175, rot: 0.05 },
    ];
    bridges = [{ x1: 420, y1: 300, x2: 580, y2: 300, width: 42 }];
    pushTower({ id: 'p1', x: 150, y: 300, faction: 'player', type: 'normal', level: 2, troops: 20 });
    pushTower({ id: 'p2', x: 235, y: 145, faction: 'player', type: 'factory', level: 1, troops: 12 });
    pushTower({ id: 'n1', x: 295, y: 455, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n2', x: 375, y: 270, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'n3', x: 500, y: 300, faction: 'neutral', type: 'factory', level: 2, troops: 13 });
    pushTower({ id: 'n4', x: 625, y: 330, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'n5', x: 705, y: 145, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'e1', x: 765, y: 455, faction: hasEnemyB ? 'enemyB' : 'enemyA', type: 'factory', level: 1, troops: 13 });
    pushTower({ id: 'e2', x: 855, y: 295, faction: 'enemyA', type: 'normal', level: 2, troops: 19 });
    pushTower({ id: 'e3', x: 855, y: 140, faction: 'enemyA', type: 'normal', level: 1, troops: 12 });
    pushNode(380, 130, 'silver');
    pushNode(190, 465, 'gold');
    pushNode(620, 470, 'gold');
    pushMine(440, 300);
    pushMine(560, 300);
    pushMinefield(280, 365, 3, 40, 24);
    pushMinefield(720, 235, 3, 40, 24);
  } else {
    // corridor
    pushTower({ id: 'p1', x: 145, y: 165, faction: 'player', type: 'fortress', level: 1, troops: 14 });
    pushTower({ id: 'p2', x: 145, y: 435, faction: 'player', type: 'factory', level: 1, troops: 14 });
    pushTower({ id: 'n1', x: 285, y: 300, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'n2', x: 405, y: 160, faction: 'neutral', type: 'factory', level: 1, troops: 8 });
    pushTower({ id: 'n3', x: 405, y: 440, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'n4', x: 595, y: 160, faction: 'neutral', type: 'fortress', level: 1, troops: 10 });
    pushTower({ id: 'n5', x: 595, y: 440, faction: 'neutral', type: 'factory', level: 1, troops: 8 });
    pushTower({ id: 'n6', x: 715, y: 300, faction: 'neutral', type: 'normal', level: 1, troops: 7 });
    pushTower({ id: 'e1', x: 855, y: 165, faction: hasEnemyB ? 'enemyB' : 'enemyA', type: 'factory', level: 2, troops: 17 });
    pushTower({ id: 'e2', x: 855, y: 435, faction: 'enemyA', type: 'fortress', level: 2, troops: 17 });
    pushNode(500, 155, 'gold');
    pushNode(500, 445, 'gold');
    pushNode(355, 300, 'silver');
    pushNode(645, 300, 'silver');
    pushMine(500, 235);
    pushMine(500, 365);
    pushMinefield(500, 300, 4, 48, 30);
  }

  if (id <= 10) {
    water = undefined;
    bridges = undefined;
    requiresBridges = undefined;
  }

  const goldReward = round(170 + (isBossMilestone ? 85 : (id % 5) * 14));
  const parTime = round((useRiver ? 105 : 88) + towers.length * 3);
  const decor = buildSafeDecor(rng, towers, nodes, water ?? []);

  return {
    id,
    name: localizedNames.fr,
    subtitle: localizedSubtitles.fr,
    localizedNames,
    localizedSubtitles,
    theme,
    parTime,
    goldReward,
    water,
    bridges,
    requiresBridges,
    towers,
    nodes,
    mines,
    minefields,
    decor,
    ai: {
      enemyA: {
        thinkInterval: Math.max(1.4, Math.round(thinkBase * 100) / 100),
        aggressiveness: isBossMilestone ? 0.86 : 0.78,
        upgradeChance: isBossMilestone ? 0.56 : 0.48,
        productionMult: prodMult,
        startingDelay: 1.4,
      },
      ...(hasEnemyB
        ? {
            enemyB: {
              thinkInterval: Math.max(1.55, Math.round((thinkBase + 0.18) * 100) / 100),
              aggressiveness: isBossMilestone ? 0.8 : 0.72,
              upgradeChance: isBossMilestone ? 0.5 : 0.42,
              productionMult: Math.round((prodMult - 0.04) * 100) / 100,
              startingDelay: 1.75,
            },
          }
        : {}),
    },
  };
}
