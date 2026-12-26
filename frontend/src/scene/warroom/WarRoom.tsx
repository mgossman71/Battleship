/**
 * The 3D plotting room: a teak chart table under green-shaded lamps. Your waters are a paper
 * chart with painted fleet miniatures, hit pins and small fires; the enemy's waters are a
 * radar repeater set into the table. The same board props drive the flat view.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { BoardsProps } from '../../pages/Game';
import type { BoardProps } from '../../components/game/FlatBoard';
import type { Placement } from '../../lib/types';
import { GRID, idx, shipCells, SHIP_LENGTH } from '../../lib/grid';
import { chartTexture, woodTexture, steelTexture, clockTexture, CHART_GRID } from '../textures';
import { buildShip, CELL_LEN, type ShipModel } from '../ships/buildShip';
import { FX } from '../fx/effects';
import { makeRadarMaterial } from './RadarScope';
import { useCine } from '../../cinematics/director';
import { useSettings, effectiveQuality } from '../../store/settings';

const BOARD = 8.6; // chart & scope size (world units)
const TABLE_Y = 0;
const CHART_X = -5.1;
const SCOPE_X = 5.1;
const cellSize = (BOARD * (1 - 2 * CHART_GRID.margin)) / GRID;

/** Centre of a chart cell in chart-local XZ. */
function chartCell(x: number, y: number) {
  const g = BOARD * (1 - 2 * CHART_GRID.margin);
  return new THREE.Vector3(-g / 2 + (x + 0.5) * (g / GRID), 0, -g / 2 + (y + 0.5) * (g / GRID));
}

export default function WarRoom(props: BoardsProps) {
  const visible = useCine((s) => s.visible);
  const quality = effectiveQuality(useSettings((s) => s.quality));
  return (
    <Canvas
      shadows={quality !== 'low'}
      dpr={[1, quality === 'high' ? 1.75 : 1.25]}
      frameloop={visible ? 'never' : 'always'}
      camera={{ fov: 38, position: [0, 13, 13], near: 0.1, far: 200 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05, outputColorSpace: THREE.SRGBColorSpace }}
      onCreated={({ gl }) => { gl.shadowMap.type = THREE.PCFSoftShadowMap; }}
    >
      <Room quality={quality} />
      <CameraRig focus={props.focus} phase={props.phase} />
      <Chart board={props.own} quality={quality} />
      <Scope board={props.enemy} phase={props.phase} />
      <BattleLamp active={props.focus === 'enemy' && props.phase === 'battle'} />
    </Canvas>
  );
}

