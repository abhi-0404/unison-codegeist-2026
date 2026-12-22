# dev2 report for the engine fixer

Engine run on the 60 pairs of `test/dev2/pairs.ts`, scored with `bench/score.ts`. Labels were written before the engine was run. Regenerate the tables below with
`node --import ./test/register.mjs test/dev2/run.ts --report` from `app/` (the cause section at the end is hand written).

Definitions: a false alarm is a DIFFERS, MISSING or EXTRA finding that matches no label (a fact the labeller says agrees). A needless CANNOT TELL is the same for CANNOT TELL. "Other verdict" means the labelled fact was found but with another verdict. "Unlabelled pairs" are the pairs with an empty `expected` list: 30 tagged clean plus 3 traps that look wrong but agree (de-20, fr-19, es-17).

## Headline

- Unlabelled pairs flagged: 22 of 33 (21 of the 30 tagged clean).
- False alarms: 88 in 29 pairs (44 EXTRA, 39 MISSING, 5 DIFFERS). Needless CANNOT TELL: 0.
- Labelled problems: 48. Right verdict 45, other verdict 3, missed 0. Recall is not the problem.
- 83 of the 88 false alarms are MISSING or EXTRA. They mostly come in twos: one fact present on both sides but typed or split differently, so it is reported once as MISSING and once as EXTRA.

## Tables

Pairs: 60. Clean (no label): 33, flagged: 22. Pairs with a false alarm: 29.

### By labelled verdict

| | labelled | correct | other verdict | missed | false alarms | needless CANNOT TELL |
|---|---|---|---|---|---|---|
| CANNOT TELL | 4 | 4 | 0 | 0 | 0 | 0 |
| DIFFERS | 35 | 32 | 3 | 0 | 5 | 0 |
| EXTRA | 4 | 4 | 0 | 0 | 44 | 0 |
| MISSING | 5 | 5 | 0 | 0 | 39 | 0 |
| all | 48 | 45 | 3 | 0 | 88 | 0 |

### By fact type

| | labelled | correct | other verdict | missed | false alarms | needless CANNOT TELL |
|---|---|---|---|---|---|---|
| code | 3 | 3 | 0 | 0 | 3 | 0 |
| date | 5 | 5 | 0 | 0 | 3 | 0 |
| duration | 14 | 12 | 2 | 0 | 22 | 0 |
| email | 1 | 1 | 0 | 0 | 0 | 0 |
| money | 8 | 7 | 1 | 0 | 0 | 0 |
| number | 6 | 6 | 0 | 0 | 26 | 0 |
| percent | 5 | 5 | 0 | 0 | 0 | 0 |
| time | 6 | 6 | 0 | 0 | 34 | 0 |

### By language

| language | pairs | unlabelled pairs | unlabelled flagged | false alarms | needless CANNOT TELL |
|---|---|---|---|---|---|
| de | 20 | 11 | 8 | 22 | 0 |
| es | 20 | 11 | 7 | 30 | 0 |
| fr | 20 | 11 | 7 | 36 | 0 |

Unlabelled pairs flagged: de-01, de-03, de-04, de-07, de-08, de-09, de-10, de-20, fr-01, fr-03, fr-04, fr-05, fr-06, fr-07, fr-10, es-01, es-03, es-04, es-06, es-07, es-08, es-09

### False alarms

