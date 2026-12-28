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

const TROPHY_CREST_URL = '/src/assets/images/tet_mai_emblem_1798277002938.jpg';
const TET_LANTERN_EMBLEM_URL = '/src/assets/images/tet_lantern_hearth_1798277002139.jpg';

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
  const isTankPvpRound = round?.gameType === 'tankpvp';
  const isGunboundRound = round?.gameType === 'gunbound';
  const isSupermindRound = round?.gameType === 'supermind';

  const podiumTop3 = isFinalSeries
    ? seriesWinners.slice(0, 3).map((s, idx) => ({
        rank: idx + 1,
        id: s.playerId,
        name: s.name,
        avatarId: s.avatarId,
        avatarUrl: s.avatarUrl,
        time: formatElapsed(s.totalTimeMs),
        sub: `${s.totalMoves} điểm/bước tổng`,
      }))
    : isFinalSingle
      ? singleWinners.slice(0, 3).map((e, idx) => ({
          rank: idx + 1,
          id: e.playerId,
          name: e.name,
          avatarId: e.avatarId,
          avatarUrl: e.avatarUrl,
          time: isMillionaireRound
            ? `${e.correctCount ?? 0}/15 câu`
            : isSupermindRound
              ? `${e.supermindScore ?? e.score ?? 0} điểm`
              : isTankPvpRound
                ? `${e.tankpvpKills ?? 0}/${e.tankpvpDeaths ?? 0} K/D`
                : isGunboundRound
                  ? `${e.gunboundKills ?? 0} hạ · ${e.gunboundBunges ?? 0} Bunge`
                : isBomberRound
                  ? `${e.bomberWins ?? 0}/2 ván`
                  : formatElapsed(e.finishTimeMs),
          sub: isMillionaireRound
            ? `${formatElapsed(e.finishTimeMs)} · ${formatVnd(e.prizeWon)}`
            : isSupermindRound
              ? `${e.supermindCorrect ?? e.correctCount ?? 0} đúng${
                  e.supermindWonByOT
                    ? ' · Thắng OT'
                    : e.supermindEliminatedRound
                      ? ` · Loại V${e.supermindEliminatedRound}`
                      : ' · Quán quân'
                }`
              : isTankPvpRound
                ? `${e.tankpvpDamageDealt ?? 0} DMG · ${e.tankpvpCoinsEarned ?? 0} xu · ${e.tankpvpStarsEarned ?? e.tankpvpStars ?? 0}★${
                    e.tankpvpTeam ? ` · ${e.tankpvpTeam === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}` : ''
                  }`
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
    <div className="min-h-[100dvh] arena-backdrop m3-results flex flex-col relative">
      {showConfetti && <ConfettiBurst />}

      {/* Top Bar */}
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] border-b border-[#F5C451]/18 bg-[#0A1C13]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-3 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="font-display text-sm sm:text-lg font-bold text-white truncate inline-flex items-center gap-2 min-w-0">
            <SantaHatSvg className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <span className="truncate">{room.name}</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isWaitingForOthers && (
              <div
                className={`font-mono tabular-nums text-xs sm:text-base font-bold inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-[#132E21] border border-[#F5C451]/25 ${
                  remainingRoundMs < 60_000 ? 'text-[#EF4444]' : 'text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#F5C451]" />
                <span>{formatClock(remainingRoundMs)}</span>
              </div>
            )}

            <span className="hidden sm:inline-flex">
              <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            </span>
            <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />

            <button
              type="button"
              onClick={onToggleSound}
              className="m3-icon-btn"
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            >
              {soundEnabled ? <Volume2 className="w-[18px] h-[18px]" /> : <VolumeX className="w-[18px] h-[18px]" />}
            </button>
          </div>
        </div>
        <HolidayGarland />
      </header>

      <main className="relative z-20 flex-1 w-full max-w-5xl mx-auto px-3 sm:px-8 pt-5 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:py-10 space-y-5 sm:space-y-6">
        {/* Festive Trophy & Reindeer Celebration Lockup */}
        {showConfetti && (
          <div className="flex items-center justify-center gap-4">
            <ChristmasTreeSvg className="w-12 h-12 sm:w-14 sm:h-14 hidden sm:block drop-shadow-md" />
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-[#E5B44B] bg-[#5C1216] shadow-xl">
              {!trophyImgError ? (
                <img
                  src={TROPHY_CREST_URL}
                  alt="Ấn triện hoa mai vàng chúc mừng vô địch"
                  referrerPolicy="no-referrer"
                  onError={() => setTrophyImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#E5B44B]/30 to-[#A61C24]/35">
                  <Trophy className="w-10 h-10 text-[#E5B44B]" />
                </div>
              )}
            </div>
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden border-2 border-[#A61C24]/70 bg-[#FAF5EB] shadow-lg hidden sm:block">
              {!reindeerImgError ? (
                <img
                  src={TET_LANTERN_EMBLEM_URL}
                  alt="Đèn lồng đỏ chúc mừng xuân mới"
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
                {isTankPvpRound && round?.tankpvp?.winnerTeam
                  ? round.tankpvp.winnerTeam === 'red'
                    ? 'Đội Đỏ thắng!'
                    : round.tankpvp.winnerTeam === 'blue'
                      ? 'Đội Xanh thắng!'
                      : 'Hòa!'
                  : isBomberRound && round?.bomber?.matchMode === 'team'
                    ? round.bomber.teamScores.red > round.bomber.teamScores.blue
                      ? `Đội Đỏ thắng (${round.bomber.teamScores.red}–${round.bomber.teamScores.blue})`
                      : round.bomber.teamScores.blue > round.bomber.teamScores.red
                        ? `Đội Xanh thắng (${round.bomber.teamScores.blue}–${round.bomber.teamScores.red})`
                        : `Hòa (${round.bomber.teamScores.red}–${round.bomber.teamScores.blue})`
                    : singleWinners.length > 0
                      ? 'Bảng xếp hạng cuối'
                      : 'Chưa ai hoàn thành'}
              </h1>
              {isTankPvpRound && round?.tankpvp?.winReason && (
                <p className="text-sm text-amber-200/85">{round.tankpvp.winReason}</p>
              )}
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
                    <AvatarBadge avatarId={item.avatarId} avatarUrl={item.avatarUrl} size={isFirst ? 'lg' : 'md'} />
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
                            <AvatarBadge avatarId={s.avatarId} avatarUrl={s.avatarUrl} size="sm" dimmed={elim} />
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
                                ) : gId === 'tankpvp' ? (
                                  <span className="inline-flex flex-col items-end leading-tight">
                                    <span className="text-slate-100 font-semibold">{formatElapsed(t)}</span>
                                    <span className="text-[10px] font-sans text-[#FBBF24]">
                                      {s.roundMoves[i] ?? 0} hạ
                                    </span>
                                  </span>
                                ) : gId === 'gunbound' ? (
                                  <span className="inline-flex flex-col items-end leading-tight">
                                    <span className="text-slate-100 font-semibold">{formatElapsed(t)}</span>
                                    <span className="text-[10px] font-sans text-[#38BDF8]">
                                      {s.roundMoves[i] ?? 0} hạ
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

        {/* Dedicated Tankzors PvP Post-Match KDA & Damage Table */}
        {isFinalSingle && isTankPvpRound && round && (
          <section className="rounded-3xl bg-[#132E21] border border-[#F5C451]/30 overflow-hidden shadow-xl">
            <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
            <div className="px-5 py-4 border-b border-[#F5C451]/15 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-white inline-flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#F5C451]" />
                <span>Bảng KDA & Tổng Sát Thương Trận Đấu</span>
              </h2>
              <span className="text-xs text-amber-100/70 font-mono">
                Xu & Sao: tổng kiếm được trong trận
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px] text-xs sm:text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide text-amber-100/65 border-b border-[#F5C451]/15 bg-[#0A1C13]/50">
                    <th className="py-3 px-4 font-semibold">Người chơi</th>
                    <th className="py-3 px-2 font-semibold text-center">Phe</th>
                    <th className="py-3 px-2 font-semibold text-right text-emerald-300">K</th>
                    <th className="py-3 px-2 font-semibold text-right text-red-300">D</th>
                    <th className="py-3 px-2 font-semibold text-right text-sky-300">K/D</th>
                    <th className="py-3 px-2 font-semibold text-right text-slate-300">Lính</th>
                    <th className="py-3 px-2.5 font-semibold text-right text-orange-300">Gây DMG</th>
                    <th className="py-3 px-2.5 font-semibold text-right text-rose-300">Nhận DMG</th>
                    <th className="py-3 px-2.5 font-semibold text-right text-amber-300">Xu kiếm</th>
                    <th className="py-3 px-2 font-semibold text-right text-yellow-300">Sao kiếm</th>
                    <th className="py-3 px-4 font-semibold text-right">Kết quả</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5C451]/10 font-mono tabular-nums">
                  {round.entries
                    .filter((e) => e.status !== 'spectating')
                    .map((entry) => {
                      const isMe = entry.playerId === myPlayerId;
                      const k = entry.tankpvpKills ?? 0;
                      const d = entry.tankpvpDeaths ?? 0;
                      const sk = entry.tankpvpSoldierKills ?? 0;
                      const dmg = entry.tankpvpDamageDealt ?? 0;
                      const taken = entry.tankpvpDamageTaken ?? 0;
                      const coinsEarned = entry.tankpvpCoinsEarned ?? 0;
                      const starsEarned = entry.tankpvpStarsEarned ?? entry.tankpvpStars ?? 0;
                      const ratio = d === 0 ? k.toFixed(1) : (k / d).toFixed(2);
                      const isRed = entry.tankpvpTeam === 'red';
                      return (
                        <tr
                          key={entry.playerId}
                          className={`${isMe ? 'bg-[#D92B3A]/14' : ''}`}
                        >
                          <td className="py-3 px-4 font-sans">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <AvatarBadge avatarId={entry.avatarId} avatarUrl={entry.avatarUrl} size="sm" />
                              <span className="font-bold text-white truncate">
                                {entry.name}
                                {isMe && (
                                  <span className="text-xs font-normal text-[#F5C451] ml-1.5">(Bạn)</span>
                                )}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center font-sans">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                isRed
                                  ? 'bg-red-950/70 border-red-400/40 text-red-300'
                                  : 'bg-blue-950/70 border-blue-400/40 text-blue-300'
                              }`}
                            >
                              {isRed ? 'Đội Đỏ' : entry.tankpvpTeam === 'blue' ? 'Đội Xanh' : '—'}
                            </span>
                          </td>
                          <td className="py-3 px-2 text-right font-extrabold text-emerald-300">{k}</td>
                          <td className="py-3 px-2 text-right font-bold text-red-300">{d}</td>
                          <td className="py-3 px-2 text-right text-sky-200">{ratio}</td>
                          <td className="py-3 px-2 text-right text-slate-200">{sk}</td>
                          <td className="py-3 px-2.5 text-right font-extrabold text-orange-300">
                            {dmg.toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-2.5 text-right font-bold text-rose-300">
                            {taken.toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-2.5 text-right font-extrabold text-amber-300">
                            {coinsEarned.toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-2 text-right font-extrabold text-yellow-300">{starsEarned}★</td>
                          <td className="py-3 px-4 text-right font-sans">
                            {entry.tankpvpWinner ? (
                              <span className="text-xs font-extrabold text-[#22C55E]">Thắng</span>
                            ) : round.tankpvp?.winnerTeam === 'draw' ? (
                              <span className="text-xs font-bold text-amber-200">Hòa</span>
                            ) : (
                              <span className="text-xs font-semibold text-slate-400">Thua</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
                <tfoot className="bg-[#0A1C13]/70 border-t border-[#F5C451]/25 font-mono tabular-nums text-xs">
                  {(['red', 'blue'] as const).map((team) => {
                    const tp = round.entries.filter(
                      (e) => e.status !== 'spectating' && e.tankpvpTeam === team,
                    );
                    if (tp.length === 0) return null;
                    const tk = tp.reduce((s, e) => s + (e.tankpvpKills ?? 0), 0);
                    const td = tp.reduce((s, e) => s + (e.tankpvpDeaths ?? 0), 0);
                    const tsk = tp.reduce((s, e) => s + (e.tankpvpSoldierKills ?? 0), 0);
                    const tdmg = tp.reduce((s, e) => s + (e.tankpvpDamageDealt ?? 0), 0);
                    const ttaken = tp.reduce((s, e) => s + (e.tankpvpDamageTaken ?? 0), 0);
                    const tcoins = tp.reduce((s, e) => s + (e.tankpvpCoinsEarned ?? 0), 0);
                    const tstars = tp.reduce((s, e) => s + (e.tankpvpStarsEarned ?? e.tankpvpStars ?? 0), 0);
                    const tRatio = td === 0 ? tk.toFixed(1) : (tk / td).toFixed(2);
                    const won = round.tankpvp?.winnerTeam === team;
                    return (
                      <tr key={team}>
                        <td
                          colSpan={2}
                          className={`py-2.5 px-4 font-sans font-extrabold ${
                            team === 'red' ? 'text-red-300' : 'text-blue-300'
                          }`}
                        >
                          Tổng {team === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-extrabold text-emerald-300">{tk}</td>
                        <td className="py-2.5 px-2 text-right font-bold text-red-300">{td}</td>
                        <td className="py-2.5 px-2 text-right text-sky-200">{tRatio}</td>
                        <td className="py-2.5 px-2 text-right text-slate-200">{tsk}</td>
                        <td className="py-2.5 px-2.5 text-right font-extrabold text-orange-300">
                          {tdmg.toLocaleString('vi-VN')}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-bold text-rose-300">
                          {ttaken.toLocaleString('vi-VN')}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-extrabold text-amber-300">
                          {tcoins.toLocaleString('vi-VN')}
                        </td>
                        <td className="py-2.5 px-2 text-right font-extrabold text-yellow-300">{tstars}★</td>
                        <td className="py-2.5 px-4 text-right font-sans font-bold">
                          {won ? (
                            <span className="text-[#22C55E]">Chiến thắng</span>
                          ) : round.tankpvp?.winnerTeam === 'draw' ? (
                            <span className="text-amber-200">Hòa</span>
                          ) : (
                            <span className="text-slate-400">Thất bại</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tfoot>
              </table>
            </div>
          </section>
        )}

        {/* Dedicated Gunbound Post-Match Table (Humans + Bots) */}
        {isFinalSingle && isGunboundRound && round && (
          <section className="rounded-3xl bg-gradient-to-b from-[#233354] to-[#141F36] border border-[#93A7C4]/45 overflow-hidden shadow-xl">
            <div
              className="h-2 w-full bg-repeat-x"
              style={{ backgroundImage: 'url(/assets/gunbound-ui/progress.png)', backgroundSize: 'auto 100%' }}
              aria-hidden="true"
            />
            <div className="px-5 py-3.5 border-b border-[#93A7C4]/25 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-white inline-flex items-center gap-2.5">
                <img
                  src="/assets/gunbound-ui/vc_anim_0.png"
                  alt=""
                  className="w-6 h-8 object-contain shrink-0"
                  aria-hidden="true"
                />
                <span>Bảng Kết Quả Gunbound Thor’s Hammer</span>
              </h2>
              <span className="text-xs text-[#DCE6F5] font-mono font-bold">
                {round.gunbound?.winnerTeam === 'red'
                  ? 'Đội Đỏ Chiến Thắng'
                  : round.gunbound?.winnerTeam === 'blue'
                    ? 'Đội Xanh Chiến Thắng'
                    : 'Hòa'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[600px] text-xs sm:text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide text-[#B8C5D8] border-b border-[#93A7C4]/20 bg-[#121C32]/70">
                    <th className="py-3 px-4 font-semibold">Chiến binh</th>
                    <th className="py-3 px-2 font-semibold text-center">Phe</th>
                    <th className="py-3 px-2 font-semibold text-center">Xe</th>
                    <th className="py-3 px-2 font-semibold text-right text-emerald-300">Hạ gục</th>
                    <th className="py-3 px-2 font-semibold text-right text-amber-300">Bunge</th>
                    <th className="py-3 px-2.5 font-semibold text-right text-orange-300">Sát thương</th>
                    <th className="py-3 px-4 font-semibold text-right">Kết quả</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#93A7C4]/15 font-mono tabular-nums">
                  {(() => {
                    const entryById = new Map(round.entries.map((e) => [e.playerId, e]));
                    const rows =
                      round.gunbound?.players && round.gunbound.players.length > 0
                        ? [...round.gunbound.players].sort((a, b) => {
                            const aWin = a.team === round.gunbound?.winnerTeam ? 1 : 0;
                            const bWin = b.team === round.gunbound?.winnerTeam ? 1 : 0;
                            if (bWin !== aWin) return bWin - aWin;
                            if (b.kills !== a.kills) return b.kills - a.kills;
                            if (b.bunges !== a.bunges) return b.bunges - a.bunges;
                            return b.damageDealt - a.damageDealt;
                          })
                        : round.entries
                            .filter((e) => e.status !== 'spectating')
                            .map((e) => ({
                              playerId: e.playerId,
                              name: e.name,
                              avatar: e.avatarId,
                              team: e.gunboundTeam ?? 'red',
                              mobile: e.gunboundMobile ?? 'armor',
                              kills: e.gunboundKills ?? 0,
                              bunges: e.gunboundBunges ?? 0,
                              damageDealt: e.gunboundDamageDealt ?? 0,
                              isBot: false,
                            }));

                    return rows.map((p) => {
                      const entry = entryById.get(p.playerId);
                      const isMe = p.playerId === myPlayerId;
                      const isRed = p.team === 'red';
                      const won =
                        round.gunbound?.winnerTeam === 'red' || round.gunbound?.winnerTeam === 'blue'
                          ? p.team === round.gunbound.winnerTeam
                          : Boolean(entry?.gunboundWinner);
                      return (
                        <tr key={p.playerId} className={isMe ? 'bg-[#38BDF8]/12' : ''}>
                          <td className="py-3 px-4 font-sans">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <AvatarBadge
                                avatarId={entry?.avatarId ?? p.avatar ?? 'bear'}
                                avatarUrl={entry?.avatarUrl}
                                size="sm"
                              />
                              <span className="font-bold text-white truncate">
                                {p.name}
                                {p.isBot && (
                                  <span className="text-[11px] font-mono text-amber-300 ml-1.5">
                                    [BOT]
                                  </span>
                                )}
                                {isMe && (
                                  <span className="text-xs font-normal text-[#38BDF8] ml-1.5">
                                    (Bạn)
                                  </span>
                                )}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center font-sans">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                isRed
                                  ? 'bg-red-950/70 border-red-400/40 text-red-300'
                                  : 'bg-blue-950/70 border-blue-400/40 text-blue-300'
                              }`}
                            >
                              {isRed ? 'Đội Đỏ' : 'Đội Xanh'}
                            </span>
                          </td>
                          <td className="py-3 px-2 text-center font-sans uppercase text-xs text-slate-200 font-bold">
                            {p.mobile}
                          </td>
                          <td className="py-3 px-2 text-right font-extrabold text-emerald-300">
                            {p.kills}
                          </td>
                          <td className="py-3 px-2 text-right font-bold text-amber-300">
                            {p.bunges}
                          </td>
                          <td className="py-3 px-2.5 text-right font-extrabold text-orange-300">
                            {Math.round(p.damageDealt).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-4 text-right font-sans">
                            {won ? (
                              <span className="text-xs font-extrabold text-[#22C55E]">Thắng</span>
                            ) : round.gunbound?.winnerTeam === 'draw' ? (
                              <span className="text-xs font-bold text-amber-200">Hòa</span>
                            ) : (
                              <span className="text-xs font-semibold text-slate-400">Thua</span>
                            )}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Current / Single Round Leaderboard */}
        {(isWaitingForOthers || (isFinalSingle && !isTankPvpRound && !isGunboundRound)) && round && (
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

                      <AvatarBadge avatarId={entry.avatarId} avatarUrl={entry.avatarUrl} size="sm" dimmed={failed || spectating || !entry.connected} />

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
                          ) : isSupermindRound ? (
                            <div className="text-xs text-slate-300 font-mono tabular-nums">
                              <span className="text-[#FBBF24] font-bold">
                                {entry.supermindScore ?? entry.score ?? 0} điểm
                              </span>
                              {' · '}
                              <span>{entry.supermindCorrect ?? entry.correctCount ?? 0} câu đúng</span>
                              {' · '}
                              <span className="font-sans text-slate-400">
                                {entry.supermindIsWinner
                                  ? entry.supermindWonByOT
                                    ? 'Quán quân (Thắng OT)'
                                    : 'Quán quân Siêu Trí Tuệ'
                                  : entry.supermindEliminatedRound
                                    ? `Loại ở Vòng ${entry.supermindEliminatedRound}`
                                    : 'Hoàn thành'}
                              </span>
                            </div>
                          ) : isGunboundRound ? (
                            <div className="text-xs text-slate-300 font-mono tabular-nums">
                              <span className="text-emerald-300 font-bold">
                                {entry.gunboundKills ?? 0} hạ
                              </span>
                              {' · '}
                              <span className="text-amber-300 font-bold">
                                {entry.gunboundBunges ?? 0} Bunge
                              </span>
                              {' · '}
                              <span className="text-orange-300 font-bold">
                                {entry.gunboundDamageDealt ?? 0} DMG
                              </span>
                              {entry.gunboundTeam && (
                                <>
                                  {' · '}
                                  <span
                                    className={
                                      entry.gunboundTeam === 'red' ? 'text-[#F87171]' : 'text-[#38BDF8]'
                                    }
                                  >
                                    {entry.gunboundTeam === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}
                                  </span>
                                </>
                              )}
                            </div>
                          ) : isTankPvpRound ? (
                            <div className="text-xs text-slate-300 font-mono tabular-nums">
                              <span className="text-emerald-300 font-bold">
                                {entry.tankpvpKills ?? 0}K
                              </span>
                              {' / '}
                              <span className="text-red-300 font-bold">
                                {entry.tankpvpDeaths ?? 0}D
                              </span>
                              {' · '}
                              <span className="text-orange-300 font-bold">
                                {entry.tankpvpDamageDealt ?? 0} DMG
                              </span>
                              {' · '}
                              <span>{entry.tankpvpSoldierKills ?? 0} lính</span>
                              {' · '}
                              <span className="text-amber-300">{entry.tankpvpCoinsEarned ?? 0} xu</span>
                              {' · '}
                              <span className="text-yellow-300">{entry.tankpvpStarsEarned ?? entry.tankpvpStars ?? 0}★</span>
                              {entry.tankpvpTeam && (
                                <>
                                  {' · '}
                                  <span
                                    className={
                                      entry.tankpvpTeam === 'red' ? 'text-[#F87171]' : 'text-[#38BDF8]'
                                    }
                                  >
                                    {entry.tankpvpTeam === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}
                                  </span>
                                </>
                              )}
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
                        ) : isSupermindRound ? (
                          <div className="inline-flex flex-col items-end leading-tight">
                            <span className="font-mono tabular-nums text-base font-extrabold text-[#FBBF24]">
                              {entry.supermindScore ?? entry.score ?? 0} điểm
                            </span>
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#22C55E]">
                              {entry.supermindCorrect ?? entry.correctCount ?? 0} đúng
                            </span>
                          </div>
                        ) : isGunboundRound ? (
                          <div className="inline-flex flex-col items-end leading-tight">
                            <span
                              className={`font-mono tabular-nums text-base font-extrabold ${
                                entry.gunboundWinner ? 'text-[#22C55E]' : 'text-slate-300'
                              }`}
                            >
                              {entry.gunboundWinner ? 'CHIẾN THẮNG' : `${entry.gunboundKills ?? 0} hạ`}
                            </span>
                            <span className="font-mono tabular-nums text-xs font-semibold text-sky-300">
                              {entry.gunboundBunges ?? 0} Bunge · {entry.gunboundDamageDealt ?? 0} DMG
                            </span>
                          </div>
                        ) : isTankPvpRound ? (
                          <div className="inline-flex flex-col items-end leading-tight">
                            <span
                              className={`font-mono tabular-nums text-base font-extrabold ${
                                entry.tankpvpWinner ? 'text-[#22C55E]' : 'text-slate-300'
                              }`}
                            >
                              {entry.tankpvpWinner ? 'CHIẾN THẮNG' : `${entry.tankpvpKills ?? 0} hạ`}
                            </span>
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#FBBF24]">
                              {entry.tankpvpCoinsEarned ?? 0} xu · {entry.tankpvpStarsEarned ?? entry.tankpvpStars ?? 0}★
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
