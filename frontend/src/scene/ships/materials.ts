/**
 * Ship paint and surface shaders. Everything is computed in ship space (relative to the ship's
 * body, via the uBodyInv uniform) so patterns stick to the hull as it rolls and breaks apart:
 *
 *  - WWII camouflage "Measures": 21 (all navy blue), 22 (navy blue hull, haze grey above) and
 *    32 (angular dazzle in light grey, ocean grey and dull black)
 *  - horizontal decks and roofs in deck blue, picked out by the surface normal
 *  - steel plating: strakes and plate butts as bump-mapped seams
 *  - rust streaks under the deck edge, salt and grime toward the waterline
 *  - red anti-fouling bottom, black boot-topping and a scum line on the hull
 *  - up to six scorch marks from damage
 */
import * as THREE from 'three';
import { deckTexture } from '../textures';

export const MAX_DMG = 6;
export type Scheme = 'm21' | 'm22' | 'm32';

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

// Period paint colours (sRGB hex, converted to linear in the shader via THREE.Color).
const C = {
  navy: new THREE.Color('#56636f'),
  ocean: new THREE.Color('#6f7a83'),
  haze: new THREE.Color('#8f99a1'),
  light: new THREE.Color('#b4bcc1'),
  black: new THREE.Color('#2e3337'),
  deckBlue: new THREE.Color('#4a525c'),
  red: new THREE.Color('#6b2a22'),
};
const glslColor = (c: THREE.Color) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

interface Opts {
  kind: 'hull' | 'paint' | 'deck' | 'dark';
  scheme: Scheme;
  seed: number;
  deckY: number;
  damage: { value: THREE.Vector4[] };
  bodyInv: { value: THREE.Matrix4 };
}

function shipMaterial(base: THREE.ColorRepresentation, o: Opts, rough = 0.72, metal = 0.25): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: base, roughness: rough, metalness: metal });
  const isHull = o.kind === 'hull';
  const painted = o.kind === 'hull' || o.kind === 'paint';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDmg = o.damage;
    shader.uniforms.uBodyInv = o.bodyInv;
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
      .replace('#include <common>', `#include <common>\nvarying vec3 vShipPos;\nvarying vec3 vShipNrm;\nuniform vec4 uDmg[${MAX_DMG}];\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 sp = vShipPos;
        float up = vShipNrm.y;
        float grime = sh_fbm(sp.xz * 0.9 + sp.y * 0.5 + ${o.seed.toFixed(2)});
        ${painted ? `
        {
          vec3 paintC = diffuseColor.rgb;
          ${o.scheme === 'm21' ? `paintC = ${glslColor(C.navy)};` : ''}
          ${o.scheme === 'm22' ? (isHull ? `paintC = ${glslColor(C.navy)};` : `paintC = ${glslColor(C.haze)};`) : ''}
          ${o.scheme === 'm32' ? `
          // Dazzle: a few slanted band sets combine into angular shapes.
          float s = ${o.seed.toFixed(2)};
          float b1 = step(0.5, fract((sp.x + sp.y * 2.4) * 0.11 + s));
          float b2 = step(0.62, fract((sp.x * 0.7 - sp.y * 3.1) * 0.09 + s * 1.7));
          float b3 = step(0.7, fract((sp.x * 1.3 + sp.y * 0.6) * 0.07 + s * 2.3));
          float sel = b1 + b2 * 2.0 - b3;
          paintC = sel < 0.5 ? ${glslColor(C.light)} : sel < 1.5 ? ${glslColor(C.ocean)} : sel < 2.5 ? ${glslColor(C.black)} : ${glslColor(C.haze)};
          ` : ''}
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
  m.customProgramCacheKey = () => `ship2-${o.kind}-${o.scheme}-${o.seed.toFixed(2)}-${o.deckY.toFixed(2)}`;
  return m;
}

export function makeMaterials(opts: { deckY: number; scheme?: Scheme; seed?: number }): ShipMaterials {
  const damage = { value: Array.from({ length: MAX_DMG }, () => new THREE.Vector4(0, 0, 0, 0)) };
  const bodyInv = { value: new THREE.Matrix4() };
  const schemes: Scheme[] = ['m21', 'm22', 'm32', 'm22'];
  const scheme = opts.scheme ?? schemes[Math.floor(Math.random() * schemes.length)];
  // Quantise the seed so a handful of shader variants get reused.
  const seed = opts.seed ?? Math.floor(Math.random() * 4) * 0.25;
  const common = { scheme, seed, deckY: opts.deckY, damage, bodyInv };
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
  };
}

export function disposeMaterials(m: ShipMaterials) {
  for (const k of ['hull', 'paint', 'deck', 'dark', 'metal', 'glass', 'canvas', 'flightTop', 'rigging'] as const) m[k].dispose();
}