function CameraRig({ focus, phase }: { focus: BoardsProps['focus']; phase: BoardsProps['phase'] }) {
  const { camera, size } = useThree();
  const mouse = useRef(new THREE.Vector2());
  useEffect(() => {
    const onMove = (e: PointerEvent) => mouse.current.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, []);
  const target = useRef(new THREE.Vector3());
  const pos = useRef(new THREE.Vector3(0, 14, 14));
  useFrame((_, dt) => {
    const narrow = size.width / size.height < 1.3;
    let tx = 0, tz = 0.6, dist = narrow ? 24 : 17, h = narrow ? 21 : 15;
    if (phase === 'placement') { tx = CHART_X * 0.75; dist -= 3.5; h -= 3; }
    else if (focus === 'own') { tx = CHART_X * 0.3; }
    else if (focus === 'enemy') { tx = SCOPE_X * 0.3; }
    target.current.lerp(new THREE.Vector3(tx, 0, tz), 1 - Math.pow(0.04, dt));
    const desired = new THREE.Vector3(target.current.x + mouse.current.x * 0.6, h - mouse.current.y * 0.4, target.current.z + dist * 0.62);
    pos.current.lerp(desired, 1 - Math.pow(0.05, dt));
    camera.position.copy(pos.current);
    camera.lookAt(target.current.x, 0, target.current.z - 0.4);
  });
  return null;
}

function Room({ quality }: { quality: 'high' | 'medium' | 'low' }) {
  const wood = useMemo(() => { const t = woodTexture().clone(); t.repeat.set(2, 1); t.needsUpdate = true; return t; }, []);
  const steel = useMemo(() => { const t = steelTexture().clone(); t.repeat.set(6, 2); t.needsUpdate = true; return t; }, []);
  const floorSteel = useMemo(() => { const t = steelTexture().clone(); t.repeat.set(8, 8); t.needsUpdate = true; return t; }, []);
  const clock = useMemo(() => clockTexture(), []);
  const hourHand = useRef<THREE.Mesh>(null);
  const minHand = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const d = new Date();
    const h = (d.getHours() + d.getMinutes() / 60) / 24;
    const m = (d.getMinutes() + d.getSeconds() / 60) / 60;
    if (hourHand.current) hourHand.current.rotation.z = -h * Math.PI * 2;
    if (minHand.current) minHand.current.rotation.z = -m * Math.PI * 2;
  });
  const shadow = quality !== 'low';
  return (
    <group>
      <color attach="background" args={['#05080a']} />
      <fog attach="fog" args={['#05080a', 22, 48]} />
      <hemisphereLight args={['#7d93a8', '#2a1c10', 0.9]} />
      <ambientLight intensity={0.15} />
      {/* table */}
      <mesh position={[0, TABLE_Y - 0.35, 0.3]} receiveShadow castShadow>
        <boxGeometry args={[23.5, 0.7, 12.4]} />
        <meshStandardMaterial map={wood} roughness={0.55} metalness={0.05} color="#9a7a5a" />
      </mesh>
      {/* brass rail */}
      {[[-11.8, 0], [11.8, 0]].map(([x], i) => (
        <mesh key={i} position={[x, TABLE_Y + 0.06, 0.3]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.09, 12.4, 12]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.9} roughness={0.3} />
        </mesh>
      ))}
      {[[-6.2], [6.6]].map(([z], i) => (
        <mesh key={i} position={[0, TABLE_Y + 0.06, z]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.09, 0.09, 23.6, 12]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.9} roughness={0.3} />
        </mesh>
      ))}
      {/* floor + walls */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial map={floorSteel} roughness={0.8} metalness={0.3} color="#566068" />
      </mesh>
      <mesh position={[0, 4, -12]} receiveShadow>
        <planeGeometry args={[60, 18]} />
        <meshStandardMaterial map={steel} roughness={0.7} metalness={0.35} color="#7d8a92" />
      </mesh>
      {/* overhead pipes */}
      {[-1, 0, 1].map((k) => (
        <mesh key={k} position={[0, 10.5 + k * 0.4, -11.2 + k * 0.6]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.18, 0.18, 60, 12]} />
          <meshStandardMaterial color={k === 0 ? '#6b2a22' : '#39434a'} roughness={0.6} metalness={0.5} />
        </mesh>
      ))}
      {/* wall clock (24h) */}
      <group position={[-7, 7, -11.9]}>
        <mesh>
          <cylinderGeometry args={[1.25, 1.25, 0.15, 40]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.9} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0, 0.08]} rotation={[0, 0, 0]}>
          <circleGeometry args={[1.1, 40]} />
          <meshStandardMaterial map={clock} roughness={0.8} />
        </mesh>
        <mesh ref={hourHand} position={[0, 0, 0.1]}>
          <boxGeometry args={[0.07, 0.6, 0.02]} />
          <meshStandardMaterial color="#111" />
        </mesh>
        <mesh ref={minHand} position={[0, 0, 0.11]}>
          <boxGeometry args={[0.04, 0.9, 0.02]} />
          <meshStandardMaterial color="#111" />
        </mesh>
      </group>
      {/* status board on the wall */}
      <mesh position={[6.5, 7, -11.9]}>
        <planeGeometry args={[6, 3]} />
        <meshStandardMaterial color="#1b2a22" roughness={0.9} />
      </mesh>
      {/* props: brass dividers, parallel rule, mug */}
      <group position={[0, TABLE_Y, 5.3]}>
        <mesh position={[-1.2, 0.03, 0]} rotation={[0, 0.3, 0]} castShadow>
          <boxGeometry args={[3.2, 0.05, 0.5]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.9} roughness={0.25} />
        </mesh>
        <mesh position={[1.6, 0.35, -0.2]} castShadow>
          <cylinderGeometry args={[0.32, 0.28, 0.7, 20]} />
          <meshStandardMaterial color="#d8d4c8" roughness={0.4} />
        </mesh>
        <mesh position={[1.6, 0.66, -0.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.29, 20]} />
          <meshStandardMaterial color="#2a1608" roughness={0.2} />
        </mesh>
      </group>
      <Lamp x={CHART_X} shadow={shadow} />
      <Lamp x={SCOPE_X} shadow={shadow} />
    </group>
  );
}

