import fs from 'node:fs';
import path from 'node:path';
import { and, count, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import { scienceQuestions, type NewScienceQuestionRow } from './schema.ts';
import type { SupermindOptionKey } from '../shared/types.ts';

interface MemoryScienceQuestion {
  id: number;
  topic: string;
  category: string;
  subtopic: string;
  difficulty: string;
  question: string;
  flagCode: string | null;
  dedupeKey: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: SupermindOptionKey;
  explanation: string | null;
}

let memoryScienceLoaded = false;
let memoryScienceRows: MemoryScienceQuestion[] = [];
let nextMemoryScienceId = 1;

function ensureMemoryScienceRows(): MemoryScienceQuestion[] {
  if (memoryScienceLoaded) return memoryScienceRows;
  memoryScienceLoaded = true;
  try {
    const samplePath = path.resolve(process.cwd(), 'public/science-questions-sample.json');
    if (fs.existsSync(samplePath)) {
      const raw = fs.readFileSync(samplePath, 'utf8');
      const parsed = JSON.parse(raw) as { questions?: Array<Record<string, unknown>> };
      if (Array.isArray(parsed?.questions)) {
        for (const q of parsed.questions) {
          const question = typeof q.question === 'string' ? q.question.trim() : '';
          const optionA = typeof q.optionA === 'string' ? q.optionA.trim() : '';
          const optionB = typeof q.optionB === 'string' ? q.optionB.trim() : '';
          const optionC = typeof q.optionC === 'string' ? q.optionC.trim() : '';
          const optionD = typeof q.optionD === 'string' ? q.optionD.trim() : '';
          const rawCorrect =
            typeof q.correctOption === 'string' ? q.correctOption.trim().toUpperCase() : 'A';
          if (!question || !optionA || !optionB || !optionC || !optionD) continue;
          const flagCode =
            typeof q.flagCode === 'string' && q.flagCode.trim()
              ? q.flagCode.trim().toUpperCase()
              : null;
          memoryScienceRows.push({
            id: nextMemoryScienceId++,
            topic: typeof q.topic === 'string' && q.topic.trim() ? q.topic.trim() : 'science',
            category:
              typeof q.category === 'string' && q.category.trim() ? q.category.trim() : 'general',
            subtopic:
              typeof q.subtopic === 'string' && q.subtopic.trim() ? q.subtopic.trim() : 'tong_hop',
            difficulty:
              typeof q.difficulty === 'string' && q.difficulty.trim()
                ? q.difficulty.trim()
                : 'easy',
            question,
            flagCode,
            dedupeKey: flagCode ? `flag:${flagCode}` : `q:${question.toLowerCase()}`,
            optionA,
            optionB,
            optionC,
            optionD,
            correctOption: (['A', 'B', 'C', 'D'].includes(rawCorrect)
              ? rawCorrect
              : 'A') as SupermindOptionKey,
            explanation:
              typeof q.explanation === 'string' && q.explanation.trim()
                ? q.explanation.trim()
                : null,
          });
        }
      }
    }
  } catch (err) {
    console.warn('[AI Studio] Could not preload sample science questions:', err);
  }
  return memoryScienceRows;
}

function mapMemoryRowToItem(r: MemoryScienceQuestion): ScienceQuestionItem {
  return {
    id: r.id,
    category: r.category,
    subtopic: r.subtopic,
    difficulty: r.difficulty,
    question: r.question,
    flagCode: r.flagCode,
    options: { A: r.optionA, B: r.optionB, C: r.optionC, D: r.optionD },
    correctOption: r.correctOption,
    explanation: r.explanation,
  };
}

export interface ScienceQuestionItem {
  id: number;
  category: string;
  subtopic: string;
  difficulty: string;
  question: string;
  flagCode: string | null;
  options: Record<SupermindOptionKey, string>;
  correctOption: SupermindOptionKey;
  explanation: string | null;
}

export interface ScienceStats {
  total: number;
  byCategory: Record<string, number>;
  byDifficulty: Record<string, number>;
}

function shuffleArray<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface OlympicRoundSpec {
  easy: number;
  medium: number;
  hard: number;
}

/**
 * Builds the Olympic difficulty blueprint for each round + OT tiebreaker:
 * - 5-question rounds (R1 & Final): ~2 easy, 2 medium, 1 hard
 * - 3-question middle rounds: 2 easy, 1 medium, 0 hard
 * - Overall deck: easy is the majority, medium is second, and hard appears only 1–3 times total.
 */
export function buildOlympicDifficultyRounds(participantCount: number): OlympicRoundSpec[] {
  if (participantCount <= 1) {
    return [{ easy: 2, medium: 2, hard: 1 }];
  }
  if (participantCount === 2) {
    return [
      { easy: 2, medium: 2, hard: 1 }, // Final (5)
      { easy: 2, medium: 0, hard: 1 }, // OT (3) -> 4E, 2M, 2H
    ];
  }
  if (participantCount === 3) {
    return [
      { easy: 2, medium: 2, hard: 1 }, // R1 (5)
      { easy: 3, medium: 1, hard: 1 }, // Final (5) -> 5E, 3M, 2H in main 10
      { easy: 1, medium: 1, hard: 1 }, // OT (3) -> 6E, 4M, 3H total
    ];
  }

  const middleRounds = Math.max(0, participantCount - 3);
  const plan: OlympicRoundSpec[] = [{ easy: 2, medium: 2, hard: 1 }]; // R1 (5)
  for (let i = 0; i < middleRounds; i += 1) {
    plan.push({ easy: 2, medium: 1, hard: 0 }); // R2.. (3)
  }
  plan.push({ easy: 2, medium: 2, hard: 1 }); // Final (5)
  plan.push({ easy: 1, medium: 1, hard: 1 }); // OT (3) -> total hard = 3
  return plan;
}

/**
 * Picks `limit` items from a DB-proportional candidate list (already ordered by RANDOM())
 * so category counts follow the DB distribution while avoiding consecutive duplicate categories.
 */
function pickProportionalWithoutConsecutiveCategory(
  proportionalItems: ScienceQuestionItem[],
  limit: number,
  prevCategory: string | null = null,
): ScienceQuestionItem[] {
  if (proportionalItems.length === 0 || limit <= 0) return [];

  const distinctCats = new Set(proportionalItems.map((q) => q.category));
  if (distinctCats.size <= 1) {
    return proportionalItems.slice(0, limit);
  }

  const maxPerCat = Math.max(1, Math.ceil(limit / 2));
  const selected: ScienceQuestionItem[] = [];
  const selectedIds = new Set<number>();
  const pickedCounts = new Map<string, number>();

  for (const item of proportionalItems) {
    if (selected.length >= limit) break;
    const curCount = pickedCounts.get(item.category) ?? 0;
    const cap =
      prevCategory && item.category === prevCategory && limit % 2 === 1
        ? Math.max(1, Math.floor(limit / 2))
        : maxPerCat;
    if (curCount < cap) {
      selected.push(item);
      selectedIds.add(item.id);
      pickedCounts.set(item.category, curCount + 1);
    }
  }

  // Fallback fill if strict cap left slots unfilled (e.g. heavily skewed pool)
  if (selected.length < limit) {
    for (const item of proportionalItems) {
      if (selected.length >= limit) break;
      if (!selectedIds.has(item.id)) {
        selected.push(item);
        selectedIds.add(item.id);
      }
    }
  }

  // Interleave selected items so no two adjacent items share a category while keeping proportional weighting
  const buckets = new Map<string, ScienceQuestionItem[]>();
  for (const item of shuffleArray(selected)) {
    const list = buckets.get(item.category);
    if (list) list.push(item);
    else buckets.set(item.category, [item]);
  }

  const result: ScienceQuestionItem[] = [];
  let lastCat: string | null = prevCategory;

  while (result.length < selected.length) {
    const rem = selected.length - result.length;
    const nonEmpty = Array.from(buckets.entries()).filter(([, list]) => list.length > 0);
    if (nonEmpty.length === 0) break;

    let valid = nonEmpty.filter(([cat]) => cat !== lastCat);
    if (valid.length === 0) {
      valid = nonEmpty;
    }

    // Pigeonhole protection: if one category exceeds half of remaining slots, place it immediately
    const urgent = valid.filter(([, list]) => list.length > Math.floor(rem / 2));
    let chosenPair: [string, ScienceQuestionItem[]];
    if (urgent.length > 0) {
      chosenPair = urgent[Math.floor(Math.random() * urgent.length)];
    } else {
      // Weighted random proportional to remaining bucket size
      const totalWeight = valid.reduce((sum, [, list]) => sum + list.length, 0);
      let roll = Math.random() * totalWeight;
      chosenPair = valid[valid.length - 1];
      for (const entry of valid) {
        roll -= entry[1].length;
        if (roll <= 0) {
          chosenPair = entry;
          break;
        }
      }
    }

    const [chosenCat, chosenList] = chosenPair;
    result.push(chosenList.pop()!);
    lastCat = chosenCat;
  }

  return result;
}

function mapRowToItem(r: typeof scienceQuestions.$inferSelect): ScienceQuestionItem {
  return {
    id: r.id,
    category: r.category,
    subtopic: r.subtopic,
    difficulty: r.difficulty,
    question: r.question,
    flagCode: r.flagCode ?? null,
    options: {
      A: r.optionA,
      B: r.optionB,
      C: r.optionC,
      D: r.optionD,
    },
    correctOption: (['A', 'B', 'C', 'D'].includes(r.correctOption)
      ? r.correctOption
      : 'A') as SupermindOptionKey,
    explanation: r.explanation ?? null,
  };
}

export async function getScienceQuestionStats(topic = 'science'): Promise<ScienceStats> {
  if (!isDatabaseConfigured) {
    const rows = ensureMemoryScienceRows().filter((r) => r.topic === topic);
    const byCategory: Record<string, number> = {};
    const byDifficulty: Record<string, number> = {};
    for (const r of rows) {
      byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
      byDifficulty[r.difficulty] = (byDifficulty[r.difficulty] ?? 0) + 1;
    }
    return { total: rows.length, byCategory, byDifficulty };
  }

  try {
    const totalRows = await db
      .select({ value: count() })
      .from(scienceQuestions)
      .where(eq(scienceQuestions.topic, topic));

    const catRows = await db
      .select({
        category: scienceQuestions.category,
        value: count(),
      })
      .from(scienceQuestions)
      .where(eq(scienceQuestions.topic, topic))
      .groupBy(scienceQuestions.category);

    const diffRows = await db
      .select({
        difficulty: scienceQuestions.difficulty,
        value: count(),
      })
      .from(scienceQuestions)
      .where(eq(scienceQuestions.topic, topic))
      .groupBy(scienceQuestions.difficulty);

    const byCategory: Record<string, number> = {};
    for (const r of catRows) {
      byCategory[r.category] = Number(r.value);
    }

    const byDifficulty: Record<string, number> = {};
    for (const r of diffRows) {
      byDifficulty[r.difficulty] = Number(r.value);
    }

    return {
      total: Number(totalRows[0]?.value ?? 0),
      byCategory,
      byDifficulty,
    };
  } catch (error) {
    console.error('Failed to query science stats:', error);
    throw new Error('Không thể tải thống kê ngân hàng câu hỏi.', { cause: error });
  }
}

export async function fetchRandomScienceQuestions(opts: {
  topic?: string;
  categories?: string[];
  limit: number;
  excludeIds?: number[];
  noConsecutiveCategory?: boolean;
}): Promise<ScienceQuestionItem[]> {
  if (!isDatabaseConfigured) {
    const topic = opts.topic ?? 'science';
    const limit = Math.max(1, Math.min(120, opts.limit));
    let pool = ensureMemoryScienceRows().filter((r) => r.topic === topic);
    if (opts.categories && opts.categories.length > 0) {
      const catSet = new Set(opts.categories);
      pool = pool.filter((r) => catSet.has(r.category));
    }
    const excludeSet = new Set(opts.excludeIds ?? []);
    let filtered = excludeSet.size > 0 ? pool.filter((r) => !excludeSet.has(r.id)) : pool;
    if (filtered.length < limit && excludeSet.size > 0) {
      filtered = pool;
    }
    const items = shuffleArray(filtered).map(mapMemoryRowToItem);
    const useNoConsecutive =
      Boolean(opts.noConsecutiveCategory) && (!opts.categories || opts.categories.length !== 1);
    return useNoConsecutive
      ? pickProportionalWithoutConsecutiveCategory(items, limit)
      : items.slice(0, limit);
  }

  try {
    const topic = opts.topic ?? 'science';
    const limit = Math.max(1, Math.min(120, opts.limit));
    const conditions = [eq(scienceQuestions.topic, topic)];

    if (opts.categories && opts.categories.length > 0) {
      conditions.push(inArray(scienceQuestions.category, opts.categories));
    }
    if (opts.excludeIds && opts.excludeIds.length > 0) {
      conditions.push(notInArray(scienceQuestions.id, opts.excludeIds));
    }

    const useNoConsecutive =
      Boolean(opts.noConsecutiveCategory) && (!opts.categories || opts.categories.length !== 1);
    const poolLimit = useNoConsecutive ? Math.min(240, Math.max(limit * 4, limit + 28)) : limit;

    let rows = await db
      .select()
      .from(scienceQuestions)
      .where(and(...conditions))
      .orderBy(sql`RANDOM()`)
      .limit(poolLimit);

    // If excluded all questions in DB, allow wrap-around without excludeIds
    if (rows.length < limit && opts.excludeIds && opts.excludeIds.length > 0) {
      const baseConditions = [eq(scienceQuestions.topic, topic)];
      if (opts.categories && opts.categories.length > 0) {
        baseConditions.push(inArray(scienceQuestions.category, opts.categories));
      }
      rows = await db
        .select()
        .from(scienceQuestions)
        .where(and(...baseConditions))
        .orderBy(sql`RANDOM()`)
        .limit(poolLimit);
    }

    const items = rows.map(mapRowToItem);
    if (useNoConsecutive) {
      return pickProportionalWithoutConsecutiveCategory(items, limit);
    }
    return items.slice(0, limit);
  } catch (error) {
    console.error('Failed to fetch random science questions:', error);
    throw new Error('Không thể lấy câu hỏi từ cơ sở dữ liệu.', { cause: error });
  }
}

async function fetchScienceByDifficulty(opts: {
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  categories?: string[];
  limit: number;
  excludeIds: number[];
  noConsecutiveCategory: boolean;
  prevCategory?: string | null;
}): Promise<ScienceQuestionItem[]> {
  if (opts.limit <= 0) return [];
  const useNoConsecutive =
    opts.noConsecutiveCategory && (!opts.categories || opts.categories.length !== 1);
  const poolLimit = useNoConsecutive
    ? Math.min(200, Math.max(opts.limit * 4, opts.limit + 24))
    : opts.limit;

  const sampleProportional = async (useExclude: boolean): Promise<ScienceQuestionItem[]> => {
    const conds = [
      eq(scienceQuestions.topic, opts.topic),
      eq(scienceQuestions.difficulty, opts.difficulty),
    ];
    if (opts.categories && opts.categories.length > 0) {
      conds.push(inArray(scienceQuestions.category, opts.categories));
    }
    if (useExclude && opts.excludeIds.length > 0) {
      conds.push(notInArray(scienceQuestions.id, opts.excludeIds));
    }
    const rows = await db
      .select()
      .from(scienceQuestions)
      .where(and(...conds))
      .orderBy(sql`RANDOM()`)
      .limit(poolLimit);
    return rows.map(mapRowToItem);
  };

  let candidates = await sampleProportional(true);
  if (candidates.length < opts.limit && opts.excludeIds.length > 0) {
    const more = await sampleProportional(false);
    const seen = new Set(candidates.map((q) => q.id));
    for (const q of more) {
      if (candidates.length >= poolLimit) break;
      if (!seen.has(q.id)) {
        seen.add(q.id);
        candidates.push(q);
      }
    }
  }

  if (useNoConsecutive) {
    return pickProportionalWithoutConsecutiveCategory(
      candidates,
      opts.limit,
      opts.prevCategory ?? null,
    );
  }
  return candidates.slice(0, opts.limit);
}

/**
 * Fetches an ordered Olympic deck for `science` (or single DB category):
 * - Each 5-question round is ~2 easy + 2 medium + 1 hard
 * - Middle 3-question rounds are 2 easy + 1 medium (0 hard)
 * - Overall deck keeps easy as the majority, medium second, and hard at most 2–3 total
 * - Categories are sampled in exact DB proportions (e.g. general ~50%) with no consecutive duplicates.
 */
export async function fetchOlympicScienceQuestions(opts: {
  topic?: string;
  participantCount: number;
  categories?: string[];
  noConsecutiveCategory?: boolean;
}): Promise<ScienceQuestionItem[]> {
  if (!isDatabaseConfigured) {
    const specs = buildOlympicDifficultyRounds(opts.participantCount);
    const total = specs.reduce((sum, s) => sum + s.easy + s.medium + s.hard, 0);
    return fetchRandomScienceQuestions({
      topic: opts.topic,
      categories: opts.categories,
      limit: total,
      noConsecutiveCategory: opts.noConsecutiveCategory,
    });
  }

  try {
    const topic = opts.topic ?? 'science';
    const useNoConsecutive =
      Boolean(opts.noConsecutiveCategory) && (!opts.categories || opts.categories.length !== 1);
    const roundSpecs = buildOlympicDifficultyRounds(opts.participantCount);

    const slots: Array<'easy' | 'medium' | 'hard'> = [];
    for (const r of roundSpecs) {
      for (let i = 0; i < r.easy; i += 1) slots.push('easy');
      for (let i = 0; i < r.medium; i += 1) slots.push('medium');
      for (let i = 0; i < r.hard; i += 1) slots.push('hard');
    }

    const needByDiff = {
      easy: slots.filter((d) => d === 'easy').length,
      medium: slots.filter((d) => d === 'medium').length,
      hard: slots.filter((d) => d === 'hard').length,
    };

    const queryDiffPool = async (
      diff: 'easy' | 'medium' | 'hard',
      need: number,
    ): Promise<ScienceQuestionItem[]> => {
      if (need <= 0) return [];
      const poolLimit = Math.min(200, Math.max(need * 4, need + 24));
      const conds = [
        eq(scienceQuestions.topic, topic),
        eq(scienceQuestions.difficulty, diff),
      ];
      if (opts.categories && opts.categories.length > 0) {
        conds.push(inArray(scienceQuestions.category, opts.categories));
      }
      const rows = await db
        .select()
        .from(scienceQuestions)
        .where(and(...conds))
        .orderBy(sql`RANDOM()`)
        .limit(poolLimit);
      return rows.map(mapRowToItem);
    };

    const [easyPool, mediumPool, hardPool] = await Promise.all([
      queryDiffPool('easy', needByDiff.easy),
      queryDiffPool('medium', needByDiff.medium),
      queryDiffPool('hard', needByDiff.hard),
    ]);

    const pools: Record<'easy' | 'medium' | 'hard', ScienceQuestionItem[]> = {
      easy: easyPool,
      medium: mediumPool,
      hard: hardPool,
    };

    // Fallback pool if a filtered category (e.g., flags/capitals) lacks hard rows
    const fallbackPool = await fetchRandomScienceQuestions({
      topic,
      categories: opts.categories,
      limit: slots.length,
      noConsecutiveCategory: false,
    });

    const totalSlots = slots.length;
    const maxCatTotal = useNoConsecutive ? Math.max(1, Math.ceil(totalSlots / 2)) : totalSlots;
    const usedIds = new Set<number>();
    const catCounts = new Map<string, number>();
    const result: ScienceQuestionItem[] = [];
    let prevCategory: string | null = null;

    const pickFromList = (list: ScienceQuestionItem[]): ScienceQuestionItem | null => {
      // 1) Prefer item with different category AND under proportional half-deck cap
      for (const item of list) {
        if (usedIds.has(item.id)) continue;
        if (useNoConsecutive && item.category === prevCategory) continue;
        if ((catCounts.get(item.category) ?? 0) >= maxCatTotal) continue;
        return item;
      }
      // 2) Relax half-deck cap while preserving no-consecutive-category
      if (useNoConsecutive) {
        for (const item of list) {
          if (usedIds.has(item.id)) continue;
          if (item.category === prevCategory) continue;
          return item;
        }
      }
      // 3) Last resort: any unused item in this list
      for (const item of list) {
        if (!usedIds.has(item.id)) return item;
      }
      return null;
    };

    for (const targetDiff of slots) {
      let chosen = pickFromList(pools[targetDiff]);
      if (!chosen) {
        // Fallback order: medium -> easy -> fallbackPool
        const altDiffs: Array<'easy' | 'medium' | 'hard'> =
          targetDiff === 'hard'
            ? ['medium', 'easy']
            : targetDiff === 'medium'
              ? ['easy', 'hard']
              : ['medium', 'hard'];
        for (const alt of altDiffs) {
          chosen = pickFromList(pools[alt]);
          if (chosen) break;
        }
      }
      if (!chosen) {
        chosen = pickFromList(fallbackPool);
      }
      if (!chosen) break;

      usedIds.add(chosen.id);
      catCounts.set(chosen.category, (catCounts.get(chosen.category) ?? 0) + 1);
      prevCategory = chosen.category;
      result.push(chosen);
    }

    return result;
  } catch (error) {
    console.error('Failed to fetch Olympic science questions:', error);
    throw new Error('Không thể lấy bộ câu hỏi Olympic từ cơ sở dữ liệu.', { cause: error });
  }
}

/**
 * Fetches an ordered Deathmatch deck from Cloud SQL:
 * 4 easy -> 5 medium -> 3 hard (+ optional 6 extra hard for Final 3 + OT 3).
 * Uses proportional category distribution across DB categories with no consecutive duplicate categories.
 */
export async function fetchDeathmatchScienceQuestions(opts: {
  topic?: string;
  categories?: string[];
  easyCount?: number;
  mediumCount?: number;
  hardCount?: number;
  noConsecutiveCategory?: boolean;
}): Promise<ScienceQuestionItem[]> {
  if (!isDatabaseConfigured) {
    const total =
      Math.max(0, opts.easyCount ?? 4) +
      Math.max(0, opts.mediumCount ?? 5) +
      Math.max(0, opts.hardCount ?? 9);
    return fetchRandomScienceQuestions({
      topic: opts.topic,
      categories: opts.categories,
      limit: Math.max(1, total),
      noConsecutiveCategory: opts.noConsecutiveCategory,
    });
  }

  try {
    const topic = opts.topic ?? 'science';
    const easyCount = Math.max(0, opts.easyCount ?? 4);
    const mediumCount = Math.max(0, opts.mediumCount ?? 5);
    const hardCount = Math.max(0, opts.hardCount ?? 9);
    const noConsecutive = Boolean(opts.noConsecutiveCategory);
    const usedIds: number[] = [];

    const easy = await fetchScienceByDifficulty({
      topic,
      difficulty: 'easy',
      categories: opts.categories,
      limit: easyCount,
      excludeIds: usedIds,
      noConsecutiveCategory: noConsecutive,
    });
    usedIds.push(...easy.map((q) => q.id));

    const medium = await fetchScienceByDifficulty({
      topic,
      difficulty: 'medium',
      categories: opts.categories,
      limit: mediumCount,
      excludeIds: usedIds,
      noConsecutiveCategory: noConsecutive,
      prevCategory: easy[easy.length - 1]?.category ?? null,
    });
    usedIds.push(...medium.map((q) => q.id));

    const hard = await fetchScienceByDifficulty({
      topic,
      difficulty: 'hard',
      categories: opts.categories,
      limit: hardCount,
      excludeIds: usedIds,
      noConsecutiveCategory: noConsecutive,
      prevCategory: medium[medium.length - 1]?.category ?? null,
    });
    usedIds.push(...hard.map((q) => q.id));

    // If a specific category (e.g., flags/capitals) lacks enough hard rows, top up from same category (any difficulty)
    const missingEasy = Math.max(0, easyCount - easy.length);
    const missingMedium = Math.max(0, mediumCount - medium.length);
    const missingHard = Math.max(0, hardCount - hard.length);
    const totalMissing = missingEasy + missingMedium + missingHard;
    let filler: ScienceQuestionItem[] = [];
    if (totalMissing > 0) {
      filler = await fetchRandomScienceQuestions({
        topic,
        categories: opts.categories,
        limit: totalMissing,
        excludeIds: usedIds,
        noConsecutiveCategory: noConsecutive,
      });
    }

    const combined = [...easy, ...medium, ...hard];
    if (filler.length > 0) {
      combined.push(...filler);
    }
    return combined;
  } catch (error) {
    console.error('Failed to fetch Deathmatch science questions:', error);
    throw new Error('Không thể lấy bộ câu hỏi Deathmatch từ cơ sở dữ liệu.', { cause: error });
  }
}

export async function insertScienceQuestionsBatch(
  rows: NewScienceQuestionRow[],
): Promise<{ inserted: number; skipped: number }> {
  if (rows.length === 0) return { inserted: 0, skipped: 0 };
  if (!isDatabaseConfigured) {
    const store = ensureMemoryScienceRows();
    const existingKeys = new Set(store.map((r) => r.dedupeKey));
    let inserted = 0;
    for (const r of rows) {
      const cleanFlag = r.flagCode ? r.flagCode.trim().toUpperCase() : null;
      const dedupeKey =
        r.dedupeKey ??
        (cleanFlag ? `flag:${cleanFlag}` : `q:${r.question.trim().toLowerCase()}`);
      if (existingKeys.has(dedupeKey)) continue;
      existingKeys.add(dedupeKey);
      store.push({
        id: nextMemoryScienceId++,
        topic: r.topic ?? 'science',
        category: r.category,
        subtopic: r.subtopic,
        difficulty: r.difficulty ?? 'easy',
        question: r.question,
        flagCode: cleanFlag,
        dedupeKey,
        optionA: r.optionA,
        optionB: r.optionB,
        optionC: r.optionC,
        optionD: r.optionD,
        correctOption: (['A', 'B', 'C', 'D'].includes(r.correctOption)
          ? r.correctOption
          : 'A') as SupermindOptionKey,
        explanation: r.explanation ?? null,
      });
      inserted += 1;
    }
    return { inserted, skipped: Math.max(0, rows.length - inserted) };
  }

  try {
    const withKeys = rows.map((r) => {
      const cleanFlag = r.flagCode ? r.flagCode.trim().toUpperCase() : null;
      const dedupeKey =
        r.dedupeKey ??
        (cleanFlag ? `flag:${cleanFlag}` : `q:${r.question.trim().toLowerCase()}`);
      return {
        ...r,
        flagCode: cleanFlag,
        dedupeKey,
      };
    });

    // Deduplicate within the incoming batch first
    const uniqueMap = new Map<string, typeof withKeys[number]>();
    for (const r of withKeys) {
      if (!uniqueMap.has(r.dedupeKey)) {
        uniqueMap.set(r.dedupeKey, r);
      }
    }
    const uniqueRows = Array.from(uniqueMap.values());
    const keys = uniqueRows.map((r) => r.dedupeKey);

    const existing = await db
      .select({ dedupeKey: scienceQuestions.dedupeKey })
      .from(scienceQuestions)
      .where(inArray(scienceQuestions.dedupeKey, keys));

    const existingKeys = new Set(existing.map((e) => e.dedupeKey).filter(Boolean));
    const toInsert = uniqueRows.filter((r) => !existingKeys.has(r.dedupeKey));

    if (toInsert.length === 0) {
      return { inserted: 0, skipped: rows.length };
    }

    const inserted = await db
      .insert(scienceQuestions)
      .values(toInsert)
      .returning({ id: scienceQuestions.id });

    return {
      inserted: inserted.length,
      skipped: Math.max(0, rows.length - inserted.length),
    };
  } catch (error) {
    console.error('Failed to insert science questions batch:', error);
    throw new Error('Không thể thêm câu hỏi vào cơ sở dữ liệu.', { cause: error });
  }
}
