import React, { useState } from 'react';
import { Button, Heading, Inline, Stack, Text } from '@forge/react';
import type { ErrorCode, LinkedSet, PairSummary } from '../../app/contract';
import { call } from '../api';
import { useSingleFlight } from '../hooks';
import { languageName } from '../logic/languages';
import { memberLang, memberTitle, pairIds, pairKey, sortPairs, type PairIds } from '../logic/overview';
import { ErrorNotice, NoAccess } from './Basics';
import { ConfirmModal } from './ConfirmModal';
import { PairRow } from './PairRow';

interface Props {
  set: LinkedSet;
  /** The page the dialog is open on. */
  currentPageId: string;
  onOpen: (ids: PairIds) => void;
  onAddTranslation?: () => void;
  /** Called after a link was removed, so the screen can load again. */
  onChanged: () => void;
}

/** Status of each language linked to this page, worst first. */
export function LanguageList({ set, currentPageId, onOpen, onAddTranslation, onChanged }: Props): React.JSX.Element {
  const [removing, setRemoving] = useState<PairSummary | null>(null);
  const [failure, setFailure] = useState<{ code: ErrorCode; message: string } | null>(null);
  const { busy, run } = useSingleFlight();
  const pairs = sortPairs(set.pairs);
  const sourceTitle = memberTitle(set.source);
  const sourceName = languageName(memberLang(set.source));

  const unlink = (): void => {
    const pair = removing ? pairIds(removing) : null;
    if (!pair) return;
    void run(async () => {
      const result = await call('unlinkPage', { sourceId: pair.sourceId, targetId: pair.targetId });
      setRemoving(null);
      if (result.ok) {
        setFailure(null);
        onChanged();
      } else {
        setFailure({ code: result.code, message: result.message });
      }
    });
  };

  const removingName = removing ? languageName(memberLang(removing.target)) : '';

  return (
    <Stack space="space.200">
      <Stack space="space.075">
        <Heading as="h1" size="large">Language versions</Heading>
        <Text color="color.text.subtle">
          {set.source.access === 'ok' && set.source.page.id === currentPageId
            ? `This page is the ${sourceName} original. Pick a language to compare it with.`
            : sourceTitle
              ? `Original: ${sourceTitle} (${sourceName}). Pick a language to compare.`
              : `The ${sourceName} original is a page you cannot open.`}
        </Text>
        {set.source.access === 'hidden' ? <NoAccess /> : null}
      </Stack>

      {failure ? <ErrorNotice code={failure.code} message={failure.message} /> : null}

      <Stack>
        {pairs.map((pair, index) => {
          const ids = pairIds(pair);
          return (
            <PairRow
              key={pairKey(pair, index)}
              pair={pair}
              canOpen={ids !== null}
              onOpen={() => ids && onOpen(ids)}
              trailing={
                // A page the person cannot open has no ID here and cannot be unlinked from this screen.
                ids ? (
                  <Button appearance="subtle" spacing="compact" onClick={() => setRemoving(pair)}>
                    Unlink
                  </Button>
                ) : undefined
              }
            />
          );
        })}
      </Stack>

      {onAddTranslation ? (
        <Inline>
          <Button iconBefore="add" onClick={onAddTranslation}>Link another translation</Button>
        </Inline>
      ) : null}

      <ConfirmModal
        open={removing !== null}
        title={`Unlink the ${removingName} page?`}
        body={`Unison will stop comparing these two pages. Neither page is changed or deleted.`}
        confirmLabel="Unlink"
        busy={busy}
        onConfirm={unlink}
        onCancel={() => setRemoving(null)}
      />
    </Stack>
  );
}
