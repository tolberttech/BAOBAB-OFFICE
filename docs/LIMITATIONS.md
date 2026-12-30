# What is missing or limited

## The product

Not built: Mail, Grandpa AI, desktop apps, billing. They do not appear in the app. The [roadmap](ROADMAP.md) gives the order.

The installed app: opening files from the desktop works in Chrome and Edge on computers, and sharing to Baobab in Chrome and others on Android; Safari and Firefox do not offer either. Both were tested in Chromium by doing what the system does, not yet through a real desktop or phone. A file opened this way becomes a copy in Baobab; the one on the desktop is not changed.

## Writer

- Tracked changes cover words and their look (bold, colour, size, font and the like), pictures, footnotes, and paragraphs: headings, alignment, distances, new and joined paragraphs. “As it was before” hides new words but still shows new looks and new paragraphs. New and deleted table rows, and whole tables, wait too. Making or undoing a list, a quote or code, joined cells are done right away. New and deleted table columns wait as a whole. Accepting or rejecting removes a table row that loses all its words.
- Comparing works with a Word file and with earlier versions. An empty line that was added or removed is not marked.
- The check of grammar and style (F7) knows English and French and works by written rules on the device, without AI. It is made to be seldom wrong, so it misses many mistakes, above all agreement between words that stand far apart. In other languages it looks only at spaces and signs. A text of 88,000 words from other people's manuals and our own was used to look for false alarms; no such large text was at hand for French, so expect more there. It checks while its panel is open. Headers, footnotes and the words of text in other programs are not checked. How easy a text reads is counted from the length of words and sentences only. Spelling still uses the browser's own checker, besides some two hundred common misspellings.
- While writing, the text stands on pages with their headers, footers, numbers and footnotes. Where a page ends is measured in the browser: in a test the PDF had the same eleven pages, six of the ten page ends fell in the same place and the others close by. It differs more when a font is missing. Pages are not shown on phones, or when a part has columns; there, and with “One long sheet”, the text is one sheet. A row of a table is never cut in two, so a row higher than a page makes that page longer. The heading of a table stands again on every page it goes on to, unless it is higher than half a page or a cell of it reaches into the rows below.
- Equations are written as text in the LaTeX way, with buttons that put in the parts; they are not typed inside the drawing itself. They cover school and most university mathematics. Frames, struck-out terms and signs in front of a letter are left out. In a PDF, LibreOffice draws them, with small differences in spacing.
- Locking a text so that only its form fields can be filled in guards against mistakes; it is not security. Anyone who may change the document can open the lock, as in Word without a password. The lock and the fields go to Word and back; the legacy fields of old Word files become modern ones, and fields that hold pictures or formatted text become ordinary text. In a PDF, empty fields and tick boxes can be filled in with any PDF reader, while answers already given are ordinary text. Fonts in PDF fields lack some African letters, such as ọ, which depends on the PDF reader.
- A document can have parts with their own paper, direction, margins, columns, header and footer. While writing, all pages are as wide as the widest; columns of a document with several parts show only in print, PDF and Word. Page numbers run on through all parts, and paper is A4 or Letter.
- The table of contents has page numbers in the PDF, where its lines can be clicked too, and in Word after "Update field". On the screen it shows the page as measured there; when printing from the browser it has none.
- Footnotes are plain text. Browser printing puts them at the end; Word and PDF put them at the foot of the page.
- To keep a title above the columns, start a part behind it on the same page. In a document with one part, columns on screen run the length of the document; in PDF, Word and print they run page by page.
- Mail merge takes up to 2000 people, or 300 for separate files. The list is read from the first sheet and is not stored in the document. It does not send email. Words can depend on a column (if … then … otherwise), one condition for each such place, and only the rows that meet up to six conditions, all of them or at least one, can be taken. In Word files these words are IF fields, and simple IF fields from Word come in as such.
- Labels and envelopes are printed, or saved as a PDF from the print window, not as a Word file. Eleven usual sheets and five envelopes are known, and any other sheet by its sizes. The positions were measured in the printed PDF, not on paper from a printer. The words of the labels are not kept, only the sheet, the letter size and the sender, on this device.
- A picture stands in the line of the text, at the left or right with the text beside it, or at a free place behind or over the text. A free place is counted from the paragraph that holds the picture, so the picture goes where that paragraph goes. On a phone, where lines are longer or shorter, it can lie elsewhere over the words. From a Word file, a place that is counted from the page is only kept in the first paragraph; elsewhere the picture comes into the text and the person is told. Its cut is a rectangle, shown square, rounded or oval.
- Numbers beside the lines are for the whole document. They are in the PDF and in Word files, but not in what the browser prints itself. Text in columns shows them only in the PDF and in Word.
- A watermark is one word or line, or one picture, for the whole document. It stands in the middle of the text area. A picture other than a watermark that lies behind the text in a header of a Word file becomes one when it is higher than 8 cm. A border goes around every page with the same line on all four sides; the picture borders of Word and borders for single parts become a plain line around all pages.
- Captions and references go into Word files as Word's own fields. The number of a page in a reference is written by Word when it opens the file or when F9 is pressed; without pages on screen, as on a phone, it shows “…”. Kinds of numbers other than 1, 2, 3 and references to numbered items keep the words they showed in Word.
- Reading aloud uses the voices of the device or browser, in Writer, Notes and PDFs. Which languages can be spoken depends on them; few devices have voices for African languages, and Baobab brings none along. Voices that work over the internet send the words to their maker, so one is only used after somebody chose it. Some voices do not tell which word they are at; then only the sentence is marked. Pictures, equations, footnotes, headers and footers are not read. A PDF only says where words stand, so what is one sentence is worked out; a sentence that goes over to the next page is read in two parts, repeated headers are read each time, and words added in Baobab only after saving. It was tested with a stand-in for the voice, not with a real one, because the test machine has none.
- Dictation (in Writer, Notes, in cells of Sheets, on slides and in the speaker notes of Slides, and in messages of Teams) uses the speech recognition of the browser; Baobab has none of its own and never receives the voice. Where the browser can do it on the device, that way is taken. Otherwise the voice goes to the maker of the browser, and only after the person agreed on that device. Firefox has no speech recognition. Which languages work depends on the browser; the list also names African languages, but whether a browser knows them is only seen when it is asked. Signs, new lines, “scratch that” and in Sheets “next cell” and “next row” can be spoken in English and French; numbers are written as the browser gives them, so “twenty five” in letters stays a text; formulas cannot be dictated; in other languages the words are written as they are heard. It was tested with a stand-in for the browser's ear, not with a real voice.
- Citations follow five styles for books, articles, web pages and reports; check them against your school's own rules. In Word files they are ordinary text, not Word's own citations.
- A header or footer is one line with words on the left, in the centre and on the right, and one look for the whole document. One picture, such as a logo, can stand in them for the whole document; a second one, and tables, cannot. It is never drawn higher than its margin. {date} is always today; Word and the PDF write it their own way. When a document is printed from the browser, only the very first page can be a cover, a first number counts only when the first part has it, and left pages are the second, fourth and so on. In PDF and Word all of this works in every part, and pages with even numbers are left pages.

