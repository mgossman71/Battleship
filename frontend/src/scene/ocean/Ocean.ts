/**
 * Open ocean at golden hour: Gerstner swell in the vertex shader, procedural ripples in the
 * fragment shader, fresnel sky reflection, sun glitter, crest foam and distance fog. The same
 * wave set is evaluated on the CPU so ships, debris and splashes ride the swell.
 */
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export interface Wave { dir: number; steep: number; len: number }

/** A ship on the surface: drives waterline foam, the bow wave and the wake. */
export interface WakeSource { x: number; z: number; heading: number; speed: number; length: number; beam: number; active: boolean }
export const MAX_WAKES = 6;

export interface SeaState {
  waves: Wave[];
  sunElevation: number; // degrees
  sunAzimuth: number; // degrees
  turbidity: number;
  fog: number;
  deep: THREE.Color;
  shallow: THREE.Color;
  horizon: THREE.Color;
  zenith: THREE.Color;
  sunColor: THREE.Color;
}

export function seaState(variant = Math.random()): SeaState {
  // A few dusk moods: hazy gold, stormy amber, clear late afternoon.
  const v = variant;
  // Kept moderate: at game scale (one unit is about 11 m) a big swell would bury the decks.
  const rough = 0.17 + v * 0.16;
  return {
    waves: [
      { dir: 0.3, steep: 0.22 * rough, len: 62 },
      { dir: 1.1, steep: 0.18 * rough, len: 37 },
      { dir: -0.6, steep: 0.14 * rough, len: 21 },
      { dir: 2.2, steep: 0.1 * rough, len: 11 },
    ],
    sunElevation: 1.5 + v * 5,
    sunAzimuth: 190 + v * 40,
    turbidity: 6 + v * 6,
    fog: 0.0026 + v * 0.0022,
    deep: new THREE.Color().setHSL(0.56, 0.55, 0.05 + v * 0.02),
    shallow: new THREE.Color().setHSL(0.5, 0.45, 0.16),
    horizon: new THREE.Color().setHSL(0.07 + v * 0.02, 0.75, 0.6 - v * 0.08),
    zenith: new THREE.Color().setHSL(0.6, 0.4, 0.32 - v * 0.08),
    sunColor: new THREE.Color().setHSL(0.08, 0.9, 0.62),
  };
}

const G = 9.8;

