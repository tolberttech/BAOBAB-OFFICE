# Security

## What protects people now

| Risk | Protection |
| --- | --- |
| Stolen password database | scrypt (N=32768, r=8, p=3) with a salt for each person |
| Password guessing | 10 tries for one address and email in 15 minutes, 50 for an email, 200 for an address. The answer is the same for unknown emails. |
| Stolen session | Random token, stored only as a hash. HttpOnly, Secure and SameSite cookie. Ends after 30 days without use. People can see and end their sessions. A password change ends the others. |
| Password alone | Two-step sign-in (TOTP), each code usable once, with recovery codes. Its secret is encrypted with AES-256-GCM and tied to the account. |
| Requests from other sites | Origin and Sec-Fetch-Site are checked on every change and on live connections |
| Script injection | A content policy that allows only our own scripts. Documents are a checked structure, never raw HTML. Links are limited to safe kinds. |
| Reading someone's file | One access check for every route. A file you may not see answers as if it did not exist. |
| Access after sharing ends | Live connections close at once, and are checked again every 30 seconds |
| Hostile Word and Excel files | Limits on unpacked size and on the number of parts, no DTDs or entities, nothing fetched from outside. On the server, LibreOffice only ever opens files that we wrote. |
| Files of older programs | LibreOffice opens them, in a container of its own without internet, database, secrets or lasting storage, one file at a time, with macros and links switched off. A test sends files that try to read the computer or to call other places. What comes back is treated like any upload. Someone who breaks out of LibreOffice could still disturb or read the files that others open there until it is started again. |
| Heavy or hostile formulas | Formulas are read by our own parser and never run as code. None can fetch anything. The server calculates in a separate thread with a memory and time limit, so one workbook cannot stop the others. |
| Text that looks like a formula | It stays text when exported to Excel |
| Hostile pictures | Type read from the bytes, not the name. No SVG. Size limits. |
| Uploaded files that are web pages or programs | Always sent as a download, in a sandbox. Only pictures, sound and film are shown by the browser itself, by the ending of the name. PDFs are drawn by PDF.js with our own fonts; programs inside them are never run. |
| Links for people without an account | 256 random bits, stored as a hash and encrypted for their owner. A password is checked slowly, at most 20 tries from one address in 15 minutes. An end date, a new password, the trash and switching off all end access at once. Visitors can only read. |
| Reading other people's chats | One check for every route and every live event. A chat one is not in answers as if it did not exist. Whoever is removed loses its messages and its files at once. |
| Unwanted messages | People are found by their complete email address or because they already work together. Anyone can be blocked. New chats and messages are limited in number. |
| Files in chats | Sending a file gives its people the chosen right, never more, and only its owner can give it. Deleting the message takes it back. |
| Calendars | One check for every route: a calendar or event one may not see answers as if it did not exist. Guests see their event and nothing else of the calendar. The address for other programs is 256 random bits, stored as a hash and encrypted for its owner, who can close or renew it. |
| Addresses people type in | The server reads calendars at addresses given by people (`apps/server/src/outside.ts`). Names are looked up first and only addresses of the open internet are called, the very ones that were checked, also after every redirection; only web ports, 20 seconds and 5 MB, counted after unpacking. The file is read in a separate thread with little memory. The address is stored encrypted and shown only to the owner. An operator can allow the own network with `CALENDARS_FROM_OWN_NETWORK`; everybody with an account can then make the server call addresses there. |
| Baobab inside other websites | No page can be shown inside another website, so nobody can be led to press something in Baobab without seeing it. The one exception is the address `/e/…` of a form whose owner allowed it, if they like only for the websites they name. It shows the form alone, never a sign-in, and ends as soon as the form asks for an account. The website around it learns only how tall the form is and that something was sent. |
| Things shared with the app | What another app shares waits on the device until the person has chosen what to do with it. Another website can send such a form too, so nothing is ever opened, kept or sent without that choice. |
| Busy times | Nobody sees them until the person allows it, and then only people of the same teams see when, never what, where or with whom. Those a calendar was shared with see the times in what they may open anyway. |
| Organisations | Administrators have a say only over accounts made for the organisation, never over one that somebody brought along, and never over people above them. Giving a new password, resetting two-step sign-in and removing somebody ask for the administrator's own password (and code); the person sees it in their activity and must choose a new password at once. Invitations are 256 random bits, stored as a hash and encrypted, end by date and by number, and can be ended. An organisation always keeps an owner who is not locked out. Locking ends every session and open connection. |
| Sharing outside | Enforced by triggers in the database, tested for files, folders, links, chats, teams, files in chats, calendars, their addresses, guests and forms. |
| Forms | The address is 128 random bits, stored as a hash and encrypted for those who may change the form. What visitors get says nothing about right answers, also through a link to the file. Every answer is checked again on the server against the form; answers to questions not on the way are dropped. Only people who may change a form read its answers. Answers arrive in a linked spreadsheet only while the person who set that up may change both files, which is checked for every batch; starting and stopping it is in the activity log. In CSV files a text that a spreadsheet would take for a formula is made harmless. |
| Notebooks | Checked like all other files, for the whole notebook. Links in a page open inside the app only when they lead to this same server; others are ordinary links. |
| Plans | Who may see a task is asked each time "My tasks" is read, so ending a share empties the list at once. Notices about tasks go only to people who can open the plan. Visitors with a link do not get the comments or the names of attached files. |
| Notices while closed | Sealed for one browser, so the company that carries them cannot read them. The server calls only addresses of known makers of browsers, over HTTPS and without following redirects, so nobody can make it call other machines. Rights are checked when a notice is sent. Signing out, also from another device, ends them. A device can hide names and words. |
| Calls | Only people of the chat can join, and whoever is removed or blocked leaves the call at once. Voices and pictures are encrypted (DTLS-SRTP) and go from browser to browser, or through your own relay, which cannot read them. The microphone and camera start only when a person calls or answers. |
| Shared computers | Signing out deletes everything kept on the device. Pictures and files are not left in the browser's cache. |
| Finding out what happened | Sign-ins, sharing, exports, deletion and security changes are recorded, and people see their own |

