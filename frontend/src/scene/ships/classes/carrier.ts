import type { ClassBuilder } from './index';
import { bofors, oerlikon, house, funnel, poleMast, director, bedspring, aircraft, anchors, railings } from '../parts';

/**
 * Fleet carrier: open hangar under an overhanging flight deck with gallery openings, AA
 * sponsons along the deck edges, a starboard island with stack and mast, and an air group
 * parked aft with wings folded.
 */
export const buildCarrier: ClassBuilder = (p, hull) => {
  const L = hull.p.L, B = hull.p.B;
  const mid = hull.deckY(L * 0.5);
  const hangarH = 1.0;
  const fdY = mid + hangarH; // flight deck underside
  const fdW = 4.1;
  const x0 = L * 0.03, x1 = L * 0.97;

  // Hangar: side walls with dark gallery openings, and support posts out to the deck edge.
  p.box(L * 0.84, hangarH, B * 0.9, [L * 0.48, mid, 0], 'paint');
  for (const side of [1, -1]) {
    for (let x = L * 0.1; x < L * 0.86; x += 1.6) p.box(1.1, hangarH * 0.42, 0.02, [x + 0.8, mid + hangarH * 0.38, side * B * 0.451], 'glass');
    for (let x = x0 + 0.6; x < x1 - 1; x += 1.4) p.strut([x, mid, side * B * 0.45], [x, fdY, side * fdW * 0.46], 0.03, 'paint');
  }
  // Flight deck slab (the planked top is a textured plane added by buildShip)
  p.box(x1 - x0, 0.1, fdW, [(x0 + x1) / 2, fdY, 0], 'paint');
  // Deck-edge sponsons with 40 mm and 20 mm
  for (const side of [1, -1]) {
    for (const fx of [0.12, 0.3, 0.68, 0.86]) {
      p.box(0.9, 0.06, 0.6, [L * fx, fdY - 0.25, side * (fdW / 2 + 0.2)], 'deck');
      bofors(p, L * fx, fdY - 0.19, side * (fdW / 2 + 0.2));
    }
    for (let i = 0; i < 8; i++) {
      const x = L * (0.18 + i * 0.08);
      oerlikon(p, x, fdY - 0.1, side * (fdW / 2 + 0.06), side * 1.5);
    }
    p.box(L * 0.8, 0.03, 0.18, [L * 0.48, fdY - 0.08, side * (fdW / 2 + 0.06)], 'deck'); // catwalk
  }
  // Island on the starboard edge
  const iz = -(fdW / 2 - 0.35);
  const top = fdY + 0.1;
  p.at([0, 0, iz], 0, () => {
    house(p, L * 0.6, top, 3.4, 0.55, 0.62);
    house(p, L * 0.61, top + 0.55, 2.4, 0.45, 0.58, true);
    house(p, L * 0.625, top + 1.0, 1.4, 0.38, 0.52, true);
  });
  const fn = funnel(p, L * 0.56, top + 0.55, 1.0, 0.38, 0.05, iz);
  p.at([0, 0, iz], 0, () => { director(p, L * 0.65, top + 1.38, 0.6); director(p, L * 0.57, top + 0.55, 0.55); });
  let m: [number, number, number] = [0, 0, 0];
  p.at([0, 0, iz], 0, () => {
    const mast = poleMast(p, L * 0.62, top + 1.38, 1.5, 0.02, false);
    m = [mast[0], mast[1], iz];
  });
  p.at([0, 0, iz], 0, () => bedspring(p, [L * 0.62 + 0.12, top + 2.4, 0], 1.0, 0.5));
  // Crane beside the island
  p.strut([L * 0.53, top, iz + 0.1], [L * 0.5, top + 1.4, iz + 0.6], 0.03, 'dark');
  // Air group parked aft, wings folded; a few spread forward ready to launch.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5; i++) {
      const x = L * 0.07 + row * 1.05;
      aircraft(p, [x, top + 0.14, (i - 2) * 0.62], 0, 0.95, true, row === 0);
    }
  }
  for (let i = 0; i < 3; i++) aircraft(p, [L * 0.25 + i * 1.3, top + 0.14, (i % 2 ? 0.6 : -0.6)], 0, 0.95, false, true);

  anchors(p, hull);
  railings(p, hull, L * 0.02, L * 0.98);
  return {
    funnels: [fn],
    mastheads: [m],
    flightDeck: { x0, x1, y: fdY + 0.101, width: fdW },
    numberAt: L * 0.9,
  };
};
