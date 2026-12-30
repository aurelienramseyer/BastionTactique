import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Star, Trophy, X } from 'lucide-react';
import { AuthSession, fetchLeaderboard, LeaderboardRow } from '../game/cloudService';
import { Language, TRANSLATIONS } from '../game/i18n';

interface LeaderboardModalProps {
  language: Language;
  session: AuthSession | null;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  language,
  session,
  onClose,
}) => {
  const tr = TRANSLATIONS[language];
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLeaderboard(50);
      setRows(data);
    } catch {
      setError(tr.lbError);
    } finally {
      setLoading(false);
    }
  }, [tr.lbError]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="fade-enter pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-900/40 p-2.5 sm:p-4">
      <div className="panel-enter flex max-h-[92dvh] w-full max-w-xl flex-col rounded-2xl border border-slate-300 bg-[#f8faf7] p-3.5 shadow-xl sm:p-6">
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2.5 sm:mb-5 sm:gap-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 sm:h-11 sm:w-11">
              <Trophy className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-xl font-extrabold leading-tight text-slate-900 sm:text-3xl">
                {tr.lbTitle}
              </h2>
              <p className="truncate text-xs font-medium text-slate-600 sm:text-sm">{tr.lbSub}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label={tr.lbRefreshBtn}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-slate-950 disabled:opacity-50 sm:h-10 sm:w-10"
            >
              <RefreshCw className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr.closeAria}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-slate-950 sm:h-10 sm:w-10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="min-h-[180px] flex-1 overflow-x-hidden overflow-y-auto rounded-xl border border-slate-300 bg-white">
          {loading ? (
            <div className="flex h-48 items-center justify-center text-sm font-semibold text-slate-500">
              {tr.lbLoading}
            </div>
          ) : error ? (
            <div className="flex h-48 flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm font-semibold text-red-700">{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
              >
                {tr.lbRefreshBtn}
              </button>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex h-48 items-center justify-center px-6 text-center text-sm font-semibold text-slate-500">
              {tr.lbEmpty}
            </div>
          ) : (
            <table className="w-full table-fixed text-left text-xs sm:text-sm">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-100 text-[10px] font-bold uppercase tracking-tight text-slate-600 sm:text-xs sm:tracking-wide">
                <tr>
                  <th className="w-8 px-1.5 py-2.5 text-center sm:w-12 sm:px-4 sm:py-3">{tr.lbColRank}</th>
                  <th className="px-1.5 py-2.5 sm:px-3 sm:py-3">{tr.lbColPlayer}</th>
                  <th className="w-[62px] px-1.5 py-2.5 text-right whitespace-nowrap sm:w-24 sm:px-3 sm:py-3">{tr.lbColLevel}</th>
                  <th className="w-[62px] px-2 py-2.5 text-right whitespace-nowrap sm:w-24 sm:px-4 sm:py-3">{tr.lbColStars}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((row, idx) => {
                  const rank = idx + 1;
                  const isMe = session?.uid === row.uid;
                  const rankColor =
                    rank === 1
                      ? 'text-amber-600'
                      : rank === 2
                        ? 'text-slate-500'
                        : rank === 3
                          ? 'text-orange-700'
                          : 'text-slate-500';
                  return (
                    <tr
                      key={row.uid}
                      className={isMe ? 'bg-blue-50/90 font-bold' : 'hover:bg-slate-50'}
                    >
                      <td className={`px-1.5 py-2.5 text-center font-display text-sm font-extrabold tabular-nums sm:px-4 sm:py-3 sm:text-base ${rankColor}`}>
                        {rank}
                      </td>
                      <td className="min-w-0 px-1.5 py-2.5 font-bold text-slate-900 sm:px-3 sm:py-3">
                        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
                          <span className="min-w-0 truncate">{row.username}</span>
                          {isMe && (
                            <span className="shrink-0 rounded bg-blue-600 px-1 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-white sm:rounded-md sm:px-1.5 sm:text-[10px]">
                              {tr.lbYouBadge}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-1.5 py-2.5 text-right font-extrabold text-blue-700 whitespace-nowrap tabular-nums sm:px-3 sm:py-3">
                        {tr.lvlShort(row.unlockedLevel)}
                      </td>
                      <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums sm:px-4 sm:py-3">
                        <span className="inline-flex items-center justify-end gap-0.5 font-extrabold text-slate-900 sm:gap-1">
                          <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500 sm:h-4 sm:w-4" />
                          <span>{row.totalStars}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
