/** Things that can be started from several places: the home page, the command window and the editor. */
import { api, ApiError, messageOf, request, type User } from './api.ts';
import { chartIn, diagramIn, createDocument, createForm, createNotebook, createPlan, createPresentation, createSpreadsheet } from './documents.ts';
import { endOf } from './drive.ts';
import { inOwnWords, language, t } from './i18n.ts';
import { go } from './router.ts';
import { toast } from './ui/kit.tsx';
import { DEFAULT_META } from '@baobab/docs';
import { TEMPLATES, templateContent } from '@baobab/docs/templates';
import { SHEET_TEMPLATES } from '@baobab/sheets/templates';
import { NOTEBOOK_TEMPLATES } from '@baobab/notes/templates';
import { PLAN_TEMPLATES } from '@baobab/plans/templates';
import { FORM_TEMPLATES } from '@baobab/forms/templates';
import { SLIDE_TEMPLATES } from '@baobab/slides/templates';

/** The folder that is open on the home page. What is made from there is made in it. */
let here: string | null = null;
export const workIn = (folder: string | null) => { here = folder; };
export const workingIn = () => here;

export async function newDocument(user: User, template?: string) {
  try {
    const chosen = TEMPLATES.find((x) => x.id === template);
    go(`/d/${await createDocument(chosen ? await inOwnWords(templateContent(chosen)) : language === 'en' ? {} : { meta: { ...DEFAULT_META, title: t('Untitled document') } }, { owner: user.name, folder: here })}`);
  } catch (e) { toast(messageOf(e), { error: true }); }
}

