import React from 'react';
import { Box, Stack, Text } from '@forge/react';
import type { Quote } from '../../app/contract';
import { splitQuote } from '../logic/findings';
import type { TextTone } from '../logic/verdicts';
import { quoteColumn } from './styles';

/** A sentence with the fact in bold and in the colour of its verdict. */
export function QuoteText({ quote, tone }: { quote: Quote; tone: TextTone }): React.JSX.Element {
  const parts = splitQuote(quote);
  return (
    <Text>
      {parts.before}
      {parts.fact ? (
        <Text as="strong" color={tone}>
          {parts.fact}
        </Text>
      ) : null}
      {parts.after}
    </Text>
  );
}

/** One language's side of a finding. */
export function QuoteColumn({
  language,
  quote,
  tone,
  emptyText,
  xcss = quoteColumn,
}: {
  language: string;
  quote?: Quote;
  tone: TextTone;
  emptyText: string;
  xcss?: typeof quoteColumn;
}): React.JSX.Element {
  return (
    <Box xcss={xcss}>
      <Stack space="space.075">
        <Text size="small" weight="semibold" color="color.text.subtle">
          {language}
        </Text>
        {quote ? (
          <QuoteText quote={quote} tone={tone} />
        ) : (
          <Text as="em" color="color.text.subtle">
            {emptyText}
          </Text>
        )}
      </Stack>
    </Box>
  );
}
