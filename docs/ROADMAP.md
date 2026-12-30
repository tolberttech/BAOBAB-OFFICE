# Roadmap

The order is that of the brief. A phase is done when its software works, is documented and is tested. Later phases have no dates, because none has been estimated from real work.

| Phase | Contents | State |
| --- | --- | --- |
| 0 | Audit, architecture, licensing | **Done** |
| 1 | Accounts, Home, settings, database, deployment | **Done** for single people. Email is missing: see below. |
| 2 | Writer | **First release done.** Track changes, comparison, mail merge, bibliography and columns were added later. Equations, form fields and sections too. |
| 3 | Sheets | **First release done.** Pivot tables, comments on cells, results that spread and names were added after it. So were rules about typing, links, small charts in cells and help with lists. So were tables that grow by themselves and lend their names to formulas, pictures, locked sheets, groups that fold away, and the rows behind a pivot number. |
| 4 | Slides | **First release done.** Blends, shadows, comments, connected lines, joined table cells, sound and video, own master slides, several designs in one presentation, and diagrams drawn from a list were added after it. |
| 5 | Grandpa AI across the apps | Needs an API key and allowance |
| 6 | Drive and PDF | **Done.** S3 storage is put off until the size asks for it: see [Architecture](ARCHITECTURE.md). |
| 7 | Offline and sync | **Done for Writer, Sheets and Slides.** Each new app adds its own. |
| 8 | Collaboration and Teams | **Done for up to 8 people in a call.** Remaining: larger meetings, which need a media server. |
| 9 | Mail, Calendar, Forms | **Calendar and Forms done.** Mail needs an email provider. |
| 10 | Desktop apps | Needs signing certificates |
| 11 | Organisations, roles, single sign-on, retention, languages, billing | **Organisations, roles, rules, activity log, retention and French done.** Single sign-on, more languages and billing are open. |

## Next: more of Microsoft Office

Phase 5, Grandpa AI, needs a key with an allowance, so it waits. Until then the apps came closer to Word, Excel and PowerPoint, and Teams was begun:

1. **Writer**: done.
2. **Sheets**: ~~pivot tables, comments on cells, results that spread, named ranges~~ (done). ~~Rules about typing, removing duplicates, text to columns, links, small charts, goal seek~~ (done). ~~Tables, pictures, locked sheets~~ (done). ~~Groups that fold away, the rows behind a pivot number~~ (done).
3. **Slides**: ~~joined cells, gradients, shadows, comments, connected lines, sound and video, own master slides, several designs in one show, movement along a way, pauses, diagrams drawn from a list~~ (done).
4. **Teams**: ~~chats, groups, teams, channels, files, search, offline, calls, polls, pinned messages~~ (done).

5. **Planner**, like Microsoft Planner and To Do: ~~boards, table, month, timeline, numbers, my tasks, notices~~ (done). ~~Tasks of a chat or channel inside Teams, tasks that wait for others~~ (done).
6. **Notes**, like OneNote: ~~sections, pages, marks, drawing, links, templates, search, sound recordings, comments~~ (done). Open: handwriting to text.

## The 18 acceptance criteria

"Met" means that a test in this repository shows it.

| # | Criterion | State | Shown by |
| --- | --- | --- | --- |
| 1 | Register and sign in | **Met** | `accounts.test.ts`; every browser test |
| 2 | Create and save a document | **Met** | `writer.spec.ts`: write, format, reopen |
| 3 | Reopen without losing formatting | **Met** | same test compares the page before and after |
| 4 | Import and export DOCX | **Met, with listed losses** | `docx.test.ts`; `writer.spec.ts`: open a Word file. Not yet opened in Microsoft Word itself. |
| 5 | Create a spreadsheet | **Met** | `sheets.spec.ts`: type, calculate, format and reopen |
| 6 | Formulas | **Met** for 499 functions | `functions.test.ts` compares the results with LibreOffice; `book.test.ts` |
| 7 | Charts | **Met** for six kinds | `sheets.spec.ts`: charts |
| 8 | XLSX | **Met, with listed losses** | `sheets.spec.ts`: a budget from Excel; `xlsx.test.ts`. Not yet opened in Microsoft Excel itself. |
| 9 | Presentations | **Met** | `slides.spec.ts`: write, draw, change the theme and reopen; the speaker window |
| 10 | PPTX | **Met, with listed losses** | `slides.spec.ts`: a presentation from PowerPoint; `pptx.test.ts`. Not yet opened in Microsoft PowerPoint itself. |
| 11 | Upload and download files | **Met** | `drive.test.ts`, `drive.spec.ts` |
| 12 | Share with permissions | **Met** | `files.test.ts`; `sheets.spec.ts` and `writer.spec.ts`: two people share |
| 13 | Grandpa AI changes authorised documents | Not started | Phase 5 |
| 14 | Work offline | **Met** for Writer, Sheets and Slides | `writer.spec.ts`, `sheets.spec.ts`, `slides.spec.ts`: offline |
| 15 | Sync on return | **Met** for Writer, Sheets and Slides | same tests; `files.test.ts`: two people offline |
| 16 | Desktop apps | Installable from the browser: opens Office files from the desktop, takes what phones share. Programs to download need certificates. | Phase 10 |
| 17 | Recover earlier versions | **Met** | `writer.spec.ts`, `sheets.spec.ts`: versions |
| 18 | Export your data | **Met** | `files.test.ts`: export |

Thirteen are met, three more with listed losses, and two are not started.

## What is needed from the owner

| Needed | For |
| --- | --- |
| A server or hosting account, a domain, and somewhere to keep backups | Putting this release online |
| An email sending service | Password reset, confirming addresses, invitations |
| A Grandpa AI key with an allowance above $0, and a yes to using it with whichever model it runs | Phase 5 |
| The licence for this repository, and the official Baobab Office logo | The release. A simple mark stands in for the logo. |
| A native speaker to check the French, and translators for other languages | The French is complete but unchecked, and says so in Settings |
| Apple and Microsoft signing certificates | Phase 10 |