export async function newSpreadsheet(user: User, template = 'blank') {
  try {
    const chosen = SHEET_TEMPLATES.find((x) => x.id === template)!, sign = localCurrency();
    go(`/s/${await createSpreadsheet(await inOwnWords(chosen.make(sign)), { owner: user.name, folder: here })}`);
  } catch (e) { toast(messageOf(e), { error: true }); }
}
export async function newPresentation(user: User, template = 'blank') {
  try { go(`/p/${await createPresentation(await inOwnWords(SLIDE_TEMPLATES.find((x) => x.id === template)!.make()), { owner: user.name, folder: here })}`); } catch (e) { toast(messageOf(e), { error: true }); }
}
export async function newNotebook(user: User, template = 'blank') {
  try { go(`/n/${await createNotebook(await inOwnWords(NOTEBOOK_TEMPLATES.find((x) => x.id === template)!.make()), { owner: user.name, folder: here })}`); } catch (e) { toast(messageOf(e), { error: true }); }
}
export async function newPlan(user: User, template = 'blank') {
  try { go(`/t/${await createPlan(await inOwnWords(PLAN_TEMPLATES.find((x) => x.id === template)!.make()), { owner: user.name, folder: here })}`); } catch (e) { toast(messageOf(e), { error: true }); }
}
export async function newForm(user: User, template = 'blank') {
  try { go(`/q/${await createForm(await inOwnWords(FORM_TEMPLATES.find((x) => x.id === template)!.make()), { owner: user.name, folder: here })}`); } catch (e) { toast(messageOf(e), { error: true }); }
}
/** The money sign for the country this device is set to, when that is known. */
function localCurrency(): string | undefined {
  const region = navigator.languages.map((l) => { try { return new Intl.Locale(l).region; } catch { return undefined; } }).find(Boolean);
  return region && ({ NG: '₦', GH: 'GH₵', KE: 'KSh', UG: 'USh', TZ: 'TSh', ZA: 'R', RW: 'FRw', ZM: 'ZK', EG: 'E£', ET: 'Br', ER: 'Nfk', LR: 'L$', SL: 'Le', ...Object.fromEntries(['CI', 'SN', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GW', 'CM', 'GA', 'CG', 'TD', 'CF', 'GQ'].map((c) => [c, 'FCFA'])), GB: '£', US: '$' } as Record<string, string>)[region];
}

/** What is inside a chosen file. One that is locked asks for its password first; null when nobody knows it. */
export async function officeBytes(file: File): Promise<Uint8Array<ArrayBuffer> | null> { const b = new Uint8Array(await file.arrayBuffer()); return b[0] === 0xd0 && b[1] === 0xcf ? (await import('./Locked.tsx')).opened(b, file.name) as Promise<Uint8Array<ArrayBuffer> | null> : b; }
/** Turns the bytes of a finished file into those that are saved. */
export type Seal = (b: Uint8Array) => Uint8Array | Promise<Uint8Array>;
type Save = (seal: Seal) => Promise<void>;
/** Asks for a new password, and saves the file locked with it: as an Office file, or as a PDF. */
export async function withPassword(office: { name: string; save: Save } | null, pdf: Save | null) { try { const { choosePassword, lock } = await import('./Locked.tsx'), p = await choosePassword({ office: office?.name, pdf: !!pdf }); if (!p) return; if (p.pdf) { const { lockPdf } = await import('./pdf/lock.ts'); await pdf!((b) => lockPdf(b, p.password)); } else await office!.save((b) => lock(b, p.password)); } catch (e) { toast(messageOf(e), { error: true }); } }

/** What an import could not keep, shown once when the file opens. */
export const importNotes = new Map<string, { code: string; message: string }[]>();
/** Files of older and other programs. The server turns them into new ones first. */
const OLDER = 'doc dot docm dotx dotm odt ott fodt rtf wps wpd xls xlt xltx xltm xlsb ods ots fods ppt pps pot potm ppsm odp otp fodp'.split(' '), DIRECT = 'docx xlsx xlsm pptx pptm ppsx potx csv tsv'.split(' '); let older = true;
/** Some servers cannot; there such files are kept as they are. */
export const askOlder = () => void api<{ older: boolean }>('GET', '/info').then((i) => { older = i.older; }).catch(() => {});
export const IMPORTS = [...DIRECT, ...OLDER, 'pdf'].map((e) => `.${e}`).join(',');
export async function importFile(user: User, file: File, folder = here, /** Only the tables of a PDF. */ tables = false) {
  let opened = () => {};
  try {
    let type = endOf(file.name); const old = OLDER.includes(type);
    if (!old && !DIRECT.includes(type) && type !== 'pdf') throw new Error(t('Baobab opens files of Word, Excel, PowerPoint and LibreOffice, PDF files, and tables of text (.csv).'));
    if (file.size > 50 * 1024 * 1024) throw new Error(t('This file is larger than 50 MB.'));
    opened = toast(t('Opening {name}…', { name: file.name }), { stay: true });
    const inside = await officeBytes(file); if (!inside) return; const locked = inside.length !== file.size; let bytes = inside, name = file.name; if (old) { const made = await request('POST', `/newer?from=${type}`, new Blob([bytes])).catch((e) => { throw e instanceof ApiError && e.offline ? new Error(t('Files of older programs need a connection to be opened.')) : e; }); type = made.headers.get('content-type')!.includes('wordprocessing') ? 'docx' : made.headers.get('content-type')!.includes('spreadsheet') ? 'xlsx' : 'pptx'; bytes = new Uint8Array(await made.arrayBuffer()); name = name.replace(/\.[^.]+$/, `.${type}`); }
    const done = (id: string, path: string, warnings: { code: string; message: string }[]) => { if (locked) warnings = [{ code: 'password', message: 'This file was locked with a password. Here it opens without one, for you and for those you share it with.' }, ...warnings]; if (old) warnings = [{ code: 'older', message: 'This file came from an older or another program and was turned into a new one first. Look through it once.' }, ...warnings]; if (warnings.length) importNotes.set(id, warnings); go(path); };
    if (type === 'pdf' && tables) { const { tablesFrom } = await import('./pdf/words.ts'), { workbook, warnings } = await tablesFrom(bytes, name.replace(/\.pdf$/i, '')), id = await createSpreadsheet(workbook, { original: file, owner: user.name, folder }); return done(id, `/s/${id}`, warnings); }
    if (type === 'pdf') { const { documentFrom } = await import('./pdf/words.ts'), { warnings, assets, ...content } = await documentFrom(bytes, name.replace(/\.pdf$/i, '')), id = await createDocument(content, { assets, original: file, owner: user.name, folder }); return done(id, `/d/${id}`, warnings); }
    if (type === 'docx') {
      const { importDocx } = await import('@baobab/docs/docx'), { warnings, assets, ...content } = await importDocx(bytes, name, { chart: chartIn, diagram: diagramIn }), id = await createDocument(content, { assets, original: file, owner: user.name, folder });
      return done(id, `/d/${id}`, warnings);
    }
    if (type.startsWith('xls')) {
      const { importXlsx } = await import('@baobab/sheets/xlsx'), { workbook, warnings, assets } = await importXlsx(bytes, name), id = await createSpreadsheet(workbook, { assets, original: file, owner: user.name, folder });
      return done(id, `/s/${id}`, warnings);
    }
    if (type.startsWith('pp') || type.startsWith('po')) {
      const { importPptx } = await import('@baobab/slides/pptx'), { presentation, assets, warnings } = await importPptx(bytes, name), id = await createPresentation(presentation, { assets, original: file, owner: user.name, folder });
      return done(id, `/p/${id}`, warnings);
    }
    // Older programs save CSV in the Windows alphabet; text that is not valid UTF-8 is read that way.
    let text: string; try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
    const { csvWorkbook } = await import('@baobab/sheets'), id = await createSpreadsheet(csvWorkbook(text, file.name.replace(/\.[^.]+$/, '').slice(0, 200)), { original: file, owner: user.name, folder });
    done(id, `/s/${id}`, []);
  } catch (e) { toast(messageOf(e), { error: true }); } finally { opened(); }
}
export const isOffice = (name: string) => { const e = endOf(name); return DIRECT.includes(e) || (older && OLDER.includes(e)); };
/** What can be made into a file of Baobab. A PDF opens as it is unless this is asked for. */
export const canEdit = (name: string) => isOffice(name) || endOf(name) === 'pdf';
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((done) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => done(i.files?.[0] ?? null); i.oncancel = () => done(null); i.click(); });
}
export const importPicked = async (user: User) => { const f = await pickFile(IMPORTS); if (f) await importFile(user, f); };
