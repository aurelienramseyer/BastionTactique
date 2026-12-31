import React, { useState } from 'react';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Coins,
  Crosshair,
  Footprints,
  Home,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Star,
  Trophy,
  User,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { AuthSession } from '../game/cloudService';
import { Language, LANGUAGES, TRANSLATIONS } from '../game/i18n';
import {
  getChapterCount,
  getChapterForLevel,
  getChapterShortLabel,
  getLevelById,
  getLevelDisplayName,
  getLevelsInChapter,
  LEVELS,
} from '../game/levels';
import {
  formatUpgradePercent,
  getUpgradeBonus,
  getUpgradeCost,
  HudSnapshot,
  UNIT_TIER_META,
  UnitTier,
  UPGRADE_META,
  UpgradeKey,
} from '../game/types';
import { AccountModal, SyncState } from './AccountModal';
import { LeaderboardModal } from './LeaderboardModal';

interface GameHudProps {
  snap: HudSnapshot;
  session: AuthSession | null;
  authReady: boolean;
  syncState: SyncState;
  onStartLevel: (levelId?: number) => void;
  onRestart: () => void;
  onNextLevel: () => void;
  onReturnTitle: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onSetLanguage: (lang: Language) => void;
  onResetCampaign: () => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onUpgradeSelected: () => void;
  onLogin: (username: string, password: string) => Promise<void>;
  onSignup: (username: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

type OverlayPanel = 'none' | 'levels' | 'upgrades' | 'units' | 'account' | 'leaderboard';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const UPGRADE_ICONS: Record<UpgradeKey, React.FC<{ className?: string }>> = {
  production: Zap,
  defense: Shield,
  speed: Footprints,
  artillery: Crosshair,
};

const UPGRADE_KEYS: UpgradeKey[] = ['production', 'defense', 'speed', 'artillery'];

// Miniature SVG silhouettes matching the canvas towers 1:1
const TowerLegendIcons = {
  caserne: () => (
    <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
      <circle cx="14" cy="14" r="9.5" fill="#2563eb" stroke="#1e40af" strokeWidth="1" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <rect
          key={deg}
          x="21.5"
          y="12.2"
          width="3.6"
          height="3.6"
          rx="1"
          fill="#dbeafe"
          stroke="#1e40af"
          strokeWidth="0.9"
          transform={`rotate(${deg} 14 14)`}
        />
      ))}
      <circle cx="14" cy="14" r="5" fill="#2563eb" stroke="rgba(255,255,255,0.5)" strokeWidth="1" />
    </svg>
  ),
  rapide: () => (
    <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <rect
          key={deg}
          x="11.6"
          y="1.8"
          width="4.8"
          height="5"
          rx="1.2"
          fill="#2563eb"
          transform={`rotate(${deg} 14 14)`}
        />
      ))}
      <circle cx="14" cy="14" r="9.2" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />
      <circle cx="14" cy="14" r="6.8" fill="#1e40af" />
      <polygon points="15,8.2 10.2,14.6 13.8,14.6 12.6,19.8 17.8,13 14.2,13" fill="#fef08a" />
    </svg>
  ),
  bastion: () => (
    <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
      <polygon
        points="10,3.5 18,3.5 24.5,10 24.5,18 18,24.5 10,24.5 3.5,18 3.5,10"
        fill="#2563eb"
        stroke="#1e40af"
        strokeWidth="1.4"
      />
      <rect x="4" y="4" width="4.5" height="4.5" rx="1" fill="#1e40af" transform="rotate(45 6.2 6.2)" />
      <rect x="19.5" y="4" width="4.5" height="4.5" rx="1" fill="#1e40af" transform="rotate(45 21.7 6.2)" />
      <rect x="4" y="19.5" width="4.5" height="4.5" rx="1" fill="#1e40af" transform="rotate(45 6.2 21.7)" />
      <rect x="19.5" y="19.5" width="4.5" height="4.5" rx="1" fill="#1e40af" transform="rotate(45 21.7 21.7)" />
      <rect x="14" y="10.2" width="12" height="3.2" rx="1" fill="#0f172a" />
      <rect x="14" y="14.6" width="12" height="3.2" rx="1" fill="#0f172a" />
      <rect x="24" y="10" width="2.4" height="3.6" fill="#f59e0b" />
      <rect x="24" y="14.4" width="2.4" height="3.6" fill="#f59e0b" />
      <circle cx="13" cy="14" r="5" fill="#2563eb" stroke="rgba(255,255,255,0.5)" strokeWidth="1" />
    </svg>
  ),
};