function Lamp({ x, shadow }: { x: number; shadow: boolean }) {
  const light = useRef<THREE.SpotLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  // The target is a child of the lamp group, so its position is relative to the lamp.
  useEffect(() => { target.position.set(0, -8.2, -0.2); if (light.current) light.current.target = target; }, [x]);
  useFrame(({ clock }) => {
    if (light.current) light.current.intensity = 210 + Math.sin(clock.elapsedTime * 1.7 + x) * 6;
  });
  return (
    <group position={[x, 8.2, 0.4]}>
      <primitive object={target} />
      <mesh position={[0, 3, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 6, 6]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      <mesh castShadow>
        <coneGeometry args={[1.5, 1.0, 32, 1, true]} />
        <meshStandardMaterial color="#1f5a3a" side={THREE.DoubleSide} roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, -0.25, 0]}>
        <sphereGeometry args={[0.3, 16, 12]} />
        <meshBasicMaterial color="#fff2c8" />
      </mesh>
      <spotLight ref={light} position={[0, -0.3, 0]} angle={0.72} penumbra={0.6} distance={30} decay={1.6} color="#ffdca8" castShadow={shadow} shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} />
    </group>
  );
}

/** Red "battle stations" lamp on the bulkhead: pulses on your turn. */
function BattleLamp({ active }: { active: boolean }) {
  const l = useRef<THREE.PointLight>(null);
  const m = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const v = active ? 0.5 + 0.5 * Math.sin(clock.elapsedTime * 5) : 0.05;
    if (l.current) l.current.intensity = v * 12;
    if (m.current) m.current.color.setRGB(0.25 + v * 1.4, 0.03 + v * 0.1, 0.02);
  });
  return (
    <group position={[11, 6, -11.6]}>
      <mesh>
        <sphereGeometry args={[0.35, 16, 12]} />
        <meshBasicMaterial ref={m} color="#400" />
      </mesh>
      <pointLight ref={l} color="#ff3020" distance={18} decay={1.5} />
    </group>
  );
}

/** Cell from a pointer event on a board plane (uv: x right, y up). */
function cellFromUv(e: ThreeEvent<PointerEvent | MouseEvent>, margin: number) {
  const uv = e.uv;
  if (!uv) return null;
  const gx = (uv.x - margin) / (1 - 2 * margin);
  const gy = (1 - uv.y - margin) / (1 - 2 * margin);
  if (gx < 0 || gy < 0 || gx >= 1 || gy >= 1) return null;
  return { x: Math.floor(gx * GRID), y: Math.floor(gy * GRID) };
}

function placementTransform(p: Placement) {
  const len = SHIP_LENGTH[p.type];
  const a = chartCell(p.x, p.y);
  const b = p.dir === 'h' ? chartCell(p.x + len - 1, p.y) : chartCell(p.x, p.y + len - 1);
  const center = a.clone().add(b).multiplyScalar(0.5);
  // Bow points at the first cell (top/left end).
  const rotY = p.dir === 'h' ? Math.PI : Math.PI / 2;
  return { center, rotY };
}

