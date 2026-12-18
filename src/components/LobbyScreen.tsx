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
import { ChristmasTreeSvg, ColorModeToggleButton, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import type { ColorMode } from './FestiveDecor';
import { sound } from '../utils/sound';

interface LobbyScreenProps {
  playerName: string;
  avatarId: number;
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
  onRefresh: () => void;
  onCreateRoom: (payload: {
    roomName: string;
    maxPlayers: number;
    password: string;
  }) => Promise<string | null>;
  onJoinRoom: (roomId: string, password?: string) => Promise<string | null>;
}

type LobbyFilterTab = 'all' | 'waiting' | 'bomber' | 'series';

const HERO_ART_URL = '/assets/christmas/holiday-village.svg';
const REINDEER_EMBLEM_URL = '/src/assets/images/noel_reindeer_emblem_1797578371846.jpg';
const HEARTH_TREE_URL = '/assets/christmas/holiday-tree-square.svg';

export function LobbyScreen({
  playerName,
  avatarId,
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
    <div className="holiday-editorial holiday-lobby">
      <header className="ed-header">
        <div className="ed-header-inner">
          <div className="ed-brand">
            <span className="ed-brand-mark"><SantaHatSvg className="w-7 h-7" /></span>
            <span className="ed-brand-copy">
              <span className="ed-brand-name">Tốc Đố</span>
              <span className="ed-brand-sub">SẢNH TRÒ CHƠI</span>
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
            <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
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
            <div className="ed-eyebrow"><span className="ed-eyebrow-rule" /> SẢNH TRÒ CHƠI · MÙA LỄ HỘI</div>
            <h1 className="ed-hero-title">Gọi hội bạn,<br /><em>mở cuộc vui.</em></h1>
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
              <span>MÙA LỄ HỘI · TỐC ĐỐ</span>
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
          <div className="ed-wordart-row" aria-label="Lời chúc Giáng Sinh">
            <span className="ed-wordart ed-wordart-red">Noel an lành</span>
            <span className="ed-wordart ed-wordart-green">Chơi hết mình</span>
            <span className="ed-wordart ed-wordart-gold">Cùng bạn bè thêm vui</span>
          </div>
        </section>

        <section className="ed-lobby-section">
          <div className="ed-section-heading">
            <div>
              <div className="ed-section-kicker">CÁC PHÒNG ĐANG MỞ</div>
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
                <div className="ed-section-kicker">{rooms.length === 0 ? "SẴN SÀNG ĐÓN BẠN" : "KHÔNG TÌM THẤY PHÒNG"}</div>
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
          <img className="ed-footer-wordmark" src="/assets/christmas/tocdo-wordmark.svg" alt="Tốc Đố — Chơi cùng bạn, đón Noel an lành" />
          <span>THINK SHARP. PLAY TOGETHER.</span>
        </footer>
      </main>

      {createOpen && (
        <div className="ed-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="create-room-title" onClick={() => !creating && setCreateOpen(false)}>
          <form onSubmit={(e) => void handleCreateSubmit(e)} onClick={(e) => e.stopPropagation()} className="ed-dialog">
            <div className="ed-dialog-kicker">THIẾT LẬP PHÒNG</div>
            <div className="ed-dialog-heading">
              <div>
                <span className="ed-section-kicker">PHÒNG MỚI</span>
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