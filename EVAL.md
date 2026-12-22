# Evaluation

Date: 22 Dec 2026.

This file reports how well Unison's deterministic engine does on a frozen benchmark. Read the limits below before the numbers.

## Limits of this benchmark (read first)

- **The pairs are synthetic.** They are invented page pairs, not real Confluence pages. Every name, address and number is fictional. Any result here is a result on synthetic data. It is not a claim about real handbooks.
- **72 pairs:** an English page against a German, French or Spanish page, 24 per language. Mix: 24 clean, 27 with planted errors, 21 traps. 60 problems are labelled (43 DIFFERS, 5 MISSING, 4 EXTRA, 8 CANNOT TELL). Source: [bench/README.md](bench/README.md).
- **The benchmark was frozen before the rules were final.** Labels were written before and without running the engine. `bench/FROZEN.txt` holds the SHA-256 of each pairs file, and `pnpm bench` stops if a pair file changed.
- **The benchmark has been run 14 times** (3 on 20 Dec, 11 on 22 Dec, listed under Results). Engine rules changed between runs, tuned on separate development sets, never on these pairs. Treat the numbers as a development result, not a blind test.
- **"Clean" means no labelled problem:** 24 clean pairs plus 11 trap pairs that carry no label make 35 pairs without a labelled problem.
- **False alarms are the main weakness.** Unison flags many clean pairs, and a person has to review each one.
- **Some labels are judgment calls.** [bench/README.md](bench/README.md) lists them.

## How to reproduce

From `app/` (pnpm only):

```powershell
pnpm install
pnpm bench     # frozen benchmark, prints the numbers below
pnpm test      # unit tests and benchmark file checks
```

`pnpm bench --detail` is not part of this report. Do not edit anything in `bench/pairs/`.

## What the scorer counts

From `bench/score.ts`:

- A finding matches a label when the fact type is the same and the quotes overlap as whole words.
- **Right verdict:** a labelled problem found with the labelled verdict.
- **Flagged, other verdict:** found, but with a different verdict.
- **Missed:** a labelled problem Unison did not flag.
- **False alarm:** a DIFFERS, MISSING or EXTRA that matches no label.
- **Needless CANNOT TELL:** a CANNOT TELL that matches no label.
- **Digit-matching baseline:** compares the digits on both pages and ignores words, formats and positions. It flags a pair when the sorted digit groups differ.

## Results

### Run 14, 22 Dec 2026 (current engine, same numbers as run 13)

Command: `pnpm bench` (from `app/`), after a day of fixes from an independent audit and a code review. The rules were tuned on `test/dev4/` and on the audit's own examples, never on these pairs.

- Run 11 fell to 48 right verdicts. Values that only trade places between lines had become CANNOT TELL, because the usual cause is a list that was sorted again, and the offered fix could break a correct page.
- Run 12 was back at 52 after line names (Taxi, Berlin) were used to tell a real swap from a re-sorted list.
- Run 13 gave 53 right verdicts and 13 false alarms (was 22), after rules for re-sorted rows, French clock times such as `16 h 42`, sort order and units. We did not open the pairs, so we cannot say which rule helped most.

| Measure | Unison | Digit-matching baseline |
|---|---|---|
| Pairs | 72 (37 with a labelled problem, 35 without) | 72 |
| Labelled problems | 60 | not scored per fact |
| Right verdict | 53 | not scored per fact |
| Flagged, other verdict | 4 | not scored per fact |
| Missed | 3 | not scored per fact |
| False alarms | 13 | not scored per fact |
| Needless CANNOT TELL | 26 | not scored per fact |
| Facts reported as AGREES | 436 | not scored per fact |
| Pairs with a labelled problem that were flagged | 37 of 37 | 31 of 37 |
| Pairs without a labelled problem that were flagged | 14 of 35 | 22 of 35 |

The digit baseline only says that a pair differs somewhere. Unison names the fact, quotes both pages and gives a verdict per fact.

### Run history

