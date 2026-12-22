# Unison dev set 2 (harder)

60 synthetic page pairs: English source against a German, French or Spanish translation, 20 per language. It exists to tune the engine on realistic free translations without looking at the frozen benchmark in `bench/`. It is not related to that benchmark and shares no pair with it or with `test/dev/clean.ts`.

## What it is

- The pages are invented. Every name, number, phone number, address and code is fictional (example.com only). Any result is a result on synthetic data.
- Same pair shape as `bench/types.ts`: two pages in the markup of `test/dev/markup.ts`, a list of expected findings, a note. Everything not listed is expected to agree. An empty list is an unlabelled (clean) pair.
- Topics: HR handbook, policies, pricing tables, IT runbooks, travel, finance, release notes, contact pages, legal notices.

## Mix

| Category | Pairs | Meaning |
|---|---|---|
| clean | 30 | Free, natural translations with no error: reordered clauses, number words against digits, local number, date, time and currency formats, ordinals (1st, 1er, 1., 3.º), version strings, phone numbers, addresses, page references, `Article 5(2)`, `24/7`, partial dates (`31.12.`), ranges (`9-17`, `9 bis 17 Uhr`), `Viertel nach drei`, footnotes, tables, numbered section headings. |
| error | 18 | 1 to 3 planted errors each (changed or transposed digits, wrong unit, changed month, dropped fact, added fact), in prose, bullets and tables. |
| trap | 12 | 9 labelled (CANNOT TELL for 3 months against 13 weeks, an English slash date, business days against days, 2 months against 60 days; DIFFERS for a changed currency, `70 minutes` against `1 h 20`, `soixante-dix` against `quatre-vingt-dix`, `13 days` against `treinta días`, 11 pm against 11:00) and 3 that look wrong but agree (de-20, fr-19, es-17). |

Each language has 10 clean, 6 error and 4 trap pairs. Labelled findings: 35 DIFFERS, 5 MISSING, 4 EXTRA, 4 CANNOT TELL (48 in all). `node --import ./test/register.mjs --test test/dev2/validate.test.ts` prints the exact counts.

## How labels were decided

Labels were written by reading the two pages as a careful bilingual person would, before and without running the engine. The author did not read the engine source or its tests. The scoring rules are those of `bench/score.ts`, and the label conventions follow `bench/README.md`:

- DIFFERS: the same kind of fact, in the same place, has a different value, unit or currency.
- MISSING and EXTRA: a fact in one page has no counterpart in the other.
- CANNOT TELL: the facts cannot be compared exactly (1 month against 30 days type cases, business against calendar days, an English slash date).
- AGREES (no label): equal after locale, clock, number-word and unit conversion. A fortnight is `vierzehn Tage`, `une heure et demie` is 90 minutes, `Viertel vor neun` is 8:45, `Art. 5 Abs. 2` is Article 5(2), `24 h/24 et 7 j/7` is 24/7.
- Quotes are the smallest span a person would underline. `expectedAgrees` (unlabelled pairs only) is a hand count and a lower bound that only counts clearly typed facts (money, percent, date, time, duration, email, url, codes); `run.ts` reports pairs that fall below it.
- Judgment calls a second reader could change are listed at the end of `REPORT.md`.

The labels are frozen. If the engine disagrees with a label, check the label first and change it only for a real labelling error, never to make the engine pass.

## Files

- `pairs.ts`: exports `PAIRS` (the three files below joined). `de.ts`, `fr.ts`, `es.ts`: the pairs.
- `run.ts`: runs the engine on every pair with the bench scorer. From `app/`:
  - `node --import ./test/register.mjs test/dev2/run.ts` prints the scores.
  - add `--detail` for one line per problem, or `--report` for the markdown tables used in `REPORT.md`.
- `validate.test.ts`: checks ids, verdict and type names, that every quote occurs in its page, line counts, language balance and the mix. Run `node --import ./test/register.mjs --test test/dev2/validate.test.ts`.
- `REPORT.md`: the engine run on this set, for the engine fixer.
