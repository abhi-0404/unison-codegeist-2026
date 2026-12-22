# Judge guide

Unison compares the facts (numbers, dates, durations, prices, links, codes) between language versions of a Confluence page. It does not translate and it does not check meaning.

This guide has a 5-minute path and a 10-minute path. Both use the built-in sample handbook, so you need no data of your own. You can remove the sample at the end.

```text
INSTALL LINK: to be added after deploy
```

**First result in 90 seconds:** install, open Apps > **Unison**, choose a space under "Try it with sample pages", select "Create sample pages", open "Mitarbeiterhandbuch (Unison sample)", and select **Unison** under the page title. The German page is compared with English at once, and the first card is a DIFFERS: English says 30 days, German says 14 Tage.

## Before you start

- Use your Atlassian "One Atlassian" demo site (Confluence, with Rovo).
- You need permission to add pages in one Confluence space. The sample pages are created as you.
- The install dialog can say "failed" after a successful install. Do not retry yet. Check Apps first: if Unison is listed there, the install worked.
- Page edit events can take up to 3 minutes to arrive. If a status does not change right after an edit, wait, then open the comparison and select "Check again".

## 5-minute path

1. **Install** the app from the install link above onto your demo site. Check Apps to confirm it is there.
2. **Open the Unison global page.** In Confluence, find Unison in the Apps menu. The page route is `unison`. It opens on "Linked pages" and says "No linked pages yet".
3. **Create the sample handbook.** Under "Try it with sample pages", choose a space and select "Create sample pages". Unison creates an employee handbook in English, German, French and Spanish, all linked.
4. **Open a sample page.** The titles end with "(Unison sample)". Open the German page, "Mitarbeiterhandbuch (Unison sample)". Select **Unison** under the page title (the byline item). Its text is a short status, such as "Not checked yet" or a count of facts that differ.
5. **Run the check.** On the German page the comparison with English opens at once. (From the English page you get a "Language versions" list instead. Open the German row with "Run the check" or "Open comparison".)
6. **Find DIFFERS.** Under "Facts to review", look for the card with the DIFFERS lozenge about the appeal period. It quotes both pages: the English page says 30 days, the German page says 14 Tage.
7. **See the cause.** On that card, select "Find the cause". Unison names the version of the English page where the value changed, who edited it, and shows "Before the edit" and "After the edit".
8. **Preview and apply a fix.** Select "Suggest a fix". A preview shows "Now on the German page" and "After the fix". Nothing changes until you select "Apply to the German page".
9. **See the read-back.** After you apply, Unison reads the page back and shows "Change applied and confirmed". Select "Done". The result is checked again and the appeal problem is gone.
10. **Remove the sample.** Go back to the global page and, in the "Sample pages are in your site" message, select "Remove sample pages". Confirm in the dialog.

## 10-minute path

Do the 5-minute path up to step 9, then add the steps below before you remove the sample.

1. **Other verdicts.** Open the French and Spanish comparisons. The sample is built to show more than one kind of result:
   - French: a hotel limit that differs from the other languages, and a carry-over limit of 5 days that the French page leaves out (a MISSING result).
   - Spanish: "días naturales" (calendar days) against "working days" in English. Unison shows CANNOT TELL and says why, because a person must decide.
   - When a comparison has more than one kind of result, filter buttons with counts appear (for example "All 2" and "DIFFERS 1").
2. **Facts that agree.** Select "Show ... agreeing facts". Some of them look different but are the same, such as `1,250.50` in English and `1.250,50` in German, or "two weeks" and "14 days".
3. **What is not checked.** When a page holds content Unison does not read (for example macros or images), a "Not checked" section lists it. The sample pages have none, so the section does not appear there.
4. **Overview.** Go to the Unison global page. The linked sets are listed under "Needs attention first". Use "Search linked pages" to filter by title or by a language such as German.
5. **Re-check on edit.** Edit the English sample page (for example change a number) and publish. Wait up to 3 minutes. Open the Unison byline on the German page. Either the status changed, or the row shows "Out of date" until you select "Check again".
6. **Link your own pages (optional).** On any page, select Unison under the title. Choose whether the page is the original or a translation, set the language, paste the other page's link or ID, and select "Link pages". You need edit rights on both pages to link them, and on at least one to unlink them. With read-only access, Unison says "You can read this page but not edit it" instead of showing the form.
7. **Ask the Rovo agent.** Open one of the sample pages first, then open Rovo chat there and choose the **Unison** agent. The actions use the page that is open; from anywhere else, include the page link in your question. Try a conversation starter, such as "Which facts differ between this page and its translation?". The agent only repeats what the Unison actions return, uses the five verdict words, and cannot change pages.
8. **MCP tools (optional).** See the next section.
9. **Remove the sample** as in step 10 of the 5-minute path.

## MCP tools

MCP tools are off by default. An admin must turn them on:

1. Go to admin.atlassian.com.
2. Open Apps > Sites > your site > Connected apps > Unison > Details.
3. Turn on "Expose tools to MCP-compatible apps".

The app exposes three read-only tools: `check-translation`, `list-mismatches` and `explain-mismatch`. Each takes a page ID or page address. None of them can write to a page.

If a tool answers that user consent is required, ask the Unison agent one question in Rovo chat first, then call the tool again. Developers reported this behaviour of the MCP preview on the Atlassian developer forum.

## What to expect

- **Verdict words** are always one of AGREES, DIFFERS, MISSING, EXTRA and CANNOT TELL.
- **Unison never says a page is "correct".** It checks facts, not meaning.
- **No page is written without a click.** Every fix shows a preview first, and Unison checks the page version before it writes.
- **No data leaves Atlassian.** The app declares no outbound network access.
- **Known weak spot:** false alarms. See [EVAL.md](EVAL.md) for the measured numbers and [README.md](README.md) for the known limits.

## If something looks wrong

| Symptom | What to do |
|---|---|
| Install dialog says "failed" | Check Apps. If Unison is listed, it installed. |
| A page asks for permission | Accept the Forge consent prompt, then repeat the step. |
| Status did not change after an edit | Edit events can take up to 3 minutes. Wait, then select "Check again". |
| A row shows "Out of date" | A page changed after the last check. Open the comparison and select "Check again". |
| No Rovo agent or MCP tools | Confirm the site has Rovo. For MCP, turn on "Expose tools to MCP-compatible apps" as above. |
| "You have no spaces where Unison can create pages" | Ask for permission to add pages to a space, then try again. |
| "Another change is still running" | Unison is still creating or removing sample pages. Wait a moment, then try again. |
| "You can read this page but not edit it" | Linking, unlinking and applying a fix need edit permission on the page. |
| Sample removal reports pages left behind | Select "Forget remaining sample pages". This deletes no page. Delete any left page yourself. |
