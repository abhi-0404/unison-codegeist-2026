import type { BenchPair } from '../../bench/types';
import { DE } from './de';
import { ES } from './es';
import { FR } from './fr';

/** The third development set: 60 fresh synthetic pairs, 20 per language, mostly clean. Not related to the frozen benchmark. */
export const PAIRS: BenchPair[] = [...DE, ...FR, ...ES];
