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
| `GET /files?view=&q=&offset=&folder=&sort=` | `view`: recent, mine, shared, starred, trash. `q` searches names and text, also in uploaded PDF, Office and text files; a file found by its text has `hit`, the words around it. With `view=mine`, `folder` is an id or `top`, and the answer has `folders`, `folder` and `path` too. `sort`: updated, name, size. |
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
| `GET /files/:id/export?format=&sheet=` | → viewer. Documents: docx, pdf. Spreadsheets: xlsx, pdf of all sheets or of one `sheet` id, or csv for one. Presentations: pptx, pdf. PDF 60 an hour. |

## Guests in calls

| Request | Notes |
| --- | --- |
| `GET /chats/:id/guests` | The link of this chat, or null: `{ link: { token, expires, by } }`. For everyone in the chat. |
| `PUT /chats/:id/guests` | `{ days }`, 1 to 366. Makes the link, or lets it work so many days from now. |
| `DELETE /chats/:id/guests` | Turns it off and sends away who waits. Who was let in stays. |
| `GET /meet/:token` | Without an account: `{ by, going, chat }`. `chat` only for somebody who is in the chat. |
| `WS /meet/:token/live` | `{ t: "knock", name, key, mic, cam }` asks to come in; `key` is a secret of the page, and with it and `was` it gets its place back after a break. The server says `waiting` with `going`, then `joined` or `call-refused`. After that `signal`, `state` and `leave` work as for everyone. |

People in the chat hear `{ t: "waiting", chat, guests }` over `/live`. Those in the call answer with `{ t: "admit", id }` or `{ t: "refuse", id }`, which also takes a guest out again.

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

## Chats and teams

A chat is `direct`, `group` or `channel` (of a team). Chats one is not in answer 404.

| Request | Notes |
| --- | --- |
| `GET /chats?since=` | → `{ rev, chats, teams, here, messages, fresh }`: what this person can see, and the messages changed after `since`. With `fresh` too much has happened, and open chats are read again. |
| `PUT /me/status/follows` | `{ on }`: whether the status of this person follows their calls and their calendar. On at first. `GET /chats` says it as `follows`, and `incall` lists those who are in a call now. |
| `POST /chats/busy` | `{ zone }` → `{ busy: { [person]: [[from, to]] } }`: when the people of one's chats are busy in the next 24 hours, in milliseconds, as far as `POST /calendars/busy` would say it. |
| `POST /chats` | `{ id, kind, people?, name?, team?, closed? }`. People by id or email. A second direct chat with the same person answers with the first. |
| `GET`, `PATCH`, `DELETE /chats/:id` | `{ name?, about?, muted?, pinned?, blocked? }`. Only channels are deleted, by an owner of the team. |
| `POST /chats/:id/people`, `DELETE /chats/:id/people/:user` | For groups and closed channels. Removing oneself is leaving. |
| `GET /chats/:id/messages?before=` | Newest first page. In a channel a page is 40 posts with all their answers. |
| `PUT /chats/:id/messages/:message` | `{ body, replyTo?, mentions?, everyone?, files?: [{ id, role }], poll?: { choices, many } }`. With a poll the body is the question. The id is made on the device, so repeating is safe. |
| `PATCH`, `DELETE /chats/:id/messages/:message` | One's own. An owner of the team can delete others' in channels. |
| `POST …/messages/:message/reactions` | `{ emoji, on }` |
| `PUT …/messages/:message/vote`, `/poll`, `/pin` | `{ choices: [0, 2] }` replaces one's earlier choices; `{ closed }` by the person who asked; `{ on }` by anyone in the chat |
| `GET /chats/:id/pinned` | Pinned messages, newest first |
| `POST /chats/:id/read` | `{ n }`: read up to this message |
| `GET /chats/:id/files`, `/chats/search?q=&chat=`, `/chats/activity`, `/people?q=` | Files sent, messages by words, what concerns this person, people by name or complete email |
| `PUT`, `PATCH`, `DELETE /teams/:id` | `{ name, about?, people?, first }`, where `first` names the first channel |
| `POST /teams/:id/people`, `PATCH`, `DELETE /teams/:id/people/:user` | `{ role: owner or member }`. A team always keeps an owner. |
| `GET /files/:id/chats` | → owner. The chats a file is open to. |

A page says `{ t: "join", chat, mic, cam }` to start or join a call and gets `joined` with its place, the people and the addresses of helpers; `was` takes an earlier place back after a break. `{ t: "signal", to, data }` passes a WebRTC greeting to one place in the same call. `state` tells what is on, with `rec` for a recording, which only one person at a time can make; the browser starts it after everyone got the `call` that says so; `leave` ends it, `decline` says no. The server sends `call` to everyone in the chat when a call begins, changes or ends (`call: null`), `declined`, `call-moved` and `call-refused`.

