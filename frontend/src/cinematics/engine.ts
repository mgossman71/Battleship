/**
 * The cinematic engine: one WebGL renderer with a dusk ocean, sky, particle effects and a
 * post-processing chain (bloom on fire, vignette, film grain, ACES tone mapping). Clips are
 * scripted shots (see shots.ts) that animate cameras, ships and effects on a timeline.
 */
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, VignetteEffect, NoiseEffect, ToneMappingEffect, ToneMappingMode, BlendFunction, Effect } from 'postprocessing';

/** Scales scene light before tone mapping (the sky model is very bright at low sun). */
class ExposureEffect extends Effect {
  constructor(exposure: number) {
    super('ExposureEffect', 'uniform float exposure; void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { outputColor = vec4(inputColor.rgb * exposure, inputColor.a); }', { uniforms: new Map([['exposure', new THREE.Uniform(exposure)]]) });
  }
}
import { Ocean, seaState } from '../scene/ocean/Ocean';
import { FX } from '../scene/fx/effects';
import type { Clip } from './clips';
import { buildShot, type Shot, type ShotContext } from './shots';
import { buildShip, type ShipModel } from '../scene/ships/buildShip';
import type { ShipType } from '../lib/types';

export type Quality = 'high' | 'medium' | 'low';

export class CinematicEngine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.3, 6000);
  ocean: Ocean;
  fx: FX;
  private composer: EffectComposer;
  private clock = new THREE.Clock();
  private time = 0;
  private raf = 0;
  private shot: Shot | null = null;
  private shotT = 0;
  private shotEnd = 0;
  private rate = 1;
  private resolve: (() => void) | null = null;
  private shakeAmt = 0;
  private baseFog = 0;
  private ambientShip: ShipModel | null = null;
  private ambientWake: { x: number; z: number; heading: number; speed: number; length: number; beam: number; active: boolean } | null = null;
  private ambientUnreg: (() => void) | null = null;
  private mode: 'idle' | 'clip' | 'ambient' = 'idle';
  onFrame: ((t: number) => void) | null = null;
  /** Seconds from the start of the current clip until its impact (for timing captions). */
  impactDelay = 0;
  clipLength = 0;

  constructor(private canvas: HTMLCanvasElement, public quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 1.6 : quality === 'medium' ? 1.25 : 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping; // done in the effect chain
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.ocean = new Ocean(this.scene, this.renderer, seaState(), quality);
    this.baseFog = (this.scene.fog as THREE.FogExp2).density;
    this.fx = new FX(this.scene, quality, (x, z, t) => this.ocean.heightAt(x, z, t));

    this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: quality === 'high' ? 4 : quality === 'medium' ? 2 : 0 });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new BloomEffect({ intensity: quality === 'low' ? 0.9 : 1.25, luminanceThreshold: 1.4, luminanceSmoothing: 0.4, mipmapBlur: true, radius: 0.7 });
    const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.62 });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    const effects: any[] = [new ExposureEffect(0.5), bloom, vignette, tone];
    if (quality !== 'low') {
      const noise = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.SCREEN });
      noise.blendMode.opacity.value = 0.18;
      effects.push(noise);
    }
    this.composer.addPass(new EffectPass(this.camera, ...effects));
    this.camera.position.set(0, 8, 40);
  }

  resize(w: number, h: number) {
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Compile shaders ahead of the first clip so it starts without a hitch. */
  prewarm() {
    try {
      const s = buildShip('battleship');
      this.scene.add(s.root);
      this.fx.explosion(new THREE.Vector3(0, -50, 0), 0.01, { debris: 0 });
      this.renderer.compile(this.scene, this.camera);
      this.composer.render(0.016);
      this.scene.remove(s.root);
      s.dispose();
      this.fx.clear();
    } catch (e) {
      console.warn('prewarm failed', e);
    }
  }

  private ctx(): ShotContext {
    return {
      scene: this.scene,
      camera: this.camera,
      ocean: this.ocean,
      fx: this.fx,
      quality: this.quality,
      now: () => this.time,
      shake: (a: number) => { this.shakeAmt = Math.max(this.shakeAmt, a); },
      setFog: (mult: number) => { (this.scene.fog as THREE.FogExp2).density = this.baseFog * mult; },
    };
  }

  play(clip: Clip, mode: 'full' | 'short'): Promise<void> {
    this.stopShot();
    this.disposeAmbient();
    this.fx.clear();
    this.ocean.setSlick(0, 0, 0, 0);
    this.ocean.setFoamBoost(0);
    (this.scene.fog as THREE.FogExp2).density = this.baseFog;
    const shot = buildShot(clip, this.ctx());
    this.shot = shot;
    // Short mode trims the build-up and speeds up the aftermath.
    this.shotT = mode === 'short' ? Math.max(0, shot.impactAt - 0.9) : 0;
    this.shotEnd = mode === 'short' ? Math.min(shot.duration, shot.impactAt + shot.shortTail) : shot.duration;
    this.rate = 1;
    this.impactDelay = Math.max(0, shot.impactAt - this.shotT);
    this.clipLength = this.shotEnd - this.shotT;
    for (const e of shot.events) if (e.at < this.shotT && e.persist) e.fn();
    shot.events.forEach((e) => (e.done = e.at < this.shotT));
    this.mode = 'clip';
    this.start();
    return new Promise((res) => { this.resolve = res; });
  }

  skip() {
    if (this.mode === 'clip') this.finishShot();
  }

  /** Lobby backdrop: a lone ship riding the swell at dusk, slow camera drift. */
  ambient(type: ShipType = 'battleship') {
    this.stopShot();
    this.disposeAmbient();
    const ship = buildShip(type);
    ship.root.position.set(0, 0, 0);
    ship.root.rotation.y = 0.35;
    this.scene.add(ship.root);
    this.ambientShip = ship;
    this.ambientWake = { x: 0, z: 0, heading: 0.35, speed: 2.2, length: ship.spec.length, beam: ship.spec.beam, active: true };
    this.ambientUnreg = this.ocean.addWake(this.ambientWake);
    for (const f of ship.funnelTops) {
      const p = f.clone();
      this.fx.emitter('smoke', () => ship.body.localToWorld(p.clone()), 5, 0.9);
    }
    this.mode = 'ambient';
    this.start();
  }

  private disposeAmbient() {
    this.ambientUnreg?.();
    this.ambientUnreg = null;
    if (this.ambientShip) {
      this.scene.remove(this.ambientShip.root);
      this.ambientShip.dispose();
      this.ambientShip = null;
      this.fx.clear();
    }
  }

  private start() {
    if (this.raf) return;
    this.clock.getDelta();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    const t = this.time;
    if (this.mode === 'clip' && this.shot) {
      const shot = this.shot;
      this.shotT += dt * (this.shotT > shot.impactAt ? this.rate : 1);
      for (const e of shot.events) if (!e.done && this.shotT >= e.at) { e.done = true; e.fn(); }
      shot.update(this.shotT, dt);
      if (this.shotT >= this.shotEnd) this.finishShot();
    } else if (this.mode === 'ambient' && this.ambientShip) {
      const s = this.ambientShip;
      const speed = 2.2;
      s.root.position.x = Math.cos(0.35) * speed * t;
      s.root.position.z = -Math.sin(0.35) * speed * t;
      floatShip(s, this.ocean, t);
      if (this.ambientWake) { this.ambientWake.x = s.root.position.x; this.ambientWake.z = s.root.position.z; }
      const target = s.root.position.clone().add(new THREE.Vector3(4, 4, 0));
      const a = t * 0.035;
      this.camera.position.set(target.x + Math.cos(a) * 46 - 10, 7 + Math.sin(t * 0.2) * 0.6, target.z + Math.sin(a) * 46 + 18);
      this.camera.lookAt(target);
      this.ocean.setTarget(s.root.position);
    }
    // Never let the camera dip under the swell.
    const surf = this.ocean.heightAt(this.camera.position.x, this.camera.position.z, t);
    if (this.camera.position.y < surf + 1.4) this.camera.position.y = surf + 1.4;
    // camera shake
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt;
      this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      this.camera.rotation.z += (Math.random() - 0.5) * s * 0.02;
      this.shakeAmt *= Math.pow(0.02, dt);
    }
    this.ocean.update(t, this.camera);
    this.fx.update(t, dt);
    this.onFrame?.(this.mode === 'clip' ? this.shotT : t);
    this.composer.render(dt);
  }

  private stopShot() {
    if (this.shot) {
      this.shot.cleanup();
      this.shot = null;
    }
  }

  private finishShot() {
    this.stopShot();
    this.mode = 'idle';
    this.stop();
    const r = this.resolve;
    this.resolve = null;
    r?.();
  }

  get playing() {
    return this.mode === 'clip';
  }

  dispose() {
    this.stop();
    this.stopShot();
    this.disposeAmbient();
    this.resolve?.();
    this.fx.dispose();
    this.ocean.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}

