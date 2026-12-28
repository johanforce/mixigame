import {
  createSupermindGeneratorState,
  generateDeathmatchQuestionBatch,
  generateSupermindQuestionBatch,
  type SupermindGeneratedQuestion,
  type SupermindGeneratorState,
} from '../src/shared/supermindGenerator.ts';
import {
  normalizeTagName,
  SUPERMIND_DEATHMATCH_FINAL_QUESTIONS,
  SUPERMIND_DEATHMATCH_QUAL_QUESTIONS,
  type SupermindMode,
  type SupermindOptionKey,
  type SupermindPublicPlayerState,
  type SupermindPublicState,
  type SupermindTopic,
} from '../src/shared/types.ts';

export const SUPERMIND_QUESTIONS_PER_ROUND = 5;
export const SUPERMIND_NEXT_ROUND_QUESTIONS = 3;
export const SUPERMIND_OT_MAX_QUESTIONS = 3;
export const SUPERMIND_QUESTION_MS = 20_000;
export const SUPERMIND_REVEAL_MS = 3_200;
export const SUPERMIND_ROUND_END_MS = 5_500;
export const SUPERMIND_FINAL_WIN_REVEAL_MS = 4_000;
export const SUPERMIND_MAX_DURATION_MS = 30 * 60 * 1000;

export const SUPERMIND_OPTION_KEYS: SupermindOptionKey[] = ['A', 'B', 'C', 'D'];
export const SUPERMIND_VALID_TOPICS: SupermindTopic[] = [
  'science',
  'flags',
  'capitals',
  'math',
];
export const SUPERMIND_VALID_MODES: SupermindMode[] = ['olympic', 'deathmatch'];

export function computeMaxSupermindQuestions(
  participantCount: number,
  mode: SupermindMode = 'olympic',
): number {
  if (mode === 'deathmatch') {
    if (participantCount <= 1) return SUPERMIND_DEATHMATCH_QUAL_QUESTIONS;
    return (
      SUPERMIND_DEATHMATCH_QUAL_QUESTIONS +
      SUPERMIND_DEATHMATCH_FINAL_QUESTIONS +
      SUPERMIND_OT_MAX_QUESTIONS
    );
  }
  if (participantCount <= 1) return SUPERMIND_QUESTIONS_PER_ROUND;
  if (participantCount === 2) return SUPERMIND_QUESTIONS_PER_ROUND + SUPERMIND_OT_MAX_QUESTIONS;
  return (
    SUPERMIND_QUESTIONS_PER_ROUND +
    (participantCount - 3) * SUPERMIND_NEXT_ROUND_QUESTIONS +
    SUPERMIND_QUESTIONS_PER_ROUND +
    SUPERMIND_OT_MAX_QUESTIONS
  );
}

export interface SupermindPlayerInternal {
  playerId: string;
  name: string;
  tagName?: string;
  avatarId: number;
  avatarUrl?: string | null;
  alive: boolean;
  eliminatedAtRound: number | null;
  answeredCurrent: boolean;
  selectedOption: SupermindOptionKey | null;
  lastOutcome: 'correct' | 'wrong' | 'timeout' | null;
  lastPointsEarned: number;
  lastAnswerTimeMs: number | null;
  roundScore: number;
  roundCorrectCount: number;
  roundTotalTimeMs: number;
  totalScore: number;
  totalCorrectCount: number;
  totalQuestionsCount: number;
  totalTimeMs: number;
  finalCorrectCount: number;
  finalScore: number;
  finalTotalTimeMs: number;
  otCorrectCount: number;
}

export interface SupermindMatchInternal {
  topic: SupermindTopic;
  mode: SupermindMode;
  roundNumber: number;
  isFinal: boolean;
  isOvertime: boolean;
  otQuestionNumber: number;
  otMaxQuestions: number;
  questionIndex: number;
  questionsPerRound: number;
  questions: SupermindGeneratedQuestion[];
  questionPool: SupermindGeneratedQuestion[];
  poolCursor: number;
  phase: 'question' | 'reveal' | 'round_end';
  phaseStartedAt: number;
  phaseEndsAt: number;
  phaseDurationMs: number;
  questionDurationMs: number;
  players: Map<string, SupermindPlayerInternal>;
  generatorState: SupermindGeneratorState;
  usedScienceIds: number[];
  lastEliminatedPlayerId: string | null;
  lastEliminatedPlayerName: string | null;
  roundEndBanner: string | null;
  nextIsFinal: boolean;
  nextIsOvertime: boolean;
  winnerPlayerId: string | null;
  winReason: 'last_standing' | 'final_correct' | 'ot_sudden_death' | 'ot_score' | null;
  finished: boolean;
  hofRecorded?: boolean;
}

