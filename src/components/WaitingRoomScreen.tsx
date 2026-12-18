import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Crown,
  FileJson,
  Image as ImageIcon,
  Lock,
  Play,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  UserMinus,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import {
  GAME_BY_ID,
  GAME_CATALOG,
  JIGSAW_IMAGE_OPTIONS,
  MILLIONAIRE_DEFAULT_DECK_LIST,
} from '../shared/types';
import type {
  BomberConfig,
  BomberMatchMode,
  BomberTeam,
  GameMode,
  GameType,
  JigsawImageId,
  MillionaireConfig,
  PlayerPublic,
  RoomPublicState,
} from '../shared/types';
import { normalizeBomberTeams } from '../games/bomberEngine';
import {
  parseCustomMillionaireDecks,
  SAMPLE_MILLIONAIRE_DECK_JSON,
} from '../utils/millionaireDeck';
import { AvatarBadge } from './AvatarBadge';
import { ConfirmModal } from './ConfirmModal';
import { ChristmasTreeSvg, ColorModeToggleButton, HolidayGarland, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import type { ColorMode } from './FestiveDecor';
import { sound } from '../utils/sound';

const REINDEER_EMBLEM_URL = '/src/assets/images/noel_reindeer_emblem_1797578371846.jpg';

type GameCategoryFilter = 'all' | 'action' | 'logic' | 'visual';

const GAME_CATEGORY_GROUPS: {
  id: GameCategoryFilter;
  label: string;
  ids?: GameType[];
}[] = [
  { id: 'all', label: 'Tất cả (18)' },
  {
    id: 'action',
    label: 'Đối kháng & Tốc độ',
    ids: ['bomber', 'fogmaze3d', 'fogmaze', 'sprint1024', 'pikachu', 'memory', 'millionaire'],
  },
  {
    id: 'logic',
    label: 'Logic & Số',
    ids: ['sudoku', 'minesweeper', 'yinyang', 'tents', 'shingoki', 'hanoi', 'klotski'],
  },
  {
    id: 'visual',
    label: 'Hình & Từ vựng',
    ids: ['sliding', 'watersort', 'jigsaw', 'wordsearch'],
  },
];

interface WaitingRoomScreenProps {
  room: RoomPublicState;
  myPlayerId: string;
  soundEnabled: boolean;
  snowEnabled: boolean;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onToggleSound: () => void;
  onToggleSnow: () => void;
  onLeave: () => void;
  onSetReady: (ready: boolean) => void;
  onTransferHost: (targetId: string) => void;
  onKick: (targetId: string) => void;
  onSetConfig: (
    mode: GameMode,
    games: GameType[],
    jigsawImageId?: JigsawImageId,
    millionaireConfig?: MillionaireConfig,
    bomberConfig?: BomberConfig,
  ) => void;
  onSetBomberTeam: (team: BomberTeam, targetPlayerId?: string) => void;
  onStartGame: () => void;
}

export function WaitingRoomScreen({
  room,
  myPlayerId,
  soundEnabled,
  snowEnabled,
  colorMode,
  onToggleColorMode,
  onToggleSound,
  onToggleSnow,
  onLeave,
  onSetReady,
  onTransferHost,
  onKick,
  onSetConfig,
  onSetBomberTeam,
  onStartGame,
}: WaitingRoomScreenProps) {
  const isHost = room.hostId === myPlayerId;
  const me = room.players.find((p) => p.id === myPlayerId);
  const [copied, setCopied] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<GameCategoryFilter>('all');
  const [emblemImgFailed, setEmblemImgFailed] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    type: 'transfer' | 'kick';
    target: PlayerPublic;
  } | null>(null);

  const { mode, games } = room.config;
  const jigsawImageId: JigsawImageId = room.config.jigsawImageId ?? 'meme_1';
  const millionaireConfig: MillionaireConfig = room.config.millionaireConfig ?? {
    source: 'random',
    presetId: 1,
    customDeckName: null,
  };
  const bomberConfig: BomberConfig = room.config.bomberConfig ?? {
    matchMode: 'ffa',
    teams: {},
  };
  const hasJigsaw = games.includes('jigsaw');
  const hasMillionaire = games.includes('millionaire');
  const hasBomber = games.includes('bomber');
  const normalizedBomberTeams = normalizeBomberTeams(
    room.players.map((p) => p.id),
    bomberConfig.matchMode,
    bomberConfig.teams,
  );

  const [customJsonInput, setCustomJsonInput] = useState('');
  const [customInputError, setCustomInputError] = useState<string | null>(null);
  const [showCustomEditor, setShowCustomEditor] = useState(
    () => millionaireConfig.source === 'custom',
  );
  const [aiApiKeyInput, setAiApiKeyInput] = useState(() => localStorage.getItem('vibe_gemini_api_key') || '');
  const [isGeneratingAiDeck, setIsGeneratingAiDeck] = useState(false);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiGenSuccess, setAiGenSuccess] = useState<string | null>(null);
  const [aiDeckReady, setAiDeckReady] = useState(false);
  const [useAiGenMode, setUseAiGenMode] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requiredGames = mode === 'single' ? 1 : 3;
  const unreadyGuests = room.players.filter((p) => p.id !== room.hostId && !p.ready);

  let startDisabledReason = '';
  if (games.length < requiredGames) {
    startDisabledReason =
      mode === 'single'
        ? 'Hãy chọn 1 trò chơi để bắt đầu.'
        : `Chế độ Series cần chọn đủ 3 trò (đã chọn ${games.length}/3).`;
  } else if (hasMillionaire && useAiGenMode && !aiDeckReady) {
    startDisabledReason = 'Vui lòng bấm Tạo bộ đề bằng AI và đợi sinh thành công.';
  } else if (unreadyGuests.length > 0) {
    startDisabledReason = `Còn ${unreadyGuests.length} người chơi chưa nhấn Sẵn sàng.`;
  }

  const canStart = isHost && startDisabledReason === '';

  const handleGenerateAiDeck = async () => {
    const key = aiApiKeyInput.trim();
    if (!key) {
      setAiGenError('Vui lòng nhập Gemini API Key để tạo đề.');
      return;
    }
    localStorage.setItem('vibe_gemini_api_key', key);
    setIsGeneratingAiDeck(true);
    setAiDeckReady(false);
    setAiGenError(null);
    setAiGenSuccess(null);
    sound.playSelect();

    try {
      const res = await fetch('/api/generate-millionaire-deck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: key }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.deck) {
        throw new Error(data.error || 'Lỗi kết nối tới server tạo đề AI.');
      }

      const deck = data.deck;
      const parsed = parseCustomMillionaireDecks(JSON.stringify(deck));
      if (!parsed.ok) {
        throw new Error(parsed.error || 'Bộ đề do AI tạo không đúng định dạng 15 câu.');
      }

      const validDeck = parsed.decks[0];
      onSetConfig(mode, games, jigsawImageId, {
        source: 'custom',
        presetId: millionaireConfig.presetId ?? 1,
        customDeck: validDeck,
        customDecks: [validDeck],
        customDeckIndex: 0,
        customDeckName: validDeck.ten,
        customDeckNames: [validDeck.ten],
      });
      setShowCustomEditor(false);
      setAiDeckReady(true);
      setUseAiGenMode(true);
      setAiGenSuccess(`Tạo thành công bộ đề: "${validDeck.ten}" (15 câu). Nội dung đã được ẩn và sẵn sàng vào game!`);
      sound.playFinish();
    } catch (err: any) {
      setAiDeckReady(false);
      setAiGenError(err?.message || 'Không thể tạo bộ đề bằng AI.');
      sound.playError();
    } finally {
      setIsGeneratingAiDeck(false);
    }
  };

  const handleCopyCode = async () => {
    sound.playClick();
    try {
      await navigator.clipboard.writeText(room.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in iframe fallback
    }
  };

  const handleModeChange = (nextMode: GameMode) => {
    if (!isHost || nextMode === mode) return;
    sound.playSelect();
    if (nextMode === 'single') {
      const nextGames: GameType[] = games.length > 0 ? [games[0]] : ['sliding'];
      onSetConfig('single', nextGames, jigsawImageId, millionaireConfig);
    } else {
      const defaults: GameType[] = ['sliding', 'watersort', 'pikachu'];
      const merged = [...games];
      for (const d of defaults) {
        if (merged.length >= 3) break;
        if (!merged.includes(d)) merged.push(d);
      }
      onSetConfig('series', merged.slice(0, 3), jigsawImageId, millionaireConfig);
    }
  };

  const handleToggleGame = (gameId: GameType) => {
    if (!isHost) return;
    sound.playSelect();
    if (mode === 'single') {
      onSetConfig('single', [gameId], jigsawImageId, millionaireConfig);
      return;
    }
    if (games.includes(gameId)) {
      onSetConfig(
        'series',
        games.filter((g) => g !== gameId),
        jigsawImageId,
        millionaireConfig,
      );
    } else if (games.length < 3) {
      onSetConfig('series', [...games, gameId], jigsawImageId, millionaireConfig);
    } else {
      sound.playError();
    }
  };

  const handleSelectJigsawImage = (nextImg: JigsawImageId) => {
    if (!isHost || nextImg === jigsawImageId) return;
    sound.playSelect();
    onSetConfig(mode, games, nextImg, millionaireConfig);
  };

  const customDeckNames = millionaireConfig.customDeckNames ?? [];
  const customDeckIndex =
    millionaireConfig.customDeckIndex === undefined ? 0 : millionaireConfig.customDeckIndex;

  const handleSelectMillionaireSource = (
    source: 'random' | 'preset' | 'custom',
    presetId?: number,
  ) => {
    if (!isHost) return;
    sound.playSelect();
    setUseAiGenMode(false);
    setAiDeckReady(false);
    setAiGenError(null);
    setAiGenSuccess(null);
    if (source === 'custom') {
      setShowCustomEditor(true);
      if (millionaireConfig.customDeckName || customDeckNames.length > 0) {
        onSetConfig(mode, games, jigsawImageId, {
          ...millionaireConfig,
          source: 'custom',
        });
      }
      return;
    }
    setShowCustomEditor(false);
    setCustomInputError(null);
    onSetConfig(mode, games, jigsawImageId, {
      ...millionaireConfig,
      source,
      presetId: presetId ?? millionaireConfig.presetId ?? 1,
    });
  };

  const handleSelectCustomDeckIndex = (idx: number | null) => {
    if (!isHost) return;
    sound.playSelect();
    const len = customDeckNames.length;
    const finalIdx = idx === null && len > 0 ? Math.floor(Math.random() * len) : idx;
    onSetConfig(mode, games, jigsawImageId, {
      source: 'custom',
      presetId: millionaireConfig.presetId ?? 1,
      customDeckIndex: finalIdx,
    });
  };

  const handleApplyCustomDeck = (rawOverride?: string) => {
    if (!isHost) return;
    const text = (rawOverride ?? customJsonInput).trim();
    if (!text) {
      // Empty bar falls back to random from the 10 built-in sets
      setCustomInputError(null);
      sound.playSelect();
      onSetConfig(mode, games, jigsawImageId, {
        source: 'random',
        presetId: millionaireConfig.presetId ?? 1,
        customDeck: null,
        customDecks: null,
        customDeckIndex: null,
        customDeckName: null,
        customDeckNames: [],
      });
      return;
    }
    const parsed = parseCustomMillionaireDecks(text);
    if (!parsed.ok) {
      sound.playError();
      setCustomInputError(parsed.error);
      return;
    }
    setCustomInputError(null);
    sound.playMatch();
    onSetConfig(mode, games, jigsawImageId, {
      source: 'custom',
      presetId: millionaireConfig.presetId ?? 1,
      customDecks: parsed.decks,
      customDeckIndex: 0,
      customDeckName: parsed.decks[0].ten,
      customDeckNames: parsed.decks.map((d) => d.ten),
    });
  };

  const handleClearCustomDeck = () => {
    if (!isHost) return;
    sound.playClick();
    setCustomJsonInput('');
    setCustomInputError(null);
    setShowCustomEditor(false);
    onSetConfig(mode, games, jigsawImageId, {
      source: 'random',
      presetId: millionaireConfig.presetId ?? 1,
      customDeck: null,
      customDecks: null,
      customDeckIndex: null,
      customDeckName: null,
      customDeckNames: [],
    });
  };

  const handleMoveGame = (index: number, delta: -1 | 1) => {
    if (!isHost) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= games.length) return;
    sound.playClick();
    const copy = [...games];
    const tmp = copy[index];
    copy[index] = copy[nextIdx];
    copy[nextIdx] = tmp;
    onSetConfig('series', copy, jigsawImageId, millionaireConfig);
  };

  const activeCategoryGroup = GAME_CATEGORY_GROUPS.find((c) => c.id === categoryFilter);
  const visibleCatalog =
    activeCategoryGroup?.ids
      ? GAME_CATALOG.filter((g) => activeCategoryGroup.ids!.includes(g.id))
      : GAME_CATALOG;

  return (
    <div className="min-h-screen arena-backdrop m3-waiting-room flex flex-col relative">
      {/* Top Bar */}
      <header className="border-b border-[#F5C451]/18 bg-[#0A1C13]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onLeave();
            }}
            className="min-h-[44px] px-3 -ml-2 rounded-xl hover:bg-white/10 text-amber-50 hover:text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Rời phòng</span>
          </button>

          <div className="min-w-0 text-center">
            <h1 className="font-display text-base sm:text-lg font-bold text-white truncate flex items-center justify-center gap-1.5">
              <SantaHatSvg className="w-5 h-5 shrink-0" />
              <span className="truncate">{room.name}</span>
              {room.hasPassword && <Lock className="w-3.5 h-3.5 text-[#F5C451] shrink-0" />}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="min-h-[44px] px-3 rounded-xl bg-[#132E21] hover:bg-[#1A3D2C] border border-[#F5C451]/25 text-xs font-mono font-semibold text-amber-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Sao chép mã phòng"
            >
              <span>#{room.id}</span>
              {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5 text-amber-100/60" />}
            </button>
            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
            <button
              type="button"
              onClick={onToggleSound}
              className="w-11 h-11 rounded-xl hover:bg-white/10 text-amber-100/80 hover:text-white inline-flex items-center justify-center transition-colors shrink-0"
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            >
              {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
            </button>
          </div>
        </div>
        <HolidayGarland />
      </header>

      <main className="relative z-20 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Players List */}
        <section className="lg:col-span-5 rounded-3xl bg-[#132E21] border border-[#F5C451]/25 overflow-hidden shadow-xl">
          <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
          <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl overflow-hidden border border-[#F5C451]/50 bg-[#0A1C13] shrink-0">
                {!emblemImgFailed ? (
                  <img
                    src={REINDEER_EMBLEM_URL}
                    alt="Tuần lộc Giáng Sinh"
                    referrerPolicy="no-referrer"
                    onError={() => setEmblemImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ChristmasTreeSvg className="w-full h-full p-0.5" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-white leading-tight">Người chơi</h2>
                <p className="text-xs text-amber-100/70 font-mono tabular-nums">
                  {room.players.length}/{room.maxPlayers} thành viên
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-[#F5C451]">Phòng chờ</span>
          </div>

          <div className="divide-y divide-[#F5C451]/12">
            {room.players.map((p) => {
              const pIsHost = p.id === room.hostId;
              const pIsMe = p.id === myPlayerId;
              return (
                <div
                  key={p.id}
                  className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge avatarId={p.avatarId} size="md" dimmed={!p.connected} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <span className="truncate">{p.name}</span>
                        {pIsMe && <span className="text-xs font-normal text-emerald-100/60">(Bạn)</span>}
                        {pIsHost && (
                          <Crown className="w-4 h-4 text-[#F5C451] shrink-0" aria-label="Chủ phòng" />
                        )}
                      </div>
                      <div className="text-xs mt-0.5 flex flex-wrap items-center gap-1.5">
                        {!p.connected ? (
                          <span className="inline-flex items-center gap-1 text-[#F59E0B] font-medium">
                            <WifiOff className="w-3 h-3" />
                            <span>Mất kết nối (chờ 90s)</span>
                          </span>
                        ) : pIsHost ? (
                          <span className="text-[#F5C451] font-semibold">Chủ phòng · Sẵn sàng</span>
                        ) : p.ready ? (
                          <span className="text-[#34D399] font-semibold">Đã sẵn sàng</span>
                        ) : (
                          <span className="text-emerald-100/55">Chưa sẵn sàng</span>
                        )}
                        {hasBomber && bomberConfig.matchMode === 'team' && (
                          <span
                            className={`text-[11px] font-bold ${
                              normalizedBomberTeams[p.id] === 'red'
                                ? 'text-[#FB7185]'
                                : 'text-[#38BDF8]'
                            }`}
                          >
                            · {normalizedBomberTeams[p.id] === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {hasBomber && bomberConfig.matchMode === 'team' && (pIsMe || isHost) && (
                      <div className="inline-flex rounded-lg bg-[#0C1B17] border border-emerald-200/15 p-0.5 mr-1">
                        <button
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            onSetBomberTeam('red', isHost ? p.id : undefined);
                          }}
                          className={`min-h-[32px] px-2 rounded-md text-[11px] font-bold transition-colors ${
                            normalizedBomberTeams[p.id] === 'red'
                              ? 'bg-[#E11D48] text-white'
                              : 'text-emerald-100/60 hover:text-white'
                          }`}
                          title="Chuyển sang Đội Đỏ"
                        >
                          Đỏ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            onSetBomberTeam('blue', isHost ? p.id : undefined);
                          }}
                          className={`min-h-[32px] px-2 rounded-md text-[11px] font-bold transition-colors ${
                            normalizedBomberTeams[p.id] === 'blue'
                              ? 'bg-[#0284C7] text-white'
                              : 'text-emerald-100/60 hover:text-white'
                          }`}
                          title="Chuyển sang Đội Xanh"
                        >
                          Xanh
                        </button>
                      </div>
                    )}

                    {isHost && !pIsMe && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            sound.playClick();
                            setConfirmAction({ type: 'transfer', target: p });
                          }}
                          className="w-11 h-11 rounded-xl hover:bg-[#F5C451]/15 text-emerald-100/75 hover:text-[#F5C451] inline-flex items-center justify-center transition-colors"
                          title={`Trao quyền chủ phòng cho ${p.name}`}
                          aria-label={`Trao quyền chủ phòng cho ${p.name}`}
                        >
                          <Crown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.playClick();
                            setConfirmAction({ type: 'kick', target: p });
                          }}
                          className="w-11 h-11 rounded-xl hover:bg-[#EF4444]/15 text-emerald-100/75 hover:text-[#EF4444] inline-flex items-center justify-center transition-colors"
                          title={`Mời ${p.name} ra khỏi phòng`}
                          aria-label={`Mời ${p.name} ra khỏi phòng`}
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Primary action box */}
          <div className="pt-4 border-t border-[#F5C451]/15 space-y-2.5">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() => {
                    sound.playClick();
                    onStartGame();
                  }}
                  className="w-full min-h-[52px] px-6 rounded-2xl bg-[#D92B3A] hover:bg-[#B91C2B] disabled:bg-[#0F261B] disabled:text-amber-100/40 disabled:border disabled:border-amber-100/10 border border-[#F5C451]/45 text-white font-display font-bold text-base inline-flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#D92B3A]/25 whitespace-nowrap"
                >
                  <Play className="w-5 h-5 fill-current text-[#F5C451]" />
                  <span>Bắt đầu trận đấu</span>
                </button>
                {startDisabledReason ? (
                  <p className="text-xs font-medium text-[#F5C451] text-center leading-snug">
                    {startDisabledReason}
                  </p>
                ) : room.players.length === 1 ? (
                  <p className="text-xs text-amber-100/70 text-center leading-snug">
                    Đang có 1 người — bạn có thể bấm bắt đầu ngay để chơi thử hoặc đợi bạn bè vào phòng.
                  </p>
                ) : (
                  <p className="text-xs text-[#34D399] text-center font-medium">
                    Tất cả thành viên đã sẵn sàng!
                  </p>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    sound.playSelect();
                    onSetReady(!me?.ready);
                  }}
                  className={`w-full min-h-[52px] px-6 rounded-2xl font-display font-bold text-base inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    me?.ready
                      ? 'bg-[#1A3D2C] hover:bg-[#234F3A] text-amber-50 border border-[#F5C451]/25'
                      : 'bg-[#22C55E] hover:bg-[#16A34A] text-[#051B0D] shadow-lg shadow-[#22C55E]/15'
                  }`}
                >
                  {me?.ready ? (
                    <>
                      <X className="w-5 h-5" />
                      <span>Hủy sẵn sàng</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-5 h-5 stroke-[2.5]" />
                      <span>Sẵn sàng</span>
                    </>
                  )}
                </button>
                <p className="text-xs text-amber-100/70 text-center">
                  {me?.ready
                    ? 'Đang chờ chủ phòng bấm bắt đầu...'
                    : 'Nhấn Sẵn sàng để chủ phòng có thể bắt đầu.'}
                </p>
              </>
            )}
          </div>
          </div>
        </section>

        {/* Right: Mode & Game Selector */}
        <section className="lg:col-span-7 rounded-3xl bg-[#132E21] border border-[#F5C451]/25 overflow-hidden shadow-xl">
          <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
          <div className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <ChristmasTreeSvg className="w-7 h-7 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-bold text-white leading-tight">Cấu hình trận đấu</h2>
                <p className="text-xs text-amber-100/70">
                  {isHost
                    ? 'Chọn chế độ và trò chơi — đồng bộ trực tiếp với cả phòng'
                    : 'Chỉ chủ phòng được thay đổi cấu hình'}
                </p>
              </div>
            </div>

            {/* Segmented Mode Control */}
            <div className="inline-flex p-1 rounded-xl bg-[#0F261B] border border-[#F5C451]/20 self-start sm:self-auto">
              <button
                type="button"
                disabled={!isHost}
                onClick={() => handleModeChange('single')}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                  mode === 'single'
                    ? 'bg-[#F5C451] text-[#0A1C13]'
                    : 'text-amber-100/75 hover:text-white disabled:hover:text-amber-100/75'
                }`}
              >
                Game lẻ
              </button>
              <button
                type="button"
                disabled={!isHost}
                onClick={() => handleModeChange('series')}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                  mode === 'series'
                    ? 'bg-[#D92B3A] text-white'
                    : 'text-amber-100/75 hover:text-white disabled:hover:text-amber-100/75'
                }`}
              >
                Series (3 màn)
              </button>
            </div>
          </div>

          <p className="text-xs text-amber-50/85 leading-relaxed bg-[#0F261B]/85 rounded-xl px-3.5 py-2 border border-[#F5C451]/15">
            {mode === 'single'
              ? 'Đua 1 trò duy nhất (tối đa 10 phút) — xong sớm hơn thắng, hết giờ xếp theo tiến độ.'
              : 'Đua 3 trò liên tiếp, cộng dồn thời gian. Bỏ cuộc hoặc sai 3 lần (Dò mìn / Sudoku) tính +10:00 và vẫn đi tiếp.'}
          </p>

          {/* Categorized 3-Column Game Catalog */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100/70">
              <span className="font-semibold text-white text-sm">
                {mode === 'single' ? 'Chọn 1 trò chơi' : 'Chọn đúng 3 trò chơi'}
              </span>
              <span className="font-mono tabular-nums">
                Đã chọn {games.length}/{requiredGames}
              </span>
            </div>

            {/* Category filter tabs */}
            <div
              className="flex items-center gap-1 p-1 rounded-xl bg-[#0F261B] border border-[#F5C451]/15 overflow-x-auto"
              role="tablist"
              aria-label="Phân loại trò chơi"
            >
              {GAME_CATEGORY_GROUPS.map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      sound.playClick();
                      setCategoryFilter(cat.id);
                    }}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#D92B3A] text-white font-bold shadow-sm'
                        : 'text-amber-100/75 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {visibleCatalog.map((game) => {
                const orderIdx = games.indexOf(game.id);
                const selected = orderIdx !== -1;
                const lockedOut = isHost && mode === 'series' && !selected && games.length >= 3;

                return (
                  <button
                    key={game.id}
                    type="button"
                    disabled={!isHost || lockedOut}
                    onClick={() => handleToggleGame(game.id)}
                    aria-pressed={selected}
                    title={`${game.name} — ${game.tagline}`}
                    className={`text-left min-h-[54px] px-2.5 py-2 rounded-xl border transition-all flex items-center gap-2.5 ${
                      selected
                        ? mode === 'series'
                          ? 'bg-[#D92B3A]/20 border-[#D92B3A] shadow-sm'
                          : 'bg-[#F5C451]/15 border-[#F5C451] shadow-sm'
                        : 'bg-[#0F261B]/85 border-[#F5C451]/15 hover:border-[#F5C451]/45 disabled:hover:border-[#F5C451]/15'
                    } ${lockedOut ? 'opacity-45' : ''}`}
                  >
                    <span className="text-xl leading-none shrink-0" aria-hidden="true">
                      {game.emoji}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs sm:text-[13px] font-bold text-white leading-tight truncate">
                        {game.shortName}
                      </div>
                      <div className="text-[11px] text-amber-100/65 mt-0.5 leading-tight truncate">
                        {game.sizeLabel}
                      </div>
                    </div>
                    {selected && (
                      <span
                        className={`w-5 h-5 rounded-md font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          mode === 'series'
                            ? 'bg-[#D92B3A] text-white'
                            : 'bg-[#F5C451] text-[#0A1C13]'
                        }`}
                      >
                        {mode === 'series' ? orderIdx + 1 : <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {mode === 'single' && games.length > 0 && (
              <div className="text-xs text-amber-100/80 px-1 pt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#F5C451]">{GAME_BY_ID[games[0]].name}:</span>
                <span className="text-amber-100/70">{GAME_BY_ID[games[0]].tagline}</span>
              </div>
            )}
          </div>

          {/* Jigsaw Image Picker */}
          {hasJigsaw && (
            <div className="pt-4 border-t border-emerald-200/15 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#E11D48] shrink-0" />
                  <h3 className="text-sm font-bold text-white">Chọn ảnh ghép Jigsaw</h3>
                </div>
                <span className="text-xs text-emerald-100/60">
                  {isHost ? 'Cắt 8×8 theo cùng seed' : 'Ảnh chủ phòng chọn'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {JIGSAW_IMAGE_OPTIONS.map((opt) => {
                  const active = jigsawImageId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => handleSelectJigsawImage(opt.id)}
                      aria-pressed={active}
                      className={`group relative rounded-2xl overflow-hidden border transition-all text-left min-h-[44px] focus-visible:outline-none ${
                        active
                          ? 'border-[#E11D48] ring-2 ring-[#E11D48]/60 bg-[#E11D48]/10'
                          : 'border-emerald-200/15 bg-[#0C1B17] hover:border-emerald-200/40 disabled:hover:border-emerald-200/15 opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="aspect-square w-full overflow-hidden bg-[#071310] relative">
                        {opt.url ? (
                          <img
                            src={opt.url}
                            alt={opt.label}
                            loading="lazy"
                            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                            style={{ objectPosition: `50% ${Math.round(opt.cropBiasY * 100)}%` }}
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-[#E11D48]/35 via-[#10241F] to-[#2DD4BF]/35 flex flex-col items-center justify-center gap-1.5 text-emerald-50">
                            <Sparkles className="w-6 h-6 text-[#F5C451]" />
                            <span className="text-[10px] font-semibold tracking-wide text-emerald-100/90">
                              Theo seed
                            </span>
                          </div>
                        )}

                        {active && (
                          <span className="absolute top-2 right-2 w-6 h-6 rounded-lg bg-[#E11D48] text-white flex items-center justify-center shadow-md">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="px-2.5 py-2 text-xs font-semibold text-white truncate text-center">
                        {opt.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Millionaire Deck Selector & Custom Deck Input Bar */}
          {hasMillionaire && (
            <div className="pt-4 border-t border-emerald-200/15 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-lg" aria-hidden="true">
                    💎
                  </span>
                  <h3 className="text-sm font-bold text-white">Bộ đề Ai là triệu phú (15 câu)</h3>
                </div>
                <span className="text-xs text-emerald-100/65">
                  {millionaireConfig.source === 'custom' && millionaireConfig.customDeckName
                    ? `Đề riêng: ${millionaireConfig.customDeckName}`
                    : millionaireConfig.source === 'preset'
                      ? `Đã chọn: Bộ đề ${millionaireConfig.presetId ?? 1}`
                      : 'Mặc định: Ngẫu nhiên từ 10 bộ đề'}
                </span>
              </div>

              {isHost ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectMillionaireSource('random')}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        !useAiGenMode && millionaireConfig.source === 'random'
                          ? 'bg-[#F5C451]/15 border-[#F5C451] text-[#F5C451]'
                          : 'bg-[#0C1B17] border-emerald-200/15 text-emerald-100/80 hover:border-emerald-200/40'
                      }`}
                    >
                      <Shuffle className="w-3.5 h-3.5 shrink-0" />
                      <span>Ngẫu nhiên (10 bộ)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleSelectMillionaireSource('preset', millionaireConfig.presetId ?? 1)
                      }
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        !useAiGenMode && millionaireConfig.source === 'preset'
                          ? 'bg-[#2DD4BF]/15 border-[#2DD4BF] text-[#2DD4BF]'
                          : 'bg-[#0C1B17] border-emerald-200/15 text-emerald-100/80 hover:border-emerald-200/40'
                      }`}
                    >
                      <FileJson className="w-3.5 h-3.5 shrink-0" />
                      <span>Chọn bộ có sẵn</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectMillionaireSource('custom')}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        !useAiGenMode && (millionaireConfig.source === 'custom' || showCustomEditor)
                          ? 'bg-[#E11D48]/15 border-[#E11D48] text-[#FB7185]'
                          : 'bg-[#0C1B17] border-emerald-200/15 text-emerald-100/80 hover:border-emerald-200/40'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>Nhập đề mới</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      sound.playSelect();
                      setUseAiGenMode((prev) => {
                        const next = !prev;
                        if (next) {
                          setShowCustomEditor(false);
                          setCustomInputError(null);
                        }
                        return next;
                      });
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      useAiGenMode
                        ? 'bg-[#2DD4BF]/15 border-[#2DD4BF] text-[#2DD4BF]'
                        : 'bg-[#0C1B17] border-emerald-200/15 text-emerald-100/80 hover:border-emerald-200/40'
                    }`}
                  >
                    <span className="text-base" aria-hidden="true">✨</span>
                    <span>Tạo đề bằng Gemini AI (Bác Lại Văn Sâm)</span>
                  </button>

                  {useAiGenMode && (
                    <div className="rounded-2xl bg-[#0C1B17] border border-[#2DD4BF]/30 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                          <span>🤖</span>
                          <span>Tạo bộ đề 15 câu bằng Gemini AI (gemini-3.5-flash-lite)</span>
                        </span>
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="password"
                            value={aiApiKeyInput}
                            onChange={(e) => setAiApiKeyInput(e.target.value)}
                            placeholder="Dán Gemini API Key của bạn vào đây..."
                            className="flex-1 min-h-[38px] rounded-xl bg-[#071310] border border-emerald-200/20 focus:border-[#2DD4BF] focus:outline-none px-3 py-1.5 text-xs font-mono text-emerald-50 placeholder:text-emerald-100/35"
                          />
                          <button
                            type="button"
                            disabled={isGeneratingAiDeck}
                            onClick={handleGenerateAiDeck}
                            className="min-h-[38px] px-4 rounded-xl bg-[#2DD4BF] hover:bg-[#14B8A6] disabled:opacity-50 text-[#071310] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 transition-colors shadow-sm"
                          >
                            {isGeneratingAiDeck ? (
                              <>
                                <span className="w-3.5 h-3.5 border-2 border-[#071310] border-t-transparent rounded-full animate-spin" />
                                <span>Đang gen đề...</span>
                              </>
                            ) : (
                              <>
                                <span>✨ Bấm gen đề</span>
                              </>
                            )}
                          </button>
                        </div>

                        {aiGenError && (
                          <p className="text-xs text-[#FCA5A5] font-medium">{aiGenError}</p>
                        )}

                        {aiGenSuccess && (
                          <p className="text-xs text-[#34D399] font-semibold flex items-center gap-1.5">
                            <Check className="w-3.5 h-3.5" />
                            <span>{aiGenSuccess}</span>
                          </p>
                        )}

                        <p className="text-[11px] text-emerald-100/60 leading-relaxed">
                          Đề do AI tạo sẽ được nạp và tự động ẩn nội dung với người chơi khác. Khi gen đề thành công và mọi người sẵn sàng hết, nút Vào game sẽ được enable.
                        </p>
                      </div>
                    </div>
                  )}

                  {!useAiGenMode && millionaireConfig.source === 'preset' && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {MILLIONAIRE_DEFAULT_DECK_LIST.map((deck) => {
                        const active = (millionaireConfig.presetId ?? 1) === deck.id;
                        return (
                          <button
                            key={deck.id}
                            type="button"
                            onClick={() => handleSelectMillionaireSource('preset', deck.id)}
                            className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-[#2DD4BF] text-[#071310] border-[#2DD4BF] font-bold'
                                : 'bg-[#0C1B17] border-emerald-200/15 text-emerald-100/80 hover:border-emerald-200/40'
                            }`}
                          >
                            {deck.ten}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick custom deck input bar (always reachable when Nhập đề mới clicked or already custom) */}
                  {!useAiGenMode && (showCustomEditor || millionaireConfig.source === 'custom') && (
                    <div className="rounded-2xl bg-[#0C1B17] border border-emerald-200/15 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-emerald-50">
                          Dán JSON (1 bộ hoặc danh sách nhiều bộ đề) hay tải tệp .json
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept=".json,.txt,application/json"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                const text = String(reader.result ?? '');
                                setCustomJsonInput(text);
                                handleApplyCustomDeck(text);
                              };
                              reader.readAsText(file);
                              e.target.value = '';
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[#10241F] hover:bg-[#17332D] border border-emerald-200/15 text-[11px] font-semibold text-emerald-50 inline-flex items-center gap-1"
                          >
                            <Upload className="w-3 h-3" />
                            <span>Chọn tệp</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              sound.playClick();
                              setCustomJsonInput(SAMPLE_MILLIONAIRE_DECK_JSON);
                              setCustomInputError(null);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[#10241F] hover:bg-[#17332D] border border-emerald-200/15 text-[11px] font-semibold text-[#F5C451] inline-flex items-center gap-1"
                          >
                            <FileJson className="w-3 h-3" />
                            <span>Mẫu 15 câu</span>
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={4}
                        value={customJsonInput}
                        onChange={(e) => {
                          setCustomJsonInput(e.target.value);
                          if (customInputError) setCustomInputError(null);
                        }}
                        placeholder='Dán JSON dạng {"ten":"...","cau_hoi":[...]} hoặc danh sách [{"ten":"Bộ đề 2","cau_hoi":[...]}, ...] rồi bấm Áp dụng...'
                        className="w-full rounded-xl bg-[#071310] border border-emerald-200/20 focus:border-[#F5C451] focus:outline-none px-3 py-2 text-xs font-mono text-emerald-50 placeholder:text-emerald-100/35"
                      />

                      {customInputError && (
                        <p className="text-xs text-[#FCA5A5] font-medium">{customInputError}</p>
                      )}

                      {millionaireConfig.source === 'custom' && customDeckNames.length > 1 && (
                        <div className="rounded-xl bg-[#071310]/90 border border-[#E11D48]/30 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#FB7185] inline-flex items-center gap-1.5">
                              <Check className="w-3.5 h-3.5" />
                              <span>Đã nạp {customDeckNames.length} bộ đề · Chọn bộ đề để chơi:</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSelectCustomDeckIndex(null)}
                              className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                                customDeckIndex === null
                                  ? 'bg-[#F5C451] text-[#071310] border-[#F5C451]'
                                  : 'bg-[#10241F] border-emerald-200/20 text-emerald-100/80 hover:border-[#F5C451]/50'
                              }`}
                            >
                              <Shuffle className="w-3 h-3" />
                              <span>Ngẫu nhiên trong list</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 max-h-48 overflow-y-auto pr-0.5">
                            {customDeckNames.map((deckTitle, idx) => {
                              const active = customDeckIndex === idx;
                              return (
                                <button
                                  key={`${deckTitle}-${idx}`}
                                  type="button"
                                  onClick={() => handleSelectCustomDeckIndex(idx)}
                                  title={deckTitle}
                                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold truncate transition-colors ${
                                    active
                                      ? 'bg-[#E11D48] text-white border-[#E11D48] font-bold shadow-sm'
                                      : 'bg-[#10241F] border-emerald-200/15 text-emerald-100/85 hover:border-[#E11D48]/60'
                                  }`}
                                >
                                  {deckTitle}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {millionaireConfig.source === 'custom' &&
                        customDeckNames.length <= 1 &&
                        millionaireConfig.customDeckName && (
                          <div className="text-xs text-[#34D399] font-semibold flex items-center gap-1.5">
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              Đã nạp bộ đề riêng: {millionaireConfig.customDeckName} (15 câu)
                            </span>
                          </div>
                        )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={handleClearCustomDeck}
                          className="min-h-[38px] px-3 rounded-xl bg-[#10241F] hover:bg-[#17332D] text-xs font-semibold text-emerald-100/80 inline-flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Dùng random mặc định</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyCustomDeck()}
                          className="min-h-[38px] px-4 rounded-xl bg-[#F5C451] hover:bg-[#E5B038] text-[#071310] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Áp dụng bộ đề</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-2xl bg-[#0C1B17]/80 border border-emerald-200/10 px-4 py-3 text-xs text-emerald-100/80">
                  {millionaireConfig.source === 'custom' && millionaireConfig.customDeckName
                    ? `Chủ phòng đã chuẩn bị bộ đề riêng: ${millionaireConfig.customDeckName} (15 câu — nội dung được ẩn tới khi thi đấu).`
                    : millionaireConfig.source === 'preset'
                      ? `Chủ phòng chọn: Bộ đề ${millionaireConfig.presetId ?? 1} (15 câu).`
                      : 'Cả phòng sẽ chơi ngẫu nhiên 1 trong 10 bộ đề mặc định (15 câu, <60s/câu).'}
                </div>
              )}
            </div>
          )}

          {/* Bomber 2D Mode & Team Config */}
          {hasBomber && (
            <div className="pt-4 border-t border-emerald-200/15 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-lg" aria-hidden="true">💣</span>
                  <h3 className="text-sm font-bold text-white">Cấu hình Đặt Bom 2D Noel (BO3)</h3>
                </div>
                <span className="text-xs font-semibold text-[#F5C451]">
                  Thắng 2 ván · Trúng bom loại ngay
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'ffa' as BomberMatchMode,
                      title: '1vs1vs1vs1 (Sinh tồn)',
                      desc: 'Mỗi người tự chiến đấu · người cuối cùng sống sót thắng ván',
                    },
                    {
                      id: 'team' as BomberMatchMode,
                      title: '2vs2 (Đội Đỏ vs Đội Xanh)',
                      desc: 'Bom đồng đội không sát thương nhau · đội còn người thắng ván',
                    },
                  ] as const
                ).map((opt) => {
                  const active = bomberConfig.matchMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => {
                        if (!isHost || active) return;
                        sound.playSelect();
                        onSetConfig(mode, games, jigsawImageId, millionaireConfig, {
                          matchMode: opt.id,
                          teams: normalizeBomberTeams(
                            room.players.map((p) => p.id),
                            opt.id,
                            bomberConfig.teams,
                          ),
                        });
                      }}
                      className={`text-left p-3 rounded-xl border transition-colors min-h-[56px] ${
                        active
                          ? 'bg-[#E11D48]/15 border-[#E11D48] text-white'
                          : 'bg-[#0C1B17] border-emerald-200/15 text-emerald-100/80 hover:border-emerald-200/40 disabled:hover:border-emerald-200/15'
                      }`}
                    >
                      <div className="text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
                        <span>{opt.title}</span>
                        {active && <Check className="w-4 h-4 text-[#FB7185] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-emerald-100/60 mt-0.5 leading-snug">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {bomberConfig.matchMode === 'team' && (
                <div className="rounded-2xl bg-[#0C1B17]/90 border border-emerald-200/15 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-50">
                      Chia đội (bấm nút Đỏ/Xanh ở danh sách người chơi bên trái)
                    </span>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => {
                          sound.playSelect();
                          const balanced: Record<string, BomberTeam> = {};
                          room.players.forEach((pl, idx) => {
                            balanced[pl.id] = idx % 2 === 0 ? 'red' : 'blue';
                          });
                          onSetConfig(mode, games, jigsawImageId, millionaireConfig, {
                            matchMode: 'team',
                            teams: balanced,
                          });
                        }}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#10241F] hover:bg-[#17332D] border border-emerald-200/20 text-[11px] font-bold text-[#F5C451] inline-flex items-center gap-1"
                      >
                        <Shuffle className="w-3 h-3" />
                        <span>Chia đều 2 đội</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-[#E11D48]/12 border border-[#E11D48]/35 px-3 py-2">
                      <div className="font-bold text-[#FDA4AF]">
                        Đội Đỏ ({room.players.filter((p) => normalizedBomberTeams[p.id] === 'red').length})
                      </div>
                      <div className="text-[11px] text-emerald-100/80 truncate mt-0.5">
                        {room.players
                          .filter((p) => normalizedBomberTeams[p.id] === 'red')
                          .map((p) => p.name)
                          .join(', ') || 'Chưa có'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0284C7]/15 border border-[#38BDF8]/35 px-3 py-2">
                      <div className="font-bold text-[#7DD3FC]">
                        Đội Xanh ({room.players.filter((p) => normalizedBomberTeams[p.id] === 'blue').length})
                      </div>
                      <div className="text-[11px] text-emerald-100/80 truncate mt-0.5">
                        {room.players
                          .filter((p) => normalizedBomberTeams[p.id] === 'blue')
                          .map((p) => p.name)
                          .join(', ') || 'Chưa có'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-emerald-100/60 leading-relaxed">
                Đấu trường Giáng Sinh: Phá hộp quà nhặt +Bom, +Tầm Lửa, Giày Tăng Tốc, Đá Bom, Max Lửa, Khiên Chắn. Hết giờ tường tuyết sẽ ép vào giữa!
              </p>
            </div>
          )}

          {/* Compact Series Order Panel */}
          {mode === 'series' && (
            <div className="pt-3 border-t border-emerald-200/15 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs sm:text-sm font-bold text-white">Thứ tự 3 màn Series</h3>
                <span className="text-[11px] text-emerald-100/60">
                  {isHost ? 'Đổi thứ tự hoặc bỏ chọn' : 'Thứ tự thi đấu'}
                </span>
              </div>

              {games.length === 0 ? (
                <p className="text-xs text-emerald-100/60 py-1.5">
                  Chưa chọn trò nào. Hãy chọn 3 trò từ danh sách phía trên.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {games.map((gId, idx) => {
                    const g = GAME_BY_ID[gId];
                    return (
                      <div
                        key={gId}
                        className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#0C1B17] border border-emerald-200/15"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[11px] font-bold text-[#FB7185] shrink-0">
                            {idx + 1}.
                          </span>
                          <span aria-hidden="true" className="text-base shrink-0">
                            {g.emoji}
                          </span>
                          <span className="text-xs font-semibold text-white truncate">
                            {g.shortName}
                          </span>
                        </div>

                        {isHost && (
                          <div className="flex items-center shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveGame(idx, -1)}
                              className="w-7 h-7 rounded-md hover:bg-white/10 disabled:opacity-30 text-emerald-100/75 inline-flex items-center justify-center"
                              aria-label="Đưa lên trước"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === games.length - 1}
                              onClick={() => handleMoveGame(idx, 1)}
                              className="w-7 h-7 rounded-md hover:bg-white/10 disabled:opacity-30 text-emerald-100/75 inline-flex items-center justify-center"
                              aria-label="Đưa xuống sau"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleGame(gId)}
                              className="w-7 h-7 rounded-md hover:bg-[#EF4444]/15 text-emerald-100/60 hover:text-[#EF4444] inline-flex items-center justify-center"
                              aria-label={`Bỏ chọn ${g.name}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          </div>
        </section>
      </main>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'transfer'
            ? 'Trao quyền chủ phòng?'
            : 'Mời người chơi ra khỏi phòng?'
        }
        description={
          confirmAction?.type === 'transfer'
            ? `Bạn chắc chắn muốn chuyển quyền chủ phòng cho ${confirmAction.target.name}? Bạn sẽ trở thành khách trong phòng.`
            : `Bạn chắc chắn muốn mời ${confirmAction?.target.name} ra khỏi phòng này?`
        }
        confirmLabel={confirmAction?.type === 'transfer' ? 'Trao quyền' : 'Mời ra'}
        tone={confirmAction?.type === 'kick' ? 'danger' : 'warning'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          if (!confirmAction) return;
          if (confirmAction.type === 'transfer') {
            onTransferHost(confirmAction.target.id);
          } else {
            onKick(confirmAction.target.id);
          }
          setConfirmAction(null);
        }}
      />
    </div>
  );
}
