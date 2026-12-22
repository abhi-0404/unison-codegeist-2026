import React, { useState } from 'react';
import { Box, Button, EmptyState, Heading, Label, SectionMessage, SectionMessageAction, Stack, Text, Textfield } from '@forge/react';
import type { ErrorCode, LinkedSet } from '../../app/contract';
import { call } from '../api';
import { useLoad, useSingleFlight } from '../hooks';
import { overviewSentence, overviewTotals, type PairIds } from '../logic/overview';
import { OPEN_GERMAN_LABEL, createdNotice, removalNotice } from '../logic/sample';
import { OVERVIEW_EMPTY, OVERVIEW_NO_MATCH, overviewState } from '../logic/states';
import { ErrorNotice, LoadingBlock } from '../ui/Basics';
import { ConfirmModal } from '../ui/ConfirmModal';
import { HowItWorks } from '../ui/HowItWorks';
import { SamplePanel } from '../ui/SamplePanel';
import { SetCard } from '../ui/SetCard';
import { pageWrap, panel } from '../ui/styles';
import { PairScreen } from './PairScreen';

/** The global page: every linked set, worst first. */
export function Home(): React.JSX.Element {
  const { state, reload } = useLoad(() => call('getOverview', {}), []);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<PairIds | null>(null);
  const [notice, setNotice] = useState<{ title: string; body: string; partial?: boolean; openGerman?: PairIds } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmingForget, setConfirmingForget] = useState(false);
  const [removeFailure, setRemoveFailure] = useState<{ code: ErrorCode; message: string } | null>(null);
  const removal = useSingleFlight();
  const forgetting = useSingleFlight();

  const remove = (): void => {
    void removal.run(async () => {
      const result = await call('removeSample', {});
      setConfirming(false);
      if (result.ok) {
        setRemoveFailure(null);
        const text = removalNotice(result.data.removed, result.data.left);
        setNotice({ title: text.title, body: text.body, partial: text.partial });
        reload();
      } else {
        setRemoveFailure({ code: result.code, message: result.message });
      }
    });
  };

  /** Clears only what Unison stored about the sample. No page is deleted. */
  const forget = (): void => {
    void forgetting.run(async () => {
      const result = await call('forgetSample', {});
      setConfirmingForget(false);
      if (result.ok) {
        setRemoveFailure(null);
        setNotice({ title: 'Remaining sample pages forgotten', body: 'Unison no longer lists them. No page was deleted.' });
        reload();
      } else {
        setRemoveFailure({ code: result.code, message: result.message });
      }
    });
  };

  if (open) {
    return (
      <Box xcss={pageWrap}>
        <PairScreen
          key={`${open.sourceId}:${open.targetId}`}
          sourceId={open.sourceId}
          targetId={open.targetId}
          backLabel="All linked pages"
          onBack={() => {
            setOpen(null);
            reload();
          }}
        />
      </Box>
    );
  }

  const noticeActions = notice
    ? [
        ...(notice.openGerman
          ? [
              <SectionMessageAction
                key="german"
                onClick={() => {
                  setOpen(notice.openGerman ?? null);
                  setNotice(null);
                }}
              >
                {OPEN_GERMAN_LABEL}
              </SectionMessageAction>,
            ]
          : []),
        ...(notice.partial
          ? [
              <SectionMessageAction key="forget" onClick={() => setConfirmingForget(true)}>
                Forget remaining sample pages
              </SectionMessageAction>,
            ]
          : []),
        <SectionMessageAction key="dismiss" onClick={() => setNotice(null)}>
          Dismiss
        </SectionMessageAction>,
      ]
    : undefined;

  return (
    <Box xcss={pageWrap}>
      <Stack space="space.400">
        {state.status === 'loading' ? <LoadingBlock label="Loading linked pages" /> : null}
        {state.status === 'error' ? <ErrorNotice code={state.code} message={state.message} onRetry={reload} /> : null}

        {state.status === 'ready' ? (
          <Stack space="space.300">
            <Stack space="space.100">
              <Heading as="h1" size="large">Linked pages</Heading>
              <Text color="color.text.subtle">{overviewSentence(overviewTotals(state.data.sets))}</Text>
            </Stack>

            {notice ? (
              <SectionMessage appearance={notice.partial ? 'warning' : 'success'} title={notice.title} actions={noticeActions}>
                <Text>{notice.body}</Text>
              </SectionMessage>
            ) : null}

            {removeFailure ? <ErrorNotice code={removeFailure.code} message={removeFailure.message} /> : null}

            {state.data.sets.length === 0 ? (
              <Stack space="space.300">
                <EmptyState header={OVERVIEW_EMPTY.header} description={OVERVIEW_EMPTY.description} headingLevel={2} />
                <Box xcss={panel}>
                  <SamplePanel
                    onCreated={(created) => {
                      const text = createdNotice(created);
                      setNotice({ title: text.title, body: text.body, ...(text.openGerman ? { openGerman: text.openGerman } : {}) });
                      reload();
                    }}
                  />
                </Box>
              </Stack>
            ) : (
              <Stack space="space.200">
                <Stack space="space.050">
                  <Label labelFor="search-sets">Search linked pages</Label>
                  <Textfield
                    id="search-sets"
                    value={query}
                    placeholder="Page title or language, such as German"
                    onChange={(e) => setQuery(String(e.target.value ?? ''))}
                  />
                </Stack>

                {state.data.hasSample ? (
                  <SectionMessage
                    appearance="information"
                    title="Sample pages are in your site"
                    actions={<SectionMessageAction onClick={() => setConfirming(true)}>Remove sample pages</SectionMessageAction>}
                  >
                    <Text>They are marked Sample below. Your own pages are not affected.</Text>
                  </SectionMessage>
                ) : null}

                <Sets sets={state.data.sets} query={query} onOpen={setOpen} onClear={() => setQuery('')} />
              </Stack>
            )}
          </Stack>
        ) : null}

        <HowItWorks />
      </Stack>

      <ConfirmModal
        open={confirming}
        title="Remove the sample pages?"
        body="Unison deletes the sample pages it created and their links. Pages you linked yourself are not touched."
        confirmLabel="Remove sample pages"
        busy={removal.busy}
        onConfirm={remove}
        onCancel={() => setConfirming(false)}
      />
      <ConfirmModal
        open={confirmingForget}
        title="Forget the remaining sample pages?"
        body="Unison stops tracking the sample pages it could not remove. It deletes no page, so any that still exist stay in your site and you can delete them yourself."
        confirmLabel="Forget remaining sample pages"
        busy={forgetting.busy}
        onConfirm={forget}
        onCancel={() => setConfirmingForget(false)}
      />
    </Box>
  );
}

function Sets({
  sets,
  query,
  onOpen,
  onClear,
}: {
  sets: readonly LinkedSet[];
  query: string;
  onOpen: (ids: PairIds) => void;
  onClear: () => void;
}): React.JSX.Element {
  const view = overviewState(sets, query);
  if (view.kind !== 'list') {
    return (
      <EmptyState
        header={OVERVIEW_NO_MATCH.header}
        description={OVERVIEW_NO_MATCH.description}
        headingLevel={2}
        primaryAction={<Button onClick={onClear}>Clear search</Button>}
      />
    );
  }
  return (
    <Stack space="space.200">
      <Heading as="h2" size="medium">Needs attention first</Heading>
      {view.sets.map((set, index) => (
        <SetCard key={`${set.source.access === 'ok' ? set.source.page.id : 'hidden'}-${index}`} set={set} onOpen={onOpen} />
      ))}
    </Stack>
  );
}
