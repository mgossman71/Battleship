/**
 * Synthesised sound design: no audio files. Naval gunfire, shell whistles, splashes,
 * explosions, fire crackle, klaxons, sonar pings, teletype, aircraft drone and a bugle.
 * Everything runs through a compressor and a generated reverb so big booms sit in a space.
 */
import { useSettings } from '../store/settings';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let reverb: ConvolverNode | null = null;
let reverbSend: GainNode | null = null;
let noise: AudioBuffer | null = null;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC() as AudioContext;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    master = ctx.createGain();
    master.gain.value = useSettings.getState().volume;
    master.connect(comp).connect(ctx.destination);
    // Generated impulse response: a big steel/open-sea space.
    reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    reverb.buffer = ir;
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.35;
    reverbSend.connect(reverb).connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

useSettings.subscribe((s) => {
  if (master) master.gain.value = s.volume;
});

const enabled = () => useSettings.getState().sound;

/** Browsers start audio only after a user gesture: call on the first click. */
export function unlockAudio() {
  ac();
}

interface Out { node: AudioNode; wet: number; pan?: number }

function dest(c: AudioContext, wet = 0.3, pan = 0): AudioNode {
  const g = c.createGain();
  g.gain.value = 1;
  let head: AudioNode = g;
  if (pan && (c as any).createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p);
    head = p;
  }
  head.connect(master!);
  if (wet > 0) {
    const s = c.createGain();
    s.gain.value = wet;
    head.connect(s).connect(reverbSend!);
  }
  return g;
}

function noiseSrc(c: AudioContext, t: number, dur: number) {
  const s = c.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  s.loopStart = Math.random();
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
  return s;
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(c: AudioContext, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, peak: number, attack = 0.01) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  const g = c.createGain();
  env(g, t, peak, attack, dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + attack + dur + 0.05);
}

function filtered(c: AudioContext, out: AudioNode, t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, peak: number, attack = 0.005, q = 0.8) {
  const n = noiseSrc(c, t, attack + dur);
  const f = c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
  const g = c.createGain();
  env(g, t, peak, attack, dur);
  n.connect(f).connect(g).connect(out);
}

function run(delay: number, fn: (c: AudioContext, t: number) => void) {
  if (!enabled()) return;
  const c = ac();
  if (!c || !master) return;
  fn(c, c.currentTime + Math.max(0, delay));
}