function Chart({ board, quality }: { board: BoardProps; quality: 'high' | 'medium' | 'low' }) {
  const tex = useMemo(() => chartTexture(), []);
  const group = useRef<THREE.Group>(null);
  const { scene } = useThree();
  const fx = useMemo(() => new FX(scene, quality === 'high' ? 'medium' : 'low'), [scene]);
  useEffect(() => () => fx.dispose(), [fx]);
  useFrame(({ clock }, dt) => fx.update(clock.elapsedTime, dt));

  // Miniatures: rebuilt when the fleet layout changes.
  const models = useRef(new Map<string, ShipModel>());
  const fleetKey = (board.fleet ?? []).map((p) => `${p.type}${p.x}${p.y}${p.dir}`).join('|');
  useEffect(() => {
    const g = group.current!;
    const keep = new Set<string>();
    for (const p of board.fleet ?? []) {
      const key = `${p.type}${p.x}${p.y}${p.dir}`;
      keep.add(key);
      if (models.current.has(key)) continue;
      const m = buildShip(p.type, { detail: 'mini' });
      const s = cellSize / CELL_LEN;
      m.root.scale.setScalar(s * 0.96);
      const { center, rotY } = placementTransform(p);
      m.root.position.set(center.x, 0.02 + m.spec.draft * s * 0.35, center.z);
      m.root.rotation.y = rotY;
      m.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      g.add(m.root);
      models.current.set(key, m);
    }
    for (const [key, m] of models.current) {
      if (!keep.has(key)) { g.remove(m.root); m.dispose(); models.current.delete(key); }
    }
  }, [fleetKey]);
  useEffect(() => () => { for (const m of models.current.values()) m.dispose(); }, []);

  // Scorch the miniatures where they've been hit.
  const marksKey = board.marks.map((m) => (m === 'hit' ? 'h' : m === 'miss' ? 'm' : '.')).join('');
  useEffect(() => {
    for (const p of board.fleet ?? []) {
      const m = models.current.get(`${p.type}${p.x}${p.y}${p.dir}`);
      if (!m) continue;
      m.setDamage(shipCells(p).map((c, i) => (board.marks[idx(c.x, c.y)] === 'hit' ? i : -1)).filter((i) => i >= 0));
    }
  }, [marksKey, fleetKey]);

  // Small fires on every hit square.
  const fires = useRef(new Map<number, { stop: () => void }>());
  useEffect(() => {
    const g = group.current!;
    board.marks.forEach((m, i) => {
      if (m === 'hit' && !fires.current.has(i)) {
        const c = chartCell(i % GRID, Math.floor(i / GRID));
        const world = () => g.localToWorld(c.clone().add(new THREE.Vector3(0, 0.25, 0)));
        fires.current.set(i, fx.burn(world, 0.13));
      }
    });
    for (const [i, f] of fires.current) if (board.marks[i] !== 'hit') { f.stop(); fires.current.delete(i); }
  }, [marksKey]);

  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const pins = useMemo(() => board.marks.map((m, i) => ({ m, i })).filter((p) => p.m), [marksKey]);

  return (
    <group position={[CHART_X, TABLE_Y + 0.011, 0.2]} ref={group}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow
        onPointerMove={(e) => { e.stopPropagation(); const c = cellFromUv(e, CHART_GRID.margin); setHover(c); board.onHover?.(c); }}
        onPointerOut={() => { setHover(null); board.onHover?.(null); }}
        onClick={(e) => { e.stopPropagation(); const c = cellFromUv(e, CHART_GRID.margin); if (c && board.interactive) board.onCell?.(c.x, c.y); }}
        onContextMenu={(e) => { e.nativeEvent.preventDefault(); board.onContext?.(); }}
      >
        <planeGeometry args={[BOARD, BOARD]} />
        <meshStandardMaterial map={tex} roughness={0.92} />
      </mesh>
      {/* pins */}
      {pins.map(({ m, i }) => {
        const c = chartCell(i % GRID, Math.floor(i / GRID));
        const hit = m === 'hit';
        return (
          <group key={i} position={[c.x + cellSize * 0.28, 0, c.z - cellSize * 0.28]}>
            <mesh position={[0, 0.22, 0]} castShadow>
              <cylinderGeometry args={[0.012, 0.012, 0.44, 5]} />
              <meshStandardMaterial color="#888" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.46, 0]} castShadow>
              <sphereGeometry args={[hit ? 0.09 : 0.07, 12, 10]} />
              <meshStandardMaterial color={hit ? '#d22a18' : '#f2f2ee'} roughness={0.35} emissive={hit ? '#4a0800' : '#000'} />
            </mesh>
          </group>
        );
      })}
      {/* placement ghost */}
      {board.ghost && <Ghost p={board.ghost.p} valid={board.ghost.valid} />}
      {/* hover square */}
      {board.interactive && hover && !board.ghost && (
        <mesh position={chartCell(hover.x, hover.y).add(new THREE.Vector3(0, 0.005, 0))} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[cellSize * 0.96, cellSize * 0.96]} />
          <meshBasicMaterial color="#c9a24a" transparent opacity={0.35} depthWrite={false} />
        </mesh>
      )}
      {(board.flash?.cells ?? []).map((c) => <Flash key={`${board.flash!.seq}-${c.x}-${c.y}`} pos={chartCell(c.x, c.y)} color="#ffb347" />)}
    </group>
  );
}