## Organisations

`GET /me` gives `org: { id, name, role, managed }` or null, and `needs`: `password` or `mfa` when the person must do that first. Until then every other address answers 403 `needs_password` or `needs_mfa`. What a rule about sharing forbids answers 403 `outside`, whatever the address.

| Address | What it does |
|---|---|
| `GET`, `POST`, `PATCH /org` | The organisation with its members (administrators also get `invites` and `outside`, a count of what is shared outside); `{ name }` starts one; `{ name?, rules? }` → administrators. `rules` is `{ outside: all, people or none, mfa, trash, messages, log }`, the last three in days or null |
| `POST /org/leave` | Out of it, with an account of one's own. The last one closes it. |
| `POST /org/invites`, `DELETE /org/invites/:id` | `{ role, uses, days }` → administrators; only owners invite administrators |
| `GET`, `POST /join/:token`, `POST /join/:token/register` | What an invitation is for; join with the account one has; `{ email, name, password }` makes an account that belongs to the organisation |
| `PATCH /org/members/:id` | `{ role?, suspended? }`. Roles → owners |
| `POST /org/members/:id/reset` | `{ what: password or mfa, password, code? }` → `{ password }`, the new one, once. `password` and `code` in the question are those of the administrator. |
| `POST /org/members/:id/remove` | `{ heir, password, code? }`. `heir` gets the files; null deletes them. An account of the person's own only leaves. |
| `POST /org/outside/end` | Ends what the rule of today forbids |
| `GET /org/log?before=&who=&format=csv` | What happened, newest first → administrators |
| `GET /org/groups`, `PUT`, `DELETE /org/groups/:id` | → `{ groups: [{ id, name, people }] }`, people as ids. All members read them, administrators change them with `{ name, people }`. `?names` gives the others in them with their names. |
| `PUT`, `DELETE /files/:id/groups/:group`, `/folders/:id/groups/:group` | `{ role }`. Shares with a group of the organisation of the owner. In `/people` a group is an entry with `group`, the number of people in it; `?each` gives the people of a file by name instead. |

## Calendar

Times are written as people say them, `2027-01-05T09:00`, with a `zone` such as `Africa/Monrovia`; whole days are `2027-01-05` and belong to no zone. An event is `{ title, place, notes, allDay, start, end, zone, rule, changes, remind, busy, chat }`, described in `packages/calendar/src/index.ts`. `changes` holds single days of a repeating event by the start each would have: `null` when it is left out.

| Request | Notes |
| --- | --- |
| `GET /calendars` | → `{ calendars, invited }`: what this person can open, with the number `rev` of each, and events of others they were invited to |
| `GET /calendars/:id/events?since=` | → `{ rev, events, gone }`: only what changed after that number |
| `PUT`, `PATCH`, `DELETE /calendars/:id` | `{ name, color, team? }`; `{ name?, color?, hidden? }`. Color and hidden are each person's own. The first calendar stays. |
| `POST /calendars/:id/people`, `DELETE …/people/:user` | `{ person, role: viewer or editor }` → owner |
| `PUT /calendars/:id/events/:event` | A whole event with `guests` by id or email. The id is made on the device, so repeating is safe. |
| `PATCH`, `DELETE /events/:event` | Any parts. Of `changes` only the days given are touched, and `{}` makes a day as the others again. A new time asks the guests again. |
| `POST /events/:event/answer` | `{ answer: yes, no, maybe or none }` → guest |
| `POST /calendars/:id/import` | `{ events }`, at most 500. The same ids bring no doubles. |
| `GET`, `PUT /calendars/:id/feed` | `{ on }` → `{ token }` → owner. `GET /api/ics/:token.ics` then gives the calendar to anyone who has the address. |

The live connection says `{ t: "calendar" }` when something is new.

## Rooms and things to book

They belong to an organisation. An event takes them with `rooms`, a list of ids, in `PUT` and `PATCH`. It comes back with `rooms: [{ id, name, kind, missing }]`: `missing` are the days, by the start they have in the event, on which somebody else had the room already. Such an event is kept all the same.

| Request | Notes |
| --- | --- |
| `GET /rooms` | → `{ rooms: [{ id, name, kind: room or thing, place, seats, note }] }` |
| `GET /rooms/times?from=&to=` | At most 8 days, in milliseconds → each room with `taken: [{ from, to, who, mine }]`. Never with what for. |
| `POST /rooms/free` | The time of an event as above, with `not`, an event that does not count → each room with `days`, `missing` and `who` has it first |
| `POST /rooms/:id/end` | `{ event, day, why }`: ends a booking on one day of a repeating event (its start), or without `day` altogether → administrators, who get `event` and `key` with `GET /rooms/times`. The person gets a notice, and the room in the event has `ended: { by, why, days }`; `days` is empty when it is all of them. |
| `PUT`, `DELETE /rooms/:id` | `{ name, kind, place, seats, note }` → administrators |