## Word files

- Opens `.docx` itself. `.doc`, `.odt`, `.rtf`, templates, Works and WordPerfect files go through LibreOffice on the server first, which needs a connection; what LibreOffice does not understand is lost. Tested with `.doc`, `.odt` and `.rtf` files that LibreOffice wrote, not with ones from old versions of Word. Files with a password (Word, Excel and PowerPoint of 2007 and later) open after it was typed, and can be saved with one of up to 15 signs; this happens on the device, and the password is neither sent nor kept. Within Baobab the file then has no password. Locked files are not found by their words. Tried in both directions with LibreOffice and msoffcrypto-tool, not with Microsoft Office. Files of Word, Excel and PowerPoint 97 to 2003, and OpenDocument files, with a password cannot be opened. Saving in the old forms is not possible.
- These are changed or left out on opening, and the person is told each time: tracked changes to single cells of tables, the exact place of text boxes (they stand at the left, at the right or across the page) and shapes without words, diagrams that Baobab did not write (SmartArt), charts of kinds Baobab does not have and the fonts and effects of the others, numbers of lists and headings that follow no pattern Baobab knows, embedded files, and pictures in EMF or WMF. The original file can always be downloaded again.
- Tested with a file built on Word's template, a LibreOffice file, files made for the tests, and exports opened in LibreOffice. **Not tested in Microsoft Word itself**, which was not available. Try it with your own files before relying on it.

## Sheets

