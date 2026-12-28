import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileJson,
  FlaskConical,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase';
import { sound } from '../utils/sound';

interface ScienceImportModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

interface ParsedScienceQuestion {
  category:
    | 'chemistry'
    | 'physics'
    | 'biology'
    | 'general'
    | 'sports'
    | 'football'
    | 'literature'
    | 'history'
    | 'famous_people'
    | 'develop'
    | 'flags'
    | 'capitals';
  subtopic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  question: string;
  flagCode?: string | null;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: 'A' | 'B' | 'C' | 'D';
  explanation: string | null;
}

interface ScienceStatsData {
  total: number;
  byCategory: Record<string, number>;
  byDifficulty: Record<string, number>;
}

const CATEGORY_ORDER = [
  'chemistry',
  'physics',
  'biology',
  'general',
  'sports',
  'football',
  'literature',
  'history',
  'famous_people',
  'develop',
  'flags',
  'capitals',
] as const;

const VALID_CATEGORIES = new Set<string>(CATEGORY_ORDER);
const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const VALID_OPTIONS = new Set(['A', 'B', 'C', 'D']);
const BATCH_SIZE = 100;

const CATEGORY_LABELS: Record<string, string> = {
  chemistry: 'Hóa học',
  physics: 'Vật lý',
  biology: 'Sinh học',
  general: 'Tổng hợp',
  sports: 'Thể thao',
  football: 'Bóng đá',
  literature: 'Văn học',
  history: 'Lịch sử',
  famous_people: 'Danh nhân',
  develop: 'Lập trình',
  flags: 'Quốc kỳ',
  capitals: 'Thủ đô',
};

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: 'Dễ',
  medium: 'Trung bình',
  hard: 'Khó',
};

function parseScienceJsonPayload(rawText: string): {
  valid: ParsedScienceQuestion[];
  errors: string[];
  parseError: string | null;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: [],
      errors: [],
      parseError: 'Nội dung không phải định dạng JSON hợp lệ. Kiểm tra lại dấu phẩy hoặc ngoặc kép.',
    };
  }

  let rawList: unknown;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Record<string, unknown>).questions)
  ) {
    rawList = (parsed as Record<string, unknown>).questions;
  } else {
    return {
      valid: [],
      errors: [],
      parseError: 'JSON phải là mảng [...] hoặc đối tượng có trường "questions": [...].',
    };
  }

  const list = rawList as unknown[];
  if (list.length === 0) {
    return {
      valid: [],
      errors: [],
      parseError: 'Danh sách câu hỏi đang trống.',
    };
  }

  const valid: ParsedScienceQuestion[] = [];
  const errors: string[] = [];
  const seenQuestions = new Set<string>();

  list.forEach((item, index) => {
    const label = `Câu #${index + 1}`;
    if (!item || typeof item !== 'object') {
      errors.push(`${label}: Không phải đối tượng câu hỏi hợp lệ.`);
      return;
    }
    const q = item as Record<string, unknown>;
    const rawCategory = typeof q.category === 'string' ? q.category.trim().toLowerCase() : 'chemistry';
    const rawDifficulty = typeof q.difficulty === 'string' ? q.difficulty.trim().toLowerCase() : 'easy';
    const rawSubtopic = typeof q.subtopic === 'string' ? q.subtopic.trim() : 'tong_hop';
    const question = typeof q.question === 'string' ? q.question.trim() : '';
    const optionA = typeof q.optionA === 'string' ? q.optionA.trim() : '';
    const optionB = typeof q.optionB === 'string' ? q.optionB.trim() : '';
    const optionC = typeof q.optionC === 'string' ? q.optionC.trim() : '';
    const optionD = typeof q.optionD === 'string' ? q.optionD.trim() : '';
    const correctOption =
      typeof q.correctOption === 'string' ? q.correctOption.trim().toUpperCase() : '';
    const explanationRaw = typeof q.explanation === 'string' ? q.explanation.trim() : '';
    const flagCodeRaw =
      typeof q.flagCode === 'string' && q.flagCode.trim()
        ? q.flagCode.trim().toUpperCase().slice(0, 8)
        : null;

    if (!question) {
      errors.push(`${label}: Thiếu nội dung "question".`);
      return;
    }
    if (!optionA || !optionB || !optionC || !optionD) {
      errors.push(`${label}: Thiếu một trong các đáp án optionA–optionD.`);
      return;
    }
    if (!VALID_OPTIONS.has(correctOption)) {
      errors.push(`${label}: "correctOption" phải là A, B, C hoặc D.`);
      return;
    }
    if (!VALID_CATEGORIES.has(rawCategory)) {
      errors.push(`${label}: "category" không hợp lệ (${rawCategory}).`);
      return;
    }
    if (!VALID_DIFFICULTIES.has(rawDifficulty)) {
      errors.push(`${label}: "difficulty" không hợp lệ (${rawDifficulty}).`);
      return;
    }

    const dedupeKey = question.toLowerCase();
    if (seenQuestions.has(dedupeKey)) {
      errors.push(`${label}: Bị trùng nội dung với một câu khác trong cùng file.`);
      return;
    }
    seenQuestions.add(dedupeKey);

    valid.push({
      category: rawCategory as ParsedScienceQuestion['category'],
      subtopic: rawSubtopic ? rawSubtopic.slice(0, 64) : 'tong_hop',
      difficulty: rawDifficulty as ParsedScienceQuestion['difficulty'],
      question,
      ...(flagCodeRaw ? { flagCode: flagCodeRaw } : {}),
      optionA,
      optionB,
      optionC,
      optionD,
      correctOption: correctOption as ParsedScienceQuestion['correctOption'],
      explanation: explanationRaw ? explanationRaw.slice(0, 400) : null,
    });
  });

  return { valid, errors, parseError: null };
}

