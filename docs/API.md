# API

JSON over HTTPS at `/api`. Signing in sets a cookie; there are no API keys yet, so this is for the web app and not a public interface. It may change.

Changes must come from the site itself: the server checks `Origin` and `Sec-Fetch-Site`. Errors look like `{ "error": "not_found", "message": "A sentence for people." }`. Too many requests give 429. The general limit is 1200 a minute for each person.

## Accounts

| Request | Body | Answer |
| --- | --- | --- |
| `GET /health` | | `{ ok }` |
| `GET /info` | | `{ registration, pdf }` |
| `POST /register` | `email, name, password` | `{ user }` |
| `POST /login` | `email, password, code?` | `{ user }`. `code` is a two-step or recovery code. |
| `POST /logout` | | `{ ok }` |
| `GET /me` | | `{ user, storage: { used, limit } }` |
| `PATCH /me` | `name` | `{ user }` |
| `POST /me/password` | `password, next, code?` | Ends other sessions |
| `POST /me/mfa` | `password` | What an authenticator app needs |
| `POST /me/mfa/confirm` | `code` | `{ codes }`: recovery codes, shown once |
| `POST /me/mfa/off` | `password, code?` | |
| `GET /me/sessions` | | `{ current, sessions }` |
| `DELETE /me/sessions/:id` | | |
| `GET /me/activity` | | Recent security events |
| `GET /me/export` | | ZIP, in your folders: every file in its Office format and as JSON, uploads as they were sent, imported originals, account. 5 an hour. |
| `POST /me/delete` | `password, code?` | Deletes the account and its files |

## Files

File ids are UUIDs made by the client, so a request can be repeated safely. `→` gives the role needed.

| Request | Notes |
| --- | --- |
| `GET /files?view=&q=&offset=&folder=&sort=` | `view`: recent, mine, shared, starred, trash. `q` searches names and text. With `view=mine`, `folder` is an id or `top`, and the answer has `folders`, `folder` and `path` too. `sort`: updated, name, size. |
| `PUT /files/:id` | `{ title, kind?, folder? }`, `kind`: document, spreadsheet, presentation or file. Creates it, or answers with the one you already have. |
| `GET /files/:id` | → viewer |
| `PATCH /files/:id` | `{ starred?, trashed?, folder?, title? }`. Trash → owner. `title` only for uploaded files; others hold their own. |
| `DELETE /files/:id` | → owner, and only from the trash |
| `POST /files/:id/copy` | → viewer |
| `GET /files/:id/people` | → viewer |
| `POST /files/:id/people` | `{ email, role }`, viewer or editor. → owner. 100 an hour. |
| `DELETE /files/:id/people/:user` | → owner, or yourself to leave |
| `GET /files/:id/versions`, `GET /files/:id/versions/:version` | An automatic version at most every 10 minutes while someone writes; the last 100 are kept. Named ones stay. |
| `POST /files/:id/versions` | `{ name }`. → editor |
| `GET /files/:id/activity` | Who did what |
| `PUT` and `GET /files/:id/assets/:hash` | Pictures (15 MB), and sounds and videos of presentations (50 MB). The name is the SHA-256 of the bytes, and the type is read from them. |
| `PUT /files/:id/original?name=`, `GET /files/:id/original` | The file it was imported from. 50 MB. |
| `GET /files/:id/export?format=&sheet=` | → viewer. Documents: docx, pdf. Spreadsheets: xlsx, pdf, or csv for one `sheet` id. Presentations: pptx, pdf. PDF 60 an hour. |

## Uploads

A `file` holds uploaded bytes. They are sent in parts, so that a broken connection costs one part.

| Request | Notes |
| --- | --- |
| `PUT /files/:id/uploads/:upload` | `{ name, size }`. → editor. Answers `{ part, have, complete }`: the size of a part and the parts that are there already. Repeat it to continue. |
| `PUT /files/:id/uploads/:upload/parts/:n` | The bytes of part `n`, from 0 |
| `POST /files/:id/uploads/:upload/done` | Makes it the present state. Checked for viruses when a scanner is set. |
| `GET /files/:id/uploads`, `POST /files/:id/uploads/:upload/use` | Earlier states, and going back to one |
| `GET /files/:id/content?upload=&show` | The bytes. `Range` works. With `show`, pictures, sound and film come with their type; everything else is a download. |

## Folders and links

| Request | Notes |
| --- | --- |
| `GET /folders` | All folders this person can open |
| `PUT /folders/:id` | `{ name, parent? }` |
| `PATCH /folders/:id` | `{ name?, parent?, trashed? }`. What is inside goes along. |
| `DELETE /folders/:id`, `DELETE /trash` | → owner. Only from the trash. |
| `GET`, `POST`, `DELETE /folders/:id/people` | As for files. The right holds for everything inside; the stronger of two rights counts. |
| `GET /zip?files=&folders=` | Ids with commas between. Made while it is sent. |
| `GET`, `PUT`, `DELETE /files/:id/link` and `/folders/:id/link` | → owner. `{ password?, expires? }`; null takes one away. |
| `GET /open/:token`, `POST /open/:token` | For visitors, without signing in. POST `{ password }` answers `{ pass }`, sent along as `?pass=`. |
| `GET /open/:token/folders/:id`, `/open/:token/files/:id`, and under a file `/content`, `/assets/:hash`, `/export?format=office` or `pdf` | Only what the link covers |

## Live editing

`WS /files/:id/live`, binary messages in lib0 encoding. The first number says the kind:

| Kind | Meaning |
| --- | --- |
| 0 | A Yjs sync message (`y-protocols/sync`). Changes from a viewer are ignored. |
| 1 | Who is here and where their cursor is (`y-protocols/awareness`) |
| 2 | From the server only: the Yjs state vector now stored in the database. The client says "Saved" when this covers its own. |

Closing codes: 4401 signed out, 4403 access changed, 4404 deleted, 4400 broken message.

A Yjs document of a text file has the text in the XML fragment `body`, page settings and title in the map `meta`, and comments in the map `comments`. The types are in `packages/docs/src/index.ts`. How a spreadsheet is stored is described at the top of `packages/sheets/src/book.ts`, and a presentation at the top of `packages/slides/src/deck.ts`.
