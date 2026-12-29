/** Turns files of older and other programs into the ones Baobab reads, with LibreOffice.
 *  These are files from strangers, and LibreOffice is large and old. So this runs as its own program, in a place without internet, without the database and without any secret: see docker-compose.yml.
 *  Someone who breaks it finds nothing there but the file he sent. It uses only what Node brings, and reads no settings of the server. */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const OLD = { docx: ['doc', 'dot', 'docm', 'dotx', 'dotm', 'odt', 'ott', 'fodt', 'rtf', 'wps', 'wpd'], xlsx: ['xls', 'xlt', 'xltx', 'xltm', 'xlsb', 'ods', 'ots', 'fods'], pptx: ['ppt', 'pps', 'pot', 'potm', 'ppsm', 'odp', 'otp', 'fodp'] } as const;
export const newKind = (end: string) => (Object.keys(OLD) as (keyof typeof OLD)[]).find((k) => (OLD[k] as readonly string[]).includes(end));
const MAX = 50 * 1024 * 1024, WAY = { docx: 'docx:MS Word 2007 XML', xlsx: 'xlsx:Calc MS Excel 2007 XML', pptx: 'pptx:Impress MS PowerPoint 2007 XML' };
const item = (path: string, name: string, value: string) => `<item oor:path="/org.openoffice.Office.${path}"><prop oor:name="${name}" oor:op="fuse"><value>${value}</value></prop></item>`;
/** No macros, nothing that is fetched from elsewhere. */
const SETTINGS = `<?xml version="1.0" encoding="UTF-8"?><oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${item('Common/Security/Scripting', 'DisableMacrosExecution', 'true')}${item('Common/Security/Scripting', 'MacroSecurityLevel', '3')}${item('Common/Security/Scripting', 'DisableActiveContent', 'true')}${item('Common/Security/Scripting', 'BlockUntrustedRefererLinks', 'true')}${item('Common/Security/Scripting', 'DisableOLEAutomation', 'true')}${item('Writer/Content/Update', 'Link', '2')}${item('Calc/Content/Update', 'Link', '2')}</oor:items>`;

/** LibreOffice takes what it does not understand for plain text and would hand back pages of strange signs. Files of the old Office have a list of their parts, and binary ones that lack the right part are refused here. */
const PARTS: Record<string, string[]> = { docx: ['WordDocument', 'MatOST', 'CONTENTS'], xlsx: ['Workbook', 'Book', 'WORKBOOK', 'BOOK'], pptx: ['PowerPoint Document', 'PP40'] };
export function damaged(data: Uint8Array, to: keyof typeof OLD): boolean {
  const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength); if (b.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'))) return !PARTS[to]!.some((p) => b.includes(Buffer.from(p, 'utf16le')));
  if (b.subarray(0, 2).toString() === 'PK') return false; if (to === 'pptx') return !/^\s*</.test(b.subarray(0, 100).toString('utf8').replace(/^\uFEFF/, '')); const start = b.subarray(0, 4000), odd = start.reduce((n, x) => n + (x < 9 || (x > 13 && x < 32 && x !== 27) ? 1 : 0), 0);
  // Word and Excel before 1995, WordPerfect and Works are binary without such a list; they are known by how they begin.
  return odd > start.length / 10 && ![[0xff, 0xfe], [0xff, 0x57, 0x50, 0x43], [0xdb, 0xa5], [0x31, 0xbe], [0x01, 0xfe], [0x09, 0x00], [0x09, 0x02], [0x09, 0x04], [0x09, 0x08]].some((m) => m.every((x, i) => b[i] === x));
}

export async function convert(soffice: string, data: Uint8Array, end: string): Promise<Buffer | null> {
  const to = newKind(end); if (!to || damaged(data, to)) return null; const dir = await mkdtemp(join(tmpdir(), 'baobab-open-'));
  try {
    const profile = join(dir, 'profile'), from = join(dir, `file.${end}`), out = join(dir, 'out'); await mkdir(join(profile, 'user'), { recursive: true }); await mkdir(out); await writeFile(join(profile, 'user', 'registrymodifications.xcu'), SETTINGS); await writeFile(from, data);
    await new Promise<void>((resolve, reject) => execFile(soffice, [`-env:UserInstallation=${pathToFileURL(profile)}`, '--headless', '--norestore', '--nolockcheck', '--convert-to', WAY[to], '--outdir', out, from], { timeout: 90_000, killSignal: 'SIGKILL', env: { PATH: process.env.PATH, HOME: dir, LANG: 'C.UTF-8', ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}) } as unknown as NodeJS.ProcessEnv }, (e) => (e ? reject(e) : resolve())));
    const made = join(out, `file.${to}`); return (await stat(made)).size > MAX ? null : await readFile(made);
  } catch { return null; } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

/** One file after the other: so none can look at another one's. */
export function opener(soffice: string): Server {
  let last: Promise<unknown> = Promise.resolve(), waiting = 0;
  return createServer((request, answer) => {
    if (request.method === 'GET') return void answer.end('ok');
    const end = /^\/([a-z]{3,5})$/.exec(request.url ?? '')?.[1] ?? ''; if (request.method !== 'POST' || !newKind(end)) return void answer.writeHead(404).end(); if (waiting >= 10) return void answer.writeHead(503).end();
    const parts: Buffer[] = []; let size = 0, gone = false; waiting++; request.on('data', (b: Buffer) => { size += b.length; if (size > MAX) { answer.writeHead(413).end(); request.destroy(); } else parts.push(b); });
    answer.on('close', () => { gone = true; }); let ended = false; const done = () => { if (!ended) { ended = true; waiting--; } }; request.on('close', () => { if (!request.complete) done(); });
    request.on('end', () => { last = last.then(async () => { if (gone) return; const made = await convert(soffice, Buffer.concat(parts), end); if (!gone) answer.writeHead(made ? 200 : 422).end(made ?? undefined); }).catch(() => { answer.destroy(); }).finally(done); });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const port = Number(process.env.PORT) || 4200; opener(process.env.SOFFICE_PATH || '/usr/bin/soffice').listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Opening older files on port ${port}`)); }
