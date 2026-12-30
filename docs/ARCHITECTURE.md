# Architecture report

December 2026. What was found, what was decided, and why.

## 1. What existed

| Repository | Found | Use |
| --- | --- | --- |
| `BAOBAB-OFFICE` | Empty: no commits, database, credentials or deployment. | Everything here is new. Nothing was overwritten. |
| `Libgpt` (Grandpa AI) | A live Node and Express service with a developer API at `https://libgrandpaai.com/v1`, in the shape of OpenAI chat completions, model `grandpa-ai`. | Call that API from our server in Phase 5. Its licence reserves all rights, so none of its code was copied. |
| `Grandpa-AI` | Persona, prompt and safety modules. Not a running service. | Reference for how Grandpa AI should speak. |
| `BAOBAB` (Baobab Studio) | A code editor, a separate product. Same stack as chosen here. It has a provider layer for several AI companies. | Same approach to providers in Phase 5. Shared colours. |

Facts about the Grandpa AI API that shape Phase 5:

- **The brief names OpenAI as the first provider. The live service, according to its README, now uses Meta's model API with OpenAI switched off.** Baobab Office will call Grandpa AI, not OpenAI directly, so this choice stays inside Grandpa AI. The owner should confirm that is what they want.
- API spending starts at an allowance of $0 until the owner raises it, with 20 requests a minute per key. An office product with many users needs a higher limit or a key of its own.
- It has no native tool calls, and a streamed answer arrives in one piece. Editing a document through it needs a strict text format that our server checks.

## 2. Decisions

| Question | Decision | Reason |
| --- | --- | --- |
| Next.js? | **No.** Vite and React, one page, with a service worker. | The app must open with no network. Server rendering gives nothing behind a sign-in and works against offline use. The same build goes into Tauri unchanged. |
| Real-time and offline | **Yjs from the first day**, not as a later phase. | Offline merging and live editing are the same problem. Adding it later would mean rewriting storage and the editor. This is why parts of phases 7 and 8 are already done. |
| Editor | Tiptap 3 on ProseMirror, our own document model. | MIT licence, proven with Yjs, works on phones and offline. |
| ONLYOFFICE or Collabora as the editor? | **Not as the core.** Possible later as an optional high-fidelity editor. | Both need a server for every keystroke, so neither works offline. See [Licensing](LICENSING.md) for cost and limits. |
| DOCX | Our own importer; the `docx` library for export. | Both run in the browser, so Word files open and download offline. The importer names everything it cannot keep. |
| Spreadsheet engine | Our own, in `packages/sheets`. | HyperFormula needs a paid licence or the GPL. Results are compared with LibreOffice's in the tests. |
| Spreadsheet grid | Page elements, only those on screen. **Not canvas**, as first planned. | Screen readers, browser zoom and text entry work without a second copy of the sheet. A test opens 10 000 rows and jumps to the last. |
| Slide surface | Page elements at a fixed size of 1280 × 720, scaled to the screen. **Not canvas.** | The same drawing serves editing, small pictures of slides, presenting and print. Screen readers can read it. |
| PPTX | Our own importer and exporter. Every slide carries its whole look, with a real theme, layouts and notes. | Works offline. Text can still be edited and charts keep their numbers in PowerPoint. |
| Rows and columns in a shared sheet | Each has a permanent id, and stored formulas refer to those ids. | Two people can insert rows offline at the same time and every formula still points at the right cells. |
| PDF | LibreOffice on the server, given only DOCX, XLSX and PPTX that we produced. | Good page layout. Files of older programs come from strangers, so another LibreOffice opens those, in a closed container (`apps/server/src/opener.ts`). Browser printing is the fallback offline. |
| Server | Node 22 running TypeScript directly, Fastify, one process. | One language across the product. No build step on the server. |
| Database | PostgreSQL. PGlite, the same engine embedded, for trials and tests. | One set of SQL. The tests run on both. |
| S3 storage | **Not yet, also after Drive.** Uploaded files are in PostgreSQL in parts of 4 MB. | One thing to back up, one thing to restore, and a file and its rights can never disagree. An upload continues after a break, and only one part is in memory. Bytes are read and written in one place, `drive.ts`, so moving them later touches nothing else. |
| Redis, queues, microservices | **Not yet.** | Nothing needs them at this size. The point where that changes is in section 5. |
| Desktop | Tauri, in Phase 10. | Small installers and the same web app. Needs signing certificates for Windows and macOS. |

## 3. How it fits together

```mermaid
flowchart LR
  subgraph Device
    UI[Home, Writer, Sheets and Slides] --> Y[Yjs file]
    Y --> IDB[(IndexedDB)]
    UI --> OUT[Outbox]
    OUT --> IDB
    SW[Service worker: the app itself]
  end
  Y <-->|WebSocket: small changes| ROOM
  OUT -->|HTTPS: new files, pictures| API
  subgraph Server
    API[Fastify API] --> ACC[Accounts]
    API --> FILES[Files and access]
    ROOM[Live room per open file] --> FILES
    API --> PDF[LibreOffice]
    FILES --> PG[(PostgreSQL)]
    ACC --> PG
  end
```