export class Ocean {
  mesh: THREE.Mesh;
  sky: Sky;
  sunDir = new THREE.Vector3();
  sunLight: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  state: SeaState;
  private mat: THREE.ShaderMaterial;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private wakes = new Set<WakeSource>();

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer, state: SeaState, quality: 'high' | 'medium' | 'low') {
    this.state = state;
    const segs = quality === 'high' ? 320 : quality === 'medium' ? 220 : 140;
    const geo = new THREE.PlaneGeometry(1400, 1400, segs, segs);
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWaves: { value: state.waves.map((w) => new THREE.Vector4(Math.cos(w.dir), Math.sin(w.dir), w.steep, w.len)) },
        uSunDir: { value: this.sunDir },
        uSunColor: { value: state.sunColor },
        uDeep: { value: state.deep },
        uShallow: { value: state.shallow },
        uHorizon: { value: state.horizon },
        uZenith: { value: state.zenith },
        uFogDensity: { value: state.fog },
        uFoamBoost: { value: 0 },
        uSlick: { value: new THREE.Vector4(0, 0, 0, 0) },
        uShips: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector4()) },
        uShipDim: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector2()) },
        uShipCount: { value: 0 },
      },
      vertexShader: OCEAN_VERT,
      fragmentShader: OCEAN_FRAG,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = false;
    scene.add(this.mesh);

    this.sky = new Sky();
    this.sky.scale.setScalar(9000);
    const su = this.sky.material.uniforms;
    su.turbidity.value = state.turbidity;
    su.rayleigh.value = 3.0;
    su.mieCoefficient.value = 0.005;
    su.mieDirectionalG.value = 0.8;
    const phi = THREE.MathUtils.degToRad(90 - state.sunElevation);
    const theta = THREE.MathUtils.degToRad(state.sunAzimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    su.sunPosition.value.copy(this.sunDir);
    scene.add(this.sky);

    this.sunLight = new THREE.DirectionalLight(state.sunColor.clone().lerp(new THREE.Color(0xffffff), 0.25), 2.0);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(200);
    if (quality !== 'low') {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
      const c = this.sunLight.shadow.camera;
      c.left = -40; c.right = 40; c.top = 40; c.bottom = -40; c.near = 1; c.far = 500;
      this.sunLight.shadow.bias = -0.0005;
    }
    scene.add(this.sunLight, this.sunLight.target);
    this.hemi = new THREE.HemisphereLight(state.zenith.clone().lerp(new THREE.Color(0x8899aa), 0.5), state.deep.clone().multiplyScalar(2), 0.9);
    scene.add(this.hemi);

    scene.fog = new THREE.FogExp2(state.horizon.clone().lerp(new THREE.Color(0x30343a), 0.35), state.fog);

    // Image-based lighting from the sky so steel picks up the sunset.
    try {
      this.pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      const skyCopy = new Sky();
      skyCopy.scale.setScalar(1000);
      Object.assign(skyCopy.material.uniforms.turbidity, { value: su.turbidity.value });
      skyCopy.material.uniforms.rayleigh.value = su.rayleigh.value;
      skyCopy.material.uniforms.mieCoefficient.value = su.mieCoefficient.value;
      skyCopy.material.uniforms.mieDirectionalG.value = su.mieDirectionalG.value;
      skyCopy.material.uniforms.sunPosition.value.copy(this.sunDir);
      envScene.add(skyCopy);
      this.envRT = this.pmrem.fromScene(envScene, 0.02);
      scene.environment = this.envRT.texture;
      scene.environmentIntensity = 0.6;
    } catch {
      /* IBL is optional */
    }
  }

  /** Follow the camera so the sea never ends; snap to the grid spacing to avoid swimming. */
  addWake(w: WakeSource) { this.wakes.add(w); return () => this.wakes.delete(w); }

  update(time: number, camera: THREE.Camera) {
    this.mat.uniforms.uTime.value = time;
    let n = 0;
    for (const w of this.wakes) {
      if (!w.active || n >= MAX_WAKES) continue;
      this.mat.uniforms.uShips.value[n].set(w.x, w.z, w.heading, w.speed);
      this.mat.uniforms.uShipDim.value[n].set(w.length, w.beam);
      n++;
    }
    this.mat.uniforms.uShipCount.value = n;
    const step = 1400 / 128;
    this.mesh.position.set(Math.round(camera.position.x / step) * step, 0, Math.round(camera.position.z / step) * step);
  }

  setTarget(p: THREE.Vector3) {
    this.sunLight.target.position.copy(p);
    this.sunLight.position.copy(p).addScaledVector(this.sunDir, 200);
  }

  setFoamBoost(v: number) {
    this.mat.uniforms.uFoamBoost.value = v;
  }

  /** Dark iridescent oil slick on the surface (x, z, radius, opacity). */
  setSlick(x: number, z: number, r: number, a: number) {
    this.mat.uniforms.uSlick.value.set(x, z, r, a);
  }

  /** Surface height at a world point and time (vertical Gerstner component). */
  heightAt(x: number, z: number, t: number): number {
    let y = 0;
    for (const w of this.state.waves) {
      const k = (2 * Math.PI) / w.len;
      const c = Math.sqrt(G / k);
      const a = w.steep / k;
      const f = k * (Math.cos(w.dir) * x + Math.sin(w.dir) * z - c * t);
      y += a * Math.sin(f);
    }
    return y;
  }

  /** Surface normal approximation (for tilting floating objects). */
  normalAt(x: number, z: number, t: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = 0.8;
    const hx = this.heightAt(x + e, z, t) - this.heightAt(x - e, z, t);
    const hz = this.heightAt(x, z + e, t) - this.heightAt(x, z - e, t);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  dispose() {
    this.scene.remove(this.mesh, this.sky, this.sunLight, this.sunLight.target, this.hemi);
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.envRT?.dispose();
    this.pmrem?.dispose();
  }
}

