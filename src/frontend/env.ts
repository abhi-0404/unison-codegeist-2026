import { createContext, useContext } from 'react';

export interface Env {
  locale?: string;
  timeZone?: string;
}

export const EnvContext = createContext<Env>({});

export function useEnv(): Env {
  return useContext(EnvContext);
}
