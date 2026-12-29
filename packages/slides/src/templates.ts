/** Presentations to start from. */
import { emptyPresentation, layoutItems, newId, newSlide, THEMES, WIDE, words, type ChartGrid, type Item, type Layout, type Para, type Presentation, type Slide, type Theme } from './model.ts';

const list = (...x: string[]): Para[] => x.map((text) => ({ runs: [{ text }], list: 'bullet' }));
function slide(t: Theme, layout: Layout, parts: { title?: string; subtitle?: string; body?: string[]; body2?: string[]; items?: Omit<Item, 'id'>[]; notes?: string; drop?: string }): Slide {
  const s = newSlide(layout, WIDE, t);
  s.items = s.items.filter((i) => i.role !== parts.drop).map((i) => { if (i.kind !== 'shape') return i; const v = i.role === 'title' ? parts.title : i.role === 'subtitle' ? parts.subtitle : undefined, l = i.role === 'body' ? parts.body : i.role === 'body2' ? parts.body2 : undefined; return v ? { ...i, text: words(v, i.text[0]!.align ? { align: i.text[0]!.align } : {}) } : l ? { ...i, text: list(...l) } : i; });
  s.items.push(...(parts.items ?? []).map((i) => ({ ...i, id: newId() }) as Item)); s.notes = parts.notes ?? '';
  return s;
}
const chart = (kind: 'column' | 'line' | 'pie' | 'bar', title: string, grid: ChartGrid, box: [number, number, number, number]): Omit<Item, 'id'> => ({ kind: 'chart', chart: kind, title, grid, x: box[0], y: box[1], w: box[2], h: box[3] }) as Omit<Item, 'id'>;
const table = (rows: string[][], x: number, y: number, w: number): Omit<Item, 'id'> => ({ kind: 'table', x, y, w, h: rows.length * 52, cols: rows[0]!.map(() => w / rows[0]!.length), rows: rows.map((cells) => ({ h: 52, cells })), head: 1 }) as Omit<Item, 'id'>;
const deck = (title: string, t: Theme, slides: Slide[]): Presentation => ({ meta: { title }, size: { ...WIDE }, theme: t, slides });
const T = (id: string) => THEMES.find((t) => t.id === id)!;

