import type { ClassBuilder } from './index';
import {
  bofors, oerlikon, house, platform, roundPlatform, funnel, gunMount, mk37, skRadar, scRadar,
  surfaceRadar, aircraft, crane, anchors, railings, screw, rudder,
} from '../parts';
import type { Parts } from '../parts';

/** Single open 5-inch/38 on a pedestal with a light shield (Essex port-side galleries). */
function open5in(p: Parts, x: number, y: number, z: number, facing: number) {
  p.at([x, y, z], facing, () => {
    p.cyl(0.08, 0.12, 0.2, [0, 0.1, 0], 'dark', [0, 0, 0], 8);
    p.box(0.22, 0.2, 0.24, [0.02, 0.16, 0], 'paint');
    p.cyl(0.025, 0.035, 0.6, [0.38, 0.28, 0], 'dark', [0, 0, -Math.PI / 2 + 0.12], 7);
  });
}

/**
 * Essex-class fleet carrier ("long-hull", 1944): clipper bow; open hangar with roller-curtain
 * bays under a flight deck that overhangs bow and stern; a port deck-edge elevator; quad 40 mm
 * sponsons all round; four single open 5-inch guns in the port galleries; and the starboard
 * island with twin 5-inch mounts fore and aft (superfiring pairs), a big trunked stack, two Mk 37
 * directors and a tripod mast carrying the SK and SC radars. The air group is spotted aft with
 * wings folded.
 */
