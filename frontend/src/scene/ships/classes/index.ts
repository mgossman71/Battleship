/**
 * Generic WWII-style ship classes (no specific named vessels). Each builder places fittings on
 * a lofted hull and reports where smoke and rigging attach.
 */
import * as THREE from 'three';
import type { ShipType } from '../../../lib/types';
import type { HullParams } from '../hull';
import { Hull } from '../hull';
import type { Parts } from '../parts';
import { buildBattleship } from './battleship';
import { buildCruiser } from './cruiser';
import { buildDestroyer } from './destroyer';
import { buildCarrier } from './carrier';

export interface ClassResult {
  funnels: THREE.Vector3[];
  mastheads: [number, number, number][];
  /** Carrier flight deck: x range, top height and width. */
  flightDeck?: { x0: number; x1: number; y: number; width: number };
  /** Hull number decal position (x along the bow). */
  numberAt?: number;
}

export type ClassBuilder = (p: Parts, hull: Hull) => ClassResult;

export const HULLS: Record<Exclude<ShipType, 'submarine'>, HullParams> = {
  carrier: { L: 30, B: 3.2, freeboard: 0.95, draft: 0.85, bowStart: 0.74, stern: 'transom', transom: 0.82, flare: 0.3, bilge: 5, sheerBow: 0.3, rake: 0.3 },
  battleship: { L: 24, B: 2.9, freeboard: 0.85, draft: 0.95, bowStart: 0.64, stern: 'cruiser', flare: 0.42, bilge: 6, sheerBow: 0.5, rake: 0.25 },
  cruiser: { L: 18, B: 1.9, freeboard: 0.72, draft: 0.62, bowStart: 0.66, stern: 'transom', transom: 0.7, flare: 0.45, knuckle: true, sheerBow: 0.38, rake: 0.4 },
  destroyer: { L: 12, B: 1.18, freeboard: 0.62, draft: 0.38, bowStart: 0.64, stern: 'transom', transom: 0.62, flare: 0.5, knuckle: true, sheerBow: 0.3, rake: 0.55 },
};

export const BUILDERS: Record<Exclude<ShipType, 'submarine'>, ClassBuilder> = {
  carrier: buildCarrier,
  battleship: buildBattleship,
  cruiser: buildCruiser,
  destroyer: buildDestroyer,
};
