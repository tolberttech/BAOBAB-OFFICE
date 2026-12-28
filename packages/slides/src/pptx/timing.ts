/** How things come in while presenting, in the words of PowerPoint, and back. */
import { all, child, find, type El } from '@baobab/docs/xml';
import { stepsOf, type Item, type Slide, type Transition } from '../model.ts';

type Enter = NonNullable<Item['enter']>;
const CHANGE: Record<Transition, string> = { none: '', fade: '<p:fade/>', push: '<p:push dir="l"/>', wipe: '<p:wipe dir="r"/>', cover: '<p:cover dir="l"/>', zoom: '<p:zoom dir="in"/>' };
export const transitionXml = (t: Transition | undefined) => (t && CHANGE[t] ? `<p:transition>${CHANGE[t]}</p:transition>` : '');
/** PowerPoint numbers its effects: which one, and from which side. */
const PRESET: Record<Enter, [number, number]> = { appear: [1, 0], fly: [2, 4], fade: [10, 0], wipe: [22, 8], zoom: [23, 16] };
const NUMBERS: Record<string, Enter> = { 1: 'appear', 2: 'fly', 7: 'fly', 10: 'fade', 22: 'wipe', 23: 'zoom', 53: 'zoom' };

/** `shape` gives the number of a thing in the file, or nothing when it is not in the file. */
export function timingXml(s: Slide, shape: (id: string) => number | undefined): string {
  let n = 2; const id = () => ++n, kinds = new Map(s.items.map((i) => [i.id, i])), built = new Map<string, string>();
  const effect = (x: { id: string; para?: number }, first: boolean) => {
    const i = kinds.get(x.id)!, spid = shape(x.id), how = i.enter!; if (spid === undefined) return '';
    const group = i.kind === 'shape' || i.kind === 'chart', target = `<p:tgtEl><p:spTgt spid="${spid}"${x.para === undefined ? '/>' : `><p:txEl><p:pRg st="${x.para}" end="${x.para}"/></p:txEl></p:spTgt>`}</p:tgtEl>`, attr = (a: string) => `<p:attrNameLst><p:attrName>${a}</p:attrName></p:attrNameLst>`;
    if (group) built.set(x.id, i.kind === 'chart' ? `<p:bldGraphic spid="${spid}" grpId="0"><p:bldAsOne/></p:bldGraphic>` : `<p:bldP spid="${spid}" grpId="0"${x.para !== undefined ? ' build="p"' : ''}${i.kind === 'shape' && (i.fill || i.line) ? ' animBg="1"' : ''}/>`);
    const move = (a: string, from: string, to: string) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${id()}" dur="500" fill="hold"/>${target}${attr(a)}</p:cBhvr><p:tavLst><p:tav tm="0"><p:val>${from}</p:val></p:tav><p:tav tm="100000"><p:val>${to}</p:val></p:tav></p:tavLst></p:anim>`, str = (v: string) => `<p:strVal val="${v}"/>`, filter = (f: string) => `<p:animEffect transition="in" filter="${f}"><p:cBhvr><p:cTn id="${id()}" dur="500"/>${target}</p:cBhvr></p:animEffect>`;
    const outer = id(), set = `<p:set><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${target}${attr('style.visibility')}</p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    const more = how === 'fade' ? filter('fade') : how === 'wipe' ? filter('wipe(left)') : how === 'fly' ? move('ppt_x', str('#ppt_x'), str('#ppt_x')) + move('ppt_y', str('1+#ppt_h/2'), str('#ppt_y')) : how === 'zoom' ? move('ppt_w', '<p:fltVal val="0"/>', str('#ppt_w')) + move('ppt_h', '<p:fltVal val="0"/>', str('#ppt_h')) : '';
    return `<p:par><p:cTn id="${outer}" presetID="${PRESET[how][0]}" presetClass="entr" presetSubtype="${PRESET[how][1]}" fill="hold"${group ? ' grpId="0"' : ''} nodeType="${first ? 'clickEffect' : 'withEffect'}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${set}${more}</p:childTnLst></p:cTn></p:par>`;
  };
  const clicks = stepsOf(s).map((l) => { const a = id(), b = id(); let first = true; const inner = l.map((x) => { const e = effect(x, first); if (e) first = false; return e; }).join(''); return inner && `<p:par><p:cTn id="${a}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${b}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`; }).join('');
  if (!clicks) return ''; const on = (e: string) => `<p:cond evt="${e}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>`;
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn><p:prevCondLst>${on('onPrev')}</p:prevCondLst><p:nextCondLst>${on('onNext')}</p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${built.size ? `<p:bldLst>${[...built.values()].join('')}</p:bldLst>` : ''}</p:timing>`;
}

const findAll = (e: El, test: (e: El) => boolean): El[] => e.children.flatMap((c) => [...(test(c) ? [c] : []), ...findAll(c, test)]);
/** Gives the things their way of coming in. Says whether anything was left out. */
export function readTiming(timing: El, items: (spid: string) => Item[]): boolean {
  const nodes = findAll(timing, (e) => e.name === 'cTn'), main = nodes.find((e) => e.attrs.nodeType === 'mainSeq'), seen = new Map<Item, { how: Enter; clicks: number[] }>(); let lost = nodes.some((e) => e.attrs.presetClass && e.attrs.presetClass !== 'entr') || nodes.some((e) => e.attrs.nodeType === 'interactiveSeq');
  all(child(main, 'childTnLst'), 'par').forEach((click, n) => {
    for (const e of findAll(click, (x) => x.name === 'cTn' && x.attrs.presetClass === 'entr')) {
      const how = NUMBERS[e.attrs.presetID ?? ''], target = find(e, 'spTgt'); if (!how || e.attrs.nodeType === 'afterEffect') lost = true; const things = target ? items(target.attrs.spid ?? '') : []; if (!things.length) { lost = true; continue; }
      const part = !!find(target, 'pRg'); for (const i of things) { const was = seen.get(i); if (!was) seen.set(i, { how: how ?? 'fade', clicks: [n] }); else if (part && !was.clicks.includes(n)) was.clicks.push(n); }
    }
  });
  const turns = [...new Set([...seen.values()].map((x) => x.clicks[0]!))].sort((a, b) => a - b);
  for (const [i, { how, clicks }] of seen) { i.enter = how; i.turn = turns.indexOf(clicks[0]!) + 1; if (clicks.length > 1 && i.kind === 'shape') i.each = 1; }
  return lost;
}
