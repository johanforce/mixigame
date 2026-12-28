import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Crown,
  FileJson,
  Image as ImageIcon,
  Loader2,
  Lock,
  Play,
  Shuffle,
  SlidersHorizontal,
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
  JIGSAW_IMAGE_OPTIONS,
  MILLIONAIRE_DEFAULT_DECK_LIST,
  SUPERMIND_MODE_OPTIONS,
  SUPERMIND_TOPIC_OPTIONS,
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
  SupermindConfig,
  SupermindMode,
  SupermindTopic,
  TankPvpConfig,
  TankPvpTeam,
  GunboundBotDifficulty,
  GunboundConfig,
  GunboundMapChoice,
  GunboundMobileId,
  GunboundTeam,
  GunboundTurnOrderMode,
} from '../shared/types';
import { normalizeBomberTeams } from '../games/bomberEngine';
import {
  normalizeTankPvpTeams,
  TANKPVP_MAPS,
  TANKPVP_MAP_ORDER,
} from '../games/tankPvpConfig';
import type { TankPvpMapChoice } from '../games/tankPvpConfig';
import {
  GB_MAPS,
  GB_MAP_ORDER,
  GB_MAX_PER_TEAM,
  GB_MOBILE_ORDER,
  GB_MOBILES,
  normalizeGunboundBotCounts,
  normalizeGunboundMobiles,
  normalizeGunboundTeams,
} from '../games/gunboundConfig';
import {
  parseCustomMillionaireDecks,
  SAMPLE_MILLIONAIRE_DECK_JSON,
} from '../utils/millionaireDeck';
import { AvatarBadge } from './AvatarBadge';
import { ConfirmModal } from './ConfirmModal';
import { ColorModeToggleButton, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import type { ColorMode } from './FestiveDecor';
import { sound } from '../utils/sound';

type GameCategoryFilter = 'all' | 'versus' | 'speed' | 'logic' | 'visual';
type WaitingPanelTab = 'catalog' | 'settings' | 'order';

interface CategoryMeta {
  id: Exclude<GameCategoryFilter, 'all'>;
  label: string;
  desc: string;
  ids: GameType[];
}

const GAME_CATEGORIES: CategoryMeta[] = [
  {
    id: 'versus',
    label: 'Đối kháng',
    desc: 'Đấu trực tiếp & mê cung',
    ids: ['gunbound', 'tankpvp', 'bomber', 'fogmaze3d', 'fogmaze'],
  },
  {
    id: 'speed',
    label: 'Tốc độ & Đố vui',
    desc: 'Phản xạ, Siêu Trí Tuệ & Triệu phú',
    ids: ['supermind', 'millionaire', 'sprint1024', 'pikachu', 'memory'],
  },
  {
    id: 'logic',
    label: 'Logic & Số',
    desc: 'Suy luận & chiến thuật',
    ids: ['sudoku', 'minesweeper', 'yinyang', 'tents', 'shingoki', 'hanoi', 'klotski'],
  },
  {
    id: 'visual',
    label: 'Hình & Chữ',
    desc: 'Ghép hình & từ vựng',
    ids: ['sliding', 'watersort', 'jigsaw', 'wordsearch'],
  },
];

const CATEGORY_BY_GAME = new Map<GameType, CategoryMeta>();
for (const cat of GAME_CATEGORIES) {
  for (const id of cat.ids) {
    CATEGORY_BY_GAME.set(id, cat);
  }
}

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
    supermindConfig?: SupermindConfig,
    tankpvpConfig?: TankPvpConfig,
    gunboundConfig?: GunboundConfig,
  ) => void;
  onPrepareSupermind?: (topic: SupermindTopic, mode: SupermindMode) => Promise<string | null>;
  onSetBomberTeam: (team: BomberTeam, targetPlayerId?: string) => void;
  onSetTankPvpTeam: (team: TankPvpTeam, targetPlayerId?: string) => void;
  onSetGunboundTeam: (team: GunboundTeam, targetPlayerId?: string) => void;
  onSetGunboundMobile: (mobile: GunboundMobileId, targetPlayerId?: string) => void;
  onSetGunboundMap: (mapId: GunboundMapChoice) => void;
  onStartGame: () => void;
  onOpenScienceImport?: () => void;
  onOpenHallOfFame?: () => void;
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
  onPrepareSupermind,
  onSetBomberTeam,
  onSetTankPvpTeam,
  onSetGunboundTeam,
  onSetGunboundMobile,
  onSetGunboundMap,
  onStartGame,
  onOpenScienceImport,
  onOpenHallOfFame,
}: WaitingRoomScreenProps) {
  const isHost = room.hostId === myPlayerId;
  const me = room.players.find((p) => p.id === myPlayerId);
  const [copied, setCopied] = useState(false);
  const [panelTab, setPanelTab] = useState<WaitingPanelTab>('catalog');
  const [categoryFilter, setCategoryFilter] = useState<GameCategoryFilter>(() => {
    const first = room.config.games[0];
    return (first && CATEGORY_BY_GAME.get(first)?.id) || 'versus';
  });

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
  const tankpvpConfig: TankPvpConfig = room.config.tankpvpConfig ?? {
    teams: {},
    mapId: 'random',
  };
  const gunboundConfig: GunboundConfig = room.config.gunboundConfig ?? {
    teams: {},
    mobiles: {},
    mapId: 'random',
  };
  const supermindConfig: SupermindConfig = {
    topic: room.config.supermindConfig?.topic ?? 'science',
    mode: room.config.supermindConfig?.mode ?? 'olympic',
  };
  const hasJigsaw = games.includes('jigsaw');
  const hasMillionaire = games.includes('millionaire');
  const hasBomber = games.includes('bomber');
  const hasTankPvp = games.includes('tankpvp');
  const hasGunbound = games.includes('gunbound');
  const hasSupermind = games.includes('supermind');
  const hasSettings =
    hasGunbound || hasTankPvp || hasBomber || hasJigsaw || hasMillionaire || hasSupermind;

  useEffect(() => {
    if (!hasTankPvp) return;
    void import('../games/TankPvpGame');
    void import('../games/tankzors/sprites').then((m) => m.preloadTankzorsAssets());
  }, [hasTankPvp]);

  useEffect(() => {
    if (!hasGunbound) return;
    void import('../games/GunboundGame');
  }, [hasGunbound]);

  const activeSettingsCount = [
    hasGunbound,
    hasTankPvp,
    hasBomber,
    hasJigsaw,
    hasMillionaire,
    hasSupermind,
  ].filter(Boolean).length;
  const effectivePanelTab: WaitingPanelTab =
    panelTab === 'settings' && !hasSettings
      ? 'catalog'
      : panelTab === 'order' && mode !== 'series'
        ? 'catalog'
        : panelTab;
  const normalizedBomberTeams = normalizeBomberTeams(
    room.players.map((p) => p.id),
    bomberConfig.matchMode,
    bomberConfig.teams,
  );
  const normalizedTankPvpTeams = normalizeTankPvpTeams(
    room.players.map((p) => p.id),
    tankpvpConfig.teams,
  );
  const normalizedGunboundTeams = normalizeGunboundTeams(
    room.players.map((p) => p.id),
    gunboundConfig.teams,
  );
  const normalizedGunboundMobiles = normalizeGunboundMobiles(
    room.players.map((p) => p.id),
    gunboundConfig.mobiles,
  );
  const humanRedCount = room.players.filter((p) => normalizedGunboundTeams[p.id] === 'red').length;
  const humanBlueCount = room.players.filter((p) => normalizedGunboundTeams[p.id] === 'blue').length;
  const maxRedBots = Math.max(0, GB_MAX_PER_TEAM - humanRedCount);
  const maxBlueBots = Math.max(0, GB_MAX_PER_TEAM - humanBlueCount);
  const { botRedCount, botBlueCount } = normalizeGunboundBotCounts(
    humanRedCount,
    humanBlueCount,
    gunboundConfig.botRedCount,
    gunboundConfig.botBlueCount,
  );
  const gunboundBotDifficulty: GunboundBotDifficulty = gunboundConfig.botDifficulty ?? 'medium';
  const gunboundTurnOrderMode: GunboundTurnOrderMode =
    gunboundConfig.turnOrderMode ?? 'team_alternate';
  const [gbStartBtnPhase, setGbStartBtnPhase] = useState<'normal' | 'ride' | 'click'>('normal');

  const updateGunboundSettings = (patch: Partial<GunboundConfig>) => {
    const nextTeams = patch.teams ?? normalizedGunboundTeams;
    const hRed = room.players.filter((p) => nextTeams[p.id] === 'red').length;
    const hBlue = room.players.filter((p) => nextTeams[p.id] === 'blue').length;
    const { botRedCount: nextBotRed, botBlueCount: nextBotBlue } = normalizeGunboundBotCounts(
      hRed,
      hBlue,
      patch.botRedCount !== undefined ? patch.botRedCount : botRedCount,
      patch.botBlueCount !== undefined ? patch.botBlueCount : botBlueCount,
    );
    onSetConfig(
      mode,
      games,
      jigsawImageId,
      millionaireConfig,
      bomberConfig,
      supermindConfig,
      tankpvpConfig,
      {
        ...gunboundConfig,
        teams: nextTeams,
        mobiles: patch.mobiles ?? normalizedGunboundMobiles,
        mapId: patch.mapId ?? gunboundConfig.mapId ?? 'random',
        botRedCount: nextBotRed,
        botBlueCount: nextBotBlue,
        botDifficulty: patch.botDifficulty ?? gunboundBotDifficulty,
        turnOrderMode: patch.turnOrderMode ?? gunboundTurnOrderMode,
      },
    );
  };

  const [customJsonInput, setCustomJsonInput] = useState('');
  const [customInputError, setCustomInputError] = useState<string | null>(null);
  const [showCustomEditor, setShowCustomEditor] = useState(
    () => millionaireConfig.source === 'custom',
  );
  const [aiApiKeyInput, setAiApiKeyInput] = useState(() => {
    try {
      return localStorage.getItem('vibe_gemini_api_key') || '';
    } catch {
      return '';
    }
  });
  const [isGeneratingAiDeck, setIsGeneratingAiDeck] = useState(false);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiGenSuccess, setAiGenSuccess] = useState<string | null>(null);
  const [aiDeckReady, setAiDeckReady] = useState(false);
  const [useAiGenMode, setUseAiGenMode] = useState(false);
  const [supermindLoadingLocal, setSupermindLoadingLocal] = useState(false);
  const [supermindPrepError, setSupermindPrepError] = useState<string | null>(null);

  const isSupermindLoading =
    supermindLoadingLocal || room.supermindPrepStatus?.status === 'loading';
  const isSupermindDeckReady =
    !isSupermindLoading &&
    room.supermindPrepStatus?.status === 'ready' &&
    room.supermindPrepStatus.topic === supermindConfig.topic &&
    room.supermindPrepStatus.mode === supermindConfig.mode;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requiredGames = mode === 'single' ? 1 : 3;
  const unreadyGuests = room.players.filter((p) => p.id !== room.hostId && !p.ready);

  let startDisabledReason = '';
  if (games.length < requiredGames) {
    startDisabledReason =
      mode === 'single'
        ? 'Hãy chọn 1 trò chơi để bắt đầu.'
        : `Chế độ Series cần chọn đủ 3 trò (${games.length}/3).`;
  } else if (hasSupermind && isSupermindLoading) {
    startDisabledReason = 'Đang nạp bộ câu hỏi...';
  } else if (hasMillionaire && useAiGenMode && !aiDeckReady) {
    startDisabledReason = 'Vui lòng tạo bộ đề bằng AI trước khi bắt đầu.';
  } else if (unreadyGuests.length > 0) {
    startDisabledReason = `Còn ${unreadyGuests.length} người chơi chưa sẵn sàng.`;
  }

  const canStart = isHost && startDisabledReason === '';

  const handleGenerateAiDeck = async () => {
    const key = aiApiKeyInput.trim();
    if (!key) {
      setAiGenError('Vui lòng nhập Gemini API Key để tạo đề.');
      return;
    }
    try {
      localStorage.setItem('vibe_gemini_api_key', key);
    } catch {
      // Ignore storage errors
    }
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
      setAiGenSuccess(
        `Đã tạo bộ đề "${validDeck.ten}" (15 câu). Nội dung đã được ẩn và sẵn sàng vào game!`,
      );
      sound.playFinish();
    } catch (err: unknown) {
      setAiDeckReady(false);
      setAiGenError(err instanceof Error ? err.message : 'Không thể tạo bộ đề bằng AI.');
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
      onSetConfig('single', nextGames, jigsawImageId, millionaireConfig, bomberConfig, supermindConfig);
    } else {
      const defaults: GameType[] = ['sliding', 'watersort', 'pikachu'];
      const merged = [...games];
      for (const d of defaults) {
        if (merged.length >= 3) break;
        if (!merged.includes(d)) merged.push(d);
      }
      onSetConfig('series', merged.slice(0, 3), jigsawImageId, millionaireConfig, bomberConfig, supermindConfig);
    }
  };

  const handleToggleGame = (gameId: GameType) => {
    if (!isHost) return;
    sound.playSelect();
    if (mode === 'single') {
      onSetConfig('single', [gameId], jigsawImageId, millionaireConfig, bomberConfig, supermindConfig);
      return;
    }
    if (games.includes(gameId)) {
      onSetConfig(
        'series',
        games.filter((g) => g !== gameId),
        jigsawImageId,
        millionaireConfig,
        bomberConfig,
        supermindConfig,
      );
    } else if (games.length < 3) {
      onSetConfig('series', [...games, gameId], jigsawImageId, millionaireConfig, bomberConfig, supermindConfig);
    } else {
      sound.playError();
    }
  };

  const handleSelectSupermindTopic = (topic: SupermindTopic) => {
    if (!isHost || topic === supermindConfig.topic || isSupermindLoading) return;
    sound.playSelect();
    setSupermindPrepError(null);
    onSetConfig(mode, games, jigsawImageId, millionaireConfig, bomberConfig, {
      ...supermindConfig,
      topic,
    });
  };

  const handleSelectSupermindMode = (smMode: SupermindMode) => {
    if (!isHost || smMode === supermindConfig.mode || isSupermindLoading) return;
    sound.playSelect();
    setSupermindPrepError(null);
    onSetConfig(mode, games, jigsawImageId, millionaireConfig, bomberConfig, {
      ...supermindConfig,
      mode: smMode,
    });
  };

  const handleConfirmSupermind = async () => {
    if (!isHost || !onPrepareSupermind || isSupermindLoading) return;
    sound.playSelect();
    setSupermindPrepError(null);
    setSupermindLoadingLocal(true);
    const err = await onPrepareSupermind(supermindConfig.topic, supermindConfig.mode);
    setSupermindLoadingLocal(false);
    if (err) {
      setSupermindPrepError(err);
      sound.playError();
    } else {
      sound.playMatch();
    }
  };

  const handleSelectJigsawImage = (nextImg: JigsawImageId) => {
    if (!isHost || nextImg === jigsawImageId) return;
    sound.playSelect();
    onSetConfig(mode, games, nextImg, millionaireConfig, bomberConfig, supermindConfig);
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

  const selectedSingleGame = games.length > 0 ? GAME_BY_ID[games[0]] : null;
  const activeCategory =
    categoryFilter === 'all'
      ? null
      : GAME_CATEGORIES.find((c) => c.id === categoryFilter) ?? GAME_CATEGORIES[0];
  const visibleGameIds: GameType[] = activeCategory
    ? activeCategory.ids
    : GAME_CATEGORIES.flatMap((c) => c.ids);

  const renderGameCard = (gameId: GameType, idx: number) => {
    const game = GAME_BY_ID[gameId];
    if (!game) return null;
    const orderIdx = games.indexOf(game.id);
    const selected = orderIdx !== -1;
    const lockedOut = isHost && mode === 'series' && !selected && games.length >= 3;
    const cardTitle = game.id === 'millionaire' ? game.name : game.shortName;

    return (
      <button
        key={game.id}
        type="button"
        disabled={!isHost || lockedOut}
        onClick={() => handleToggleGame(game.id)}
        aria-pressed={selected}
        title={`${game.name} — ${game.tagline}`}
        className={`noel-wr-game-card ${selected ? 'is-selected' : ''} ${lockedOut ? 'is-locked' : ''}`}
        style={{ '--m3-stagger': Math.min(idx, 10) } as CSSProperties}
      >
        <span className="noel-wr-game-emoji" aria-hidden="true">
          {game.emoji}
        </span>
        <div className="noel-wr-game-info">
          <div className="noel-wr-game-name">{cardTitle}</div>
          <div className="noel-wr-game-size">{game.sizeLabel}</div>
        </div>
        {selected && (
          <span className="noel-wr-game-badge">
            {mode === 'series' ? orderIdx + 1 : <Check className="w-3 h-3 stroke-[3]" />}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="noel-wr">
      {/* Clean Single-Row Tết Nguyên Đán Header */}
      <header className="noel-wr-header">
        <div className="noel-wr-header-inner">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onLeave();
            }}
            className="noel-wr-back"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Rời phòng</span>
          </button>

          <div className="noel-wr-room-title">
            <SantaHatSvg className="w-5 h-5 shrink-0" />
            <h1>{room.name}</h1>
            {room.hasPassword && <Lock className="w-3.5 h-3.5 shrink-0 text-[var(--nr-gold)]" />}
          </div>

          <div className="noel-wr-header-actions">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="noel-wr-code-btn"
              title="Sao chép mã phòng"
              aria-label="Sao chép mã phòng"
            >
              <span>#{room.id}</span>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[var(--nr-green)]" />
              ) : (
                <Copy className="w-3.5 h-3.5 opacity-60" />
              )}
            </button>
            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
            <button
              type="button"
              onClick={onToggleSound}
              className="noel-wr-icon-btn"
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
              title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            >
              {soundEnabled ? (
                <Volume2 className="w-[18px] h-[18px]" />
              ) : (
                <VolumeX className="w-[18px] h-[18px]" />
              )}
            </button>
          </div>
        </div>
        <div className="noel-wr-accent-bar" aria-hidden="true" />
      </header>

      {/* Main 2-Column Content */}
      <main className="noel-wr-main">
        {/* Left Sticky Sidebar: Players + Primary CTA */}
        <aside className="noel-wr-panel noel-wr-sidebar">
          <div className="noel-wr-sidebar-head">
            <div>
              <div className="noel-wr-kicker">Phòng hội xuân</div>
              <h2>Thành viên</h2>
            </div>
            <div className="noel-wr-count">
              {room.players.length}/{room.maxPlayers} người
            </div>
          </div>

          <div className="noel-wr-roster">
            {room.players.map((p) => {
              const pIsHost = p.id === room.hostId;
              const pIsMe = p.id === myPlayerId;
              return (
                <div key={p.id} className="noel-wr-player">
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge avatarId={p.avatarId} avatarUrl={p.avatarUrl} size="md" dimmed={!p.connected} />
                    <div className="min-w-0">
                      <div className="noel-wr-player-name">
                        <span className="truncate">{p.name}</span>
                        {p.tagName && (
                          <span className="text-[11px] font-mono font-semibold text-[var(--nr-text-subtle)] shrink-0">
                            @{p.tagName}
                          </span>
                        )}
                        {pIsMe && (
                          <span className="text-xs font-normal text-[var(--nr-text-subtle)] shrink-0">
                            (Bạn)
                          </span>
                        )}
                        {pIsHost && (
                          <Crown
                            className="w-3.5 h-3.5 text-[var(--nr-gold)] shrink-0"
                            aria-label="Chủ phòng"
                          />
                        )}
                      </div>
                      <div className="noel-wr-player-meta">
                        {!p.connected ? (
                          <span className="inline-flex items-center gap-1 is-offline">
                            <WifiOff className="w-3 h-3" />
                            <span>Mất kết nối</span>
                          </span>
                        ) : pIsHost ? (
                          <span className="is-host">Chủ phòng · Sẵn sàng</span>
                        ) : p.ready ? (
                          <span className="is-ready">Đã sẵn sàng</span>
                        ) : (
                          <span>Đang chờ...</span>
                        )}
                        {hasBomber && bomberConfig.matchMode === 'team' && (
                          <span
                            className="font-semibold"
                            style={{
                              color:
                                normalizedBomberTeams[p.id] === 'red'
                                  ? 'var(--nr-red)'
                                  : 'var(--nr-blue)',
                            }}
                          >
                            · {normalizedBomberTeams[p.id] === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}
                          </span>
                        )}
                        {hasTankPvp && (
                          <span
                            className="font-semibold"
                            style={{
                              color:
                                normalizedTankPvpTeams[p.id] === 'red'
                                  ? 'var(--nr-red)'
                                  : 'var(--nr-blue)',
                            }}
                          >
                            · {normalizedTankPvpTeams[p.id] === 'red' ? 'Đội Đỏ' : 'Đội Xanh'}
                          </span>
                        )}
                        {hasGunbound && (
                          <span
                            className="font-semibold"
                            style={{
                              color:
                                normalizedGunboundTeams[p.id] === 'red'
                                  ? 'var(--nr-red)'
                                  : 'var(--nr-blue)',
                            }}
                          >
                            · {normalizedGunboundTeams[p.id] === 'red' ? 'Đội Đỏ' : 'Đội Xanh'} (
                            {GB_MOBILES[normalizedGunboundMobiles[p.id]]?.name})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {hasBomber && bomberConfig.matchMode === 'team' && (pIsMe || isHost) && (
                      <div className="noel-wr-team-switch">
                        <button
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            onSetBomberTeam('red', isHost ? p.id : undefined);
                          }}
                          className={normalizedBomberTeams[p.id] === 'red' ? 'is-red' : ''}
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
                          className={normalizedBomberTeams[p.id] === 'blue' ? 'is-blue' : ''}
                          title="Chuyển sang Đội Xanh"
                        >
                          Xanh
                        </button>
                      </div>
                    )}

                    {hasTankPvp && (pIsMe || isHost) && (
                      <div className="noel-wr-team-switch">
                        <button
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            onSetTankPvpTeam('red', isHost ? p.id : undefined);
                          }}
                          className={normalizedTankPvpTeams[p.id] === 'red' ? 'is-red' : ''}
                          title="Chuyển sang Đội Đỏ (tối đa 4 người)"
                        >
                          Đỏ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            onSetTankPvpTeam('blue', isHost ? p.id : undefined);
                          }}
                          className={normalizedTankPvpTeams[p.id] === 'blue' ? 'is-blue' : ''}
                          title="Chuyển sang Đội Xanh (tối đa 4 người)"
                        >
                          Xanh
                        </button>
                      </div>
                    )}

                    {hasGunbound && (pIsMe || isHost) && (
                      <div className="noel-wr-team-switch">
                        <button
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            onSetGunboundTeam('red', isHost ? p.id : undefined);
                          }}
                          className={normalizedGunboundTeams[p.id] === 'red' ? 'is-red' : ''}
                          title="Chuyển sang Đội Đỏ (tối đa 4 người)"
                        >
                          Đỏ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            onSetGunboundTeam('blue', isHost ? p.id : undefined);
                          }}
                          className={normalizedGunboundTeams[p.id] === 'blue' ? 'is-blue' : ''}
                          title="Chuyển sang Đội Xanh (tối đa 4 người)"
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
                          className="noel-wr-host-btn is-transfer"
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
                          className="noel-wr-host-btn is-kick"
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

          <div className="noel-wr-cta-box">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() => {
                    sound.playClick();
                    onStartGame();
                  }}
                  className="noel-wr-cta"
                >
                  {hasSupermind && isSupermindLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang nạp câu hỏi...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Bắt đầu trận đấu</span>
                    </>
                  )}
                </button>
                {startDisabledReason ? (
                  <p className="noel-wr-cta-hint is-warn">{startDisabledReason}</p>
                ) : room.players.length === 1 ? (
                  <p className="noel-wr-cta-hint">
                    Có thể bấm bắt đầu ngay để chơi thử hoặc đợi bạn bè vào phòng.
                  </p>
                ) : (
                  <p className="noel-wr-cta-hint is-ok">Tất cả thành viên đã sẵn sàng!</p>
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
                  className={`noel-wr-cta ${me?.ready ? 'is-cancel-ready' : 'is-ready-btn'}`}
                >
                  {me?.ready ? (
                    <>
                      <X className="w-4 h-4" />
                      <span>Hủy sẵn sàng</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[2.75]" />
                      <span>Sẵn sàng</span>
                    </>
                  )}
                </button>
                <p className="noel-wr-cta-hint">
                  {me?.ready
                    ? 'Đang chờ chủ phòng bắt đầu trận đấu...'
                    : 'Nhấn Sẵn sàng để chủ phòng có thể bắt đầu.'}
                </p>
              </>
            )}
          </div>
        </aside>

        {/* Right Main Column: Mode, Spotlight, Categories & Game Grid */}
        <section className="noel-wr-panel noel-wr-catalog-panel">
          <div className="noel-wr-catalog-head">
            <div>
              <div className="noel-wr-kicker">Thiết lập trận đấu</div>
              <h2>Chọn trò chơi</h2>
              <p>
                {isHost
                  ? 'Chọn chế độ và trò chơi — đồng bộ tức thì với cả phòng.'
                  : 'Chỉ chủ phòng được thay đổi cấu hình trận đấu.'}
              </p>
            </div>

            <div className="noel-wr-segmented" role="group" aria-label="Chế độ chơi">
              <button
                type="button"
                disabled={!isHost}
                onClick={() => handleModeChange('single')}
                className={mode === 'single' ? 'is-active' : ''}
              >
                Game lẻ
              </button>
              <button
                type="button"
                disabled={!isHost}
                onClick={() => handleModeChange('series')}
                className={mode === 'series' ? 'is-active' : ''}
              >
                Series 3 màn
              </button>
            </div>
          </div>

          {/* Smart Top-Level Tab Bar */}
          <div className="noel-wr-panel-tabs" role="tablist" aria-label="Cấu hình phòng chơi">
            <button
              type="button"
              role="tab"
              aria-selected={effectivePanelTab === 'catalog'}
              onClick={() => {
                sound.playClick();
                setPanelTab('catalog');
              }}
              className={`noel-wr-panel-tab ${effectivePanelTab === 'catalog' ? 'is-active' : ''}`}
            >
              <span>Chọn trò chơi</span>
              <span className="noel-wr-panel-tab-count">
                {games.length}/{requiredGames}
              </span>
            </button>

            {mode === 'series' && (
              <button
                type="button"
                role="tab"
                aria-selected={effectivePanelTab === 'order'}
                onClick={() => {
                  sound.playClick();
                  setPanelTab('order');
                }}
                className={`noel-wr-panel-tab ${effectivePanelTab === 'order' ? 'is-active' : ''}`}
              >
                <span>Thứ tự Series</span>
                <span className="noel-wr-panel-tab-count">{games.length}/3</span>
              </button>
            )}

            {hasSettings && (
              <button
                type="button"
                role="tab"
                aria-selected={effectivePanelTab === 'settings'}
                onClick={() => {
                  sound.playClick();
                  setPanelTab('settings');
                }}
                className={`noel-wr-panel-tab ${effectivePanelTab === 'settings' ? 'is-active' : ''}`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Tùy chỉnh</span>
                <span className="noel-wr-panel-tab-count">{activeSettingsCount}</span>
              </button>
            )}
          </div>

          {/* Tab 1: Smart Game Catalog */}
          {effectivePanelTab === 'catalog' && (
            <div key="tab-catalog" className="noel-wr-tab-pane">
              {mode === 'single' && selectedSingleGame ? (
                <div className="noel-wr-spotlight">
                  <div className="noel-wr-spotlight-emoji" aria-hidden="true">
                    {selectedSingleGame.emoji}
                  </div>
                  <div className="noel-wr-spotlight-copy">
                    <div className="noel-wr-spotlight-eyebrow">
                      <span>Đang chọn</span>
                      <span aria-hidden="true">·</span>
                      <span>{CATEGORY_BY_GAME.get(selectedSingleGame.id)?.label}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedSingleGame.sizeLabel}</span>
                    </div>
                    <div className="noel-wr-spotlight-title">{selectedSingleGame.name}</div>
                    <p className="noel-wr-spotlight-desc">{selectedSingleGame.tagline}</p>
                  </div>
                  {hasSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        setPanelTab('settings');
                      }}
                      className="noel-wr-spotlight-cta"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{selectedSingleGame.id === 'millionaire' ? 'Chọn bộ đề' : 'Tùy chỉnh'}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="noel-wr-series-track">
                  {[0, 1, 2].map((slotIdx) => {
                    const gId = games[slotIdx];
                    const g = gId ? GAME_BY_ID[gId] : null;
                    if (!g) {
                      return (
                        <div key={`empty-${slotIdx}`} className="noel-wr-series-slot">
                          <span className="noel-wr-slot-num">{slotIdx + 1}</span>
                          <span className="text-xs text-[var(--nr-text-subtle)] truncate">
                            Chọn thêm trò...
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div key={gId} className="noel-wr-series-slot is-filled">
                        <span className="noel-wr-slot-num">{slotIdx + 1}</span>
                        <span className="text-lg leading-none shrink-0" aria-hidden="true">
                          {g.emoji}
                        </span>
                        <span className="text-xs font-bold text-[var(--nr-text)] truncate">
                          {g.shortName}
                        </span>
                        {isHost && (
                          <div className="noel-wr-slot-actions">
                            <button
                              type="button"
                              onClick={() => handleToggleGame(gId)}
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

              {/* Focused Category Tabs (No giant 18-card wall!) */}
              <div className="space-y-3">
                <div className="noel-wr-tabs-row">
                  <div className="noel-wr-tabs" role="tablist" aria-label="Phân loại trò chơi">
                    {GAME_CATEGORIES.map((cat) => {
                      const active = categoryFilter === cat.id;
                      const pickedInCat = cat.ids.filter((id) => games.includes(id)).length;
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
                          className={`noel-wr-tab ${active ? 'is-active' : ''}`}
                        >
                          <span>{cat.label}</span>
                          <span className="noel-wr-tab-count">
                            {pickedInCat > 0 ? `${pickedInCat}/${cat.ids.length}` : cat.ids.length}
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={categoryFilter === 'all'}
                      onClick={() => {
                        sound.playClick();
                        setCategoryFilter('all');
                      }}
                      className={`noel-wr-tab ${categoryFilter === 'all' ? 'is-active' : ''}`}
                    >
                      <span>Tất cả</span>
                      <span className="noel-wr-tab-count">20</span>
                    </button>
                  </div>
                  <span className="text-xs text-[var(--nr-text-subtle)]">
                    {activeCategory ? activeCategory.desc : 'Toàn bộ 20 trò chơi'}
                  </span>
                </div>

                <div key={categoryFilter} className="noel-wr-game-grid">
                  {visibleGameIds.map((gameId, idx) => renderGameCard(gameId, idx))}
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Series Order */}
          {effectivePanelTab === 'order' && mode === 'series' && (
            <div key="tab-order" className="noel-wr-tab-pane">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--nr-text-muted)]">
                <span>
                  {isHost
                    ? 'Sắp xếp thứ tự 3 màn thi đấu liên tiếp hoặc bỏ chọn để thay trò khác.'
                    : 'Thứ tự 3 màn thi đấu do chủ phòng thiết lập.'}
                </span>
                <span className="font-mono font-semibold text-[var(--nr-text)]">
                  {games.length}/3 màn
                </span>
              </div>

              <div className="space-y-2.5">
                {[0, 1, 2].map((slotIdx) => {
                  const gId = games[slotIdx];
                  const g = gId ? GAME_BY_ID[gId] : null;
                  if (!g) {
                    return (
                      <div key={`order-empty-${slotIdx}`} className="noel-wr-order-card">
                        <span className="noel-wr-slot-num">{slotIdx + 1}</span>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-[var(--nr-text-muted)]">
                            Màn {slotIdx + 1} chưa chọn
                          </div>
                          <p className="text-xs text-[var(--nr-text-subtle)]">
                            Chuyển sang tab Chọn trò chơi để thêm màn đấu.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            sound.playClick();
                            setPanelTab('catalog');
                          }}
                          className="noel-wr-pill-btn shrink-0"
                        >
                          Chọn trò
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div key={`order-${gId}`} className="noel-wr-order-card is-filled">
                      <span
                        className="noel-wr-slot-num"
                        style={{ background: 'var(--nr-red)', color: '#fff' }}
                      >
                        {slotIdx + 1}
                      </span>
                      <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                        {g.emoji}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold text-[var(--nr-text)] truncate">
                          {g.name}
                        </div>
                        <p className="text-xs text-[var(--nr-text-muted)] truncate mt-0.5">
                          {CATEGORY_BY_GAME.get(g.id)?.label} · {g.sizeLabel} · {g.tagline}
                        </p>
                      </div>
                      {isHost && (
                        <div className="noel-wr-slot-actions">
                          <button
                            type="button"
                            disabled={slotIdx === 0}
                            onClick={() => handleMoveGame(slotIdx, -1)}
                            aria-label="Đưa lên trước"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={slotIdx === games.length - 1}
                            onClick={() => handleMoveGame(slotIdx, 1)}
                            aria-label="Đưa xuống sau"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleGame(gId)}
                            aria-label={`Bỏ chọn ${g.name}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 3: Contextual Game Settings (Bomber / Jigsaw / Millionaire) */}
          {effectivePanelTab === 'settings' && hasSettings && (
            <div key="tab-settings" className="noel-wr-tab-pane">
          {hasGunbound && (
            <div className="noel-wr-subpanel" style={{ paddingTop: 0, borderTop: 'none' }}>
              {/* Classic GunBound Thor's Hammer Launcher Banner */}
              <div className="rounded-xl overflow-hidden border border-[#93A7C4]/45 bg-gradient-to-b from-[#28395C] to-[#1D2B48] shadow-md mb-3.5">
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#93A7C4]/25">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src="/assets/gunbound-ui/vc_anim_0.png"
                      alt="Gunbound Raon Launcher"
                      className="w-8 h-11 object-contain shrink-0 drop-shadow"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-[#F8FAFC] tracking-tight truncate">
                        Gunbound Thor’s Hammer
                      </div>
                      <div className="text-[11px] text-[#B8C5D8] truncate">
                        2 bên Đỏ ↔ Xanh · Tự động thêm Bot khi chơi một mình · Tối đa 4v4
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isHost ? (
                      <button
                        type="button"
                        onClick={() => {
                          sound.playClick();
                          onStartGame();
                        }}
                        onMouseEnter={() => setGbStartBtnPhase('ride')}
                        onMouseLeave={() => setGbStartBtnPhase('normal')}
                        onMouseDown={() => setGbStartBtnPhase('click')}
                        onMouseUp={() => setGbStartBtnPhase('ride')}
                        className="relative rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 cursor-pointer shrink-0"
                        aria-label="Bắt đầu Gunbound"
                        title="Vào trận Gunbound ngay"
                      >
                        <img
                          src={`/assets/gunbound-ui/start_game_${gbStartBtnPhase}.png`}
                          alt="Start Game"
                          className="h-[28px] w-auto block select-none pointer-events-none"
                          draggable={false}
                        />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          sound.playClick();
                          onSetReady(!me?.ready);
                        }}
                        className="h-8 px-3 rounded-lg bg-[#3C547D] hover:bg-[#4B6899] border border-[#B8C5D8]/45 text-white text-xs font-bold whitespace-nowrap"
                      >
                        {me?.ready ? 'Đã sẵn sàng' : 'Sẵn sàng'}
                      </button>
                    )}
                  </div>
                </div>
                <div
                  className="h-2 w-full bg-repeat-x opacity-85"
                  style={{ backgroundImage: 'url(/assets/gunbound-ui/progress.png)', backgroundSize: 'auto 100%' }}
                  aria-hidden="true"
                />
              </div>

              <div className="space-y-3.5">
                {/* Team + Bot Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--nr-text-muted)]">
                    Đội hình hiện tại: <strong className="text-[var(--nr-text)]">{humanRedCount + botRedCount} Đỏ</strong> vs{' '}
                    <strong className="text-[var(--nr-text)]">{humanBlueCount + botBlueCount} Xanh</strong>
                  </span>
                  {isHost && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          sound.playSelect();
                          const myTeam = normalizedGunboundTeams[myPlayerId] ?? 'red';
                          updateGunboundSettings({
                            botRedCount: myTeam === 'red' ? 0 : 1,
                            botBlueCount: myTeam === 'blue' ? 0 : 1,
                          });
                        }}
                        className="noel-wr-pill-btn"
                      >
                        <span>1v1 Bot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sound.playSelect();
                          updateGunboundSettings({
                            botRedCount: Math.max(0, 2 - humanRedCount),
                            botBlueCount: Math.max(0, 2 - humanBlueCount),
                          });
                        }}
                        className="noel-wr-pill-btn"
                      >
                        <span>2v2 Có Bot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sound.playSelect();
                          updateGunboundSettings({
                            botRedCount: maxRedBots,
                            botBlueCount: maxBlueBots,
                          });
                        }}
                        className="noel-wr-pill-btn"
                      >
                        <span>4v4 Full</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sound.playSelect();
                          updateGunboundSettings({ botRedCount: 0, botBlueCount: 0 });
                        }}
                        className="noel-wr-pill-btn"
                      >
                        <span>0 Bot</span>
                      </button>
                      {room.players.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            const balanced: Record<string, GunboundTeam> = {};
                            room.players.forEach((pl, idx) => {
                              balanced[pl.id] = idx % 2 === 0 ? 'red' : 'blue';
                            });
                            updateGunboundSettings({ teams: balanced });
                          }}
                          className="noel-wr-pill-btn"
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                          <span>Chia đều người</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Red & Blue Team Cards with Bot Steppers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="noel-wr-team-card is-red">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-[var(--nr-red)]">
                        Đội Đỏ ({humanRedCount + botRedCount}/4)
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-[var(--nr-text-muted)]">Bot:</span>
                        {isHost ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={botRedCount <= 0}
                              onClick={() => {
                                sound.playSelect();
                                updateGunboundSettings({ botRedCount: botRedCount - 1 });
                              }}
                              className="w-7 h-7 rounded-md border border-[var(--nr-border)] bg-[var(--nr-surface-2)] font-bold disabled:opacity-40"
                              aria-label="Giảm Bot đội Đỏ"
                            >
                              -
                            </button>
                            <span className="min-w-[2ch] text-center font-mono font-bold text-[var(--nr-text)]">
                              {botRedCount}
                            </span>
                            <button
                              type="button"
                              disabled={botRedCount >= maxRedBots}
                              onClick={() => {
                                sound.playSelect();
                                updateGunboundSettings({ botRedCount: botRedCount + 1 });
                              }}
                              className="w-7 h-7 rounded-md border border-[var(--nr-border)] bg-[var(--nr-surface-2)] font-bold disabled:opacity-40"
                              aria-label="Tăng Bot đội Đỏ"
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono font-bold text-[var(--nr-text)]">{botRedCount}</span>
                        )}
                      </div>
                    </div>
                    <div className="text-[var(--nr-text-muted)] truncate mt-1">
                      {[
                        ...room.players
                          .filter((p) => normalizedGunboundTeams[p.id] === 'red')
                          .map((p) => p.name),
                        ...Array.from({ length: botRedCount }, (_, i) => `Bot Đỏ ${i + 1}`),
                      ].join(', ') || 'Chưa có'}
                    </div>
                  </div>

                  <div className="noel-wr-team-card is-blue">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-[var(--nr-blue)]">
                        Đội Xanh ({humanBlueCount + botBlueCount}/4)
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-[var(--nr-text-muted)]">Bot:</span>
                        {isHost ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={botBlueCount <= 0}
                              onClick={() => {
                                sound.playSelect();
                                updateGunboundSettings({ botBlueCount: botBlueCount - 1 });
                              }}
                              className="w-7 h-7 rounded-md border border-[var(--nr-border)] bg-[var(--nr-surface-2)] font-bold disabled:opacity-40"
                              aria-label="Giảm Bot đội Xanh"
                            >
                              -
                            </button>
                            <span className="min-w-[2ch] text-center font-mono font-bold text-[var(--nr-text)]">
                              {botBlueCount}
                            </span>
                            <button
                              type="button"
                              disabled={botBlueCount >= maxBlueBots}
                              onClick={() => {
                                sound.playSelect();
                                updateGunboundSettings({ botBlueCount: botBlueCount + 1 });
                              }}
                              className="w-7 h-7 rounded-md border border-[var(--nr-border)] bg-[var(--nr-surface-2)] font-bold disabled:opacity-40"
                              aria-label="Tăng Bot đội Xanh"
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono font-bold text-[var(--nr-text)]">{botBlueCount}</span>
                        )}
                      </div>
                    </div>
                    <div className="text-[var(--nr-text-muted)] truncate mt-1">
                      {[
                        ...room.players
                          .filter((p) => normalizedGunboundTeams[p.id] === 'blue')
                          .map((p) => p.name),
                        ...Array.from({ length: botBlueCount }, (_, i) => `Bot Xanh ${i + 1}`),
                      ].join(', ') || 'Chưa có'}
                    </div>
                  </div>
                </div>

                {/* Bot Difficulty & Two-Team Turn Mode */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-bold">
                      <span>Trình độ Bot AI</span>
                      <span className="text-[11px] font-normal text-[var(--nr-text-muted)]">
                        Tính gió, địa hình & chọn góc
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'easy', label: 'Dễ' },
                          { id: 'medium', label: 'Vừa' },
                          { id: 'hard', label: 'Cao thủ' },
                        ] as { id: GunboundBotDifficulty; label: string }[]
                      ).map((opt) => {
                        const active = gunboundBotDifficulty === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!isHost}
                            onClick={() => {
                              sound.playSelect();
                              updateGunboundSettings({ botDifficulty: opt.id });
                            }}
                            className={`rounded-lg px-2.5 py-2 font-bold border transition-colors disabled:opacity-60 whitespace-nowrap ${
                              active
                                ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[var(--nr-text)]'
                                : 'border-[var(--nr-border)] bg-[var(--nr-surface-2)] text-[var(--nr-text-muted)] hover:border-[#38BDF8]/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-bold">
                      <span>Nhịp bắn theo lượt</span>
                      <span className="text-[11px] font-normal text-[var(--nr-text-muted)]">
                        Luân phiên Đỏ ↔ Xanh
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'team_alternate', label: '2 bên qua lại' },
                          { id: 'classic_delay', label: 'Delay cổ điển' },
                        ] as { id: GunboundTurnOrderMode; label: string }[]
                      ).map((opt) => {
                        const active = gunboundTurnOrderMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!isHost}
                            onClick={() => {
                              sound.playSelect();
                              updateGunboundSettings({ turnOrderMode: opt.id });
                            }}
                            className={`rounded-lg px-2.5 py-2 font-bold border transition-colors disabled:opacity-60 whitespace-nowrap ${
                              active
                                ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[var(--nr-text)]'
                                : 'border-[var(--nr-border)] bg-[var(--nr-surface-2)] text-[var(--nr-text-muted)] hover:border-[#38BDF8]/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Chọn xe chiến của bạn</span>
                    <span className="text-[var(--nr-text-muted)] font-normal">
                      Đang chọn: {GB_MOBILES[normalizedGunboundMobiles[myPlayerId] ?? 'armor'].name}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {GB_MOBILE_ORDER.map((mId) => {
                      const spec = GB_MOBILES[mId];
                      const active = (normalizedGunboundMobiles[myPlayerId] ?? 'armor') === mId;
                      return (
                        <button
                          key={mId}
                          type="button"
                          onClick={() => {
                            sound.playSelect();
                            onSetGunboundMobile(mId);
                          }}
                          className={`text-left rounded-xl px-3 py-2 border transition-colors ${
                            active
                              ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[var(--nr-text)]'
                              : 'border-[var(--nr-border)] bg-[var(--nr-surface-2)] text-[var(--nr-text-muted)] hover:border-[#38BDF8]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-xs text-[var(--nr-text)]">
                              {spec.name}
                            </span>
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: spec.primaryColor }}
                            />
                          </div>
                          <div className="text-[10px] opacity-80 mt-0.5">
                            HP {spec.maxHp}
                            {spec.maxShield > 0 ? ` + Giáp ${spec.maxShield}` : ''} · Gió{' '}
                            {Math.round(spec.windFactor * 100)}%
                          </div>
                          <div className="text-[10px] leading-snug opacity-75 mt-1 line-clamp-2">
                            {spec.summary}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Bản đồ thi đấu</span>
                    <span className="text-[var(--nr-text-muted)] font-normal">
                      {isHost ? 'Chủ phòng chọn bản đồ' : 'Chỉ chủ phòng đổi bản đồ'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {(['random', ...GB_MAP_ORDER] as GunboundMapChoice[]).map((mapKey) => {
                      const active = gunboundConfig.mapId === mapKey;
                      const label = mapKey === 'random' ? 'Ngẫu nhiên' : GB_MAPS[mapKey].name;
                      return (
                        <button
                          key={mapKey}
                          type="button"
                          disabled={!isHost}
                          onClick={() => {
                            sound.playSelect();
                            onSetGunboundMap(mapKey);
                          }}
                          className={`rounded-lg px-2.5 py-2 text-xs font-bold border transition-colors disabled:opacity-60 ${
                            active
                              ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-[var(--nr-text)]'
                              : 'border-[var(--nr-border)] bg-[var(--nr-surface-2)] text-[var(--nr-text-muted)] hover:border-[#38BDF8]/50'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {hasTankPvp && (
            <div className="noel-wr-subpanel" style={hasGunbound ? undefined : { paddingTop: 0, borderTop: 'none' }}>
              <div className="noel-wr-subhead">
                <h3>
                  <span aria-hidden="true">🪖</span>
                  <span>Tankzors Đối Kháng (4v4)</span>
                </h3>
                <span>3 bản đồ 36×22 · Bảo vệ 2 Lò HN & 1 Radar</span>
              </div>

              <div className="space-y-3">
                {/* Map Selector */}
                <div className="rounded-xl border border-[var(--nr-border)] bg-[var(--nr-surface-2)]/70 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[var(--nr-text)]">Bản đồ thi đấu</span>
                    <span className="text-[var(--nr-text-muted)]">
                      {tankpvpConfig.mapId && tankpvpConfig.mapId !== 'random' && tankpvpConfig.mapId in TANKPVP_MAPS
                        ? TANKPVP_MAPS[tankpvpConfig.mapId].subtitle
                        : 'Chọn ngẫu nhiên 1 trong 3 chiến trường'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['random', ...TANKPVP_MAP_ORDER] as TankPvpMapChoice[]).map((mapKey) => {
                      const active = (tankpvpConfig.mapId ?? 'random') === mapKey;
                      const label = mapKey === 'random' ? '🎲 Ngẫu nhiên' : TANKPVP_MAPS[mapKey].name;
                      const sub = mapKey === 'random' ? '3 chiến trường' : TANKPVP_MAPS[mapKey].subtitle;
                      return (
                        <button
                          key={mapKey}
                          type="button"
                          disabled={!isHost}
                          onClick={() => {
                            if (!isHost || active) return;
                            sound.playSelect();
                            onSetConfig(
                              mode,
                              games,
                              jigsawImageId,
                              millionaireConfig,
                              bomberConfig,
                              supermindConfig,
                              {
                                teams: normalizedTankPvpTeams,
                                mapId: mapKey,
                              },
                            );
                          }}
                          className={`rounded-lg px-2.5 py-2 text-left border transition-colors disabled:opacity-60 ${
                            active
                              ? 'border-[#F5C451] bg-[#F5C451]/16 text-[var(--nr-text)]'
                              : 'border-[var(--nr-border)] bg-[var(--nr-surface)] text-[var(--nr-text-muted)] hover:border-[#F5C451]/50'
                          }`}
                        >
                          <div className="text-xs font-bold whitespace-nowrap truncate">{label}</div>
                          <div className="text-[11px] opacity-80 truncate">{sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--nr-text-muted)]">
                    Chọn Đỏ/Xanh ở danh sách thành viên bên trái (tối đa 4 người mỗi bên)
                  </span>
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.playSelect();
                        const balanced: Record<string, TankPvpTeam> = {};
                        room.players.forEach((pl, idx) => {
                          balanced[pl.id] = idx % 2 === 0 ? 'red' : 'blue';
                        });
                        onSetConfig(
                          mode,
                          games,
                          jigsawImageId,
                          millionaireConfig,
                          bomberConfig,
                          supermindConfig,
                          {
                            teams: balanced,
                            mapId: tankpvpConfig.mapId ?? 'random',
                          },
                        );
                      }}
                      className="noel-wr-pill-btn"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Chia đều 2 đội</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="noel-wr-team-card is-red">
                    <div className="font-bold text-[var(--nr-red)]">
                      Đội Đỏ (
                      {room.players.filter((p) => normalizedTankPvpTeams[p.id] === 'red').length}/4)
                    </div>
                    <div className="text-[var(--nr-text-muted)] truncate mt-0.5">
                      {room.players
                        .filter((p) => normalizedTankPvpTeams[p.id] === 'red')
                        .map((p) => p.name)
                        .join(', ') || 'Chưa có'}
                    </div>
                  </div>
                  <div className="noel-wr-team-card is-blue">
                    <div className="font-bold text-[var(--nr-blue)]">
                      Đội Xanh (
                      {room.players.filter((p) => normalizedTankPvpTeams[p.id] === 'blue').length}/4)
                    </div>
                    <div className="text-[var(--nr-text-muted)] truncate mt-0.5">
                      {room.players
                        .filter((p) => normalizedTankPvpTeams[p.id] === 'blue')
                        .map((p) => p.name)
                        .join(', ') || 'Chưa có'}
                    </div>
                  </div>
                </div>

                <ul className="text-xs text-[var(--nr-text-muted)] space-y-1 pl-4 list-disc">
                  <li>Mỗi bên có 4 xưởng xe lính (tối đa 4 lính sống, hồi sinh sau 10s).</li>
                  <li>
                    <strong className="text-[var(--nr-text)]">Tiến hóa xe lính:</strong> Hạ tổng{' '}
                    <strong className="text-[var(--nr-text)]">20 xe địch</strong> giúp lính hồi sinh sau nâng lên{' '}
                    <strong className="text-[var(--nr-text)]">khung gầm Hiện đại</strong>; thêm{' '}
                    <strong className="text-[var(--nr-text)]">20 xe (tổng 40)</strong> toàn bộ lính bắn{' '}
                    <strong className="text-[var(--nr-text)]">đạn Plasma đơn vô hạn</strong>!
                  </li>
                  <li>Khởi đầu 65 xu; về vùng xuất phát (KHO) mới mở được kho đồ.</li>
                  <li>Hạ xe lính +15 xu; hạ người chơi +45 xu & 1 Sao (dùng nâng cấp).</li>
                  <li>Mất 1 Lò hạt nhân tắt 2 xưởng; mất Radar khóa vĩnh viễn Kho vũ khí.</li>
                  <li>Sau 10:00 máy bay ném bom mỗi 5s, tất cả còn 1 mạng duy nhất!</li>
                </ul>
              </div>
            </div>
          )}

          {hasBomber && (
            <div className="noel-wr-subpanel" style={hasTankPvp || hasGunbound ? undefined : { paddingTop: 0, borderTop: 'none' }}>
              <div className="noel-wr-subhead">
                <h3>
                  <span aria-hidden="true">💣</span>
                  <span>Chế độ Đặt Bom 2D (BO3)</span>
                </h3>
                <span>Thắng 2 ván · Trúng bom loại ngay</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      id: 'ffa' as BomberMatchMode,
                      title: '1vs1vs1vs1 (Sinh tồn)',
                      desc: 'Mỗi người tự chiến đấu, người sống cuối cùng thắng ván.',
                    },
                    {
                      id: 'team' as BomberMatchMode,
                      title: '2vs2 (Đội Đỏ vs Đội Xanh)',
                      desc: 'Bom đồng đội không gây sát thương nhau.',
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
                      className={`noel-wr-choice-card ${active ? 'is-active' : ''}`}
                    >
                      <div className="noel-wr-choice-title">
                        <span>{opt.title}</span>
                        {active && <Check className="w-4 h-4 text-[var(--nr-red)] shrink-0" />}
                      </div>
                      <p className="noel-wr-choice-desc">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {bomberConfig.matchMode === 'team' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--nr-text-muted)]">
                      Chọn Đỏ/Xanh ở danh sách thành viên bên trái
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
                        className="noel-wr-pill-btn"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>Chia đều 2 đội</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="noel-wr-team-card is-red">
                      <div className="font-bold text-[var(--nr-red)]">
                        Đội Đỏ (
                        {room.players.filter((p) => normalizedBomberTeams[p.id] === 'red').length})
                      </div>
                      <div className="text-[var(--nr-text-muted)] truncate mt-0.5">
                        {room.players
                          .filter((p) => normalizedBomberTeams[p.id] === 'red')
                          .map((p) => p.name)
                          .join(', ') || 'Chưa có'}
                      </div>
                    </div>
                    <div className="noel-wr-team-card is-blue">
                      <div className="font-bold text-[var(--nr-blue)]">
                        Đội Xanh (
                        {room.players.filter((p) => normalizedBomberTeams[p.id] === 'blue').length})
                      </div>
                      <div className="text-[var(--nr-text-muted)] truncate mt-0.5">
                        {room.players
                          .filter((p) => normalizedBomberTeams[p.id] === 'blue')
                          .map((p) => p.name)
                          .join(', ') || 'Chưa có'}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {hasJigsaw && (
            <div className="noel-wr-subpanel">
              <div className="noel-wr-subhead">
                <h3>
                  <ImageIcon className="w-4 h-4 text-[var(--nr-red)]" />
                  <span>Chọn ảnh ghép Jigsaw</span>
                </h3>
                <span>{isHost ? 'Cắt 8×8 cùng seed' : 'Ảnh chủ phòng chọn'}</span>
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
                      className={`noel-wr-jigsaw-card ${active ? 'is-active' : ''}`}
                    >
                      <div className="aspect-square w-full overflow-hidden relative bg-[var(--nr-surface-muted)]">
                        {opt.url ? (
                          <img
                            src={opt.url}
                            alt={opt.label}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            style={{ objectPosition: `50% ${Math.round(opt.cropBiasY * 100)}%` }}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[var(--nr-red)] bg-[var(--nr-surface-red)]">
                            <Sparkles className="w-6 h-6" />
                            <span className="text-[11px] font-semibold">Theo seed</span>
                          </div>
                        )}
                        {active && (
                          <span className="noel-wr-game-badge">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-1.5 text-xs font-semibold text-[var(--nr-text)] truncate">
                        {opt.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {hasMillionaire && (
            <div className="noel-wr-subpanel">
              <div className="noel-wr-subhead">
                <h3>
                  <span aria-hidden="true">💎</span>
                  <span>Bộ đề Ai là triệu phú</span>
                </h3>
                <span>
                  {millionaireConfig.source === 'custom' && millionaireConfig.customDeckName
                    ? `Đề riêng: ${millionaireConfig.customDeckName}`
                    : millionaireConfig.source === 'preset'
                      ? `Bộ đề ${millionaireConfig.presetId ?? 1}`
                      : 'Ngẫu nhiên từ 10 bộ đề'}
                </span>
              </div>

              {isHost ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectMillionaireSource('random')}
                      className={`noel-wr-pill-btn ${
                        !useAiGenMode && millionaireConfig.source === 'random' ? 'is-active' : ''
                      }`}
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Ngẫu nhiên</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectMillionaireSource('preset', millionaireConfig.presetId ?? 1)
                      }
                      className={`noel-wr-pill-btn ${
                        !useAiGenMode && millionaireConfig.source === 'preset' ? 'is-active' : ''
                      }`}
                    >
                      <FileJson className="w-3.5 h-3.5" />
                      <span>Có sẵn</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectMillionaireSource('custom')}
                      className={`noel-wr-pill-btn ${
                        !useAiGenMode && (millionaireConfig.source === 'custom' || showCustomEditor)
                          ? 'is-active'
                          : ''
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Nhập JSON</span>
                    </button>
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
                      className={`noel-wr-pill-btn ${useAiGenMode ? 'is-active' : ''}`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Tạo bằng AI</span>
                    </button>
                  </div>

                  {useAiGenMode && (
                    <div className="noel-wr-box-muted space-y-2.5">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="password"
                          value={aiApiKeyInput}
                          onChange={(e) => setAiApiKeyInput(e.target.value)}
                          placeholder="Dán Gemini API Key..."
                          className="noel-wr-input font-mono"
                        />
                        <button
                          type="button"
                          disabled={isGeneratingAiDeck}
                          onClick={() => void handleGenerateAiDeck()}
                          className="noel-wr-pill-btn is-active shrink-0 px-4"
                        >
                          {isGeneratingAiDeck ? 'Đang tạo...' : 'Tạo bộ đề'}
                        </button>
                      </div>
                      {aiGenError && (
                        <p className="text-xs font-medium text-[var(--nr-red)]">{aiGenError}</p>
                      )}
                      {aiGenSuccess && (
                        <p className="text-xs font-semibold text-[var(--nr-green)] flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>{aiGenSuccess}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {!useAiGenMode && millionaireConfig.source === 'preset' && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {MILLIONAIRE_DEFAULT_DECK_LIST.map((deck) => (
                        <button
                          key={deck.id}
                          type="button"
                          onClick={() => handleSelectMillionaireSource('preset', deck.id)}
                          className={`noel-wr-pill-btn ${
                            (millionaireConfig.presetId ?? 1) === deck.id ? 'is-active' : ''
                          }`}
                        >
                          {deck.ten}
                        </button>
                      ))}
                    </div>
                  )}

                  {!useAiGenMode && (showCustomEditor || millionaireConfig.source === 'custom') && (
                    <div className="noel-wr-box-muted space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--nr-text)]">
                          Dán JSON hoặc tải tệp .json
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
                            className="noel-wr-pill-btn"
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
                            className="noel-wr-pill-btn"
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
                        placeholder='{"ten":"...","cau_hoi":[...]} hoặc danh sách nhiều bộ đề'
                        className="noel-wr-input font-mono"
                      />

                      {customInputError && (
                        <p className="text-xs font-medium text-[var(--nr-red)]">
                          {customInputError}
                        </p>
                      )}

                      {millionaireConfig.source === 'custom' && customDeckNames.length > 1 && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--nr-red)]">
                              Đã nạp {customDeckNames.length} bộ đề
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSelectCustomDeckIndex(null)}
                              className={`noel-wr-pill-btn ${
                                customDeckIndex === null ? 'is-active' : ''
                              }`}
                            >
                              <Shuffle className="w-3 h-3" />
                              <span>Ngẫu nhiên</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 max-h-44 overflow-y-auto">
                            {customDeckNames.map((deckTitle, idx) => (
                              <button
                                key={`${deckTitle}-${idx}`}
                                type="button"
                                onClick={() => handleSelectCustomDeckIndex(idx)}
                                title={deckTitle}
                                className={`noel-wr-pill-btn truncate ${
                                  customDeckIndex === idx ? 'is-active' : ''
                                }`}
                              >
                                {deckTitle}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {millionaireConfig.source === 'custom' &&
                        customDeckNames.length <= 1 &&
                        millionaireConfig.customDeckName && (
                          <p className="text-xs font-semibold text-[var(--nr-green)] flex items-center gap-1.5">
                            <Check className="w-3.5 h-3.5" />
                            <span>Đã nạp: {millionaireConfig.customDeckName} (15 câu)</span>
                          </p>
                        )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={handleClearCustomDeck}
                          className="noel-wr-pill-btn"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Dùng mặc định</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyCustomDeck()}
                          className="noel-wr-pill-btn is-active"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Áp dụng</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="noel-wr-box-muted text-xs text-[var(--nr-text-muted)]">
                  {millionaireConfig.source === 'custom' && millionaireConfig.customDeckName
                    ? `Bộ đề riêng: ${millionaireConfig.customDeckName} (15 câu — ẩn tới khi thi đấu).`
                    : millionaireConfig.source === 'preset'
                      ? `Chủ phòng chọn Bộ đề ${millionaireConfig.presetId ?? 1} (15 câu).`
                      : 'Ngẫu nhiên 1 trong 10 bộ đề mặc định (15 câu).'}
                </div>
              )}
            </div>
          )}

          {hasSupermind && (
            <div className="noel-wr-subpanel">
              <div className="noel-wr-subhead">
                <h3>
                  <span aria-hidden="true">🧠</span>
                  <span>Siêu Trí Tuệ</span>
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onOpenHallOfFame && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        onOpenHallOfFame();
                      }}
                      className="noel-wr-pill-btn"
                    >
                      🏆 Hall of Fame
                    </button>
                  )}
                  {onOpenScienceImport && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        onOpenScienceImport();
                      }}
                      className="noel-wr-pill-btn"
                    >
                      🧪 Nạp JSON
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {SUPERMIND_MODE_OPTIONS.map((mOpt) => {
                  const active = supermindConfig.mode === mOpt.id;
                  return (
                    <button
                      key={mOpt.id}
                      type="button"
                      disabled={!isHost || isSupermindLoading}
                      onClick={() => handleSelectSupermindMode(mOpt.id)}
                      className={`noel-wr-pill-btn justify-between px-3 py-2 ${active ? 'is-active' : ''}`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <span aria-hidden="true">{mOpt.emoji}</span>
                        <span className="truncate">{mOpt.label}</span>
                      </span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SUPERMIND_TOPIC_OPTIONS.map((opt) => {
                  const active = supermindConfig.topic === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!isHost || isSupermindLoading}
                      onClick={() => handleSelectSupermindTopic(opt.id)}
                      className={`noel-wr-pill-btn justify-between px-3 py-2 ${active ? 'is-active' : ''}`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <span aria-hidden="true">{opt.emoji}</span>
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold">
                  {supermindPrepError ? (
                    <span className="text-[var(--nr-red)]">{supermindPrepError}</span>
                  ) : isSupermindLoading ? (
                    <span className="text-amber-500">Đang nạp bộ câu hỏi...</span>
                  ) : isSupermindDeckReady ? (
                    <span className="text-[var(--nr-green)] inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                      <span>Đã nạp {room.supermindPrepStatus?.questionCount ?? 0} câu</span>
                    </span>
                  ) : null}
                </div>

                {isHost && (
                  <button
                    type="button"
                    disabled={isSupermindLoading}
                    onClick={() => void handleConfirmSupermind()}
                    className="noel-wr-pill-btn is-active px-4 ml-auto"
                  >
                    {isSupermindLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Đang nạp...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                        <span>Confirm</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}
            </div>
          )}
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
