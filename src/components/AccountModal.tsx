import React, { useState } from 'react';
import { Eye, EyeOff, LogOut, UserCheck, X } from 'lucide-react';
import { AuthSession, computeTotalStars, isUsernameInPublicLeaderboard } from '../game/cloudService';
import { Language, LANGUAGES, TRANSLATIONS } from '../game/i18n';
import { HudSnapshot } from '../game/types';

export type SyncState = 'idle' | 'syncing' | 'saved' | 'error';

interface AccountModalProps {
  language: Language;
  snap: HudSnapshot;
  session: AuthSession | null;
  syncState: SyncState;
  required?: boolean;
  onSetLanguage?: (lang: Language) => void;
  onClose: () => void;
  onLogin: (username: string, password: string) => Promise<void>;
  onSignup: (username: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

function mapAuthError(err: unknown, tr: (typeof TRANSLATIONS)[Language]): { message: string; suggestSignup?: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string })?.code ?? '';

  if (raw === 'INVALID_USERNAME' || code === 'auth/invalid-email') {
    return { message: tr.authErrInvalidUsername };
  }
  if (raw === 'WEAK_PASSWORD' || code === 'auth/weak-password') {
    return { message: tr.authErrWeakPassword };
  }
  if (code === 'auth/email-already-in-use') {
    return { message: tr.authErrUsernameTaken };
  }
  if (code === 'auth/user-not-found') {
    return { message: tr.authErrUserNotFound, suggestSignup: true };
  }
  if (code === 'auth/wrong-password') {
    return { message: tr.authErrWrongPassword };
  }
  if (code === 'auth/invalid-credential') {
    return { message: tr.authErrInvalidCreds, suggestSignup: true };
  }
  if (code === 'auth/operation-not-allowed') {
    return { message: tr.authErrProviderDisabled };
  }
  if (code === 'auth/too-many-requests') {
    return { message: tr.authErrTooManyRequests };
  }
  return { message: tr.authErrGeneric };
}

export const AccountModal: React.FC<AccountModalProps> = ({
  language,
  snap,
  session,
  syncState,
  required = false,
  onSetLanguage,
  onClose,
  onLogin,
  onSignup,
  onLogout,
}) => {
  const tr = TRANSLATIONS[language];
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [suggestSignup, setSuggestSignup] = useState(false);

  const totalStars = computeTotalStars(snap.starsByLevel);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuggestSignup(false);
    setBusy(true);
    try {
      if (tab === 'login') {
        await onLogin(username, password);
      } else {
        await onSignup(username, password);
      }
      setPassword('');
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (tab === 'login' && code === 'auth/invalid-credential') {
        const exists = await isUsernameInPublicLeaderboard(username);
        if (exists) {
          setErrorMsg(tr.authErrWrongPassword);
          setSuggestSignup(false);
        } else {
          setErrorMsg(tr.authErrInvalidCreds);
          setSuggestSignup(true);
        }
      } else {
        const mapped = mapAuthError(err, tr);
        setErrorMsg(mapped.message);
        setSuggestSignup(Boolean(tab === 'login' && mapped.suggestSignup));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onLogout();
      onClose();
    } catch (err) {
      setErrorMsg(mapAuthError(err, tr).message);
      setSuggestSignup(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fade-enter pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-2.5 backdrop-blur-[2px] sm:p-4">
      <div className="panel-enter max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-300 bg-[#f8faf7] p-4 shadow-xl sm:p-7">
        <div className="mb-4 flex items-start justify-between gap-3 sm:mb-5">
          <div className="min-w-0">
            {required && (
              <div className="mb-1 text-xs font-extrabold uppercase tracking-[0.18em] text-blue-600">
                Bastion · {tr.brandSub}
              </div>
            )}
            <h2 className="font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {session ? tr.authLoggedTitle : tab === 'login' ? tr.authTitleLogin : tr.authTitleSignup}
            </h2>
            {!session && (
              <p className="mt-1 text-sm font-medium text-slate-600">
                {required ? tr.authRequiredSubtitle : tr.authSubtitle}
              </p>
            )}
          </div>
          {required && onSetLanguage ? (
            <div
              role="group"
              aria-label={tr.languageAria}
              className="inline-flex shrink-0 items-center rounded-xl border border-slate-300 bg-white p-0.5 shadow-xs"
            >
              {LANGUAGES.map((code) => {
                const active = language === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onSetLanguage(code)}
                    aria-pressed={active}
                    className={`rounded-lg px-2 py-1.5 text-xs font-extrabold uppercase transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          ) : !required ? (
            <button
              type="button"
              onClick={onClose}
              aria-label={tr.closeAria}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-slate-950"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        {session ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3.5 rounded-xl border border-slate-300 bg-white p-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <UserCheck className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {tr.authConnectedAs}
                </div>
                <div className="flex items-center gap-2">
                  <div className="truncate font-display text-xl font-extrabold text-slate-900">
                    {session.username}
                  </div>
                  {session.isAdmin && (
                    <span className="shrink-0 rounded-md bg-amber-500 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                      {tr.adminBadge}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-xs font-bold text-blue-700 tabular-nums">
                  {tr.authProgressLine(snap.unlockedLevel, totalStars, snap.gold)}
                </div>
              </div>
            </div>

            <div className="text-sm font-semibold text-slate-600">
              {syncState === 'syncing'
                ? tr.authSyncing
                : syncState === 'error'
                  ? tr.authSyncError
                  : tr.authSyncSaved}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleLogout}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-base font-bold text-slate-900 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
            >
              <LogOut className="h-4.5 w-4.5" />
              <span>{tr.authLogoutBtn}</span>
            </button>
          </div>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setErrorMsg(null);
                  setSuggestSignup(false);
                }}
                className={`h-10 rounded-lg text-sm font-extrabold transition-colors ${
                  tab === 'login'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {tr.authTabLogin}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('signup');
                  setErrorMsg(null);
                  setSuggestSignup(false);
                }}
                className={`h-10 rounded-lg text-sm font-extrabold transition-colors ${
                  tab === 'signup'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {tr.authTabSignup}
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="bastion-username"
                  className="mb-1.5 block text-sm font-bold text-slate-800"
                >
                  {tr.authUsernameLabel}
                </label>
                <input
                  id="bastion-username"
                  type="text"
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={tr.authUsernamePlaceholder}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base font-medium text-slate-900 outline-none transition-colors focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="bastion-password"
                  className="mb-1.5 block text-sm font-bold text-slate-800"
                >
                  {tr.authPasswordLabel}
                </label>
                <div className="relative">
                  <input
                    id="bastion-password"
                    type={showPwd ? 'text' : 'password'}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={6}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr.authPasswordPlaceholder}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-4 pr-12 text-base font-medium text-slate-900 outline-none transition-colors focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? tr.authHidePwd : tr.authShowPwd}
                    className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    {showPwd ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-semibold leading-snug text-red-700"
                >
                  <div>{errorMsg}</div>
                  {suggestSignup && (
                    <button
                      type="button"
                      onClick={() => {
                        setTab('signup');
                        setErrorMsg(null);
                        setSuggestSignup(false);
                      }}
                      className="mt-1.5 inline-flex text-xs font-extrabold text-blue-700 underline underline-offset-2 hover:text-blue-900"
                    >
                      {tr.authErrSwitchToSignup} →
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-6 text-base font-extrabold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
              >
                {busy
                  ? tr.authLoading
                  : tab === 'login'
                    ? tr.authSubmitLogin
                    : tr.authSubmitSignup}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
