import { t } from './i18n.ts';

export type Role = 'owner' | 'editor' | 'viewer';
export interface User { id: string; email: string; name: string; mfa: boolean; createdAt: string; org?: { id: string; name: string; role: 'owner' | 'admin' | 'member'; /** The account was made for the organisation. */ managed: boolean } | null; /** What must be done before anything else. */ needs?: 'password' | 'mfa' | null }
export type Made = 'document' | 'spreadsheet' | 'presentation' | 'form' | 'plan' | 'notebook';
/** `file` is anything that was uploaded and kept as it is. */
export type Kind = Made | 'file';
export interface Folder { id: string; name: string; parent: string | null; role: Role; owner: string; shared: boolean; linked: boolean; createdAt: string; updatedAt: string; trashedAt: string | null }
export interface LinkInfo { token: string; password: boolean; expires: string | null; opened: number }
export interface FileInfo { id: string; kind: Kind; title: string; preview: string; hit?: string; role: Role; owner: string; starred: boolean; shared: boolean; createdAt: string; updatedAt: string; openedAt: string | null; trashedAt: string | null; updatedBy: string | null; original: string | null; folder?: string | null; size?: number | null; content?: string | null; name?: string | null; linked?: boolean }
/** Where a file opens. */
export const pathOf = (f: { id: string; kind: Kind }) => `/${{ document: 'd', spreadsheet: 's', presentation: 'p', form: 'q', plan: 't', notebook: 'n', file: 'f' }[f.kind]}/${f.id}`;
export type View = 'recent' | 'mine' | 'shared' | 'starred' | 'trash';
export interface Person { id: string; name: string; email: string; role: Role; /** The shared folder that lets them in. */ via?: string | null; /** It is not a person but a group, with so many people. */ group?: number }
/** Of an organisation, with the ids of its people. */
export interface Group { id: string; name: string; people: string[] }

export class ApiError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
  get offline() { return this.status === 0; }
}
export const messageOf = (e: unknown) => t(e instanceof Error ? e.message : String(e));

let onSignedOut = () => {}, onNeeds = () => {};
/** The organisation asks for something before this person can go on. */
export const whenNeeds = (f: () => void) => { onNeeds = f; };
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
  if (data?.error === 'signed_out') onSignedOut(); if (data?.error?.startsWith('needs_')) onNeeds();
  throw new ApiError(response.status, data?.error ?? 'error', data?.message ?? 'Something went wrong. Try again.');
}
export const api = async <T>(method: string, path: string, body?: unknown): Promise<T> => (await request(method, path, body)).json() as Promise<T>;
