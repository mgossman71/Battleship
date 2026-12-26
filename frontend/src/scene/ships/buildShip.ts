/**
 * Procedural WWII US Navy warships (Essex, Iowa, Baltimore, Fletcher and Gato classes), built
 * from code with no model files, after public-domain Navy photos and plans. This module assembles a
 * ship from a lofted hull (hull.ts), class-specific fittings (classes/*), period camouflage
 * paint (materials.ts) and merges everything into a few meshes per hull half.
 *
 * Every ship is split at a break point into `fore` and `aft` groups so the sinking sequence can
 * snap the hull in two; damage leaves scorch marks via shader uniforms.
 *
 * Ship body space: +x toward the bow, +y up (waterline at y = 0), +z to port; the body's origin
 * is the middle of the ship.
 */
import * as THREE from 'three';
import type { ShipType } from '../../lib/types';
import { Hull } from './hull';
import { Parts, aircraft, type Detail, type MatKey } from './parts';
import { makeMaterials, disposeMaterials, MAX_DMG, type ShipMaterials, type Scheme } from './materials';
import { HULLS, BUILDERS, type ClassResult } from './classes';
import { buildSubmarine, SUB, subRadius } from './classes/submarine';

export const CELL_LEN = 6; // world length of one grid square

export interface ShipSpec { length: number; beam: number; height: number; draft: number; breakAt: number }
const surface = (t: Exclude<ShipType, 'submarine'>, breakAt: number): ShipSpec => ({
  length: HULLS[t].L, beam: HULLS[t].B, height: HULLS[t].freeboard + HULLS[t].draft, draft: HULLS[t].draft, breakAt,
});
export const SPECS: Record<ShipType, ShipSpec> = {
  carrier: surface('carrier', 0.46),
  battleship: surface('battleship', 0.42),
  cruiser: surface('cruiser', 0.45),
  destroyer: surface('destroyer', 0.5),
  submarine: { length: SUB.L, beam: SUB.R * 2, height: 1.3, draft: 0.95, breakAt: 0.5 },
};
const SECTIONS: Record<ShipType, number> = { carrier: 5, battleship: 4, cruiser: 3, submarine: 3, destroyer: 2 };

export type { ShipMaterials };

export interface ShipModel {
  type: ShipType;
  root: THREE.Group; // position/rotation on the water (origin = middle of the ship)
  body: THREE.Group; // bobbing/listing pivot
  fore: THREE.Group;
  aft: THREE.Group;
  spec: ShipSpec;
  mats: ShipMaterials;
  funnelTops: THREE.Vector3[]; // body space
  sections: number;
  breaks: boolean;
  /** Body-space point on the hull side for grid section i (0 = bow end). side +1 = port. */
  sectionPoint(i: number, side?: 1 | -1, height?: number): THREE.Vector3;
  setDamage(sections: number[]): void;
  dispose(): void;
}

