/**
 * Scripted shots for each cinematic clip. Each shot animates on a timeline: `update(t)` is
 * called every frame with clip-local seconds, and `events` fire once when their time passes.
 */
import * as THREE from 'three';
import type { Clip } from './clips';
import type { Ocean, WakeSource } from '../scene/ocean/Ocean';
import type { FX } from '../scene/fx/effects';
import { buildShip, buildPlane, type ShipModel } from '../scene/ships/buildShip';
import { floatShip } from './engine';
import { sfx } from '../audio/sfx';
import type { ShipType } from '../lib/types';

export interface ShotContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ocean: Ocean;
  fx: FX;
  quality: 'high' | 'medium' | 'low';
  now: () => number;
  shake: (a: number) => void;
  setFog: (mult: number) => void;
}

export interface ShotEvent { at: number; fn: () => void; persist?: boolean; done?: boolean }

export interface Shot {
  duration: number;
  impactAt: number;
  /** In short mode, how long to keep playing after the impact. */
  shortTail: number;
  events: ShotEvent[];
  update(t: number, dt: number): void;
  cleanup(): void;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const easeIn = (x: number) => { const t = clamp01(x); return t * t * t; };
const easeOut = (x: number) => { const t = clamp01(x); return 1 - Math.pow(1 - t, 3); };
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

function arc(from: THREE.Vector3, to: THREE.Vector3, h: number, u: number, out = V()) {
  out.lerpVectors(from, to, u);
  out.y += 4 * h * u * (1 - u);
  return out;
}

function look(cam: THREE.PerspectiveCamera, pos: THREE.Vector3, target: THREE.Vector3, fov?: number) {
  cam.position.copy(pos);
  cam.up.set(0, 1, 0);
  cam.lookAt(target);
  if (fov && cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
}

/** A ship on the water with persistent fires on its damaged sections. */
class LiveShip {
  model: ShipModel;
  list = 0;
  sink = 0;
  speed = 0;
  private fires: { stop: () => void; local: THREE.Vector3 }[] = [];
  private smoke: { alive: boolean }[] = [];
  private wake: WakeSource;
  private unregister: () => void;
  private sprayAcc = 0;
  constructor(private ctx: ShotContext, type: ShipType, pos: THREE.Vector3, heading: number, damage: number[] = [], funnelSmoke = true) {
    this.model = buildShip(type);
    this.model.root.position.copy(pos);
    this.model.root.rotation.y = heading;
    ctx.scene.add(this.model.root);
    this.model.setDamage(damage);
    for (const s of damage) this.ignite(s, 0.9);
    this.wake = { x: pos.x, z: pos.z, heading, speed: 0, length: this.model.spec.length, beam: this.model.spec.beam, active: true };
    this.unregister = ctx.ocean.addWake(this.wake);
    if (funnelSmoke) for (const f of this.model.funnelTops) {
      const p = f.clone();
      this.smoke.push(ctx.fx.emitter('smoke', () => this.world(p), 4.5, 0.8));
    }
  }
  world(local: THREE.Vector3) {
    return this.model.body.localToWorld(local.clone());
  }
  /** World point on the hull for a section; side +1 = port. */
  sectionWorld(i: number, side: 1 | -1 = 1, height?: number) {
    return this.world(this.model.sectionPoint(i, side, height));
  }
  deckPoint(i: number) {
    const p = this.model.sectionPoint(i, 1, this.model.spec.height - this.model.spec.draft + 0.3);
    p.z = rnd(-0.3, 0.3);
    return p;
  }
  ignite(section: number, scale = 1) {
    const local = this.deckPoint(section);
    const h = this.ctx.fx.burn(() => this.world(local), scale * (this.model.spec.length > 20 ? 1.2 : 0.9));
    this.fires.push({ stop: h.stop, local });
  }
  center() {
    return this.model.root.position.clone();
  }
  forward() {
    const h = this.model.root.rotation.y;
    return V(Math.cos(h), 0, -Math.sin(h));
  }
  port() {
    const h = this.model.root.rotation.y;
    return V(-Math.sin(h), 0, -Math.cos(h)).multiplyScalar(-1);
  }
  update(t: number, dt: number) {
    if (this.speed) this.model.root.position.addScaledVector(this.forward(), this.speed * dt);
    floatShip(this.model, this.ctx.ocean, t, this.sink > 0 ? 0.3 : 0.7);
    this.model.body.rotation.x += this.list;
    this.model.body.position.y -= this.sink;
    // Fires go out when they slip under.
    for (const f of this.fires) {
      const w = this.world(f.local);
      if (w.y < this.ctx.ocean.heightAt(w.x, w.z, t) - 0.3) f.stop();
    }
    if (this.sink > this.model.spec.height * 0.6) for (const s of this.smoke) s.alive = false;
    const r = this.model.root;
    Object.assign(this.wake, { x: r.position.x, z: r.position.z, heading: r.rotation.y, speed: this.speed, active: this.sink < this.model.spec.height * 1.6 });
    // Bow spray when under way.
    if (this.speed > 0 && this.sink === 0) {
      this.sprayAcc += dt * this.speed * 9 * this.ctx.fx.k;
      const fwd = this.forward(), port = this.port();
      const bow = this.center().addScaledVector(fwd, this.model.spec.length * 0.47);
      bow.y = this.ctx.ocean.heightAt(bow.x, bow.z, t) + 0.1;
      while (this.sprayAcc >= 1) {
        this.sprayAcc -= 1;
        const side = Math.random() < 0.5 ? 1 : -1;
        this.ctx.fx.water.emit('water', {
          pos: bow.clone().addScaledVector(port, side * 0.25),
          vel: fwd.clone().multiplyScalar(this.speed * 0.6).addScaledVector(port, side * rnd(1, 2.5)).add(V(0, rnd(1.5, 3), 0)),
          life: rnd(0.6, 1.1), size: [0.25, 0.9], c0: [0.95, 0.96, 0.97, 0.7], c1: [0.85, 0.87, 0.9, 0], gravity: 9.8, drag: 0.4,
        });
      }
    }
  }
  dispose() {
    this.unregister();
    for (const f of this.fires) f.stop();
    for (const s of this.smoke) s.alive = false;
    this.ctx.scene.remove(this.model.root);
    this.model.dispose();
  }
}

/** Battleship hull with everything above the deck hidden: an anonymous target in the haze. */
function anonymousHull(ctx: ShotContext, pos = V(0, 0, 0), heading = 0) {
  const s = new LiveShip(ctx, 'battleship', pos, heading, [], false);
  s.model.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!(m as any).material) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat !== s.model.mats.hull) m.visible = false; // fittings, rigging and hull numbers hidden
  });
  return s;
}

