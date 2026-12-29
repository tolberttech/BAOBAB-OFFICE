/** How the words of a message are drawn: *bold*, _slanted_, ~struck~, `code`, > quotes, lists, links and names. The same signs people know from their phones. */
export type Bit = { is: 'text'; text: string } | { is: 'b' | 'i' | 's'; in: Bit[] } | { is: 'code'; text: string } | { is: 'link'; url: string; text: string } | { is: 'name'; text: string };
export type Block = { is: 'line'; in: Bit[] } | { is: 'quote'; in: Bit[][] } | { is: 'list'; numbered: boolean; from: number; in: Bit[][] } | { is: 'code'; text: string };

const URL_ = /https?:\/\/[^\s<>"]+/iu, MARKS = { '*': 'b', _: 'i', '~': 's' } as const, letter = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
export function bits(s: string, names: string[] = [], deep = 0): Bit[] {
  const out: Bit[] = []; let plain = ''; const flush = () => { if (plain) out.push({ is: 'text', text: plain }); plain = ''; }, sorted = names.filter(Boolean).toSorted((a, b) => b.length - a.length);
  for (let i = 0; i < s.length;) {
    const c = s[i]!, before = s[i - 1];
    if (c === '`') { const end = s.indexOf('`', i + 1); if (end > i + 1) { flush(); out.push({ is: 'code', text: s.slice(i + 1, end) }); i = end + 1; continue; } }
    if (c === '@' && !letter(before)) { const n = sorted.find((x) => s.startsWith(x, i + 1) && !letter(s[i + 1 + x.length])); if (n) { flush(); out.push({ is: 'name', text: `@${n}` }); i += n.length + 1; continue; } }
    if ((c === 'h' || c === 'H') && !letter(before)) {
      const m = URL_.exec(s.slice(i)); if (m?.index === 0) {
        // A full stop or bracket after an address belongs to the sentence.
        let url = m[0].replace(/[.,;:!?'"*_~]+$/, ''); while (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1); if (/^https?:\/\/[^/]/i.test(url)) { flush(); out.push({ is: 'link', url, text: url }); i += url.length; continue; }
      }
    }
    if (deep < 4 && c in MARKS && !letter(before) && s[i + 1] !== undefined && !/\s/.test(s[i + 1]!) && s[i + 1] !== c) {
      let end = i + 1; do end = s.indexOf(c, end + 1); while (end > 0 && (/\s/.test(s[end - 1]!) || letter(s[end + 1])));
      if (end > i + 1) { flush(); out.push({ is: MARKS[c as '*'], in: bits(s.slice(i + 1, end), names, deep + 1) }); i = end + 1; continue; }
    }
    plain += c; i++;
  }
  flush(); return out;
}
export function blocks(body: string, names: string[] = []): Block[] {
  const out: Block[] = [], lines = body.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!, last = out.at(-1), fence = /^```(.*)$/.exec(l), mark = /^\s*(?:([-•])|(\d{1,3})[.)])\s+(.+)$/.exec(l);
    if (fence) { const end = lines.findIndex((x, n) => n > i && /^```\s*$/.test(x)), one = /^(.+)```$/.exec(fence[1]!); if (one) { out.push({ is: 'code', text: one[1]! }); continue; } if (end > 0) { out.push({ is: 'code', text: lines.slice(i + 1, end).join('\n') }); i = end; continue; } }
    if (/^>\s?/.test(l)) { const b = bits(l.replace(/^>\s?/, ''), names); if (last?.is === 'quote') last.in.push(b); else out.push({ is: 'quote', in: [b] }); continue; }
    if (mark) { const numbered = !!mark[2], b = bits(mark[3]!, names); if (last?.is === 'list' && last.numbered === numbered) last.in.push(b); else out.push({ is: 'list', numbered, from: Number(mark[2] ?? 1), in: [b] }); continue; }
    out.push({ is: 'line', in: bits(l, names) });
  }
  return out;
}
/** The words alone, on one line, for lists and notices. */
export const flat = (body: string): string => { const say = (all: Bit[]): string => all.map((b) => ('in' in b ? say(b.in) : b.text)).join(''); return blocks(body).map((b) => (b.is === 'code' ? b.text : b.is === 'line' ? say(b.in) : b.in.map(say).join(' '))).join(' ').replace(/\s+/g, ' ').trim(); };
/** Nothing but one to three picture signs: they are drawn large. */
export const onlyPictures = (body: string) => /^(?:(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F)?)*)\s*){1,3}$/u.test(body.trim());
/** Who is meant by the names in a text. */
export const meant = (body: string, people: { id: string; name: string }[]) => { const found = new Set<string>(), walk = (all: Bit[]) => { for (const b of all) { if (b.is === 'name') found.add(b.text.slice(1)); else if ('in' in b) walk(b.in); } }; for (const b of blocks(body, [...people.map((p) => p.name), 'everyone'])) if (b.is === 'line') walk(b.in); else if (b.is !== 'code') b.in.forEach(walk); return { mentions: people.filter((p) => found.has(p.name)).map((p) => p.id), everyone: found.has('everyone') }; };
