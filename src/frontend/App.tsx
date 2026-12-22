import React from 'react';
import { SectionMessage, Text, useProductContext } from '@forge/react';
import { EnvContext } from './env';
import { Byline } from './screens/Byline';
import { Home } from './screens/Home';
import { LoadingBlock } from './ui/Basics';

/** Picks the screen from the module Forge opened: the byline dialog or the global page. */
export function App(): React.JSX.Element {
  const context = useProductContext();
  if (!context) return <LoadingBlock label="Loading Unison" />;

  const env = { locale: context.locale, timeZone: context.timezone };
  const pageId: unknown = context.extension?.content?.id;

  return (
    <EnvContext.Provider value={env}>
      {context.moduleKey === 'unison-byline' ? (
        typeof pageId === 'string' && pageId !== '' ? (
          <Byline pageId={pageId} />
        ) : (
          <SectionMessage appearance="warning" title="Open Unison from a page">
            <Text>Unison needs a page to work on. Open a Confluence page and select Unison under its title.</Text>
          </SectionMessage>
        )
      ) : (
        <Home />
      )}
    </EnvContext.Provider>
  );
}
