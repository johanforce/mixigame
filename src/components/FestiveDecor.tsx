import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { Moon, Snowflake, Sun } from 'lucide-react';

interface SnowfallOverlayProps {
  enabled: boolean;
  subtle?: boolean;
}

/**
 * Non-interactive, GPU-composited Christmas snowfall overlay featuring
 * crisp 6-point crystal snowflakes and warm golden sparks.
 */
export function SnowfallOverlay({ enabled, subtle = false }: SnowfallOverlayProps) {
  const flakes = useMemo(() => {
    const count = subtle ? 14 : 26;
    return Array.from({ length: count }, (_, i) => {
      const left = ((i * 37) % 97) + 1.5;
      const isCrystal = i % 3 === 0;
      const isWarmGlint = i % 7 === 0;
      const size = isCrystal ? (i % 2 === 0 ? 15 : 12) : i % 4 === 0 ? 5.5 : 3.5;
      const duration = (9.5 + (i % 6) * 2.1).toFixed(1);
      const delay = (-((i * 1.45) % 12)).toFixed(2);
      const drift = `${(i % 2 === 0 ? 1 : -1) * (16 + (i % 4) * 10)}px`;
      const baseOpacity = subtle ? (isCrystal ? 0.28 : 0.2) : isCrystal ? 0.72 : 0.5;
      return {
        id: i,
        left: `${left.toFixed(1)}%`,
        isCrystal,
        isWarmGlint,
        size,
        duration: `${duration}s`,
        delay: `${delay}s`,
        drift,
        opacity: baseOpacity,
      };
    });
  }, [subtle]);

  if (!enabled) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden z-10"
      aria-hidden="true"
    >
      {flakes.map((f) =>
        f.isCrystal ? (
          <svg
            key={f.id}
            viewBox="0 0 24 24"
            className="animate-snowfall absolute -top-6 text-[#FFFDF7] drop-shadow-[0_0_4px_rgba(245,196,81,0.35)]"
            style={
              {
                left: f.left,
                width: f.size,
                height: f.size,
                '--snow-duration': f.duration,
                '--snow-delay': f.delay,
                '--snow-drift': f.drift,
                '--snow-opacity': f.opacity,
              } as CSSProperties
            }
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <path d="M12 2v20M3.34 7l17.32 10M20.66 7L3.34 17" />
            <path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5M4.5 10.5L7.5 9.5 6.5 6.5M19.5 13.5l-3 1 1 3" />
          </svg>
        ) : (
          <span
            key={f.id}
            className={`animate-snowfall absolute -top-4 rounded-full ${
              f.isWarmGlint
                ? 'bg-[#F5C451] shadow-[0_0_8px_rgba(245,196,81,0.7)]'
                : 'bg-[#FFFDF7] shadow-[0_0_6px_rgba(255,255,255,0.45)]'
            }`}
            style={
              {
                left: f.left,
                width: f.size,
                height: f.size,
                '--snow-duration': f.duration,
                '--snow-delay': f.delay,
                '--snow-drift': f.drift,
                '--snow-opacity': f.opacity,
              } as CSSProperties
            }
          />
        ),
      )}
    </div>
  );
}

/**
 * Festive evergreen pine garland with red holly berries & warm glowing bulbs.
 */
