# Unison

[![tests](https://github.com/abhi-0404/unison-codegeist-2026/actions/workflows/test.yml/badge.svg)](https://github.com/abhi-0404/unison-codegeist-2026/actions/workflows/test.yml)

**English says you have 30 days to appeal. German says 14. Both Confluence pages are live.**

Unison is a Forge app for HR, legal and documentation teams that keep the same Confluence page in several languages. It finds the facts that disagree, quotes both pages, names the edit that caused it, and lets a person fix it. Translation apps can tell you a page is out of date. Unison tells you which fact differs.

![The same rule on the English and the German page: 30 days against 14 Tage](docs/mismatch.png)

It checks numbers, dates, durations, money, times, links, emails and codes in English, German, French and Spanish. Fixed rules decide every verdict. No AI model does.

**[Install Unison on your Confluence site](https://developer.atlassian.com/console/install/46c2f15b-97a1-4382-91e2-a8e8d3424730?signature=AYABeBtGkLcXCTOt3a3LCdNf7XoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBZHXEfrBrpCO0NeWISFaoYAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJBj%2BeYzGroVNfMA8AIBEIA7piuLlhVLGz70poJJii9skgCZES9EZ%2FQUrvSy2socfURtylcOp%2F%2BJTzaRc8%2BRrzfMV%2FknwatBfMwyKpwAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEKVtGgUCEc9VMNSyEaXrRBAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMhCA4dkPF%2F34tM7R%2BAgEQgDuAq13afMvPDNHvD8GRy3lzKso%2FSZaAURVXo9IayHNzr%2FZrrHUVW4%2BT%2BaYGgrhsLiUosvtgeYeN7E2LPAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZGXDPB56mrvgLivUuIAQqMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyy7kA8AX52F0U9WyECARCAOwgjMyRM3VVYP3biT47L5i3yr146LdoW6%2BADOuLV7Z8yaqh0BdzVoM44kFWdJuswxp%2Bj%2BiZOBwealBHXAgAAAAAMAAAQAAAAAAAAAAAAAAAAAICxYUM046RZ1KURA8vW28n%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKfOQAufHN%2BEPPPlbYU9Pz7KvqAypuUziO6Ra6MwfnOw0eaWME9Dn271Wpia3Ckb2wV1HgduDa8h8ZHmH4MKHw5GtI%3D&product=confluence)**. Testing it? Start with [JUDGES.md](JUDGES.md). Measured results are in [EVAL.md](EVAL.md). The open agent skill is [skill.md](skill.md). Privacy: [PRIVACY.md](PRIVACY.md). License: [MIT](LICENSE).

## Who it is for

An HR operations lead who owns a handbook in several languages and reads only some of them. They change a deadline on the English page. The German page keeps the old one, and an employee who reads only German has the wrong date. Unison compares the two pages and shows the difference.

## Why it matters

Many employers must keep staff rules in the local language, often beside a version in another language. Those versions drift.

- **France:** Code du travail article L1321-6 requires internal rules, and any document that imposes obligations on staff, to be in French. Translations may sit alongside ([labour ministry regional page](https://normandie.dreets.gouv.fr/l-emploi-obligatoire-de-la-langue-francaise-dans-les-relations-de-travail)).
- **Flanders, Belgium:** the language decree of 19 July 1973 requires Dutch for staff documents ([official text](https://codex.vlaanderen.be/PrintDocument.ashx?id=1000236)). Since 2014 a second-language employment contract is allowed in some cross-border cases, and the Dutch version prevails if the two differ ([law firm summary](https://lexgo.be/en/news-and-articles/2183-the-flemish-decree-on-the-use-of-languages-finally-amended)).
- **Quebec:** employers must provide employment documents, such as the employee handbook, in French. Other language versions are allowed beside it ([Educaloi](https://educaloi.qc.ca/en/capsules/language-used-in-the-workplace-in-quebec/)).
- **California:** in *Juarez v. Wash Depot Holdings* (Court of Appeal, 2018), the English and Spanish versions of one employee handbook said different things, and the court refused to enforce the employer's arbitration agreement ([opinion](https://www4.courts.ca.gov/opinions/archive/B282667.PDF)). That difference was in a legal clause, which Unison does not check. Unison is narrower: it flags the numbers, dates, deadlines, money and codes that disagree.
- **Germany:** in June 2026 the Bavarian Supreme Regional Court looked at a contract whose German and Spanish versions disagreed on one clause, with nothing to say which version wins. It did not let the Spanish version win ([case digest](https://www.disarb.org/fileadmin/user_upload/Wissen/GAD/2026/GAD_2026-12_BayObLG_101_Sch_171-25_e.pdf)). Again a legal term, not a number.

In a 2022 benchmark of documentation teams, 21% said they do not measure translation quality at all ([CIDM slides](https://infomanagementcenter.com/wp-content/uploads/2023/04/CIDM_Localization_Trends.pdf)). These are not HR teams, and the slides show no sample size.

We found no court case about a mismatched number, and no published statistic on how often translated HR documents fall out of step, so we claim neither.

## What it does

- **Link pages.** Mark a page as the original and link its translations, each with a language.
- **Check a pair.** Unison reads both pages, lines up the matching blocks, and compares the facts inside them.
- **Show the quotes.** Each result puts the exact text of both pages side by side, with one verdict per fact. If a fact is only on one page, Unison says so.
- **Find the cause.** Unison walks the page history and names the edit, the version and the editor.
- **Suggest a fix.** For a fact that differs, Unison can preview a one-value change on the translation. The preview warns that unpublished edits on that page may be lost. A person clicks Apply. Unison re-reads the page to confirm.
- **Show status.** A byline item on each linked page says, for example, "2 facts differ" or "Agrees with 3 languages". If a page changed after the last check, it says "Out of date". It shows a short status or a count, never a value from the other page.
- **Overview.** A global page lists up to 100 linked sets, worst first.
- **Re-check on edit.** Editing a linked page queues a new check in the background.
- **Rovo agent and MCP tools.** Three read-only actions: `check-translation`, `list-mismatches`, `explain-mismatch`.
- **Sample handbook.** One click creates a handbook in four languages with planted problems. One click removes it.

## See it

Real screens of the live app on the sample handbook. The account name is covered.

| | |
|---|---|
| ![The cause: English changed from 14 days to 30 days in version 2](docs/cause.png) | ![Fix preview, then change applied and confirmed](docs/fix.png) |
| ![CANNOT TELL: 10 working days against 10 calendar days](docs/cannot-tell.png) | ![Overview of all linked pages, worst first](docs/overview.png) |

## The five verdicts

Unison uses these exact words everywhere.

| Verdict | Meaning |
|---|---|
| AGREES | The same fact is on both sides. |
| DIFFERS | Aligned blocks hold different values for the same kind of fact. |
| MISSING | The original has a fact that its aligned block does not. |
| EXTRA | The translation has a fact that the original does not. |
| CANNOT TELL | Alignment is weak, a format is ambiguous, or time units do not convert exactly. A person decides. |

Examples of CANNOT TELL: 1 month against 30 days, working days against calendar days, a bare `1.000`, the date `03/04/2026`.

## What Unison does NOT do

- It does not translate anything.
- It does not check meaning, tone or grammar. It checks facts.
- It never says a page is "correct". At most it says it found no differences in the facts it checks.
- No LLM decides a verdict. The engine is deterministic TypeScript with no Forge imports.
- It never changes a page on its own. The Rovo agent and MCP tools cannot write. A fix needs a preview and a person's click.
- It stores no account IDs. Links, results and the fix log stay in Forge storage.
- It does not read macros, images or other content it cannot parse. The result lists them under "Not checked".

## Architecture

```mermaid
flowchart LR
  A[Confluence page, original] <-->|linked| B[Translations: de, fr, es]
  A -->|avi:confluence:updated:page| T[trigger]
  T --> Q[queue]
  Q --> W[consumer]
  W --> E[engine: pure TypeScript]
  U[byline dialog and global page] --> R[resolver]
  R --> E
  G[Rovo agent and MCP tools] --> X[actions]
  X --> E
  E --> S[(Forge storage)]
```

Forge modules, from `manifest.yml`:

| Module | Key | Job |
|---|---|---|
| `confluence:contentBylineItem` | `unison-byline` | Status on each page, and the dialog with the pair view. Uses `dynamicProperties` for the status text. |
| `confluence:globalPage` | `unison-home` (route `unison`) | Overview, sample data. |
| `trigger` | `page-updated` | Listens to `avi:confluence:updated:page` and receives every update. Events caused by the app's own fix are dropped by the `selfGenerated` flag, so they do not loop (see `onPageUpdated` in `src/app/service.ts`). |
| `consumer` | `check-consumer` | Runs the background check from a queue. |
| `action` | `check-translation`, `list-mismatches`, `explain-mismatch` | Read-only (`GET`) actions on the same engine. |
| `rovo:agent` | `unison-agent` | Answers only from what the actions return. |
| `rovo:mcp` | `unison-mcp` | Exposes the same three tools. |
| `function` | `resolver`, `byline-props`, `on-page-event`, `check-worker`, `action-check`, `action-list`, `action-explain` | Handlers. |

Runtime: `nodejs22.x`. UI: UI Kit (`@forge/react`). Storage: Forge key-value storage (`@forge/kvs`).

## Permissions and data handling

Scopes in `manifest.yml`:

| Scope | Used for |
|---|---|
| `read:page:confluence` | Reading both pages and their older versions. |
| `write:page:confluence` | Applying a fix, and creating sample pages. |
| `delete:page:confluence` | Removing the sample pages only. |
| `read:space:confluence` | Listing spaces for the sample handbook. |
| `read:confluence-content.summary` | Page update events. |
| `storage:app` | Links, stored results and the fix log. |

How data is handled:

- **Pages are read as the current user.** Every screen and action reads the pages with the viewer's permissions before showing anything from them.
- **Background re-checks run as the app** and may see pages a viewer cannot. Stored results hold page text, so they are filtered on every read by what the viewer can open.
- **Writes are guarded.** Before a fix is written, Unison checks the page version, recomputes the fix on the server and reads the page back afterwards.
- **No egress.** `manifest.yml` has no `permissions.external` block, so the app declares no outbound network access. Unison calls no LLM and no outside service.
- **Storage.** Links, results and the fix log stay in Forge storage.
- **MCP is the exception, and it is off by default.** If an admin turns the MCP tools on, the client a person connects receives the quotes that person is allowed to read.

## Languages

English (`en`), German (`de`), French (`fr`) and Spanish (`es`). Number, date, time and money formats are read by language, with an optional region on each page.

## Run the tests

From this folder (pnpm only):

```powershell
pnpm install
pnpm test                 # unit tests and benchmark file checks
pnpm exec tsc --noEmit    # typecheck
pnpm bench                # frozen synthetic benchmark: run rarely, never edit bench/pairs
```

The benchmark method and results are in [EVAL.md](EVAL.md) and [bench/README.md](bench/README.md).

## Known limits

- Not read as facts: weekdays, a month without a day, fractions, "minus" written as a word, and whether a rate is per day, week or month. A difference there is not reported.
- A person who accepts a false alarm can make a wrong edit. Read both quotes before you apply a fix. The page history keeps the old version.
- A fix is written on the published text. Unpublished edits on the page may be lost, so publish them first. The dialog says this too.
- Not tested: applying a fix to a page made in the old Confluence editor.

Engine:

- Sections are matched by order. If a translation puts sections in another order, Unison can report false differences and offer a wrong fix. Check the section before you apply one.
- Not every unit is compared: Celsius against Fahrenheit, or litres against millilitres, is not noticed.
- `1,000` on a German page gives CANNOT TELL.
- Partial dates (`31.12.`), "Viertel nach drei", `24/7` and "Article 5(2)" give stray numbers.
- Local phone numbers without `+` are not read.
- False alarms are the main weakness. On the benchmark, Unison flags many clean pairs. See [EVAL.md](EVAL.md) for the measured counts.

App:

- Page edit events can take up to 3 minutes to arrive, so a status can lag behind an edit. A result marked "Out of date" means a page, or Unison itself, changed after the last check. Open the comparison and select "Check again".
- The overview shows up to 100 linked sets. At most 200 findings are kept per pair, and the screen says when some are not listed.

## Project structure

```text
app/
  manifest.yml          Forge modules, scopes, Rovo agent and MCP
  src/engine/           Deterministic engine: flatten, extract, align, compare, cause, fix
  src/app/              Service layer, storage, Forge ports, sample data, agent text
  src/resolvers/        Resolver entry point for the UI
  src/frontend/         UI Kit screens (byline dialog, global page, pair result, fix preview)
  src/trigger.ts        Page event trigger
  src/worker.ts         Queue consumer
  src/byline.ts         Byline status text
  src/actions.ts        Rovo and MCP actions
  test/                 Unit tests and the development set
  bench/                Frozen synthetic benchmark
```
