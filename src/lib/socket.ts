import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { getOrCreatePlayerId } from '../utils/storage';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    const serverUrl = import.meta.env.VITE_SERVER_URL?.trim();
    socketInstance = io(serverUrl || undefined, {
      autoConnect: true,
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 8000,
      randomizationFactor: 0.5,
      timeout: 20000,
      // Prefer direct single-connection WebSocket (avoids proxy long-poll sid mismatches),
      // while automatically falling back to polling when WebSocket is blocked.
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      auth: (cb) => {
        cb({ playerId: getOrCreatePlayerId() });
      },
    });
  }
  return socketInstance;
}
