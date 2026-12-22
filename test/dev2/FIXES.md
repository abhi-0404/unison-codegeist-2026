# Engine fixes after the dev2 report

Input: `REPORT.md` (88 false alarms, 22 of 33 clean pairs flagged, 0 misses). Rules were written as general
grammar rules, then checked on dev2 with `node --import ./test/register.mjs test/dev2/run.ts`.
The frozen benchmark was not opened or run. No dev2 pair or label was edited.

## Headline

| | before | after |
|---|---|---|
| Clean (unlabelled) pairs flagged | 22 of 33 | 3 of 33 |
| False alarms | 88 (in 29 pairs) | 5 (in 3 pairs) |
| Labelled problems, right verdict | 45 of 48 | 47 of 48 |
| Labelled problems, other verdict | 3 | 1 |
| Labelled problems, missed | 0 | 0 |
| Needless CANNOT TELL | 0 | 1 |
| AGREES | 616 | 659 |

Engine, dev and dev2 tests: 320 run, 319 pass, 0 fail, 1 todo (the todo existed before).
`pnpm exec tsc --noEmit` is clean for `src/engine`, `test/engine`, `test/dev` and `test/dev2`. The full
`pnpm test` and `tsc` also show failures in `src/frontend`, `src/app` and `test/app` (a missing `BUSY` error
copy, `string | undefined` types, two race tests). Those files belong to another lane and were being edited
while this ran; no engine file is involved.

## Causes, in the order of the report

### 1. Hour ranges and bare hours (40 alarms, fixed)

English `9-17` is two plain numbers. The translation has two times (`9 bis 17 Uhr`, `de 9 a 17 h`) or, in
French, two hour lengths (`9 h-17 h`). Three changes:

- `src/engine/bridge.ts` (new, `bridgeRanges`, called from `compare.ts` `comparePair` step 2b). Among facts
  still unpaired, two plain whole numbers 0-24 that sit next to each other as a range (dash, `to`, `bis`, `a`,
  `al`, `hasta`, `à`, `au`) pair with two times of the other side that also form a range. Equal hours AGREE,
  a different end DIFFERS (type time). A lone number never matches a lone time. Works in both directions.
- `src/engine/facts/quantity.ts` Phase 1b: two hour abbreviations joined as a range (`9 h-17 h`,
  `8 h 30-16 h 30`) are times, not lengths.
- `src/engine/facts/quantity.ts` `rangeSepBetween`: German `von 30 auf 45 Sekunden` is a range for sharing a
  unit (cause 8 of the report, 2 alarms).

### 2. `N hours` against `N heures` / `N horas` (19 alarms, fixed)

French and Spanish read `heures`, `horas` as a time whenever a preposition such as `de`, `a`, `hasta` stood
before the number. Now (`quantity.ts`, `hourIsLength`, `DURATION_LEAD`, `DURATION_TRAIL`):

- an amount or period word before the preposition (`moins de`, `más de`, `máximo de`, `délai de`, `plazo de`)
  makes it a length;
- a following `par`, `por`, `de`, `cada` makes it a length (`20 heures par mois`);
- Spanish `hasta N horas` is a length. The abbreviation `h` keeps the clock reading (`jusqu'à 17 h`),
  and `à 8 heures`, `a las 17 horas` stay times.

### 3. Clock phrasing and spelled-out lengths (fixed except the fortnight)

- `src/engine/facts/times.ts` `spokenClock` (was `halfHour`): `Viertel nach drei`, `Viertel vor neun`,
  `quarter past three`, `quarter to nine`, plus a part of the day (`am Nachmittag`, `in the evening`) which
  settles am or pm. Without it the time stays ambiguous (CANNOT TELL).
- German `am` is no longer read as the English `am` (`drei am Nachmittag` was 3 am): `quantity.ts`
  `matchAmPm` and `times.ts` `clockAt`. Only `a.m.` counts in German.
- `lexicon.ts` `NOON_WORDS`: French `midi` (lower case only, `le Midi` is a region) and German `mittags`.
- `src/engine/facts/idioms.ts` (new, called first in `extract.ts`): `a quarter of an hour`, `half an hour`,
  `an hour and a half`, `Viertelstunde`, `eine halbe Stunde`, `anderthalb Stunden`, `un quart d'heure`,
  `une demi-heure`, `une heure et demie`, `cuarto de hora`, `media hora`, `una hora y media` and `N and a half`
  forms. This also fixes a real bug: `a quarter of an hour` was read as `an hour` (60 minutes), so it would
  have AGREED with `eine Stunde`. A test pins that it now DIFFERS.
- `extract.ts` `inheritMeridian` and `quantity.ts` `inherit`: the pm of a range end applies to its start
  (`1:30-3:00 pm` is 13:30-15:00, `9-5 pm` is 9:00-17:00, `11:00-1:00 pm` is 11:00-13:00).
