import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Flag, LogOut, Volume2, VolumeX } from 'lucide-react';
import { GAME_BY_ID } from '../shared/types';
import type {
  FinishProof,
  MillionaireOptionKey,
  RoomPublicState,
  SupermindOptionKey,
} from '../shared/types';
import type { GameMetrics, GameProgressExtra } from '../games/gameProps';

const SlidingPuzzleGame = lazy(() =>
  import('../games/SlidingPuzzleGame').then((m) => ({ default: m.SlidingPuzzleGame })),
);
const WaterSortGame = lazy(() =>
  import('../games/WaterSortGame').then((m) => ({ default: m.WaterSortGame })),
);
const PikachuGame = lazy(() =>
  import('../games/PikachuGame').then((m) => ({ default: m.PikachuGame })),
);
const JigsawGame = lazy(() =>
  import('../games/JigsawGame').then((m) => ({ default: m.JigsawGame })),
);
const MemoryGame = lazy(() =>
  import('../games/MemoryGame').then((m) => ({ default: m.MemoryGame })),
);
const MinesweeperGame = lazy(() =>
  import('../games/MinesweeperGame').then((m) => ({ default: m.MinesweeperGame })),
);
const SudokuGame = lazy(() =>
  import('../games/SudokuGame').then((m) => ({ default: m.SudokuGame })),
);
const KlotskiGame = lazy(() =>
  import('../games/KlotskiGame').then((m) => ({ default: m.KlotskiGame })),
);
const WordSearchGame = lazy(() =>
  import('../games/WordSearchGame').then((m) => ({ default: m.WordSearchGame })),
);
const FogMazeGame = lazy(() =>
  import('../games/FogMazeGame').then((m) => ({ default: m.FogMazeGame })),
);
const FogMaze3DGame = lazy(() =>
  import('../games/FogMaze3DGame').then((m) => ({ default: m.FogMaze3DGame })),
);
const Sprint1024Game = lazy(() =>
  import('../games/Sprint1024Game').then((m) => ({ default: m.Sprint1024Game })),
);
const MillionaireGame = lazy(() =>
  import('../games/MillionaireGame').then((m) => ({ default: m.MillionaireGame })),
);
const SupermindGame = lazy(() =>
  import('../games/SupermindGame').then((m) => ({ default: m.SupermindGame })),
);
const HanoiGame = lazy(() =>
  import('../games/HanoiGame').then((m) => ({ default: m.HanoiGame })),
);
const YinYangGame = lazy(() =>
  import('../games/YinYangGame').then((m) => ({ default: m.YinYangGame })),
);
const TentsGame = lazy(() =>
  import('../games/TentsGame').then((m) => ({ default: m.TentsGame })),
);
const ShingokiGame = lazy(() =>
  import('../games/ShingokiGame').then((m) => ({ default: m.ShingokiGame })),
);
const BomberGame = lazy(() =>
  import('../games/BomberGame').then((m) => ({ default: m.BomberGame })),
);
const TankPvpGame = lazy(() =>
  import('../games/TankPvpGame').then((m) => ({ default: m.TankPvpGame })),
);
const GunboundGame = lazy(() =>
  import('../games/GunboundGame').then((m) => ({ default: m.GunboundGame })),
);
import { ConfirmModal } from './ConfirmModal';
import { ChristmasTreeSvg, ColorModeToggleButton, HolidayGarland, SnowToggleButton } from './FestiveDecor';
import type { ColorMode } from './FestiveDecor';
import { MiniLeaderboard } from './MiniLeaderboard';
import { formatClock, formatElapsed } from '../utils/format';
import {
  buildSnapshotKey,
  clearRoundSnapshot,
  flushRoundSnapshots,
  loadRoundSnapshot,
  saveRoundResultSnapshot,
} from '../utils/storage';
import { sound } from '../utils/sound';

interface PlayHudHeaderProps {
  emoji: string;
  shortName: string;
  roundIndex: number;
  totalRounds: number;
  hudLabel: string;
  endsAt: number | null;
  durationMs: number;
  clockOffsetMs: number;
  soundEnabled: boolean;
  snowEnabled: boolean;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  isMillionaire?: boolean;
  millionaireSummary?: string;
  serverQuizTitle?: string;
  showQuitButton?: boolean;
  quitLabel?: string;
  useLogoutIcon?: boolean;
  onToggleSound: () => void;
  onToggleSnow: () => void;
  onRequestGiveUp: () => void;
}