/** A distant gun position for the incoming shell (off-camera, toward the horizon). */
function gunPosition() {
  const a = rnd(Math.PI * 0.75, Math.PI * 1.15);
  return V(Math.cos(a) * 320, 7, Math.sin(a) * 320);
}

// ------------------------------------------------------------------------------------------

export function buildShot(clip: Clip, ctx: ShotContext): Shot {
  switch (clip.kind) {
    case 'miss': return clip.view === 'attacker' ? missAttacker(ctx) : missDefender(ctx, clip.ship ?? 'destroyer', clip.shipDamage ?? []);
    case 'hit': return clip.view === 'attacker' ? hitAttacker(ctx) : hitDefender(ctx, clip.ship, clip.section, clip.damage);
    case 'sink': return sinking(ctx, clip.ship, clip.section, clip.damage, { klaxon: clip.view === 'defender' });
    case 'salvo': return salvo(ctx, clip.results, !!clip.bombard, clip.view);
    case 'recon': return recon(ctx);
    case 'sonar': return sonar(ctx);
    case 'win': return victory(ctx, clip.ships, clip.damage);
    case 'lose': return sinking(ctx, clip.ship, 0, [0, 1, 2, 3, 4].slice(0, 5), { noImpact: true, defeat: true });
  }
}

function missAttacker(ctx: ShotContext): Shot {
  const G = gunPosition();
  const T = V(rnd(-4, 4), 0, rnd(-4, 4));
  const shell = V();
  const prev = V();
  const fly0 = 0.3, impact = 2.8;
  const rig = pick(['shellcam', 'chase'] as const);
  const endCam = V(rnd(40, 52), rnd(3, 5), rnd(30, 40));
  return {
    duration: 5.4, impactAt: impact, shortTail: 2.4,
    events: [
      { at: 0.15, fn: () => { ctx.fx.muzzle(G, T.clone().sub(G).normalize(), 2.5); sfx.gun(0, 0.75); } },
      { at: 0.9, fn: () => sfx.whistle(0, impact - 0.9) },
      { at: impact, fn: () => { T.y = ctx.ocean.heightAt(T.x, T.z, ctx.now()); ctx.fx.splash(T, 1.15); sfx.splash(0, 1.1); ctx.shake(0.35); } },
    ],
    update(t) {
      const u = seg(t, fly0, impact);
      prev.copy(shell);
      arc(G, T, 85, u, shell);
      const vel = shell.clone().sub(prev);
      if (t > fly0 && t < impact) ctx.fx.tracer(shell, vel.clone().multiplyScalar(60));
      if (t < 0.95) {
        look(ctx.camera, V(18, 3.2, 26), G.clone().add(V(0, 12, 0)), 38);
      } else if (t < impact - 0.12) {
        const dir = vel.lengthSq() > 0 ? vel.clone().normalize() : T.clone().sub(G).normalize();
        if (rig === 'shellcam') look(ctx.camera, shell.clone().addScaledVector(dir, -7).add(V(0, 2.2, 0)), shell.clone().addScaledVector(dir, 12).lerp(T, 0.55), 52);
        else look(ctx.camera, T.clone().add(V(-14, 6 + 10 * (1 - u), 20)), shell, 40);
      } else {
        const d = seg(t, impact, 5.4);
        look(ctx.camera, T.clone().add(endCam.clone().multiplyScalar(1 - d * 0.18)), T.clone().add(V(0, 6 + d * 3, 0)), 40);
      }
    },
    cleanup() {},
  };
}

