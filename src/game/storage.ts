import { detectDefaultLanguage, isLanguage } from './i18n';
import { MAX_UPGRADE_LEVEL, SaveData, UpgradeState } from './types';

const STORAGE_KEY = 'bastion_tactique_save_v1';

const DEFAULT_UPGRADES: UpgradeState = {
  production: 1,
  defense: 1,
  speed: 1,
  artillery: 1,
};

export function getDefaultSave(): SaveData {
  return {
    unlockedLevel: 1,
    starsByLevel: {},
    bestTimeByLevel: {},
    gold: 60, // Enough for an inviting early upgrade after level 1 or right away
    upgrades: { ...DEFAULT_UPGRADES },
    muted: false,
    language: detectDefaultLanguage(),
  };
}

export function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      unlockedLevel: typeof parsed.unlockedLevel === 'number' ? Math.max(1, parsed.unlockedLevel) : 1,
      starsByLevel: parsed.starsByLevel && typeof parsed.starsByLevel === 'object' ? parsed.starsByLevel : {},
      bestTimeByLevel:
        parsed.bestTimeByLevel && typeof parsed.bestTimeByLevel === 'object' ? parsed.bestTimeByLevel : {},
      gold: typeof parsed.gold === 'number' ? Math.max(0, Math.floor(parsed.gold)) : 60,
      upgrades: {
        production: clampLvl(parsed.upgrades?.production),
        defense: clampLvl(parsed.upgrades?.defense),
        speed: clampLvl(parsed.upgrades?.speed),
        artillery: clampLvl(parsed.upgrades?.artillery),
      },
      muted: Boolean(parsed.muted),
      language: isLanguage(parsed.language) ? parsed.language : detectDefaultLanguage(),
    };
  } catch {
    return getDefaultSave();
  }
}

export function persistSave(save: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Storage quota or restricted iframe fallback ignored gracefully
  }
}

function clampLvl(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 1;
  return Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.floor(v)));
}
