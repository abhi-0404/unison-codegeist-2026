import React, { useMemo, useState } from 'react';
import { Button, Heading, Inline, Link, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import type { FindingView, FixResult, PairView } from '../../app/contract';
import { useEnv } from '../env';
import { checkedText } from '../logic/dates';
import { agreeingFindings, cutNotice, filterProblems, problemFindings, type VerdictFilter } from '../logic/findings';
import { pairHeadline } from '../logic/headline';
import { languageName } from '../logic/languages';
import { describeNotChecked, hasNotChecked, listText } from '../logic/notchecked';
import { PROBLEM_VERDICTS, countFor, problemTotal, totalFacts } from '../logic/verdicts';
import { FindingCard } from './FindingCard';
import { FixModal } from './FixModal';

interface Props {
  pair: PairView;
  onPairChange: (pair: PairView) => void;
  onRecheck: () => void;
  rechecking: boolean;
}

interface Fixing {
  finding: FindingView;
  /** The pair as it was when the person opened the preview. It stays fixed while the modal is open. */
  pair: PairView;
}

/** The result for one pair of pages: headline, problems first, agreeing facts behind a count, what was not checked. */
export function PairResult({ pair, onPairChange, onRecheck, rechecking }: Props): React.JSX.Element {
  const env = useEnv();
  const [filter, setFilter] = useState<VerdictFilter>('ALL');
  const [showAgreeing, setShowAgreeing] = useState(false);
  const [fixing, setFixing] = useState<Fixing | null>(null);
  const [applied, setApplied] = useState<FixResult | null>(null);

  const source = languageName(pair.source.lang);
  const target = languageName(pair.target.lang);
  const headline = pairHeadline(pair.counts, source, target);
  const problems = useMemo(() => problemFindings(pair.findings), [pair.findings]);
  const agreeing = useMemo(() => agreeingFindings(pair.findings), [pair.findings]);
  const kinds = PROBLEM_VERDICTS.filter((v) => countFor(pair.counts, v) > 0);
  const activeFilter: VerdictFilter = filter !== 'ALL' && !kinds.includes(filter) ? 'ALL' : filter;
  const visible = filterProblems(problems, activeFilter);
  const cut = cutNotice(pair);
  const skipped = {
    source: describeNotChecked(pair.notChecked.source),
    target: describeNotChecked(pair.notChecked.target),
  };

  const recheck = (): void => {
    setApplied(null);
    onRecheck();
  };

  const startFix = (finding: FindingView): void => {
    setApplied(null);
    setFixing({ finding, pair });
  };

  const finishFix = (result: FixResult): void => {
    setApplied(result);
    setFilter('ALL');
    onPairChange(result.pair);
  };

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading as="h1" size="large">{headline.title}</Heading>
        {headline.detail ? <Text color="color.text.subtle">{headline.detail}</Text> : null}
      </Stack>

      <Inline space="space.200" alignBlock="center" shouldWrap>
        <Text size="small" color="color.text.subtle">
          {`${source}: `}
          <Link href={pair.source.url} openNewTab>{pair.source.title}</Link>
          {`, version ${pair.source.version}`}
        </Text>
        <Text size="small" color="color.text.subtle">
          {`${target}: `}
          <Link href={pair.target.url} openNewTab>{pair.target.title}</Link>
          {`, version ${pair.target.version}`}
        </Text>
        <Text size="small" color="color.text.subtle">{checkedText(pair.checkedAt, new Date(), env.locale, env.timeZone)}</Text>
        <LoadingButton spacing="compact" isLoading={rechecking} onClick={recheck}>
          Check again
        </LoadingButton>
      </Inline>

      {applied ? (
        <SectionMessage
          appearance={applied.confirmed ? 'success' : 'warning'}
          title={applied.confirmed ? `${target} page updated and confirmed` : `${target} page updated, not confirmed`}
        >
          <Text>
            {applied.confirmed
              ? `Unison read the page back and it holds the new text (version ${applied.newVersion}). ${pairHeadline(applied.pair.counts, source, target).title}.`
              : `Unison saved version ${applied.newVersion} but could not confirm it by reading the page back. Open the ${target} page and check the text.`}
          </Text>
        </SectionMessage>
      ) : null}

      {totalFacts(pair.counts) === 0 ? (
        <SectionMessage appearance="information" title="Nothing to compare">
          <Text>Unison reads numbers, percentages, amounts, dates, times, durations, links, email addresses and codes.</Text>
        </SectionMessage>
      ) : null}

      {totalFacts(pair.counts) > 0 && problemTotal(pair.counts) === 0 ? (
        <SectionMessage appearance="success" title="Nothing to review">
          <Text>Every fact Unison could compare is the same on both pages.</Text>
        </SectionMessage>
      ) : null}

      {problems.length > 0 ? (
        <Stack space="space.150">
          <Heading as="h2" size="medium">Facts to review</Heading>
          {cut ? <Text>{cut}</Text> : null}
          {kinds.length > 1 ? (
            <Inline space="space.100" shouldWrap>
              <Button appearance="subtle" isSelected={activeFilter === 'ALL'} onClick={() => setFilter('ALL')}>
                {`All ${problemTotal(pair.counts)}`}
              </Button>
              {kinds.map((verdict) => (
                <Button
                  key={verdict}
                  appearance="subtle"
                  isSelected={activeFilter === verdict}
                  onClick={() => setFilter(verdict as VerdictFilter)}
                >
                  {`${verdict} ${countFor(pair.counts, verdict)}`}
                </Button>
              ))}
            </Inline>
          ) : null}
          {activeFilter !== 'ALL' ? (
            <Text size="small" color="color.text.subtle">{`Showing ${visible.length} of ${problems.length}, ${activeFilter} only`}</Text>
          ) : null}
          <Stack space="space.200">
            {visible.map((finding) => (
              <FindingCard key={finding.key} finding={finding} pair={pair} onSuggestFix={startFix} onRecheck={recheck} />
            ))}
          </Stack>
        </Stack>
      ) : null}

      {agreeing.length > 0 ? (
        <Stack space="space.100">
          <Heading as="h2" size="medium">Facts that agree</Heading>
          <Inline>
            <Button appearance="subtle" iconBefore={showAgreeing ? 'chevron-down' : 'chevron-right'} onClick={() => setShowAgreeing(!showAgreeing)}>
              {showAgreeing ? `Hide ${agreeing.length} agreeing ${agreeing.length === 1 ? 'fact' : 'facts'}` : `Show ${agreeing.length} agreeing ${agreeing.length === 1 ? 'fact' : 'facts'}`}
            </Button>
          </Inline>
          {showAgreeing ? (
            <Stack>
              {agreeing.map((finding) => (
                <FindingCard key={finding.key} finding={finding} pair={pair} compact />
              ))}
            </Stack>
          ) : null}
        </Stack>
      ) : null}

      <Stack space="space.100">
        <Heading as="h2" size="medium">Not checked</Heading>
        {hasNotChecked(pair.notChecked) ? (
          <Stack space="space.050">
            <Text color="color.text.subtle">Unison does not read these, so any difference inside them is not reported.</Text>
            {skipped.source.length > 0 ? <Text>{`${source} page: ${listText(skipped.source)}`}</Text> : null}
            {skipped.target.length > 0 ? <Text>{`${target} page: ${listText(skipped.target)}`}</Text> : null}
          </Stack>
        ) : (
          <Text color="color.text.subtle">No macros, images or other unreadable content were left out of this check.</Text>
        )}
      </Stack>

      {fixing ? (
        <FixModal
          key={fixing.finding.key}
          pair={fixing.pair}
          finding={fixing.finding}
          onClose={() => setFixing(null)}
          onApplied={finishFix}
          onRecheck={recheck}
        />
      ) : null}
    </Stack>
  );
}