- Not fixed: `a fortnight` against `vierzehn Tage` (de-10, 1 alarm). `test/engine/facts/durations.test.ts` pins
  `in a fortnight` to no fact, and existing tests may not be changed. Say so if you want that test updated.
- Not fixed: de-09 `Viertel vor neun` against `8:45 am`. The German phrase does not say am or pm, so by the
  engine's rule it is CANNOT TELL. It was a DIFFERS false alarm before, it is one needless CANNOT TELL now.

### 4. Partial and shared-month dates (6 alarms, fixed)

- `dates.ts` `findNumericDates`: German `31.12.` is a date without a year when a date word stands before it
  (`bis zum`, `am`, `ab`, `vom`, `vor`, `nach`, `seit`, `spätestens`, `zwischen`) and the date exists.
  `Abschnitt 4.2.` stays a number. Swiss German (decimal point) is excluded.
- `bridge.ts` day ranges: `10 to 21 August` (two dates) against `del 10 al 21` (two numbers) pair when the
  month is written out somewhere in the block that holds the numbers. If the month is missing or other, no
  bridge and no AGREES.

### 5. Quantity words and idioms (partly fixed)

Fixed:
- `a thousand` against `tausend`: `numbig.ts` `composeDe`, a lower case `tausend` is no longer careful
  (capitalised mid-sentence is still handled in `numtokens.ts`).
- `3rd quarter` against `tercer trimestre`: `idioms.ts` reads ordinal words before `Quartal`/`trimestre`
  in de, fr, es as a number.
- `une seconde validation`: `quantity.ts` drops `une seconde` and `un segundo` when the next word is not a
  function word that can follow a length of time (`SECOND_TRAIL`).
- Phone number `0800 555 777` against its English code: `codes.ts` `ZERO_PHONE`, digit groups after a leading
  zero are one code.
- `versión 2.8.0` against `release 2.8.0`: `codes.ts` `VERSION` also accepts `Release` and `release`.
- `24/7` against `24 h/24 et 7 j/7`: `idioms.ts` reads `N h/N` and `N j/N` as the number N (fr, es).

Not fixed:
- `les deux sites` (fr-18) against English `Both sites`: `deux` is read as a count. Reading `both` as 2 or
  dropping a number word after a definite article would invent or lose facts on other pages.
- `sur un an` (fr-18) against English `year on year`: this can be a real length (`remboursable sur un an`),
  and a translation that changes it to `deux ans` must stay detectable.
- es-01 `por encima de 10 al mes` against `10 hours per month`: the Spanish number has no unit word next to
  it. Matching a bare number to the number inside a length would give CANNOT TELL, not an improvement.

## Wrong verdicts

- fr-16 `6 weeks` against `6 mois` is now DIFFERS: `compare.ts` `durationsCannotMatch`. Days and months pair
  as intervals (a month is 28 to 31 days) and differ only when the intervals do not overlap. `1 month` against
  `30 jours`, `3 months` against `13 weeks`, `2 months` against `60 días` stay CANNOT TELL.
- es-16 `2 hours` against `3 horas` is now DIFFERS (cause 2).
- de-18 `$200` against `200 €` stays CANNOT TELL on purpose. A translation may price in the local currency, and
  the engine has no exchange rate, so a currency change is a question for a person, not a proven error.
  Changing it would also touch every currency pair of the frozen benchmark.

## Safety

- No fix turns a changed value into AGREES. The bridge needs a range on each side and checks every end point;
  a differing end gives DIFFERS. Unit and type differences elsewhere still lead to CANNOT TELL or to findings.
- Adversarial checks (invented): `10-12` against `von 12 bis 10 Uhr` gives two DIFFERS; `9-17` against
  `um 9 Uhr und um 17 Uhr` gives no AGREES; `10 to 21 August` against `del 21 al 10 de agosto` gives CANNOT
  TELL; `a quarter of an hour` against `eine Stunde` and `90 minutes` against `une heure` give DIFFERS.
- The existing property and stress tests, the swapped same-type test and `1 month` against `30 days` all pass.

## Tests added

`test/engine/blind-set-fixes.test.ts`: nine tests, one per cause, with invented sentences.

## Files changed

New: `src/engine/bridge.ts`, `src/engine/facts/idioms.ts`, `test/engine/blind-set-fixes.test.ts`, this file.
Changed: `src/engine/compare.ts`, `src/engine/facts/quantity.ts`, `src/engine/facts/times.ts`,
`src/engine/facts/extract.ts`, `src/engine/facts/dates.ts`, `src/engine/facts/codes.ts`,
`src/engine/facts/numbig.ts`, `src/engine/facts/lexicon.ts`.

