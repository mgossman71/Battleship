import type { Clip } from './clips';

/**
 * Bridge between the game logic and the cinematic overlay. The overlay registers a player when
 * it mounts; play() resolves when the clips have finished or been skipped (immediately if no
 * player is available, e.g. without WebGL).
 */
type Player = (clips: Clip[]) => Promise<void>;
let player: Player | null = null;

export function registerPlayer(p: Player | null) {
  player = p;
}

export function hasPlayer() {
  return !!player;
}

export async function playClips(clips: Clip[]): Promise<void> {
  if (!player || !clips.length) return;
  try {
    await player(clips);
  } catch (e) {
    console.warn('cinematic failed', e);
  }
}

import { create } from 'zustand';
/** Whether the full-screen cinematic is showing (the war room pauses its own rendering meanwhile). */
export const useCine = create<{ visible: boolean; set: (v: boolean) => void }>((set) => ({ visible: false, set: (visible) => set({ visible }) }));
