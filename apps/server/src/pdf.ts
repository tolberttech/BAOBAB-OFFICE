/** PDF export through LibreOffice. It only ever opens files Baobab itself wrote, never uploads, and runs with a throwaway profile. */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { UserError } from './errors.ts';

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
      await new Promise<void>((resolve, reject) => execFile(this.soffice!, [`-env:UserInstallation=${pathToFileURL(join(dir, 'profile'))}`, '--headless', '--norestore', '--nolockcheck', '--convert-to', `pdf:${{ docx: 'writer', xlsx: 'calc', pptx: 'impress' }[type]}_pdf_Export`, '--outdir', dir, join(dir, `document.${type}`)],
        // LibreOffice needs a home and a path, not this server's passwords.
        { timeout: 90_000, killSignal: 'SIGKILL', env: { PATH: process.env.PATH, HOME: dir, LANG: 'C.UTF-8', ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}) } as unknown as NodeJS.ProcessEnv }, (e) => (e ? reject(e) : resolve())));
      return await readFile(join(dir, 'document.pdf'));
    } catch (error) {
      console.error('PDF export failed:', (error as Error).message);
      throw new UserError(502, 'pdf_failed', 'The PDF could not be made. Try again, or use Print and choose “Save as PDF”.');
    } finally {
      const next = this.waiting.shift(); if (next) next(); else this.running--;
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