export function recordUsedScienceIds(
  m: SupermindMatchInternal,
  questions: SupermindGeneratedQuestion[],
): void {
  const seen = new Set<number>(m.usedScienceIds);
  for (const q of questions) {
    if (typeof q.scienceId === 'number' && Number.isFinite(q.scienceId)) {
      seen.add(q.scienceId);
    }
  }
  m.usedScienceIds = Array.from(seen);
}

export function sanitizeSupermindTopic(raw: unknown): SupermindTopic {
  return typeof raw === 'string' && SUPERMIND_VALID_TOPICS.includes(raw as SupermindTopic)
    ? (raw as SupermindTopic)
    : 'science';
}

export function sanitizeSupermindMode(raw: unknown): SupermindMode {
  return typeof raw === 'string' && SUPERMIND_VALID_MODES.includes(raw as SupermindMode)
    ? (raw as SupermindMode)
    : 'olympic';
}

export function createSupermindMatch(
  topic: SupermindTopic,
  participants: {
    playerId: string;
    name: string;
    tagName?: string;
    avatarId: number;
    avatarUrl?: string | null;
  }[],
  now: number,
  preloadedPool?: SupermindGeneratedQuestion[],
  mode: SupermindMode = 'olympic',
): SupermindMatchInternal {
  const generatorState = createSupermindGeneratorState();
  const safeMode = sanitizeSupermindMode(mode);
  const isFinal = safeMode === 'olympic' && participants.length === 2;
  const maxNeeded = computeMaxSupermindQuestions(participants.length, safeMode);
  const firstRoundQuestions =
    safeMode === 'deathmatch' ? SUPERMIND_DEATHMATCH_QUAL_QUESTIONS : SUPERMIND_QUESTIONS_PER_ROUND;

  let questionPool: SupermindGeneratedQuestion[];
  if (preloadedPool && preloadedPool.length >= maxNeeded) {
    questionPool = preloadedPool.slice(0, maxNeeded);
  } else if (safeMode === 'deathmatch') {
    const generated = generateDeathmatchQuestionBatch(topic, generatorState, participants.length >= 2);
    if (preloadedPool && preloadedPool.length > 0) {
      questionPool = [...preloadedPool, ...generated.slice(preloadedPool.length)].slice(0, maxNeeded);
    } else {
      questionPool = generated.slice(0, maxNeeded);
    }
  } else if (preloadedPool && preloadedPool.length > 0) {
    const deficit = maxNeeded - preloadedPool.length;
    const extra = generateSupermindQuestionBatch(
      topic,
      deficit,
      generatorState,
      isFinal ? 2 : 1,
    );
    questionPool = [...preloadedPool, ...extra];
  } else {
    questionPool = generateSupermindQuestionBatch(
      topic,
      maxNeeded,
      generatorState,
      isFinal ? 2 : 1,
    );
  }

  const questions = questionPool.slice(0, firstRoundQuestions);
  const poolCursor = questions.length;
  const usedScienceIds: number[] = [];
  for (const q of questionPool) {
    if (typeof q.scienceId === 'number' && Number.isFinite(q.scienceId)) {
      usedScienceIds.push(q.scienceId);
    }
  }
  const players = new Map<string, SupermindPlayerInternal>();
  for (const p of participants) {
    players.set(p.playerId, {
      playerId: p.playerId,
      name: p.name,
      tagName: normalizeTagName(p.tagName) || undefined,
      avatarId: p.avatarId,
      avatarUrl: p.avatarUrl ?? null,
      alive: true,
      eliminatedAtRound: null,
      answeredCurrent: false,
      selectedOption: null,
      lastOutcome: null,
      lastPointsEarned: 0,
      lastAnswerTimeMs: null,
      roundScore: 0,
      roundCorrectCount: 0,
      roundTotalTimeMs: 0,
      totalScore: 0,
      totalCorrectCount: 0,
      totalQuestionsCount: 0,
      totalTimeMs: 0,
      finalCorrectCount: 0,
      finalScore: 0,
      finalTotalTimeMs: 0,
      otCorrectCount: 0,
    });
  }

  return {
    topic,
    mode: safeMode,
    roundNumber: 1,
    isFinal,
    isOvertime: false,
    otQuestionNumber: 0,
    otMaxQuestions: SUPERMIND_OT_MAX_QUESTIONS,
    questionIndex: 0,
    questionsPerRound: firstRoundQuestions,
    questions,
    questionPool,
    poolCursor,
    phase: 'question',
    phaseStartedAt: now,
    phaseEndsAt: now + SUPERMIND_QUESTION_MS,
    phaseDurationMs: SUPERMIND_QUESTION_MS,
    questionDurationMs: SUPERMIND_QUESTION_MS,
    players,
    generatorState,
    usedScienceIds,
    lastEliminatedPlayerId: null,
    lastEliminatedPlayerName: null,
    roundEndBanner: null,
    nextIsFinal: false,
    nextIsOvertime: false,
    winnerPlayerId: null,
    winReason: null,
    finished: false,
    hofRecorded: false,
  };
}

