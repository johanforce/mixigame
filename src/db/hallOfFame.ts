import { count, desc, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import { hallOfFame, type NewHallOfFameRow } from './schema.ts';

export interface HallOfFameMatchEntry {
  id: number;
  roomId: string;
  topic: string;
  playerCount: number;
  champion: {
    playerId: string;
    name: string;
    tagName: string | null;
    avatarId: number;
    avatarUrl: string | null;
    score: number;
    correct: number;
    totalQuestions: number;
  };
  runnerUp: {
    playerId: string;
    name: string;
    tagName: string | null;
    avatarId: number;
    avatarUrl: string | null;
    score: number;
    correct: number;
    totalQuestions: number;
  } | null;
  winReason: string | null;
  playedAt: string;
}

export interface HallOfFameLegend {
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

export interface HallOfFameGoat {
  playerId: string;
  groupKey: string;
  name: string;
  tagName: string | null;
  avatarId: number;
  avatarUrl: string | null;
  titles: number;
  bestScore: number;
  totalChampionScore: number;
}

export interface HallOfFameTagEntry {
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

export interface HallOfFameSummary {
  totalMatches: number;
  legend: HallOfFameLegend | null;
  goat: HallOfFameGoat | null;
  tagLeaderboard: HallOfFameTagEntry[];
  entries: HallOfFameMatchEntry[];
}

const memoryHallOfFame: Array<NewHallOfFameRow & { id: number; playedAt: Date }> = [];
let nextMemoryHofId = 1;

function buildMemoryHallOfFameSummary(limit: number): HallOfFameSummary {
  const totalMatches = memoryHallOfFame.length;
  if (totalMatches === 0) {
    return {
      totalMatches: 0,
      legend: null,
      goat: null,
      tagLeaderboard: [],
      entries: [],
    };
  }

  const ordered = [...memoryHallOfFame].sort((a, b) => {
    const diff = b.playedAt.getTime() - a.playedAt.getTime();
    return diff !== 0 ? diff : b.id - a.id;
  });

  const entries: HallOfFameMatchEntry[] = ordered.slice(0, limit).map((r) => ({
    id: r.id,
    roomId: r.roomId,
    topic: r.topic,
    playerCount: r.playerCount,
    champion: {
      playerId: r.championPlayerId,
      name: r.championName,
      tagName: r.championTagName ? r.championTagName.trim().toLowerCase() : null,
      avatarId: r.championAvatarId ?? 0,
      avatarUrl: r.championAvatarUrl ?? null,
      score: r.championScore,
      correct: r.championCorrect,
      totalQuestions: r.championTotalQuestions,
    },
    runnerUp: r.runnerUpPlayerId
      ? {
          playerId: r.runnerUpPlayerId,
          name: r.runnerUpName ?? 'Á quân',
          tagName: r.runnerUpTagName ? r.runnerUpTagName.trim().toLowerCase() : null,
          avatarId: r.runnerUpAvatarId ?? 0,
          avatarUrl: r.runnerUpAvatarUrl ?? null,
          score: r.runnerUpScore ?? 0,
          correct: r.runnerUpCorrect ?? 0,
          totalQuestions: r.runnerUpTotalQuestions ?? 0,
        }
      : null,
    winReason: r.winReason ?? null,
    playedAt: r.playedAt.toISOString(),
  }));

  let legend: HallOfFameLegend | null = null;
  for (const r of ordered) {
    const candidates: HallOfFameLegend[] = [
      {
        playerId: r.championPlayerId,
        name: r.championName,
        tagName: r.championTagName ? r.championTagName.trim().toLowerCase() : null,
        avatarId: r.championAvatarId ?? 0,
        avatarUrl: r.championAvatarUrl ?? null,
        score: r.championScore,
        correct: r.championCorrect,
        totalQuestions: r.championTotalQuestions,
        topic: r.topic,
        role: 'champion',
        playedAt: r.playedAt.toISOString(),
      },
    ];
    if (r.runnerUpPlayerId && r.runnerUpScore != null) {
      candidates.push({
        playerId: r.runnerUpPlayerId,
        name: r.runnerUpName ?? 'Á quân',
        tagName: r.runnerUpTagName ? r.runnerUpTagName.trim().toLowerCase() : null,
        avatarId: r.runnerUpAvatarId ?? 0,
        avatarUrl: r.runnerUpAvatarUrl ?? null,
        score: r.runnerUpScore,
        correct: r.runnerUpCorrect ?? 0,
        totalQuestions: r.runnerUpTotalQuestions ?? 0,
        topic: r.topic,
        role: 'runner_up',
        playedAt: r.playedAt.toISOString(),
      });
    }
    for (const c of candidates) {
      if (
        !legend ||
        c.score > legend.score ||
        (c.score === legend.score && c.correct > legend.correct)
      ) {
        legend = c;
      }
    }
  }

  const tagMap = new Map<string, HallOfFameTagEntry & { _aliasSet: Set<string> }>();
  const champScoreMap = new Map<string, number>();

  for (const r of ordered) {
    const playedAtIso = r.playedAt.toISOString();
    const touch = (opts: {
      playerId: string;
      name: string;
      tagName: string | null;
      avatarId: number;
      avatarUrl: string | null;
      score: number;
      correct: number;
      totalQuestions: number;
      isChampion: boolean;
    }) => {
      const cleanTag = opts.tagName ? opts.tagName.trim().toLowerCase() : null;
      const groupKey = cleanTag && cleanTag.length > 0 ? cleanTag : opts.playerId;
      let acc = tagMap.get(groupKey);
      if (!acc) {
        acc = {
          groupKey,
          tagName: cleanTag,
          displayName: opts.name,
          aliasNames: [],
          _aliasSet: new Set<string>([opts.name]),
          avatarId: opts.avatarId,
          avatarUrl: opts.avatarUrl,
          titles: 0,
          runnerUps: 0,
          bestScore: opts.score,
          totalScore: 0,
          totalCorrect: 0,
          totalQuestions: 0,
          lastPlayedAt: playedAtIso,
        };
        tagMap.set(groupKey, acc);
      } else {
        acc._aliasSet.add(opts.name);
        if (cleanTag && !acc.tagName) acc.tagName = cleanTag;
      }
      if (opts.isChampion) {
        acc.titles += 1;
        champScoreMap.set(groupKey, (champScoreMap.get(groupKey) ?? 0) + opts.score);
      } else {
        acc.runnerUps += 1;
      }
      if (opts.score > acc.bestScore) acc.bestScore = opts.score;
      acc.totalScore += opts.score;
      acc.totalCorrect += opts.correct;
      acc.totalQuestions += opts.totalQuestions;
    };

    touch({
      playerId: r.championPlayerId,
      name: r.championName,
      tagName: r.championTagName ?? null,
      avatarId: r.championAvatarId ?? 0,
      avatarUrl: r.championAvatarUrl ?? null,
      score: r.championScore,
      correct: r.championCorrect,
      totalQuestions: r.championTotalQuestions,
      isChampion: true,
    });
    if (r.runnerUpPlayerId) {
      touch({
        playerId: r.runnerUpPlayerId,
        name: r.runnerUpName ?? 'Á quân',
        tagName: r.runnerUpTagName ?? null,
        avatarId: r.runnerUpAvatarId ?? 0,
        avatarUrl: r.runnerUpAvatarUrl ?? null,
        score: r.runnerUpScore ?? 0,
        correct: r.runnerUpCorrect ?? 0,
        totalQuestions: r.runnerUpTotalQuestions ?? 0,
        isChampion: false,
      });
    }
  }

  const tagLeaderboard: HallOfFameTagEntry[] = Array.from(tagMap.values())
    .map(({ _aliasSet, ...entry }) => ({
      ...entry,
      aliasNames: Array.from(_aliasSet).filter((n) => n !== entry.displayName),
    }))
    .sort((a, b) => {
      if (b.titles !== a.titles) return b.titles - a.titles;
      if (b.runnerUps !== a.runnerUps) return b.runnerUps - a.runnerUps;
      if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
      return (a.tagName ?? a.displayName).localeCompare(b.tagName ?? b.displayName, 'vi');
    });

  const topChamp = tagLeaderboard.find((t) => t.titles > 0) ?? null;
  const goat: HallOfFameGoat | null = topChamp
    ? {
        playerId: topChamp.groupKey,
        groupKey: topChamp.groupKey,
        name: topChamp.displayName,
        tagName: topChamp.tagName,
        avatarId: topChamp.avatarId,
        avatarUrl: topChamp.avatarUrl,
        titles: topChamp.titles,
        bestScore: topChamp.bestScore,
        totalChampionScore: champScoreMap.get(topChamp.groupKey) ?? topChamp.bestScore,
      }
    : null;

  return { totalMatches, legend, goat, tagLeaderboard, entries };
}

export async function recordHallOfFameMatch(row: NewHallOfFameRow): Promise<void> {
  if (!isDatabaseConfigured) {
    memoryHallOfFame.push({
      ...row,
      id: nextMemoryHofId++,
      playedAt: row.playedAt instanceof Date ? row.playedAt : new Date(),
    });
    return;
  }

  try {
    await db.insert(hallOfFame).values(row);
  } catch (error) {
    console.error('Failed to record Hall of Fame match:', error);
    throw new Error('Không thể lưu kết quả vào Hall of Fame.', { cause: error });
  }
}

export async function getHallOfFameSummary(limit = 30): Promise<HallOfFameSummary> {
  const safeLimit = Math.max(1, Math.min(100, limit));
  if (!isDatabaseConfigured) {
    return buildMemoryHallOfFameSummary(safeLimit);
  }

  try {
    const totalRows = await db.select({ value: count() }).from(hallOfFame);
    const totalMatches = Number(totalRows[0]?.value ?? 0);

    if (totalMatches === 0) {
      return {
        totalMatches: 0,
        legend: null,
        goat: null,
        tagLeaderboard: [],
        entries: [],
      };
    }

    const recentRows = await db
      .select()
      .from(hallOfFame)
      .orderBy(desc(hallOfFame.playedAt), desc(hallOfFame.id))
      .limit(safeLimit);

    const entries: HallOfFameMatchEntry[] = recentRows.map((r) => ({
      id: r.id,
      roomId: r.roomId,
      topic: r.topic,
      playerCount: r.playerCount,
      champion: {
        playerId: r.championPlayerId,
        name: r.championName,
        tagName: r.championTagName ? r.championTagName.trim().toLowerCase() : null,
        avatarId: r.championAvatarId,
        avatarUrl: r.championAvatarUrl ?? null,
        score: r.championScore,
        correct: r.championCorrect,
        totalQuestions: r.championTotalQuestions,
      },
      runnerUp: r.runnerUpPlayerId
        ? {
            playerId: r.runnerUpPlayerId,
            name: r.runnerUpName ?? 'Á quân',
            tagName: r.runnerUpTagName ? r.runnerUpTagName.trim().toLowerCase() : null,
            avatarId: r.runnerUpAvatarId ?? 0,
            avatarUrl: r.runnerUpAvatarUrl ?? null,
            score: r.runnerUpScore ?? 0,
            correct: r.runnerUpCorrect ?? 0,
            totalQuestions: r.runnerUpTotalQuestions ?? 0,
          }
        : null,
      winReason: r.winReason ?? null,
      playedAt: r.playedAt instanceof Date ? r.playedAt.toISOString() : String(r.playedAt),
    }));

    // Legend: highest single-match score across all recorded champions & runners-up
    const legendResult = await db.execute(sql`
      SELECT player_id, name, tag_name, avatar_id, avatar_url, score, correct, total_questions, topic, role, played_at
      FROM (
        SELECT
          champion_player_id AS player_id,
          champion_name AS name,
          NULLIF(LOWER(TRIM(champion_tag_name)), '') AS tag_name,
          champion_avatar_id AS avatar_id,
          champion_avatar_url AS avatar_url,
          champion_score AS score,
          champion_correct AS correct,
          champion_total_questions AS total_questions,
          topic,
          'champion' AS role,
          played_at
        FROM hall_of_fame
        UNION ALL
        SELECT
          runner_up_player_id AS player_id,
          runner_up_name AS name,
          NULLIF(LOWER(TRIM(runner_up_tag_name)), '') AS tag_name,
          runner_up_avatar_id AS avatar_id,
          runner_up_avatar_url AS avatar_url,
          runner_up_score AS score,
          runner_up_correct AS correct,
          runner_up_total_questions AS total_questions,
          topic,
          'runner_up' AS role,
          played_at
        FROM hall_of_fame
        WHERE runner_up_player_id IS NOT NULL AND runner_up_score IS NOT NULL
      ) all_scores
      ORDER BY score DESC, correct DESC, played_at ASC
      LIMIT 1
    `);

    const lRow = legendResult.rows?.[0] as
      | {
          player_id: string;
          name: string;
          tag_name: string | null;
          avatar_id: number;
          avatar_url: string | null;
          score: number;
          correct: number;
          total_questions: number;
          topic: string;
          role: 'champion' | 'runner_up';
          played_at: Date | string;
        }
      | undefined;

    const legend: HallOfFameLegend | null = lRow
      ? {
          playerId: lRow.player_id,
          name: lRow.name,
          tagName: lRow.tag_name ?? null,
          avatarId: Number(lRow.avatar_id ?? 0),
          avatarUrl: lRow.avatar_url ?? null,
          score: Number(lRow.score ?? 0),
          correct: Number(lRow.correct ?? 0),
          totalQuestions: Number(lRow.total_questions ?? 0),
          topic: lRow.topic,
          role: lRow.role === 'runner_up' ? 'runner_up' : 'champion',
          playedAt:
            lRow.played_at instanceof Date ? lRow.played_at.toISOString() : String(lRow.played_at),
        }
      : null;

    // GOAT: grouped by normalized tagName (fallback champion_player_id) so renaming display name preserves titles
    const goatResult = await db.execute(sql`
      WITH tagged AS (
        SELECT
          COALESCE(NULLIF(LOWER(TRIM(champion_tag_name)), ''), champion_player_id) AS group_key,
          NULLIF(LOWER(TRIM(champion_tag_name)), '') AS tag_name,
          champion_player_id,
          champion_name,
          champion_avatar_id,
          champion_avatar_url,
          champion_score,
          played_at,
          id
        FROM hall_of_fame
      ),
      champ_stats AS (
        SELECT
          group_key,
          COUNT(*)::int AS titles,
          MAX(champion_score)::int AS best_score,
          SUM(champion_score)::int AS total_champion_score
        FROM tagged
        GROUP BY group_key
        ORDER BY titles DESC, total_champion_score DESC, best_score DESC
        LIMIT 1
      ),
      latest_profile AS (
        SELECT DISTINCT ON (group_key)
          group_key,
          champion_player_id,
          tag_name,
          champion_name,
          champion_avatar_id,
          champion_avatar_url
        FROM tagged
        ORDER BY group_key, played_at DESC, id DESC
      )
      SELECT
        lp.champion_player_id AS player_id,
        cs.group_key,
        lp.champion_name AS name,
        lp.tag_name,
        lp.champion_avatar_id AS avatar_id,
        lp.champion_avatar_url AS avatar_url,
        cs.titles,
        cs.best_score,
        cs.total_champion_score
      FROM champ_stats cs
      JOIN latest_profile lp ON lp.group_key = cs.group_key
    `);

    const gRow = goatResult.rows?.[0] as
      | {
          player_id: string;
          group_key: string;
          name: string;
          tag_name: string | null;
          avatar_id: number;
          avatar_url: string | null;
          titles: number;
          best_score: number;
          total_champion_score: number;
        }
      | undefined;

    const goat: HallOfFameGoat | null = gRow
      ? {
          playerId: gRow.player_id,
          groupKey: gRow.group_key,
          name: gRow.name,
          tagName: gRow.tag_name ?? null,
          avatarId: Number(gRow.avatar_id ?? 0),
          avatarUrl: gRow.avatar_url ?? null,
          titles: Number(gRow.titles ?? 0),
          bestScore: Number(gRow.best_score ?? 0),
          totalChampionScore: Number(gRow.total_champion_score ?? 0),
        }
      : null;

    // Aggregated leaderboard grouped & sorted by normalized tagName (fallback playerId)
    const allRows = await db
      .select()
      .from(hallOfFame)
      .orderBy(desc(hallOfFame.playedAt), desc(hallOfFame.id));

    const tagMap = new Map<
      string,
      HallOfFameTagEntry & { _aliasSet: Set<string> }
    >();

    const touchPlayer = (opts: {
      playerId: string;
      name: string;
      tagName: string | null;
      avatarId: number;
      avatarUrl: string | null;
      score: number;
      correct: number;
      totalQuestions: number;
      isChampion: boolean;
      playedAtIso: string;
    }) => {
      const cleanTag = opts.tagName ? opts.tagName.trim().toLowerCase() : null;
      const groupKey = cleanTag && cleanTag.length > 0 ? cleanTag : opts.playerId;
      let acc = tagMap.get(groupKey);
      if (!acc) {
        acc = {
          groupKey,
          tagName: cleanTag,
          displayName: opts.name,
          aliasNames: [],
          _aliasSet: new Set<string>([opts.name]),
          avatarId: opts.avatarId,
          avatarUrl: opts.avatarUrl,
          titles: 0,
          runnerUps: 0,
          bestScore: opts.score,
          totalScore: 0,
          totalCorrect: 0,
          totalQuestions: 0,
          lastPlayedAt: opts.playedAtIso,
        };
        tagMap.set(groupKey, acc);
      } else {
        acc._aliasSet.add(opts.name);
        if (cleanTag && !acc.tagName) acc.tagName = cleanTag;
      }
      if (opts.isChampion) acc.titles += 1;
      else acc.runnerUps += 1;
      if (opts.score > acc.bestScore) acc.bestScore = opts.score;
      acc.totalScore += opts.score;
      acc.totalCorrect += opts.correct;
      acc.totalQuestions += opts.totalQuestions;
    };

    for (const r of allRows) {
      const playedAtIso =
        r.playedAt instanceof Date ? r.playedAt.toISOString() : String(r.playedAt);
      touchPlayer({
        playerId: r.championPlayerId,
        name: r.championName,
        tagName: r.championTagName ?? null,
        avatarId: r.championAvatarId,
        avatarUrl: r.championAvatarUrl ?? null,
        score: r.championScore,
        correct: r.championCorrect,
        totalQuestions: r.championTotalQuestions,
        isChampion: true,
        playedAtIso,
      });
      if (r.runnerUpPlayerId) {
        touchPlayer({
          playerId: r.runnerUpPlayerId,
          name: r.runnerUpName ?? 'Á quân',
          tagName: r.runnerUpTagName ?? null,
          avatarId: r.runnerUpAvatarId ?? 0,
          avatarUrl: r.runnerUpAvatarUrl ?? null,
          score: r.runnerUpScore ?? 0,
          correct: r.runnerUpCorrect ?? 0,
          totalQuestions: r.runnerUpTotalQuestions ?? 0,
          isChampion: false,
          playedAtIso,
        });
      }
    }

    const tagLeaderboard: HallOfFameTagEntry[] = Array.from(tagMap.values())
      .map(({ _aliasSet, ...entry }) => ({
        ...entry,
        aliasNames: Array.from(_aliasSet).filter((n) => n !== entry.displayName),
      }))
      .sort((a, b) => {
        if (b.titles !== a.titles) return b.titles - a.titles;
        if (b.runnerUps !== a.runnerUps) return b.runnerUps - a.runnerUps;
        if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
        return (a.tagName ?? a.displayName).localeCompare(b.tagName ?? b.displayName, 'vi');
      });

    return {
      totalMatches,
      legend,
      goat,
      tagLeaderboard,
      entries,
    };
  } catch (error) {
    console.error('Failed to load Hall of Fame summary:', error);
    throw new Error('Không thể tải bảng vàng Hall of Fame.', { cause: error });
  }
}
