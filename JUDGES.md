# Judge guide

Unison finds the facts that disagree between language versions of a Confluence page: numbers, dates, durations, money, times, links, emails and codes. It does not translate and it does not check meaning.

**[Install Unison on your Confluence site](https://developer.atlassian.com/console/install/46c2f15b-97a1-4382-91e2-a8e8d3424730?signature=AYABeBtGkLcXCTOt3a3LCdNf7XoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBZHXEfrBrpCO0NeWISFaoYAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJBj%2BeYzGroVNfMA8AIBEIA7piuLlhVLGz70poJJii9skgCZES9EZ%2FQUrvSy2socfURtylcOp%2F%2BJTzaRc8%2BRrzfMV%2FknwatBfMwyKpwAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEKVtGgUCEc9VMNSyEaXrRBAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMhCA4dkPF%2F34tM7R%2BAgEQgDuAq13afMvPDNHvD8GRy3lzKso%2FSZaAURVXo9IayHNzr%2FZrrHUVW4%2BT%2BaYGgrhsLiUosvtgeYeN7E2LPAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZGXDPB56mrvgLivUuIAQqMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyy7kA8AX52F0U9WyECARCAOwgjMyRM3VVYP3biT47L5i3yr146LdoW6%2BADOuLV7Z8yaqh0BdzVoM44kFWdJuswxp%2Bj%2BiZOBwealBHXAgAAAAAMAAAQAAAAAAAAAAAAAAAAAICxYUM046RZ1KURA8vW28n%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKfOQAufHN%2BEPPPlbYU9Pz7KvqAypuUziO6Ra6MwfnOw0eaWME9Dn271Wpia3Ckb2wV1HgduDa8h8ZHmH4MKHw5GtI%3D&product=confluence)**

## First result in 90 seconds

You need Confluence and permission to add pages in one space. The app brings its own sample pages.

1. **Install** from the link above. If the dialog says "failed", look under **Apps** first: if Unison is listed, it installed.
2. In Confluence, open **Apps > Unison**. If a consent prompt appears, accept it.
3. Under **"Try it with sample pages"**, choose a space and select **"Create sample pages"**. This can take up to half a minute.
4. In the green **"Sample pages created"** message, select **"Open the German result"**.

**You should see:** "1 fact differs between English and German", and one DIFFERS card. English says **30 days**. German says **14 Tage**.

If you closed the message, find German under "Needs attention first" and select "Open comparison". If you see "Sample pages are in your site" instead of step 3, a sample already exists. Select "Remove sample pages" for a fresh start.

## Verified live

Seen working on a real Confluence Cloud site on 22 Dec 2026, on the sample handbook. The first steps were repeated on the production version at 22:03 IST: create the sample, open the German result, find the cause, apply the fix, and "All 16 facts agree". The other rows were seen earlier that day on the development version:

| Step | What we saw |
|---|---|
| Create and remove the sample | The old set was removed, then four new linked pages were created |
| Status under the page title | "1 fact differs", then "Agrees with English" after the fix |
| Find the cause | "English changed from 14 days to 30 days in version 2. The German page was not updated." |
| Apply a fix | "Change applied and confirmed", then "All 16 facts agree" |
| A page changes after the preview | Apply is refused: "A page changed after this check". Nothing was changed |
| Edit the English page | Checked again in the background in under a minute that time. Atlassian allows up to 3 minutes |
| Not sure | Spanish: 10 working days against "10 días naturales" is CANNOT TELL |
| Rovo agent | Quoted "21 days" and "30 Tage" from the two pages |

Also seen live: "Out of date" on old results in the overview after an app update, and the warning about unpublished edits in the fix dialog. "Out of date" under the page title is covered by automated tests only.

Not tested live yet: a page that a second account cannot open (covered by automated tests only), and a call from an outside MCP client.

## Before you start

- Use your Atlassian "One Atlassian" demo site (Confluence, with Rovo).
- You need permission to add pages in one Confluence space. The sample pages are created as you.
- Page edit events can take up to 3 minutes to arrive. If a status does not change right after an edit, wait, then open the comparison and select "Check again".
- **After an app update, old results show "Out of date" until you select "Check again".** Opening the comparison also runs a new check. This is on purpose: Unison does not show an answer from an older version of its rules as current. A fresh install with new sample pages is not affected.

## 5-minute path

Do the four steps above first. You are now on the German comparison.

1. **Read the DIFFERS card.** It is under "Facts to review", in the "Appeals" section. It quotes both pages: 30 days in English, 14 Tage in German.
2. **See the cause.** Select "Find the cause". Unison says "English changed from 14 days to 30 days in version 2. The German page was not updated." It also shows who edited it, with "Before the edit" and "After the edit". The editor is you, because the sample was created as you.
3. **Preview a fix.** Select "Suggest a fix". You see "Now on the German page" and "After the fix". The dialog also warns: "Unpublished edits on this page may be lost. Publish them first." The sample page has none.
4. **Apply it.** Nothing changes until you select "Apply to the German page". Unison then reads the page back and shows "Change applied and confirmed". Select "Done". The headline now says that all facts agree.
5. **See the status on a page.** Open "Mitarbeiterhandbuch (Unison sample)" in Confluence. Under the title, the Unison item says "Agrees with English". Reload the page if it still shows the old text. Select it to open the same comparison there.
6. **Remove the sample.** Skip this if you want the 10-minute path. Open Apps > Unison. In the "Sample pages are in your site" message, select "Remove sample pages" and confirm.

## 10-minute path

Do the 5-minute path up to step 5, then add the steps below before you remove the sample.

1. **Other verdicts.** Open Apps > Unison and select "Open comparison" for French, then for Spanish. The sample is built to show more than one kind of result:
   - French: a hotel limit that differs from the other languages, and a carry-over limit of 5 days that the French page leaves out (a MISSING result).
   - Spanish: "días naturales" (calendar days) against "working days" in English. Unison shows CANNOT TELL and says why, because a person must decide.
   - When a comparison has more than one kind of result, filter buttons with counts appear (for example "All 2" and "DIFFERS 1").
2. **Facts that agree.** Select "Show ... agreeing facts". Some of them look different but are the same, such as `1,250.50` in English and `1.250,50` in German, or "two weeks" and "14 days".
3. **What is not checked.** The "Not checked" section at the bottom lists content Unison does not read, such as macros and images. The sample pages have none, so it says "No macros, images or other unreadable content were left out of this check."
4. **Overview.** Go to the Unison global page. The linked sets are listed under "Needs attention first". Use "Search linked pages" to filter by title or by a language such as German.
5. **Re-check on edit.** Edit the English sample page: change 25 days of paid leave to 26, and publish. Reload the German page. Its Unison status says "Out of date" until the background check has run, which can take up to 3 minutes. Then it says "1 fact differs". To skip the wait, open the comparison: Unison checks the new version at once.
6. **Link your own pages (optional).** On any page, select Unison under the title. Choose whether the page is the original or a translation, set the language, paste the other page's link or ID, and select "Link pages". You need edit rights on both pages to link them, and on at least one to unlink them. With read-only access, Unison says "You can read this page but not edit it" instead of showing the form.
7. **Ask the Rovo agent.** Open one of the sample pages first, then open Rovo chat there and choose the **Unison** agent. The actions use the page that is open; from anywhere else, include the page link in your question. Try a conversation starter, such as "Which facts differ between this page and its translation?". The agent only repeats what the Unison actions return, uses the five verdict words, and cannot change pages.
8. **MCP tools (optional).** See the next section.
9. **Remove the sample** as in step 6 of the 5-minute path.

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
- **No outside service.** The app declares no outbound network access and calls no LLM. If an admin turns on the MCP tools, the client you connect receives the quotes you are allowed to read.
- **Known weak spot:** false alarms. See [EVAL.md](EVAL.md) for the measured numbers and [README.md](README.md) for the known limits.

## If something looks wrong

| Symptom | What to do |
|---|---|
| Install dialog says "failed" | Check Apps. If Unison is listed, it installed. |
| A page asks for permission | Accept the Forge consent prompt, then repeat the step. |
| Status did not change after an edit | Edit events can take up to 3 minutes. Wait, then select "Check again". |
| A row or a page status shows "Out of date" | A page changed, or the app was updated, after the last check. Open the comparison and select "Check again". |
| No Rovo agent or MCP tools | Confirm the site has Rovo. For MCP, turn on "Expose tools to MCP-compatible apps" as above. |
| "You have no spaces where Unison can create pages" | Ask for permission to add pages to a space, then try again. |
| "Another change is still running" | Unison is still creating or removing sample pages. Wait a moment, then try again. |
| "You can read this page but not edit it" | Linking, unlinking and applying a fix need edit permission on the page. |
| Sample removal reports pages left behind | Select "Forget remaining sample pages". This deletes no page. Delete any left page yourself. |
