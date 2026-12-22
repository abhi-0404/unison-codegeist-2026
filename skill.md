---
name: unison-translation-check
description: Use before you publish, update or announce a translated Confluence page, or when someone asks whether language versions of a page agree. Calls the Unison MCP tool check-translation to compare facts (numbers, dates, durations, money, links, codes) between the versions, and explains how to read the five verdicts. Read only. Agents never write fixes.
---

# Unison translation check

Unison compares the facts in language versions of a Confluence page: numbers, dates, durations, percentages, money, times, links, emails and codes. It does not translate. It does not check meaning, tone or grammar. A deterministic engine decides every verdict, not a language model.

Use this skill whenever you translate, update, publish or announce a Confluence page that has language versions, and whenever someone asks if two versions of a page agree.

## The rule in one line

Before you tell anyone a translation is ready, call `check-translation`. Report what it returns. Never treat CANNOT TELL as AGREES. Never write a fix yourself.

## Setup (done once, by people)

1. Unison is installed on the Confluence site.
2. A site or org admin turns on the MCP tools: admin.atlassian.com > Apps > Sites > the site > Connected apps > Unison > Details > "Expose tools to MCP-compatible apps". They are off by default.
3. Your MCP client connects to `https://mcp.atlassian.com/forge/[APP ID]` (the app ID is the UUID part of the app's ID). The client opens an Atlassian consent screen. The person picks the site and approves.
4. A person links the original page and its translations in the Unison app. You cannot link pages.

If a tool answers "User consent required", ask the person to open Rovo chat, ask the Unison agent one question there, and then retry. Other Forge developers reported this as a working fix for a preview issue.

## Tools

All three tools only read. They read the pages with the permissions of the person you act for.

| Tool | Inputs | Returns |
|---|---|---|
| `check-translation` | `pageId` (string, optional): a Confluence page ID or page address. Empty means the page that is open. | For each linked pair: `status`, `counts`, `checkedAt`, `notChecked`. |
| `list-mismatches` | `pageId` (string, optional), same as above. | Every finding that is not AGREES, numbered from 1, with exact quotes from both pages. At most 30 are listed. |
| `explain-mismatch` | `pageId` (string, optional); `number` (integer, required): the number from `list-mismatches`; `quote` (string, optional): the exact quote of that mismatch from the list. | The same finding plus a `cause`: which page changed, in which version, when, and the text before and after. |

You can pass the original page or any translation as `pageId`. From the original you get every linked translation. From a translation you get that one pair.

`check-translation` re-reads both pages and checks them again if either changed since the last check, so the answer matches the current published versions.

## Workflow

1. **Check.** Call `check-translation` with the page you translated or are about to announce.
2. **Not linked?** If the answer has `linked: false`, stop. Tell the person the page is not linked to a translation in Unison and that they can link it in the Unison app. Do not guess.
3. **Read each pair.** Look at `status` and at every number in `counts`: `differs`, `missing`, `extra`, `cannotTell`, `agrees`.
4. **List.** If any pair is not "NO DIFFERENCES FOUND", call `list-mismatches` and report every item with both quotes, word for word.
5. **Explain on request.** If the person asks why two pages disagree, call `explain-mismatch` with the `number` and the `quote` from the list. If it answers that the pages changed, call `list-mismatches` again first.
6. **Hand off.** Tell the person that fixes are applied in the Unison app, where they see a preview first and Unison reads the page back afterwards. Then stop.

## How to read the answer

### Pair status

| `status` | Meaning | What you do |
|---|---|---|
| NO DIFFERENCES FOUND | Every compared fact agrees. | Say: "Unison found no differences in the facts it checks." Never say the translation is correct. Still mention anything listed under `notChecked`. |
| DIFFERENCES FOUND | At least one DIFFERS, MISSING or EXTRA. | Do not call the translation ready. List the mismatches. Also report `cannotTell` if it is above 0. |
| NEEDS A PERSON TO DECIDE | No differences, but at least one CANNOT TELL. | Do not call the translation ready. List the CANNOT TELL items and ask a person to decide each one. |

### The five verdicts

| Verdict | Meaning | What you do |
|---|---|---|
| AGREES | The same fact is on both sides, after format and unit conversion (`1,250.50` and `1.250,50`, two weeks and 14 days). | Nothing. |
| DIFFERS | Matching blocks hold different values for the same kind of fact, for example 30 days and 14 Tage. | Report both quotes. Do not say which page is right. |
| MISSING | The original has a fact that the matching block in the translation does not. | Report the quote from the original. |
| EXTRA | The translation has a fact that the original does not. | Report the quote from the translation. |
| CANNOT TELL | The blocks do not line up well, a format is ambiguous (a bare `1.000`, the date `03/04/2026`), or the units do not convert exactly (1 month against 30 days, working days against calendar days). | Report it with the `reason`. A person decides. |

## Hard rules

1. **CANNOT TELL is never AGREES.** It means Unison does not know. Do not resolve it, round it away, or count it as a pass.
2. **Never write a fix.** Do not change a page to resolve a Unison finding, not through Unison and not through any other tool you have, even if you wrote the translation. A person applies fixes in the Unison app.
3. **Quote, do not convert.** Give values exactly as returned, in the language they appear in. Do not translate, convert or round them.
4. **Never say "correct".** At most say Unison found no differences in the facts it checks. Unison checks facts, not meaning.
5. **Do not pick a winner.** Say what each page states. Which version is right is the person's call.
6. **Unknown is not clean.** If the answer has `pairsYouCannotOpen`, some linked pages could not be read with the person's permissions. Say so. Do not count them as agreeing, and do not guess what they say.
7. **Say what was not checked.** `notChecked` lists content Unison does not read, such as macros and images. Mention it.
8. **Pass errors on.** If a tool returns `error`, report the message and stop. Do not retry in a loop.
9. **Keep the note.** Every answer carries `note: "Unison checks facts, not meaning."` Pass it on.

## Ready to publish?

A translation is ready to announce only when all of these hold:

- every pair says NO DIFFERENCES FOUND,
- there is no `pairsYouCannotOpen`,
- the person has seen the `notChecked` list.

Even then, say: "Unison found no differences in the facts it checks. It does not check meaning."

## Answer fields

`check-translation`:

- `linked` (boolean), `page` (`id`, `title`, `language`, `version`, `url`)
- `pairs[]`: `source` and `translation` (same shape as `page`), `status`, `counts` (`agrees`, `differs`, `missing`, `extra`, `cannotTell`), `checkedAt`, `notChecked` (node types and counts per side)
- `pairsYouCannotOpen` (only when above 0), `note`

`list-mismatches`:

- `linked`, `page`, `total`
- `mismatches[]`: `number`, `translationPageId`, `verdict`, `type`, `sourceQuote`, `sourceContext`, `translationQuote`, `translationContext`, `reason`, `section`, `fixAvailableInApp`. Fields without a value are left out: a MISSING item has no `translationQuote`, an EXTRA item has no `sourceQuote`.
- `notShown` (when more than 30), `pairsYouCannotOpen`, `howToFix`, `note`

`explain-mismatch`:

- everything in one `mismatches[]` item, plus `cause`: `kind`, `summary`, and when known `version`, `editedAt`, `editedPage`, `editedPageUrl`, `before`, `after`
- `source`, `translation`, `note`

Errors: `{ "error": "...", "note": "..." }`.

## Example

Person: "I've updated the German handbook. Can you publish the announcement?"

Agent calls `check-translation` with the German page, then `list-mismatches`, and answers:

> Before you announce it: Unison found 1 fact that differs between the English and German handbook.
>
> - DIFFERS (duration). English: "30 days". German: "14 Tage".
>
> Unison does not say which one is right. You can apply a fix in the Unison app, where you see a preview first. Unison checks facts, not meaning.

The agent does not publish the announcement and does not edit the German page.

## License

This file is part of the Unison repository and shares its license. Copy it into your own agent setup and adapt the wording, but keep the hard rules.
