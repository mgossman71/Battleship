import { create } from 'zustand';

export type CineMode = 'full' | 'short' | 'off';
export type Quality = 'auto' | 'high' | 'medium' | 'low';
export type ViewMode = '3d' | 'flat';

interface Settings {
  cinematics: CineMode;
  quality: Quality;
  view: ViewMode;
  sound: boolean;
  volume: number;
  set: (p: Partial<Omit<Settings, 'set'>>) => void;
}

const KEY = 'irontide_settings';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const isPhone = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;

function load(): Omit<Settings, 'set'> {
  const defaults = { cinematics: 'full' as CineMode, quality: 'auto' as Quality, view: (isPhone() || !hasWebGL() ? 'flat' : '3d') as ViewMode, sound: true, volume: 0.8 };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const merged = { ...defaults, ...raw };
    if (!hasWebGL()) { merged.view = 'flat'; merged.cinematics = 'off'; }
    return merged;
  } catch {
    return defaults;
  }
}

export const webglAvailable = typeof document !== 'undefined' ? hasWebGL() : false;

export const useSettings = create<Settings>((set, get) => ({
  ...load(),
  set: (p) => {
    set(p);
    const { set: _s, ...rest } = get();
    try { localStorage.setItem(KEY, JSON.stringify(rest)); } catch {}
  },
}));

/** Resolve "auto" quality from the device. */
export function effectiveQuality(q: Quality): 'high' | 'medium' | 'low' {
  if (q !== 'auto') return q;
  const mem = (navigator as any).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  if (isPhone() || mem <= 3 || cores <= 4) return 'low';
  if (mem <= 6 || cores <= 6) return 'medium';
  return 'high';
}
