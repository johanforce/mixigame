export type GameType =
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
  | 'bomber'
  | 'supermind'
  | 'tankpvp'
  | 'gunbound';
import type {
  TankPvpConfig,
  TankPvpMapChoice,
  TankPvpMapId,
  TankPvpPublicState,
  TankPvpTeam,
} from '../games/tankPvpConfig';
export type {
  TankPvpConfig,
  TankPvpMapChoice,
  TankPvpMapId,
  TankPvpPublicState,
  TankPvpTeam,
};
import type {
  GunboundBotDifficulty,
  GunboundConfig,
  GunboundMapChoice,
  GunboundMobileId,
  GunboundPublicState,
  GunboundTeam,
  GunboundTurnOrderMode,
} from '../games/gunboundConfig';
export type {
  GunboundBotDifficulty,
  GunboundConfig,
  GunboundMapChoice,
  GunboundMobileId,
  GunboundPublicState,
  GunboundTeam,
  GunboundTurnOrderMode,
};
export type JigsawImageId = 'meme_1' | 'meme_2' | 'meme_3' | 'procedural';
export type MillionaireOptionKey = 'A' | 'B' | 'C' | 'D';
export type SupermindOptionKey = 'A' | 'B' | 'C' | 'D';
export type SupermindSubTopic = 'flags' | 'capitals' | 'math' | 'science';
export type SupermindTopic = SupermindSubTopic;
export type SupermindMode = 'olympic' | 'deathmatch';
export type GameMode = 'single' | 'series';
export type RoomStatus = 'waiting' | 'countdown' | 'playing' | 'round_end' | 'series_end';
export type PlayerRoundStatus = 'playing' | 'finished' | 'failed' | 'spectating';

/**
 * Normalizes a player tagname for consistent Hall of Fame grouping across display name changes.
 * Strips leading @/#, lowercases, replaces Vietnamese diacritics, and keeps [a-z0-9_.-] (2..24 chars).
 */