## Caveats

- dev2 is a small invented set. Rules like the day-bridge and the German `31.12.` date lead word are general
  but were checked on few examples. A frozen benchmark run is the real test.
- `jusqu'à 8 h` and `up to 8 hours` still differ in type (the abbreviation is read as a clock time after a
  time preposition). That was the existing design and was left alone.

## Cycle 2 (after frozen run 6)

Frozen run 6 after cycle 1: false alarms 43 to 36, needless CANNOT TELL 20 to 21, clean flagged 18 to 15 of 35.
A mock judge found three more causes. The frozen benchmark was not opened or run in this cycle either.

dev2 before and after cycle 2: false alarms 5 to 4 (2 pairs), clean pairs flagged 3 to 2 of 33, right verdict
47 and other verdict 1 (unchanged), missed 0, needless CANNOT TELL 1 (unchanged). Engine, dev and dev2 tests:
326 run, 325 pass, 0 fail, 1 todo (the old `de-date-styles-swapped-order` todo). Full `pnpm test` and
`pnpm exec tsc --noEmit` are clean.

### 1. A natural reorder of different kinds is not a swap

`Section 3 applies to all 12 offices since 2019.` against `Abschnitt 3 gilt seit 2019 für alle 12 Standorte.`
had three plain numbers in a new order, so `flagReordered` made all of them CANNOT TELL.
`src/engine/compare.ts`: `flagReordered` now groups by type, unit and a kind (`numberKind`, `pairKind`):

- `ref`: a number right after a reference word (Section, Abschnitt, Article, Artikel, Art., Kapitel, chapitre,
  capítulo, apartado, §, and similar);
- `year`: a number 1900-2099 written with no separator, no unit, after a cue word (since, in, by, until, seit,
  im, bis, depuis, en, desde, hasta, and similar);
- anything else is an ordinary number.

A pair has a kind only when the source and the target agree on it, otherwise it is an ordinary number, so the
guard is never weaker than before for such a pair. Same-kind swaps (two sections, two years, two plain numbers)
still give CANNOT TELL. The guard itself is unchanged for every other type.

### 2. German compound duration nouns

`25 Urlaubstage` was a plain number, so it did not match `25 days of leave`.
`src/engine/facts/lexicon.ts` `deCompoundUnit` (used by `quantity.ts` `unitAfter`): a German word that ends in
`tage(n)`, `wochen`, `monate(n)`, `stunden` or `minuten` with at least four letters before the ending is a unit
(Urlaubstage, Feiertage, Betriebsstunden). Endings `arbeitstage(n)`, `werktage(n)`, `geschäftstage(n)` are
business days and `kalendertage(n)` calendar days, so business days stay CANNOT TELL against calendar days.
Look-alikes are excluded (Montage, Etagen, Garagen, weekday plurals). Such units carry `fixed`, and a suggested
fix never rewrites them (`format.ts` `formatDurationLike`).
To keep `25 vacation days` in step, the English table also reads one noun before days (`vacation`, `holiday`,
`sick`, `leave`, `paid`, and a few more) as days. Without it `25 vacation days` against `25 Urlaubstage` would
have turned from AGREES into CANNOT TELL.

### 3. `a fortnight`

`idioms.ts`: `a fortnight` is 14 days, and Spanish `una quincena` is too. German `vierzehn Tage` and French
`quinze jours` already read as 14 days, so all four agree. With the lead's approval the row `['in a fortnight', []]`
in `test/engine/facts/durations.test.ts` now expects `duration:14/day=a fortnight`; no other test was changed.

### Not changed

`les deux sites`, `sur un an`, `por encima de 10 al mes` and the de-18 currency verdict: see above, unchanged.
Spanish `quince días` still reads as 14 days (existing idiom); `15 days` against it DIFFERS, which is the old
behaviour and was not touched.

### Tests added

`test/engine/cycle2-fixes.test.ts`: six tests (natural reorders agree, same-kind swaps still CANNOT TELL, a
changed section is DIFFERS, German compounds and look-alikes, business days stay apart, fortnight).

### Files changed in cycle 2

`src/engine/compare.ts`, `src/engine/facts/lexicon.ts`, `src/engine/facts/quantity.ts`,
`src/engine/facts/internal.ts`, `src/engine/facts/format.ts`, `src/engine/facts/idioms.ts`,
`test/engine/facts/durations.test.ts` (one row), `test/engine/cycle2-fixes.test.ts` (new), this file.

## Review fixes (code review of the cycle 1 and 2 rules)

