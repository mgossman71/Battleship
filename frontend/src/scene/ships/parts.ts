/**
 * Ship fittings and the builder that collects them. Parts are positioned in ship space and
 * grouped by material; buildShip merges each group per hull half into a single mesh, so a ship
 * with hundreds of fittings draws in a couple of dozen calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Hull } from './hull';

export type MatKey = 'paint' | 'dark' | 'deck' | 'metal' | 'glass' | 'canvas' | 'plane' | 'hull';
export type Detail = 'full' | 'mini';
type V3 = [number, number, number];

interface Item { geo: THREE.BufferGeometry; mat: MatKey; x: number }

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.index ? g.toNonIndexed() : g;
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((out.attributes.position.count) * 2), 2));
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(k)) out.deleteAttribute(k);
  out.clearGroups();
  if (out !== g) g.dispose();
  return out;
}

export class Parts {
  items: Item[] = [];
  lines: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  constructor(public detail: Detail) {}

  private get cur() { return this.stack[this.stack.length - 1]; }

  /** Run fn with a local frame at pos, rotated by rotY (and optional rotZ). */
  at(pos: V3, rotY: number, fn: () => void, rotZ = 0) {
    tmpE.set(0, rotY, rotZ);
    tmpQ.setFromEuler(tmpE);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), tmpQ, new THREE.Vector3(1, 1, 1));
    this.stack.push(this.cur.clone().multiply(m));
    try { fn(); } finally { this.stack.pop(); }
  }

  add(geo: THREE.BufferGeometry, mat: MatKey, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    tmpE.set(rot[0], rot[1], rot[2]);
    tmpQ.setFromEuler(tmpE);
    tmpM.compose(new THREE.Vector3(...pos), tmpQ, new THREE.Vector3(...scale));
    const g = clean(geo);
    g.applyMatrix4(this.cur.clone().multiply(tmpM));
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    this.items.push({ geo: g, mat, x: (bb.min.x + bb.max.x) / 2 });
    return g;
  }

  box(w: number, h: number, d: number, pos: V3, mat: MatKey = 'paint', rot: V3 = [0, 0, 0]) {
    return this.add(new THREE.BoxGeometry(w, h, d), mat, [pos[0], pos[1] + h / 2, pos[2]], rot);
  }
  /** Rounded block, sitting on pos. */
  block(w: number, h: number, d: number, pos: V3, mat: MatKey = 'paint', r = 0.06) {
    const rr = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
    return this.add(new RoundedBoxGeometry(w, h, d, 2, rr), mat, [pos[0], pos[1] + h / 2, pos[2]]);
  }
  cyl(rt: number, rb: number, h: number, pos: V3, mat: MatKey = 'paint', rot: V3 = [0, 0, 0], seg = 12) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, pos, rot);
  }
  /** A round bar from a to b. */
  strut(a: V3, b: V3, r: number, mat: MatKey = 'dark', seg = 6) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    g.applyQuaternion(q);
    return this.add(g, mat, [mid.x, mid.y, mid.z]);
  }
  line(a: V3, b: V3) {
    const va = new THREE.Vector3(...a).applyMatrix4(this.cur), vb = new THREE.Vector3(...b).applyMatrix4(this.cur);
    this.lines.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
  }

  /** Merge into meshes, split into aft (x <= bx) and fore groups. */
  build(mats: Record<MatKey, THREE.Material>, bx: number | null): { aft: THREE.Object3D[]; fore: THREE.Object3D[] } {
    const out = { aft: [] as THREE.Object3D[], fore: [] as THREE.Object3D[] };
    for (const half of ['aft', 'fore'] as const) {
      const byMat = new Map<MatKey, THREE.BufferGeometry[]>();
      for (const it of this.items) {
        const isFore = bx !== null && it.x > bx;
        if ((half === 'fore') !== isFore) continue;
        if (!byMat.has(it.mat)) byMat.set(it.mat, []);
        byMat.get(it.mat)!.push(it.geo);
      }
      for (const [mat, geos] of byMat) {
        const merged = mergeGeometries(geos, false);
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mats[mat]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        out[half].push(mesh);
      }
    }
    for (const it of this.items) it.geo.dispose();
    this.items = [];
    return out;
  }
}

// ---------------------------------------------------------------------------- guns