export function normalizeTagName(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .replace(/^[@#]+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '')
    .slice(0, 24);
  return cleaned;
}

export function suggestTagNameFromDisplayName(displayName: string): string {
  const base = normalizeTagName(displayName.replace(/\s+/g, ''));
  return base.length >= 2 ? base : 'player';
}

export interface AvatarOption {
  id: number;
  emoji: string;
  label: string;
  bg: string;
  ring: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  { id: 0, emoji: '🦊', label: 'Cáo nhanh', bg: '#EA580C', ring: '#FDBA74' },
  { id: 1, emoji: '🐼', label: 'Gấu trúc', bg: '#0D9488', ring: '#5EEAD4' },
  { id: 2, emoji: '🦁', label: 'Sư tử', bg: '#CA8A04', ring: '#FDE047' },
  { id: 3, emoji: '🐙', label: 'Bạch tuộc', bg: '#DB2777', ring: '#F9A8D4' },
  { id: 4, emoji: '🐸', label: 'Ếch xanh', bg: '#16A34A', ring: '#86EFAC' },
  { id: 5, emoji: '🦉', label: 'Cú đêm', bg: '#4F46E5', ring: '#A5B4FC' },
  { id: 6, emoji: '🦄', label: 'Kỳ lân', bg: '#9333EA', ring: '#D8B4FE' },
  { id: 7, emoji: '🐳', label: 'Cá voi', bg: '#0284C7', ring: '#7DD3FC' },
];

export interface GameCatalogItem {
  id: GameType;
  name: string;
  shortName: string;
  tagline: string;
  sizeLabel: string;
  accent: string;
  metricLabel: string;
  emoji: string;
}

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'sliding',
    name: 'Ghép tranh trượt 4×4',
    shortName: 'Tranh trượt',
    tagline: 'Trượt 15 mảnh tranh về đúng thứ tự chuẩn',
    sizeLabel: '4×4 · 15 ô',
    accent: '#FBBF24',
    metricLabel: 'Số bước',
    emoji: '🧩',
  },
  {
    id: 'watersort',
    name: 'Rót nước màu',
    shortName: 'Rót nước',
    tagline: 'Phân loại 8 màu vào từng ống thủy tinh riêng',
    sizeLabel: '10 ống · 8 màu',
    accent: '#2DD4BF',
    metricLabel: 'Lần rót',
    emoji: '🧪',
  },
  {
    id: 'pikachu',
    name: 'Pikachu nối hình',
    shortName: 'Pikachu',
    tagline: 'Nối 48 cặp hình với tối đa 2 góc rẽ',
    sizeLabel: '12×8 · 48 cặp',
    accent: '#F59E0B',
    metricLabel: 'Cặp còn lại',
    emoji: '⚡',
  },
  {
    id: 'jigsaw',
    name: 'Ghép tranh Jigsaw 8×8',
    shortName: 'Jigsaw',
    tagline: 'Kéo thả 64 mảnh răng cưa hoàn thiện bức tranh',
    sizeLabel: '8×8 · 64 mảnh',
    accent: '#F43F8E',
    metricLabel: 'Mảnh đã ghép',
    emoji: '🖼️',
  },
  {
    id: 'memory',
    name: 'Lật thẻ ghi nhớ 8×6',
    shortName: 'Lật thẻ',
    tagline: 'Ghi nhớ và mở khớp 24 cặp thẻ biểu tượng',
    sizeLabel: '8×6 · 24 cặp',
    accent: '#38BDF8',
    metricLabel: 'Cặp đã tìm',
    emoji: '🃏',
  },
  {
    id: 'minesweeper',
    name: 'Dò mìn 16×16',
    shortName: 'Dò mìn',
    tagline: 'Mở hết 216 ô an toàn, 40 mìn · sai 3 lần thua',
    sizeLabel: '16×16 · 40 mìn',
    accent: '#FB7185',
    metricLabel: 'Ô đã mở',
    emoji: '💣',
  },
  {
    id: 'sudoku',
    name: 'Sudoku 9×9',
    shortName: 'Sudoku',
    tagline: 'Điền số 1–9 mức trung bình · sai 3 lần thua',
    sizeLabel: '9×9 · Trung bình',
    accent: '#A78BFA',
    metricLabel: 'Ô đã điền',
    emoji: '🔢',
  },
  {
    id: 'klotski',
    name: 'Hoa Dung Đạo (Klotski)',
    shortName: 'Hoa Dung Đạo',
    tagline: 'Trượt các khối gỗ đưa Tào Tháo thoát qua cổng dưới',
    sizeLabel: '4×5 · Trượt khối gỗ',
    accent: '#D97706',
    metricLabel: 'Số bước',
    emoji: '🪵',
  },
  {
    id: 'wordsearch',
    name: 'Tìm từ 10×10',
    shortName: 'Tìm từ',
    tagline: 'Tìm đủ 5/9 từ tiếng Việt theo chủ đề (trái→phải, trên→dưới, chéo ↘)',
    sizeLabel: '10×10 · Tìm 5/9 từ',
    accent: '#10B981',
    metricLabel: 'Từ đã tìm',
    emoji: '🔤',
  },
  {
    id: 'fogmaze',
    name: 'Mê cung sương mù 25×25',
    shortName: 'Mê cung',
    tagline: 'Tìm cổng thoát trong sương mù bán kính 2 ô · tối đa 3 cờ',
    sizeLabel: '25×25 · Sương mù',
    accent: '#06B6D4',
    metricLabel: 'Số bước',
    emoji: '🧭',
  },
  {
    id: 'fogmaze3d',
    name: 'Mê cung 3D sương mù 25×25',
    shortName: 'Mê cung 3D',
    tagline: 'Đua chung 1 bản đồ mê cung 3D 25×25 với model người 3D · tầm nhìn 2 ô, tối đa 3 cờ',
    sizeLabel: '25×25 · 3D Chung Map',
    accent: '#38BDF8',
    metricLabel: 'Số bước',
    emoji: '🧊',
  },
  {
    id: 'sprint1024',
    name: '1024 chạy nước rút',
    shortName: '1024 Sprint',
    tagline: 'Ghép ô tạo số 1024 nhanh nhất · bị kẹt chơi lại (+20s)',
    sizeLabel: '4×4 · Mục tiêu 1024',
    accent: '#F59E0B',
    metricLabel: 'Ô lớn nhất',
    emoji: '🎯',
  },
  {
    id: 'millionaire',
    name: 'Ai là triệu phú',
    shortName: 'Triệu phú',
    tagline: '15 câu hỏi đồng thời · cộng dồn thời gian, nhiều câu đúng hơn thắng',
    sizeLabel: '15 câu · <60s/câu',
    accent: '#FBBF24',
    metricLabel: 'Số câu đúng',
    emoji: '💎',
  },
  {
    id: 'hanoi',
    name: 'Tháp Hà Nội biến thể',
    shortName: 'Tháp Hà Nội',
    tagline: 'Chuyển tự do mọi cọc · biến thể xáo trộn 7–8 đĩa hoặc xen kẽ Chẵn/Lẻ',
    sizeLabel: '3 cọc · Biến thể',
    accent: '#F97316',
    metricLabel: 'Số bước',
    emoji: '🗼',
  },
  {
    id: 'yinyang',
    name: 'Thái Cực Đồ (Yin-Yang 6×6)',
    shortName: 'Thái Cực Đồ',
    tagline: 'Đặt quân Âm ● & Dương ○ thành 2 cụm liên thông · cấm khối 2×2 đồng màu',
    sizeLabel: '6×6 · Trung bình',
    accent: '#E2E8F0',
    metricLabel: 'Ô đã điền',
    emoji: '☯️',
  },
  {
    id: 'tents',
    name: 'Cắm lều 8×8 (Tents)',
    shortName: 'Cắm lều',
    tagline: 'Đặt lều cạnh cây theo số hàng/cột · lều không chạm nhau kể cả chéo',
    sizeLabel: '8×8 · Trung bình',
    accent: '#22C55E',
    metricLabel: 'Lều đã đặt',
    emoji: '⛺',
  },
  {
    id: 'shingoki',
    name: 'Shingoki 5×5',
    shortName: 'Shingoki 5×5',
    tagline: 'Nối 1 vòng khép kín qua các nút Trắng (đi thẳng) & Đen (rẽ góc) theo đúng tổng độ dài',
    sizeLabel: '5×5 · Vòng lặp logic',
    accent: '#2DD4BF',
    metricLabel: 'Số bước',
    emoji: '⭕',
  },
  {
    id: 'bomber',
    name: 'Đặt Bom 2D (BO3)',
    shortName: 'Đặt Bom 2D',
    tagline: 'Chế độ 1v1v1v1 hoặc 2vs2 · Đấu BO3 (thắng 2 ván) · Trúng bom loại ngay',
    sizeLabel: '15×13 · BO3',
    accent: '#F97316',
    metricLabel: 'Ván thắng',
    emoji: '💣',
  },
  {
    id: 'supermind',
    name: 'Siêu Trí Tuệ',
    shortName: 'Siêu Trí Tuệ',
    tagline: '2 chế độ: Olympic (loại dần từng vòng) hoặc Deathmatch (12 câu tính điểm → Top 2 Chung kết)',
    sizeLabel: 'Olympic · Deathmatch',
    accent: '#E11D48',
    metricLabel: 'Tổng điểm',
    emoji: '🧠',
  },
  {
    id: 'tankpvp',
    name: 'Tankzors Đối Kháng (4v4)',
    shortName: 'Tank PvP',
    tagline: '3 bản đồ chiến thuật · Bảo vệ 2 Lò HN & 1 Radar · Hạ 20/40 xe nâng cấp xe lính',
    sizeLabel: '36×22 · 3 Bản đồ · Tối đa 4v4',
    accent: '#EF4444',
    metricLabel: 'Hạ gục',
    emoji: '🛡️',
  },
  {
    id: 'gunbound',
    name: 'Gunbound Thor’s Hammer',
    shortName: 'Gunbound',
    tagline: 'Bắn tọa độ phá địa hình theo lượt qua lại 2 phe · PvP hoặc thêm Bot AI khi chơi một mình · 6 xe & Thor',
    sizeLabel: '6 Xe · 4 Bản đồ · PvP / Bot AI',
    accent: '#38BDF8',
    metricLabel: 'Hạ gục',
    emoji: '🎯',
  },
];

