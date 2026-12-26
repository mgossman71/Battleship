/**
 * Procedural canvas textures: nautical chart paper, carrier flight deck, teak table, riveted
 * steel. Generated once at runtime, so no image assets are shipped or licensed.
 */
import * as THREE from 'three';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, color: (r: number) => string, size = 2) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = color(Math.random());
    const s = Math.random() * size + 0.5;
    ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

function toTexture(c: HTMLCanvasElement, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, THREE.Texture>();
function cached(key: string, make: () => THREE.Texture) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key)!;
}

/** Aged nautical chart with a 10×10 grid, row/column labels, soundings and a compass rose. */
export function chartTexture(): THREE.Texture {
  return cached('chart', () => {
    const S = 1024, M = 70; // margin for labels
    const [c, ctx] = canvas(S, S);
    const g = ctx.createRadialGradient(S * 0.4, S * 0.35, 50, S / 2, S / 2, S * 0.8);
    g.addColorStop(0, '#efe4c6');
    g.addColorStop(1, '#cdb88a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    speckle(ctx, S, S, 9000, (r) => `rgba(${90 + r * 60},${70 + r * 40},${30},${0.05 + r * 0.08})`, 2);
    // water stains
    for (let i = 0; i < 7; i++) {
      const x = Math.random() * S, y = Math.random() * S, r = 40 + Math.random() * 140;
      const sg = ctx.createRadialGradient(x, y, r * 0.6, x, y, r);
      sg.addColorStop(0, 'rgba(120,90,40,0)');
      sg.addColorStop(0.92, 'rgba(120,90,40,0.12)');
      sg.addColorStop(1, 'rgba(120,90,40,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    const cell = (S - M * 2) / 10;
    // light sea tint inside the grid
    ctx.fillStyle = 'rgba(70,110,130,0.10)';
    ctx.fillRect(M, M, cell * 10, cell * 10);
    // depth contours
    ctx.strokeStyle = 'rgba(60,90,110,0.22)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      const cx = S * (0.2 + Math.random() * 0.6), cy = S * (0.2 + Math.random() * 0.6), r0 = 60 + Math.random() * 120;
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.1) {
        const r = r0 * (1 + 0.25 * Math.sin(a * 3 + k) + 0.1 * Math.sin(a * 7));
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // soundings
    ctx.fillStyle = 'rgba(50,70,90,0.35)';
    ctx.font = 'italic 15px Georgia, serif';
    for (let i = 0; i < 70; i++) ctx.fillText(String(8 + Math.floor(Math.random() * 90)), M + Math.random() * cell * 9.6, M + 14 + Math.random() * cell * 9.6);
    // grid
    ctx.strokeStyle = 'rgba(40,55,70,0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      ctx.beginPath(); ctx.moveTo(M + i * cell, M); ctx.lineTo(M + i * cell, M + cell * 10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(M, M + i * cell); ctx.lineTo(M + cell * 10, M + i * cell); ctx.stroke();
    }
    ctx.lineWidth = 5;
    ctx.strokeRect(M - 8, M - 8, cell * 10 + 16, cell * 10 + 16);
    // labels
    ctx.fillStyle = '#3b3020';
    ctx.font = 'bold 30px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 10; i++) {
      ctx.fillText(String(i + 1), M + cell * (i + 0.5), M / 2 - 4);
      ctx.fillText('ABCDEFGHIJ'[i], M / 2 - 4, M + cell * (i + 0.5));
    }
    // compass rose (lower right, under the grid)
    const rx = M + cell * 8.2, ry = M + cell * 8.2;
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#6b4a1e';
    ctx.fillStyle = '#6b4a1e';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(rx, ry, 90, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(rx, ry, 70, 0, Math.PI * 2); ctx.stroke();
    for (let k = 0; k < 4; k++) {
      ctx.save(); ctx.translate(rx, ry); ctx.rotate((k * Math.PI) / 2);
      ctx.beginPath(); ctx.moveTo(0, -95); ctx.lineTo(12, 0); ctx.lineTo(0, 10); ctx.lineTo(-12, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.font = 'bold 22px Georgia, serif';
    ctx.fillText('N', rx, ry - 108);
    ctx.globalAlpha = 1;
    // title cartouche
    ctx.fillStyle = 'rgba(60,40,20,0.6)';
    ctx.font = 'italic 18px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText('Operational Plot · Sector 7 · Secret', S - 30, S - 22);
    return toTexture(c);
  });
}

/** UV rect of the 10×10 grid inside the chart texture (for mapping cells onto the chart mesh). */
export const CHART_GRID = { margin: 70 / 1024 };

/** Carrier flight deck: dark planks, white centre line, edge stripes, deck number. */
export function deckTexture(): THREE.Texture {
  return cached('deck', () => {
    const [c, ctx] = canvas(1024, 256);
    ctx.fillStyle = '#3b3a35';
    ctx.fillRect(0, 0, 1024, 256);
    for (let y = 0; y < 256; y += 8) {
      ctx.fillStyle = `rgba(${40 + Math.random() * 25},${40 + Math.random() * 20},${34},0.6)`;
      ctx.fillRect(0, y, 1024, 7);
    }
    speckle(ctx, 1024, 256, 5000, (r) => `rgba(0,0,0,${0.1 + r * 0.2})`, 2);
    ctx.fillStyle = 'rgba(230,226,210,0.85)';
    for (let x = 30; x < 1000; x += 60) ctx.fillRect(x, 124, 34, 8);
    ctx.fillRect(0, 8, 1024, 5);
    ctx.fillRect(0, 243, 1024, 5);
    ctx.font = 'bold 90px Impact, sans-serif';
    ctx.save(); ctx.translate(150, 128); ctx.rotate(Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('17', 0, 0);
    ctx.restore();
    return toTexture(c);
  });
}

/** Dark teak table top. */
export function woodTexture(): THREE.Texture {
  return cached('wood', () => {
    const [c, ctx] = canvas(1024, 1024);
    ctx.fillStyle = '#3a2414';
    ctx.fillRect(0, 0, 1024, 1024);
    for (let p = 0; p < 8; p++) {
      const y0 = p * 128;
      ctx.fillStyle = `rgba(${60 + Math.random() * 25},${36 + Math.random() * 14},${18},0.55)`;
      ctx.fillRect(0, y0, 1024, 126);
      for (let i = 0; i < 40; i++) {
        ctx.strokeStyle = `rgba(${20 + Math.random() * 30},${12},${6},${0.15 + Math.random() * 0.25})`;
        ctx.lineWidth = 0.5 + Math.random() * 2;
        ctx.beginPath();
        const y = y0 + Math.random() * 126, ph = Math.random() * 10, amp = 2 + Math.random() * 4;
        for (let x = 0; x <= 1024; x += 16) ctx.lineTo(x, y + Math.sin(x / 90 + ph) * amp);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, y0 + 126, 1024, 2);
    }
    return toTexture(c, true, true);
  });
}

/** Riveted steel bulkhead panels. */
export function steelTexture(): THREE.Texture {
  return cached('steel', () => {
    const [c, ctx] = canvas(512, 512);
    ctx.fillStyle = '#2a333a';
    ctx.fillRect(0, 0, 512, 512);
    speckle(ctx, 512, 512, 7000, (r) => `rgba(${r > 0.5 ? 255 : 0},${r > 0.5 ? 255 : 0},${r > 0.5 ? 255 : 0},${0.02 + r * 0.03})`, 2);
    for (let i = 0; i < 25; i++) {
      const x = Math.random() * 512;
      const g = ctx.createLinearGradient(x, 0, x + 6, 0);
      g.addColorStop(0, 'rgba(110,60,30,0)');
      g.addColorStop(0.5, 'rgba(110,60,30,0.18)');
      g.addColorStop(1, 'rgba(110,60,30,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, Math.random() * 256, 6, 80 + Math.random() * 200);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 509, 509);
    ctx.beginPath(); ctx.moveTo(0, 256); ctx.lineTo(512, 256); ctx.stroke();
    for (let k = 0; k < 2; k++) for (let i = 10; i < 512; i += 28) {
      for (const y of [10 + k * 256, 246 + k * 256]) {
        const g = ctx.createRadialGradient(i - 1, y - 1, 0, i, y, 4);
        g.addColorStop(0, '#8b979e');
        g.addColorStop(1, '#1c2328');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(i, y, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    return toTexture(c, true, true);
  });
}

/** Painted wall clock face. */
export function clockTexture(): THREE.Texture {
  return cached('clock', () => {
    const [c, ctx] = canvas(256, 256);
    ctx.fillStyle = '#e9e1c9';
    ctx.beginPath(); ctx.arc(128, 128, 126, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#222';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let h = 1; h <= 24; h++) {
      const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
      if (h % 2 === 0) ctx.fillText(String(h).padStart(2, '0'), 128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98);
      ctx.fillRect(128 + Math.cos(a) * 116 - 2, 128 + Math.sin(a) * 116 - 2, 4, 4);
    }
    return toTexture(c);
  });
}