/** Generic hull-number decal (white shadowed digits on a transparent background). */
function numberTexture(n: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.font = 'bold 104px Impact, "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(n, 134, 70);
  ctx.fillStyle = '#e8e6de';
  ctx.fillText(n, 128, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Real hull numbers for each class (Essex CVs, Iowa BBs, Baltimore CAs, Fletcher DDs, Gato SSs). */
const HULL_NUMBERS: Record<ShipType, [number, number][]> = {
  carrier: [[9, 20], [31, 40], [45, 47]],
  battleship: [[61, 64]],
  cruiser: [[68, 75], [130, 136]],
  destroyer: [[445, 451], [465, 481], [498, 502], [507, 522], [526, 541], [544, 547], [550, 597], [629, 691], [792, 804]],
  submarine: [[212, 264], [275, 284], [361, 364]],
};
function hullNumber(type: ShipType): string {
  const ranges = HULL_NUMBERS[type];
  const [a, b] = ranges[Math.floor(Math.random() * ranges.length)];
  return String(a + Math.floor(Math.random() * (b - a + 1)));
}

let sharedPlane: THREE.MeshStandardMaterial | null = null;
function planeMaterial() {
  if (!sharedPlane) sharedPlane = new THREE.MeshStandardMaterial({ color: 0x3e4c5e, roughness: 0.6, metalness: 0.25 });
  return sharedPlane;
}

export function buildShip(type: ShipType, opts: { detail?: Detail; scheme?: Scheme } = {}): ShipModel {
  const detail = opts.detail ?? 'full';
  const spec = SPECS[type];
  const L = spec.length;
  const sub = type === 'submarine';
  const hull = sub ? null : new Hull(HULLS[type as Exclude<ShipType, 'submarine'>]);
  const deckY = hull ? hull.p.freeboard : 0.4;
  const mats = makeMaterials({ deckY, type, scheme: opts.scheme, frame: { L, y0: -spec.draft, y1: L * 0.22, deckY } });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fore = new THREE.Group();
  const aft = new THREE.Group();
  body.add(fore, aft);
  const breaks = !sub;
  const bx = L * spec.breakAt;
  // The body's origin is the middle of the ship; fore/aft pivot at the break.
  fore.position.set(bx - L / 2, 0, 0);
  aft.position.set(bx - L / 2, 0, 0);
  const place = (o: THREE.Object3D, toFore: boolean) => {
    o.position.x -= bx;
    (toFore ? fore : aft).add(o);
  };

  const hullNo = hullNumber(type);
  const parts = new Parts(detail);
  parts.breakAt = breaks ? bx : null;
  const res: ClassResult = hull ? BUILDERS[type as Exclude<ShipType, 'submarine'>](parts, hull) : buildSubmarine(parts);

  // Hull halves (sides + deck).
  if (hull) {
    const st = detail === 'full' ? L * 1.6 : L * 0.7;
    for (const [a, b, toFore] of [[0, bx, false], [bx, L, true]] as const) {
      const n = Math.max(8, Math.round((st * (b - a)) / L));
      const m = new THREE.Mesh(hull.geometry(a, b, n, detail === 'full' ? 12 : 7), [mats.hull, mats.deck]);
      m.castShadow = true;
      m.receiveShadow = true;
      place(m, toFore);
    }
  }

  // Fittings merged per material and half.
  const matMap: Record<MatKey, THREE.Material> = {
    paint: mats.paint, dark: mats.dark, deck: mats.deck, metal: mats.metal, glass: mats.glass,
    canvas: mats.canvas, hull: mats.hull, plane: planeMaterial(),
  };
  const built = parts.build(matMap, breaks ? bx : null);
  for (const o of built.aft) place(o, false);
  for (const o of built.fore) place(o, true);

  // Carrier flight deck planking: a textured plane per half, UVs continuous across the break.
  if (res.flightDeck) {
    const { x0, x1, y, width } = res.flightDeck;
    const ranges: [number, number, boolean][] = breaks ? [[x0, bx, false], [bx, x1, true]] : [[x0, x1, false]];
    for (const [a, b, toFore] of ranges) {
      const g = new THREE.PlaneGeometry(b - a, width);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (a + uv.getX(i) * (b - a) - x0) / (x1 - x0));
      const m = new THREE.Mesh(g, mats.flightTop);
      m.position.set((a + b) / 2, y, 0);
      m.receiveShadow = true;
      place(m, toFore);
    }
  }

  // Hull numbers on both bows.
  if (detail === 'full' && hull && res.numberAt) {
    const tex = numberTexture(hullNo);
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.8 });
    const x = res.numberAt;
    const y = hull.deckY(x) * 0.6;
    const h = Math.min(0.42, hull.deckY(x) * 0.5);
    for (const side of [1, -1] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(h * 2, h), mat);
      m.position.set(x, y, side * (hull.halfWidthAt(x, y) + 0.015));
      m.rotation.y = side === 1 ? 0 : Math.PI;
      m.userData.decal = true;
      place(m, x > bx);
    }
  }

  // Carrier: the big hull number on the forward flight deck, read from astern.
  if (detail === 'full' && res.flightDeck && res.deckNumberAt) {
    const tex = numberTexture(hullNo);
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.85 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), mat);
    m.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
    m.position.set(res.deckNumberAt, res.flightDeck.y + 0.004, 0);
    m.userData.decal = true;
    place(m, res.deckNumberAt > bx);
  }

  // Rigging from the mastheads to the bow and stern.
  if (detail === 'full' && hull && res.mastheads.length) {
    const pts: number[] = [];
    const heads = res.mastheads;
    pts.push(...heads[0], L * 0.975, hull.deckY(L * 0.975) + 0.05, 0);
    pts.push(...heads[heads.length - 1], L * 0.02, hull.deckY(L * 0.02) + 0.1, 0);
    for (let i = 0; i < heads.length - 1; i++) pts.push(...heads[i], ...heads[i + 1]);
    for (const hd of heads) for (const s of [1, -1]) {
      const x = hd[0] - 0.8;
      const y = hull.deckY(x);
      pts.push(...hd, x, y + 0.05, hd[2] + s * hull.halfWidthAt(x, y) * 0.9);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    place(new THREE.LineSegments(g, mats.rigging), false);
  }

  // Keep the ship-space transform used by the paint shader current.
  let lastFrame = -1;
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.onBeforeRender = (renderer) => {
      const f = renderer.info.render.frame;
      if (f === lastFrame) return;
      lastFrame = f;
      body.updateWorldMatrix(true, false);
      mats.bodyInv.value.copy(body.matrixWorld).invert();
    };
  });

  const funnelTops = res.funnels.map((f) => f.clone().setX(f.x - L / 2));
  const sections = SECTIONS[type];
  const halfWidth = (x: number, y: number) => (hull ? hull.halfWidthAt(x, Math.min(y, hull.deckY(x))) : Math.max(0.1, subRadius(x / L) * 1.1));
  const defaultY = hull ? hull.p.freeboard * 0.55 : 0.15;

  const model: ShipModel = {
    type, root, body, fore, aft, spec, mats, funnelTops, sections, breaks,
    sectionPoint(i, side = 1, height) {
      const x = L - (i + 0.5) * (L / sections);
      const y = height ?? defaultY;
      return new THREE.Vector3(x - L / 2, y, side * halfWidth(x, y) * 0.99);
    },
    setDamage(list) {
      for (let k = 0; k < MAX_DMG; k++) mats.damage.value[k].set(0, 0, 0, 0);
      list.slice(0, MAX_DMG).forEach((s, k) => {
        const p = model.sectionPoint(s, 1, hull ? hull.p.freeboard * 0.7 : 0.3);
        mats.damage.value[k].set(p.x, p.y, 0, Math.min(3.2, L / sections) * 0.9);
      });
    },
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if ((m as any).geometry) m.geometry.dispose();
        if (m.userData?.decal) {
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.map?.dispose();
          mat.dispose();
        }
      });
      disposeMaterials(mats);
    },
  };
  return model;
}

/** A free-flying aircraft (recon plane, victory flyover). The child named 'prop' spins. */
export function buildPlane(scale = 2.2): THREE.Group {
  const p = new Parts('full');
  aircraft(p, [0, 0, 0], 0, scale, false, false);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c2126, roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b0f12, roughness: 0.15, metalness: 0.6 });
  const mats = { plane: planeMaterial(), dark, glass } as unknown as Record<MatKey, THREE.Material>;
  const built = p.build(mats, null);
  const g = new THREE.Group();
  for (const o of built.aft) g.add(o);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.02 * scale, 0.5 * scale, 0.05 * scale), dark);
  prop.position.x = 0.53 * scale;
  prop.name = 'prop';
  g.add(prop);
  return g;
}
