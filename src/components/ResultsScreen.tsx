import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Flag,
  LogOut,
  RotateCcw,
  Skull,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GAME_BY_ID } from '../shared/types';
import type { RoomPublicState } from '../shared/types';
import { AvatarBadge } from './AvatarBadge';
import { isPreviewableResultGame, RoundBoardResultPreview } from './BoardResultDialog';
import { ConfettiBurst } from './ConfettiBurst';
import { ChristmasTreeSvg, ColorModeToggleButton, HolidayGarland, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import type { ColorMode } from './FestiveDecor';
import { formatClock, formatElapsed } from '../utils/format';
import { formatVnd } from '../utils/millionaireDeck';
import { sound } from '../utils/sound';

const TROPHY_CREST_URL = '/src/assets/images/noel_trophy_crest_1797577766499.jpg';
const REINDEER_EMBLEM_URL = '/src/assets/images/noel_reindeer_emblem_1797578371846.jpg';

interface ResultsScreenProps {
  room: RoomPublicState;
  myPlayerId: string;
  clockOffsetMs: number;
  soundEnabled: boolean;
  snowEnabled: boolean;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onToggleSound: () => void;
  onToggleSnow: () => void;
  onNextSeriesRound: () => void;
  onReturnToLobby: () => void;
  onLeaveRoom: () => void;
}

export function ResultsScreen({
  room,
  myPlayerId,
  clockOffsetMs,
  soundEnabled,
  snowEnabled,
  colorMode,
  onToggleColorMode,
  onToggleSound,
  onToggleSnow,
  onNextSeriesRound,
  onReturnToLobby,
  onLeaveRoom,
}: ResultsScreenProps) {
  const isHost = room.hostId === myPlayerId;
  const round = room.round;
  const series = room.series;
  const isWaitingForOthers = room.status === 'playing';
  const isSeriesInterRound = room.config.mode === 'series' && room.status === 'round_end';
  const isFinalSingle = room.config.mode === 'single' && room.status === 'round_end';
  const isFinalSeries = room.config.mode === 'series' && room.status === 'series_end';

  const [now, setNow] = useState(() => Date.now() + clockOffsetMs);
  const [trophyImgError, setTrophyImgError] = useState(false);
  const [reindeerImgError, setReindeerImgError] = useState(false);

  useEffect(() => {
    if (!isWaitingForOthers && !isSeriesInterRound) return;
    setNow(Date.now() + clockOffsetMs);
    const timer = setInterval(() => {
      setNow(Date.now() + clockOffsetMs);
    }, 1000);
    return () => clearInterval(timer);
  }, [clockOffsetMs, isWaitingForOthers, isSeriesInterRound]);

  const myEntry = round?.entries.find((e) => e.playerId === myPlayerId);
  const myFinishedRank =
    myEntry?.status === 'finished' && round
      ? round.entries.findIndex((e) => e.playerId === myPlayerId) + 1
      : null;

  const remainingRoundMs = round?.endsAt ? Math.max(0, round.endsAt - now) : 0;
  const remainingBreakSec = series?.nextRoundStartsAt
    ? Math.max(0, Math.ceil((series.nextRoundStartsAt - now) / 1000))
    : 0;

  const game = round ? GAME_BY_ID[round.gameType] : null;

  // Top 3 podium celebration triggers on final screens when at least 1 finisher exists
  const singleWinners = round ? round.entries.filter((e) => e.status === 'finished') : [];
  const seriesWinners = series
    ? series.standings.filter((s) => s.eliminatedAtRound === null && s.completedRounds === series.games.length)
    : [];

  const showConfetti =
    (isFinalSingle && singleWinners.length > 0) || (isFinalSeries && seriesWinners.length > 0);

  const isMillionaireRound = round?.gameType === 'millionaire';
  const isBomberRound = round?.gameType === 'bomber';

  const podiumTop3 = isFinalSeries
    ? seriesWinners.slice(0, 3).map((s, idx) => ({
        rank: idx + 1,
        id: s.playerId,
        name: s.name,
        avatarId: s.avatarId,
        time: formatElapsed(s.totalTimeMs),
        sub: `${s.totalMoves} điểm/bước tổng`,
      }))
    : isFinalSingle
      ? singleWinners.slice(0, 3).map((e, idx) => ({
          rank: idx + 1,
          id: e.playerId,
          name: e.name,
          avatarId: e.avatarId,
          time: isMillionaireRound
            ? `${e.correctCount ?? 0}/15 câu`
            : isBomberRound
              ? `${e.bomberWins ?? 0}/2 ván`
              : formatElapsed(e.finishTimeMs),
          sub: isMillionaireRound
            ? `${formatElapsed(e.finishTimeMs)} · ${formatVnd(e.prizeWon)}`
            : isBomberRound
              ? `${e.bomberKills ?? 0} hạ gục${
                  round?.bomber?.matchMode === 'team' && e.bomberTeam
                    ? ` · ${e.bomberTeam === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}`
                    : ''
                }`
              : `${e.moves} bước`,
        }))
      : [];

  // Reorder visually as [2nd, 1st, 3rd] when 2+ players finished
  const visualPodium =
    podiumTop3.length === 3
      ? [podiumTop3[1], podiumTop3[0], podiumTop3[2]]
      : podiumTop3.length === 2
        ? [podiumTop3[1], podiumTop3[0]]
        : podiumTop3;

  return (
    <div className="min-h-screen arena-backdrop m3-results flex flex-col relative">
      {showConfetti && <ConfettiBurst />}

      {/* Top Bar */}
      <header className="border-b border-[#F5C451]/18 bg-[#0A1C13]/90 backdrop-blur-md sticky top-0 z-30 relative">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="font-display text-lg font-bold text-white truncate inline-flex items-center gap-2">
            <SantaHatSvg className="w-6 h-6 shrink-0" />
            <span className="truncate">{room.name}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isWaitingForOthers && (
              <div
                className={`font-mono tabular-nums text-sm sm:text-base font-bold inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#132E21] border border-[#F5C451]/25 ${
                  remainingRoundMs < 60_000 ? 'text-[#EF4444]' : 'text-white'
                }`}
              >
                <Clock className="w-4 h-4 text-[#F5C451]" />
                <span>{formatClock(remainingRoundMs)}</span>
              </div>
            )}

            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />

            <button
              type="button"
              onClick={onToggleSound}
              className="w-11 h-11 rounded-xl hover:bg-white/10 text-amber-100/80 hover:text-white inline-flex items-center justify-center transition-colors"
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            >
              {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
            </button>
          </div>
        </div>
        <HolidayGarland />
      </header>

      <main className="relative z-20 flex-1 w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6">
        {/* Festive Trophy & Reindeer Celebration Lockup */}
        {showConfetti && (
          <div className="flex items-center justify-center gap-4">
            <ChristmasTreeSvg className="w-12 h-12 sm:w-14 sm:h-14 hidden sm:block drop-shadow-md" />
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl overflow-hidden border-2 border-[#F5C451]/70 bg-[#132E21] shadow-xl shadow-[#D92B3A]/20">
              {!trophyImgError ? (
                <img
                  src={TROPHY_CREST_URL}
                  alt="Cúp Vô Địch Giáng Sinh"
                  referrerPolicy="no-referrer"
                  onError={() => setTrophyImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#F5C451]/30 to-[#D92B3A]/35">
                  <Trophy className="w-10 h-10 text-[#F5C451]" />
                </div>
              )}
            </div>
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden border-2 border-[#D92B3A]/70 bg-[#132E21] shadow-lg hidden sm:block">
              {!reindeerImgError ? (
                <img
                  src={REINDEER_EMBLEM_URL}
                  alt="Huy hiệu Tuần Lộc Chúc Mừng"
                  referrerPolicy="no-referrer"
                  onError={() => setReindeerImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ChristmasTreeSvg className="w-full h-full p-1" />
              )}
            </div>
          </div>
        )}

        {/* Hero Status Banner */}
        <section className="text-center space-y-2.5">
          {isWaitingForOthers && myEntry?.status === 'finished' && (
            <>
              <div className="inline-flex items-center gap-2 text-[#22C55E] font-bold text-sm">
                <CheckCircle2 className="w-4 h-4" />
                <span>Bạn đã hoàn thành!</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                Tạm xếp hạng <span className="text-[#FBBF24]">#{myFinishedRank}</span>
              </h1>
              <p className="text-sm text-slate-300 font-mono tabular-nums">
                Thời gian: <strong className="text-white">{formatElapsed(myEntry.finishTimeMs)}</strong>
                {' · '}
                {myEntry.moves} bước · Đang chờ những người chơi khác...
              </p>
            </>
          )}

          {isWaitingForOthers && myEntry?.status === 'failed' && myEntry.forfeited && (
            <>
              <div className="inline-flex items-center gap-2 text-[#F59E0B] font-bold text-sm">
                <Flag className="w-4 h-4" />
                <span>
                  {myEntry.failReason && myEntry.failReason !== 'Bỏ cuộc'
                    ? `${myEntry.failReason} · Màn ${(round?.index ?? 0) + 1}`
                    : `Đã bỏ cuộc màn ${(round?.index ?? 0) + 1}`}
                </span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                Đang chờ kết thúc vòng
              </h1>
              <p className="text-sm text-slate-300 font-mono tabular-nums">
                Thời gian phạt: <strong className="text-[#F59E0B]">+{formatElapsed(myEntry.finishTimeMs)}</strong>
                {' · '}
                Bạn vẫn tiếp tục chơi màn tiếp theo.
              </p>
            </>
          )}

          {isWaitingForOthers && myEntry?.status === 'failed' && !myEntry.forfeited && (
            <>
              <div className="inline-flex items-center gap-2 text-[#EF4444] font-bold text-sm">
                <Skull className="w-4 h-4" />
                <span>
                  {room.config.mode === 'series'
                    ? `Đã bị loại ở màn ${(round?.index ?? 0) + 1}`
                    : 'Không hoàn thành vòng này'}
                </span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                Đang chờ kết thúc vòng
              </h1>
              <p className="text-sm text-slate-400">
                Lý do: {myEntry.failReason ?? 'Bỏ cuộc'}
                {room.config.mode === 'series' && ' · Bạn đã chuyển sang chế độ chỉ xem.'}
              </p>
            </>
          )}

          {isWaitingForOthers && myEntry?.status === 'spectating' && (
            <>
              <div className="inline-flex items-center gap-2 text-[#94A3B8] font-bold text-sm">
                <Eye className="w-4 h-4" />
                <span>Chế độ chỉ xem</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                {game ? `${game.emoji} ${game.name}` : 'Đang thi đấu'}
              </h1>
              <p className="text-sm text-slate-400">
                {myEntry.failReason ?? 'Bạn đã bị loại ở màn trước'} · Màn {(round?.index ?? 0) + 1}/{round?.totalRounds}
              </p>
            </>
          )}

          {isFinalSingle && (
            <>
              <p className="text-sm font-semibold text-[#F5C451]">
                Kết quả Game lẻ · {game?.name}
                {round?.endedReason === 'timeout' ? ' · Hết giờ' : ''}
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white">
                {isBomberRound && round?.bomber?.matchMode === 'team'
                  ? round.bomber.teamScores.red > round.bomber.teamScores.blue
                    ? `Đội Đỏ thắng (${round.bomber.teamScores.red}–${round.bomber.teamScores.blue})`
                    : round.bomber.teamScores.blue > round.bomber.teamScores.red
                      ? `Đội Xanh thắng (${round.bomber.teamScores.blue}–${round.bomber.teamScores.red})`
                      : `Hòa (${round.bomber.teamScores.red}–${round.bomber.teamScores.blue})`
                  : singleWinners.length > 0
                    ? 'Bảng xếp hạng cuối'
                    : 'Chưa ai hoàn thành'}
              </h1>
            </>
          )}

          {isSeriesInterRound && series && (
            <>
              <p className="text-sm font-semibold text-[#F43F8E]">
                Series · Kết thúc màn {series.currentRoundIndex + 1}/{series.games.length} ({game?.shortName})
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                Bảng tổng thời gian cộng dồn
              </h1>
              <p className="text-sm text-slate-300">
                Màn tiếp theo:{' '}
                <strong className="text-white">
                  {GAME_BY_ID[series.games[series.currentRoundIndex + 1]]?.name}
                </strong>{' '}
                · Tự động bắt đầu sau{' '}
                <span className="font-mono tabular-nums font-bold text-[#FBBF24]">
                  {remainingBreakSec}s
                </span>
              </p>
            </>
          )}

          {isFinalSeries && series && (
            <>
              <p className="text-sm font-semibold text-[#F43F8E]">
                Tổng kết Series 3 màn
                {series.earlyEnded ? ' · Kết thúc sớm do tất cả đã bị loại' : ''}
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white">
                {seriesWinners.length > 0 ? 'Vinh danh nhà vô địch' : 'Tất cả người chơi đã bị loại'}
              </h1>
            </>
          )}
        </section>

        {/* Top 3 Podium (Final Single or Final Series) */}
        {visualPodium.length > 0 && (
          <section className="flex flex-wrap items-end justify-center gap-3 sm:gap-5 pt-4 pb-2">
            {visualPodium.map((item) => {
              const isFirst = item.rank === 1;
              const isSecond = item.rank === 2;
              const heightClass = isFirst ? 'min-h-[205px]' : isSecond ? 'min-h-[176px]' : 'min-h-[160px]';
              const accent = isFirst ? '#F5C451' : isSecond ? '#CBD5E1' : '#FB923C';
              const medal = isFirst ? '🥇' : isSecond ? '🥈' : '🥉';

              return (
                <div
                  key={item.id}
                  className={`w-[30%] min-w-[106px] sm:w-52 rounded-3xl bg-[#132E21] border p-4 sm:p-5 flex flex-col items-center justify-between text-center shadow-xl ${heightClass}`}
                  style={{ borderColor: isFirst ? 'rgba(245, 196, 81, 0.7)' : 'rgba(217, 43, 58, 0.35)' }}
                >
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-2xl leading-none" aria-hidden="true">
                      {isFirst ? <Crown className="w-7 h-7 text-[#F5C451]" /> : medal}
                    </span>
                    <AvatarBadge avatarId={item.avatarId} size={isFirst ? 'lg' : 'md'} />
                    <div className="font-display text-sm sm:text-base font-bold text-white truncate max-w-full">
                      {item.name}
                    </div>
                  </div>
                  <div className="mt-3">
                    <div
                      className="font-mono tabular-nums text-base sm:text-lg font-extrabold"
                      style={{ color: accent }}
                    >
                      {item.time}
                    </div>
                    <div className="text-[11px] text-amber-100/65 font-mono tabular-nums">{item.sub}</div>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Action bar for Series inter-round */}
        {isSeriesInterRound && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            {isHost ? (
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onNextSeriesRound();
                }}
                className="min-h-[48px] px-7 rounded-2xl bg-[#D92B3A] hover:bg-[#B91C2B] border border-[#F5C451]/45 text-white font-display font-bold text-sm sm:text-base inline-flex items-center gap-2 shadow-lg shadow-[#D92B3A]/20 whitespace-nowrap"
              >
                <span>Tiếp tục ngay</span>
                <ArrowRight className="w-4 h-4 text-[#F5C451]" />
              </button>
            ) : (
              <div className="text-xs text-amber-100/70">
                Đang chờ đếm ngược hoặc chủ phòng bấm Tiếp tục...
              </div>
            )}
          </div>
        )}

        {/* Interactive Board Result Preview & Dialog (Sudoku, YinYang, Tents, Shingoki, FogMaze) */}
        {round && isPreviewableResultGame(round.gameType) && (
          <RoundBoardResultPreview room={room} myPlayerId={myPlayerId} />
        )}

        {/* Series Cumulative Standings Table */}
        {(isSeriesInterRound || isFinalSeries) && series && (
          <section className="rounded-3xl bg-[#132E21] border border-[#F5C451]/20 overflow-hidden shadow-xl">
            <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
            <div className="px-5 py-4 border-b border-[#F5C451]/15 flex items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-white inline-flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#F5C451]" />
                <span>Tổng thời gian cộng dồn</span>
              </h2>
              <span className="text-xs text-amber-100/65">Ít thời gian hơn dẫn đầu</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[540px]">
                <thead>
                  <tr className="text-xs text-emerald-100/60 border-b border-emerald-200/10">
                    <th className="py-3 px-4 font-semibold w-14">Hạng</th>
                    <th className="py-3 px-4 font-semibold">Người chơi</th>
                    {series.games.map((gId, i) => (
                      <th key={gId} className="py-3 px-3 font-semibold text-right">
                        M{i + 1} · {GAME_BY_ID[gId].shortName}
                      </th>
                    ))}
                    <th className="py-3 px-4 font-semibold text-right">Tổng giờ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-200/10 text-sm">
                  {series.standings.map((s, idx) => {
                    const isMe = s.playerId === myPlayerId;
                    const elim = s.eliminatedAtRound !== null;
                    return (
                      <tr
                        key={s.playerId}
                        className={`${isMe ? 'bg-[#2DD4BF]/8' : ''} ${elim ? 'opacity-65' : ''}`}
                      >
                        <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                          {elim ? (
                            <span className="text-[#EF4444]">—</span>
                          ) : (
                            <span
                              className={
                                idx === 0
                                  ? 'text-[#FBBF24]'
                                  : idx === 1
                                    ? 'text-slate-200'
                                    : idx === 2
                                      ? 'text-[#FB923C]'
                                      : 'text-slate-300'
                              }
                            >
                              #{idx + 1}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <AvatarBadge avatarId={s.avatarId} size="sm" dimmed={elim} />
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">
                                {s.name}
                                {isMe && <span className="text-xs font-normal text-[#2DD4BF] ml-1.5">(Bạn)</span>}
                              </div>
                              {elim ? (
                                <div className="text-xs text-[#EF4444] font-medium">
                                  Bị loại ở màn {s.eliminatedAtRound}
                                  {s.failReason ? ` · ${s.failReason}` : ''}
                                </div>
                              ) : (
                                <div className="text-xs text-[#22C55E] font-mono tabular-nums">
                                  {s.completedRounds}/{series.games.length} màn · {s.totalMoves} bước
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        {series.games.map((gId, i) => {
                          const st = s.roundStatuses[i];
                          const t = s.roundTimes[i];
                          return (
                            <td key={gId} className="py-3.5 px-3 text-right font-mono tabular-nums text-xs">
                              {st === 'finished' ? (
                                gId === 'millionaire' ? (
                                  <span className="inline-flex flex-col items-end leading-tight">
                                    <span className="text-slate-100 font-semibold">{formatElapsed(t)}</span>
                                    <span className="text-[10px] font-sans text-[#FBBF24]">
                                      {s.roundMoves[i] ?? 0}/15 câu
                                    </span>
                                  </span>
                                ) : gId === 'bomber' ? (
                                  <span className="inline-flex flex-col items-end leading-tight">
                                    <span className="text-slate-100 font-semibold">{formatElapsed(t)}</span>
                                    <span className="text-[10px] font-sans text-[#F97316]">
                                      {s.roundMoves[i] ?? 0}/2 ván
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-slate-100 font-semibold">{formatElapsed(t)}</span>
                                )
                              ) : st === 'forfeited' ? (
                                <span className="inline-flex flex-col items-end leading-tight">
                                  <span className="text-[#F59E0B] font-semibold">{formatElapsed(t)}</span>
                                  <span className="text-[10px] font-sans text-slate-400">
                                    {s.roundReasons?.[i]?.includes('sai 3') ? 'Sai 3 lần' : 'Bỏ cuộc'}
                                  </span>
                                </span>
                              ) : st === 'failed' ? (
                                <span className="text-[#EF4444] font-semibold">Loại</span>
                              ) : st === 'eliminated' ? (
                                <span className="text-slate-500">—</span>
                              ) : (
                                <span className="text-slate-500">Chưa đấu</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold">
                          {elim ? (
                            <span className="text-xs text-[#EF4444]">Bị loại</span>
                          ) : (
                            <span className="text-[#22C55E]">{formatElapsed(s.totalTimeMs)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Current / Single Round Leaderboard */}
        {(isWaitingForOthers || isFinalSingle) && round && (
          <section className="rounded-3xl bg-[#132E21] border border-[#F5C451]/20 overflow-hidden shadow-xl">
            <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
            <div className="px-5 py-4 border-b border-[#F5C451]/15 flex items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-white">
                {isWaitingForOthers ? 'Diễn biến trực tiếp' : 'Chi tiết kết quả'}
              </h2>
              <span className="text-xs text-amber-100/65 font-mono tabular-nums">
                {round.entries.filter((e) => e.status === 'finished').length}/
                {round.entries.filter((e) => e.status !== 'spectating').length} hoàn thành
              </span>
            </div>

            <div className="divide-y divide-[#F5C451]/12">
              {round.entries.map((entry, idx) => {
                const isMe = entry.playerId === myPlayerId;
                const finished = entry.status === 'finished';
                const forfeited = entry.status === 'failed' && Boolean(entry.forfeited);
                const timedOut = entry.status === 'failed' && Boolean(entry.timedOut);
                const failed = entry.status === 'failed' && !forfeited && !timedOut;
                const spectating = entry.status === 'spectating';
                const justFinished = entry.playerId === round.lastFinishedPlayerId && finished;
                const showProgressRank = finished || timedOut;
                const penaltySec = Math.round((entry.meta?.penaltyMs ?? entry.penaltyMs ?? 0) / 1000);

                return (
                  <div
                    key={entry.playerId}
                    className={`px-5 py-3.5 flex items-center justify-between gap-4 ${
                      isMe ? 'bg-[#D92B3A]/12' : ''
                    } ${justFinished ? 'animate-row-slide' : ''}`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <span
                        className={`w-7 text-center font-mono tabular-nums text-sm font-extrabold shrink-0 ${
                          finished
                            ? idx === 0
                              ? 'text-[#F5C451]'
                              : idx === 1
                                ? 'text-slate-200'
                                : idx === 2
                                  ? 'text-[#FB923C]'
                                  : 'text-[#34D399]'
                            : timedOut
                              ? 'text-amber-100/75'
                              : 'text-amber-100/40'
                        }`}
                      >
                        {showProgressRank ? `#${idx + 1}` : '—'}
                      </span>

                      <AvatarBadge avatarId={entry.avatarId} size="sm" dimmed={failed || spectating || !entry.connected} />

                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-white truncate">
                          {entry.name}
                          {isMe && <span className="text-xs font-normal text-[#F5C451] ml-1.5">(Bạn)</span>}
                        </div>

                        {entry.status === 'playing' ? (
                          round.gameType === 'fogmaze3d' ? (
                            <div className="text-xs text-amber-100/75 font-mono tabular-nums mt-0.5">
                              Đang tìm đường · {entry.moves} bước
                            </div>
                          ) : (
                            <div className="mt-1.5 flex items-center gap-3 max-w-sm">
                              <div className="flex-1 h-2 rounded-full bg-[#0A1C13] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-[#D92B3A] to-[#F5C451] transition-all duration-300"
                                  style={{ width: `${Math.max(2, entry.progress)}%` }}
                                />
                              </div>
                              <span className="text-xs text-amber-100/75 font-mono tabular-nums whitespace-nowrap">
                                {entry.progressDetail || `Đang chơi · ${entry.progress}%`}
                              </span>
                            </div>
                          )
                        ) : finished ? (
                          isMillionaireRound ? (
                            <div className="text-xs text-slate-300 font-mono tabular-nums">
                              <span className="text-[#FBBF24] font-bold">
                                {entry.correctCount ?? 0}/15 câu đúng
                              </span>
                              {' · '}
                              <span>{formatVnd(entry.prizeWon)}</span>
                              {' · '}
                              <span className="font-sans text-slate-400">
                                {entry.millionaireOutcome === 'stopped'
                                  ? 'Dừng bảo toàn'
                                  : entry.millionaireOutcome === 'completed'
                                    ? 'Về đích 15/15'
                                    : 'Dừng bước'}
                              </span>
                            </div>
                          ) : isBomberRound ? (
                            <div className="text-xs text-slate-300 font-mono tabular-nums">
                              <span className="text-[#F97316] font-bold">
                                {entry.bomberWins ?? 0}/2 ván thắng
                              </span>
                              {' · '}
                              <span>{entry.bomberKills ?? 0} hạ gục</span>
                              {round?.bomber?.matchMode === 'team' && entry.bomberTeam && (
                                <>
                                  {' · '}
                                  <span
                                    className={
                                      entry.bomberTeam === 'red' ? 'text-[#F87171]' : 'text-[#38BDF8]'
                                    }
                                  >
                                    {entry.bomberTeam === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}
                                  </span>
                                </>
                              )}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-400 font-mono tabular-nums">
                              {entry.moves} bước
                              {round.gameType === 'pikachu' && (entry.meta?.shufflesUsed ?? 0) > 0
                                ? ` · Xáo ${entry.meta?.shufflesUsed}`
                                : ''}
                              {round.gameType === 'watersort' && (entry.meta?.undosUsed ?? 0) > 0
                                ? ` · Hoàn tác ${entry.meta?.undosUsed}`
                                : ''}
                              {round.gameType === 'wordsearch' && penaltySec > 0
                                ? ` · Đã gồm +${penaltySec}s phạt`
                                : ''}
                              {round.gameType === 'sprint1024' && penaltySec > 0
                                ? ` · Đã gồm +${penaltySec}s phạt`
                                : ''}
                            </div>
                          )
                        ) : timedOut ? (
                          <div className="text-xs text-[#F59E0B] font-mono tabular-nums">
                            {round.gameType === 'fogmaze3d'
                              ? `Hết giờ · ${entry.moves} bước`
                              : entry.progressDetail || `Tiến độ ${entry.progress}%`}
                            {round.gameType === 'wordsearch' && entry.lastWordAtMs
                              ? ` · Từ cuối lúc ${formatElapsed(entry.lastWordAtMs)}`
                              : ''}
                          </div>
                        ) : forfeited ? (
                          <div className="text-xs text-[#F59E0B]">
                            {entry.failReason ?? 'Bỏ cuộc'} · tính 10:00
                          </div>
                        ) : spectating ? (
                          <div className="text-xs text-slate-400">{entry.failReason ?? 'Chỉ xem'}</div>
                        ) : (
                          <div className="text-xs text-[#EF4444]">
                            Không hoàn thành{entry.failReason ? ` · ${entry.failReason}` : ''}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {finished ? (
                        isMillionaireRound ? (
                          <div className="inline-flex flex-col items-end leading-tight">
                            <span className="font-mono tabular-nums text-base font-extrabold text-[#FBBF24]">
                              {entry.correctCount ?? 0}/15 câu
                            </span>
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#22C55E]">
                              {formatElapsed(entry.finishTimeMs)}
                            </span>
                          </div>
                        ) : isBomberRound ? (
                          <div className="inline-flex flex-col items-end leading-tight">
                            <span className="font-mono tabular-nums text-base font-extrabold text-[#F97316]">
                              {entry.bomberWins ?? 0}/2 ván
                            </span>
                            <span className="font-mono tabular-nums text-xs font-semibold text-slate-300">
                              {entry.bomberKills ?? 0} hạ gục
                            </span>
                          </div>
                        ) : (
                          <span className="font-mono tabular-nums text-base font-extrabold text-[#22C55E]">
                            {formatElapsed(entry.finishTimeMs)}
                          </span>
                        )
                      ) : timedOut ? (
                        <span className="text-xs font-semibold text-[#F59E0B]">Hết giờ</span>
                      ) : forfeited ? (
                        <span className="font-mono tabular-nums text-sm font-bold text-[#F59E0B]">
                          {formatElapsed(entry.finishTimeMs)}
                        </span>
                      ) : failed ? (
                        <span className="text-xs font-semibold text-[#EF4444]">Không hoàn thành</span>
                      ) : spectating ? (
                        <span className="text-xs text-slate-400">Chỉ xem</span>
                      ) : (
                        <span className="text-xs font-semibold text-[#F59E0B]">Đang chơi</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Footer Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {(isFinalSingle || isFinalSeries) && (
            <>
              <button
                type="button"
                disabled={!isHost && room.players.length > 1}
                onClick={() => {
                  sound.playClick();
                  onReturnToLobby();
                }}
                className="min-h-[48px] px-6 rounded-2xl bg-[#D92B3A] hover:bg-[#B91C2B] disabled:bg-[#132E21] disabled:text-amber-100/45 disabled:border disabled:border-[#F5C451]/15 border border-[#F5C451]/45 text-white font-display font-bold text-sm sm:text-base inline-flex items-center gap-2 transition-colors whitespace-nowrap shadow-md shadow-[#D92B3A]/20"
              >
                <RotateCcw className="w-4 h-4 text-[#F5C451]" />
                <span>
                  {isHost || room.players.length <= 1 ? 'Về phòng chờ' : 'Chờ chủ phòng mở ván mới'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onLeaveRoom();
                }}
                className="min-h-[48px] px-6 rounded-2xl bg-[#132E21] hover:bg-[#1A3D2C] border border-[#F5C451]/25 text-amber-50 text-sm sm:text-base font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 text-[#F5C451]" />
                <span>Rời phòng</span>
              </button>
            </>
          )}

          {isWaitingForOthers && (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onLeaveRoom();
              }}
              className="min-h-[44px] px-5 rounded-xl bg-[#132E21] hover:bg-[#1A3D2C] border border-[#F5C451]/25 text-amber-100/85 hover:text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Rời phòng</span>
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
