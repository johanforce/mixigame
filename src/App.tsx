import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { getSocket } from './lib/socket';
import type {
  BomberConfig,
  BomberTeam,
  FinishProof,
  GameMode,
  GameType,
  JigsawImageId,
  LobbyRoomSummary,
  MillionaireConfig,
  MillionaireOptionKey,
  SupermindConfig,
  SupermindMode,
  SupermindOptionKey,
  SupermindTopic,
  TankPvpConfig,
  TankPvpTeam,
  GunboundConfig,
  GunboundMapChoice,
  GunboundMobileId,
  GunboundTeam,
  RoomPublicState,
  RoundPlayerEntry,
  ToastItem,
} from './shared/types';
import type { GameProgressExtra } from './games/gameProps';
import {
  getOrCreatePlayerId,
  loadProfile,
  pruneOldSnapshots,
  saveProfile,
} from './utils/storage';
import { sound } from './utils/sound';
import { ProfileScreen } from './components/ProfileScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { CountdownOverlay } from './components/CountdownOverlay';
import { ToastStack } from './components/ToastStack';
import { SnowfallOverlay } from './components/FestiveDecor';
import type { ColorMode } from './components/FestiveDecor';

const WaitingRoomScreen = lazy(() =>
  import('./components/WaitingRoomScreen').then((m) => ({ default: m.WaitingRoomScreen })),
);
const PlayScreen = lazy(() =>
  import('./components/PlayScreen').then((m) => ({ default: m.PlayScreen })),
);
const ResultsScreen = lazy(() =>
  import('./components/ResultsScreen').then((m) => ({ default: m.ResultsScreen })),
);
const ScienceImportModal = lazy(() =>
  import('./components/ScienceImportModal').then((m) => ({ default: m.ScienceImportModal })),
);
const HallOfFameModal = lazy(() =>
  import('./components/HallOfFameModal').then((m) => ({ default: m.HallOfFameModal })),
);
const TankzorsProModal = lazy(() =>
  import('./components/TankzorsProModal').then((m) => ({ default: m.TankzorsProModal })),
);

interface AckResponse {
  ok: boolean;
  error?: string;
  room?: RoomPublicState | null;
  serverNow?: number;
}

