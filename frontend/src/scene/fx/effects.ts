/**
 * Effects library built on the particle systems: muzzle flash, shell tracer, splash column,
 * fireball, sparks, black smoke, lingering fires, secondary explosions, debris, ripple rings,
 * bubbles and flash lights.
 */
import * as THREE from 'three';
import { ParticleSystem, type Emit } from './particles';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const sphere = (r: number) => {
  const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  return v3(Math.cos(t) * s * r, u * r, Math.sin(t) * s * r);
};

export interface Emitter {
  pos: () => THREE.Vector3;
  rate: number; // particles per second
  kind: 'fire' | 'smoke' | 'steam' | 'bubbles' | 'oilsmoke';
  scale: number;
  until: number;
  acc: number;
  alive: boolean;
}

interface Debris { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; floating: boolean; born: number }
interface Ring { mesh: THREE.Mesh; born: number; life: number; size: number }
interface Flash { light: THREE.PointLight; born: number; life: number; peak: number }

export class FX {
  fire: ParticleSystem;
  smoke: ParticleSystem;
  water: ParticleSystem;
  sparks: ParticleSystem;
  private emitters: Emitter[] = [];
  private debris: Debris[] = [];
  private rings: Ring[] = [];
  private flashes: Flash[] = [];
  private group = new THREE.Group();
  private ringGeo = new THREE.RingGeometry(0.85, 1, 48);
  private debrisMat = new THREE.MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.9, metalness: 0.2 });
  private woodMat = new THREE.MeshStandardMaterial({ color: 0x5a4126, roughness: 0.95 });
  time = 0;
  k: number; // quality multiplier for particle counts

  constructor(private scene: THREE.Scene, quality: 'high' | 'medium' | 'low', private heightAt: (x: number, z: number, t: number) => number = () => 0) {
    this.k = quality === 'high' ? 1 : quality === 'medium' ? 0.65 : 0.4;
    const n = (x: number) => Math.round(x * this.k);
    this.smoke = new ParticleSystem(n(5000), false, 11);
    this.water = new ParticleSystem(n(5000), false, 12);
    this.fire = new ParticleSystem(n(5000), true, 13);
    this.sparks = new ParticleSystem(n(2500), true, 14);
    this.group.add(this.smoke.mesh, this.water.mesh, this.fire.mesh, this.sparks.mesh);
    scene.add(this.group);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 60, 1.6);
      this.group.add(l);
      this.flashes.push({ light: l, born: -99, life: 1, peak: 0 });
    }
  }

  private n(count: number) {
    return Math.max(1, Math.round(count * this.k));
  }

  update(t: number, dt: number) {
    this.time = t;
    // persistent emitters
    for (const e of this.emitters) {
      if (!e.alive) continue;
      if (t > e.until) { e.alive = false; continue; }
      e.acc += e.rate * this.k * dt;
      while (e.acc >= 1) {
        e.acc -= 1;
        this.emitOne(e.kind, e.pos(), e.scale);
      }
    }
    this.emitters = this.emitters.filter((e) => e.alive);
    for (const s of [this.smoke, this.water, this.fire, this.sparks]) s.update(t);
    // debris physics
    for (const d of this.debris) {
      if (d.floating) {
        const h = this.heightAt(d.mesh.position.x, d.mesh.position.z, t);
        d.mesh.position.y += (h - 0.05 - d.mesh.position.y) * Math.min(1, dt * 4);
        d.mesh.position.x += d.vel.x * dt * 0.1;
        d.mesh.position.z += d.vel.z * dt * 0.1;
        d.mesh.rotation.y += d.spin.y * dt * 0.05;
      } else {
        d.vel.y -= 9.8 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        d.mesh.rotation.x += d.spin.x * dt;
        d.mesh.rotation.z += d.spin.z * dt;
        const h = this.heightAt(d.mesh.position.x, d.mesh.position.z, t);
        if (d.mesh.position.y < h) {
          d.floating = Math.random() < 0.6;
          if (!d.floating) { d.mesh.visible = false; }
          this.miniSplash(d.mesh.position.clone().setY(h), 0.4);
        }
      }
    }
    // rings
    for (const r of this.rings) {
      const f = (t - r.born) / r.life;
      const m = r.mesh.material as THREE.MeshBasicMaterial;
      if (f >= 1) { r.mesh.visible = false; continue; }
      const s = r.size * (0.2 + Math.sqrt(f) * 1.0);
      r.mesh.scale.set(s, s, s);
      r.mesh.position.y = this.heightAt(r.mesh.position.x, r.mesh.position.z, t) + 0.06;
      m.opacity = 0.55 * (1 - f);
    }
    // flashes
    for (const f of this.flashes) {
      const a = (t - f.born) / f.life;
      f.light.intensity = a >= 0 && a < 1 ? f.peak * Math.pow(1 - a, 2) * (0.85 + Math.random() * 0.3) : 0;
    }
  }

  private emitOne(kind: Emitter['kind'], p: THREE.Vector3, s: number) {
    if (kind === 'fire') {
      this.fire.emit('fire', { pos: p.clone().add(sphere(0.35 * s)), vel: v3(rnd(-0.3, 0.3), rnd(1.4, 2.8) * s, rnd(-0.3, 0.3)), life: rnd(0.5, 1.0), size: [rnd(0.7, 1.3) * s, 0.25 * s], c0: [4.5, 1.6, 0.35, 0.9], c1: [1.2, 0.25, 0.05, 0.0], gravity: -0.8, drag: 0.6, spin: rnd(-1, 1) });
      if (Math.random() < 0.15) this.sparks.emit('spark', { pos: p.clone(), vel: v3(rnd(-1, 1), rnd(2, 4), rnd(-1, 1)), life: rnd(0.6, 1.4), size: [0.08, 0.04], c0: [6, 3, 1, 1], c1: [3, 0.6, 0.1, 0], gravity: 2 });
    } else if (kind === 'smoke' || kind === 'oilsmoke') {
      const dark = kind === 'oilsmoke' ? 0.04 : 0.08;
      this.smoke.emit('smoke', { pos: p.clone().add(sphere(0.3 * s)), vel: v3(rnd(0.4, 1.2), rnd(2.2, 3.6) * s, rnd(-0.3, 0.3)), life: rnd(4, 7), size: [1.0 * s, rnd(5, 8) * s], c0: [dark, dark, dark, 0.85], c1: [0.18, 0.17, 0.16, 0.0], gravity: -0.15, drag: 0.35, spin: rnd(-0.3, 0.3) });
    } else if (kind === 'steam') {
      this.water.emit('water', { pos: p.clone().add(sphere(0.3 * s)), vel: v3(rnd(-0.3, 0.3), rnd(1, 2) * s, rnd(-0.3, 0.3)), life: rnd(1.5, 3), size: [0.6 * s, 3 * s], c0: [0.85, 0.85, 0.85, 0.45], c1: [0.7, 0.7, 0.72, 0], gravity: -0.2, drag: 0.5 });
    } else if (kind === 'bubbles') {
      this.water.emit('water', { pos: p.clone().add(v3(rnd(-1, 1) * s, 0, rnd(-1, 1) * s)), vel: v3(rnd(-0.3, 0.3), rnd(0.6, 1.6), rnd(-0.3, 0.3)), life: rnd(0.5, 1.0), size: [0.3 * s, 0.8 * s], c0: [0.95, 0.97, 1, 0.8], c1: [0.8, 0.85, 0.9, 0], gravity: 3, drag: 0.2 });
    }
  }

  /** A fire (with smoke above it) that burns at a moving point. */
  burn(pos: () => THREE.Vector3, scale = 1, duration = 999, withSmoke = true) {
    const until = this.time + duration;
    const fire: Emitter = { pos, rate: 26 * scale, kind: 'fire', scale, until, acc: 0, alive: true };
    this.emitters.push(fire);
    let smoke: Emitter | null = null;
    if (withSmoke) {
      smoke = { pos: () => pos().clone().add(v3(0, 0.8 * scale, 0)), rate: 7 * scale, kind: 'smoke', scale: scale * 1.1, until, acc: 0, alive: true };
      this.emitters.push(smoke);
    }
    return { stop: () => { fire.alive = false; if (smoke) smoke.alive = false; }, fire, smoke };
  }

  emitter(kind: Emitter['kind'], pos: () => THREE.Vector3, rate: number, scale = 1, duration = 999) {
    const e: Emitter = { pos, rate, kind, scale, until: this.time + duration, acc: 0, alive: true };
    this.emitters.push(e);
    return e;
  }

  flash(pos: THREE.Vector3, peak = 60, life = 0.5, color = 0xff8a3a) {
    const f = this.flashes.reduce((a, b) => (a.born < b.born ? a : b));
    f.light.position.copy(pos);
    f.light.color.set(color);
    f.born = this.time;
    f.life = life;
    f.peak = peak;
  }

  muzzle(pos: THREE.Vector3, dir: THREE.Vector3, scale = 1) {
    this.flash(pos, 80 * scale, 0.25, 0xffb060);
    for (let i = 0; i < this.n(60); i++) {
      const v = dir.clone().multiplyScalar(rnd(10, 30) * scale).add(sphere(rnd(1, 4)));
      this.fire.emit('fire', { pos: pos.clone(), vel: v, life: rnd(0.12, 0.3), size: [rnd(1.2, 2.4) * scale, 0.4], c0: [8, 4, 1.2, 1], c1: [2, 0.4, 0.05, 0], drag: 6 });
    }
    for (let i = 0; i < this.n(50); i++) {
      const v = dir.clone().multiplyScalar(rnd(4, 14) * scale).add(sphere(rnd(0.5, 2)));
      this.smoke.emit('smoke', { pos: pos.clone(), vel: v, life: rnd(2.5, 5), size: [1.5 * scale, rnd(5, 9) * scale], c0: [0.55, 0.52, 0.48, 0.55], c1: [0.4, 0.4, 0.4, 0], drag: 1.8, gravity: -0.1 });
    }
  }

  /** Bright tracer point for a shell in flight (call every frame). */
  tracer(pos: THREE.Vector3, vel: THREE.Vector3) {
    this.sparks.emit('spark', { pos: pos.clone(), vel: vel.clone().multiplyScalar(0.02), life: 0.35, size: [0.7, 0.2], c0: [9, 6, 3, 1], c1: [3, 1, 0.2, 0] });
    if (Math.random() < 0.6) this.smoke.emit('smoke', { pos: pos.clone(), vel: v3(0, 0.3, 0), life: rnd(1, 2), size: [0.25, 1.2], c0: [0.6, 0.6, 0.6, 0.25], c1: [0.5, 0.5, 0.5, 0], drag: 1 });
  }

  /** Shell into open water: a tall column, crown spray, mist, ripples. */
  splash(pos: THREE.Vector3, scale = 1) {
    const base = pos.clone();
    for (let i = 0; i < this.n(420); i++) {
      const r = Math.pow(Math.random(), 1.6) * 1.1 * scale;
      const a = Math.random() * Math.PI * 2;
      const up = rnd(13, 26) * scale * (1 - r / (1.3 * scale));
      this.water.emit('water', {
        pos: base.clone().add(v3(Math.cos(a) * r, 0, Math.sin(a) * r)), vel: v3(Math.cos(a) * rnd(0.4, 2.5), up, Math.sin(a) * rnd(0.4, 2.5)),
        life: rnd(1.6, 3.2), size: [rnd(0.5, 1.0) * scale, rnd(1.6, 3.4) * scale], c0: [0.95, 0.96, 0.97, 0.9], c1: [0.8, 0.82, 0.85, 0.0], gravity: 9.8, drag: 0.15, spin: rnd(-1, 1),
      });
    }
    // crown
    for (let i = 0; i < this.n(160); i++) {
      const a = Math.random() * Math.PI * 2;
      this.water.emit('water', { pos: base.clone(), vel: v3(Math.cos(a) * rnd(4, 9) * scale, rnd(4, 9) * scale, Math.sin(a) * rnd(4, 9) * scale), life: rnd(0.9, 1.6), size: [0.4 * scale, 1.0 * scale], c0: [1, 1, 1, 0.9], c1: [0.85, 0.88, 0.9, 0], gravity: 9.8, drag: 0.3 });
    }
    // lingering mist
    for (let i = 0; i < this.n(60); i++) {
      this.water.emit('water', { pos: base.clone().add(v3(rnd(-1, 1), rnd(0, 12) * scale, rnd(-1, 1))), vel: v3(rnd(0.3, 1.2), rnd(-0.5, 0.5), rnd(-0.5, 0.5)), life: rnd(3, 5), size: [2 * scale, 7 * scale], c0: [0.85, 0.86, 0.88, 0.18], c1: [0.8, 0.8, 0.82, 0], drag: 0.6, delay: rnd(0.3, 1.2) });
    }
    this.ring(base, 7 * scale, 3.5);
    this.ring(base, 4.5 * scale, 2.5, 0.4);
  }

  miniSplash(pos: THREE.Vector3, scale = 0.5) {
    for (let i = 0; i < this.n(30); i++) {
      const a = Math.random() * Math.PI * 2;
      this.water.emit('water', { pos: pos.clone(), vel: v3(Math.cos(a) * rnd(0.5, 2), rnd(2, 5) * scale * 2, Math.sin(a) * rnd(0.5, 2)), life: rnd(0.5, 1.0), size: [0.2, 0.6 * scale], c0: [1, 1, 1, 0.8], c1: [0.9, 0.9, 0.9, 0], gravity: 9.8 });
    }
    this.ring(pos, 2 * scale, 1.5);
  }

  ring(pos: THREE.Vector3, size: number, life: number, delay = 0) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xe8ecef, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.01);
    this.group.add(mesh);
    this.rings.push({ mesh, born: this.time + delay, life, size });
  }

  /** Fireball with sparks and debris. big = magazine detonation. */
  explosion(pos: THREE.Vector3, scale = 1, opts: { debris?: number; big?: boolean } = {}) {
    const s = scale * (opts.big ? 1.8 : 1);
    this.flash(pos.clone().add(v3(0, 1, 0)), 140 * s, opts.big ? 1.4 : 0.7);
    for (let i = 0; i < this.n(opts.big ? 520 : 280); i++) {
      const v = sphere(rnd(2, 9) * s).add(v3(0, rnd(2, 8) * s, 0));
      this.fire.emit('fire', { pos: pos.clone().add(sphere(0.6 * s)), vel: v, life: rnd(0.5, 1.4), size: [rnd(1.5, 3.2) * s, rnd(0.5, 1.2) * s], c0: [9, 3.6, 0.9, 1], c1: [1.4, 0.25, 0.05, 0], drag: 2.2, gravity: -1.5, spin: rnd(-2, 2) });
    }
    for (let i = 0; i < this.n(opts.big ? 380 : 180); i++) {
      const v = sphere(rnd(8, 26) * s).add(v3(0, rnd(4, 16) * s, 0));
      this.sparks.emit('spark', { pos: pos.clone(), vel: v, life: rnd(0.8, 2.2), size: [rnd(0.12, 0.3), 0.05], c0: [10, 5, 1.6, 1], c1: [4, 1, 0.1, 0], gravity: 9.8, drag: 0.4 });
    }
    for (let i = 0; i < this.n(opts.big ? 220 : 110); i++) {
      const v = sphere(rnd(1, 5) * s).add(v3(rnd(0.5, 2), rnd(3, 7) * s, 0));
      this.smoke.emit('smoke', { pos: pos.clone().add(sphere(0.8 * s)), vel: v, life: rnd(4, 8), size: [rnd(2, 3.5) * s, rnd(7, 13) * s], c0: [0.05, 0.045, 0.04, 0.9], c1: [0.2, 0.19, 0.18, 0], drag: 0.9, gravity: -0.25, spin: rnd(-0.5, 0.5), delay: rnd(0.05, 0.35) });
    }
    const nd = opts.debris ?? (opts.big ? 26 : 10);
    for (let i = 0; i < Math.round(nd * Math.max(0.5, this.k)); i++) this.spawnDebris(pos, s);
  }

  /** Quick secondary blast (ammunition cooking off). */
  cookoff(pos: THREE.Vector3, scale = 0.6) {
    this.flash(pos, 50 * scale, 0.3, 0xffc070);
    for (let i = 0; i < this.n(70); i++) this.fire.emit('fire', { pos: pos.clone(), vel: sphere(rnd(2, 6) * scale).add(v3(0, rnd(2, 6), 0)), life: rnd(0.3, 0.8), size: [rnd(1, 2) * scale, 0.3], c0: [8, 4, 1, 1], c1: [1, 0.2, 0, 0], drag: 2.5 });
    for (let i = 0; i < this.n(40); i++) this.sparks.emit('spark', { pos: pos.clone(), vel: sphere(rnd(6, 16)).add(v3(0, rnd(4, 12), 0)), life: rnd(0.6, 1.6), size: [0.15, 0.05], c0: [10, 6, 2, 1], c1: [4, 1, 0, 0], gravity: 9.8 });
  }

  /** Hit on steel: tight spark burst. */
  impactSparks(pos: THREE.Vector3, normal: THREE.Vector3) {
    for (let i = 0; i < this.n(120); i++) {
      const v = normal.clone().multiplyScalar(rnd(4, 14)).add(sphere(rnd(2, 8)));
      this.sparks.emit('spark', { pos: pos.clone(), vel: v, life: rnd(0.3, 1.0), size: [rnd(0.1, 0.22), 0.04], c0: [12, 7, 3, 1], c1: [5, 1.2, 0.2, 0], gravity: 9.8, drag: 0.6 });
    }
  }

  spawnDebris(pos: THREE.Vector3, s = 1) {
    const geo = Math.random() < 0.5 ? new THREE.BoxGeometry(rnd(0.15, 0.6), rnd(0.05, 0.2), rnd(0.15, 0.8)) : new THREE.TetrahedronGeometry(rnd(0.12, 0.35));
    const mesh = new THREE.Mesh(geo, Math.random() < 0.3 ? this.woodMat : this.debrisMat);
    mesh.position.copy(pos);
    mesh.castShadow = true;
    this.group.add(mesh);
    const vel = sphere(rnd(4, 12) * s).add(v3(0, rnd(6, 16) * s, 0));
    this.debris.push({ mesh, vel, spin: v3(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)), floating: false, born: this.time });
    // A smoke trail on some pieces.
    if (Math.random() < 0.35) {
      const e = this.emitter('smoke', () => mesh.position, 14, 0.25, 1.6);
      e.kind = 'smoke';
    }
  }

  /** Floating wreckage left after a sinking. */
  floatingWreckage(center: THREE.Vector3, radius: number, count = 18) {
    for (let i = 0; i < Math.round(count * Math.max(0.5, this.k)); i++) {
      const geo = new THREE.BoxGeometry(rnd(0.2, 1.4), rnd(0.08, 0.2), rnd(0.2, 0.6));
      const mesh = new THREE.Mesh(geo, Math.random() < 0.5 ? this.woodMat : this.debrisMat);
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * radius;
      mesh.position.set(center.x + Math.cos(a) * r, 0, center.z + Math.sin(a) * r);
      mesh.rotation.y = Math.random() * Math.PI;
      this.group.add(mesh);
      this.debris.push({ mesh, vel: v3(rnd(-1, 1), 0, rnd(-1, 1)), spin: v3(0, rnd(-1, 1), 0), floating: true, born: this.time });
    }
  }

  clear() {
    for (const s of [this.smoke, this.water, this.fire, this.sparks]) s.clear();
    this.emitters = [];
    for (const d of this.debris) { this.group.remove(d.mesh); d.mesh.geometry.dispose(); }
    this.debris = [];
    for (const r of this.rings) { this.group.remove(r.mesh); (r.mesh.material as THREE.Material).dispose(); }
    this.rings = [];
    for (const f of this.flashes) { f.born = -99; f.light.intensity = 0; }
  }

  dispose() {
    this.clear();
    for (const s of [this.smoke, this.water, this.fire, this.sparks]) s.dispose();
    this.scene.remove(this.group);
    this.ringGeo.dispose();
  }
}

export { v3, rnd, sphere };
export type { Emit };
