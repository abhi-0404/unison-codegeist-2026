import React, { useState } from 'react';
import { Box, Button, Heading, Inline, LoadingButton, Stack, Text } from '@forge/react';
import type { CauseView, FindingView, PairView } from '../../app/contract';
import { call } from '../api';
import { useSingleFlight, type Loadable } from '../hooks';
import { factTypeLabel, VERDICT_STYLE, verdictMeaning } from '../logic/verdicts';
import { sectionLabel } from '../logic/findings';
import { CAUSE_LOADING } from '../logic/states';
import { languageName } from '../logic/languages';
import { CausePanel } from './CausePanel';
import { ErrorNotice, VerdictLozenge } from './Basics';
import { QuoteColumn } from './Quotes';
import { compactRow, findingCard } from './styles';

interface Props {
  finding: FindingView;
  pair: PairView;
  /** Used for facts that agree: no actions, no explanation. */
  compact?: boolean;
  onSuggestFix?: (finding: FindingView) => void;
  /** Asked for when a page changed under the card. */
  onRecheck?: () => void;
}

export function FindingCard({ finding, pair, compact, onSuggestFix, onRecheck }: Props): React.JSX.Element {
  const source = languageName(pair.source.lang);
  const target = languageName(pair.target.lang);
  const style = VERDICT_STYLE[finding.verdict];
  const [cause, setCause] = useState<Loadable<CauseView> | null>(null);
  const [showCause, setShowCause] = useState(false);
  const { busy, run } = useSingleFlight();

  const canExplain = finding.verdict === 'DIFFERS' || finding.verdict === 'MISSING' || finding.verdict === 'EXTRA';

  const loadCause = (): void => {
    void run(async () => {
      const result = await call('explainFinding', {
        key: finding.key,
        sourceId: pair.source.id,
        targetId: pair.target.id,
        sourceVersion: pair.source.version,
        targetVersion: pair.target.version,
      });
      setCause(result.ok ? { status: 'ready', data: result.data } : { status: 'error', code: result.code, message: result.message });
      setShowCause(true);
    });
  };

  const toggleCause = (): void => {
    if (showCause) {
      setShowCause(false);
    } else if (cause?.status === 'ready') {
      setShowCause(true);
    } else {
      loadCause();
    }
  };

  const columns = (
    <Inline space="space.150" shouldWrap>
      <QuoteColumn language={source} quote={finding.source} tone={style.text} emptyText={`No matching fact on the ${source} page`} />
      <QuoteColumn language={target} quote={finding.target} tone={style.text} emptyText={`No matching fact on the ${target} page`} />
    </Inline>
  );

  if (compact) {
    return (
      <Box xcss={compactRow}>
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <VerdictLozenge verdict={finding.verdict} />
            <Text size="small" color="color.text.subtle">{`${factTypeLabel(finding.type)} in ${sectionLabel(finding)}`}</Text>
          </Inline>
          {columns}
        </Stack>
      </Box>
    );
  }

  return (
    <Box xcss={findingCard[finding.verdict]}>
      <Stack space="space.150">
        <Stack space="space.075">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <VerdictLozenge verdict={finding.verdict} />
            <Text size="small" color="color.text.subtle">{factTypeLabel(finding.type)}</Text>
          </Inline>
          <Heading as="h3" size="xsmall">{sectionLabel(finding)}</Heading>
          <Text size="small" color="color.text.subtle">{verdictMeaning(finding.verdict, source, target)}</Text>
        </Stack>
        {columns}
        {finding.reason ? (
          <Stack space="space.025">
            <Text size="small" weight="semibold">{finding.verdict === 'CANNOT TELL' ? 'Why Unison cannot tell' : 'Note'}</Text>
            <Text>{finding.reason}</Text>
          </Stack>
        ) : null}
        {canExplain || (finding.fixable && onSuggestFix) ? (
          <Inline space="space.100" shouldWrap>
            {canExplain ? (
              <LoadingButton isLoading={busy} onClick={toggleCause}>
                {showCause ? 'Hide the cause' : 'Find the cause'}
              </LoadingButton>
            ) : null}
            {finding.fixable && onSuggestFix ? (
              <Button appearance="primary" onClick={() => onSuggestFix(finding)}>
                Suggest a fix
              </Button>
            ) : null}
          </Inline>
        ) : null}
        {busy && !showCause ? <Text size="small" color="color.text.subtle">{CAUSE_LOADING}</Text> : null}
        {showCause && cause?.status === 'ready' ? <CausePanel cause={cause.data} /> : null}
        {showCause && cause?.status === 'error' ? (
          <ErrorNotice
            code={cause.code}
            message={cause.message}
            onRetry={cause.code === 'PAGE_CHANGED' ? onRecheck : loadCause}
          />
        ) : null}
      </Stack>
    </Box>
  );
}
