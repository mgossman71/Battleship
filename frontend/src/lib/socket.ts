import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Subscribe to the socket instance being replaced (login, logout, account switch). */
export function subscribeSocket(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function connectSocket(): Socket {
  if (socket) return socket;
  // Same-origin WebSocket; the httpOnly session cookie authenticates the handshake.
  socket = io({
    path: '/socket.io',
    withCredentials: true,
    // Start on HTTP long-polling and upgrade to WebSocket when the network allows it. This
    // connects through any reverse proxy; one that blocks WebSocket upgrades only costs a
    // little efficiency instead of breaking live updates.
    transports: ['polling', 'websocket'],
  });
  changed();
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

/** Open a brand-new socket, e.g. after login, so it authenticates with the current session. */
export function reconnectSocket(): Socket {
  disconnectSocket();
  return connectSocket();
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
    changed();
  }
}

/** Emit with an acknowledgement, as a promise. Resolves with an error result if not connected in time. */
export function request<T = any>(event: string, payload: unknown, timeoutMs = 10000): Promise<T> {
  const s = connectSocket();
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: 'No answer from the server. Check your connection.' } as T), timeoutMs);
    s.emit(event, payload, (r: T) => {
      clearTimeout(t);
      resolve(r);
    });
  });
}
