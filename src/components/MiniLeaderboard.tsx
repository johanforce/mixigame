import { memo, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Trophy, WifiOff } from 'lucide-react';
import type { RoundPlayerEntry } from '../shared/types';
import { AvatarBadge } from './AvatarBadge';
import { formatElapsed } from '../utils/format';

interface MiniLeaderboardProps {
  entries: RoundPlayerEntry[];
  myPlayerId: string;
  lastFinishedPlayerId?: string | null;
  hideProgress?: boolean;
}

export const MiniLeaderboard = memo(function MiniLeaderboard({
  entries,
  myPlayerId,
  lastFinishedPlayerId,
  hideProgress = false,
}: MiniLeaderboardProps) {
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  const finishedCount = entries.filter((e) => e.status === 'finished').length;
  const activeCount = entries.filter((e) => e.status !== 'spectating').length;

  const renderRows = () => (
    <div className="divide-y divide-[#F5C451]/12">
      {entries.map((entry, idx) => {
        const isMe = entry.playerId === myPlayerId;
        const justFinished = entry.playerId === lastFinishedPlayerId && entry.status === 'finished';
        return (
          <div
            key={entry.playerId}
            className={`py-2.5 px-3 flex items-center gap-2.5 transition-colors ${
              isMe ? 'bg-[#D92B3A]/15 rounded-xl' : ''
            } ${justFinished ? 'animate-row-slide' : ''}`}
          >
            <span
              className={`w-5 text-center font-mono tabular-nums text-xs font-bold shrink-0 ${
                entry.status === 'finished'
                  ? idx === 0
                    ? 'text-[#F5C451]'
                    : idx === 1
                      ? 'text-slate-200'
                      : idx === 2
                        ? 'text-[#FB923C]'
                        : 'text-[#34D399]'
                  : 'text-amber-100/40'
              }`}
            >
              {entry.status === 'finished' ? `#${idx + 1}` : '·'}
            </span>

            <AvatarBadge avatarId={entry.avatarId} avatarUrl={entry.avatarUrl} size="xs" dimmed={!entry.connected || entry.status === 'failed' || entry.status === 'spectating'} />

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold truncate ${isMe ? 'text-[#F5C451]' : 'text-white'}`}>
                  {entry.name}
                </span>
                {entry.status === 'finished' ? (
                  <span className="font-mono tabular-nums text-xs font-bold text-[#34D399] shrink-0">
                    {formatElapsed(entry.finishTimeMs)}
                  </span>
                ) : entry.status === 'failed' && entry.forfeited ? (
                  <span
                    className="font-mono tabular-nums text-[11px] font-bold text-[#F59E0B] shrink-0"
                    title={`${entry.failReason ?? 'Bỏ cuộc'} — tính 10:00`}
                  >
                    {formatElapsed(entry.finishTimeMs)}
                  </span>
                ) : entry.status === 'failed' && entry.timedOut ? (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-[#F59E0B] shrink-0">
                    {entry.progressDetail || 'Hết giờ'}
                  </span>
                ) : entry.status === 'failed' ? (
                  <span className="text-[11px] font-semibold text-[#FB7185] shrink-0">Thất bại</span>
                ) : entry.status === 'spectating' ? (
                  <span className="text-[11px] text-amber-100/50 shrink-0">Chỉ xem</span>
                ) : (
                  <span className="font-mono tabular-nums text-[11px] text-amber-100/75 shrink-0">
                    {hideProgress ? `${entry.moves} bước` : entry.progressDetail || `${entry.progress}%`}
                  </span>
                )}
              </div>

              {!hideProgress && entry.status === 'playing' && (
                <div className="mt-1 h-1.5 w-full rounded-full bg-[#0A1C13] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#D92B3A] to-[#F5C451] transition-all duration-300"
                    style={{ width: `${Math.max(2, entry.progress)}%` }}
                  />
                </div>
              )}

              {!entry.connected && entry.status === 'playing' && (
                <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[#F59E0B]">
                  <WifiOff className="w-2.5 h-2.5" />
                  <span>Đang kết nối lại...</span>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      {/* Desktop collapsible right sidebar */}
      <aside className="m3-leaderboard hidden lg:flex flex-col shrink-0">
        {desktopOpen ? (
          <div className="w-72 rounded-3xl bg-[#132E21] border border-[#F5C451]/25 overflow-hidden flex flex-col max-h-[calc(100vh-120px)] shadow-xl">
            <div className="santa-ribbon-strip h-1 w-full" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setDesktopOpen(false)}
              className="w-full min-h-[48px] px-4 flex items-center justify-between gap-2 border-b border-[#F5C451]/15 hover:bg-white/5 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="w-4 h-4 text-[#F5C451] shrink-0" />
                <span className="text-sm font-bold text-white truncate">Bảng xếp hạng</span>
                <span className="font-mono tabular-nums text-xs text-amber-100/65">
                  {finishedCount}/{activeCount}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-amber-100/65 shrink-0" />
            </button>
            <div className="p-2 overflow-y-auto flex-1">{renderRows()}</div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDesktopOpen(true)}
            className="min-h-[48px] px-3 py-4 rounded-2xl bg-[#132E21] hover:bg-[#1A3D2C] border border-[#F5C451]/25 flex flex-col items-center gap-2 text-amber-50 transition-colors"
            title="Mở bảng xếp hạng"
          >
            <Trophy className="w-4 h-4 text-[#F5C451]" />
            <span className="font-mono tabular-nums text-xs font-bold">
              {finishedCount}/{activeCount}
            </span>
          </button>
        )}
      </aside>

      {/* Mobile pull-up bottom sheet */}
      <div className="m3-leaderboard lg:hidden fixed bottom-0 left-0 right-0 z-30 pointer-events-none">
        {mobileOpen && (
          <div
            className="fixed inset-0 bg-black/50 pointer-events-auto"
            onClick={() => setMobileOpen(false)}
          />
        )}
        <div
          className={`relative pointer-events-auto mx-auto max-w-2xl rounded-t-3xl bg-[#132E21] border-t border-x border-[#F5C451]/30 shadow-2xl pb-[env(safe-area-inset-bottom)] transition-transform duration-200 ${
            mobileOpen ? 'translate-y-0' : 'translate-y-0'
          }`}
        >
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="w-full h-11 px-4 flex items-center justify-between gap-2 text-xs font-bold text-white"
            aria-expanded={mobileOpen}
          >
            <span className="inline-flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#F5C451]" />
              <span>BXH trực tiếp</span>
              <span className="font-mono tabular-nums text-amber-100/65 font-normal">
                · {finishedCount}/{activeCount} đã xong
              </span>
            </span>
            {mobileOpen ? (
              <ChevronDown className="w-4 h-4 text-amber-100/75" />
            ) : (
              <ChevronUp className="w-4 h-4 text-amber-100/75" />
            )}
          </button>
          {mobileOpen && (
            <div className="max-h-[48vh] overflow-y-auto px-2 pb-4 border-t border-[#F5C451]/12">
              {renderRows()}
            </div>
          )}
        </div>
      </div>
    </>
  );
});
