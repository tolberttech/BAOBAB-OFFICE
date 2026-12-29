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
export function timingXml(s: Slide, shape: (id: string) => number | undefined, plays: ReadonlySet<string> = new Set()): string {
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
  const at = (id: string) => `<p:tgtEl><p:spTgt spid="${shape(id)}"/></p:tgtEl>`, now = '<p:stCondLst><p:cond delay="0"/></p:stCondLst>', film = (i: Item) => (i.kind === 'picture' && plays.has(i.id) && i.media) || null, films = s.items.filter((i) => film(i) && shape(i.id) !== undefined);
  const start = (i: Item) => { const m = film(i)!; return `<p:par><p:cTn id="${id()}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="${i.enter ? 'withEffect' : 'afterEffect'}">${now}<p:childTnLst><p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="${id()}" dur="${m.len ? Math.round((m.len - (m.cut ?? 0) - (m.from ?? 0)) * 1000) : 'indefinite'}" fill="hold"/>${at(i.id)}</p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>`; };
  // What starts by itself and is there from the beginning starts with the slide; what comes in later starts when it does.
  const early = films.filter((i) => film(i)!.auto && !i.enter), a0 = early.length ? id() : 0, b0 = early.length ? id() : 0;
  const opening = early.length ? `<p:par><p:cTn id="${a0}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst><p:par><p:cTn id="${b0}" fill="hold">${now}<p:childTnLst>${early.map(start).join('')}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>` : '';
  const clicks = opening + stepsOf(s).map((l) => { const a = id(), b = id(); let first = true; const inner = l.map((x) => { const e = effect(x, first); if (e) first = false; const i = kinds.get(x.id)!; return e && film(i)?.auto ? e + start(i) : e; }).join(''); return inner && `<p:par><p:cTn id="${a}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${b}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`; }).join('');
  if (!clicks && !films.length) return '';
  const press = films.map((i) => { const cond = `<p:cond evt="onClick" delay="0">${at(i.id)}</p:cond>`; return `<p:seq concurrent="1" nextAc="seek"><p:cTn id="${id()}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq"><p:stCondLst>${cond}</p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst><p:par><p:cTn id="${id()}" fill="hold">${now}<p:childTnLst><p:par><p:cTn id="${id()}" fill="hold">${now}<p:childTnLst><p:par><p:cTn id="${id()}" presetID="2" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="clickEffect">${now}<p:childTnLst><p:cmd type="call" cmd="togglePause"><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold"/>${at(i.id)}</p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:nextCondLst>${cond}</p:nextCondLst></p:seq>`; }).join('');
  const nodes = films.map((i) => { const m = film(i)!, tag = m.sound ? 'audio' : 'video'; return `<p:${tag}><p:cMediaNode vol="80000"${m.mute ? ' mute="1"' : ''}${m.on ? ' numSld="999"' : ''}><p:cTn id="${id()}"${m.loop ? ' repeatCount="indefinite"' : ''} fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>${at(i.id)}</p:cMediaNode></p:${tag}>`; }).join('');
  const on = (e: string) => `<p:cond evt="${e}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>`;
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>${clicks && `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn><p:prevCondLst>${on('onPrev')}</p:prevCondLst><p:nextCondLst>${on('onNext')}</p:nextCondLst></p:seq>`}${press}${nodes}</p:childTnLst></p:cTn></p:par></p:tnLst>${built.size ? `<p:bldLst>${[...built.values()].join('')}</p:bldLst>` : ''}</p:timing>`;
}

const findAll = (e: El, test: (e: El) => boolean): El[] => e.children.flatMap((c) => [...(test(c) ? [c] : []), ...findAll(c, test)]);
/** Gives the things their way of coming in. Says whether anything was left out. */
export function readTiming(timing: El, items: (spid: string) => Item[]): boolean {
  const nodes = findAll(timing, (e) => e.name === 'cTn'), main = nodes.find((e) => e.attrs.nodeType === 'mainSeq'), seen = new Map<Item, { how: Enter; clicks: number[] }>(); let lost = nodes.some((e) => e.attrs.presetClass && !['entr', 'mediacall'].includes(e.attrs.presetClass)) || nodes.some((e) => e.attrs.nodeType === 'interactiveSeq' && findAll(e, (x) => x.name === 'cTn' && !!x.attrs.presetClass).some((x) => x.attrs.presetClass !== 'mediacall'));
  const film = (e: El | undefined) => items((e && find(e, 'spTgt'))?.attrs.spid ?? '').flatMap((i) => (i.kind === 'picture' && i.media ? [i.media] : []));
  for (const e of findAll(timing, (x) => x.name === 'cMediaNode')) for (const m of film(e)) { if (e.attrs.mute === '1' && !m.sound) m.mute = 1; if (Number(e.attrs.numSld) > 1 && m.sound) m.on = 1; if (child(e, 'cTn')?.attrs.repeatCount === 'indefinite') m.loop = 1; }
  for (const e of main ? findAll(main, (x) => x.name === 'cmd' && /^play/.test(x.attrs.cmd ?? '')) : []) for (const m of film(e)) m.auto = 1;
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
