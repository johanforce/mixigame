import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Crown,
  Flame,
  Loader2,
  RefreshCw,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { SUPERMIND_TOPIC_OPTIONS } from '../shared/types';
import { AvatarBadge } from './AvatarBadge';
import { sound } from '../utils/sound';

interface HallOfFameModalProps {
  open: boolean;
  onClose: () => void;
}

interface HofPlayerResult {
  playerId: string;
  name: string;
  tagName: string | null;
  avatarId: number;
  avatarUrl: string | null;
  score: number;
  correct: number;
  totalQuestions: number;
}

interface HofMatchEntry {
  id: number;
  roomId: string;
  topic: string;
  playerCount: number;
  champion: HofPlayerResult;
  runnerUp: HofPlayerResult | null;
  winReason: string | null;
  playedAt: string;
}

interface HofLegend {
  playerId: string;
  name: string;
  tagName: string | null;
  avatarId: number;
  avatarUrl: string | null;
  score: number;
  correct: number;
  totalQuestions: number;
  topic: string;
  role: 'champion' | 'runner_up';
  playedAt: string;
}

interface HofGoat {
  playerId: string;
  groupKey?: string;
  name: string;
  tagName: string | null;
  avatarId: number;
  avatarUrl: string | null;
  titles: number;
  bestScore: number;
  totalChampionScore: number;
}

interface HofTagEntry {
  groupKey: string;
  tagName: string | null;
  displayName: string;
  aliasNames: string[];
  avatarId: number;
  avatarUrl: string | null;
  titles: number;
  runnerUps: number;
  bestScore: number;
  totalScore: number;
  totalCorrect: number;
  totalQuestions: number;
  lastPlayedAt: string;
}

interface HofSummaryResponse {
  ok: boolean;
  totalMatches?: number;
  legend?: HofLegend | null;
  goat?: HofGoat | null;
  tagLeaderboard?: HofTagEntry[];
  entries?: HofMatchEntry[];
  error?: string;
}

type HofTab = 'tag_board' | 'history';
type TagSortKey = 'titles' | 'score' | 'tag';

function formatViDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getTopicLabel(topicId: string): string {
  return SUPERMIND_TOPIC_OPTIONS.find((t) => t.id === topicId)?.shortLabel ?? 'Khoa học';
}

function getWinReasonBadge(reason: string | null): string | null {
  if (reason === 'ot_sudden_death') return 'Thắng OT';
  if (reason === 'ot_score') return 'Hòa OT · Hơn điểm';
  return null;
}