function missDefender(ctx: ShotContext, type: ShipType, damage: number[]): Shot {
  const ship = new LiveShip(ctx, type, V(0, 0, 0), rnd(0.1, 0.5), damage);
  const side = Math.random() < 0.5 ? 1 : -1;
  const S = ship.center().addScaledVector(ship.port(), side * rnd(38, 55)).addScaledVector(ship.forward(), rnd(-15, 15));
  const L = ship.model.spec.length;
  const impact = 2.1;
  return {
    duration: 4.8, impactAt: impact, shortTail: 2.4,
    events: [
      { at: 0.2, fn: () => sfx.whistle(0, impact - 0.2, side * 0.6) },
      { at: impact, fn: () => { S.y = ctx.ocean.heightAt(S.x, S.z, ctx.now()); ctx.fx.splash(S, 1.3); sfx.splash(0, 1.3, side * 0.6); ctx.shake(0.25); } },
    ],
    update(t, dt) {
      ship.update(t, dt);
      const c = ship.center();
      const toS = S.clone().sub(c).setY(0).normalize();
      const d = ease(t / 4.8);
      const pos = c.clone().addScaledVector(toS, -L * 0.55 - 6 + d * 2).addScaledVector(ship.forward(), -L * 0.25).add(V(0, ship.model.spec.height + 3.5, 0));
      look(ctx.camera, pos, S.clone().add(V(0, 5, 0)).lerp(c, 0.15), 44);
    },
    cleanup() { ship.dispose(); },
  };
}

