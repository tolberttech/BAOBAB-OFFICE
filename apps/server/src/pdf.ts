/** PDF export through LibreOffice. It only ever opens files Baobab itself wrote, never uploads, and runs with a throwaway profile. */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFArray, PDFCheckBox, PDFDocument, PDFDropdown, PDFHexString, PDFName, PDFString, rgb } from 'pdf-lib';
import { UserError } from './errors.ts';

/** Form fields as LibreOffice writes them hold blanks where nothing was filled in, and are named by number. Here they become empty, get their own names and a line to write on. */
export async function tidyForm(made: Buffer): Promise<Buffer> {
  if (!made.includes('/AcroForm')) return made;
  const pdf = await PDFDocument.load(made, { updateMetadata: false }), form = pdf.getForm(), used = new Set<string>(), key = (n: string) => PDFName.of(n);
  for (const field of form.getFields()) {
    const { dict } = field.acroField, about = dict.lookup(key('TU')), name = (about instanceof PDFHexString || about instanceof PDFString ? about.decodeText() : '').replace(/\./g, ' ').trim() || 'Field';
    let own = name; for (let n = 2; used.has(own); n++) own = `${name} ${n}`; used.add(own); dict.set(key('T'), PDFHexString.fromText(own)); if (field instanceof PDFCheckBox) continue;
    const value = dict.lookup(key('V')), blank = !(value instanceof PDFHexString || value instanceof PDFString) || !value.decodeText().trim();
    if (field instanceof PDFDropdown) { const list = dict.lookup(key('Opt')); if (list instanceof PDFArray) for (let i = list.size() - 1; i >= 0; i--) { const o = list.lookup(i); if ((o instanceof PDFHexString || o instanceof PDFString) && !o.decodeText().trim()) list.remove(i); } }
    for (const widget of field.acroField.getWidgets()) {
      if (blank) widget.dict.delete(key('AP')); const { x, y, width } = widget.getRectangle(), page = pdf.getPages().find((p) => p.ref === widget.P());
      page?.drawLine({ start: { x, y: y + 1 }, end: { x: x + width, y: y + 1 }, thickness: 0.5, color: rgb(0.45, 0.5, 0.58) });
    }
    if (blank) { dict.delete(key('V')); dict.delete(key('DV')); }
  }
  return Buffer.from(await pdf.save({ updateFieldAppearances: false }));
}

export class PdfMaker {
  private soffice: string | null; private running = 0; private waiting: (() => void)[] = [];
  constructor(soffice: string | null) { this.soffice = soffice; }
  get available() { return this.soffice !== null; }

  async make(data: Uint8Array, type: 'docx' | 'xlsx' | 'pptx'): Promise<Buffer> {
    if (!this.soffice) throw new UserError(501, 'no_pdf', 'This server cannot make PDF files because LibreOffice is not installed. Use Print and choose “Save as PDF” instead.');
    if (this.waiting.length >= 20) throw new UserError(503, 'busy', 'Many people are making PDF files right now. Try again in a minute.');
    if (this.running >= 2) await new Promise<void>((go) => this.waiting.push(go)); else this.running++;
    const dir = await mkdtemp(join(tmpdir(), 'baobab-pdf-'));
    try {
      await writeFile(join(dir, `document.${type}`), data);
      await new Promise<void>((resolve, reject) => execFile(this.soffice!, [`-env:UserInstallation=${pathToFileURL(join(dir, 'profile'))}`, '--headless', '--norestore', '--nolockcheck', '--convert-to', `pdf:${{ docx: 'writer', xlsx: 'calc', pptx: 'impress' }[type]}_pdf_Export${type === 'docx' ? ':{"ExportFormFields":{"type":"boolean","value":"true"}}' : ''}`, '--outdir', dir, join(dir, `document.${type}`)],
        // LibreOffice needs a home and a path, not this server's passwords.
        { timeout: 90_000, killSignal: 'SIGKILL', env: { PATH: process.env.PATH, HOME: dir, LANG: 'C.UTF-8', ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}) } as unknown as NodeJS.ProcessEnv }, (e) => (e ? reject(e) : resolve())));
      const made = await readFile(join(dir, 'document.pdf')); return type === 'docx' ? await tidyForm(made) : made;
    } catch (error) {
      console.error('PDF export failed:', (error as Error).message);
      throw new UserError(502, 'pdf_failed', 'The PDF could not be made. Try again, or use Print and choose “Save as PDF”.');
    } finally {
      const next = this.waiting.shift(); if (next) next(); else this.running--;
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
