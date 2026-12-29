/** Starting points for Writer. Text in [brackets] is for the person to replace. */
import type { DocumentContent, Mark, Meta, Node } from './index.ts';

export interface Template { id: string; name: string; about: string; meta: Partial<Meta>; doc: Node }

/** `**bold**` is the only markup. */
const inline = (s: string): Node[] => s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((t) => (t.startsWith('**') ? { type: 'text', text: t.slice(2, -2), marks: [{ type: 'bold' }] as Mark[] } : { type: 'text', text: t }));
const p = (s = '', attrs?: Record<string, unknown>): Node => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), ...(s ? { content: inline(s) } : {}) });
const h = (level: number, s: string, attrs = {}): Node => ({ type: 'heading', attrs: { level, ...attrs }, content: inline(s) });
const list = (type: 'bulletList' | 'orderedList', ...items: string[]): Node => ({ type, content: items.map((i) => ({ type: 'listItem', content: [p(i)] })) });
const table = (widths: number[], ...rows: string[][]): Node => ({ type: 'table', attrs: { borders: true }, content: rows.map((r, i) => ({ type: 'tableRow', content: r.map((c, j) => ({ type: i ? 'tableCell' : 'tableHeader', attrs: { colspan: 1, rowspan: 1, colwidth: [widths[j]], ...(i ? {} : { background: '#e6f4ec' }) }, content: [p(c, { spaceAfter: 0 })] })) })) });
const doc = (...content: Node[]): Node => ({ type: 'doc', content });
/** A line of a form: its words and the field behind them. */
const ask = (label: string, kind = 'text', options: string[] = []): Node => ({ type: 'paragraph', content: [...(kind === 'check' ? [] : inline(`**${label}:** `)), { type: 'entry', attrs: { kind, label, value: '', options } }, ...(kind === 'check' ? inline(` ${label}`) : [])] });
const center = { textAlign: 'center' }, tight = { spaceAfter: 0 };