function Ghost({ p, valid }: { p: Placement; valid: boolean }) {
  const len = SHIP_LENGTH[p.type];
  const cells = shipCells(p).filter((c) => c.x >= 0 && c.y >= 0 && c.x < GRID && c.y < GRID);
  const model = useMemo(() => {
    const m = buildShip(p.type, { detail: 'mini' });
    const s = cellSize / CELL_LEN;
    m.root.scale.setScalar(s * 0.96);
    m.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = new THREE.MeshStandardMaterial({ color: valid ? '#7fffb0' : '#ff6a50', transparent: true, opacity: 0.55, depthWrite: false });
    });
    return m;
  }, [p.type, valid]);
  useEffect(() => () => model.dispose(), [model]);
  const { center, rotY } = placementTransform(p);
  return (
    <group>
      {cells.map((c) => (
        <mesh key={`${c.x}-${c.y}`} position={chartCell(c.x, c.y).add(new THREE.Vector3(0, 0.006, 0))} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[cellSize * 0.94, cellSize * 0.94]} />
          <meshBasicMaterial color={valid ? '#3ddc84' : '#e0533f'} transparent opacity={0.28} depthWrite={false} />
        </mesh>
      ))}
      <primitive object={model.root} position={[center.x, 0.25 + len * 0, center.z]} rotation={[0, rotY, 0]} />
    </group>
  );
}

function Flash({ pos, color }: { pos: THREE.Vector3; color: string }) {
  const m = useRef<THREE.Mesh>(null);
  const born = useRef(-1);
  useFrame(({ clock }) => {
    if (born.current < 0) born.current = clock.elapsedTime;
    const f = (clock.elapsedTime - born.current) / 1.6;
    if (!m.current) return;
    m.current.visible = f < 1;
    m.current.scale.setScalar(0.4 + f * 1.6);
    (m.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - f));
  });
  return (
    <mesh ref={m} position={pos.clone().add(new THREE.Vector3(0, 0.02, 0))} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[cellSize * 0.35, cellSize * 0.5, 32]} />
      <meshBasicMaterial color={color} transparent depthWrite={false} />
    </mesh>
  );
}