export const MILLIONAIRE_PRIZES: number[] = [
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

export const MILLIONAIRE_QUESTION_MS = 45_000;
export const MILLIONAIRE_NORMAL_BREAK_MS = 3_000;
export const MILLIONAIRE_MILESTONE_BREAK_MS = 5_000;

export interface MillionaireQuestion {
  so_cau: number;
  muc_do: string;
  chu_de: string;
  tien_thuong: number;
  cau_hoi: string;
  dap_an: Record<MillionaireOptionKey, string>;
  dap_an_dung: MillionaireOptionKey;
}

export interface MillionaireCustomDeck {
  ten: string;
  cau_hoi: MillionaireQuestion[];
}

export interface MillionaireConfig {
  source: 'random' | 'preset' | 'custom';
  presetId?: number;
  customDeck?: MillionaireCustomDeck | null;
  customDecks?: MillionaireCustomDeck[] | null;
  customDeckIndex?: number | null;
  customDeckName?: string | null;
  customDeckNames?: string[];
}

export const MILLIONAIRE_DEFAULT_DECK_LIST: { id: number; ten: string }[] = Array.from(
  { length: 10 },
  (_, i) => ({ id: i + 1, ten: `Bộ đề ${i + 1}` }),
);

export const SUPERMIND_QUESTIONS_PER_ROUND = 5;
export const SUPERMIND_NEXT_ROUND_QUESTIONS = 3;
export const SUPERMIND_OT_MAX_QUESTIONS = 3;
export const SUPERMIND_DEATHMATCH_QUAL_QUESTIONS = 12;
export const SUPERMIND_DEATHMATCH_FINAL_QUESTIONS = 3;
export const SUPERMIND_DEATHMATCH_EASY_COUNT = 4;
export const SUPERMIND_DEATHMATCH_MEDIUM_COUNT = 5;
export const SUPERMIND_DEATHMATCH_HARD_COUNT = 3;
export const SUPERMIND_QUESTION_MS = 20_000;
export const SUPERMIND_REVEAL_MS = 3_200;
export const SUPERMIND_ROUND_END_MS = 5_500;

export interface SupermindConfig {
  topic: SupermindTopic;
  mode: SupermindMode;
}

export const SUPERMIND_MODE_OPTIONS: {
  id: SupermindMode;
  label: string;
  shortLabel: string;
  desc: string;
  emoji: string;
  badge: string;
}[] = [
  {
    id: 'olympic',
    label: 'Olympic',
    shortLabel: 'Olympic',
    desc: 'Loại dần sau mỗi vòng (V1: 5 câu, V2+: 3 câu). 2 người cuối vào Chung kết 5 câu + OT.',
    emoji: '🏅',
    badge: 'Loại dần',
  },
  {
    id: 'deathmatch',
    label: 'Deathmatch',
    shortLabel: 'Deathmatch',
    desc: '12 câu chung (4 dễ · 5 trung bình · 3 khó). Top 2 cao điểm nhất vào Chung kết 3 câu khó.',
    emoji: '⚔️',
    badge: '12 câu → Top 2',
  },
];

export const SUPERMIND_TOPIC_OPTIONS: {
  id: SupermindTopic;
  label: string;
  shortLabel: string;
  desc: string;
  emoji: string;
}[] = [
  {
    id: 'science',
    label: 'Khoa học thường thức',
    shortLabel: 'Khoa học',
    desc: 'Trộn ngẫu nhiên toàn bộ kho câu hỏi, không lặp chủ đề liền kề',
    emoji: '🧪',
  },
  {
    id: 'flags',
    label: 'Quốc kỳ các nước',
    shortLabel: 'Quốc kỳ',
    desc: 'Nhận diện lá cờ của 230+ quốc gia & vùng lãnh thổ',
    emoji: '🏳️',
  },
  {
    id: 'capitals',
    label: 'Thủ đô các nước',
    shortLabel: 'Thủ đô',
    desc: 'Ngân hàng 220+ câu hỏi thủ đô khắp 5 châu',
    emoji: '🏛️',
  },
  {
    id: 'math',
    label: 'Tính nhẩm (+ − × ÷)',
    shortLabel: 'Tính nhẩm',
    desc: 'Phép tính ngẫu nhiên không lặp, tăng dần độ khó',
    emoji: '🧮',
  },
];

export type BomberMatchMode = 'ffa' | 'team';
export type BomberTeam = 'red' | 'blue';
export type BomberItemType = 'bomb' | 'flame' | 'speed' | 'kick' | 'max_flame' | 'shield';

export interface BomberConfig {
  matchMode: BomberMatchMode;
  teams: Record<string, BomberTeam>;
}

export interface BomberBombState {
  id: string;
  ownerId: string;
  ownerTeam: BomberTeam | null;
  gx: number;
  gy: number;
  x?: number;
  y?: number;
  range: number;
  fuseRemainingMs: number;
  fuseTotalMs: number;
  vx: number;
  vy: number;
}

export interface BomberBlastCell {
  gx: number;
  gy: number;
  dir: 'center' | 'h' | 'v';
  ownerId: string;
  remainingMs: number;
}

export interface BomberItemDrop {
  id: string;
  gx: number;
  gy: number;
  type: BomberItemType;
}

export interface BomberKillFeedItem {
  id: string;
  text: string;
  createdAt: number;
}

export interface BomberPlayerState {
  playerId: string;
  name: string;
  avatarId: number;
  isBot?: boolean;
  slotIndex: number;
  team: BomberTeam | null;
  color: string;
  x: number;
  y: number;
  facing: 'down' | 'up' | 'left' | 'right';
  moving: boolean;
  alive: boolean;
  shield: boolean;
  maxBombs: number;
  activeBombs: number;
  flameRange: number;
  speedLevel: number;
  hasKick: boolean;
  roundWins: number;
  kills: number;
  eliminatedOrder: number | null;
}

export interface BomberPublicState {
  matchMode: BomberMatchMode;
  bo3CurrentRound: number;
  bo3TargetWins: number;
  phase: 'playing' | 'round_break' | 'match_end';
  phaseEndsAt: number | null;
  roundTimeLeftMs: number;
  suddenDeathActive: boolean;
  roundWinnerLabel: string | null;
  roundWinnerType: 'player' | 'team' | 'draw' | null;
  width: number;
  height: number;
  grid: number[];
  bombs: BomberBombState[];
  blasts: BomberBlastCell[];
  items: BomberItemDrop[];
  players: BomberPlayerState[];
  teamScores: { red: number; blue: number };
  killFeed: BomberKillFeedItem[];
}

export interface JigsawImageOption {
  id: JigsawImageId;
  label: string;
  url: string | null;
  cropBiasY: number;
}

export const JIGSAW_IMAGE_OPTIONS: JigsawImageOption[] = [
  {
    id: 'meme_1',
    label: 'Ảnh 1',
    url: '/assets/aistudio/image_2a395af5.png',
    cropBiasY: 0.35,
  },
  {
    id: 'meme_2',
    label: 'Ảnh 2',
    url: '/assets/aistudio/image_bba36583.png',
    cropBiasY: 0.2,
  },
  {
    id: 'meme_3',
    label: 'Ảnh 3',
    url: '/assets/aistudio/image_d9f3d0f5.png',
    cropBiasY: 0.25,
  },
  {
    id: 'procedural',
    label: 'Tranh ngẫu nhiên',
    url: null,
    cropBiasY: 0.5,
  },
];

export const JIGSAW_IMAGE_BY_ID: Record<JigsawImageId, JigsawImageOption> = JIGSAW_IMAGE_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<JigsawImageId, JigsawImageOption>,
);