| pair | type | verdict | source quote | target quote | engine reason |
|---|---|---|---|---|---|
| de-01 | number | MISSING | 9 | - |  |
| de-01 | number | MISSING | 17 | - |  |
| de-01 | time | EXTRA | - | 9 |  |
| de-01 | time | EXTRA | - | 17 Uhr |  |
| de-03 | duration | MISSING | an hour | - |  |
| de-04 | number | EXTRA | - | 31.12 |  |
| de-04 | date | MISSING | 31 December | - |  |
| de-04 | time | DIFFERS | 3:15 pm | drei am |  |
| de-07 | number | MISSING | 9 | - |  |
| de-07 | number | MISSING | 12 | - |  |
| de-07 | time | EXTRA | - | 9 |  |
| de-07 | time | EXTRA | - | 12 Uhr |  |
| de-08 | number | EXTRA | - | 30 |  |
| de-08 | duration | MISSING | 30 | - |  |
| de-09 | time | DIFFERS | 8:45 am | neun am |  |
| de-09 | time | DIFFERS | 1:30 | 13:30 |  |
| de-10 | duration | EXTRA | - | vierzehn Tage |  |
| de-15 | number | MISSING | 8 | - |  |
| de-15 | number | MISSING | 18 | - |  |
| de-15 | time | EXTRA | - | 8 |  |
| de-15 | time | EXTRA | - | 18 Uhr |  |
| de-20 | number | MISSING | a thousand | - |  |
| fr-01 | duration | MISSING | 20 hours | - |  |
| fr-01 | time | EXTRA | - | 20 heures |  |
| fr-03 | duration | EXTRA | - | 24 h |  |
| fr-03 | number | EXTRA | - | 7 |  |
| fr-04 | duration | EXTRA | - | une seconde |  |
| fr-05 | number | MISSING | 9 | - |  |
| fr-05 | time | EXTRA | - | 9 h |  |
| fr-05 | number | MISSING | 12 | - |  |
| fr-05 | time | EXTRA | - | 12 h |  |
| fr-05 | number | MISSING | 14 | - |  |
| fr-05 | number | MISSING | 17 | - |  |
| fr-05 | time | EXTRA | - | 14 h |  |
| fr-05 | time | EXTRA | - | 17 h |  |
| fr-06 | time | MISSING | noon | - |  |
| fr-06 | duration | DIFFERS | 90 minutes | une heure |  |
| fr-06 | duration | MISSING | 8 hours | - |  |
| fr-06 | time | EXTRA | - | 8 heures |  |
| fr-07 | time | MISSING | 9:00 | - |  |
| fr-07 | time | MISSING | 17:00 | - |  |
| fr-07 | duration | EXTRA | - | 9 h |  |
| fr-07 | duration | EXTRA | - | 17 h |  |
| fr-07 | time | MISSING | 8:30 | - |  |
| fr-07 | duration | EXTRA | - | 8 h 30 |  |
| fr-07 | time | MISSING | 16:30 | - |  |
| fr-07 | duration | EXTRA | - | 16 h 30 |  |
| fr-07 | time | MISSING | 1:00 | - |  |
| fr-07 | time | MISSING | 5:00 pm | - |  |
| fr-07 | duration | EXTRA | - | 13 h |  |
| fr-07 | duration | EXTRA | - | 17 h |  |
| fr-10 | duration | MISSING | 4 hours | - |  |
| fr-10 | time | EXTRA | - | 4 heures |  |
| fr-14 | code | MISSING | 0800 555 777 | - |  |
| fr-14 | number | EXTRA | - | 0800 |  |
| fr-14 | number | EXTRA | - | 555 777 |  |
| fr-18 | number | EXTRA | - | deux |  |
| fr-18 | duration | EXTRA | - | un an |  |
| es-01 | duration | MISSING | 10 hours | - |  |
| es-01 | number | EXTRA | - | 10 |  |
| es-03 | code | EXTRA | - | versión 2.8.0 |  |
| es-03 | time | EXTRA | - | 2 horas |  |
| es-03 | duration | MISSING | 2 hours | - |  |
| es-04 | number | MISSING | 9 | - |  |
| es-04 | number | MISSING | 17 | - |  |
| es-04 | time | EXTRA | - | 9 |  |
| es-04 | time | EXTRA | - | 17 h |  |
| es-04 | duration | MISSING | 6 hours | - |  |
| es-04 | time | EXTRA | - | 6 horas |  |
| es-06 | number | MISSING | 3rd | - |  |
| es-07 | number | EXTRA | - | 10 |  |
| es-07 | date | MISSING | 10 | - |  |
| es-07 | number | EXTRA | - | 21 |  |
| es-07 | date | MISSING | 21 August | - |  |
| es-07 | duration | MISSING | 3 hours | - |  |
| es-07 | time | EXTRA | - | 3 horas |  |
| es-08 | code | EXTRA | - | Versión 6.1 |  |
| es-08 | number | MISSING | 6.1 | - |  |
| es-09 | time | DIFFERS | 4:00 | 16:00 |  |
| es-15 | duration | MISSING | 4 hours | - |  |
| es-15 | time | EXTRA | - | 4 horas |  |
| es-16 | time | EXTRA | - | 3 horas |  |
| es-19 | number | MISSING | 9 | - |  |
| es-19 | time | EXTRA | - | 9 |  |
| es-19 | number | MISSING | 18 | - |  |
| es-19 | time | EXTRA | - | 18 h |  |
| es-20 | duration | MISSING | 1 hour | - |  |
| es-20 | time | EXTRA | - | 1 hora |  |

### Needless CANNOT TELL

| pair | type | source quote | target quote | engine reason |
|---|---|---|---|---|

### Labelled but missed

| pair | type | verdict | source | target |
|---|---|---|---|---|

### Flagged with another verdict than labelled

