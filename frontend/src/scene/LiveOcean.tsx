import { useEffect, useRef } from 'react';
import { CinematicEngine } from '../cinematics/engine';
import type { ShipType } from '../lib/types';

/** The lobby backdrop: a warship riding the swell at dusk, rendered by the cinematic engine. */
export default function LiveOcean() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    let engine: CinematicEngine;
    try {
      engine = new CinematicEngine(canvas, 'low');
    } catch {
      return;
    }
    engine.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
    const fit = () => engine.resize(window.innerWidth, window.innerHeight);
    fit();
    window.addEventListener('resize', fit);
    const types: ShipType[] = ['battleship', 'carrier', 'cruiser', 'destroyer'];
    engine.ambient(types[Math.floor(Math.random() * types.length)]);
    // Pause when the tab is hidden.
    const onVis = () => (document.hidden ? engine.stop() : engine.ambient());
    document.addEventListener('visibilitychange', onVis);
    canvas.style.opacity = '0';
    requestAnimationFrame(() => { canvas.style.transition = 'opacity 2s ease'; canvas.style.opacity = '1'; });
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', fit);
      engine.dispose();
    };
  }, []);
  return <canvas ref={ref} />;
}
