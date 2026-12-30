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
    <div className="fade-enter pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="panel-enter flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl border border-slate-300 bg-[#f8faf7] p-7 shadow-xl">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-3xl font-extrabold text-slate-900">
                {tr.lbTitle}
              </h2>
              <p className="text-sm font-medium text-slate-600">{tr.lbSub}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label={tr.lbRefreshBtn}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-slate-950 disabled:opacity-50"
            >
              <RefreshCw className={`h-4.5 w-4.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr.closeAria}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-slate-950"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="min-h-[200px] flex-1 overflow-y-auto rounded-xl border border-slate-300 bg-white">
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
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-100 text-xs font-bold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="w-12 px-4 py-3 text-center">{tr.lbColRank}</th>
                  <th className="px-3 py-3">{tr.lbColPlayer}</th>
                  <th className="px-3 py-3 text-right">{tr.lbColLevel}</th>
                  <th className="px-4 py-3 text-right">{tr.lbColStars}</th>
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
                      <td className={`px-4 py-3 text-center font-display text-base font-extrabold tabular-nums ${rankColor}`}>
                        {rank}
                      </td>
                      <td className="px-3 py-3 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span className="truncate">{row.username}</span>
                          {isMe && (
                            <span className="rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
                              {tr.lbYouBadge}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-extrabold text-blue-700 tabular-nums">
                        {tr.lvlShort(row.unlockedLevel)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span className="inline-flex items-center justify-end gap-1 font-extrabold text-slate-900">
                          <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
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