- No macros. The button of a folded group always stands after it, below or to the right.
- Locking a sheet guards against mistakes, not against people: everyone who may change the file can unlock it, there is no password, and comments stay possible. Sharing as “can read” is the way to stop changes, and the server enforces that.
- A table always has a heading row, and a sheet has one filter, so only one table on a sheet can be filtered at a time. An address such as `B2:B9` in a formula does not grow with a table; `Sales[Qty]` does.
- A pivot table is a formula, `=PIVOT(…)`, so it is always up to date. Your own calculations in it use the sums of columns with + - * / ^ and brackets, not the functions of Sheets.
- Filter buttons (slicers) are not written into Excel files and are not read from them, because Baobab's pivot tables are formulas. The filter they made is kept. They are not printed. A timeline for dates works on pivot tables, not on the filter of a table, and is left out of Excel files in the same way.
- 424 of the 498 functions are compared with LibreOffice, and the test prints the names of the others. TODAY and RAND change by themselves; some are second names of functions that are compared. What LibreOffice 24.2 lacks (XLOOKUP, FILTER, SORT, LET, LAMBDA, GROUPBY, PIVOTBY, the REGEX functions and others) is checked against results worked out by hand or given in Microsoft's documentation, not against Excel itself.
- Functions of Excel that Baobab does not have: IMAGE, which would fetch from other websites, PHONETIC and those that ask a server, such as WEBSERVICE, STOCKHISTORY and the CUBE functions. A file that uses one keeps the formula and the last result. FORECAST.ETS chooses its weights in its own way, so its results can differ a little from Excel's where the numbers are not regular. GETPIVOTDATA reads the pivot tables of Baobab; from those of an Excel file, which come as plain cells, the last result stays.
- Patterns (REGEXTEST, REGEXEXTRACT, REGEXREPLACE) cannot look ahead or behind or refer back to a group. In exchange no pattern can freeze a sheet. GROUPBY and PIVOTBY have no separate headings for several functions at once.
- Several styles in one cell are for typed words, not for what a formula says. While typing, the box itself shows plain letters and the look stands beneath it. In “Fill with Ctrl+Enter” only the first cell gets them.
- Following a formula (Ctrl+[) shows the cells it names. Formulas that work out an address while they run, with INDIRECT or OFFSET, are not listed under “These formulas use it”. LET, LAMBDA and their like are one step. “Look for mistakes” knows five kinds: errors at the place where they begin, a formula unlike its neighbours, a number typed among formulas, a number kept as text, and a sum that leaves out the numbers beside it. It stops at 200 places. What was said to be fine is remembered only while the file is open.
- Rules about typing are checked when somebody types. Pasted cells are not refused; those that break a rule get a red corner and a reason.
- A link in a cell is a formula, `=HYPERLINK(…)`, and so is a small chart, `=SPARKLINE(…)`. In Excel the small chart becomes Excel's own.
- Several areas can be chosen at once, with Ctrl and the mouse or with Shift+F8, for formats, clearing, filling, adding up, rows and columns, colour rules and rules for typing. Sorting, charts, tables, cutting and pasting take one area. A rule such as “the largest 10” looks at each area by itself. With a finger only one area can be chosen; more can be typed in the place box, for example `A1:A9, C1:C9`.
- Waterfall charts, funnels and histograms show one series. In Word, Excel and PowerPoint files they are written as ordinary columns or bars that look the same, because files of Excel's newer kinds cannot be checked here. Another program shows them, but there they no longer follow the cells, and in a waterfall a step that crosses zero is drawn without its number. Baobab reads its own kinds back, and is written to read those Excel makes; that was tested with files made after the description of the format, not with files from a real Excel. Map charts are missing, and the person is told.
- Box plots, treemaps and sunbursts are written in the same way: a box plot as columns with lines and marks over them, a sunburst as rings, a treemap as bars, group by group, in PDF files too. Quarters of a box plot are counted as Excel does without the median (QUARTILE.EXC); its other way, and hiding the average or the numbers far out, are not there. Rows of a box plot whose names all differ count as one group, where Excel would draw a box for each. Groups go up to six deep; a treemap shows the largest groups and the smallest parts, not those between.
- Charts: column, bar, line, area, pie, doughnut, scatter and radar, with up to eight series; a doughnut has one ring. Columns can have lines among them. Each series, or slice of a pie, can have its own colour, and so can single columns, bars and points; not the parts of an area or a radar chart. The usual eight colours were chosen so that colour-blind people can tell them apart; your own are not checked for that. There is one scale on purpose: a second one makes unlike things look alike, so an Excel chart with two becomes two charts in the same place, and the person is told. This holds for charts in Word and PowerPoint files too. A chart can leave out columns between those it shows, but the names have to stand first. Trend lines are straight, curves (up to five bends, exponential, logarithmic, power) or a moving average, the same form for all series of a chart; they go on forwards, not backwards, and cannot be made to pass through a chosen point. Excel counts names from 1, and so do the formulas here; with dates as names Excel may count days instead, and its formula then differs. Values that would lie over each other are not written; pointing at the chart shows them.
- Text boxes and shapes have eighteen forms and one kind of shadow. Single words in them can look different, and lines can be in lists with points or numbers (one kind each, up to five steps in) and have an alignment of their own. A line hangs on any place of the edge of a shape, a chart or a picture (of a turned picture: of the box around it), not on filter buttons. In Excel, one that hangs elsewhere than in the middle of a side may go to that middle when its shape is moved there. Lines with corners find their way around other shapes, charts and pictures (not around cells with words); the way they had in Excel is not kept but found again. LibreOffice may put the corners of such a line somewhere else than Baobab and Excel do. Shapes, lines and pictures can be grouped, not charts. Groups have one level, as in Slides, and are made larger at one scale, without their letters; they are not turned as a whole. Pictures lie under all shapes, so those of a group do too.
- A sheet holds up to 100 000 rows and 1000 columns. Printing in the browser stops at 300 pages; PDF does not.
- Sheets on paper: headers and footers can differ on the first page and on left pages (those with even numbers); the picture stands at the same place on both. There is one picture for each sheet, in the header or the footer, and their words have no looks of their own. A picture that came as a GIF inside an Excel file is missing in the PDF, not in print. One print area for each sheet. The browser and the PDF draw letters a little differently, so with very full pages a row can stand on the next page in one of them. Filter buttons are not printed.
- Typing in the same cell as someone else at the same moment keeps one of the two entries.

## Excel files

- Opens `.xlsx`, `.xlsm` (without its macros), `.csv` and `.tsv` itself; `.xls`, `.xlsb` and `.ods` by way of LibreOffice, as described under Word files.
- These are changed or left out on opening, and the person is told each time: shapes of forms Baobab does not have, pictures of kinds that browsers cannot show, pivot tables (their last results stay, as ordinary cells), the exact colours of tables, tables without a heading, fonts and effects of charts, columns of charts that were made invisible (they get a colour), kinds of chart not listed above, links on cells that hold a formula, the passwords of locked sheets and macros. The original file can always be downloaded again.
- A Baobab pivot table is saved to Excel as its results, because Excel has no such formula. Replies to a comment are saved as separate lines in one old-style note, and a finished conversation comes back as an open one.
- The tests use files made by LibreOffice and one laid out as Excel writes it. A file made by XlsxWriter was tried by hand. **Not tested in Microsoft Excel itself**, which was not available. Try it with your own files before relying on it.

## Slides

- Decorative lettering has six forms besides straight words. On opening, PowerPoint’s other forms become straight words, and reflections, bevels and 3D letters are left out; the person is told. In a wave, the letters stand higher and lower but are not themselves bent. Words in such a form come in as a whole, not one paragraph after the other.
- Diagrams (as SmartArt in PowerPoint) come in twelve forms drawn from a list of at most 60 points; overlapping circles show six. In a PowerPoint file they are ordinary shapes, and Baobab makes a diagram of them again as long as nobody changed the words there. SmartArt from PowerPoint becomes shapes. No 3D.
- A sound or a video may be 50 MB, and counts against the storage. Which formats play depends on the browser: MP4 (H.264) and MP3 play everywhere. WMV and AVI are not read. Videos are kept as they are, not made smaller. Videos from YouTube and other sites are not embedded: use a link.
- A presentation has a main design and up to 20 others for some of its slides. Each has its own theme and master slides, with the eight layouts of Baobab and up to 60 of your own. A layout has at most one title, one subtitle, two texts and one picture as places. Every master of a PowerPoint file that slides use becomes a design; those that look the same become one. The most used layout of each kind becomes a master slide, and the other used ones, and those somebody made, become own layouts. LibreOffice loses the light words of dark themes when it saves a PowerPoint file again.
- The date on slides is always today's, written the way of the device that shows it.
- Captions of a video stay in Baobab: they do not go into the PowerPoint file. Playing was checked in Chromium, and the file with python-pptx and LibreOffice, not in PowerPoint.
- A line hangs on any place of the edge of a thing. In PowerPoint and LibreOffice, one that hangs elsewhere than in the middle of a side goes to that middle when its thing is moved there (LibreOffice does so at once). Lines with corners find their way around other things on the slide; words without a filling or an edge are no obstacle, and other lines may be crossed. The way they had in PowerPoint is not kept but found again, and a file for PowerPoint or Excel remembers the wish to go around things only for lines that do so at that moment. More than four corners go to PowerPoint and Excel as the usual two, and there the line is not found again until something is moved.
- Comments are for people who may change the presentation. Copies of slides leave their comments behind. PowerPoint files get comments in the older form, which every version opens; there a finished conversation comes back as an open one.
- Groups have one level: a group that is put in a group with others becomes part of that one, and so do groups within groups of a PowerPoint file. A table or a chart stands upright, so a group with one cannot be turned. In PowerPoint, a group with a place of the layout, a table or a film in it, or whose things come in at different moments, is there as single things. A group that zooms or turns in does so with each of its things by itself.
- A thing can come in, stand out, go to another place and go away once each on a slide. Of a way in a PowerPoint file its form is kept, not that a thing turns with it. A slide that goes on by itself shares its time between its clicks. The PowerPoint form of all this was checked with our own reader, not in PowerPoint.
- A cell of a table has lists and links, and each paragraph its own alignment, but one distance between all lines. Tab goes to the next cell, so the steps of a list are made with the buttons or Ctrl+]. The lines of a table can be chosen side by side, but not slanting through it, and dashes are of one kind. A colour can change into one other colour, in one direction. Shadows are for shapes and pictures.
- A show is saved as one film only in Chrome, Edge and their relatives on a computer, because other browsers cannot film their own page. It takes as long as the show, and the tab must stay in front. The film is 1280 to 1920 points wide, as large as the screen shows it, with 30 pictures a second at most. Whether it is MP4 or WebM depends on the browser. Sounds and videos that wait for a click are not played in it. Checked in Chromium, where it became WebM.
- A recorded show keeps the voice, or the voice and the camera, on each slide by itself, and the moment of each click. Pen strokes and the pointer are not recorded. In a PowerPoint file the voice and the time of each slide go along; the moments of the clicks within a slide do not. One slide holds 48 MB, which is about a quarter of an hour with the camera and an hour with the voice alone; a sign warns before.
- The speaker's window works on the same device as the show. Opening it can end the full screen; a button brings it back.
- Text that is too long for its box becomes smaller, as in PowerPoint, but not by exactly the same amount.

