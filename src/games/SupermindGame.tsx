import { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Check,
  Clock,
  Crown,
  Flame,
  FlaskConical,
  Globe2,
  Skull,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { SUPERMIND_TOPIC_OPTIONS } from '../shared/types';
import {
  getScienceCategoryLabel,
  getScienceDifficultyLabel,
  getScienceSubtopicLabel,
} from '../shared/supermindLabels';
import type {
  SupermindOptionKey,
  SupermindPublicPlayerState,
  SupermindPublicState,
  SupermindSubTopic,
} from '../shared/types';
import { AvatarBadge } from '../components/AvatarBadge';
import { FlagBadge } from '../components/FlagBadge';
import { sound } from '../utils/sound';

const OPTION_KEYS: SupermindOptionKey[] = ['A', 'B', 'C', 'D'];

const SUBTOPIC_META: Record<SupermindSubTopic, { label: string; emoji: string; accent: string }> = {
  flags: { label: 'Quốc kỳ', emoji: '🏳️', accent: '#F43F5E' },
  capitals: { label: 'Thủ đô', emoji: '🏛️', accent: '#38BDF8' },
  math: { label: 'Tính nhẩm', emoji: '🧮', accent: '#F59E0B' },
  science: { label: 'Khoa học', emoji: '🧪', accent: '#10B981' },
};

const DIFFICULTY_BADGE_CLASS: Record<string, string> = {
  easy: 'bg-emerald-500/18 text-emerald-300 border-emerald-400/35',
  medium: 'bg-amber-500/18 text-amber-300 border-amber-400/35',
  hard: 'bg-rose-500/20 text-rose-300 border-rose-400/40',
};

interface SupermindGameProps {
  supermind: SupermindPublicState;
  myPlayerId: string;
  clockOffsetMs: number;
  onAnswer: (questionIndex: number, option: SupermindOptionKey) => Promise<string | null>;
  onToast: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function SupermindGame({
  supermind,
  myPlayerId,
  clockOffsetMs,
  onAnswer,
  onToast,
}: SupermindGameProps) {
  const [now, setNow] = useState(() => Date.now() + clockOffsetMs);
  const [localSelected, setLocalSelected] = useState<SupermindOptionKey | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const lastSoundKeyRef = useRef<string>('');

  useEffect(() => {
    setNow(Date.now() + clockOffsetMs);
    const id = setInterval(() => {
      setNow(Date.now() + clockOffsetMs);
    }, 80);
    return () => clearInterval(id);
  }, [clockOffsetMs, supermind.phaseEndsAt]);

  // Reset local selection when question or phase changes to 'question'
  useEffect(() => {
    if (supermind.phase === 'question') {
      setLocalSelected(null);
      setBusyAction(false);
    }
  }, [supermind.roundNumber, supermind.isOvertime, supermind.otQuestionNumber, supermind.questionIndex, supermind.phase]);

  const me: SupermindPublicPlayerState | undefined = supermind.players.find(
    (p) => p.playerId === myPlayerId,
  );

  // Audio feedback for reveal and round elimination
  useEffect(() => {
    const key = `${supermind.roundNumber}:${supermind.isOvertime}:${supermind.otQuestionNumber}:${supermind.questionIndex}:${supermind.phase}`;
    if (lastSoundKeyRef.current === key) return;
    lastSoundKeyRef.current = key;

    if (supermind.phase === 'reveal' && me && me.alive) {
      if (me.lastOutcome === 'correct') {
        sound.playMatch();
      } else if (me.lastOutcome === 'wrong' || me.lastOutcome === 'timeout') {
        sound.playError();
      }
    } else if (supermind.phase === 'round_end') {
      if (supermind.lastEliminatedPlayerId === myPlayerId) {
        sound.playEliminated();
      } else if (supermind.nextIsFinal || supermind.nextIsOvertime) {
        sound.playGo();
      }
    }
  }, [
    supermind.roundNumber,
    supermind.isOvertime,
    supermind.otQuestionNumber,
    supermind.questionIndex,
    supermind.phase,
    supermind.lastEliminatedPlayerId,
    supermind.nextIsFinal,
    supermind.nextIsOvertime,
    myPlayerId,
    me,
  ]);

  const isQuestionPhase = supermind.phase === 'question';
  const isRevealPhase = supermind.phase === 'reveal';
  const isRoundEndPhase = supermind.phase === 'round_end';

  const remainingMs = Math.max(0, supermind.phaseEndsAt - now);
  const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const pctRemaining = Math.max(
    0,
    Math.min(100, (remainingMs / Math.max(1, supermind.phaseDurationMs)) * 100),
  );
  const livePoints = isQuestionPhase
    ? Math.max(0, Math.min(100, Math.round((remainingMs / Math.max(1, supermind.questionDurationMs)) * 100)))
    : 0;

  const isAlive = Boolean(me?.alive);
  const hasAnswered = Boolean(me?.answeredCurrent);
  const canAnswer = isQuestionPhase && isAlive && !hasAnswered && !busyAction;
  const activeChoice: SupermindOptionKey | null = isRevealPhase
    ? (me?.selectedOption ?? localSelected)
    : localSelected;

  const alivePlayers = supermind.players.filter((p) => p.alive);
  const waitingCount = alivePlayers.filter((p) => !p.answeredCurrent).length;
  const topicMeta = SUBTOPIC_META[supermind.question.topic];
  const roomTopicLabel =
    SUPERMIND_TOPIC_OPTIONS.find((t) => t.id === supermind.topic)?.label ?? 'Khoa học thường thức';
  const isDeathmatch = supermind.mode === 'deathmatch';
  const questionCategoryLabel = getScienceCategoryLabel(
    supermind.question.scienceCategory,
    supermind.question.topic,
  );
  const questionSubtopicLabel = getScienceSubtopicLabel(supermind.question.scienceSubtopic);
  const questionDifficultyKey = (supermind.question.scienceDifficulty ?? '').trim().toLowerCase();
  const questionDifficultyLabel = getScienceDifficultyLabel(supermind.question.scienceDifficulty);
  const questionDifficultyClass =
    DIFFICULTY_BADGE_CLASS[questionDifficultyKey] ??
    'bg-amber-500/15 text-amber-200 border-amber-400/30';

  const handleOptionClick = async (key: SupermindOptionKey) => {
    if (!canAnswer) return;
    setBusyAction(true);
    setLocalSelected(key);
    sound.playSelect();
    const err = await onAnswer(supermind.questionIndex, key);
    setBusyAction(false);
    if (err) {
      setLocalSelected(null);
      onToast(err, 'error');
    }
  };

  // Keyboard shortcuts: 1-4 or A-D
  useEffect(() => {
    if (!canAnswer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toUpperCase();
      if (k === '1' || k === 'A') void handleOptionClick('A');
      else if (k === '2' || k === 'B') void handleOptionClick('B');
      else if (k === '3' || k === 'C') void handleOptionClick('C');
      else if (k === '4' || k === 'D') void handleOptionClick('D');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const stageLabel = supermind.isOvertime
    ? `HIỆP PHỤ OT ${supermind.otQuestionNumber}/${supermind.otMaxQuestions}`
    : supermind.isFinal
      ? isDeathmatch
        ? 'CHUNG KẾT DEATHMATCH'
        : 'TRẬN CHUNG KẾT'
      : isDeathmatch
        ? 'VÒNG LOẠI 12 CÂU'
        : `VÒNG ${supermind.roundNumber}`;

  const qProgressLabel = supermind.isOvertime
    ? `OT ${supermind.otQuestionNumber}/${supermind.otMaxQuestions}`
    : `Câu ${supermind.questionIndex + 1}/${supermind.questionsPerRound}`;

  const timerToneClass =
    remainingSec <= 4
      ? 'text-[#FB7185] animate-pulse'
      : remainingSec <= 8
        ? 'text-[#FBBF24]'
        : 'text-white';

  const timerBarClass =
    remainingSec <= 4
      ? 'bg-gradient-to-r from-[#EF4444] to-[#FB7185]'
      : remainingSec <= 8
        ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24]'
        : 'bg-gradient-to-r from-[#22C55E] via-[#F5C451] to-[#E11D48]';

  // Finalist 1v1 Banner
  const finalists = supermind.isFinal ? alivePlayers.slice(0, 2) : [];

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col lg:flex-row gap-4 lg:gap-5 items-stretch">
      {/* Main Arena */}
      <div className="flex-1 min-w-0 flex flex-col gap-3.5">
        {/* Stage Header + Live Points Meter */}
        <div className="rounded-3xl bg-[#132920]/92 border border-[#F5C451]/25 shadow-2xl overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-[#E11D48] via-[#F5C451] to-[#22C55E]" />
          <div className="px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold tracking-wide ${
                  supermind.isOvertime
                    ? 'bg-[#F59E0B]/20 text-[#FDE047] border border-[#F59E0B]/45'
                    : supermind.isFinal
                      ? 'bg-[#E11D48]/25 text-[#FDA4AF] border border-[#E11D48]/50'
                      : 'bg-white/10 text-white border border-white/15'
                }`}
              >
                {supermind.isOvertime ? (
                  <Flame className="w-3.5 h-3.5" />
                ) : supermind.isFinal ? (
                  <Crown className="w-3.5 h-3.5 text-[#FBBF24]" />
                ) : (
                  <Brain className="w-3.5 h-3.5 text-[#FDA4AF]" />
                )}
                {stageLabel}
              </span>
              <span className="px-2.5 py-1 rounded-full text-xs font-extrabold tracking-wide bg-[#F5C451]/15 text-[#FDE047] border border-[#F5C451]/35">
                {isDeathmatch ? 'DEATHMATCH' : 'OLYMPIC'}
              </span>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-black/25 text-amber-100/90 border border-white/10">
                {qProgressLabel}
              </span>
              <span
                className="px-2.5 py-1 rounded-full text-xs font-semibold border border-white/10 bg-black/25 inline-flex items-center gap-1"
                style={{ color: topicMeta.accent }}
              >
                <span aria-hidden="true">{topicMeta.emoji}</span>
                <span>{topicMeta.label}</span>
              </span>
            </div>

            <div className="flex items-center gap-3">
              {isQuestionPhase && (
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5C451]/15 border border-[#F5C451]/40">
                  <Zap className="w-3.5 h-3.5 text-[#FBBF24]" />
                  <span className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-[#FDE047]">
                    +{livePoints}đ
                  </span>
                </div>
              )}
              <div className="flex items-center gap-1.5 font-mono tabular-nums text-base sm:text-lg font-extrabold">
                <Clock className={`w-4 h-4 ${timerToneClass}`} />
                <span className={timerToneClass}>{remainingSec}s</span>
              </div>
            </div>
          </div>

          {/* Linear countdown progress bar */}
          <div className="w-full h-1.5 bg-black/35 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-100 linear ${
                isQuestionPhase ? timerBarClass : 'bg-[#F5C451]/70'
              }`}
              style={{ width: `${pctRemaining}%` }}
            />
          </div>
        </div>

        {/* Final 1v1 Head-to-Head VS Strip */}
        {supermind.isFinal && finalists.length === 2 && !isRoundEndPhase && (
          <div className="rounded-2xl bg-gradient-to-r from-[#881337]/50 via-[#132920]/90 to-[#0C4A6E]/50 border border-[#F5C451]/30 px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <AvatarBadge
                avatarId={finalists[0].avatarId}
                avatarUrl={finalists[0].avatarUrl}
                size="xs"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {finalists[0].name}
                  {finalists[0].tagName && (
                    <span className="ml-1 text-[10px] font-mono text-amber-100/65">
                      @{finalists[0].tagName}
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-[#FDE047] font-bold">
                  {finalists[0].finalCorrectCount}/{supermind.questionsPerRound} đúng · {finalists[0].totalScore}đ
                </div>
              </div>
            </div>
            <div className="shrink-0 text-center px-2">
              <span className="font-display text-xs font-black tracking-widest text-[#F5C451]">
                {supermind.isOvertime ? `OT ${supermind.otQuestionNumber}` : 'VS'}
              </span>
            </div>
            <div className="flex items-center gap-2.5 min-w-0 flex-1 justify-end text-right">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {finalists[1].tagName && (
                    <span className="mr-1 text-[10px] font-mono text-amber-100/65">
                      @{finalists[1].tagName}
                    </span>
                  )}
                  {finalists[1].name}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-[#FDE047] font-bold">
                  {finalists[1].finalCorrectCount}/{supermind.questionsPerRound} đúng · {finalists[1].totalScore}đ
                </div>
              </div>
              <AvatarBadge
                avatarId={finalists[1].avatarId}
                avatarUrl={finalists[1].avatarUrl}
                size="xs"
              />
            </div>
          </div>
        )}

        {/* Question / Round End Card */}
        {isRoundEndPhase ? (
          <div className="rounded-3xl bg-[#10261D]/95 border border-[#F5C451]/30 p-5 sm:p-8 shadow-2xl flex flex-col items-center text-center gap-4">
            <div
              className={`w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg ${
                supermind.nextIsOvertime
                  ? 'bg-[#F59E0B]/20 text-[#FDE047] border border-[#F59E0B]/40'
                  : supermind.nextIsFinal
                    ? 'bg-[#E11D48]/25 text-[#FBBF24] border border-[#F5C451]/45'
                    : 'bg-white/10 text-[#FB7185] border border-white/15'
              }`}
            >
              {supermind.nextIsOvertime ? (
                <Flame className="w-8 h-8" />
              ) : supermind.nextIsFinal ? (
                <Trophy className="w-8 h-8" />
              ) : (
                <Skull className="w-8 h-8" />
              )}
            </div>

            <div className="space-y-1.5">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                {supermind.nextIsOvertime
                  ? 'HIỆP PHỤ OT (SUDDEN DEATH)'
                  : supermind.nextIsFinal
                    ? 'VÀO TRẬN CHUNG KẾT!'
                    : `KẾT THÚC VÒNG ${supermind.roundNumber}`}
              </h2>
              <p className="text-sm sm:text-base text-amber-100/85 max-w-lg">
                {supermind.roundEndBanner}
              </p>
            </div>

            {/* Compact Round Ranking Snapshot */}
            <div className="w-full max-w-md divide-y divide-white/10 rounded-2xl bg-black/25 border border-white/10 overflow-hidden text-left">
              {supermind.players.map((p, idx) => {
                const justEliminated = p.playerId === supermind.lastEliminatedPlayerId;
                return (
                  <div
                    key={p.playerId}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      justEliminated
                        ? 'bg-[#E11D48]/25'
                        : p.alive
                          ? ''
                          : 'opacity-45'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-bold w-5 text-amber-200/80 shrink-0">
                        #{idx + 1}
                      </span>
                      <AvatarBadge avatarId={p.avatarId} avatarUrl={p.avatarUrl} size="xs" dimmed={!p.alive} />
                      <span className="text-sm font-bold text-white truncate">{p.name}</span>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums text-xs">
                      {justEliminated ? (
                        <span className="font-sans font-bold text-[#FDA4AF]">Bị loại</span>
                      ) : !p.alive ? (
                        <span className="font-sans text-slate-400">Loại V{p.eliminatedAtRound}</span>
                      ) : (
                        <>
                          <span className="font-bold text-[#FDE047]">{p.totalScore}đ tổng</span>
                          <span className="text-amber-100/50"> (+{p.roundScore}đ vòng)</span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="text-xs text-amber-100/70 font-mono tabular-nums">
              {supermind.nextIsOvertime
                ? `Bắt đầu OT 1 sau ${remainingSec}s...`
                : `Chuyển tiếp sau ${remainingSec}s...`}
            </div>
          </div>
        ) : (
          <div className="rounded-3xl bg-[#10261D]/95 border border-[#F5C451]/25 p-4 sm:p-7 shadow-2xl flex flex-col gap-5">
            {/* Status Banner for eliminated spectator or OT rule */}
            {!isAlive && (
              <div className="rounded-2xl bg-[#E11D48]/18 border border-[#FB7185]/40 px-4 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-[#FECDD3]">
                <Skull className="w-4 h-4 shrink-0" />
                <span>Bạn đã dừng bước ở Vòng {me?.eliminatedAtRound}. Đang theo dõi trận đấu trực tiếp!</span>
              </div>
            )}

            {supermind.isOvertime && isAlive && (
              <div className="rounded-2xl bg-[#F59E0B]/18 border border-[#FBBF24]/45 px-4 py-2 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-[#FEF08A]">
                <Flame className="w-4 h-4 shrink-0" />
                <span>Hiệp phụ OT: Ai trả lời sai trước sẽ thua ngay! (Tối đa 3 câu)</span>
              </div>
            )}

            {/* Question Visual Display */}
            <div className="flex flex-col items-center justify-center text-center gap-4 min-h-[175px] sm:min-h-[210px] py-2">
              {/* Category, Subtopic & Difficulty Tags */}
              <div className="flex flex-wrap items-center justify-center gap-2 max-w-2xl px-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-xs font-bold text-emerald-300">
                  <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                  <span>{questionCategoryLabel}</span>
                </span>
                {questionSubtopicLabel && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-400/30 text-xs font-bold text-sky-200">
                    {questionSubtopicLabel}
                  </span>
                )}
                {questionDifficultyLabel && (
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-extrabold ${questionDifficultyClass}`}
                  >
                    Độ khó: {questionDifficultyLabel}
                  </span>
                )}
              </div>

              {supermind.question.topic === 'science' ? (
                <div className="flex flex-col items-center gap-3 max-w-2xl px-2">
                  <p className="font-display text-lg sm:text-2xl font-extrabold text-white leading-snug">
                    {supermind.question.prompt}
                  </p>
                </div>
              ) : (
                <p className="text-sm sm:text-base font-semibold text-amber-100/85">
                  {supermind.question.prompt}
                </p>
              )}

              {supermind.question.topic === 'flags' && supermind.question.flagCode && (
                <FlagBadge code={supermind.question.flagCode} />
              )}

              {supermind.question.topic === 'science' && supermind.question.flagCode && (
                <FlagBadge code={supermind.question.flagCode} />
              )}

              {supermind.question.topic === 'capitals' && (
                <div className="inline-flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-sky-500/15 border border-sky-400/35 shadow-inner">
                  <Globe2 className="w-8 h-8 text-sky-300 shrink-0" />
                  <span className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                    {supermind.question.prompt.replace(/^Thủ đô của /, '').replace(/ là gì\?$/, '')}
                  </span>
                </div>
              )}

              {supermind.question.topic === 'math' && supermind.question.mathExpr && (
                <div className="px-7 py-5 rounded-2xl bg-gradient-to-br from-amber-500/20 to-rose-500/15 border border-[#F5C451]/40 shadow-inner">
                  <span className="font-mono tabular-nums text-3xl sm:text-5xl font-black tracking-tight text-white">
                    {supermind.question.mathExpr}
                  </span>
                </div>
              )}
            </div>

            {/* 2x2 Options Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {OPTION_KEYS.map((key, idx) => {
                const label = supermind.question.options[key];
                const isSelected = activeChoice === key;
                const isCorrect =
                  isRevealPhase && supermind.question.correctOption === key;
                const isWrongSelected =
                  isRevealPhase && isSelected && supermind.question.correctOption !== key;

                let btnClass =
                  'bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-white';
                if (isCorrect) {
                  btnClass =
                    'bg-[#16A34A]/30 border-[#4ADE80] text-white shadow-[0_0_24px_rgba(74,222,128,0.28)]';
                } else if (isWrongSelected) {
                  btnClass =
                    'bg-[#E11D48]/30 border-[#FB7185] text-white shadow-[0_0_24px_rgba(251,113,133,0.28)]';
                } else if (isSelected && isQuestionPhase) {
                  btnClass =
                    'bg-[#F5C451]/25 border-[#F5C451] text-white shadow-[0_0_20px_rgba(245,196,81,0.28)]';
                } else if (isRevealPhase) {
                  btnClass = 'bg-white/[0.03] border-white/10 text-white/45';
                }

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!canAnswer}
                    onClick={() => void handleOptionClick(key)}
                    className={`min-h-[58px] px-4 py-3 rounded-2xl border-2 flex items-center justify-between gap-3 text-left transition-all duration-150 ${btnClass} ${
                      canAnswer ? 'cursor-pointer active:scale-[0.985]' : 'cursor-default'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center font-mono text-sm font-extrabold shrink-0 ${
                          isCorrect
                            ? 'bg-[#22C55E] text-[#052E16]'
                            : isWrongSelected
                              ? 'bg-[#F43F5E] text-white'
                              : isSelected && isQuestionPhase
                                ? 'bg-[#F5C451] text-[#2A1A02]'
                                : 'bg-white/10 text-amber-100'
                        }`}
                      >
                        {key}
                      </span>
                      <span className="text-sm sm:text-base font-bold break-words">
                        {label}
                      </span>
                    </div>
                    <span className="shrink-0">
                      {isCorrect ? (
                        <Check className="w-5 h-5 text-[#4ADE80]" />
                      ) : isWrongSelected ? (
                        <X className="w-5 h-5 text-[#FB7185]" />
                      ) : canAnswer ? (
                        <span className="hidden sm:inline font-mono text-[11px] text-white/35">
                          {idx + 1}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Bottom Feedback Footer */}
            <div className="min-h-[28px] flex flex-col items-center justify-center gap-1.5 text-center text-xs sm:text-sm font-semibold">
              {isRevealPhase && me && isAlive ? (
                me.lastOutcome === 'correct' ? (
                  <span className="inline-flex items-center gap-1.5 text-[#4ADE80]">
                    <Sparkles className="w-4 h-4" />
                    Chính xác! +{me.lastPointsEarned} điểm ({((me.lastAnswerTimeMs ?? 0) / 1000).toFixed(1)}s)
                  </span>
                ) : me.lastOutcome === 'timeout' ? (
                  <span className="text-[#FBBF24]">Hết giờ! 0 điểm</span>
                ) : (
                  <span className="text-[#FDA4AF]">Chưa chính xác! 0 điểm</span>
                )
              ) : isQuestionPhase && hasAnswered ? (
                <span className="text-[#FDE047]">
                  Đã chốt đáp án! {waitingCount > 0 ? `Đang chờ ${waitingCount} người chơi khác...` : 'Đang mở kết quả...'}
                </span>
              ) : isQuestionPhase && isAlive ? (
                <span className="text-amber-100/60">
                  Phím tắt: A/B/C/D hoặc 1/2/3/4 · Trả lời càng nhanh điểm càng cao!
                </span>
              ) : null}

              {isRevealPhase && supermind.question.explanation && (
                <p className="text-xs sm:text-[13px] font-normal text-emerald-100/85 max-w-xl leading-relaxed">
                  {supermind.question.explanation}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Side Live Ranking Panel */}
      <aside className="w-full lg:w-80 shrink-0 rounded-3xl bg-[#10261D]/92 border border-[#F5C451]/22 shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <span className="text-sm font-bold text-white truncate">Bảng xếp hạng</span>
          </div>
          <span className="text-[11px] font-semibold text-amber-100/70 whitespace-nowrap">
            {alivePlayers.length}/{supermind.players.length} còn lại
          </span>
        </div>

        <div className="px-4 py-2 bg-black/20 border-b border-white/5 text-[11px] text-amber-100/65 flex items-center justify-between">
          <span>Chủ đề: {roomTopicLabel}</span>
          <span>100→0đ / 20s</span>
        </div>

        <div className="p-2.5 flex-1 overflow-y-auto max-h-[340px] lg:max-h-[520px] flex flex-col gap-1.5">
          {supermind.players.map((p, idx) => {
            const isMe = p.playerId === myPlayerId;
            const isWinner = supermind.winnerPlayerId === p.playerId;
            return (
              <div
                key={p.playerId}
                className={`px-3 py-2.5 rounded-2xl border flex items-center gap-2.5 transition-colors ${
                  isWinner
                    ? 'bg-[#F5C451]/20 border-[#F5C451]/60'
                    : isMe
                      ? 'bg-[#E11D48]/18 border-[#FB7185]/45'
                      : p.alive
                        ? 'bg-white/[0.04] border-white/10'
                        : 'bg-black/20 border-white/5 opacity-50'
                }`}
              >
                <span
                  className={`w-5 text-center font-mono text-xs font-extrabold shrink-0 ${
                    idx === 0 && p.alive
                      ? 'text-[#FBBF24]'
                      : !p.alive
                        ? 'text-slate-500'
                        : 'text-amber-100/70'
                  }`}
                >
                  {isWinner ? '👑' : `#${idx + 1}`}
                </span>

                <AvatarBadge
                  avatarId={p.avatarId}
                  avatarUrl={p.avatarUrl}
                  size="xs"
                  dimmed={!p.alive}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white truncate">
                      {p.name}
                      {isMe ? ' (Bạn)' : ''}
                      {p.tagName && (
                        <span className="ml-1 text-[10px] font-mono font-normal text-amber-100/55">
                          @{p.tagName}
                        </span>
                      )}
                    </span>
                    <span className="font-mono tabular-nums text-xs font-extrabold text-[#FDE047] shrink-0">
                      {supermind.isFinal && p.alive
                        ? `${p.finalCorrectCount} đúng`
                        : `${p.totalScore}đ`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px]">
                    <span className="text-amber-100/60 font-mono tabular-nums truncate">
                      {supermind.isFinal && p.alive
                        ? `Tổng ${p.totalScore}đ · ${p.totalCorrectCount} đúng`
                        : `+${p.roundScore}đ vòng · ${p.totalCorrectCount} đúng`}
                    </span>
                    <span className="shrink-0 font-semibold">
                      {!p.alive ? (
                        <span className="text-[#FDA4AF]">Loại V{p.eliminatedAtRound}</span>
                      ) : isRevealPhase ? (
                        p.lastOutcome === 'correct' ? (
                          <span className="text-[#4ADE80]">+{p.lastPointsEarned}đ</span>
                        ) : p.lastOutcome === 'timeout' ? (
                          <span className="text-[#FBBF24]">Hết giờ</span>
                        ) : (
                          <span className="text-[#FB7185]">Sai</span>
                        )
                      ) : p.answeredCurrent ? (
                        <span className="text-[#4ADE80]">Đã chốt</span>
                      ) : (
                        <span className="text-amber-100/45">Đang nghĩ</span>
                      )}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