/** Main battery turret: sloped face, rangefinder ears, blast bags, tapered barrels. facing 1 = forward. */
export function mainTurret(p: Parts, x: number, y: number, s: number, barrels: number, facing: 1 | -1, z = 0) {
  p.at([x, y, z], facing === 1 ? 0 : Math.PI, () => {
    p.cyl(0.56 * s, 0.6 * s, 0.32 * s, [0, 0.16 * s, 0], 'paint', [0, 0, 0], 20);
    const prof = new THREE.Shape();
    prof.moveTo(-0.78 * s, 0);
    prof.lineTo(0.62 * s, 0);
    prof.lineTo(0.5 * s, 0.46 * s);
    prof.lineTo(-0.66 * s, 0.52 * s);
    prof.lineTo(-0.82 * s, 0.3 * s);
    prof.closePath();
    const house = new THREE.ExtrudeGeometry(prof, { depth: 1.12 * s, bevelEnabled: true, bevelSize: 0.03 * s, bevelThickness: 0.03 * s, bevelSegments: 1 });
    p.add(house, 'paint', [0, 0.3 * s, -0.56 * s]);
    // rangefinder ears
    p.cyl(0.07 * s, 0.07 * s, 1.55 * s, [-0.45 * s, 0.68 * s, 0], 'dark', [Math.PI / 2, 0, 0], 8);
    p.box(0.18 * s, 0.1 * s, 0.18 * s, [-0.45 * s, 0.6 * s, 0.75 * s], 'dark');
    p.box(0.18 * s, 0.1 * s, 0.18 * s, [-0.45 * s, 0.6 * s, -0.75 * s], 'dark');
    // periscope hoods
    p.box(0.12 * s, 0.07 * s, 0.1 * s, [0.05 * s, 0.8 * s, 0.32 * s], 'paint');
    p.box(0.12 * s, 0.07 * s, 0.1 * s, [0.05 * s, 0.8 * s, -0.32 * s], 'paint');
    for (let i = 0; i < barrels; i++) {
      const off = barrels === 1 ? 0 : (i / (barrels - 1) - 0.5) * 0.66 * s;
      p.cyl(0.07 * s, 0.075 * s, 0.14 * s, [0.6 * s, 0.5 * s, off], 'canvas', [0, 0, -Math.PI / 2], 8);
      p.cyl(0.032 * s, 0.055 * s, 1.85 * s, [0.6 * s + 0.95 * s, 0.53 * s, off], 'dark', [0, 0, -Math.PI / 2 + 0.035], 8);
    }
  });
}

/** Enclosed single (or twin) 5-inch mount. */
export function gunMount(p: Parts, x: number, y: number, z: number, s: number, facing: number, twin = false) {
  p.at([x, y, z], facing, () => {
    const w = (twin ? 0.95 : 0.8) * s;
    const prof = new THREE.Shape();
    prof.moveTo(-0.5 * s, 0);
    prof.lineTo(0.42 * s, 0);
    prof.quadraticCurveTo(0.5 * s, 0.25 * s, 0.32 * s, 0.42 * s);
    prof.lineTo(-0.45 * s, 0.44 * s);
    prof.quadraticCurveTo(-0.55 * s, 0.22 * s, -0.5 * s, 0);
    p.add(new THREE.ExtrudeGeometry(prof, { depth: w, bevelEnabled: true, bevelSize: 0.03 * s, bevelThickness: 0.04 * s, bevelSegments: 2 }), 'paint', [0, 0.02 * s, -w / 2]);
    const n = twin ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : (i - 0.5) * 0.36 * s;
      p.cyl(0.03 * s, 0.04 * s, 1.0 * s, [0.42 * s + 0.45 * s, 0.24 * s, off], 'dark', [0, 0, -Math.PI / 2 + 0.06], 7);
    }
    p.box(0.14 * s, 0.07 * s, 0.14 * s, [-0.1 * s, 0.48 * s, 0.18 * s], 'paint');
  });
}

/** 40 mm in a round gun tub (quad or twin). */
export function bofors(p: Parts, x: number, y: number, z: number, quad = true, facing = 0) {
  p.at([x, y, z], facing, () => {
    p.add(new THREE.CylinderGeometry(0.34, 0.34, 0.2, 16, 1, true), 'paint', [0, 0.1, 0]);
    p.cyl(0.34, 0.34, 0.02, [0, 0.01, 0], 'deck', [0, 0, 0], 16);
    p.box(0.24, 0.12, 0.3, [0, 0.08, 0], 'dark');
    const n = quad ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const off = (i / (n - 1) - 0.5) * (quad ? 0.22 : 0.12);
      p.cyl(0.012, 0.016, 0.5, [0.2, 0.34, off], 'dark', [0, 0, -Math.PI / 2 + 0.7], 5);
    }
  });
}

