import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Coffee,
  Crown,
  Eraser,
  Flag,
  HelpCircle,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { MILLIONAIRE_PRIZES } from '../shared/types';
import type {
  MillionaireOptionKey,
  MillionairePublicPlayerState,
  MillionairePublicState,
} from '../shared/types';
import { AvatarBadge } from '../components/AvatarBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import { formatElapsed } from '../utils/format';
import { formatVnd } from '../utils/millionaireDeck';
import { sound } from '../utils/sound';

const OPTION_KEYS: MillionaireOptionKey[] = ['A', 'B', 'C', 'D'];

interface MillionaireGameProps {
  millionaire: MillionairePublicState;
  myPlayerId: string;
  clockOffsetMs: number;
  onAnswer: (questionIndex: number, option: MillionaireOptionKey) => Promise<string | null>;
  onUse5050: (questionIndex: number) => Promise<string | null>;
  onEliminateOne: (questionIndex: number) => Promise<string | null>;
  onStop: () => Promise<string | null>;
  onToast: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function MillionaireGame({
  millionaire,
  myPlayerId,
  clockOffsetMs,
  onAnswer,
  onUse5050,
  onEliminateOne,
  onStop,
  onToast,
}: MillionaireGameProps) {
  const [now, setNow] = useState(() => Date.now() + clockOffsetMs);
  const [localSelected, setLocalSelected] = useState<MillionaireOptionKey | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);
  const lastSoundPhaseRef = useRef<string>('');

  useEffect(() => {
    setNow(Date.now() + clockOffsetMs);
    const id = setInterval(() => {
      setNow(Date.now() + clockOffsetMs);
    }, 100);
    return () => clearInterval(id);
  }, [clockOffsetMs, millionaire.phaseEndsAt]);

  // Reset local interaction state whenever question changes
  useEffect(() => {
    setLocalSelected(null);
    setBusyAction(false);
    setConfirmStopOpen(false);
  }, [millionaire.questionIndex]);

  const me: MillionairePublicPlayerState | undefined = millionaire.players.find(
    (p) => p.playerId === myPlayerId,
  );

  // Sound feedback when reveal phase arrives
  useEffect(() => {
    const key = `${millionaire.questionIndex}:${millionaire.phase}`;
    if (lastSoundPhaseRef.current === key) return;
    lastSoundPhaseRef.current = key;
    if (millionaire.phase === 'reveal' && me) {
      if (me.lastOutcome === 'correct') {
        if (millionaire.questionIndex === 4 || millionaire.questionIndex === 9 || millionaire.questionIndex === 14) {
          sound.playFinish();
        } else {
          sound.playMatch();
        }
      } else if (me.lastOutcome === 'wrong' || me.lastOutcome === 'timeout') {
        sound.playError();
      }
    }
  }, [millionaire.phase, millionaire.questionIndex, me]);

  const q = millionaire.question;
  const remainingMs = Math.max(0, millionaire.phaseEndsAt - now);
  const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const pctRemaining = Math.max(
    0,
    Math.min(100, (remainingMs / Math.max(1, millionaire.phaseDurationMs)) * 100),
  );

  const isQuestionPhase = millionaire.phase === 'question';
  const isRevealPhase = millionaire.phase === 'reveal';
  const isAlive = Boolean(me?.alive);
  const hasAnsweredCurrent = Boolean(me?.answeredCurrent);
  const eliminatedSet = new Set(me?.eliminatedOptions ?? []);
  const canInteractOptions = isQuestionPhase && isAlive && !hasAnsweredCurrent && !busyAction;
  const remainingOptionCount = OPTION_KEYS.filter((k) => !eliminatedSet.has(k)).length;
  const canUse5050 = canInteractOptions && !me?.used5050 && remainingOptionCount > 2;
  const canSelfEliminate =
    canInteractOptions && (me?.selfEliminateLeft ?? 0) > 0 && remainingOptionCount > 1;
  const canStopGame =
    Boolean(me?.alive) &&
    !busyAction &&
    ((isQuestionPhase && !hasAnsweredCurrent) || isRevealPhase);

