import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { detectDefaultLanguage, isLanguage } from './i18n';
import { LEVELS } from './levels';
import { getDefaultSave } from './storage';
import { MAX_UPGRADE_LEVEL, SaveData } from './types';

const SYNTHETIC_DOMAIN = 'spacewar.local';
export const ADMIN_USERNAME = 'admin';
export const ADMIN_EMAIL = `${ADMIN_USERNAME}@${SYNTHETIC_DOMAIN}`;
export const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,24}$/;

export interface LeaderboardRow {
  uid: string;
  username: string;
  unlockedLevel: number;
  highestCompletedLevel: number;
  totalStars: number;
}

export interface AuthSession {
  uid: string;
  username: string;
  isAdmin?: boolean;
}

export async function checkIsAdminUser(user: User): Promise<boolean> {
  if ((user.email ?? '').trim().toLowerCase() === ADMIN_EMAIL) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists() && snap.data()?.active === true;
  } catch {
    return false;
  }
}

export function normalizeUsername(raw: string): string {
  return raw.trim();
}

export function isValidUsernameFormat(raw: string): boolean {
  return USERNAME_REGEX.test(raw.trim());
}

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${SYNTHETIC_DOMAIN}`;
}

export function extractUsernameFromUser(user: User): string {
  if (user.displayName && isValidUsernameFormat(user.displayName)) {
    return user.displayName;
  }
  const email = user.email ?? '';
  const local = email.split('@')[0] ?? 'player';
  const cleaned = local.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return cleaned.length >= 3 ? cleaned : `player_${user.uid.slice(0, 6)}`;
}

export function computeTotalStars(starsByLevel: Record<number, number>): number {
  let total = 0;
  for (let id = 1; id <= LEVELS.length; id++) {
    const val = Number(starsByLevel[id] ?? 0);
    if (Number.isFinite(val) && val > 0) {
      total += Math.min(3, Math.floor(val));
    }
  }
  return Math.min(LEVELS.length * 3, total);
}

export function computeHighestCompletedLevel(starsByLevel: Record<number, number>): number {
  let best = 0;
  for (let id = 1; id <= LEVELS.length; id++) {
    const val = Number(starsByLevel[id] ?? 0);
    if (Number.isFinite(val) && val > 0) {
      best = Math.max(best, id);
    }
  }
  return best;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function sanitizeStarsMap(raw: Record<number, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (let id = 1; id <= LEVELS.length; id++) {
    const val = raw[id];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[String(id)] = Math.max(1, Math.min(3, Math.floor(val)));
    }
  }
  return out;
}

function sanitizeTimesMap(raw: Record<number, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (let id = 1; id <= LEVELS.length; id++) {
    const val = raw[id];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val < 36000) {
      out[String(id)] = Math.round(val * 10) / 10;
    }
  }
  return out;
}

function firestoreToSaveData(data: Record<string, unknown>): SaveData {
  const defaults = getDefaultSave();
  const rawStars = (data.starsByLevel && typeof data.starsByLevel === 'object'
    ? data.starsByLevel
    : {}) as Record<string, unknown>;
  const rawTimes = (data.bestTimeByLevel && typeof data.bestTimeByLevel === 'object'
    ? data.bestTimeByLevel
    : {}) as Record<string, unknown>;
  const rawUpgrades = (data.upgrades && typeof data.upgrades === 'object'
    ? data.upgrades
    : {}) as Record<string, unknown>;

  const starsByLevel: Record<number, number> = {};
  const bestTimeByLevel: Record<number, number> = {};
  for (let id = 1; id <= LEVELS.length; id++) {
    const s = rawStars[String(id)];
    if (typeof s === 'number' && Number.isFinite(s) && s > 0) {
      starsByLevel[id] = Math.max(1, Math.min(3, Math.floor(s)));
    }
    const t = rawTimes[String(id)];
    if (typeof t === 'number' && Number.isFinite(t) && t > 0) {
      bestTimeByLevel[id] = t;
    }
  }

  return {
    unlockedLevel: clampInt(data.unlockedLevel, 1, LEVELS.length, 1),
    starsByLevel,
    bestTimeByLevel,
    gold: clampInt(data.gold, 0, 10000000, defaults.gold),
    upgrades: {
      production: clampInt(rawUpgrades.production, 1, MAX_UPGRADE_LEVEL, 1),
      defense: clampInt(rawUpgrades.defense, 1, MAX_UPGRADE_LEVEL, 1),
      speed: clampInt(rawUpgrades.speed, 1, MAX_UPGRADE_LEVEL, 1),
      artillery: clampInt(rawUpgrades.artillery, 1, MAX_UPGRADE_LEVEL, 1),
    },
    muted: Boolean(data.muted),
    language: isLanguage(data.language) ? data.language : detectDefaultLanguage(),
  };
}

export async function loadCloudSave(uid: string): Promise<{ save: SaveData; username: string } | null> {
  const path = `playerSaves/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'playerSaves', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      save: firestoreToSaveData(data),
      username: typeof data.username === 'string' ? data.username : '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncProgressToCloud(
  session: AuthSession,
  save: SaveData,
  isNewDocument = false
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== session.uid) return;

  const unlockedLevel = clampInt(save.unlockedLevel, 1, LEVELS.length, 1);
  const starsByLevel = sanitizeStarsMap(save.starsByLevel);
  const bestTimeByLevel = sanitizeTimesMap(save.bestTimeByLevel);
  const totalStars = computeTotalStars(save.starsByLevel);
  const highestCompletedLevel = computeHighestCompletedLevel(save.starsByLevel);
  const gold = clampInt(save.gold, 0, 10000000, 0);
  const upgrades = {
    production: clampInt(save.upgrades.production, 1, MAX_UPGRADE_LEVEL, 1),
    defense: clampInt(save.upgrades.defense, 1, MAX_UPGRADE_LEVEL, 1),
    speed: clampInt(save.upgrades.speed, 1, MAX_UPGRADE_LEVEL, 1),
    artillery: clampInt(save.upgrades.artillery, 1, MAX_UPGRADE_LEVEL, 1),
  };
  const safeUsername = isValidUsernameFormat(session.username)
    ? session.username.trim()
    : extractUsernameFromUser(auth.currentUser!);

  const saveRef = doc(db, 'playerSaves', uid);
  const lbRef = doc(db, 'leaderboard', uid);

  try {
    const batch = writeBatch(db);
    if (isNewDocument) {
      batch.set(saveRef, {
        uid,
        username: safeUsername,
        unlockedLevel,
        highestCompletedLevel,
        starsByLevel,
        bestTimeByLevel,
        totalStars,
        gold,
        upgrades,
        muted: Boolean(save.muted),
        language: isLanguage(save.language) ? save.language : 'fr',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (!session.isAdmin) {
        batch.set(lbRef, {
          uid,
          username: safeUsername,
          unlockedLevel,
          highestCompletedLevel,
          totalStars,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const saveSnap = await getDoc(saveRef);
      if (!saveSnap.exists()) {
        batch.set(saveRef, {
          uid,
          username: safeUsername,
          unlockedLevel,
          highestCompletedLevel,
          starsByLevel,
          bestTimeByLevel,
          totalStars,
          gold,
          upgrades,
          muted: Boolean(save.muted),
          language: isLanguage(save.language) ? save.language : 'fr',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(saveRef, {
          unlockedLevel,
          highestCompletedLevel,
          starsByLevel,
          bestTimeByLevel,
          totalStars,
          gold,
          upgrades,
          muted: Boolean(save.muted),
          language: isLanguage(save.language) ? save.language : 'fr',
          updatedAt: serverTimestamp(),
        });
      }

      if (!session.isAdmin) {
        const lbSnap = await getDoc(lbRef);
        if (!lbSnap.exists()) {
          batch.set(lbRef, {
            uid,
            username: safeUsername,
            unlockedLevel,
            highestCompletedLevel,
            totalStars,
            isPublic: true,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(lbRef, {
            unlockedLevel,
            highestCompletedLevel,
            totalStars,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `playerSaves/${uid}`);
  }
}

export async function signUpWithUsername(
  rawUsername: string,
  password: string,
  currentLocalSave: SaveData
): Promise<{ session: AuthSession; save: SaveData }> {
  const username = normalizeUsername(rawUsername);
  if (!isValidUsernameFormat(username)) {
    throw new Error('INVALID_USERNAME');
  }
  if (password.length < 6) {
    throw new Error('WEAK_PASSWORD');
  }
  const cred = await createUserWithEmailAndPassword(auth, usernameToEmail(username), password);
  await updateProfile(cred.user, { displayName: username });
  const isAdmin = await checkIsAdminUser(cred.user);
  const session: AuthSession = { uid: cred.user.uid, username, isAdmin };
  await syncProgressToCloud(session, currentLocalSave, true);
  return { session, save: currentLocalSave };
}

export async function signInWithUsername(
  rawUsername: string,
  password: string,
  fallbackLocalSave: SaveData
): Promise<{ session: AuthSession; save: SaveData }> {
  const username = normalizeUsername(rawUsername);
  if (!isValidUsernameFormat(username)) {
    throw new Error('INVALID_USERNAME');
  }
  const cred = await signInWithEmailAndPassword(auth, usernameToEmail(username), password);
  const isAdmin = await checkIsAdminUser(cred.user);
  const existing = await loadCloudSave(cred.user.uid);
  if (existing) {
    const resolvedUsername = existing.username || extractUsernameFromUser(cred.user);
    return {
      session: { uid: cred.user.uid, username: resolvedUsername, isAdmin },
      save: existing.save,
    };
  }
  const session: AuthSession = {
    uid: cred.user.uid,
    username: extractUsernameFromUser(cred.user),
    isAdmin,
  };
  await syncProgressToCloud(session, fallbackLocalSave, true);
  return { session, save: fallbackLocalSave };
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function isUsernameInPublicLeaderboard(rawUsername: string): Promise<boolean> {
  const target = normalizeUsername(rawUsername).toLowerCase();
  if (!target) return false;
  try {
    const q = query(collection(db, 'leaderboard'), where('isPublic', '==', true), limit(100));
    const snap = await getDocs(q);
    let found = false;
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      if (typeof data.username === 'string' && data.username.trim().toLowerCase() === target) {
        found = true;
      }
    });
    return found;
  } catch {
    return false;
  }
}

export async function fetchLeaderboard(maxRows = 50): Promise<LeaderboardRow[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(100)
    );
    const snap = await getDocs(q);
    const rows: LeaderboardRow[] = [];
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      rows.push({
        uid: typeof data.uid === 'string' ? data.uid : d.id,
        username: typeof data.username === 'string' ? data.username : 'player',
        unlockedLevel: clampInt(data.unlockedLevel, 1, LEVELS.length, 1),
        highestCompletedLevel: clampInt(data.highestCompletedLevel, 0, LEVELS.length, 0),
        totalStars: clampInt(data.totalStars, 0, LEVELS.length * 3, 0),
      });
    });

    // Sort by level reached (highest first), then total stars (highest first), then username
    rows.sort((a, b) => {
      if (b.unlockedLevel !== a.unlockedLevel) return b.unlockedLevel - a.unlockedLevel;
      if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
      return a.username.localeCompare(b.username);
    });

    return rows.slice(0, maxRows);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