function hitAttacker(ctx: ShotContext): Shot {
  ctx.setFog(2.6);
  const hull = anonymousHull(ctx);
  const G = gunPosition();
  const sec = Math.floor(rnd(1, 3));
  const local = hull.model.sectionPoint(sec, 1, 0.9);
  const P = V();
  const shell = V(), prev = V();
  const fly0 = 0.3, impact = 2.4;
  // Haze around the target hides its shape.
  for (let i = 0; i < 14; i++) ctx.fx.emitter('smoke', () => V(rnd(-18, 18), rnd(0, 2), rnd(-8, 8)), 0.6, 2.2, 6);
  return {
    duration: 5.6, impactAt: impact, shortTail: 3.0,
    events: [
      { at: 0.15, fn: () => { ctx.fx.muzzle(G, P.clone().sub(G).normalize(), 2.5); sfx.gun(0, 0.75); } },
      { at: 0.8, fn: () => sfx.whistle(0, impact - 0.8) },
      {
        at: impact, fn: () => {
          const n = hull.port();
          ctx.fx.impactSparks(P, n);
          ctx.fx.explosion(P.clone().addScaledVector(n, 0.6), 0.9);
          hull.model.setDamage([sec]);
          hull.ignite(sec, 1.1);
          sfx.impact(0);
          sfx.explosion(0.05);
          sfx.fire(0.8, 3.5, 0.6);
          ctx.shake(0.9);
        },
      },
      { at: impact + 1.0, fn: () => { ctx.fx.cookoff(hull.sectionWorld(sec, 1, 1.6), 0.6); sfx.explosion(0, false); ctx.shake(0.3); } },
    ],
    update(t, dt) {
      hull.update(t, dt);
      P.copy(hull.world(local));
      const u = seg(t, fly0, impact);
      prev.copy(shell);
      arc(G, P, 70, u, shell);
      const vel = shell.clone().sub(prev);
      if (t > fly0 && t < impact) ctx.fx.tracer(shell, vel.clone().multiplyScalar(60));
      const n = hull.port();
      if (t < 0.85) {
        look(ctx.camera, P.clone().addScaledVector(n, 30).add(V(0, 3, 0)), G.clone().add(V(0, 15, 0)), 38);
      } else if (t < impact - 0.15) {
        const dir = vel.lengthSq() > 0 ? vel.clone().normalize() : P.clone().sub(G).normalize();
        look(ctx.camera, shell.clone().addScaledVector(dir, -8).add(V(0, 2, 0)), shell.clone().addScaledVector(dir, 14).lerp(P, 0.55), 50);
      } else {
        const d = seg(t, impact, 5.6);
        const fwd = hull.forward();
        look(ctx.camera, P.clone().addScaledVector(n, 15 + d * 4).addScaledVector(fwd, -7).add(V(0, 1.2 + d, 0)), P.clone().add(V(0, 1.5 + d * 1.5, 0)), 34);
      }
    },
    cleanup() { hull.dispose(); },
  };
}

function hitDefender(ctx: ShotContext, type: ShipType, section: number, damage: number[]): Shot {
  const ship = new LiveShip(ctx, type, V(0, 0, 0), rnd(0.15, 0.45), damage.filter((d) => d !== section));
  const L = ship.model.spec.length;
  const impact = 2.0;
  const local = ship.model.sectionPoint(section, 1);
  const rigSide = Math.random() < 0.5 ? 1 : 0.6;
  return {
    duration: 5.8, impactAt: impact, shortTail: 3.0,
    events: [
      { at: 0.15, fn: () => sfx.whistle(0, impact - 0.15) },
      {
        at: impact, fn: () => {
          const P = ship.world(local);
          ctx.fx.impactSparks(P, ship.port());
          ctx.fx.explosion(P.clone().addScaledVector(ship.port(), 0.5), type === 'destroyer' || type === 'submarine' ? 0.8 : 1.1);
          ship.model.setDamage([...new Set([...damage, section])]);
          ship.ignite(section, 1.2);
          sfx.impact(0);
          sfx.explosion(0.04);
          sfx.fire(0.9, 4, 0.7);
          ctx.shake(1.1);
        },
      },
      { at: impact + 0.9, fn: () => { ctx.fx.cookoff(ship.world(ship.deckPoint(section)), 0.55); sfx.explosion(0); } },
    ],
    update(t, dt) {
      ship.update(t, dt);
      const P = ship.world(local);
      const c = ship.center();
      if (t < impact) {
        const d = ease(t / impact);
        look(ctx.camera, P.clone().addScaledVector(ship.port(), 26 * rigSide - d * 4).addScaledVector(ship.forward(), -L * 0.2).add(V(0, 4, 0)), P.clone().lerp(c, 0.3).add(V(0, 1.5, 0)), 40);
      } else {
        const d = easeOut(seg(t, impact, 5.8));
        look(ctx.camera, P.clone().addScaledVector(ship.port(), 22 + d * 22).addScaledVector(ship.forward(), -L * 0.3 - d * 8).add(V(0, 4 + d * 7, 0)), c.clone().lerp(P, 0.5).add(V(0, 2, 0)), 40);
      }
    },
    cleanup() { ship.dispose(); },
  };
}