export function computeSupermindScore(answerTimeMs: number): number {
  const clamped = Math.max(0, Math.min(SUPERMIND_QUESTION_MS, answerTimeMs));
  const pct = (SUPERMIND_QUESTION_MS - clamped) / SUPERMIND_QUESTION_MS;
  return Math.max(1, Math.round(pct * 100));
}

export function getSortedSupermindPlayers(
  m: SupermindMatchInternal,
): SupermindPlayerInternal[] {
  return Array.from(m.players.values()).sort((a, b) => {
    if (m.winnerPlayerId) {
      if (a.playerId === m.winnerPlayerId) return -1;
      if (b.playerId === m.winnerPlayerId) return 1;
    }
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (!a.alive && !b.alive) {
      const ea = a.eliminatedAtRound ?? 0;
      const eb = b.eliminatedAtRound ?? 0;
      if (eb !== ea) return eb - ea;
    }
    if (m.isFinal && a.alive && b.alive) {
      if (b.finalCorrectCount !== a.finalCorrectCount) return b.finalCorrectCount - a.finalCorrectCount;
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
      if (a.finalTotalTimeMs !== b.finalTotalTimeMs) return a.finalTotalTimeMs - b.finalTotalTimeMs;
    } else {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.totalCorrectCount !== a.totalCorrectCount) return b.totalCorrectCount - a.totalCorrectCount;
      if (b.roundScore !== a.roundScore) return b.roundScore - a.roundScore;
      if (a.totalTimeMs !== b.totalTimeMs) return a.totalTimeMs - b.totalTimeMs;
    }
    return a.name.localeCompare(b.name, 'vi');
  });
}

export function serializeSupermindState(m: SupermindMatchInternal): SupermindPublicState {
  const q = m.questions[m.questionIndex] ?? m.questions[0];
  const sorted = getSortedSupermindPlayers(m);
  const hideChoice = m.phase === 'question';
  const showAnswer = m.phase === 'reveal' || m.phase === 'round_end';

  const players: SupermindPublicPlayerState[] = sorted.map((p) => ({
    playerId: p.playerId,
    name: p.name,
    tagName: p.tagName,
    avatarId: p.avatarId,
    avatarUrl: p.avatarUrl ?? null,
    alive: p.alive,
    eliminatedAtRound: p.eliminatedAtRound,
    answeredCurrent: p.answeredCurrent,
    selectedOption: hideChoice ? null : p.selectedOption,
    lastOutcome: p.lastOutcome,
    lastPointsEarned: p.lastPointsEarned,
    lastAnswerTimeMs: p.lastAnswerTimeMs,
    roundScore: p.roundScore,
    roundCorrectCount: p.roundCorrectCount,
    totalScore: p.totalScore,
    totalCorrectCount: p.totalCorrectCount,
    totalTimeMs: p.totalTimeMs,
    finalCorrectCount: p.finalCorrectCount,
    finalScore: p.finalScore,
    otCorrectCount: p.otCorrectCount,
  }));

  return {
    topic: m.topic,
    mode: m.mode,
    roundNumber: m.roundNumber,
    isFinal: m.isFinal,
    isOvertime: m.isOvertime,
    otQuestionNumber: m.otQuestionNumber,
    otMaxQuestions: m.otMaxQuestions,
    questionIndex: m.questionIndex,
    questionsPerRound: m.questionsPerRound,
    phase: m.phase,
    phaseStartedAt: m.phaseStartedAt,
    phaseEndsAt: m.phaseEndsAt,
    phaseDurationMs: m.phaseDurationMs,
    questionDurationMs: m.questionDurationMs,
    question: {
      id: q.id,
      topic: q.topic,
      prompt: q.prompt,
      flagCode: q.flagCode,
      mathExpr: q.mathExpr,
      scienceCategory: q.scienceCategory,
      scienceSubtopic: q.scienceSubtopic,
      scienceDifficulty: q.scienceDifficulty,
      options: q.options,
      ...(showAnswer
        ? {
            correctOption: q.correctOption,
            ...(q.explanation ? { explanation: q.explanation } : {}),
          }
        : {}),
    },
    players,
    lastEliminatedPlayerId: m.lastEliminatedPlayerId,
    lastEliminatedPlayerName: m.lastEliminatedPlayerName,
    roundEndBanner: m.roundEndBanner,
    nextIsFinal: m.nextIsFinal,
    nextIsOvertime: m.nextIsOvertime,
    winnerPlayerId: m.winnerPlayerId,
    winReason: m.winReason,
  };
}

