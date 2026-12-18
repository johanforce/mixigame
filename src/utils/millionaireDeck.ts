import { MILLIONAIRE_PRIZES } from '../shared/types';
import type { MillionaireCustomDeck, MillionaireOptionKey, MillionaireQuestion } from '../shared/types';

const OPTION_KEYS: MillionaireOptionKey[] = ['A', 'B', 'C', 'D'];
const MAX_UPLOADED_DECKS = 100;

export function formatVnd(amount: number | null | undefined): string {
  const safe = Math.max(0, Math.floor(Number(amount) || 0));
  return `${safe.toLocaleString('vi-VN')}đ`;
}

export function getDefaultDifficulty(index: number): string {
  if (index < 5) return 'Dễ';
  if (index < 10) return 'Trung bình';
  return 'Khó';
}

function validateQuestionsArray(
  rawQuestions: unknown[],
  deckLabel: string,
): { ok: true; questions: MillionaireQuestion[] } | { ok: false; error: string } {
  if (rawQuestions.length !== 15) {
    return {
      ok: false,
      error: `${deckLabel} phải có đúng 15 câu hỏi (hiện tại có ${rawQuestions.length} câu).`,
    };
  }

  const questions: MillionaireQuestion[] = [];
  for (let i = 0; i < 15; i += 1) {
    const item = rawQuestions[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, error: `${deckLabel} · Câu ${i + 1} không đúng định dạng.` };
    }
    const q = item as Record<string, unknown>;
    const prompt = typeof q.cau_hoi === 'string' ? q.cau_hoi.trim() : '';
    if (!prompt) {
      return { ok: false, error: `${deckLabel} · Câu ${i + 1} đang thiếu nội dung "cau_hoi".` };
    }
    const rawOpts = q.dap_an;
    if (!rawOpts || typeof rawOpts !== 'object') {
      return {
        ok: false,
        error: `${deckLabel} · Câu ${i + 1} đang thiếu đáp án "dap_an" (A, B, C, D).`,
      };
    }
    const optsObj = rawOpts as Record<string, unknown>;
    const dapAn = {} as Record<MillionaireOptionKey, string>;
    for (const key of OPTION_KEYS) {
      const val = typeof optsObj[key] === 'string' ? optsObj[key].trim() : '';
      if (!val) {
        return { ok: false, error: `${deckLabel} · Câu ${i + 1} đang thiếu đáp án ${key}.` };
      }
      dapAn[key] = val.slice(0, 200);
    }

    const rawCorrect = typeof q.dap_an_dung === 'string' ? q.dap_an_dung.trim().toUpperCase() : '';
    if (!OPTION_KEYS.includes(rawCorrect as MillionaireOptionKey)) {
      return {
        ok: false,
        error: `${deckLabel} · Câu ${i + 1} cần "dap_an_dung" là một trong A, B, C, D.`,
      };
    }

    const tienThuong =
      typeof q.tien_thuong === 'number' && Number.isFinite(q.tien_thuong) && q.tien_thuong > 0
        ? Math.floor(q.tien_thuong)
        : MILLIONAIRE_PRIZES[i];

    questions.push({
      so_cau: i + 1,
      muc_do:
        typeof q.muc_do === 'string' && q.muc_do.trim()
          ? q.muc_do.trim().slice(0, 24)
          : getDefaultDifficulty(i),
      chu_de:
        typeof q.chu_de === 'string' && q.chu_de.trim()
          ? q.chu_de.trim().slice(0, 36)
          : 'Tổng hợp',
      tien_thuong: tienThuong,
      cau_hoi: prompt.slice(0, 360),
      dap_an: dapAn,
      dap_an_dung: rawCorrect as MillionaireOptionKey,
    });
  }

  return { ok: true, questions };
}

function parseDeckObject(
  rawDeck: unknown,
  fallbackName: string,
): { ok: true; deck: MillionaireCustomDeck } | { ok: false; error: string } {
  if (!rawDeck || typeof rawDeck !== 'object' || Array.isArray(rawDeck)) {
    return { ok: false, error: `${fallbackName} không đúng định dạng đối tượng bộ đề.` };
  }
  const obj = rawDeck as Record<string, unknown>;
  const deckName =
    typeof obj.ten === 'string' && obj.ten.trim()
      ? obj.ten.trim().slice(0, 60)
      : fallbackName;

  if (!Array.isArray(obj.cau_hoi)) {
    return { ok: false, error: `${deckName} đang thiếu mảng câu hỏi "cau_hoi".` };
  }

  const validated = validateQuestionsArray(obj.cau_hoi, deckName);
  if (!validated.ok) return validated;

  return {
    ok: true,
    deck: {
      ten: deckName,
      cau_hoi: validated.questions,
    },
  };
}

