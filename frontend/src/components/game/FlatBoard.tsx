import { useMemo } from 'react';
import type { Cell, Placement, ShotMark, SunkShip, ShipType } from '../../lib/types';
import { GRID, ROWS, idx, shipCells, SHIP_LENGTH } from '../../lib/grid';

export type Intel =
  | { kind: 'recon'; x: number; y: number; count: number }
  | { kind: 'sonar'; axis: 'row' | 'col'; index: number; found: boolean };

export interface BoardProps {
  variant: 'own' | 'enemy';
  marks: ShotMark[];
  fleet?: Placement[];
  sunk?: SunkShip[];
  ghost?: { p: Placement; valid: boolean } | null;
  highlight?: Cell[];
  targets?: Cell[];
  intel?: Intel[];
  flash?: { cells: Cell[]; seq: number } | null;
  interactive?: boolean;
  onCell?: (x: number, y: number) => void;
  onHover?: (c: Cell | null) => void;
  onContext?: () => void;
  /** 0..1 per cell (null = none): shot-order heat map for replays. */
  heat?: (number | null)[];
}

/** Top-down ship silhouette in a w×h box (horizontal; rotated by the caller). */
function Silhouette({ type, len, tone }: { type: ShipType; len: number; tone: 'paint' | 'ghost-ok' | 'ghost-bad' | 'phosphor' | 'reveal' }) {
  const W = len * 100, H = 100;
  const fill = tone === 'paint' ? '#5f6d74' : tone === 'ghost-ok' ? 'rgba(92,255,157,0.35)' : tone === 'ghost-bad' ? 'rgba(224,83,63,0.45)' : tone === 'reveal' ? 'rgba(201,162,74,0.35)' : 'rgba(92,255,157,0.12)';
  const stroke = tone === 'paint' ? '#2b3439' : tone === 'phosphor' ? '#5cff9d' : tone === 'reveal' ? '#e6c777' : tone === 'ghost-bad' ? '#e0533f' : '#5cff9d';
  const sub = type === 'submarine';
  const hull = sub
    ? `M14 50 C14 28 40 24 70 24 L${W - 70} 24 C${W - 30} 24 ${W - 10} 38 ${W - 8} 50 C${W - 10} 62 ${W - 30} 76 ${W - 70} 76 L70 76 C40 76 14 72 14 50Z`
    : `M10 32 Q10 20 30 20 L${W - 110} 20 Q${W - 40} 22 ${W - 6} 50 Q${W - 40} 78 ${W - 110} 80 L30 80 Q10 80 10 68Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full overflow-visible" preserveAspectRatio="none">
      <path d={hull} fill={fill} stroke={stroke} strokeWidth={tone === 'paint' ? 4 : 5} vectorEffect="non-scaling-stroke" />
      {tone === 'paint' && (
        <g fill="#3e4a50" stroke="#2b3439" strokeWidth="2">
          {type === 'carrier' && <><rect x="20" y="16" width={W - 120} height="68" rx="6" fill="#4a565c" /><path d={`M30 50 H${W - 130}`} stroke="#e7e3d7" strokeDasharray="14 10" strokeWidth="3" /><rect x={W * 0.55} y="10" width="60" height="20" rx="3" fill="#6f7d85" /></>}
          {type === 'battleship' && <><circle cx={W - 150} cy="50" r="15" /><circle cx={W - 210} cy="50" r="15" /><circle cx="70" cy="50" r="15" /><rect x={W * 0.38} y="34" width={W * 0.22} height="32" rx="4" fill="#6f7d85" /></>}
          {type === 'cruiser' && <><circle cx={W - 120} cy="50" r="13" /><circle cx="60" cy="50" r="13" /><rect x={W * 0.36} y="36" width={W * 0.26} height="28" rx="4" fill="#6f7d85" /></>}
          {type === 'destroyer' && <><circle cx={W - 90} cy="50" r="11" /><rect x={W * 0.32} y="38" width={W * 0.3} height="24" rx="4" fill="#6f7d85" /></>}
          {type === 'submarine' && <rect x={W * 0.42} y="38" width={W * 0.16} height="24" rx="10" fill="#6f7d85" />}
        </g>
      )}
    </svg>
  );
}

function ShipLayer({ p, tone }: { p: Placement; tone: 'paint' | 'ghost-ok' | 'ghost-bad' | 'phosphor' | 'reveal' }) {
  const len = SHIP_LENGTH[p.type];
  const pct = 100 / GRID;
  const style: React.CSSProperties = p.dir === 'h'
    ? { left: `${p.x * pct}%`, top: `${p.y * pct}%`, width: `${len * pct}%`, height: `${pct}%` }
    : { left: `${p.x * pct}%`, top: `${p.y * pct}%`, width: `${pct}%`, height: `${len * pct}%` };
  return (
    <div className="absolute pointer-events-none p-[3%]" style={style}>
      <div className="w-full h-full" style={p.dir === 'v' ? { transform: 'rotate(90deg) translateY(-100%)', transformOrigin: 'top left', width: `${len * 100}%`, height: `${100 / len}%` } : undefined}>
        {/* For vertical ships the silhouette is drawn horizontally and rotated; bow points down/right. */}
        <Silhouette type={p.type} len={len} tone={tone} />
      </div>
    </div>
  );
}

export function FlatBoard(props: BoardProps) {
  const { variant, marks, fleet = [], sunk = [], ghost, highlight = [], targets = [], intel = [], flash, interactive, onCell, onHover, onContext, heat } = props;
  const enemy = variant === 'enemy';
  const hl = useMemo(() => new Set(highlight.map((c) => idx(c.x, c.y))), [highlight]);
  const tg = useMemo(() => new Set(targets.map((c) => idx(c.x, c.y))), [targets]);
  const fl = useMemo(() => new Set((flash?.cells ?? []).map((c) => idx(c.x, c.y))), [flash]);
  const sunkCells = useMemo(() => new Set(sunk.flatMap((s) => s.cells).map((c) => idx(c.x, c.y))), [sunk]);
  const pct = 100 / GRID;

  return (
    <div className="select-none">
      <div className="grid" style={{ gridTemplateColumns: '1.4em 1fr' }}>
        <div />
        <div className="grid grid-cols-10 text-center font-mono text-[11px] sm:text-[12px] pb-1" style={{ color: enemy ? '#2a8f58' : '#94742c' }}>
          {Array.from({ length: GRID }, (_, i) => <div key={i}>{i + 1}</div>)}
        </div>
        <div className="grid grid-rows-10 font-mono text-[11px] sm:text-[12px] items-center pr-1" style={{ color: enemy ? '#2a8f58' : '#94742c' }}>
          {ROWS.split('').map((r) => <div key={r}>{r}</div>)}
        </div>
        <div
          className={`relative aspect-square rounded-[4px] overflow-hidden ${enemy ? 'radar-glass border border-phosphor/30' : 'chart-paper border border-[#8a7448]'}`}
          onMouseLeave={() => onHover?.(null)}
          onContextMenu={(e) => { if (onContext) { e.preventDefault(); onContext(); } }}
        >
          {enemy && <div className="absolute inset-0 overflow-hidden pointer-events-none"><div className="radar-sweep" /></div>}
          {/* grid lines */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            {Array.from({ length: GRID + 1 }, (_, i) => (
              <g key={i} stroke={enemy ? 'rgba(92,255,157,0.22)' : 'rgba(60,80,95,0.35)'} strokeWidth={0.25}>
                <line x1={i * 10} y1={0} x2={i * 10} y2={100} />
                <line x1={0} y1={i * 10} x2={100} y2={i * 10} />
              </g>
            ))}
            {!enemy && (
              <g stroke="rgba(120,90,40,0.25)" fill="none" strokeWidth="0.3">
                <circle cx="78" cy="78" r="12" /><circle cx="78" cy="78" r="9" />
                <path d="M78 64 L80 78 L78 92 L76 78 Z M64 78 L78 76 L92 78 L78 80 Z" fill="rgba(120,90,40,0.2)" />
              </g>
            )}
            {enemy && <g stroke="rgba(92,255,157,0.15)" fill="none" strokeWidth="0.3"><circle cx="50" cy="50" r="20" /><circle cx="50" cy="50" r="40" /></g>}
          </svg>

          {/* ships */}
          {!enemy && fleet.map((p) => <ShipLayer key={p.type} p={p} tone="paint" />)}
          {enemy && fleet.filter((p) => !sunk.some((s) => s.type === p.type)).map((p) => <ShipLayer key={p.type} p={p} tone="reveal" />)}
          {enemy && sunk.map((s) => {
            const cs = [...s.cells].sort((a, b) => a.x - b.x || a.y - b.y);
            const p: Placement = { type: s.type, x: cs[0].x, y: cs[0].y, dir: cs.length > 1 && cs[1].y !== cs[0].y ? 'v' : 'h' };
            return <ShipLayer key={s.type} p={p} tone="phosphor" />;
          })}
          {ghost && <ShipLayer p={ghost.p} tone={ghost.valid ? 'ghost-ok' : 'ghost-bad'} />}

          {/* intel overlays */}
          {intel.map((it, i) =>
            it.kind === 'recon' ? (
              <div key={i} className="absolute border border-dashed border-phosphor/70 pointer-events-none flex items-start justify-end" style={{ left: `${Math.max(0, it.x - 1) * pct}%`, top: `${Math.max(0, it.y - 1) * pct}%`, width: `${(Math.min(GRID - 1, it.x + 1) - Math.max(0, it.x - 1) + 1) * pct}%`, height: `${(Math.min(GRID - 1, it.y + 1) - Math.max(0, it.y - 1) + 1) * pct}%` }}>
                <span className="font-mono text-[11px] bg-phosphor text-abyss px-1 leading-tight">{it.count}</span>
              </div>
            ) : (
              <div key={i} className={`absolute pointer-events-none ${it.found ? 'bg-phosphor/15 border-phosphor/60' : 'bg-white/[0.03] border-white/10'} border`} style={it.axis === 'row' ? { left: 0, right: 0, top: `${it.index * pct}%`, height: `${pct}%` } : { top: 0, bottom: 0, left: `${it.index * pct}%`, width: `${pct}%` }}>
                <span className={`absolute right-0.5 top-0 font-mono text-[9px] ${it.found ? 'text-phosphor' : 'text-muted'}`}>{it.found ? 'CONTACT' : 'CLEAR'}</span>
              </div>
            ),
          )}

          {/* cells */}
          <div className="absolute inset-0 grid grid-cols-10 grid-rows-10">
            {Array.from({ length: GRID * GRID }, (_, i) => {
              const x = i % GRID, y = Math.floor(i / GRID);
              const m = marks[i];
              const isHl = hl.has(i), isT = tg.has(i), isF = fl.has(i);
              return (
                <button
                  key={i}
                  type="button"
                  disabled={!interactive}
                  onClick={() => onCell?.(x, y)}
                  onMouseEnter={() => onHover?.({ x, y })}
                  className={`relative flex items-center justify-center ${interactive ? 'cursor-crosshair' : 'cursor-default'} ${isHl ? (enemy ? 'bg-phosphor/20' : 'bg-brass/25') : ''} ${isT ? 'cell-target bg-signal/20' : ''}`}
                  aria-label={`${ROWS[y]}-${x + 1}`}
                >
                  {heat && heat[i] != null && <span className="absolute inset-0" style={{ background: `hsla(${20 + 200 * (1 - heat[i]!)}, 90%, 55%, 0.45)` }} />}
                  {m === 'miss' && (enemy
                    ? <span className="w-[30%] h-[30%] rounded-full border border-phosphor/50" />
                    : <span className="w-[26%] h-[26%] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.5)] border border-[#9aa]" />)}
                  {m === 'hit' && (enemy
                    ? <span className={`w-[46%] h-[46%] rounded-full ${sunkCells.has(i) ? 'bg-phosphor/70' : 'bg-[#ff6a3d]'} shadow-[0_0_10px_3px_rgba(255,106,61,0.6)]`} />
                    : <span className="relative w-[60%] h-[60%]">
                        <span className="absolute inset-0 rounded-full bg-signal/90 border-2 border-[#5a1810]" />
                        <span className="flame absolute left-[20%] -top-[30%] w-[60%] h-[70%] rounded-[50%_50%_40%_40%] bg-gradient-to-t from-[#ff5a1f] via-[#ffb347] to-[#fff2a8] blur-[0.5px] opacity-90" />
                      </span>)}
                  {isF && <span className="absolute inset-0 animate-ping rounded-sm border-2 border-[#ffcf7a]" style={{ animationIterationCount: 2 }} />}
                  {isT && <span className="absolute inset-[18%] border-2 border-signal rounded-full"><span className="absolute left-1/2 top-[-30%] bottom-[-30%] w-px bg-signal" /><span className="absolute top-1/2 left-[-30%] right-[-30%] h-px bg-signal" /></span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export { shipCells };
