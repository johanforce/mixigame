import { useMemo } from 'react';
import type { CSSProperties } from 'react';

const COLORS = ['#F5C451', '#EF4444', '#22C55E', '#F8FAFC', '#7DD3FC', '#E11D48', '#FDE047'];

export function ConfettiBurst() {
  const pieces = useMemo(() => {
    return Array.from({ length: 34 }, (_, i) => {
      const left = ((i * 29) % 100) + ((i % 3) * 0.7 - 0.7);
      const delay = ((i * 0.23) % 2.4).toFixed(2);
      const duration = (2.8 + (i % 5) * 0.45).toFixed(2);
      const width = i % 2 === 0 ? 9 : 7;
      const height = i % 3 === 0 ? 15 : 9;
      return {
        id: i,
        left: `${Math.max(1, Math.min(98, left))}%`,
        color: COLORS[i % COLORS.length],
        width,
        height,
        delay: `${delay}s`,
        duration: `${duration}s`,
        rounded: i % 4 === 0 ? '999px' : '2px',
      };
    });
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-20" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="animate-confetti absolute top-0 block opacity-90"
          style={
            {
              left: p.left,
              width: p.width,
              height: p.height,
              backgroundColor: p.color,
              borderRadius: p.rounded,
              '--fall-delay': p.delay,
              '--fall-duration': p.duration,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