export interface SlideTemplate { id: string; name: string; about: string; theme: string; make: () => Presentation }
export const SLIDE_TEMPLATES: SlideTemplate[] = [
  { id: 'blank', name: 'Blank presentation', about: 'One empty title slide', theme: 'baobab', make: () => emptyPresentation() },
  { id: 'pitch', name: 'Business pitch', about: 'Present a business to a bank, partner or investor', theme: 'baobab', make: () => { const t = T('baobab'); return deck('Business pitch', t, [
    slide(t, 'title', { title: '[Business name]', subtitle: 'What we do, in one sentence', notes: 'Say who you are and why you started. Under one minute.' }),
    slide(t, 'content', { title: 'The problem', body: ['Who has this problem?', 'How do they deal with it today?', 'What does it cost them?'] }),
    slide(t, 'picture', { title: 'Our answer', body: ['What it is', 'What makes it better', 'Why now'] }),
    slide(t, 'titleOnly', { title: 'Sales so far', items: [chart('column', 'Sales by quarter (example numbers)', [[null, 'Sales'], ['Q1', 120], ['Q2', 180], ['Q3', 240], ['Q4', 310]], [120, 160, 1040, 460])], notes: 'Replace the example numbers with your own.' }),
    slide(t, 'two', { title: 'The team', body: ['[Name], role', '[Name], role'], body2: ['What each person brings', 'Who we still need'] }),
    slide(t, 'titleOnly', { title: 'What we need', items: [table([['Use', 'Amount', 'When'], ['Equipment', '', ''], ['Stock', '', ''], ['Marketing', '', '']], 70, 170, 1140)] }),
    slide(t, 'quote', { title: 'Thank you', subtitle: '[Phone] · [Email]' })]); } },
  { id: 'lesson', name: 'Lesson', about: 'Teach a class: goals, explanation, exercise', theme: 'kente', make: () => { const t = T('kente'); return deck('Lesson', t, [
    slide(t, 'title', { title: '[Topic of the lesson]', subtitle: '[Subject] · [Class]' }),
    slide(t, 'content', { title: 'What you will learn', body: ['I can explain …', 'I can use …', 'I can compare …'] }),
    slide(t, 'content', { title: 'Do you remember?', body: ['A question about the last lesson', 'A second question'], notes: 'Five minutes. Let learners answer in pairs first.' }),
    slide(t, 'picture', { title: 'New words', body: ['Word: meaning', 'Word: meaning', 'Word: meaning'] }),
    slide(t, 'two', { title: 'Example', body: ['The question'], body2: ['The answer, step by step'] }),
    slide(t, 'content', { title: 'Your turn', body: ['Exercise 1', 'Exercise 2', 'Ready early? Try exercise 3'] }),
    slide(t, 'quote', { title: 'What was the most important thing today?', subtitle: 'Write one sentence' })]); } },
  { id: 'report', name: 'Project report', about: 'Tell funders or managers how a project is going', theme: 'coast', make: () => { const t = T('coast'); return deck('Project report', t, [
    slide(t, 'title', { title: '[Project name]', subtitle: 'Report for [period]' }),
    slide(t, 'content', { title: 'In short', body: ['What went well', 'What did not', 'What we ask of you'] }),
    slide(t, 'titleOnly', { title: 'Results against the plan', items: [chart('bar', 'People reached (example numbers)', [[null, 'Planned', 'Reached'], ['Training', 200, 215], ['Clinics', 150, 120], ['Water points', 90, 96]], [120, 160, 1040, 450])] }),
    slide(t, 'titleOnly', { title: 'Money', items: [table([['Budget line', 'Planned', 'Spent', 'Left'], ['Staff', '', '', ''], ['Travel', '', '', ''], ['Materials', '', '', '']], 70, 170, 1140)] }),
    slide(t, 'two', { title: 'Risks and next steps', body: ['Risk, and what we do about it'], body2: ['Next step, who, by when'] })]); } },
  { id: 'event', name: 'Community event', about: 'Welcome people and show the programme', theme: 'savanna', make: () => { const t = T('savanna'); return deck('Community event', t, [
    slide(t, 'title', { title: 'Welcome', subtitle: '[Name of the event] · [Date]' }),
    slide(t, 'titleOnly', { title: 'Programme', items: [table([['Time', 'What', 'Who'], ['09:00', 'Words of welcome', ''], ['09:30', '', ''], ['11:00', 'Break', ''], ['11:30', '', '']], 70, 170, 1140)] }),
    slide(t, 'section', { title: '[Next speaker]', subtitle: '[What they will talk about]' }),
    slide(t, 'quote', { title: 'Thank you for coming', subtitle: 'Next meeting: [date and place]' })]); } },
  { id: 'defence', name: 'Thesis defence', about: 'Question, method, results and conclusion for a jury', theme: 'coast', make: () => { const t = T('coast'); return deck('Thesis defence', t, [
    slide(t, 'title', { title: '[Title of the thesis]', subtitle: '[Your name] · [University] · [Date]', notes: 'Greet the jury, thank your supervisor, and say how long you will speak.' }),
    slide(t, 'content', { title: 'Why this matters', body: ['What is already known', 'What nobody has answered yet', 'Who needs the answer'] }),
    slide(t, 'quote', { title: '[Your question in one sentence]', subtitle: 'The question of this thesis' }),
    slide(t, 'two', { title: 'How I worked', body: ['Where and when', 'Who took part, and how many'], body2: ['How the data was collected', 'How it was analysed'] }),
    slide(t, 'titleOnly', { title: 'What I found', items: [chart('column', 'Main result (example numbers)', [[null, 'Group A', 'Group B'], ['Before', 42, 41], ['After', 68, 45]], [120, 160, 1040, 460])], notes: 'Say what the picture shows before you explain it.' }),
    slide(t, 'content', { title: 'What it means', body: ['The answer to the question', 'How it fits with earlier work', 'What it does not show'] }),
    slide(t, 'content', { title: 'Conclusion', body: ['In one sentence', 'What should be done with it', 'What to study next'] }),
    slide(t, 'quote', { title: 'Thank you', subtitle: 'I am glad to answer your questions' })]); } },
  { id: 'training', name: 'Training', about: 'A workshop: programme, steps, practice and rules', theme: 'savanna', make: () => { const t = T('savanna'); return deck('Training', t, [
    slide(t, 'title', { title: '[Name of the training]', subtitle: '[Trainer] · [Date and place]' }),
    slide(t, 'titleOnly', { title: 'Today', items: [table([['Time', 'What', 'How'], ['09:00', 'Getting to know each other', 'In pairs'], ['09:30', '[First topic]', 'Talk'], ['11:00', 'Break', ''], ['11:15', '[Second topic]', 'Practice'], ['12:30', 'Questions and next steps', 'Together']], 70, 170, 1140)] }),
    slide(t, 'content', { title: 'After today you can', body: ['[Something people will do differently at work]', '[A second thing]', '[A third thing]'] }),
    slide(t, 'section', { title: '[First topic]', subtitle: 'About 45 minutes' }),
    slide(t, 'two', { title: 'Do and do not', body: ['Do: …', 'Do: …'], body2: ['Do not: …', 'Do not: …'] }),
    slide(t, 'content', { title: 'Now you', body: ['Make groups of three', 'Take the example on the sheet', 'Ten minutes, then one of you tells us'], notes: 'Walk around. Help with questions, not with answers.' }),
    slide(t, 'content', { title: 'What will you do on Monday?', body: ['Write down one thing', 'Tell it to your neighbour', 'Put the day in your calendar'] })]); } },
];
export { layoutItems };
