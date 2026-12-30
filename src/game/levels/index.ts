import { Language, TRANSLATIONS } from '../i18n';
import { LevelDef } from '../types';
import { HANDCRAFTED_LEVELS, TITLE_DIORAMA_LEVEL } from './chapter1';
import { generateLevel } from './generator';

export const CHAPTER_SIZE = 10;

// Increase this constant (or append handcrafted chapters below) to ship hundreds of levels effortlessly.
export const TOTAL_LEVELS = 50;

export const LEVELS: LevelDef[] = (() => {
  const out: LevelDef[] = [...HANDCRAFTED_LEVELS];
  for (let id = HANDCRAFTED_LEVELS.length + 1; id <= TOTAL_LEVELS; id++) {
    out.push(generateLevel(id));
  }
  return out;
})();

const LEVEL_MAP = new Map<number, LevelDef>(LEVELS.map((l) => [l.id, l]));

export function getLevelById(id: number): LevelDef {
  return LEVEL_MAP.get(id) ?? LEVELS[0];
}

export function getChapterCount(): number {
  return Math.max(1, Math.ceil(LEVELS.length / CHAPTER_SIZE));
}

export function getChapterForLevel(levelId: number): number {
  const clamped = Math.max(1, Math.min(LEVELS.length, levelId));
  return Math.floor((clamped - 1) / CHAPTER_SIZE) + 1;
}

export function getLevelsInChapter(chapter: number): LevelDef[] {
  const start = (Math.max(1, chapter) - 1) * CHAPTER_SIZE;
  return LEVELS.slice(start, start + CHAPTER_SIZE);
}

const CHAPTER_LABELS: Record<Language, string> = {
  fr: 'Ch.',
  de: 'Kap.',
  en: 'Ch.',
};

export function getChapterShortLabel(chapter: number, language: Language): string {
  return `${CHAPTER_LABELS[language]} ${chapter}`;
}

export function getLevelDisplayName(lvl: LevelDef, language: Language): string {
  return (
    TRANSLATIONS[language].levelMeta[lvl.id]?.name ??
    lvl.localizedNames?.[language] ??
    lvl.name
  );
}

export function getLevelDisplaySubtitle(lvl: LevelDef, language: Language): string {
  return (
    TRANSLATIONS[language].levelMeta[lvl.id]?.subtitle ??
    lvl.localizedSubtitles?.[language] ??
    lvl.subtitle
  );
}

export { TITLE_DIORAMA_LEVEL };