  const activeChoice: MillionaireOptionKey | null = isRevealPhase
    ? (me?.selectedOption ?? localSelected)
    : localSelected;

  const waitingAliveCount = millionaire.players.filter((p) => p.alive && !p.answeredCurrent).length;
  const totalAliveCount = millionaire.players.filter((p) => p.alive).length;

  const handleOptionClick = async (key: MillionaireOptionKey) => {
    if (!canInteractOptions || eliminatedSet.has(key)) return;

    setBusyAction(true);
    setLocalSelected(key);
    sound.playSelect();
    const err = await onAnswer(millionaire.questionIndex, key);
    setBusyAction(false);
    if (err) {
      setLocalSelected(null);
      onToast(err, 'error');
    }
  };

  const handleUse5050 = async () => {
    if (!canUse5050) return;
    setBusyAction(true);
    sound.playClick();
    const err = await onUse5050(millionaire.questionIndex);
    setBusyAction(false);
    if (err) {
      onToast(err, 'warning');
    } else {
      onToast('Đã dùng trợ giúp 50:50!', 'info');
    }
  };

  const handleEliminateOne = async () => {
    if (!canSelfEliminate) return;
    setBusyAction(true);
    sound.playClick();
    const err = await onEliminateOne(millionaire.questionIndex);
    setBusyAction(false);
    if (err) {
      onToast(err, 'warning');
    } else {
      onToast('Đã xóa ngẫu nhiên 1 đáp án sai!', 'info');
    }
  };

  const handleConfirmStop = async () => {
    setConfirmStopOpen(false);
    setBusyAction(true);
    sound.playClick();
    const err = await onStop();
    setBusyAction(false);
    if (err) {
      onToast(err, 'error');
    } else {
      onToast(
        `Đã dừng cuộc chơi · Bảo toàn ${me?.correctCount ?? 0}/15 câu (${formatElapsed(me?.totalTimeMs)})`,
        'success',
      );
    }
  };

  const isCriticalTime = isQuestionPhase && remainingSec <= 5;
  const isLowTime = isQuestionPhase && remainingSec <= 15;