export const GAME_BY_ID: Record<GameType, GameCatalogItem> = GAME_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GameType, GameCatalogItem>,
);

export const ROUND_DURATION_MS = 10 * 60 * 1000;
export const SERIES_BREAK_MS = 15 * 1000;
export const RECONNECT_GRACE_MS = 10 * 60 * 1000;

export interface PlayerPublic {
  id: string;
  name: string;
  tagName?: string;
  avatarId: number;
  avatarUrl?: string | null;
  joinedAt: number;
  ready: boolean;
  connected: boolean;
  disconnectDeadline: number | null;
  eliminatedAtRound: number | null;
}

export interface RoomConfig {
  mode: GameMode;
  games: GameType[];
  jigsawImageId?: JigsawImageId;
  millionaireConfig?: MillionaireConfig;
  bomberConfig?: BomberConfig;
  supermindConfig?: SupermindConfig;
  tankpvpConfig?: TankPvpConfig;
  gunboundConfig?: GunboundConfig;
}

export interface LobbyRoomSummary {
  id: string;
  name: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  mode: GameMode;
  games: GameType[];
  status: RoomStatus;
  hasPassword: boolean;
  createdAt: number;
}

export interface RoundPlayerEntry {
  playerId: string;
  name: string;
  tagName?: string;
  avatarId: number;
  avatarUrl?: string | null;
  status: PlayerRoundStatus;
  progress: number;
  moves: number;
  finishTimeMs: number | null;
  failReason: string | null;
  forfeited?: boolean;
  timedOut?: boolean;
  finishedOrder: number | null;
  connected: boolean;
  penaltyMs?: number;
  wordsFound?: number;
  lastWordAtMs?: number | null;
  bfsDist?: number | null;
  mazeCellIdx?: number | null;
  mazeFacing?: number;
  maxTile?: number;
  score?: number;
  progressDetail?: string;
  correctCount?: number;
  prizeWon?: number;
  millionaireOutcome?: 'playing' | 'stopped' | 'eliminated' | 'completed';
  bomberTeam?: BomberTeam | null;
  bomberWins?: number;
  bomberKills?: number;
  supermindScore?: number;
  supermindCorrect?: number;
  supermindEliminatedRound?: number | null;
  supermindWonByOT?: boolean;
  supermindIsWinner?: boolean;
  tankpvpTeam?: TankPvpTeam | null;
  tankpvpKills?: number;
  tankpvpDeaths?: number;
  tankpvpSoldierKills?: number;
  tankpvpDamageDealt?: number;
  tankpvpDamageTaken?: number;
  tankpvpStars?: number;
  tankpvpCoinsEarned?: number;
  tankpvpStarsEarned?: number;
  tankpvpWinner?: boolean;
  gunboundTeam?: GunboundTeam | null;
  gunboundMobile?: GunboundMobileId | null;
  gunboundKills?: number;
  gunboundBunges?: number;
  gunboundDamageDealt?: number;
  gunboundWinner?: boolean;
  meta?: {
    hintsUsed?: number;
    shufflesUsed?: number;
    undosUsed?: number;
    flips?: number;
    wrongSelections?: number;
    stuckResets?: number;
    penaltyMs?: number;
  };
}