Tests in `apps/server/test`, `packages/*/test` and `e2e` cover accounts, two-step sign-in, password guessing, requests from other sites, file access, access ending while a document is open, pictures, unsafe Word and Excel files, and signing out. The secure cookie, the content policy and the refusal of other sites were also checked in the production image.

## Known gaps

In order of importance for a public launch:

1. **Email addresses are not confirmed.** Someone could register with another person's address, and then receive what is shared with that address. Until an email service is connected, set `ALLOW_REGISTRATION=false` once your people have joined, or run it for people who know each other.
2. **No password reset by the person.** An operator does it: see [Deployment](DEPLOYMENT.md).
3. **An editor could sign a comment with another name.** Names on comments and cursors come from the browser. The activity log, versions and "changed by" come from the server and cannot be forged this way.
4. **Documents are not encrypted on the device** beyond what the device does itself. Someone who can open the browser profile can read them. Documents and messages are not end-to-end encrypted on the server either.
5. **People in a call can find out each other's internet address**, as in most calling apps. With your own relay and `TURN_ONLY=true` they cannot. Whoever controls the server could place themselves between callers: there is no code to compare yet.
6. Someone whose access ends while they are offline keeps the copy on their device until it next connects.
7. **Uploaded files are checked for viruses only when a scanner is connected** (`CLAMAV`, see [Deployment](DEPLOYMENT.md)). Connect one before opening registration to everyone. Without one, Drive still never runs or shows a file as a web page.
8. No independent security test has been made.

## Before AI arrives

Document text must be treated as untrusted: see section 4 of [Architecture](ARCHITECTURE.md). AI keys belong in the server's environment and never in the web app.

## Reporting

There is no address for reports yet. The owner should choose one before launch.