| pair | type | labelled | got | source | target |
|---|---|---|---|---|---|
| de-18 | money | DIFFERS | CANNOT TELL | $200 | 200 € |
| fr-16 | duration | DIFFERS | CANNOT TELL | 6 weeks | 6 mois |
| es-16 | duration | DIFFERS | MISSING | 2 hours | 3 horas |

### AGREES below the hand count (possible under-extraction)


## Causes of the false alarms

Counted by hand from the list above, one cause per alarm. Quotes are as the engine reports them.

| # | cause | alarms | pairs | examples |
|---|---|---|---|---|
| 1 | Hour ranges and bare hours: `9-17`, `8-18`, `9 bis 17 Uhr`, `de 9 à 17 h`, `9 h-17 h`, `1:00-5:00 pm`. The English side yields numbers or times, the target yields times or durations, and nothing aligns. | 40 | de-01, de-07, de-15, fr-05, fr-07, es-04, es-19 | MISSING number 9 > -, EXTRA time - > 9 Uhr, EXTRA duration - > 9 h |
| 2 | `N hours` against `N heures` or `N horas` (French and Spanish only). The target is typed as time or the whole hour fact is dropped, so the English duration is MISSING and a time is EXTRA. German `Stunden` is fine. | 19 | fr-01, fr-06, fr-10, es-01, es-03, es-04, es-07, es-15, es-16, es-20 | MISSING duration 4 hours > -, EXTRA time - > 4 heures |
| 3 | Quantity words and idioms with no digit counterpart: `a fortnight` against `vierzehn Tage`, `a thousand` against `tausend`, `3rd quarter` against `tercer trimestre`, `quarter of an hour` against `Viertelstunde`. Plus words that are not counts read as counts: `une seconde validation`, `les deux sites`, `sur un an`. | 7 | de-03, de-10, de-20, es-06, fr-04, fr-18 | EXTRA duration - > une seconde, EXTRA number - > deux |
| 4 | Partial and shared-month dates: `31 December` against `31.12.`, `from 10 to 21 August` against `del 10 al 21`. | 6 | de-04, es-07 | MISSING date 31 December > -, EXTRA number - > 31.12 |
| 5 | Clock phrasing: `Viertel nach drei`, `Viertel vor neun`, `noon` against `midi`, `1:30-3:00 pm` against `13:30-15:00 Uhr` (the pm of the range end not applied to its start), `4:00-5:00 pm` against `16:00`, `90 minutes` against `une heure et demie`. | 6 | de-04, de-09, es-09, fr-06 | DIFFERS time 8:45 am > neun am, DIFFERS time 1:30 > 13:30 |
| 6 | Phone number split or retyped: `0800 555 777` is a code in English and two numbers in French. | 3 | fr-14 | MISSING code 0800 555 777 > - |
| 7 | Version heading words read as codes: `versión 2.8.0`, `Versión 6.1`. | 3 | es-03, es-08 | EXTRA code - > versión 2.8.0 |
| 8 | `from 30 to 45 seconds` against `von 30 auf 45 Sekunden`: the first number is typed differently on the two sides. | 2 | de-08 | MISSING duration 30 > -, EXTRA number - > 30 |
| 9 | `24/7` written `24 h/24 et 7 j/7`. | 2 | fr-03 | EXTRA duration - > 24 h, EXTRA number - > 7 |

Top five by count: 1 hour ranges (40), 2 hours against heures/horas (19), 3 quantity words and idioms (7), then partial dates and clock phrasing (6 each).

Other findings that are not false alarms (flagged with another verdict than labelled):

- de-18: `$200` against `200 €` got CANNOT TELL, labelled DIFFERS (a euro amount can never equal a dollar amount, whichever dollar).
- fr-16: `6 weeks` against `6 mois` got CANNOT TELL, labelled DIFFERS (the ranges of the two cannot overlap).
- es-16: `2 hours` against `3 horas` got MISSING plus EXTRA, labelled DIFFERS. Same root cause as cause 2.

All 4 labelled CANNOT TELL (3 months/13 weeks, 07/08/2027, 10 business days/10 jours, 2 months/60 días) were found. No labelled error was missed.

## Label judgment calls

A second reader could change: de-17, es-19 (months against weeks or days as CANNOT TELL, DIFFERS is also defensible), fr-20 (business days against days), de-19 (English slash date), de-18 and fr-16 (CANNOT TELL would also be defensible, but the labels are DIFFERS), de-04 `Viertel nach drei am Nachmittag` (reads as 3:15 pm), fr-06 `une heure et demie` for 90 minutes.

## Caveat

These are invented pages. A fix made to remove these alarms is validated only by the other sets, so run `test/dev` and the unit tests after each rule change and do not tune to the exact strings above.
