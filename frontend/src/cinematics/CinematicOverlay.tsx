import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CinematicEngine } from './engine';
import { registerPlayer, useCine } from './director';
import { captionFor, type Clip } from './clips';
import { useSettings, effectiveQuality } from '../store/settings';
import { sfx } from '../audio/sfx';

interface Caption { title: string; sub?: string; tone: 'red' | 'white' | 'brass' | 'green'; big: boolean; key: number }

const TONE: Record<Caption['tone'], string> = { red: '#ff5a43', white: '#f1ece0', brass: '#e6c777', green: '#5cff9d' };

/**
 * Full-screen newsreel overlay. Hidden until clips are played; the WebGL engine is created once
 * (and its shaders compiled) when the battle page mounts, so the first clip starts instantly.
 */
export default function CinematicOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<CinematicEngine | null>(null);
  const skipAll = useRef(false);
  const [visible, setVisible] = useState(false);
  const [caption, setCaption] = useState<Caption | null>(null);
  const [progress, setProgress] = useState<{ i: number; n: number }>({ i: 0, n: 0 });
  const quality = useSettings((s) => s.quality);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let engine: CinematicEngine;
    try {
      engine = new CinematicEngine(canvas, effectiveQuality(quality));
    } catch (e) {
      console.warn('Cinematics unavailable', e);
      return;
    }
    engineRef.current = engine;
    const fit = () => engine.resize(window.innerWidth, window.innerHeight);
    fit();
    window.addEventListener('resize', fit);
    const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300));
    idle(() => engine.prewarm());

    let key = 0;
    registerPlayer(async (clips: Clip[]) => {
      skipAll.current = false;
      setVisible(true);
      useCine.getState().set(true);
      for (let i = 0; i < clips.length; i++) {
        if (skipAll.current) break;
        const clip = clips[i];
        const mode = useSettings.getState().cinematics === 'short' ? 'short' : 'full';
        setProgress({ i, n: clips.length });
        setCaption(null);
        const p = engine.play(clip, mode);
        sfx.sea(0, engine.clipLength + 0.5);
        const c = captionFor(clip);
        const big = clip.kind === 'sink' || clip.kind === 'win' || clip.kind === 'lose';
        const k = ++key;
        const delay = clip.kind === 'win' || clip.kind === 'lose' ? 0.8 : engine.impactDelay + (big ? 2.4 : 0.35);
        const timer = setTimeout(() => setCaption({ ...c, big, key: k }), delay * 1000);
        await p;
        clearTimeout(timer);
      }
      setCaption(null);
      setVisible(false);
      useCine.getState().set(false);
    });

    return () => {
      registerPlayer(null);
      window.removeEventListener('resize', fit);
      engine.dispose();
      engineRef.current = null;
    };
  }, [quality]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { skipAll.current = true; engineRef.current?.skip(); }
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); engineRef.current?.skip(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  // Portal to <body>: animated (transformed) page wrappers would otherwise trap a fixed overlay.
  return createPortal(
    <div className="cine-root cine-bars" style={{ display: visible ? 'block' : 'none' }} onClick={() => engineRef.current?.skip()}>
      <canvas ref={canvasRef} />
      {caption && (
        <div key={caption.key} className="absolute inset-x-0 z-10 flex flex-col items-center pointer-events-none" style={{ bottom: caption.big ? '62%' : '14%' }}>
          {caption.big ? (
            <div className="cine-title stamp-box animate-stamp text-[9vw] sm:text-[5vw] leading-none" style={{ color: TONE[caption.tone] }}>{caption.title}</div>
          ) : (
            <div className="cine-title animate-fade-up text-[8vw] sm:text-[4.2vw] leading-none" style={{ color: TONE[caption.tone] }}>{caption.title}</div>
          )}
          {caption.sub && <div className="font-type text-[4vw] sm:text-[1.6vw] text-[#e9e1c9] mt-3 animate-fade-up tracking-wide drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" style={{ animationDelay: '0.25s' }}>{caption.sub}</div>}
        </div>
      )}
      <div className="absolute z-10 right-4 sm:right-8 flex items-center gap-3 text-[12px] uppercase tracking-[0.25em] text-white/55" style={{ bottom: 'calc(9vh + 10px)' }}>
        {progress.n > 1 && <span className="font-mono">{progress.i + 1}/{progress.n}</span>}
        <span>Click to skip</span>
        <button className="pointer-events-auto border border-white/30 rounded px-2 py-0.5 hover:bg-white/10" onClick={(e) => { e.stopPropagation(); skipAll.current = true; engineRef.current?.skip(); }}>Skip all</button>
      </div>
      <div className="absolute z-10 left-4 sm:left-8 font-type text-[12px] text-white/45 tracking-[0.2em]" style={{ top: 'calc(9vh + 10px)' }}>PACIFIC FLEET NEWSREEL</div>
    </div>,
    document.body,
  );
}