## PowerPoint files

- Opens `.pptx`, `.pptm` (without its macros), `.ppsx` and `.potx` itself; `.ppt`, `.pps` and `.odp` by way of LibreOffice, as described under Word files.
- These are changed or left out on opening, and the person is told each time: animations of other kinds, along a path or with a pause, sound and video, effects other than shadows, colours that change more than once or in rings, SmartArt (it becomes shapes), chart styles and those ready-made table styles that Baobab has nothing similar to (37 of the 74 have one, which is close to theirs, not the very same), embedded files, equations and macros. The original file can always be downloaded again.
- Tested with a file on PowerPoint's own template made by python-pptx, and by going through LibreOffice and back. **Not tested in Microsoft PowerPoint itself**, which was not available. Try it with your own files before relying on it.

## Drive

- Films and sound play only in the formats the browser knows, mostly MP4, WebM and MP3. There is no preview for old Office files, Photoshop and the like.
- Files over 400 KB show an icon instead of a small picture in the list, to save data.
- Sharing, moving, copying and making folders need a connection. Uploading, renaming and making documents do not.
- Files are in the database of the server. The limit is 1 GB for each person unless the operator changes it.
- Words are found inside uploaded PDF, Word, Excel, PowerPoint and text files up to 50 MB, and in each the first 200 000 letters. Not in pictures, in scans whose words were not read yet (open the PDF and use “Read the words in scans”), in files locked with a password, in older Office files (.doc, .xls, .ppt) and OpenDocument files. For uploads the search needs a connection, except for their names.

