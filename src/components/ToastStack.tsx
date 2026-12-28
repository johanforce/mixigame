import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import type { ToastItem } from '../shared/types';

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-[calc(3.75rem+env(safe-area-inset-bottom))] lg:bottom-4 right-3 left-3 sm:left-auto sm:right-4 sm:w-96 z-50 flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const icon =
          t.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
          ) : t.tone === 'warning' ? (
            <TriangleAlert className="w-4 h-4 text-[#F59E0B] shrink-0" />
          ) : t.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#F5C451] shrink-0" />
          );

        const borderClass =
          t.tone === 'success'
            ? 'border-[#22C55E]/35'
            : t.tone === 'warning'
              ? 'border-[#F59E0B]/35'
              : t.tone === 'error'
                ? 'border-[#D92B3A]/50'
                : 'border-[#F5C451]/35';

        return (
          <div
            key={t.id}
            className={`m3-toast pointer-events-auto animate-row-slide flex items-center gap-3 px-4 py-3 rounded-2xl border shadow-xl text-sm ${borderClass}`}
          >
            {icon}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-amber-100/60 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              aria-label="Ẩn thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
