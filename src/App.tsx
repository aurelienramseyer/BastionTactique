import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { SyncState } from './components/AccountModal';
import { GameHud } from './components/GameHud';
import {
  AuthSession,
  checkIsAdminUser,
  computeTotalStars,
  extractUsernameFromUser,
  loadCloudSave,
  signInWithUsername,
  signOutUser,
  signUpWithUsername,
  syncProgressToCloud,
} from './game/cloudService';
import { TowerWarEngine } from './game/engine';
import { auth } from './game/firebase';
import { Language } from './game/i18n';
import { LEVELS } from './game/levels';
import { getDefaultSave, loadSave, persistSave } from './game/storage';
import { HudSnapshot, SaveData, UpgradeKey } from './game/types';

function computeMajorKey(save: SaveData): string {
  const totalStars = computeTotalStars(save.starsByLevel);
  return `${save.unlockedLevel}|${totalStars}|${save.upgrades.production}-${save.upgrades.defense}-${save.upgrades.speed}-${save.upgrades.artillery}`;
}

function createInitialSnapshot(): HudSnapshot {
  const save = loadSave();
  const lvl = LEVELS.find((l) => l.id === Math.min(save.unlockedLevel, LEVELS.length)) ?? LEVELS[0];
  return {
    mode: 'TITLE',
    levelId: lvl.id,
    levelName: lvl.name,
    levelSubtitle: lvl.subtitle,
    totalLevels: LEVELS.length,
    elapsedTime: 0,
    parTime: lvl.parTime,
    playerTowers: 0,
    enemyTowers: 0,
    neutralTowers: 0,
    totalTowers: lvl.towers.length,
    playerTroops: 0,
    enemyATroops: 0,
    enemyBTroops: 0,
    playerShare: 0.5,
    enemyAShare: 0.5,
    enemyBShare: 0,
    gold: save.gold,
    lastRewardGold: 0,
    lastStars: 0,
    upgrades: save.upgrades,
    unlockedLevel: save.unlockedLevel,
    starsByLevel: save.starsByLevel,
    bestTimeByLevel: save.bestTimeByLevel,
    muted: save.muted,
    language: save.language,
    upgradeableCount: 0,
    selectedTowerId: null,
    selectedTowerCanUpgrade: false,
    selectedTowerCost: 0,
    selectedTowerLevel: 0,
    selectedTowerType: null,
    capturesCount: 0,
    lossesCount: 0,
  };
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TowerWarEngine | null>(null);
  const [snap, setSnap] = useState<HudSnapshot>(() => createInitialSnapshot());
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [syncState, setSyncState] = useState<SyncState>('idle');

  const sessionRef = useRef<AuthSession | null>(null);
  const latestSaveRef = useRef<SaveData>(loadSave());
  const syncTimerRef = useRef<number | null>(null);
  const lastMajorKeyRef = useRef<string>(computeMajorKey(latestSaveRef.current));
  const suppressCloudRef = useRef<boolean>(false);

  const flushCloudSync = useCallback(async (save: SaveData, targetSession: AuthSession) => {
    setSyncState('syncing');
    try {
      await syncProgressToCloud(targetSession, save, false);
      if (sessionRef.current?.uid === targetSession.uid) {
        setSyncState('saved');
      }
    } catch {
      if (sessionRef.current?.uid === targetSession.uid) {
        setSyncState('error');
      }
    }
  }, []);

  const scheduleCloudSync = useCallback(
    (updatedSave: SaveData) => {
      const activeSession = sessionRef.current;
      if (!activeSession || suppressCloudRef.current) return;

      const majorKey = computeMajorKey(updatedSave);
      if (majorKey !== lastMajorKeyRef.current) {
        lastMajorKeyRef.current = majorKey;
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        void flushCloudSync(updatedSave, activeSession);
        return;
      }

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        if (sessionRef.current?.uid === activeSession.uid) {
          void flushCloudSync(latestSaveRef.current, activeSession);
        }
      }, 2500);
    },
    [flushCloudSync]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const initialSave = loadSave();
    latestSaveRef.current = initialSave;
    lastMajorKeyRef.current = computeMajorKey(initialSave);

    const engine = new TowerWarEngine(
      canvas,
      initialSave,
      (nextSnap) => setSnap(nextSnap),
      (updatedSave) => {
        latestSaveRef.current = updatedSave;
        persistSave(updatedSave);
        scheduleCloudSync(updatedSave);
      }
    );
    engineRef.current = engine;
    engine.startLoop();

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      engine.destroy();
      engineRef.current = null;
    };
  }, [scheduleCloudSync]);

  // Restore Firebase Auth session on load / refresh and hydrate cloud save
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (!user) {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        sessionRef.current = null;
        setSession(null);
        setSyncState('idle');
        engineRef.current?.returnToTitle();
        setAuthReady(true);
        return;
      }

      // If an explicit login/signup flow already populated this uid, skip duplicate hydration
      if (sessionRef.current?.uid === user.uid) {
        setAuthReady(true);
        return;
      }

      const fallbackName = extractUsernameFromUser(user);
      const isAdmin = await checkIsAdminUser(user);
      if (!active || auth.currentUser?.uid !== user.uid) return;
      const interimSession: AuthSession = { uid: user.uid, username: fallbackName, isAdmin };
      sessionRef.current = interimSession;
      setSession(interimSession);
      setSyncState('syncing');

      try {
        const cloud = await loadCloudSave(user.uid);
        if (!active || auth.currentUser?.uid !== user.uid) return;

        if (cloud) {
          const resolvedSession: AuthSession = {
            uid: user.uid,
            username: cloud.username || fallbackName,
            isAdmin,
          };
          sessionRef.current = resolvedSession;
          setSession(resolvedSession);

          suppressCloudRef.current = true;
          latestSaveRef.current = cloud.save;
          lastMajorKeyRef.current = computeMajorKey(cloud.save);
          persistSave(cloud.save);
          engineRef.current?.applyExternalSave(cloud.save);
          suppressCloudRef.current = false;
          setSyncState('saved');
        } else {
          await syncProgressToCloud(interimSession, latestSaveRef.current, true);
          if (active && auth.currentUser?.uid === user.uid) {
            lastMajorKeyRef.current = computeMajorKey(latestSaveRef.current);
            setSyncState('saved');
          }
        }
      } catch {
        if (active && auth.currentUser?.uid === user.uid) {
          setSyncState('error');
        }
      } finally {
        if (active) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = snap.language;
  }, [snap.language]);

  // Global keyboard shortcuts (edge-triggered, ignoring repeats and text inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const engine = engineRef.current;
      if (!engine || !sessionRef.current) return;

      if (e.code === 'Space') {
        e.preventDefault();
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (snap.mode === 'PLAYING' || snap.mode === 'PAUSED') {
          engine.togglePause();
        }
        return;
      }

      if (e.code === 'KeyM') {
        engine.toggleMute();
        return;
      }

      if (e.code === 'KeyR' && (snap.mode === 'PLAYING' || snap.mode === 'PAUSED' || snap.mode === 'DEFEAT')) {
        engine.restartLevel();
        return;
      }

      if (e.code === 'Enter' || e.code === 'Space') {
        if (snap.mode === 'TITLE') {
          engine.startLevel(snap.unlockedLevel);
        } else if (snap.mode === 'VICTORY') {
          if (snap.levelId < snap.totalLevels) engine.nextLevel();
          else engine.returnToTitle();
        } else if (snap.mode === 'DEFEAT') {
          engine.restartLevel();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snap.mode, snap.levelId, snap.totalLevels, snap.unlockedLevel]);

  const applyAuthenticatedSave = useCallback((nextSession: AuthSession, save: SaveData) => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    sessionRef.current = nextSession;
    setSession(nextSession);

    suppressCloudRef.current = true;
    latestSaveRef.current = save;
    lastMajorKeyRef.current = computeMajorKey(save);
    persistSave(save);
    engineRef.current?.applyExternalSave(save);
    suppressCloudRef.current = false;
    setSyncState('saved');
  }, []);

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      const result = await signInWithUsername(username, password, latestSaveRef.current);
      applyAuthenticatedSave(result.session, result.save);
    },
    [applyAuthenticatedSave]
  );

  const handleSignup = useCallback(
    async (username: string, password: string) => {
      const result = await signUpWithUsername(username, password, latestSaveRef.current);
      applyAuthenticatedSave(result.session, result.save);
    },
    [applyAuthenticatedSave]
  );

  const handleLogout = useCallback(async () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    await signOutUser();
    const fresh: SaveData = {
      ...getDefaultSave(),
      language: latestSaveRef.current.language,
      muted: latestSaveRef.current.muted,
    };
    sessionRef.current = null;
    setSession(null);
    setSyncState('idle');
    latestSaveRef.current = fresh;
    lastMajorKeyRef.current = computeMajorKey(fresh);
    persistSave(fresh);
    engineRef.current?.applyExternalSave(fresh);
    engineRef.current?.returnToTitle();
  }, []);

  const handleStartLevel = useCallback((levelId?: number) => {
    if (!sessionRef.current) return;
    engineRef.current?.startLevel(levelId);
  }, []);

  const handleRestart = useCallback(() => {
    if (!sessionRef.current) return;
    engineRef.current?.restartLevel();
  }, []);

  const handleNextLevel = useCallback(() => {
    if (!sessionRef.current) return;
    engineRef.current?.nextLevel();
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleTogglePause = useCallback(() => {
    if (!sessionRef.current) return;
    engineRef.current?.togglePause();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleBuyUpgrade = useCallback((key: UpgradeKey) => {
    if (!sessionRef.current) return;
    engineRef.current?.buyPermanentUpgrade(key);
  }, []);

  const handleUpgradeSelected = useCallback(() => {
    if (!sessionRef.current) return;
    engineRef.current?.upgradeSelectedTower();
  }, []);

  const handleSetLanguage = useCallback((lang: Language) => {
    engineRef.current?.setLanguage(lang);
  }, []);

  const handleResetCampaign = useCallback(() => {
    if (!sessionRef.current) return;
    // Force immediate cloud sync on reset even if user was already on level 1 with 0 stars
    lastMajorKeyRef.current = '';
    engineRef.current?.resetCampaign();
  }, []);

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#e4ebe0]">
      {/* Isolated full-viewport game canvas container */}
      <div className="absolute inset-0">
        <canvas
          ref={canvasRef}
          className="block h-full w-full cursor-crosshair touch-none"
        />
      </div>

      {/* Low-occlusion HUD & modal shell */}
      <GameHud
        snap={snap}
        session={session}
        authReady={authReady}
        syncState={syncState}
        onStartLevel={handleStartLevel}
        onRestart={handleRestart}
        onNextLevel={handleNextLevel}
        onReturnTitle={handleReturnTitle}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
        onSetLanguage={handleSetLanguage}
        onResetCampaign={handleResetCampaign}
        onBuyUpgrade={handleBuyUpgrade}
        onUpgradeSelected={handleUpgradeSelected}
        onLogin={handleLogin}
        onSignup={handleSignup}
        onLogout={handleLogout}
      />
    </main>
  );
}
