import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Direction } from './tankzors/types';

export interface TankMobaJoystickProps {
  size?: number;
  disabled?: boolean;
  onChange: (dir: Direction | null, turnOnly: boolean) => void;
  className?: string;
}

const DIR_ANGLES: Record<Direction, number> = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

// Deliberately firmer tuning so mobile steering feels weighted and avoids overshooting tiles
const DEADZONE_RATIO = 0.22;
const MOVE_ENTER_RATIO = 0.48;
const MOVE_EXIT_RATIO = 0.39;
const DIAGONAL_HYSTERESIS_DEG = 16;

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function snapToCardinalWithHysteresis(
  dx: number,
  dy: number,
  prevDir: Direction | null,
): Direction {
  const angle = Math.atan2(dy, dx);
  // Keep previous direction inside an extra ±16° hysteresis band to prevent diagonal jitter
  if (prevDir) {
    const diff = Math.abs(normalizeAngle(angle - DIR_ANGLES[prevDir]));
    if (diff <= Math.PI / 4 + (DIAGONAL_HYSTERESIS_DEG * Math.PI) / 180) {
      return prevDir;
    }
  }
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'down' : 'up';
}

/**
 * Tactile, weighted MOBA-style analog steering joystick tailored for 4-way grid tanks:
 * - Deadzone (<22% radius): neutral / full stop
 * - Inner aim band (22%..48% radius): turn/aim in place (turnOnly = true)
 * - Outer drive band (>=48% enter, <39% exit hysteresis): deliberate movement with crisp braking
 * - Pointer-captured per pointerId so right-thumb firing/items work simultaneously
 * - Direct DOM transform updates keep dragging at 60fps with zero React re-renders
 */
