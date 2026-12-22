import React from 'react';
import { Box, Button, Inline, Link, Lozenge, Stack, Text, Tooltip } from '@forge/react';
import type { PairSummary } from '../../app/contract';
import { useEnv } from '../env';
import { checkedText } from '../logic/dates';
import { countsLine } from '../logic/headline';
import { languageName } from '../logic/languages';
import { memberLang, pairStatus } from '../logic/overview';
import { PROBLEM_VERDICTS, countFor } from '../logic/verdicts';
import { NoAccess, VerdictLozenge } from './Basics';
import { compactRow } from './styles';

interface Props {
  pair: PairSummary;
  /** False when the source page is hidden: the comparison cannot be run. */
  canOpen: boolean;
  onOpen: () => void;
  /** Extra controls on the right, such as Unlink. */
  trailing?: React.ReactNode;
}

/** One language of a linked set: its page, its status in words, when it was last checked and how to open it. */
export function PairRow({ pair, canOpen, onOpen, trailing }: Props): React.JSX.Element {
  const env = useEnv();
  const status = pairStatus(pair);
  const name = languageName(memberLang(pair.target));
  const hidden = pair.target.access === 'hidden';

  return (
    <Box xcss={compactRow}>
      <Inline spread="space-between" alignBlock="center" space="space.200" shouldWrap>
        <Stack space="space.050">
          <Text weight="semibold">{name}</Text>
          {pair.target.access === 'ok' ? (
            <Text size="small">
              <Link href={pair.target.page.url} openNewTab>{pair.target.page.title}</Link>
            </Text>
          ) : null}
        </Stack>

        {hidden ? (
          <NoAccess />
        ) : (
          <Stack space="space.075">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              {status.kind === 'unchecked' ? <Lozenge appearance="neutral">Not checked yet</Lozenge> : null}
              {status.kind === 'agrees' ? <VerdictLozenge verdict="AGREES" count={status.counts.agrees} /> : null}
              {status.kind === 'problems'
                ? PROBLEM_VERDICTS.filter((v) => countFor(status.counts, v) > 0).map((v) => (
                    <VerdictLozenge key={v} verdict={v} count={countFor(status.counts, v)} />
                  ))
                : null}
              {pair.stale ? (
                <Tooltip content="A page changed after the last check. Open the comparison to check again.">
                  <Lozenge appearance="information">Out of date</Lozenge>
                </Tooltip>
              ) : null}
            </Inline>
            <Text size="small" color="color.text.subtle">
              {status.kind === 'problems' || status.kind === 'agrees' ? `${countsLine(status.counts)}. ` : ''}
              {checkedText(pair.checkedAt, new Date(), env.locale, env.timeZone)}
            </Text>
          </Stack>
        )}

        <Inline space="space.100" alignBlock="center">
          {hidden ? null : (
            <Button appearance={status.kind === 'problems' ? 'primary' : 'default'} isDisabled={!canOpen} onClick={onOpen}>
              {status.kind === 'unchecked' ? 'Run the check' : 'Open comparison'}
            </Button>
          )}
          {trailing}
        </Inline>
      </Inline>
    </Box>
  );
}
