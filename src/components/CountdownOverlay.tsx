import { GAME_BY_ID } from '../shared/types';
import type { GameType } from '../shared/types';
import { ChristmasTreeSvg, HolidayGarland, SantaHatSvg } from './FestiveDecor';

interface CountdownOverlayProps {
  value: number;
  gameType: GameType;
  roundIndex: number;
  totalRounds: number;
  isSpectating?: boolean;
}

export function CountdownOverlay({
  value,
  gameType,
  roundIndex,
  totalRounds,
  isSpectating = false,
}: CountdownOverlayProps) {
  const game = GAME_BY_ID[gameType];
  const label = value > 0 ? String(value) : 'BẮT ĐẦU!';
  const color =
    value === 3
      ? 'text-[#D92B3A]'
      : value === 2
        ? 'text-[#F5C451]'
        : value === 1
          ? 'text-[#FB7185]'
          : 'text-[#34D399]';

  return (
    <div className="fixed inset-0 z-50 arena-backdrop flex flex-col items-center justify-center p-6 text-center select-none">
      <div className="fixed top-0 inset-x-0">
        <HolidayGarland />
      </div>
      <div className="space-y-3 mb-6">
        {totalRounds > 1 && (
          <p className="text-sm font-bold text-[#FB7185] tracking-wide">
            Series · Màn {roundIndex + 1}/{totalRounds}
          </p>
        )}
        <div className="inline-flex items-center justify-center gap-3">
          <ChristmasTreeSvg className="w-10 h-10" />
          <span className="text-5xl" aria-hidden="true">
            {game.emoji}
          </span>
          <SantaHatSvg className="w-9 h-9" />
        </div>
        <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white">
          {game.name}
        </h1>
        <p className="text-sm text-amber-100/80 max-w-md mx-auto">
          {isSpectating
            ? 'Bạn đã bị loại ở màn trước · Đang vào chế độ chỉ xem'
            : 'Mọi người sẽ nhận cùng một đề bài · Chuẩn bị sẵn sàng!'}
        </p>
      </div>

      <div
        key={value}
        className={`animate-countdown-pop font-display font-extrabold leading-none tracking-tight tabular-nums ${color} ${
          value > 0 ? 'text-[8rem] sm:text-[11rem]' : 'text-5xl sm:text-7xl'
        }`}
      >
        {label}
      </div>
    </div>
  );
}
