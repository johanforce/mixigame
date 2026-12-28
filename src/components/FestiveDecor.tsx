import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { Flower2, Moon, Sun } from 'lucide-react';

interface SnowfallOverlayProps {
  enabled: boolean;
  subtle?: boolean;
}

/**
 * Non-interactive, GPU-composited traditional Tết falling petals overlay
 * featuring golden hoa mai apricot blossoms, soft pink hoa dao peach petals,
 * and warm gilded flecks drifting gently across the screen.
 */
export function SnowfallOverlay({ enabled, subtle = false }: SnowfallOverlayProps) {
  const petals = useMemo(() => {
    const count = subtle ? 12 : 22;
    return Array.from({ length: count }, (_, i) => {
      const left = ((i * 41) % 96) + 2;
      const isMaiFlower = i % 5 === 0;
      const isDaoPetal = i % 3 === 1 && !isMaiFlower;
      const isGoldSpark = i % 6 === 0 && !isMaiFlower;
      const size = isMaiFlower ? (i % 2 === 0 ? 15 : 13) : isDaoPetal ? 10 : isGoldSpark ? 4.5 : 8;
      const duration = (11 + (i % 6) * 2.2).toFixed(1);
      const delay = (-((i * 1.65) % 14)).toFixed(2);
      const drift = `${(i % 2 === 0 ? 1 : -1) * (20 + (i % 4) * 12)}px`;
      const baseOpacity = subtle ? (isMaiFlower ? 0.34 : 0.24) : isMaiFlower ? 0.8 : 0.65;
      return {
        id: i,
        left: `${left.toFixed(1)}%`,
        isMaiFlower,
        isDaoPetal,
        isGoldSpark,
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
      {petals.map((p) =>
        p.isMaiFlower ? (
          <svg
            key={p.id}
            viewBox="0 0 24 24"
            className="animate-snowfall absolute -top-6 drop-shadow-[0_1px_2px_rgba(120,62,10,0.22)]"
            style={
              {
                left: p.left,
                width: p.size,
                height: p.size,
                '--snow-duration': p.duration,
                '--snow-delay': p.delay,
                '--snow-drift': p.drift,
                '--snow-opacity': p.opacity,
              } as CSSProperties
            }
          >
            {/* 5-petal golden Hoa Mai */}
            <g fill="#EBB434" stroke="#B67C13" strokeWidth="0.6">
              <circle cx="12" cy="6.2" r="4" />
              <circle cx="17.5" cy="10.2" r="4" />
              <circle cx="15.4" cy="16.7" r="4" />
              <circle cx="8.6" cy="16.7" r="4" />
              <circle cx="6.5" cy="10.2" r="4" />
            </g>
            <circle cx="12" cy="12" r="2.2" fill="#A61C24" />
          </svg>
        ) : p.isGoldSpark ? (
          <span
            key={p.id}
            className="animate-snowfall absolute -top-4 rounded-full bg-[#E5B44B]"
            style={
              {
                left: p.left,
                width: p.size,
                height: p.size,
                boxShadow: '0 0 6px rgba(229, 180, 75, 0.55)',
                '--snow-duration': p.duration,
                '--snow-delay': p.delay,
                '--snow-drift': p.drift,
                '--snow-opacity': p.opacity,
              } as CSSProperties
            }
          />
        ) : (
          <svg
            key={p.id}
            viewBox="0 0 16 16"
            className="animate-snowfall absolute -top-5"
            style={
              {
                left: p.left,
                width: p.size,
                height: p.size,
                '--snow-duration': p.duration,
                '--snow-delay': p.delay,
                '--snow-drift': p.drift,
                '--snow-opacity': p.opacity,
              } as CSSProperties
            }
          >
            <path
              d="M8 1.5C11.8 3.2 13.4 7.6 10.6 12.2C9.6 13.8 8.4 14.4 8 14.6C7.6 14.4 6.4 13.8 5.4 12.2C2.6 7.6 4.2 3.2 8 1.5Z"
              fill={p.isDaoPetal ? '#E58A93' : '#F2C54C'}
            />
          </svg>
        ),
      )}
    </div>
  );
}

/**
 * Festive traditional crimson lantern & golden mai blossom garland.
 */
export function HolidayGarland() {
  const nodes = useMemo(() => {
    return Array.from({ length: 16 }, (_, i) => ({
      x: 34 + i * 62,
      y: i % 2 === 0 ? 10 : 6,
      isLantern: i % 2 === 0,
      delay: `${((i * 0.34) % 2.4).toFixed(2)}s`,
      duration: `${(2.6 + (i % 3) * 0.5).toFixed(1)}s`,
    }));
  }, []);

  return (
    <div
      className="pointer-events-none w-full h-4 overflow-hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1000 18"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        <path
          d="M0,3 Q31,11 62,3 T124,3 T186,3 T248,3 T310,3 T372,3 T434,3 T496,3 T558,3 T620,3 T682,3 T744,3 T806,3 T868,3 T930,3 T1000,3"
          fill="none"
          stroke="#9E6E14"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {nodes.map((n, idx) =>
          n.isLantern ? (
            <g
              key={idx}
              className="animate-twinkle"
              style={
                {
                  transformOrigin: `${n.x}px ${n.y}px`,
                  '--twinkle-delay': n.delay,
                  '--twinkle-duration': n.duration,
                } as CSSProperties
              }
            >
              <line x1={n.x} y1={n.y - 3} x2={n.x} y2={n.y + 7} stroke="#C9972C" strokeWidth="1" />
              <ellipse cx={n.x} cy={n.y + 2} rx="4" ry="3.2" fill="#A61C24" />
              <rect x={n.x - 2} y={n.y - 1.5} width="4" height="1" fill="#E5B44B" />
              <rect x={n.x - 2} y={n.y + 4.5} width="4" height="1" fill="#E5B44B" />
            </g>
          ) : (
            <circle
              key={idx}
              cx={n.x}
              cy={n.y + 1}
              r="2.4"
              fill="#E5B44B"
              className="animate-twinkle"
              style={
                {
                  transformOrigin: `${n.x}px ${n.y + 1}px`,
                  '--twinkle-delay': n.delay,
                  '--twinkle-duration': n.duration,
                } as CSSProperties
              }
            />
          ),
        )}
      </svg>
    </div>
  );
}

/**
 * Illustrated golden Hoa Mai apricot blossom branch (traditional Vietnamese Tet symbol).
 */
export function ChristmasTreeSvg({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {/* Curved dark branch */}
      <path
        d="M8 54 C18 44, 28 34, 44 20 C49 15, 54 11, 58 8"
        fill="none"
        stroke="#5C3A21"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M24 38 C22 28, 25 20, 29 14"
        fill="none"
        stroke="#5C3A21"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M36 28 C44 30, 50 34, 54 39"
        fill="none"
        stroke="#5C3A21"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Young jade leaves */}
      <ellipse cx="48" cy="14" rx="5.5" ry="2.5" transform="rotate(-35 48 14)" fill="#2E7D4F" />
      <ellipse cx="18" cy="46" rx="5" ry="2.3" transform="rotate(28 18 46)" fill="#2E7D4F" />
      {/* Large golden flower */}
      <g transform="translate(29, 17)">
        <circle cx="0" cy="-6" r="4.8" fill="#F0BE3F" />
        <circle cx="5.7" cy="-1.9" r="4.8" fill="#EBB434" />
        <circle cx="3.5" cy="4.9" r="4.8" fill="#F0BE3F" />
        <circle cx="-3.5" cy="4.9" r="4.8" fill="#EBB434" />
        <circle cx="-5.7" cy="-1.9" r="4.8" fill="#F0BE3F" />
        <circle cx="0" cy="0" r="2.6" fill="#A61C24" />
      </g>
      {/* Medium golden flower */}
      <g transform="translate(46, 33) scale(0.82)">
        <circle cx="0" cy="-6" r="4.8" fill="#F2C854" />
        <circle cx="5.7" cy="-1.9" r="4.8" fill="#EBB434" />
        <circle cx="3.5" cy="4.9" r="4.8" fill="#F2C854" />
        <circle cx="-3.5" cy="4.9" r="4.8" fill="#EBB434" />
        <circle cx="-5.7" cy="-1.9" r="4.8" fill="#F2C854" />
        <circle cx="0" cy="0" r="2.5" fill="#A61C24" />
      </g>
      {/* Small blossom */}
      <g transform="translate(19, 32) scale(0.68)">
        <circle cx="0" cy="-6" r="4.8" fill="#F0BE3F" />
        <circle cx="5.7" cy="-1.9" r="4.8" fill="#E5AE2A" />
        <circle cx="3.5" cy="4.9" r="4.8" fill="#F0BE3F" />
        <circle cx="-3.5" cy="4.9" r="4.8" fill="#E5AE2A" />
        <circle cx="-5.7" cy="-1.9" r="4.8" fill="#F0BE3F" />
        <circle cx="0" cy="0" r="2.5" fill="#A61C24" />
      </g>
      {/* Tiny crimson lucky bud */}
      <circle cx="54" cy="41" r="2.4" fill="#B22229" />
      <circle cx="57" cy="9" r="2.2" fill="#EBB434" />
    </svg>
  );
}

/**
 * Illustrated traditional Vietnamese crimson silk lantern (Đèn lồng Tết) with antique gold trim & tassel.
 */
export function SantaHatSvg({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      {/* Hanging cord */}
      <line x1="20" y1="2" x2="20" y2="7" stroke="#9E6E14" strokeWidth="2" strokeLinecap="round" />
      {/* Gold top cap */}
      <rect x="14" y="6.5" width="12" height="3.2" rx="1.2" fill="#D9A434" />
      {/* Vermilion silk lantern body */}
      <ellipse cx="20" cy="18.5" rx="11" ry="9.5" fill="#A61C24" />
      {/* Subtle gold rib arcs */}
      <ellipse cx="20" cy="18.5" rx="6" ry="9.2" fill="none" stroke="#E5B44B" strokeWidth="0.9" opacity="0.72" />
      <line x1="20" y1="9.2" x2="20" y2="27.8" stroke="#E5B44B" strokeWidth="0.9" opacity="0.72" />
      {/* Center diamond emblem */}
      <polygon points="20,14.5 23.2,18.5 20,22.5 16.8,18.5" fill="#E5B44B" />
      {/* Gold bottom cap */}
      <rect x="14.5" y="27.2" width="11" height="2.8" rx="1" fill="#D9A434" />
      {/* Silk tassel */}
      <line x1="20" y1="30" x2="20" y2="37.5" stroke="#B22229" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="17.8" y1="31.5" x2="17" y2="36.8" stroke="#D9A434" strokeWidth="1.2" strokeLinecap="round" />
      <line x1="22.2" y1="31.5" x2="23" y2="36.8" stroke="#D9A434" strokeWidth="1.2" strokeLinecap="round" />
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
      aria-label={enabled ? 'Tắt hiệu ứng hoa mai rơi' : 'Bật hiệu ứng hoa mai rơi'}
      title={enabled ? 'Tắt hiệu ứng hoa mai rơi' : 'Bật hiệu ứng hoa mai rơi'}
      className={enabled ? 'm3-icon-btn is-active' : 'm3-icon-btn'}
    >
      <Flower2 className="w-[18px] h-[18px]" />
    </button>
  );
}

export type ColorMode = 'dark' | 'light';

interface ColorModeToggleButtonProps {
  mode: ColorMode;
  onToggle: () => void;
}

export function ColorModeToggleButton({ mode, onToggle }: ColorModeToggleButtonProps) {
  const nextModeLabel = mode === 'dark' ? 'Bật giao diện giấy dó sáng' : 'Bật giao diện sơn mài tối';
  return (
    <button
      type="button"
      className="theme-mode-button"
      onClick={onToggle}
      aria-label={nextModeLabel}
      title={nextModeLabel}
      aria-pressed={mode === 'light'}
    >
      {mode === 'dark' ? <Sun className="w-[17px] h-[17px]" /> : <Moon className="w-[17px] h-[17px]" />}
      <span>{mode === 'dark' ? 'Sáng' : 'Tối'}</span>
    </button>
  );
}
