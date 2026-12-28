const KEY_PLAYER_ID = 'tocdo_player_id_v1';
const KEY_PROFILE = 'tocdo_profile_v1';
const KEY_SOUND = 'tocdo_sound_enabled_v1';
const SNAPSHOT_PREFIX = 'tocdo_snap_v1_';
const RESULT_PREFIX = 'tocdo_res_v1_';

import { isValidAvatarDataUrl } from './avatarUpload';
import { normalizeTagName } from '../shared/types';

export interface StoredProfile {
  name: string;
  tagName?: string;
  avatarId: number;
  avatarUrl?: string | null;
}

let cachedPlayerId: string | null = null;

export function getOrCreatePlayerId(): string {
  if (cachedPlayerId && cachedPlayerId.length >= 6) return cachedPlayerId;
  try {
    const existing = localStorage.getItem(KEY_PLAYER_ID);
    if (existing && existing.length >= 6) {
      cachedPlayerId = existing;
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `p_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
        : `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    cachedPlayerId = rand;
    localStorage.setItem(KEY_PLAYER_ID, rand);
    return rand;
  } catch {
    if (!cachedPlayerId) {
      cachedPlayerId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
    return cachedPlayerId;
  }
}

export function loadProfile(): StoredProfile | null {
  try {
    const raw = localStorage.getItem(KEY_PROFILE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredProfile>;
    if (typeof parsed.name !== 'string') return null;
    const avatarId = Number.isInteger(parsed.avatarId) ? Math.max(0, Math.min(7, parsed.avatarId!)) : 0;
    const avatarUrl = isValidAvatarDataUrl(parsed.avatarUrl) ? parsed.avatarUrl : null;
    const tagName = normalizeTagName(parsed.tagName);
    return { name: parsed.name.slice(0, 50), tagName, avatarId, avatarUrl };
  } catch {
    return null;
  }
}

export function saveProfile(profile: StoredProfile): void {
  try {
    localStorage.setItem(KEY_PROFILE, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(KEY_SOUND);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEY_SOUND, enabled ? '1' : '0');
  } catch {
    // Ignore
  }
}

export function buildSnapshotKey(roomId: string, roundIndex: number, gameType: string, seed: number): string {
  return `${SNAPSHOT_PREFIX}${roomId}_${roundIndex}_${gameType}_${seed}`;
}

const pendingSnapshots = new Map<string, { data: unknown; timer: ReturnType<typeof setTimeout> }>();
let flushListenersAttached = false;

function writeSnapshotNow(key: string, data: unknown): void {
  try {
    const payload = JSON.stringify({ savedAt: Date.now(), data });
    localStorage.setItem(key, payload);
  } catch {
    // Ignore quota errors
  }
}

export function flushRoundSnapshots(): void {
  for (const [key, entry] of pendingSnapshots.entries()) {
    clearTimeout(entry.timer);
    writeSnapshotNow(key, entry.data);
  }
  pendingSnapshots.clear();
}

function ensureFlushListeners(): void {
  if (flushListenersAttached || typeof window === 'undefined') return;
  flushListenersAttached = true;
  window.addEventListener('beforeunload', flushRoundSnapshots);
  window.addEventListener('pagehide', flushRoundSnapshots);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushRoundSnapshots();
    }
  });
}

export function saveRoundSnapshot<T>(key: string, data: T): void {
  ensureFlushListeners();
  const prev = pendingSnapshots.get(key);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    pendingSnapshots.delete(key);
    writeSnapshotNow(key, data);
  }, 600);
  pendingSnapshots.set(key, { data, timer });
}

export function loadRoundSnapshot<T>(key: string): T | null {
  try {
    const pending = pendingSnapshots.get(key);
    if (pending) return pending.data as T;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: T };
    // Expire snapshots older than 20 minutes
    if (!parsed.savedAt || Date.now() - parsed.savedAt > 20 * 60 * 1000) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

export function clearRoundSnapshot(key: string): void {
  const pending = pendingSnapshots.get(key);
  if (pending) {
    clearTimeout(pending.timer);
    pendingSnapshots.delete(key);
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function saveRoundResultSnapshot<T>(key: string, data: T): void {
  const resKey = key.startsWith(SNAPSHOT_PREFIX)
    ? `${RESULT_PREFIX}${key.slice(SNAPSHOT_PREFIX.length)}`
    : `${RESULT_PREFIX}${key}`;
  writeSnapshotNow(resKey, data);
}

export function loadRoundResultSnapshot<T>(key: string): T | null {
  try {
    const resKey = key.startsWith(SNAPSHOT_PREFIX)
      ? `${RESULT_PREFIX}${key.slice(SNAPSHOT_PREFIX.length)}`
      : `${RESULT_PREFIX}${key}`;
    const raw = localStorage.getItem(resKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: T };
    if (!parsed.savedAt || Date.now() - parsed.savedAt > 30 * 60 * 1000) {
      localStorage.removeItem(resKey);
      return null;
    }
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

export function pruneOldSnapshots(): void {
  try {
    const now = Date.now();
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(SNAPSHOT_PREFIX) || k.startsWith(RESULT_PREFIX))) {
        try {
          const maxAge = k.startsWith(RESULT_PREFIX) ? 30 * 60 * 1000 : 20 * 60 * 1000;
          const parsed = JSON.parse(localStorage.getItem(k) || '{}') as { savedAt?: number };
          if (!parsed.savedAt || now - parsed.savedAt > maxAge) {
            toRemove.push(k);
          }
        } catch {
          toRemove.push(k);
        }
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}
