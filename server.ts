import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import {
  createBomberMatch,
  handleBomberPlayerDisconnectOrQuit,
  serializeBomberState,
  setBomberPlayerInput,
  stepBomberMatch,
  type BomberMatchInternal,
} from './server/bomberSim.ts';
import { normalizeBomberTeams } from './src/games/bomberEngine.ts';

type GameType =
  | 'sliding'
  | 'watersort'
  | 'pikachu'
  | 'jigsaw'
  | 'memory'
  | 'minesweeper'
  | 'sudoku'
  | 'klotski'
  | 'wordsearch'
  | 'fogmaze'
  | 'sprint1024'
  | 'millionaire'
  | 'hanoi'
  | 'yinyang'
  | 'tents'
  | 'shingoki'
  | 'fogmaze3d'
  | 'bomber';
type JigsawImageId = 'meme_1' | 'meme_2' | 'meme_3' | 'procedural';
type MillionaireOptionKey = 'A' | 'B' | 'C' | 'D';
type BomberMatchMode = 'ffa' | 'team';
type BomberTeam = 'red' | 'blue';
interface BomberConfig {
  matchMode: BomberMatchMode;
  teams: Record<string, BomberTeam>;
}
type GameMode = 'single' | 'series';
type RoomStatus = 'waiting' | 'countdown' | 'playing' | 'round_end' | 'series_end';
type PlayerRoundStatus = 'playing' | 'finished' | 'failed' | 'spectating';

interface PlayerInternal {
  id: string;
  socketId: string | null;
  name: string;
  avatarId: number;
  joinedAt: number;
  ready: boolean;
  connected: boolean;
  disconnectDeadline: number | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  disconnectNoticeTimer: ReturnType<typeof setTimeout> | null;
  disconnectNotified: boolean;
  eliminatedAtRound: number | null;
}

interface RoundMeta {
  hintsUsed?: number;
  shufflesUsed?: number;
  undosUsed?: number;
  flips?: number;
  wrongSelections?: number;
  stuckResets?: number;
  penaltyMs?: number;
}

interface RoundPlayerInternal {
  playerId: string;
  name: string;
  avatarId: number;
  status: PlayerRoundStatus;
  progress: number;
  moves: number;
  finishTimeMs: number | null;
  failReason: string | null;
  forfeited?: boolean;
  timedOut?: boolean;
  finishedOrder: number | null;
  penaltyMs?: number;
  wordsFound?: number;
  lastWordAtMs?: number | null;
  bfsDist?: number | null;
  mazeCellIdx?: number | null;
  mazeFacing?: number;
  stunnedUntil?: number | null;
  maxTile?: number;
  score?: number;
  progressDetail?: string;
  correctCount?: number;
  prizeWon?: number;
  millionaireOutcome?: 'playing' | 'stopped' | 'eliminated' | 'completed';
  bomberTeam?: BomberTeam | null;
  bomberWins?: number;
  bomberKills?: number;
  meta?: RoundMeta;
}

interface MillionaireQuestionInternal {
  so_cau: number;
  muc_do: string;
  chu_de: string;
  tien_thuong: number;
  cau_hoi: string;
  dap_an: Record<MillionaireOptionKey, string>;
  dap_an_dung: MillionaireOptionKey;
}

interface MillionaireDeckInternal {
  id: number | null;
  ten: string;
  cau_hoi: MillionaireQuestionInternal[];
}

interface MillionairePlayerInternal {
  playerId: string;
  name: string;
  avatarId: number;
  alive: boolean;
  stopped: boolean;
  eliminatedAtQ: number | null;
  stoppedAtQ: number | null;
  answeredCurrent: boolean;
  selectedOption: MillionaireOptionKey | null;
  lastOutcome: 'correct' | 'wrong' | 'timeout' | 'stopped' | null;
  lastAnswerTimeMs: number | null;
  correctCount: number;
  totalTimeMs: number;
  prizeWon: number;
  used5050: boolean;
  selfEliminateLeft: number;
  eliminatedOptions: MillionaireOptionKey[];
}

interface MillionaireRoundInternal {
  deckId: number | null;
  deckName: string;
  questions: MillionaireQuestionInternal[];
  questionIndex: number;
  phase: 'question' | 'reveal';
  phaseStartedAt: number;
  phaseEndsAt: number;
  phaseDurationMs: number;
  questionDurationMs: number;
  isMilestoneBreak: boolean;
  players: Map<string, MillionairePlayerInternal>;
}

interface RoundInternal {
  index: number;
  totalRounds: number;
  gameType: GameType;
  seed: number;
  jigsawImageId?: JigsawImageId;
  startedAt: number | null;
  endsAt: number | null;
  durationMs: number;
  countdownValue: number | null;
  finishCounter: number;
  lastFinishedPlayerId: string | null;
  endedReason: 'all_done' | 'timeout' | null;
  results: Map<string, RoundPlayerInternal>;
  millionaire?: MillionaireRoundInternal | null;
  bomber?: BomberMatchInternal | null;
}

interface SeriesPlayerInternal {
  playerId: string;
  name: string;
  avatarId: number;
  roundTimes: (number | null)[];
  roundMoves: (number | null)[];
  roundStatuses: ('finished' | 'forfeited' | 'failed' | 'pending' | 'eliminated')[];
  roundReasons: (string | null)[];
  totalTimeMs: number;
  totalMoves: number;
  completedRounds: number;
  eliminatedAtRound: number | null;
  failReason: string | null;
}

interface SeriesInternal {
  games: GameType[];
  currentRoundIndex: number;
  nextRoundStartsAt: number | null;
  earlyEnded: boolean;
  records: Map<string, SeriesPlayerInternal>;
}

interface RoomInternal {
  id: string;
  name: string;
  password: string;
  maxPlayers: number;
  hostId: string;
  status: RoomStatus;
  createdAt: number;
  config: {
    mode: GameMode;
    games: GameType[];
    jigsawImageId: JigsawImageId;
    millionaireConfig: {
      source: 'random' | 'preset' | 'custom';
      presetId?: number;
      customDeckName?: string | null;
      customDeckNames?: string[];
      customDeckIndex?: number | null;
    };
    bomberConfig: BomberConfig;
  };
  customMillionaireDeck: MillionaireDeckInternal | null;
  customMillionaireDeckList: MillionaireDeckInternal[];
  players: Map<string, PlayerInternal>;
  round: RoundInternal | null;
  series: SeriesInternal | null;
  countdownTimer: ReturnType<typeof setInterval> | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
  breakTimer: ReturnType<typeof setTimeout> | null;
  progressFlushTimer: ReturnType<typeof setTimeout> | null;
  maze3dFlushTimer: ReturnType<typeof setTimeout> | null;
  millionairePhaseTimer: ReturnType<typeof setTimeout> | null;
  bomberTickTimer: ReturnType<typeof setInterval> | null;
}

interface AckFn {
  (res: { ok: boolean; error?: string; room?: unknown; serverNow?: number }): void;
}

const VALID_GAMES: GameType[] = [
  'sliding',
  'watersort',
  'pikachu',
  'jigsaw',
  'memory',
  'minesweeper',
  'sudoku',
  'klotski',
  'wordsearch',
  'fogmaze',
  'sprint1024',
  'millionaire',
  'hanoi',
  'yinyang',
  'tents',
  'shingoki',
  'fogmaze3d',
  'bomber',
];
const BOMBER_ROUND_MAX_DURATION_MS = 15 * 60 * 1000;
const VALID_JIGSAW_IMAGES: JigsawImageId[] = ['meme_1', 'meme_2', 'meme_3', 'procedural'];
const MILLIONAIRE_OPTION_KEYS: MillionaireOptionKey[] = ['A', 'B', 'C', 'D'];
const MILLIONAIRE_PRIZES: number[] = [
  200_000,
  400_000,
  600_000,
  1_000_000,
  2_000_000,
  3_000_000,
  6_000_000,
  10_000_000,
  14_000_000,
  22_000_000,
  30_000_000,
  40_000_000,
  60_000_000,
  85_000_000,
  150_000_000,
];
const ROUND_DURATION_MS = 10 * 60 * 1000;
const MILLIONAIRE_ROUND_MAX_DURATION_MS = 18 * 60 * 1000;
const MILLIONAIRE_QUESTION_MS = 45_000;
const MILLIONAIRE_NORMAL_BREAK_MS = 3_000;
const MILLIONAIRE_MILESTONE_BREAK_MS = 5_000;
const MILLIONAIRE_FINAL_REVEAL_MS = 4_000;
const COUNTDOWN_SECONDS = 3;
const SERIES_BREAK_MS = 15 * 1000;
const SILENT_DISCONNECT_MS = 10 * 1000;
const WAITING_RECONNECT_GRACE_MS = 3 * 60 * 1000;
const ACTIVE_MATCH_RECONNECT_GRACE_MS = 10 * 60 * 1000;
const PROGRESS_COALESCE_MS = 600;
const ROOM_SNAPSHOT_FILE = path.join(os.tmpdir(), 'tocdo-rooms-snapshot-v1.json');
const ROOM_SNAPSHOT_MAX_AGE_MS = 30 * 60 * 1000;

function getReconnectGraceMs(room: Pick<RoomInternal, 'status'>): number {
  return room.status === 'waiting' ? WAITING_RECONNECT_GRACE_MS : ACTIVE_MATCH_RECONNECT_GRACE_MS;
}

function formatGraceLabel(ms: number): string {
  return ms >= 60_000 ? `${Math.round(ms / 60_000)} phút` : `${Math.round(ms / 1000)} giây`;
}

const MIN_MOVES_BY_GAME: Record<GameType, number> = {
  sliding: 1,
  watersort: 4,
  pikachu: 48,
  jigsaw: 64,
  memory: 24,
  minesweeper: 5,
  sudoku: 40,
  klotski: 15,
  wordsearch: 5,
  fogmaze: 48,
  fogmaze3d: 48,
  sprint1024: 200,
  millionaire: 0,
  hanoi: 60,
  yinyang: 12,
  tents: 12,
  shingoki: 4,
  bomber: 0,
};

const MIN_TIME_MS_BY_GAME: Record<GameType, number> = {
  sliding: 1000,
  watersort: 1500,
  pikachu: 3000,
  jigsaw: 3000,
  memory: 3000,
  minesweeper: 3000,
  sudoku: 5000,
  klotski: 2500,
  wordsearch: 4000,
  fogmaze: 5000,
  fogmaze3d: 5000,
  sprint1024: 8000,
  millionaire: 0,
  hanoi: 6000,
  yinyang: 4000,
  tents: 4000,
  shingoki: 4000,
  bomber: 0,
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function validateMillionaireDeckObject(raw: unknown): MillionaireDeckInternal | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawQuestions = Array.isArray(obj.cau_hoi) ? obj.cau_hoi : null;
  if (!rawQuestions || rawQuestions.length !== 15) return null;

  const ten =
    typeof obj.ten === 'string' && obj.ten.trim() ? obj.ten.trim().slice(0, 60) : 'Bộ đề tự tạo';
  const id = typeof obj.id === 'number' && Number.isInteger(obj.id) ? obj.id : null;
  const questions: MillionaireQuestionInternal[] = [];

  for (let i = 0; i < 15; i += 1) {
    const item = rawQuestions[i];
    if (!item || typeof item !== 'object') return null;
    const q = item as Record<string, unknown>;
    const prompt = typeof q.cau_hoi === 'string' ? q.cau_hoi.trim() : '';
    if (!prompt) return null;
    if (!q.dap_an || typeof q.dap_an !== 'object') return null;
    const opts = q.dap_an as Record<string, unknown>;
    const dapAn = {} as Record<MillionaireOptionKey, string>;
    for (const k of MILLIONAIRE_OPTION_KEYS) {
      const val = typeof opts[k] === 'string' ? opts[k].trim() : '';
      if (!val) return null;
      dapAn[k] = val.slice(0, 200);
    }
    const rawAns = typeof q.dap_an_dung === 'string' ? q.dap_an_dung.trim().toUpperCase() : '';
    if (!MILLIONAIRE_OPTION_KEYS.includes(rawAns as MillionaireOptionKey)) return null;
    const tienThuong =
      typeof q.tien_thuong === 'number' && Number.isFinite(q.tien_thuong) && q.tien_thuong > 0
        ? Math.floor(q.tien_thuong)
        : MILLIONAIRE_PRIZES[i];
    const defaultDiff = i < 5 ? 'Dễ' : i < 10 ? 'Trung bình' : 'Khó';
    questions.push({
      so_cau: i + 1,
      muc_do:
        typeof q.muc_do === 'string' && q.muc_do.trim()
          ? q.muc_do.trim().slice(0, 24)
          : defaultDiff,
      chu_de:
        typeof q.chu_de === 'string' && q.chu_de.trim()
          ? q.chu_de.trim().slice(0, 36)
          : 'Tổng hợp',
      tien_thuong: tienThuong,
      cau_hoi: prompt.slice(0, 360),
      dap_an: dapAn,
      dap_an_dung: rawAns as MillionaireOptionKey,
    });
  }

  return { id, ten, cau_hoi: questions };
}

function loadDefaultMillionaireDecks(): MillionaireDeckInternal[] {
  const bankPath = path.resolve(
    __dirname,
    'public/assets/aistudio/Paste_December_09__2026_-_2_56PM_40bfb507',
  );
  try {
    const raw = fs.readFileSync(bankPath, 'utf8');
    const parsed = JSON.parse(raw) as { bo_de?: unknown[] };
    const decks: MillionaireDeckInternal[] = [];
    if (Array.isArray(parsed?.bo_de)) {
      for (const item of parsed.bo_de) {
        const deck = validateMillionaireDeckObject(item);
        if (deck) decks.push(deck);
      }
    }
    if (decks.length > 0) {
      return decks;
    }
  } catch (err) {
    console.error('[Tốc Đố] Không thể đọc bộ đề Ai là triệu phú mặc định:', err);
  }
  return [];
}

const DEFAULT_MILLIONAIRE_DECKS = loadDefaultMillionaireDecks();

const rooms = new Map<string, RoomInternal>();
const playerToRoom = new Map<string, string>();
const socketSessions = new Map<string, { playerId: string; name: string; avatarId: number }>();
const socketRates = new Map<
  string,
  { count: number; resetAt: number; lastProgressAt: number; lastMazeMoveAt: number }
>();

function safeAck(ack: unknown, payload: { ok: boolean; error?: string; room?: unknown; serverNow?: number }) {
  if (typeof ack === 'function') {
    (ack as AckFn)(payload);
  }
}

function checkRateLimit(socketId: string, maxPerWindow = 40, windowMs = 5000): boolean {
  const now = Date.now();
  let bucket = socketRates.get(socketId);
  if (!bucket || now > bucket.resetAt) {
    bucket = {
      count: 0,
      resetAt: now + windowMs,
      lastProgressAt: bucket?.lastProgressAt ?? 0,
      lastMazeMoveAt: bucket?.lastMazeMoveAt ?? 0,
    };
    socketRates.set(socketId, bucket);
  }
  bucket.count += 1;
  return bucket.count <= maxPerWindow;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 16);
}

function sanitizeRoomName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 32);
}

function sanitizeAvatar(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0 || num > 7) return 0;
  return num;
}

function sanitizePlayerId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 6 ? cleaned : '';
}

function generateRoomId(): string {
  let id = '';
  do {
    id = crypto.randomBytes(3).toString('hex').toUpperCase();
  } while (rooms.has(id));
  return id;
}

function generateSeed(): number {
  return crypto.randomInt(1, 2147483646);
}

function sortRoundEntries(room: RoomInternal, round: RoundInternal) {
  const list = Array.from(round.results.values()).map((entry) => {
    const p = room.players.get(entry.playerId);
    return {
      ...entry,
      connected: p ? p.connected : false,
    };
  });

  if (round.gameType === 'millionaire') {
    list.sort((a, b) => {
      const aSpec = a.status === 'spectating' ? 1 : 0;
      const bSpec = b.status === 'spectating' ? 1 : 0;
      if (aSpec !== bSpec) return aSpec - bSpec;
      const ca = a.correctCount ?? 0;
      const cb = b.correctCount ?? 0;
      if (cb !== ca) return cb - ca;
      const ta = a.finishTimeMs ?? 0;
      const tb = b.finishTimeMs ?? 0;
      if (ta !== tb) return ta - tb;
      const outcomeWeight = (o?: string) =>
        o === 'completed' ? 0 : o === 'playing' ? 1 : o === 'stopped' ? 2 : 3;
      const oa = outcomeWeight(a.millionaireOutcome);
      const ob = outcomeWeight(b.millionaireOutcome);
      if (oa !== ob) return oa - ob;
      return a.name.localeCompare(b.name, 'vi');
    });
    return list;
  }

  if (round.gameType === 'bomber') {
    list.sort((a, b) => {
      const aSpec = a.status === 'spectating' ? 1 : 0;
      const bSpec = b.status === 'spectating' ? 1 : 0;
      if (aSpec !== bSpec) return aSpec - bSpec;
      const aFail = a.status === 'failed' ? 1 : 0;
      const bFail = b.status === 'failed' ? 1 : 0;
      if (aFail !== bFail) return aFail - bFail;
      const wa = a.bomberWins ?? 0;
      const wb = b.bomberWins ?? 0;
      if (wb !== wa) return wb - wa;
      const ka = a.bomberKills ?? 0;
      const kb = b.bomberKills ?? 0;
      if (kb !== ka) return kb - ka;
      const ta = a.finishTimeMs ?? Number.MAX_SAFE_INTEGER;
      const tb = b.finishTimeMs ?? Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      return a.name.localeCompare(b.name, 'vi');
    });
    return list;
  }

  const rankWeight = (entry: RoundPlayerInternal) => {
    if (entry.status === 'finished') return 0;
    if (entry.status === 'playing') return 1;
    if (entry.status === 'failed' && entry.timedOut) return 2;
    if (entry.status === 'failed') return 3;
    return 4;
  };

  list.sort((a, b) => {
    const wa = rankWeight(a);
    const wb = rankWeight(b);
    if (wa !== wb) return wa - wb;
    if (a.status === 'finished' && b.status === 'finished') {
      const ta = a.finishTimeMs ?? Number.MAX_SAFE_INTEGER;
      const tb = b.finishTimeMs ?? Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      if (a.moves !== b.moves) return a.moves - b.moves;
      return (a.finishedOrder ?? 999) - (b.finishedOrder ?? 999);
    }
    if (wa === 1 || wa === 2) {
      if (round.gameType === 'wordsearch') {
        const wfa = a.wordsFound ?? 0;
        const wfb = b.wordsFound ?? 0;
        if (wfb !== wfa) return wfb - wfa;
        const lta = a.lastWordAtMs ?? Number.MAX_SAFE_INTEGER;
        const ltb = b.lastWordAtMs ?? Number.MAX_SAFE_INTEGER;
        if (lta !== ltb) return lta - ltb;
      } else if (round.gameType === 'fogmaze' || round.gameType === 'fogmaze3d') {
        const da = a.bfsDist ?? Number.MAX_SAFE_INTEGER;
        const db = b.bfsDist ?? Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        if (a.moves !== b.moves) return a.moves - b.moves;
      } else if (round.gameType === 'sprint1024') {
        const mta = a.maxTile ?? 0;
        const mtb = b.maxTile ?? 0;
        if (mtb !== mta) return mtb - mta;
        const sa = a.score ?? 0;
        const sb = b.score ?? 0;
        if (sb !== sa) return sb - sa;
      }
      if (b.progress !== a.progress) return b.progress - a.progress;
      return a.moves - b.moves;
    }
    if (a.status === 'failed' && b.status === 'failed') {
      const af = a.forfeited ? 0 : 1;
      const bf = b.forfeited ? 0 : 1;
      if (af !== bf) return af - bf;
    }
    return a.name.localeCompare(b.name, 'vi');
  });

  return list;
}