**Writing.** Each keystroke changes the Yjs document and is written to IndexedDB with strict durability. It goes to the server's room for that file, which passes it to the others there and saves within two seconds. The server then sends back how far it has stored. The screen says "Saved" only after that message, and "Saved on this device" only after IndexedDB has confirmed.

**Offline.** The service worker holds the whole app. New documents and pictures wait in an outbox. On return, files are created first, then pictures, then changes. File ids are made on the device, so sending twice is harmless.

**Access.** Every read and write passes through `Files.access`. Open connections are checked again every 30 seconds, and closed at once when sharing changes.

**Teams.** Every new, changed or deleted message gets the next number of one sequence for the whole server, given under a lock so that numbers appear in order. A device remembers the last number it saw and asks for what came after, so nothing is missed after a pause. One WebSocket for each open page carries messages, who is here and who is writing. A message gets its id on the device, so sending twice is harmless. Files sent in a chat are not copied: `shares_of` adds the chat's right to those given by name.

**Organisations.** A person is in one at most, as a column of the person, so that every question about rules is one lookup. Accounts made through an invitation belong to the organisation (`managed`); an account somebody brings along stays theirs, and administrators have no power over it. The rules about sharing outside are triggers in the database, on every table that lets one person see something of another: a new way of sharing cannot forget them, and anything not clearly allowed is refused. They count for new sharing; what was shared before is counted and ended by an administrator. Retention runs once an hour on the server. The activity log is the same table as each person's own activity, marked with the organisation of that moment, so nothing from before joining appears.

**Calendar.** Times are kept as written, with their zone, and turned into moments only when shown, so a weekly meeting stays at nine when clocks change. An event is one JSON value; its single changed days are inside it, so a series is one row. The days themselves are never stored: the browser works them out from the rule. Every change takes the next number of its calendar, and a device asks for what came after the number it knows. Changes made offline wait in a queue and are applied over what the server said last, so the screen is right at once. Each change names only the parts it touches, so two people can change the title and the place of one event at the same time.

**Followed calendars.** A calendar can follow an address on the internet (`apps/server/src/follow.ts`). The server reads it, asking only for changes, and compares it with what is there, so devices hear only about events that are really different. An entry keeps its number from one reading to the next. When reading fails the events stay, the reason is shown, and it is tried again after one hour, then two, up to two days.

**Forms.** The questions are a shared document like all other files, so folders, sharing, versions and offline work came with it. The address to answer at and the answers are ordinary rows, apart from the document, and never reach a device of somebody who may only read the form. The way through a form, the checks and the marks are one set of functions (`packages/forms`): the browser uses them to help, the server uses them again and trusts nothing it is sent. One can only be sent forwards, so no form can lead in circles. With each answer the server remembers the questions as they were, so answers stay readable after changes. Somebody who opens a form by its address does not download the whole app; whoever wants the form without a connection says so with a button.

**Answers in a spreadsheet.** A form can keep spreadsheets up to date (`packages/forms/src/flow.ts`, `apps/server/src/flows.ts`). Only the server writes those rows: if browsers did, two people with the file open would bring the same answer twice, and nothing would arrive while nobody looks. Each answer has a number within its form that is never given again, and its row is known by that number, not by its place, so people may sort, filter, add columns and formulas, and write beside the table. The work happens in the thread for spreadsheets, and goes into the live document as an ordinary change. Before every batch the server looks again whether the person who set it up may still see the answers and still change the spreadsheet. One process at a time holds a link, so several processes on one database do not double anything.

**Notebooks.** A notebook is one shared document. The list of pages is small and separate from their texts: each page has a text of its own, and the editor of Writer is tied to the text of the open page only. Moving a page changes where it stands, not its text, so nobody writing on it is disturbed. All pages of a notebook are loaded together, which makes search and work without a connection simple, and is why a notebook has a limit of 2,000 pages. A drawing is kept twice: as a picture, which every program can show, and as its strokes, so that it can be drawn on again.

**Plans.** A plan is a shared document like all other files. Each time it is saved the server also writes its tasks into an ordinary table (`apps/server/src/tasks.ts`), because "my tasks" asks one question of many plans, and opening each of them would be slow. The table is a copy that can be made again; rights are checked when it is read, not when it is written. The app never changes that table: ticking off a task in "My tasks" opens the plan for a moment and changes it there, so it also works without a connection and two people never disagree.

