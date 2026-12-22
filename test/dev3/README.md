# Unison dev set 3 (blind, mostly clean)

60 fresh synthetic page pairs: English source against a German, French or Spanish translation, 20 per language. The set exists to measure false alarms on clean pages honestly, because `test/dev` and `test/dev2` have already been tuned against. It is not related to the frozen benchmark in `bench/` and shares no pair with `test/dev`, `test/dev2` or the benchmark.

## Blindness

The pairs were written without opening the engine (`src/engine/`), the benchmark (`bench/`), or the dev2 report and fixes. Only the file format and the runner structure of dev2 were copied. Nothing here was changed after seeing an engine result, and the labels are frozen: if the engine disagrees with a label, check the label first and change it only for a real labelling error, never to make the engine pass.

## What it is

- The pages are invented. Every name, number, phone number, address and code is fictional (example.com only). Any result is a result on synthetic data.
- Same pair shape as `bench/types.ts`: two pages in the markup of `test/dev/markup.ts`, a list of expected findings, a note. Everything not listed is expected to agree. An empty list is an unlabelled (clean) pair.
- Each page has 4 to 12 blocks (headings, paragraphs, tables, bullet lists) and 6 to 25 markup lines. Source and target have the same table and list blocks.
- Topics: HR handbooks, leave and pay, IT runbooks and security, finance and invoices, travel itineraries and hotels, product specs and release notes, legal clauses and notices, customer support and returns.
- The clean pairs differ the way professional translations do: number formats (decimal comma, thousands dots, spaces and no-break spaces, four-digit amounts without a separator, `1250 €`), clock styles (`6:45 a.m.` and `6:45 Uhr`, `14 h 15`, `14:00 h`), long and short dates (`20 mars 2027`, `03/01/2027` in Spanish day/month/year), spelled-out numbers (`zwei Wochen`, `treizième mois`, `tercera planta`), units (`MB` as `Mo`, `microns` as `Mikrometern`, `US-Dollar` for `$`), `24/7` written out, ranges written with words (`de 9 h à 17 h`), merged and split paragraphs and sentences, idioms, tables of bare numbers and tables with units, ticket and flight codes.

## Mix

| Category | Pairs | Meaning |
|---|---|---|
| clean | 36 | Every fact agrees. Unlabelled. |
| error | 18 | 1 or 2 planted errors each: a changed or transposed number, a changed month, a wrong rate, a dropped fact, an added fact, a translated email address or URL path. |
| trap | 6 | One CANNOT TELL each: 6 months against 26 weeks, an English slash date against a long date (twice), 5 business days against 5 days, 1 month against 4 weeks, 3 months against 90 days. |

Each language has 12 clean, 6 error and 2 trap pairs. `node --import ./test/register.mjs --test test/dev3/validate.test.ts` prints the exact counts of labelled findings.

## How labels were decided

Labels were written by reading the two pages as a careful bilingual person would, before and without running the engine. The scoring rules are those of `bench/score.ts`, and the label conventions follow dev2:

- DIFFERS: the same kind of fact, in the same place, has a different value, unit or currency.
- MISSING and EXTRA: a fact in one page has no counterpart in the other.
- CANNOT TELL: the facts cannot be compared exactly (months against weeks or days, business against calendar days, an English slash date). These are judgment calls and each carries a note saying so.
- AGREES (no label): equal after locale, clock, number-word and unit conversion.
- Quotes are the smallest span a person would underline. `expectedAgrees` (unlabelled pairs only) is a hand count and a lower bound that only counts clearly typed facts; `run.ts` reports pairs that fall below it.

## Files

- `pairs.ts`: exports `PAIRS` (the three files below joined). `de.ts`, `fr.ts`, `es.ts`: the pairs.
- `run.ts`: runs the engine on every pair with the bench scorer. From `app/`:
  - `node --import ./test/register.mjs test/dev3/run.ts` prints the scores.
  - add `--detail` for one line per problem, or `--report` for markdown tables.
- `validate.test.ts`: checks ids, verdict and type names, that every quote occurs in its page, line and block counts, table and list shape, language balance, the exact mix, and that the files contain no long dash characters. Run `node --import ./test/register.mjs --test test/dev3/validate.test.ts`.
