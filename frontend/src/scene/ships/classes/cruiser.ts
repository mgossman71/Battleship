import type { ClassBuilder } from './index';
import { mainTurret, gunMount, bofors, oerlikon, house, funnel, tripod, poleMast, director, searchlight, lifeboat, anchors, railings, portholes, aircraft } from '../parts';

/** Heavy cruiser: three triple turrets, two stacks, tower bridge, aircraft hangar aft. */
export const buildCruiser: ClassBuilder = (p, hull) => {
  const L = hull.p.L, B = hull.p.B;
  const dy = (x: number) => hull.deckY(x);
  const mid = dy(L * 0.5);

  mainTurret(p, L * 0.78, dy(L * 0.78), 0.72, 3, 1);
  p.block(0.95, 0.32, 0.95, [L * 0.69, dy(L * 0.69), 0], 'paint', 0.04);
  mainTurret(p, L * 0.69, dy(L * 0.69) + 0.32, 0.72, 3, 1);
  mainTurret(p, L * 0.2, dy(L * 0.2), 0.72, 3, -1);

  house(p, L * 0.47, mid, L * 0.3, 0.42, B * 0.58);
  const sd = mid + 0.42;
  house(p, L * 0.6, sd, 1.4, 0.36, 0.95, true);
  house(p, L * 0.605, sd + 0.36, 1.05, 0.34, 0.78, true);
  house(p, L * 0.61, sd + 0.7, 0.7, 0.3, 0.55, true);
  director(p, L * 0.61, sd + 1.0, 0.7);
  const fore = tripod(p, L * 0.57, sd + 0.7, 1.1);
  const f1 = funnel(p, L * 0.5, sd, 1.05, 0.3, 0.12);
  const f2 = funnel(p, L * 0.41, sd, 1.0, 0.3, 0.12);
  // Hangar and catapults amidships-aft
  house(p, L * 0.31, mid, 1.6, 0.5, B * 0.5);
  director(p, L * 0.31, mid + 0.5, 0.6);
  const main = poleMast(p, L * 0.34, mid + 0.5, 1.6, 0.06, true);
  for (const side of [1, -1]) {
    p.box(1.4, 0.06, 0.1, [L * 0.38, sd + 0.02, side * 0.45], 'dark', [0, side * 0.35, 0]);
    aircraft(p, [L * 0.38, sd + 0.2, side * 0.45], side * 0.35, 0.7);
    gunMount(p, L * 0.55, mid, side * B * 0.36, 0.38, side === 1 ? 1.3 : -1.3, true);
    gunMount(p, L * 0.43, mid, side * B * 0.37, 0.38, side === 1 ? 1.6 : -1.6, true);
    bofors(p, L * 0.64, mid, side * B * 0.3);
    bofors(p, L * 0.27, mid, side * B * 0.3);
    for (let i = 0; i < 4; i++) oerlikon(p, L * (0.36 + i * 0.07), mid, side * (hull.halfWidthAt(L * (0.36 + i * 0.07), mid) - 0.1), side === 1 ? 1.4 : -1.4);
    searchlight(p, [L * 0.46, sd + 0.75, side * 0.25]);
    lifeboat(p, L * 0.45, mid + 0.42, side * B * 0.27, side as 1 | -1, 0.6);
  }
  anchors(p, hull);
  railings(p, hull, L * 0.01, L * 0.985);
  portholes(p, hull, L * 0.08, L * 0.9, 0.24, 0.38);
  return { funnels: [f1, f2], mastheads: [fore, main], numberAt: L * 0.86 };
};