## PDF

- A signature is a drawing on the page, not a digital certificate that proves who signed.
- Text that is already in a PDF cannot be rewritten in it. “Edit as a document” makes a Writer document of it instead, on the device. A PDF only says where each word stands, so paragraphs, headings, lists, columns and tables are worked out from the places, and mistakes are possible: look through it. Colours of words and cells, words that stand slanted, footnotes as footnotes, and form fields do not come along; columns of text become one; charts and drawings become pictures. It was tested with PDFs made by LibreOffice, ReportLab and pdf-lib, not yet with many from Word, InDesign or LaTeX. At most 500 pages.
- “Edit as a spreadsheet” takes only the tables of a PDF, each on its own sheet; one that runs over several pages is joined. Tables without lines are found by their columns, so a table with a single row, or one whose columns touch, can be missed. Colours do not come along. Compare the numbers with the PDF.
- Words in scans and photos are read on the device, in English, French, Portuguese, Swahili, Yoruba, Amharic, Arabic and Afrikaans. Tested with clean print: nearly without mistakes, but in Yoruba some of the marks on letters come out wrong. Real photos with shadows, folds or odd letters give more mistakes, and handwriting is mostly not recognised. Tables become lines of words. A page takes some seconds, longer on an old phone, and the first time a few megabytes are fetched for each language.
- Blacking out makes a new file. Each page with black on it becomes a picture at 200 dots an inch, so it is larger and its lines are less sharp when printed big. “Black out everywhere” finds text, not words inside pictures or scans, nor names written in another way: look through the pages. Pages without black stay as they were, with what may be hidden in them, such as layers.
- A PDF with a password can be changed when the password allows it, and is saved with the lock it had: both of its passwords and its rights stay. Where only the owner may change it, it takes the owner's password. That password can also take the lock off. New locks are AES-256 with one password, which gives every right; other rights for readers cannot be set. Pages of a locked PDF cannot be added to another one, and files cannot be joined with it. Locks that use certificates are not known. Tried with files of qpdf (all five kinds of lock) and read back with qpdf, pypdf and PDF.js, not with Adobe Acrobat. Saving a changed PDF ends the validity of digital signatures in it.
- Letters outside Western European alphabets are put in as a sharp picture, because the built-in PDF font lacks them. They look and print right, but cannot be searched.
- When pages from another PDF are added, its form fields are not.

