/** Plans to begin with. Days count from the day the plan is made. */
import { addDays, COLORS, newId, today, type Color, type Plan, type Priority, type Repeat, type Task } from './model.ts';

/** A task: its name, the days from now when it begins and is due, how much it matters, and more. */
type Line = [title: string, due?: number | null, more?: { from?: number; p?: Priority; steps?: string[]; l?: Color[]; note?: string; repeat?: Repeat; doing?: true; done?: true; /** Waits for the tasks with these names. */ w?: string[] }];
function plan(title: string, color: Color, about: string, labels: Plan['labels'], lists: [string, Line[]][]): Plan {
  const now = today(), all = lists.map(([name]) => ({ id: newId(), name }));
  const tasks = lists.flatMap(([, lines], i) => lines.map(([title, due, m = {}]): Task => ({ id: newId(), list: all[i]!.id, title, note: m.note ?? '', ...(m.from !== undefined ? { start: addDays(now, m.from) } : {}), ...(due !== undefined && due !== null ? { due: addDays(now, due) } : {}), priority: m.p ?? 2, state: m.done ? 'done' : m.doing ? 'doing' : 'new', ...(m.done ? { doneOn: now } : {}), ...(m.repeat ? { repeat: m.repeat } : {}), people: [], labels: COLORS.filter((c) => m.l?.includes(c)), steps: (m.steps ?? []).map((text) => ({ id: newId(), text, done: false })), comments: [], files: [], after: [] })));
  for (const [, lines] of lists) for (const [name, , m] of lines) if (m?.w) tasks.find((t) => t.title === name)!.after = tasks.filter((t) => m.w!.includes(t.title)).map((t) => t.id).sort();
  return { meta: { title }, about, color, labels, lists: all, tasks };
}
export interface PlanTemplate { id: string; name: string; about: string; color: Color; make: () => Plan }
export const PLAN_TEMPLATES: PlanTemplate[] = [
  { id: 'blank', name: 'Blank plan', about: 'Three empty lists', color: 'green', make: () => plan('Untitled plan', 'green', '', {}, [['To do', []], ['Doing', []], ['Done', []]]) },
  { id: 'project', name: 'Project plan', about: 'From the first idea to handing over, with days to see on a timeline', color: 'blue', make: () => plan('Project plan', 'blue', 'What we want to reach, by when, and who does what.', { red: 'Needs a decision', gold: 'Costs money' }, [
    ['Prepare', [['Agree on the goal', 3, { from: 0, p: 1, l: ['red'], steps: ['Write the goal in one sentence', 'Ask everyone who is affected', 'Get a yes from whoever decides'] }], ['Make a budget', 7, { from: 3, l: ['gold'] }], ['Choose the team', 7, { from: 4 }]]],
    ['Carry out', [['First part', 21, { from: 8, p: 1, w: ['Make a budget', 'Choose the team'] }], ['Second part', 35, { from: 22, w: ['First part'] }], ['Check the quality', 39, { from: 36, w: ['Second part'] }]]],
    ['Finish', [['Hand over', 42, { from: 40, p: 1, w: ['Check the quality'] }], ['Write down what we learned', 45, { from: 43, p: 3 }]]]]) },
  { id: 'event', name: 'Plan an event', about: 'A wedding, a conference or a celebration, week by week', color: 'purple', make: () => plan('Plan an event', 'purple', 'Everything that must be ready before the guests come.', { gold: 'To be paid', teal: 'Suppliers' }, [
    ['First', [['Choose the day and the place', 7, { p: 0, l: ['gold'] }], ['Make the guest list', 10, { p: 1 }], ['Set the budget', 10, { p: 1, l: ['gold'] }]]],
    ['Then', [['Book the food', 21, { l: ['gold', 'teal'], steps: ['Ask three caterers for a price', 'Taste', 'Pay a deposit'] }], ['Book the music and the sound', 24, { l: ['teal'] }], ['Send the invitations', 28, { p: 1 }], ['Arrange transport and parking', 35, {}]]],
    ['The last week', [['Count who is coming', 50, { p: 1 }], ['Set up chairs, tents and power', 55, { steps: ['Chairs and tables', 'Tents', 'Generator and fuel'] }], ['Say thank you to everyone who helped', 60, { p: 3 }]]]]) },
  { id: 'season', name: 'Farming season', about: 'From clearing the land to selling the harvest', color: 'brown', make: () => plan('Farming season', 'brown', 'Move the days to fit your rains and your crop.', { blue: 'Needs rain', gold: 'To buy' }, [
    ['Before the rains', [['Clear and plough the land', 14, { from: 0, p: 1 }], ['Buy seed and fertiliser', 14, { from: 7, p: 1, l: ['gold'], steps: ['Test whether the seed germinates', 'Compare prices'] }], ['Repair tools and stores', 20, { from: 10 }]]],
    ['Growing', [['Plant', 30, { from: 21, p: 0, l: ['blue'], w: ['Clear and plough the land', 'Buy seed and fertiliser'] }], ['First weeding', 51, { from: 45, p: 1, w: ['Plant'] }], ['Give fertiliser', 58, { from: 52, l: ['blue'] }], ['Look for pests', 40, { from: 40, repeat: { every: 1, unit: 'week' } }]]],
    ['Harvest', [['Harvest', 130, { from: 120, p: 0 }], ['Dry and store', 145, { from: 131, p: 1, w: ['Harvest'] }], ['Sell', 170, { from: 146, w: ['Dry and store'] }]]]]) },
  { id: 'shop', name: 'Open a small business', about: 'What must be done before the first customer', color: 'gold', make: () => plan('Open a small business', 'gold', '', { red: 'Papers', gold: 'Costs money' }, [
    ['Papers', [['Register the business', 14, { p: 1, l: ['red', 'gold'] }], ['Get a tax number', 21, { l: ['red'] }], ['Open a bank or mobile money account', 21, { l: ['red'] }]]],
    ['The place', [['Find and rent a place', 20, { p: 1, l: ['gold'] }], ['Paint and furnish it', 35, { from: 21, l: ['gold'] }], ['Water, power and internet', 35, { from: 28 }]]],
    ['Selling', [['Find suppliers and compare prices', 25, { p: 1 }], ['Set the prices', 30], ['Tell people that you open', 38, { steps: ['A sign outside', 'Messages to people you know', 'Photos of the products'] }], ['Opening day', 45, { p: 0 }]]]]) },
  { id: 'term', name: 'School term', about: 'Lessons, tests and reports of one term', color: 'teal', make: () => plan('School term', 'teal', '', { red: 'Test', blue: 'Parents' }, [
    ['Before the term', [['Plan the lessons', 7, { p: 1 }], ['Get the books and materials ready', 7], ['Learn the names of the class', 14, { p: 3 }]]],
    ['During the term', [['Mark homework', 11, { repeat: { every: 1, unit: 'week' } }], ['Test in the middle of the term', 42, { p: 1, l: ['red'] }], ['Meet the parents', 49, { l: ['blue'] }]]],
    ['The end of the term', [['Last test', 77, { p: 1, l: ['red'] }], ['Write the reports', 84, { from: 78, p: 0 }], ['Hand out the reports', 87, { l: ['blue'] }]]]]) },
  { id: 'mine', name: 'My tasks', about: 'A list for yourself', color: 'green', make: () => plan('My tasks', 'green', '', {}, [['Tasks', []], ['Some day', []]]) },
];
