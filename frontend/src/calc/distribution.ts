import type { BodyKey, Position } from './types';
import { signMeta } from '../data/signs';

export type ElementKey = 'fire' | 'earth' | 'air' | 'water';
export type ModalityKey = 'cardinal' | 'fixed' | 'mutable';

export interface DistributionEntry<K extends string> {
  key: K;
  nameIt: string;
  count: number;
  /** 0-100, share of the counted points */
  percent: number;
}

export interface Distribution {
  elements: Array<DistributionEntry<ElementKey>>;
  modalities: Array<DistributionEntry<ModalityKey>>;
  total: number;
}

/**
 * Bodies that carry weight in the element/modality tally: the ten classical
 * planets plus the two principal angles. This is the standard Italian-school
 * scoring — Chiron, Lilith, the Nodes, Part of Fortune and the Vertex are
 * deliberately excluded so the totals stay comparable to a printed chart.
 */
export const DISTRIBUTION_BODIES: readonly BodyKey[] = [
  'sun', 'moon', 'mercury', 'venus', 'mars',
  'jupiter', 'saturn', 'uranus', 'neptune', 'pluto',
  'asc', 'mc',
];

const ELEMENT_NAMES: Record<ElementKey, string> = {
  fire: 'Fuoco',
  earth: 'Terra',
  air: 'Aria',
  water: 'Acqua',
};

const MODALITY_NAMES: Record<ModalityKey, string> = {
  cardinal: 'Cardinali',
  fixed: 'Fissi',
  mutable: 'Mutevoli',
};

const ELEMENT_ORDER: readonly ElementKey[] = ['fire', 'earth', 'air', 'water'];
const MODALITY_ORDER: readonly ModalityKey[] = ['cardinal', 'fixed', 'mutable'];

export function computeDistribution(positions: readonly Position[]): Distribution {
  const counted = new Set<BodyKey>(DISTRIBUTION_BODIES);

  const elementCounts: Record<ElementKey, number> = { fire: 0, earth: 0, air: 0, water: 0 };
  const modalityCounts: Record<ModalityKey, number> = { cardinal: 0, fixed: 0, mutable: 0 };
  let total = 0;

  for (const position of positions) {
    if (!counted.has(position.body)) continue;
    const sign = signMeta(position.sign);
    elementCounts[sign.element]++;
    modalityCounts[sign.modality]++;
    total++;
  }

  const pct = (n: number): number => (total === 0 ? 0 : (n / total) * 100);

  return {
    total,
    elements: ELEMENT_ORDER.map((key) => ({
      key,
      nameIt: ELEMENT_NAMES[key],
      count: elementCounts[key],
      percent: pct(elementCounts[key]),
    })),
    modalities: MODALITY_ORDER.map((key) => ({
      key,
      nameIt: MODALITY_NAMES[key],
      count: modalityCounts[key],
      percent: pct(modalityCounts[key]),
    })),
  };
}
