import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Check, Shuffle, Sparkles } from 'lucide-react';
import { AVATAR_OPTIONS, GAME_CATALOG } from '../shared/types';
import type { GameType } from '../shared/types';
import { AvatarBadge } from './AvatarBadge';
import { HolidayGarland, ChristmasTreeSvg, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import { sound } from '../utils/sound';

interface ProfileScreenProps {
  initialName: string;
  initialAvatarId: number;
  isEditing?: boolean;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  onCancelEdit?: () => void;
  onSubmit: (name: string, avatarId: number) => void;
}

const SAMPLE_NAMES = [
  'Tuần Lộc Vui',
  'Ông Già Noel',
  'Người Tuyết',
  'Tia Chớp',
  'Cáo Thông Thái',
  'Chuông Vàng',
];

const HERO_ART_URL = '/src/assets/images/santa_reindeer_banner_1797578370811.jpg';
const REINDEER_EMBLEM_URL = '/src/assets/images/noel_reindeer_emblem_1797578371846.jpg';

const SHOWCASE_CATEGORIES: {
  id: 'action' | 'logic' | 'visual';
  label: string;
  ids: GameType[];
}[] = [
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

export function ProfileScreen({
  initialName,
  initialAvatarId,
  isEditing = false,
  snowEnabled,
  onToggleSnow,
  onCancelEdit,
  onSubmit,
}: ProfileScreenProps) {
  const [name, setName] = useState(initialName);
  const [avatarId, setAvatarId] = useState(initialAvatarId);
  const [error, setError] = useState('');
  const [showcaseTab, setShowcaseTab] = useState<'action' | 'logic' | 'visual'>('action');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [emblemImgFailed, setEmblemImgFailed] = useState(false);

  const trimmed = name.trim().replace(/\s+/g, ' ');
  const isValid = trimmed.length >= 2 && trimmed.length <= 16;

  const activeCategory =
    SHOWCASE_CATEGORIES.find((c) => c.id === showcaseTab) ?? SHOWCASE_CATEGORIES[0];
  const showcaseGames = GAME_CATALOG.filter((g) => activeCategory.ids.includes(g.id));

  const handleRandom = () => {
    sound.playClick();
    const pick = SAMPLE_NAMES[Math.floor(Math.random() * SAMPLE_NAMES.length)];
    const suffix = Math.floor(10 + Math.random() * 89);
    const candidate = `${pick.slice(0, 13)} ${suffix}`.slice(0, 16);
    setName(candidate);
    setAvatarId(Math.floor(Math.random() * AVATAR_OPTIONS.length));
    setError('');
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (trimmed.length < 2) {
      setError('Tên cần ít nhất 2 ký tự.');
      sound.playError();
      return;
    }
    if (trimmed.length > 16) {
      setError('Tên tối đa 16 ký tự.');
      sound.playError();
      return;
    }
    sound.playGo();
    onSubmit(trimmed, avatarId);
  };

  return (
    <div className="min-h-screen arena-backdrop flex flex-col relative">
      <header className="border-b border-[#F5C451]/18 bg-[#0A1C13]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 inline-flex items-center gap-2">
            <SantaHatSvg className="w-7 h-7 -mt-0.5 shrink-0" />
            <span>
              Tốc <span className="text-[#F5C451]">Đố</span>
            </span>
          </div>

          <span className="hidden sm:inline text-xs font-medium text-amber-100/75 whitespace-nowrap">
            Lễ hội Giáng Sinh · 18 trò chơi chung seed
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            {isEditing && onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-amber-50 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
              >
                Quay lại sảnh
              </button>
            )}
          </div>
        </div>
        <HolidayGarland />
      </header>

      <main className="relative z-20 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left: Festive Santa & Reindeer Hero Banner + Categorized 18-Game Showcase */}
        <section className="lg:col-span-6 space-y-6">
          {/* Framed 16:9 Holiday Artwork Banner */}
          <div className="relative aspect-[16/9] w-full rounded-3xl overflow-hidden border border-[#F5C451]/30 bg-[#132E21] shadow-2xl">
            {!heroImgFailed ? (
              <img
                src={HERO_ART_URL}
                alt="Ông già Noel cưỡi tuần lộc mang không khí Giáng Sinh ấm áp đến đấu trường Tốc Đố"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#14532D] via-[#132E21] to-[#7F1D1D] flex items-center justify-center">
                <ChristmasTreeSvg className="w-24 h-24" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0A1C13] via-[#0A1C13]/40 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 space-y-1.5">
              <p className="text-xs font-semibold text-[#F5C451] tracking-wide">
                Giáng Sinh ấm áp · Ông già Noel &amp; Tuần lộc đồng hành
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white leading-[1.12] tracking-tight">
                Cùng một đề bài, <span className="text-[#F5C451]">ai nhanh hơn</span> sẽ thắng.
              </h1>
            </div>
          </div>

          <p className="text-sm sm:text-base text-amber-50/85 leading-relaxed max-w-xl">
            Tạo phòng chỉ trong vài giây, cùng thi đấu trên một đề sinh từ chung seed hoặc so tài Đặt Bom 2D theo đội. Hỗ trợ <strong className="text-white font-semibold">Game lẻ</strong> và <strong className="text-[#F5C451] font-semibold">Series 3 màn</strong>.
          </p>

          {/* Interactive Categorized Game Preview */}
          <div className="pt-3 border-t border-[#F5C451]/15 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-amber-100/75 inline-flex items-center gap-1.5">
                <ChristmasTreeSvg className="w-5 h-5 shrink-0" />
                <span>18 trò chơi có sẵn · Đảm bảo giải được 100%</span>
              </p>
              <div className="inline-flex p-1 rounded-xl bg-[#0F261B] border border-[#F5C451]/15 gap-1">
                {SHOWCASE_CATEGORIES.map((cat) => {
                  const active = cat.id === showcaseTab;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        sound.playSelect();
                        setShowcaseTab(cat.id);
                      }}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
              {showcaseGames.map((game) => (
                <div
                  key={game.id}
                  className="flex items-start gap-3 py-1.5"
                >
                  <span
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 bg-[#132E21] border border-[#F5C451]/20"
                    aria-hidden="true"
                  >
                    {game.emoji}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white leading-snug truncate">
                      {game.name}
                    </div>
                    <div className="text-xs text-amber-100/65 leading-snug truncate">
                      {game.sizeLabel}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Single-elevation Warm Pine & Santa Red Profile Card */}
        <section className="lg:col-span-6">
          <form
            onSubmit={handleFormSubmit}
            className="w-full max-w-lg lg:ml-auto rounded-3xl bg-[#132E21] border border-[#F5C451]/25 shadow-2xl overflow-hidden"
          >
            <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
            <div className="p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  <AvatarBadge avatarId={avatarId} size="lg" />
                  <div className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full overflow-hidden border-2 border-[#F5C451] bg-[#0A1C13] shadow">
                    {!emblemImgFailed ? (
                      <img
                        src={REINDEER_EMBLEM_URL}
                        alt="Huy hiệu Tuần Lộc Noel"
                        referrerPolicy="no-referrer"
                        onError={() => setEmblemImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ChristmasTreeSvg className="w-full h-full p-0.5" />
                    )}
                  </div>
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
                    {isEditing ? 'Đổi hồ sơ người chơi' : 'Tham gia đấu trường'}
                  </h2>
                  <p className="text-xs sm:text-sm text-amber-100/70 truncate mt-0.5">
                    {trimmed.length >= 2 ? trimmed : 'Chơi ngay không cần đăng ký'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRandom}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#1A3D2C] hover:bg-[#234F3A] border border-[#F5C451]/25 text-amber-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                title="Chọn tên và avatar ngẫu nhiên"
              >
                <Shuffle className="w-4 h-4 text-[#F5C451]" />
                <span>Ngẫu nhiên</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="player-name-input" className="font-semibold text-amber-50">
                  Tên hiển thị
                </label>
                <span className="font-mono tabular-nums text-xs text-amber-100/65">
                  {trimmed.length}/16
                </span>
              </div>
              <input
                id="player-name-input"
                type="text"
                value={name}
                maxLength={16}
                autoFocus
                placeholder="Nhập tên của bạn (2–16 ký tự)..."
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0F261B] border border-[#F5C451]/25 focus:border-[#F5C451] focus:outline-none focus:ring-2 focus:ring-[#F5C451]/25 text-white placeholder:text-amber-100/40 text-base font-medium transition-colors"
              />
              {error ? (
                <p className="text-xs font-medium text-[#FCA5A5]">{error}</p>
              ) : (
                <p className="text-xs text-amber-100/65">
                  Tên và biểu tượng được lưu tự động cho các lần chơi sau.
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-amber-50">Chọn nhân vật</span>
                <span className="text-xs text-[#F5C451] font-medium">
                  {AVATAR_OPTIONS[avatarId]?.label}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-3">
                {AVATAR_OPTIONS.map((opt) => {
                  const selected = opt.id === avatarId;
                  return (
    <div className="holiday-editorial holiday-profile">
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
            <span className="ed-profile-edition">THE HOLIDAY EDITION</span>
            <SnowToggleButton enabled={snowEnabled} onToggle={onToggleSnow} />
            {isEditing && onCancelEdit && (
              <button type="button" onClick={onCancelEdit} className="ed-outline-button">Quay lại sảnh</button>
            )}
          </div>
        </div>
      </header>

      <main className="ed-profile-main">
        <section className="ed-profile-intro">
          <div className="ed-section-kicker">A LITTLE CHRISTMAS COMPETITION</div>
          <h1 className="ed-profile-title">Sẵn sàng cho<br /><em>một mùa đáng nhớ?</em></h1>
          <p>Chọn tên, chọn nhân vật — rồi gọi hội bạn vào cuộc đua giải đố mùa lễ hội.</p>
          <div className="ed-profile-visual">
            {!heroImgFailed ? (
              <img src={HERO_ART_URL} alt="Khung cảnh ông già Noel và tuần lộc dưới trời tuyết" referrerPolicy="no-referrer" onError={() => setHeroImgFailed(true)} />
            ) : (
              <div className="ed-profile-fallback"><ChristmasTreeSvg className="w-24 h-24" /></div>
            )}
            <div className="ed-profile-visual-shade" />
            <div className="ed-profile-visual-copy">
              <span>CHRISTMAS ARCADE · EST. 2026</span>
              <strong>Think sharp.<br />Play together.</strong>
            </div>
          </div>

          <div className="ed-showcase">
            <div className="ed-showcase-heading">
              <div>
                <div className="ed-section-kicker">PICK YOUR CHALLENGE</div>
                <h2>18 cách để vui hơn</h2>
              </div>
              <span>18 GAMES</span>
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
            <div className="ed-showcase-grid">
              {showcaseGames.map((game) => (
                <div key={game.id} className="ed-showcase-game">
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
            <div className="ed-profile-form-top">
              <div className="ed-section-kicker">{isEditing ? "YOUR PLAYER CARD" : "BEFORE WE BEGIN"}</div>
              <span className="ed-form-step">01 <i /> 01</span>
            </div>

            <div className="ed-profile-person">
              <div className="ed-profile-avatar">
                <AvatarBadge avatarId={avatarId} size="lg" />
                <span className="ed-avatar-season">
                  {!emblemImgFailed ? (
                    <img src={REINDEER_EMBLEM_URL} alt="Huy hiệu tuần lộc" referrerPolicy="no-referrer" onError={() => setEmblemImgFailed(true)} />
                  ) : <ChristmasTreeSvg className="w-6 h-6" />}
                </span>
              </div>
              <div>
                <h2>{isEditing ? "Hồ sơ người chơi" : "Bạn sẽ được gọi là?"}</h2>
                <p>{trimmed.length >= 2 ? trimmed : "Tên hiển thị trong phòng chơi"}</p>
              </div>
            </div>

            <div className="ed-field">
              <div className="ed-field-label-row">
                <label htmlFor="player-name-input">Tên hiển thị</label>
                <span>{trimmed.length}/16</span>
              </div>
              <input
                id="player-name-input"
                type="text"
                value={name}
                maxLength={16}
                autoFocus
                placeholder="Nhập tên của bạn (2–16 ký tự)..."
                onChange={(e) => { setName(e.target.value); if (error) setError(""); }}
              />
              {error ? <p className="ed-form-error">{error}</p> : <p className="ed-field-hint">Tên và nhân vật được lưu tự động cho lần chơi tiếp theo.</p>}
            </div>

            <div className="ed-field">
              <div className="ed-field-label-row">
                <span>Chọn nhân vật</span>
                <strong>{AVATAR_OPTIONS[avatarId]?.label}</strong>
              </div>
              <div className="ed-avatar-grid">
                {AVATAR_OPTIONS.map((opt) => {
                  const selected = opt.id === avatarId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => { sound.playSelect(); setAvatarId(opt.id); }}
                      className={selected ? "ed-avatar-option is-selected" : "ed-avatar-option"}
                      style={{ backgroundColor: opt.bg }}
                      aria-label={\`Chọn nhân vật \${opt.label}\`}
                      aria-pressed={selected}
                    >
                      <span aria-hidden="true">{opt.emoji}</span>
                      {selected && <span className="ed-avatar-check"><Check className="w-3.5 h-3.5" /></span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="button" onClick={handleRandom} className="ed-random-button">
              <Shuffle className="w-4 h-4" /> Chọn ngẫu nhiên tên & nhân vật
            </button>

            <button type="submit" disabled={!isValid} className="ed-primary-button ed-profile-submit">
              <span>{isEditing ? "Lưu hồ sơ" : "Bước vào sảnh Noel"}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
            <p className="ed-profile-legal">Không cần tài khoản. Chỉ cần một cái tên và tinh thần thi đấu đẹp.</p>
          </form>
        </section>
      </main>

      <footer className="ed-footer ed-profile-footer">
        <span>© 2026 TỐC ĐỐ · CHRISTMAS ARCADE</span>
        <span>MAKE THIS SEASON A LITTLE MORE PLAYFUL</span>
      </footer>
    </div>
  );
}