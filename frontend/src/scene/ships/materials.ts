/**
 * Ship paint and surface shaders. Everything is computed in ship space (relative to the ship's
 * body, via the uBodyInv uniform) so patterns stick to the hull as it rolls and breaks apart:
 *
 *  - the US Navy camouflage "Measures" each class actually wore in 1943-45: 21 (all navy
 *    blue), 22 (navy blue hull, haze grey above), 9 (submarine black), and the dazzle measures
 *    31, 32 and 33. Each ship's pattern is drawn into a small canvas texture (port and
 *    starboard differ, as on the real ships) and projected onto its sides in ship space.
 *  - horizontal decks and roofs in deck blue, picked out by the surface normal
 *  - steel plating: strakes and plate butts as bump-mapped seams
 *  - rust streaks under the deck edge, salt and grime toward the waterline
 *  - red anti-fouling bottom, black boot-topping and a scum line on the hull
 *  - up to six scorch marks from damage
 */
import * as THREE from 'three';
import { deckTexture } from '../textures';
import type { ShipType } from '../../lib/types';

export const MAX_DMG = 6;
export type Scheme = 'm9' | 'm21' | 'm22' | 'm31' | 'm32' | 'm33';

/** Measures each class wore in the Pacific, 1943-45 (repeats weight the common ones). */
export const CLASS_SCHEMES: Record<ShipType, Scheme[]> = {
  carrier: ['m21', 'm33', 'm32', 'm21'],
  battleship: ['m21', 'm22', 'm32', 'm22'],
  cruiser: ['m21', 'm32', 'm32', 'm22'],
  destroyer: ['m21', 'm31', 'm22', 'm21'],
  submarine: ['m9', 'm32', 'm9'],
};

export interface ShipMaterials {
  hull: THREE.MeshStandardMaterial;
  paint: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  canvas: THREE.MeshStandardMaterial;
  flightTop: THREE.MeshStandardMaterial;
  rigging: THREE.LineBasicMaterial;
  damage: { value: THREE.Vector4[] };
  bodyInv: { value: THREE.Matrix4 };
  scheme: Scheme;
  camo: THREE.Texture;
}

const NOISE = /* glsl */ `
  float sh_hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float sh_noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(sh_hash(i), sh_hash(i+vec2(1,0)), u.x), mix(sh_hash(i+vec2(0,1)), sh_hash(i+vec2(1,1)), u.x), u.y); }
  float sh_fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*sh_noise(p); p*=2.03; a*=0.5; } return v; }
  // Bump mapping from a scalar height using screen-space derivatives.
  vec3 sh_bump(vec3 pos, vec3 n, float h, float k) {
    vec3 dpx = dFdx(pos), dpy = dFdy(pos);
    float dhx = dFdx(h) * k, dhy = dFdy(h) * k;
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 g = sign(det) * (dhx * r1 + dhy * r2);
    return normalize(abs(det) * n - g);
  }
`;

// Period paint colours (sRGB hex): 5-N navy blue, 5-O ocean grey, 5-H haze grey, 5-L light
// grey, 5-P pale grey, BK dull black, 20-B deck blue, the Measure 31 greens and anti-fouling red.
const C = {
  navy: new THREE.Color('#4f5c69'),
  ocean: new THREE.Color('#6d7882'),
  haze: new THREE.Color('#8f99a1'),
  light: new THREE.Color('#b0b8bd'),
  pale: new THREE.Color('#c6cbcc'),
  black: new THREE.Color('#2b2f33'),
  subBlack: new THREE.Color('#25282a'),
  navyGreen: new THREE.Color('#47513f'),
  oceanGreen: new THREE.Color('#68715c'),
  hazeGreen: new THREE.Color('#8b927f'),
  deckBlue: new THREE.Color('#4a525c'),
  red: new THREE.Color('#6b2a22'),
};
const hex = (c: THREE.Color) => '#' + c.getHexString();