**Notices while closed.** Only the maker of a browser can wake it, so the server hands letters to Google, Mozilla, Apple or Microsoft. Each letter is sealed for one browser (RFC 8291), written with Node's own cryptography and checked against the example in the standard; the carrier sees who is told and when, not what. The key of the server comes from `SECRET_KEY`, so there is nothing more to set up. A message waits four seconds, and is not sent if it was read meanwhile on another device. For reminders each event keeps the next moment at which one may be due; a database trigger resets it at every change, so no way of changing an event can forget it. Every 20 seconds the server takes the events that are due, with a lock, so two servers never send the same reminder.

**Calls.** Every two browsers in a call have one WebRTC connection of their own. The server only passes their greetings along and knows who is in which call, in memory. The person who comes later makes the offer, with lines for voice, camera and screen prepared at once, so that nothing has to be agreed again when a camera goes on. This costs no media server and little money, and it is private; its price is that everyone uploads to everyone, hence the limit of 8. The size of the pictures falls with the number of people, so that together they stay near 1.2 megabits a second. A larger meeting would need a media server such as LiveKit or mediasoup, behind the same buttons. The room behind a person is blurred or replaced in a worker on their own device (`teams/backdrop.worker.js`), before the picture goes into any line. It uses the older MediaPipe package on purpose: the newer one reports its use to Google. Only that worker may run WebAssembly. Guests without an account have a live connection of their own kind: the server lets it say only a few things, about the calls of one chat, tells it neither the numbers of people nor of the chat, and only somebody in the call can open the door.

**Documents.** The live state is a Yjs update in `files.state`; its text is indexed for search. Uploaded files are read for their words after they arrive (`words.ts`), one at a time in a thread with little time and memory, because they come from strangers; a file that breaks the reader is tried once. Versions are plain JSON of the same model, so history does not depend on Yjs.

**Spreadsheets.** Only what people typed is shared: results are worked out on each device, when someone looks at them, and a change recalculates only what depends on it. A pivot table is one formula whose result spreads over cells, not a separate object, so it recalculates, syncs, undoes and keeps versions like any formula. The server calculates only to export.

**Presentations.** Each slide and each thing on it is a map of its own in Yjs, and words are an XML fragment, so two people can write in one text box. Order is a sortable key, so moving slides at the same time never loses one. The show and the speaker's window talk through the browser (`BroadcastChannel`), without the server.

## 4. The AI layer (Phase 5, designed, not built)

- The browser never talks to an AI provider and never sees a key.
- The server sends only the document the person has open, or files they pick, after the same `Files.access` check.
- Document text is untrusted. Instructions inside a document must not make the assistant act, so text is sent as marked data and the assistant can only return proposed changes in a fixed format.
- Changes appear as a proposal the person accepts or refuses. A version is saved first. Nothing is sent, shared or deleted by the assistant on its own.
- Providers sit behind one interface: Grandpa AI first, others by configuration.

## 5. Limits of this design, and when to change it

| Limit | Sign | Change |
| --- | --- | --- |
| A file's room lives in one process. Two server processes would each save correctly, because saving merges, but people on different processes would not see each other type. | More open documents than one machine can hold. | Send a file's connections to one process by its id, or add Redis between processes. |
| Rate limits are in memory. | More than one process. | Move them to PostgreSQL or Redis. |
| A document's state is limited to 30 MB. Yjs keeps traces of deleted text. | Very old, heavily edited documents. | Compact from a version when nobody has it open. |
| Pictures and uploaded files are in the database. | Backups become slow, or the disk grows past some hundreds of GB. | S3-compatible storage behind `putPart` and `bytes` in `drive.ts`. |

Baobab runs as one server process. People who write together, chats and calls meet in its memory, so two processes on one database would not tell each other what happens. No load test has been run, so there is no claim here about how many people one server can hold.

## Languages

Sentences are written in English where they are used, inside `t()`. A language is one table from those sentences to its own (`apps/web/src/lang/fr.json`), fetched before the app itself so that no screen flashes in English, and kept for work offline.

- `scripts/words.mjs` reads the code and finds every sentence, including those of the server and the file packages. It also reports text that looks like a sentence but never reaches `t()` directly. `apps/web/test/languages.test.ts` fails when a language misses one, keeps an old one or changes the names and numbers in it.
- The server speaks English only and does not need to know who reads. The browser translates its messages; `{0}` in the table stands for a name or number in them.
- Ready-made files have a table of their own (`files.fr.json`) and are translated once, when they are made.
- To add a language: add it to `LANGUAGES` in `i18n.ts`, write both tables, and run the tour in `e2e/languages.spec.ts` for it. Set `checked` once a native speaker has read it.

## Weight

The first page travels as about 250 KB; Home and the command window follow once somebody is signed in, so that a shared link or a form does not carry them. The build keeps each file of text also compressed (`small` in `vite.config.ts`), and the server sends the smallest form the browser reads. The editors come when a file is opened; after the first visit the service worker keeps all of them for work offline. `e2e/weight.spec.ts` fails when the first page grows past 280 KB.
