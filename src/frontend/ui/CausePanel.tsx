import React from 'react';
import { Box, Inline, Stack, Text, User } from '@forge/react';
import type { CauseView } from '../../app/contract';
import { formatDateTime } from '../logic/dates';
import { languageName } from '../logic/languages';
import { causeSummary } from '../logic/states';
import { useEnv } from '../env';
import { causeBox } from './styles';

/** Says which edit made the pages disagree: the sentence, the version, who edited it, before and after. */
export function CausePanel({ cause }: { cause: CauseView }): React.JSX.Element {
  const env = useEnv();
  const when = cause.editedAt ? formatDateTime(cause.editedAt, env.locale, env.timeZone) : '';
  const where = cause.editedPage
    ? `Version ${cause.version ?? cause.editedPage.version} of the ${languageName(cause.editedPage.lang)} page${when ? `, saved ${when}` : ''}`
    : '';
  return (
    <Box xcss={causeBox}>
      <Stack space="space.150">
        <Text weight="semibold">{causeSummary(cause)}</Text>
        {cause.kind === 'found' ? (
          <Stack space="space.100">
            {where ? <Text size="small" color="color.text.subtle">{where}</Text> : null}
            {cause.editorId ? (
              <Inline space="space.100" alignBlock="center">
                <Text size="small" color="color.text.subtle">Edited by</Text>
                <User accountId={cause.editorId} />
              </Inline>
            ) : null}
            {cause.before !== undefined || cause.after !== undefined ? (
              <Inline space="space.200" shouldWrap>
                <Stack space="space.025">
                  <Text size="small" color="color.text.subtle">Before the edit</Text>
                  <Text weight="semibold">{cause.before ?? 'Not on the page'}</Text>
                </Stack>
                <Stack space="space.025">
                  <Text size="small" color="color.text.subtle">After the edit</Text>
                  <Text weight="semibold">{cause.after ?? 'Removed'}</Text>
                </Stack>
              </Inline>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
}
