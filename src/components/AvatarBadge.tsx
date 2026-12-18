import { AVATAR_OPTIONS } from '../shared/types';

interface AvatarBadgeProps {
  avatarId: number;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  dimmed?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarBadgeProps['size']>, string> = {
  xs: 'w-7 h-7 text-sm rounded-lg',
  sm: 'w-9 h-9 text-lg rounded-xl',
  md: 'w-11 h-11 text-xl rounded-xl',
  lg: 'w-14 h-14 text-3xl rounded-2xl',
  xl: 'w-20 h-20 text-4xl rounded-3xl',
};

export function AvatarBadge({ avatarId, size = 'md', dimmed = false, className = '' }: AvatarBadgeProps) {
  const opt = AVATAR_OPTIONS[avatarId] ?? AVATAR_OPTIONS[0];
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none shadow-sm border border-white/15 ${SIZE_CLASSES[size]} ${dimmed ? 'opacity-45 grayscale' : ''} ${className}`}
      style={{ backgroundColor: opt.bg }}
      aria-label={opt.label}
      title={opt.label}
    >
      <span role="img" aria-hidden="true" className="leading-none">
        {opt.emoji}
      </span>
    </span>
  );
}
