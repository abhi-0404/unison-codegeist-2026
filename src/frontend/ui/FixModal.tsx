import React, { useEffect, useReducer } from 'react';
import { Box, Button, Inline, LoadingButton, Modal, ModalBody, ModalFooter, ModalHeader, ModalTitle, ModalTransition, SectionMessage, Stack, Text } from '@forge/react';
import type { FindingView, FixResult, PairView } from '../../app/contract';
import { call } from '../api';
import { useSingleFlight } from '../hooks';
import { CLOSED, canClose, fixReducer, type FixState } from '../logic/fix';
import { pairHeadline } from '../logic/headline';
import { canApply, readOnlyFix } from '../logic/states';
import { languageName } from '../logic/languages';
import { ErrorNotice, LoadingBlock } from './Basics';
import { QuoteText } from './Quotes';
import { afterBox, beforeBox } from './styles';
import { errorCopy } from '../logic/errors';

interface Props {
  pair: PairView;
  finding: FindingView;
  onClose: () => void;
  /** Called once the page was written, so the screen behind can show the refreshed result. */
  onApplied: (result: FixResult) => void;
  onRecheck: () => void;
}

function opening(): FixState {
  return fixReducer(CLOSED, { type: 'open' });
}

/** Preview, then apply, then the read-back. The write needs a click on Apply and nothing else triggers it. */
export function FixModal({ pair, finding, onClose, onApplied, onRecheck }: Props): React.JSX.Element {
  const [state, dispatch] = useReducer(fixReducer, undefined, opening);
  const { run } = useSingleFlight();
  const source = languageName(pair.source.lang);
  const target = languageName(pair.target.lang);
  const at = {
    key: finding.key,
    sourceId: pair.source.id,
    targetId: pair.target.id,
    sourceVersion: pair.source.version,
    targetVersion: pair.target.version,
  };

  useEffect(() => {
    let live = true;
    void call('previewFix', at).then((result) => {
      if (!live) return;
      dispatch(result.ok ? { type: 'previewed', preview: result.data } : { type: 'failed', code: result.code, message: result.message });
    });
    return () => {
      live = false;
    };
    // The preview belongs to one finding at one pair of versions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finding.key]);

  const apply = (): void => {
    if (state.step !== 'preview') return;
    const { preview } = state;
    dispatch({ type: 'apply' });
    void run(async () => {
      const result = await call('applyFix', {
        key: preview.key,
        sourceId: pair.source.id,
        targetId: pair.target.id,
        sourceVersion: preview.sourceVersion,
        targetVersion: preview.targetVersion,
        newText: preview.newText,
      });
      if (result.ok) {
        dispatch({ type: 'applied', result: result.data });
        onApplied(result.data);
      } else {
        dispatch({ type: 'failed', code: result.code, message: result.message });
      }
    });
  };

  const close = (): void => {
    if (canClose(state)) onClose();
  };

  const preview = state.step === 'preview' || state.step === 'applying' ? state.preview : state.step === 'failed' ? state.preview : undefined;
  const applying = state.step === 'applying';
  const readOnly = preview !== undefined && !canApply(preview);
  const readOnlyText = readOnlyFix(target);

  return (
    <ModalTransition>
      <Modal onClose={close} width="large">
        <ModalHeader>
          <ModalTitle>{state.step === 'done' ? `${target} page updated` : 'Suggested fix'}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.200">
            {state.step === 'loading' ? <LoadingBlock label="Preparing the change" /> : null}

            {readOnly && state.step !== 'done' && state.step !== 'failed' ? (
              <SectionMessage appearance="warning" title={readOnlyText.title}>
                <Text>{readOnlyText.body}</Text>
              </SectionMessage>
            ) : null}

            {preview && state.step !== 'done' ? (
              <Stack space="space.200">
                <Text>
                  {readOnly ? `Unison would replace one fact on the ${target} page.` : `Unison will replace one fact on the ${target} page. Nothing else on the page changes. The change is not made until you select Apply.`}
                </Text>
                <Inline space="space.150" shouldWrap>
                  <Box xcss={beforeBox}>
                    <Stack space="space.075">
                      <Text size="small" weight="semibold" color="color.text.subtle">Now on the {target} page</Text>
                      <QuoteText quote={preview.before} tone="color.text.danger" />
                    </Stack>
                  </Box>
                  <Box xcss={afterBox}>
                    <Stack space="space.075">
                      <Text size="small" weight="semibold" color="color.text.subtle">After the fix</Text>
                      <QuoteText quote={preview.after} tone="color.text.success" />
                    </Stack>
                  </Box>
                </Inline>
                <Text size="small" color="color.text.subtle">
                  {`Based on the ${source} page at version ${preview.sourceVersion} and the ${target} page at version ${preview.targetVersion}. If either page changes first, Unison asks you to check again instead of writing.`}
                </Text>
              </Stack>
            ) : null}

            {state.step === 'failed' ? <ErrorNotice code={state.code} message={state.message} /> : null}

            {state.step === 'done' ? <DoneMessage result={state.result} target={target} source={source} /> : null}
          </Stack>
        </ModalBody>
        <ModalFooter>
          {state.step === 'done' ? (
            <Button appearance="primary" onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button appearance="subtle" isDisabled={applying} onClick={close}>
                {state.step === 'failed' || readOnly ? 'Close' : 'Cancel'}
              </Button>
              {state.step === 'failed' && errorCopy(state.code).next === 'recheck' ? (
                <Button appearance="primary" onClick={() => { onClose(); onRecheck(); }}>Check again</Button>
              ) : null}
              {preview && state.step !== 'failed' && !readOnly ? (
                <LoadingButton appearance="primary" isLoading={applying} isDisabled={applying} onClick={apply}>
                  {`Apply to the ${target} page`}
                </LoadingButton>
              ) : null}
            </>
          )}
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
}

function DoneMessage({ result, target, source }: { result: FixResult; target: string; source: string }): React.JSX.Element {
  const headline = pairHeadline(result.pair.counts, source, target);
  return (
    <Stack space="space.200">
      {result.confirmed ? (
        <SectionMessage appearance="success" title="Change applied and confirmed">
          <Text>{`Unison read the ${target} page back and it holds the new text. It is now version ${result.newVersion}.`}</Text>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="warning" title="Change saved, but not confirmed">
          <Text>{`Unison saved the change but could not confirm it by reading the ${target} page back. Open the page and check the text before you rely on it.`}</Text>
        </SectionMessage>
      )}
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">Result of checking again</Text>
        <Text weight="semibold">{headline.title}</Text>
        {headline.detail ? <Text color="color.text.subtle">{headline.detail}</Text> : null}
      </Stack>
    </Stack>
  );
}
