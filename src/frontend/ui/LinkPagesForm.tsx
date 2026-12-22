import React, { useState } from 'react';
import { ErrorMessage, Heading, HelperMessage, Label, LoadingButton, RadioGroup, Select, Stack, Text, Textfield } from '@forge/react';
import type { Lang } from '../../engine/types';
import type { LinkedSet } from '../../app/contract';
import { call } from '../api';
import { useSingleFlight } from '../hooks';
import { LANGS, REGIONS, languageName } from '../logic/languages';
import { buildLinkRequest, hasErrors, validateLinkForm, type LinkErrors, type LinkForm, type PageRole } from '../logic/link';
import type { ErrorCode } from '../../app/contract';
import { ErrorNotice } from './Basics';

interface Props {
  pageId: string;
  pageTitle: string;
  /** Language Unison guessed for this page. */
  guessedLang?: Lang;
  /** When set, this page is already known to be the original and its language is fixed. Used to add another translation. */
  fixedSource?: { lang: Lang; region?: string };
  onLinked: (set: LinkedSet) => void;
}

interface Option {
  label: string;
  value: string;
}

const LANG_OPTIONS: Option[] = LANGS.map((l) => ({ label: languageName(l), value: l }));

function regionOptions(lang: string): Option[] {
  const list = REGIONS[lang as Lang];
  return list ? list.map((r) => ({ label: r.label, value: r.code })) : [];
}

function pick(options: Option[], value: string): Option | null {
  return options.find((o) => o.value === value) ?? null;
}

export function LinkPagesForm({ pageId, pageTitle, guessedLang, fixedSource, onLinked }: Props): React.JSX.Element {
  const [form, setForm] = useState<LinkForm>({
    role: 'source',
    thisLang: fixedSource?.lang ?? guessedLang ?? '',
    thisRegion: fixedSource?.region ?? '',
    otherRef: '',
    otherLang: '',
    otherRegion: '',
  });
  const [errors, setErrors] = useState<LinkErrors>({});
  const [failure, setFailure] = useState<{ code: ErrorCode; message: string } | null>(null);
  const { busy, run } = useSingleFlight();

  const change = (patch: Partial<LinkForm>): void => {
    const next = { ...form, ...patch };
    setForm(next);
    if (hasErrors(errors)) setErrors(validateLinkForm(next, pageId));
  };

  const submit = (): void => {
    const found = validateLinkForm(form, pageId);
    setErrors(found);
    setFailure(null);
    if (hasErrors(found)) return;
    void run(async () => {
      const result = await call('linkPages', buildLinkRequest(form, pageId));
      if (result.ok) onLinked(result.data);
      else setFailure({ code: result.code, message: result.message });
    });
  };

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading as="h1" size="large">{fixedSource ? 'Link another translation' : 'Compare this page with a translation'}</Heading>
        <Text color="color.text.subtle">
          Link the original page and one translation. Unison then looks for numbers, dates and other facts that disagree between them. It does not change either page.
        </Text>
      </Stack>

      {failure ? <ErrorNotice code={failure.code} message={failure.message} /> : null}

      <Stack space="space.150">
        <Heading as="h2" size="small">This page</Heading>
        <Text weight="semibold">{pageTitle}</Text>

        {fixedSource ? null : (
          <Stack space="space.050">
            <Heading as="h3" size="xsmall" id="link-role">What is this page?</Heading>
            <RadioGroup
              name="role"
              aria-labelledby="link-role"
              value={form.role}
              options={[
                { name: 'role', value: 'source', label: 'The original page' },
                { name: 'role', value: 'translation', label: 'A translation of another page' },
              ]}
              onChange={(e) => change({ role: e.target.value as PageRole })}
            />
          </Stack>
        )}

        {fixedSource ? (
          <Text>{`Language: ${languageName(fixedSource.lang)}`}</Text>
        ) : (
          <Stack space="space.050">
            <Label labelFor="this-lang">Language of this page</Label>
            <Select
              inputId="this-lang"
              options={LANG_OPTIONS}
              value={pick(LANG_OPTIONS, form.thisLang)}
              placeholder="Choose a language"
              isInvalid={Boolean(errors.thisLang)}
              onChange={(option: Option | null) => change({ thisLang: option?.value ?? '', thisRegion: '' })}
            />
            {errors.thisLang ? <ErrorMessage>{errors.thisLang}</ErrorMessage> : null}
          </Stack>
        )}

        {!fixedSource && regionOptions(form.thisLang).length > 0 ? (
          <Stack space="space.050">
            <Label labelFor="this-region">Region of this page (optional)</Label>
            <Select
              inputId="this-region"
              options={regionOptions(form.thisLang)}
              value={pick(regionOptions(form.thisLang), form.thisRegion)}
              placeholder="Not specified"
              isClearable
              onChange={(option: Option | null) => change({ thisRegion: option?.value ?? '' })}
            />
            <HelperMessage>Unison uses the region to read dates and numbers the way people there write them.</HelperMessage>
          </Stack>
        ) : null}
      </Stack>

      <Stack space="space.150">
        <Heading as="h2" size="small">{form.role === 'source' ? 'The translation' : 'The original page'}</Heading>

        <Stack space="space.050">
          <Label labelFor="other-ref">Link or ID of the other page</Label>
          <Textfield
            id="other-ref"
            value={form.otherRef}
            placeholder="Paste a page link or enter a page ID"
            isInvalid={Boolean(errors.otherRef)}
            onChange={(e) => change({ otherRef: String(e.target.value ?? '') })}
          />
          {errors.otherRef ? <ErrorMessage>{errors.otherRef}</ErrorMessage> : <HelperMessage>Unison opens the page with your permissions, so you need access to it.</HelperMessage>}
        </Stack>

        <Stack space="space.050">
          <Label labelFor="other-lang">Language of the other page</Label>
          <Select
            inputId="other-lang"
            options={LANG_OPTIONS}
            value={pick(LANG_OPTIONS, form.otherLang)}
            placeholder="Choose a language"
            isInvalid={Boolean(errors.otherLang)}
            onChange={(option: Option | null) => change({ otherLang: option?.value ?? '', otherRegion: '' })}
          />
          {errors.otherLang ? <ErrorMessage>{errors.otherLang}</ErrorMessage> : null}
        </Stack>

        {regionOptions(form.otherLang).length > 0 ? (
          <Stack space="space.050">
            <Label labelFor="other-region">Region of the other page (optional)</Label>
            <Select
              inputId="other-region"
              options={regionOptions(form.otherLang)}
              value={pick(regionOptions(form.otherLang), form.otherRegion)}
              placeholder="Not specified"
              isClearable
              onChange={(option: Option | null) => change({ otherRegion: option?.value ?? '' })}
            />
          </Stack>
        ) : null}
      </Stack>

      <LoadingButton appearance="primary" isLoading={busy} onClick={submit}>
        Link pages
      </LoadingButton>
    </Stack>
  );
}
