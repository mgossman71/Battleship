/**
 * The five classes, each modelled on a real 1943-45 US Navy design from public-domain Navy
 * photographs and plans: Essex (carrier), Iowa (battleship), Baltimore (cruiser), Fletcher
 * (destroyer) and Gato (submarine). Game lengths are fixed by the grid; beams, freeboards and
 * the positions of every fitting are scaled from the real ships' proportions. Each builder
 * places fittings on a lofted hull and reports where smoke and rigging attach.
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
  /** Carrier: x of the big hull number painted on the forward flight deck. */
  deckNumberAt?: number;
}

export type ClassBuilder = (p: Parts, hull: Hull) => ClassResult;

export const HULLS: Record<Exclude<ShipType, 'submarine'>, HullParams> = {
  // Essex (long-hull): 270 m overall, 28 m waterline beam; clipper bow, wide transom.
  carrier: { L: 30, B: 3.3, freeboard: 0.95, draft: 1.0, bowStart: 0.72, stern: 'transom', transom: 0.85, flare: 0.32, bilge: 5, sheerBow: 0.55, sheerStern: 0.04, rake: 0.55, clipper: true },
  // Iowa: 270 x 33 m, low amidships with a long, high, fine bow.
  battleship: { L: 24, B: 2.93, freeboard: 0.78, draft: 0.97, bowStart: 0.6, stern: 'cruiser', flare: 0.42, bilge: 6, sheerBow: 0.85, sheerStern: 0.05, rake: 0.3, bulb: 0.4 },
  // Baltimore: 205 x 21.6 m, flush deck, transom stern.
  cruiser: { L: 18, B: 1.9, freeboard: 0.64, draft: 0.64, bowStart: 0.64, stern: 'transom', transom: 0.72, flare: 0.42, bilge: 5.5, sheerBow: 0.32, sheerStern: 0.04, rake: 0.42 },
  // Fletcher: 114.7 x 12 m, flush deck with a sweeping sheer.
  destroyer: { L: 12, B: 1.25, freeboard: 0.48, draft: 0.43, bowStart: 0.62, stern: 'transom', transom: 0.55, flare: 0.5, bilge: 4.5, sheerBow: 0.32, sheerStern: 0.03, rake: 0.55 },
};

export const BUILDERS: Record<Exclude<ShipType, 'submarine'>, ClassBuilder> = {
  carrier: buildCarrier,
  battleship: buildBattleship,
  cruiser: buildCruiser,
  destroyer: buildDestroyer,
};