/** 20 mm with shield. */
export function oerlikon(p: Parts, x: number, y: number, z: number, facing = 0) {
  p.at([x, y, z], facing, () => {
    p.cyl(0.025, 0.035, 0.18, [0, 0.09, 0], 'dark', [0, 0, 0], 6);
    p.box(0.02, 0.16, 0.2, [0.08, 0.13, 0], 'paint');
    p.cyl(0.01, 0.012, 0.36, [0.2, 0.3, 0], 'dark', [0, 0, -Math.PI / 2 + 0.5], 5);
  });
}

// ---------------------------------------------------------------------------- superstructure

/** Deckhouse level with a band of bridge windows. */
export function house(p: Parts, x: number, y: number, w: number, h: number, d: number, windows = false) {
  p.block(w, h, d, [x, y, 0], 'paint', 0.05);
  if (windows) p.box(w * 1.01, h * 0.22, d * 1.01, [x, y + h * 0.58, 0], 'glass');
}

/** Funnel with cap band, grille and steam pipes. Returns the smoke point. */
export function funnel(p: Parts, x: number, y: number, h: number, r: number, rake = 0.1, z = 0): THREE.Vector3 {
  const g = new THREE.CylinderGeometry(r * 0.95, r, h, 24);
  g.scale(1.4, 1, 0.82);
  p.add(g, 'paint', [x, y + h / 2, z], [0, 0, rake]);
  const top: V3 = [x - Math.sin(rake) * h, y + h * Math.cos(rake), z];
  const cap = new THREE.CylinderGeometry(r * 0.98, r * 0.98, h * 0.1, 24);
  cap.scale(1.4, 1, 0.82);
  p.add(cap, 'dark', [top[0] + Math.sin(rake) * h * 0.05, top[1] - h * 0.05, z], [0, 0, rake]);
  const grille = new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.02, 24);
  grille.scale(1.4, 1, 0.82);
  p.add(grille, 'metal', [top[0], top[1] - 0.02, z], [0, 0, rake]);
  if (p.detail === 'full') {
    p.strut([x - r * 1.2, y, z + r * 0.4], [top[0] - r * 1.1, top[1] + 0.08, z + r * 0.4], 0.025, 'paint');
    p.strut([x - r * 1.2, y, z - r * 0.4], [top[0] - r * 1.1, top[1] + 0.08, z - r * 0.4], 0.025, 'paint');
  }
  return new THREE.Vector3(top[0], top[1] + 0.1, z);
}

/** Lattice "bedspring" air-search antenna. */
export function bedspring(p: Parts, pos: V3, w: number, h: number) {
  p.at(pos, 0, () => {
    const t = 0.018;
    p.box(t, h, w, [0, 0, 0], 'dark');
    if (p.detail === 'mini') return;
    for (let i = 0; i <= 4; i++) p.box(t * 1.6, t, w, [0.01, (h * i) / 4, 0], 'dark');
    for (let i = 0; i <= 5; i++) p.box(t * 1.6, h, t, [0.01, 0, -w / 2 + (w * i) / 5], 'dark');
  });
}

/** Curved surface-search antenna. */
export function surfaceRadar(p: Parts, pos: V3, s = 0.35) {
  const g = new THREE.CylinderGeometry(s, s, s * 0.35, 12, 1, true, -0.6, 1.2);
  p.add(g, 'dark', pos, [0, Math.PI / 2, 0]);
}

/** Gun director with a rangefinder across it. */
export function director(p: Parts, x: number, y: number, s: number) {
  p.cyl(0.22 * s, 0.26 * s, 0.25 * s, [x, y + 0.125 * s, 0], 'paint', [0, 0, 0], 12);
  p.block(0.55 * s, 0.32 * s, 0.48 * s, [x, y + 0.25 * s, 0], 'paint', 0.05);
  p.cyl(0.05 * s, 0.05 * s, 1.0 * s, [x - 0.1 * s, y + 0.5 * s, 0], 'dark', [Math.PI / 2, 0, 0], 8);
  if (p.detail === 'full') surfaceRadar(p, [x + 0.05 * s, y + 0.75 * s, 0], 0.22 * s);
}

