import type { ClassBuilder } from './index';
import { gunMount, bofors, oerlikon, house, funnel, poleMast, director, searchlight, lifeboat, anchors, railings, portholes, torpedoMount, depthChargeRack } from '../parts';

/** Fleet destroyer: five enclosed 5-inch mounts, two raked stacks, quintuple torpedo mounts. */
export const buildDestroyer: ClassBuilder = (p, hull) => {
  const L = hull.p.L, B = hull.p.B;
  const dy = (x: number) => hull.deckY(x);
  const mid = dy(L * 0.5);
  const s = 0.52;

  gunMount(p, L * 0.84, dy(L * 0.84), 0, s, 0);
  p.block(0.6, 0.18, 0.62, [L * 0.77, dy(L * 0.77), 0], 'paint', 0.03);
  gunMount(p, L * 0.77, dy(L * 0.77) + 0.18, 0, s, 0);
  // Bridge
  house(p, L * 0.67, mid, 1.15, 0.3, B * 0.66);
  house(p, L * 0.675, mid + 0.3, 0.85, 0.26, B * 0.55, true);
  house(p, L * 0.68, mid + 0.56, 0.55, 0.2, B * 0.42, true);
  director(p, L * 0.68, mid + 0.76, 0.55);
  const mast = poleMast(p, L * 0.62, mid + 0.56, 1.4, 0.12, true);
  // Stacks and torpedoes
  house(p, L * 0.5, mid, 2.2, 0.16, B * 0.42);
  const f1 = funnel(p, L * 0.56, mid + 0.16, 0.85, 0.2, 0.16);
  const f2 = funnel(p, L * 0.45, mid + 0.16, 0.8, 0.2, 0.16);
  torpedoMount(p, L * 0.5, mid + 0.16, 0.15);
  torpedoMount(p, L * 0.38, mid, -0.12);
  // Aft deckhouse and mounts
  house(p, L * 0.29, mid, 1.0, 0.18, B * 0.5);
  gunMount(p, L * 0.31, mid + 0.18, 0, s, Math.PI);
  gunMount(p, L * 0.21, dy(L * 0.21), 0, s, Math.PI);
  gunMount(p, L * 0.12, dy(L * 0.12), 0, s, Math.PI);
  for (const side of [1, -1]) {
    bofors(p, L * 0.6, mid, side * B * 0.32, false);
    bofors(p, L * 0.25, mid + 0.18, side * 0.25, false);
    oerlikon(p, L * 0.7, mid + 0.3, side * B * 0.34, side * 1.3);
    oerlikon(p, L * 0.42, mid, side * (hull.halfWidthAt(L * 0.42, mid) - 0.08), side * 1.4);
    depthChargeRack(p, L * 0.03, dy(L * 0.03), side * 0.25);
    searchlight(p, [L * 0.53, mid + 0.16, side * 0.25]);
    lifeboat(p, L * 0.5, mid, side * B * 0.34, side as 1 | -1, 0.5);
  }
  anchors(p, hull);
  railings(p, hull, L * 0.01, L * 0.98);
  portholes(p, hull, L * 0.55, L * 0.88, 0.2, 0.32);
  return { funnels: [f1, f2], mastheads: [mast], numberAt: L * 0.82 };
};