export function serializeSupermindForPersist(m: SupermindMatchInternal): Record<string, unknown> {
  return {
    topic: m.topic,
    mode: m.mode,
    roundNumber: m.roundNumber,
    isFinal: m.isFinal,
    isOvertime: m.isOvertime,
    otQuestionNumber: m.otQuestionNumber,
    otMaxQuestions: m.otMaxQuestions,
    questionIndex: m.questionIndex,
    questionsPerRound: m.questionsPerRound,
    questions: m.questions,
    questionPool: m.questionPool,
    poolCursor: m.poolCursor,
    phase: m.phase,
    phaseStartedAt: m.phaseStartedAt,
    phaseEndsAt: m.phaseEndsAt,
    phaseDurationMs: m.phaseDurationMs,
    questionDurationMs: m.questionDurationMs,
    players: Array.from(m.players.entries()),
    generatorState: {
      usedFlags: Array.from(m.generatorState.usedFlags),
      usedCapitals: Array.from(m.generatorState.usedCapitals),
      usedMath: Array.from(m.generatorState.usedMath),
      counter: m.generatorState.counter,
    },
    usedScienceIds: m.usedScienceIds,
    lastEliminatedPlayerId: m.lastEliminatedPlayerId,
    lastEliminatedPlayerName: m.lastEliminatedPlayerName,
    roundEndBanner: m.roundEndBanner,
    nextIsFinal: m.nextIsFinal,
    nextIsOvertime: m.nextIsOvertime,
    winnerPlayerId: m.winnerPlayerId,
    winReason: m.winReason,
    finished: m.finished,
    hofRecorded: Boolean(m.hofRecorded),
  };
}

export function restoreSupermindFromPersist(raw: Record<string, unknown>): SupermindMatchInternal | null {
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) return null;
  const players = new Map<string, SupermindPlayerInternal>();
  if (Array.isArray(raw.players)) {
    for (const entry of raw.players) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[1]) {
        const pObj = entry[1] as SupermindPlayerInternal;
        players.set(entry[0], {
          ...pObj,
          totalQuestionsCount:
            typeof pObj.totalQuestionsCount === 'number'
              ? pObj.totalQuestionsCount
              : pObj.totalCorrectCount ?? 0,
        });
      }
    }
  }
  const gsRaw = (raw.generatorState as Record<string, unknown>) ?? {};
  const generatorState: SupermindGeneratorState = {
    usedFlags: new Set<string>(Array.isArray(gsRaw.usedFlags) ? (gsRaw.usedFlags as string[]) : []),
    usedCapitals: new Set<string>(Array.isArray(gsRaw.usedCapitals) ? (gsRaw.usedCapitals as string[]) : []),
    usedMath: new Set<string>(Array.isArray(gsRaw.usedMath) ? (gsRaw.usedMath as string[]) : []),
    counter: typeof gsRaw.counter === 'number' ? gsRaw.counter : 0,
  };

  return {
    topic: sanitizeSupermindTopic(raw.topic),
    mode: sanitizeSupermindMode(raw.mode),
    roundNumber: typeof raw.roundNumber === 'number' ? raw.roundNumber : 1,
    isFinal: Boolean(raw.isFinal),
    isOvertime: Boolean(raw.isOvertime),
    otQuestionNumber: typeof raw.otQuestionNumber === 'number' ? raw.otQuestionNumber : 0,
    otMaxQuestions: typeof raw.otMaxQuestions === 'number' ? raw.otMaxQuestions : SUPERMIND_OT_MAX_QUESTIONS,
    questionIndex: typeof raw.questionIndex === 'number' ? raw.questionIndex : 0,
    questionsPerRound:
      typeof raw.questionsPerRound === 'number' ? raw.questionsPerRound : SUPERMIND_QUESTIONS_PER_ROUND,
    questions: raw.questions as SupermindGeneratedQuestion[],
    questionPool: Array.isArray(raw.questionPool)
      ? (raw.questionPool as SupermindGeneratedQuestion[])
      : (raw.questions as SupermindGeneratedQuestion[]),
    poolCursor:
      typeof raw.poolCursor === 'number'
        ? raw.poolCursor
        : (raw.questions as SupermindGeneratedQuestion[]).length,
    phase: raw.phase === 'reveal' ? 'reveal' : raw.phase === 'round_end' ? 'round_end' : 'question',
    phaseStartedAt: typeof raw.phaseStartedAt === 'number' ? raw.phaseStartedAt : Date.now(),
    phaseEndsAt: typeof raw.phaseEndsAt === 'number' ? raw.phaseEndsAt : Date.now() + SUPERMIND_QUESTION_MS,
    phaseDurationMs:
      typeof raw.phaseDurationMs === 'number' ? raw.phaseDurationMs : SUPERMIND_QUESTION_MS,
    questionDurationMs:
      typeof raw.questionDurationMs === 'number' ? raw.questionDurationMs : SUPERMIND_QUESTION_MS,
    players,
    generatorState,
    usedScienceIds: Array.isArray(raw.usedScienceIds)
      ? (raw.usedScienceIds as unknown[]).filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : [],
    lastEliminatedPlayerId:
      typeof raw.lastEliminatedPlayerId === 'string' ? raw.lastEliminatedPlayerId : null,
    lastEliminatedPlayerName:
      typeof raw.lastEliminatedPlayerName === 'string' ? raw.lastEliminatedPlayerName : null,
    roundEndBanner: typeof raw.roundEndBanner === 'string' ? raw.roundEndBanner : null,
    nextIsFinal: Boolean(raw.nextIsFinal),
    nextIsOvertime: Boolean(raw.nextIsOvertime),
    winnerPlayerId: typeof raw.winnerPlayerId === 'string' ? raw.winnerPlayerId : null,
    winReason: (raw.winReason as SupermindMatchInternal['winReason']) ?? null,
    finished: Boolean(raw.finished),
    hofRecorded: Boolean(raw.hofRecorded),
  };
}

