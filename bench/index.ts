import type { BenchPair } from './types';
import { DE_PAIRS } from './pairs/de';
import { ES_PAIRS } from './pairs/es';
import { FR_PAIRS } from './pairs/fr';

export type { BenchPair, Expected, ExpectedVerdict, Category } from './types';

/** The frozen benchmark: synthetic English to German, French and Spanish page pairs. */
export const PAIRS: BenchPair[] = [...DE_PAIRS, ...FR_PAIRS, ...ES_PAIRS];
