/**
 * Procedural WWII-style warships, built from code (no model files): hull lofted from a
 * deck outline with flare and sheer, superstructure, turrets, funnels, masts, radar, and a
 * flight deck with parked aircraft on the carrier.
 *
 * Every ship is split at a break point into `fore` and `aft` groups so the sinking sequence can
 * snap the hull in two. Materials carry a weathering shader (streaks, grime), a red
 * anti-fouling bottom and boot-topping stripe, and up to 6 scorch marks driven by uniforms.
 *
 * Local axes: +x toward the bow, +y up (waterline at y = 0), +z to port.
 */
import * as THREE from 'three';
import type { ShipType } from '../../lib/types';
import { deckTexture } from '../textures';

export const CELL_LEN = 6; // world length of one grid square
const MAX_DMG = 6;

export interface ShipSpec { length: number; beam: number; height: number; draft: number; breakAt: number }
export const SPECS: Record<ShipType, ShipSpec> = {
  carrier: { length: 30, beam: 3.8, height: 3.0, draft: 1.1, breakAt: 0.45 },
  battleship: { length: 24, beam: 3.6, height: 2.7, draft: 1.2, breakAt: 0.42 },
  cruiser: { length: 18, beam: 2.5, height: 2.1, draft: 0.9, breakAt: 0.45 },
  submarine: { length: 17, beam: 1.6, height: 1.6, draft: 1.15, breakAt: 0.5 },
  destroyer: { length: 12, beam: 1.6, height: 1.6, draft: 0.7, breakAt: 0.5 },
};
const SECTIONS: Record<ShipType, number> = { carrier: 5, battleship: 4, cruiser: 3, submarine: 3, destroyer: 2 };

// ---------------------------------------------------------------------------- materials

const NOISE_GLSL = /* glsl */ `
  float sh_hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float sh_noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(sh_hash(i), sh_hash(i+vec2(1,0)), u.x), mix(sh_hash(i+vec2(0,1)), sh_hash(i+vec2(1,1)), u.x), u.y); }
  float sh_fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*sh_noise(p); p*=2.03; a*=0.5; } return v; }
`;

export interface ShipMaterials {
  hull: THREE.MeshStandardMaterial;
  paint: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  flight: THREE.MeshStandardMaterial[];
  damage: { value: THREE.Vector4[] };
  bodyInv: { value: THREE.Matrix4 };
}

