/** A small XML tree. Names are kept without their namespace prefix, because producers choose different prefixes. */
import { XMLParser } from 'fast-xml-parser';

export interface El { name: string; attrs: Record<string, string>; children: El[]; text: string }

const parser = new XMLParser({
  preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', trimValues: false, parseTagValue: false, parseAttributeValue: false,
  ignoreDeclaration: true, ignorePiTags: true, removeNSPrefix: true, processEntities: true,
  // Without this, characters written as numbers, such as &#10; for a new line, would stay as code.
  htmlEntities: true,
});

export function parseXml(source: string): El {
  // Office files never carry a document type; one here is an attempt to expand entities.
  if (/<!DOCTYPE/i.test(source)) throw new Error('This file contains a document type declaration, which Office files do not use.');
  const convert = (raw: any): El => {
    if ('#text' in raw) return { name: '#text', attrs: {}, children: [], text: String(raw['#text']) };
    const name = Object.keys(raw).find((k) => k !== ':@')!;
    return { name, attrs: raw[':@'] ?? {}, children: (raw[name] as any[]).map(convert), text: '' };
  };
  const roots = (parser.parse(source) as any[]).map(convert).filter((e) => e.name !== '#text');
  if (!roots[0]) throw new Error('Empty XML part.');
  return roots[0];
}

export const child = (e: El | undefined, name: string): El | undefined => e?.children.find((c) => c.name === name);
export const all = (e: El | undefined, name: string): El[] => e?.children.filter((c) => c.name === name) ?? [];
export const val = (e: El | undefined, name: string): string | undefined => child(e, name)?.attrs.val;
/** Finds a descendant at any depth. */
export function find(e: El | undefined, name: string): El | undefined {
  for (const c of e?.children ?? []) { if (c.name === name) return c; const deep = find(c, name); if (deep) return deep; }
  return undefined;
}
export function findAll(e: El | undefined, name: string, out: El[] = []): El[] {
  for (const c of e?.children ?? []) { if (c.name === name) out.push(c); findAll(c, name, out); }
  return out;
}
export const textOf = (e: El): string => e.name === '#text' ? e.text : e.children.map(textOf).join('');