export function TankMobaJoystick({
  size = 116,
  disabled = false,
  onChange,
  className = '',
}: TankMobaJoystickProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const centerRef = useRef<{ x: number; y: number; radius: number }>({
    x: 0,
    y: 0,
    radius: size / 2,
  });
  const lastDirRef = useRef<Direction | null>(null);
  const lastTurnOnlyRef = useRef<boolean>(false);
  const isDrivingRef = useRef<boolean>(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [activeDir, setActiveDir] = useState<Direction | null>(null);
  const [stickMode, setStickMode] = useState<'idle' | 'aim' | 'drive'>('idle');

  const maxOffset = Math.round(size * 0.34);
  const knobSize = Math.round(size * 0.44);

  const setKnobTransform = useCallback((ox: number, oy: number, smooth: boolean) => {
    const el = knobRef.current;
    if (!el) return;
    el.style.transition = smooth ? 'transform 120ms ease-out' : 'none';
    el.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0)`;
  }, []);

  const releaseStick = useCallback(() => {
    activePointerIdRef.current = null;
    isDrivingRef.current = false;
    setKnobTransform(0, 0, true);
    setStickMode('idle');
    if (lastDirRef.current !== null || lastTurnOnlyRef.current) {
      lastDirRef.current = null;
      lastTurnOnlyRef.current = false;
      setActiveDir(null);
      onChangeRef.current(null, false);
    }
  }, [setKnobTransform]);

  const applyVector = useCallback(
    (clientX: number, clientY: number) => {
      const { x, y, radius } = centerRef.current;
      const rawDx = clientX - x;
      const rawDy = clientY - y;
      const dist = Math.hypot(rawDx, rawDy);
      const ratio = dist / Math.max(1, radius);

      // Gentle weighted response curve so the stick feels slightly firmer under the thumb
      const norm = Math.min(1, ratio);
      const weightedDist = Math.pow(norm, 1.2) * maxOffset;
      const scale = dist > 0.001 ? weightedDist / dist : 0;
      setKnobTransform(rawDx * scale, rawDy * scale, false);

      if (ratio < DEADZONE_RATIO) {
        isDrivingRef.current = false;
        setStickMode('idle');
        if (lastDirRef.current !== null || lastTurnOnlyRef.current) {
          lastDirRef.current = null;
          lastTurnOnlyRef.current = false;
          setActiveDir(null);
          onChangeRef.current(null, false);
        }
        return;
      }

      const dir = snapToCardinalWithHysteresis(rawDx, rawDy, lastDirRef.current);

      // Schmitt-trigger hysteresis: firmer push to start rolling, crisp stop when easing back
      const shouldDrive = isDrivingRef.current
        ? ratio >= MOVE_EXIT_RATIO
        : ratio >= MOVE_ENTER_RATIO;
      isDrivingRef.current = shouldDrive;
      const turnOnly = !shouldDrive;

      if (dir !== lastDirRef.current || turnOnly !== lastTurnOnlyRef.current) {
        lastDirRef.current = dir;
        lastTurnOnlyRef.current = turnOnly;
        setActiveDir(dir);
        setStickMode(shouldDrive ? 'drive' : 'aim');
        onChangeRef.current(dir, turnOnly);
      }
    },
    [maxOffset, setKnobTransform],
  );

  useEffect(() => {
    if (disabled) {
      releaseStick();
    }
  }, [disabled, releaseStick]);

  useEffect(() => {
    const onAbort = () => releaseStick();
    const onVisibility = () => {
      if (document.hidden) releaseStick();
    };
    window.addEventListener('blur', onAbort);
    window.addEventListener('orientationchange', onAbort);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onAbort);
      window.removeEventListener('orientationchange', onAbort);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseStick();
    };
  }, [releaseStick]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (activePointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    centerRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      radius: Math.max(1, Math.min(rect.width, rect.height) / 2),
    };
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore on browsers that reject synthetic pointer capture
    }
    applyVector(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    applyVector(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    releaseStick();
  };

  const engaged = stickMode !== 'idle';

  return (
    <div
      ref={padRef}
      role="application"
      aria-label="Cần điều hướng xe tăng"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onContextMenu={(e) => e.preventDefault()}
      style={{ width: size, height: size }}
      className={`relative rounded-full touch-none select-none shrink-0 flex items-center justify-center border-2 backdrop-blur-[2px] transition-colors ${
        stickMode === 'drive'
          ? 'bg-slate-950/64 border-amber-300/80 shadow-lg shadow-amber-900/35'
          : stickMode === 'aim'
            ? 'bg-slate-950/56 border-sky-300/65 shadow-md shadow-sky-900/25'
            : 'bg-slate-950/42 border-white/25 shadow-md shadow-black/40'
      } ${disabled ? 'opacity-40 pointer-events-none' : 'cursor-grab active:cursor-grabbing'} ${className}`}
    >
      {/* Aim/drive threshold ring aligned with 48% drive radius */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-[26%] rounded-full border transition-colors ${
          stickMode === 'aim' ? 'border-sky-300/55 bg-sky-400/10' : 'border-white/15'
        }`}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 right-3 h-px bg-white/10 -translate-y-1/2"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-3 bottom-3 w-px bg-white/10 -translate-x-1/2"
      />

      {/* Directional chevrons highlighting snapped direction */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 text-[11px] font-black leading-none transition-colors ${
          activeDir === 'up'
            ? stickMode === 'drive'
              ? 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]'
              : 'text-sky-300 drop-shadow-[0_0_5px_rgba(125,211,252,0.85)]'
            : 'text-white/40'
        }`}
      >
        ▲
      </span>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[11px] font-black leading-none transition-colors ${
          activeDir === 'down'
            ? stickMode === 'drive'
              ? 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]'
              : 'text-sky-300 drop-shadow-[0_0_5px_rgba(125,211,252,0.85)]'
            : 'text-white/40'
        }`}
      >
        ▼
      </span>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[11px] font-black leading-none transition-colors ${
          activeDir === 'left'
            ? stickMode === 'drive'
              ? 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]'
              : 'text-sky-300 drop-shadow-[0_0_5px_rgba(125,211,252,0.85)]'
            : 'text-white/40'
        }`}
      >
        ◀
      </span>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px] font-black leading-none transition-colors ${
          activeDir === 'right'
            ? stickMode === 'drive'
              ? 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]'
              : 'text-sky-300 drop-shadow-[0_0_5px_rgba(125,211,252,0.85)]'
            : 'text-white/40'
        }`}
      >
        ▶
      </span>

      {/* Analog thumb knob — updated strictly via DOM transform */}
      <div
        ref={knobRef}
        aria-hidden="true"
        style={{ width: knobSize, height: knobSize }}
        className={`pointer-events-none rounded-full border-2 flex items-center justify-center shadow-lg ${
          stickMode === 'drive'
            ? 'bg-gradient-to-br from-amber-300/95 via-amber-500/90 to-orange-600/90 border-amber-100 shadow-amber-500/40'
            : engaged
              ? 'bg-gradient-to-br from-sky-200/90 via-sky-400/85 to-blue-600/85 border-sky-100 shadow-sky-500/35'
              : 'bg-gradient-to-br from-slate-200/75 via-slate-400/65 to-slate-600/75 border-white/60 shadow-black/50'
        }`}
      >
        <span className="w-2.5 h-2.5 rounded-full bg-white/75" />
      </div>
    </div>
  );
}
