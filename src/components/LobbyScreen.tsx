import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Edit3,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GAME_BY_ID } from '../shared/types';
import type { LobbyRoomSummary } from '../shared/types';
import { AvatarBadge } from './AvatarBadge';
import { ChristmasTreeSvg, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import { sound } from '../utils/sound';

interface LobbyScreenProps {
  playerName: string;
  avatarId: number;
  rooms: LobbyRoomSummary[];
  loading: boolean;
  connected: boolean;
  soundEnabled: boolean;
  snowEnabled: boolean;
  onToggleSound: () => void;
  onToggleSnow: () => void;
  onEditProfile: () => void;
  onRefresh: () => void;
  onCreateRoom: (payload: {
    roomName: string;
    maxPlayers: number;
    password: string;
  }) => Promise<string | null>;
  onJoinRoom: (roomId: string, password?: string) => Promise<string | null>;
}

type LobbyFilterTab = 'all' | 'waiting' | 'bomber' | 'series';

const HERO_ART_URL = '/src/assets/images/santa_reindeer_banner_1797578370811.jpg';
const REINDEER_EMBLEM_URL = '/src/assets/images/noel_reindeer_emblem_1797578371846.jpg';
const HEARTH_TREE_URL = '/src/assets/images/christmas_tree_hearth_1797578371154.jpg';

export function LobbyScreen({
  playerName,
  avatarId,
  rooms,
  loading,
  connected,
  soundEnabled,
  snowEnabled,
  onToggleSound,
  onToggleSnow,
  onEditProfile,
  onRefresh,
  onCreateRoom,
  onJoinRoom,
}: LobbyScreenProps) {
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<LobbyFilterTab>('all');
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [emblemImgFailed, setEmblemImgFailed] = useState(false);
  const [hearthImgFailed, setHearthImgFailed] = useState(false);

  // Create room modal
  const [createOpen, setCreateOpen] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [roomPassword, setRoomPassword] = useState('');
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  // Join password modal
  const [passwordTarget, setPasswordTarget] = useState<LobbyRoomSummary | null>(null);
  const [joinPassword, setJoinPassword] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const filteredRooms = useMemo(() => {
    const q = search.trim().replace(/^#/, '').toLowerCase();
    return rooms.filter((r) => {
      if (filterTab === 'waiting' && r.status !== 'waiting') return false;
      if (filterTab === 'bomber' && !r.games.includes('bomber')) return false;
      if (filterTab === 'series' && r.mode !== 'series') return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.hostName.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [rooms, search, filterTab]);

  const waitingCount = useMemo(() => rooms.filter((r) => r.status === 'waiting').length, [rooms]);

  const quickJoinRoom = useMemo(
    () =>
      rooms.find(
        (r) => r.status === 'waiting' && !r.hasPassword && r.playerCount < r.maxPlayers,
      ) ?? null,
    [rooms],
  );

  const normalizedQueryCode = search.trim().replace(/^#/, '').toLowerCase();
  const exactCodeRoom = useMemo(() => {
    if (normalizedQueryCode.length < 3) return null;
    return (
      rooms.find(
        (r) =>
          r.id.toLowerCase() === normalizedQueryCode &&
          r.status === 'waiting' &&
          r.playerCount < r.maxPlayers,
      ) ?? null
    );
  }, [rooms, normalizedQueryCode]);

  const openCreateModal = () => {
    sound.playClick();
    setRoomName(`Phòng Noel · ${playerName}`.slice(0, 32));
    setMaxPlayers(4);
    setRoomPassword('');
    setCreateError('');
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = roomName.trim();
    if (cleaned.length < 2) {
      setCreateError('Tên phòng cần ít nhất 2 ký tự.');
      sound.playError();
      return;
    }
    setCreating(true);
    setCreateError('');
    const err = await onCreateRoom({
      roomName: cleaned,
      maxPlayers,
      password: roomPassword.trim(),
    });
    setCreating(false);
    if (err) {
      setCreateError(err);
      sound.playError();
    } else {
      sound.playMatch();
      setCreateOpen(false);
    }
  };

  const handleRoomClick = async (room: LobbyRoomSummary) => {
    if (room.status !== 'waiting') return;
    if (room.playerCount >= room.maxPlayers) {
      sound.playError();
      return;
    }
    if (room.hasPassword) {
      sound.playClick();
      setPasswordTarget(room);
      setJoinPassword('');
      setJoinError('');
      return;
    }
    setJoiningId(room.id);
    const err = await onJoinRoom(room.id);
    setJoiningId(null);
    if (err) {
      sound.playError();
    } else {
      sound.playMatch();
    }
  };

  const handleJoinWithPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordTarget) return;
    if (!joinPassword.trim()) {
      setJoinError('Vui lòng nhập mật khẩu phòng.');
      sound.playError();
      return;
    }
    setJoiningId(passwordTarget.id);
    setJoinError('');
    const err = await onJoinRoom(passwordTarget.id, joinPassword.trim());
    setJoiningId(null);
    if (err) {
      setJoinError(err);
      sound.playError();
    } else {
      sound.playMatch();
      setPasswordTarget(null);
    }
  };

  return (
    <div className="min-h-screen arena-backdrop flex flex-col relative">
      {/* Top Bar: clean 1-row contract */}
      <header className="border-b border-[#F5C451]/18 bg-[#0A1C13]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <div className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 inline-flex items-center gap-2">
            <SantaHatSvg className="w-7 h-7 -mt-0.5 shrink-0" />
            <span>
              Tốc <span className="text-[#F5C451]">Đố</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onEditProfile}
              className="min-h-[44px] px-2.5 sm:px-3 rounded-xl hover:bg-white/10 inline-flex items-center gap-2.5 transition-colors min-w-0"
              title="Đổi tên hoặc nhân vật"
            >
              <AvatarBadge avatarId={avatarId} size="xs" />
              <span className="text-sm font-semibold text-white truncate max-w-[100px] sm:max-w-[160px]">
                {playerName}
              </span>
              <Edit3 className="w-3.5 h-3.5 text-amber-100/60 shrink-0 hidden sm:block" />
            </button>

            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />

            <button
              type="button"
              onClick={onToggleSound}
              className="w-11 h-11 rounded-xl hover:bg-white/10 text-amber-100/80 hover:text-white inline-flex items-center justify-center transition-colors shrink-0"
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
              title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            >
              {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              disabled={!connected}
              className="min-h-[44px] px-4 sm:px-5 rounded-xl bg-[#F5C451] hover:bg-[#E5B038] disabled:opacity-50 text-[#0A1C13] text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-md shadow-[#F5C451]/20"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Tạo phòng mới</span>
            </button>
          </div>
        </div>
        <HolidayGarland />
      </header>

      <main className="relative z-20 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {/* Festive Hero Welcome Card */}
        <section className="rounded-3xl bg-[#132E21] border border-[#F5C451]/25 overflow-hidden shadow-xl grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="santa-ribbon-strip h-1.5 w-full lg:col-span-12" aria-hidden="true" />
          <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl overflow-hidden border-2 border-[#F5C451]/60 bg-[#0A1C13] shrink-0 shadow-md">
                  {!emblemImgFailed ? (
                    <img
                      src={REINDEER_EMBLEM_URL}
                      alt="Tuần lộc Giáng Sinh"
                      referrerPolicy="no-referrer"
                      onError={() => setEmblemImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ChristmasTreeSvg className="w-full h-full p-1" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#F5C451]">
                    Lễ hội Giáng Sinh · Chúc {playerName} mùa Noel thật ấm áp
                  </p>
                  <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
                    Sảnh thi đấu Giáng Sinh
                  </h1>
                </div>
              </div>
              <p className="text-sm text-amber-50/80 leading-relaxed max-w-xl">
                Chọn phòng đang mở bên dưới để thi đấu ngay, hoặc tạo phòng mới mời bạn bè so tài trên cùng một seed đề bài.
              </p>
              <div className="pt-1 text-xs sm:text-sm text-amber-100/75 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span>
                  <strong className="font-mono tabular-nums text-white">{rooms.length}</strong> phòng đang mở
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono tabular-nums text-[#34D399]">{waitingCount}</strong> phòng đang chờ
                </span>
                <span aria-hidden="true">·</span>
                <span>18 trò chơi &amp; Đặt Bom 2D</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {quickJoinRoom ? (
                <button
                  type="button"
                  disabled={!connected || joiningId === quickJoinRoom.id}
                  onClick={() => void handleRoomClick(quickJoinRoom)}
                  className="min-h-[44px] px-5 rounded-xl bg-[#D92B3A] hover:bg-[#B91C2B] disabled:opacity-50 border border-[#F5C451]/45 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 shadow-md shadow-[#D92B3A]/25"
                >
                  <Play className="w-4 h-4 fill-current text-[#F5C451]" />
                  <span>
                    {joiningId === quickJoinRoom.id
                      ? 'Đang vào phòng...'
                      : `Vào nhanh · ${quickJoinRoom.name}`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!connected}
                  onClick={openCreateModal}
                  className="min-h-[44px] px-5 rounded-xl bg-[#D92B3A] hover:bg-[#B91C2B] disabled:opacity-50 border border-[#F5C451]/45 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 shadow-md shadow-[#D92B3A]/25"
                >
                  <Plus className="w-4 h-4 stroke-[2.5] text-[#F5C451]" />
                  <span>Mở phòng đầu tiên</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onRefresh();
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#1A3D2C] hover:bg-[#234F3A] border border-[#F5C451]/25 text-amber-50 text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-4 h-4 text-[#F5C451]" />
                <span>Làm mới</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[170px] sm:min-h-[210px] lg:min-h-full bg-[#0F261B]">
            {!bannerImgFailed ? (
              <img
                src={HERO_ART_URL}
                alt="Ông già Noel và tuần lộc bên cây thông sảnh game"
                referrerPolicy="no-referrer"
                onError={() => setBannerImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#14532D] to-[#7F1D1D] flex items-center justify-center">
                <ChristmasTreeSvg className="w-20 h-20" />
              </div>
            )}
            <div className="hidden lg:block absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[#132E21] to-transparent pointer-events-none" />
          </div>
        </section>

        {/* Search & Segmented Filter Toolbar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <div className="relative flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-amber-100/50 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && exactCodeRoom && connected) {
                    e.preventDefault();
                    void handleRoomClick(exactCodeRoom);
                  }
                }}
                placeholder="Tìm tên phòng, chủ phòng hoặc nhập mã phòng (#ABC123)..."
                className="w-full min-h-[46px] pl-11 pr-10 rounded-2xl bg-[#132E21] border border-[#F5C451]/20 focus:border-[#F5C451] focus:outline-none focus:ring-2 focus:ring-[#F5C451]/20 text-sm text-white placeholder:text-amber-100/45 transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-amber-100/60 hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
                  aria-label="Xóa từ khóa tìm kiếm"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {exactCodeRoom && (
              <button
                type="button"
                disabled={!connected || joiningId === exactCodeRoom.id}
                onClick={() => void handleRoomClick(exactCodeRoom)}
                className="min-h-[46px] px-4 rounded-2xl bg-[#D92B3A] hover:bg-[#B91C2B] text-white text-sm font-bold whitespace-nowrap shrink-0 transition-colors"
              >
                Vào #{exactCodeRoom.id}
              </button>
            )}
          </div>

          <div
            className="inline-flex p-1 rounded-2xl bg-[#0F261B] border border-[#F5C451]/20 gap-1 overflow-x-auto"
            role="tablist"
            aria-label="Lọc danh sách phòng"
          >
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'waiting', label: 'Đang chờ' },
                { id: 'bomber', label: 'Đặt Bom 2D' },
                { id: 'series', label: 'Series' },
              ] as const
            ).map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    sound.playClick();
                    setFilterTab(tab.id);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#D92B3A] text-white font-bold shadow-sm'
                      : 'text-amber-100/75 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Room list */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-36 rounded-3xl bg-[#132E21]/70 border border-[#F5C451]/15 animate-pulse p-6"
              />
            ))}
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="rounded-3xl bg-[#132E21] border border-[#F5C451]/25 overflow-hidden shadow-xl">
            <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
            <div className="px-6 py-10 sm:py-12 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-5">
                <div className="aspect-[4/3] w-full max-w-[300px] mx-auto rounded-2xl overflow-hidden border border-[#F5C451]/35 bg-[#0F261B] shadow-lg">
                  {rooms.length === 0 && !hearthImgFailed ? (
                    <img
                      src={HEARTH_TREE_URL}
                      alt="Cây thông Noel ấm áp bên lò sưởi và hộp quà"
                      referrerPolicy="no-referrer"
                      onError={() => setHearthImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#14532D] via-[#132E21] to-[#7F1D1D] flex items-center justify-center">
                      <ChristmasTreeSvg className="w-20 h-20" />
                    </div>
                  )}
                </div>
              </div>

              <div className="md:col-span-7 text-center md:text-left space-y-3">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-[#F5C451]">
                  <ChristmasTreeSvg className="w-5 h-5" />
                  <span>{rooms.length === 0 ? 'Sẵn sàng đón bạn bè' : 'Không có kết quả khớp bộ lọc'}</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-white">
                  {rooms.length === 0
                    ? 'Chưa có phòng nào đang mở'
                    : 'Không tìm thấy phòng phù hợp'}
                </h2>
                <p className="text-sm text-amber-50/75 leading-relaxed max-w-md mx-auto md:mx-0">
                  {rooms.length === 0
                    ? 'Hãy tạo phòng đầu tiên bên cây thông Giáng Sinh — bạn cũng có thể bấm bắt đầu ngay để chơi thử 1 mình.'
                    : 'Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm để xem các phòng khác.'}
                </p>
                <div className="pt-2 flex flex-wrap items-center justify-center md:justify-start gap-3">
                  {rooms.length > 0 && (search || filterTab !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setFilterTab('all');
                      }}
                      className="min-h-[44px] px-5 rounded-xl bg-[#1A3D2C] hover:bg-[#234F3A] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openCreateModal}
                    disabled={!connected}
                    className="min-h-[44px] px-6 rounded-xl bg-[#D92B3A] hover:bg-[#B91C2B] border border-[#F5C451]/45 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shadow-md shadow-[#D92B3A]/20"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5] text-[#F5C451]" />
                    <span>Tạo phòng mới</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredRooms.map((room) => {
              const isWaiting = room.status === 'waiting';
              const isFull = room.playerCount >= room.maxPlayers;
              const canJoin = isWaiting && !isFull && connected;
              const isJoining = joiningId === room.id;

              const gameText =
                room.games.length === 0
                  ? 'Chưa chọn trò'
                  : room.games.map((g) => GAME_BY_ID[g]?.shortName ?? g).join(' → ');

              const statusText = isWaiting ? 'Đang chờ' : 'Đang chơi';
              const statusColor = isWaiting ? 'text-[#34D399]' : 'text-[#F5C451]';

              return (
    <div className="holiday-editorial holiday-lobby">
      <header className="ed-header">
        <div className="ed-header-inner">
          <div className="ed-brand">
            <span className="ed-brand-mark"><SantaHatSvg className="w-7 h-7" /></span>
            <span className="ed-brand-copy">
              <span className="ed-brand-name">Tốc Đố</span>
              <span className="ed-brand-sub">CHRISTMAS ARCADE</span>
            </span>
          </div>

          <div className="ed-header-actions">
            <div className={connected ? "ed-connection is-online" : "ed-connection is-offline"}>
              <span className="ed-status-dot" />
              <span>{connected ? "Đang kết nối" : "Mất kết nối"}</span>
            </div>
            <button type="button" onClick={onEditProfile} className="ed-user-chip" title="Đổi tên hoặc nhân vật">
              <AvatarBadge avatarId={avatarId} size="xs" />
              <span>{playerName}</span>
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            <button type="button" onClick={onToggleSound} className="ed-icon-button" aria-label={soundEnabled ? "Tắt âm thanh" : "Bật âm thanh"} title={soundEnabled ? "Tắt âm thanh" : "Bật âm thanh"}>
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button type="button" onClick={openCreateModal} disabled={!connected} className="ed-primary-button ed-header-cta">
              <Plus className="w-4 h-4" />
              <span>Tạo phòng</span>
            </button>
          </div>
        </div>
      </header>

      <main className="ed-main">
        <section className="ed-hero">
          <div className="ed-hero-copy">
            <div className="ed-eyebrow"><span className="ed-eyebrow-rule" /> MÙA LỄ HỘI · 2026</div>
            <h1 className="ed-hero-title">Đêm Noel,<br /><em>cuộc vui bất tận.</em></h1>
            <p className="ed-hero-description">
              Rủ hội bạn bước vào đấu trường giải đố. Cùng một đề bài, cùng một vạch xuất phát — ai nhanh trí hơn sẽ về đích trước.
            </p>

            <div className="ed-stats">
              <div className="ed-stat">
                <strong>{rooms.length.toString().padStart(2, "0")}</strong>
                <span>PHÒNG ĐANG MỞ</span>
              </div>
              <div className="ed-stat">
                <strong>{waitingCount.toString().padStart(2, "0")}</strong>
                <span>ĐANG CHỜ</span>
              </div>
              <div className="ed-stat">
                <strong>18</strong>
                <span>TRÒ CHƠI</span>
              </div>
            </div>

            <div className="ed-hero-actions">
              {quickJoinRoom ? (
                <button
                  type="button"
                  disabled={!connected || joiningId === quickJoinRoom.id}
                  onClick={() => void handleRoomClick(quickJoinRoom)}
                  className="ed-primary-button ed-hero-cta"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{joiningId === quickJoinRoom.id ? "Đang vào phòng..." : "Vào nhanh phòng đang chờ"}</span>
                </button>
              ) : (
                <button type="button" disabled={!connected} onClick={openCreateModal} className="ed-primary-button ed-hero-cta">
                  <Plus className="w-4 h-4" />
                  <span>Tạo phòng đầu tiên</span>
                </button>
              )}
              <span className="ed-hero-note">GAME LẺ · SERIES 3 MÀN · THI ĐẤU REALTIME</span>
            </div>
          </div>

          <div className="ed-hero-art">
            {!bannerImgFailed ? (
              <img src={HERO_ART_URL} alt="Ông già Noel và tuần lộc trong khung cảnh mùa đông" referrerPolicy="no-referrer" onError={() => setBannerImgFailed(true)} />
            ) : (
              <div className="ed-art-fallback"><ChristmasTreeSvg className="w-24 h-24" /></div>
            )}
            <div className="ed-art-shade" />
            <div className="ed-art-caption">
              <span>THE CHRISTMAS ARCADE</span>
              <strong>Play together.<br />Think faster.</strong>
            </div>
            <div className="ed-art-seal">
              {!emblemImgFailed ? (
                <img src={REINDEER_EMBLEM_URL} alt="Huy hiệu tuần lộc Noel" referrerPolicy="no-referrer" onError={() => setEmblemImgFailed(true)} />
              ) : (
                <ChristmasTreeSvg className="w-9 h-9" />
              )}
            </div>
          </div>
          <div className="ed-hero-foot">
            <span>01 / THE LOBBY</span>
            <span>GIÁNG SINH LÀ ĐỂ CHƠI CÙNG NHAU</span>
          </div>
        </section>

        <section className="ed-lobby-section">
          <div className="ed-section-heading">
            <div>
              <div className="ed-section-kicker">THE OPEN ROOMS</div>
              <h2>Chọn một cuộc vui</h2>
              <p>Tham gia phòng đang mở hoặc tìm bạn bè qua mã phòng.</p>
            </div>
            <button
              type="button"
              onClick={() => { sound.playClick(); onRefresh(); }}
              className="ed-outline-button"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Làm mới danh sách</span>
            </button>
          </div>

          <div className="ed-toolbar">
            <div className="ed-search-wrap">
              <Search className="w-4 h-4" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && exactCodeRoom && connected) {
                    e.preventDefault();
                    void handleRoomClick(exactCodeRoom);
                  }
                }}
                placeholder="Tìm tên phòng, chủ phòng hoặc mã phòng..."
                aria-label="Tìm phòng"
              />
              {search && (
                <button type="button" onClick={() => setSearch("")} className="ed-clear-search" aria-label="Xóa từ khóa">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {exactCodeRoom && (
              <button
                type="button"
                disabled={!connected || joiningId === exactCodeRoom.id}
                onClick={() => void handleRoomClick(exactCodeRoom)}
                className="ed-primary-button ed-code-cta"
              >
                Vào #{exactCodeRoom.id}
              </button>
            )}
            <div className="ed-filter-tabs" role="tablist" aria-label="Lọc danh sách phòng">
              {[
                { id: "all", label: "Tất cả" },
                { id: "waiting", label: "Đang chờ" },
                { id: "bomber", label: "Đặt Bom 2D" },
                { id: "series", label: "Series" },
              ].map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => { sound.playClick(); setFilterTab(tab.id as LobbyFilterTab); }}
                    className={active ? "ed-filter-tab is-active" : "ed-filter-tab"}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="ed-room-grid" aria-label="Đang tải phòng">
              {[1, 2, 3, 4].map((n) => <div key={n} className="ed-room-skeleton" />)}
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="ed-empty-state">
              <div className="ed-empty-art">
                {rooms.length === 0 && !hearthImgFailed ? (
                  <img src={HEARTH_TREE_URL} alt="Cây thông Noel bên lò sưởi" referrerPolicy="no-referrer" onError={() => setHearthImgFailed(true)} />
                ) : (
                  <div className="ed-art-fallback"><ChristmasTreeSvg className="w-20 h-20" /></div>
                )}
              </div>
              <div className="ed-empty-copy">
                <div className="ed-section-kicker">{rooms.length === 0 ? "YOUR TABLE IS READY" : "NO MATCHES FOUND"}</div>
                <h3>{rooms.length === 0 ? "Chưa có phòng nào đang mở." : "Chưa tìm thấy phòng phù hợp."}</h3>
                <p>
                  {rooms.length === 0
                    ? "Hãy mở phòng đầu tiên và mời bạn bè cùng giải đố. Bạn cũng có thể bắt đầu một mình."
                    : "Thử đổi từ khóa hoặc bộ lọc để xem thêm phòng đang hoạt động."}
                </p>
                <div className="ed-empty-actions">
                  {rooms.length > 0 && (search || filterTab !== "all") && (
                    <button type="button" onClick={() => { setSearch(""); setFilterTab("all"); }} className="ed-outline-button">
                      Xóa bộ lọc
                    </button>
                  )}
                  <button type="button" onClick={openCreateModal} disabled={!connected} className="ed-primary-button">
                    <Plus className="w-4 h-4" /> Tạo phòng mới
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="ed-room-grid">
              {filteredRooms.map((room) => {
                const isWaiting = room.status === "waiting";
                const isFull = room.playerCount >= room.maxPlayers;
                const canJoin = isWaiting && !isFull && connected;
                const isJoining = joiningId === room.id;
                const gameText = room.games.length === 0
                  ? "Chưa chọn trò"
                  : room.games.map((g) => GAME_BY_ID[g]?.shortName ?? g).join(" · ");
                return (
                  <article key={room.id} className={canJoin ? "ed-room-card is-joinable" : "ed-room-card is-unavailable"}>
                    <div className="ed-room-card-top">
                      <span className={isWaiting ? "ed-room-status is-waiting" : "ed-room-status is-playing"}>
                        <span className="ed-status-dot" />
                        {isWaiting ? "ĐANG CHỜ" : "ĐANG CHƠI"}
                      </span>
                      <span className="ed-room-code">ROOM #{room.id}</span>
                    </div>
                    <div className="ed-room-title-row">
                      <div className="ed-room-title-wrap">
                        <h3>{room.name}</h3>
                        {room.hasPassword && <Lock className="w-4 h-4 ed-lock-icon" aria-label="Phòng có mật khẩu" />}
                      </div>
                      <div className="ed-player-count"><Users className="w-4 h-4" /><strong>{room.playerCount}/{room.maxPlayers}</strong></div>
                    </div>
                    <p className="ed-room-host">Chủ phòng <strong>{room.hostName}</strong></p>
                    <div className="ed-room-divider" />
                    <div className="ed-room-bottom">
                      <div className="ed-room-details">
                        <span className={room.mode === "series" ? "ed-mode-tag is-series" : "ed-mode-tag"}>{room.mode === "series" ? "SERIES · 3 MÀN" : "GAME LẺ"}</span>
                        <span className="ed-game-list-text" title={gameText}>{gameText}</span>
                      </div>
                      <button
                        type="button"
                        disabled={!canJoin || isJoining}
                        onClick={() => void handleRoomClick(room)}
                        className="ed-join-button"
                      >
                        {isJoining ? "Đang vào..." : !isWaiting ? "Đang chơi" : isFull ? "Đã đầy" : room.hasPassword ? "Nhập mật khẩu" : "Vào phòng"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="ed-footer">
          <span>© 2026 TỐC ĐỐ · CHRISTMAS ARCADE</span>
          <span>THINK SHARP. PLAY TOGETHER.</span>
        </footer>
      </main>

      {createOpen && (
        <div className="ed-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="create-room-title" onClick={() => !creating && setCreateOpen(false)}>
          <form onSubmit={(e) => void handleCreateSubmit(e)} onClick={(e) => e.stopPropagation()} className="ed-dialog">
            <div className="ed-dialog-kicker">SET UP YOUR GAME</div>
            <div className="ed-dialog-heading">
              <div>
                <span className="ed-section-kicker">NEW ROOM</span>
                <h2 id="create-room-title">Tạo phòng mới</h2>
                <p>Mời bạn bè cùng tham gia một ván đấu.</p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} disabled={creating} className="ed-dialog-close" aria-label="Đóng">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="ed-field">
              <label htmlFor="create-room-name">Tên phòng</label>
              <input id="create-room-name" type="text" maxLength={32} value={roomName} onChange={(e) => { setRoomName(e.target.value); setCreateError(""); }} placeholder="Ví dụ: Đêm Noel của hội mình" autoFocus />
            </div>

            <div className="ed-field">
              <div className="ed-field-label-row"><span>Số người tối đa</span><strong>{maxPlayers} người</strong></div>
              <div className="ed-player-presets">
                {[
                  { n: 2, label: "Đôi bạn" },
                  { n: 4, label: "Nhóm nhỏ" },
                  { n: 8, label: "Đại tiệc" },
                ].map((preset) => (
                  <button key={preset.n} type="button" onClick={() => { sound.playSelect(); setMaxPlayers(preset.n); }} className={maxPlayers === preset.n ? "ed-preset is-active" : "ed-preset"}>
                    <strong>{preset.n}</strong><span>{preset.label}</span>
                  </button>
                ))}
              </div>
              <div className="ed-number-picker">
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <button key={n} type="button" onClick={() => { sound.playSelect(); setMaxPlayers(n); }} className={maxPlayers === n ? "is-active" : ""}>{n}</button>
                ))}
              </div>
            </div>

            <div className="ed-field">
              <label htmlFor="create-room-pass">Mật khẩu <span>(không bắt buộc)</span></label>
              <input id="create-room-pass" type="password" maxLength={24} value={roomPassword} onChange={(e) => setRoomPassword(e.target.value)} placeholder="Để trống để mở công khai" />
            </div>

            {createError && <p className="ed-form-error">{createError}</p>}
            <div className="ed-dialog-actions">
              <button type="button" onClick={() => setCreateOpen(false)} disabled={creating} className="ed-outline-button">Hủy</button>
              <button type="submit" disabled={creating} className="ed-primary-button">{creating ? "Đang tạo..." : "Tạo phòng"}</button>
            </div>
          </form>
        </div>
      )}

      {passwordTarget && (
        <div className="ed-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="join-pass-title" onClick={() => !joiningId && setPasswordTarget(null)}>
          <form onSubmit={(e) => void handleJoinWithPassword(e)} onClick={(e) => e.stopPropagation()} className="ed-dialog ed-dialog-compact">
            <div className="ed-dialog-heading">
              <div>
                <span className="ed-section-kicker">PRIVATE ROOM</span>
                <h2 id="join-pass-title">{passwordTarget.name}</h2>
                <p>Nhập mật khẩu để tham gia phòng này.</p>
              </div>
              <button type="button" onClick={() => setPasswordTarget(null)} className="ed-dialog-close" aria-label="Đóng"><X className="w-5 h-5" /></button>
            </div>
            <div className="ed-field">
              <label htmlFor="join-room-password">Mật khẩu phòng</label>
              <input id="join-room-password" type="password" value={joinPassword} onChange={(e) => { setJoinPassword(e.target.value); setJoinError(""); }} placeholder="Nhập mật khẩu..." autoFocus />
            </div>
            {joinError && <p className="ed-form-error">{joinError}</p>}
            <div className="ed-dialog-actions">
              <button type="button" onClick={() => setPasswordTarget(null)} className="ed-outline-button">Hủy</button>
              <button type="submit" disabled={Boolean(joiningId)} className="ed-primary-button">{joiningId ? "Đang kiểm tra..." : "Vào phòng"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}