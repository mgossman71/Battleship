/**
 * GPU particles: instanced camera-facing quads whose motion is computed in the vertex shader
 * from spawn time, velocity, drag and gravity, so thousands of fire, smoke and spray particles
 * cost almost nothing on the CPU. Emitting writes into a ring buffer.
 */
import * as THREE from 'three';

export const KIND = { fire: 0, smoke: 1, water: 2, spark: 3 } as const;
export type Kind = keyof typeof KIND;

export interface Emit {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  size: [number, number];
  c0: [number, number, number, number]; // rgb (may exceed 1 for bloom) + alpha
  c1: [number, number, number, number];
  gravity?: number; // positive pulls down, negative rises
  drag?: number;
  spin?: number;
  delay?: number;
}

const VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aPos;
  attribute vec3 aVel;
  attribute vec4 aTime;   // birth, life, seed, kind
  attribute vec4 aDyn;    // gravity, drag, spin, -
  attribute vec2 aSize;
  attribute vec4 aC0;
  attribute vec4 aC1;
  varying vec4 vColor;
  varying vec2 vUv;
  varying float vKind;
  varying float vSeed;
  varying float vAge;
  #include <fog_pars_vertex>
  void main() {
    float age = uTime - aTime.x;
    float f = age / aTime.y;
    vUv = uv; vKind = aTime.w; vSeed = aTime.z; vAge = f;
    if (age < 0.0 || f >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vColor = vec4(0.0); return; }
    float drag = aDyn.y;
    vec3 disp = drag > 0.001 ? aVel * (1.0 - exp(-drag * age)) / drag : aVel * age;
    vec3 p = aPos + disp + vec3(0.0, -0.5 * aDyn.x * age * age, 0.0);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    float size = mix(aSize.x, aSize.y, sqrt(f));
    float rot = aTime.z * 6.2831 + aDyn.z * age;
    vec2 c = position.xy;
    mvPosition.xy += vec2(c.x * cos(rot) - c.y * sin(rot), c.x * sin(rot) + c.y * cos(rot)) * size;
    gl_Position = projectionMatrix * mvPosition;
    vColor = mix(aC0, aC1, f);
    vColor.a *= smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.55, 1.0, f));
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  varying vec4 vColor;
  varying vec2 vUv;
  varying float vKind;
  varying float vSeed;
  varying float vAge;
  uniform float uAdditive;
  #include <fog_pars_fragment>
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.1; a *= 0.5; } return v; }
  void main() {
    if (vColor.a <= 0.001) discard;
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    if (d > 1.0) discard;
    float a;
    vec3 col = vColor.rgb;
    if (vKind < 0.5) {            // fire: turbulent hot core
      float n = fbm(vUv * 3.2 + vSeed * 17.0 + vAge * 1.5);
      a = smoothstep(1.0, 0.0, d + (n - 0.5) * 0.7);
      col *= 0.7 + 0.8 * n;
    } else if (vKind < 1.5) {     // smoke: billowing, self-shadowed
      float n = fbm(vUv * 2.4 + vSeed * 9.0 + vAge * 0.4);
      a = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.75);
      col *= 0.65 + 0.6 * n * (1.0 - p.y * 0.3);
    } else if (vKind < 2.5) {     // water spray / mist
      float n = fbm(vUv * 4.0 + vSeed * 5.0);
      a = smoothstep(1.0, 0.2, d + (n - 0.5) * 0.9);
      col *= 0.85 + 0.3 * n;
    } else {                      // spark: tight bright point
      a = pow(max(1.0 - d, 0.0), 2.5);
    }
    a *= smoothstep(1.0, 0.72, d);
    float alpha = a * vColor.a;
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
    if (uAdditive > 0.5) gl_FragColor.rgb *= alpha;
  }
`;

export class ParticleSystem {
  mesh: THREE.Mesh;
  private max: number;
  private next = 0;
  private attrs: Record<string, THREE.InstancedBufferAttribute>;
  private dirtyMin = Infinity;
  private dirtyMax = -1;
  private mat: THREE.ShaderMaterial;
  time = 0;

  constructor(max: number, additive: boolean, renderOrder = 10) {
    this.max = max;
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    const mk = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    this.attrs = { aPos: mk(3), aVel: mk(3), aTime: mk(4), aDyn: mk(4), aSize: mk(2), aC0: mk(4), aC1: mk(4) };
    // Start every slot dead.
    for (let i = 0; i < max; i++) this.attrs.aTime.setXYZW(i, -1e6, 1, 0, 0);
    for (const [k, a] of Object.entries(this.attrs)) geo.setAttribute(k, a);
    geo.instanceCount = max;
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uAdditive: { value: additive ? 1 : 0 } }]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
  }

  emit(kind: Kind, e: Emit) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const a = this.attrs;
    a.aPos.setXYZ(i, e.pos.x, e.pos.y, e.pos.z);
    a.aVel.setXYZ(i, e.vel.x, e.vel.y, e.vel.z);
    a.aTime.setXYZW(i, this.time + (e.delay ?? 0), e.life, Math.random(), KIND[kind]);
    a.aDyn.setXYZW(i, e.gravity ?? 0, e.drag ?? 0, e.spin ?? 0, 0);
    a.aSize.setXY(i, e.size[0], e.size[1]);
    a.aC0.setXYZW(i, ...e.c0);
    a.aC1.setXYZW(i, ...e.c1);
    this.dirtyMin = Math.min(this.dirtyMin, i);
    this.dirtyMax = Math.max(this.dirtyMax, i);
  }

  update(time: number) {
    this.time = time;
    this.mat.uniforms.uTime.value = time;
    if (this.dirtyMax >= 0) {
      const start = this.dirtyMin, count = this.dirtyMax - this.dirtyMin + 1;
      for (const a of Object.values(this.attrs)) {
        a.clearUpdateRanges();
        a.addUpdateRange(start * a.itemSize, count * a.itemSize);
        a.needsUpdate = true;
      }
      this.dirtyMin = Infinity;
      this.dirtyMax = -1;
    }
  }

  clear() {
    for (let i = 0; i < this.max; i++) this.attrs.aTime.setXYZW(i, -1e6, 1, 0, 0);
    this.attrs.aTime.clearUpdateRanges();
    this.attrs.aTime.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
