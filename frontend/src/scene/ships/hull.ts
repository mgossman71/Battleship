/**
 * Lofted ship hulls. The hull is generated from cross-sections ("stations") along its length:
 * a flared V-section with a raked stem at the bow, a round-bilge U-section amidships, and a
 * transom or rounded cruiser stern. Sheer rises toward the bow; destroyers and cruisers get a
 * knuckle in the bow flare.
 *
 * Ship space: x from 0 (stern) to L (bow), y up with the waterline at 0, z to port.
 * The returned geometry has two groups: 0 = hull sides and ends, 1 = deck.
 */
import * as THREE from 'three';

export interface HullParams {
  L: number;
  B: number; // maximum beam at the deck
  freeboard: number; // deck height above the waterline amidships
  draft: number;
  bowStart?: number; // fraction of L where the bow taper begins
  stern?: 'transom' | 'cruiser';
  transom?: number; // transom width as a fraction of the beam
  flare?: number; // how much narrower the bow is at the waterline than at the deck
  bilge?: number; // superellipse exponent amidships (higher = boxier)
  tumble?: number;
  sheerBow?: number;
  sheerStern?: number;
  knuckle?: boolean;
  rake?: number; // stem rake (forward lean of the stem with height)
  bulb?: number; // bulbous forefoot size as a fraction of the beam (Iowa)
  clipper?: boolean; // curved "clipper" stem that sweeps forward toward the deck (Essex long-hull)
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Hull {
  p: Required<HullParams>;
  constructor(params: HullParams) {
    this.p = {
      bowStart: 0.7, stern: 'transom', transom: 0.72, flare: 0.35, bilge: 5, tumble: 0.04,
      sheerBow: 0.35, sheerStern: 0.08, knuckle: false, rake: 0.35, bulb: 0, clipper: false, ...params,
    };
  }

  /** Half-beam at the deck edge, in plan view. */
  deckHalfBeam(x: number): number {
    const { L, B, bowStart, stern, transom } = this.p;
    const sternLen = L * (stern === 'cruiser' ? 0.14 : 0.1);
    if (x < sternLen) {
      const t = x / sternLen;
      const end = stern === 'cruiser' ? 0.35 : transom;
      return (B / 2) * (end + (1 - end) * Math.sin((t * Math.PI) / 2));
    }
    if (x <= L * bowStart) return B / 2;
    const t = (x - L * bowStart) / (L * (1 - bowStart));
    return Math.max(0.004, (B / 2) * (1 - Math.pow(t, 1.85)));
  }

  /** How "bow-like" the section is (0 amidships .. 1 at the stem). */
  bowness(x: number): number {
    return smooth(this.p.L * (this.p.bowStart - 0.08), this.p.L, x);
  }

  deckY(x: number): number {
    const { L, freeboard, sheerBow, sheerStern } = this.p;
    return freeboard + sheerBow * Math.pow(smooth(L * 0.5, L, x), 1.6) + sheerStern * smooth(L * 0.25, 0, x);
  }

  keelY(x: number): number {
    const { L, draft, stern } = this.p;
    // Forefoot cut away toward the stem; the run rises toward the stern.
    const fwd = smooth(L * 0.86, L, x);
    const aft = smooth(L * 0.16, 0, x) * (stern === 'cruiser' ? 0.95 : 0.7);
    // A bulbous bow keeps the forefoot deep right up to the stem.
    const cut = this.p.bulb > 0 ? 0.45 : 0.92;
    return -draft * (1 - fwd * cut) * (1 - aft);
  }

  /** Half-width of the section at height y (ship space). */
  halfWidthAt(x: number, y: number): number {
    const { bilge, tumble, flare, knuckle } = this.p;
    const keel = this.keelY(x), deck = this.deckY(x);
    const t = Math.max(0, Math.min(1, (y - keel) / (deck - keel)));
    const bw = this.bowness(x);
    const k = bilge * (1 - bw) + 1.25 * bw; // U amidships, V at the bow
    let s = Math.pow(1 - Math.pow(1 - t, k), 1 / k);
    // Bow flare: narrower low down, opening toward the deck.
    const wlT = (0 - keel) / (deck - keel);
    if (knuckle) {
      const kt = Math.min(0.95, wlT + 0.35 * (1 - wlT));
      s *= t < kt ? 1 - flare * bw * (1 - t / kt) * 0.9 : 1 - flare * bw * 0.06 * (1 - (t - kt) / (1 - kt));
    } else {
      s *= 1 - flare * bw * (1 - t);
    }
    s *= 1 - tumble * smooth(0.85, 1, t) * (1 - bw);
    let w = this.deckHalfBeam(x) * s;
    if (this.p.bulb > 0) {
      // Bulb: a rounded swelling low on the forefoot, just abaft the stem.
      const L = this.p.L;
      const g = smooth(L * 0.88, L * 0.95, x) * (1 - smooth(L * 0.975, L * 0.998, x));
      const h = Math.exp(-Math.pow((t - 0.25) / 0.17, 2));
      w = Math.max(w, this.p.B * 0.5 * this.p.bulb * g * h * Math.sqrt(Math.max(0, t * 1.1)));
    }
    return w;
  }

  /** Stem rake: sections near the bow lean forward with height. */
  private rakeShift(x: number, y: number): number {
    const keel = this.keelY(x), deck = this.deckY(x);
    const t = Math.max(0, (y - keel) / (deck - keel));
    const prof = this.p.clipper ? t * t * 1.7 : t;
    return this.p.rake * Math.pow(this.bowness(x), 3) * prof * this.p.freeboard;
  }

  /** Build the hull between x0 and x1, closed at both ends. */
  geometry(x0: number, x1: number, stations = 40, rings = 12): THREE.BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const hullIdx: number[] = [];
    const deckIdx: number[] = [];
    const L = this.p.L;
    const ring = (x: number) => {
      const keel = this.keelY(x), deck = this.deckY(x);
      const pts: [number, number, number][] = [];
      for (let j = 0; j <= rings; j++) {
        // Rings bunched toward the keel, where the bilge turns.
        const t = j / rings;
        const yy = keel + (deck - keel) * (1 - Math.cos((t * Math.PI) / 2));
        const w = this.halfWidthAt(x, yy);
        pts.push([x + this.rakeShift(x, yy), yy, w]);
      }
      return pts;
    };
    const xs: number[] = [];
    for (let i = 0; i <= stations; i++) {
      xs.push(x0 + ((x1 - x0) * i) / stations);
    }
    const rows = xs.map(ring);
    const per = (rings + 1) * 2; // port + starboard per station
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      // port (z +), keel -> deck
      for (const [x, y, z] of r) { pos.push(x, y, z); uv.push(x / L, y); }
      // starboard (z -), keel -> deck
      for (const [x, y, z] of r) { pos.push(x, y, -z); uv.push(x / L, y); }
    }
    const v = (i: number, side: 0 | 1, j: number) => i * per + side * (rings + 1) + j;
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < rings; j++) {
        // port side faces +z
        hullIdx.push(v(i, 0, j), v(i + 1, 0, j), v(i + 1, 0, j + 1), v(i, 0, j), v(i + 1, 0, j + 1), v(i, 0, j + 1));
        // starboard faces -z (reverse winding)
        hullIdx.push(v(i, 1, j), v(i + 1, 1, j + 1), v(i + 1, 1, j), v(i, 1, j), v(i, 1, j + 1), v(i + 1, 1, j + 1));
      }
    }
    // Deck: separate vertices so it gets a crisp edge and its own material.
    const deckBase = pos.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const [xp, yp, zp] = rows[i][rings];
      pos.push(xp, yp, zp); uv.push(xp / L, 0);
      pos.push(xp, yp, -zp); uv.push(xp / L, 1);
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const a = deckBase + i * 2, b = a + 2;
      deckIdx.push(a, a + 1, b + 1, a, b + 1, b);
    }
    // End caps (transom / break faces): a fan of the section polygon, with its own vertices.
    const cap = (i: number, facing: 1 | -1) => {
      const r = rows[i];
      const base = pos.length / 3;
      const cy = (r[0][1] + r[rings][1]) / 2;
      pos.push(r[0][0], cy, 0); uv.push(0, 0);
      const outline: [number, number, number][] = [];
      for (let j = 0; j <= rings; j++) outline.push([r[j][0], r[j][1], r[j][2]]);
      for (let j = rings; j >= 0; j--) outline.push([r[j][0], r[j][1], -r[j][2]]);
      for (const [x, y, z] of outline) { pos.push(x, y, z); uv.push(0, 0); }
      for (let k = 0; k < outline.length - 1; k++) {
        if (facing === 1) hullIdx.push(base, base + 1 + k, base + 2 + k);
        else hullIdx.push(base, base + 2 + k, base + 1 + k);
      }
    };
    if (this.deckHalfBeam(x0) > 0.02) cap(0, -1);
    if (this.deckHalfBeam(x1) > 0.02) cap(rows.length - 1, 1);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex([...hullIdx, ...deckIdx]);
    g.addGroup(0, hullIdx.length, 0);
    g.addGroup(hullIdx.length, deckIdx.length, 1);
    g.computeVertexNormals();
    return g;
  }

  /** Point on the deck edge (port side) at x. */
  deckEdge(x: number) {
    const y = this.deckY(x);
    return { y, z: this.halfWidthAt(x, y) };
  }
}
