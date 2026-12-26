import type { ClassBuilder } from './index';
import {
  gunMount, bofors, oerlikon, house, platform, roundPlatform, funnel, mk37, scRadar, surfaceRadar,
  searchlight, lifeboat, anchors, railings, portholes, torpedoMount, depthChargeRack, kGun, screw,
  rudder, rafts,
} from '../parts';

/**
 * Fletcher-class destroyer, 1944: flush deck with a sweeping sheer; five single enclosed
 * 5-inch/38 (51 and 52 forward, 53 on the after deckhouse, 54 and 55 aft); the square bridge
 * with the Mk 37 director on top; a pole mast with SC and SG radar; two round, raked stacks with
 * sloping caps; two centreline quintuple torpedo mounts; twin 40 mm; depth-charge racks and
 * K-guns.
 */
export const buildDestroyer: ClassBuilder = (p, hull) => {
  const L = hull.p.L, B = hull.p.B;
  const X = (f: number) => L * f;
  const dy = (x: number) => hull.deckY(x);
  const mid = dy(X(0.5));
  const s = 0.5;

  // Forward guns: 51 on the forecastle, 52 superfiring on a raised base.
  gunMount(p, X(0.84), dy(X(0.84)), 0, s, 0);
  p.block(0.6, 0.2, 0.62, [X(0.775), dy(X(0.775)), 0], 'paint', 0.03);
  gunMount(p, X(0.775), dy(X(0.775)) + 0.2, 0, s, 0);

  // Forward deckhouse, pilothouse and open bridge with the Mk 37 on top.
  const fx0 = X(0.58), fx1 = X(0.735);
  house(p, (fx0 + fx1) / 2, mid, fx1 - fx0, 0.27, B * 0.7);
  const d1 = mid + 0.27;
  house(p, X(0.69), d1, 0.62, 0.24, B * 0.6, true);
  platform(p, X(0.69), d1 + 0.24, 0.72, B * 0.92); // open bridge and wings
  p.cyl(0.14, 0.16, 0.16, [X(0.68), d1 + 0.27 + 0.08, 0], 'paint', [0, 0, 0], 12);
  mk37(p, X(0.68), d1 + 0.43, 0, 0.58);

  // Pole mast with SC bedspring and SG on the topmast.
  const mx = X(0.63);
  p.strut([mx, d1, 0], [mx - 0.08, d1 + 2.05, 0], 0.032, 'paint');
  p.strut([mx + 0.25, d1, 0.15], [mx - 0.03, d1 + 1.2, 0], 0.02, 'paint');
  p.strut([mx + 0.25, d1, -0.15], [mx - 0.03, d1 + 1.2, 0], 0.02, 'paint');
  p.box(0.03, 0.03, 0.8, [mx - 0.05, d1 + 1.25, 0], 'dark');
  scRadar(p, [mx - 0.02, d1 + 1.38, 0], 0.48);
  surfaceRadar(p, [mx - 0.06, d1 + 1.9, 0], 0.11);
  const head: [number, number, number] = [mx - 0.08, d1 + 2.05, 0];

  // Midships deckhouse, two raked round stacks with sloping caps, torpedo mounts.
  house(p, X(0.53), mid, X(0.17), 0.14, B * 0.46);
  const f1 = funnel(p, X(0.6), mid + 0.14, 0.88, 0.2, 0.06, 0, { sx: 1.15, sz: 0.95, slope: 0.3, taper: 0.97 });
  const f2 = funnel(p, X(0.47), mid + 0.14, 0.84, 0.2, 0.06, 0, { sx: 1.15, sz: 0.95, slope: 0.3, taper: 0.97 });
  torpedoMount(p, X(0.535), mid + 0.14, 0.1);
  torpedoMount(p, X(0.4), mid, -0.1);

  // After deckhouse: 53 superfiring over 54, the 40 mm platform between them, 55 on deck.
  const ax0 = X(0.205), ax1 = X(0.37);
  house(p, (ax0 + ax1) / 2, mid, ax1 - ax0, 0.2, B * 0.55);
  gunMount(p, X(0.345), mid + 0.2, 0, s, 0);
  roundPlatform(p, X(0.288), mid + 0.32, 0.26, 0, 0.07);
  p.cyl(0.12, 0.15, 0.12, [X(0.288), mid + 0.26, 0], 'paint', [0, 0, 0], 10);
  bofors(p, X(0.288), mid + 0.35, 0, false, Math.PI);
  gunMount(p, X(0.235), mid + 0.2, 0, s, Math.PI);
  gunMount(p, X(0.165), dy(X(0.165)), 0, s, Math.PI);

  for (const side of [1, -1] as const) {
    // Twin 40 mm in raised tubs abreast the after stack; 20 mm on the bridge wings and aft.
    p.cyl(0.11, 0.13, 0.14, [X(0.47), mid + 0.07, side * 0.4], 'paint', [0, 0, 0], 10);
    bofors(p, X(0.47), mid + 0.14, side * 0.4, false, side * 1.2);
    bofors(p, X(0.75), dy(X(0.75)), side * 0.42, false, side * 0.5);
    oerlikon(p, X(0.71), d1 + 0.24, side * B * 0.4, side * 1.0);
    oerlikon(p, X(0.66), d1, side * B * 0.32, side * 1.4);
    oerlikon(p, X(0.42), mid, side * (hull.halfWidthAt(X(0.42), mid) - 0.08), side * 1.4);
    oerlikon(p, X(0.25), mid + 0.2, side * 0.28, side * 1.8);
    searchlight(p, [X(0.54), mid + 0.14, side * 0.22]);
    lifeboat(p, X(0.555), mid, side * B * 0.36, side, 0.48);
    rafts(p, X(0.33), mid + 0.04, side * B * 0.275, side, 1);
    // Depth charges: stern racks and K-guns along the quarterdeck.
    depthChargeRack(p, X(0.03), dy(X(0.03)), side * 0.22);
    for (const kx of [0.09, 0.12, 0.15]) kGun(p, X(kx), dy(X(kx)), side * (hull.halfWidthAt(X(kx), dy(X(kx))) - 0.1), side);
  }

  for (const z of [0.25, -0.25]) screw(p, [X(0.07), -0.3, z], 0.15, 3, 1.2);
  for (const z of [0.2, -0.2]) rudder(p, X(0.03), -0.08, z, 0.3, 0.24);

  anchors(p, hull);
  railings(p, hull, L * 0.01, L * 0.98);
  portholes(p, hull, L * 0.55, L * 0.88, 0.17, 0.3);
  return { funnels: [f1, f2], mastheads: [head], numberAt: L * 0.85 };
};