// Miniature SVG silhouettes matching the 5 canvas unit tiers 1:1
const UnitTierIcons: Record<UnitTier, React.FC<{ className?: string }>> = {
  1: ({ className = 'h-6 w-6' }) => (
    <svg viewBox="0 0 28 28" className={`${className} shrink-0`} aria-hidden="true">
      <path d="M22,14 Q14,7 7,9 Q5,14 7,19 Q14,21 22,14 Z" fill="#2563eb" stroke="#ffffff" strokeWidth="1.6" />
      <circle cx="15" cy="12.6" r="1.9" fill="rgba(255,255,255,0.6)" />
    </svg>
  ),
  2: ({ className = 'h-6 w-6' }) => (
    <svg viewBox="0 0 28 28" className={`${className} shrink-0`} aria-hidden="true">
      <rect x="6.5" y="6.5" width="9" height="15" rx="2.6" fill="#1e40af" stroke="#fbbf24" strokeWidth="1.6" />
      <path d="M23.5,14 Q15.5,7.2 8.2,9 L8.2,19 Q15.5,20.8 23.5,14 Z" fill="#2563eb" stroke="#fbbf24" strokeWidth="1.7" />
      <path d="M12.2,11.4 L16.2,14 L12.2,16.6" fill="none" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  3: ({ className = 'h-6 w-6' }) => (
    <svg viewBox="0 0 28 28" className={`${className} shrink-0`} aria-hidden="true">
      <rect x="6.5" y="6.2" width="5" height="3.2" rx="1" fill="#0f172a" />
      <rect x="16.5" y="6.2" width="5" height="3.2" rx="1" fill="#0f172a" />
      <rect x="6.5" y="18.6" width="5" height="3.2" rx="1" fill="#0f172a" />
      <rect x="16.5" y="18.6" width="5" height="3.2" rx="1" fill="#0f172a" />
      <rect x="4" y="8.6" width="20" height="10.8" rx="3.4" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
      <rect x="14.5" y="10.2" width="4.4" height="7.6" rx="1.4" fill="#e0f2fe" stroke="#1e293b" strokeWidth="0.9" />
      <rect x="6.4" y="10.6" width="6.2" height="6.8" rx="1.5" fill="#1e40af" />
      <circle cx="9.6" cy="14" r="1.9" fill="#fbbf24" />
    </svg>
  ),
  4: ({ className = 'h-6 w-6' }) => (
    <svg viewBox="0 0 28 28" className={`${className} shrink-0`} aria-hidden="true">
      <rect x="3.5" y="5.5" width="18" height="4.2" rx="1.6" fill="#0f172a" />
      <rect x="3.5" y="18.3" width="18" height="4.2" rx="1.6" fill="#0f172a" />
      <rect x="5" y="8.2" width="15" height="11.6" rx="2.4" fill="#2563eb" stroke="#ffffff" strokeWidth="1.4" />
      <rect x="12" y="12.2" width="13.5" height="3.6" rx="1" fill="#1e293b" />
      <rect x="23" y="11.6" width="3.2" height="4.8" rx="0.6" fill="#0f172a" />
      <circle cx="11.8" cy="14" r="4.6" fill="#1e40af" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="11.8" cy="14" r="2.2" fill="#2563eb" />
    </svg>
  ),
  5: ({ className = 'h-6 w-6' }) => (
    <svg viewBox="0 0 28 28" className={`${className} shrink-0`} aria-hidden="true">
      <rect x="2.5" y="4.5" width="19" height="4.8" rx="1.8" fill="#0f172a" />
      <rect x="2.5" y="18.7" width="19" height="4.8" rx="1.8" fill="#0f172a" />
      <rect x="4" y="7.4" width="16.5" height="13.2" rx="2.6" fill="#1e40af" stroke="#fbbf24" strokeWidth="1.8" />
      <rect x="5.6" y="9.2" width="13.2" height="9.6" rx="1.8" fill="#2563eb" stroke="#ffffff" strokeWidth="1.1" />
      <rect x="12" y="9.8" width="13.2" height="3.2" rx="1" fill="#0f172a" />
      <rect x="12" y="15" width="13.2" height="3.2" rx="1" fill="#0f172a" />
      <rect x="22.8" y="9.4" width="3.2" height="4" rx="0.6" fill="#f59e0b" />
      <rect x="22.8" y="14.6" width="3.2" height="4" rx="0.6" fill="#f59e0b" />
      <polygon points="9.2,8.8 14.2,8.8 16.8,11.4 16.8,16.6 14.2,19.2 9.2,19.2 6.6,16.6 6.6,11.4" fill="#1e40af" stroke="#fbbf24" strokeWidth="1.7" />
      <circle cx="11.7" cy="14" r="2.2" fill="#fef08a" />
    </svg>
  ),
};

const UNIT_TIERS: UnitTier[] = [1, 2, 3, 4, 5];

const LanguageSwitcher: React.FC<{
  value: Language;
  ariaLabel: string;
  onChange: (lang: Language) => void;
}> = ({ value, ariaLabel, onChange }) => (
  <div
    role="group"
    aria-label={ariaLabel}
    className="inline-flex h-11 items-center rounded-xl border border-slate-300 bg-[#f8faf7] p-1 shadow-xs"
  >
    {LANGUAGES.map((code) => {
      const active = value === code;
      return (
        <button
          key={code}
          type="button"
          onClick={() => onChange(code)}
          aria-pressed={active}
          className={`h-full rounded-lg px-2.5 text-sm font-extrabold uppercase tracking-wide transition-colors ${
            active
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-950'
          }`}
        >
          {code}
        </button>
      );
    })}
  </div>
);

export const GameHud: React.FC<GameHudProps> = ({
  snap,
  session,
  authReady,
  syncState,
  onStartLevel,
  onRestart,
  onNextLevel,
  onReturnTitle,
  onTogglePause,
  onToggleMute,
  onSetLanguage,
  onResetCampaign,
  onBuyUpgrade,
  onUpgradeSelected,
  onLogin,
  onSignup,
  onLogout,
}) => {
  const [panel, setPanel] = useState<OverlayPanel>('none');
  const [confirmReset, setConfirmReset] = useState(false);
  const tr = TRANSLATIONS[snap.language];
  const activeLevelName = getLevelDisplayName(getLevelById(snap.levelId), snap.language);

  // Enforce mandatory sign-in before accessing the game or menus
  if (!authReady) {
    return (
      <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-900/25 p-4 backdrop-blur-[2px]">
        <div className="rounded-2xl border border-slate-300 bg-[#f8faf7] px-8 py-6 text-center shadow-xl">
          <div className="font-display text-xl font-extrabold text-slate-900">
            Bastion · {tr.brandSub}
          </div>
          <div className="mt-2 text-sm font-semibold text-slate-600">{tr.authLoading}</div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <AccountModal
        language={snap.language}
        snap={snap}
        session={null}
        syncState={syncState}
        required
        onSetLanguage={onSetLanguage}
        onClose={() => {}}
        onLogin={onLogin}
        onSignup={onSignup}
        onLogout={onLogout}
      />
    );
  }

  const handleConfirmReset = () => {
    setConfirmReset(false);
    setPanel('none');
    onResetCampaign();
  };

  const closeAndStart = (lvlId: number) => {
    setPanel('none');
    onStartLevel(lvlId);
  };

  const canAffordAnyUpgrade = UPGRADE_KEYS.some((k) => {
    const cost = getUpgradeCost(k, snap.upgrades[k]);
    return cost > 0 && snap.gold >= cost;
  });

  // --- TITLE SCREEN ---
  if (snap.mode === 'TITLE') {
    return (
      <div className="pointer-events-none fixed inset-0 flex flex-col justify-between p-6 md:p-10 lg:p-14">
        {/* Top-right account, leaderboard, language, gold & audio controls */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setPanel('leaderboard')}
            className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-[#f8faf7] px-3.5 text-sm font-bold text-slate-800 shadow-xs transition-colors hover:border-amber-400 hover:bg-white hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Trophy className="h-4.5 w-4.5 text-amber-600" />
            <span className="hidden sm:inline">{tr.leaderboardBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setPanel('account')}
            className={`inline-flex h-11 max-w-[190px] items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-sm font-bold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              session
                ? 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                : 'border-slate-300 bg-[#f8faf7] text-slate-800 hover:bg-white hover:text-slate-950'
            }`}
          >
            <User className={`h-4.5 w-4.5 shrink-0 ${session ? 'text-blue-600' : 'text-slate-600'}`} />
            <span className="truncate">{session ? session.username : tr.accountBtn}</span>
          </button>
          <LanguageSwitcher
            value={snap.language}
            ariaLabel={tr.languageAria}
            onChange={onSetLanguage}
          />
          <div className="flex items-center gap-2 px-1 text-lg font-bold text-slate-900 tabular-nums">
            <Coins className="h-5 w-5 text-amber-600" />
            <span>{tr.goldCount(snap.gold)}</span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={snap.muted ? tr.muteOnAria : tr.muteOffAria}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-[#f8faf7] text-slate-800 shadow-xs transition-colors hover:bg-white hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {snap.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>

        {/* Left-anchored bespoke SVG lockup over calm daylight negative space */}
        <div className="pointer-events-auto my-auto max-w-xl">
          <div className="mb-6">
            <svg
              viewBox="0 0 340 104"
              className="h-auto w-[300px] sm:w-[370px] lg:w-[410px]"
              role="img"
              aria-label={`Bastion ${tr.brandSub}`}
            >
              {/* Stylized isometric bastion tower emblem */}
              <g transform="translate(2, 10) scale(1.1)">
                <polygon points="34,6 60,20 60,54 34,68 8,54 8,20" fill="#1e40af" />
                <polygon points="34,2 60,16 34,30 8,16" fill="#2563eb" />
                <polygon points="8,20 34,34 34,68 8,54" fill="#1d4ed8" />
                <polygon points="60,20 34,34 34,68 60,54" fill="#3b82f6" />
                <polygon points="34,8 49,16 34,24 19,16" fill="#ffffff" />
                <circle cx="34" cy="16" r="3.8" fill="#f59e0b" />
                <rect x="19" y="38" width="5" height="9" rx="1.5" fill="rgba(255,255,255,0.7)" />
                <rect x="44" y="38" width="5" height="9" rx="1.5" fill="rgba(255,255,255,0.9)" />
              </g>

              <text
                x="88"
                y="58"
                fill="#0f172a"
                style={{
                  fontFamily: '"Outfit", sans-serif',
                  fontSize: '54px',
                  fontWeight: 800,
                  letterSpacing: '-0.03em',
                }}
              >
                Bastion
              </text>
              <text
                x="90"
                y="82"
                fill="#2563eb"
                style={{
                  fontFamily: '"Outfit", sans-serif',
                  fontSize: '20px',
                  fontWeight: 700,
                  letterSpacing: '0.2em',
                }}
              >
                {tr.brandSub}
              </text>
            </svg>
          </div>

          <p className="mb-8 max-w-md text-lg font-medium leading-relaxed text-slate-800">
            {tr.titleTagline}
          </p>

          <div className="flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={() => onStartLevel(snap.unlockedLevel)}
              className="inline-flex h-14 items-center gap-3 whitespace-nowrap rounded-xl bg-blue-600 px-8 text-lg font-bold text-white shadow-sm transition-transform hover:bg-blue-700 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>
                {snap.unlockedLevel > 1
                  ? tr.playLevelBtn(snap.unlockedLevel)
                  : tr.playBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPanel('levels')}
              className="inline-flex h-14 items-center whitespace-nowrap rounded-xl border border-slate-300 bg-[#f8faf7] px-6 text-base font-bold text-slate-900 shadow-xs transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {tr.levelsBtn(snap.unlockedLevel, snap.totalLevels)}
            </button>

            <button
              type="button"
              onClick={() => setPanel('upgrades')}
              className="inline-flex h-14 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-[#f8faf7] px-6 text-base font-bold text-slate-900 shadow-xs transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <span>{tr.defensesBtn}</span>
              {canAffordAnyUpgrade && (
                <ArrowUp className="h-5 w-5 text-amber-600" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Larger flat control hint line + subtle campaign reset control */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="pointer-events-none flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-semibold text-slate-700">
            <span>{tr.controlsDrag}</span>
            <span aria-hidden="true">·</span>
            <span>{tr.controlsSlice}</span>
            <span aria-hidden="true">·</span>
            <span>{tr.controlsUpgrade}</span>
            <span aria-hidden="true">·</span>
            <span>{tr.controlsEnter}</span>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {confirmReset ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-300 bg-[#f8faf7] px-3 py-1.5 shadow-xs">
                <span className="text-xs font-bold text-red-700">{tr.resetConfirmHint}</span>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="rounded-lg bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700"
                >
                  {tr.resetConfirmBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200/70"
                >
                  {tr.cancelBtn}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/90 bg-[#f8faf7]/90 px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs transition-colors hover:border-red-400 hover:bg-white hover:text-red-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{tr.resetGameBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-panels (Levels / Armory / Account / Leaderboard) */}
        {panel === 'levels' && (
          <LevelSelectModal
            snap={snap}
            isAdmin={Boolean(session?.isAdmin)}
            onClose={() => setPanel('none')}
            onSelectLevel={closeAndStart}
          />
        )}
        {panel === 'upgrades' && (
          <UpgradesModal
            snap={snap}
            onClose={() => setPanel('none')}
            onBuy={onBuyUpgrade}
          />
        )}
        {panel === 'account' && (
          <AccountModal
            language={snap.language}
            snap={snap}
            session={session}
            syncState={syncState}
            onClose={() => setPanel('none')}
            onLogin={onLogin}
            onSignup={onSignup}
            onLogout={onLogout}
          />
        )}
        {panel === 'leaderboard' && (
          <LeaderboardModal
            language={snap.language}
            session={session}
            onClose={() => setPanel('none')}
          />
        )}
      </div>
    );
  }

  // --- ACTIVE PLAY / PAUSED / END SCREENS ---
  const showTowerAction =
    snap.mode === 'PLAYING' && snap.selectedTowerId && snap.selectedTowerLevel > 0;

  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col justify-between">
      {/* Top Perimeter HUD Bar: compact 2-row on phones so no controls ever clip off-screen */}
      <div className="flex flex-col gap-1.5 px-2.5 pt-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5 sm:pt-3">
        <div className="flex items-center justify-between gap-2 sm:contents">
          {/* Left: Level metadata */}
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-slate-300 bg-[#f8faf7]/95 px-2 py-1 shadow-xs sm:gap-2.5 sm:px-4 sm:py-2">
            <button
              type="button"
              onClick={onReturnTitle}
              aria-label={tr.menuAria}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/80 hover:text-slate-950 sm:h-9 sm:w-9"
            >
              <Home className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
            </button>
            <span className="h-4 w-px bg-slate-300 sm:h-5" aria-hidden="true" />
            <div className="flex items-center gap-2 whitespace-nowrap text-sm sm:text-lg">
              <span className="font-display font-extrabold text-slate-900 tabular-nums">
                {tr.lvlShort(snap.levelId)}
              </span>
              <span className="hidden text-slate-400 sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden font-semibold text-slate-700 sm:inline">
                {activeLevelName}
              </span>
            </div>
          </div>

          {/* Right: Timer, Gold, Audio, Restart, Pause */}
          <div className="pointer-events-auto flex items-center gap-0.5 rounded-xl border border-slate-300 bg-[#f8faf7]/95 p-0.5 shadow-xs sm:order-3 sm:gap-1 sm:p-1">
            <div className="hidden items-center px-3 text-base font-bold text-slate-900 tabular-nums lg:flex">
              <span>{formatTime(snap.elapsedTime)}</span>
            </div>
            <span className="hidden h-5 w-px bg-slate-300 lg:block" aria-hidden="true" />
            <div className="flex items-center gap-1 px-2 text-sm font-bold text-amber-700 tabular-nums sm:gap-1.5 sm:px-2.5 sm:text-base">
              <Coins className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              <span>{snap.gold}</span>
            </div>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={snap.muted ? tr.muteOnAria : tr.muteOffAria}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/80 hover:text-slate-950 sm:h-10 sm:w-10"
            >
              {snap.muted ? (
                <VolumeX className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
              ) : (
                <Volume2 className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
              )}
            </button>
            <button
              type="button"
              onClick={onRestart}
              aria-label={tr.restartAria}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/80 hover:text-slate-950 sm:h-10 sm:w-10"
            >
              <RotateCcw className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
            </button>
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={tr.pauseAria}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/80 hover:text-slate-950 sm:h-10 sm:w-10"
            >
              <Pause className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
            </button>
          </div>
        </div>

        {/* Center (row 2 on phones): Dominance Progress Bar */}
        <div className="flex w-full flex-col items-center gap-0.5 px-1 sm:order-2 sm:min-w-[140px] sm:max-w-[380px] sm:flex-1 sm:gap-1">
          <div className="flex w-full items-center justify-between text-xs font-bold tabular-nums sm:text-[15px]">
            <span className="text-blue-700">{tr.youLabel(snap.playerTroops)}</span>
            <span className="text-slate-600">
              {tr.towersLabel(snap.playerTowers, snap.totalTowers)}
            </span>
            <span className="text-red-700">
              {tr.enemyLabel(snap.enemyATroops + snap.enemyBTroops)}
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-300/90 sm:h-3">
            <div
              className="h-full bg-blue-600 transition-all duration-150"
              style={{ width: `${Math.round(snap.playerShare * 100)}%` }}
            />
            {snap.enemyBShare > 0.005 && (
              <div
                className="h-full bg-amber-500 transition-all duration-150"
                style={{ width: `${Math.round(snap.enemyBShare * 100)}%` }}
              />
            )}
            <div
              className="h-full bg-red-600 transition-all duration-150"
              style={{ width: `${Math.round(snap.enemyAShare * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Bottom edge: Clear Tower Type Visual Legend + Contextual Upgrade Action */}
      <div className="flex items-end justify-between gap-2 px-2.5 pb-2 sm:gap-4 sm:px-5 sm:pb-3">
        {/* Visual tower-type legend + compact 5-tier unit strip */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5">
          <div className="hidden items-center gap-4 rounded-xl border border-slate-300/90 bg-[#f8faf7]/95 px-4 py-2 text-sm font-semibold text-slate-800 shadow-xs md:flex">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <TowerLegendIcons.caserne />
              <span>{tr.towerBarracks}</span>
            </span>
            <span className="h-4 w-px bg-slate-300" aria-hidden="true" />
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <TowerLegendIcons.rapide />
              <span>
                {tr.towerFast} <span className="font-bold text-amber-700">+40%</span>
              </span>
            </span>
            <span className="h-4 w-px bg-slate-300" aria-hidden="true" />
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <TowerLegendIcons.bastion />
              <span>{tr.towerBastion}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setPanel('units')}
            aria-label={tr.unitsBtnAria}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300/90 bg-[#f8faf7]/95 px-2.5 py-1.5 text-sm font-bold text-slate-800 shadow-xs transition-colors hover:border-blue-500 hover:bg-white sm:gap-1.5 sm:px-3"
          >
            {UNIT_TIERS.map((tier) => {
              const Icon = UnitTierIcons[tier];
              return <Icon key={tier} className="h-5 w-5 sm:h-6 sm:w-6" />;
            })}
            <span className="ml-0.5 hidden text-xs font-extrabold text-slate-700 sm:ml-1 sm:inline">
              {tr.unitsBtn}
            </span>
          </button>
        </div>

        {/* Selected Tower Upgrade CTA */}
        <div className="pointer-events-auto ml-auto md:mx-0">
          {showTowerAction ? (
            <button
              type="button"
              onClick={onUpgradeSelected}
              disabled={!snap.selectedTowerCanUpgrade}
              className={`inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-sm font-bold shadow-sm transition-transform active:scale-[0.98] sm:h-12 sm:gap-2 sm:px-6 sm:text-base ${
                snap.selectedTowerCanUpgrade
                  ? 'border-amber-600 bg-amber-500 text-white hover:bg-amber-600'
                  : 'border-slate-300 bg-[#f8faf7]/95 text-slate-600'
              }`}
            >
              <ArrowUp className="h-4 w-4 sm:h-5 sm:w-5" />
              <span>
                {snap.selectedTowerLevel >= 3
                  ? tr.towerMaxLevel
                  : tr.upgradeTowerBtn(snap.selectedTowerLevel + 1, snap.selectedTowerCost)}
              </span>
            </button>
          ) : snap.levelId === 1 && snap.elapsedTime < 14 ? (
            <div className="rounded-xl border border-slate-300/80 bg-[#f8faf7]/95 px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-xs sm:px-4 sm:py-2 sm:text-sm">
              {tr.level1Tip}
            </div>
          ) : null}
        </div>
      </div>

      {/* PAUSE MODAL */}
      {snap.mode === 'PAUSED' && (
        <div className="fade-enter pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-900/40 p-2.5 sm:p-4">
          <div className="panel-enter max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-300 bg-[#f8faf7] p-5 shadow-xl sm:p-8">
            <div className="mb-1 flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-600">
                {tr.lvlShort(snap.levelId)} · {activeLevelName}
              </div>
              <LanguageSwitcher
                value={snap.language}
                ariaLabel={tr.languageAria}
                onChange={onSetLanguage}
              />
            </div>
            <h2 className="font-display mb-6 text-3xl font-extrabold text-slate-900">
              {tr.pauseTitle}
            </h2>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onTogglePause}
                className="inline-flex h-13 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-blue-600 px-6 text-base font-bold text-white transition-colors hover:bg-blue-700"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>{tr.resumeBtn}</span>
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="inline-flex h-13 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-6 text-base font-semibold text-slate-900 transition-colors hover:bg-slate-50"
              >
                <RotateCcw className="h-5 w-5" />
                <span>{tr.restartBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setPanel('upgrades')}
                className="inline-flex h-13 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-6 text-base font-semibold text-slate-900 transition-colors hover:bg-slate-50"
              >
                <Shield className="h-5 w-5 text-amber-600" />
                <span>{tr.defensesWithGold(snap.gold)}</span>
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPanel('leaderboard')}
                  className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <Trophy className="h-4 w-4 text-amber-600" />
                  <span>{tr.leaderboardBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('account')}
                  className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <User className={`h-4 w-4 shrink-0 ${session ? 'text-blue-600' : 'text-slate-600'}`} />
                  <span className="truncate">{session ? session.username : tr.accountBtn}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onReturnTitle}
                className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 text-base font-medium text-slate-600 transition-colors hover:text-slate-900"
              >
                <Home className="h-4.5 w-4.5" />
                <span>{tr.returnTitleBtn}</span>
              </button>

              <div className="mt-1 border-t border-slate-200 pt-3">
                {confirmReset ? (
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-red-200 bg-red-50/70 p-3">
                    <span className="text-center text-xs font-bold text-red-800">
                      {tr.resetConfirmHint}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmReset}
                        className="rounded-lg bg-red-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                      >
                        {tr.resetConfirmBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {tr.cancelBtn}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold text-red-700 transition-colors hover:bg-red-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{tr.resetGameBtn}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY MODAL */}
      {snap.mode === 'VICTORY' && (
        <div className="fade-enter pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-900/40 p-2.5 sm:p-4">
          <div className="panel-enter max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-300 bg-[#f8faf7] p-5 shadow-xl sm:p-8">
            <div className="mb-3 flex items-center justify-center gap-2">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`h-10 w-10 ${
                    s <= snap.lastStars
                      ? 'fill-amber-400 text-amber-500'
                      : 'fill-slate-200 text-slate-300'
                  }`}
                />
              ))}
            </div>
            <div className="mb-1 text-center text-sm font-bold text-blue-700">
              {tr.levelConquered(snap.levelId)}
            </div>
            <h2 className="font-display mb-6 text-center text-4xl font-extrabold text-slate-900">
              {tr.victoryTitle}
            </h2>

            <div className="mb-7 grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200 py-4 text-center">
              <div>
                <div className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                  {formatTime(snap.elapsedTime)}
                </div>
                <div className="text-sm font-medium text-slate-600">{tr.statTime}</div>
              </div>
              <div>
                <div className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                  {snap.capturesCount}
                </div>
                <div className="text-sm font-medium text-slate-600">{tr.statCaptures}</div>
              </div>
              <div>
                <div className="font-display text-2xl font-extrabold text-amber-600 tabular-nums">
                  +{tr.goldCount(snap.lastRewardGold)}
                </div>
                <div className="text-sm font-medium text-slate-600">{tr.statReward}</div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {snap.levelId < snap.totalLevels ? (
                <button
                  type="button"
                  onClick={onNextLevel}
                  className="inline-flex h-14 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-blue-600 px-6 text-lg font-bold text-white transition-colors hover:bg-blue-700"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>{tr.nextLevelBtn(snap.levelId + 1)}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="inline-flex h-14 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-blue-600 px-6 text-lg font-bold text-white transition-colors hover:bg-blue-700"
                >
                  <Home className="h-5 w-5" />
                  <span>{tr.campaignCompleteBtn}</span>
                </button>
              )}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPanel('upgrades')}
                  className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <Coins className="h-4.5 w-4.5 text-amber-600" />
                  <span>{tr.defensesBtn} ({snap.gold})</span>
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <RotateCcw className="h-4.5 w-4.5" />
                  <span>{tr.replayBtn}</span>
                </button>
              </div>
              {snap.levelId < snap.totalLevels ? (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPanel('leaderboard')}
                    className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 transition-colors hover:border-amber-400 hover:bg-slate-50"
                  >
                    <Trophy className="h-4 w-4 text-amber-600" />
                    <span>{tr.leaderboardBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onReturnTitle}
                    className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50"
                  >
                    <Home className="h-4 w-4 text-slate-600" />
                    <span>{tr.homeBtn}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPanel('leaderboard')}
                  className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 transition-colors hover:border-amber-400 hover:bg-slate-50"
                >
                  <Trophy className="h-4 w-4 text-amber-600" />
                  <span>{tr.leaderboardBtn}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DEFEAT MODAL */}
      {snap.mode === 'DEFEAT' && (
        <div className="fade-enter pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-900/40 p-2.5 sm:p-4">
          <div className="panel-enter max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-300 bg-[#f8faf7] p-5 shadow-xl sm:p-8">
            <div className="mb-1 text-center text-sm font-bold text-red-700">
              {tr.lvlShort(snap.levelId)} · {activeLevelName}
            </div>
            <h2 className="font-display mb-3 text-center text-4xl font-extrabold text-slate-900">
              {tr.defeatTitle}
            </h2>
            <p className="mb-7 text-center text-base text-slate-700">
              {tr.defeatHint}
            </p>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onRestart}
                className="inline-flex h-14 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-blue-600 px-6 text-lg font-bold text-white transition-colors hover:bg-blue-700"
              >
                <RotateCcw className="h-5 w-5" />
                <span>{tr.replayBtn}</span>
              </button>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPanel('upgrades')}
                  className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <Shield className="h-4.5 w-4.5 text-amber-600" />
                  <span>{tr.defensesBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <Home className="h-4.5 w-4.5" />
                  <span>{tr.homeBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upgrades / Units / Account / Leaderboard drawers accessible from active screens */}
      {panel === 'upgrades' && (
        <UpgradesModal
          snap={snap}
          onClose={() => setPanel('none')}
          onBuy={onBuyUpgrade}
        />
      )}
      {panel === 'units' && (
        <UnitsGuideModal language={snap.language} onClose={() => setPanel('none')} />
      )}
      {panel === 'account' && (
        <AccountModal
          language={snap.language}
          snap={snap}
          session={session}
          syncState={syncState}
          onClose={() => setPanel('none')}
          onLogin={onLogin}
          onSignup={onSignup}
          onLogout={onLogout}
        />
      )}
      {panel === 'leaderboard' && (
        <LeaderboardModal
          language={snap.language}
          session={session}
          onClose={() => setPanel('none')}
        />
      )}
    </div>
  );
};

// --- Chapter-Paginated Level Selection Modal (scales cleanly to hundreds of levels) ---
const LevelSelectModal: React.FC<{
  snap: HudSnapshot;
  isAdmin: boolean;
  onClose: () => void;
  onSelectLevel: (id: number) => void;
}> = ({ snap, isAdmin, onClose, onSelectLevel }) => {
  const tr = TRANSLATIONS[snap.language];
  const totalChapters = getChapterCount();
  const [chapter, setChapter] = useState(() => getChapterForLevel(snap.unlockedLevel));
  const levels = getLevelsInChapter(chapter);
  const firstId = levels[0]?.id ?? 1;
  const lastId = levels[levels.length - 1]?.id ?? LEVELS.length;
  const chapterStars = levels.reduce((sum, l) => sum + (snap.starsByLevel[l.id] ?? 0), 0);
  const chapterMaxStars = levels.length * 3;

  return (
    <div className="fade-enter pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-900/40 p-2.5 sm:p-4">
      <div className="panel-enter flex max-h-[92dvh] w-full max-w-4xl flex-col rounded-2xl border border-slate-300 bg-[#f8faf7] p-4 shadow-xl sm:p-7">
        <div className="mb-3 flex shrink-0 items-center justify-between gap-3 sm:mb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-xl font-extrabold text-slate-900 sm:text-3xl">
                {tr.chooseLevelTitle}
              </h2>
              {isAdmin && (
                <span className="shrink-0 rounded-md bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white sm:text-xs">
                  {tr.adminBadge}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-slate-600 sm:text-base">
              {isAdmin
                ? tr.adminUnlockedSub(LEVELS.length)
                : tr.chooseLevelSub(snap.unlockedLevel, LEVELS.length)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr.closeAria}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-slate-950 sm:h-11 sm:w-11"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Chapter navigation bar */}
        <div className="mb-3 flex shrink-0 items-center gap-1.5 sm:mb-4 sm:gap-2">
          <button
            type="button"
            disabled={chapter <= 1}
            onClick={() => setChapter((c) => Math.max(1, c - 1))}
            aria-label="Prev"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 sm:h-10 sm:w-10"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="flex flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
            {Array.from({ length: totalChapters }, (_, i) => {
              const ch = i + 1;
              const chLevels = getLevelsInChapter(ch);
              const chStart = chLevels[0]?.id ?? 1;
              const chEnd = chLevels[chLevels.length - 1]?.id ?? chStart;
              const active = ch === chapter;
              const chLocked = !isAdmin && chStart > snap.unlockedLevel;
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChapter(ch)}
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold whitespace-nowrap tabular-nums transition-colors sm:h-10 sm:px-3 sm:text-sm ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                      : chLocked
                        ? 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200/70'
                        : 'border-slate-300 bg-white text-slate-800 hover:border-blue-400'
                  }`}
                >
                  {chLocked && <Lock className="h-3 w-3" />}
                  <span>
                    {getChapterShortLabel(ch, snap.language)} · {chStart}–{chEnd}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={chapter >= totalChapters}
            onClick={() => setChapter((c) => Math.min(totalChapters, c + 1))}
            aria-label="Next"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 sm:h-10 sm:w-10"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-2.5 flex shrink-0 items-center justify-between text-xs font-bold text-slate-600 tabular-nums sm:mb-3 sm:text-sm">
          <span>
            {getChapterShortLabel(chapter, snap.language)} ({firstId}–{lastId})
          </span>
          <span className="inline-flex items-center gap-1 text-amber-700">
            <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
            <span>
              {chapterStars} / {chapterMaxStars}
            </span>
          </span>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-5 sm:gap-3">
          {levels.map((lvl) => {
            const unlocked = isAdmin || lvl.id <= snap.unlockedLevel;
            const stars = snap.starsByLevel[lvl.id] ?? 0;
            const best = snap.bestTimeByLevel[lvl.id];
            const lvlName = getLevelDisplayName(lvl, snap.language);
            return (
              <button
                key={lvl.id}
                type="button"
                disabled={!unlocked}
                onClick={() => onSelectLevel(lvl.id)}
                className={`flex flex-col items-start justify-between rounded-xl border p-3.5 text-left transition-colors ${
                  unlocked
                    ? 'border-slate-300 bg-white hover:border-blue-500 hover:bg-blue-50/40'
                    : 'cursor-not-allowed border-slate-200 bg-slate-100/80 opacity-70'
                }`}
              >
                <div className="mb-2 flex w-full items-center justify-between">
                  <span className="font-display text-xl font-extrabold text-slate-900 tabular-nums sm:text-2xl">
                    {lvl.id}
                  </span>
                  {unlocked ? (
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            s <= stars
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-slate-300'
                          }`}
                        />
                      ))}
                    </div>
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </div>
                <div className="text-sm font-bold leading-snug text-slate-900">
                  {lvlName}
                </div>
                <div className="mt-1.5 text-xs font-medium text-slate-600 tabular-nums">
                  {best !== undefined ? tr.bestTime(formatTime(best)) : tr.goldCount(lvl.goldReward)}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// --- Permanent Defense Upgrades Modal ---
const UpgradesModal: React.FC<{
  snap: HudSnapshot;
  onClose: () => void;
  onBuy: (key: UpgradeKey) => void;
}> = ({ snap, onClose, onBuy }) => {
  const tr = TRANSLATIONS[snap.language];
  return (
    <div className="fade-enter pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-900/40 p-2.5 sm:p-4">
      <div className="panel-enter flex max-h-[92dvh] w-full max-w-xl flex-col rounded-2xl border border-slate-300 bg-[#f8faf7] p-4 shadow-xl sm:p-6">
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2.5 sm:mb-4 sm:gap-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-xl font-extrabold leading-tight text-slate-900 sm:text-3xl">
              {tr.upgradesTitle}
            </h2>
            <p className="truncate text-xs font-medium text-slate-600 sm:text-sm">
              {tr.upgradesSub}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-sm font-extrabold text-amber-700 tabular-nums sm:text-base">
              <Coins className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              <span>{snap.gold.toLocaleString(snap.language)}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr.closeAria}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-slate-950 sm:h-10 sm:w-10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 divide-y divide-slate-200 overflow-y-auto border-y border-slate-200 pr-0.5">
          {UPGRADE_KEYS.map((key) => {
            const meta = UPGRADE_META[key];
            const textMeta = tr.upgradeMeta[key];
            const lvl = snap.upgrades[key];
            const cost = getUpgradeCost(key, lvl);
            const canBuy = cost > 0 && snap.gold >= cost;
            const curBonus = getUpgradeBonus(key, lvl).primary;
            const nextBonus = getUpgradeBonus(key, lvl + 1).primary;
            const deltaPct = Math.round((nextBonus - curBonus) * 1000) / 10;
            const capRatio = Math.min(100, Math.round((curBonus / meta.primaryCap) * 1000) / 10);
            const capLabel = formatUpgradePercent(meta.primaryCap);
            const deltaText =
              deltaPct < 0.1
                ? deltaPct.toFixed(2)
                : Number.isInteger(deltaPct)
                  ? String(deltaPct)
                  : deltaPct.toFixed(1);
            const Icon = UPGRADE_ICONS[key];

            return (
              <div key={key} className="py-3 sm:py-3.5">
                {/* Line 1: Icon + Name + Level Badge + Buy Button */}
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-200/80 text-slate-900 sm:h-11 sm:w-11">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-base font-extrabold text-slate-900 sm:text-lg">
                          {textMeta.label}
                        </span>
                        <span className="shrink-0 rounded-md bg-slate-200/90 px-1.5 py-0.5 text-xs font-extrabold text-slate-700 tabular-nums">
                          {tr.lvlShort(lvl)}
                        </span>
                      </div>
                      <div className="truncate text-xs font-medium text-slate-600 sm:text-sm">
                        {textMeta.shortDesc}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onBuy(key)}
                    className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-sm font-extrabold tabular-nums transition-colors sm:h-11 sm:px-4 sm:text-base ${
                      canBuy
                        ? 'bg-amber-500 text-white shadow-xs hover:bg-amber-600'
                        : 'border border-slate-300 bg-white text-slate-400'
                    }`}
                  >
                    <Coins className="h-4 w-4" />
                    <span>{cost.toLocaleString(snap.language)}</span>
                  </button>
                </div>

                {/* Line 2: Full-width clear bonus line + cap progress bar */}
                <div className="mt-2 sm:pl-14">
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className="text-blue-700">{formatUpgradePercent(curBonus)}</span>
                      <span className="text-slate-400">→</span>
                      <span className="text-emerald-700">{formatUpgradePercent(nextBonus)}</span>
                      <span className="text-xs font-bold text-emerald-600">(+{deltaText}%)</span>
                    </div>
                    <span className="text-xs font-semibold text-slate-500">/ {capLabel}</span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-200"
                      style={{ width: `${capRatio}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// --- 5 Unit Tiers Visual Guide Modal ---
const UnitsGuideModal: React.FC<{ language: Language; onClose: () => void }> = ({
  language,
  onClose,
}) => {
  const tr = TRANSLATIONS[language];
  return (
    <div className="fade-enter pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-900/40 p-2.5 sm:p-4">
      <div className="panel-enter flex max-h-[92dvh] w-full max-w-xl flex-col rounded-2xl border border-slate-300 bg-[#f8faf7] p-4 shadow-xl sm:p-6">
        <div className="mb-3 flex shrink-0 items-center justify-between gap-3 sm:mb-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-extrabold leading-tight text-slate-900 sm:text-3xl">
              {tr.unitsTitle}
            </h2>
            <p className="text-xs font-medium text-slate-600 sm:text-sm">
              {tr.unitsSub}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr.closeAria}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-slate-950 sm:h-10 sm:w-10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-slate-200 overflow-y-auto border-y border-slate-200 pr-0.5">
          {UNIT_TIERS.map((tier) => {
            const info = UNIT_TIER_META[tier];
            const labels = tr.unitNames[tier];
            const Icon = UnitTierIcons[tier];
            return (
              <div key={tier} className="flex items-center justify-between gap-2.5 py-2.5 sm:gap-4 sm:py-3.5">
                <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-200/70 sm:h-12 sm:w-12">
                    <Icon className="h-7 w-7 sm:h-9 sm:w-9" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 sm:text-base">
                      <span className="text-blue-700 tabular-nums">{tier}.</span>
                      <span className="truncate">{labels.name}</span>
                    </div>
                    <div className="truncate text-xs font-medium text-slate-600 sm:text-sm">
                      {labels.unlockHint}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5 text-right text-xs font-bold tabular-nums sm:gap-3.5 sm:text-sm">
                  <div>
                    <div className="text-emerald-700">±{info.towerImpact}</div>
                    <div className="text-[11px] font-medium text-slate-500 sm:text-xs">{tr.colTower}</div>
                  </div>
                  <div>
                    <div className="text-slate-900">{info.cost}</div>
                    <div className="text-[11px] font-medium text-slate-500 sm:text-xs">{tr.colCost}</div>
                  </div>
                  <div>
                    <div className="text-blue-700">{info.hp.toFixed(info.hp % 1 === 0 ? 0 : 1)}</div>
                    <div className="text-[11px] font-medium text-slate-500 sm:text-xs">{tr.colPower}</div>
                  </div>
                  <div className="hidden sm:block">
                    <div className="text-amber-700">{info.speed}</div>
                    <div className="text-xs font-medium text-slate-500">{tr.colSpeed}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
