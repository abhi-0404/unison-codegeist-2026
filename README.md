# Unison

English says 30 days. German says 14 Tage. Both pages are live.

Unison is a Forge app for Confluence. It compares the facts (numbers, dates, durations, prices, links, codes) in two language versions of a page, quotes both sides, shows which edit caused the difference, and helps a person fix it.

Testing it? Start with [JUDGES.md](JUDGES.md). Measured results are in [EVAL.md](EVAL.md).

## Who it is for

An HR operations lead who owns a handbook in several languages and reads only some of them. When the English page changes, nobody who reads one version reads the other. Unison does that comparison.

## Why it matters

Many employers must keep the same rules in more than one language, and the law already expects versions to drift.

- **France:** Code du travail article L1321-6 requires internal rules, and any document that imposes obligations on staff, to be in French. Translations may sit alongside ([labour ministry regional page](https://normandie.dreets.gouv.fr/l-emploi-obligatoire-de-la-langue-francaise-dans-les-relations-de-travail)).
- **Flanders, Belgium:** the language decree of 19 July 1973 requires Dutch for staff documents ([official text](https://codex.vlaanderen.be/PrintDocument.ashx?id=1000236)). Since 2014 a second-language employment contract is allowed, and the Dutch version prevails if the two differ ([law firm summary](https://lexgo.be/en/news-and-articles/2183-the-flemish-decree-on-the-use-of-languages-finally-amended)).
- **California:** in *Juarez v. Wash Depot Holdings* (Court of Appeal, 2018), the English and Spanish versions of one employee handbook said different things, and the court refused to enforce the employer's arbitration agreement ([opinion](https://www4.courts.ca.gov/opinions/archive/B282667.PDF)). That difference was in a legal clause, which Unison does not check. Unison is narrower: it flags the numbers, dates, deadlines, money and codes that disagree.

We found no published statistic on how often translated HR documents fall out of step, so we do not quote one. Sources and confidence notes: `research/2026-12-22-impact-evidence.md` in the project folder.

## What it does

- **Link pages.** Mark a page as the original and link its translations, each with a language.
- **Check a pair.** Unison reads both pages, lines up the matching blocks, and compares the facts inside them.
- **Show the quotes.** Every result shows the exact text from both pages, side by side, with one verdict per fact.
- **Find the cause.** Unison walks the page history and names the edit, the version and the editor.
- **Suggest a fix.** For a fact that differs, Unison previews a one-value change on the translation. A person clicks Apply. Unison re-reads the page to confirm.
- **Show status.** A byline item on each linked page says, for example, "2 facts differ" or "Agrees with 3 languages". It shows counts only, never a value from the other page.
- **Overview.** A global page lists every linked set, worst first.
- **Re-check on edit.** Editing a linked page queues a new check in the background.
- **Rovo agent and MCP tools.** Three read-only actions: `check-translation`, `list-mismatches`, `explain-mismatch`.
- **Sample handbook.** One click creates a handbook in four languages with planted problems. One click removes it.

## The five verdicts

Unison uses these exact words everywhere.

| Verdict | Meaning |
|---|---|
| AGREES | The same fact is on both sides. |
| DIFFERS | Aligned blocks hold different values for the same kind of fact. |
| MISSING | The original has a fact that its aligned block does not. |
| EXTRA | The translation has a fact that the original does not. |
| CANNOT TELL | Alignment is weak, a format is ambiguous, or the units do not convert exactly. A person decides. |

Examples of CANNOT TELL: 1 month against 30 days, working days against calendar days, a bare `1.000`, the date `03/04/2026`.

## What Unison does NOT do

- It does not translate anything.
- It does not check meaning, tone or grammar. It checks facts.
- It never says a page is "correct". At most it says it found no differences in the facts it checks.
- No LLM decides a verdict. The engine is deterministic TypeScript with no Forge imports.
- It never changes a page on its own. The Rovo agent and MCP tools cannot write. A fix needs a preview and a person's click.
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
| `trigger` | `page-updated` | Listens to `avi:confluence:updated:page` with `ignoreSelf: true`, so the app's own fixes do not loop. |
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

- **Pages are read as the current user.** Every resolver and action reads both pages with the viewer's permissions before showing anything from them.
- **Background re-checks run as the app** and may see pages a viewer cannot. Stored results hold page text, so they are filtered on every read by what the viewer can open.
- **Writes are guarded.** Before a fix is written, Unison checks the page version, recomputes the fix on the server and reads the page back afterwards.
- **No egress.** `manifest.yml` has no `permissions.external` block, so the app declares no outbound network access. Unison calls no LLM and no outside service.
- **Storage only.** Data stays in Forge storage inside Atlassian.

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

Engine:

- `1,000` on a German page gives CANNOT TELL.
- Partial dates (`31.12.`), "Viertel nach drei", `24/7` and "Article 5(2)" give stray numbers.
- Local phone numbers without `+` are not read.
- False alarms are the main weakness. On the benchmark, Unison flags many clean pairs. See [EVAL.md](EVAL.md) for the measured counts.

App:

- A page the viewer cannot open still sends its page ID to the screen (no title, no counts).
- Read-only viewers can link and unlink pages.
- "Forget remaining sample pages" has no guard against a sample being created at the same time.
- Page edit events can take up to 3 minutes to arrive, so a status can lag behind an edit. A result marked "Out of date" means a page changed after the last check.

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