| Run | Date | When | Right verdict (of 60) | Missed | False alarms | Needless CANNOT TELL | Flagged without a labelled problem (of 35) |
|---|---|---|---|---|---|---|---|
| 1 | 20 Dec | first run | 51 | 3 | 47 | 17 | 19 |
| 2 | 20 Dec | during review fixes | not recorded | not recorded | not recorded | not recorded | not recorded |
| 3 | 20 Dec | after review fixes | 52 | 3 | 43 | 20 | 18 |
| 4 | 22 Dec | before the dev2 fixes | 52 | 3 | 43 | 20 | 18 |
| 5 | 22 Dec | by our tester while the fixes were in progress | not recorded | not recorded | 37 | 21 | 15 |
| 6 | 22 Dec | after dev2 fixes, cycle 1 | 52 | 3 | 36 | 21 | 15 |
| 7 | 22 Dec | after dev2 fixes, cycle 2 (years, section references, German compound durations, fortnight) | 52 | 3 | 36 | 21 | 15 |
| 8 | 22 Dec | after dev3 fixes (guessing rules may only say CANNOT TELL; currencies) | 52 | 3 | 22 | 27 | 15 |
| 9 | 22 Dec | no engine change | 52 | 3 | 22 | 27 | 15 |
| 10 | 22 Dec | `8 days` against "acht Tage" is CANNOT TELL | 52 | 3 | 22 | 27 | 15 |
| 11 | 22 Dec | after the audit fixes: values that trade places between lines are CANNOT TELL | 48 | 3 | 22 | 27 | 15 |
| 12 | 22 Dec | after code review fixes, line names decide swaps | 52 | 3 | 22 | 27 | 15 |
| 13 | 22 Dec | re-sorted rows, French clock times, sort order, units | 53 | 3 | 13 | 26 | 14 |
| 14 | 22 Dec | after the last code review (current engine) | 53 | 3 | 13 | 26 | 14 |

Runs 1, 3 and 4 come from `docs/HANDOFF.md` and the lead's command output. Run 5 recorded only three numbers (in `docs/audit/claims-check.md`).

On the second development set, the two cycles moved false alarms from 88 to 4 and flagged pairs without a labelled problem from 22 of 33 to 2 of 33, with 0 missed (`node --import ./test/register.mjs test/dev2/run.ts`). The frozen benchmark moved much less (43 to 36 false alarms). That gap is the honest measure of how well the rules carry over to text they were not tuned on.

On the third development set (`node --import ./test/register.mjs test/dev3/run.ts`), the dev3 round moved false alarms from 39 to 2 and flagged clean pairs from 17 of 36 to 11 of 36, with 33 of 33 labelled problems right and 0 missed. Needless CANNOT TELL rose from 11 to 20: the price of letting the guessing rules only ask a person, never agree. On the frozen benchmark, run 8 moved false alarms from 36 to 22 and needless CANNOT TELL from 21 to 27; right verdicts and misses did not change.

## Two blind sets, before and after (22 Dec 2026)

Two new synthetic sets were written without access to the engine or the benchmark, and hashed before any engine run. "Before" is the engine at the start of the evening. The "after" columns are the first run of a changed engine on that set.

| Measure | dev4 before (60 pairs) | dev4 after | dev5 before (45 pairs) | dev5 after |
|---|---|---|---|---|
| Right verdict | 37 of 41 | 29 of 41 | 22 of 28 | 23 of 28 |
| Flagged, other verdict | 2 | 12 | 0 | 1 |
| Missed | 2 | 0 | 6 | 4 |
| False alarms | 55 | 34 | 37 | 4 |
| Needless CANNOT TELL | 52 | 72 | 15 | 27 |
| Clean pairs flagged | 18 of 36 | 17 of 36 | 9 of 27 | 9 of 27 |

- The dev4 "after" run came before the last round of rules. Those rules were then tuned on dev4, which now gives 41 of 41 and 7 false alarms. That is a tuned result, not evidence.
- dev5 has not been used for tuning. It is the best guide here to unseen pages: far fewer false alarms, but more CANNOT TELL, and one clean pair in three still has something for a person to look at.

## Cross-language matrix

`test/engine/matrix.test.ts` runs the real extractor over all 12 ordered language pairs and eight fact types (days, months, hours, money, percentages, dates, times, codes). It checks that an equal value agrees, a changed value is flagged, the verdict stays the same when the pages swap, and an applied fix makes the pair agree without touching other text. The sentences are short and written by us, so this is a regression check, not an accuracy measure. It found one real bug: English `8 days` against German "acht Tage" gave DIFFERS, because the phrase was only read as a week. It now gives CANNOT TELL; `7 days` still agrees.

## Tests

Command: `pnpm test` (from `app/`), 22 Dec 2026, after all of the day's changes.

| Measure | 22 Dec 2026 |
|---|---|
| Tests | 861 |
| Pass | 860 |
| Fail | 0 |
| Todo | 1 (`de-date-styles-swapped-order`, a safe CANNOT TELL) |

Typecheck: `pnpm exec tsc --noEmit` exits with no errors (22 Dec 2026).

The tests include an end-to-end judge path on fakes (`test/e2e/judge-path.test.ts`, 11 tests): sample pages, DIFFERS with both quotes, cause, preview, apply with read-back, a refused write after a version change, a hidden page that leaks nothing, and sample removal.

## What these numbers do not show

- They do not show accuracy on real pages. The pairs are synthetic.
- They do not show that a page is correct. Unison checks facts, not meaning.
- The development sets in `test/dev/`, `test/dev2/`, `test/dev3/` and `test/dev4/` were used to tune the rules, so their scores are not evidence of accuracy. The frozen benchmark is the better guide.
- A fix is never applied without a preview and a person's click, but a person who accepts a false alarm can still make a wrong edit. The page history keeps the old version.