Three blockers (false AGREES) and two major gaps found by the reviewer, fixed in this order. Every sentence of
the review is a test in `test/engine/review-blockers.test.ts`. dev2 is unchanged by these fixes: 4 false alarms
(2 pairs), 2 of 33 clean pairs flagged, 47 right verdicts, 1 other verdict, 0 missed, 1 needless CANNOT TELL.
Engine, dev and dev2 tests: 332 run, 331 pass, 0 fail, 1 todo. Full `pnpm test`: 540 run, 539 pass, 0 fail, 1 todo.

- **Blocker 1, German compounds** (`lexicon.ts` `deCompoundUnit`): a compound is a unit only when everything in
  front of the ending (`tage`, `wochen`, `monate`, `stunden`, `minuten`, `arbeitstage`, `werktage`, ...) is made of
  stems from an allowlist (`DE_UNIT_STEMS`: urlaub(s), feier, krank(heits), betrieb(s), ruhe, frei, sonder, ferien,
  schul(ungs), arbeits, werk, kalender, and similar). `Viertelstunden`, `Doppelstunden`, `Halbtage`, `Halbstunden`,
  `Doppelwochen`, `Dreiviertelstunden`, `Kilowattstunden`, `Amperestunden`, `Wattstunden`, `Megawattstunden` are
  not in it, so they stay unread and nothing AGREES with `3 hours`. Weekday plurals (`Freitage`) stay excluded.
- **Blocker 2, kinds hid swaps** (`compare.ts` `flagReordered`): the kind split (reference, year, ordinary) is
  used only when every pair of the type and unit group has the same kind on both sides. If a pair changes kind,
  the whole group is checked as one, as before cycle 2. When a reference became an ordinary number and an
  ordinary number became a reference (`Section 3 lists 12 offices` against `3 Standorte stehen in Abschnitt 12`),
  those pairs are CANNOT TELL. A single one-way change (`Article 12(3)` against `article 12, paragraphe 3`) is
  not enough for that, because a swap needs both directions; it only joins the group check. The judge probe
  `Section 3 applies to all 12 offices since 2019` against the natural German order stays AGREES.
- **Blocker 3, month anywhere in the block** (`bridge.ts` `namesMonth`): the date bridge needs exactly one month
  in the block of the plain numbers, it must be the month of the dates, it must stand within 4 words before the
  range or 3 words after it, and no denial word (`nicht`, `no`, `not`, `sondern`, ...) may stand in front of it.
  Both dates of the range must be in one month. Two months in the block (`en agosto ... en septiembre`), a month
  far away, or `no de agosto` leave the facts unpaired.
- **Major 4, fractions** (`quantity.ts` `fractionAfter`, `FRACTIONS`): `and a half`, `and a quarter`, `and three
  quarters`, `et demi(e)`, `et quart`, `et trois quarts`, `y medio/a`, `y cuarto`, `y tres cuartos`, `und eine(r)
  halbe(n)` (with an optional unit word), `und ein Viertel` directly after a length add to it: `un an et demi` is
  18 months, `3 días y medio` 3.5 days, `una hora y cuarto` 75 minutes. The fact quote covers the fraction.
- **Major 5, part of the day** (`times.ts` `dayPartAfter`, `hoursInPart`; `extract.ts` `applyDayPart`): after an hour,
  `abends`, `nachmittags`, `morgens`, `früh`, `nachts`, `du soir`, `du matin`, `de l'après-midi`, `de la nuit`,
  `de la tarde`, `de la mañana`, `de la noche`, `in the morning/afternoon/evening`, `at night` settle am or pm.
  `9 Uhr abends` is 21:00, a bare `7 in the evening` or `a las 7 de la mañana` is a time, `12 noon` is one time.
  `6 Uhr nachts` (open) and `15 Uhr morgens` (contradiction) are ambiguous, so CANNOT TELL. `à 3 heures de
  l'après-midi` is a time, not a length. `après-midi` is no longer read as `midi`.
- **Minor 1, 24/7** (`idioms.ts` `ALWAYS`): `N h/D` and `N j/D` give the number N whatever D is, never the
  denominator. `24 h/24 et 6 j/7` against `24/7` now has 24 agree and 7 against 6 differ.

Made CANNOT TELL instead of fixed:
- A bare `Viertel vor neun` against `8:45 am` stays CANNOT TELL (no part of the day).
- `una quincena` is now ambiguous (14 or 15 days) instead of 14, so it is CANNOT TELL against `a fortnight`
  and against `14 days`. `quinze jours` and `quince días` still read as 14 (old idiom, unchanged).
- `6 Uhr nachts` and an hour that its part of the day contradicts are CANNOT TELL.

Known limits, left alone: plain numbers that equal each other across roles (`Open 9-17, lunch 12-13` against the
two ranges named the other way round) still agree, as the engine does not read the words around a value;
the part of the day is applied to the hour it follows, not to the start of a range (`5 bis 8 Uhr abends`).