/** Pattern frame: ship space x in [-L/2, L/2], y in [y0, y1]. */
export interface CamoFrame { L: number; y0: number; y1: number; deckY: number }

const CW = 1024, CH = 512; // texture size; top half port, bottom half starboard

/**
 * Paint one side's pattern into a half of the canvas. Dazzle is built the way the Measure
 * designs were: big slanted panels across the length, then long wedges cutting through them.
 */
function paintSide(ctx: CanvasRenderingContext2D, top: number, scheme: Scheme, f: CamoFrame) {
  const H = CH / 2;
  const rowOf = (y: number) => top + H * (1 - (y - f.y0) / (f.y1 - f.y0));
  const fill = (c: THREE.Color) => { ctx.fillStyle = hex(c); };
  const plain = (c: THREE.Color) => { fill(c); ctx.fillRect(0, top, CW, H); };
  if (scheme === 'm9') return plain(C.subBlack);
  if (scheme === 'm21') return plain(C.navy);
  if (scheme === 'm22') {
    // Navy blue up to the lowest point of the main deck, haze grey above, parallel to the waterline.
    plain(C.haze);
    fill(C.navy);
    const r = rowOf(f.deckY);
    ctx.fillRect(0, r, CW, top + H - r);
    return;
  }
  const pal = scheme === 'm31' ? [C.hazeGreen, C.oceanGreen, C.navyGreen, C.black]
    : scheme === 'm33' ? [C.pale, C.light, C.ocean, C.haze]
    : [C.light, C.ocean, C.black, C.haze];
  const pick = (not: number) => {
    let i = Math.floor(Math.random() * 3);
    if (i === not) i = (i + 1 + Math.floor(Math.random() * 2)) % 3;
    return i;
  };
  // Panels: boundaries slant one way or the other across the full height.
  plain(pal[0]);
  const yTop = top, yBot = top + H;
  let x = -CW * 0.05;
  let prev = 0;
  while (x < CW * 1.05) {
    const w = CW * (0.07 + Math.random() * 0.12);
    const skew = (Math.random() - 0.5) * CW * 0.28;
    const ci = pick(prev);
    prev = ci;
    fill(pal[ci]);
    ctx.beginPath();
    ctx.moveTo(x + skew, yTop);
    ctx.lineTo(x + w + skew * (0.6 + Math.random() * 0.8), yTop);
    ctx.lineTo(x + w - skew * 0.2, yBot);
    ctx.lineTo(x - skew * 0.4, yBot);
    ctx.closePath();
    ctx.fill();
    x += w;
  }
  // Long wedges low on the hull and splinter shapes higher up.
  const hullTop = rowOf(f.deckY + 0.25), wl = rowOf(0);
  for (let i = 0; i < 5 + Math.floor(Math.random() * 3); i++) {
    const x0 = Math.random() * CW, len = CW * (0.12 + Math.random() * 0.2) * (Math.random() < 0.5 ? -1 : 1);
    fill(pal[i % 2 === 0 ? 2 : Math.floor(Math.random() * 3)]);
    ctx.beginPath();
    if (Math.random() < 0.6) {
      const a = hullTop + (wl - hullTop) * Math.random() * 0.4, b = wl + 4;
      ctx.moveTo(x0, a);
      ctx.lineTo(x0 + len, b - (b - a) * Math.random() * 0.3);
      ctx.lineTo(x0 + len * 0.1, b);
    } else {
      const a = top + H * (0.1 + Math.random() * 0.5);
      ctx.moveTo(x0, a);
      ctx.lineTo(x0 + len * 0.6, a + H * (0.1 + Math.random() * 0.25));
      ctx.lineTo(x0 + len, a - H * 0.05);
    }
    ctx.closePath();
    ctx.fill();
  }
  // Measure 32/33 keep the hull's lowest band clear of light colours near the stem and stern
  // rarely; real designs vary, so leave as drawn. Light grey upperworks above the masts' base.
  if (scheme !== 'm31') {
    fill(pal[3]);
    ctx.fillRect(0, top, CW, Math.max(0, rowOf(f.deckY + f.L * 0.12) - top));
  }
}

