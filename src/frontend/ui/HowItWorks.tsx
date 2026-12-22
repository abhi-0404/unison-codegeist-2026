import React from 'react';
import { Heading, List, ListItem, Stack, Text } from '@forge/react';

/** What Unison does and what it leaves alone. This is the honest part of the product. */
export function HowItWorks(): React.JSX.Element {
  return (
    <Stack space="space.150">
      <Heading as="h2" size="medium">How it works and what it does not do</Heading>
      <Text weight="semibold">Unison checks facts, not meaning.</Text>
      <Stack space="space.100">
        <Text>What it does</Text>
        <List type="unordered">
          <ListItem>Reads the original page and its translation as you, so it never shows a page you cannot open.</ListItem>
          <ListItem>Finds numbers, percentages, amounts, dates, times, durations, links, email addresses and codes.</ListItem>
          <ListItem>Pairs up matching sections, then compares the facts in each pair. Fixed rules decide every result. No AI model does.</ListItem>
          <ListItem>Shows which edit made the pages disagree, when it can be found in the page history.</ListItem>
          <ListItem>Changes a page only after you preview the change and select Apply. It then reads the page back to confirm.</ListItem>
        </List>
      </Stack>
      <Stack space="space.100">
        <Text>What it does not do</Text>
        <List type="unordered">
          <ListItem>It does not judge tone, grammar or whether a translation reads well.</ListItem>
          <ListItem>It says CANNOT TELL when the pairing is weak or a format can be read two ways. A person decides.</ListItem>
          <ListItem>It does not read macros, images or other content it cannot parse. Each check lists what it left out.</ListItem>
          <ListItem>An agreeing result means the facts match. It does not mean either page is right.</ListItem>
        </List>
      </Stack>
    </Stack>
  );
}