export const sfx = {
  /** Naval gun firing: sharp crack plus a deep rolling boom. distance 0 = close. */
  gun(delay = 0, distance = 0, pan = 0) {
    run(delay, (c, t) => {
      const near = 1 - Math.min(1, distance);
      const o = dest(c, 0.25 + distance * 0.4, pan);
      filtered(c, o, t, 0.18, 'highpass', 2400, 600, 0.5 * near + 0.05, 0.002);
      filtered(c, o, t, 1.6 + distance, 'lowpass', 900 - distance * 500, 60, 0.9, 0.006, 0.7);
      tone(c, o, t, 'sine', 70, 28, 0.9 + distance * 0.6, 0.7, 0.004);
    });
  },
  /** Incoming shell: falling whistle. */
  whistle(delay = 0, dur = 1.4, pan = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.15, pan);
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2100, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + dur);
      const vib = c.createOscillator();
      vib.frequency.value = 7;
      const vg = c.createGain();
      vg.gain.value = 18;
      vib.connect(vg).connect(osc.frequency);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + dur * 0.85);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(o);
      osc.start(t); vib.start(t);
      osc.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
      filtered(c, o, t, dur, 'bandpass', 3000, 1200, 0.05, dur * 0.8, 3);
    });
  },
  /** Shell into open water: thump, roaring column, then falling spray. */
  splash(delay = 0, size = 1, pan = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.3, pan);
      tone(c, o, t, 'sine', 110, 40, 0.35, 0.6 * size, 0.003);
      filtered(c, o, t, 0.9, 'bandpass', 1400, 380, 0.6 * size, 0.01, 0.6);
      filtered(c, o, t + 0.15, 2.4, 'lowpass', 4000, 700, 0.28 * size, 0.4, 0.5);
      for (let i = 0; i < 14; i++) tone(c, o, t + 0.6 + Math.random() * 1.6, 'sine', 1800 + Math.random() * 2400, 900, 0.05, 0.02);
    });
  },
  /** Shell strikes armour: metallic clang and a hard blast. */
  impact(delay = 0, pan = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.35, pan);
      tone(c, o, t, 'triangle', 420, 180, 0.4, 0.25, 0.001);
      tone(c, o, t, 'square', 1250, 700, 0.12, 0.08, 0.001);
      filtered(c, o, t, 0.25, 'highpass', 3000, 900, 0.6, 0.001);
    });
  },
  /** Explosion: blast, low roll and crackle. big = magazine detonation. */
  explosion(delay = 0, big = false, pan = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.45, pan);
      const s = big ? 1.4 : 1;
      filtered(c, o, t, 2.4 * s, 'lowpass', 2600, 50, 1.0, 0.004, 0.6);
      tone(c, o, t, 'sine', 90, 22, 1.6 * s, 0.9, 0.004);
      tone(c, o, t + 0.05, 'sawtooth', 55, 25, 1.0 * s, 0.25, 0.02);
      for (let i = 0; i < (big ? 40 : 22); i++) {
        const at = t + 0.1 + Math.random() * 2.2 * s;
        filtered(c, o, at, 0.03 + Math.random() * 0.05, 'highpass', 2500 + Math.random() * 3000, 1200, 0.08 + Math.random() * 0.12, 0.001);
      }
    });
  },
  /** Burning fire: crackle and roar for `dur` seconds. */
  fire(delay = 0, dur = 3, level = 0.5) {
    run(delay, (c, t) => {
      const o = dest(c, 0.2);
      filtered(c, o, t, dur, 'lowpass', 500, 300, 0.12 * level, 0.6, 0.5);
      const n = Math.floor(dur * 18 * level);
      for (let i = 0; i < n; i++) filtered(c, o, t + Math.random() * dur, 0.02, 'highpass', 3000 + Math.random() * 3000, 1500, 0.05 + Math.random() * 0.08 * level, 0.001);
    });
  },
  /** Hull groaning and tearing as a ship goes down. */
  groan(delay = 0, dur = 4) {
    run(delay, (c, t) => {
      const o = dest(c, 0.5);
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(48, t);
      osc.frequency.linearRampToValueAtTime(70, t + dur * 0.3);
      osc.frequency.linearRampToValueAtTime(36, t + dur);
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 260;
      f.Q.value = 6;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(f).connect(g).connect(o);
      osc.start(t);
      osc.stop(t + dur + 0.1);
      filtered(c, o, t + dur * 0.35, 1.2, 'bandpass', 900, 200, 0.25, 0.05, 2); // tearing metal
    });
  },
  /** Bubbles and rushing water. */
  bubbles(delay = 0, dur = 3) {
    run(delay, (c, t) => {
      const o = dest(c, 0.2);
      filtered(c, o, t, dur, 'lowpass', 700, 200, 0.25, 0.3);
      for (let i = 0; i < dur * 14; i++) tone(c, o, t + Math.random() * dur, 'sine', 200 + Math.random() * 500, 700 + Math.random() * 600, 0.06, 0.05);
    });
  },
  klaxon(delay = 0, times = 3) {
    run(delay, (c, t) => {
      const o = dest(c, 0.25);
      for (let i = 0; i < times; i++) {
        const at = t + i * 0.7;
        const osc = c.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(330, at);
        osc.frequency.linearRampToValueAtTime(260, at + 0.5);
        const f = c.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1400;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.12, at + 0.05);
        g.gain.setValueAtTime(0.12, at + 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
        osc.connect(f).connect(g).connect(o);
        osc.start(at);
        osc.stop(at + 0.6);
      }
    });
  },
  /** Sonar ping with a long underwater tail. */
  sonar(delay = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.8);
      tone(c, o, t, 'sine', 1180, 1150, 1.6, 0.22, 0.005);
      tone(c, o, t + 0.9, 'sine', 1150, 1120, 1.0, 0.05, 0.005);
    });
  },
  radar(delay = 0) {
    run(delay, (c, t) => tone(c, dest(c, 0.1), t, 'sine', 980, 900, 0.09, 0.06, 0.002));
  },
  teletype(delay = 0, chars = 18) {
    run(delay, (c, t) => {
      const o = dest(c, 0.05);
      for (let i = 0; i < chars; i++) filtered(c, o, t + i * 0.045 + Math.random() * 0.02, 0.025, 'bandpass', 2600, 1800, 0.08, 0.001, 4);
    });
  },
  /** Wooden block set down on the chart. */
  clack(delay = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.08);
      filtered(c, o, t, 0.06, 'bandpass', 1900, 1200, 0.35, 0.001, 5);
      tone(c, o, t, 'sine', 240, 160, 0.08, 0.15, 0.001);
    });
  },
  click(delay = 0) {
    run(delay, (c, t) => filtered(c, dest(c, 0), t, 0.03, 'bandpass', 3200, 2400, 0.12, 0.001, 6));
  },
  /** Propeller aircraft passing overhead (left to right). */
  plane(delay = 0, dur = 4) {
    run(delay, (c, t) => {
      const panner = (c as any).createStereoPanner ? c.createStereoPanner() : null;
      const o = dest(c, 0.25);
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(92, t);
      osc.frequency.linearRampToValueAtTime(108, t + dur * 0.45);
      osc.frequency.linearRampToValueAtTime(80, t + dur);
      const am = c.createOscillator();
      am.frequency.value = 24;
      const amg = c.createGain();
      amg.gain.value = 0.4;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 700;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + dur * 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      am.connect(amg).connect(g.gain);
      if (panner) {
        panner.pan.setValueAtTime(-0.9, t);
        panner.pan.linearRampToValueAtTime(0.9, t + dur);
        osc.connect(f).connect(g).connect(panner).connect(o);
      } else osc.connect(f).connect(g).connect(o);
      osc.start(t); am.start(t);
      osc.stop(t + dur + 0.1); am.stop(t + dur + 0.1);
    });
  },
  /** Sea and wind bed for cinematics. */
  sea(delay = 0, dur = 5) {
    run(delay, (c, t) => {
      const o = dest(c, 0);
      const n = noiseSrc(c, t, dur);
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 520;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.1, t + 0.8);
      g.gain.setValueAtTime(0.1, t + dur - 0.8);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.18;
      const lg = c.createGain();
      lg.gain.value = 260;
      lfo.connect(lg).connect(f.frequency);
      n.connect(f).connect(g).connect(o);
      lfo.start(t);
      lfo.stop(t + dur + 0.1);
    });
  },
  /** Bugle call. */
  victory(delay = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.5);
      const notes: [number, number, number][] = [[392, 0, 0.18], [523, 0.2, 0.18], [659, 0.4, 0.18], [784, 0.6, 0.5], [659, 1.15, 0.18], [784, 1.35, 1.1]];
      for (const [f, at, d] of notes) {
        const osc = c.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(800, t + at);
        lp.frequency.linearRampToValueAtTime(2400, t + at + 0.06);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t + at);
        g.gain.exponentialRampToValueAtTime(0.16, t + at + 0.04);
        g.gain.setValueAtTime(0.14, t + at + d * 0.8);
        g.gain.exponentialRampToValueAtTime(0.0001, t + at + d + 0.12);
        osc.connect(lp).connect(g).connect(o);
        osc.start(t + at);
        osc.stop(t + at + d + 0.2);
      }
    });
  },
  defeat(delay = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.6);
      [[262, 0], [247, 0.5], [196, 1.0]].forEach(([f, at]) => tone(c, o, t + at, 'triangle', f, f * 0.98, 0.9, 0.14, 0.05));
    });
  },
  notify(delay = 0) {
    run(delay, (c, t) => {
      const o = dest(c, 0.2);
      tone(c, o, t, 'sine', 880, 880, 0.12, 0.1);
      tone(c, o, t + 0.13, 'sine', 1320, 1320, 0.16, 0.08);
    });
  },
  error(delay = 0) {
    run(delay, (c, t) => tone(c, dest(c, 0), t, 'square', 180, 140, 0.18, 0.06));
  },
};
