import { useEffect, useState } from 'react';
import { AVATAR_OPTIONS } from '../shared/types';
import { isValidAvatarDataUrl } from '../utils/avatarUpload';

interface AvatarBadgeProps {
  avatarId: number;
  avatarUrl?: string | null;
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

export function AvatarBadge({
  avatarId,
  avatarUrl,
  size = 'md',
  dimmed = false,
  className = '',
}: AvatarBadgeProps) {
  const opt = AVATAR_OPTIONS[avatarId] ?? AVATAR_OPTIONS[0];
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const showImage = isValidAvatarDataUrl(avatarUrl) && !imgError;

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none overflow-hidden shadow-sm border border-white/15 ${SIZE_CLASSES[size]} ${dimmed ? 'opacity-45 grayscale' : ''} ${className}`}
      style={{ backgroundColor: opt.bg }}
      aria-label={showImage ? 'Ảnh đại diện tùy chỉnh' : opt.label}
      title={showImage ? 'Ảnh đại diện tùy chỉnh' : opt.label}
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt="Ảnh đại diện"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span role="img" aria-hidden="true" className="leading-none">
          {opt.emoji}
        </span>
      )}
    </span>
  );
}
