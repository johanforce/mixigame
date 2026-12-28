export const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024; // 5 MB raw file cap
export const MAX_AVATAR_DATA_URL_LENGTH = 60_000;
export const AVATAR_OUTPUT_SIZE = 128;

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const DATA_URL_REGEX = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export function isValidAvatarDataUrl(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    raw.length > 32 &&
    raw.length <= MAX_AVATAR_DATA_URL_LENGTH &&
    DATA_URL_REGEX.test(raw)
  );
}

/**
 * Center-crops and compresses an uploaded image file to a compact 128x128
 * WebP/JPEG data URL suitable for localStorage and real-time Socket.IO sync.
 */
export async function processAvatarFile(file: File): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  if (!ALLOWED_TYPES.has(file.type)) {
    return { ok: false, error: 'Chỉ hỗ trợ tệp ảnh JPG, PNG, WebP hoặc GIF.' };
  }
  if (file.size > MAX_AVATAR_FILE_BYTES) {
    return { ok: false, error: 'Ảnh quá lớn (tối đa 5MB). Vui lòng chọn ảnh nhẹ hơn.' };
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc tệp ảnh này.'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    if (!natW || !natH) {
      return { ok: false, error: 'Tệp ảnh không hợp lệ.' };
    }

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_OUTPUT_SIZE;
    canvas.height = AVATAR_OUTPUT_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, error: 'Trình duyệt không hỗ trợ xử lý ảnh.' };
    }

    // Center-crop square region to avoid distortion
    const side = Math.min(natW, natH);
    const sx = (natW - side) / 2;
    const sy = (natH - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE);

    let dataUrl = canvas.toDataURL('image/webp', 0.8);
    if (!isValidAvatarDataUrl(dataUrl)) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    }
    if (!isValidAvatarDataUrl(dataUrl)) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    }
    if (!isValidAvatarDataUrl(dataUrl)) {
      return { ok: false, error: 'Ảnh sau khi nén vẫn quá lớn. Vui lòng thử ảnh khác.' };
    }

    return { ok: true, dataUrl };
  } catch {
    return { ok: false, error: 'Không thể xử lý ảnh. Vui lòng thử tệp khác.' };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
