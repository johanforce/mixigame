import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Flag, Volume2, VolumeX } from 'lucide-react';
import { GAME_BY_ID } from '../shared/types';
import type { FinishProof, MillionaireOptionKey, RoomPublicState } from '../shared/types';
import { SlidingPuzzleGame } from '../games/SlidingPuzzleGame';
import { WaterSortGame } from '../games/WaterSortGame';
import { PikachuGame } from '../games/PikachuGame';
import { JigsawGame } from '../games/JigsawGame';
import { MemoryGame } from '../games/MemoryGame';
import { MinesweeperGame } from '../games/MinesweeperGame';
import { SudokuGame } from '../games/SudokuGame';
import { KlotskiGame } from '../games/KlotskiGame';
import { WordSearchGame } from '../games/WordSearchGame';
import { FogMazeGame } from '../games/FogMazeGame';
import { FogMaze3DGame } from '../games/FogMaze3DGame';
import { Sprint1024Game } from '../games/Sprint1024Game';
import { MillionaireGame } from '../games/MillionaireGame';
import { HanoiGame } from '../games/HanoiGame';
import { YinYangGame } from '../games/YinYangGame';
import { TentsGame } from '../games/TentsGame';
import { ShingokiGame } from '../games/ShingokiGame';
import { BomberGame } from '../games/BomberGame';
import type { GameMetrics, GameProgressExtra } from '../games/gameProps';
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
    <header className="sticky top-0 z-30 bg-[#0A1C13]/90 backdrop-blur-md border-b border-[#F5C451]/18 relative">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Game name + series round indicator */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <ChristmasTreeSvg className="w-6 h-6 hidden sm:block shrink-0" />
          <span className="text-xl sm:text-2xl shrink-0" aria-hidden="true">
            {emoji}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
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

        {/* Center: Clock (or Millionaire question summary) */}
        {isMillionaire ? (
          <div className="font-display text-sm sm:text-lg font-extrabold text-[#F5C451] tracking-wide truncate">
            AI LÀ TRIỆU PHÚ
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

        {/* Right: Snow + Sound toggle + Give up */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
          <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
          <button
            type="button"
            onClick={onToggleSound}
            className="w-11 h-11 rounded-xl hover:bg-white/10 text-amber-100/80 hover:text-white inline-flex items-center justify-center transition-colors"
            aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
          </button>

          {!isMillionaire && (
            <button
              type="button"
              onClick={onRequestGiveUp}
              className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-[#D92B3A]/20 hover:bg-[#D92B3A]/35 border border-[#D92B3A]/50 text-[#FDA4AF] hover:text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Flag className="w-4 h-4 shrink-0" />
              <span className="hidden min-[400px]:inline">Bỏ cuộc</span>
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
  onToast,
}: PlayScreenProps) {
  const round = room.round!;
  const game = GAME_BY_ID[round.gameType];
  const isMillionaire = round.gameType === 'millionaire';
  const isBomber = round.gameType === 'bomber';
  const jigsawImageId = round.jigsawImageId ?? room.config.jigsawImageId ?? 'meme_1';
  const baseSnapshotKey = buildSnapshotKey(room.id, round.index, round.gameType, round.seed);
  const snapshotKey =
    round.gameType === 'jigsaw' ? `${baseSnapshotKey}:${jigsawImageId}` : baseSnapshotKey;

  const [hudLabel, setHudLabel] = useState(() =>
    isBomber ? 'BO3 · Trúng bom loại ngay' : `${game.metricLabel}: 0`,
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

  // Report progress (~1.5s interval, only when changed; skipped for server-authoritative millionaire & bomber)
  useEffect(() => {
    if (isMillionaire || isBomber) return;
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
  }, [isMillionaire, isBomber, onProgress]);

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
  const millionaireSummary = round.millionaire
    ? `Câu ${round.millionaire.question.so_cau}/15 · Đúng ${myMillionaire?.correctCount ?? 0} · ${formatElapsed(myMillionaire?.totalTimeMs)}`
    : '';

  return (
    <div className="min-h-screen arena-backdrop m3-play-screen flex flex-col pb-14 lg:pb-6">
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
        isMillionaire={isMillionaire}
        millionaireSummary={millionaireSummary}
        onToggleSound={onToggleSound}
        onToggleSnow={onToggleSnow}
        onRequestGiveUp={handleRequestGiveUp}
      />

      {/* Main Arena + Collapsible Mini Leaderboard */}
      <main
        className={`flex-1 w-full mx-auto flex items-start ${
          round.gameType === 'fogmaze3d'
            ? 'max-w-[1560px] px-2 sm:px-4 pt-2 sm:pt-3 gap-3 sm:gap-4'
            : 'max-w-7xl px-3 sm:px-6 pt-3 sm:pt-6 gap-6'
        }`}
      >
        <section className="flex-1 min-w-0 flex flex-col items-center">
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

          {round.gameType === 'bomber' && round.bomber && (
            <BomberGame
              key={snapshotKey}
              initialState={round.bomber}
              myPlayerId={myPlayerId}
            />
          )}
        </section>

        {!isMillionaire && !isBomber && (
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
        title="Bỏ cuộc vòng này?"
        description={
          room.config.mode === 'series'
            ? `Trong chế độ Series, bỏ cuộc sẽ mặc định tính thời gian hoàn thành màn ${round.index + 1} là 10:00 và bạn vẫn tiếp tục chơi các màn tiếp theo.`
            : 'Bạn sẽ bị tính là "Không hoàn thành" trong vòng này và chuyển sang màn hình chờ kết quả.'
        }
        confirmLabel="Xác nhận bỏ cuộc"
        tone={room.config.mode === 'series' ? 'warning' : 'danger'}
        onCancel={() => setGiveUpOpen(false)}
        onConfirm={() => {
          setGiveUpOpen(false);
          sound.playEliminated();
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
