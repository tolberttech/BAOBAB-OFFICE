/** Things that can be started from several places: the home page, the command window and the editor. */
import type { User } from './api.ts';
import { messageOf } from './api.ts';
import { createDocument } from './documents.ts';
import { t } from './i18n.ts';
import { go } from './router.ts';
import { toast } from './ui/kit.tsx';
import type { ImportWarning } from '@baobab/docs/docx';
import { TEMPLATES, templateContent } from '@baobab/docs/templates';

export async function newDocument(user: User, template?: string) {
  try {
    const chosen = TEMPLATES.find((x) => x.id === template);
    go(`/d/${await createDocument(chosen ? templateContent(chosen) : {}, { owner: user.name })}`);
  } catch (e) { toast(messageOf(e), { error: true }); }
}

/** What an import could not keep, shown once when the document opens. */
export const importNotes = new Map<string, ImportWarning[]>();
export async function importFile(user: User, file: File) {
  try {
    if (!/\.docx$/i.test(file.name)) throw new Error(t('Only Word documents ending in .docx can be opened for now.'));
    if (file.size > 50 * 1024 * 1024) throw new Error(t('This file is larger than 50 MB.'));
    toast(t('Opening {name}…', { name: file.name }));
    const { importDocx } = await import('@baobab/docs/docx');
    const { warnings, assets, ...content } = await importDocx(new Uint8Array(await file.arrayBuffer()), file.name);
    const id = await createDocument(content, { assets, original: file, owner: user.name });
    if (warnings.length) importNotes.set(id, warnings);
    go(`/d/${id}`);
  } catch (e) { toast(messageOf(e), { error: true }); }
}
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((done) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => done(i.files?.[0] ?? null); i.oncancel = () => done(null); i.click(); });
}
export const importPicked = async (user: User) => { const f = await pickFile('.docx'); if (f) await importFile(user, f); };