## Organisations

- A person can be in one organisation at a time.
- A rule about sharing outside counts for new sharing. What was shared before goes on until an administrator ends it. Chats and teams with people outside are not taken apart, but no files can be given away in them any more.
- An open copy on somebody else's device cannot be called back: ending access stops new changes and closes the file, not what was downloaded.
- There is no legal hold and no single sign-on (SAML, OpenID, SCIM). Groups are for sharing files and folders: a group cannot be in another one, and only administrators change who is in it. Choosing a group for a chat, a team or an event adds the people who are in it at that moment; later changes of the group do not follow there. Administrators cannot open files of members, also not when that is legally asked of them; only when an account is deleted do its files go to somebody else.
- Deleting old messages covers chats where everybody is of the organisation. Files and messages may live on in backups of the server for as long as those are kept.
- Invitations are links to send yourself. Baobab sends no email.

## Calendar

- Invited people who answer need a Baobab account; guests without one can come to the call with a link. No invitation goes out by email, and answers do not go back to Outlook or Google.
- Reminders and invitations also reach a device on which Baobab is closed, once notices are turned on there. The calendar of a phone can read Baobab's through its secret address, but it cannot write.
- How often other programs read the address is up to them: Google Calendar may take many hours. The address must be reachable from the internet.
- An answer to an invitation is for all days of a repeating event. Reminders are the same for everyone who has the event.
- Rooms and things to book belong to an organisation; people without one have none. A room is given to whoever asks first, and nobody has to agree. An administrator can end a booking; the person can ask again for another time, or by taking the room out of the event and putting it in anew. A repeating event is compared with the bookings of the next two years. A room that becomes free is not offered to those who asked before; they save a new time or choose it again. Without a connection it is not known what is free: the event is kept, and says later on which days the room was taken.
- Taken from .ics files: titles, times, zones, rules, single changed days, places, notes, reminders. Not taken: guests, tasks, attachments and unusual rules, such as two dates in a month. What is left out is said before anything is kept.
- .ics files were tested with files written like those of Outlook and Google, not yet with those programs themselves.
- A followed calendar is read about every six hours and has no reminders. What an .ics file cannot bring over is left out there without a word. It was tested with a server of our own, not yet with Google, Outlook or a site of public holidays. Behind a network that lets the server out only through a proxy, following does not work.
- Events typed in words are understood in English and, in the French app, in French.
- When two people change the same part of one event, the later change stays.

