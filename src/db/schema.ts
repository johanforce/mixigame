import { index, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const scienceQuestions = pgTable(
  'science_questions',
  {
    id: serial('id').primaryKey(),
    topic: text('topic').notNull().default('science'),
    category: text('category').notNull(), // 'chemistry' | 'physics' | 'biology' | ...
    subtopic: text('subtopic').notNull(),
    difficulty: text('difficulty').notNull().default('easy'), // 'easy' | 'medium' | 'hard'
    question: text('question').notNull(),
    flagCode: text('flag_code'),
    dedupeKey: text('dedupe_key'),
    optionA: text('option_a').notNull(),
    optionB: text('option_b').notNull(),
    optionC: text('option_c').notNull(),
    optionD: text('option_d').notNull(),
    correctOption: text('correct_option').notNull(), // 'A' | 'B' | 'C' | 'D'
    explanation: text('explanation'),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [
    index('idx_science_questions_topic_cat').on(table.topic, table.category),
    index('idx_science_questions_difficulty').on(table.difficulty),
    index('idx_science_questions_dedupe_key').on(table.dedupeKey),
  ],
);

export const hallOfFame = pgTable(
  'hall_of_fame',
  {
    id: serial('id').primaryKey(),
    roomId: text('room_id').notNull(),
    topic: text('topic').notNull(),
    playerCount: integer('player_count').notNull(),
    championPlayerId: text('champion_player_id').notNull(),
    championName: text('champion_name').notNull(),
    championTagName: text('champion_tag_name'),
    championAvatarId: integer('champion_avatar_id').notNull().default(0),
    championAvatarUrl: text('champion_avatar_url'),
    championScore: integer('champion_score').notNull(),
    championCorrect: integer('champion_correct').notNull(),
    championTotalQuestions: integer('champion_total_questions').notNull(),
    runnerUpPlayerId: text('runner_up_player_id'),
    runnerUpName: text('runner_up_name'),
    runnerUpTagName: text('runner_up_tag_name'),
    runnerUpAvatarId: integer('runner_up_avatar_id'),
    runnerUpAvatarUrl: text('runner_up_avatar_url'),
    runnerUpScore: integer('runner_up_score'),
    runnerUpCorrect: integer('runner_up_correct'),
    runnerUpTotalQuestions: integer('runner_up_total_questions'),
    winReason: text('win_reason'),
    playedAt: timestamp('played_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_hall_of_fame_played_at').on(table.playedAt),
    index('idx_hall_of_fame_champion_score').on(table.championScore),
    index('idx_hall_of_fame_champion_player').on(table.championPlayerId),
    index('idx_hall_of_fame_champion_tag').on(table.championTagName),
  ],
);

export type ScienceQuestionRow = typeof scienceQuestions.$inferSelect;
export type NewScienceQuestionRow = typeof scienceQuestions.$inferInsert;
export type HallOfFameRow = typeof hallOfFame.$inferSelect;
export type NewHallOfFameRow = typeof hallOfFame.$inferInsert;