function sinking(ctx: ShotContext, type: ShipType, section: number, damage: number[], opts: { klaxon?: boolean; noImpact?: boolean; defeat?: boolean }): Shot {
  const n = { carrier: 5, battleship: 4, cruiser: 3, submarine: 3, destroyer: 2 }[type];
  const sections = Array.from({ length: n }, (_, i) => i);
  const pre = opts.noImpact ? sections : sections.filter((s) => s !== section && damage.includes(s));
  const ship = new LiveShip(ctx, type, V(0, 0, 0), rnd(0.2, 0.5), pre);
  ship.model.setDamage(sections);
  const L = ship.model.spec.length, H = ship.model.spec.height;
  const impact = opts.noImpact ? 0.4 : 1.7;
  const breakAt = impact + 2.3;
  const sinkEnd = breakAt + 4.2;
  const total = sinkEnd + 2.2;
  const local = ship.model.sectionPoint(section, 1);
  const orbitDir = Math.random() < 0.5 ? 1 : -1;
  const events: ShotEvent[] = [];
  if (!opts.noImpact) {
    events.push({ at: 0.15, fn: () => sfx.whistle(0, impact - 0.15) });
    events.push({
      at: impact, fn: () => {
        const P = ship.world(local);
        ctx.fx.impactSparks(P, ship.port());
        ctx.fx.explosion(P, 1.2, { big: true });
        ship.ignite(section, 1.4);
        sfx.impact(0);
        sfx.explosion(0.03, true);
        ctx.shake(1.6);
      },
    });
  } else {
    events.push({ at: 0.1, fn: () => { sfx.fire(0, 5, 0.8); } });
  }
  if (opts.klaxon) events.push({ at: impact + 0.6, fn: () => sfx.klaxon(0, 3) });
  // Ammunition cooking off along the hull.
  for (let i = 0; i < (opts.noImpact ? 2 : 4); i++) {
    const at = impact + 0.6 + i * rnd(0.45, 0.75);
    events.push({ at, fn: () => { const s = pick(sections); ctx.fx.cookoff(ship.world(ship.deckPoint(s)), rnd(0.5, 0.9)); sfx.explosion(0, false); ctx.shake(0.35); } });
  }
  events.push({ at: breakAt - 0.4, fn: () => { sfx.groan(0, 4.5); if (ship.model.breaks) ctx.fx.explosion(ship.world(V(ship.model.fore.position.x, H * 0.3, 0)), 1.0); } });
  events.push({
    at: breakAt + 0.5, fn: () => {
      sfx.bubbles(0, 4);
      ctx.fx.emitter('steam', () => ship.center().add(V(rnd(-L / 3, L / 3), 0.3, rnd(-1, 1))), 30, 1.5, 4);
      ctx.fx.emitter('bubbles', () => ship.center().add(V(rnd(-L / 2.5, L / 2.5), 0.1, rnd(-2, 2))), 70, 1.2, 5);
      ctx.ocean.setFoamBoost(1);
    },
  });
  events.push({ at: sinkEnd - 1.5, fn: () => ctx.fx.floatingWreckage(ship.center(), L * 0.5, 22) });
  if (opts.defeat) events.push({ at: 1.0, fn: () => sfx.defeat(2.5) });

  return {
    duration: total, impactAt: impact, shortTail: total - impact,
    events,
    update(t, dt) {
      const k = seg(t, impact, breakAt);
      ship.list = (opts.noImpact ? 0.12 : 0) + ease(k) * 0.16;
      const b = seg(t, breakAt, sinkEnd);
      if (ship.model.breaks) {
        ship.model.fore.rotation.z = easeIn(b) * 0.42;
        ship.model.aft.rotation.z = -easeIn(b) * 0.32;
        ship.model.fore.position.y = -easeIn(b) * 1.0;
        ship.model.aft.position.y = -easeIn(b) * 0.8;
        ship.sink = easeIn(b) * H * 3.4;
      } else {
        // Submarine: bow lifts and she slides under stern-first.
        ship.model.body.rotation.z += easeIn(b) * 0.55;
        ship.sink = easeIn(b) * H * 4.5;
      }
      ship.update(t, dt);
      if (b > 0.45) {
        const c = ship.center();
        ctx.ocean.setSlick(c.x, c.z, L * 0.25 + seg(t, breakAt + 1.5, total) * L * 0.6, 0.85 * seg(t, breakAt + 1.2, breakAt + 3));
      }
      // camera: profile, then a slow low orbit as she goes down
      const c = ship.center();
      const port = ship.port(), fwd = ship.forward();
      if (t < impact + 0.3) {
        const d = ease(t / (impact + 0.3));
        look(ctx.camera, c.clone().addScaledVector(port, L * 1.25 - d * 3).addScaledVector(fwd, L * 0.1).add(V(0, 5, 0)), c.clone().add(V(0, 2, 0)), 40);
      } else {
        const d = seg(t, impact + 0.3, total);
        const ang = orbitDir * d * 0.55;
        const dir = port.clone().applyAxisAngle(V(0, 1, 0), ang);
        const dist = L * 1.25 + 8 + d * 10;
        look(ctx.camera, c.clone().addScaledVector(dir, dist).add(V(0, 5 - d * 2.2, 0)), c.clone().add(V(0, 1.5 - d * 1.2, 0)), 40);
      }
    },
    cleanup() { ship.dispose(); },
  };
}

