# Roadmap

The order is that of the brief. A phase is done when its software works, is documented and is tested. Later phases have no dates, because none has been estimated from real work.

| Phase | Contents | State |
| --- | --- | --- |
| 0 | Audit, architecture, licensing | **Done** |
| 1 | Accounts, Home, settings, database, deployment | **Done** for single people. Organisations move to Phase 11. Email is missing: see below. |
| 2 | Writer | **First release done.** Track changes, mail merge, document comparison, bibliography, columns and form fields remain. |
| 3 | Sheets | Next |
| 4 | Slides | |
| 5 | Grandpa AI across the apps | Needs an API key and allowance |
| 6 | Drive and PDF | Folders, any file type, links, S3 storage, PDF tools |
| 7 | Offline and sync | **Done for Writer.** Each new app adds its own. |
| 8 | Collaboration and Teams | **Live editing, comments and sharing done.** Chat, channels and calls remain. |
| 9 | Mail, Calendar, Forms | Needs an email provider |
| 10 | Desktop apps | Needs signing certificates |
| 11 | Organisations, roles, single sign-on, retention, languages, billing | |

## Next: Phase 3, Sheets

1. **Formula engine of our own.** HyperFormula, the usual choice, is under a proprietary licence in its current version. A parser and dependency graph with the most used functions first, each checked against LibreOffice's result for the same workbook.
2. **Grid** drawn on canvas, storing cells in Yjs, so offline and live editing come with it.
3. **XLSX** import and export with the same rule as Writer: say what could not be kept.
4. **Charts, sorting, filters, conditional formats, frozen panes.** Pivot tables after that.
5. Accepted when: a budget workbook from Excel opens, recalculates to the same values, is edited offline, and goes back to Excel.

## The 18 acceptance criteria

"Met" means that a test in this repository shows it.

| # | Criterion | State | Shown by |
| --- | --- | --- | --- |
| 1 | Register and sign in | **Met** | `accounts.test.ts`; every browser test |
| 2 | Create and save a document | **Met** | `writer.spec.ts`: write, format, reopen |
| 3 | Reopen without losing formatting | **Met** | same test compares the page before and after |
| 4 | Import and export DOCX | **Met, with listed losses** | `docx.test.ts`; `writer.spec.ts`: open a Word file. Not yet opened in Microsoft Word itself. |
| 5 | Create a spreadsheet | Not started | Phase 3 |
| 6 | Formulas | Not started | Phase 3 |
| 7 | Charts | Not started | Phase 3 |
| 8 | XLSX | Not started | Phase 3 |
| 9 | Presentations | Not started | Phase 4 |
| 10 | PPTX | Not started | Phase 4 |
| 11 | Upload and download files | **Partly**: Word files and pictures | Any file type in Phase 6 |
| 12 | Share with permissions | **Met** for documents | `files.test.ts`; `writer.spec.ts`: two people share |
| 13 | Grandpa AI changes authorised documents | Not started | Phase 5 |
| 14 | Work offline | **Met** for Writer | `writer.spec.ts`: offline |
| 15 | Sync on return | **Met** for Writer | same test; `files.test.ts`: two people offline |
| 16 | Desktop apps | Not started. Installable from the browser. | Phase 10 |
| 17 | Recover earlier versions | **Met** for Writer | `writer.spec.ts`: go back to an earlier version |
| 18 | Export your data | **Met** | `files.test.ts`: export |

Eight are met in full, one with listed losses, one in part, and eight are not started.

## What is needed from the owner

| Needed | For |
| --- | --- |
| A server or hosting account, a domain, and somewhere to keep backups | Putting this release online |
| An email sending service | Password reset, confirming addresses, invitations |
| A Grandpa AI key with an allowance above $0, and a yes to using it with whichever model it runs | Phase 5 |
| The licence for this repository, and the official Baobab Office logo | The release. A simple mark stands in for the logo. |
| Translators for each language | A language is offered only once translated and tested |
| Apple and Microsoft signing certificates | Phase 10 |