export type SupermindRevealNextAction =
  | { type: 'next_question'; nextQuestionIndex: number }
  | { type: 'round_end_elimination' }
  | { type: 'round_end_to_ot' }
  | { type: 'next_ot'; nextOtQuestionNumber: number }
  | { type: 'match_end' };

export function evaluateSupermindReveal(
  m: SupermindMatchInternal,
  now: number,
): { nextAction: SupermindRevealNextAction; breakMs: number } {
  const q = m.questions[m.questionIndex];
  m.phase = 'reveal';

  for (const p of m.players.values()) {
    if (!p.alive) continue;
    p.totalQuestionsCount = (p.totalQuestionsCount ?? 0) + 1;
    if (!p.answeredCurrent) {
      p.answeredCurrent = true;
      p.selectedOption = null;
      p.lastAnswerTimeMs = m.questionDurationMs;
      p.lastOutcome = 'timeout';
      p.lastPointsEarned = 0;
      p.roundTotalTimeMs += m.questionDurationMs;
      p.totalTimeMs += m.questionDurationMs;
      if (m.isFinal) {
        p.finalTotalTimeMs += m.questionDurationMs;
      }
    } else if (p.selectedOption === q.correctOption) {
      const answerMs = p.lastAnswerTimeMs ?? m.questionDurationMs;
      const pts = computeSupermindScore(answerMs);
      p.lastOutcome = 'correct';
      p.lastPointsEarned = pts;
      p.roundScore += pts;
      p.roundCorrectCount += 1;
      p.roundTotalTimeMs += answerMs;
      p.totalScore += pts;
      p.totalCorrectCount += 1;
      p.totalTimeMs += answerMs;
      if (m.isFinal) {
        p.finalCorrectCount += 1;
        p.finalScore += pts;
        p.finalTotalTimeMs += answerMs;
      }
      if (m.isOvertime) {
        p.otCorrectCount += 1;
      }
    } else {
      const answerMs = p.lastAnswerTimeMs ?? m.questionDurationMs;
      p.lastOutcome = 'wrong';
      p.lastPointsEarned = 0;
      p.roundTotalTimeMs += answerMs;
      p.totalTimeMs += answerMs;
      if (m.isFinal) {
        p.finalTotalTimeMs += answerMs;
      }
    }
  }

  const alive = Array.from(m.players.values()).filter((p) => p.alive);
  let nextAction: SupermindRevealNextAction;
  let breakMs = SUPERMIND_REVEAL_MS;

  if (alive.length === 0 || (alive.length === 1 && m.players.size > 1)) {
    if (alive.length === 1) {
      m.winnerPlayerId = alive[0].playerId;
      m.winReason = 'last_standing';
    }
    m.finished = true;
    nextAction = { type: 'match_end' };
    breakMs = SUPERMIND_FINAL_WIN_REVEAL_MS;
  } else if (m.isFinal && m.isOvertime) {
    // OT Sudden death: if one answered right and one answered wrong/timeout -> immediate winner!
    const correctOnes = alive.filter((p) => p.lastOutcome === 'correct');
    const wrongOnes = alive.filter((p) => p.lastOutcome !== 'correct');
    if (correctOnes.length === 1 && wrongOnes.length === 1) {
      const loser = wrongOnes[0];
      const winner = correctOnes[0];
      loser.alive = false;
      loser.eliminatedAtRound = m.roundNumber;
      m.lastEliminatedPlayerId = loser.playerId;
      m.lastEliminatedPlayerName = loser.name;
      m.winnerPlayerId = winner.playerId;
      m.winReason = 'ot_sudden_death';
      m.roundEndBanner = `${winner.name} vô địch sau hiệp phụ OT ${m.otQuestionNumber}!`;
      m.finished = true;
      nextAction = { type: 'match_end' };
      breakMs = SUPERMIND_FINAL_WIN_REVEAL_MS;
    } else if (m.otQuestionNumber >= m.otMaxQuestions) {
      // Completed all 3 OT questions and still tied on correct answers -> tiebreak by TOTAL score earned!
      const ordered = [...alive].sort((a, b) => {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
        if (a.finalTotalTimeMs !== b.finalTotalTimeMs) return a.finalTotalTimeMs - b.finalTotalTimeMs;
        return a.totalTimeMs - b.totalTimeMs;
      });
      const winner = ordered[0];
      const loser = ordered[1];
      loser.alive = false;
      loser.eliminatedAtRound = m.roundNumber;
      m.lastEliminatedPlayerId = loser.playerId;
      m.lastEliminatedPlayerName = loser.name;
      m.winnerPlayerId = winner.playerId;
      m.winReason = 'ot_score';
      m.roundEndBanner = `Hòa sau 3 câu OT — ${winner.name} thắng nhờ tổng điểm cao hơn (${winner.totalScore} điểm)!`;
      m.finished = true;
      nextAction = { type: 'match_end' };
      breakMs = SUPERMIND_FINAL_WIN_REVEAL_MS;
    } else {
      nextAction = { type: 'next_ot', nextOtQuestionNumber: m.otQuestionNumber + 1 };
      breakMs = SUPERMIND_REVEAL_MS;
    }
  } else if (m.questionIndex < m.questionsPerRound - 1) {
    nextAction = { type: 'next_question', nextQuestionIndex: m.questionIndex + 1 };
    breakMs = SUPERMIND_REVEAL_MS;
  } else if (m.isFinal) {
    // Finished 5 normal questions in the Final match
    const ordered = [...alive].sort((a, b) => {
      if (b.finalCorrectCount !== a.finalCorrectCount) return b.finalCorrectCount - a.finalCorrectCount;
      return 0;
    });
    if (ordered[0].finalCorrectCount !== ordered[1].finalCorrectCount) {
      const winner = ordered[0];
      const loser = ordered[1];
      loser.alive = false;
      loser.eliminatedAtRound = m.roundNumber;
      m.lastEliminatedPlayerId = loser.playerId;
      m.lastEliminatedPlayerName = loser.name;
      m.winnerPlayerId = winner.playerId;
      m.winReason = 'final_correct';
      m.roundEndBanner = `${winner.name} vô địch Chung kết (${winner.finalCorrectCount}/${m.questionsPerRound} câu đúng)!`;
      m.finished = true;
      nextAction = { type: 'match_end' };
      breakMs = SUPERMIND_FINAL_WIN_REVEAL_MS;
    } else {
      nextAction = { type: 'round_end_to_ot' };
      breakMs = SUPERMIND_REVEAL_MS;
    }
  } else if (alive.length === 1) {
    // Solo play completed all 5 questions in the round
    m.winnerPlayerId = alive[0].playerId;
    m.winReason = 'last_standing';
    m.finished = true;
    nextAction = { type: 'match_end' };
    breakMs = SUPERMIND_FINAL_WIN_REVEAL_MS;
  } else {
    // Normal elimination round ended after 5 questions
    nextAction = { type: 'round_end_elimination' };
    breakMs = SUPERMIND_REVEAL_MS;
  }

  m.phaseStartedAt = now;
  m.phaseEndsAt = now + breakMs;
  m.phaseDurationMs = breakMs;

  return { nextAction, breakMs };
}

