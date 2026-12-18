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
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        sound.playSelect();
                        setAvatarId(opt.id);
                      }}
                      className={`relative min-h-[60px] rounded-2xl flex items-center justify-center text-3xl transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                        selected
                          ? 'scale-[1.04] ring-2 ring-[#F5C451] ring-offset-2 ring-offset-[#132E21] shadow-lg'
                          : 'opacity-80 hover:opacity-100 hover:scale-[1.02]'
                      }`}
                      style={{ backgroundColor: opt.bg }}
                      aria-label={`Chọn nhân vật ${opt.label}`}
                      aria-pressed={selected}
                    >
                      <span aria-hidden="true">{opt.emoji}</span>
                      {selected && (
                        <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#D92B3A] border border-[#F5C451] text-white flex items-center justify-center shadow">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={!isValid}
              className="w-full min-h-[52px] px-6 rounded-2xl bg-[#D92B3A] hover:bg-[#B91C2B] active:scale-[0.99] disabled:bg-[#1A3D2C] disabled:text-amber-100/40 disabled:border-transparent border border-[#F5C451]/45 text-white font-display font-bold text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-[#D92B3A]/25 transition-all whitespace-nowrap"
            >
              {isEditing ? (
                <>
                  <Sparkles className="w-5 h-5 text-[#F5C451]" />
                  <span>Lưu thay đổi</span>
                </>
              ) : (
                <>
                  <span>Vào sảnh Giáng Sinh</span>
                  <ArrowRight className="w-5 h-5 text-[#F5C451]" />
                </>
              )}
            </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
