import type { BenchPair } from '../../bench/types';
import { DE } from './de';
import { ES } from './es';
import { FR } from './fr';

/** The fifth development set: 45 fresh synthetic pairs, 15 per language. Not related to the frozen benchmark. */
export const PAIRS: BenchPair[] = [...DE, ...FR, ...ES];
