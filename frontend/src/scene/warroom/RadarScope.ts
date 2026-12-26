/**
 * The enemy-waters radar repeater: a green phosphor CRT drawn entirely in a shader. A sweeping
 * beam with afterglow, range rings, grid, and per-cell contacts read from a 10×10 data texture.
 *
 * Cell texture channels (0-255):
 *   R: shot mark (0 none, 128 miss, 255 hit)      G: 255 = part of a sunk ship
 *   B: 255 = aim highlight                         A: 255 = locked target
 * Intel texture:
 *   R: recon area (count+1)*20                      G: sonar line (255 found, 100 clear)
 *   B: 255 = revealed enemy ship (after the battle) A: 255 = flash (latest shot)
 */
import * as THREE from 'three';

export function makeRadarMaterial() {
  const cells = new THREE.DataTexture(new Uint8Array(100 * 4), 10, 10, THREE.RGBAFormat);
  cells.magFilter = THREE.NearestFilter;
  cells.minFilter = THREE.NearestFilter;
  cells.flipY = false;
  cells.needsUpdate = true;
  const intel = new THREE.DataTexture(new Uint8Array(100 * 4), 10, 10, THREE.RGBAFormat);
  intel.magFilter = THREE.NearestFilter;
  intel.minFilter = THREE.NearestFilter;
  intel.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCells: { value: cells },
      uIntel: { value: intel },
      uActive: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uCells;
      uniform sampler2D uIntel;
      uniform float uActive;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 uv = vUv;
        vec2 c = uv - 0.5;
        float r = length(c) * 2.0;
        // grid space: row A at the top (uv.y = 1)
        vec2 g = vec2(uv.x, 1.0 - uv.y) * 10.0;
        vec2 cell = floor(g);
        vec2 f = fract(g);
        vec4 cd = texture2D(uCells, (cell + 0.5) / 10.0);
        vec4 it = texture2D(uIntel, (cell + 0.5) / 10.0);

        vec3 base = vec3(0.01, 0.05, 0.025);
        vec3 ph = vec3(0.36, 1.0, 0.6);
        vec3 col = base + ph * 0.035 * (1.0 - r * 0.6);

        // sweep with afterglow
        float ang = atan(c.y, c.x);
        float sweep = mod(uTime * 1.4, 6.2831853) - 3.14159265;
        float d = mod(sweep - ang + 6.2831853, 6.2831853);
        float glow = exp(-d * 2.4) * uActive;
        col += ph * glow * 0.22 * (1.0 - smoothstep(1.35, 1.45, r));
        float beam = smoothstep(0.035, 0.0, d) * uActive;
        col += ph * beam * 0.5;

        // grid lines + range rings
        float gl = max(smoothstep(0.045, 0.0, min(f.x, 1.0 - f.x)), smoothstep(0.045, 0.0, min(f.y, 1.0 - f.y)));
        col += ph * gl * 0.16;
        for (int i = 1; i <= 3; i++) col += ph * smoothstep(0.006, 0.0, abs(r - float(i) * 0.47)) * 0.12;

        vec2 q = f - 0.5;
        float qd = length(q);
        // revealed enemy ship (end of battle)
        if (it.b > 0.5) col = mix(col, vec3(0.9, 0.7, 0.3), 0.25);
        // sonar line
        if (it.g > 0.7) col += ph * 0.12; else if (it.g > 0.2) col += vec3(0.04);
        // recon area frame
        if (it.r > 0.01) col += ph * 0.05;
        // sunk ship cells: solid phosphor
        if (cd.g > 0.5) col = mix(col, ph * 0.55, 0.75) + ph * gl * 0.2;
        // marks
        float refresh = 0.75 + 0.6 * glow;
        if (cd.r > 0.9) {
          float pulse = 0.75 + 0.25 * sin(uTime * 6.0 + cell.x * 1.7 + cell.y);
          vec3 hot = cd.g > 0.5 ? ph * 1.6 : vec3(2.2, 0.75, 0.25);
          col += hot * smoothstep(0.34, 0.0, qd) * pulse * refresh;
        } else if (cd.r > 0.4) {
          col += ph * smoothstep(0.03, 0.0, abs(qd - 0.17)) * 0.6 * refresh;
        }
        // aim highlight and locked target
        if (cd.b > 0.5) col += ph * 0.28;
        if (cd.a > 0.5) {
          float ring = smoothstep(0.035, 0.0, abs(qd - 0.3));
          float cross = (smoothstep(0.025, 0.0, abs(q.x)) + smoothstep(0.025, 0.0, abs(q.y))) * step(0.12, qd) * step(qd, 0.46);
          col += vec3(2.0, 0.35, 0.25) * (ring + cross) * (0.8 + 0.2 * sin(uTime * 10.0));
        }
        if (it.a > 0.5) col += vec3(1.5, 1.2, 0.6) * smoothstep(0.5, 0.0, qd) * (0.5 + 0.5 * sin(uTime * 14.0));

        // CRT: scanlines, noise, edge falloff
        col *= 0.88 + 0.12 * sin(uv.y * 900.0);
        col += (hash(uv * 512.0 + uTime) - 0.5) * 0.025;
        col *= 1.0 - smoothstep(0.75, 1.5, r) * 0.55;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return { mat, cells, intel };
}
