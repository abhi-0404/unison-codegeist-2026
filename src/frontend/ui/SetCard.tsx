import React from 'react';
import { Box, Heading, Inline, Link, Lozenge, Stack, Text } from '@forge/react';
import type { LinkedSet } from '../../app/contract';
import { languageName } from '../logic/languages';
import { memberLang, pairIds, pairKey, sortPairs, type PairIds } from '../logic/overview';
import { NoAccess } from './Basics';
import { PairRow } from './PairRow';
import { panel } from './styles';

/** One linked set on the overview: the original page and the status of each language. */
export function SetCard({ set, onOpen }: { set: LinkedSet; onOpen: (ids: PairIds) => void }): React.JSX.Element {
  const sourceName = languageName(memberLang(set.source));
  return (
    <Box xcss={panel}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {set.source.access === 'ok' ? (
            <Heading as="h3" size="small">{set.source.page.title}</Heading>
          ) : (
            <Heading as="h3" size="small">A page you cannot open</Heading>
          )}
          <Text size="small" color="color.text.subtle">{`${sourceName} original`}</Text>
          {set.source.access === 'ok' ? (
            <Text size="small">
              <Link href={set.source.page.url} openNewTab>Open page</Link>
            </Text>
          ) : null}
          {set.sample ? <Lozenge appearance="information">Sample</Lozenge> : null}
        </Inline>
        {set.source.access === 'hidden' ? <NoAccess /> : null}
        <Stack>
          {sortPairs(set.pairs).map((pair, index) => {
            const ids = pairIds(pair);
            return <PairRow key={pairKey(pair, index)} pair={pair} canOpen={ids !== null} onOpen={() => ids && onOpen(ids)} />;
          })}
        </Stack>
      </Stack>
    </Box>
  );
}
