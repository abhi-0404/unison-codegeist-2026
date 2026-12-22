import { useCallback, useEffect, useRef, useState } from 'react';
import type { ErrorCode, Result } from '../app/contract';

export type Loadable<T> =
  | { status: 'loading' }
  | { status: 'error'; code: ErrorCode; message: string }
  | { status: 'ready'; data: T };

/**
 * Runs `load` on mount and again whenever `reload` is called or `deps` change.
 * A slow older reply never overwrites a newer one.
 */
export function useLoad<T>(load: () => Promise<Result<T>>, deps: readonly unknown[]): {
  state: Loadable<T>;
  reload: () => void;
  setData: (data: T) => void;
} {
  const [state, setState] = useState<Loadable<T>>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);
  const latest = useRef(0);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    const id = ++latest.current;
    setState({ status: 'loading' });
    void loader.current().then((result) => {
      if (id !== latest.current) return;
      setState(result.ok ? { status: 'ready', data: result.data } : { status: 'error', code: result.code, message: result.message });
    });
    return () => {
      latest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, ...deps]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((data: T) => {
    latest.current += 1;
    setState({ status: 'ready', data });
  }, []);
  return { state, reload, setData };
}

/**
 * Lets one action run at a time. A second click while the first is running is ignored,
 * so a double click can never send two writes.
 */
export function useSingleFlight(): { busy: boolean; run: <T>(task: () => Promise<T>) => Promise<T | undefined> } {
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = useCallback(async <T,>(task: () => Promise<T>): Promise<T | undefined> => {
    if (locked.current) return undefined;
    locked.current = true;
    setBusy(true);
    try {
      return await task();
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }, []);
  return { busy, run };
}
