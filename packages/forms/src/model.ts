/** What a form is: its questions in order, and how it looks and ends. */
export type QuestionType = 'choice' | 'text' | 'rating' | 'date' | 'grid' | 'rank' | 'nps' | 'file' | 'section';
export const TYPES: QuestionType[] = ['choice', 'text', 'rating', 'date', 'grid', 'rank', 'nps', 'file', 'section'];
/** What may be sent as a file. Without it: any. */
export type Takes = 'picture' | 'document' | 'media';
export const ENDINGS: Record<Takes, string[]> = { picture: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif'], document: ['pdf', 'docx', 'doc', 'odt', 'rtf', 'txt', 'md', 'xlsx', 'xls', 'ods', 'csv', 'pptx', 'ppt', 'odp'], media: ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'amr', 'mp4', 'm4v', 'mov', 'webm', '3gp'] };
/** The largest file, and how many go with one question. */
export const MAX_FILE = 10 * 1024 * 1024, MAX_FILES = 10, SOME_FILES = 5;
export type Check = 'number' | 'email' | 'phone' | 'link';
/** `next` sends people on to a question further down, or to the end. */
export interface Choice { id: string; text: string; /** In a quiz: this one is right. */ right?: boolean; next?: string }
export interface Question {
  id: string; type: QuestionType; title: string; about: string; required?: boolean; picture?: { hash: string; alt: string };
  /** choice and rank; for grid the lines. */ choices?: Choice[]; /** grid: what is chosen on each line. */ cols?: Choice[];
  many?: boolean; /** Room for an answer of one's own. */ other?: boolean; /** A list that opens, for many choices. */ list?: boolean; shuffle?: boolean; /** With many: how many at least and at most. */ least?: number; most?: number;
  long?: boolean; check?: Check; /** The number, or the length of the text. */ min?: number; max?: number; /** In a quiz: what counts as right, whatever its capitals. */ accept?: string[];
  steps?: number; look?: 'star' | 'heart' | 'number'; low?: string; high?: string; what?: 'date' | 'time' | 'both'; takes?: Takes;
  points?: number; /** Where everyone goes after this question or part. */ next?: string;
}
export interface FormContent { meta: { title: string }; about: string; color: string; picture?: { hash: string; alt: string }; quiz: boolean; /** What people see after sending. */ thanks: string; /** After a quiz: show the marks and the right answers. */ reveal: boolean; progress: boolean; questions: Question[] }
export const COLORS = ['green', 'blue', 'gold', 'red', 'purple', 'teal', 'brown', 'pink'];
export const MAX_QUESTIONS = 300, MAX_CHOICES = 200, OTHER = 'other', END = 'end';

export const newId = (): string => { const a = crypto.getRandomValues(new Uint8Array(8)); return [...a].map((b) => (b % 36).toString(36)).join(''); };
const choice = (text: string): Choice => ({ id: newId(), text });
export function newQuestion(type: QuestionType, title = ''): Question {
  const q: Question = { id: newId(), type, title, about: '' };
  if (type === 'choice' || type === 'rank') q.choices = [choice('Option 1'), choice('Option 2')]; if (type === 'rating') { q.steps = 5; q.look = 'star'; } if (type === 'date') q.what = 'date'; if (type === 'nps') { q.low = 'Not at all likely'; q.high = 'Very likely'; }
  if (type === 'grid') { q.choices = [choice('Statement 1'), choice('Statement 2')]; q.cols = ['Disagree', 'Neutral', 'Agree'].map(choice); } return q;
}
export const emptyForm = (title = 'Untitled form'): FormContent => ({ meta: { title }, about: '', color: 'green', quiz: false, thanks: '', reveal: true, progress: true, questions: [] });
/** Whether it asks something, and is not a heading of a new part. */
/** Files are only taken from people with an account, so that nobody unknown fills the storage of the owner. */
export const wantsFiles = (f: Pick<FormContent, 'questions'>) => f.questions.some((q) => q.type === 'file');
export const asks = (q: Question) => q.type !== 'section';

const str = (v: unknown, most: number) => (typeof v === 'string' ? v.replaceAll('\0', '').slice(0, most) : ''), num = (v: unknown, a: number, b: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : undefined), ID = /^[a-z0-9]{1,16}$/;
const picture = (v: any) => (v && typeof v.hash === 'string' && /^[0-9a-f]{64}$/.test(v.hash) ? { picture: { hash: v.hash as string, alt: str(v.alt, 500) } } : {});
function choices(v: unknown): Choice[] { const seen = new Set<string>(); return (Array.isArray(v) ? v : []).slice(0, MAX_CHOICES).flatMap((c: any): Choice[] => { if (!c || !ID.test(c.id) || c.id === OTHER || seen.has(c.id)) return []; seen.add(c.id); return [{ id: c.id, text: str(c.text, 1000), ...(c.right === true ? { right: true } : {}), ...(typeof c.next === 'string' && ID.test(c.next) ? { next: c.next } : {}) }]; }); }
/** Takes only what is known, whatever came from another device. */
export function cleanQuestion(v: any): Question | null {
  if (!v || typeof v !== 'object' || !ID.test(v.id) || !TYPES.includes(v.type)) return null; const type = v.type as QuestionType, q: Question = { id: v.id, type, title: str(v.title, 2000), about: str(v.about, 5000), ...picture(v.picture) }, flag = (...ks: ('required' | 'many' | 'other' | 'list' | 'shuffle' | 'long')[]) => { for (const k of ks) if (v[k] === true) q[k] = true; }, set = <K extends 'least' | 'most' | 'min' | 'max' | 'points' | 'steps'>(k: K, a: number, b: number) => { const n = num(v[k], a, b); if (n !== undefined) q[k] = n; };
  if (typeof v.next === 'string' && ID.test(v.next)) q.next = v.next; if (type === 'section') return q; flag('required'); set('points', 0, 1000);
  if (type === 'choice' || type === 'rank' || type === 'grid') { q.choices = choices(v.choices); flag('shuffle'); } if (type === 'choice') { flag('many', 'other', 'list'); if (q.many) { delete q.list; set('least', 0, MAX_CHOICES); set('most', 1, MAX_CHOICES); } } if (type === 'grid') { q.cols = choices(v.cols); flag('many'); }
  if (type === 'file') { flag('many'); if (q.many) set('most', 1, MAX_FILES); if (['picture', 'document', 'media'].includes(v.takes)) q.takes = v.takes; }
  if (type === 'text') { flag('long'); if (['number', 'email', 'phone', 'link'].includes(v.check)) { q.check = v.check; delete q.long; } set('min', -1e12, 1e12); set('max', -1e12, 1e12); if (Array.isArray(v.accept)) { const a = v.accept.map((x: unknown) => str(x, 500).trim()).filter(Boolean).slice(0, 50); if (a.length) q.accept = a; } }
  if (type === 'rating') { q.steps = Math.round(num(v.steps, 2, 10) ?? 5); q.look = ['star', 'heart', 'number'].includes(v.look) ? v.look : 'star'; } if (type === 'rating' || type === 'nps') for (const k of ['low', 'high'] as const) if (str(v[k], 100)) q[k] = str(v[k], 100); if (type === 'date') q.what = ['time', 'both'].includes(v.what) ? v.what : 'date'; return q;
}
export function cleanForm(v: any): FormContent {
  const seen = new Set<string>(), questions = (Array.isArray(v?.questions) ? v.questions : []).slice(0, MAX_QUESTIONS).flatMap((x: unknown) => { const q = cleanQuestion(x); if (!q || seen.has(q.id)) return []; seen.add(q.id); return [q]; });
  return { meta: { title: str(v?.meta?.title, 200).trim() || 'Untitled form' }, about: str(v?.about, 5000), color: COLORS.includes(v?.color) ? v.color : 'green', ...picture(v?.picture), quiz: v?.quiz === true, thanks: str(v?.thanks, 2000), reveal: v?.reveal !== false, progress: v?.progress !== false, questions };
}
/** What people who answer get. Nothing in it says which answers are right. */
export function openForm(f: FormContent): FormContent { return { ...f, questions: f.questions.map(({ accept: _, ...q }) => ({ ...q, ...(q.choices ? { choices: q.choices.map(({ right: _r, ...c }) => c) } : {}) })) }; }
export const formText = (f: FormContent): string => [f.about, ...f.questions.flatMap((q) => [q.title, q.about, ...(q.choices ?? []).map((c) => c.text)])].filter(Boolean).join('\n');