function Scope({ board, phase }: { board: BoardProps; phase: BoardsProps['phase'] }) {
  const radar = useMemo(() => makeRadarMaterial(), []);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  useFrame(({ clock }) => { radar.mat.uniforms.uTime.value = clock.elapsedTime; });

  // Bezel labels.
  const labels = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#20282e';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.fillStyle = '#c9a24a';
    ctx.font = 'bold 34px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const m = 70, cell = (1024 - 2 * m) / 10;
    for (let i = 0; i < 10; i++) {
      ctx.fillText(String(i + 1), m + cell * (i + 0.5), m / 2);
      ctx.fillText('ABCDEFGHIJ'[i], m / 2, m + cell * (i + 0.5));
    }
    ctx.clearRect(m, m, 1024 - 2 * m, 1024 - 2 * m);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);

  // Write the board state into the data textures.
  const sunkSet = useMemo(() => new Set((board.sunk ?? []).flatMap((s) => s.cells).map((c) => idx(c.x, c.y))), [board.sunk]);
  const fleetSet = useMemo(() => new Set((board.fleet ?? []).flatMap(shipCells).map((c) => idx(c.x, c.y))), [board.fleet]);
  useEffect(() => {
    const d = radar.cells.image.data as Uint8Array;
    const it = radar.intel.image.data as Uint8Array;
    const hl = new Set((board.highlight ?? []).map((c) => idx(c.x, c.y)));
    if (hover && board.interactive && !hl.size) hl.add(idx(hover.x, hover.y));
    const tg = new Set((board.targets ?? []).map((c) => idx(c.x, c.y)));
    const fl = new Set((board.flash?.cells ?? []).map((c) => idx(c.x, c.y)));
    it.fill(0);
    for (const intel of board.intel ?? []) {
      if (intel.kind === 'recon') {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = intel.x + dx, y = intel.y + dy;
          if (x >= 0 && y >= 0 && x < GRID && y < GRID) it[idx(x, y) * 4] = (intel.count + 1) * 20;
        }
      } else {
        for (let i = 0; i < GRID; i++) it[(intel.axis === 'row' ? idx(i, intel.index) : idx(intel.index, i)) * 4 + 1] = intel.found ? 255 : 100;
      }
    }
    for (let i = 0; i < GRID * GRID; i++) {
      const m = board.marks[i];
      d[i * 4] = m === 'hit' ? 255 : m === 'miss' ? 128 : 0;
      d[i * 4 + 1] = sunkSet.has(i) ? 255 : 0;
      d[i * 4 + 2] = hl.has(i) ? 255 : 0;
      d[i * 4 + 3] = tg.has(i) ? 255 : 0;
      it[i * 4 + 2] = fleetSet.has(i) ? 255 : 0;
      it[i * 4 + 3] = fl.has(i) ? 255 : 0;
    }
    radar.cells.needsUpdate = true;
    radar.intel.needsUpdate = true;
  }, [board.marks, board.highlight, board.targets, board.intel, board.flash, hover, sunkSet, fleetSet, board.interactive]);

  useEffect(() => { radar.mat.uniforms.uActive.value = phase === 'placement' ? 0.25 : 1; }, [phase]);

  const inner = BOARD * (1 - 2 * CHART_GRID.margin);
  return (
    <group position={[SCOPE_X, TABLE_Y, 0.2]}>
      {/* console housing */}
      <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
        <boxGeometry args={[BOARD + 0.5, 0.24, BOARD + 0.5]} />
        <meshStandardMaterial color="#1a2227" metalness={0.6} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.245, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[BOARD, BOARD]} />
        <meshStandardMaterial map={labels} roughness={0.6} metalness={0.4} />
      </mesh>
      {/* the screen */}
      <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(e) => { e.stopPropagation(); const c = cellFromUv(e, 0); setHover(c); board.onHover?.(c); }}
        onPointerOut={() => { setHover(null); board.onHover?.(null); }}
        onClick={(e) => { e.stopPropagation(); const c = cellFromUv(e, 0); if (c && board.interactive) board.onCell?.(c.x, c.y); }}
      >
        <planeGeometry args={[inner, inner]} />
        <primitive object={radar.mat} attach="material" />
      </mesh>
      {/* glass and bezel */}
      <mesh position={[0, 0.27, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[inner, inner]} />
        <meshPhysicalMaterial transparent opacity={0.12} roughness={0.05} metalness={0} clearcoat={1} color="#9fd" depthWrite={false} />
      </mesh>
      {[[0, inner / 2 + 0.08, 0], [0, -inner / 2 - 0.08, 0], [inner / 2 + 0.08, 0, Math.PI / 2], [-inner / 2 - 0.08, 0, Math.PI / 2]].map(([x, z, r], i) => (
        <mesh key={i} position={[x, 0.3, z]} rotation={[0, r, 0]} castShadow raycast={() => null}>
          <boxGeometry args={[inner + 0.32, 0.12, 0.16]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.9} roughness={0.3} />
        </mesh>
      ))}
      <pointLight position={[0, 1.2, 0]} color="#5cff9d" intensity={phase === 'placement' ? 2 : 6} distance={9} decay={1.8} />
    </group>
  );
}