export function ScienceImportModal({ open, onClose, onToast }: ScienceImportModalProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [stats, setStats] = useState<ScienceStatsData | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [fileName, setFileName] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [dragging, setDragging] = useState(false);

  const [validQuestions, setValidQuestions] = useState<ParsedScienceQuestion[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [uploadResult, setUploadResult] = useState<{ inserted: number; skipped: number } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!auth) {
      setUser(null);
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, uploading, onClose]);

  const loadStats = useCallback(async () => {
    if (!auth?.currentUser) return;
    setStatsLoading(true);
    setStatsError(null);
    try {
      const res = await authFetch('/api/science/stats');
      const data = (await res.json()) as { ok?: boolean; stats?: ScienceStatsData; error?: string };
      if (!res.ok || !data.ok || !data.stats) {
        setStatsError(data.error ?? 'Không thể tải thống kê câu hỏi.');
        setStats(null);
      } else {
        setStats(data.stats);
      }
    } catch {
      setStatsError('Không thể kết nối máy chủ để tải thống kê.');
      setStats(null);
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && user) {
      void loadStats();
    } else if (!user) {
      setStats(null);
      setStatsError(null);
    }
  }, [open, user, loadStats]);

  const resetParsedState = () => {
    setValidQuestions([]);
    setValidationErrors([]);
    setParseError(null);
    setUploadResult(null);
    setUploadError(null);
    setUploadProgress(null);
  };

  const applyRawJsonText = (raw: string, nextFileName: string | null) => {
    setFileName(nextFileName);
    setUploadResult(null);
    setUploadError(null);
    setUploadProgress(null);
    if (!raw.trim()) {
      resetParsedState();
      return;
    }
    const result = parseScienceJsonPayload(raw);
    setValidQuestions(result.valid);
    setValidationErrors(result.errors);
    setParseError(result.parseError);
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
      setFileName(file.name);
      setValidQuestions([]);
      setValidationErrors([]);
      setParseError('Vui lòng chọn tệp có đuôi .json.');
      sound.playError();
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileName(file.name);
      setValidQuestions([]);
      setValidationErrors([]);
      setParseError('Tệp vượt quá giới hạn 5 MB.');
      sound.playError();
      return;
    }
    try {
      const text = await file.text();
      applyRawJsonText(text, file.name);
      sound.playClick();
    } catch {
      setParseError('Không thể đọc nội dung tệp.');
      sound.playError();
    }
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
      sound.playMatch();
    } catch {
      onToast('Đăng nhập Google không thành công hoặc đã bị hủy.', 'warning');
      sound.playError();
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logOut();
      resetParsedState();
      setFileName(null);
      setPastedText('');
      sound.playClick();
    } catch {
      onToast('Không thể đăng xuất lúc này.', 'error');
    }
  };

  const handleUpload = async () => {
    if (!user || validQuestions.length === 0 || uploading) return;
    setUploading(true);
    setUploadError(null);
    setUploadResult(null);

    const totalBatches = Math.ceil(validQuestions.length / BATCH_SIZE);
    let insertedTotal = 0;
    let skippedTotal = 0;

    try {
      for (let i = 0; i < totalBatches; i += 1) {
        const chunk = validQuestions.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
        setUploadProgress({ done: i, total: totalBatches });

        const res = await authFetch('/api/science/questions/batch', {
          method: 'POST',
          body: JSON.stringify({ questions: chunk }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          inserted?: number;
          skipped?: number;
          error?: string;
        };

        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? `Lỗi khi nạp lô ${i + 1}/${totalBatches}.`);
        }

        insertedTotal += Number(data.inserted ?? 0);
        skippedTotal += Number(data.skipped ?? 0);
        setUploadProgress({ done: i + 1, total: totalBatches });
      }

      setUploadResult({ inserted: insertedTotal, skipped: skippedTotal });
      sound.playMatch();
      onToast(
        `Đã nạp ${insertedTotal} câu hỏi mới (bỏ qua ${skippedTotal} câu trùng).`,
        'success',
      );
      await loadStats();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể nạp câu hỏi lúc này.';
      setUploadError(msg);
      sound.playError();
      onToast(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="science-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl bg-[#201210] border border-[#E5B44B]/40 shadow-2xl overflow-hidden text-[#FAF5EB]">
        {/* Top Accent Strip */}
        <div className="h-1 w-full bg-gradient-to-r from-[#E11D48] via-[#F5C451] to-[#10B981] shrink-0" />

        {/* Header */}
        <div className="px-3.5 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between gap-2.5 sm:gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#10B981]/20 border border-[#10B981]/40 flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5 text-[#34D399]" />
            </div>
            <div className="min-w-0">
              <h2 id="science-import-title" className="font-display text-lg font-extrabold truncate">
                Nạp câu hỏi Khoa học thường thức
              </h2>
              <p className="text-xs text-amber-100/65 truncate">
                Tải lên tệp JSON hoặc dán trực tiếp cho trò Siêu Trí Tuệ
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-3.5 sm:p-5 overflow-y-auto flex-1 flex flex-col gap-3.5 sm:gap-4">
          {/* Always-accessible sample download */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-4 py-3 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-100/85">
                <FileJson className="w-4 h-4 text-[#F5C451] shrink-0" />
                <span>Chưa có mẫu chuẩn? Tải tệp mẫu để gen câu hỏi nhanh.</span>
              </div>
              <a
                href="/science-questions-sample.json"
                download="science-questions-sample.json"
                className="min-h-[36px] px-3.5 rounded-xl bg-[#F5C451]/15 hover:bg-[#F5C451]/25 border border-[#F5C451]/40 text-[#FDE047] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải file mẫu</span>
              </a>
            </div>
            <div className="text-[11px] text-amber-100/60 leading-relaxed">
              Category hợp lệ: <code className="text-emerald-300">chemistry</code>,{' '}
              <code className="text-emerald-300">physics</code>,{' '}
              <code className="text-emerald-300">biology</code>,{' '}
              <code className="text-emerald-300">general</code>,{' '}
              <code className="text-emerald-300">sports</code>,{' '}
              <code className="text-emerald-300">football</code>,{' '}
              <code className="text-emerald-300">literature</code>,{' '}
              <code className="text-emerald-300">history</code>,{' '}
              <code className="text-emerald-300">famous_people</code>,{' '}
              <code className="text-emerald-300">develop</code>,{' '}
              <code className="text-emerald-300">flags</code>,{' '}
              <code className="text-emerald-300">capitals</code>
            </div>
          </div>

          {!authReady ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-amber-100/70">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang kiểm tra trạng thái đăng nhập...</span>
            </div>
          ) : !user ? (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-6 flex flex-col items-center text-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#E11D48]/20 border border-[#FB7185]/35 flex items-center justify-center">
                <LogIn className="w-6 h-6 text-[#FDA4AF]" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h3 className="text-base font-bold text-white">Đăng nhập Google để nạp dữ liệu</h3>
                <p className="text-xs sm:text-sm text-amber-100/70">
                  Cần xác thực tài khoản quản trị trước khi xem thống kê và thêm câu hỏi vào ngân hàng.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignIn()}
                className="min-h-[44px] px-5 rounded-2xl bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-bold inline-flex items-center gap-2 shadow-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>Đăng nhập bằng Google</span>
              </button>
            </div>
          ) : (
            <>
              {/* Account & Live Stats */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-amber-100/75 min-w-0">
                    Đang đăng nhập:{' '}
                    <span className="font-bold text-white break-all">{user.email}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={statsLoading}
                      onClick={() => void loadStats()}
                      className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      title="Làm mới thống kê"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${statsLoading ? 'animate-spin' : ''}`} />
                      <span>Làm mới</span>
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => void handleSignOut()}
                      className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-[#E11D48]/25 border border-white/10 text-xs font-semibold inline-flex items-center gap-1 text-rose-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>

                {statsError ? (
                  <div className="text-xs text-[#FDA4AF] bg-[#E11D48]/15 border border-[#FB7185]/30 rounded-xl px-3 py-2 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{statsError}</span>
                  </div>
                ) : stats ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-xl bg-black/25 border border-[#F5C451]/25 px-3 py-2">
                      <div className="text-[11px] text-amber-200/70">Tổng số</div>
                      <div className="font-mono text-lg font-extrabold text-[#FDE047]">
                        {stats.total}
                      </div>
                    </div>
                    {CATEGORY_ORDER.map((cat) => (
                      <div
                        key={cat}
                        className="rounded-xl bg-black/25 border border-white/10 px-3 py-2"
                      >
                        <div className="text-[11px] text-amber-100/60">
                          {CATEGORY_LABELS[cat]}
                        </div>
                        <div className="font-mono text-base font-bold text-white">
                          {stats.byCategory[cat] ?? 0}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : statsLoading ? (
                  <div className="text-xs text-amber-100/60 py-1">Đang tải thống kê...</div>
                ) : null}
              </div>

              {/* Input Mode Switch */}
              <div className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 rounded-2xl bg-black/30 border border-white/10">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setInputMode('file')}
                  className={`min-h-[42px] px-2 rounded-xl text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    inputMode === 'file'
                      ? 'bg-[#10B981]/25 text-[#6EE7B7] border border-[#10B981]/45'
                      : 'text-amber-100/70 hover:text-white'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>Chọn file .json</span>
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setInputMode('paste')}
                  className={`min-h-[42px] px-2 rounded-xl text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    inputMode === 'paste'
                      ? 'bg-[#10B981]/25 text-[#6EE7B7] border border-[#10B981]/45'
                      : 'text-amber-100/70 hover:text-white'
                  }`}
                >
                  <ClipboardPaste className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>Dán JSON</span>
                </button>
              </div>

              {/* Upload Zone or Textarea */}
              {inputMode === 'file' ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const file = e.dataTransfer.files?.[0] ?? null;
                    void handleFileSelected(file);
                  }}
                  onClick={() => {
                    if (!uploading) fileInputRef.current?.click();
                  }}
                  className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-2.5 transition-colors cursor-pointer ${
                    dragging
                      ? 'border-[#34D399] bg-[#10B981]/15'
                      : 'border-white/20 bg-white/[0.03] hover:border-[#F5C451]/50 hover:bg-white/[0.05]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      void handleFileSelected(file);
                      e.target.value = '';
                    }}
                  />
                  <div className="w-12 h-12 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/35 flex items-center justify-center">
                    <Upload className="w-6 h-6 text-[#34D399]" />
                  </div>
                  <div className="text-sm font-bold text-white">
                    {fileName ? `Đã chọn: ${fileName}` : 'Kéo thả file .json vào đây hoặc bấm để chọn'}
                  </div>
                  <p className="text-xs text-amber-100/60">
                    Hỗ trợ tối đa 5 MB · Tự chia thành từng lô 100 câu khi nạp
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <textarea
                    value={pastedText}
                    disabled={uploading}
                    onChange={(e) => {
                      const next = e.target.value;
                      setPastedText(next);
                      applyRawJsonText(next, null);
                    }}
                    rows={7}
                    placeholder={'{\n  "questions": [\n    { "category": "chemistry", "subtopic": "nguyen_to", "difficulty": "easy", "question": "...", "optionA": "...", "optionB": "...", "optionC": "...", "optionD": "...", "correctOption": "A", "explanation": "..." }\n  ]\n}'}
                    className="w-full rounded-2xl bg-black/35 border border-white/15 focus:border-[#34D399] focus:outline-none p-3.5 text-xs font-mono text-white placeholder:text-white/30"
                  />
                </div>
              )}

              {/* Validation & Parse Errors */}
              {parseError && (
                <div className="rounded-2xl bg-[#E11D48]/15 border border-[#FB7185]/40 px-4 py-3 text-xs sm:text-sm text-[#FECDD3] flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#FB7185]" />
                  <span>{parseError}</span>
                </div>
              )}

              {!parseError && (validQuestions.length > 0 || validationErrors.length > 0) && (
                <div className="rounded-2xl bg-black/25 border border-white/10 p-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                    <span className="font-bold text-[#4ADE80] inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Hợp lệ: {validQuestions.length} câu
                    </span>
                    {validationErrors.length > 0 && (
                      <span className="font-bold text-[#FBBF24] inline-flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4" />
                        Bỏ qua lỗi: {validationErrors.length} câu
                      </span>
                    )}
                  </div>

                  {validationErrors.length > 0 && (
                    <div className="rounded-xl bg-[#F59E0B]/10 border border-[#FBBF24]/25 p-3 text-xs text-[#FDE68A] space-y-1 max-h-28 overflow-y-auto">
                      {validationErrors.slice(0, 6).map((err, i) => (
                        <div key={i}>• {err}</div>
                      ))}
                      {validationErrors.length > 6 && (
                        <div className="text-amber-200/70">
                          ...và {validationErrors.length - 6} dòng lỗi khác.
                        </div>
                      )}
                    </div>
                  )}

                  {validQuestions.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-100/55">
                        Xem trước ({Math.min(3, validQuestions.length)}/{validQuestions.length} câu đầu)
                      </div>
                      {validQuestions.slice(0, 3).map((q, idx) => (
                        <div
                          key={`${q.question}-${idx}`}
                          className="rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center gap-2 text-[11px] text-emerald-300 font-semibold">
                            <span>{CATEGORY_LABELS[q.category]}</span>
                            <span className="text-white/30">•</span>
                            <span className="text-amber-200/80">
                              {DIFFICULTY_LABELS[q.difficulty]}
                            </span>
                            <span className="text-white/30">•</span>
                            <span className="text-white/60">Đáp án: {q.correctOption}</span>
                          </div>
                          <div className="text-white font-semibold">{q.question}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Upload Progress / Error / Success */}
              {uploadProgress && uploading && (
                <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-200">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Đang nạp câu hỏi...
                    </span>
                    <span className="font-mono tabular-nums">
                      Lô {uploadProgress.done}/{uploadProgress.total}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-black/35 overflow-hidden">
                    <div
                      className="h-full bg-[#34D399] transition-[width] duration-200"
                      style={{
                        width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {uploadError && (
                <div className="rounded-2xl bg-[#E11D48]/15 border border-[#FB7185]/40 px-4 py-3 text-xs sm:text-sm text-[#FECDD3] flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#FB7185]" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadResult && (
                <div className="rounded-2xl bg-[#16A34A]/20 border border-[#4ADE80]/45 px-4 py-3 text-xs sm:text-sm text-[#DCFCE7] flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 shrink-0 text-[#4ADE80]" />
                  <span>
                    Hoàn tất! Đã thêm mới <strong>{uploadResult.inserted}</strong> câu hỏi · Bỏ qua{' '}
                    <strong>{uploadResult.skipped}</strong> câu trùng lặp.
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-white/10 flex items-center justify-end gap-2.5 shrink-0 bg-black/20">
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-2xl bg-white/5 hover:bg-white/12 border border-white/10 text-sm font-semibold text-amber-100/85 transition-colors cursor-pointer disabled:opacity-40"
          >
            Đóng
          </button>
          {user && (
            <button
              type="button"
              disabled={uploading || validQuestions.length === 0}
              onClick={() => void handleUpload()}
              className="min-h-[44px] px-5 rounded-2xl bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-sm font-extrabold inline-flex items-center gap-2 shadow-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>
                {validQuestions.length > 0
                  ? `Nạp ${validQuestions.length} câu hỏi`
                  : 'Nạp câu hỏi'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