export const buildCarrier: ClassBuilder = (p, hull) => {
  const L = hull.p.L, B = hull.p.B;
  const X = (f: number) => L * f;
  const mid = hull.deckY(X(0.5));
  const hangarH = 1.0;
  const fdY = mid + hangarH; // flight deck underside
  const fdW = 4.0;
  const x0 = X(0.01), x1 = X(0.985);

  // Hangar: side walls with open roller-curtain bays, frames out to the deck edge.
  p.box(X(0.86), hangarH, B * 0.9, [X(0.48), mid, 0], 'paint');
  for (const side of [1, -1]) {
    let bay = 0;
    for (let x = X(0.08); x < X(0.86); x += 1.25) {
      if (bay++ % 4 === (side === 1 ? 1 : 3)) continue; // closed bays between the openings
      p.box(0.95, hangarH * 0.5, 0.02, [x + 0.62, mid + hangarH * 0.25, side * B * 0.451], 'glass');
      if (p.detail === 'full') p.box(0.95, 0.04, 0.03, [x + 0.62, mid + hangarH * 0.79, side * B * 0.455], 'dark'); // rolled curtain
    }
    for (let x = x0 + 0.6; x < x1 - 1; x += 1.25) p.strut([x, mid + 0.1, side * B * 0.45], [x, fdY, side * fdW * 0.47], 0.035, 'paint');
  }
  // Forecastle: the hull rises under the flight deck forward; bow guns sit in its tub.
  const bowDeck = hull.deckY(X(0.93));
  p.box(X(0.12), fdY - bowDeck - 0.05, B * 0.5, [X(0.88), bowDeck, 0], 'paint');

  // Flight deck slab (planking is a textured plane added by buildShip) and its edge lip.
  p.box(x1 - x0, 0.1, fdW, [(x0 + x1) / 2, fdY, 0], 'paint');
  for (const side of [1, -1]) p.box(x1 - x0, 0.05, 0.03, [(x0 + x1) / 2, fdY + 0.1, side * (fdW / 2 - 0.015)], 'dark');
  // Elevator outlines: centreline forward and aft, and the port deck-edge elevator.
  const top = fdY + 0.1;
  for (const [ex, ew] of [[X(0.335), 1.5], [X(0.815), 1.5]] as const) {
    for (const sd of [1, -1]) p.box(ew, 0.006, 0.03, [ex, top + 0.004, sd * ew / 2], 'dark');
    for (const sd of [1, -1]) p.box(0.03, 0.006, ew, [ex + sd * ew / 2, top + 0.004, 0], 'dark');
  }
  const elx = X(0.56);
  p.box(1.9, 0.08, 1.15, [elx, fdY + 0.02, fdW / 2 + 0.58], 'paint');
  p.strut([elx - 0.9, fdY - 0.6, B * 0.46], [elx - 0.9, fdY, fdW / 2 + 1.1], 0.03, 'dark');
  p.strut([elx + 0.9, fdY - 0.6, B * 0.46], [elx + 0.9, fdY, fdW / 2 + 1.1], 0.03, 'dark');

  // Gallery sponsons: quad 40 mm on both sides, single open 5-inch on the port side.
  for (const side of [1, -1]) {
    const fxs = side === 1 ? [0.13, 0.42, 0.68, 0.9] : [0.12, 0.3, 0.75, 0.88];
    for (const fx of fxs) {
      platform(p, X(fx), fdY - 0.34, 0.9, 0.62, side * (fdW / 2 + 0.22), 0.1);
      bofors(p, X(fx), fdY - 0.31, side * (fdW / 2 + 0.22), true, side * 1.3);
    }
    for (let i = 0; i < 10; i++) {
      const x = X(0.16 + i * 0.07);
      oerlikon(p, x, fdY - 0.1, side * (fdW / 2 + 0.06), side * 1.5);
    }
    p.box(X(0.8), 0.03, 0.18, [X(0.5), fdY - 0.08, side * (fdW / 2 + 0.06)], 'deck'); // catwalk
  }
  for (const fx of [0.22, 0.27, 0.7, 0.745]) {
    platform(p, X(fx), fdY - 0.62, 0.7, 0.5, fdW / 2 + 0.05, 0.12);
    open5in(p, X(fx), fdY - 0.6, fdW / 2 + 0.05, fx > 0.5 ? 0.9 : Math.PI - 0.9);
  }
  // Bow and stern 40 mm under the flight deck overhangs.
  for (const side of [1, -1]) {
    bofors(p, X(0.955), fdY - 0.45, side * 0.42, true, side * 0.3);
    bofors(p, X(0.03), fdY - 0.5, side * 0.9, true, Math.PI - side * 0.3);
  }
  p.box(1.2, 0.05, 1.6, [X(0.03), fdY - 0.53, 0], 'paint');

  // Island on the starboard deck edge.
  const iz = -(fdW / 2 - 0.36);
  const ix = X(0.515);
  p.at([0, 0, iz], 0, () => {
    house(p, ix, top, 3.6, 0.5, 0.6);
    house(p, ix + 0.15, top + 0.5, 2.9, 0.42, 0.56);
    house(p, ix + 0.75, top + 0.92, 1.5, 0.36, 0.54, true); // pilot house and flag bridge
    platform(p, ix + 1.15, top + 0.92, 0.6, 1.0, 0.12);
    house(p, ix + 0.85, top + 1.28, 0.9, 0.32, 0.5, true);
    platform(p, ix + 1.0, top + 1.6, 0.6, 0.7);
    // Superfiring twin 5-inch pairs forward and aft of the island.
    gunMount(p, X(0.635), top, 0, 0.42, 0, true);
    house(p, X(0.597), top, 0.65, 0.28, 0.58);
    gunMount(p, X(0.597), top + 0.28, 0, 0.42, 0, true);
    house(p, X(0.43), top, 0.65, 0.28, 0.58);
    gunMount(p, X(0.43), top + 0.28, 0, 0.42, Math.PI, true);
    gunMount(p, X(0.393), top, 0, 0.42, Math.PI, true);
    // Mk 37 directors at each end of the island.
    roundPlatform(p, ix + 1.15, top + 1.63, 0.32, 0, 0.05);
    mk37(p, ix + 1.15, top + 1.66, 0, 0.7);
    roundPlatform(p, ix - 1.15, top + 0.92, 0.32, 0, 0.05);
    mk37(p, ix - 1.15, top + 0.95, 0, 0.7, Math.PI);
    // Quad 40 mm on the island ends.
    bofors(p, ix - 1.55, top + 0.5, 0, true, Math.PI);
    bofors(p, ix + 1.65, top + 0.5, 0, true, 0);
  });
  // The big trunked stack, flat-sided and capped with a sloping top.
  const fn = funnel(p, ix - 0.35, top + 0.92, 1.25, 0.34, 0.04, iz, { sx: 1.9, sz: 0.72, slope: 0.26, taper: 0.92, pipes: false });
  // Tripod mast forward of the stack with the SK bedspring, SC on the yard and SG at the top.
  const mx = ix + 0.35;
  let head: [number, number, number] = [0, 0, 0];
  p.at([0, 0, iz], 0, () => {
    p.strut([mx, top + 1.28, 0], [mx, top + 3.3, 0], 0.045, 'paint');
    p.strut([mx - 0.45, top + 1.28, 0.2], [mx, top + 2.3, 0], 0.03, 'paint');
    p.strut([mx - 0.45, top + 1.28, -0.2], [mx, top + 2.3, 0], 0.03, 'paint');
    platform(p, mx, top + 2.3, 0.5, 0.5, 0, 0.05);
    skRadar(p, [mx + 0.18, top + 2.38, 0], 0.7);
    p.box(0.04, 0.04, 1.1, [mx, top + 2.95, 0], 'dark');
    scRadar(p, [mx - 0.08, top + 3.0, 0], 0.45);
    surfaceRadar(p, [mx + 0.05, top + 3.25, 0], 0.15);
    head = [mx, top + 3.3, iz];
  });
  // Crane abaft the island.
  crane(p, ix - 2.1, top, iz + 0.05, 1.0, 0.8, Math.PI * 0.75);

  // Air group: Hellcats, Avengers and Helldivers spotted aft with wings folded, a few forward.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5; i++) {
      aircraft(p, [X(0.06) + row * 1.05, top + 0.14, (i - 2) * 0.62], 0, 0.95, true, row === 0);
    }
  }
  for (let i = 0; i < 3; i++) aircraft(p, [X(0.22) + i * 1.3, top + 0.14, i % 2 ? 0.6 : -0.6], 0, 0.95, false, true);

  for (const z of [0.5, -0.5, 1.2, -1.2]) screw(p, [X(Math.abs(z) > 0.8 ? 0.13 : 0.07), -0.62, z], 0.3, 4, 2.4);
  rudder(p, X(0.03), -0.2, 0, 0.62, 0.6);

  anchors(p, hull);
  railings(p, hull, X(0.02), X(0.98));
  return {
    funnels: [fn],
    mastheads: [head],
    flightDeck: { x0, x1, y: fdY + 0.101, width: fdW },
    numberAt: X(0.93),
    deckNumberAt: X(0.9),
  };
};
