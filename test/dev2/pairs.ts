import type { BenchPair } from '../../bench/types';
import { DE } from './de';
import { ES } from './es';
import { FR } from './fr';

/** The second, harder development set: 60 synthetic pairs, 20 per language. Not related to the frozen benchmark. */
export const PAIRS: BenchPair[] = [...DE, ...FR, ...ES];