export function enterSupermindRoundEnd(
  m: SupermindMatchInternal,
  mode: 'eliminate' | 'to_ot',
  now: number,
): { finished: boolean } {
  m.phase = 'round_end';
  m.phaseStartedAt = now;
  m.phaseEndsAt = now + SUPERMIND_ROUND_END_MS;
  m.phaseDurationMs = SUPERMIND_ROUND_END_MS;
  m.nextIsFinal = false;
  m.nextIsOvertime = false;

  if (mode === 'to_ot') {
    m.nextIsOvertime = true;
    m.lastEliminatedPlayerId = null;
    m.lastEliminatedPlayerName = null;
    m.roundEndBanner = 'Hòa số câu đúng! Bước vào Hiệp phụ OT (tối đa 3 câu — ai sai trước thua)';
    return { finished: false };
  }

  // Eliminate last-place alive player based on cumulative totalScore -> totalCorrect -> roundScore -> totalTimeMs
  const alive = Array.from(m.players.values())
    .filter((p) => p.alive)
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.totalCorrectCount !== a.totalCorrectCount) return b.totalCorrectCount - a.totalCorrectCount;
      if (b.roundScore !== a.roundScore) return b.roundScore - a.roundScore;
      if (a.totalTimeMs !== b.totalTimeMs) return a.totalTimeMs - b.totalTimeMs;
      return a.name.localeCompare(b.name, 'vi');
    });

  if (alive.length <= 1) {
    if (alive.length === 1) {
      m.winnerPlayerId = alive[0].playerId;
      m.winReason = 'last_standing';
    }
    m.finished = true;
    return { finished: true };
  }

  if (m.mode === 'deathmatch' && m.roundNumber === 1) {
    if (alive.length <= 1) {
      if (alive.length === 1) {
        m.winnerPlayerId = alive[0].playerId;
        m.winReason = 'last_standing';
      }
      m.finished = true;
      return { finished: true };
    }
    if (alive.length === 2) {
      m.nextIsFinal = true;
      m.lastEliminatedPlayerId = null;
      m.lastEliminatedPlayerName = null;
      m.roundEndBanner = `Kết thúc 12 câu! ${alive[0].name} & ${alive[1].name} bước vào Chung kết (3 câu khó)!`;
      return { finished: false };
    }
    const finalists = alive.slice(0, 2);
    const eliminatedList = alive.slice(2);
    for (const p of eliminatedList) {
      p.alive = false;
      p.eliminatedAtRound = m.roundNumber;
    }
    m.lastEliminatedPlayerId = eliminatedList[0]?.playerId ?? null;
    m.lastEliminatedPlayerName = eliminatedList.map((e) => e.name).join(', ');
    m.nextIsFinal = true;
    m.roundEndBanner = `Top 2 vào Chung kết (3 câu khó): ${finalists[0].name} (${finalists[0].totalScore}đ) vs ${finalists[1].name} (${finalists[1].totalScore}đ)!`;
    return { finished: false };
  }

  if (m.mode === 'olympic') {
    const totalPlannedRounds = Math.max(1, m.players.size - 1);
    const targetAlive = Math.max(2, m.players.size - m.roundNumber);
    const nextRoundNum = m.roundNumber + 1;
    const nextWillBeFinal = m.players.size >= 2 && nextRoundNum >= totalPlannedRounds;

    if (alive.length > targetAlive) {
      const toEliminate = alive.slice(targetAlive);
      for (const p of toEliminate) {
        p.alive = false;
        p.eliminatedAtRound = m.roundNumber;
      }
      m.lastEliminatedPlayerId = toEliminate[0]?.playerId ?? null;
      m.lastEliminatedPlayerName = toEliminate.map((p) => p.name).join(', ');
      m.nextIsFinal = nextWillBeFinal;
      if (nextWillBeFinal) {
        m.roundEndBanner = `${m.lastEliminatedPlayerName} bị loại! 2 người xuất sắc nhất bước vào TRẬN CHUNG KẾT!`;
      } else {
        m.roundEndBanner = `${m.lastEliminatedPlayerName} bị loại ở Vòng ${m.roundNumber} · Còn ${targetAlive} người vào Vòng ${nextRoundNum}`;
      }
      return { finished: false };
    }

    // At least one player already quit/was eliminated during this round: keep round structure intact
    m.lastEliminatedPlayerId = null;
    m.lastEliminatedPlayerName = null;
    m.nextIsFinal = nextWillBeFinal;
    if (nextWillBeFinal) {
      m.roundEndBanner = `Kết thúc Vòng ${m.roundNumber} · ${alive.length} người bước vào TRẬN CHUNG KẾT!`;
    } else {
      m.roundEndBanner = `Kết thúc Vòng ${m.roundNumber} · ${alive.length} người tiếp tục vào Vòng ${nextRoundNum}`;
    }
    return { finished: false };
  }

  const eliminated = alive[alive.length - 1];
  eliminated.alive = false;
  eliminated.eliminatedAtRound = m.roundNumber;
  m.lastEliminatedPlayerId = eliminated.playerId;
  m.lastEliminatedPlayerName = eliminated.name;

  const remainingCount = alive.length - 1;
  if (remainingCount === 2) {
    m.nextIsFinal = true;
    m.roundEndBanner = `${eliminated.name} bị loại! 2 người xuất sắc nhất bước vào TRẬN CHUNG KẾT!`;
  } else if (remainingCount === 1) {
    m.winnerPlayerId = alive[0].playerId;
    m.winReason = 'last_standing';
    m.roundEndBanner = `${eliminated.name} bị loại! ${alive[0].name} là Quán quân Siêu Trí Tuệ!`;
    m.finished = true;
    return { finished: true };
  } else {
    m.roundEndBanner = `${eliminated.name} bị loại ở Vòng ${m.roundNumber} · Còn ${remainingCount} người vào Vòng ${m.roundNumber + 1}`;
  }

  return { finished: false };
}

