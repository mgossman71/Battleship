import * as THREE from 'three';
import type { Parts } from '../parts';
import { bofors, oerlikon, surfaceRadar, screw } from '../parts';
import type { ClassResult } from './index';

/** Gato: 95 x 8.3 m. */
export const SUB = { L: 17, R: 0.74, cy: -0.16 };

const ss = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Pressure-hull radius along the length (t = 0 stern .. 1 bow). */
export function subRadius(t: number): number {
  const { R } = SUB;
  if (t > 0.86) return R * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2))) * 0.97 + 0.02;
  if (t < 0.28) return Math.max(0.05, R * Math.pow(t / 0.28, 0.75));
  return R;
}

/**
 * Gato-class fleet submarine as refitted in 1944: teardrop pressure hull with saddle tanks; a
 * long free-flooding casing pierced by rows of limber holes, rising to a flared bow; the
 * cut-down fairwater with an open bridge, a forward gun deck and an after "cigarette deck";
 * periscope shears with the SJ surface radar and the SD air-search mast; a 4-inch/50 deck gun;
 * 40 mm and 20 mm; bow planes, stern planes, rudder and twin screws.
 */
export function buildSubmarine(p: Parts): ClassResult {
  const { L, R, cy } = SUB;
  const prof: THREE.Vector2[] = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    prof.push(new THREE.Vector2(subRadius(t), t * L));
  }
  const g = new THREE.LatheGeometry(prof, 28);
  // Lathe runs along +y; lay it along +x with the bow forward.
  g.rotateZ(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i), z = pos.getZ(i);
    const t = x / L; // stern at x = 0, bow at x = L
    // Saddle tanks bulge the sides amidships and below.
    const saddle = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.22) / 0.62)));
    z *= 1 + 0.2 * saddle * (y < 0.2 * R ? 1 : 0.6);
    if (y < 0) y *= 1 + 0.06 * saddle;
    else {
      // Toward the ends the hull's upper works rise to deck height in a knife-edged wedge,
      // so the casing never floats above the tapering pressure hull.
      const end = 1 - ss(0.2, 0.34, t) * (1 - ss(0.84, 0.93, t));
      const frac = Math.min(1, y / Math.max(1e-3, subRadius(Math.min(1, Math.max(0, t)))));
      const rise = t < 0.5 ? 0.25 + 0.75 * ss(0.0, 0.13, t) : 1; // the stern slopes down into the sea
      y = y * 0.92 * (1 - end) + frac * R * 0.92 * rise * end;
    }
    // Raked stem: the bow leans forward with height, like a surface ship's.
    const rake = y > 0 ? (y / R) * 0.55 * ss(0.88, 1, t) : 0;
    pos.setXYZ(i, x + rake, y + cy, z);
  }
  g.computeVertexNormals();
  p.add(g, 'hull');

  // Casing: a flat deck along the top, tapered at the ends.
  const top = cy + R * 0.92 + 0.06;
  const plan = new THREE.Shape();
  const xs0 = L * 0.12, xs1 = L * 0.9;
  plan.moveTo(xs0, 0.05);
  plan.quadraticCurveTo(L * 0.16, 0.32, L * 0.3, 0.32);
  plan.lineTo(L * 0.8, 0.32);
  plan.quadraticCurveTo(L * 0.88, 0.3, xs1, 0.24);
  plan.lineTo(xs1, -0.24);
  plan.quadraticCurveTo(L * 0.88, -0.3, L * 0.8, -0.32);
  plan.lineTo(L * 0.3, -0.32);
  plan.quadraticCurveTo(L * 0.16, -0.32, xs0, -0.05);
  plan.closePath();
  const deck = new THREE.ExtrudeGeometry(plan, { depth: 0.05, bevelEnabled: false });
  deck.rotateX(-Math.PI / 2);
  p.add(deck, 'deck', [0, top, 0]);
  // Casing sides, with two staggered rows of limber holes.
  p.box(L * 0.66, 0.2, 0.62, [L * 0.53, top - 0.2, 0], 'paint');
  if (p.detail === 'full') {
    for (const side of [1, -1]) {
      for (let x = L * 0.22; x < L * 0.85; x += 0.2) {
        p.box(0.11, 0.045, 0.01, [x, top - 0.09, side * 0.315], 'glass');
        if (Math.floor(x / 0.2) % 3 !== 0) p.box(0.11, 0.045, 0.01, [x + 0.1, top - 0.17, side * 0.315], 'glass');
      }
    }
  }
  // Flared bow casing, rising to the stem.
  const bow = new THREE.Shape();
  bow.moveTo(0, 0);
  bow.lineTo(L * 0.1, 0);
  bow.lineTo(L * 0.1 + 0.05, 0.24);
  bow.lineTo(L * 0.1 - 0.05, 0.3);
  bow.quadraticCurveTo(L * 0.04, 0.12, 0, 0.05);
  bow.closePath();
  const bowG = new THREE.ExtrudeGeometry(bow, { depth: 0.44, bevelEnabled: false, steps: 1 });
  bowG.translate(0, 0, -0.22);
  {
    // Taper to a knife edge at the stem in plan view.
    const bp = bowG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) bp.setZ(i, bp.getZ(i) * (1 - 0.92 * Math.pow(Math.max(0, bp.getX(i)) / (L * 0.1 + 0.05), 1.6)));
    bowG.computeVertexNormals();
  }
  p.add(bowG, 'paint', [L * 0.88, top - 0.25, 0]);
  // Bow planes rigged out, stern planes and rudder.
  for (const side of [1, -1]) {
    p.box(0.4, 0.03, 0.24, [L * 0.9, top - 0.36, side * 0.36], 'hull');
    p.box(0.45, 0.03, 0.4, [L * 0.025, cy - 0.05, side * 0.32], 'hull');
  }
  p.box(0.42, 0.55, 0.03, [L * 0.012, cy - 0.62, 0], 'hull');
  for (const side of [1, -1]) screw(p, [L * 0.035, cy - 0.15, side * 0.36], 0.22, 4, 1.6);

  // Fairwater (1944 cut-down): open bridge amidships, gun deck forward, cigarette deck aft.
  const sx = L * 0.57;
  const side = new THREE.Shape();
  side.moveTo(-1.15, 0);
  side.lineTo(1.2, 0);
  side.quadraticCurveTo(1.35, 0.18, 1.2, 0.34); // forward gun deck
  side.lineTo(0.62, 0.34);
  side.lineTo(0.55, 0.7); // bridge
  side.lineTo(-0.5, 0.7);
  side.lineTo(-0.58, 0.34);
  side.lineTo(-1.05, 0.34); // cigarette deck
  side.quadraticCurveTo(-1.25, 0.15, -1.15, 0);
  const fair = new THREE.ExtrudeGeometry(side, { depth: 0.4, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 2 });
  p.add(fair, 'paint', [sx, top, -0.2]);
  p.box(0.9, 0.05, 0.46, [sx + 0.05, top + 0.6, 0], 'glass');
  if (p.detail === 'full') {
    // Rails around the gun decks.
    for (const [x0, x1] of [[sx + 0.62, sx + 1.25], [sx - 1.1, sx - 0.58]]) {
      for (const s of [1, -1]) p.strut([x0, top + 0.5, s * 0.22], [x1, top + 0.5, s * 0.22], 0.008, 'metal', 3);
    }
  }
  // Periscope shears: two tall housings, the SJ radar mast and the SD mast.
  const shx = sx + 0.05;
  for (const s of [1, -1]) p.strut([shx, top + 0.7, s * 0.09], [shx, top + 2.1, s * 0.09], 0.04, 'paint');
  p.box(0.12, 0.05, 0.3, [shx, top + 1.4, 0], 'paint');
  p.strut([shx, top + 2.1, 0.09], [shx, top + 2.6, 0.09], 0.02, 'dark');
  p.strut([shx, top + 2.1, -0.09], [shx, top + 2.35, -0.09], 0.025, 'dark');
  p.strut([shx - 0.35, top + 0.7, 0], [shx - 0.35, top + 1.55, 0], 0.025, 'dark');
  surfaceRadar(p, [shx - 0.33, top + 1.58, 0], 0.17); // SJ
  p.strut([shx + 0.32, top + 0.7, 0], [shx + 0.32, top + 1.7, 0], 0.014, 'dark'); // SD
  p.box(0.03, 0.03, 0.22, [shx + 0.32, top + 1.68, 0], 'dark');

  // 4-inch/50 deck gun forward of the fairwater.
  p.at([sx + 1.75, top + 0.05, 0], 0, () => {
    p.cyl(0.09, 0.13, 0.28, [0, 0.14, 0], 'dark', [0, 0, 0], 10);
    p.box(0.3, 0.12, 0.2, [0.05, 0.26, 0], 'dark');
    p.cyl(0.032, 0.045, 1.05, [0.55, 0.36, 0], 'dark', [0, 0, -Math.PI / 2 + 0.05], 8);
  });
  // 40 mm on the cigarette deck, 20 mm on the forward gun deck.
  bofors(p, sx - 0.82, top + 0.34, 0, false, Math.PI);
  oerlikon(p, sx + 0.92, top + 0.34, 0, 0);
  p.cyl(0.03, 0.03, 0.3, [L * 0.46, top + 0.15, 0], 'dark', [0, 0, 0], 6);

  return { funnels: [], mastheads: [[shx, top + 2.6, 0.09]] };
}