/** Tripod mast with platform, topmast, yardarm and radar. Returns the masthead. */
export function tripod(p: Parts, x: number, y: number, h: number, radar = true): V3 {
  const top: V3 = [x, y + h, 0];
  p.strut([x, y, 0], top, 0.07, 'paint');
  p.strut([x - h * 0.32, y, h * 0.2], [x, y + h * 0.8, 0], 0.045, 'paint');
  p.strut([x - h * 0.32, y, -h * 0.2], [x, y + h * 0.8, 0], 0.045, 'paint');
  p.block(0.6, 0.12, 0.6, [x, y + h * 0.78, 0], 'paint', 0.03);
  p.strut(top, [x, y + h * 1.45, 0], 0.03, 'dark');
  p.box(0.04, 0.04, h * 0.55, [x, y + h * 1.18, 0], 'dark');
  if (radar) bedspring(p, [x + 0.15, y + h * 1.0, 0], 0.9, 0.45);
  return [x, y + h * 1.45, 0];
}

/** Raked pole mast with yard and radar. Returns the masthead. */
export function poleMast(p: Parts, x: number, y: number, h: number, rake = 0.08, radar = true): V3 {
  const top: V3 = [x - Math.sin(rake) * h, y + h, 0];
  p.strut([x, y, 0], top, 0.04, 'paint');
  p.box(0.035, 0.035, h * 0.5, [x - Math.sin(rake) * h * 0.75, y + h * 0.75, 0], 'dark');
  if (radar) surfaceRadar(p, [top[0] + 0.05, top[1] - h * 0.12, 0], 0.22);
  return top;
}

export function searchlight(p: Parts, pos: V3, facing = 0) {
  p.at(pos, facing, () => {
    p.cyl(0.03, 0.04, 0.12, [0, 0.06, 0], 'dark', [0, 0, 0], 6);
    p.cyl(0.07, 0.07, 0.12, [0, 0.18, 0], 'paint', [0, 0, Math.PI / 2], 10);
  });
}

/** Ship's boat hanging in davits on one side (side = +1 port, -1 starboard). */
export function lifeboat(p: Parts, x: number, y: number, z: number, side: 1 | -1, len = 0.75) {
  const g = new THREE.CapsuleGeometry(len * 0.16, len * 0.68, 4, 8);
  g.rotateZ(Math.PI / 2);
  g.scale(1, 0.7, 1);
  p.add(g, 'canvas', [x, y + 0.25, z]);
  if (p.detail === 'full') for (const dx of [-len * 0.38, len * 0.38]) {
    p.strut([x + dx, y, z - side * 0.12], [x + dx, y + 0.45, z - side * 0.05], 0.015, 'dark');
    p.strut([x + dx, y + 0.45, z - side * 0.05], [x + dx, y + 0.45, z + side * 0.08], 0.015, 'dark');
  }
}

export function torpedoMount(p: Parts, x: number, y: number, facing = 0) {
  p.at([x, y, 0], facing, () => {
    p.cyl(0.2, 0.22, 0.08, [0, 0.04, 0], 'paint', [0, 0, 0], 12);
    for (let i = 0; i < 5; i++) p.cyl(0.035, 0.035, 0.95, [0, 0.13, (i - 2) * 0.075], 'dark', [0, 0, Math.PI / 2], 8);
    p.box(0.2, 0.12, 0.42, [-0.4, 0.08, 0], 'paint');
  });
}

export function depthChargeRack(p: Parts, x: number, y: number, z: number) {
  p.box(0.5, 0.03, 0.14, [x, y + 0.12, z], 'dark');
  for (let i = 0; i < 4; i++) p.cyl(0.05, 0.05, 0.1, [x - 0.18 + i * 0.12, y + 0.2, z], 'dark', [Math.PI / 2, 0, 0], 8);
}

/** Anchor on the bow and the hawse pipe it hangs from. */
export function anchors(p: Parts, hull: Hull) {
  const L = hull.p.L;
  const x = L * 0.93;
  for (const side of [1, -1] as const) {
    const y = hull.deckY(x) - 0.12;
    const z = hull.halfWidthAt(x, y) * side;
    p.cyl(0.05, 0.05, 0.03, [x, y, z + side * 0.01], 'dark', [Math.PI / 2, 0, 0], 10);
    p.box(0.08, 0.2, 0.025, [x - 0.02, y - 0.28, z + side * 0.02], 'dark');
  }
}

