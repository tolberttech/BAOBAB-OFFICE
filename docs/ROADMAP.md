# Roadmap

The order is that of the brief. A phase is done when its software works, is documented and is tested. Later phases have no dates, because none has been estimated from real work.

| Phase | Contents | State |
| --- | --- | --- |
| 0 | Audit, architecture, licensing | **Done** |
| 1 | Accounts, Home, settings, database, deployment | **Done** for single people. Organisations move to Phase 11. Email is missing: see below. |
| 2 | Writer | **First release done.** Track changes, mail merge, document comparison, bibliography, columns and form fields remain. |
| 3 | Sheets | **First release done.** Pivot tables, comments on cells, results that spread over cells, pictures and named ranges remain. |
| 4 | Slides | **First release done.** Sound and video, comments, own master slides, connected lines and joined table cells remain. |
| 5 | Grandpa AI across the apps | Needs an API key and allowance |
| 6 | Drive and PDF | Folders, any file type, links, S3 storage, PDF tools |
| 7 | Offline and sync | **Done for Writer, Sheets and Slides.** Each new app adds its own. |
| 8 | Collaboration and Teams | **Live editing, comments and sharing done.** Chat, channels and calls remain. |
| 9 | Mail, Calendar, Forms | Needs an email provider |
| 10 | Desktop apps | Needs signing certificates |
| 11 | Organisations, roles, single sign-on, retention, languages, billing | |

## Next: Phase 6, Drive and PDF

Phase 5, Grandpa AI, needs a key with an allowance, so it waits and Phase 6 goes first.

1. **Folders**, any file type, moving many files at once, details and previews.
2. **Links** that open a file for people without an account, with an end date and a password.
3. **PDF tools** on the device: join, split, turn, reorder, sign, fill in, comment.
4. **More of Microsoft Office** in Writer, Sheets and Slides, from the list of what remains above.
5. Accepted when: a folder of mixed files is uploaded, shared by link and opened by someone without an account, and a PDF is signed offline.

## The 18 acceptance criteria

"Met" means that a test in this repository shows it.

| # | Criterion | State | Shown by |
| --- | --- | --- | --- |
| 1 | Register and sign in | **Met** | `accounts.test.ts`; every browser test |
| 2 | Create and save a document | **Met** | `writer.spec.ts`: write, format, reopen |
| 3 | Reopen without losing formatting | **Met** | same test compares the page before and after |
| 4 | Import and export DOCX | **Met, with listed losses** | `docx.test.ts`; `writer.spec.ts`: open a Word file. Not yet opened in Microsoft Word itself. |
| 5 | Create a spreadsheet | **Met** | `sheets.spec.ts`: type, calculate, format and reopen |
| 6 | Formulas | **Met** for 225 functions | `functions.test.ts` compares the results with LibreOffice; `book.test.ts` |
| 7 | Charts | **Met** for six kinds | `sheets.spec.ts`: charts |
| 8 | XLSX | **Met, with listed losses** | `sheets.spec.ts`: a budget from Excel; `xlsx.test.ts`. Not yet opened in Microsoft Excel itself. |
| 9 | Presentations | **Met** | `slides.spec.ts`: write, draw, change the theme and reopen; the speaker window |
| 10 | PPTX | **Met, with listed losses** | `slides.spec.ts`: a presentation from PowerPoint; `pptx.test.ts`. Not yet opened in Microsoft PowerPoint itself. |
| 11 | Upload and download files | **Partly**: Word, Excel and PowerPoint files, CSV and pictures | Any file type in Phase 6 |
| 12 | Share with permissions | **Met** | `files.test.ts`; `sheets.spec.ts` and `writer.spec.ts`: two people share |
| 13 | Grandpa AI changes authorised documents | Not started | Phase 5 |
| 14 | Work offline | **Met** for Writer, Sheets and Slides | `writer.spec.ts`, `sheets.spec.ts`, `slides.spec.ts`: offline |
| 15 | Sync on return | **Met** for Writer, Sheets and Slides | same tests; `files.test.ts`: two people offline |
| 16 | Desktop apps | Not started. Installable from the browser. | Phase 10 |
| 17 | Recover earlier versions | **Met** | `writer.spec.ts`, `sheets.spec.ts`: versions |
| 18 | Export your data | **Met** | `files.test.ts`: export |

Twelve are met, three more with listed losses, one in part, and two are not started.

## What is needed from the owner

| Needed | For |
| --- | --- |
| A server or hosting account, a domain, and somewhere to keep backups | Putting this release online |
| An email sending service | Password reset, confirming addresses, invitations |
| A Grandpa AI key with an allowance above $0, and a yes to using it with whichever model it runs | Phase 5 |
| The licence for this repository, and the official Baobab Office logo | The release. A simple mark stands in for the logo. |
| Translators for each language | A language is offered only once translated and tested |
| Apple and Microsoft signing certificates | Phase 10 |
