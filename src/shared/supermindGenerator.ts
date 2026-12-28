import { SUPERMIND_COUNTRIES } from './supermindBank';
import type { CountryEntry } from './supermindBank';
import type { SupermindOptionKey, SupermindSubTopic, SupermindTopic } from './types';

const OPTION_KEYS: SupermindOptionKey[] = ['A', 'B', 'C', 'D'];

export interface SupermindGeneratedQuestion {
  id: string;
  topic: SupermindSubTopic;
  prompt: string;
  flagCode?: string;
  mathExpr?: string;
  scienceId?: number;
  scienceCategory?: string;
  scienceSubtopic?: string;
  scienceDifficulty?: string;
  explanation?: string | null;
  options: Record<SupermindOptionKey, string>;
  correctOption: SupermindOptionKey;
}

export interface SupermindGeneratorState {
  usedFlags: Set<string>;
  usedCapitals: Set<string>;
  usedMath: Set<string>;
  counter: number;
}

export function createSupermindGeneratorState(): SupermindGeneratorState {
  return {
    usedFlags: new Set<string>(),
    usedCapitals: new Set<string>(),
    usedMath: new Set<string>(),
    counter: 0,
  };
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pickDistractors(
  target: CountryEntry,
  key: 'name' | 'capital',
  count: number,
): string[] {
  const targetVal = target[key];
  const sameRegion = shuffle(
    SUPERMIND_COUNTRIES.filter(
      (c) => c.code !== target.code && c.region === target.region && c[key] !== targetVal,
    ),
  );
  const otherRegion = shuffle(
    SUPERMIND_COUNTRIES.filter(
      (c) => c.code !== target.code && c.region !== target.region && c[key] !== targetVal,
    ),
  );

  // Mix 2 from same region (when available) + 1 from another region for balanced challenge
  const picked: string[] = [];
  const used = new Set<string>([targetVal]);

  for (const c of sameRegion.slice(0, Math.min(2, count))) {
    if (!used.has(c[key])) {
      used.add(c[key]);
      picked.push(c[key]);
    }
  }
  for (const c of [...otherRegion, ...sameRegion.slice(2)]) {
    if (picked.length >= count) break;
    if (!used.has(c[key])) {
      used.add(c[key]);
      picked.push(c[key]);
    }
  }
  return picked.slice(0, count);
}

function packOptions(
  correctValue: string,
  wrongValues: string[],
): { options: Record<SupermindOptionKey, string>; correctOption: SupermindOptionKey } {
  const shuffled = shuffle([correctValue, ...wrongValues.slice(0, 3)]);
  const options = {} as Record<SupermindOptionKey, string>;
  let correctOption: SupermindOptionKey = 'A';
  OPTION_KEYS.forEach((k, idx) => {
    options[k] = shuffled[idx] ?? '';
    if (shuffled[idx] === correctValue) {
      correctOption = k;
    }
  });
  return { options, correctOption };
}

function tierToDifficulty(tier: number): 'easy' | 'medium' | 'hard' {
  if (tier >= 3) return 'hard';
  if (tier === 2) return 'medium';
  return 'easy';
}

function generateFlagQuestion(
  state: SupermindGeneratorState,
  difficultyTier = 1,
): SupermindGeneratedQuestion {
  let available = SUPERMIND_COUNTRIES.filter((c) => !state.usedFlags.has(c.code));
  if (available.length === 0) {
    state.usedFlags.clear();
    available = SUPERMIND_COUNTRIES;
  }
  const target = available[randInt(0, available.length - 1)];
  state.usedFlags.add(target.code);

  const wrongs = pickDistractors(target, 'name', 3);
  const { options, correctOption } = packOptions(target.name, wrongs);
  state.counter += 1;

  return {
    id: `flag_${state.counter}_${target.code}`,
    topic: 'flags',
    prompt: 'Đây là quốc kỳ của quốc gia nào?',
    flagCode: target.code,
    scienceCategory: 'flags',
    scienceSubtopic: target.region,
    scienceDifficulty: tierToDifficulty(difficultyTier),
    options,
    correctOption,
  };
}

function generateCapitalQuestion(
  state: SupermindGeneratorState,
  difficultyTier = 1,
): SupermindGeneratedQuestion {
  // Skip Singapore where country name === capital name so question is more interesting
  const pool = SUPERMIND_COUNTRIES.filter((c) => c.name !== c.capital);
  let available = pool.filter((c) => !state.usedCapitals.has(c.code));
  if (available.length === 0) {
    state.usedCapitals.clear();
    available = pool;
  }
  const target = available[randInt(0, available.length - 1)];
  state.usedCapitals.add(target.code);

  const wrongs = pickDistractors(target, 'capital', 3);
  const { options, correctOption } = packOptions(target.capital, wrongs);
  state.counter += 1;

  return {
    id: `cap_${state.counter}_${target.code}`,
    topic: 'capitals',
    prompt: `Thủ đô của ${target.name} là gì?`,
    scienceCategory: 'capitals',
    scienceSubtopic: target.region,
    scienceDifficulty: tierToDifficulty(difficultyTier),
    options,
    correctOption,
  };
}

function buildMathDistractors(answer: number, op: '+' | '-' | '×' | '÷', b: number): string[] {
  const candidates = new Set<number>();

  const tryAdd = (val: number) => {
    if (Number.isInteger(val) && val !== answer && val >= 0) {
      candidates.add(val);
    }
  };

  if (op === '×') {
    tryAdd(answer + b);
    tryAdd(answer - b);
    tryAdd(answer + 10);
    tryAdd(answer - 10);
    tryAdd(answer + 2);
    tryAdd(answer - 2);
    tryAdd(answer + 1);
    tryAdd(answer - 1);
  } else if (op === '÷') {
    tryAdd(answer + 1);
    tryAdd(answer - 1);
    tryAdd(answer + 2);
    tryAdd(answer - 2);
    tryAdd(answer + 3);
    tryAdd(answer + 10);
  } else {
    tryAdd(answer + 10);
    tryAdd(answer - 10);
    tryAdd(answer + 1);
    tryAdd(answer - 1);
    tryAdd(answer + 2);
    tryAdd(answer - 2);
    tryAdd(answer + 5);
    tryAdd(answer - 5);
    tryAdd(answer + 11);
    tryAdd(answer - 9);
  }

  // Fallback offsets in case answer is very small
  let step = 1;
  while (candidates.size < 6) {
    tryAdd(answer + step);
    step += 1;
  }

  return shuffle(Array.from(candidates))
    .slice(0, 3)
    .map((n) => String(n));
}

function generateMathQuestion(
  state: SupermindGeneratorState,
  difficultyTier: number,
): SupermindGeneratedQuestion {
  const tier = Math.max(1, Math.min(3, difficultyTier));
  const ops: ('+' | '-' | '×' | '÷')[] = ['+', '-', '×', '÷'];

  let expr = '';
  let key = '';
  let answer = 0;
  let op: '+' | '-' | '×' | '÷' = '+';
  let b = 2;

  for (let attempt = 0; attempt < 40; attempt += 1) {
    op = ops[randInt(0, ops.length - 1)];
    let a = 0;

    if (op === '+') {
      if (tier === 1) {
        a = randInt(12, 89);
        b = randInt(11, 79);
      } else if (tier === 2) {
        a = randInt(45, 295);
        b = randInt(28, 198);
      } else {
        a = randInt(125, 689);
        b = randInt(115, 498);
      }
      answer = a + b;
      expr = `${a} + ${b}`;
    } else if (op === '-') {
      if (tier === 1) {
        a = randInt(35, 99);
        b = randInt(12, a - 5);
      } else if (tier === 2) {
        a = randInt(95, 399);
        b = randInt(27, a - 15);
      } else {
        a = randInt(220, 899);
        b = randInt(89, a - 35);
      }
      answer = a - b;
      expr = `${a} − ${b}`;
    } else if (op === '×') {
      if (tier === 1) {
        a = randInt(4, 15);
        b = randInt(3, 9);
      } else if (tier === 2) {
        a = randInt(12, 29);
        b = randInt(4, 12);
      } else {
        a = randInt(13, 39);
        b = randInt(6, 15);
      }
      answer = a * b;
      expr = `${a} × ${b}`;
    } else {
      if (tier === 1) {
        b = randInt(3, 9);
        answer = randInt(4, 16);
      } else if (tier === 2) {
        b = randInt(4, 12);
        answer = randInt(8, 25);
      } else {
        b = randInt(6, 16);
        answer = randInt(11, 32);
      }
      a = b * answer;
      expr = `${a} ÷ ${b}`;
    }

    // Commutative dedupe key for + and ×
    if (op === '+' || op === '×') {
      key = `${op}:${Math.min(a, b)}:${Math.max(a, b)}`;
    } else {
      key = `${op}:${a}:${b}`;
    }

    if (!state.usedMath.has(key)) break;
  }

  state.usedMath.add(key);
  const wrongs = buildMathDistractors(answer, op, b);
  const { options, correctOption } = packOptions(String(answer), wrongs);
  state.counter += 1;

  const mathSubtopic =
    op === '+'
      ? 'phep_cong'
      : op === '-'
        ? 'phep_tru'
        : op === '×'
          ? 'phep_nhan'
          : 'phep_chia';

  return {
    id: `math_${state.counter}_${key}`,
    topic: 'math',
    prompt: 'Tính nhanh kết quả phép tính sau:',
    mathExpr: `${expr} = ?`,
    scienceCategory: 'math',
    scienceSubtopic: mathSubtopic,
    scienceDifficulty: tierToDifficulty(tier),
    options,
    correctOption,
  };
}

export function generateSupermindQuestionBatch(
  topic: SupermindTopic,
  count: number,
  state: SupermindGeneratorState,
  difficultyTier: number,
): SupermindGeneratedQuestion[] {
  const result: SupermindGeneratedQuestion[] = [];
  const subTopics: SupermindSubTopic[] = ['flags', 'capitals', 'math'];

  for (let i = 0; i < count; i += 1) {
    let chosen: SupermindSubTopic;
    if (topic === 'science') {
      // 'science' questions are loaded from Cloud SQL on the server; fallback to rotating subtopics if invoked synchronously
      const prev = result[result.length - 1]?.topic;
      const pool = prev ? subTopics.filter((t) => t !== prev) : subTopics;
      chosen = pool[randInt(0, pool.length - 1)];
    } else {
      chosen = topic;
    }

    if (chosen === 'flags') {
      result.push(generateFlagQuestion(state, difficultyTier));
    } else if (chosen === 'capitals') {
      result.push(generateCapitalQuestion(state, difficultyTier));
    } else {
      result.push(generateMathQuestion(state, difficultyTier));
    }
  }

  return result;
}

/**
 * Generates an ordered Deathmatch deck: 4 easy + 5 medium + 3 hard + 3 hard (Final) + 3 hard (OT).
 */
export function generateDeathmatchQuestionBatch(
  topic: SupermindTopic,
  state: SupermindGeneratorState,
  includeFinal = true,
): SupermindGeneratedQuestion[] {
  const easy = generateSupermindQuestionBatch(topic, 4, state, 1).map((q) => ({
    ...q,
    scienceDifficulty: q.scienceDifficulty ?? 'easy',
  }));
  const medium = generateSupermindQuestionBatch(topic, 5, state, 2).map((q) => ({
    ...q,
    scienceDifficulty: q.scienceDifficulty ?? 'medium',
  }));
  const hardCount = includeFinal ? 9 : 3;
  const hard = generateSupermindQuestionBatch(topic, hardCount, state, 3).map((q) => ({
    ...q,
    scienceDifficulty: q.scienceDifficulty ?? 'hard',
  }));
  return [...easy, ...medium, ...hard];
}
