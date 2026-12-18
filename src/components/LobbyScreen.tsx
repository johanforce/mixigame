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
import { ChristmasTreeSvg, HolidayGarland, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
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
                <article
                  key={room.id}
                  className={`rounded-3xl bg-[#132E21] border border-[#F5C451]/20 p-5 sm:p-6 flex flex-col justify-between gap-4 transition-colors ${
                    canJoin ? 'hover:border-[#F5C451]/55 hover:bg-[#1A3D2C]' : 'opacity-75'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-bold text-white leading-snug truncate flex items-center gap-2">
                          <span className="truncate">{room.name}</span>
                          {room.hasPassword && (
                            <Lock
                              className="w-4 h-4 text-[#F5C451] shrink-0"
                              aria-label="Phòng có mật khẩu"
                            />
                          )}
                        </h3>
                        <div className="mt-1 text-xs text-amber-100/70 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>Chủ phòng: {room.hostName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-amber-100/90">#{room.id}</span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className={`text-xs font-bold ${statusColor}`}>{statusText}</div>
                        <div className="mt-1 inline-flex items-center gap-1 font-mono tabular-nums text-sm font-semibold text-white">
                          <Users className="w-3.5 h-3.5 text-[#F5C451]/80" />
                          <span>
                            {room.playerCount}/{room.maxPlayers}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[#F5C451]/12 text-xs text-amber-50/85 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span
                        className={`font-semibold ${
                          room.mode === 'series' ? 'text-[#FB7185]' : 'text-[#F5C451]'
                        }`}
                      >
                        {room.mode === 'series' ? 'Series (3 màn)' : 'Game lẻ'}
                      </span>
                      <span aria-hidden="true" className="text-amber-100/40">
                        ·
                      </span>
                      <span className="truncate max-w-full">{gameText}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      disabled={!canJoin || isJoining}
                      onClick={() => void handleRoomClick(room)}
                      className={`min-h-[44px] px-5 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                        canJoin
                          ? 'bg-[#D92B3A] hover:bg-[#B91C2B] text-white border border-[#F5C451]/40 shadow-sm'
                          : 'bg-[#0F261B] text-amber-100/40 border border-amber-100/10'
                      }`}
                    >
                      {isJoining
                        ? 'Đang vào...'
                        : !isWaiting
                          ? 'Đang chơi'
                          : isFull
                            ? 'Phòng đã đầy'
                            : room.hasPassword
                              ? 'Nhập mật khẩu'
                              : 'Vào phòng'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal: Tạo phòng mới */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#05100B]/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-room-title"
          onClick={() => !creating && setCreateOpen(false)}
        >
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#132E21] border border-[#F5C451]/30 shadow-2xl overflow-hidden"
          >
            <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
            <div className="p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h2 id="create-room-title" className="font-display text-xl font-bold text-white inline-flex items-center gap-2">
                <ChristmasTreeSvg className="w-6 h-6" />
                <span>Tạo phòng mới</span>
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-amber-100/60 hover:text-white hover:bg-white/10"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label htmlFor="create-room-name" className="block text-sm font-semibold text-amber-50">
                Tên phòng
              </label>
              <input
                id="create-room-name"
                type="text"
                maxLength={32}
                value={roomName}
                onChange={(e) => {
                  setRoomName(e.target.value);
                  setCreateError('');
                }}
                placeholder="Ví dụ: Đêm Noel ấm áp"
                autoFocus
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#0F261B] border border-[#F5C451]/25 focus:border-[#F5C451] focus:outline-none text-white placeholder:text-amber-100/40 text-sm"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-amber-50">Số người tối đa</span>
                <span className="font-mono tabular-nums font-bold text-[#F5C451]">
                  {maxPlayers} người
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { n: 2, label: 'Solo · 2' },
                  { n: 4, label: 'Nhóm · 4' },
                  { n: 8, label: 'Đại tiệc · 8' },
                ].map((preset) => (
                  <button
                    key={preset.n}
                    type="button"
                    onClick={() => {
                      sound.playSelect();
                      setMaxPlayers(preset.n);
                    }}
                    className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      maxPlayers === preset.n
                        ? 'bg-[#1A3D2C] border border-[#F5C451] text-[#F5C451]'
                        : 'bg-[#0F261B] border border-amber-100/10 text-amber-100/75 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      sound.playSelect();
                      setMaxPlayers(n);
                    }}
                    className={`min-h-[42px] rounded-xl font-mono tabular-nums text-sm font-bold transition-colors ${
                      maxPlayers === n
                        ? 'bg-[#D92B3A] text-white border border-[#F5C451]/60'
                        : 'bg-[#0F261B] text-amber-100/75 hover:bg-[#1A3D2C]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="create-room-pass" className="block text-sm font-semibold text-amber-50">
                Mật khẩu <span className="font-normal text-amber-100/60">(tùy chọn)</span>
              </label>
              <input
                id="create-room-pass"
                type="password"
                maxLength={24}
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder="Để trống nếu muốn mở công khai"
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#0F261B] border border-[#F5C451]/25 focus:border-[#F5C451] focus:outline-none text-white placeholder:text-amber-100/40 text-sm"
              />
            </div>

            {createError && <p className="text-xs font-medium text-[#FCA5A5]">{createError}</p>}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
                className="min-h-[44px] px-5 rounded-xl bg-[#1A3D2C] hover:bg-[#234F3A] text-amber-50 text-sm font-semibold whitespace-nowrap"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[44px] px-6 rounded-xl bg-[#F5C451] hover:bg-[#E5B038] text-[#0A1C13] text-sm font-bold whitespace-nowrap disabled:opacity-60"
              >
                {creating ? 'Đang tạo...' : 'Tạo phòng'}
              </button>
            </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Nhập mật khẩu phòng */}
      {passwordTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#05100B]/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="join-pass-title"
          onClick={() => !joiningId && setPasswordTarget(null)}
        >
          <form
            onSubmit={(e) => void handleJoinWithPassword(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#132E21] border border-[#F5C451]/30 shadow-2xl overflow-hidden"
          >
            <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
            <div className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 id="join-pass-title" className="font-display text-lg font-bold text-white truncate">
                  {passwordTarget.name}
                </h2>
                <p className="text-xs text-amber-100/65">Phòng yêu cầu mật khẩu</p>
              </div>
              <button
                type="button"
                onClick={() => setPasswordTarget(null)}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-amber-100/60 hover:text-white hover:bg-white/10"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              type="password"
              value={joinPassword}
              onChange={(e) => {
                setJoinPassword(e.target.value);
                setJoinError('');
              }}
              placeholder="Nhập mật khẩu..."
              autoFocus
              className="w-full min-h-[46px] px-4 rounded-2xl bg-[#0F261B] border border-[#F5C451]/25 focus:border-[#F5C451] focus:outline-none text-white placeholder:text-amber-100/40 text-sm"
            />
            {joinError && <p className="text-xs font-medium text-[#FCA5A5]">{joinError}</p>}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPasswordTarget(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[#1A3D2C] hover:bg-[#234F3A] text-amber-50 text-sm font-semibold whitespace-nowrap"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={Boolean(joiningId)}
                className="min-h-[44px] px-5 rounded-xl bg-[#D92B3A] hover:bg-[#B91C2B] text-white text-sm font-bold whitespace-nowrap disabled:opacity-60"
              >
                {joiningId ? 'Đang kiểm tra...' : 'Vào phòng'}
              </button>
            </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