function salvo(ctx: ShotContext, results: ('miss' | 'hit' | 'sunk')[], bombard: boolean, view: 'attacker' | 'defender'): Shot {
  ctx.setFog(1.6);
  const pts: THREE.Vector3[] = [];
  if (bombard) {
    const sp = 9;
    const plus = [V(0, 0, 0), V(sp, 0, 0), V(-sp, 0, 0), V(0, 0, sp), V(0, 0, -sp)];
    for (let i = 0; i < results.length; i++) pts.push(plus[i % 5].clone().add(V(rnd(-1, 1), 0, rnd(-1, 1))));
  } else {
    for (let i = 0; i < results.length; i++) {
      let p: THREE.Vector3;
      let tries = 0;
      do { p = V(rnd(-30, 30), 0, rnd(-22, 22)); } while (tries++ < 30 && pts.some((q) => q.distanceTo(p) < 13));
      pts.push(p);
    }
  }
  // Anonymous hulls (always the same class) where the shells will hit.
  const hulls: LiveShip[] = [];
  results.forEach((r, i) => {
    if (r === 'miss') return;
    hulls.push(anonymousHull(ctx, pts[i].clone(), rnd(-0.5, 0.5)));
  });
  const G = gunPosition().add(V(0, 20, 0));
  const first = 2.0;
  const gap = bombard ? 0.13 : 0.3;
  const arrivals = results.map((_, i) => first + i * gap + rnd(-0.05, 0.05));
  const flight = 1.5;
  const shells = results.map(() => ({ pos: V(), prev: V(), done: false }));
  const last = Math.max(...arrivals);
  const events: ShotEvent[] = [
    { at: 0.1, fn: () => { for (let i = 0; i < Math.min(4, results.length); i++) sfx.gun(i * 0.12, 0.7); ctx.fx.muzzle(G, V(1, -0.1, 0).normalize(), 3); } },
    { at: first - flight + 0.2, fn: () => sfx.whistle(0, flight - 0.1) },
  ];
  results.forEach((r, i) => {
    events.push({
      at: arrivals[i], fn: () => {
        const p = pts[i].clone();
        p.y = ctx.ocean.heightAt(p.x, p.z, ctx.now());
        if (r === 'miss') { ctx.fx.splash(p, bombard ? 1.0 : 0.95); sfx.splash(0, 0.8); }
        else {
          const at = p.clone().add(V(0, 1.2, 0));
          ctx.fx.explosion(at, r === 'sunk' ? 1.1 : 0.85, { big: r === 'sunk' });
          ctx.fx.burn(() => at, 1.0);
          sfx.explosion(0, r === 'sunk');
          ctx.shake(0.5);
        }
      },
    });
  });
  const duration = last + 3.2;
  const camFrom = view === 'attacker' ? V(-10, 46, 62) : V(30, 30, 55);
  return {
    duration, impactAt: first, shortTail: last - first + 2.4,
    events,
    update(t, dt) {
      for (const h of hulls) h.update(t, dt);
      results.forEach((_, i) => {
        const a0 = arrivals[i] - flight;
        const u = seg(t, a0, arrivals[i]);
        const s = shells[i];
        if (t > a0 && t < arrivals[i]) {
          s.prev.copy(s.pos);
          arc(G, pts[i], 60, u, s.pos);
          if (u > 0.02) ctx.fx.tracer(s.pos, s.pos.clone().sub(s.prev).multiplyScalar(60));
        }
      });
      const d = ease(t / duration);
      look(ctx.camera, camFrom.clone().multiplyScalar(1 - d * 0.22), V(0, 2, 0), bombard ? 36 : 44);
    },
    cleanup() {
      for (const h of hulls) h.dispose();
    },
  };
}

