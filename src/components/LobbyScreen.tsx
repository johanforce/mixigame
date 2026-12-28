import { useMemo, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import {
  Edit3,
  FlaskConical,
  Gamepad2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GAME_BY_ID } from '../shared/types';
import type { LobbyRoomSummary } from '../shared/types';
import { AvatarBadge } from './AvatarBadge';
import { ChristmasTreeSvg, ColorModeToggleButton, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import type { ColorMode } from './FestiveDecor';
import { sound } from '../utils/sound';

interface LobbyScreenProps {
  playerName: string;
  tagName?: string;
  avatarId: number;
  avatarUrl?: string | null;
  rooms: LobbyRoomSummary[];
  loading: boolean;
  connected: boolean;
  soundEnabled: boolean;
  snowEnabled: boolean;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onToggleSound: () => void;
  onToggleSnow: () => void;
  onEditProfile: () => void;
  onOpenScienceImport?: () => void;
  onOpenHallOfFame?: () => void;
  onOpenTankzors?: () => void;
  onRefresh: () => void;
  onCreateRoom: (payload: {
    roomName: string;
    maxPlayers: number;
    password: string;
  }) => Promise<string | null>;
  onJoinRoom: (roomId: string, password?: string) => Promise<string | null>;
}

type LobbyFilterTab = 'all' | 'waiting' | 'gunbound' | 'tankpvp' | 'bomber' | 'series';

const HERO_ART_URL = '/src/assets/images/tet_hero_courtyard_1798276999460.jpg';
const TET_EMBLEM_URL = '/src/assets/images/tet_mai_emblem_1798277002938.jpg';
const TET_LANTERN_EMPTY_URL = '/src/assets/images/tet_lantern_hearth_1798277002139.jpg';

export function LobbyScreen({
  playerName,
  tagName,
  avatarId,
  avatarUrl,
  rooms,
  loading,
  connected,
  soundEnabled,
  snowEnabled,
  colorMode,
  onToggleColorMode,
  onToggleSound,
  onToggleSnow,
  onEditProfile,
  onOpenScienceImport,
  onOpenHallOfFame,
  onOpenTankzors,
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
      if (filterTab === 'gunbound' && !r.games.includes('gunbound')) return false;
      if (filterTab === 'tankpvp' && !r.games.includes('tankpvp')) return false;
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
    setRoomName(`Phòng Xuân · ${playerName}`.slice(0, 32));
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
    <div className="holiday-editorial holiday-lobby">
      <header className="ed-header">
        <div className="ed-header-inner">
          <div className="ed-brand">
            <span className="ed-brand-mark"><SantaHatSvg className="w-6 h-6" /></span>
            <span className="ed-brand-name">Tốc Đố Xuân</span>
          </div>

          <div className="ed-header-actions">
            <div className={connected ? "ed-connection is-online" : "ed-connection is-offline"}>
              <span className="ed-status-dot" />
              <span>{connected ? "Đang kết nối" : "Mất kết nối"}</span>
            </div>
            <button type="button" onClick={onEditProfile} className="ed-user-chip" title="Đổi tên, tagname hoặc nhân vật">
              <AvatarBadge avatarId={avatarId} avatarUrl={avatarUrl} size="xs" />
              <span className="truncate max-w-[140px]">{playerName}</span>
              {tagName && (
                <span className="hidden sm:inline text-[11px] font-mono opacity-75">@{tagName}</span>
              )}
              <Edit3 className="w-3.5 h-3.5 shrink-0" />
            </button>
            <div className="hidden md:flex items-center gap-2">
              <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
              <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
              {onOpenHallOfFame && (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onOpenHallOfFame();
                  }}
                  className="ed-icon-button"
                  aria-label="Mở Hall of Fame Siêu Trí Tuệ"
                  title="Hall of Fame"
                >
                  <Trophy className="w-4 h-4" />
                </button>
              )}
              {onOpenScienceImport && (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onOpenScienceImport();
                  }}
                  className="ed-icon-button"
                  aria-label="Nạp câu hỏi Khoa học JSON"
                  title="Nạp câu hỏi Khoa học (JSON)"
                >
                  <FlaskConical className="w-4 h-4" />
                </button>
              )}
            </div>
            <button type="button" onClick={onToggleSound} className="ed-icon-button" aria-label={soundEnabled ? "Tắt âm thanh" : "Bật âm thanh"} title={soundEnabled ? "Tắt âm thanh" : "Bật âm thanh"}>
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button type="button" onClick={openCreateModal} disabled={!connected} className="ed-primary-button ed-header-cta">
              <Plus className="w-4 h-4" />
              <span>Tạo phòng</span>
            </button>
          </div>
        </div>
        <div className="santa-ribbon-strip h-[3px] w-full" aria-hidden="true" />
        {/* Compact secondary utility row for mobile so header never overflows */}
        <div className="md:hidden flex items-center justify-between gap-2 px-3 py-1.5 border-t border-[var(--m3-outline-variant)]/60 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-center gap-1.5 shrink-0">
            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
            {onOpenHallOfFame && (
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenHallOfFame();
                }}
                className="h-9 px-3 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] text-[var(--m3-on-surface)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                aria-label="Mở Hall of Fame Siêu Trí Tuệ"
              >
                <Trophy className="w-3.5 h-3.5 text-[var(--m3-accent-gold)]" />
                <span>BXH Vàng</span>
              </button>
            )}
            {onOpenScienceImport && (
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenScienceImport();
                }}
                className="h-9 px-3 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] text-[var(--m3-on-surface)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                aria-label="Nạp câu hỏi Khoa học JSON"
              >
                <FlaskConical className="w-3.5 h-3.5 text-emerald-500" />
                <span>Nạp JSON</span>
              </button>
            )}
          </div>
          <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--m3-danger)]'}`}>
            <span className="ed-status-dot" />
            <span>{connected ? 'Trực tuyến' : 'Mất kết nối'}</span>
          </span>
        </div>
      </header>

      <main className="ed-main">
        <section className="ed-hero">
          <div className="ed-hero-copy">
            <div className="ed-eyebrow"><span className="ed-eyebrow-rule" /> Tết Nguyên Đán · Hội Xuân Cổ Truyền</div>
            <h1 className="ed-hero-title">Khai xuân sum vầy,<br /><em>mở hội đua tài.</em></h1>
            <p className="ed-hero-description">
              Rủ bạn bè bước vào hội xuân giải đố. Cùng một đề bài, cùng một vạch xuất phát — ai nhanh trí hơn sẽ khai lộc đầu năm trước.
            </p>

            <div className="ed-stats">
              <div className="ed-stat">
                <strong>{rooms.length.toString().padStart(2, "0")}</strong>
                <span>Phòng đang mở</span>
              </div>
              <div className="ed-stat">
                <strong>{waitingCount.toString().padStart(2, "0")}</strong>
                <span>Đang chờ</span>
              </div>
              <div className="ed-stat">
                <strong>21</strong>
                <span>Trò chơi</span>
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
              {onOpenTankzors && (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onOpenTankzors();
                  }}
                  className="ed-outline-button ed-hero-cta"
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>Chơi Tankzors Pro</span>
                </button>
              )}
              <span className="ed-hero-note">Game lẻ · Series 3 màn · Đua thời gian thực</span>
            </div>
          </div>

          <div className="ed-hero-art">
            {!bannerImgFailed ? (
              <img src={HERO_ART_URL} alt="Khung cảnh sân nhà cổ truyền ngày Tết Nguyên Đán với hoa mai, hoa đào, đèn lồng đỏ và bánh chưng" referrerPolicy="no-referrer" onError={() => setBannerImgFailed(true)} />
            ) : (
              <div className="ed-art-fallback"><ChristmasTreeSvg className="w-24 h-24" /></div>
            )}
            <div className="ed-art-shade" />
            <div className="ed-art-caption">
              <span>Tết cổ truyền · Tốc Đố Xuân</span>
              <strong>Đón xuân an khang.<br />Trí tuệ tỏa sáng.</strong>
            </div>
            <div className="ed-art-seal">
              {!emblemImgFailed ? (
                <img src={TET_EMBLEM_URL} alt="Ấn triện hoa mai vàng sơn son thếp vàng" referrerPolicy="no-referrer" onError={() => setEmblemImgFailed(true)} />
              ) : (
                <ChristmasTreeSvg className="w-9 h-9" />
              )}
            </div>
          </div>
        </section>

        <section className="ed-lobby-section">
          <div className="ed-section-heading">
            <div>
              <div className="ed-section-kicker">Phòng đang mở</div>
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
                { id: "gunbound", label: "Gunbound" },
                { id: "tankpvp", label: "Tank PvP" },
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
                  <img src={TET_LANTERN_EMPTY_URL} alt="Đèn lồng đỏ, cành hoa mai và ấm trà trên giấy dó" referrerPolicy="no-referrer" onError={() => setHearthImgFailed(true)} />
                ) : (
                  <div className="ed-art-fallback"><ChristmasTreeSvg className="w-20 h-20" /></div>
                )}
              </div>
              <div className="ed-empty-copy">
                <div className="ed-section-kicker">{rooms.length === 0 ? "Sẵn sàng đón bạn" : "Không tìm thấy phòng"}</div>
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
            <div key={filterTab} className="ed-room-grid">
              {filteredRooms.map((room, idx) => {
                const isWaiting = room.status === "waiting";
                const isFull = room.playerCount >= room.maxPlayers;
                const canJoin = isWaiting && !isFull && connected;
                const isJoining = joiningId === room.id;
                const gameText = room.games.length === 0
                  ? "Chưa chọn trò"
                  : room.games.map((g) => GAME_BY_ID[g]?.shortName ?? g).join(" · ");
                return (
                  <article
                    key={room.id}
                    className={canJoin ? "ed-room-card is-joinable" : "ed-room-card is-unavailable"}
                    style={{ '--m3-stagger': Math.min(idx, 10) } as CSSProperties}
                  >
                    <div className="ed-room-card-top">
                      <span className={isWaiting ? "ed-room-status is-waiting" : "ed-room-status is-playing"}>
                        <span className="ed-status-dot" />
                        {isWaiting ? "Đang chờ" : "Đang chơi"}
                      </span>
                      <span className="ed-room-code">#{room.id}</span>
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
                        <span className={room.mode === "series" ? "ed-mode-tag is-series" : "ed-mode-tag"}>{room.mode === "series" ? "Series · 3 màn" : "Game lẻ"}</span>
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
          <span className="ed-footer-brand">Tốc Đố Xuân · Tết Nguyên Đán Cổ Truyền</span>
          <span>Chơi cùng bạn bè · 21 trò chơi chung seed</span>
        </footer>
      </main>

      {createOpen && (
        <div className="ed-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="create-room-title" onClick={() => !creating && setCreateOpen(false)}>
          <form onSubmit={(e) => void handleCreateSubmit(e)} onClick={(e) => e.stopPropagation()} className="ed-dialog">
            <div className="ed-dialog-heading">
              <div>
                <span className="ed-section-kicker">Thiết lập phòng</span>
                <h2 id="create-room-title">Tạo phòng mới</h2>
                <p>Mời bạn bè cùng tham gia một ván đấu.</p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} disabled={creating} className="ed-dialog-close" aria-label="Đóng">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="ed-field">
              <label htmlFor="create-room-name">Tên phòng</label>
              <input id="create-room-name" type="text" maxLength={32} value={roomName} onChange={(e) => { setRoomName(e.target.value); setCreateError(""); }} placeholder="Ví dụ: Hội xuân của nhóm mình" autoFocus />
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
                <span className="ed-section-kicker">Phòng có mật khẩu</span>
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