export function HallOfFameModal({ open, onClose }: HallOfFameModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<HofTab>('tag_board');
  const [tagSort, setTagSort] = useState<TagSortKey>('titles');
  const [data, setData] = useState<{
    totalMatches: number;
    legend: HofLegend | null;
    goat: HofGoat | null;
    tagLeaderboard: HofTagEntry[];
    entries: HofMatchEntry[];
  } | null>(null);

  const loadHallOfFame = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/hall-of-fame');
      const json = (await res.json()) as HofSummaryResponse;
      if (!res.ok || !json.ok) {
        setError(json.error ?? 'Không thể tải bảng vàng Hall of Fame.');
        setData(null);
      } else {
        setData({
          totalMatches: Number(json.totalMatches ?? 0),
          legend: json.legend ?? null,
          goat: json.goat ?? null,
          tagLeaderboard: Array.isArray(json.tagLeaderboard) ? json.tagLeaderboard : [],
          entries: Array.isArray(json.entries) ? json.entries : [],
        });
      }
    } catch {
      setError('Không thể kết nối máy chủ để tải Hall of Fame.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadHallOfFame();
    }
  }, [open, loadHallOfFame]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const sortedTags = useMemo(() => {
    const list = [...(data?.tagLeaderboard ?? [])];
    if (tagSort === 'tag') {
      list.sort((a, b) =>
        (a.tagName ?? a.displayName).localeCompare(b.tagName ?? b.displayName, 'vi'),
      );
    } else if (tagSort === 'score') {
      list.sort((a, b) => {
        if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        return (a.tagName ?? a.displayName).localeCompare(b.tagName ?? b.displayName, 'vi');
      });
    } else {
      list.sort((a, b) => {
        if (b.titles !== a.titles) return b.titles - a.titles;
        if (b.runnerUps !== a.runnerUps) return b.runnerUps - a.runnerUps;
        if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
        return (a.tagName ?? a.displayName).localeCompare(b.tagName ?? b.displayName, 'vi');
      });
    }
    return list;
  }, [data?.tagLeaderboard, tagSort]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hof-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl bg-[#201210] border border-[#E5B44B]/45 shadow-2xl overflow-hidden text-[#FAF5EB]">
        <div className="santa-ribbon-strip h-1 w-full shrink-0" />

        {/* Header */}
        <div className="tet-lacquer-banner px-3.5 sm:px-5 py-3.5 sm:py-4 border-b border-[#E5B44B]/25 flex items-center justify-between gap-2.5 sm:gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#F5C451]/20 border border-[#F5C451]/45 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-[#FDE047]" />
            </div>
            <div className="min-w-0">
              <h2 id="hof-modal-title" className="font-display text-lg font-extrabold truncate">
                Hall of Fame — Siêu Trí Tuệ
              </h2>
              <p className="text-xs text-amber-100/65 truncate">
                Gộp thành tích theo @tagname · Áp dụng cho trận từ 4 người chơi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                sound.playClick();
                void loadHallOfFame();
              }}
              aria-label="Làm mới bảng vàng"
              title="Làm mới"
              className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ"
              className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-3.5 sm:p-5 overflow-y-auto flex-1 flex flex-col gap-4 sm:gap-5">
          {loading && !data ? (
            <div className="py-14 flex items-center justify-center gap-2.5 text-sm text-amber-100/75">
              <Loader2 className="w-5 h-5 animate-spin text-[#F5C451]" />
              <span>Đang tải bảng vàng Hall of Fame...</span>
            </div>
          ) : error ? (
            <div className="rounded-2xl bg-[#E11D48]/15 border border-[#FB7185]/40 p-6 flex flex-col items-center text-center gap-3">
              <AlertCircle className="w-7 h-7 text-[#FB7185]" />
              <p className="text-sm text-[#FECDD3]">{error}</p>
              <button
                type="button"
                onClick={() => void loadHallOfFame()}
                className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer transition-colors"
              >
                Thử lại
              </button>
            </div>
          ) : !data || data.totalMatches === 0 ? (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-8 flex flex-col items-center text-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-[#F5C451]/15 border border-[#F5C451]/35 flex items-center justify-center">
                <Trophy className="w-7 h-7 text-[#FBBF24]" />
              </div>
              <h3 className="font-display text-base font-bold text-white">
                Chưa có trận đấu nào được ghi danh
              </h3>
              <p className="text-xs sm:text-sm text-amber-100/65 max-w-md">
                Hãy hoàn thành một trận <strong>Siêu Trí Tuệ</strong> với tối thiểu <strong>4 người chơi</strong> để lưu Quán quân, Á quân và mở khóa danh hiệu <strong>Legend</strong> & <strong>GOAT</strong>! Thành tích được gộp tự động theo <strong>@tagname</strong>.
              </p>
            </div>
          ) : (
            <>
              {/* Legend & GOAT Spotlight Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* LEGEND */}
                <div className="rounded-2xl bg-gradient-to-br from-[#C9972C]/25 via-[#331614] to-black/45 border border-[#E5B44B]/45 p-4 flex flex-col gap-3 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black tracking-widest uppercase text-[#FDE047]">
                      <Flame className="w-4 h-4 text-[#FBBF24]" />
                      LEGEND
                    </span>
                    <span className="text-[11px] font-semibold text-amber-100/70">
                      Điểm cao nhất
                    </span>
                  </div>

                  {data.legend ? (
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarBadge
                        avatarId={data.legend.avatarId}
                        avatarUrl={data.legend.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-base font-extrabold text-white truncate">
                          {data.legend.name}
                          {data.legend.tagName && (
                            <span className="ml-1.5 text-xs font-mono font-semibold text-amber-200/80">
                              @{data.legend.tagName}
                            </span>
                          )}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-black text-[#FDE047] mt-0.5">
                          {data.legend.score.toLocaleString('vi-VN')} điểm
                        </div>
                        <div className="text-[11px] text-amber-100/70 mt-0.5">
                          {data.legend.correct}/{data.legend.totalQuestions} câu đúng ·{' '}
                          {getTopicLabel(data.legend.topic)} · {formatViDateTime(data.legend.playedAt)}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-amber-100/55">Chưa có kỷ lục</div>
                  )}
                </div>

                {/* GOAT */}
                <div className="rounded-2xl bg-gradient-to-br from-[#A61C24]/35 via-[#331614] to-black/45 border border-[#E06A6F]/45 p-4 flex flex-col gap-3 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black tracking-widest uppercase text-[#FDA4AF]">
                      <Crown className="w-4 h-4 text-[#FBBF24]" />
                      GOAT
                    </span>
                    <span className="text-[11px] font-semibold text-rose-100/75">
                      Nhiều Quán quân nhất
                    </span>
                  </div>

                  {data.goat ? (
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarBadge
                        avatarId={data.goat.avatarId}
                        avatarUrl={data.goat.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-base font-extrabold text-white truncate">
                          {data.goat.name}
                          {data.goat.tagName && (
                            <span className="ml-1.5 text-xs font-mono font-semibold text-rose-200/85">
                              @{data.goat.tagName}
                            </span>
                          )}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-black text-[#FDA4AF] mt-0.5">
                          {data.goat.titles} lần Quán quân
                        </div>
                        <div className="text-[11px] text-amber-100/70 mt-0.5">
                          Kỷ lục: {data.goat.bestScore.toLocaleString('vi-VN')} điểm · Tổng{' '}
                          {data.goat.totalChampionScore.toLocaleString('vi-VN')}đ
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-amber-100/55">Chưa có kỷ lục</div>
                  )}
                </div>
              </div>

              {/* View Tabs & Sort */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
                <div className="w-full sm:w-auto flex items-center gap-1.5 bg-black/30 p-1 rounded-2xl border border-white/10 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      sound.playSelect();
                      setTab('tag_board');
                    }}
                    className={`flex-1 sm:flex-initial justify-center min-h-[38px] px-3 sm:px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      tab === 'tag_board'
                        ? 'bg-[#F5C451] text-[#0F221A]'
                        : 'text-amber-100/75 hover:text-white'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    BXH Tagname ({data.tagLeaderboard.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sound.playSelect();
                      setTab('history');
                    }}
                    className={`flex-1 sm:flex-initial justify-center min-h-[38px] px-3 sm:px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      tab === 'history'
                        ? 'bg-[#F5C451] text-[#0F221A]'
                        : 'text-amber-100/75 hover:text-white'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    Lịch sử trận ({data.totalMatches})
                  </button>
                </div>

                {tab === 'tag_board' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-amber-100/55 font-semibold">Sắp xếp:</span>
                    {(
                      [
                        { id: 'titles', label: 'Danh hiệu' },
                        { id: 'score', label: 'Điểm cao' },
                        { id: 'tag', label: 'Tagname A–Z' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          sound.playClick();
                          setTagSort(s.id);
                        }}
                        className={`min-h-[36px] px-2.5 rounded-lg font-bold border whitespace-nowrap transition-colors cursor-pointer ${
                          tagSort === s.id
                            ? 'bg-white/15 border-[#F5C451]/60 text-[#FDE047]'
                            : 'bg-transparent border-white/10 text-amber-100/65 hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {tab === 'tag_board' ? (
                <div className="flex flex-col gap-2">
                  {sortedTags.map((row, idx) => (
                    <div
                      key={row.groupKey}
                      className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-3 flex items-center gap-3"
                    >
                      <span
                        className={`w-6 text-center font-mono text-xs font-black shrink-0 ${
                          idx === 0 && tagSort !== 'tag'
                            ? 'text-[#FDE047]'
                            : 'text-amber-100/60'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <AvatarBadge
                        avatarId={row.avatarId}
                        avatarUrl={row.avatarUrl}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                          <span className="text-sm font-extrabold text-white truncate">
                            {row.displayName}
                          </span>
                          {row.tagName && (
                            <span className="text-xs font-mono font-semibold text-[#FDE047]/90">
                              @{row.tagName}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-amber-100/65 mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span>
                            Kỷ lục: <strong className="font-mono text-white">{row.bestScore.toLocaleString('vi-VN')}đ</strong>
                          </span>
                          <span>•</span>
                          <span className="font-mono">
                            {row.totalCorrect}/{row.totalQuestions} câu đúng
                          </span>
                          {row.aliasNames.length > 0 && (
                            <>
                              <span>•</span>
                              <span className="truncate">
                                Tên cũ: {row.aliasNames.slice(0, 2).join(', ')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <div className="text-xs font-black text-[#FDE047]">
                          🏆 {row.titles} VĐ
                        </div>
                        <div className="text-[11px] text-slate-300">
                          🥈 {row.runnerUps} ÁQ
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {data.entries.map((entry) => {
                    const otBadge = getWinReasonBadge(entry.winReason);
                    return (
                      <div
                        key={entry.id}
                        className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex flex-col gap-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-100/60 border-b border-white/8 pb-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-amber-200">
                              {getTopicLabel(entry.topic)}
                            </span>
                            <span>•</span>
                            <span>{entry.playerCount} người chơi</span>
                            {otBadge && (
                              <>
                                <span>•</span>
                                <span className="font-bold text-[#FDE047]">{otBadge}</span>
                              </>
                            )}
                          </div>
                          <span className="font-mono tabular-nums">
                            {formatViDateTime(entry.playedAt)}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {/* Champion */}
                          <div className="rounded-xl bg-[#F5C451]/10 border border-[#F5C451]/30 px-3 py-2 flex items-center gap-2.5 min-w-0">
                            <Crown className="w-4 h-4 text-[#FBBF24] shrink-0" />
                            <AvatarBadge
                              avatarId={entry.champion.avatarId}
                              avatarUrl={entry.champion.avatarUrl}
                              size="xs"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-extrabold text-white truncate">
                                {entry.champion.name}
                                {entry.champion.tagName && (
                                  <span className="ml-1 text-[10px] font-mono font-normal text-amber-200/80">
                                    @{entry.champion.tagName}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-[#FDE047]">
                                {entry.champion.correct}/{entry.champion.totalQuestions} câu ·{' '}
                                {entry.champion.score.toLocaleString('vi-VN')} điểm
                              </div>
                            </div>
                          </div>

                          {/* Runner-up */}
                          {entry.runnerUp ? (
                            <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 flex items-center gap-2.5 min-w-0">
                              <span className="text-xs font-black text-slate-300 w-4 text-center shrink-0">
                                2
                              </span>
                              <AvatarBadge
                                avatarId={entry.runnerUp.avatarId}
                                avatarUrl={entry.runnerUp.avatarUrl}
                                size="xs"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-slate-100 truncate">
                                  {entry.runnerUp.name}
                                  {entry.runnerUp.tagName && (
                                    <span className="ml-1 text-[10px] font-mono font-normal text-amber-100/65">
                                      @{entry.runnerUp.tagName}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono tabular-nums text-amber-100/75">
                                  {entry.runnerUp.correct}/{entry.runnerUp.totalQuestions} câu ·{' '}
                                  {entry.runnerUp.score.toLocaleString('vi-VN')} điểm
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-xl bg-black/20 border border-white/5 px-3 py-2 flex items-center text-[11px] text-amber-100/45">
                              Không có Á quân
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
