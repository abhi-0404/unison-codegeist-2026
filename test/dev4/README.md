# Unison dev set 4 (blind)

60 new synthetic page pairs: English source against a German, French or Spanish translation, 20 per language. The set measures how the engine does on pages it has not been tuned on: false alarms on clean pages (including re-sorted tables) and catches of planted errors (including values swapped between rows).

## Blindness

The author read only `test/dev3/README.md`, `test/dev3/pairs.ts`, `run.ts`, `validate.test.ts`, the first 80 lines of `test/dev3/de.ts`, `bench/types.ts` and `test/dev/markup.ts`. The engine (`src/`), the benchmark pairs, its score output, `EVAL.md`, the audit notes, diffs and other tests were not opened, and neither the engine nor `run.ts` was run on these pairs. The author's general project instructions (the five verdicts, that the engine is deterministic) were known, and the session context showed the git status file list and recent commit subject lines, two of which mention engine behaviour (day counts across languages, currency changes).

`FROZEN.txt` holds the SHA-256 of `de.ts`, `fr.ts` and `es.ts`. If the engine disagrees with a label, check the label first and change it only for a real labelling error, never to make the engine pass. Record any such change here.

## What it is

- Every name, address and code is fictional (example.com only). Any result is a result on synthetic data.
- Same pair shape as `bench/types.ts`, pages in the markup of `test/dev/markup.ts`.
- Topics: handbooks, IT runbooks, price lists, legal notices, travel, product docs, meeting notes, onboarding checklists, safety rules, customer support, finance.
- Clean pairs differ as translations do: number, date and clock styles, number words, units, ranges written with words, rephrased clauses, and tables re-sorted alphabetically in the target language (tag `resorted`).

## Mix

| Category | Pairs | Per language | Meaning |
|---|---|---|---|
| clean | 36 | 12 | Every fact agrees. Unlabelled. At least 6 are re-sorted (see the validate output). |
| error | 18 | 6 | 1 or 2 planted errors: swapped values between neighbouring rows or items (tag `swap`, 2 per language), changed numbers, months, currencies, rates, units, emails, URL paths, dropped and added facts. |
| trap | 6 | 2 | One CANNOT TELL each: English slash date against a long date (twice), months against weeks, business days against days, a year against 52 weeks, a month against 30 days. |

## How labels were decided

Written by reading both pages as a careful bilingual person would, before any engine run, following the dev3 conventions:

- DIFFERS: same kind of fact in the same place with another value, unit or currency. A swap is two DIFFERS, one per line.
- MISSING and EXTRA: a fact in one page has no counterpart in the other.
- CANNOT TELL: the facts cannot be compared exactly.
- AGREES (no label): equal after locale, clock, number word and exact unit conversion.
- Quotes are the smallest span a person would underline (value with its unit or currency; a bare number where the cell holds only a number). Each quote occurs once in its page.
- `expectedAgrees` is a hand count and a lower bound.

Judgment calls:

- A changed data size or distance unit (`250 MB` to `250 GB`, `90 km` to `90 millas`) and a changed speed are typed `number`, because there is no unit fact type.
- `12 months` against `eines Jahres` (d4-de-11) and `a week` against `7 días` (d4-es-09) are exact conversions, so clean.
- `1 year` against `52 semaines` (d4-fr-20) and `1 month` against `30 días` (d4-es-20) are CANNOT TELL.
- A dropped "business" (d4-fr-19) is CANNOT TELL, not DIFFERS.

## Run

From `app/`:

- `node --import ./test/register.mjs --test test/dev4/validate.test.ts` checks the set.
- `node --import ./test/register.mjs test/dev4/run.ts [--detail|--report]` runs the engine on it.