/** Float a ship on the swell: heave from the surface, pitch and roll from bow/stern heights. */
export function floatShip(s: ShipModel, ocean: Ocean, t: number, damp = 1) {
  const r = s.root;
  const L = s.spec.length;
  const heading = r.rotation.y;
  const fx = Math.cos(heading), fz = -Math.sin(heading);
  const cx = r.position.x, cz = r.position.z;
  const bow = ocean.heightAt(cx + fx * L * 0.45, cz + fz * L * 0.45, t);
  const stern = ocean.heightAt(cx - fx * L * 0.45, cz - fz * L * 0.45, t);
  const w = Math.max(4, s.spec.beam * 2.5);
  const port = ocean.heightAt(cx - fz * w, cz + fx * w, t);
  const stbd = ocean.heightAt(cx + fz * w, cz - fx * w, t);
  const lim = (v: number, m: number) => Math.max(-m, Math.min(m, v));
  const mid = ocean.heightAt(cx, cz, t);
  s.body.position.y = ((bow + stern + mid * 2) / 4) * damp;
  s.body.rotation.z = lim(Math.atan2(bow - stern, L * 0.9) * damp, 0.05);
  s.body.rotation.x = lim(Math.atan2(port - stbd, w * 2) * damp * 0.6, 0.06);
}
