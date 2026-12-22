# Unison dev set 5 (blind)

45 fresh synthetic page pairs: English source against a German, French or Spanish translation, 15 per language. They imitate ordinary company pages (policies, runbooks, price lists, schedules, safety rules, release notes, event pages, contracts, FAQs) as a professional translator would naturally render them.

## Blindness

Written without opening the engine (`src/`), the benchmark pairs, its README, the evaluation or project docs, `test/dev4` or any other test. Read for format only: the dev3 README, pairs, runner, validator and the first 80 lines of `de.ts`, `bench/types.ts`, `test/dev/markup.ts`. The engine and the runner were not run on these pairs. The set is frozen: hashes are in `FROZEN.txt`. Change a label only for a real labelling error, never to make the engine pass.

All names, numbers and addresses are fictional (example.com only).

## Mix

Per language: 9 clean, 5 with 1 or 2 planted errors, 1 CANNOT TELL trap (45 pairs: 27 / 15 / 3). Some clean pairs re-sort table rows or list items; errors include swapped values, wrong units, wrong months, stale prices, dropped and added facts, a translated email address and URL path. The traps are: one month against 30 days, an English slash date against a long date, 3 business days against 3 days.

Label conventions follow dev3.

## Running

From `app/`:

- `node --import ./test/register.mjs --test test/dev5/validate.test.ts`
- `node --import ./test/register.mjs test/dev5/run.ts` (add `--detail` or `--report`)
