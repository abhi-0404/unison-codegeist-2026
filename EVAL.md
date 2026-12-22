# Evaluation

Date: 22 Dec 2026.

This file reports how well Unison's deterministic engine does on a frozen benchmark. Read the limits below before the numbers.

## Limits of this benchmark (read first)

- **The pairs are synthetic.** They are invented page pairs, not real Confluence pages. Every name, address and number is fictional. Any result here is a result on synthetic data. It is not a claim about real handbooks.
- **72 pairs:** an English page against a German, French or Spanish page, 24 per language. Mix: 24 clean, 27 with planted errors, 21 traps. 60 problems are labelled (43 DIFFERS, 5 MISSING, 4 EXTRA, 8 CANNOT TELL). Source: [bench/README.md](bench/README.md).
- **The benchmark was frozen before the rules were final.** Labels were written before and without running the engine. `bench/FROZEN.txt` holds the SHA-256 of each pairs file, and `pnpm bench` stops if a pair file changed.
- **The benchmark has been run 7 times** (3 on 20 Dec, 4 on 22 Dec, listed under Results). Engine rules changed between runs, tuned on separate development sets, never on these pairs. Treat the numbers as a development result, not a blind test.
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

### Runs 6 and 7, 22 Dec 2026 (current engine)

Command: `pnpm bench` (from `app/`), after the false-alarm fixes described in `test/dev2/FIXES.md` (run 6 after cycle 1, run 7 after cycle 2; both printed the same numbers). Those fixes were made on a second development set (`test/dev2/`, 60 synthetic pairs written without access to this benchmark).

| Measure | Unison | Digit-matching baseline |
|---|---|---|
| Pairs | 72 (37 with a labelled problem, 35 without) | 72 |
| Labelled problems | 60 | not scored per fact |
| Right verdict | 52 | not scored per fact |
| Flagged, other verdict | 5 | not scored per fact |
| Missed | 3 | not scored per fact |
| False alarms | 36 | not scored per fact |
| Needless CANNOT TELL | 21 | not scored per fact |
| Facts reported as AGREES | 430 | not scored per fact |
| Pairs with a labelled problem that were flagged | 37 of 37 | 31 of 37 |
| Pairs without a labelled problem that were flagged | 15 of 35 | 22 of 35 |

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

Runs 1, 3 and 4 come from `docs/HANDOFF.md` and the lead's command output. Run 5 recorded only three numbers (in `docs/audit/claims-check.md`).

On the second development set, the two cycles moved false alarms from 88 to 4 and flagged pairs without a labelled problem from 22 of 33 to 2 of 33, with 0 missed (`node --import ./test/register.mjs test/dev2/run.ts`). The frozen benchmark moved much less (43 to 36 false alarms). That gap is the honest measure of how well the rules carry over to text they were not tuned on.

## Tests

Command: `pnpm test` (from `app/`), 22 Dec 2026, after all of the day's changes.

| Measure | 22 Dec 2026 |
|---|---|
| Tests | 524 |
| Pass | 523 |
| Fail | 0 |
| Todo | 1 (`de-date-styles-swapped-order`, a safe CANNOT TELL) |

Typecheck: `pnpm exec tsc --noEmit` exits with no errors (22 Dec 2026).

The tests include an end-to-end judge path on fakes (`test/e2e/judge-path.test.ts`, 11 tests): sample pages, DIFFERS with both quotes, cause, preview, apply with read-back, a refused write after a version change, a hidden page that leaks nothing, and sample removal.

## What these numbers do not show

- They do not show accuracy on real pages. The pairs are synthetic.
- They do not show that a page is correct. Unison checks facts, not meaning.
- The development sets in `test/dev/` and `test/dev2/` were used to tune the rules, so their scores are not evidence of accuracy. The frozen benchmark is the better guide.
- A fix is never applied without a person's click, so a false alarm costs review time, not a wrong edit.