export function startNextSupermindRound(
  m: SupermindMatchInternal,
  now: number,
  prefetchedQuestions?: SupermindGeneratedQuestion[],
): void {
  const totalPlannedOlympicRounds = Math.max(1, m.players.size - 1);
  m.roundNumber += 1;
  m.isFinal =
    m.mode === 'deathmatch'
      ? true
      : m.players.size >= 2 && m.roundNumber >= totalPlannedOlympicRounds;
  m.isOvertime = false;
  m.otQuestionNumber = 0;
  m.questionIndex = 0;
  m.nextIsFinal = false;
  m.nextIsOvertime = false;
  m.lastEliminatedPlayerId = null;
  m.lastEliminatedPlayerName = null;
  m.roundEndBanner = null;

  const nextCount =
    m.mode === 'deathmatch'
      ? SUPERMIND_DEATHMATCH_FINAL_QUESTIONS
      : m.isFinal
        ? SUPERMIND_QUESTIONS_PER_ROUND
        : SUPERMIND_NEXT_ROUND_QUESTIONS;
  m.questionsPerRound = nextCount;

  const difficultyTier = m.isFinal ? 3 : m.roundNumber >= 3 ? 2 : 1;
  if (prefetchedQuestions && prefetchedQuestions.length >= nextCount) {
    m.questions = prefetchedQuestions.slice(0, nextCount);
    recordUsedScienceIds(m, m.questions);
  } else if (m.questionPool.length >= m.poolCursor + nextCount) {
    m.questions = m.questionPool.slice(m.poolCursor, m.poolCursor + nextCount);
    m.poolCursor += nextCount;
  } else {
    const remainingFromPool = m.questionPool.slice(m.poolCursor);
    m.poolCursor = m.questionPool.length;
    const needed = nextCount - remainingFromPool.length;
    const extra = generateSupermindQuestionBatch(
      m.topic,
      needed,
      m.generatorState,
      difficultyTier,
    );
    m.questions = [...remainingFromPool, ...extra];
  }

  for (const p of m.players.values()) {
    p.answeredCurrent = false;
    p.selectedOption = null;
    p.lastOutcome = null;
    p.lastPointsEarned = 0;
    p.lastAnswerTimeMs = null;
    p.roundScore = 0;
    p.roundCorrectCount = 0;
    p.roundTotalTimeMs = 0;
  }

  m.phase = 'question';
  m.phaseStartedAt = now;
  m.phaseEndsAt = now + SUPERMIND_QUESTION_MS;
  m.phaseDurationMs = SUPERMIND_QUESTION_MS;
}

