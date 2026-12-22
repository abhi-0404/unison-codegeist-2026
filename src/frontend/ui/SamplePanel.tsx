import React, { useState } from 'react';
import { Heading, Label, LoadingButton, Select, Stack, Text } from '@forge/react';
import type { ErrorCode, LinkedSet } from '../../app/contract';
import { call } from '../api';
import { useLoad, useSingleFlight } from '../hooks';
import { SAMPLE_CREATING, SAMPLE_NO_SPACES, spacesState } from '../logic/states';
import { ErrorNotice, LoadingBlock } from './Basics';

interface Option {
  label: string;
  value: string;
}

/** Creates the sample pages in a space the person picks. They go through the same check as real pages. */
export function SamplePanel({ onCreated, headingLevel = 'h2' }: { onCreated: (set: LinkedSet) => void; headingLevel?: 'h2' | 'h3' }): React.JSX.Element {
  const spaces = useLoad(() => call('listSpaces', {}), []);
  const [spaceId, setSpaceId] = useState('');
  const [touched, setTouched] = useState(false);
  const [failure, setFailure] = useState<{ code: ErrorCode; message: string } | null>(null);
  const { busy, run } = useSingleFlight();

  const choices = spaces.state.status === 'ready' ? spacesState(spaces.state.data) : null;
  const options: Option[] = choices?.kind === 'choose' ? choices.options : [];
  const chosen = options.find((o) => o.value === spaceId) ?? null;

  const create = (): void => {
    setTouched(true);
    setFailure(null);
    if (spaceId === '') return;
    void run(async () => {
      const result = await call('createSample', { spaceId });
      if (result.ok) onCreated(result.data);
      else setFailure({ code: result.code, message: result.message });
    });
  };

  return (
    <Stack space="space.150">
      <Heading as={headingLevel} size="small">Try it with sample pages</Heading>
      <Text color="color.text.subtle">
        Creates a small set of linked pages in the space you choose. They are checked like any other pages, and you can remove them at any time.
      </Text>
      {spaces.state.status === 'loading' ? <LoadingBlock label="Loading spaces" /> : null}
      {spaces.state.status === 'error' ? <ErrorNotice code={spaces.state.code} message={spaces.state.message} onRetry={spaces.reload} /> : null}
      {choices?.kind === 'none' ? <Text>{SAMPLE_NO_SPACES}</Text> : null}
      {choices?.kind === 'choose' ? (
        <Stack space="space.150">
          <Stack space="space.050">
            <Label labelFor="sample-space">Space for the sample pages</Label>
            <Select
              inputId="sample-space"
              options={options}
              value={chosen}
              placeholder="Choose a space"
              isInvalid={touched && spaceId === ''}
              onChange={(option: Option | null) => setSpaceId(option?.value ?? '')}
            />
            {touched && spaceId === '' ? <Text size="small" color="color.text.danger">Choose a space first.</Text> : null}
          </Stack>
          {failure ? <ErrorNotice code={failure.code} message={failure.message} /> : null}
          <Stack alignInline="start">
            <LoadingButton appearance="primary" isLoading={busy} onClick={create}>
              Create sample pages
            </LoadingButton>
          </Stack>
          {busy ? <Text size="small" color="color.text.subtle">{SAMPLE_CREATING}</Text> : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