/**
 * Isolated sticky HUD header that owns the countdown tick.
 * Only re-renders when the displayed whole second changes (1x/sec),
 * keeping the active game board completely free of timer re-renders.
 */
const PlayHudHeader = memo(function PlayHudHeader({
  emoji,
  shortName,
  roundIndex,
  totalRounds,
  hudLabel,
  endsAt,
  durationMs,
  clockOffsetMs,
  soundEnabled,
  snowEnabled,
  colorMode,
  onToggleColorMode,
  isMillionaire = false,
  millionaireSummary = '',
  serverQuizTitle = 'AI LÀ TRIỆU PHÚ',
  showQuitButton = false,
  quitLabel = 'Bỏ cuộc',
  useLogoutIcon = false,
  onToggleSound,
  onToggleSnow,
  onRequestGiveUp,
}: PlayHudHeaderProps) {
  const computeRemainingSec = useCallback(() => {
    const now = Date.now() + clockOffsetMs;
    const target = endsAt ?? now + durationMs;
    return Math.max(0, Math.ceil((target - now) / 1000));
  }, [clockOffsetMs, endsAt, durationMs]);

  const [remainingSec, setRemainingSec] = useState<number>(computeRemainingSec);

  useEffect(() => {
    if (isMillionaire) return;
    setRemainingSec(computeRemainingSec());
    const id = setInterval(() => {
      const next = computeRemainingSec();
      setRemainingSec((prev) => (prev === next ? prev : next));
    }, 500);
    return () => clearInterval(id);
  }, [computeRemainingSec, isMillionaire]);

  const remainingMs = remainingSec * 1000;
  const pctRemaining = Math.max(0, Math.min(100, (remainingMs / durationMs) * 100));
  const isLowTime = remainingSec < 60;
  const isCriticalTime = remainingSec < 15;

  return (
    <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-[#0A1C13]/90 backdrop-blur-md border-b border-[#F5C451]/18">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-4">
        {/* Left: Game name + series round indicator */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1 sm:flex-initial">
          <ChristmasTreeSvg className="w-6 h-6 hidden sm:block shrink-0" />
          <span className="text-lg sm:text-2xl shrink-0" aria-hidden="true">
            {emoji}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <h1 className="font-display text-xs sm:text-base font-bold text-white truncate">
                {shortName}
              </h1>
              {totalRounds > 1 && (
                <span className="text-[11px] sm:text-xs font-bold text-[#FB7185] whitespace-nowrap shrink-0">
                  · Màn {roundIndex + 1}/{totalRounds}
                </span>
              )}
            </div>
            <div className="hidden sm:block text-xs text-amber-100/70 font-mono tabular-nums truncate">
              {isMillionaire ? millionaireSummary : hudLabel}
            </div>
          </div>
        </div>

        {/* Center: Clock (or server-quiz question summary) */}
        {isMillionaire ? (
          <div className="font-display text-sm sm:text-lg font-extrabold text-[#F5C451] tracking-wide truncate">
            {serverQuizTitle}
          </div>
        ) : (
          <div
            className={`font-mono tabular-nums text-xl sm:text-3xl font-extrabold tracking-tight shrink-0 ${
              isCriticalTime
                ? 'text-[#EF4444]'
                : isLowTime
                  ? 'text-[#F59E0B]'
                  : 'text-white'
            }`}
            aria-label={`Thời gian còn lại ${formatClock(remainingMs)}`}
          >
            {formatClock(remainingMs)}
          </div>
        )}

        {/* Right: Snow + Theme + Sound toggle + Give up */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <span className="hidden sm:inline-flex">
            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
          </span>
          <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
          <button
            type="button"
            onClick={onToggleSound}
            className="m3-icon-btn"
            aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          >
            {soundEnabled ? <Volume2 className="w-[18px] h-[18px]" /> : <VolumeX className="w-[18px] h-[18px]" />}
          </button>

          {showQuitButton && (
            <button
              type="button"
              onClick={onRequestGiveUp}
              aria-label={quitLabel}
              title={quitLabel}
              className="h-9 sm:h-10 w-9 sm:w-auto px-0 sm:px-3.5 rounded-full bg-[#D92B3A]/20 hover:bg-[#D92B3A]/35 border border-[#D92B3A]/50 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shrink-0"
            >
              {useLogoutIcon ? (
                <LogOut className="w-4 h-4 shrink-0" />
              ) : (
                <Flag className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {quitLabel}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Progress bar (hidden for Millionaire which has per-question countdown bar) */}
      {!isMillionaire && (
        <div className="w-full h-1 bg-[#0F261B] overflow-hidden">
          <div
            className={`h-full transition-[width] duration-700 linear ${
              isCriticalTime
                ? 'bg-[#EF4444]'
                : isLowTime
                  ? 'bg-[#F59E0B]'
                  : 'bg-gradient-to-r from-[#D92B3A] via-[#F5C451] to-[#22C55E]'
            }`}
            style={{ width: `${pctRemaining}%` }}
          />
        </div>
      )}
      <HolidayGarland />
    </header>
  );
});

interface PlayScreenProps {
  room: RoomPublicState;
  myPlayerId: string;
  clockOffsetMs: number;
  soundEnabled: boolean;
  snowEnabled: boolean;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onToggleSound: () => void;
  onToggleSnow: () => void;
  onProgress: (progress: number, moves: number, extra?: GameProgressExtra) => void;
  onFinish: (proof: FinishProof) => Promise<string | null>;
  onFail: (reason: string, options?: { isMistakeLimit?: boolean }) => void;
  onGiveUp: () => void;
  onMillionaireAnswer: (questionIndex: number, option: MillionaireOptionKey) => Promise<string | null>;
  onMillionaireUse5050: (questionIndex: number) => Promise<string | null>;
  onMillionaireEliminateOne: (questionIndex: number) => Promise<string | null>;
  onMillionaireStop: () => Promise<string | null>;
  onSupermindAnswer: (questionIndex: number, option: SupermindOptionKey) => Promise<string | null>;
  onSupermindQuit?: () => Promise<string | null>;
  onToast: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function PlayScreen({
  room,
  myPlayerId,
  clockOffsetMs,
  soundEnabled,
  snowEnabled,
  colorMode,
  onToggleColorMode,
  onToggleSound,
  onToggleSnow,
  onProgress,
  onFinish,
  onFail,
  onGiveUp,
  onMillionaireAnswer,
  onMillionaireUse5050,
  onMillionaireEliminateOne,
  onMillionaireStop,
  onSupermindAnswer,
  onSupermindQuit,
  onToast,
}: PlayScreenProps) {
  const round = room.round!;
  const game = GAME_BY_ID[round.gameType];
  const isMillionaire = round.gameType === 'millionaire';
  const isSupermind = round.gameType === 'supermind';
  const isServerQuiz = isMillionaire || isSupermind;
  const isBomber = round.gameType === 'bomber';
  const isTankPvp = round.gameType === 'tankpvp';
  const isGunbound = round.gameType === 'gunbound';
  const jigsawImageId = round.jigsawImageId ?? room.config.jigsawImageId ?? 'meme_1';
  const baseSnapshotKey = buildSnapshotKey(room.id, round.index, round.gameType, round.seed);
  const snapshotKey =
    round.gameType === 'jigsaw' ? `${baseSnapshotKey}:${jigsawImageId}` : baseSnapshotKey;

  const [hudLabel, setHudLabel] = useState(() =>
    isGunbound
      ? 'PvP · Bắn phá địa hình & Thor'
      : isTankPvp
        ? '4v4 · Phá 2 Lò HN + 1 Radar'
        : isBomber
          ? 'BO3 · Trúng bom loại ngay'
          : `${game.metricLabel}: 0`,
  );
  const [submittingMode, setSubmittingMode] = useState<'finish' | 'fail' | null>(null);
  const submitting = submittingMode !== null;
  const [giveUpOpen, setGiveUpOpen] = useState(false);

  const latestMetricsRef = useRef<GameMetrics>({
    progress: 0,
    moves: 0,
    hudLabel: `${game.metricLabel}: 0`,
  });
  const lastSentRef = useRef<{ progress: number; moves: number; detail: string }>({
    progress: -1,
    moves: -1,
    detail: '',
  });
  const lastUrgentSentAtRef = useRef<number>(0);

  // Report progress (~1.5s interval, only when changed; skipped for server-authoritative games)
  useEffect(() => {
    if (isServerQuiz || isBomber || isTankPvp || isGunbound) return;
    const id = setInterval(() => {
      const cur = latestMetricsRef.current;
      const detail = cur.extra?.progressDetail ?? '';
      if (
        cur.progress !== lastSentRef.current.progress ||
        cur.moves !== lastSentRef.current.moves ||
        detail !== lastSentRef.current.detail
      ) {
        lastSentRef.current = { progress: cur.progress, moves: cur.moves, detail };
        onProgress(Math.min(99, cur.progress), cur.moves, cur.extra);
      }
    }, 1500);
    return () => clearInterval(id);
  }, [isServerQuiz, isBomber, isTankPvp, isGunbound, onProgress]);

  const handleMetrics = useCallback(
    (m: GameMetrics) => {
      latestMetricsRef.current = m;
      setHudLabel((prev) => (prev === m.hudLabel ? prev : m.hudLabel));
      if (m.extra?.urgent) {
        const now = Date.now();
        if (now - lastUrgentSentAtRef.current >= 250) {
          lastUrgentSentAtRef.current = now;
          const detail = m.extra.progressDetail ?? '';
          lastSentRef.current = { progress: m.progress, moves: m.moves, detail };
          onProgress(Math.min(99, m.progress), m.moves, m.extra);
        }
      }
    },
    [onProgress],
  );

  const handleRequestGiveUp = useCallback(() => {
    sound.playClick();
    setGiveUpOpen(true);
  }, []);

  const handleGameFinish = useCallback(
    (proof: FinishProof) => {
      setSubmittingMode('finish');
      void onFinish(proof).then((err) => {
        if (err) {
          setSubmittingMode(null);
          onToast(err, 'error');
        } else {
          clearRoundSnapshot(snapshotKey);
        }
      });
    },
    [onFinish, onToast, snapshotKey],
  );

  const handleGameFail = useCallback(
    (reason: string, options?: { isMistakeLimit?: boolean }) => {
      setSubmittingMode('fail');
      clearRoundSnapshot(snapshotKey);
      onFail(reason, options);
    },
    [onFail, snapshotKey],
  );

  const myMillionaire = round.millionaire?.players.find((p) => p.playerId === myPlayerId);
  const mySupermind = round.supermind?.players.find((p) => p.playerId === myPlayerId);
  const millionaireSummary = isSupermind && round.supermind
    ? `${round.supermind.isOvertime ? `OT ${round.supermind.otQuestionNumber}/${round.supermind.otMaxQuestions}` : round.supermind.isFinal ? 'Chung kết' : `Vòng ${round.supermind.roundNumber}`} · Điểm ${mySupermind?.totalScore ?? 0} · Đúng ${mySupermind?.totalCorrectCount ?? 0}`
    : round.millionaire
      ? `Câu ${round.millionaire.question.so_cau}/15 · Đúng ${myMillionaire?.correctCount ?? 0} · ${formatElapsed(myMillionaire?.totalTimeMs)}`
      : '';
  const serverQuizTitle = isSupermind ? 'SIÊU TRÍ TUỆ' : 'AI LÀ TRIỆU PHÚ';

  return (
    <div
      className={`min-h-[100dvh] arena-backdrop m3-play-screen flex flex-col ${
        isTankPvp || isGunbound
          ? 'pb-[calc(0.75rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(3.75rem+env(safe-area-inset-bottom))] lg:pb-6'
      }`}
    >
      <PlayHudHeader
        emoji={game.emoji}
        shortName={game.shortName}
        roundIndex={round.index}
        totalRounds={round.totalRounds}
        hudLabel={hudLabel}
        endsAt={round.endsAt}
        durationMs={round.durationMs}
        clockOffsetMs={clockOffsetMs}
        soundEnabled={soundEnabled}
        snowEnabled={snowEnabled}
        colorMode={colorMode}
        onToggleColorMode={onToggleColorMode}
        isMillionaire={isServerQuiz}
        millionaireSummary={millionaireSummary}
        serverQuizTitle={serverQuizTitle}
        showQuitButton={isSupermind ? Boolean(mySupermind?.alive) : !isMillionaire}
        quitLabel={isSupermind ? 'Thoát game' : 'Bỏ cuộc'}
        useLogoutIcon={isSupermind}
        onToggleSound={onToggleSound}
        onToggleSnow={onToggleSnow}
        onRequestGiveUp={handleRequestGiveUp}
      />

      {/* Main Arena + Collapsible Mini Leaderboard */}
      <main
        className={`flex-1 w-full mx-auto flex items-start ${
          round.gameType === 'fogmaze3d' || isTankPvp || isGunbound
            ? 'max-w-[1560px] px-2 sm:px-4 pt-2 gap-3 sm:gap-4'
            : 'max-w-7xl px-3 sm:px-6 pt-3 sm:pt-6 gap-6'
        }`}
      >
        <section className="w-full flex-1 min-w-0 flex flex-col items-center">
          {submittingMode === 'finish' && (
            <div className="mb-3 px-4 py-2 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/40 text-xs font-semibold text-[#22C55E]">
              Đã hoàn thành! Đang gửi kết quả lên máy chủ...
            </div>
          )}
          {submittingMode === 'fail' && (
            <div className="mb-3 px-4 py-2 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs font-semibold text-[#FCA5A5]">
              Đã sai 3 lần — đang ghi nhận kết quả vòng chơi...
            </div>
          )}

          <Suspense
            fallback={
              <div className="w-full max-w-md my-12 rounded-2xl bg-[#132E21] border border-[#F5C451]/30 p-6 text-center text-sm font-semibold text-amber-100">
                Đang tải trò chơi...
              </div>
            }
          >

          {round.gameType === 'sliding' && (
            <SlidingPuzzleGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'watersort' && (
            <WaterSortGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'pikachu' && (
            <PikachuGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'jigsaw' && (
            <JigsawGame
              key={snapshotKey}
              seed={round.seed}
              imageId={jigsawImageId}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'memory' && (
            <MemoryGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'minesweeper' && (
            <MinesweeperGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onFail={handleGameFail}
              onToast={onToast}
            />
          )}

          {round.gameType === 'sudoku' && (
            <SudokuGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onFail={handleGameFail}
              onToast={onToast}
            />
          )}

          {round.gameType === 'klotski' && (
            <KlotskiGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'wordsearch' && (
            <WordSearchGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'fogmaze' && (
            <FogMazeGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'fogmaze3d' && (
            <FogMaze3DGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              myPlayerId={myPlayerId}
              roomEntries={round.entries}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'sprint1024' && (
            <Sprint1024Game
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'hanoi' && (
            <HanoiGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'yinyang' && (
            <YinYangGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'tents' && (
            <TentsGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'shingoki' && (
            <ShingokiGame
              key={snapshotKey}
              seed={round.seed}
              snapshotKey={snapshotKey}
              disabled={submitting}
              onMetrics={handleMetrics}
              onFinish={handleGameFinish}
              onToast={onToast}
            />
          )}

          {round.gameType === 'millionaire' && round.millionaire && (
            <MillionaireGame
              millionaire={round.millionaire}
              myPlayerId={myPlayerId}
              clockOffsetMs={clockOffsetMs}
              onAnswer={onMillionaireAnswer}
              onUse5050={onMillionaireUse5050}
              onEliminateOne={onMillionaireEliminateOne}
              onStop={onMillionaireStop}
              onToast={onToast}
            />
          )}

          {round.gameType === 'supermind' && round.supermind && (
            <SupermindGame
              supermind={round.supermind}
              myPlayerId={myPlayerId}
              clockOffsetMs={clockOffsetMs}
              onAnswer={onSupermindAnswer}
              onToast={onToast}
            />
          )}

          {round.gameType === 'bomber' && round.bomber && (
            <BomberGame
              key={snapshotKey}
              initialState={round.bomber}
              myPlayerId={myPlayerId}
            />
          )}

          {round.gameType === 'tankpvp' && round.tankpvp && (
            <TankPvpGame
              key={snapshotKey}
              initialState={round.tankpvp}
              myPlayerId={myPlayerId}
              onToast={onToast}
              onRequestQuit={handleRequestGiveUp}
            />
          )}

          {round.gameType === 'gunbound' && round.gunbound && (
            <GunboundGame
              key={snapshotKey}
              initialState={round.gunbound}
              myPlayerId={myPlayerId}
              onToast={onToast}
              onRequestQuit={handleRequestGiveUp}
            />
          )}

          {((round.gameType === 'gunbound' && !round.gunbound) ||
            (round.gameType === 'tankpvp' && !round.tankpvp) ||
            (round.gameType === 'bomber' && !round.bomber) ||
            (round.gameType === 'millionaire' && !round.millionaire) ||
            (round.gameType === 'supermind' && !round.supermind)) && (
            <div className="w-full max-w-md my-12 rounded-2xl bg-[#132E21] border border-[#F5C451]/35 p-6 text-center space-y-3 shadow-xl">
              <h2 className="font-display text-lg font-bold text-white">
                Đang đồng bộ dữ liệu trận đấu...
              </h2>
              <p className="text-xs sm:text-sm text-amber-100/75">
                Trận đấu chưa có trạng thái từ máy chủ (có thể máy chủ vừa khởi động lại). Bạn có thể tải lại trang hoặc bấm bỏ cuộc để quay về phòng chờ.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="min-h-[40px] px-4 rounded-xl bg-[#F5C451] hover:bg-[#fbbf24] text-[#2a1804] text-xs sm:text-sm font-bold"
                >
                  Tải lại trang
                </button>
                {!isMillionaire && (
                  <button
                    type="button"
                    onClick={handleRequestGiveUp}
                    className="min-h-[40px] px-4 rounded-xl bg-[#D92B3A]/20 hover:bg-[#D92B3A]/35 border border-[#D92B3A]/50 text-white text-xs sm:text-sm font-bold"
                  >
                    Thoát ván
                  </button>
                )}
              </div>
            </div>
          )}
          </Suspense>
        </section>

        {!isServerQuiz && !isBomber && !isTankPvp && !isGunbound && (
          <MiniLeaderboard
            entries={round.entries}
            myPlayerId={myPlayerId}
            lastFinishedPlayerId={round.lastFinishedPlayerId}
            hideProgress={round.gameType === 'fogmaze3d'}
          />
        )}
      </main>

      <ConfirmModal
        open={giveUpOpen}
        title={isSupermind ? 'Thoát game?' : 'Bỏ cuộc vòng này?'}
        description={
          isSupermind
            ? 'Nếu thoát giữa trận, bạn sẽ bị tính là bị loại ngay lập tức ở vòng hiện tại.'
            : room.config.mode === 'series'
              ? `Trong chế độ Series, bỏ cuộc sẽ mặc định tính thời gian hoàn thành màn ${round.index + 1} là 10:00 và bạn vẫn tiếp tục chơi các màn tiếp theo.`
              : 'Bạn sẽ bị tính là "Không hoàn thành" trong vòng này và chuyển sang màn hình chờ kết quả.'
        }
        confirmLabel={isSupermind ? 'Xác nhận thoát' : 'Xác nhận bỏ cuộc'}
        tone={!isSupermind && room.config.mode === 'series' ? 'warning' : 'danger'}
        onCancel={() => setGiveUpOpen(false)}
        onConfirm={() => {
          setGiveUpOpen(false);
          sound.playEliminated();
          if (isSupermind) {
            void onSupermindQuit?.();
            return;
          }
          flushRoundSnapshots();
          const latestSnap = loadRoundSnapshot(snapshotKey);
          if (latestSnap) {
            saveRoundResultSnapshot(snapshotKey, latestSnap);
          }
          clearRoundSnapshot(snapshotKey);
          onGiveUp();
        }}
      />
    </div>
  );
}