function weathered(color: number, opts: { hull?: boolean; damage: { value: THREE.Vector4[] }; bodyInv: { value: THREE.Matrix4 }; rough?: number; metal?: number; streak?: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.72, metalness: opts.metal ?? 0.25 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDmg = opts.damage;
    shader.uniforms.uBodyInv = opts.bodyInv;
    // Ship-space position (relative to the ship body), so weathering and scorch marks stick to the hull.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShipPos;\nuniform mat4 uBodyInv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShipPos = (uBodyInv * modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vShipPos;\nuniform vec4 uDmg[${MAX_DMG}];\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 sp = vShipPos;
          float streak = sh_fbm(vec2(sp.x*2.2 + sp.z*2.2, sp.y*0.35));
          float grime = sh_fbm(sp.xz*0.9 + sp.y*0.5);
          diffuseColor.rgb *= 0.82 + 0.3*grime;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34,0.2,0.12), smoothstep(0.62, 0.85, streak) * ${(opts.streak ?? 0.35).toFixed(2)});
          ${opts.hull ? `
          if (sp.y < -0.06) diffuseColor.rgb = vec3(0.42,0.12,0.09) * (0.8 + 0.3*grime);
          else if (sp.y < 0.16) diffuseColor.rgb = vec3(0.05,0.05,0.05);
          ` : ''}
          for (int i = 0; i < ${MAX_DMG}; i++) {
            vec4 d = uDmg[i];
            if (d.w > 0.0) {
              float dist = distance(sp, d.xyz) + (sh_noise(sp.xy*3.0)-0.5)*d.w*0.6;
              float scorch = 1.0 - smoothstep(d.w*0.25, d.w, dist);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02,0.018,0.015), scorch*0.92);
            }
          }
        }`,
      );
  };
  m.customProgramCacheKey = () => `ship-${opts.hull ? 'h' : 'p'}-${opts.streak ?? 0.35}`;
  return m;
}

export function makeMaterials(): ShipMaterials {
  const damage = { value: Array.from({ length: MAX_DMG }, () => new THREE.Vector4(0, 0, 0, 0)) };
  const bodyInv = { value: new THREE.Matrix4() };
  const deck = deckTexture();
  const flightTop = new THREE.MeshStandardMaterial({ map: deck, roughness: 0.85, metalness: 0.1 });
  const paint = weathered(0x7b858c, { damage, bodyInv });
  return {
    hull: weathered(0x6d777e, { hull: true, damage, bodyInv, streak: 0.5 }),
    paint,
    dark: weathered(0x3d4448, { damage, bodyInv, rough: 0.6, metal: 0.4 }),
    deck: weathered(0x5b5348, { damage, bodyInv, rough: 0.9, metal: 0.05, streak: 0.1 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x2a2e31, roughness: 0.45, metalness: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0b0f12, roughness: 0.15, metalness: 0.6, emissive: 0x1a1408, emissiveIntensity: 0.6 }),
    flight: [paint, paint, flightTop, paint, paint, paint],
    damage,
    bodyInv,
  };
}

// ---------------------------------------------------------------------------- geometry helpers

function hullHalfBeam(x: number, L: number, B: number, bowStart: number, transom: number) {
  const sternLen = L * 0.12;
  if (x < sternLen) return (B / 2) * (transom + (1 - transom) * Math.sin(((x / sternLen) * Math.PI) / 2));
  if (x <= L * bowStart) return B / 2;
  const t = (x - L * bowStart) / (L * (1 - bowStart));
  return Math.max(0.02, (B / 2) * (1 - Math.pow(t, 1.9)));
}

/** Hull segment between x0 and x1 (ship space), keel at -draft, deck at height-draft. */
function hullSegment(spec: ShipSpec, x0: number, x1: number, opts: { bowStart?: number; transom?: number; sheer?: number; flare?: number }) {
  const { length: L, beam: B, height: H, draft } = spec;
  const bowStart = opts.bowStart ?? 0.72, transom = opts.transom ?? 0.72;
  const shape = new THREE.Shape();
  const n = 28;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    pts.push(new THREE.Vector2(x, hullHalfBeam(x, L, B, bowStart, transom)));
  }
  for (let i = n; i >= 0; i--) {
    const x = x0 + ((x1 - x0) * i) / n;
    pts.push(new THREE.Vector2(x, -hullHalfBeam(x, L, B, bowStart, transom)));
  }
  shape.setFromPoints(pts);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: H, bevelEnabled: false, steps: 5 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -draft, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const flare = opts.flare ?? 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const h = (y + draft) / H; // 0 keel .. 1 deck
    const taper = 1 - flare + flare * Math.pow(Math.max(0, h), 0.55);
    const sheer = (opts.sheer ?? 0.5) * THREE.MathUtils.smoothstep(x, L * 0.6, L) * h;
    pos.setXYZ(i, x, y + sheer, z * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

interface Builder {
  root: THREE.Group;
  parts: { mesh: THREE.Object3D; x: number }[];
  mats: ShipMaterials;
  spec: ShipSpec;
}

function add(b: Builder, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, rot?: [number, number, number]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  b.parts.push({ mesh: m, x });
  return m;
}
const box = (b: Builder, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material | THREE.Material[] = b.mats.paint) =>
  add(b, new THREE.BoxGeometry(w, h, d), mat, x, y + h / 2, z);
const cyl = (b: Builder, rt: number, rb: number, h: number, x: number, y: number, z: number, mat: THREE.Material = b.mats.paint, seg = 14) =>
  add(b, new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y + h / 2, z);

/** Gun turret: barbette, sloped-front house and barrels. facing +1 = forward. */
function turret(b: Builder, x: number, y: number, size: number, barrels: number, facing: 1 | -1, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const barbette = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.55, size * 0.6, size * 0.35, 16), b.mats.paint);
  barbette.position.y = size * 0.17;
  g.add(barbette);
  const prof = new THREE.Shape();
  const L = size * 1.5, H = size * 0.55;
  prof.moveTo(-L * 0.45, 0); prof.lineTo(L * 0.55, 0); prof.lineTo(L * 0.4, H); prof.lineTo(-L * 0.42, H); prof.lineTo(-L * 0.5, H * 0.5); prof.closePath();
  const house = new THREE.Mesh(new THREE.ExtrudeGeometry(prof, { depth: size * 1.05, bevelEnabled: true, bevelSize: size * 0.04, bevelThickness: size * 0.04, bevelSegments: 1 }), b.mats.paint);
  house.position.set(0, size * 0.33, -size * 0.52);
  g.add(house);
  for (let i = 0; i < barrels; i++) {
    const off = barrels === 1 ? 0 : (i / (barrels - 1) - 0.5) * size * 0.6;
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.05, size * 0.07, size * 1.9, 8), b.mats.dark);
    brl.rotation.z = -Math.PI / 2 + 0.04;
    brl.position.set(L * 0.5 + size * 0.85, size * 0.62, off);
    g.add(brl);
  }
  g.rotation.y = facing === 1 ? 0 : Math.PI;
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  b.parts.push({ mesh: g, x });
  return g;
}

function funnel(b: Builder, x: number, y: number, h: number, r: number, rake = 0.12) {
  const geo = new THREE.CylinderGeometry(r * 0.92, r, h, 18);
  geo.scale(1.35, 1, 0.85);
  const f = add(b, geo, b.mats.paint, x, y + h / 2, 0, [0, 0, rake]);
  const cap = add(b, new THREE.CylinderGeometry(r * 0.95, r * 0.95, h * 0.12, 18).scale(1.35, 1, 0.85), b.mats.dark, x - Math.sin(rake) * h * 0.5, y + h * 0.97, 0, [0, 0, rake]);
  return { f, cap, top: new THREE.Vector3(x - Math.sin(rake) * h * 0.55, y + h * 1.05, 0) };
}

function mast(b: Builder, x: number, y: number, h: number) {
  cyl(b, 0.05, 0.09, h, x, y, 0, b.mats.dark, 6);
  box(b, 0.06, 0.06, h * 0.45, x, y + h * 0.72, 0, b.mats.dark);
  box(b, 0.35, 0.22, 0.5, x + 0.05, y + h * 0.9, 0, b.mats.dark); // radar
}

function bridge(b: Builder, x: number, y: number, w: number, d: number, levels: number, levelH: number) {
  let cy = y;
  for (let i = 0; i < levels; i++) {
    const s = 1 - i * 0.16;
    box(b, w * s, levelH, d * s, x - i * 0.08, cy, 0);
    box(b, w * s * 1.01, levelH * 0.22, d * s * 1.01, x - i * 0.08, cy + levelH * 0.6, 0, b.mats.glass);
    cy += levelH;
  }
  return cy;
}

function aaGuns(b: Builder, x: number, y: number, z: number, n = 2) {
  for (let i = 0; i < n; i++) {
    cyl(b, 0.12, 0.14, 0.12, x + i * 0.4, y, z, b.mats.paint, 8);
    add(b, new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), b.mats.dark, x + i * 0.4 + 0.2, y + 0.18, z, [0, 0, -1.1]);
  }
}

function plane(mats: { body: THREE.Material; dark: THREE.Material }, s = 1): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.05 * s, 1.1 * s, 8), mats.body);
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.11 * s, 0.15 * s, 10), mats.dark);
  nose.rotation.z = Math.PI / 2;
  nose.position.x = 0.6 * s;
  g.add(nose);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.3 * s, 0.03 * s, 1.4 * s), mats.body);
  wing.position.set(0.15 * s, -0.03 * s, 0);
  g.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.025 * s, 0.5 * s), mats.body);
  tail.position.x = -0.5 * s;
  g.add(tail);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2 * s, 0.25 * s, 0.025 * s), mats.body);
  fin.position.set(-0.5 * s, 0.12 * s, 0);
  g.add(fin);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.09 * s, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mats.dark);
  canopy.scale.set(1.8, 1, 1);
  canopy.position.set(0.1 * s, 0.08 * s, 0);
  g.add(canopy);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.02 * s, 0.5 * s, 0.05 * s), mats.dark);
  prop.position.x = 0.69 * s;
  prop.name = 'prop';
  g.add(prop);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

/** A free-flying aircraft (recon plane, victory flyover). */
export function buildPlane(scale = 2.2): THREE.Group {
  return plane({ body: new THREE.MeshStandardMaterial({ color: 0x5b6b7a, roughness: 0.6, metalness: 0.3 }), dark: new THREE.MeshStandardMaterial({ color: 0x1c2126, roughness: 0.5 }) }, scale);
}

// ---------------------------------------------------------------------------- ships

export interface ShipModel {
  type: ShipType;
  root: THREE.Group; // position/rotation on the water (origin = middle of the ship)
  body: THREE.Group; // bobbing/listing pivot
  fore: THREE.Group;
  aft: THREE.Group;
  spec: ShipSpec;
  mats: ShipMaterials;
  funnelTops: THREE.Vector3[]; // ship space
  sections: number;
  breaks: boolean;
  /** Ship-space point on the hull side for grid section i (0 = bow end). side +1 = port (facing +z). */
  sectionPoint(i: number, side?: 1 | -1, height?: number): THREE.Vector3;
  /** Mark a section as damaged (scorch mark). */
  setDamage(sections: number[]): void;
  dispose(): void;
}

export function buildShip(type: ShipType): ShipModel {
  const spec = SPECS[type];
  const mats = makeMaterials();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const b: Builder = { root: body, parts: [], mats, spec };
  const L = spec.length, deckY = spec.height - spec.draft;
  const funnelTops: THREE.Vector3[] = [];
  const bx = L * spec.breakAt;

  if (type === 'submarine') {
    const geo = new THREE.CapsuleGeometry(spec.beam / 2, L - spec.beam, 8, 18);
    geo.rotateZ(Math.PI / 2);
    geo.scale(1, 0.85, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      // fine bow, tapered stern
      const t = x / (L / 2);
      if (t < -0.55) pos.setXYZ(i, x, pos.getY(i) * (1 - (Math.abs(t) - 0.55) * 0.9), pos.getZ(i) * (1 - (Math.abs(t) - 0.55) * 0.9));
    }
    geo.computeVertexNormals();
    add(b, geo, mats.hull, L / 2, -0.35, 0);
    box(b, L * 0.75, 0.12, 0.7, L * 0.52, 0.32, 0, mats.deck);
    // conning tower (sail)
    const sail = new THREE.Shape();
    sail.moveTo(-1.3, 0); sail.lineTo(1.2, 0); sail.quadraticCurveTo(1.5, 0.6, 1.0, 1.15); sail.lineTo(-1.1, 1.15); sail.quadraticCurveTo(-1.4, 0.6, -1.3, 0);
    add(b, new THREE.ExtrudeGeometry(sail, { depth: 0.6, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }), mats.paint, L * 0.55, 0.38, -0.3);
    cyl(b, 0.04, 0.04, 1.0, L * 0.56, 1.5, 0, mats.dark, 6);
    cyl(b, 0.04, 0.04, 0.8, L * 0.52, 1.5, 0, mats.dark, 6);
    box(b, 0.25, 0.2, 0.25, L * 0.5, 1.5, 0, mats.dark);
    turret(b, L * 0.7, 0.38, 0.45, 1, 1);
    aaGuns(b, L * 0.42, 0.38, 0, 1);
  } else {
    const opts = type === 'carrier' ? { bowStart: 0.78, transom: 0.85, sheer: 0.3, flare: 0.45 } : type === 'destroyer' ? { bowStart: 0.68, transom: 0.65, sheer: 0.45, flare: 0.5 } : { bowStart: 0.7, transom: 0.7, sheer: 0.5, flare: 0.5 };
    add(b, hullSegment(spec, 0, bx, opts), mats.hull, 0, 0, 0);
    add(b, hullSegment(spec, bx, L, opts), mats.hull, 0, 0, 0);
    // decks: a thin plank skin over each segment's top
    const deckSkin = (x0: number, x1: number) => {
      const g = hullSegment({ ...spec, height: 0.06, draft: 0 }, x0, x1, { ...opts, flare: 0, sheer: 0 });
      g.scale(0.97, 1, 0.94);
      const m = add(b, g, mats.deck, (1 - 0.97) * (x0 + x1) / 2, deckY + 0.005, 0);
      // follow the sheer at the bow
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + (opts.sheer ?? 0.5) * THREE.MathUtils.smoothstep(pos.getX(i), L * 0.6, L));
      g.computeVertexNormals();
      return m;
    };
    deckSkin(0, bx);
    deckSkin(bx, L);

    if (type === 'carrier') {
      box(b, L * 0.8, 1.25, spec.beam * 0.92, L * 0.47, deckY, 0); // hangar
      const fd = add(b, new THREE.BoxGeometry(L * 0.98, 0.16, spec.beam * 1.55), mats.flight, L * 0.5, deckY + 1.33, 0);
      fd.userData.split = true;
      const iz = -spec.beam * 0.62;
      const islandTop = (() => {
        box(b, 3.4, 1.3, 0.9, L * 0.58, deckY + 1.41, iz);
        box(b, 2.6, 0.9, 0.8, L * 0.59, deckY + 2.71, iz);
        box(b, 2.62, 0.2, 0.82, L * 0.59, deckY + 3.25, iz, mats.glass);
        return deckY + 3.61;
      })();
      const fn = funnel(b, L * 0.55, islandTop, 1.3, 0.55, 0.1);
      fn.f.position.z = iz; fn.cap.position.z = iz; fn.top.z = iz;
      funnelTops.push(fn.top);
      const mz = iz;
      cyl(b, 0.05, 0.09, 2.6, L * 0.62, islandTop, mz, mats.dark, 6);
      box(b, 0.5, 0.3, 0.7, L * 0.62, islandTop + 2.3, mz, mats.dark);
      for (let i = 0; i < 4; i++) aaGuns(b, L * (0.12 + i * 0.2), deckY + 1.0, spec.beam * 0.8, 1);
      const pm = { body: new THREE.MeshStandardMaterial({ color: 0x55657a, roughness: 0.6, metalness: 0.3 }), dark: new THREE.MeshStandardMaterial({ color: 0x1b1f23, roughness: 0.5 }) };
      for (let i = 0; i < 7; i++) {
        const p = plane(pm, 1.25);
        p.position.set(L * 0.08 + (i % 4) * 1.7 + (i >= 4 ? 0.8 : 0), deckY + 1.5, i >= 4 ? 0.9 : -0.6 + (i % 2) * 0.1);
        p.rotation.y = Math.PI * 0.05 * (i % 2 ? 1 : -1);
        b.parts.push({ mesh: p, x: p.position.x });
      }
    } else if (type === 'battleship') {
      turret(b, L * 0.8, deckY, 1.15, 3, 1);
      box(b, 1.6, 0.5, 1.6, L * 0.7, deckY, 0);
      turret(b, L * 0.7, deckY + 0.5, 1.15, 3, 1);
      turret(b, L * 0.2, deckY, 1.15, 3, -1);
      box(b, L * 0.3, 0.9, spec.beam * 0.62, L * 0.48, deckY, 0); // citadel
      const top = bridge(b, L * 0.6, deckY + 0.9, 2.2, 1.8, 4, 0.75);
      box(b, 0.9, 0.9, 0.9, L * 0.6, top, 0, mats.dark); // director
      const fn = funnel(b, L * 0.46, deckY + 0.9, 2.6, 0.7, 0.1);
      funnelTops.push(fn.top);
      mast(b, L * 0.39, deckY + 0.9, 4.2);
      for (const z of [1, -1]) for (let i = 0; i < 3; i++) turret(b, L * (0.38 + i * 0.09), deckY + 0.9, 0.42, 2, 1, z * spec.beam * 0.36);
      aaGuns(b, L * 0.3, deckY + 0.9, 1.0, 2);
      aaGuns(b, L * 0.3, deckY + 0.9, -1.0, 2);
    } else if (type === 'cruiser') {
      turret(b, L * 0.8, deckY, 0.85, 3, 1);
      box(b, 1.1, 0.4, 1.1, L * 0.69, deckY, 0);
      turret(b, L * 0.69, deckY + 0.4, 0.85, 3, 1);
      turret(b, L * 0.18, deckY, 0.85, 3, -1);
      box(b, L * 0.34, 0.7, spec.beam * 0.6, L * 0.45, deckY, 0);
      bridge(b, L * 0.6, deckY + 0.7, 1.6, 1.4, 3, 0.6);
      funnelTops.push(funnel(b, L * 0.48, deckY + 0.7, 1.9, 0.45, 0.14).top);
      funnelTops.push(funnel(b, L * 0.39, deckY + 0.7, 1.8, 0.45, 0.14).top);
      mast(b, L * 0.55, deckY + 2.5, 2.8);
      // aircraft crane + floatplane
      cyl(b, 0.06, 0.1, 1.4, L * 0.3, deckY + 0.7, 0, mats.dark, 6);
      const fp = plane({ body: new THREE.MeshStandardMaterial({ color: 0x5d6a72 }), dark: new THREE.MeshStandardMaterial({ color: 0x1b1f23 }) }, 0.9);
      fp.position.set(L * 0.33, deckY + 1.0, 0.5);
      b.parts.push({ mesh: fp, x: fp.position.x });
    } else if (type === 'destroyer') {
      turret(b, L * 0.83, deckY, 0.55, 1, 1);
      turret(b, L * 0.72, deckY + 0.3, 0.55, 1, 1);
      box(b, 0.6, 0.3, 0.6, L * 0.72, deckY, 0);
      turret(b, L * 0.14, deckY, 0.55, 1, -1);
      box(b, L * 0.32, 0.55, spec.beam * 0.6, L * 0.48, deckY, 0);
      bridge(b, L * 0.62, deckY + 0.55, 1.2, 1.0, 2, 0.55);
      funnelTops.push(funnel(b, L * 0.5, deckY + 0.55, 1.3, 0.3, 0.2).top);
      funnelTops.push(funnel(b, L * 0.41, deckY + 0.55, 1.2, 0.3, 0.2).top);
      mast(b, L * 0.58, deckY + 1.6, 2.0);
      // torpedo tubes
      for (const x of [L * 0.3, L * 0.36]) for (let k = 0; k < 4; k++) add(b, new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8), mats.dark, x, deckY + 0.15, (k - 1.5) * 0.15, [Math.PI / 2, 0, 0.0]);
    }
  }

  // Split parts between the fore and aft halves around the break point.
  const fore = new THREE.Group();
  const aft = new THREE.Group();
  // The body's origin is the middle of the ship, so pitch and roll pivot about the centre.
  fore.position.set(bx - L / 2, 0, 0);
  aft.position.set(bx - L / 2, 0, 0);
  for (const f of funnelTops) f.x -= L / 2;
  body.add(fore, aft);
  const breaks = type !== 'submarine';
  for (const p of b.parts) {
    // Hull segments are positioned at x=0; judge them by their geometry.
    let cx = p.x;
    const mesh = p.mesh as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry && p.x === 0) {
      mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox!;
      cx = (bb.min.x + bb.max.x) / 2;
    }
    const target = breaks && cx > bx ? fore : aft;
    p.mesh.position.x -= bx;
    target.add(p.mesh);
  }
  // Long one-piece items (the flight deck) are cut in two meshes so the break looks right.
  if (breaks) {
    for (const g of [fore, aft]) {
      for (const child of [...g.children]) {
        if (!child.userData.split) continue;
        const m = child as THREE.Mesh;
        const geo = m.geometry as THREE.BoxGeometry;
        const w = geo.parameters.width, h = geo.parameters.height, d = geo.parameters.depth;
        const x0 = m.position.x + bx - w / 2, x1 = m.position.x + bx + w / 2;
        g.remove(m);
        const aftW = bx - x0, foreW = x1 - bx;
        const a = new THREE.Mesh(new THREE.BoxGeometry(aftW, h, d), m.material);
        a.position.set(-aftW / 2, m.position.y, m.position.z);
        const f = new THREE.Mesh(new THREE.BoxGeometry(foreW, h, d), m.material);
        f.position.set(foreW / 2, m.position.y, m.position.z);
        a.castShadow = f.castShadow = true;
        a.receiveShadow = f.receiveShadow = true;
        aft.add(a);
        fore.add(f);
      }
    }
  }

  // Keep the ship-space transform used by the weathering shader current.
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

  const sections = SECTIONS[type];
  const model: ShipModel = {
    type, root, body, fore, aft, spec, mats, funnelTops, sections, breaks,
    sectionPoint(i, side = 1, height) {
      const x = L - (i + 0.5) * (L / sections);
      const half = hullHalfBeam(x, L, spec.beam, 0.72, 0.72);
      const y = height ?? (type === 'submarine' ? 0.2 : deckY * 0.55);
      return new THREE.Vector3(x - L / 2, y, side * half * (type === 'carrier' ? 1.0 : 0.98));
    },
    setDamage(list) {
      for (let k = 0; k < MAX_DMG; k++) mats.damage.value[k].set(0, 0, 0, 0);
      list.slice(0, MAX_DMG).forEach((s, k) => {
        const p = model.sectionPoint(s, 1, deckY * 0.7);
        mats.damage.value[k].set(p.x, p.y, 0, Math.min(3.2, L / sections) * 0.9);
      });
    },
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const m of [mats.hull, mats.paint, mats.dark, mats.deck, mats.metal, mats.glass]) m.dispose();
    },
  };
  return model;
}