export function startSupermindOtQuestion(
  m: SupermindMatchInternal,
  otNumber: number,
  now: number,
  prefetchedQuestions?: SupermindGeneratedQuestion[],
): void {
  if (!m.isOvertime) {
    m.isOvertime = true;
    if (prefetchedQuestions && prefetchedQuestions.length >= SUPERMIND_OT_MAX_QUESTIONS) {
      m.questions = prefetchedQuestions.slice(0, SUPERMIND_OT_MAX_QUESTIONS);
      recordUsedScienceIds(m, m.questions);
    } else if (m.questionPool.length >= m.poolCursor + SUPERMIND_OT_MAX_QUESTIONS) {
      m.questions = m.questionPool.slice(m.poolCursor, m.poolCursor + SUPERMIND_OT_MAX_QUESTIONS);
      m.poolCursor += SUPERMIND_OT_MAX_QUESTIONS;
    } else {
      const remainingFromPool = m.questionPool.slice(m.poolCursor);
      m.poolCursor = m.questionPool.length;
      const needed = SUPERMIND_OT_MAX_QUESTIONS - remainingFromPool.length;
      const extra = generateSupermindQuestionBatch(
        m.topic,
        needed,
        m.generatorState,
        3,
      );
      m.questions = [...remainingFromPool, ...extra];
    }
  }
  m.otQuestionNumber = otNumber;
  m.questionIndex = otNumber - 1;
  m.nextIsOvertime = false;
  m.roundEndBanner = null;

  for (const p of m.players.values()) {
    p.answeredCurrent = false;
    p.selectedOption = null;
    p.lastAnswerTimeMs = null;
    if (p.alive) {
      p.lastOutcome = null;
      p.lastPointsEarned = 0;
    }
  }

  m.phase = 'question';
  m.phaseStartedAt = now;
  m.phaseEndsAt = now + SUPERMIND_QUESTION_MS;
  m.phaseDurationMs = SUPERMIND_QUESTION_MS;
}

export function advanceSupermindQuestion(
  m: SupermindMatchInternal,
  questionIndex: number,
  now: number,
): void {
  m.questionIndex = questionIndex;
  for (const p of m.players.values()) {
    p.answeredCurrent = false;
    p.selectedOption = null;
    p.lastAnswerTimeMs = null;
    if (p.alive) {
      p.lastOutcome = null;
      p.lastPointsEarned = 0;
    }
  }
  m.phase = 'question';
  m.phaseStartedAt = now;
  m.phaseEndsAt = now + SUPERMIND_QUESTION_MS;
  m.phaseDurationMs = SUPERMIND_QUESTION_MS;
}
