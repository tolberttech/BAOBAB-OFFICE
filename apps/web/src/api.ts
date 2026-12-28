export type Role = 'owner' | 'editor' | 'viewer';
export interface User { id: string; email: string; name: string; mfa: boolean; createdAt: string }
export type Kind = 'document' | 'spreadsheet' | 'presentation';
export interface FileInfo { id: string; kind: Kind; title: string; preview: string; role: Role; owner: string; starred: boolean; shared: boolean; createdAt: string; updatedAt: string; openedAt: string | null; trashedAt: string | null; updatedBy: string | null; original: string | null }
/** Where a file opens. */
export const pathOf = (f: { id: string; kind: Kind }) => `/${{ document: 'd', spreadsheet: 's', presentation: 'p' }[f.kind]}/${f.id}`;
export type View = 'recent' | 'mine' | 'shared' | 'starred' | 'trash';
export interface Person { id: string; name: string; email: string; role: Role }

export class ApiError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
  get offline() { return this.status === 0; }
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

let onSignedOut = () => {};
export const whenSignedOut = (f: () => void) => { onSignedOut = f; };

export async function request(method: string, path: string, body?: unknown): Promise<Response> {
  const binary = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, body: body === undefined ? undefined : binary ? body : JSON.stringify(body), headers: body === undefined ? {} : { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' } });
  } catch { throw new ApiError(0, 'offline', 'There is no connection right now.'); }
  if (response.ok) return response;
  const data = await response.json().catch(() => null) as { error?: string; message?: string } | null;
  // A proxy in front of a stopped server answers with its own page; to the person that is the same as being offline.
  if (!data?.error && response.status >= 500) throw new ApiError(0, 'offline', 'The server cannot be reached right now.');
  if (data?.error === 'signed_out') onSignedOut();
  throw new ApiError(response.status, data?.error ?? 'error', data?.message ?? 'Something went wrong. Try again.');
}
export const api = async <T>(method: string, path: string, body?: unknown): Promise<T> => (await request(method, path, body)).json() as Promise<T>;
