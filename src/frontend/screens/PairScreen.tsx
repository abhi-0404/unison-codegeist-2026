import React, { useState } from 'react';
import { Button, Inline, Stack } from '@forge/react';
import type { ErrorCode } from '../../app/contract';
import { call } from '../api';
import { useLoad, useSingleFlight } from '../hooks';
import { ErrorNotice, LoadingBlock } from '../ui/Basics';
import { PairResult } from '../ui/PairResult';

interface Props {
  sourceId: string;
  targetId: string;
  backLabel?: string;
  onBack?: () => void;
}

/** Runs the check for one pair and shows the result. Check again keeps the old result on screen until the new one arrives. */
export function PairScreen({ sourceId, targetId, backLabel, onBack }: Props): React.JSX.Element {
  const { state, reload, setData } = useLoad(() => call('checkPair', { sourceId, targetId }), [sourceId, targetId]);
  const { busy, run } = useSingleFlight();
  const [recheckError, setRecheckError] = useState<{ code: ErrorCode; message: string } | null>(null);

  const recheck = (): void => {
    setRecheckError(null);
    void run(async () => {
      const result = await call('checkPair', { sourceId, targetId });
      if (result.ok) setData(result.data);
      else setRecheckError({ code: result.code, message: result.message });
    });
  };

  return (
    <Stack space="space.200">
      {onBack ? (
        <Inline>
          <Button appearance="subtle" iconBefore="arrow-left" onClick={onBack}>
            {backLabel ?? 'Back'}
          </Button>
        </Inline>
      ) : null}
      {state.status === 'loading' ? <LoadingBlock label="Reading both pages" /> : null}
      {state.status === 'error' ? <ErrorNotice code={state.code} message={state.message} onRetry={reload} /> : null}
      {recheckError ? <ErrorNotice code={recheckError.code} message={recheckError.message} onRetry={recheck} /> : null}
      {state.status === 'ready' ? <PairResult pair={state.data} onPairChange={setData} onRecheck={recheck} rechecking={busy} /> : null}
    </Stack>
  );
}
