import type { ClassBuilder } from './index';
import {
  mainTurret, gunMount, bofors, oerlikon, house, platform, roundPlatform, funnel, mk37, mk38, skRadar,
  surfaceRadar, searchlight, catapult, floatplane, crane, lifeboat, anchors, railings, portholes, screw,
  rudder, rafts, type TurretStyle,
} from '../parts';

/**
 * Baltimore-class heavy cruiser, 1944: flush deck with a transom stern; three triple 8-inch
 * turrets (two forward, No. 2 superfiring, one aft); a rounded tower bridge with the Mk 34
 * director on top and a tripod foremast carrying the SK; two widely spaced stacks; six twin
 * 5-inch/38 (centreline fore and aft plus two on each beam) with two Mk 37 directors; and on
 * the fantail two catapults, a hangar hatch and two aircraft cranes.
 */
export const buildCruiser: ClassBuilder = (p, hull) => {
  const L = hull.p.L, B = hull.p.B;
  const X = (f: number) => L * f;
  const dy = (x: number) => hull.deckY(x);
  const mid = dy(X(0.45));
  const s = 0.72;
  const T: TurretStyle = { barbette: 0.12, house: 0.5, width: 1.14, length: 1.5, barrel: 1.36 };

  const t1 = X(0.73), t2 = X(0.665), t3 = X(0.25);
  mainTurret(p, t1, dy(t1), s, 3, 1, 0, T);
  mainTurret(p, t2, dy(t2), s, 3, 1, 0, { ...T, barbette: 0.62 });
  mainTurret(p, t3, dy(t3), s, 3, -1, 0, { ...T, barbette: 0.3 });

  // 01 level deckhouse from abaft No. 2 turret to forward of No. 3.
  const a = X(0.3), b = X(0.635);
  house(p, (a + b) / 2, mid, b - a, 0.36, B * 0.74);
  const sd = mid + 0.36;

  // Centreline 5-inch mounts: forward superfiring over No. 2 turret, aft over No. 3.
  house(p, X(0.62), sd, 0.7, 0.22, 0.75);
  gunMount(p, X(0.622), sd + 0.22, 0, 0.4, 0, true);
  house(p, X(0.315), sd, 0.62, 0.2, 0.75);
  gunMount(p, X(0.312), sd + 0.2, 0, 0.4, Math.PI, true);

  // Tower bridge: rounded forward faces, open bridge wings, Mk 34 on top, Mk 37 behind.
  const bx = X(0.575);
  p.cyl(0.42, 0.44, 0.34, [bx + 0.22, sd + 0.17, 0], 'paint', [0, 0, 0], 20);
  house(p, bx, sd, 1.0, 0.34, 0.9);
  p.cyl(0.36, 0.38, 0.3, [bx + 0.22, sd + 0.49, 0], 'paint', [0, 0, 0], 20);
  house(p, bx, sd + 0.34, 0.85, 0.3, 0.76, true);
  p.box(0.06, 0.07, 0.68, [bx + 0.57, sd + 0.5, 0], 'glass');
  platform(p, bx + 0.12, sd + 0.64, 0.6, 1.45); // navigation bridge and wings
  house(p, bx - 0.05, sd + 0.64, 0.6, 0.26, 0.6, true);
  roundPlatform(p, bx + 0.12, sd + 0.9, 0.36);
  mk38(p, bx + 0.12, sd + 0.92, 0, 0.62); // Mk 34 main battery director
  p.cyl(0.13, 0.16, 0.45, [bx - 0.3, sd + 0.9 + 0.225, 0], 'paint', [0, 0, 0], 12);
  mk37(p, bx - 0.3, sd + 1.35, 0, 0.72);

  // Tripod foremast with the SK bedspring and SG on the topmast.
  const fm = X(0.534);
  p.strut([fm, sd, 0], [fm, sd + 2.25, 0], 0.04, 'paint');
  p.strut([fm - 0.5, sd, 0.24], [fm, sd + 1.5, 0], 0.028, 'paint');
  p.strut([fm - 0.5, sd, -0.24], [fm, sd + 1.5, 0], 0.028, 'paint');
  platform(p, fm, sd + 1.5, 0.36, 0.36, 0, 0.04);
  skRadar(p, [fm + 0.14, sd + 1.56, 0], 0.5);
  p.box(0.035, 0.035, 1.0, [fm, sd + 1.95, 0], 'dark');
  surfaceRadar(p, [fm + 0.03, sd + 2.18, 0], 0.13);
  const foreHead: [number, number, number] = [fm, sd + 2.25, 0];

  // Two widely spaced oval stacks.
  const f1 = funnel(p, X(0.505), sd, 1.0, 0.3, 0.03, 0, { sx: 1.35, sz: 0.85, slope: 0.12 });
  const f2 = funnel(p, X(0.41), sd, 1.0, 0.3, 0.03, 0, { sx: 1.35, sz: 0.85, slope: 0.12 });
  platform(p, X(0.458), sd + 0.5, 0.6, 0.9, 0, 0.05);
  for (const side of [1, -1]) searchlight(p, [X(0.458), sd + 0.53, side * 0.3]);

  // Mainmast abaft the after stack, and the after Mk 37 on its own deckhouse.
  const mm = X(0.378);
  p.strut([mm, sd, 0], [mm - 0.04, sd + 1.85, 0], 0.035, 'paint');
  p.box(0.03, 0.03, 0.75, [mm - 0.03, sd + 1.45, 0], 'dark');
  surfaceRadar(p, [mm, sd + 1.25, 0], 0.12);
  const mainHead: [number, number, number] = [mm - 0.04, sd + 1.85, 0];
  house(p, X(0.35), sd, 0.55, 0.28, 0.65);
  mk37(p, X(0.35), sd + 0.28, 0, 0.7, Math.PI);

  for (const side of [1, -1]) {
    // Beam 5-inch mounts abreast each stack.
    gunMount(p, X(0.505), sd, side * 0.52, 0.38, side * 0.25, true);
    gunMount(p, X(0.415), sd, side * 0.52, 0.38, Math.PI - side * 0.25, true);
    // Quad 40 mm
    bofors(p, X(0.6), sd, side * 0.56, true, side * 0.7);
    bofors(p, X(0.458), sd, side * 0.6, true, side * 1.3);
    bofors(p, X(0.355), mid, side * B * 0.37, true, Math.PI - side * 0.7);
    bofors(p, X(0.17), dy(X(0.17)), side * 0.5, true, Math.PI);
    bofors(p, X(0.8), dy(X(0.8)), side * 0.3, false, side * 0.4);
    for (let i = 0; i < 7; i++) {
      const x = X(0.2 + i * 0.075);
      oerlikon(p, x, dy(x), side * (hull.halfWidthAt(x, dy(x)) - 0.09), side * 1.4);
    }
    lifeboat(p, X(0.458), sd, side * 0.3, side as 1 | -1, 0.5);
    rafts(p, X(0.47), mid + 0.16, side * B * 0.37, side as 1 | -1, 2);
  }

  // Fantail: two catapults with Kingfishers, the hangar hatch, and the cranes right aft.
  for (const side of [1, -1]) {
    const cx = X(0.125), cy = dy(cx);
    catapult(p, cx, cy, side * 0.5, side * 0.12, 1.45);
    floatplane(p, [cx + 0.18, cy + 0.38, side * 0.52], side * 0.12, 0.66);
    crane(p, X(0.03), dy(X(0.03)), side * 0.5, 1.05, 0.7, side * 0.5);
  }
  p.box(1.0, 0.012, 0.9, [X(0.065), dy(X(0.065)), 0], 'dark'); // hangar hatch

  for (const z of [0.32, -0.32, 0.72, -0.72]) screw(p, [X(Math.abs(z) > 0.5 ? 0.13 : 0.07), -0.44, z], 0.2, 4, 1.6);
  for (const z of [0.22, -0.22]) rudder(p, X(0.035), -0.12, z, 0.42, 0.36);

  anchors(p, hull);
  railings(p, hull, L * 0.01, L * 0.985);
  portholes(p, hull, L * 0.1, L * 0.88, 0.22, 0.38);
  return { funnels: [f1, f2], mastheads: [foreHead, mainHead], numberAt: L * 0.88 };
};