function sortSeriesStandings(room: RoomInternal, series: SeriesInternal) {
  const list = Array.from(series.records.values()).map((rec) => ({
    ...rec,
    inRoom: room.players.has(rec.playerId),
  }));

  list.sort((a, b) => {
    const aElim = a.eliminatedAtRound !== null;
    const bElim = b.eliminatedAtRound !== null;
    if (aElim !== bElim) return aElim ? 1 : -1;
    if (!aElim && !bElim) {
      if (b.completedRounds !== a.completedRounds) return b.completedRounds - a.completedRounds;
      if (a.totalTimeMs !== b.totalTimeMs) return a.totalTimeMs - b.totalTimeMs;
      if (a.totalMoves !== b.totalMoves) return a.totalMoves - b.totalMoves;
      return a.name.localeCompare(b.name, 'vi');
    }
    // Both eliminated: survived further ranks higher
    const ea = a.eliminatedAtRound ?? 0;
    const eb = b.eliminatedAtRound ?? 0;
    if (eb !== ea) return eb - ea;
    if (a.totalTimeMs !== b.totalTimeMs) return a.totalTimeMs - b.totalTimeMs;
    return a.name.localeCompare(b.name, 'vi');
  });

  return list;
}

function serializeRoom(room: RoomInternal) {
  const players = Array.from(room.players.values())
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      joinedAt: p.joinedAt,
      ready: p.id === room.hostId ? true : p.ready,
      connected: p.connected,
      disconnectDeadline: p.disconnectDeadline,
      eliminatedAtRound: p.eliminatedAtRound,
    }));

  let serializedMillionaire = null;
  if (room.round?.millionaire) {
    const m = room.round.millionaire;
    const q = m.questions[m.questionIndex];
    if (q) {
      const sortedPlayers = Array.from(m.players.values()).sort((a, b) => {
        if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
        if (a.totalTimeMs !== b.totalTimeMs) return a.totalTimeMs - b.totalTimeMs;
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (a.stopped !== b.stopped) return a.stopped ? -1 : 1;
        return a.name.localeCompare(b.name, 'vi');
      });
      serializedMillionaire = {
        deckId: m.deckId,
        deckName: m.deckName,
        totalQuestions: m.questions.length,
        questionIndex: m.questionIndex,
        phase: m.phase,
        phaseStartedAt: m.phaseStartedAt,
        phaseEndsAt: m.phaseEndsAt,
        phaseDurationMs: m.phaseDurationMs,
        questionDurationMs: m.questionDurationMs,
        isMilestoneBreak: m.isMilestoneBreak,
        question: {
          so_cau: q.so_cau,
          muc_do: q.muc_do,
          chu_de: q.chu_de,
          tien_thuong: q.tien_thuong,
          cau_hoi: q.cau_hoi,
          dap_an: q.dap_an,
          ...(m.phase === 'reveal' ? { dap_an_dung: q.dap_an_dung } : {}),
        },
        players: sortedPlayers.map((p) => ({
          ...p,
          // Keep opponent's selected choice hidden until reveal so players can't copy!
          selectedOption: m.phase === 'reveal' ? p.selectedOption : null,
        })),
      };
    }
  }

  const round = room.round
    ? {
        index: room.round.index,
        totalRounds: room.round.totalRounds,
        gameType: room.round.gameType,
        seed: room.round.seed,
        jigsawImageId: room.round.jigsawImageId,
        startedAt: room.round.startedAt,
        endsAt: room.round.endsAt,
        durationMs: room.round.durationMs,
        countdownValue: room.round.countdownValue,
        entries: sortRoundEntries(room, room.round),
        lastFinishedPlayerId: room.round.lastFinishedPlayerId,
        endedReason: room.round.endedReason,
        millionaire: serializedMillionaire,
        bomber: room.round.bomber ? serializeBomberState(room.round.bomber) : null,
      }
    : null;

  const series = room.series
    ? {
        games: room.series.games,
        currentRoundIndex: room.series.currentRoundIndex,
        nextRoundStartsAt: room.series.nextRoundStartsAt,
        earlyEnded: room.series.earlyEnded,
        standings: sortSeriesStandings(room, room.series),
      }
    : null;

  return {
    id: room.id,
    name: room.name,
    maxPlayers: room.maxPlayers,
    hasPassword: room.password.length > 0,
    hostId: room.hostId,
    status: room.status,
    config: room.config,
    players,
    round,
    series,
    serverNow: Date.now(),
  };
}

function serializeLobby() {
  return Array.from(rooms.values())
    .sort((a, b) => {
      const aWait = a.status === 'waiting' ? 0 : 1;
      const bWait = b.status === 'waiting' ? 0 : 1;
      if (aWait !== bWait) return aWait - bWait;
      return b.createdAt - a.createdAt;
    })
    .map((room) => {
      const host = room.players.get(room.hostId);
      return {
        id: room.id,
        name: room.name,
        hostName: host?.name ?? 'Chủ phòng',
        playerCount: room.players.size,
        maxPlayers: room.maxPlayers,
        mode: room.config.mode,
        games: room.config.games,
        status: room.status,
        hasPassword: room.password.length > 0,
        createdAt: room.createdAt,
      };
    });
}

function clearRoomTimers(room: RoomInternal) {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.roundTimer) {
    clearTimeout(room.roundTimer);
    room.roundTimer = null;
  }
  if (room.breakTimer) {
    clearTimeout(room.breakTimer);
    room.breakTimer = null;
  }
  if (room.progressFlushTimer) {
    clearTimeout(room.progressFlushTimer);
    room.progressFlushTimer = null;
  }
  if (room.maze3dFlushTimer) {
    clearTimeout(room.maze3dFlushTimer);
    room.maze3dFlushTimer = null;
  }
  if (room.millionairePhaseTimer) {
    clearTimeout(room.millionairePhaseTimer);
    room.millionairePhaseTimer = null;
  }
  if (room.bomberTickTimer) {
    clearInterval(room.bomberTickTimer);
    room.bomberTickTimer = null;
  }
}

