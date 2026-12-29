import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { TowerWarEngine } from './game/engine';
import { Language } from './game/i18n';
import { LEVELS } from './game/levels';
import { loadSave, persistSave } from './game/storage';
import { HudSnapshot, UpgradeKey } from './game/types';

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const initialSave = loadSave();
    const engine = new TowerWarEngine(
      canvas,
      initialSave,
      (nextSnap) => setSnap(nextSnap),
      (updatedSave) => persistSave(updatedSave)
    );
    engineRef.current = engine;
    engine.startLoop();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = snap.language;
  }, [snap.language]);

  // Global keyboard shortcuts (edge-triggered, ignoring repeats)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const engine = engineRef.current;
      if (!engine) return;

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

  const handleStartLevel = useCallback((levelId?: number) => {
    engineRef.current?.startLevel(levelId);
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.restartLevel();
  }, []);

  const handleNextLevel = useCallback(() => {
    engineRef.current?.nextLevel();
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleBuyUpgrade = useCallback((key: UpgradeKey) => {
    engineRef.current?.buyPermanentUpgrade(key);
  }, []);

  const handleUpgradeSelected = useCallback(() => {
    engineRef.current?.upgradeSelectedTower();
  }, []);

  const handleSetLanguage = useCallback((lang: Language) => {
    engineRef.current?.setLanguage(lang);
  }, []);

  const handleResetCampaign = useCallback(() => {
    engineRef.current?.resetCampaign();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#e4ebe0]">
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
      />
    </main>
  );
}