export interface Maze3DActorState {
  playerId: string;
  name: string;
  avatarId: number;
  cellIdx: number | null;
  facing: number;
  stepCount: number;
  status: PlayerRoundStatus;
  stunRemainingMs?: number;
}

export interface MillionairePublicQuestion {
  so_cau: number;
  muc_do: string;
  chu_de: string;
  tien_thuong: number;
  cau_hoi: string;
  dap_an: Record<MillionaireOptionKey, string>;
  dap_an_dung?: MillionaireOptionKey;
}

export interface MillionairePublicPlayerState {
  playerId: string;
  name: string;
  avatarId: number;
  avatarUrl?: string | null;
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

export interface MillionairePublicState {
  deckId: number | null;
  deckName: string;
  totalQuestions: number;
  questionIndex: number;
  phase: 'question' | 'reveal';
  phaseStartedAt: number;
  phaseEndsAt: number;
  phaseDurationMs: number;
  questionDurationMs: number;
  isMilestoneBreak: boolean;
  question: MillionairePublicQuestion;
  players: MillionairePublicPlayerState[];
}

export interface SupermindPublicQuestion {
  id: string;
  topic: SupermindSubTopic;
  prompt: string;
  flagCode?: string;
  mathExpr?: string;
  scienceCategory?: string;
  scienceSubtopic?: string;
  scienceDifficulty?: string;
  explanation?: string | null;
  options: Record<SupermindOptionKey, string>;
  correctOption?: SupermindOptionKey;
}

export interface SupermindPublicPlayerState {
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
  totalScore: number;
  totalCorrectCount: number;
  totalTimeMs: number;
  finalCorrectCount: number;
  finalScore: number;
  otCorrectCount: number;
}

export interface SupermindPublicState {
  topic: SupermindTopic;
  mode: SupermindMode;
  roundNumber: number;
  isFinal: boolean;
  isOvertime: boolean;
  otQuestionNumber: number; // 0 when not OT, 1..3 during OT
  otMaxQuestions: number;
  questionIndex: number; // 0..4 normal, 0..2 OT
  questionsPerRound: number;
  phase: 'question' | 'reveal' | 'round_end';
  phaseStartedAt: number;
  phaseEndsAt: number;
  phaseDurationMs: number;
  questionDurationMs: number;
  question: SupermindPublicQuestion;
  players: SupermindPublicPlayerState[];
  lastEliminatedPlayerId: string | null;
  lastEliminatedPlayerName: string | null;
  roundEndBanner: string | null;
  nextIsFinal: boolean;
  nextIsOvertime: boolean;
  winnerPlayerId: string | null;
  winReason: 'last_standing' | 'final_correct' | 'ot_sudden_death' | 'ot_score' | null;
}

export interface RoundPublicState {
  index: number;
  totalRounds: number;
  gameType: GameType;
  seed: number;
  jigsawImageId?: JigsawImageId;
  startedAt: number | null;
  endsAt: number | null;
  durationMs: number;
  countdownValue: number | null;
  entries: RoundPlayerEntry[];
  lastFinishedPlayerId?: string | null;
  endedReason?: 'all_done' | 'timeout' | null;
  millionaire?: MillionairePublicState | null;
  bomber?: BomberPublicState | null;
  supermind?: SupermindPublicState | null;
  tankpvp?: TankPvpPublicState | null;
  gunbound?: GunboundPublicState | null;
}

export interface SeriesPlayerSummary {
  playerId: string;
  name: string;
  avatarId: number;
  avatarUrl?: string | null;
  roundTimes: (number | null)[];
  roundMoves: (number | null)[];
  roundStatuses: ('finished' | 'forfeited' | 'failed' | 'pending' | 'eliminated')[];
  roundReasons?: (string | null)[];
  totalTimeMs: number;
  totalMoves: number;
  completedRounds: number;
  eliminatedAtRound: number | null;
  failReason: string | null;
  inRoom: boolean;
}

export interface SeriesPublicState {
  games: GameType[];
  currentRoundIndex: number;
  nextRoundStartsAt: number | null;
  earlyEnded: boolean;
  standings: SeriesPlayerSummary[];
}

export interface SupermindPrepStatus {
  status: 'idle' | 'loading' | 'ready' | 'error';
  topic: SupermindTopic;
  mode: SupermindMode;
  questionCount: number;
}

export interface RoomPublicState {
  id: string;
  name: string;
  maxPlayers: number;
  hasPassword: boolean;
  hostId: string;
  status: RoomStatus;
  config: RoomConfig;
  supermindPrepStatus?: SupermindPrepStatus | null;
  players: PlayerPublic[];
  round: RoundPublicState | null;
  series: SeriesPublicState | null;
  serverNow: number;
}

export interface FinishProof {
  gameType: GameType;
  seed: number;
  moves: number;
  completedUnits: number;
  digest: string;
  meta?: {
    hintsUsed?: number;
    shufflesUsed?: number;
    undosUsed?: number;
    flips?: number;
    wrongSelections?: number;
    stuckResets?: number;
  };
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}