/** Stanchions and two rails along the deck edge between x0 and x1. */
export function railings(p: Parts, hull: Hull, x0: number, x1: number, deckYOffset = 0) {
  if (p.detail !== 'full') return;
  const step = 0.32, h = 0.12;
  for (const side of [1, -1] as const) {
    let prev: V3 | null = null;
    for (let x = x0; x <= x1; x += step) {
      const e = hull.deckEdge(x);
      if (e.z < 0.05) break;
      const base: V3 = [x, e.y + deckYOffset, side * (e.z - 0.03)];
      p.box(0.012, h, 0.012, base, 'metal');
      const top: V3 = [base[0], base[1] + h, base[2]];
      const mid: V3 = [base[0], base[1] + h * 0.5, base[2]];
      if (prev) {
        p.strut([prev[0], prev[1] + h, prev[2]], top, 0.006, 'metal', 3);
        p.strut([prev[0], prev[1] + h * 0.5, prev[2]], mid, 0.006, 'metal', 3);
      }
      prev = base;
    }
  }
}

/** A row of portholes along the hull side. */
export function portholes(p: Parts, hull: Hull, x0: number, x1: number, below = 0.3, step = 0.42) {
  if (p.detail !== 'full') return;
  for (const side of [1, -1] as const) {
    for (let x = x0; x <= x1; x += step) {
      const y = hull.deckY(x) - below;
      const z = hull.halfWidthAt(x, y);
      if (z < 0.1 || y < 0.12) continue;
      p.cyl(0.03, 0.03, 0.012, [x, y, side * (z + 0.004)], 'glass', [Math.PI / 2, 0, 0], 8);
    }
  }
}

// ---------------------------------------------------------------------------- aircraft

/**
 * A generic carrier aircraft: lathed fuselage with a radial-engine cowling, tapered wings,
 * tail and canopy. folded = wings swung up for deck parking.
 */
export function aircraft(p: Parts, pos: V3, heading: number, s = 1, folded = false, bomber = false) {
  p.at(pos, heading, () => {
    const len = (bomber ? 1.15 : 1.0) * s;
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const r = (t < 0.12 ? 0.08 + t * 0.4 : t < 0.45 ? 0.13 : 0.13 * (1 - (t - 0.45) / 0.55) + 0.025) * s;
      prof.push(new THREE.Vector2(r, t * len - len * 0.45));
    }
    const body = new THREE.LatheGeometry(prof, 10);
    body.rotateZ(-Math.PI / 2); // lathe axis y -> nose at +x
    body.rotateY(Math.PI);
    p.add(body, 'plane');
    p.cyl(0.13 * s, 0.13 * s, 0.08 * s, [len * 0.47, 0, 0], 'dark', [0, 0, Math.PI / 2], 12);
    const canopy = new THREE.SphereGeometry(0.08 * s, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    p.add(canopy, 'glass', [len * 0.12, 0.09 * s, 0], [0, 0, 0], [bomber ? 3.2 : 2, 1, 1]);
    // wings
    const wing = new THREE.Shape();
    const span = (bomber ? 0.72 : 0.64) * s;
    wing.moveTo(0.14 * s, 0);
    wing.lineTo(0.08 * s, span);
    wing.lineTo(-0.06 * s, span);
    wing.lineTo(-0.14 * s, 0);
    wing.closePath();
    for (const side of [1, -1]) {
      const g = new THREE.ExtrudeGeometry(wing, { depth: 0.025 * s, bevelEnabled: false });
      g.rotateX((Math.PI / 2) * side); // span along +z (port) or -z (starboard)
      if (folded) {
        // Folded for deck parking: the wing swings up beside the fuselage.
        p.add(g, 'plane', [len * 0.1, -0.04 * s, side * 0.12 * s], [-side * (Math.PI / 2 - 0.25), 0, 0], [1, 1, 0.55]);
      } else {
        p.add(g, 'plane', [len * 0.1, -0.04 * s, side * 0.05 * s]);
      }
    }
    // tail
    p.box(0.16 * s, 0.02 * s, 0.42 * s, [-len * 0.48, 0.02 * s, 0], 'plane');
    p.box(0.18 * s, 0.22 * s, 0.02 * s, [-len * 0.5, 0.03 * s, 0], 'plane');
  });
}

export { RoundedBoxGeometry };
