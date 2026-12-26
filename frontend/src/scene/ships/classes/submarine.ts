import * as THREE from 'three';
import type { Parts } from '../parts';
import { bofors, oerlikon, surfaceRadar } from '../parts';
import type { ClassResult } from './index';

export const SUB = { L: 17, R: 0.7, cy: -0.1 };

/** Pressure-hull radius along the length (t = 0 stern .. 1 bow). */
export function subRadius(t: number): number {
  const { R } = SUB;
  if (t > 0.86) return R * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2))) * 0.97 + 0.02;
  if (t < 0.28) return Math.max(0.05, R * Math.pow(t / 0.28, 0.75));
  return R;
}

/**
 * Fleet submarine: teardrop pressure hull with saddle tanks, a flat free-flooding casing with
 * limber holes, a sail with bridge and periscope shears, a deck gun and an AA platform.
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
    y = y < 0 ? y * (1 + 0.06 * saddle) : y * 0.92;
    pos.setXYZ(i, x, y + cy, z);
  }
  g.computeVertexNormals();
  p.add(g, 'hull');

  // Casing: flat deck along the top, tapered at the ends.
  const top = cy + R * 0.92 + 0.06;
  const plan = new THREE.Shape();
  const xs0 = L * 0.06, xs1 = L * 0.95;
  plan.moveTo(xs0, 0.05);
  plan.quadraticCurveTo(L * 0.16, 0.3, L * 0.3, 0.3);
  plan.lineTo(L * 0.82, 0.3);
  plan.quadraticCurveTo(L * 0.92, 0.25, xs1, 0.02);
  plan.lineTo(xs1, -0.02);
  plan.quadraticCurveTo(L * 0.92, -0.25, L * 0.82, -0.3);
  plan.lineTo(L * 0.3, -0.3);
  plan.quadraticCurveTo(L * 0.16, -0.3, xs0, -0.05);
  plan.closePath();
  const deck = new THREE.ExtrudeGeometry(plan, { depth: 0.05, bevelEnabled: false });
  deck.rotateX(-Math.PI / 2);
  p.add(deck, 'deck', [0, top, 0]);
  p.box(L * 0.52, 0.14, 0.58, [L * 0.56, top - 0.14, 0], 'paint');
  if (p.detail === 'full') {
    for (const side of [1, -1]) for (let x = L * 0.32; x < L * 0.8; x += 0.28) p.box(0.14, 0.05, 0.01, [x, top - 0.1, side * 0.295], 'glass');
  }

  // Sail: rounded fairwater with a bridge step and windows.
  const sx = L * 0.56;
  const side = new THREE.Shape();
  side.moveTo(-1.05, 0);
  side.lineTo(1.0, 0);
  side.quadraticCurveTo(1.25, 0.45, 0.85, 0.82);
  side.lineTo(0.2, 0.82);
  side.lineTo(0.12, 0.95);
  side.lineTo(-0.75, 0.95);
  side.quadraticCurveTo(-1.15, 0.5, -1.05, 0);
  const sail = new THREE.ExtrudeGeometry(side, { depth: 0.42, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 2 });
  p.add(sail, 'paint', [sx, top, -0.21]);
  p.box(0.7, 0.06, 0.44, [sx + 0.45, top + 0.7, 0], 'glass');
  // Periscope shears and radar
  p.strut([sx - 0.1, top + 0.9, 0.1], [sx - 0.1, top + 2.0, 0.1], 0.035, 'paint');
  p.strut([sx - 0.1, top + 0.9, -0.1], [sx - 0.1, top + 2.0, -0.1], 0.035, 'paint');
  p.strut([sx - 0.1, top + 2.0, 0.1], [sx - 0.1, top + 2.4, 0.1], 0.02, 'dark');
  p.strut([sx - 0.4, top + 0.9, 0], [sx - 0.4, top + 1.9, 0], 0.025, 'dark');
  surfaceRadar(p, [sx - 0.4, top + 1.95, 0], 0.2);
  // Deck gun forward of the sail
  p.at([L * 0.69, top + 0.05, 0], 0, () => {
    p.cyl(0.08, 0.12, 0.3, [0, 0.15, 0], 'dark', [0, 0, 0], 10);
    p.box(0.05, 0.28, 0.34, [0.12, 0.25, 0], 'paint');
    p.cyl(0.035, 0.045, 1.0, [0.55, 0.38, 0], 'dark', [0, 0, -Math.PI / 2 + 0.06], 8);
  });
  // "Cigarette deck" AA platform aft of the sail
  p.cyl(0.32, 0.32, 0.05, [sx - 1.25, top + 0.55, 0], 'deck', [0, 0, 0], 14);
  p.strut([sx - 1.25, top, 0], [sx - 1.25, top + 0.55, 0], 0.05, 'paint');
  bofors(p, sx - 1.25, top + 0.57, 0, false, Math.PI);
  oerlikon(p, sx + 0.95, top + 0.82, 0, 0);

  return { funnels: [], mastheads: [[sx - 0.1, top + 2.4, 0.1]] };
}