const OCEAN_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec4 uWaves[4];
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vCrest;

  vec3 gerstner(vec4 w, vec3 p, inout vec3 tangent, inout vec3 binormal) {
    float steep = w.z;
    float k = 6.2831853 / w.w;
    float c = sqrt(9.8 / k);
    vec2 d = normalize(w.xy);
    float f = k * (dot(d, p.xz) - c * uTime);
    float a = steep / k;
    tangent += vec3(-d.x * d.x * (steep * sin(f)), d.x * (steep * cos(f)), -d.x * d.y * (steep * sin(f)));
    binormal += vec3(-d.x * d.y * (steep * sin(f)), d.y * (steep * cos(f)), -d.y * d.y * (steep * sin(f)));
    return vec3(d.x * (a * cos(f)), a * sin(f), d.y * (a * cos(f)));
  }

  void main() {
    vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
    vec3 grid = world;
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    vec3 p = grid;
    for (int i = 0; i < 4; i++) p += gerstner(uWaves[i], grid, tangent, binormal);
    vNormal = normalize(cross(binormal, tangent));
    vCrest = p.y;
    vWorld = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const OCEAN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform float uFogDensity;
  uniform float uFoamBoost;
  uniform vec4 uSlick;
  uniform vec4 uShips[${MAX_WAKES}];
  uniform vec2 uShipDim[${MAX_WAKES}];
  uniform int uShipCount;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vCrest;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
  float ripples(vec2 p) {
    float t = uTime;
    float v = 0.0;
    v += noise(p * 0.35 + vec2(t * 0.06, t * 0.04)) * 0.5;
    v += noise(p * 0.8 - vec2(t * 0.09, -t * 0.05)) * 0.25;
    v += noise(p * 1.9 + vec2(-t * 0.13, t * 0.11)) * 0.15;
    v += noise(p * 4.1 + vec2(t * 0.21, t * 0.17)) * 0.08;
    return v;
  }

  void main() {
    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);
    vec3 view = toCam / dist;
    // Detail normal from ripple noise, fading with distance.
    float e = 0.15;
    float h0 = ripples(vWorld.xz);
    float hx = ripples(vWorld.xz + vec2(e, 0.0));
    float hz = ripples(vWorld.xz + vec2(0.0, e));
    float detail = mix(1.6, 0.25, smoothstep(30.0, 400.0, dist));
    vec3 n = normalize(vNormal + vec3(-(hx - h0) / e, 0.0, -(hz - h0) / e) * detail * 0.35);

    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
    vec3 r = reflect(-view, n);
    float ry = clamp(r.y, 0.0, 1.0);
    vec3 sky = mix(uHorizon, uZenith, pow(ry, 0.45));
    float sunAmt = max(dot(r, uSunDir), 0.0);
    sky += uSunColor * (pow(sunAmt, 900.0) * 18.0 + pow(sunAmt, 60.0) * 0.7 + pow(sunAmt, 8.0) * 0.12);

    // Body colour with a hint of sub-surface light through wave crests facing the sun.
    float sss = pow(max(dot(view, -uSunDir) * 0.5 + 0.5, 0.0), 3.0) * smoothstep(-0.5, 1.5, vCrest);
    vec3 water = mix(uDeep, uShallow, clamp(0.25 + vCrest * 0.18, 0.0, 1.0)) + uShallow * sss * 0.6;
    water += uSunColor * 0.04 * max(dot(n, uSunDir), 0.0);
    vec3 col = mix(water, sky, fres);

    // Foam on crests and around disturbances.
    float foamN = noise(vWorld.xz * 0.9 + uTime * 0.2) * noise(vWorld.xz * 2.7 - uTime * 0.13);
    float foam = smoothstep(1.25 - uFoamBoost * 0.6, 2.1, vCrest + foamN * 0.9) * (0.5 + foamN);
    col = mix(col, vec3(0.86, 0.85, 0.8), clamp(foam, 0.0, 0.85));

    // Ships: foam along the waterline, Kelvin bow-wave arms and a turbulent wake astern.
    float wake = 0.0;
    for (int i = 0; i < ${MAX_WAKES}; i++) {
      if (i >= uShipCount) break;
      vec4 s = uShips[i];
      vec2 dim = uShipDim[i];
      vec2 d = vWorld.xz - s.xy;
      float c = cos(s.z), sn = sin(s.z);
      float along = d.x * c - d.y * sn;   // + toward the bow
      float side = d.x * sn + d.y * c;    // + to port
      float halfL = dim.x * 0.5;
      float spd = clamp(s.w / 6.0, 0.0, 1.0);
      float n = noise(vWorld.xz * 1.4 + uTime * 0.6);
      float hw = dim.y * 0.5 * (1.0 - smoothstep(halfL * 0.45, halfL, abs(along)) * 0.92);
      float hullD = abs(side) - hw;
      if (abs(along) < halfL + 0.6 && hullD > -0.3) {
        float bow = smoothstep(halfL * 0.3, halfL, along);
        wake = max(wake, (1.0 - smoothstep(0.0, 0.5 + spd * 1.2 + bow * spd, hullD)) * (0.3 + 0.45 * spd + 0.3 * bow * spd) * (0.6 + 0.6 * n));
      }
      float behind = halfL - along;
      if (spd > 0.0 && behind > 0.0) {
        float arm = abs(abs(side) - behind * 0.36);
        float armF = (1.0 - smoothstep(0.0, 0.35 + behind * 0.035, arm)) * exp(-behind * 0.022) * spd;
        float aft = behind - dim.x;
        float spread = max(aft, 0.0);
        float tw = (1.0 - smoothstep(dim.y * 0.5 + spread * 0.05, dim.y * 1.1 + spread * 0.09, abs(side))) * step(-dim.x * 0.15, aft) * exp(-spread * 0.018) * spd;
        wake = max(wake, armF * (0.45 + 0.55 * n));
        wake = max(wake, tw * (0.5 + 0.5 * n));
      }
    }
    col = mix(col, vec3(0.86, 0.87, 0.84), clamp(wake, 0.0, 0.88));

    // Oil slick: dark with a thin-film rainbow sheen.
    if (uSlick.w > 0.0) {
      float sd = length(vWorld.xz - uSlick.xy);
      float edge = uSlick.z * (0.8 + 0.35 * noise(vWorld.xz * 0.15 + 3.0));
      float m = (1.0 - smoothstep(edge * 0.6, edge, sd)) * uSlick.w;
      vec3 sheen = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + sd * 0.35 + noise(vWorld.xz * 0.4) * 2.0));
      col = mix(col, vec3(0.015, 0.014, 0.012) + sheen * 0.08 * fres, m * 0.85);
    }

    // Distance fog toward the horizon colour.
    float fogF = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity * 1.4);
    vec3 fogCol = mix(uHorizon * 0.85, uHorizon, smoothstep(0.0, 1.0, dot(-view, normalize(vec3(uSunDir.x, 0.0, uSunDir.z))) * 0.5 + 0.5));
    col = mix(col, fogCol, clamp(fogF, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