## When people are busy

| Request | Notes |
| --- | --- |
| `POST /calendars/busy` | `{ people, from, to, zone, not }`, at most 50 people and 62 days → `{ people: [{ id, shown, busy: [[from, to]] }] }` in milliseconds. `not` is an event that does not count. |
| `PUT /calendars/busy` | `{ on }`: whether people of the same teams may see when this person is busy. Off at first. |

## Forms

A form is a file of the kind `form`, edited live like the others. What it holds is in `packages/forms/src/model.ts`. Everything about answers needs the right to change the form.

| Request | Notes |
| --- | --- |
| `GET`, `PUT /files/:id/form` | `{ open, signed, once, named, opens, closes, most, notify, fresh }`, any of them → `{ form: { settings, token, answers } }`. `fresh` makes a new address and ends the old one. |
| `GET /files/:id/answers?since=` | → `{ asked, answers, more, count }`, 1000 at a time after the number `since`. `asked` are the questions as they were when answered. |
| `GET /files/:id/answers/export?format=xlsx or csv&zone=` | `zone` in minutes from world time |
| `GET /files/:id/answers/files`, `/files/:id/answers/files/:file` | All files that came with answers as a zip, or one of them; `?show` lets the browser show a picture. In an answer a file is `id:bytes:name`. |
| `PUT`, `DELETE /answer/:token/files/:file?question=&name=` | A file for an answer that is still being written, up to 10 MB, only signed in. Sending the answer keeps it; what is never sent goes after a week. |
| `PATCH /files/:id/answers/:answer` | `{ given: { question: marks or null } }` |
| `POST /files/:id/answers/delete` | `{ ids }`, or `null` for all → owner |
| `GET /answer/:token` | No account. → `{ state: "open", form, … }` or `closed`, `early`, `full`, `account`, `done`. Right answers are not in it. |
| `GET /answer/:token/pictures/:hash` | Pictures of an open form |
| `POST /answer/:token` | `{ id, seconds, data }`. The id is made on the device, so sending again keeps one. → `{ thanks, marks, right, again }` |

The live connection says `{ t: "form", file }` to everyone who may read the answers, and `{ t: "answered", file, title }` to the owner.

## Tasks

A notebook is a file of the kind `notebook`, edited live like the others; what it holds is in `packages/notes/src/model.ts`. `GET /files/:id/export?format=docx|pdf` gives all of it, and with `&page=<id>` one page.

A plan is a file of the kind `plan`, edited live like the others. What it holds is in `packages/plans/src/model.ts`.

| Request | Notes |
| --- | --- |
| `GET /tasks` | → `{ tasks }`: what was given to this person in any plan they can open, and what nobody has yet in their own plans. Finished ones for some days. `waits` is how many unfinished tasks stand before it. |

The live connection says `{ t: "tasks", file }` to people whose list may have changed.

## Notices

For devices on which Baobab is closed, by the web push standards. One device for each place where a person is signed in; signing out ends it.

| Request | Notes |
| --- | --- |
| `GET /me/notices` | → `{ key, wants }`. `key` is the public key of this server; `wants` is `null` when this device is not told. |
| `PUT /me/notices` | `{ endpoint, seal, auth, zone, wants: { messages, calls, events, forms, shares, tasks, words, quiet } }`. `quiet` is `{ from, to }` or `null`. Only addresses of the known makers of browsers are taken. |
| `DELETE /me/notices` | This device is not told any more |
| `POST /me/notices/test` | → `{ sent }` |

A page says `{ t: "look", on }` on the live connection when it comes into view or leaves it. A device in view gets no notices.

`WS /api/live` sends JSON: `ready`, `beat` every 30 seconds, `message` with the whole message, `chats` when lists changed, `here`, `doing` (somebody came into a call or left it, without saying which), `read`, and `typing`, which a page sends too.

## Live editing

`WS /files/:id/live`, binary messages in lib0 encoding. The first number says the kind:

| Kind | Meaning |
| --- | --- |
| 0 | A Yjs sync message (`y-protocols/sync`). Changes from a viewer are ignored. |
| 1 | Who is here and where their cursor is (`y-protocols/awareness`) |
| 2 | From the server only: the Yjs state vector now stored in the database. The client says "Saved" when this covers its own. |

Closing codes: 4401 signed out, 4403 access changed, 4404 deleted, 4400 broken message.

A Yjs document of a text file has the text in the XML fragment `body`, page settings and title in the map `meta`, and comments in the map `comments`. The types are in `packages/docs/src/index.ts`. How a spreadsheet is stored is described at the top of `packages/sheets/src/book.ts`, and a presentation at the top of `packages/slides/src/deck.ts`.