- Finding a time looks 30 days ahead, between 8 and 18 o'clock of the one who asks, and needs a connection. It knows the busy times only of people who allow it.

## Forms

- Files as answers need an account and a connection: up to 10 MB each and ten for one question. They count against the storage of the owner of the form, and are looked at for viruses only where the server has a scanner. A form without names keeps no name with a file, but the file itself may tell it, for example a photo that holds its place.
- A form is shown inside another website only when its owner allows it and it needs no account; files as answers do need one. With websites named, the browser of the visitor keeps it from all others. The box grows with the form when the whole code is pasted; website builders that take scripts away show it in a box that scrolls. Where the browser keeps storage shut inside other websites, what was typed is lost when the page is loaded again, and answers given without a connection wait only as long as the page is open.
- "Once each" and names need Baobab accounts. Without accounts anyone with the address can answer many times.
- Answers without names are kept without a link to the account. With "once each" a keyed code remembers that someone answered; whoever runs the server and has its key could test a person against it.
- Whoever can open the file of a test, also only to read, can see the right answers. Pupils should get the address.
- With marks shown after sending, the right answers can be passed on, or the test taken again unless it is once each.
- Two people typing in the same title at the same moment: the later letter wins for the whole title. Different questions, and different parts of one question, never disturb each other.
- A spreadsheet that takes in new answers does so through the server, so not while the server cannot be reached. A heading keeps its first words when the question is changed later. When an older version of the spreadsheet is brought back, the answers stop arriving in it and a new one has to be made; Baobab says so.
- No emails about new answers. Notices about them come at most every quarter of an hour for each form.
- 300 questions, 200 choices, 50,000 answers or 100 MB of answers in a form. Answers do not count towards the storage shown to a person.
- Answers waiting on a device are in that browser only. Deleting its data deletes them.

## Notes

- Text goes from top to bottom like in a document. It cannot be put anywhere on the page as in OneNote.
- Drawings are made in a window and stand in the text as pictures. Handwriting is not turned into text.
- A recording has two hours at most, and stops when a phone locks its screen or closes the browser. Until it is stopped it is only in the memory of the browser. Words are not made from what is said. In Word and PDF only the name of a sound appears.
- No password for a section. A copied page leaves its comments behind.
- Several people can write at once, but rights are given for the whole notebook, not for a section.
- Notebooks of OneNote cannot be opened. A page can be pasted, or brought in through Word.
- In Word and PDF the marks become signs before the text, and the lines or squares of the paper are left out.

## Planner

- A task has no hours or costs. One that waits for others can still be finished before them: the plan says so, and forbids nothing. Moving a task does not move those that wait for it, but the timeline shows in red what no longer fits.
- A task can be given only to people who can open the plan. Taking a person out of the plan does not take their name off its tasks.
- In "My tasks", a plan nobody has opened on this device cannot be changed without a connection.
- "What is due" comes between 7 and 11 in the morning, at the time of the device, and only while there is something due or late.
- A finished task that repeats makes the next one. Opening the finished one again does not take the new one away.
- The timeline reaches back a quarter and forward three quarters of what a browser can draw well, about three years when it shows weeks. What lies further away is shown with an arrow.
- Two people typing in the same name or note at the same moment: the later letter wins for the whole text.
- Plans of Microsoft Planner cannot be opened. Lists can be pasted as text.
- 60 lists and 3,000 tasks in a plan, 100 steps in a task.

## Notices while Baobab is closed

- Sealing and sending were tested against the example in the standard and against a stand-in for the services of Google, Mozilla, Apple and Microsoft, **not yet with the real services and real phones**.
- The browser must be allowed to run in the background. On a computer some browsers must be open; on an iPhone or iPad Baobab must first be added to the home screen (iOS 16.4 or newer).
- The server needs an https address and a way out to the internet.
- Words of Baobab in a notice, such as "is calling", follow the language of the device from the next time Baobab is opened there.
- A call rings once as a notice, not like a telephone. A notice stays when the message was read on another device after more than four seconds.
- If `SECRET_KEY` is changed, each device registers again when Baobab is next opened there.

