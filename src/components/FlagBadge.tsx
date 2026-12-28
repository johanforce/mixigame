import type { ComponentType } from 'react';
import * as Flags from 'country-flag-icons/react/3x2';

type FlagComponent = ComponentType<{ className?: string; title?: string }>;

const FLAG_MAP = Flags as unknown as Record<string, FlagComponent | undefined>;

interface FlagBadgeProps {
  code: string;
  className?: string;
}

export function FlagBadge({ code, className = 'w-56 sm:w-72 aspect-[3/2]' }: FlagBadgeProps) {
  const upper = code.toUpperCase();
  const FlagSvg = FLAG_MAP[upper];

  if (!FlagSvg) {
    return (
      <div
        className={`${className} rounded-2xl bg-slate-800 border-2 border-white/20 flex items-center justify-center font-mono text-2xl font-bold text-white shadow-xl`}
        aria-label={`Quốc kỳ ${upper}`}
      >
        {upper}
      </div>
    );
  }

  return (
    <div
      className={`${className} rounded-2xl overflow-hidden border-2 border-white/25 shadow-[0_14px_38px_rgba(0,0,0,0.42)] bg-slate-900 select-none`}
    >
      <FlagSvg className="w-full h-full object-cover block" title="Quốc kỳ cần đoán" />
    </div>
  );
}
