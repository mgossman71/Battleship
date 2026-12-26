import { create } from 'zustand';
import type { EntryView, MatchView } from '../lib/types';
import { clipsFor } from '../cinematics/clips';
import { playClips, hasPlayer } from '../cinematics/director';
import { useSettings } from './settings';
import { quickSfx } from '../cinematics/quickSfx';

export interface ChatLine { from: number; name: string; text: string; at: number }
interface QueueItem { entry: EntryView | null; state: MatchView }

interface GameState {
  gameId: number | null;
  view: MatchView | null;
  playing: boolean;
  queue: QueueItem[];
  chat: ChatLine[];
  opponentOnline: boolean;
  rematchOffered: string | null;
  /** Cells of the latest event, for a flash on the boards. */
  flash: { board: 'enemy' | 'own'; cells: { x: number; y: number }[]; seq: number } | null;
  reset: (gameId: number) => void;
  setInitial: (v: MatchView, opponentOnline: boolean) => void;
  enqueue: (item: QueueItem) => void;
  addChat: (c: ChatLine) => void;
  setOpponentOnline: (v: boolean) => void;
  setRematchOffered: (by: string | null) => void;
}

export const useGame = create<GameState>((set, get) => {
  async function drain() {
    if (get().playing) return;
    set({ playing: true });
    try {
      while (get().queue.length) {
        const [item, ...rest] = get().queue;
        set({ queue: rest });
        const before = get().view;
        if (item.entry && before && item.entry.seq <= before.log.length) {
          // Already reflected (e.g. a resync arrived first).
          if (item.state.log.length >= before.log.length) set({ view: item.state });
          continue;
        }
        const cine = useSettings.getState().cinematics;
        const clips = clipsFor(item.entry, before, item.state);
        if (cine !== 'off' && hasPlayer() && clips.length && !document.hidden) {
          await playClips(clips);
        } else if (item.entry) {
          quickSfx(item.entry, item.state);
        } else if (clips.length) {
          quickSfx(null, item.state);
        }
        const e = item.entry;
        set({
          view: item.state,
          flash: e?.shots?.length ? { board: e.by === 'you' ? 'enemy' : 'own', cells: e.shots.map((s) => ({ x: s.x, y: s.y })), seq: e.seq } : get().flash,
        });
      }
    } finally {
      set({ playing: false });
    }
  }

  return {
    gameId: null,
    view: null,
    playing: false,
    queue: [],
    chat: [],
    opponentOnline: true,
    rematchOffered: null,
    flash: null,
    reset: (gameId) => set({ gameId, view: null, queue: [], chat: [], playing: false, rematchOffered: null, flash: null, opponentOnline: true }),
    setInitial: (v, opponentOnline) => {
      const cur = get().view;
      // A resync (reconnect) must not roll back past events still queued for playback.
      if (cur && get().playing) {
        set({ opponentOnline });
        return;
      }
      set({ view: v, opponentOnline });
    },
    enqueue: (item) => {
      set((s) => ({ queue: [...s.queue, item] }));
      drain();
    },
    addChat: (c) => set((s) => ({ chat: [...s.chat.slice(-99), c] })),
    setOpponentOnline: (v) => set({ opponentOnline: v }),
    setRematchOffered: (by) => set({ rematchOffered: by }),
  };
});