## Teams

- A call has at most 8 people, because everyone sends to everyone. Larger meetings need a media server.
- Behind many home and phone networks two people can only reach each other with the help of a STUN or TURN server. None is set by default, and then calls work mainly inside one network: see [Deployment](DEPLOYMENT.md). When no way is found, the call says so.
- A shared screen comes without its sound. No subtitles.
- Guests without an account can come into a call with a link when somebody in the call lets them in. A chat has one such link, for a year at most. Anybody with the link can type any name, so look and listen before you tell a guest something. Guests see no messages and cannot record. An invitation for an event is copied, sent with your own mail program or saved as a file; Baobab does not send it by itself, and a file of an event that repeats holds only the chosen day.
- A recording of a call is made in the browser of the person who records, for three hours at most, and is lost when that page is closed or crashes before it was stopped. It is a film of 1280 × 720 with everyone in it, about 350 MB an hour. In browsers that cannot write MP4 it is a WebM file, in which jumping to a place can be slow. Nobody can stop another person from filming their own screen without Baobab knowing.
- The room behind a person is blurred or replaced on their own device, at most about 20 pictures a second and fewer on a weak one. Around hair and fast hands a little of the room can show through, so it is a courtesy and not a safe way to hide a secret. It was tested in Chromium without a graphics card; when it fails, the camera goes off instead of showing the room.
- Calls were tested in Chromium with an artificial camera and microphone, on one computer. They have not been tested between real networks, in Firefox or in Safari.
- A call rings only while Baobab is open. When the server starts again, calls end and must be started anew.
- In a secret poll nobody in the chat sees who chose what, but whoever runs the server could read it in the database. With very few people the result alone can say it, for example when all chose the same. Messages planned for later go out within about five seconds of their time, while the server runs; up to 100 can wait for each person. Planning needs a connection.
- See Notices below for what arrives while Baobab is closed.
- A file sent in a chat opens for its people while the message exists. This holds for files of the person who sends it. A file of someone else opens only for people who may already see it.
- People who are added to a chat can read everything written before. The app says so when they are added.
- Messages are not end-to-end encrypted: whoever runs the server can read them.
- On a device the newest messages of a chat that was opened there can be read offline. Changing, deleting, reacting and searching need a connection.
- Search finds whole words, and the beginning of the last word typed. It knows no word forms.
- A person counts as online while Baobab is open somewhere. A status says more, and follows calls at once. Events show to people of the same team who may see when someone is busy; a changed event of somebody else can take ten minutes to show. Up to 200 people are looked up.

## Offline

- A file must have been opened on the device, or chosen with "Keep on this device", before it can be opened offline.
- Signing in, sharing, version history and PDF need a connection.
- Browsers may delete stored data when a device is almost full, Safari also after weeks without a visit. The app asks the browser to keep it. Work already sent to the server is safe.
- Tested in Chromium only. Firefox and Safari have not been tested.

## Everything else

- No email of any kind: no confirmation, reset, invitation or notice. Sharing works only with people who already have an account.
- English and French. A test makes sure that no sentence is missing in French and a tour of the screens looks for English that is left, but **no native speaker has checked the French yet**; Settings says so.
- In French, still English: the names of functions in Sheets and what they need, and the names of picture signs. Text that a formula makes, such as with TEXT or &, is written in one way for each file, taken from the person who made it and changed under Texts made by formulas. Spreadsheets made before this setting, and by a form or by the server, start with a point and English months. An Excel file does not carry the setting: Excel follows the computer, and Baobab the person who opens the file.
- A file is made in the language of the person who makes it, and is not translated afterwards.
- An automatic check of WCAG 2.2 A and AA rules passes on sign-in, Home, Writer, Sheets, Slides, Teams, Calendar, Forms, Planner, Notes, organisations, the show, the speaker's window and Settings. Nobody has yet tested with a screen reader.
- One server process: see section 5 of [Architecture](ARCHITECTURE.md). No load test has been run.
- No automatic backups or monitoring. [Deployment](DEPLOYMENT.md) gives a backup command that was tested.
