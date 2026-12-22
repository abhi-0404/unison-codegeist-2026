import React, { useState } from 'react';
import { Box, Button, EmptyState, Inline, SectionMessage, Stack, Text } from '@forge/react';
import type { LinkedSet, PageView } from '../../app/contract';
import { call } from '../api';
import { useLoad } from '../hooks';
import { pairForTranslation, pairIds, sortPairs, type PairIds } from '../logic/overview';
import { READ_ONLY_LINK, bylineState } from '../logic/states';
import { ErrorNotice, LoadingBlock, NO_ACCESS_TEXT } from '../ui/Basics';
import { LanguageList } from '../ui/LanguageList';
import { LinkPagesForm } from '../ui/LinkPagesForm';
import { pageWrap } from '../ui/styles';
import { PairScreen } from './PairScreen';

type Step = { name: 'list' } | { name: 'pair'; ids: PairIds } | { name: 'add' };

/** The dialog opened from the byline of a page. */
export function Byline({ pageId }: { pageId: string }): React.JSX.Element {
  const { state, reload, setData } = useLoad(() => call('getPageView', { pageId }), [pageId]);
  const [step, setStep] = useState<Step | null>(null);

  if (state.status === 'loading') return <LoadingBlock label="Reading this page" />;
  if (state.status === 'error') {
    return (
      <Box xcss={pageWrap}>
        <ErrorNotice code={state.code} message={state.message} onRetry={reload} />
      </Box>
    );
  }

  const view: PageView = state.data;
  const screen = bylineState(view);
  if (view.state === 'unlinked') {
    if (screen.kind === 'read-only') {
      return (
        <Box xcss={pageWrap}>
          <SectionMessage appearance="warning" title={READ_ONLY_LINK.title}>
            <Text>{READ_ONLY_LINK.body}</Text>
          </SectionMessage>
        </Box>
      );
    }
    return (
      <Box xcss={pageWrap}>
        <LinkPagesForm
          pageId={view.page.id}
          pageTitle={view.page.title}
          guessedLang={view.page.guessedLang}
          onLinked={(set: LinkedSet) => {
            setStep(null);
            setData({ state: 'linked', currentPageId: pageId, set });
          }}
        />
      </Box>
    );
  }

  const { set } = view;
  const own = pairForTranslation(set, view.currentPageId);
  const openable = sortPairs(set.pairs).flatMap((p) => pairIds(p) ?? []);
  const sourceIsCurrentPage = set.source.access === 'ok' && set.source.page.id === view.currentPageId;

  // A translation opens its own pair. A source with one readable translation opens it too.
  const ownIds = own ? pairIds(own) : null;
  const direct: PairIds | null = ownIds ?? (!own && openable.length === 1 && set.pairs.length === 1 ? (openable[0] ?? null) : null);
  const current: Step = step ?? (direct ? { name: 'pair', ids: direct } : { name: 'list' });

  if (current.name === 'pair') {
    return (
      <Box xcss={pageWrap}>
        <PairScreen
          key={current.ids.targetId}
          sourceId={current.ids.sourceId}
          targetId={current.ids.targetId}
          backLabel="Language versions"
          onBack={() => setStep({ name: 'list' })}
        />
      </Box>
    );
  }

  if (current.name === 'add' && set.source.access === 'ok') {
    return (
      <Box xcss={pageWrap}>
        <Stack space="space.200">
          <Inline>
            <Button appearance="subtle" iconBefore="arrow-left" onClick={() => setStep({ name: 'list' })}>
              Language versions
            </Button>
          </Inline>
          <LinkPagesForm
            pageId={set.source.page.id}
            pageTitle={set.source.page.title}
            fixedSource={{ lang: set.source.page.lang, region: set.source.page.region }}
            onLinked={(next) => {
              setData({ state: 'linked', currentPageId: view.currentPageId, set: next });
              setStep({ name: 'list' });
            }}
          />
        </Stack>
      </Box>
    );
  }

  if (screen.kind === 'no-translations' || screen.kind === 'original-hidden') {
    return (
      <Box xcss={pageWrap}>
        <Stack space="space.200">
          <EmptyState
            header="No translations linked yet"
            description="Link a translation of this page and Unison will compare the facts in both."
            primaryAction={sourceIsCurrentPage ? <Button appearance="primary" onClick={() => setStep({ name: 'add' })}>Link a translation</Button> : undefined}
          />
          {screen.kind === 'original-hidden' ? <SectionMessage appearance="warning"><Text>{NO_ACCESS_TEXT}</Text></SectionMessage> : null}
        </Stack>
      </Box>
    );
  }

  return (
    <Box xcss={pageWrap}>
      <LanguageList
        set={set}
        currentPageId={view.currentPageId}
        onOpen={(ids) => setStep({ name: 'pair', ids })}
        onAddTranslation={sourceIsCurrentPage ? () => setStep({ name: 'add' }) : undefined}
        onChanged={() => {
          setStep(null);
          reload();
        }}
      />
    </Box>
  );
}