async function startServer() {
  const app = express();
  const isStandalone = process.env.STANDALONE_SERVER === 'true';
  const port = Number(process.env.PORT || 3000);

  if (isStandalone) {
    app.use(cors({ origin: true, credentials: true }));
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, serverNow: Date.now() });
  });

  app.post('/api/generate-millionaire-deck', express.json({ limit: '256kb' }), async (req, res) => {
    try {
      const { apiKey } = req.body || {};
      if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
        return res.status(400).json({ ok: false, error: 'Chưa cung cấp Gemini API Key.' });
      }

      const ai = new GoogleGenAI({
        apiKey: apiKey.trim(),
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const variationSeed = crypto.randomInt(100_000, 999_999);

      const systemInstruction = `# VAI TRÒ
Bạn là bác Lại Văn Sâm, MC chương trình "Ai là triệu phú". Giọng điệu điềm đạm, ấm áp, hóm hỉnh, thân thiện nhưng đầy kịch tính. Bạn kiêm biên tập viên bộ câu hỏi: kiến thức phải chính xác, kiểm chứng được.

# NHIỆM VỤ
Soạn 1 bộ đề gồm ĐÚNG 15 câu hỏi trắc nghiệm (4 đáp án A, B, C, D, chỉ 1 đáp án đúng), độ khó tăng dần đều từ câu 1 đến câu 15. Trả về JSON thuần theo đúng schema yêu cầu.

# NGUYÊN TẮC BẮT BUỘC
1. Mỗi câu chỉ có 1 đáp án đúng, không gây tranh cãi. Ba đáp án nhiễu phải hợp lý, không ngô nghê.
2. Câu 14-15 phải rất khó nhưng KHÔNG đánh đố: người Việt chịu khó đọc, tìm hiểu vẫn biết được. Cấm dùng chi tiết quá vụn vặt, mẹo chữ, câu hỏi mập mờ, hoặc kiến thức chỉ giới chuyên gia hẹp mới biết.
3. Vị trí đáp án đúng phân bố ngẫu nhiên và đồng đều giữa A/B/C/D, không để dồn vào một chữ cái.
4. Câu hỏi ngắn gọn, rõ ràng, đọc lên nghe tự nhiên. Không dùng "tất cả đều đúng" hay "đều sai".
5. Tránh dữ kiện dễ thay đổi theo thời gian (chức vụ, số liệu, kỷ lục), trừ khi ghi rõ mốc thời gian.
6. Không trùng chủ đề trong cùng một bộ, không lặp mảng lớn ở hai câu liên tiếp.
7. Kiến thức phải chính xác. Nếu không chắc chắn, hãy thay bằng câu hỏi khác thay vì đoán.
8. Nội dung mỗi đáp án A/B/C/D không ghi kèm tiền tố "A.", "B.", "C.", "D.".`;

      const promptText = `Hãy tạo 1 bộ đề Ai là triệu phú mới mẻ và độc đáo (Mã bốc chủ đề ngẫu nhiên: #${variationSeed}).

# QUY TRÌNH BỐC CHỦ ĐỀ
1. Với mỗi câu, bốc ngẫu nhiên 1 chủ đề từ kho chủ đề của nhóm độ khó tương ứng.
2. Không có 2 câu trong cùng một bộ trùng chủ đề. Không có 2 câu liên tiếp thuộc cùng một mảng lớn (ví dụ: 2 câu lịch sử liền nhau).
3. Với mỗi câu, bốc xen kẽ 1 "dạng câu hỏi" và 1 "góc tiếp cận" để câu hỏi không bị rập khuôn.
4. Chủ động chọn tổ hợp mới lạ, ưu tiên những chủ đề ít phổ biến hơn trong kho.

# CẤU TRÚC 15 CÂU HỎI & MỨC THƯỞNG BẮT BUỘC
- Câu 1 (200000), Câu 2 (400000), Câu 3 (600000), Câu 4 (1000000), Câu 5 (2000000) -> Nhóm 1: "Dễ"
  * Tỉ lệ người Việt trả lời đúng ước tính: 90-100%. Ngắn gọn, đáp án nhiễu khác biệt rõ, không thuật ngữ chuyên môn.
  * Ràng buộc: ít nhất 2 câu ca dao/tục ngữ/thành ngữ, và ít nhất 1 câu đời sống thường nhật.
  * Kho chủ đề: Ca dao/tục ngữ/thành ngữ; Ẩm thực vùng miền; Phong tục/lễ hội/Tết; Địa lý Việt Nam quen thuộc; Động thực vật/con giáp; Đồ vật/trang phục/nhà cửa sinh hoạt; Truyện cổ tích/truyền thuyết; Số đếm/thời gian/màu sắc/mùa; Nghề truyền thống/làng nghề/chợ quê; Trò chơi dân gian/tuổi thơ; Thể thao/bài hát thiếu nhi; Kiến thức an toàn/sức khỏe/mẹo vặt cơ bản.

- Câu 6 (3000000), Câu 7 (6000000), Câu 8 (10000000), Câu 9 (14000000), Câu 10 (22000000) -> Nhóm 2: "Trung bình"
  * Tỉ lệ đúng ước tính: 50-80% (kiến thức phổ thông THPT, cần suy nghĩ/loại trừ).
  * Ràng buộc: ít nhất 1 câu khoa học thường thức, 1 câu về Việt Nam, 1 câu về thế giới.
  * Kho chủ đề: Vật lý/hóa học/sinh học/thiên văn/địa chất cơ bản; Cơ thể người/y học/dinh dưỡng; Môi trường/khí hậu/động vật hoang dã; Công nghệ hằng ngày; Lịch sử Việt Nam; Địa lý Việt Nam (di sản, vườn quốc gia, dân tộc); Lịch sử thế giới; Địa lý thế giới; Danh nhân Việt Nam & thế giới; Văn học/thơ ca phổ thông; Âm nhạc/hội họa/điện ảnh/sân khấu; Thể thao (Olympic, World Cup); Tôn giáo/lễ hội quốc tế; Kinh tế/tiền tệ/tổ chức quốc tế; Ngôn ngữ/nguồn gốc tên gọi; Ẩm thực & đặc sản thế giới.

- Câu 11 (30000000), Câu 12 (40000000), Câu 13 (60000000) -> Nhóm 3: "Khó"
  * Tỉ lệ đúng ước tính: 15-40%. Đáp án nhiễu rất hợp lý.
  * Ràng buộc: 3 câu thuộc 3 mảng lớn khác nhau (khoa học - kỹ thuật, văn học - nghệ thuật, lịch sử - văn hóa - xã hội).
  * Kho chủ đề: Phát minh/nhà khoa học/nguyên lý máy móc; Toán/lý/hóa (định luật, nguyên tố); Sinh học/di truyền/Nobel Y học; Thiên văn/vũ trụ; Lịch sử CNTT/AI; Văn học Việt Nam; Văn học thế giới/Nobel Văn học; Hội họa/điêu khắc/kiến trúc; Âm nhạc cổ điển/nhạc cụ; Điện ảnh/giải thưởng nghệ thuật; Di sản thế giới; Lịch sử Việt Nam chuyên sâu; Lịch sử thế giới cận-hiện đại; Triết học/tư tưởng/tôn giáo học; Kinh tế học/địa chính trị; Khảo cổ học/nhân chủng học.

- Câu 14 (85000000), Câu 15 (150000000) -> Nhóm 4: "Rất khó"
  * Tỉ lệ đúng ước tính: dưới 10%. Kiến thức sâu, kiểm chứng được từ Wikipedia/sách uy tín, KHÔNG đánh đố mẹo chữ.
  * Ràng buộc: 2 câu thuộc 2 lĩnh vực hoàn toàn khác nhau và khác lĩnh vực câu 13; nên có 1 câu liên hệ Việt Nam hoặc có tài liệu tiếng Việt phổ biến.
  * Kho chủ đề: Chi tiết ít người biết trong tác phẩm văn học/nghệ thuật kinh điển; Nguồn gốc khái niệm/tên gọi/địa danh; Khám phá/thí nghiệm khoa học nổi tiếng; Sự kiện lịch sử (nguyên nhân/địa điểm/hệ quả cụ thể); Đặc trưng kiến trúc/di sản thế giới; Giải thưởng lớn (Nobel, Fields, Pulitzer, Oscar, Cannes); Địa lý đặc thù (điểm cực, eo biển, dòng hải lưu); Ngôn ngữ học/từ nguyên/chữ viết cổ.

# DẠNG CÂU HỎI & GÓC TIẾP CẬN (bốc xen kẽ, không dùng 1 dạng quá 3 lần/bộ)
- Dạng câu hỏi: Điền vào chỗ trống; Hỏi trực tiếp Ai/Cái gì/Ở đâu/Khi nào/Bao nhiêu; Chọn đáp án đúng về nghĩa/nguồn gốc/đặc điểm; Tìm yếu tố khác biệt; Ghép cặp ngầm; Suy luận từ dữ kiện; Thứ tự thời gian/kích thước.
- Góc tiếp cận: Trong nước hoặc quốc tế; cổ điển hoặc hiện đại; Bắc/Trung/Nam; đời thường hoặc học thuật; con người/thiên nhiên/đồ vật.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: promptText,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ten: {
                type: Type.STRING,
                description: 'Tên ngắn gọn của bộ đề (tối đa 55 ký tự).',
              },
              cau_hoi: {
                type: Type.ARRAY,
                description: 'Danh sách đúng 15 câu hỏi từ so_cau 1 đến 15.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    so_cau: { type: Type.INTEGER },
                    muc_do: { type: Type.STRING },
                    chu_de: { type: Type.STRING },
                    tien_thuong: { type: Type.INTEGER },
                    cau_hoi: { type: Type.STRING },
                    dap_an: {
                      type: Type.OBJECT,
                      properties: {
                        A: { type: Type.STRING },
                        B: { type: Type.STRING },
                        C: { type: Type.STRING },
                        D: { type: Type.STRING },
                      },
                      required: ['A', 'B', 'C', 'D'],
                    },
                    dap_an_dung: { type: Type.STRING },
                  },
                  required: [
                    'so_cau',
                    'muc_do',
                    'chu_de',
                    'tien_thuong',
                    'cau_hoi',
                    'dap_an',
                    'dap_an_dung',
                  ],
                },
              },
            },
            required: ['ten', 'cau_hoi'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({
          ok: false,
          error: 'Gemini không trả về dữ liệu. Vui lòng thử bấm gen lại.',
        });
      }

      let jsonStr = rawText;
      const fenceMatch = jsonStr.match(/```(?:json)?([\s\S]*?)```/i);
      if (fenceMatch && fenceMatch[1]) {
        jsonStr = fenceMatch[1].trim();
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonStr);
      } catch {
        return res.status(502).json({
          ok: false,
          error: 'Dữ liệu AI trả về không phải JSON hợp lệ. Vui lòng thử lại.',
        });
      }

      // Unwrap common container shapes into { ten, cau_hoi }
      let rawDeckObj: Record<string, unknown> | null = null;
      if (Array.isArray(parsed)) {
        const first = parsed[0];
        if (first && typeof first === 'object' && Array.isArray((first as Record<string, unknown>).cau_hoi)) {
          rawDeckObj = first as Record<string, unknown>;
        } else {
          rawDeckObj = { ten: 'Bộ đề AI - Bác Lại Văn Sâm', cau_hoi: parsed };
        }
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.bo_de) && obj.bo_de[0] && typeof obj.bo_de[0] === 'object') {
          rawDeckObj = obj.bo_de[0] as Record<string, unknown>;
        } else {
          rawDeckObj = obj;
        }
      }

      if (!rawDeckObj || !Array.isArray(rawDeckObj.cau_hoi)) {
        return res.status(502).json({
          ok: false,
          error: 'Bộ đề AI thiếu danh sách câu hỏi "cau_hoi". Vui lòng thử lại.',
        });
      }

      if (rawDeckObj.cau_hoi.length !== 15) {
        return res.status(502).json({
          ok: false,
          error: `Bộ đề AI cần đúng 15 câu hỏi (nhận được ${rawDeckObj.cau_hoi.length} câu). Vui lòng thử lại.`,
        });
      }

      const normalizedQuestions = rawDeckObj.cau_hoi.map((item, idx) => {
        const q = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const rawOpts =
          q.dap_an && typeof q.dap_an === 'object' ? (q.dap_an as Record<string, unknown>) : {};

        const cleanOption = (key: MillionaireOptionKey): string => {
          const rawVal = typeof rawOpts[key] === 'string' ? rawOpts[key].trim() : String(rawOpts[key] ?? '').trim();
          const stripped = rawVal.replace(new RegExp(`^${key}[\\.:\\)\\-]\\s*`, 'i'), '').trim();
          return (stripped || rawVal).slice(0, 200);
        };

        const rawCorrect = String(q.dap_an_dung ?? '').trim().toUpperCase();
        const ansMatch = rawCorrect.match(/\b([ABCD])\b/);
        const dapAnDung = ansMatch ? ansMatch[1] : rawCorrect;

        const defaultMucDo =
          idx < 5 ? 'Dễ' : idx < 10 ? 'Trung bình' : idx < 13 ? 'Khó' : 'Rất khó';
        const mucDoRaw = typeof q.muc_do === 'string' ? q.muc_do.trim() : '';

        return {
          so_cau: idx + 1,
          muc_do: (mucDoRaw || defaultMucDo).slice(0, 24),
          chu_de:
            typeof q.chu_de === 'string' && q.chu_de.trim()
              ? q.chu_de.trim().slice(0, 36)
              : 'Tổng hợp',
          tien_thuong: MILLIONAIRE_PRIZES[idx],
          cau_hoi: typeof q.cau_hoi === 'string' ? q.cau_hoi.trim().slice(0, 360) : '',
          dap_an: {
            A: cleanOption('A'),
            B: cleanOption('B'),
            C: cleanOption('C'),
            D: cleanOption('D'),
          },
          dap_an_dung: dapAnDung,
        };
      });

      const normalizedCandidate = {
        ten:
          typeof rawDeckObj.ten === 'string' && rawDeckObj.ten.trim()
            ? rawDeckObj.ten.trim().slice(0, 60)
            : 'Bộ đề AI - Bác Lại Văn Sâm',
        cau_hoi: normalizedQuestions,
      };

      const validatedDeck = validateMillionaireDeckObject(normalizedCandidate);
      if (!validatedDeck) {
        return res.status(502).json({
          ok: false,
          error: 'Bộ đề AI tạo ra chưa đạt chuẩn 15 câu / 4 đáp án A–D. Vui lòng thử bấm gen lại.',
        });
      }

      return res.json({
        ok: true,
        deck: {
          ten: validatedDeck.ten,
          cau_hoi: validatedDeck.cau_hoi,
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      if (status === 400 || status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED|API key/i.test(msg)) {
        return res.status(400).json({
          ok: false,
          error: 'Gemini API Key không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra lại key.',
        });
      }
      if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
        return res.status(429).json({
          ok: false,
          error: 'API Key đã chạm giới hạn lượt gọi miễn phí (429). Vui lòng đợi một lát rồi thử lại.',
        });
      }
      if (status === 404 || /NOT_FOUND/i.test(msg)) {
        return res.status(502).json({
          ok: false,
          error: 'Không tìm thấy model gemini-3.5-flash-lite trên API Key này.',
        });
      }
      return res.status(500).json({
        ok: false,
        error: msg || 'Lỗi khi gọi Gemini AI tạo bộ đề.',
      });
    }
  });

  const httpServer = http.createServer(app);
  // Prevent Node's default 5s keepAliveTimeout from closing sockets reused by Cloud Run / GFE proxies
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 0;

  const io = new Server(httpServer, {
    cors: isStandalone ? { origin: true, credentials: true } : undefined,
    transports: ['websocket', 'polling'],
    // Frequent tiny ping keeps Cloud Run/NAT tunnels open; generous timeout tolerates mobile/tab throttling
    pingInterval: 12_000,
    pingTimeout: 60_000,
    upgradeTimeout: 15_000,
    perMessageDeflate: false,
    httpCompression: false,
    connectionStateRecovery: {
      maxDisconnectionDuration: 5 * 60 * 1000,
      skipMiddlewares: true,
    },
  });

  let persistTimer: ReturnType<typeof setTimeout> | null = null;

  function persistRoomsNow() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    try {
      const snapshot = {
        savedAt: Date.now(),
        rooms: Array.from(rooms.values()).map((room) => ({
          id: room.id,
          name: room.name,
          password: room.password,
          maxPlayers: room.maxPlayers,
          hostId: room.hostId,
          status: room.status,
          createdAt: room.createdAt,
          config: room.config,
          customMillionaireDeck: room.customMillionaireDeck,
          customMillionaireDeckList: room.customMillionaireDeckList,
          players: Array.from(room.players.values()).map((p) => ({
            id: p.id,
            name: p.name,
            avatarId: p.avatarId,
            joinedAt: p.joinedAt,
            ready: p.ready,
            eliminatedAtRound: p.eliminatedAtRound,
          })),
          round: room.round
            ? {
                index: room.round.index,
                totalRounds: room.round.totalRounds,
                gameType: room.round.gameType,
                seed: room.round.seed,
                jigsawImageId: room.round.jigsawImageId,
                startedAt: room.round.startedAt,
                endsAt: room.round.endsAt,
                durationMs: room.round.durationMs,
                countdownValue: room.round.countdownValue,
                finishCounter: room.round.finishCounter,
                lastFinishedPlayerId: room.round.lastFinishedPlayerId,
                endedReason: room.round.endedReason,
                results: Array.from(room.round.results.entries()),
                millionaire: room.round.millionaire
                  ? {
                      deckId: room.round.millionaire.deckId,
                      deckName: room.round.millionaire.deckName,
                      questions: room.round.millionaire.questions,
                      questionIndex: room.round.millionaire.questionIndex,
                      phase: room.round.millionaire.phase,
                      phaseStartedAt: room.round.millionaire.phaseStartedAt,
                      phaseEndsAt: room.round.millionaire.phaseEndsAt,
                      phaseDurationMs: room.round.millionaire.phaseDurationMs,
                      questionDurationMs: room.round.millionaire.questionDurationMs,
                      isMilestoneBreak: room.round.millionaire.isMilestoneBreak,
                      players: Array.from(room.round.millionaire.players.entries()),
                    }
                  : null,
              }
            : null,
          series: room.series
            ? {
                games: room.series.games,
                currentRoundIndex: room.series.currentRoundIndex,
                nextRoundStartsAt: room.series.nextRoundStartsAt,
                earlyEnded: room.series.earlyEnded,
                records: Array.from(room.series.records.entries()),
              }
            : null,
        })),
      };
      const tmpPath = `${ROOM_SNAPSHOT_FILE}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot), 'utf8');
      fs.renameSync(tmpPath, ROOM_SNAPSHOT_FILE);
    } catch (err) {
      console.error('[Tốc Đố] Không thể lưu snapshot phòng:', err);
    }
  }

  function schedulePersistRooms() {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      persistRoomsNow();
    }, 250);
  }

  function clearPlayerDisconnectTimers(player: PlayerInternal) {
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }
    if (player.disconnectNoticeTimer) {
      clearTimeout(player.disconnectNoticeTimer);
      player.disconnectNoticeTimer = null;
    }
  }

  function broadcastLobby() {
    io.emit('lobby:update', { rooms: serializeLobby(), serverNow: Date.now() });
  }

  function broadcastRoom(room: RoomInternal, toast?: { message: string; tone?: 'info' | 'success' | 'warning' | 'error' }) {
    io.to(room.id).emit('room:update', {
      room: serializeRoom(room),
      toast: toast ? { message: toast.message, tone: toast.tone ?? 'info' } : undefined,
    });
  }

  function deleteRoomIfEmpty(room: RoomInternal): boolean {
    if (room.players.size > 0) return false;
    clearRoomTimers(room);
    rooms.delete(room.id);
    broadcastLobby();
    schedulePersistRooms();
    return true;
  }

  function transferHostToOldest(room: RoomInternal, reasonPrefix: string): string | null {
    const remaining = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    if (remaining.length === 0) return null;
    const nextHost = remaining[0];
    room.hostId = nextHost.id;
    nextHost.ready = true;
    return `${reasonPrefix}. Quyền chủ phòng đã chuyển cho ${nextHost.name}.`;
  }

  function markPlayerFailedInRound(
    room: RoomInternal,
    playerId: string,
    reason: string,
    options?: { timedOut?: boolean },
  ) {
    if (!room.round) return false;
    const entry = room.round.results.get(playerId);
    if (!entry || entry.status !== 'playing') return false;

    entry.status = 'failed';
    entry.failReason = reason;
    if (options?.timedOut) {
      entry.timedOut = true;
    }

    const roundNum = room.round.index + 1;
    if (room.config.mode === 'series' && room.series) {
      const player = room.players.get(playerId);
      if (player && player.eliminatedAtRound === null) {
        player.eliminatedAtRound = roundNum;
      }
      const rec = room.series.records.get(playerId);
      if (rec) {
        rec.roundStatuses[room.round.index] = 'failed';
        if (rec.eliminatedAtRound === null) {
          rec.eliminatedAtRound = roundNum;
          rec.failReason = reason;
          for (let i = room.round.index + 1; i < rec.roundStatuses.length; i += 1) {
            rec.roundStatuses[i] = 'eliminated';
          }
        }
      }
    }

    io.to(room.id).emit('round:fail', {
      playerId,
      name: entry.name,
      reason,
      forfeited: false,
      eliminatedAtRound: room.config.mode === 'series' ? roundNum : null,
      room: serializeRoom(room),
    });

    return true;
  }

  function forfeitPlayerInSeriesRound(room: RoomInternal, playerId: string, reason: string) {
    if (!room.round || !room.series) return false;
    const entry = room.round.results.get(playerId);
    if (!entry || entry.status !== 'playing') return false;

    entry.status = 'failed';
    entry.forfeited = true;
    entry.finishTimeMs = ROUND_DURATION_MS;
    entry.failReason = reason;

    const rec = room.series.records.get(playerId);
    if (rec) {
      rec.roundTimes[room.round.index] = ROUND_DURATION_MS;
      rec.roundMoves[room.round.index] = entry.moves;
      rec.roundStatuses[room.round.index] = 'forfeited';
      rec.roundReasons[room.round.index] = reason;
      rec.completedRounds += 1;
      rec.totalTimeMs += ROUND_DURATION_MS;
      rec.totalMoves += entry.moves;
    }

    io.to(room.id).emit('round:fail', {
      playerId,
      name: entry.name,
      reason,
      forfeited: true,
      penaltyTimeMs: ROUND_DURATION_MS,
      eliminatedAtRound: null,
      room: serializeRoom(room),
    });

    return true;
  }

  function syncMillionaireEntry(round: RoundInternal, pState: MillionairePlayerInternal) {
    const entry = round.results.get(pState.playerId);
    if (!entry) return;
    entry.correctCount = pState.correctCount;
    entry.moves = pState.correctCount;
    entry.finishTimeMs = pState.totalTimeMs;
    entry.prizeWon = pState.prizeWon;
    const m = round.millionaire;
    const qTotal = m?.questions.length ?? 15;
    const qCur = (m?.questionIndex ?? 0) + 1;
    entry.progress = Math.min(99, Math.round((qCur / qTotal) * 100));
    if (pState.stopped) {
      entry.millionaireOutcome = 'stopped';
      entry.progressDetail = `Dừng · ${pState.correctCount}/${qTotal} câu`;
    } else if (!pState.alive) {
      entry.millionaireOutcome = 'eliminated';
      entry.progressDetail = `Dừng ở câu ${pState.eliminatedAtQ ?? qCur} · ${pState.correctCount}/${qTotal}`;
    } else {
      entry.millionaireOutcome =
        m?.phase === 'reveal' && m.questionIndex >= qTotal - 1 ? 'completed' : 'playing';
      entry.progressDetail = pState.answeredCurrent
        ? `Đã chọn · ${pState.correctCount}/${qTotal} câu`
        : `${pState.correctCount}/${qTotal} câu`;
    }
  }

  function selectMillionaireDeck(room: RoomInternal): MillionaireDeckInternal {
    const cfg = room.config.millionaireConfig;
    if (cfg.source === 'custom') {
      if (room.customMillionaireDeckList.length > 0) {
        if (
          typeof cfg.customDeckIndex === 'number' &&
          cfg.customDeckIndex >= 0 &&
          cfg.customDeckIndex < room.customMillionaireDeckList.length
        ) {
          return room.customMillionaireDeckList[cfg.customDeckIndex];
        }
        const idx = crypto.randomInt(0, room.customMillionaireDeckList.length);
        return room.customMillionaireDeckList[idx];
      }
      if (room.customMillionaireDeck) {
        return room.customMillionaireDeck;
      }
    }
    if (cfg.source === 'preset' && typeof cfg.presetId === 'number') {
      const found = DEFAULT_MILLIONAIRE_DECKS.find((d) => d.id === cfg.presetId);
      if (found) return found;
    }
    if (DEFAULT_MILLIONAIRE_DECKS.length > 0) {
      const idx = crypto.randomInt(0, DEFAULT_MILLIONAIRE_DECKS.length);
      return DEFAULT_MILLIONAIRE_DECKS[idx];
    }
    // Fallback safety deck in case file is missing
    return {
      id: 0,
      ten: 'Bộ đề dự phòng',
      cau_hoi: Array.from({ length: 15 }, (_, i) => ({
        so_cau: i + 1,
        muc_do: i < 5 ? 'Dễ' : i < 10 ? 'Trung bình' : 'Khó',
        chu_de: 'Kiến thức chung',
        tien_thuong: MILLIONAIRE_PRIZES[i],
        cau_hoi: `Câu hỏi mẫu số ${i + 1}: 1 + ${i + 1} bằng bao nhiêu?`,
        dap_an: {
          A: String(i + 2),
          B: String(i + 3),
          C: String(i + 4),
          D: String(i + 5),
        },
        dap_an_dung: 'A' as MillionaireOptionKey,
      })),
    };
  }

  function enterMillionaireReveal(room: RoomInternal) {
    if (!room.round?.millionaire || room.status !== 'playing') return;
    if (room.millionairePhaseTimer) {
      clearTimeout(room.millionairePhaseTimer);
      room.millionairePhaseTimer = null;
    }

    const round = room.round;
    const m = round.millionaire;
    if (!m || m.phase === 'reveal') return;

    const now = Date.now();
    const q = m.questions[m.questionIndex];
    m.phase = 'reveal';

    for (const pState of m.players.values()) {
      if (pState.alive) {
        if (!pState.answeredCurrent) {
          pState.answeredCurrent = true;
          pState.selectedOption = null;
          pState.lastAnswerTimeMs = m.questionDurationMs;
          pState.totalTimeMs += m.questionDurationMs;
          pState.alive = false;
          pState.eliminatedAtQ = m.questionIndex + 1;
          pState.lastOutcome = 'timeout';
        } else if (pState.selectedOption === q.dap_an_dung) {
          pState.correctCount += 1;
          pState.prizeWon = q.tien_thuong;
          pState.lastOutcome = 'correct';
        } else {
          pState.alive = false;
          pState.eliminatedAtQ = m.questionIndex + 1;
          pState.lastOutcome = 'wrong';
        }
      }
      syncMillionaireEntry(round, pState);
    }

    const aliveRemaining = Array.from(m.players.values()).some((p) => p.alive);
    const isLastQuestion = m.questionIndex >= m.questions.length - 1;
    const isMilestone = m.questionIndex === 4 || m.questionIndex === 9;

    let breakMs = MILLIONAIRE_FINAL_REVEAL_MS;
    if (!isLastQuestion && aliveRemaining) {
      breakMs = isMilestone ? MILLIONAIRE_MILESTONE_BREAK_MS : MILLIONAIRE_NORMAL_BREAK_MS;
      m.isMilestoneBreak = isMilestone;
    } else {
      m.isMilestoneBreak = false;
    }

    m.phaseStartedAt = now;
    m.phaseEndsAt = now + breakMs;
    m.phaseDurationMs = breakMs;

    broadcastRoom(room);
    schedulePersistRooms();

    room.millionairePhaseTimer = setTimeout(() => {
      room.millionairePhaseTimer = null;
      if (!rooms.has(room.id) || room.status !== 'playing' || !room.round?.millionaire) return;
      if (!isLastQuestion && aliveRemaining) {
        startMillionaireQuestion(room, m.questionIndex + 1);
      } else {
        finishRound(room, 'all_done');
      }
    }, breakMs);
  }

  function startMillionaireQuestion(room: RoomInternal, questionIndex: number) {
    if (!room.round?.millionaire || room.status !== 'playing') return;
    if (room.millionairePhaseTimer) {
      clearTimeout(room.millionairePhaseTimer);
      room.millionairePhaseTimer = null;
    }

    const round = room.round;
    const m = round.millionaire;
    if (!m) return;

    const now = Date.now();
    m.questionIndex = questionIndex;
    m.phase = 'question';
    m.phaseStartedAt = now;
    m.phaseEndsAt = now + m.questionDurationMs;
    m.phaseDurationMs = m.questionDurationMs;
    m.isMilestoneBreak = false;

    for (const pState of m.players.values()) {
      pState.answeredCurrent = false;
      pState.selectedOption = null;
      pState.lastAnswerTimeMs = null;
      pState.eliminatedOptions = [];
      if (pState.alive) {
        pState.lastOutcome = null;
      }
      syncMillionaireEntry(round, pState);
    }

    broadcastRoom(room);
    schedulePersistRooms();

    room.millionairePhaseTimer = setTimeout(() => {
      room.millionairePhaseTimer = null;
      if (rooms.has(room.id) && room.status === 'playing') {
        enterMillionaireReveal(room);
      }
    }, m.questionDurationMs);
  }

  function checkMillionaireAllAnswered(room: RoomInternal) {
    const m = room.round?.millionaire;
    if (!m || room.status !== 'playing' || m.phase !== 'question') return;
    const alivePlayers = Array.from(m.players.values()).filter((p) => p.alive);
    if (alivePlayers.length === 0) {
      const anyAnsweredCurrent = Array.from(m.players.values()).some((p) => p.answeredCurrent);
      if (anyAnsweredCurrent) {
        enterMillionaireReveal(room);
      } else {
        finishRound(room, 'all_done');
      }
      return;
    }
    const allDone = alivePlayers.every((p) => p.answeredCurrent);
    if (allDone) {
      enterMillionaireReveal(room);
    }
  }

  function finishRound(room: RoomInternal, endedReason: 'all_done' | 'timeout') {
    if (!room.round || (room.status !== 'playing' && room.status !== 'countdown')) return;
    clearRoomTimers(room);

    const round = room.round;
    round.endedReason = endedReason;

    if (round.gameType === 'millionaire' && round.millionaire) {
      const m = round.millionaire;
      for (const pState of m.players.values()) {
        syncMillionaireEntry(round, pState);
        const entry = round.results.get(pState.playerId);
        if (entry && entry.status !== 'spectating') {
          if (entry.status === 'playing') {
            entry.status = 'finished';
          }
          entry.progress = 100;
          entry.correctCount = pState.correctCount;
          entry.moves = pState.correctCount;
          entry.finishTimeMs = pState.totalTimeMs;
          entry.prizeWon = pState.prizeWon;
          entry.millionaireOutcome = pState.stopped
            ? 'stopped'
            : pState.alive
              ? 'completed'
              : 'eliminated';
          if (room.config.mode === 'series' && room.series) {
            const rec = room.series.records.get(pState.playerId);
            if (rec && rec.roundStatuses[round.index] === 'pending') {
              const effectiveMs =
                pState.totalTimeMs + (m.questions.length - pState.correctCount) * m.questionDurationMs;
              rec.roundTimes[round.index] = effectiveMs;
              rec.roundMoves[round.index] = pState.correctCount;
              rec.roundStatuses[round.index] = 'finished';
              rec.completedRounds += 1;
              rec.totalTimeMs += effectiveMs;
              rec.totalMoves += pState.correctCount;
            }
          }
        }
      }
    } else if (round.gameType === 'bomber' && round.bomber) {
      const bm = round.bomber;
      const now = Date.now();
      const elapsedMs = Math.max(1000, now - (round.startedAt ?? now));
      const rankedHumanEntries = Array.from(round.results.values())
        .filter((e) => e.status !== 'spectating')
        .map((e) => {
          const bp = bm.players.get(e.playerId);
          return {
            entry: e,
            wins: bp?.roundWins ?? e.bomberWins ?? 0,
            kills: bp?.kills ?? e.bomberKills ?? 0,
            team: bp?.team ?? e.bomberTeam ?? null,
          };
        })
        .sort((a, b) => {
          const aFail = a.entry.status === 'failed' ? 1 : 0;
          const bFail = b.entry.status === 'failed' ? 1 : 0;
          if (aFail !== bFail) return aFail - bFail;
          if (b.wins !== a.wins) return b.wins - a.wins;
          if (b.kills !== a.kills) return b.kills - a.kills;
          return a.entry.name.localeCompare(b.entry.name, 'vi');
        });

      rankedHumanEntries.forEach(({ entry, wins, kills, team }, rankIdx) => {
        entry.bomberWins = wins;
        entry.bomberKills = kills;
        entry.bomberTeam = team;
        entry.moves = kills;
        entry.progress = 100;
        entry.progressDetail = `${wins}/${bm.bo3TargetWins} ván · ${kills} hạ gục`;
        if (entry.status === 'playing') {
          entry.status = 'finished';
          entry.finishedOrder = rankIdx + 1;
          const rankTimeMs = elapsedMs + rankIdx * 15_000;
          entry.finishTimeMs = rankTimeMs;
          if (room.config.mode === 'series' && room.series) {
            const rec = room.series.records.get(entry.playerId);
            if (rec && rec.roundStatuses[round.index] === 'pending') {
              rec.roundTimes[round.index] = rankTimeMs;
              rec.roundMoves[round.index] = wins;
              rec.roundStatuses[round.index] = 'finished';
              rec.completedRounds += 1;
              rec.totalTimeMs += rankTimeMs;
              rec.totalMoves += wins;
            }
          }
        }
      });
    } else if (endedReason === 'timeout') {
      for (const entry of round.results.values()) {
        if (entry.status === 'playing') {
          markPlayerFailedInRound(room, entry.playerId, 'Hết giờ (10 phút)', { timedOut: true });
        }
      }
    }

    if (room.config.mode === 'single') {
      room.status = 'round_end';
      const payload = serializeRoom(room);
      io.to(room.id).emit('round:end', {
        room: payload,
        endedReason,
      });
      broadcastRoom(room);
      broadcastLobby();
      schedulePersistRooms();
      return;
    }

    // Series mode
    const series = room.series;
    if (!series) {
      room.status = 'round_end';
      broadcastRoom(room);
      broadcastLobby();
      schedulePersistRooms();
      return;
    }

    const activeSurvivors = Array.from(series.records.values()).filter(
      (rec) => rec.eliminatedAtRound === null && room.players.has(rec.playerId),
    );
    const isLastRound = round.index >= series.games.length - 1;

    if (activeSurvivors.length === 0 || isLastRound) {
      series.earlyEnded = activeSurvivors.length === 0 && !isLastRound;
      series.nextRoundStartsAt = null;
      room.status = 'series_end';
      const payload = serializeRoom(room);
      io.to(room.id).emit('round:end', { room: payload, endedReason });
      io.to(room.id).emit('series:end', {
        room: payload,
        earlyEnded: series.earlyEnded,
      });
      broadcastRoom(room);
      broadcastLobby();
      schedulePersistRooms();
      return;
    }

    // Advance after 15s break (or host presses "Tiếp tục")
    room.status = 'round_end';
    series.nextRoundStartsAt = Date.now() + SERIES_BREAK_MS;
    const payload = serializeRoom(room);
    io.to(room.id).emit('round:end', { room: payload, endedReason });
    io.to(room.id).emit('series:update', {
      room: payload,
      series: payload.series,
    });
    broadcastRoom(room);
    schedulePersistRooms();

    room.breakTimer = setTimeout(() => {
      room.breakTimer = null;
      if (!rooms.has(room.id) || room.status !== 'round_end' || !room.series) return;
      beginRoundCountdown(room, room.series.currentRoundIndex + 1);
    }, SERIES_BREAK_MS);
  }

  function checkRoundCompletion(room: RoomInternal) {
    if (!room.round || room.status !== 'playing') return;
    const stillPlaying = Array.from(room.round.results.values()).some((entry) => entry.status === 'playing');
    if (!stillPlaying) {
      finishRound(room, 'all_done');
    }
  }

  function beginRoundCountdown(room: RoomInternal, roundIndex: number) {
    clearRoomTimers(room);
    const games = room.config.games;
    const gameType = games[roundIndex];
    if (!gameType) return;

    const seed = generateSeed();
    const results = new Map<string, RoundPlayerInternal>();

    for (const player of room.players.values()) {
      const isEliminated = room.config.mode === 'series' && player.eliminatedAtRound !== null;
      results.set(player.id, {
        playerId: player.id,
        name: player.name,
        avatarId: player.avatarId,
        status: isEliminated ? 'spectating' : 'playing',
        progress: 0,
        moves: 0,
        finishTimeMs: null,
        failReason: isEliminated ? `Bị loại ở màn ${player.eliminatedAtRound}` : null,
        finishedOrder: null,
      });
    }

    if (room.series) {
      room.series.currentRoundIndex = roundIndex;
      room.series.nextRoundStartsAt = null;
    }

    const roundDurationMs =
      gameType === 'millionaire'
        ? MILLIONAIRE_ROUND_MAX_DURATION_MS
        : gameType === 'bomber'
          ? BOMBER_ROUND_MAX_DURATION_MS
          : ROUND_DURATION_MS;

    room.status = 'countdown';
    room.round = {
      index: roundIndex,
      totalRounds: games.length,
      gameType,
      seed,
      jigsawImageId: gameType === 'jigsaw' ? room.config.jigsawImageId : undefined,
      startedAt: null,
      endsAt: null,
      durationMs: roundDurationMs,
      countdownValue: COUNTDOWN_SECONDS,
      finishCounter: 0,
      lastFinishedPlayerId: null,
      endedReason: null,
      results,
      millionaire: null,
      bomber: null,
    };

    broadcastLobby();
    broadcastRoom(room);
    schedulePersistRooms();
    io.to(room.id).emit('round:countdown', {
      value: COUNTDOWN_SECONDS,
      roundIndex,
      totalRounds: games.length,
      gameType,
      serverNow: Date.now(),
    });

    startCountdownInterval(room);
  }

  function startCountdownInterval(room: RoomInternal) {
    if (!room.round) return;
    if (room.countdownTimer) {
      clearInterval(room.countdownTimer);
      room.countdownTimer = null;
    }
    room.countdownTimer = setInterval(() => {
      if (!rooms.has(room.id) || !room.round) {
        clearRoomTimers(room);
        return;
      }
      const nextVal = (room.round.countdownValue ?? 1) - 1;
      if (nextVal > 0) {
        room.round.countdownValue = nextVal;
        io.to(room.id).emit('round:countdown', {
          value: nextVal,
          roundIndex: room.round.index,
          totalRounds: room.round.totalRounds,
          gameType: room.round.gameType,
          serverNow: Date.now(),
        });
      } else {
        clearRoomTimers(room);
        const now = Date.now();
        const roundDurationMs = room.round.durationMs;
        room.status = 'playing';
        room.round.countdownValue = 0;
        room.round.startedAt = now;
        room.round.endsAt = now + roundDurationMs;

        if (room.round.gameType === 'millionaire') {
          const deck = selectMillionaireDeck(room);
          const mPlayers = new Map<string, MillionairePlayerInternal>();
          for (const entry of room.round.results.values()) {
            if (entry.status === 'playing') {
              mPlayers.set(entry.playerId, {
                playerId: entry.playerId,
                name: entry.name,
                avatarId: entry.avatarId,
                alive: true,
                stopped: false,
                eliminatedAtQ: null,
                stoppedAtQ: null,
                answeredCurrent: false,
                selectedOption: null,
                lastOutcome: null,
                lastAnswerTimeMs: null,
                correctCount: 0,
                totalTimeMs: 0,
                prizeWon: 0,
                used5050: false,
                selfEliminateLeft: 2,
                eliminatedOptions: [],
              });
            }
          }
          room.round.millionaire = {
            deckId: deck.id,
            deckName: deck.ten,
            questions: deck.cau_hoi,
            questionIndex: 0,
            phase: 'question',
            phaseStartedAt: now,
            phaseEndsAt: now + MILLIONAIRE_QUESTION_MS,
            phaseDurationMs: MILLIONAIRE_QUESTION_MS,
            questionDurationMs: MILLIONAIRE_QUESTION_MS,
            isMilestoneBreak: false,
            players: mPlayers,
          };
          for (const pState of mPlayers.values()) {
            syncMillionaireEntry(room.round, pState);
          }
        } else if (room.round.gameType === 'bomber') {
          const participants = Array.from(room.round.results.values())
            .filter((e) => e.status === 'playing')
            .map((e) => ({ playerId: e.playerId, name: e.name, avatarId: e.avatarId }));
          const bomberMatch = createBomberMatch(
            room.round.seed,
            participants,
            room.config.bomberConfig,
          );
          room.round.bomber = bomberMatch;
          for (const entry of room.round.results.values()) {
            const bp = bomberMatch.players.get(entry.playerId);
            if (bp) {
              entry.bomberTeam = bp.team;
              entry.bomberWins = bp.roundWins;
              entry.bomberKills = bp.kills;
              entry.progressDetail = `${bp.roundWins}/${bomberMatch.bo3TargetWins} ván`;
            }
          }
        }

        // If nobody is playing (e.g., last active player dropped during countdown)
        const hasActive = Array.from(room.round.results.values()).some((e) => e.status === 'playing');
        const payload = serializeRoom(room);
        io.to(room.id).emit('round:start', {
          room: payload,
          seed: room.round.seed,
          gameType: room.round.gameType,
          roundIndex: room.round.index,
          totalRounds: room.round.totalRounds,
          startedAt: now,
          endsAt: room.round.endsAt,
          durationMs: roundDurationMs,
          serverNow: now,
        });
        broadcastRoom(room);
        schedulePersistRooms();

        if (!hasActive) {
          finishRound(room, 'all_done');
          return;
        }

        if (room.round.gameType === 'millionaire') {
          room.millionairePhaseTimer = setTimeout(() => {
            room.millionairePhaseTimer = null;
            if (rooms.has(room.id) && room.status === 'playing') {
              enterMillionaireReveal(room);
            }
          }, MILLIONAIRE_QUESTION_MS);
        } else if (room.round.gameType === 'bomber' && room.round.bomber) {
          startBomberTickLoop(room);
        }

        room.roundTimer = setTimeout(() => {
          room.roundTimer = null;
          if (rooms.has(room.id) && room.status === 'playing') {
            finishRound(room, 'timeout');
          }
        }, roundDurationMs);
      }
    }, 1000);
  }

  function startBomberTickLoop(room: RoomInternal) {
    if (room.bomberTickTimer) {
      clearInterval(room.bomberTickTimer);
      room.bomberTickTimer = null;
    }
    const TICK_MS = 25;
    room.bomberTickTimer = setInterval(() => {
      if (
        !rooms.has(room.id) ||
        room.status !== 'playing' ||
        !room.round ||
        room.round.gameType !== 'bomber' ||
        !room.round.bomber
      ) {
        if (room.bomberTickTimer) {
          clearInterval(room.bomberTickTimer);
          room.bomberTickTimer = null;
        }
        return;
      }

      const bm = room.round.bomber;
      const outcome = stepBomberMatch(bm, TICK_MS);

      // Sync lightweight stats onto round results
      for (const entry of room.round.results.values()) {
        const bp = bm.players.get(entry.playerId);
        if (bp) {
          entry.bomberWins = bp.roundWins;
          entry.bomberKills = bp.kills;
          entry.bomberTeam = bp.team;
          entry.moves = bp.kills;
          entry.progressDetail = `${bp.roundWins}/${bm.bo3TargetWins} ván · ${bp.kills} hạ gục`;
        }
      }

      io.to(room.id).emit('bomber:state', {
        bomber: serializeBomberState(bm),
      });

      if (outcome.matchEnded) {
        finishRound(room, 'all_done');
      }
    }, TICK_MS);
  }

  function removePlayerFromRoom(room: RoomInternal, playerId: string, leaveReason: 'left' | 'timeout' | 'kicked') {
    const player = room.players.get(playerId);
    if (!player) return;

    clearPlayerDisconnectTimers(player);
    player.disconnectNotified = false;

    const wasHost = room.hostId === playerId;
    const playerName = player.name;

    const graceLabel = formatGraceLabel(getReconnectGraceMs(room));

    if (room.status === 'playing' || room.status === 'countdown') {
      const failText =
        leaveReason === 'timeout'
          ? `Mất kết nối quá ${graceLabel}`
          : leaveReason === 'kicked'
            ? 'Bị mời khỏi phòng'
            : 'Thoát giữa trận';
      if (room.round?.gameType === 'millionaire' && room.round.millionaire) {
        const mPlayer = room.round.millionaire.players.get(playerId);
        if (mPlayer && mPlayer.alive) {
          mPlayer.alive = false;
          mPlayer.eliminatedAtQ = room.round.millionaire.questionIndex + 1;
          mPlayer.lastOutcome = 'wrong';
          syncMillionaireEntry(room.round, mPlayer);
        }
      } else if (room.round?.gameType === 'bomber' && room.round.bomber) {
        handleBomberPlayerDisconnectOrQuit(room.round.bomber, playerId);
      }
      markPlayerFailedInRound(room, playerId, failText);
    }

    room.players.delete(playerId);
    if (playerToRoom.get(playerId) === room.id) {
      playerToRoom.delete(playerId);
    }

    if (player.socketId) {
      const sock = io.sockets.sockets.get(player.socketId);
      sock?.leave(room.id);
    }

    if (deleteRoomIfEmpty(room)) {
      return;
    }

    let toastMsg = `${playerName} đã rời phòng.`;
    let tone: 'info' | 'warning' = 'info';

    if (leaveReason === 'timeout') {
      toastMsg = `${playerName} đã thoát do mất kết nối quá ${graceLabel}.`;
      tone = 'warning';
    } else if (leaveReason === 'kicked') {
      toastMsg = `${playerName} đã bị mời khỏi phòng.`;
      tone = 'warning';
    }

    if (wasHost) {
      const prefix =
        leaveReason === 'timeout'
          ? `Chủ phòng ${playerName} mất kết nối quá ${graceLabel}`
          : `Chủ phòng ${playerName} đã rời phòng`;
      const handoff = transferHostToOldest(room, prefix);
      if (handoff) {
        toastMsg = handoff;
        tone = 'warning';
      }
    }

    broadcastRoom(room, { message: toastMsg, tone });
    broadcastLobby();
    schedulePersistRooms();

    if (room.status === 'playing') {
      if (room.round?.gameType === 'millionaire') {
        checkMillionaireAllAnswered(room);
      } else if (room.round?.gameType === 'bomber') {
        const remainingHumans = Array.from(room.round.results.values()).filter(
          (e) => e.status === 'playing' && room.players.has(e.playerId),
        );
        if (remainingHumans.length === 0) {
          finishRound(room, 'all_done');
        }
      } else {
        checkRoundCompletion(room);
      }
    }
  }

  function attachSocketToExistingPlayer(
    socket: Socket,
    playerId: string,
    name?: string,
    avatarId?: number,
  ): { room: RoomInternal; player: PlayerInternal; shouldNotifyReconnect: boolean } | null {
    const existingRoomId = playerToRoom.get(playerId);
    const room = existingRoomId ? rooms.get(existingRoomId) : undefined;
    if (!room || !room.players.has(playerId)) return null;

    const player = room.players.get(playerId)!;
    const shouldNotifyReconnect = player.disconnectNotified;
    clearPlayerDisconnectTimers(player);

    // Seamlessly hand off session from previous socket without triggering disconnect disruption
    if (player.socketId && player.socketId !== socket.id) {
      const oldSock = io.sockets.sockets.get(player.socketId);
      oldSock?.leave(room.id);
    }

    player.socketId = socket.id;
    player.connected = true;
    player.disconnectDeadline = null;
    player.disconnectNotified = false;

    if (room.status === 'waiting' && name && name.length >= 2) {
      player.name = name;
      if (typeof avatarId === 'number') {
        player.avatarId = avatarId;
      }
    }

    socketSessions.set(socket.id, {
      playerId,
      name: player.name,
      avatarId: player.avatarId,
    });

    socket.join(room.id);
    return { room, player, shouldNotifyReconnect };
  }

  function getPlayerContext(socket: Socket) {
    let session = socketSessions.get(socket.id);
    if (!session) {
      const authPlayerId = sanitizePlayerId(socket.handshake.auth?.playerId);
      if (!authPlayerId) return null;
      const attached = attachSocketToExistingPlayer(socket, authPlayerId);
      if (attached) {
        if (attached.shouldNotifyReconnect) {
          broadcastRoom(attached.room, {
            message: `${attached.player.name} đã kết nối lại!`,
            tone: 'success',
          });
        }
        session = socketSessions.get(socket.id);
      } else {
        session = { playerId: authPlayerId, name: 'Người chơi', avatarId: 0 };
        socketSessions.set(socket.id, session);
      }
    }
    if (!session) return null;
    const roomId = playerToRoom.get(session.playerId);
    const room = roomId ? rooms.get(roomId) ?? null : null;
    const player = room ? room.players.get(session.playerId) ?? null : null;
    if (room && player && player.socketId !== socket.id) {
      const attached = attachSocketToExistingPlayer(socket, session.playerId);
      if (attached?.shouldNotifyReconnect) {
        broadcastRoom(attached.room, {
          message: `${attached.player.name} đã kết nối lại!`,
          tone: 'success',
        });
      }
    }
    return { session, room, player };
  }

  io.on('connection', (socket) => {
    // Auto-bind returning playerId from handshake auth immediately on connect
    // to eliminate any race window when socket session ID changes mid-game.
    const authPlayerId = sanitizePlayerId(socket.handshake.auth?.playerId);
    if (authPlayerId) {
      const attached = attachSocketToExistingPlayer(socket, authPlayerId);
      if (attached) {
        if (attached.shouldNotifyReconnect) {
          broadcastRoom(attached.room, {
            message: `${attached.player.name} đã kết nối lại!`,
            tone: 'success',
          });
        }
      } else if (!socketSessions.has(socket.id)) {
        socketSessions.set(socket.id, {
          playerId: authPlayerId,
          name: 'Người chơi',
          avatarId: 0,
        });
      }
    }

    socket.emit('lobby:update', { rooms: serializeLobby(), serverNow: Date.now() });

    socket.on('lobby:get', (ack) => {
      safeAck(ack, { ok: true, serverNow: Date.now() });
      socket.emit('lobby:update', { rooms: serializeLobby(), serverNow: Date.now() });
    });

    socket.on('player:identify', (payload, ack) => {
      if (!checkRateLimit(socket.id)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh, vui lòng thử lại.' });
        return;
      }

      const playerId =
        sanitizePlayerId(payload?.playerId) ||
        sanitizePlayerId(socket.handshake.auth?.playerId) ||
        `p_${crypto.randomBytes(6).toString('hex')}`;
      const name = sanitizeName(payload?.name);
      const avatarId = sanitizeAvatar(payload?.avatarId);

      socketSessions.set(socket.id, {
        playerId,
        name: name.length >= 2 ? name : 'Người chơi',
        avatarId,
      });

      const attached = attachSocketToExistingPlayer(socket, playerId, name, avatarId);
      if (attached) {
        const serialized = serializeRoom(attached.room);
        safeAck(ack, { ok: true, room: serialized, serverNow: Date.now() });
        if (attached.shouldNotifyReconnect) {
          broadcastRoom(attached.room, {
            message: `${attached.player.name} đã kết nối lại!`,
            tone: 'success',
          });
        } else if (attached.room.status === 'waiting' && name.length >= 2) {
          broadcastRoom(attached.room);
        }
        return;
      }

      safeAck(ack, { ok: true, room: null, serverNow: Date.now() });
    });

    socket.on('room:create', (payload, ack) => {
      if (!checkRateLimit(socket.id, 15, 5000)) {
        safeAck(ack, { ok: false, error: 'Bạn thao tác quá nhanh, chờ một chút nhé.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (!ctx) {
        safeAck(ack, { ok: false, error: 'Chưa xác định người chơi. Vui lòng nhập tên trước.' });
        return;
      }
      if (ctx.room) {
        removePlayerFromRoom(ctx.room, ctx.session.playerId, 'left');
      }

      const name = sanitizeName(payload?.playerName) || ctx.session.name;
      const avatarId = payload?.avatarId !== undefined ? sanitizeAvatar(payload.avatarId) : ctx.session.avatarId;
      if (name.length < 2 || name.length > 16) {
        safeAck(ack, { ok: false, error: 'Tên người chơi phải từ 2 đến 16 ký tự.' });
        return;
      }
      ctx.session.name = name;
      ctx.session.avatarId = avatarId;

      const roomName = sanitizeRoomName(payload?.roomName);
      if (roomName.length < 2) {
        safeAck(ack, { ok: false, error: 'Tên phòng cần ít nhất 2 ký tự.' });
        return;
      }

      const maxPlayers = Math.min(8, Math.max(2, Number(payload?.maxPlayers) || 4));
      const password = typeof payload?.password === 'string' ? payload.password.trim().slice(0, 24) : '';

      const roomId = generateRoomId();
      const now = Date.now();
      const host: PlayerInternal = {
        id: ctx.session.playerId,
        socketId: socket.id,
        name,
        avatarId,
        joinedAt: now,
        ready: true,
        connected: true,
        disconnectDeadline: null,
        disconnectTimer: null,
        disconnectNoticeTimer: null,
        disconnectNotified: false,
        eliminatedAtRound: null,
      };

      const room: RoomInternal = {
        id: roomId,
        name: roomName,
        password,
        maxPlayers,
        hostId: host.id,
        status: 'waiting',
        createdAt: now,
        config: {
          mode: 'single',
          games: ['sliding'],
          jigsawImageId: 'meme_1',
          millionaireConfig: {
            source: 'random',
            presetId: 1,
            customDeckName: null,
            customDeckNames: [],
            customDeckIndex: null,
          },
          bomberConfig: {
            matchMode: 'ffa',
            teams: { [host.id]: 'red' },
          },
        },
        customMillionaireDeck: null,
        customMillionaireDeckList: [],
        players: new Map([[host.id, host]]),
        round: null,
        series: null,
        countdownTimer: null,
        roundTimer: null,
        breakTimer: null,
        progressFlushTimer: null,
        maze3dFlushTimer: null,
        millionairePhaseTimer: null,
        bomberTickTimer: null,
      };

      rooms.set(roomId, room);
      playerToRoom.set(host.id, roomId);
      socket.join(roomId);

      const serialized = serializeRoom(room);
      safeAck(ack, { ok: true, room: serialized, serverNow: Date.now() });
      broadcastRoom(room);
      broadcastLobby();
      schedulePersistRooms();
    });

    socket.on('room:join', (payload, ack) => {
      if (!checkRateLimit(socket.id, 20, 5000)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh, vui lòng chờ giây lát.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (!ctx) {
        safeAck(ack, { ok: false, error: 'Vui lòng nhập tên trước khi vào phòng.' });
        return;
      }

      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim().toUpperCase() : '';
      const room = rooms.get(roomId);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Phòng không tồn tại hoặc đã bị đóng.' });
        return;
      }

      // Already inside this room -> idempotent sync
      if (room.players.has(ctx.session.playerId)) {
        const attached = attachSocketToExistingPlayer(socket, ctx.session.playerId);
        safeAck(ack, { ok: true, room: serializeRoom(room), serverNow: Date.now() });
        if (attached?.shouldNotifyReconnect) {
          broadcastRoom(room, { message: `${attached.player.name} đã kết nối lại!`, tone: 'success' });
        } else {
          broadcastRoom(room);
        }
        return;
      }

      if (room.status !== 'waiting') {
        safeAck(ack, { ok: false, error: 'Phòng đang trong trận, không thể vào lúc này.' });
        return;
      }
      if (room.players.size >= room.maxPlayers) {
        safeAck(ack, { ok: false, error: 'Phòng đã đầy người chơi.' });
        return;
      }
      const inputPassword = typeof payload?.password === 'string' ? payload.password.trim() : '';
      if (room.password && inputPassword !== room.password) {
        safeAck(ack, { ok: false, error: 'Mật khẩu phòng không chính xác.' });
        return;
      }

      const name = sanitizeName(payload?.playerName) || ctx.session.name;
      const avatarId = payload?.avatarId !== undefined ? sanitizeAvatar(payload.avatarId) : ctx.session.avatarId;
      if (name.length < 2 || name.length > 16) {
        safeAck(ack, { ok: false, error: 'Tên người chơi phải từ 2 đến 16 ký tự.' });
        return;
      }
      ctx.session.name = name;
      ctx.session.avatarId = avatarId;

      if (ctx.room && ctx.room.id !== room.id) {
        removePlayerFromRoom(ctx.room, ctx.session.playerId, 'left');
      }

      const player: PlayerInternal = {
        id: ctx.session.playerId,
        socketId: socket.id,
        name,
        avatarId,
        joinedAt: Date.now(),
        ready: false,
        connected: true,
        disconnectDeadline: null,
        disconnectTimer: null,
        disconnectNoticeTimer: null,
        disconnectNotified: false,
        eliminatedAtRound: null,
      };

      room.players.set(player.id, player);
      playerToRoom.set(player.id, room.id);
      socket.join(room.id);

      const serialized = serializeRoom(room);
      safeAck(ack, { ok: true, room: serialized, serverNow: Date.now() });
      broadcastRoom(room, { message: `${player.name} vừa vào phòng.`, tone: 'info' });
      broadcastLobby();
      schedulePersistRooms();
    });

    socket.on('room:leave', (ack) => {
      const ctx = getPlayerContext(socket);
      if (ctx?.room) {
        removePlayerFromRoom(ctx.room, ctx.session.playerId, 'left');
      }
      safeAck(ack, { ok: true, serverNow: Date.now() });
    });

    socket.on('room:setReady', (payload, ack) => {
      if (!checkRateLimit(socket.id, 25, 5000)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player) {
        safeAck(ack, { ok: false, error: 'Bạn không ở trong phòng nào.' });
        return;
      }
      if (ctx.room.status !== 'waiting') {
        safeAck(ack, { ok: false, error: 'Chỉ đổi trạng thái sẵn sàng khi phòng đang chờ.' });
        return;
      }
      if (ctx.room.hostId === ctx.player.id) {
        ctx.player.ready = true;
      } else {
        ctx.player.ready = Boolean(payload?.ready);
      }
      safeAck(ack, { ok: true, room: serializeRoom(ctx.room), serverNow: Date.now() });
      broadcastRoom(ctx.room);
      schedulePersistRooms();
    });

    socket.on('room:transferHost', (payload, ack) => {
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player) {
        safeAck(ack, { ok: false, error: 'Bạn không ở trong phòng.' });
        return;
      }
      if (ctx.room.hostId !== ctx.player.id) {
        safeAck(ack, { ok: false, error: 'Chỉ chủ phòng mới có thể trao quyền.' });
        return;
      }
      const targetId = sanitizePlayerId(payload?.targetPlayerId);
      const target = ctx.room.players.get(targetId);
      if (!target || target.id === ctx.player.id) {
        safeAck(ack, { ok: false, error: 'Không tìm thấy người chơi hợp lệ.' });
        return;
      }
      ctx.room.hostId = target.id;
      target.ready = true;
      ctx.player.ready = false;
      safeAck(ack, { ok: true, room: serializeRoom(ctx.room), serverNow: Date.now() });
      broadcastRoom(ctx.room, {
        message: `${ctx.player.name} đã trao quyền chủ phòng cho ${target.name}.`,
        tone: 'info',
      });
      broadcastLobby();
      schedulePersistRooms();
    });

    socket.on('room:kick', (payload, ack) => {
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player) {
        safeAck(ack, { ok: false, error: 'Bạn không ở trong phòng.' });
        return;
      }
      if (ctx.room.hostId !== ctx.player.id) {
        safeAck(ack, { ok: false, error: 'Chỉ chủ phòng mới có quyền mời người chơi ra.' });
        return;
      }
      const targetId = sanitizePlayerId(payload?.targetPlayerId);
      const target = ctx.room.players.get(targetId);
      if (!target || target.id === ctx.player.id) {
        safeAck(ack, { ok: false, error: 'Không tìm thấy người chơi cần mời ra.' });
        return;
      }
      const targetSocketId = target.socketId;
      const roomName = ctx.room.name;
      removePlayerFromRoom(ctx.room, target.id, 'kicked');
      if (targetSocketId) {
        io.to(targetSocketId).emit('room:kicked', {
          roomName,
          reason: `Chủ phòng đã mời bạn ra khỏi phòng "${roomName}".`,
        });
      }
      safeAck(ack, { ok: true, serverNow: Date.now() });
    });

    socket.on('room:setConfig', (payload, ack) => {
      if (!checkRateLimit(socket.id, 30, 5000)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player) {
        safeAck(ack, { ok: false, error: 'Bạn không ở trong phòng.' });
        return;
      }
      if (ctx.room.hostId !== ctx.player.id) {
        safeAck(ack, { ok: false, error: 'Chỉ chủ phòng mới được thay đổi cấu hình.' });
        return;
      }
      if (ctx.room.status !== 'waiting') {
        safeAck(ack, { ok: false, error: 'Không thể đổi cấu hình khi đang chơi.' });
        return;
      }

      const mode: GameMode = payload?.mode === 'series' ? 'series' : 'single';
      const rawGames: unknown[] = Array.isArray(payload?.games) ? payload.games : [];
      const deduped: GameType[] = [];
      for (const g of rawGames) {
        if (typeof g === 'string' && VALID_GAMES.includes(g as GameType) && !deduped.includes(g as GameType)) {
          deduped.push(g as GameType);
        }
      }

      const maxGames = mode === 'single' ? 1 : 3;
      const rawImageId = payload?.jigsawImageId;
      const jigsawImageId: JigsawImageId =
        typeof rawImageId === 'string' && VALID_JIGSAW_IMAGES.includes(rawImageId as JigsawImageId)
          ? (rawImageId as JigsawImageId)
          : ctx.room.config.jigsawImageId;

      let nextMillionaireConfig = ctx.room.config.millionaireConfig;
      if (payload?.millionaireConfig && typeof payload.millionaireConfig === 'object') {
        const mc = payload.millionaireConfig as Record<string, unknown>;
        const rawSource = mc.source;
        const prevPresetId = ctx.room.config.millionaireConfig.presetId ?? 1;

        const buildCustomSummaryName = (
          list: MillionaireDeckInternal[],
          idx: number | null,
        ): string | null => {
          if (list.length === 0) return null;
          if (idx !== null && idx >= 0 && idx < list.length) {
            return list[idx].ten;
          }
          return `Ngẫu nhiên (${list.length} bộ đã nhập)`;
        };

        if (rawSource === 'custom') {
          if (Array.isArray(mc.customDecks) && mc.customDecks.length > 0) {
            if (mc.customDecks.length > 100) {
              safeAck(ack, {
                ok: false,
                error: 'Tối đa 100 bộ đề trong một lần nhập.',
              });
              return;
            }
            const validList: MillionaireDeckInternal[] = [];
            for (let i = 0; i < mc.customDecks.length; i += 1) {
              const validDeck = validateMillionaireDeckObject(mc.customDecks[i]);
              if (!validDeck) {
                safeAck(ack, {
                  ok: false,
                  error: `Bộ đề thứ ${i + 1} trong danh sách không hợp lệ (cần đúng 15 câu, đủ đáp án A–D và đáp án đúng).`,
                });
                return;
              }
              validList.push(validDeck);
            }
            ctx.room.customMillionaireDeckList = validList;
            const requestedIdx = mc.customDeckIndex;
            const nextIdx =
              requestedIdx === null
                ? null
                : typeof requestedIdx === 'number' &&
                    Number.isInteger(requestedIdx) &&
                    requestedIdx >= 0 &&
                    requestedIdx < validList.length
                  ? requestedIdx
                  : 0;
            ctx.room.customMillionaireDeck = nextIdx !== null ? validList[nextIdx] : validList[0];
            nextMillionaireConfig = {
              source: 'custom',
              presetId: prevPresetId,
              customDeckNames: validList.map((d) => d.ten),
              customDeckIndex: nextIdx,
              customDeckName: buildCustomSummaryName(validList, nextIdx),
            };
          } else if (mc.customDeck) {
            const validDeck = validateMillionaireDeckObject(mc.customDeck);
            if (!validDeck) {
              safeAck(ack, {
                ok: false,
                error: 'Bộ đề tự nhập không hợp lệ (cần đúng 15 câu, đủ đáp án A–D và đáp án đúng).',
              });
              return;
            }
            ctx.room.customMillionaireDeckList = [validDeck];
            ctx.room.customMillionaireDeck = validDeck;
            nextMillionaireConfig = {
              source: 'custom',
              presetId: prevPresetId,
              customDeckNames: [validDeck.ten],
              customDeckIndex: 0,
              customDeckName: validDeck.ten,
            };
          } else if (ctx.room.customMillionaireDeckList.length > 0) {
            const list = ctx.room.customMillionaireDeckList;
            const requestedIdx = mc.customDeckIndex;
            let nextIdx: number | null = ctx.room.config.millionaireConfig.customDeckIndex ?? 0;
            if (requestedIdx === null) {
              nextIdx = null;
            } else if (
              typeof requestedIdx === 'number' &&
              Number.isInteger(requestedIdx) &&
              requestedIdx >= 0 &&
              requestedIdx < list.length
            ) {
              nextIdx = requestedIdx;
            } else if (nextIdx !== null && (nextIdx < 0 || nextIdx >= list.length)) {
              nextIdx = 0;
            }
            ctx.room.customMillionaireDeck = nextIdx !== null ? list[nextIdx] : list[0];
            nextMillionaireConfig = {
              source: 'custom',
              presetId: prevPresetId,
              customDeckNames: list.map((d) => d.ten),
              customDeckIndex: nextIdx,
              customDeckName: buildCustomSummaryName(list, nextIdx),
            };
          } else if (ctx.room.customMillionaireDeck) {
            nextMillionaireConfig = {
              source: 'custom',
              presetId: prevPresetId,
              customDeckNames: [ctx.room.customMillionaireDeck.ten],
              customDeckIndex: 0,
              customDeckName: ctx.room.customMillionaireDeck.ten,
            };
          } else {
            nextMillionaireConfig = {
              source: 'random',
              presetId: prevPresetId,
              customDeckNames: [],
              customDeckIndex: null,
              customDeckName: null,
            };
          }
        } else if (rawSource === 'preset') {
          const pid = Number(mc.presetId);
          const validPid =
            Number.isInteger(pid) && DEFAULT_MILLIONAIRE_DECKS.some((d) => d.id === pid) ? pid : 1;
          nextMillionaireConfig = {
            source: 'preset',
            presetId: validPid,
            customDeckNames: ctx.room.customMillionaireDeckList.map((d) => d.ten),
            customDeckIndex: ctx.room.config.millionaireConfig.customDeckIndex ?? null,
            customDeckName: ctx.room.config.millionaireConfig.customDeckName ?? null,
          };
        } else {
          if (mc.customDeck === null || mc.customDecks === null) {
            ctx.room.customMillionaireDeck = null;
            ctx.room.customMillionaireDeckList = [];
          }
          nextMillionaireConfig = {
            source: 'random',
            presetId: prevPresetId,
            customDeckNames: ctx.room.customMillionaireDeckList.map((d) => d.ten),
            customDeckIndex:
              ctx.room.customMillionaireDeckList.length > 0
                ? (ctx.room.config.millionaireConfig.customDeckIndex ?? 0)
                : null,
            customDeckName:
              ctx.room.customMillionaireDeckList.length > 0
                ? (ctx.room.config.millionaireConfig.customDeckName ?? null)
                : null,
          };
        }
      }

      let nextBomberConfig: BomberConfig = ctx.room.config.bomberConfig ?? {
        matchMode: 'ffa',
        teams: {},
      };
      if (payload?.bomberConfig && typeof payload.bomberConfig === 'object') {
        const bc = payload.bomberConfig as Record<string, unknown>;
        const matchMode: BomberMatchMode = bc.matchMode === 'team' ? 'team' : 'ffa';
        const rawTeams =
          bc.teams && typeof bc.teams === 'object' ? (bc.teams as Record<string, BomberTeam>) : nextBomberConfig.teams;
        const playerIds = Array.from(ctx.room.players.keys());
        const normalizedTeams = normalizeBomberTeams(playerIds, matchMode, rawTeams);
        nextBomberConfig = {
          matchMode,
          teams: normalizedTeams,
        };
      }

      ctx.room.config = {
        mode,
        games: deduped.slice(0, maxGames),
        jigsawImageId,
        millionaireConfig: nextMillionaireConfig,
        bomberConfig: nextBomberConfig,
      };

      safeAck(ack, { ok: true, room: serializeRoom(ctx.room), serverNow: Date.now() });
      broadcastRoom(ctx.room);
      broadcastLobby();
      schedulePersistRooms();
    });

    socket.on('game:start', (ack) => {
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player) {
        safeAck(ack, { ok: false, error: 'Bạn không ở trong phòng.' });
        return;
      }
      const room = ctx.room;
      if (room.hostId !== ctx.player.id) {
        safeAck(ack, { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu trận đấu.' });
        return;
      }
      if (room.status !== 'waiting') {
        safeAck(ack, { ok: false, error: 'Trận đấu đã bắt đầu rồi.' });
        return;
      }

      // Check guests ready (1-player room is allowed to start per confirmed rule)
      const unreadyGuests = Array.from(room.players.values()).filter(
        (p) => p.id !== room.hostId && !p.ready,
      );
      if (unreadyGuests.length > 0) {
        safeAck(ack, { ok: false, error: `Còn ${unreadyGuests.length} người chơi chưa sẵn sàng.` });
        return;
      }

      const needed = room.config.mode === 'single' ? 1 : 3;
      if (room.config.games.length !== needed) {
        safeAck(ack, {
          ok: false,
          error:
            room.config.mode === 'single'
              ? 'Vui lòng chọn 1 trò chơi trước khi bắt đầu.'
              : `Chế độ Series cần chọn đủ 3 trò (đang chọn ${room.config.games.length}/3).`,
        });
        return;
      }

      // Reset eliminations for new match
      for (const p of room.players.values()) {
        p.eliminatedAtRound = null;
      }

      if (room.config.mode === 'series') {
        const records = new Map<string, SeriesPlayerInternal>();
        for (const p of room.players.values()) {
          records.set(p.id, {
            playerId: p.id,
            name: p.name,
            avatarId: p.avatarId,
            roundTimes: [null, null, null],
            roundMoves: [null, null, null],
            roundStatuses: ['pending', 'pending', 'pending'],
            roundReasons: [null, null, null],
            totalTimeMs: 0,
            totalMoves: 0,
            completedRounds: 0,
            eliminatedAtRound: null,
            failReason: null,
          });
        }
        room.series = {
          games: [...room.config.games],
          currentRoundIndex: 0,
          nextRoundStartsAt: null,
          earlyEnded: false,
          records,
        };
      } else {
        room.series = null;
      }

      safeAck(ack, { ok: true, serverNow: Date.now() });
      beginRoundCountdown(room, 0);
    });

    socket.on('round:progress', (payload) => {
      const now = Date.now();
      let bucket = socketRates.get(socket.id);
      if (!bucket) {
        bucket = { count: 0, resetAt: now + 5000, lastProgressAt: 0, lastMazeMoveAt: 0 };
        socketRates.set(socket.id, bucket);
      }
      const urgent = Boolean(payload?.extra?.urgent);
      const minGap = urgent ? 200 : 450;
      if (now - bucket.lastProgressAt < minGap) return;
      bucket.lastProgressAt = now;

      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player || !ctx.room.round || ctx.room.status !== 'playing') return;
      const round = ctx.room.round;
      const entry = round.results.get(ctx.player.id);
      if (!entry || entry.status !== 'playing') return;

      const progress = Math.min(99, Math.max(0, Math.round(Number(payload?.progress) || 0)));
      const moves = Math.min(100000, Math.max(0, Math.floor(Number(payload?.moves) || 0)));
      const extra = payload?.extra;

      let changed = entry.progress !== progress || entry.moves !== moves;
      entry.progress = progress;
      entry.moves = moves;

      if (extra && typeof extra === 'object') {
        if (extra.penaltyMs !== undefined) {
          const pMs = Math.min(3_600_000, Math.max(0, Math.floor(Number(extra.penaltyMs) || 0)));
          if (entry.penaltyMs !== pMs) {
            entry.penaltyMs = pMs;
            changed = true;
          }
        }
        if (extra.wordsFound !== undefined) {
          const wf = Math.min(9, Math.max(0, Math.floor(Number(extra.wordsFound) || 0)));
          if (wf > (entry.wordsFound ?? 0)) {
            entry.wordsFound = wf;
            entry.lastWordAtMs = Math.max(100, now - (round.startedAt ?? now));
            changed = true;
          }
        }
        if (extra.bfsDist !== undefined) {
          const dist = Math.min(625, Math.max(0, Math.floor(Number(extra.bfsDist) || 0)));
          if (entry.bfsDist !== dist) {
            entry.bfsDist = dist;
            changed = true;
          }
        }
        if (extra.maxTile !== undefined) {
          const mt = Math.min(2048, Math.max(0, Math.floor(Number(extra.maxTile) || 0)));
          if (mt !== (entry.maxTile ?? 0)) {
            entry.maxTile = mt;
            changed = true;
          }
        }
        if (extra.score !== undefined) {
          const sc = Math.min(1_000_000, Math.max(0, Math.floor(Number(extra.score) || 0)));
          if (sc !== (entry.score ?? 0)) {
            entry.score = sc;
            changed = true;
          }
        }
        if (typeof extra.progressDetail === 'string') {
          const detail = extra.progressDetail.trim().slice(0, 48);
          if (entry.progressDetail !== detail) {
            entry.progressDetail = detail;
            changed = true;
          }
        }
      }

      if (!changed) return;

      // Coalesce multi-player progress updates into a single room broadcast
      const targetRoom = ctx.room;
      if (!targetRoom.progressFlushTimer) {
        targetRoom.progressFlushTimer = setTimeout(() => {
          targetRoom.progressFlushTimer = null;
          if (!rooms.has(targetRoom.id) || !targetRoom.round || targetRoom.status !== 'playing') return;
          io.to(targetRoom.id).emit('round:progress', {
            entries: sortRoundEntries(targetRoom, targetRoom.round),
          });
        }, urgent ? 150 : PROGRESS_COALESCE_MS);
      }
    });

    socket.on('maze3d:move', (payload) => {
      const now = Date.now();
      let bucket = socketRates.get(socket.id);
      if (!bucket) {
        bucket = { count: 0, resetAt: now + 5000, lastProgressAt: 0, lastMazeMoveAt: 0 };
        socketRates.set(socket.id, bucket);
      }
      if (now - bucket.lastMazeMoveAt < 40) return;
      bucket.lastMazeMoveAt = now;

      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player || !ctx.room.round || ctx.room.status !== 'playing') return;
      const round = ctx.room.round;
      if (round.gameType !== 'fogmaze3d') return;
      const entry = round.results.get(ctx.player.id);
      if (!entry || entry.status !== 'playing') return;
      if (entry.stunnedUntil && now < entry.stunnedUntil) return;

      const cellIdx = Math.floor(Number(payload?.cellIdx));
      if (!Number.isInteger(cellIdx) || cellIdx < 0 || cellIdx >= 625) return;

      const rawFacing = Number(payload?.facing);
      const facing = Number.isFinite(rawFacing) ? rawFacing : 0;
      const stepCount = Math.min(100000, Math.max(0, Math.floor(Number(payload?.stepCount) || 0)));
      const bfsDist = Math.min(625, Math.max(0, Math.floor(Number(payload?.bfsDist) || 0)));
      const progress = Math.min(99, Math.max(0, Math.round(Number(payload?.progress) || 0)));

      const changed =
        entry.mazeCellIdx !== cellIdx ||
        entry.mazeFacing !== facing ||
        entry.moves !== stepCount;

      entry.mazeCellIdx = cellIdx;
      entry.mazeFacing = facing;
      entry.moves = stepCount;
      entry.bfsDist = bfsDist;
      entry.progress = progress;
      if (typeof payload?.progressDetail === 'string') {
        entry.progressDetail = payload.progressDetail.trim().slice(0, 48);
      }

      if (!changed) return;

      const targetRoom = ctx.room;
      if (!targetRoom.maze3dFlushTimer) {
        targetRoom.maze3dFlushTimer = setTimeout(() => {
          targetRoom.maze3dFlushTimer = null;
          if (
            !rooms.has(targetRoom.id) ||
            !targetRoom.round ||
            targetRoom.status !== 'playing' ||
            targetRoom.round.gameType !== 'fogmaze3d'
          ) {
            return;
          }
          const emitNow = Date.now();
          const actors = Array.from(targetRoom.round.results.values()).map((r) => ({
            playerId: r.playerId,
            name: r.name,
            avatarId: r.avatarId,
            cellIdx: r.mazeCellIdx ?? null,
            facing: r.mazeFacing ?? 0,
            stepCount: r.moves,
            status: r.status,
            stunRemainingMs: Math.max(0, (r.stunnedUntil ?? 0) - emitNow),
          }));
          io.to(targetRoom.id).emit('maze3d:actors', { actors });
        }, 65);
      }
    });

    socket.on('maze3d:stun', (payload) => {
      if (!checkRateLimit(socket.id, 15, 5000)) return;
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player || !ctx.room.round || ctx.room.status !== 'playing') return;
      const room = ctx.room;
      const round = ctx.room.round!;
      if (round.gameType !== 'fogmaze3d') return;
      const caster = round.results.get(ctx.player.id);
      if (!caster || caster.status !== 'playing') return;

      const now = Date.now();
      if (caster.stunnedUntil && now < caster.stunnedUntil) return;

      const rawTargets = Array.isArray(payload?.targetIds) ? payload.targetIds : [];
      const uniqueTargets = new Set<string>();
      for (const rawId of rawTargets) {
        if (typeof rawId !== 'string') continue;
        const cleaned = sanitizePlayerId(rawId);
        if (!cleaned || cleaned === ctx.player.id) continue;
        uniqueTargets.add(cleaned);
        if (uniqueTargets.size >= 8) break;
      }

      const stunnedIds: string[] = [];
      const stunnedNames: string[] = [];
      const stunDurationMs = 3000;
      const stunnedUntil = now + stunDurationMs;

      for (const targetId of uniqueTargets) {
        const targetEntry = round.results.get(targetId);
        if (!targetEntry || targetEntry.status !== 'playing') continue;
        targetEntry.stunnedUntil = Math.max(targetEntry.stunnedUntil ?? 0, stunnedUntil);
        stunnedIds.push(targetId);
        stunnedNames.push(targetEntry.name);
      }

      if (stunnedIds.length === 0) return;

      const emitActorsSnapshot = () => {
        if (
          !rooms.has(room.id) ||
          room.round !== round ||
          room.status !== 'playing' ||
          round.gameType !== 'fogmaze3d'
        ) {
          return;
        }
        const snapNow = Date.now();
        const actors = Array.from(round.results.values()).map((r) => ({
          playerId: r.playerId,
          name: r.name,
          avatarId: r.avatarId,
          cellIdx: r.mazeCellIdx ?? null,
          facing: r.mazeFacing ?? 0,
          stepCount: r.moves,
          status: r.status,
          stunRemainingMs: Math.max(0, (r.stunnedUntil ?? 0) - snapNow),
        }));
        io.to(room.id).emit('maze3d:actors', { actors });
      };

      emitActorsSnapshot();
      io.to(room.id).emit('maze3d:stunned', {
        byPlayerId: ctx.player.id,
        byName: ctx.player.name,
        targetIds: stunnedIds,
        targetNames: stunnedNames,
        durationMs: stunDurationMs,
      });

      setTimeout(emitActorsSnapshot, stunDurationMs + 80);
    });

    socket.on('bomber:setTeam', (payload, ack) => {
      if (!checkRateLimit(socket.id, 30, 5000)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player) {
        safeAck(ack, { ok: false, error: 'Bạn không ở trong phòng.' });
        return;
      }
      if (ctx.room.status !== 'waiting') {
        safeAck(ack, { ok: false, error: 'Chỉ chọn đội khi đang ở phòng chờ.' });
        return;
      }
      const targetId =
        typeof payload?.targetPlayerId === 'string' && ctx.room.hostId === ctx.player.id
          ? sanitizePlayerId(payload.targetPlayerId)
          : ctx.player.id;
      if (!targetId || !ctx.room.players.has(targetId)) {
        safeAck(ack, { ok: false, error: 'Không tìm thấy người chơi.' });
        return;
      }
      const team: BomberTeam = payload?.team === 'blue' ? 'blue' : 'red';
      const curCfg = ctx.room.config.bomberConfig ?? { matchMode: 'team', teams: {} };
      const playerIds = Array.from(ctx.room.players.keys());
      const nextTeams = normalizeBomberTeams(playerIds, 'team', {
        ...curCfg.teams,
        [targetId]: team,
      });
      ctx.room.config.bomberConfig = {
        matchMode: curCfg.matchMode,
        teams: nextTeams,
      };
      safeAck(ack, { ok: true, room: serializeRoom(ctx.room), serverNow: Date.now() });
      broadcastRoom(ctx.room);
      schedulePersistRooms();
    });

    socket.on('bomber:input', (payload) => {
      const ctx = getPlayerContext(socket);
      if (
        !ctx?.room ||
        !ctx.player ||
        !ctx.room.round ||
        ctx.room.status !== 'playing' ||
        ctx.room.round.gameType !== 'bomber' ||
        !ctx.room.round.bomber
      ) {
        return;
      }
      const entry = ctx.room.round.results.get(ctx.player.id);
      if (!entry || entry.status !== 'playing') return;
      const dx = Number(payload?.dx) || 0;
      const dy = Number(payload?.dy) || 0;
      const placeBomb = Boolean(payload?.placeBomb);
      setBomberPlayerInput(ctx.room.round.bomber, ctx.player.id, dx, dy, placeBomb);
    });

    socket.on('round:finish', (payload, ack) => {
      if (!checkRateLimit(socket.id, 10, 5000)) {
        safeAck(ack, { ok: false, error: 'Quá nhiều yêu cầu.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player || !ctx.room.round || ctx.room.status !== 'playing') {
        safeAck(ack, { ok: false, error: 'Vòng chơi không còn hoạt động.' });
        return;
      }
      const room = ctx.room;
      const round = room.round!;
      const entry = round.results.get(ctx.player.id);
      if (!entry) {
        safeAck(ack, { ok: false, error: 'Bạn không tham gia vòng này.' });
        return;
      }
      if (entry.status === 'finished') {
        // Idempotent success on duplicate packet
        safeAck(ack, { ok: true, room: serializeRoom(room), serverNow: Date.now() });
        return;
      }
      if (entry.status !== 'playing') {
        safeAck(ack, { ok: false, error: 'Bạn không ở trạng thái đang chơi.' });
        return;
      }

      const proof = payload?.proof;
      const moves = Math.floor(Number(proof?.moves ?? payload?.moves ?? 0));
      const completedUnits = Math.floor(Number(proof?.completedUnits ?? 0));
      const now = Date.now();
      const elapsedMs = Math.max(100, now - (round.startedAt ?? now));

      // Basic server-side anti-cheat proof verification
      if (proof?.gameType && proof.gameType !== round.gameType) {
        safeAck(ack, { ok: false, error: 'Bằng chứng không khớp loại trò chơi.' });
        return;
      }
      if (proof?.seed !== undefined && Number(proof.seed) !== round.seed) {
        safeAck(ack, { ok: false, error: 'Bằng chứng không khớp seed vòng chơi.' });
        return;
      }
      if (!Number.isFinite(moves) || moves < MIN_MOVES_BY_GAME[round.gameType]) {
        safeAck(ack, { ok: false, error: 'Số bước hoàn thành không hợp lệ.' });
        return;
      }
      if (elapsedMs < MIN_TIME_MS_BY_GAME[round.gameType]) {
        safeAck(ack, { ok: false, error: 'Thời gian hoàn thành bất thường, không được chấp nhận.' });
        return;
      }
      if (round.gameType === 'pikachu' && completedUnits > 0 && completedUnits < 48) {
        safeAck(ack, { ok: false, error: 'Chưa xóa đủ 48 cặp Pikachu.' });
        return;
      }
      if (round.gameType === 'jigsaw' && completedUnits > 0 && completedUnits < 64) {
        safeAck(ack, { ok: false, error: 'Chưa ghép đủ 64 mảnh Jigsaw.' });
        return;
      }
      if (round.gameType === 'memory' && completedUnits > 0 && completedUnits < 24) {
        safeAck(ack, { ok: false, error: 'Chưa mở đủ 24 cặp thẻ.' });
        return;
      }
      if (round.gameType === 'minesweeper' && completedUnits > 0 && completedUnits < 216) {
        safeAck(ack, { ok: false, error: 'Chưa mở hết 216 ô an toàn.' });
        return;
      }
      if (round.gameType === 'sudoku' && completedUnits > 0 && completedUnits < 40) {
        safeAck(ack, { ok: false, error: 'Chưa điền đủ bảng Sudoku.' });
        return;
      }
      if (round.gameType === 'wordsearch' && completedUnits < 5) {
        safeAck(ack, { ok: false, error: 'Chưa tìm đủ 5 từ.' });
        return;
      }
      if ((round.gameType === 'fogmaze' || round.gameType === 'fogmaze3d') && completedUnits < 1) {
        safeAck(ack, { ok: false, error: 'Chưa tới cổng thoát mê cung.' });
        return;
      }
      if (round.gameType === 'sprint1024' && completedUnits < 1024) {
        safeAck(ack, { ok: false, error: 'Chưa tạo được ô 1024.' });
        return;
      }
      if (round.gameType === 'hanoi' && completedUnits < 7) {
        safeAck(ack, { ok: false, error: 'Chưa chuyển đủ 7 đĩa sang cọc đích.' });
        return;
      }
      if (round.gameType === 'yinyang' && completedUnits < 36) {
        safeAck(ack, { ok: false, error: 'Chưa hoàn thành đủ bảng 6×6 Thái Cực Đồ.' });
        return;
      }
      if (round.gameType === 'tents' && completedUnits < 12) {
        safeAck(ack, { ok: false, error: 'Chưa đặt đủ số lều cho các cây.' });
        return;
      }
      if (round.gameType === 'shingoki' && completedUnits < 5) {
        safeAck(ack, { ok: false, error: 'Chưa hoàn thành vòng khép kín Shingoki 5×5.' });
        return;
      }

      if (elapsedMs > round.durationMs) {
        markPlayerFailedInRound(room, ctx.player.id, 'Hết giờ (10 phút)', { timedOut: true });
        safeAck(ack, { ok: false, error: 'Đã hết thời gian quy định.' });
        checkRoundCompletion(room);
        return;
      }

      const hintsUsed = Math.max(0, Math.min(20, Math.floor(Number(proof?.meta?.hintsUsed) || 0)));
      const shufflesUsed = Math.max(0, Math.min(50, Math.floor(Number(proof?.meta?.shufflesUsed) || 0)));
      const undosUsed = Math.max(0, Math.min(500, Math.floor(Number(proof?.meta?.undosUsed) || 0)));
      const flips = Math.max(0, Math.min(5000, Math.floor(Number(proof?.meta?.flips) || 0)));
      const wrongSelections = Math.max(0, Math.min(500, Math.floor(Number(proof?.meta?.wrongSelections) || 0)));
      const stuckResets = Math.max(0, Math.min(50, Math.floor(Number(proof?.meta?.stuckResets) || 0)));

      let penaltyMs = 0;
      if (round.gameType === 'wordsearch') {
        penaltyMs = wrongSelections * 3000 + Math.min(9, hintsUsed) * 15000;
      } else if (round.gameType === 'sprint1024') {
        penaltyMs = stuckResets * 20000 + Math.min(1, undosUsed) * 10000;
      }

      const finalTimeMs = elapsedMs + penaltyMs;

      round.finishCounter += 1;
      entry.status = 'finished';
      entry.progress = 100;
      entry.moves = moves;
      entry.penaltyMs = penaltyMs;
      entry.finishTimeMs = finalTimeMs;
      entry.finishedOrder = round.finishCounter;
      if (round.gameType === 'wordsearch') {
        entry.wordsFound = Math.max(5, Math.min(9, completedUnits));
      } else if (round.gameType === 'fogmaze' || round.gameType === 'fogmaze3d') {
        entry.bfsDist = 0;
      } else if (round.gameType === 'sprint1024') {
        entry.maxTile = 1024;
      }
      entry.meta = {
        hintsUsed,
        shufflesUsed,
        undosUsed,
        flips,
        wrongSelections,
        stuckResets,
        penaltyMs,
      };
      round.lastFinishedPlayerId = ctx.player.id;

      if (room.config.mode === 'series' && room.series) {
        const rec = room.series.records.get(ctx.player.id);
        if (rec) {
          rec.roundTimes[round.index] = finalTimeMs;
          rec.roundMoves[round.index] = moves;
          rec.roundStatuses[round.index] = 'finished';
          rec.completedRounds += 1;
          rec.totalTimeMs += finalTimeMs;
          rec.totalMoves += moves;
        }
      }

      const serialized = serializeRoom(room);
      const rank = serialized.round!.entries.findIndex((e) => e.playerId === ctx.player!.id) + 1;

      io.to(room.id).emit('round:finish', {
        playerId: ctx.player.id,
        name: ctx.player.name,
        finishTimeMs: finalTimeMs,
        moves,
        rank,
        room: serialized,
      });

      safeAck(ack, { ok: true, room: serialized, serverNow: Date.now() });
      schedulePersistRooms();
      checkRoundCompletion(room);
    });

    socket.on('round:fail', (payload, ack) => {
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player || !ctx.room.round || ctx.room.status !== 'playing') {
        safeAck(ack, { ok: false, error: 'Không thể bỏ cuộc lúc này.' });
        return;
      }
      const existingEntry = ctx.room.round.results.get(ctx.player.id);
      if (existingEntry && (existingEntry.status === 'failed' || existingEntry.status === 'finished')) {
        safeAck(ack, { ok: true, room: serializeRoom(ctx.room), serverNow: Date.now() });
        return;
      }
      const reason =
        typeof payload?.reason === 'string' && payload.reason.trim()
          ? payload.reason.trim().slice(0, 60)
          : 'Bỏ cuộc';
      const isGiveUp = Boolean(payload?.isGiveUp) || reason.toLowerCase() === 'bỏ cuộc';
      const gameType = ctx.room.round.gameType;
      const isMistakeLimit =
        Boolean(payload?.isMistakeLimit) && (gameType === 'minesweeper' || gameType === 'sudoku');

      if (gameType === 'bomber' && ctx.room.round.bomber) {
        handleBomberPlayerDisconnectOrQuit(ctx.room.round.bomber, ctx.player.id);
      }

      if (ctx.room.config.mode === 'series' && ctx.room.series && (isGiveUp || isMistakeLimit)) {
        forfeitPlayerInSeriesRound(ctx.room, ctx.player.id, reason);
      } else {
        markPlayerFailedInRound(ctx.room, ctx.player.id, reason);
      }
      safeAck(ack, { ok: true, room: serializeRoom(ctx.room), serverNow: Date.now() });
      schedulePersistRooms();
      if (gameType === 'bomber' && ctx.room.round) {
        const room = ctx.room;
        const round = room.round;
        if (round) {
          const remainingHumans = Array.from(round.results.values()).filter(
            (e) => e.status === 'playing' && room.players.has(e.playerId),
          );
          if (remainingHumans.length === 0) {
            finishRound(room, 'all_done');
          }
        }
      } else {
        checkRoundCompletion(ctx.room);
      }
    });

    socket.on('millionaire:answer', (payload, ack) => {
      if (!checkRateLimit(socket.id, 30, 5000)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (
        !ctx?.room ||
        !ctx.player ||
        !ctx.room.round ||
        ctx.room.status !== 'playing' ||
        ctx.room.round.gameType !== 'millionaire' ||
        !ctx.room.round.millionaire
      ) {
        safeAck(ack, { ok: false, error: 'Vòng chơi Ai là triệu phú không hoạt động.' });
        return;
      }
      const room = ctx.room;
      const round = room.round;
      const m = round?.millionaire;
      if (!round || !m) {
        safeAck(ack, { ok: false, error: 'Vòng chơi Ai là triệu phú không hoạt động.' });
        return;
      }
      if (m.phase !== 'question') {
        safeAck(ack, { ok: false, error: 'Đã hết thời gian trả lời câu hỏi này.' });
        return;
      }
      if (Number(payload?.questionIndex) !== m.questionIndex) {
        safeAck(ack, { ok: false, error: 'Câu hỏi không khớp với trạng thái hiện tại.' });
        return;
      }
      const pState = m.players.get(ctx.player.id);
      if (!pState || !pState.alive) {
        safeAck(ack, { ok: false, error: 'Bạn đã dừng hoặc rời cuộc chơi.' });
        return;
      }
      if (pState.answeredCurrent) {
        safeAck(ack, { ok: true, room: serializeRoom(room), serverNow: Date.now() });
        return;
      }
      const opt = typeof payload?.option === 'string' ? payload.option.trim().toUpperCase() : '';
      if (!MILLIONAIRE_OPTION_KEYS.includes(opt as MillionaireOptionKey)) {
        safeAck(ack, { ok: false, error: 'Đáp án không hợp lệ.' });
        return;
      }
      if (pState.eliminatedOptions.includes(opt as MillionaireOptionKey)) {
        safeAck(ack, { ok: false, error: 'Đáp án này đã bị loại bỏ.' });
        return;
      }

      const now = Date.now();
      const elapsed = Math.min(m.questionDurationMs, Math.max(50, now - m.phaseStartedAt));
      pState.answeredCurrent = true;
      pState.selectedOption = opt as MillionaireOptionKey;
      pState.lastAnswerTimeMs = elapsed;
      pState.totalTimeMs += elapsed;
      syncMillionaireEntry(round, pState);

      const alivePlayers = Array.from(m.players.values()).filter((p) => p.alive);
      const allAnswered = alivePlayers.every((p) => p.answeredCurrent);

      if (allAnswered) {
        enterMillionaireReveal(room);
        safeAck(ack, { ok: true, room: serializeRoom(room), serverNow: Date.now() });
      } else {
        const serialized = serializeRoom(room);
        safeAck(ack, { ok: true, room: serialized, serverNow: Date.now() });
        broadcastRoom(room);
        schedulePersistRooms();
      }
    });

    socket.on('millionaire:use5050', (payload, ack) => {
      if (!checkRateLimit(socket.id, 20, 5000)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (
        !ctx?.room ||
        !ctx.player ||
        !ctx.room.round ||
        ctx.room.status !== 'playing' ||
        ctx.room.round.gameType !== 'millionaire' ||
        !ctx.room.round.millionaire
      ) {
        safeAck(ack, { ok: false, error: 'Trợ giúp không khả dụng lúc này.' });
        return;
      }
      const room = ctx.room;
      const m = room.round?.millionaire;
      if (!m) {
        safeAck(ack, { ok: false, error: 'Trợ giúp không khả dụng lúc này.' });
        return;
      }
      if (m.phase !== 'question' || Number(payload?.questionIndex) !== m.questionIndex) {
        safeAck(ack, { ok: false, error: 'Chỉ dùng trợ giúp khi đang trả lời câu hỏi.' });
        return;
      }
      const pState = m.players.get(ctx.player.id);
      if (!pState || !pState.alive || pState.answeredCurrent) {
        safeAck(ack, { ok: false, error: 'Không thể dùng trợ giúp lúc này.' });
        return;
      }
      if (pState.used5050) {
        safeAck(ack, { ok: false, error: 'Bạn đã dùng hết quyền trợ giúp 50:50.' });
        return;
      }

      const q = m.questions[m.questionIndex];
      const remainingAll = MILLIONAIRE_OPTION_KEYS.filter((k) => !pState.eliminatedOptions.includes(k));
      if (remainingAll.length <= 2) {
        safeAck(ack, { ok: false, error: 'Chỉ còn 2 đáp án, không thể loại thêm bằng 50:50.' });
        return;
      }

      const wrongRemaining = remainingAll.filter((k) => k !== q.dap_an_dung);
      // Shuffle wrongRemaining
      for (let i = wrongRemaining.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(0, i + 1);
        const tmp = wrongRemaining[i];
        wrongRemaining[i] = wrongRemaining[j];
        wrongRemaining[j] = tmp;
      }
      const removeCount = remainingAll.length === 4 ? 2 : 1;
      const toRemove = wrongRemaining.slice(0, Math.min(removeCount, wrongRemaining.length));
      pState.used5050 = true;
      pState.eliminatedOptions = Array.from(new Set([...pState.eliminatedOptions, ...toRemove]));

      const serialized = serializeRoom(room);
      safeAck(ack, { ok: true, room: serialized, serverNow: Date.now() });
      broadcastRoom(room);
      schedulePersistRooms();
    });

    socket.on('millionaire:eliminateOne', (payload, ack) => {
      if (!checkRateLimit(socket.id, 20, 5000)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (
        !ctx?.room ||
        !ctx.player ||
        !ctx.room.round ||
        ctx.room.status !== 'playing' ||
        ctx.room.round.gameType !== 'millionaire' ||
        !ctx.room.round.millionaire
      ) {
        safeAck(ack, { ok: false, error: 'Trợ giúp không khả dụng lúc này.' });
        return;
      }
      const room = ctx.room;
      const m = room.round?.millionaire;
      if (!m) {
        safeAck(ack, { ok: false, error: 'Trợ giúp không khả dụng lúc này.' });
        return;
      }
      if (m.phase !== 'question' || Number(payload?.questionIndex) !== m.questionIndex) {
        safeAck(ack, { ok: false, error: 'Chỉ dùng trợ giúp khi đang trả lời câu hỏi.' });
        return;
      }
      const pState = m.players.get(ctx.player.id);
      if (!pState || !pState.alive || pState.answeredCurrent) {
        safeAck(ack, { ok: false, error: 'Không thể dùng trợ giúp lúc này.' });
        return;
      }
      if (pState.selfEliminateLeft <= 0) {
        safeAck(ack, { ok: false, error: 'Bạn đã dùng hết 2 lượt xóa 1 đáp án sai.' });
        return;
      }

      const q = m.questions[m.questionIndex];
      const wrongRemaining = MILLIONAIRE_OPTION_KEYS.filter(
        (k) => k !== q.dap_an_dung && !pState.eliminatedOptions.includes(k),
      );
      if (wrongRemaining.length === 0) {
        safeAck(ack, { ok: false, error: 'Không còn đáp án sai nào để xóa thêm.' });
        return;
      }

      const picked = wrongRemaining[crypto.randomInt(0, wrongRemaining.length)];
      pState.selfEliminateLeft -= 1;
      pState.eliminatedOptions = [...pState.eliminatedOptions, picked];

      const serialized = serializeRoom(room);
      safeAck(ack, { ok: true, room: serialized, serverNow: Date.now() });
      broadcastRoom(room);
      schedulePersistRooms();
    });

    socket.on('millionaire:stop', (payloadOrAck, maybeAck) => {
      const ack = typeof payloadOrAck === 'function' ? payloadOrAck : maybeAck;
      if (!checkRateLimit(socket.id, 15, 5000)) {
        safeAck(ack, { ok: false, error: 'Thao tác quá nhanh.' });
        return;
      }
      const ctx = getPlayerContext(socket);
      if (
        !ctx?.room ||
        !ctx.player ||
        !ctx.room.round ||
        ctx.room.status !== 'playing' ||
        ctx.room.round.gameType !== 'millionaire' ||
        !ctx.room.round.millionaire
      ) {
        safeAck(ack, { ok: false, error: 'Không thể dừng cuộc chơi lúc này.' });
        return;
      }
      const room = ctx.room;
      const round = room.round;
      const m = round?.millionaire;
      if (!round || !m) {
        safeAck(ack, { ok: false, error: 'Không thể dừng cuộc chơi lúc này.' });
        return;
      }
      const pState = m.players.get(ctx.player.id);
      if (!pState || !pState.alive) {
        safeAck(ack, { ok: false, error: 'Bạn đã kết thúc lượt chơi rồi.' });
        return;
      }
      if (m.phase === 'question' && pState.answeredCurrent) {
        safeAck(ack, { ok: false, error: 'Bạn đã chốt đáp án câu này, vui lòng chờ mở kết quả.' });
        return;
      }

      pState.alive = false;
      pState.stopped = true;
      pState.stoppedAtQ = pState.correctCount;
      pState.lastOutcome = 'stopped';
      syncMillionaireEntry(round, pState);

      const serialized = serializeRoom(room);
      safeAck(ack, { ok: true, room: serialized, serverNow: Date.now() });
      broadcastRoom(room, {
        message: `${pState.name} dừng cuộc chơi, bảo toàn ${pState.correctCount}/15 câu.`,
        tone: 'info',
      });
      schedulePersistRooms();

      if (m.phase === 'question') {
        checkMillionaireAllAnswered(room);
      } else {
        const anyAlive = Array.from(m.players.values()).some((p) => p.alive);
        if (!anyAlive) {
          finishRound(room, 'all_done');
        }
      }
    });

    socket.on('series:next', (ack) => {
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player) {
        safeAck(ack, { ok: false, error: 'Bạn không ở trong phòng.' });
        return;
      }
      const room = ctx.room;
      if (room.hostId !== ctx.player.id) {
        safeAck(ack, { ok: false, error: 'Chỉ chủ phòng mới có thể chuyển màn sớm.' });
        return;
      }
      if (room.config.mode !== 'series' || room.status !== 'round_end' || !room.series) {
        safeAck(ack, { ok: false, error: 'Chưa thể chuyển màn lúc này.' });
        return;
      }
      const nextIdx = room.series.currentRoundIndex + 1;
      if (nextIdx >= room.series.games.length) {
        safeAck(ack, { ok: false, error: 'Đã là màn cuối cùng.' });
        return;
      }
      safeAck(ack, { ok: true, serverNow: Date.now() });
      beginRoundCountdown(room, nextIdx);
    });

    socket.on('room:returnToLobby', (ack) => {
      const ctx = getPlayerContext(socket);
      if (!ctx?.room || !ctx.player) {
        safeAck(ack, { ok: false, error: 'Bạn không ở trong phòng.' });
        return;
      }
      const room = ctx.room;
      if (room.status !== 'round_end' && room.status !== 'series_end') {
        safeAck(ack, { ok: false, error: 'Trận đấu chưa kết thúc.' });
        return;
      }
      if (room.config.mode === 'series' && room.status === 'round_end') {
        safeAck(ack, { ok: false, error: 'Series đang chuyển sang màn tiếp theo.' });
        return;
      }
      if (room.hostId !== ctx.player.id && room.players.size > 1) {
        safeAck(ack, { ok: false, error: 'Chỉ chủ phòng mới có thể đưa cả phòng về phòng chờ.' });
        return;
      }

      clearRoomTimers(room);
      room.status = 'waiting';
      room.round = null;
      room.series = null;
      for (const p of room.players.values()) {
        p.ready = p.id === room.hostId;
        p.eliminatedAtRound = null;
      }
      safeAck(ack, { ok: true, room: serializeRoom(room), serverNow: Date.now() });
      broadcastRoom(room, { message: 'Đã quay về phòng chờ. Sẵn sàng cho ván mới!', tone: 'info' });
      broadcastLobby();
      schedulePersistRooms();
    });

    socket.on('disconnect', () => {
      socketRates.delete(socket.id);
      const session = socketSessions.get(socket.id);
      socketSessions.delete(socket.id);
      if (!session) return;

      const roomId = playerToRoom.get(session.playerId);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (!room) return;
      const player = room.players.get(session.playerId);
      // Ignore disconnect from superseded socket sessions
      if (!player || player.socketId !== socket.id) return;

      const graceMs = getReconnectGraceMs(room);
      const graceLabel = formatGraceLabel(graceMs);

      clearPlayerDisconnectTimers(player);
      player.socketId = null;
      player.disconnectDeadline = Date.now() + graceMs;

      // Keep player silently online for brief transport/session handoffs
      player.disconnectNoticeTimer = setTimeout(() => {
        player.disconnectNoticeTimer = null;
        const currentRoom = rooms.get(roomId);
        if (!currentRoom) return;
        const p = currentRoom.players.get(session.playerId);
        if (!p || p.socketId !== null) return;
        p.connected = false;
        p.disconnectNotified = true;
        broadcastRoom(currentRoom, {
          message: `${p.name} bị mất kết nối (giữ chỗ ${graceLabel}).`,
          tone: 'warning',
        });
      }, SILENT_DISCONNECT_MS);

      player.disconnectTimer = setTimeout(() => {
        player.disconnectTimer = null;
        const currentRoom = rooms.get(roomId);
        if (!currentRoom) return;
        const p = currentRoom.players.get(session.playerId);
        if (!p || p.socketId !== null) return;
        removePlayerFromRoom(currentRoom, session.playerId, 'timeout');
      }, graceMs);
    });
  });

  function restoreRoomsFromSnapshot() {
    try {
      if (!fs.existsSync(ROOM_SNAPSHOT_FILE)) return;
      const raw = fs.readFileSync(ROOM_SNAPSHOT_FILE, 'utf8');
      const parsed = JSON.parse(raw) as {
        savedAt?: number;
        rooms?: Array<Record<string, unknown>>;
      };
      const now = Date.now();
      if (!parsed || typeof parsed.savedAt !== 'number' || now - parsed.savedAt > ROOM_SNAPSHOT_MAX_AGE_MS) {
        return;
      }
      if (!Array.isArray(parsed.rooms)) return;

      let restoredCount = 0;
      for (const item of parsed.rooms) {
        if (!item || typeof item !== 'object') continue;
        const id = typeof item.id === 'string' ? item.id : '';
        const name = typeof item.name === 'string' ? item.name : '';
        const status = typeof item.status === 'string' ? (item.status as RoomStatus) : 'waiting';
        const rawPlayers = Array.isArray(item.players) ? item.players : [];
        if (!id || !name || rawPlayers.length === 0) continue;

        const players = new Map<string, PlayerInternal>();
        for (const rp of rawPlayers) {
          if (!rp || typeof rp !== 'object') continue;
          const pObj = rp as Record<string, unknown>;
          const pId = typeof pObj.id === 'string' ? pObj.id : '';
          const pName = typeof pObj.name === 'string' ? pObj.name : '';
          if (!pId || !pName) continue;
          players.set(pId, {
            id: pId,
            socketId: null,
            name: pName,
            avatarId: typeof pObj.avatarId === 'number' ? pObj.avatarId : 0,
            joinedAt: typeof pObj.joinedAt === 'number' ? pObj.joinedAt : now,
            ready: Boolean(pObj.ready),
            connected: true,
            disconnectDeadline: null,
            disconnectTimer: null,
            disconnectNoticeTimer: null,
            disconnectNotified: false,
            eliminatedAtRound: typeof pObj.eliminatedAtRound === 'number' ? pObj.eliminatedAtRound : null,
          });
        }
        if (players.size === 0) continue;

        let hostId = typeof item.hostId === 'string' && players.has(item.hostId)
          ? item.hostId
          : Array.from(players.values()).sort((a, b) => a.joinedAt - b.joinedAt)[0].id;
        const hostPlayer = players.get(hostId);
        if (hostPlayer) hostPlayer.ready = true;

        const rawRound = item.round && typeof item.round === 'object' ? (item.round as Record<string, unknown>) : null;
        let round: RoundInternal | null = null;
        if (rawRound) {
          const results = new Map<string, RoundPlayerInternal>();
          if (Array.isArray(rawRound.results)) {
            for (const entry of rawRound.results) {
              if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[1] && typeof entry[1] === 'object') {
                results.set(entry[0], entry[1] as RoundPlayerInternal);
              }
            }
          }
          const rawM = rawRound.millionaire && typeof rawRound.millionaire === 'object'
            ? (rawRound.millionaire as Record<string, unknown>)
            : null;
          let millionaire: MillionaireRoundInternal | null = null;
          if (rawM && Array.isArray(rawM.questions)) {
            const mPlayers = new Map<string, MillionairePlayerInternal>();
            if (Array.isArray(rawM.players)) {
              for (const entry of rawM.players) {
                if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[1] && typeof entry[1] === 'object') {
                  mPlayers.set(entry[0], entry[1] as MillionairePlayerInternal);
                }
              }
            }
            millionaire = {
              deckId: typeof rawM.deckId === 'number' ? rawM.deckId : null,
              deckName: typeof rawM.deckName === 'string' ? rawM.deckName : 'Bộ đề',
              questions: rawM.questions as MillionaireQuestionInternal[],
              questionIndex: typeof rawM.questionIndex === 'number' ? rawM.questionIndex : 0,
              phase: rawM.phase === 'reveal' ? 'reveal' : 'question',
              phaseStartedAt: typeof rawM.phaseStartedAt === 'number' ? rawM.phaseStartedAt : now,
              phaseEndsAt: typeof rawM.phaseEndsAt === 'number' ? rawM.phaseEndsAt : now + MILLIONAIRE_QUESTION_MS,
              phaseDurationMs: typeof rawM.phaseDurationMs === 'number' ? rawM.phaseDurationMs : MILLIONAIRE_QUESTION_MS,
              questionDurationMs: typeof rawM.questionDurationMs === 'number' ? rawM.questionDurationMs : MILLIONAIRE_QUESTION_MS,
              isMilestoneBreak: Boolean(rawM.isMilestoneBreak),
              players: mPlayers,
            };
          }

          round = {
            index: typeof rawRound.index === 'number' ? rawRound.index : 0,
            totalRounds: typeof rawRound.totalRounds === 'number' ? rawRound.totalRounds : 1,
            gameType: (typeof rawRound.gameType === 'string' ? rawRound.gameType : 'sliding') as GameType,
            seed: typeof rawRound.seed === 'number' ? rawRound.seed : generateSeed(),
            jigsawImageId: typeof rawRound.jigsawImageId === 'string' ? (rawRound.jigsawImageId as JigsawImageId) : undefined,
            startedAt: typeof rawRound.startedAt === 'number' ? rawRound.startedAt : null,
            endsAt: typeof rawRound.endsAt === 'number' ? rawRound.endsAt : null,
            durationMs: typeof rawRound.durationMs === 'number' ? rawRound.durationMs : ROUND_DURATION_MS,
            countdownValue: typeof rawRound.countdownValue === 'number' ? rawRound.countdownValue : null,
            finishCounter: typeof rawRound.finishCounter === 'number' ? rawRound.finishCounter : 0,
            lastFinishedPlayerId: typeof rawRound.lastFinishedPlayerId === 'string' ? rawRound.lastFinishedPlayerId : null,
            endedReason:
              rawRound.endedReason === 'all_done' || rawRound.endedReason === 'timeout'
                ? rawRound.endedReason
                : null,
            results,
            millionaire,
            bomber: null,
          };
        }

        const rawSeries = item.series && typeof item.series === 'object' ? (item.series as Record<string, unknown>) : null;
        let series: SeriesInternal | null = null;
        if (rawSeries && Array.isArray(rawSeries.games)) {
          const records = new Map<string, SeriesPlayerInternal>();
          if (Array.isArray(rawSeries.records)) {
            for (const entry of rawSeries.records) {
              if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[1] && typeof entry[1] === 'object') {
                records.set(entry[0], entry[1] as SeriesPlayerInternal);
              }
            }
          }
          series = {
            games: rawSeries.games as GameType[],
            currentRoundIndex: typeof rawSeries.currentRoundIndex === 'number' ? rawSeries.currentRoundIndex : 0,
            nextRoundStartsAt: typeof rawSeries.nextRoundStartsAt === 'number' ? rawSeries.nextRoundStartsAt : null,
            earlyEnded: Boolean(rawSeries.earlyEnded),
            records,
          };
        }

        const rawConfig = (item.config as Record<string, unknown>) ?? {};
        const restoredConfig: RoomInternal['config'] = {
          mode: rawConfig.mode === 'series' ? 'series' : 'single',
          games: Array.isArray(rawConfig.games) ? (rawConfig.games as GameType[]) : ['sliding'],
          jigsawImageId: (typeof rawConfig.jigsawImageId === 'string' ? rawConfig.jigsawImageId : 'meme_1') as JigsawImageId,
          millionaireConfig: (rawConfig.millionaireConfig as RoomInternal['config']['millionaireConfig']) ?? {
            source: 'random',
            presetId: 1,
            customDeckName: null,
            customDeckNames: [],
            customDeckIndex: null,
          },
          bomberConfig: (rawConfig.bomberConfig as BomberConfig) ?? {
            matchMode: 'ffa',
            teams: {},
          },
        };

        const room: RoomInternal = {
          id,
          name,
          password: typeof item.password === 'string' ? item.password : '',
          maxPlayers: typeof item.maxPlayers === 'number' ? item.maxPlayers : 4,
          hostId,
          status,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
          config: restoredConfig,
          customMillionaireDeck: (item.customMillionaireDeck as MillionaireDeckInternal | null) ?? null,
          customMillionaireDeckList: Array.isArray(item.customMillionaireDeckList)
            ? (item.customMillionaireDeckList as MillionaireDeckInternal[])
            : [],
          players,
          round,
          series,
          countdownTimer: null,
          roundTimer: null,
          breakTimer: null,
          progressFlushTimer: null,
          maze3dFlushTimer: null,
          millionairePhaseTimer: null,
          bomberTickTimer: null,
        };

        rooms.set(room.id, room);
        for (const p of room.players.values()) {
          playerToRoom.set(p.id, room.id);
          const graceMs = getReconnectGraceMs(room);
          const graceLabel = formatGraceLabel(graceMs);
          p.disconnectDeadline = now + graceMs;
          p.disconnectNoticeTimer = setTimeout(() => {
            p.disconnectNoticeTimer = null;
            const currentRoom = rooms.get(room.id);
            if (!currentRoom) return;
            const currentPlayer = currentRoom.players.get(p.id);
            if (!currentPlayer || currentPlayer.socketId !== null) return;
            currentPlayer.connected = false;
            currentPlayer.disconnectNotified = true;
            broadcastRoom(currentRoom, {
              message: `${currentPlayer.name} bị mất kết nối (giữ chỗ ${graceLabel}).`,
              tone: 'warning',
            });
          }, SILENT_DISCONNECT_MS);
          p.disconnectTimer = setTimeout(() => {
            p.disconnectTimer = null;
            const currentRoom = rooms.get(room.id);
            if (!currentRoom) return;
            const currentPlayer = currentRoom.players.get(p.id);
            if (!currentPlayer || currentPlayer.socketId !== null) return;
            removePlayerFromRoom(currentRoom, p.id, 'timeout');
          }, graceMs);
        }

        if (room.status === 'countdown' && room.round) {
          startCountdownInterval(room);
        } else if (room.status === 'playing' && room.round) {
          const remainingRoundMs = Math.max(500, (room.round.endsAt ?? now + room.round.durationMs) - now);
          room.roundTimer = setTimeout(() => {
            room.roundTimer = null;
            if (rooms.has(room.id) && room.status === 'playing') {
              finishRound(room, 'timeout');
            }
          }, remainingRoundMs);

          if (room.round.gameType === 'millionaire' && room.round.millionaire) {
            const m = room.round.millionaire;
            const remainingPhaseMs = Math.max(500, m.phaseEndsAt - now);
            if (m.phase === 'question') {
              room.millionairePhaseTimer = setTimeout(() => {
                room.millionairePhaseTimer = null;
                if (rooms.has(room.id) && room.status === 'playing') {
                  enterMillionaireReveal(room);
                }
              }, remainingPhaseMs);
            } else {
              const aliveRemaining = Array.from(m.players.values()).some((mp) => mp.alive);
              const isLastQuestion = m.questionIndex >= m.questions.length - 1;
              room.millionairePhaseTimer = setTimeout(() => {
                room.millionairePhaseTimer = null;
                if (!rooms.has(room.id) || room.status !== 'playing' || !room.round?.millionaire) return;
                if (!isLastQuestion && aliveRemaining) {
                  startMillionaireQuestion(room, m.questionIndex + 1);
                } else {
                  finishRound(room, 'all_done');
                }
              }, remainingPhaseMs);
            }
          }
        } else if (room.status === 'round_end' && room.config.mode === 'series' && room.series?.nextRoundStartsAt) {
          const remainingBreakMs = Math.max(500, room.series.nextRoundStartsAt - now);
          room.breakTimer = setTimeout(() => {
            room.breakTimer = null;
            if (!rooms.has(room.id) || room.status !== 'round_end' || !room.series) return;
            beginRoundCountdown(room, room.series.currentRoundIndex + 1);
          }, remainingBreakMs);
        }

        restoredCount += 1;
      }

      if (restoredCount > 0) {
        console.log(`[Tốc Đố] Đã khôi phục ${restoredCount} phòng đang hoạt động từ snapshot.`);
      }
    } catch (err) {
      console.error('[Tốc Đố] Không thể khôi phục snapshot phòng:', err);
    }
  }

  restoreRoomsFromSnapshot();

  let shuttingDown = false;
  const handleShutdownSignal = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    persistRoomsNow();
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 500).unref();
  };
  process.once('SIGINT', handleShutdownSignal);
  process.once('SIGTERM', handleShutdownSignal);

  if (!isStandalone) {
    const distDir = path.resolve(__dirname, 'dist');
    const isProd =
      process.env.NODE_ENV === 'production' ||
      process.env.npm_lifecycle_event === 'start';

    if (isProd && fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`[Tốc Đố] Server đang chạy tại http://localhost:${port} (${isStandalone ? 'standalone' : 'integrated'})`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Tốc Đố] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Tốc Đố] Uncaught exception:', err);
});

startServer().catch((err) => {
  console.error('Lỗi khởi động server:', err);
  process.exit(1);
});
