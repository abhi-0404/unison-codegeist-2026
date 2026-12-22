import type { ErrorCode, FixPreview, FixResult } from '../../app/contract';

/** Steps of "Suggest a fix". Each step allows only the moves that make sense, so a second click does nothing. */
export type FixState =
  | { step: 'closed' }
  | { step: 'loading' }
  | { step: 'preview'; preview: FixPreview }
  | { step: 'applying'; preview: FixPreview }
  | { step: 'done'; result: FixResult }
  | { step: 'failed'; code: ErrorCode; message: string; preview?: FixPreview };

export type FixAction =
  | { type: 'open' }
  | { type: 'previewed'; preview: FixPreview }
  | { type: 'apply' }
  | { type: 'applied'; result: FixResult }
  | { type: 'failed'; code: ErrorCode; message: string }
  | { type: 'close' };

export const CLOSED: FixState = { step: 'closed' };

export function fixReducer(state: FixState, action: FixAction): FixState {
  switch (action.type) {
    case 'open':
      return state.step === 'closed' ? { step: 'loading' } : state;
    case 'previewed':
      return state.step === 'loading' ? { step: 'preview', preview: action.preview } : state;
    case 'apply':
      return state.step === 'preview' ? { step: 'applying', preview: state.preview } : state;
    case 'applied':
      return state.step === 'applying' ? { step: 'done', result: action.result } : state;
    case 'failed': {
      if (state.step === 'loading') return { step: 'failed', code: action.code, message: action.message };
      if (state.step === 'applying') return { step: 'failed', code: action.code, message: action.message, preview: state.preview };
      return state;
    }
    case 'close':
      // Closing while the write is in flight would hide the outcome.
      return state.step === 'applying' ? state : CLOSED;
  }
}

/** True when the person can still back out. */
export function canClose(state: FixState): boolean {
  return state.step !== 'applying';
}
