import { create } from 'zustand';
import type { Mode, OnlineUser } from '../lib/types';

export interface Toast { id: number; title: string; message?: string; kind: 'info' | 'success' | 'error' | 'achievement' }
export interface IncomingChallenge { id: string; from: { id: number; username: string }; mode: Mode; shotClock: number; rated: boolean }
export interface OutgoingChallenge { id: string; to: OnlineUser; mode: Mode; shotClock: number }

interface AppState {
  online: OnlineUser[];
  incoming: IncomingChallenge[];
  outgoing: OutgoingChallenge | null;
  connected: boolean;
  toasts: Toast[];
  setOnline: (u: OnlineUser[]) => void;
  addIncoming: (c: IncomingChallenge) => void;
  removeIncoming: (id: string) => void;
  setOutgoing: (c: OutgoingChallenge | null) => void;
  setConnected: (v: boolean) => void;
  pushToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const useApp = create<AppState>((set) => ({
  online: [],
  incoming: [],
  outgoing: null,
  connected: true,
  toasts: [],
  setOnline: (online) => set({ online }),
  addIncoming: (c) => set((s) => ({ incoming: [...s.incoming.filter((x) => x.id !== c.id), c] })),
  removeIncoming: (id) => set((s) => ({ incoming: s.incoming.filter((x) => x.id !== id) })),
  setOutgoing: (outgoing) => set({ outgoing }),
  setConnected: (connected) => set({ connected }),
  pushToast: (t) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.kind === 'achievement' ? 7000 : 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));