export const TEMPLATES: Template[] = [
  { id: 'letter', name: 'Business letter', about: 'A formal letter on one page', meta: { title: 'Business letter' }, doc: doc(
    p('**[Your organisation]**', tight), p('[Address, city, country]', tight), p('[Phone] · [Email]', { spaceAfter: 24 }), p('[Date]', { spaceAfter: 18 }),
    p('[Name of the person]', tight), p('[Their position and organisation]', tight), p('[Their address]', { spaceAfter: 18 }), p('Dear [Name],'), p('**Subject: [What this letter is about]**'),
    p('[Say in one or two sentences why you are writing.]'), p('[Give the details the reader needs: dates, amounts, and what has happened so far.]'), p('[Say what you would like to happen next, and by when.]'),
    p('Yours sincerely,', { spaceAfter: 42 }), p('**[Your name]**', tight), p('[Your position]')) },
  { id: 'proposal', name: 'Project proposal', about: 'Need, objectives, plan and budget', meta: { title: 'Project proposal', pageNumbers: 'center' }, doc: doc(
    h(1, '[Project name]'), p('Submitted to: [Funder or organisation]', tight), p('Submitted by: [Your organisation]', tight), p('Date: [Date]', { spaceAfter: 18 }), { type: 'tableOfContents' },
    h(2, 'Summary'), p('[Describe the project in one paragraph: who it helps, what will be done, how long it takes and what it costs.]'), h(2, 'The need'), p('[Explain the problem, with facts and where they come from.]'),
    h(2, 'Objectives'), list('bulletList', '[A result that can be measured, with a date]', '[A second result]'), h(2, 'Activities and timetable'), table([260, 170, 170], ['Activity', 'When', 'Who is responsible'], ['[Activity]', '[Months]', '[Person]'], ['[Activity]', '[Months]', '[Person]']),
    p(), h(2, 'Budget'), table([300, 150, 150], ['Item', 'Quantity', 'Cost'], ['[Item]', '', ''], ['[Item]', '', ''], ['**Total**', '', '']), p(), h(2, 'How results will be measured'), p('[Say what you will count, how often, and who will check.]')) },
  { id: 'assignment', name: 'Student assignment', about: 'Cover page, sections and references', meta: { title: 'Assignment', pageNumbers: 'right', firstOwn: true, font: 'Times New Roman', fontSize: 12 }, doc: doc(
    p('**[NAME OF SCHOOL OR UNIVERSITY]**', { ...center, spaceBefore: 90 }), p('[Department]', { ...center, spaceAfter: 60 }), h(1, '[Title of the assignment]', { textAlign: 'center' }), p('[Course name and code]', { ...center, spaceBefore: 60 }),
    p('Presented by: [Your name and ID number]', center), p('Lecturer: [Name]', center), p('[Date]', center), { type: 'pageBreak' },
    h(2, 'Introduction'), p('[Introduce the topic and the question you will answer.]', { lineHeight: 1.5 }), h(2, 'Discussion'), p('[Present your points with evidence. Use Insert, then Footnote, to give a source.]', { lineHeight: 1.5 }), h(2, 'Conclusion'), p('[Answer the question.]', { lineHeight: 1.5 }),
    h(2, 'References'), p('[Author. (Year). Title. Publisher.]', { indent: 36, firstLine: -36 })) },
  { id: 'minutes', name: 'Meeting minutes', about: 'Attendance, decisions and actions', meta: { title: 'Meeting minutes' }, doc: doc(
    h(1, 'Minutes: [Name of meeting]'), p('**Date and time:** [ ]', tight), p('**Place:** [ ]', tight), p('**Chair:** [ ]', tight), p('**Present:** [ ]', tight), p('**Apologies:** [ ]'),
    h(2, 'Agenda'), list('orderedList', 'Minutes of the last meeting', '[Item]', 'Any other business'), h(2, 'Decisions'), list('bulletList', '[What was decided]'),
    h(2, 'Actions'), table([320, 150, 130], ['Action', 'Who', 'By when'], ['', '', ''], ['', '', '']), p(), p('**Next meeting:** [Date, time, place]')) },
  { id: 'cv', name: 'Curriculum vitae', about: 'Work, education and skills', meta: { title: 'Curriculum vitae', marginLeft: 20, marginRight: 20, marginTop: 18, marginBottom: 18 }, doc: doc(
    h(1, '[Your name]', { spaceBefore: 0 }), p('[Phone] · [Email] · [City, country]'), h(2, 'Profile'), p('[Two sentences: what you do, how long you have done it, and what you want to do next.]'),
    h(2, 'Work'), p('**[Job title]**, [Organisation], [City]', tight), p('[Start] to [end]', tight), list('bulletList', '[Something you achieved, with a number if you can]', '[Another]'),
    h(2, 'Education'), p('**[Qualification]**, [School or university], [Year]'), h(2, 'Skills and languages'), p('[Skill, skill, language]'), h(2, 'References'), p('[Name, position, phone or email]')) },
  { id: 'ngo-report', name: 'NGO progress report', about: 'Results and spending for a donor', meta: { title: 'Progress report', pageNumbers: 'center' }, doc: doc(
    h(1, 'Progress report'), p('**Project:** [Name and grant number]', tight), p('**Organisation:** [Name]', tight), p('**Period:** [From] to [to]', { spaceAfter: 14 }), h(2, 'Summary'), p('[The most important results of this period, in one paragraph.]'),
    h(2, 'Progress against targets'), table([270, 110, 110, 110], ['Result', 'Target', 'This period', 'To date'], ['[Result]', '', '', ''], ['[Result]', '', '', '']), p(), h(2, 'Money'), table([270, 110, 110, 110], ['Budget line', 'Budget', 'Spent', 'Left'], ['[Line]', '', '', ''], ['**Total**', '', '', '']),
    p(), h(2, 'Problems and what was done'), p('[Be open: say what went wrong, what you changed, and what help you need.]'), h(2, 'Plan for the next period'), list('bulletList', '[Activity and date]')) },
  { id: 'form', name: 'Registration form', about: 'Fields to fill in, for any event or course', meta: { title: 'Registration form' }, doc: doc(
    h(1, 'Registration: [name of the event or course]'), p('Fill in this form and send it back before [date].', { spaceAfter: 14 }), h(2, 'About you'), ask('Full name'), ask('Date of birth', 'date'), ask('Phone'), ask('Email'), ask('Town and country'), ask('Language you prefer', 'choice', ['English', 'French', 'Arabic', 'Portuguese', 'Swahili']),
    h(2, 'About the event'), ask('How you will take part', 'choice', ['In person', 'Online']), ask('What you hope to learn'), ask('Anything we should know, such as food or access'), h(2, 'Agreement'), ask('The information above is correct.', 'check'), ask('[Organisation] may contact me about this event.', 'check'), ask('Date', 'date')) },
];
export const templateContent = (t: Template): Partial<DocumentContent> => ({ doc: t.doc, meta: t.meta as Meta });
