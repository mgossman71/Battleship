// Shapes shared with the server (mirrors backend/src/game/*).
export type ShipType = 'carrier' | 'battleship' | 'cruiser' | 'submarine' | 'destroyer';
export type Dir = 'h' | 'v';
export type Mode = 'classic' | 'salvo' | 'powerups';
export type ShotMark = null | 'miss' | 'hit';
export type AiLevel = 'ensign' | 'lieutenant' | 'admiral';
export type PowerKind = 'recon' | 'sonar' | 'bombard';

export interface Cell { x: number; y: number }
export interface Placement { type: ShipType; x: number; y: number; dir: Dir }
export interface Powerups { recon: number; sonar: number; bombard: number }

export interface ShotOutcome { x: number; y: number; result: 'miss' | 'hit' | 'sunk'; ship?: ShipType; cells?: Cell[] }
export type EntryKind = 'shot' | 'salvo' | 'bombard' | 'recon' | 'sonar' | 'timeout';

export interface EntryView {
  seq: number;
  turnNo: number;
  by: 'you' | 'opponent';
  kind: EntryKind;
  shots?: ShotOutcome[];
  recon?: { x: number; y: number; count: number };
  sonar?: { axis: 'row' | 'col'; index: number; found: boolean };
  earned?: Partial<Powerups>;
  at: number;
}

export interface SunkShip { type: ShipType; cells: Cell[] }

export interface MatchView {
  id: number;
  mode: Mode;
  shotClock: number;
  rated: boolean;
  vsComputer: boolean;
  phase: 'placement' | 'battle' | 'finished';
  turn: 'you' | 'opponent' | null;
  turnNo: number;
  turnDeadline: number | null;
  shotsRequired: number;
  me: {
    name: string; ready: boolean; fleet: Placement[]; shotsReceived: ShotMark[]; powerups: Powerups;
    timeouts: number; afloat: number; shotsFired: number; hits: number; bestStreak: number;
  };
  opponent: {
    name: string; ready: boolean; guest: boolean; ai: AiLevel | null; userId: number | null;
    shotsReceived: ShotMark[]; sunk: SunkShip[]; afloat: number; powerups: Powerups;
    shotsFired: number; hits: number; fleet?: Placement[];
  };
  log: EntryView[];
  winner: 'you' | 'opponent' | null;
  endReason: 'fleet_destroyed' | 'resign' | 'timeout' | 'abandoned' | null;
}

export interface PublicUser {
  id: number;
  username: string;
  role: 'admin' | 'player' | 'guest';
  guest: boolean;
  email?: string;
  ratings: { classic: number; tactical: number };
  record: { gamesPlayed: number; wins: number; losses: number };
}

export interface OnlineUser { id: number; username: string; ratings: { classic: number; tactical: number } }
