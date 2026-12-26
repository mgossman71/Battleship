import type { ClassBuilder } from './index';
import { mainTurret, gunMount, bofors, oerlikon, house, funnel, tripod, director, searchlight, lifeboat, anchors, railings, portholes, aircraft } from '../parts';

/** Fast battleship: three triple turrets, tower bridge, single big stack, tripod mainmast. */
export const buildBattleship: ClassBuilder = (p, hull) => {
  const L = hull.p.L, B = hull.p.B;
  const dy = (x: number) => hull.deckY(x);
  const mid = dy(L * 0.5);

  mainTurret(p, L * 0.79, dy(L * 0.79), 1.0, 3, 1);
  p.block(1.3, 0.42, 1.3, [L * 0.7, dy(L * 0.7), 0], 'paint', 0.05);
  mainTurret(p, L * 0.7, dy(L * 0.7) + 0.42, 1.0, 3, 1);
  mainTurret(p, L * 0.22, dy(L * 0.22), 1.0, 3, -1);

  // Superstructure deck and tower
  house(p, L * 0.49, mid, L * 0.28, 0.5, B * 0.56);
  const sd = mid + 0.5;
  house(p, L * 0.6, sd, 2.0, 0.42, 1.25, true);
  house(p, L * 0.605, sd + 0.42, 1.6, 0.42, 1.05, true);
  house(p, L * 0.61, sd + 0.84, 1.2, 0.36, 0.85, true);
  house(p, L * 0.615, sd + 1.2, 0.8, 0.34, 0.6, true);
  director(p, L * 0.615, sd + 1.54, 0.9);
  const fore = tripod(p, L * 0.585, sd + 1.2, 1.4);
  house(p, L * 0.37, sd, 1.4, 0.36, 1.0, true);
  director(p, L * 0.37, sd + 0.36, 0.75);
  const mainmast = tripod(p, L * 0.42, sd, 2.0, false);
  const f = funnel(p, L * 0.5, sd, 1.35, 0.42, 0.06);

  // Secondary battery: twin 5-inch mounts in two tiers each side
  for (const side of [1, -1]) {
    for (const [fx, tier] of [[0.4, 0], [0.47, 1], [0.54, 1], [0.6, 0]] as const) {
      gunMount(p, L * fx, tier ? sd : mid, side * (tier ? B * 0.24 : B * 0.36), 0.42, side === 1 ? 1.2 : -1.2, true);
    }
  }
  // Light AA
  for (const side of [1, -1]) {
    bofors(p, L * 0.66, mid, side * B * 0.32);
    bofors(p, L * 0.33, mid, side * B * 0.3);
    bofors(p, L * 0.55, sd + 0.42, side * 0.62, true);
    for (let i = 0; i < 6; i++) oerlikon(p, L * (0.3 + i * 0.07), mid, side * (hull.halfWidthAt(L * (0.3 + i * 0.07), mid) - 0.12), side === 1 ? 1.4 : -1.4);
    searchlight(p, [L * 0.5, sd + 1.0, side * 0.35]);
    lifeboat(p, L * 0.45, sd, side * B * 0.27, side as 1 | -1);
  }
  // Catapults and a floatplane on the fantail
  for (const side of [1, -1]) p.box(1.9, 0.08, 0.14, [L * 0.06, dy(L * 0.06) + 0.12, side * 0.5], 'dark', [0, side * 0.25, 0]);
  aircraft(p, [L * 0.06, dy(L * 0.06) + 0.32, 0.5], 0, 0.85);
  p.strut([L * 0.02, dy(L * 0.02), 0], [L * 0.02, dy(L * 0.02) + 1.2, 0], 0.05, 'paint');
  p.strut([L * 0.02, dy(L * 0.02) + 1.15, 0], [L * 0.1, dy(L * 0.1) + 0.7, -0.2], 0.03, 'dark');

  anchors(p, hull);
  railings(p, hull, L * 0.01, L * 0.985);
  portholes(p, hull, L * 0.08, L * 0.9, 0.28, 0.4);
  return { funnels: [f], mastheads: [fore, mainmast], numberAt: L * 0.86 };
};
