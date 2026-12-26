import type { ClassBuilder } from './index';
import {
  mainTurret, gunMount, bofors, oerlikon, house, platform, roundPlatform, funnel, mk37, mk38, skRadar,
  surfaceRadar, searchlight, catapult, floatplane, crane, lifeboat, anchors, railings, portholes, screw, rudder, rafts,
  type TurretStyle,
} from '../parts';

/**
 * Iowa-class fast battleship, as in 1944: a long, fine bow with strong sheer and a bulbous
 * forefoot; three triple 16-inch turrets (No. 2 superfiring); an armoured conning tower under a
 * tall cylindrical tower foremast with the Mk 38 main battery director on top; two stacks;
 * ten twin 5-inch/38 mounts in two tiers; four Mk 37 directors; quad 40 mm everywhere; and two
 * catapults with Kingfisher floatplanes on the fantail.
 */
export const buildBattleship: ClassBuilder = (p, hull) => {
  const L = hull.p.L, B = hull.p.B;
  const X = (f: number) => L * f;
  const dy = (x: number) => hull.deckY(x);
  const mid = dy(X(0.45));
  const T: TurretStyle = { barbette: 0.14, house: 0.46, width: 1.08, length: 1.5, barrel: 1.85 };

  // Main battery
  const t1 = X(0.70), t2 = X(0.625), t3 = X(0.235);
  mainTurret(p, t1, dy(t1), 1, 3, 1, 0, T);
  mainTurret(p, t2, dy(t2), 1, 3, 1, 0, { ...T, barbette: 0.66 });
  mainTurret(p, t3, dy(t3), 1, 3, -1, 0, { ...T, barbette: 0.3 });
  const t2Top = dy(t2) + 0.66 + 0.46, t3Top = dy(t3) + 0.3 + 0.46;

  // 01 level: long, wide deckhouse; 02 level narrower above it.
  const s1x0 = X(0.30), s1x1 = X(0.60);
  house(p, (s1x0 + s1x1) / 2, mid, s1x1 - s1x0, 0.44, B * 0.8);
  const sd1 = mid + 0.44;
  const s2x0 = X(0.33), s2x1 = X(0.585);
  house(p, (s2x0 + s2x1) / 2, sd1, s2x1 - s2x0, 0.4, 1.55);
  const sd2 = sd1 + 0.4;

  // Armoured conning tower at the foot of the tower, with vision slits.
  const ctx = X(0.585);
  p.cyl(0.36, 0.38, 0.85, [ctx, sd1 + 0.425, 0], 'paint', [0, 0, 0], 20);
  p.box(0.74, 0.05, 0.62, [ctx + 0.02, sd1 + 0.68, 0], 'glass');
  p.cyl(0.34, 0.34, 0.05, [ctx, sd1 + 0.87, 0], 'paint', [0, 0, 0], 20);

  // Tower foremast: a cylindrical core with bridge levels wrapped around its forward face.
  const tx = X(0.552);
  p.cyl(0.3, 0.34, 2.3, [tx - 0.05, sd2 + 1.15, 0], 'paint', [0, 0, 0], 18);
  house(p, tx, sd2, 1.55, 0.32, 1.3);
  house(p, tx + 0.04, sd2 + 0.32, 1.3, 0.3, 1.15, true);
  platform(p, tx + 0.3, sd2 + 0.62, 0.55, 1.9); // navigation bridge wings
  house(p, tx + 0.02, sd2 + 0.62, 1.05, 0.3, 0.95, true);
  platform(p, tx + 0.12, sd2 + 0.92, 0.8, 1.25); // flag bridge
  house(p, tx - 0.02, sd2 + 0.92, 0.75, 0.28, 0.75, true);
  roundPlatform(p, tx - 0.04, sd2 + 1.38, 0.56);
  house(p, tx - 0.05, sd2 + 1.41, 0.5, 0.35, 0.55, true); // fire control
  roundPlatform(p, tx - 0.05, sd2 + 1.95, 0.48);
  mk38(p, tx - 0.05, sd2 + 2.3, 0, 0.95);

  // Foremast above the tower with the SK bedspring and the SG on the topmast.
  const fmx = tx - 0.42;
  p.strut([fmx, sd2 + 2.05, 0], [fmx, sd2 + 3.60, 0], 0.045, 'paint');
  p.strut([fmx + 0.3, sd2 + 2.05, 0.22], [fmx, sd2 + 2.75, 0], 0.03, 'paint');
  p.strut([fmx + 0.3, sd2 + 2.05, -0.22], [fmx, sd2 + 2.75, 0], 0.03, 'paint');
  platform(p, fmx, sd2 + 2.75, 0.4, 0.4, 0, 0.05);
  skRadar(p, [fmx + 0.16, sd2 + 2.83, 0], 0.62);
  p.box(0.04, 0.04, 1.3, [fmx, sd2 + 3.30, 0], 'dark');
  surfaceRadar(p, [fmx + 0.04, sd2 + 3.55, 0], 0.17);
  const foreHead: [number, number, number] = [fmx, sd2 + 3.60, 0];

  // Mk 37 directors flanking the tower and the after superstructure.
  for (const side of [1, -1]) {
    roundPlatform(p, X(0.567), sd2 + 0.32, 0.36, side * 0.7, 0.06);
    mk37(p, X(0.567), sd2 + 0.35, side * 0.7, 0.85);
    roundPlatform(p, X(0.355), sd2, 0.34, side * 0.5, 0.06);
    mk37(p, X(0.355), sd2 + 0.03, side * 0.5, 0.85, Math.PI);
  }

  // Stacks: the forward one hard against the tower, the after one carrying the mainmast.
  const f1 = funnel(p, X(0.49), sd2, 1.75, 0.38, 0.02, 0, { sx: 1.5, sz: 0.9, slope: 0.22, taper: 0.88 });
  const f2 = funnel(p, X(0.405), sd2, 1.3, 0.37, 0.02, 0, { sx: 1.45, sz: 0.9, slope: 0.22, taper: 0.88 });
  // Searchlight platforms around the forward stack.
  platform(p, X(0.49), sd2 + 0.95, 1.35, 1.25, 0, 0.06);
  for (const side of [1, -1]) for (const dx of [0.35, -0.35]) searchlight(p, [X(0.49) + dx, sd2 + 0.98, side * 0.5]);
  const mmx = X(0.43);
  p.strut([mmx, sd2, 0], [mmx - 0.05, sd2 + 2.4, 0], 0.04, 'paint');
  p.strut([mmx + 0.35, sd2, 0.2], [mmx - 0.02, sd2 + 1.6, 0], 0.025, 'paint');
  p.strut([mmx + 0.35, sd2, -0.2], [mmx - 0.02, sd2 + 1.6, 0], 0.025, 'paint');
  p.box(0.035, 0.035, 0.9, [mmx - 0.03, sd2 + 1.9, 0], 'dark');
  surfaceRadar(p, [mmx + 0.02, sd2 + 1.65, 0], 0.15);
  const mainHead: [number, number, number] = [mmx - 0.05, sd2 + 2.4, 0];

  // After main battery director on its conical tower.
  const adx = X(0.345);
  p.cyl(0.24, 0.4, 0.75, [adx, sd2 + 0.375, 0], 'paint', [0, 0, 0], 18);
  mk38(p, adx, sd2 + 0.75, 0, 0.85, Math.PI);

  // Secondary battery: four twin 5-inch/38 per side on the 01 level, one more on the 02 level.
  for (const side of [1, -1]) {
    for (const fx of [0.575, 0.505, 0.435, 0.365]) {
      const fwd = fx > 0.45;
      gunMount(p, X(fx), sd1, side * 0.9, 0.46, (fwd ? 0 : Math.PI) + side * (fwd ? 0.15 : -0.15), true);
    }
    gunMount(p, X(0.468), sd2, side * 0.58, 0.46, side * 0.35, true);
  }

  // Light AA: quad 40 mm on the turret tops, superstructure corners and fantail; 20 mm along the deck edge.
  bofors(p, t2 - 0.35, t2Top, 0, true, 0);
  bofors(p, t3 + 0.35, t3Top, 0, true, Math.PI);
  for (const side of [1, -1]) {
    bofors(p, X(0.53), sd2, side * 0.52, true, side * 0.8);
    bofors(p, X(0.315), sd1, side * 0.62, true, Math.PI - side * 0.6);
    bofors(p, X(0.62), mid, side * B * 0.36, true, side * 0.6);
    bofors(p, X(0.27), mid, side * B * 0.36, true, Math.PI - side * 0.6);
    bofors(p, X(0.13), dy(X(0.13)), side * 0.75, true, Math.PI);
    bofors(p, X(0.78), dy(X(0.78)), side * 0.42, true, side * 0.4);
    for (let i = 0; i < 9; i++) {
      const x = X(0.16 + i * 0.075);
      oerlikon(p, x, dy(x), side * (hull.halfWidthAt(x, dy(x)) - 0.12), side * 1.4);
    }
    lifeboat(p, X(0.445), sd2, side * 0.52, side as 1 | -1, 0.6);
    rafts(p, X(0.47), sd1 - 0.18, side * B * 0.39, side as 1 | -1, 3);
    rafts(p, X(0.66), dy(X(0.66)) + 0.2, side * 0.62, side as 1 | -1, 1);
  }

  // Fantail: two catapults with Kingfishers, and the aircraft crane right aft.
  for (const side of [1, -1]) {
    const cx = X(0.075), cy = dy(cx);
    catapult(p, cx, cy, side * 0.72, side * 0.35, 1.7);
    floatplane(p, [cx + 0.25, cy + 0.42, side * 0.72 + side * 0.09], side * 0.35, 0.78);
  }
  crane(p, X(0.018), dy(X(0.018)), 0, 1.0, 0.95, 0);

  // Four screws and twin rudders under the stern.
  for (const z of [0.42, -0.42, 1.0, -1.0]) screw(p, [X(Math.abs(z) > 0.5 ? 0.12 : 0.065), -0.62, z], 0.28, 4, 2.2);
  for (const z of [0.36, -0.36]) rudder(p, X(0.035), -0.22, z, 0.6, 0.5);

  anchors(p, hull);
  railings(p, hull, L * 0.01, L * 0.985);
  portholes(p, hull, L * 0.12, L * 0.85, 0.24, 0.45);
  return { funnels: [f1, f2], mastheads: [foreHead, mainHead], numberAt: L * 0.9 };
};
