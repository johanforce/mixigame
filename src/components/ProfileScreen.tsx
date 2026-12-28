import { useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, FormEvent } from 'react';
import { ArrowRight, Check, Shuffle, Trash2, Upload } from 'lucide-react';
import { AVATAR_OPTIONS, GAME_CATALOG, normalizeTagName, suggestTagNameFromDisplayName } from '../shared/types';
import type { GameType } from '../shared/types';
import { processAvatarFile } from '../utils/avatarUpload';
import { AvatarBadge } from './AvatarBadge';
import { ChristmasTreeSvg, ColorModeToggleButton, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import type { ColorMode } from './FestiveDecor';
import { sound } from '../utils/sound';

interface ProfileScreenProps {
  initialName: string;
  initialTagName?: string;
  initialAvatarId: number;
  initialAvatarUrl?: string | null;
  isEditing?: boolean;
  snowEnabled: boolean;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onToggleSnow: () => void;
  onCancelEdit?: () => void;
  onSubmit: (name: string, avatarId: number, avatarUrl?: string | null, tagName?: string) => void;
}

const SAMPLE_NAMES = [
  'Mai Vàng',
  'Đào Thắm',
  'Lân Sư Rồng',
  'Bánh Chưng',
  'Lì Xì Đỏ',
  'Trạng Nguyên',
];

const HERO_ART_URL = '/src/assets/images/tet_hero_courtyard_1798276999460.jpg';
const TET_EMBLEM_URL = '/src/assets/images/tet_mai_emblem_1798277002938.jpg';

const SHOWCASE_CATEGORIES: {
  id: 'action' | 'logic' | 'visual';
  label: string;
  ids: GameType[];
}[] = [
  {
    id: 'action',
    label: 'Đối kháng & Tốc độ',
    ids: ['gunbound', 'tankpvp', 'bomber', 'fogmaze3d', 'fogmaze', 'supermind', 'millionaire', 'sprint1024', 'pikachu', 'memory'],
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

export function ProfileScreen({
  initialName,
  initialTagName = '',
  initialAvatarId,
  initialAvatarUrl = null,
  isEditing = false,
  snowEnabled,
  colorMode,
  onToggleColorMode,
  onToggleSnow,
  onCancelEdit,
  onSubmit,
}: ProfileScreenProps) {
  const [name, setName] = useState(initialName);
  const [tagName, setTagName] = useState(normalizeTagName(initialTagName));
  const [tagError, setTagError] = useState('');
  const [avatarId, setAvatarId] = useState(initialAvatarId);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl ?? null);
  const [avatarError, setAvatarError] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState('');
  const [showcaseTab, setShowcaseTab] = useState<'action' | 'logic' | 'visual'>('action');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [emblemImgFailed, setEmblemImgFailed] = useState(false);

  const trimmed = name.trim().replace(/\s+/g, ' ');
  const normalizedTag = normalizeTagName(tagName);
  const isNameValid = trimmed.length >= 2 && trimmed.length <= 50;
  const isTagValid = normalizedTag.length >= 2 && normalizedTag.length <= 24;
  const isValid = isNameValid && isTagValid;

  const activeCategory =
    SHOWCASE_CATEGORIES.find((c) => c.id === showcaseTab) ?? SHOWCASE_CATEGORIES[0];
  const showcaseGames = GAME_CATALOG.filter((g) => activeCategory.ids.includes(g.id));

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    setAvatarError('');
    const result = await processAvatarFile(file);
    setUploadingAvatar(false);
    if (!result.ok) {
      sound.playError();
      setAvatarError(result.error);
      return;
    }
    sound.playSelect();
    setAvatarUrl(result.dataUrl);
  };

  const handleClearAvatar = () => {
    sound.playClick();
    setAvatarUrl(null);
    setAvatarError('');
  };

  const handleRandom = () => {
    sound.playClick();
    const pick = SAMPLE_NAMES[Math.floor(Math.random() * SAMPLE_NAMES.length)];
    const suffix = Math.floor(10 + Math.random() * 89);
    const candidate = `${pick} ${suffix}`.slice(0, 50);
    setName(candidate);
    setTagName(suggestTagNameFromDisplayName(candidate));
    setAvatarId(Math.floor(Math.random() * AVATAR_OPTIONS.length));
    setAvatarUrl(null);
    setAvatarError('');
    setError('');
    setTagError('');
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (trimmed.length < 2) {
      setError('Tên cần ít nhất 2 ký tự.');
      sound.playError();
      return;
    }
    if (trimmed.length > 50) {
      setError('Tên tối đa 50 ký tự.');
      sound.playError();
      return;
    }
    if (normalizedTag.length < 2) {
      setTagError('Tagname cần ít nhất 2 ký tự (chữ không dấu, số, _ . -).');
      sound.playError();
      return;
    }
    if (normalizedTag.length > 24) {
      setTagError('Tagname tối đa 24 ký tự.');
      sound.playError();
      return;
    }
    sound.playGo();
    onSubmit(trimmed, avatarId, avatarUrl, normalizedTag);
  };

  return (
    <div className="holiday-editorial holiday-profile">
      <header className="ed-header">
        <div className="ed-header-inner">
          <div className="ed-brand">
            <span className="ed-brand-mark"><SantaHatSvg className="w-6 h-6" /></span>
            <span className="ed-brand-name">Tốc Đố Xuân</span>
          </div>
          <div className="ed-header-actions">
            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
            {isEditing && onCancelEdit && (
              <button type="button" onClick={onCancelEdit} className="ed-outline-button !px-3 sm:!px-[18px]">
                <span className="hidden sm:inline">Quay lại sảnh</span>
                <span className="sm:hidden">Sảnh</span>
              </button>
            )}
          </div>
        </div>
        <div className="santa-ribbon-strip h-[3px] w-full" aria-hidden="true" />
      </header>

      <main className="ed-profile-main">
        <section className="ed-profile-intro">
          <div className="ed-section-kicker">Tết Nguyên Đán · Hội Xuân</div>
          <h1 className="ed-profile-title">Lập danh tính,<br /><em>khai xuân tranh tài.</em></h1>
          <p>Chọn tên, chọn biểu tượng — rồi rủ bằng hữu bước vào hội xuân giải đố cổ truyền.</p>
          <div className="ed-profile-visual">
            {!heroImgFailed ? (
              <img src={HERO_ART_URL} alt="Khung cảnh sân nhà cổ truyền ngày Tết Nguyên Đán với hoa mai, hoa đào và đèn lồng đỏ" referrerPolicy="no-referrer" onError={() => setHeroImgFailed(true)} />
            ) : (
              <div className="ed-profile-fallback"><ChristmasTreeSvg className="w-24 h-24" /></div>
            )}
            <div className="ed-profile-visual-shade" />
            <div className="ed-profile-visual-copy">
              <span>Tốc Đố Xuân · Cổ truyền</span>
              <strong>Chơi cùng nhau.<br />Khai lộc đầu năm.</strong>
            </div>
          </div>

          <div className="ed-showcase">
            <div className="ed-showcase-heading">
              <div>
                <div className="ed-section-kicker">Chọn thử thách</div>
                <h2>21 trò chơi có sẵn</h2>
              </div>
              <span className="ed-showcase-count">21 trò chơi</span>
            </div>
            <div className="ed-showcase-tabs" role="tablist" aria-label="Phân loại trò chơi">
              {SHOWCASE_CATEGORIES.map((cat) => {
                const active = cat.id === showcaseTab;
                return (
                  <button key={cat.id} type="button" role="tab" aria-selected={active} onClick={() => { sound.playSelect(); setShowcaseTab(cat.id); }} className={active ? "ed-showcase-tab is-active" : "ed-showcase-tab"}>
                    {cat.label}
                  </button>
                );
              })}
            </div>
            <div key={showcaseTab} className="ed-showcase-grid">
              {showcaseGames.map((game, idx) => (
                <div
                  key={game.id}
                  className="ed-showcase-game"
                  style={{ '--m3-stagger': idx } as CSSProperties}
                >
                  <span className="ed-showcase-emoji">{game.emoji}</span>
                  <span className="ed-showcase-game-copy">
                    <strong>{game.name}</strong>
                    <small>{game.sizeLabel}</small>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-profile-form-column">
          <form onSubmit={handleFormSubmit} className="ed-profile-form">
            <div className="ed-profile-person">
              <div className="ed-profile-avatar">
                <AvatarBadge avatarId={avatarId} avatarUrl={avatarUrl} size="lg" />
                <span className="ed-avatar-season">
                  {!emblemImgFailed ? (
                    <img src={TET_EMBLEM_URL} alt="Ấn triện hoa mai vàng" referrerPolicy="no-referrer" onError={() => setEmblemImgFailed(true)} />
                  ) : <ChristmasTreeSvg className="w-6 h-6" />}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <h2>{isEditing ? "Hồ sơ người chơi" : "Bạn sẽ được gọi là?"}</h2>
                <p className="break-words">
                  {trimmed.length >= 2 ? trimmed : "Tên hiển thị trong phòng chơi"}
                  {normalizedTag.length >= 2 && (
                    <span className="ml-1.5 text-xs font-mono font-bold opacity-80">@{normalizedTag}</span>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-3.5 sm:gap-3">
              <div className="ed-field sm:col-span-7">
                <div className="ed-field-label-row">
                  <label htmlFor="player-name-input">Tên hiển thị</label>
                  <span>{trimmed.length}/50</span>
                </div>
                <input
                  id="player-name-input"
                  type="text"
                  value={name}
                  maxLength={50}
                  autoFocus
                  placeholder="Nhập tên của bạn (2–50 ký tự)..."
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError("");
                  }}
                />
                {error && <p className="ed-form-error">{error}</p>}
              </div>

              <div className="ed-field sm:col-span-5">
                <div className="ed-field-label-row">
                  <label htmlFor="player-tag-input">Tagname (cố định)</label>
                  <span>{normalizedTag.length}/24</span>
                </div>
                <div className="relative flex items-center">
                  <span className="pointer-events-none absolute left-3 text-sm font-mono font-bold opacity-60">
                    @
                  </span>
                  <input
                    id="player-tag-input"
                    type="text"
                    value={tagName}
                    maxLength={24}
                    placeholder="vd: tuanloc99"
                    className="!pl-8 font-mono"
                    onChange={(e) => {
                      setTagName(normalizeTagName(e.target.value));
                      if (tagError) setTagError("");
                    }}
                  />
                </div>
                {tagError && <p className="ed-form-error">{tagError}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5">

              <p className="ed-field-hint !m-0">
                
                Dùng <strong>@tagname</strong> để gộp thành tích Hall of Fame dù bạn có đổi tên hiển thị.
              </p>
              {trimmed.length >= 2 && normalizedTag !== suggestTagNameFromDisplayName(trimmed) && (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setTagName(suggestTagNameFromDisplayName(trimmed));
                    setTagError("");
                  }}
                  className="text-xs font-bold underline underline-offset-2 opacity-80 hover:opacity-100 shrink-0"
                >
                  Gợi ý: @{suggestTagNameFromDisplayName(trimmed)}
                </button>
              )}
            </div>

            <div className="ed-field">
              <div className="ed-field-label-row">
                <span>Chọn nhân vật</span>
                <strong>{avatarUrl ? 'Ảnh tải lên' : AVATAR_OPTIONS[avatarId]?.label}</strong>
              </div>
              <div className="ed-avatar-grid">
                {AVATAR_OPTIONS.map((opt) => {
                  const selected = !avatarUrl && opt.id === avatarId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        sound.playSelect();
                        setAvatarId(opt.id);
                        setAvatarUrl(null);
                        setAvatarError('');
                      }}
                      className={selected ? "ed-avatar-option is-selected" : "ed-avatar-option"}
                      style={{ backgroundColor: opt.bg }}
                      aria-label={'Chọn nhân vật ' + opt.label}
                      aria-pressed={selected}
                    >
                      <span aria-hidden="true">{opt.emoji}</span>
                      {selected && <span className="ed-avatar-check"><Check className="w-3.5 h-3.5" /></span>}
                    </button>
                  );
                })}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleAvatarFileChange(e)}
              />
              <div className="flex flex-wrap items-center gap-2 mt-2.5">
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => {
                    sound.playClick();
                    fileInputRef.current?.click();
                  }}
                  className="ed-outline-button flex-1 min-h-[42px] justify-center"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>{uploadingAvatar ? 'Đang xử lý...' : avatarUrl ? 'Đổi ảnh đại diện' : 'Tải ảnh từ máy'}</span>
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={handleClearAvatar}
                    className="ed-outline-button min-h-[42px] px-3.5"
                    aria-label="Xóa ảnh đại diện tùy chỉnh"
                    title="Quay lại nhân vật mặc định"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Xóa ảnh</span>
                  </button>
                )}
              </div>
              {avatarError ? (
                <p className="ed-form-error">{avatarError}</p>
              ) : (
                <p className="ed-field-hint">Hỗ trợ JPG, PNG, WebP, GIF (tối đa 5MB, tự cắt vuông gọn nhẹ).</p>
              )}
            </div>

            <button type="button" onClick={handleRandom} className="ed-random-button">
              <Shuffle className="w-4 h-4" /> Chọn ngẫu nhiên tên & nhân vật
            </button>

            <button type="submit" disabled={!isValid} className="ed-primary-button ed-profile-submit">
              <span>{isEditing ? "Lưu hồ sơ" : "Vào sảnh trò chơi"}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
            <p className="ed-profile-legal">Không cần tài khoản. Chỉ cần một cái tên và tinh thần thi đấu đẹp.</p>
          </form>
        </section>
      </main>

      <footer className="ed-footer">
        <span className="ed-footer-brand">Tốc Đố Xuân · Tết Nguyên Đán</span>
        <span>Chơi cùng bạn bè · Hội xuân cổ truyền</span>
      </footer>
    </div>
  );
}