export function camoTexture(scheme: Scheme, f: CamoFrame): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = CW;
  c.height = CH;
  const ctx = c.getContext('2d')!;
  paintSide(ctx, 0, scheme, f); // port (v 0.5 .. 1)
  paintSide(ctx, CH / 2, scheme, f); // starboard (v 0 .. 0.5)
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

const glslColor = (c: THREE.Color) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

interface Opts {
  kind: 'hull' | 'paint' | 'deck' | 'dark';
  seed: number;
  deckY: number;
  damage: { value: THREE.Vector4[] };
  bodyInv: { value: THREE.Matrix4 };
  camo: { value: THREE.Texture };
  frame: { value: THREE.Vector3 }; // (L/2, y0, y1)
}

function shipMaterial(base: THREE.ColorRepresentation, o: Opts, rough = 0.72, metal = 0.25): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: base, roughness: rough, metalness: metal });
  const isHull = o.kind === 'hull';
  const painted = o.kind === 'hull' || o.kind === 'paint';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDmg = o.damage;
    shader.uniforms.uBodyInv = o.bodyInv;
    shader.uniforms.uCamo = o.camo;
    shader.uniforms.uCamoFrame = o.frame;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShipPos;\nvarying vec3 vShipNrm;\nuniform mat4 uBodyInv;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        mat4 shipM = uBodyInv * modelMatrix;
        vShipPos = (shipM * vec4(position, 1.0)).xyz;
        vShipNrm = normalize(mat3(shipM) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vShipPos;\nvarying vec3 vShipNrm;\nuniform vec4 uDmg[${MAX_DMG}];\nuniform sampler2D uCamo;\nuniform vec3 uCamoFrame;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 sp = vShipPos;
        float up = vShipNrm.y;
        float grime = sh_fbm(sp.xz * 0.9 + sp.y * 0.5 + ${o.seed.toFixed(2)});
        ${painted ? `
        {
          // Camouflage measure, projected onto the ship's side (port and starboard differ).
          float hf = clamp((sp.y - uCamoFrame.y) / (uCamoFrame.z - uCamoFrame.y), 0.004, 0.996);
          vec2 cuv = vec2(clamp((sp.x + uCamoFrame.x) / (2.0 * uCamoFrame.x), 0.001, 0.999), (sp.z >= 0.0 ? 0.5 : 0.0) + hf * 0.5);
          vec3 paintC = texture2D(uCamo, cuv).rgb;
          // Horizontal surfaces (roofs, decks of the superstructure) in deck blue.
          paintC = mix(paintC, ${glslColor(C.deckBlue)}, smoothstep(0.65, 0.9, up));
          diffuseColor.rgb = paintC;
        }` : ''}
        diffuseColor.rgb *= 0.84 + 0.26 * grime;
        ${isHull ? `
        {
          // Rust weeping down from the deck edge and scuppers.
          float below = ${o.deckY.toFixed(3)} - sp.y;
          float streak = sh_fbm(vec2(sp.x * 5.5 + sp.z, sp.y * 0.45));
          float rust = smoothstep(0.62, 0.86, streak) * smoothstep(1.4, 0.05, below) * smoothstep(-0.05, 0.1, below);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.17, 0.09), rust * 0.65);
          // Salt and grime near the waterline.
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.8, 0.76), smoothstep(0.6, 0.05, sp.y) * 0.6);
          if (sp.y < -0.04) diffuseColor.rgb = ${glslColor(C.red)} * (0.75 + 0.35 * grime);
          else if (sp.y < 0.09) diffuseColor.rgb = vec3(0.04, 0.04, 0.045);
          diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.03, 0.0, abs(sp.y - 0.11)); // scum line
        }` : ''}
        for (int i = 0; i < ${MAX_DMG}; i++) {
          vec4 d = uDmg[i];
          if (d.w > 0.0) {
            float dist = distance(sp, d.xyz) + (sh_noise(sp.xy * 3.0) - 0.5) * d.w * 0.6;
            float scorch = 1.0 - smoothstep(d.w * 0.25, d.w, dist);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.018, 0.015), scorch * 0.92);
          }
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        ${isHull ? 'if (vShipPos.y < -0.04) roughnessFactor *= 0.7;' : ''}`,
      );
    if (o.kind === 'hull' || o.kind === 'paint') {
      // Plating: horizontal strakes and vertical plate butts, as raised weld seams.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float strake = abs(fract(vShipPos.y * ${isHull ? '3.2' : '4.0'}) - 0.5);
          float butt = abs(fract(vShipPos.x * 0.9 + floor(vShipPos.y * ${isHull ? '3.2' : '4.0'}) * 0.37) - 0.5);
          float seam = smoothstep(0.47, 0.5, max(strake, butt * step(abs(vShipNrm.y), 0.6)));
          float dent = sh_noise(vShipPos.xy * 2.5 + vShipPos.zx) * 0.35;
          normal = sh_bump(-vViewPosition, normal, seam + dent, 0.06);
        }`,
      );
    }
  };
  m.customProgramCacheKey = () => `ship3-${o.kind}-${o.seed.toFixed(2)}-${o.deckY.toFixed(2)}`;
  return m;
}

