# Privacy

Unison is a Forge app for Confluence, built for the Codegeist 2026 contest. This page says what it reads, what it stores and where. Last update: 22 December 2026.

## What it reads

- The Confluence pages that a person links, and their older versions. In the app and in the Rovo agent, pages are read with the permissions of the person who is using it. A background check after an edit runs as the app.

## What it stores

All data stays in Forge storage, which Atlassian hosts:

- which pages are linked, by page ID, with their languages and dates,
- the last result of each check, including short quotes from the two pages,
- a log of applied fixes: page IDs, versions, date, and the old and the new text,
- the list of sample pages the app created.

Unison does not store names, email addresses or Atlassian account IDs as separate data. A quote can hold any text that was on a linked page, such as an email address written there.

## Where data goes

- The app has no server of its own and calls no outside service. It calls no AI model.
- Two optional features pass results on: the Rovo agent, which Atlassian runs, and the MCP tools. MCP tools are off until an admin turns them on. A connected client then receives quotes that the person using it is allowed to read.

## Logs

If something fails, the app writes a short line to the Forge app log: an error code or an error type, and in one case the IDs of the two pages. It never writes page text, names or account IDs. The logs are used only to find faults.

## Deleting data

- "Remove sample pages" deletes the sample pages and their stored data.
- For linked pages of your own, unlink them in the app. That deletes the link and the stored results. The log of applied fixes stays until the app is uninstalled.
- After an uninstall, Atlassian handles the app's stored data under the Forge platform rules.

## Questions

Open an issue: https://github.com/abhi-0404/unison-codegeist-2026/issues. Issues are public, so do not post page content.
