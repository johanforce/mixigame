import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Check, Shuffle } from 'lucide-react';
import { AVATAR_OPTIONS, GAME_CATALOG } from '../shared/types';
import type { GameType } from '../shared/types';
import { AvatarBadge } from './AvatarBadge';
import { ChristmasTreeSvg, ColorModeToggleButton, SantaHatSvg, SnowToggleButton } from './FestiveDecor';
import type { ColorMode } from './FestiveDecor';
import { sound } from '../utils/sound';

interface ProfileScreenProps {
  initialName: string;
  initialAvatarId: number;
  isEditing?: boolean;
  snowEnabled: boolean;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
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

const HERO_ART_URL = '/assets/christmas/holiday-village.svg';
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
  colorMode,
  onToggleColorMode,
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
            <ColorModeToggleButton mode={colorMode} onToggle={onToggleColorMode} />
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

          <div className="ed-wordart-row ed-profile-wordart" aria-label="Thông điệp mùa lễ hội">
            <span className="ed-wordart ed-wordart-red">Giáng Sinh an lành</span>
            <span className="ed-wordart ed-wordart-green">Thử tài nhanh trí</span>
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
                      aria-label={'Chọn nhân vật ' + opt.label}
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
        <img className="ed-footer-wordmark" src="/assets/christmas/tocdo-wordmark.svg" alt="Tốc Đố — Chơi cùng bạn, đón Noel an lành" />
        <span>MAKE THIS SEASON A LITTLE MORE PLAYFUL</span>
      </footer>
    </div>
  );
}