export function makeMaterials(opts: { deckY: number; type: ShipType; frame: CamoFrame; scheme?: Scheme; seed?: number }): ShipMaterials {
  const damage = { value: Array.from({ length: MAX_DMG }, () => new THREE.Vector4(0, 0, 0, 0)) };
  const bodyInv = { value: new THREE.Matrix4() };
  const list = CLASS_SCHEMES[opts.type];
  const scheme = opts.scheme ?? list[Math.floor(Math.random() * list.length)];
  // Quantise the seed so a handful of shader variants get reused.
  const seed = opts.seed ?? Math.floor(Math.random() * 4) * 0.25;
  const camo = { value: camoTexture(scheme, opts.frame) };
  const frame = { value: new THREE.Vector3(opts.frame.L / 2, opts.frame.y0, opts.frame.y1) };
  const common = { seed, deckY: opts.deckY, damage, bodyInv, camo, frame };
  return {
    hull: shipMaterial(0x6d777e, { kind: 'hull', ...common }, 0.68, 0.3),
    paint: shipMaterial(0x7b858c, { kind: 'paint', ...common }, 0.7, 0.28),
    deck: shipMaterial(0x3a414b, { kind: 'deck', ...common }, 0.88, 0.1),
    dark: shipMaterial(0x2f3539, { kind: 'dark', ...common }, 0.55, 0.45),
    metal: new THREE.MeshStandardMaterial({ color: 0x2a2e31, roughness: 0.45, metalness: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0b0f12, roughness: 0.12, metalness: 0.6, emissive: 0x1a1408, emissiveIntensity: 0.5 }),
    canvas: new THREE.MeshStandardMaterial({ color: 0x8a8670, roughness: 0.95, metalness: 0 }),
    flightTop: new THREE.MeshStandardMaterial({ map: deckTexture(), roughness: 0.85, metalness: 0.08 }),
    rigging: new THREE.LineBasicMaterial({ color: 0x1b1d1f, transparent: true, opacity: 0.7 }),
    damage,
    bodyInv,
    scheme,
    camo: camo.value,
  };
}

export function disposeMaterials(m: ShipMaterials) {
  for (const k of ['hull', 'paint', 'deck', 'dark', 'metal', 'glass', 'canvas', 'flightTop', 'rigging'] as const) m[k].dispose();
  m.camo.dispose();
}
