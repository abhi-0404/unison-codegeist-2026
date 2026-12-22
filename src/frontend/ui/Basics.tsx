import React from 'react';
import { Box, Inline, Lozenge, SectionMessage, SectionMessageAction, Spinner, Stack, Text } from '@forge/react';
import type { Verdict } from '../../engine/types';
import type { ErrorCode } from '../../app/contract';
import { errorCopy, retryLabel } from '../logic/errors';
import { VERDICT_STYLE } from '../logic/verdicts';

/** The verdict word in its colour. The word is always there, so colour is never the only signal. */
export function VerdictLozenge({ verdict, count }: { verdict: Verdict; count?: number }): React.JSX.Element {
  return <Lozenge appearance={VERDICT_STYLE[verdict].lozenge}>{count === undefined ? verdict : `${verdict} ${count}`}</Lozenge>;
}

export function LoadingBlock({ label }: { label: string }): React.JSX.Element {
  return (
    <Box padding="space.400">
      <Stack alignInline="center" space="space.150">
        <Spinner size="medium" label={label} />
        <Text color="color.text.subtle">{label}</Text>
      </Stack>
    </Box>
  );
}

/** Turns an error code into plain words and, when it helps, one button for the next step. */
export function ErrorNotice({
  code,
  message,
  onRetry,
}: {
  code: ErrorCode;
  message?: string;
  onRetry?: () => void;
}): React.JSX.Element {
  const copy = errorCopy(code);
  const label = retryLabel(copy.next);
  const action = onRetry && label ? <SectionMessageAction onClick={onRetry}>{label}</SectionMessageAction> : undefined;
  return (
    <SectionMessage appearance={copy.tone} title={copy.title} actions={action}>
      <Stack space="space.100">
        <Text>{copy.body}</Text>
        {copy.showMessage && message ? <Text size="small" color="color.text.subtle">{message}</Text> : null}
      </Stack>
    </SectionMessage>
  );
}

export const NO_ACCESS_TEXT = 'You do not have access to this page';

/** Shown in place of anything about a page the person cannot open. No title, value or count is shown. */
export function NoAccess(): React.JSX.Element {
  return (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance="neutral">No access</Lozenge>
      <Text color="color.text.subtle">{NO_ACCESS_TEXT}</Text>
    </Inline>
  );
}
