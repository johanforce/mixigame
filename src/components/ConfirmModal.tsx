import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  tone = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const confirmStyle =
    tone === 'danger'
      ? 'bg-[#D92B3A] hover:bg-[#B91C2B] text-white'
      : tone === 'warning'
        ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0A1C13]'
        : 'bg-[#F5C451] hover:bg-[#E5B038] text-[#0A1C13]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#05100B]/60 backdrop-blur-sm m3-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => !loading && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-[#132E21] border border-[#F5C451]/30 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="santa-ribbon-strip h-1.5 w-full" aria-hidden="true" />
        <div className="p-4 sm:p-6">
          <div className="flex items-start justify-between gap-4 mb-3">
            <div className="flex items-center gap-3">
              <span
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  tone === 'danger'
                    ? 'bg-[#D92B3A]/20 text-[#FB7185]'
                    : 'bg-[#F5C451]/15 text-[#F5C451]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </span>
              <h3 id="confirm-modal-title" className="text-lg font-bold text-white leading-snug">
                {title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="w-10 h-10 -mt-1 -mr-1 rounded-xl flex items-center justify-center text-amber-100/60 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Đóng hộp thoại"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p className="text-sm text-amber-100/80 leading-relaxed mb-6">{description}</p>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="min-h-[44px] w-full sm:w-auto px-5 rounded-xl bg-[#1A3D2C] hover:bg-[#234F3A] text-amber-50 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={loading}
              className={`min-h-[44px] w-full sm:w-auto px-5 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${confirmStyle}`}
            >
              {loading ? 'Đang xử lý...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