  return (
    <div className="w-full grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Main Arena Column */}
      <div className="xl:col-span-8 space-y-4 min-w-0">
        {/* Top Phase & Timer Banner */}
        <div className="rounded-3xl bg-[#111D3B] border border-[#FBBF24]/25 p-4 sm:p-5 shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="px-3 py-1 rounded-xl bg-[#FBBF24]/15 border border-[#FBBF24]/40 text-[#FBBF24] font-display font-extrabold text-xs sm:text-sm whitespace-nowrap">
                Câu {q.so_cau}/{millionaire.totalQuestions}
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-[#0A1224] border border-slate-400/15 text-xs font-semibold text-slate-200 whitespace-nowrap">
                {q.muc_do}
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-[#0A1224] border border-slate-400/15 text-xs font-medium text-[#2DD4BF] truncate max-w-[200px]">
                {q.chu_de}
              </span>
              <span className="text-xs text-slate-400 truncate hidden sm:inline">
                · {millionaire.deckName}
              </span>
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Mốc thưởng câu này
                </div>
                <div className="font-mono tabular-nums text-sm sm:text-base font-extrabold text-[#FBBF24]">
                  {formatVnd(q.tien_thuong)}
                </div>
              </div>

              <div
                className={`min-w-[82px] px-3 py-1.5 rounded-2xl border flex items-center justify-center gap-1.5 font-mono tabular-nums text-xl sm:text-2xl font-extrabold ${
                  isRevealPhase
                    ? millionaire.isMilestoneBreak
                      ? 'bg-[#2DD4BF]/15 border-[#2DD4BF]/50 text-[#2DD4BF]'
                      : 'bg-[#162447] border-slate-400/25 text-slate-100'
                    : isCriticalTime
                      ? 'bg-[#EF4444]/20 border-[#EF4444] text-[#FCA5A5]'
                      : isLowTime
                        ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                        : 'bg-[#0A1224] border-[#2DD4BF]/40 text-white'
                }`}
              >
                {isRevealPhase ? (
                  <Coffee className="w-4 h-4 shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 shrink-0" />
                )}
                <span>{remainingSec}s</span>
              </div>
            </div>
          </div>

          {/* Phase progress bar */}
          <div className="w-full h-2 rounded-full bg-[#080F20] overflow-hidden">
            <div
              className={`h-full transition-[width] duration-100 linear ${
                isRevealPhase
                  ? millionaire.isMilestoneBreak
                    ? 'bg-[#2DD4BF]'
                    : 'bg-slate-400'
                  : isCriticalTime
                    ? 'bg-[#EF4444]'
                    : isLowTime
                      ? 'bg-[#F59E0B]'
                      : 'bg-gradient-to-r from-[#2DD4BF] to-[#FBBF24]'
              }`}
              style={{ width: `${pctRemaining}%` }}
            />
          </div>

          {/* Phase Status Subtitle */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {isQuestionPhase ? (
              <span className="text-slate-300">
                {!me
                  ? 'Bạn đang ở chế độ theo dõi.'
                  : !me.alive
                    ? me.stopped
                      ? `Đã dừng cuộc chơi (bảo toàn ${me.correctCount}/15 câu · ${formatElapsed(me.totalTimeMs)})`
                      : `Đã dừng bước ở câu ${me.eliminatedAtQ} · Đang xem trực tiếp`
                    : hasAnsweredCurrent
                      ? `Đã chốt đáp án · Đang chờ ${waitingAliveCount}/${totalAliveCount} người chơi khác...`
                      : `Chọn đáp án nhanh nhất — thời gian trả lời được cộng dồn (< 60s/câu)`}
              </span>
            ) : millionaire.isMilestoneBreak ? (
              <span className="text-[#2DD4BF] font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  Vượt mốc Câu {q.so_cau}! Đồng loạt nghỉ 5 giây trước khi bước tiếp ({remainingSec}s)
                </span>
              </span>
            ) : (
              <span className="text-slate-200 font-semibold">
                Mở đáp án câu {q.so_cau} · Nghỉ 3 giây trước câu tiếp theo ({remainingSec}s)
              </span>
            )}

            {me && (
              <span className="font-mono tabular-nums text-slate-300">
                Tổng giờ của bạn:{' '}
                <strong className="text-[#2DD4BF]">{formatElapsed(me.totalTimeMs)}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Lifelines + Stop Bar */}
        {me && (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canUse5050}
                onClick={() => void handleUse5050()}
                className={`min-h-[44px] px-4 rounded-2xl border text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all ${
                  canUse5050
                    ? 'bg-[#162447] hover:bg-[#1E305C] border-[#FBBF24]/50 text-[#FBBF24] shadow-md'
                    : 'bg-[#0C152B] border-slate-700/40 text-slate-500 cursor-not-allowed'
                }`}
              >
                <HelpCircle className="w-4 h-4 shrink-0" />
                <span>50:50</span>
                <span className="font-mono text-[11px] opacity-80">
                  ({me.used5050 ? '0/1' : '1/1'})
                </span>
              </button>

              <button
                type="button"
                disabled={!canSelfEliminate}
                onClick={() => void handleEliminateOne()}
                className={`min-h-[44px] px-4 rounded-2xl border text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all ${
                  canSelfEliminate
                    ? 'bg-[#162447] hover:bg-[#1E305C] border-[#2DD4BF]/45 text-[#2DD4BF] shadow-md'
                    : 'bg-[#0C152B] border-slate-700/40 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Eraser className="w-4 h-4 shrink-0" />
                <span>Xóa 1 đáp án sai</span>
                <span className="font-mono text-[11px] opacity-80">
                  ({me.selfEliminateLeft}/2)
                </span>
              </button>
            </div>

            {me.alive && (
              <button
                type="button"
                disabled={!canStopGame}
                onClick={() => {
                  sound.playClick();
                  setConfirmStopOpen(true);
                }}
                className="min-h-[44px] px-4 rounded-2xl bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 disabled:opacity-40 disabled:cursor-not-allowed border border-[#F59E0B]/45 text-[#FBBF24] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Dừng cuộc chơi (Bảo toàn thời gian)</span>
              </button>
            )}
          </div>
        )}

        {/* Main Question Stage */}
        <div className="rounded-3xl bg-gradient-to-b from-[#162447] via-[#101C3A] to-[#0A1328] border-2 border-[#FBBF24]/35 p-5 sm:p-7 shadow-2xl space-y-6">
          <div className="min-h-[84px] flex items-center justify-center text-center px-1 sm:px-4">
            <h2 className="font-display text-lg sm:text-2xl font-bold text-white leading-relaxed">
              {q.cau_hoi}
            </h2>
          </div>

          {/* 4 Answer Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {OPTION_KEYS.map((key) => {
              const text = q.dap_an[key];
              const isEliminated = eliminatedSet.has(key);
              const isSelected = activeChoice === key;
              const isCorrectOption = isRevealPhase && q.dap_an_dung === key;
              const isWrongSelected = isRevealPhase && isSelected && q.dap_an_dung !== key;

              let tileClass =
                'bg-[#0D1833] border-slate-400/25 hover:border-[#FBBF24]/70 hover:bg-[#162750] text-slate-100';
              let badgeClass = 'bg-[#162447] text-[#FBBF24] border-slate-400/25';

              if (isEliminated) {
                tileClass =
                  'bg-[#070D1B] border-slate-700/30 text-slate-600 opacity-30 line-through cursor-not-allowed';
                badgeClass = 'bg-[#0A1224] text-slate-600 border-slate-700/30';
              } else if (isCorrectOption) {
                tileClass =
                  'bg-[#22C55E]/22 border-[#22C55E] text-white shadow-lg shadow-[#22C55E]/20';
                badgeClass = 'bg-[#22C55E] text-[#05200E] border-[#22C55E]';
              } else if (isWrongSelected) {
                tileClass = 'bg-[#EF4444]/22 border-[#EF4444] text-white';
                badgeClass = 'bg-[#EF4444] text-white border-[#EF4444]';
              } else if (isSelected) {
                tileClass =
                  'bg-[#FBBF24]/20 border-[#FBBF24] text-white shadow-lg shadow-[#FBBF24]/15';
                badgeClass = 'bg-[#FBBF24] text-[#0A1224] border-[#FBBF24]';
              }

              return (
                <button
                  key={key}
                  type="button"
                  disabled={!canInteractOptions || isEliminated}
                  onClick={() => void handleOptionClick(key)}
                  className={`group min-h-[64px] px-4 py-3.5 rounded-2xl border-2 text-left flex items-center gap-3.5 transition-all ${tileClass} ${
                    !canInteractOptions && !isEliminated ? 'cursor-default' : ''
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-xl border font-display font-extrabold text-sm flex items-center justify-center shrink-0 transition-colors ${badgeClass}`}
                  >
                    {key}
                  </span>
                  <span className="flex-1 text-sm sm:text-base font-semibold leading-snug break-words">
                    {text}
                  </span>
                  {isCorrectOption && <Check className="w-5 h-5 text-[#22C55E] shrink-0 stroke-[3]" />}
                  {isWrongSelected && <X className="w-5 h-5 text-[#EF4444] shrink-0 stroke-[3]" />}
                </button>
              );
            })}
          </div>

          {/* Personal Outcome / Reveal Feedback */}
          {me && (
            <div className="pt-2 border-t border-slate-400/15 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              {isQuestionPhase ? (
                me.alive ? (
                  hasAnsweredCurrent ? (
                    <span className="text-[#FBBF24] font-semibold">
                      Đã chốt đáp án {activeChoice ?? ''} (+{formatElapsed(me.lastAnswerTimeMs)}) · Chờ các người chơi khác trả lời xong...
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      Hãy chọn 1 đáp án chính xác trong thời gian còn lại.
                    </span>
                  )
                ) : me.stopped ? (
                  <span className="text-[#2DD4BF] font-semibold flex items-center gap-1.5">
                    <Flag className="w-4 h-4" />
                    <span>
                      Bạn đã dừng cuộc chơi và bảo toàn {me.correctCount}/15 câu ({formatElapsed(me.totalTimeMs)}).
                    </span>
                  </span>
                ) : (
                  <span className="text-[#FCA5A5] font-semibold">
                    Bạn đã dừng bước ở câu {me.eliminatedAtQ} · Đạt {me.correctCount}/15 câu.
                  </span>
                )
              ) : (
                <>
                  {me.lastOutcome === 'correct' ? (
                    <span className="text-[#22C55E] font-bold">
                      Chính xác! Bạn đạt {me.correctCount}/15 câu · Mốc thưởng {formatVnd(me.prizeWon)}.
                    </span>
                  ) : me.lastOutcome === 'wrong' ? (
                    <span className="text-[#FCA5A5] font-bold">
                      Chưa chính xác — đáp án đúng là {q.dap_an_dung}. Bạn dừng bước ở câu {q.so_cau}.
                    </span>
                  ) : me.lastOutcome === 'timeout' ? (
                    <span className="text-[#FCA5A5] font-bold">
                      Hết giờ câu {q.so_cau} — đáp án đúng là {q.dap_an_dung}.
                    </span>
                  ) : me.stopped ? (
                    <span className="text-[#2DD4BF] font-semibold">
                      Đáp án đúng câu {q.so_cau}: {q.dap_an_dung} · Bạn đã dừng cuộc chơi ({me.correctCount}/15 câu).
                    </span>
                  ) : (
                    <span className="text-slate-300 font-semibold">
                      Đáp án đúng câu {q.so_cau}: {q.dap_an_dung}.
                    </span>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Side-by-Side Column: Live Time Leaderboard + 15-Step Prize Ladder */}
      <aside className="xl:col-span-4 space-y-4 min-w-0">
        {/* Live Time & Question Ranking Board */}
        <section className="rounded-3xl bg-[#162447] border border-slate-400/20 overflow-hidden shadow-xl">
          <div className="px-4 py-3.5 border-b border-slate-400/15 flex items-center justify-between gap-2 bg-[#111D3B]">
            <div className="flex items-center gap-2 min-w-0">
              <Trophy className="w-4 h-4 text-[#FBBF24] shrink-0" />
              <h3 className="font-display text-sm font-bold text-white truncate">
                BXH Thời gian trực tiếp
              </h3>
            </div>
            <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap">
              Nhiều câu nhất thắng
            </span>
          </div>

          <div className="divide-y divide-slate-400/10 max-h-[340px] overflow-y-auto">
            {millionaire.players.map((p, idx) => {
              const isMe = p.playerId === myPlayerId;
              return (
                <div
                  key={p.playerId}
                  className={`px-3.5 py-2.5 flex items-center gap-2.5 ${
                    isMe ? 'bg-[#2DD4BF]/10' : ''
                  }`}
                >
                  <span
                    className={`w-6 text-center font-mono tabular-nums text-xs font-extrabold shrink-0 ${
                      idx === 0
                        ? 'text-[#FBBF24]'
                        : idx === 1
                          ? 'text-slate-200'
                          : idx === 2
                            ? 'text-[#FB923C]'
                            : 'text-slate-400'
                    }`}
                  >
                    #{idx + 1}
                  </span>

                  <AvatarBadge
                    avatarId={p.avatarId}
                    avatarUrl={p.avatarUrl}
                    size="xs"
                    dimmed={!p.alive && !p.stopped}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-bold truncate ${
                          isMe ? 'text-[#2DD4BF]' : 'text-white'
                        }`}
                      >
                        {p.name}
                        {isMe && ' (Bạn)'}
                      </span>
                      <span className="font-mono tabular-nums text-xs font-extrabold text-[#FBBF24] shrink-0">
                        {p.correctCount}/15
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px]">
                      <span className="truncate">
                        {p.stopped ? (
                          <span className="text-[#2DD4BF] font-semibold">
                            Dừng · Bảo toàn
                          </span>
                        ) : !p.alive ? (
                          <span className="text-[#FCA5A5]">
                            Dừng ở câu {p.eliminatedAtQ}
                          </span>
                        ) : isRevealPhase ? (
                          p.lastOutcome === 'correct' ? (
                            <span className="text-[#22C55E] font-semibold">
                              Đúng · {p.selectedOption}
                            </span>
                          ) : (
                            <span className="text-[#FCA5A5]">Sai</span>
                          )
                        ) : p.answeredCurrent ? (
                          <span className="text-[#FBBF24] font-semibold">Đã chốt đáp án</span>
                        ) : (
                          <span className="text-slate-400">Đang suy nghĩ...</span>
                        )}
                      </span>

                      <span className="font-mono tabular-nums text-slate-200 font-semibold shrink-0">
                        {formatElapsed(p.totalTimeMs)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 15-Tier Prize Ladder */}
        <section className="rounded-3xl bg-[#111D3B] border border-slate-400/15 p-3.5 shadow-xl space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-[#FBBF24]" />
              <span>Thang điểm 15 câu</span>
            </h3>
            <span className="text-[11px] text-slate-400">Mốc nghỉ 5s: Câu 5 & 10</span>
          </div>

          <div className="grid grid-cols-1 gap-1">
            {Array.from({ length: 15 }, (_, revIdx) => {
              const qIdx = 14 - revIdx;
              const qNum = qIdx + 1;
              const prize = MILLIONAIRE_PRIZES[qIdx];
              const isCurrent = qIdx === millionaire.questionIndex;
              const isPassed = (me?.correctCount ?? 0) >= qNum;
              const isMilestone = qNum === 5 || qNum === 10 || qNum === 15;

              return (
                <div
                  key={qNum}
                  className={`px-3 py-1 rounded-xl flex items-center justify-between text-xs font-mono tabular-nums transition-colors ${
                    isCurrent
                      ? 'bg-[#FBBF24] text-[#0A1224] font-extrabold shadow-sm'
                      : isPassed
                        ? 'bg-[#22C55E]/15 text-[#4ADE80] font-semibold'
                        : isMilestone
                          ? 'bg-[#162447]/90 text-[#FBBF24] font-bold border border-[#FBBF24]/25'
                          : 'text-slate-400'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-5 text-right">{qNum}</span>
                    {isMilestone && !isCurrent && (
                      <span className="text-[10px] font-sans uppercase tracking-wider opacity-80">
                        {qNum === 15 ? 'Đỉnh' : 'Mốc'}
                      </span>
                    )}
                  </span>
                  <span>{formatVnd(prize)}</span>
                </div>
              );
            })}
          </div>
        </section>
      </aside>

      <ConfirmModal
        open={confirmStopOpen}
        title="Dừng cuộc chơi & bảo toàn thời gian?"
        description={`Bạn đang có ${me?.correctCount ?? 0}/15 câu đúng với tổng thời gian ${formatElapsed(me?.totalTimeMs)}. Dừng ngay sẽ khóa thành tích này và không cộng thêm thời gian các câu sau.`}
        confirmLabel="Xác nhận dừng"
        tone="warning"
        onCancel={() => setConfirmStopOpen(false)}
        onConfirm={() => void handleConfirmStop()}
      />
    </div>
  );
}