export function HolidayGarland() {
  const bulbs = useMemo(() => {
    const colors = ['#D92B3A', '#F5C451', '#22C55E', '#FFF3C4', '#D92B3A', '#F5C451'];
    return Array.from({ length: 20 }, (_, i) => ({
      x: 24 + i * 50,
      y: i % 2 === 0 ? 9 : 6,
      color: colors[i % colors.length],
      delay: `${((i * 0.32) % 2.2).toFixed(2)}s`,
      duration: `${(2.2 + (i % 3) * 0.45).toFixed(1)}s`,
    }));
  }, []);

  return (
    <div
      className="pointer-events-none w-full h-3.5 overflow-hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1000 16"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        {/* Evergreen vine strand */}
        <path
          d="M0,3 Q25,11 50,3 T100,3 T150,3 T200,3 T250,3 T300,3 T350,3 T400,3 T450,3 T500,3 T550,3 T600,3 T650,3 T700,3 T750,3 T800,3 T850,3 T900,3 T950,3 T1000,3"
          fill="none"
          stroke="#1E6B43"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M0,3 Q25,11 50,3 T100,3 T150,3 T200,3 T250,3 T300,3 T350,3 T400,3 T450,3 T500,3 T550,3 T600,3 T650,3 T700,3 T750,3 T800,3 T850,3 T900,3 T950,3 T1000,3"
          fill="none"
          stroke="rgba(245, 196, 81, 0.35)"
          strokeWidth="0.9"
        />
        {bulbs.map((b, idx) => (
          <g key={idx}>
            <circle cx={b.x} cy={b.y} r="4.5" fill={b.color} opacity="0.24" />
            <circle
              cx={b.x}
              cy={b.y}
              r="2.8"
              fill={b.color}
              className="animate-twinkle"
              style={
                {
                  transformOrigin: `${b.x}px ${b.y}px`,
                  '--twinkle-delay': b.delay,
                  '--twinkle-duration': b.duration,
                } as CSSProperties
              }
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Illustrated mini Christmas Tree SVG with golden star, crimson ornaments & gifts.
 */
export function ChristmasTreeSvg({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {/* Trunk */}
      <rect x="27" y="49" width="10" height="9" rx="2" fill="#78350F" />
      {/* Tree tiers */}
      <polygon points="32,12 14,32 50,32" fill="#15803D" />
      <polygon points="32,22 11,42 53,42" fill="#166534" />
      <polygon points="32,32 9,51 55,51" fill="#14532D" />
      {/* Golden Star */}
      <polygon
        points="32,3 34.4,8.6 40.5,9.1 35.8,13.1 37.3,19 32,15.8 26.7,19 28.2,13.1 23.5,9.1 29.6,8.6"
        fill="#F5C451"
      />
      {/* Red & Gold ornaments */}
      <circle cx="27" cy="28" r="2.6" fill="#D92B3A" />
      <circle cx="37" cy="25" r="2.2" fill="#F5C451" />
      <circle cx="23" cy="39" r="2.7" fill="#F5C451" />
      <circle cx="34" cy="37" r="2.8" fill="#D92B3A" />
      <circle cx="42" cy="40" r="2.3" fill="#FFFDF7" />
      <circle cx="20" cy="47" r="2.8" fill="#D92B3A" />
      <circle cx="31" cy="46" r="2.5" fill="#F5C451" />
      <circle cx="44" cy="47" r="2.7" fill="#D92B3A" />
      {/* Tiny red gift box under tree */}
      <rect x="44" y="51" width="10" height="8" rx="1.5" fill="#D92B3A" />
      <rect x="48" y="51" width="2" height="8" fill="#F5C451" />
      <rect x="44" y="54" width="10" height="2" fill="#F5C451" />
    </svg>
  );
}

/**
 * Illustrated mini Santa Hat badge accent for headers or cards.
 */
export function SantaHatSvg({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <path d="M7 27 C9 12, 22 6, 33 11 L28 27 Z" fill="#D92B3A" />
      <rect x="5" y="25" width="26" height="7" rx="3.5" fill="#FFFDF7" />
      <circle cx="34" cy="12" r="4" fill="#FFFDF7" />
    </svg>
  );
}

interface SnowToggleButtonProps {
  enabled: boolean;
  onToggle: () => void;
}

export function SnowToggleButton({ enabled, onToggle }: SnowToggleButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={enabled}
      aria-label={enabled ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
      title={enabled ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
      className={`w-11 h-11 rounded-xl inline-flex items-center justify-center transition-colors shrink-0 ${
        enabled
          ? 'text-[#F5C451] bg-[#D92B3A]/20 hover:bg-[#D92B3A]/30 border border-[#F5C451]/30'
          : 'text-emerald-100/50 hover:text-white hover:bg-white/10'
      }`}
    >
      <Snowflake className="w-5 h-5" />
    </button>
  );
}


export type ColorMode = 'dark' | 'light';

interface ColorModeToggleButtonProps {
  mode: ColorMode;
  onToggle: () => void;
}

export function ColorModeToggleButton({ mode, onToggle }: ColorModeToggleButtonProps) {
  const nextModeLabel = mode === 'dark' ? 'Bật giao diện sáng' : 'Bật giao diện tối';
  return (
    <button
      type="button"
      className="theme-mode-button"
      onClick={onToggle}
      aria-label={nextModeLabel}
      title={nextModeLabel}
      aria-pressed={mode === 'light'}
    >
      {mode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      <span>{mode === 'dark' ? 'Sáng' : 'Tối'}</span>
    </button>
  );
}