function recon(ctx: ShotContext): Shot {
  const plane = buildPlane(2.6);
  ctx.scene.add(plane);
  const from = V(-150, 16, 40), to = V(150, 20, -30);
  const prop = plane.getObjectByName('prop');
  return {
    duration: 5.2, impactAt: 2.4, shortTail: 2.4,
    events: [{ at: 0, fn: () => sfx.plane(0, 5.2) }],
    update(t, dt) {
      const u = t / 5.2;
      const p = from.clone().lerp(to, u);
      p.y += Math.sin(t * 1.3) * 0.6;
      const dir = to.clone().sub(from).normalize();
      plane.position.copy(p);
      plane.lookAt(p.clone().add(dir));
      plane.rotateY(-Math.PI / 2);
      plane.rotateX(Math.sin(t * 0.9) * 0.12);
      if (prop) prop.rotation.x += dt * 60;
      look(ctx.camera, V(0, 3.2, 16), p, 42);
    },
    cleanup() {
      ctx.scene.remove(plane);
      plane.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    },
  };
}

function sonar(ctx: ShotContext): Shot {
  ctx.setFog(2.4);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x5cff9d, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const rings: { m: THREE.Mesh; born: number }[] = [];
  const geo = new THREE.RingGeometry(0.96, 1, 96);
  const ping = (at: number) => {
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(geo, ringMat.clone());
      m.rotation.x = -Math.PI / 2;
      ctx.scene.add(m);
      rings.push({ m, born: at + k * 0.25 });
    }
  };
  return {
    duration: 4.2, impactAt: 0.6, shortTail: 3.0,
    events: [
      { at: 0.6, fn: () => { sfx.sonar(0); ping(0.6); } },
      { at: 2.2, fn: () => { sfx.sonar(0); ping(2.2); } },
    ],
    update(t) {
      for (const r of rings) {
        const f = (t - r.born) / 2.2;
        const mat = r.m.material as THREE.MeshBasicMaterial;
        if (f < 0 || f > 1) { mat.opacity = 0; continue; }
        const s = 2 + f * 70;
        r.m.scale.setScalar(s);
        r.m.position.y = 0.4;
        mat.opacity = 0.9 * (1 - f);
      }
      look(ctx.camera, V(0, 26 - t, 34), V(0, 0, 0), 46);
    },
    cleanup() {
      for (const r of rings) { ctx.scene.remove(r.m); (r.m.material as THREE.Material).dispose(); }
      geo.dispose();
      ringMat.dispose();
    },
  };
}

function victory(ctx: ShotContext, types: ShipType[], damage: Record<string, number[]>): Shot {
  const list = types.length ? types : (['destroyer'] as ShipType[]);
  const ships: LiveShip[] = [];
  let x = 0;
  list.forEach((tp, i) => {
    const s = new LiveShip(ctx, tp, V(x, 0, i % 2 ? 9 : 0), 0, damage[tp] ?? []);
    s.speed = 5.5;
    ships.push(s);
    x -= s.model.spec.length + 10;
  });
  // The enemy fleet burning on the horizon.
  for (let i = 0; i < 5; i++) {
    const p = V(rnd(-80, 140), 0.5, rnd(-260, -180));
    ctx.fx.emitter('oilsmoke', () => p, 4, 3.5);
    ctx.fx.emitter('fire', () => p, 10, 2.2);
  }
  const planes = [buildPlane(2.2), buildPlane(2.2), buildPlane(2.2)];
  planes.forEach((p) => ctx.scene.add(p));
  const lead = ships[0];
  return {
    duration: 8.5, impactAt: 1.0, shortTail: 6.0,
    events: [
      { at: 0.2, fn: () => sfx.sea(0, 8) },
      { at: 1.0, fn: () => sfx.victory(0) },
      { at: 3.2, fn: () => sfx.plane(0, 4) },
    ],
    update(t, dt) {
      for (const s of ships) s.update(t, dt);
      const c = lead.center();
      const mid = ships[Math.floor(ships.length / 2)].center();
      planes.forEach((p, i) => {
        const u = seg(t, 3.0 + i * 0.15, 7.5);
        p.position.set(-120 + u * 300 + c.x, 22 + i * 1.5, 24 - i * 6);
        p.rotation.set(0, 0, 0);
        const prop = p.getObjectByName('prop');
        if (prop) prop.rotation.x += dt * 60;
      });
      const d = ease(t / 8.5);
      look(ctx.camera, mid.clone().add(V(12 - d * 20, 3 + d * 9, 32 + d * 12)), mid.clone().lerp(c, 0.5).add(V(0, 3, 0)), 42);
    },
    cleanup() {
      for (const s of ships) s.dispose();
      for (const p of planes) { ctx.scene.remove(p); p.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); }
    },
  };
}