export function parseCustomMillionaireDecks(
  rawText: string,
): { ok: true; decks: MillionaireCustomDeck[] } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Chưa nhập nội dung đề.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'JSON không hợp lệ — vui lòng kiểm tra dấu ngoặc hoặc dấu phẩy.' };
  }

  // Case 1: Array at root — can be a list of deck objects [{ ten, cau_hoi: [...] }, ...]
  // OR a flat array of question objects [{ cau_hoi: "...", dap_an: {...}, ... }, ...]
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { ok: false, error: 'Danh sách bộ đề đang trống.' };
    }

    const first = parsed[0];
    const looksLikeDeckList = Boolean(
      first &&
        typeof first === 'object' &&
        !Array.isArray(first) &&
        Array.isArray((first as Record<string, unknown>).cau_hoi),
    );

    if (looksLikeDeckList) {
      if (parsed.length > MAX_UPLOADED_DECKS) {
        return {
          ok: false,
          error: `Tối đa ${MAX_UPLOADED_DECKS} bộ đề trong một lần nhập (hiện có ${parsed.length} bộ).`,
        };
      }
      const decks: MillionaireCustomDeck[] = [];
      for (let idx = 0; idx < parsed.length; idx += 1) {
        const res = parseDeckObject(parsed[idx], `Bộ đề #${idx + 1}`);
        if (!res.ok) return res;
        decks.push(res.deck);
      }
      return { ok: true, decks };
    }

    // Flat list of question objects (15 questions per deck)
    if (parsed.length % 15 !== 0) {
      return {
        ok: false,
        error: `Mỗi bộ đề cần đúng 15 câu hỏi (danh sách hiện có ${parsed.length} câu).`,
      };
    }
    const deckCount = parsed.length / 15;
    if (deckCount > MAX_UPLOADED_DECKS) {
      return {
        ok: false,
        error: `Tối đa ${MAX_UPLOADED_DECKS} bộ đề trong một lần nhập.`,
      };
    }
    const decks: MillionaireCustomDeck[] = [];
    for (let d = 0; d < deckCount; d += 1) {
      const label = deckCount === 1 ? 'Bộ đề tự nhập' : `Bộ đề tự nhập ${d + 1}`;
      const slice = parsed.slice(d * 15, (d + 1) * 15);
      const res = validateQuestionsArray(slice, label);
      if (!res.ok) return res;
      decks.push({ ten: label, cau_hoi: res.questions });
    }
    return { ok: true, decks };
  }

  // Case 2: Object wrapper — either { bo_de: [...] } or single deck { ten, cau_hoi: [...] }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.bo_de)) {
      if (obj.bo_de.length === 0) {
        return { ok: false, error: 'Mảng "bo_de" đang trống.' };
      }
      if (obj.bo_de.length > MAX_UPLOADED_DECKS) {
        return {
          ok: false,
          error: `Tối đa ${MAX_UPLOADED_DECKS} bộ đề trong một lần nhập (hiện có ${obj.bo_de.length} bộ).`,
        };
      }
      const decks: MillionaireCustomDeck[] = [];
      for (let idx = 0; idx < obj.bo_de.length; idx += 1) {
        const res = parseDeckObject(obj.bo_de[idx], `Bộ đề #${idx + 1}`);
        if (!res.ok) return res;
        decks.push(res.deck);
      }
      return { ok: true, decks };
    }

    if (Array.isArray(obj.cau_hoi)) {
      const res = parseDeckObject(obj, 'Bộ đề tự nhập');
      if (!res.ok) return res;
      return { ok: true, decks: [res.deck] };
    }
  }

  return {
    ok: false,
    error:
      'Không tìm thấy danh sách bộ đề ("[{ ten, cau_hoi }, ...]" hoặc "{ bo_de: [...] }") hay bộ 15 câu hỏi.',
  };
}

export function parseCustomMillionaireDeck(
  rawText: string,
): { ok: true; deck: MillionaireCustomDeck } | { ok: false; error: string } {
  const res = parseCustomMillionaireDecks(rawText);
  if (!res.ok) return res;
  return { ok: true, deck: res.decks[0] };
}

export const SAMPLE_MILLIONAIRE_DECK_JSON = JSON.stringify(
  {
    ten: 'Bộ đề tự tạo',
    cau_hoi: Array.from({ length: 15 }, (_, idx) => ({
      so_cau: idx + 1,
      muc_do: getDefaultDifficulty(idx),
      chu_de: 'Kiến thức chung',
      tien_thuong: MILLIONAIRE_PRIZES[idx],
      cau_hoi: `Nội dung câu hỏi số ${idx + 1}?`,
      dap_an: {
        A: 'Đáp án A',
        B: 'Đáp án B',
        C: 'Đáp án C',
        D: 'Đáp án D',
      },
      dap_an_dung: 'A',
    })),
  },
  null,
  2,
);
