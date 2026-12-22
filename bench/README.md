# Unison frozen benchmark

72 synthetic page pairs: English source against a German, French or Spanish translation, 24 per language.

## What it is

- The pages are invented. They are not real Confluence pages, and every name, address and number is fictional (example.com only). Any result is a result on synthetic data.
- Each pair holds the two pages in the small markup of `test/dev/markup.ts`, a list of expected findings, and a note.
- Everything not listed in `expected` is expected to agree. An empty list is a clean pair.
- The set is frozen. `FROZEN.txt` holds the SHA-256 of each pairs file. It was meant to be run once, after the rules were done. In practice it has been run 13 times while rules were tuned on separate development sets; `../EVAL.md` lists every run. Do not edit a pair to make the engine pass.

## How labels were decided

Labels were written by reading the two pages as a careful bilingual person would, before and without running the engine. The author did not open the engine source, its tests or its results.

- DIFFERS: the same kind of fact, in the same place, has a different value.
- MISSING and EXTRA: a fact in one page has no counterpart in the aligned text of the other.
- CANNOT TELL: the two facts cannot be compared exactly. Used for 1 month against 30 days, business days against calendar days, and a bare `1.000` or an English slash date such as `03/04/2026`.
- AGREES (no label): same value after locale, clock, spelling-out and unit conversion. 2 weeks equals 14 days, "quinze jours" is two weeks, `1.000` in German is `1,000` in English, `75 minutes` is `1 h 15`.
- English separators on a German or French page (`1,000`, `45,500 €`) are labelled DIFFERS because the target locale reads them as decimals. CANNOT TELL would also be defensible there.
- Quotes are the smallest span a person would underline. A plain number keeps its unit word (`800 kg`) because weights and lengths are not a fact type. A scorer should match a finding to a label by the same type and by overlap of the quote with the engine's quote, not by exact string.
- `expectedAgrees` (clean pairs only) is a hand count and a lower bound. It leaves out articles such as "one" and "un", and idioms.

## Mix

| Category | Pairs | Meaning |
|---|---|---|
| clean | 24 | Natural, free translations with no error. Reordered clauses, number words against digits, local formats. |
| error | 27 | 1 to 3 planted errors each, in prose, lists and tables. |
| trap | 21 | Look wrong or look right but are not what they seem. |

Labelled findings: 43 DIFFERS, 5 MISSING, 4 EXTRA, 8 CANNOT TELL (run `node --test bench/validate.test.ts` for the full tag and type counts).

Traps cover: 1,000 against 1.000 in the right and the wrong locale, four-digit numbers without a separator (Spanish), narrow no-break space separators, 2 weeks against 14 days, 1 month against 30 days, business against calendar days, `03/04/2026`, moved sections, reordered lists, merged paragraphs, extra and missing sections, idioms (quinze jours, huit jours, acht Tage, ocho dias, quince dias, once), articles that look like numbers (un, une, einer), currency symbol positions, 12 and 24 hour clocks, ranges, localised URLs.

## Hard cases

These are expected to defeat a simple rule engine: swapped values that all still appear on the page (de-16, es-16, de-17), the same wrong amount that also appears correctly elsewhere (es-09), `75 minutes` against `1 h 15` (fr-04), `€0` against "gratuit" (fr-05), `10,000` written as "diez mil euros" (es-08), "halb acht" for 7:30 (de-08), transposed digits in codes and addresses (es-15).

## Judgment calls

Labels a second reader could reasonably change: de-19, fr-19 (wrong-locale separators), es-19 (bare 1.000 on an English page), de-23, fr-20, fr-21, es-21 (idioms for a week or two weeks), fr-23 (localised URLs), de-20 and es-24 (business against calendar days as CANNOT TELL rather than DIFFERS).

## Files

- `types.ts`: the pair shape.
- `pairs/de.ts`, `pairs/fr.ts`, `pairs/es.ts`: the pairs.
- `index.ts`: exports `PAIRS`.
- `validate.test.ts`: checks ids, quotes, language balance, line counts and mix. Run `node --test bench/validate.test.ts` from `app/`.