export default function App() {
  const playerIdRef = useRef<string>(getOrCreatePlayerId());
  const savedProfile = useRef(loadProfile());

  const [profile, setProfile] = useState<{
    name: string;
    tagName?: string;
    avatarId: number;
    avatarUrl?: string | null;
  } | null>(() => {
    const p = savedProfile.current;
    if (p && p.name.trim().length >= 2) {
      return {
        name: p.name.trim(),
        tagName: p.tagName ?? '',
        avatarId: p.avatarId,
        avatarUrl: p.avatarUrl ?? null,
      };
    }
    return null;
  });
  const [editingProfile, setEditingProfile] = useState<boolean>(!savedProfile.current?.name);
  const [scienceImportOpen, setScienceImportOpen] = useState(false);
  const [hallOfFameOpen, setHallOfFameOpen] = useState(false);
  const [tankzorsOpen, setTankzorsOpen] = useState(false);

  const [showOfflineBanner, setShowOfflineBanner] = useState(false);
  const [lobbyRooms, setLobbyRooms] = useState<LobbyRoomSummary[]>([]);
  const [lobbyLoading, setLobbyLoading] = useState(true);
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [countdownVal, setCountdownVal] = useState<number>(3);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(() => sound.isEnabled());
  const [snowEnabled, setSnowEnabled] = useState(() => {
    try {
      return localStorage.getItem('tocdo_snow_enabled') === 'true';
    } catch {
      return true;
    }
  });
  const [colorMode, setColorMode] = useState<ColorMode>(() => {
    try {
      return localStorage.getItem('tocdo_color_mode') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'dark';
    }
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const profileRef = useRef(profile);
  profileRef.current = profile;
  const roomRef = useRef<RoomPublicState | null>(room);
  roomRef.current = room;
  const identifySeqRef = useRef(0);
  const offlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const pendingFinishRef = useRef<{
    proof: FinishProof;
    resolve: (err: string | null) => void;
  } | null>(null);
  const pendingGiveUpRef = useRef<{
    reason: string;
    isGiveUp?: boolean;
    isMistakeLimit?: boolean;
  } | null>(null);

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clockSyncedRef = useRef(false);
  const syncClock = useCallback((serverNow?: number) => {
    if (typeof serverNow === 'number' && Number.isFinite(serverNow)) {
      const nextOffset = serverNow - Date.now();
      setClockOffsetMs((prev) => {
        if (!clockSyncedRef.current || Math.abs(nextOffset - prev) > 1500) {
          clockSyncedRef.current = true;
          return nextOffset;
        }
        return prev;
      });
    }
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled(sound.toggle());
  }, []);

  const handleToggleSnow = useCallback(() => {
    setSnowEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tocdo_snow_enabled', next ? 'true' : 'false');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleToggleColorMode = useCallback(() => {
    setColorMode((prev) => {
      const next: ColorMode = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('tocdo_color_mode', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Prune stale localStorage board snapshots on startup
  useEffect(() => {
    pruneOldSnapshots();
  }, []);

  // Keep Cloud Run / reverse-proxy HTTP session warm while player is inside an active room
  useEffect(() => {
    if (!room) return;
    const pingHealth = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetch('/api/health', { cache: 'no-store' }).catch(() => {
        // Ignore transient network errors; socket reconnect handles recovery
      });
    };
    const id = setInterval(pingHealth, 25_000);
    return () => clearInterval(id);
  }, [room !== null]);

  // Socket.IO connection & authoritative event listeners
  useEffect(() => {
    const socket = getSocket();

    const clearOfflineTimer = () => {
      if (offlineTimerRef.current) {
        clearTimeout(offlineTimerRef.current);
        offlineTimerRef.current = null;
      }
    };

    const scheduleOfflineBanner = (delayMs = 12_000) => {
      if (offlineTimerRef.current) return;
      offlineTimerRef.current = setTimeout(() => {
        offlineTimerRef.current = null;
        if (!socket.connected) {
          setShowOfflineBanner(true);
        }
      }, delayMs);
    };

    const flushPendingActions = () => {
      const pendingFinish = pendingFinishRef.current;
      if (pendingFinish && socket.connected) {
        pendingFinishRef.current = null;
        socket.emit('round:finish', { proof: pendingFinish.proof }, (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok) {
            if (res.room) setRoom(res.room);
            pendingFinish.resolve(null);
          } else {
            pendingFinish.resolve(res?.error || 'Không thể xác nhận hoàn thành.');
          }
        });
      }

      const pendingGiveUp = pendingGiveUpRef.current;
      if (pendingGiveUp && socket.connected) {
        pendingGiveUpRef.current = null;
        socket.emit('round:fail', pendingGiveUp, (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.room) setRoom(res.room);
        });
      }
    };

    const identify = (allowNullRetry = true) => {
      const seq = ++identifySeqRef.current;
      const p = profileRef.current;
      socket.emit(
        'player:identify',
        {
          playerId: playerIdRef.current,
          name: p?.name ?? '',
          tagName: p?.tagName ?? '',
          avatarId: p?.avatarId ?? 0,
          avatarUrl: p?.avatarUrl ?? null,
        },
        (res?: AckResponse) => {
          if (seq !== identifySeqRef.current) return;
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok && res.room) {
            setRoom(res.room);
            setEditingProfile(false);
            if (
              res.room.status === 'countdown' &&
              res.room.round &&
              res.room.round.countdownValue !== null
            ) {
              setCountdownVal(res.room.round.countdownValue);
            }
            flushPendingActions();
          } else if (res?.ok && res.room === null) {
            if (roomRef.current && allowNullRetry) {
              setTimeout(() => {
                if (seq === identifySeqRef.current && socket.connected && roomRef.current) {
                  identify(false);
                }
              }, 1200);
              return;
            }
            if (pendingFinishRef.current) {
              pendingFinishRef.current.resolve(null);
              pendingFinishRef.current = null;
            }
            pendingGiveUpRef.current = null;
            setRoom((prev) => {
              if (prev) {
                pushToast('Phiên phòng trước đã hết hạn hoặc bị đóng.', 'warning');
              }
              return null;
            });
          }
        },
      );
    };

    const onConnect = () => {
      clearOfflineTimer();
      setShowOfflineBanner(false);
      identify();
    };

    const onDisconnect = (reason: string) => {
      // Only show offline view if socket stays unable to connect past the silent retry window
      if (reason === 'io server disconnect') {
        setTimeout(() => {
          if (!socket.connected) {
            socket.connect();
          }
        }, 1500);
      }
      const delay = typeof navigator !== 'undefined' && navigator.onLine === false ? 4_000 : 12_000;
      scheduleOfflineBanner(delay);
    };

    const onConnectError = () => {
      const delay = typeof navigator !== 'undefined' && navigator.onLine === false ? 4_000 : 12_000;
      scheduleOfflineBanner(delay);
    };

    const onWindowOffline = () => {
      clearOfflineTimer();
      scheduleOfflineBanner(4_000);
    };

    const onWindowOnline = () => {
      if (!socket.connected) {
        clearOfflineTimer();
        scheduleOfflineBanner(10_000);
        socket.connect();
      } else {
        identify();
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      const awayMs = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
      hiddenAtRef.current = null;
      if (!socket.connected) {
        socket.connect();
      } else if (awayMs >= 5_000) {
        identify();
      }
    };

    const onLobbyUpdate = (data: { rooms: LobbyRoomSummary[]; serverNow?: number }) => {
      setLobbyRooms(Array.isArray(data?.rooms) ? data.rooms : []);
      setLobbyLoading(false);
      syncClock(data?.serverNow);
    };

    const onRoomUpdate = (data: {
      room: RoomPublicState;
      toast?: { message: string; tone?: ToastItem['tone'] };
    }) => {
      if (data?.room) {
        syncClock(data.room.serverNow);
        setRoom(data.room);
      }
      if (data?.toast?.message) {
        pushToast(data.toast.message, data.toast.tone ?? 'info');
      }
    };

    const onRoomKicked = (data: { reason?: string }) => {
      setRoom(null);
      sound.playEliminated();
      pushToast(data?.reason || 'Bạn đã bị mời ra khỏi phòng.', 'error');
    };

    const onCountdown = (data: { value: number; serverNow?: number }) => {
      syncClock(data?.serverNow);
      setCountdownVal(data.value);
      sound.playCountdown(data.value);
    };

    const onRoundStart = (data: { room: RoomPublicState; serverNow?: number }) => {
      syncClock(data?.serverNow);
      setCountdownVal(0);
      sound.playGo();
      if (data?.room) setRoom(data.room);
    };

    const onRoundProgress = (data: { entries: RoundPlayerEntry[] }) => {
      if (!Array.isArray(data?.entries)) return;
      setRoom((prev) => {
        if (!prev || !prev.round) return prev;
        return {
          ...prev,
          round: {
            ...prev.round,
            entries: data.entries,
          },
        };
      });
    };

    const onRoundFinish = (data: {
      playerId: string;
      name: string;
      rank: number;
      room: RoomPublicState;
    }) => {
      if (data?.room) {
        syncClock(data.room.serverNow);
        setRoom(data.room);
      }
      if (data.playerId !== playerIdRef.current) {
        sound.playPlayerFinished();
        pushToast(`${data.name} vừa về đích hạng #${data.rank}!`, 'success');
      }
    };

    const onRoundFail = (data: {
      playerId: string;
      name: string;
      reason: string;
      forfeited?: boolean;
      eliminatedAtRound: number | null;
      room: RoomPublicState;
    }) => {
      if (data?.room) {
        syncClock(data.room.serverNow);
        setRoom(data.room);
      }
      if (data.playerId !== playerIdRef.current) {
        if (data.forfeited) {
          pushToast(`${data.name}: ${data.reason} (+10:00).`, 'warning');
        } else {
          const suffix = data.eliminatedAtRound ? ` (bị loại ở màn ${data.eliminatedAtRound})` : '';
          pushToast(`${data.name}: ${data.reason}${suffix}`, 'warning');
        }
      }
    };

    const onRoundEnd = (data: { room: RoomPublicState; endedReason?: 'all_done' | 'timeout' }) => {
      if (data?.room) {
        syncClock(data.room.serverNow);
        setRoom(data.room);
        if (data.endedReason === 'timeout') {
          pushToast('Đã hết 10 phút! Vòng chơi kết thúc.', 'warning');
        }
        if (
          data.room.config.mode === 'single' &&
          data.room.round?.entries.some((e) => e.status === 'finished')
        ) {
          sound.playFanfare();
        }
      }
    };

    const onSeriesUpdate = (data: { room: RoomPublicState }) => {
      if (data?.room) {
        syncClock(data.room.serverNow);
        setRoom(data.room);
      }
    };

    const onSeriesEnd = (data: { room: RoomPublicState; earlyEnded?: boolean }) => {
      if (data?.room) {
        syncClock(data.room.serverNow);
        setRoom(data.room);
        if (data.earlyEnded) {
          sound.playEliminated();
          pushToast('Tất cả người chơi đã bị loại — Series kết thúc sớm.', 'warning');
        } else {
          sound.playFanfare();
        }
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('lobby:update', onLobbyUpdate);
    socket.on('room:update', onRoomUpdate);
    socket.on('room:kicked', onRoomKicked);
    socket.on('round:countdown', onCountdown);
    socket.on('round:start', onRoundStart);
    socket.on('round:progress', onRoundProgress);
    socket.on('round:finish', onRoundFinish);
    socket.on('round:fail', onRoundFail);
    socket.on('round:end', onRoundEnd);
    socket.on('series:update', onSeriesUpdate);
    socket.on('series:end', onSeriesEnd);
    window.addEventListener('offline', onWindowOffline);
    window.addEventListener('online', onWindowOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (socket.connected) {
      onConnect();
    } else {
      scheduleOfflineBanner(12_000);
    }

    return () => {
      clearOfflineTimer();
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('lobby:update', onLobbyUpdate);
      socket.off('room:update', onRoomUpdate);
      socket.off('room:kicked', onRoomKicked);
      socket.off('round:countdown', onCountdown);
      socket.off('round:start', onRoundStart);
      socket.off('round:progress', onRoundProgress);
      socket.off('round:finish', onRoundFinish);
      socket.off('round:fail', onRoundFail);
      socket.off('round:end', onRoundEnd);
      socket.off('series:update', onSeriesUpdate);
      socket.off('series:end', onSeriesEnd);
      window.removeEventListener('offline', onWindowOffline);
      window.removeEventListener('online', onWindowOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [pushToast, syncClock]);

  const handleSaveProfile = (
    name: string,
    avatarId: number,
    avatarUrl?: string | null,
    tagName?: string,
  ) => {
    const next = {
      name,
      tagName: tagName ?? profile?.tagName ?? '',
      avatarId,
      avatarUrl: avatarUrl ?? null,
    };
    setProfile(next);
    saveProfile(next);
    setEditingProfile(false);
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('player:identify', {
        playerId: playerIdRef.current,
        name,
        tagName: next.tagName,
        avatarId,
        avatarUrl: next.avatarUrl,
      });
    }
  };

  const handleRefreshLobby = () => {
    const socket = getSocket();
    socket.emit('lobby:get');
  };

  const handleCreateRoom = (payload: {
    roomName: string;
    maxPlayers: number;
    password: string;
  }): Promise<string | null> => {
    return new Promise((resolve) => {
      const socket = getSocket();
      socket.emit(
        'room:create',
        {
          ...payload,
          playerName: profile?.name,
          tagName: profile?.tagName ?? '',
          avatarId: profile?.avatarId,
          avatarUrl: profile?.avatarUrl ?? null,
        },
        (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok && res.room) {
            identifySeqRef.current += 1;
            setRoom(res.room);
            resolve(null);
          } else {
            resolve(res?.error || 'Không thể tạo phòng. Vui lòng thử lại.');
          }
        },
      );
    });
  };

  const handleJoinRoom = (roomId: string, password = ''): Promise<string | null> => {
    return new Promise((resolve) => {
      const socket = getSocket();
      socket.emit(
        'room:join',
        {
          roomId,
          password,
          playerName: profile?.name,
          tagName: profile?.tagName ?? '',
          avatarId: profile?.avatarId,
          avatarUrl: profile?.avatarUrl ?? null,
        },
        (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok && res.room) {
            identifySeqRef.current += 1;
            setRoom(res.room);
            resolve(null);
          } else {
            const msg = res?.error || 'Không thể vào phòng.';
            if (!password) pushToast(msg, 'error');
            resolve(msg);
          }
        },
      );
    });
  };

  const handleLeaveRoom = () => {
    pendingFinishRef.current = null;
    pendingGiveUpRef.current = null;
    const socket = getSocket();
    socket.emit('room:leave', () => {
      setRoom(null);
    });
    setRoom(null);
  };

  const handleSetReady = (ready: boolean) => {
    getSocket().emit('room:setReady', { ready }, (res?: AckResponse) => {
      if (res && !res.ok && res.error) pushToast(res.error, 'error');
    });
  };

  const handleTransferHost = (targetPlayerId: string) => {
    getSocket().emit('room:transferHost', { targetPlayerId }, (res?: AckResponse) => {
      if (res && !res.ok && res.error) pushToast(res.error, 'error');
    });
  };

  const handleKick = (targetPlayerId: string) => {
    getSocket().emit('room:kick', { targetPlayerId }, (res?: AckResponse) => {
      if (res && !res.ok && res.error) pushToast(res.error, 'error');
    });
  };

  const handleSetConfig = (
    mode: GameMode,
    games: GameType[],
    jigsawImageId?: JigsawImageId,
    millionaireConfig?: MillionaireConfig,
    bomberConfig?: BomberConfig,
    supermindConfig?: SupermindConfig,
    tankpvpConfig?: TankPvpConfig,
    gunboundConfig?: GunboundConfig,
  ) => {
    getSocket().emit(
      'room:setConfig',
      {
        mode,
        games,
        jigsawImageId,
        millionaireConfig,
        bomberConfig,
        supermindConfig,
        tankpvpConfig,
        gunboundConfig,
      },
      (res?: AckResponse) => {
        if (res && !res.ok && res.error) pushToast(res.error, 'error');
      },
    );
  };

  const handleSetBomberTeam = (team: BomberTeam, targetPlayerId?: string) => {
    getSocket().emit(
      'bomber:setTeam',
      { team, targetPlayerId },
      (res?: AckResponse) => {
        if (res && !res.ok && res.error) pushToast(res.error, 'error');
      },
    );
  };

  const handleSetTankPvpTeam = (team: TankPvpTeam, targetPlayerId?: string) => {
    getSocket().emit(
      'tankpvp:setTeam',
      { team, targetPlayerId },
      (res?: AckResponse) => {
        if (res && !res.ok && res.error) pushToast(res.error, 'error');
      },
    );
  };

  const handleSetGunboundTeam = (team: GunboundTeam, targetPlayerId?: string) => {
    getSocket().emit(
      'gunbound:setTeam',
      { team, targetPlayerId },
      (res?: AckResponse) => {
        if (res && !res.ok && res.error) pushToast(res.error, 'error');
      },
    );
  };

  const handleSetGunboundMobile = (mobile: GunboundMobileId, targetPlayerId?: string) => {
    getSocket().emit(
      'gunbound:setMobile',
      { mobile, targetPlayerId },
      (res?: AckResponse) => {
        if (res && !res.ok && res.error) pushToast(res.error, 'error');
      },
    );
  };

  const handleSetGunboundMap = (mapId: GunboundMapChoice) => {
    getSocket().emit(
      'gunbound:setMap',
      { mapId },
      (res?: AckResponse) => {
        if (res && !res.ok && res.error) pushToast(res.error, 'error');
      },
    );
  };

  const handlePrepareSupermind = useCallback(
    (topic: SupermindTopic, mode: SupermindMode): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        if (!socket.connected) {
          resolve('Mất kết nối máy chủ, không thể nạp bộ câu hỏi.');
          return;
        }
        socket.emit('supermind:prepareDeck', { topic, mode }, (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.room) setRoom(res.room);
          if (res?.ok) {
            resolve(null);
          } else {
            resolve(res?.error || 'Không thể nạp bộ câu hỏi.');
          }
        });
      });
    },
    [syncClock],
  );

  const handleStartGame = () => {
    getSocket().emit('game:start', (res?: AckResponse) => {
      if (res && !res.ok && res.error) {
        sound.playError();
        pushToast(res.error, 'warning');
      }
    });
  };

  const handleProgress = useCallback((progress: number, moves: number, extra?: GameProgressExtra) => {
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('round:progress', { progress, moves, extra });
    }
  }, []);

  const handleFinish = useCallback(
    (proof: FinishProof): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        if (!socket.connected) {
          // Queue submission silently and replay right after reconnect finishes
          pendingFinishRef.current = { proof, resolve };
          socket.connect();
          return;
        }
        let settled = false;
        const finishResolve = (err: string | null) => {
          if (settled) return;
          settled = true;
          resolve(err);
        };
        pendingFinishRef.current = { proof, resolve: finishResolve };
        socket.emit('round:finish', { proof }, (res?: AckResponse) => {
          if (pendingFinishRef.current?.proof === proof) {
            pendingFinishRef.current = null;
          }
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok) {
            if (res.room) setRoom(res.room);
            finishResolve(null);
          } else {
            finishResolve(res?.error || 'Không thể xác nhận hoàn thành.');
          }
        });
      });
    },
    [syncClock],
  );

  const handleRoundFail = useCallback(
    (reason: string, options?: { isGiveUp?: boolean; isMistakeLimit?: boolean }) => {
      const payload = {
        reason,
        isGiveUp: Boolean(options?.isGiveUp),
        isMistakeLimit: Boolean(options?.isMistakeLimit),
      };
      const socket = getSocket();
      if (!socket.connected) {
        pendingGiveUpRef.current = payload;
        socket.connect();
        return;
      }
      pendingGiveUpRef.current = payload;
      socket.emit('round:fail', payload, (res?: AckResponse) => {
        pendingGiveUpRef.current = null;
        if (res?.serverNow) syncClock(res.serverNow);
        if (res?.room) setRoom(res.room);
      });
    },
    [syncClock],
  );

  const handleGiveUp = useCallback(() => {
    handleRoundFail('Bỏ cuộc', { isGiveUp: true });
  }, [handleRoundFail]);

  const handleNextSeriesRound = () => {
    getSocket().emit('series:next', (res?: AckResponse) => {
      if (res && !res.ok && res.error) pushToast(res.error, 'error');
    });
  };

  const handleReturnToLobby = () => {
    getSocket().emit('room:returnToLobby', (res?: AckResponse) => {
      if (res && !res.ok && res.error) pushToast(res.error, 'error');
    });
  };

  const handleMillionaireAnswer = useCallback(
    (questionIndex: number, option: MillionaireOptionKey): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        socket.emit('millionaire:answer', { questionIndex, option }, (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok) {
            if (res.room) setRoom(res.room);
            resolve(null);
          } else {
            resolve(res?.error || 'Không thể gửi đáp án.');
          }
        });
      });
    },
    [syncClock],
  );

  const handleMillionaireUse5050 = useCallback(
    (questionIndex: number): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        socket.emit('millionaire:use5050', { questionIndex }, (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok) {
            if (res.room) setRoom(res.room);
            resolve(null);
          } else {
            resolve(res?.error || 'Không thể dùng trợ giúp 50:50.');
          }
        });
      });
    },
    [syncClock],
  );

  const handleMillionaireEliminateOne = useCallback(
    (questionIndex: number): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        socket.emit('millionaire:eliminateOne', { questionIndex }, (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok) {
            if (res.room) setRoom(res.room);
            resolve(null);
          } else {
            resolve(res?.error || 'Không thể xóa đáp án sai.');
          }
        });
      });
    },
    [syncClock],
  );

  const handleMillionaireStop = useCallback((): Promise<string | null> => {
    return new Promise((resolve) => {
      const socket = getSocket();
      socket.emit('millionaire:stop', {}, (res?: AckResponse) => {
        if (res?.serverNow) syncClock(res.serverNow);
        if (res?.ok) {
          if (res.room) setRoom(res.room);
          resolve(null);
        } else {
          resolve(res?.error || 'Không thể dừng cuộc chơi.');
        }
      });
    });
  }, [syncClock]);

  const handleSupermindAnswer = useCallback(
    (questionIndex: number, option: SupermindOptionKey): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        socket.emit('supermind:answer', { questionIndex, option }, (res?: AckResponse) => {
          if (res?.serverNow) syncClock(res.serverNow);
          if (res?.ok) {
            if (res.room) setRoom(res.room);
            resolve(null);
          } else {
            resolve(res?.error || 'Không thể gửi đáp án.');
          }
        });
      });
    },
    [syncClock],
  );

  const handleSupermindQuit = useCallback((): Promise<string | null> => {
    return new Promise((resolve) => {
      const socket = getSocket();
      socket.emit('supermind:quit', (res?: AckResponse) => {
        if (res?.serverNow) syncClock(res.serverNow);
        if (res?.ok) {
          if (res.room) setRoom(res.room);
          resolve(null);
        } else {
          const msg = res?.error || 'Không thể thoát game.';
          pushToast(msg, 'error');
          resolve(msg);
        }
      });
    });
  }, [pushToast, syncClock]);

  const myPlayerId = playerIdRef.current;

  // Determine active screen cleanly from authoritative state machine
  let screenContent = null;

  if (!room && (!profile || editingProfile)) {
    screenContent = (
      <ProfileScreen
        initialName={profile?.name ?? savedProfile.current?.name ?? ''}
        initialTagName={profile?.tagName ?? savedProfile.current?.tagName ?? ''}
        initialAvatarId={profile?.avatarId ?? savedProfile.current?.avatarId ?? 0}
        initialAvatarUrl={profile?.avatarUrl ?? savedProfile.current?.avatarUrl ?? null}
        isEditing={Boolean(profile && editingProfile)}
        snowEnabled={snowEnabled}
        colorMode={colorMode}
        onToggleColorMode={handleToggleColorMode}
        onToggleSnow={handleToggleSnow}
        onCancelEdit={profile ? () => setEditingProfile(false) : undefined}
        onSubmit={handleSaveProfile}
      />
    );
  } else if (!room && profile) {
    screenContent = (
      <LobbyScreen
        playerName={profile.name}
        tagName={profile.tagName}
        avatarId={profile.avatarId}
        avatarUrl={profile.avatarUrl}
        rooms={lobbyRooms}
        loading={lobbyLoading}
        connected={!showOfflineBanner}
        soundEnabled={soundEnabled}
        snowEnabled={snowEnabled}
        colorMode={colorMode}
        onToggleColorMode={handleToggleColorMode}
        onToggleSound={handleToggleSound}
        onToggleSnow={handleToggleSnow}
        onEditProfile={() => setEditingProfile(true)}
        onOpenScienceImport={() => setScienceImportOpen(true)}
        onOpenHallOfFame={() => setHallOfFameOpen(true)}
        onOpenTankzors={() => setTankzorsOpen(true)}
        onRefresh={handleRefreshLobby}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
      />
    );
  } else if (room) {
    if (room.status === 'waiting') {
      screenContent = (
        <WaitingRoomScreen
          room={room}
          myPlayerId={myPlayerId}
          soundEnabled={soundEnabled}
          snowEnabled={snowEnabled}
          colorMode={colorMode}
          onToggleColorMode={handleToggleColorMode}
          onToggleSound={handleToggleSound}
          onToggleSnow={handleToggleSnow}
          onLeave={handleLeaveRoom}
          onSetReady={handleSetReady}
          onTransferHost={handleTransferHost}
          onKick={handleKick}
          onSetConfig={handleSetConfig}
          onPrepareSupermind={handlePrepareSupermind}
          onSetBomberTeam={handleSetBomberTeam}
          onSetTankPvpTeam={handleSetTankPvpTeam}
          onSetGunboundTeam={handleSetGunboundTeam}
          onSetGunboundMobile={handleSetGunboundMobile}
          onSetGunboundMap={handleSetGunboundMap}
          onStartGame={handleStartGame}
          onOpenScienceImport={() => setScienceImportOpen(true)}
          onOpenHallOfFame={() => setHallOfFameOpen(true)}
        />
      );
    } else if (room.status === 'countdown' && room.round) {
      const myEntry = room.round.entries.find((e) => e.playerId === myPlayerId);
      screenContent = (
        <CountdownOverlay
          value={countdownVal}
          gameType={room.round.gameType}
          roundIndex={room.round.index}
          totalRounds={room.round.totalRounds}
          isSpectating={myEntry?.status === 'spectating'}
        />
      );
    } else if (room.status === 'playing' && room.round) {
      const myEntry = room.round.entries.find((e) => e.playerId === myPlayerId);
      const stayInPlayScreen =
        myEntry?.status === 'playing' ||
        room.round.gameType === 'millionaire' ||
        room.round.gameType === 'supermind';
      if (stayInPlayScreen) {
        screenContent = (
          <PlayScreen
            room={room}
            myPlayerId={myPlayerId}
            clockOffsetMs={clockOffsetMs}
            soundEnabled={soundEnabled}
            snowEnabled={snowEnabled}
            colorMode={colorMode}
            onToggleColorMode={handleToggleColorMode}
            onToggleSound={handleToggleSound}
            onToggleSnow={handleToggleSnow}
            onProgress={handleProgress}
            onFinish={handleFinish}
            onFail={handleRoundFail}
            onGiveUp={handleGiveUp}
            onMillionaireAnswer={handleMillionaireAnswer}
            onMillionaireUse5050={handleMillionaireUse5050}
            onMillionaireEliminateOne={handleMillionaireEliminateOne}
            onMillionaireStop={handleMillionaireStop}
            onSupermindAnswer={handleSupermindAnswer}
            onSupermindQuit={handleSupermindQuit}
            onToast={pushToast}
          />
        );
      } else {
        // Finished early, failed, or spectating eliminated player
        screenContent = (
          <ResultsScreen
            room={room}
            myPlayerId={myPlayerId}
            clockOffsetMs={clockOffsetMs}
            soundEnabled={soundEnabled}
            snowEnabled={snowEnabled}
            colorMode={colorMode}
            onToggleColorMode={handleToggleColorMode}
            onToggleSound={handleToggleSound}
            onToggleSnow={handleToggleSnow}
            onNextSeriesRound={handleNextSeriesRound}
            onReturnToLobby={handleReturnToLobby}
            onLeaveRoom={handleLeaveRoom}
          />
        );
      }
    } else {
      // round_end or series_end
      screenContent = (
        <ResultsScreen
          room={room}
          myPlayerId={myPlayerId}
          clockOffsetMs={clockOffsetMs}
          soundEnabled={soundEnabled}
          snowEnabled={snowEnabled}
          colorMode={colorMode}
          onToggleColorMode={handleToggleColorMode}
          onToggleSound={handleToggleSound}
          onToggleSnow={handleToggleSnow}
          onNextSeriesRound={handleNextSeriesRound}
          onReturnToLobby={handleReturnToLobby}
          onLeaveRoom={handleLeaveRoom}
        />
      );
    }
  }

  return (
    <div className="app-theme-root" data-theme={colorMode}>
      <SnowfallOverlay enabled={snowEnabled} subtle={room?.status === 'playing'} />

      {/* Offline warning banner — shown only when connection genuinely fails after silent retries */}
      {showOfflineBanner && (
        <div
          role="alert"
          className="fixed top-0 inset-x-0 z-[60] bg-[#EF4444] text-white text-xs sm:text-sm font-semibold py-2 px-4 flex flex-wrap items-center justify-center gap-2.5 shadow-lg"
        >
          <span className="inline-flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Không thể kết nối máy chủ — tiến độ bàn chơi đã được lưu, đang thử kết nối lại...
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              const s = getSocket();
              if (!s.connected) {
                s.connect();
              }
            }}
            className="min-h-[34px] px-3 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Thử kết nối lại</span>
          </button>
        </div>
      )}

      <Suspense
        fallback={
          <div className="min-h-[60vh] flex items-center justify-center text-sm font-semibold opacity-80">
            Đang tải giao diện...
          </div>
        }
      >
        {screenContent}
      </Suspense>

      {scienceImportOpen && (
        <Suspense fallback={null}>
          <ScienceImportModal
            open={scienceImportOpen}
            onClose={() => setScienceImportOpen(false)}
            onToast={pushToast}
          />
        </Suspense>
      )}

      {hallOfFameOpen && (
        <Suspense fallback={null}>
          <HallOfFameModal
            open={hallOfFameOpen}
            onClose={() => setHallOfFameOpen(false)}
          />
        </Suspense>
      )}

      {tankzorsOpen && (
        <Suspense fallback={null}>
          <TankzorsProModal
            open={tankzorsOpen}
            onClose={() => setTankzorsOpen(false)}
          />
        </Suspense>
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
