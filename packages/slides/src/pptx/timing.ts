/** What happens while presenting, in the words of PowerPoint, and back. */
import { all, child, find, type El } from '@baobab/docs/xml';
import { DIMMED, DOES, FIELDS, GROWN, knownWay, lengthOf, PACE, playOf, type Act, type Does, type Enter, type Spot, type Stress, type Way } from '../acts.ts';
import type { Item, Slide, Transition } from '../model.ts';

const CHANGE: Record<Transition, string> = { none: '', fade: '<p:fade/>', push: '<p:push dir="l"/>', wipe: '<p:wipe dir="r"/>', cover: '<p:cover dir="l"/>', zoom: '<p:zoom dir="in"/>' };
export const transitionXml = (t: Transition | undefined, wait?: number) => ((t && CHANGE[t]) || wait ? `<p:transition${wait ? ` advTm="${Math.round(wait * 1000)}"` : ''}>${(t && CHANGE[t]) ?? ''}</p:transition>` : '');
/** PowerPoint numbers its effects: which one, and from which side. */
const PRESET: Record<Enter, [number, number]> = { appear: [1, 0], fly: [2, 4], fade: [10, 0], wipe: [22, 8], zoom: [23, 16] };
const STRESS: Record<Stress, number> = { grow: 6, spin: 8, dim: 9, pulse: 26, shake: 32 }, CLASS: Record<Does, string> = { in: 'entr', on: 'emph', go: 'path', out: 'exit' };
const STRESSED: Record<string, Stress> = { 6: 'grow', 8: 'spin', 9: 'dim', 26: 'pulse', 32: 'shake' };
const NUMBERS: Record<string, Enter> = { 1: 'appear', 2: 'fly', 7: 'fly', 10: 'fade', 22: 'wipe', 23: 'zoom', 53: 'zoom' };

interface Size { w: number; h: number }
/** PowerPoint writes a way as parts of the width and height of the slide. */
const pathXml = (way: Spot[], size: Size) => { const at = ([x, y]: Spot) => `${Number((x / size.w).toFixed(5))} ${Number((y / size.h).toFixed(5))}`; return `M ${way.map(at).join(' L ')} E`; };
function readPath(path: string, size: Size): Spot[] {
  const out: Spot[] = [], words = path.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) ?? []; let how = '', at: Spot = [0, 0], n = 0;
  const take = (near: boolean): Spot => { const x = Number(words[n++] ?? 0), y = Number(words[n++] ?? 0); return near ? [at[0] + x, at[1] + y] : [x, y]; };
  while (n < words.length && out.length < 5000) {
    if (/^[a-z]$/i.test(words[n]!)) { how = words[n++]!; if (/z/i.test(how) && out.length) out.push(at = out[0]!); if (/[ze]/i.test(how)) how = ''; continue; } if (!how) { n++; continue; }
    const near = how === how.toLowerCase(); if (/c/i.test(how)) { const a = at, [b, c, d] = [take(near), take(near), take(near)]; for (let k = 1; k <= 12; k++) { const t = k / 12, u = 1 - t, mix = (i: 0 | 1) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]; out.push([mix(0), mix(1)]); } at = d; } else { out.push(at = take(near)); if (how === 'M') how = 'L'; if (how === 'm') how = 'l'; }
  }
  const [x0, y0] = out[0] ?? [0, 0]; return out.map(([x, y]): Spot => [(x - x0) * size.w, (y - y0) * size.h]).filter((s) => s.every(Number.isFinite));
}

/** `shape` gives the number of a thing in the file, or nothing when it is not in the file. */
export function timingXml(s: Slide, shape: (id: string) => number | undefined, plays: ReadonlySet<string> = new Set(), size: Size = { w: 1280, h: 720 }): string {
  let n = 2; const id = () => ++n, kinds = new Map(s.items.map((i) => [i.id, i])), built = new Map<string, string>(), numbered = new Map<string, number>();
  const effect = (x: Act, node: string) => {
    const i = kinds.get(x.id)!, spid = shape(x.id), { how, does } = x, dur = Math.max(1, Math.round(x.pace * 1000)); if (spid === undefined) return '';
    const group = i.kind === 'shape' || i.kind === 'chart', target = `<p:tgtEl><p:spTgt spid="${spid}"${x.para === undefined ? '/>' : `><p:txEl><p:pRg st="${x.para}" end="${x.para}"/></p:txEl></p:spTgt>`}</p:tgtEl>`, attr = (a: string) => `<p:attrNameLst><p:attrName>${a}</p:attrName></p:attrNameLst>`;
    // Each way of moving a shape is a group of its own.
    const own = `${x.id} ${does}`; if (group && !numbered.has(own)) numbered.set(own, DOES.filter((d) => numbered.has(`${x.id} ${d}`)).length); const grp = numbered.get(own) ?? 0;
    if (group && !built.has(own)) built.set(own, i.kind === 'chart' ? `<p:bldGraphic spid="${spid}" grpId="${grp}"><p:bldAsOne/></p:bldGraphic>` : `<p:bldP spid="${spid}" grpId="${grp}"${x.para !== undefined ? ' build="p"' : ''}${i.kind === 'shape' && (i.fill || i.line) ? ' animBg="1"' : ''}/>`);
    const beat = (more = '', time = dur, wait = 0) => `<p:cTn id="${id()}" dur="${time}"${more}${wait ? `><p:stCondLst><p:cond delay="${wait}"/></p:stCondLst></p:cTn>` : '/>'}`, str = (v: string) => `<p:strVal val="${v}"/>`, none = '<p:fltVal val="0"/>';
    const move = (a: string, from: string, to: string) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base">${beat(' fill="hold"')}${target}${attr(a)}</p:cBhvr><p:tavLst><p:tav tm="0"><p:val>${from}</p:val></p:tav><p:tav tm="100000"><p:val>${to}</p:val></p:tav></p:tavLst></p:anim>`, filter = (f: string) => `<p:animEffect transition="${does}" filter="${f}"><p:cBhvr>${beat()}${target}</p:cBhvr></p:animEffect>`;
    const turn = (by: number, time = dur, wait = 0) => `<p:animRot by="${by}"><p:cBhvr>${beat(' fill="hold"', time, wait)}${target}${attr('r')}</p:cBhvr></p:animRot>`, scale = (to: number, more: string, time = dur) => `<p:animScale><p:cBhvr>${beat(` ${more}fill="hold"`, time)}${target}</p:cBhvr><p:by x="${to * 100_000}" y="${to * 100_000}"/></p:animScale>`;
    const outer = id(), seen = does === 'on' || does === 'go' ? '' : `<p:set><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${does === 'out' && how !== 'appear' ? dur - 1 : 0}"/></p:stCondLst></p:cTn>${target}${attr('style.visibility')}</p:cBhvr><p:to><p:strVal val="${does === 'in' ? 'visible' : 'hidden'}"/></p:to></p:set>`;
    const ways = (a: string, away: string) => (does === 'in' ? move(a, away, str(`#${a}`)) : move(a, str(a), away));
    const more = x.way ? `<p:animMotion origin="layout" path="${pathXml(x.way, size)}" pathEditMode="relative" ptsTypes=""><p:cBhvr>${beat(' fill="hold"')}${target}<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr></p:animMotion>` : how === 'fade' ? filter('fade') : how === 'wipe' ? filter('wipe(left)') : how === 'fly' ? ways('ppt_x', str(does === 'in' ? '#ppt_x' : 'ppt_x')) + ways('ppt_y', str(does === 'in' ? '1+#ppt_h/2' : '1+ppt_h/2')) : how === 'zoom' ? ways('ppt_w', none) + ways('ppt_h', none)
      : how === 'spin' ? turn(21_600_000) : how === 'grow' ? scale(GROWN, '') : how === 'pulse' ? `<p:animEffect transition="out" filter="fade"><p:cBhvr>${beat(' tmFilter="0, 0; .2, .5; .8, .5; 1, 0"')}${target}</p:cBhvr></p:animEffect>${scale(1.05, 'autoRev="1" ', Math.round(dur / 2))}`
      : how === 'shake' ? [120_000, -240_000, 240_000, -240_000, 120_000].map((by, n) => turn(by, Math.round(dur / 5), Math.round((n * dur) / 5))).join('')
      : how === 'dim' ? `<p:set><p:cBhvr rctx="PPT"><p:cTn id="${id()}" dur="indefinite"/>${target}${attr('style.opacity')}</p:cBhvr><p:to>${str(String(DIMMED))}</p:to></p:set><p:animEffect filter="image" prLst="opacity: ${DIMMED}"><p:cBhvr rctx="IE"><p:cTn id="${id()}" dur="indefinite"/>${target}</p:cBhvr></p:animEffect>` : '';
    const [number, side] = does === 'go' ? [0, 0] : does === 'on' ? [STRESS[how as Stress], 0] : PRESET[how as Enter];
    return `<p:par><p:cTn id="${outer}" presetID="${number}" presetClass="${CLASS[does]}" presetSubtype="${side}" fill="hold"${group ? ` grpId="${grp}"` : ''} nodeType="${node}"${does === 'go' ? ' accel="50000" decel="50000"' : ''}><p:stCondLst><p:cond delay="${Math.round((x.wait ?? 0) * 1000)}"/></p:stCondLst><p:childTnLst>${does === 'out' ? more + seen : seen + more}</p:childTnLst></p:cTn></p:par>`;
  };
  const at = (id: string) => `<p:tgtEl><p:spTgt spid="${shape(id)}"/></p:tgtEl>`, now = '<p:stCondLst><p:cond delay="0"/></p:stCondLst>', film = (i: Item) => (i.kind === 'picture' && plays.has(i.id) && i.media) || null, films = s.items.filter((i) => film(i) && shape(i.id) !== undefined);
  const start = (i: Item) => { const m = film(i)!; return `<p:par><p:cTn id="${id()}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="${i.enter ? 'withEffect' : 'afterEffect'}">${now}<p:childTnLst><p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="${id()}" dur="${m.len ? Math.round((m.len - (m.cut ?? 0) - (m.from ?? 0)) * 1000) : 'indefinite'}" fill="hold"/>${at(i.id)}</p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>`; };
  // What starts by itself and is there from the beginning starts with the slide; what comes in later starts when it does.
  const early = films.filter((i) => film(i)!.auto && !i.enter), play = playOf(s);
  /** One click: what happens at once, and behind it what follows by itself. */
  const click = (stages: Act[][], opens: boolean, before = '') => {
    const a = id(); let wait = 0, first = !opens;
    const inner = [...(before ? [[] as Act[]] : []), ...stages].map((l, n) => { const b = id(); let e0 = false; const made = l.map((x) => { const e = effect(x, first ? 'clickEffect' : e0 ? 'withEffect' : 'afterEffect'); if (e) { first = false; e0 = true; } const i = kinds.get(x.id)!; return e && x.does === 'in' && film(i)?.auto && !x.para ? e + start(i) : e; }); const body = (before && !n ? before : '') + made.join(''), at = wait; wait += Math.round(lengthOf([l]) * 1000); return body && `<p:par><p:cTn id="${b}" fill="hold"><p:stCondLst><p:cond delay="${at}"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`; }).join('');
    return inner && `<p:par><p:cTn id="${a}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>${opens ? '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>' : ''}</p:stCondLst><p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par>`;
  };
  const clicks = (early.length || play.opening.length ? click(play.opening, true, early.map(start).join('')) : '') + play.clicks.map((c) => click(c, false)).join('');
  if (!clicks && !films.length) return '';
  const press = films.map((i) => { const cond = `<p:cond evt="onClick" delay="0">${at(i.id)}</p:cond>`; return `<p:seq concurrent="1" nextAc="seek"><p:cTn id="${id()}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq"><p:stCondLst>${cond}</p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst><p:par><p:cTn id="${id()}" fill="hold">${now}<p:childTnLst><p:par><p:cTn id="${id()}" fill="hold">${now}<p:childTnLst><p:par><p:cTn id="${id()}" presetID="2" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="clickEffect">${now}<p:childTnLst><p:cmd type="call" cmd="togglePause"><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold"/>${at(i.id)}</p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:nextCondLst>${cond}</p:nextCondLst></p:seq>`; }).join('');
  const nodes = films.map((i) => { const m = film(i)!, tag = m.sound ? 'audio' : 'video'; return `<p:${tag}><p:cMediaNode vol="80000"${m.mute ? ' mute="1"' : ''}${m.on ? ' numSld="999"' : ''}${m.said && m.sound ? ' showWhenStopped="0"' : ''}><p:cTn id="${id()}"${m.loop ? ' repeatCount="indefinite"' : ''} fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>${at(i.id)}</p:cMediaNode></p:${tag}>`; }).join('');
  const on = (e: string) => `<p:cond evt="${e}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>`;
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>${clicks && `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn><p:prevCondLst>${on('onPrev')}</p:prevCondLst><p:nextCondLst>${on('onNext')}</p:nextCondLst></p:seq>`}${press}${nodes}</p:childTnLst></p:cTn></p:par></p:tnLst>${built.size ? `<p:bldLst>${[...built.values()].join('')}</p:bldLst>` : ''}</p:timing>`;
}

const findAll = (e: El, test: (e: El) => boolean): El[] => e.children.flatMap((c) => [...(test(c) ? [c] : []), ...findAll(c, test)]);
/** Gives the things what they do. Says whether anything was left out. */
export function readTiming(timing: El, items: (spid: string) => Item[], size: Size = { w: 1280, h: 720 }): boolean {
  const nodes = findAll(timing, (e) => e.name === 'cTn'), main = nodes.find((e) => e.attrs.nodeType === 'mainSeq'), does = (e: El) => DOES.find((d) => CLASS[d] === e.attrs.presetClass);
  let lost = nodes.some((e) => e.attrs.presetClass && !does(e) && e.attrs.presetClass !== 'mediacall') || nodes.some((e) => e.attrs.nodeType === 'interactiveSeq' && findAll(e, (x) => x.name === 'cTn' && !!x.attrs.presetClass).some((x) => x.attrs.presetClass !== 'mediacall'));
  const film = (e: El | undefined) => items((e && find(e, 'spTgt'))?.attrs.spid ?? '').flatMap((i) => (i.kind === 'picture' && i.media ? [i.media] : []));
  for (const e of findAll(timing, (x) => x.name === 'cMediaNode')) for (const m of film(e)) { if (e.attrs.mute === '1' && !m.sound) m.mute = 1; if (Number(e.attrs.numSld) > 1 && m.sound) m.on = 1; /* A sound that hides during the show is how PowerPoint keeps a recorded talk. */ if (e.attrs.showWhenStopped === '0' && m.sound) m.said = 1; if (child(e, 'cTn')?.attrs.repeatCount === 'indefinite') m.loop = 1; }
  for (const e of main ? findAll(main, (x) => x.name === 'cmd' && /^play/.test(x.attrs.cmd ?? '')) : []) for (const m of film(e)) m.auto = 1;
  // A click holds one or more groups. What stands in the first one happens at the click, the others by themselves behind it.
  const seen = new Map<string, { item: Item; does: Does; how: Enter | Stress | Way; way?: ReturnType<typeof knownWay>; pace: number; wait: number; at: number[] }>(), selves: boolean[] = [];
  const delay = (e: El) => Number(child(child(e, 'stCondLst'), 'cond')?.attrs.delay) || 0;
  /** From the beginning of an effect until all its parts are done. What only shows or hides takes no time. */
  const length = (e: El) => Math.max(0, ...findAll(e, (x) => x.name === 'cBhvr').map((x) => child(x, 'cTn')).map((x) => { const d = Number(x?.attrs.dur); return !x || !Number.isFinite(d) || d <= 1 ? 0 : delay(x) + d * (x.attrs.autoRev === '1' ? 2 : 1); })) / 1000;
  for (const click of all(child(main, 'childTnLst'), 'par')) {
    let first = true; const stages = all(child(child(click, 'cTn'), 'childTnLst'), 'par');
    for (const stage of stages.length ? stages : [click]) {
      const effects = findAll(stage, (x) => x.name === 'cTn' && !!does(x)); if (!effects.length) continue; const at = selves.length; selves.push(!first || effects[0]!.attrs.nodeType !== 'clickEffect'); first = false;
      for (const e of effects) {
        const d = does(e)!, path = d === 'go' ? readPath(find(e, 'animMotion')?.attrs.path ?? '', size) : [], way = path.length > 1 ? knownWay(path) : undefined, how = d === 'go' ? way?.go : d === 'on' ? STRESSED[e.attrs.presetID ?? ''] : NUMBERS[e.attrs.presetID ?? ''], target = find(e, 'spTgt'); if (!how) lost = true; if (d === 'go' && !way) continue; const things = target ? items(target.attrs.spid ?? '') : []; if (!things.length) { lost = true; continue; }
        const part = !!find(target, 'pRg'); if (part && d !== 'in') { lost = true; continue; }
        for (const item of things) { const k = `${item.id} ${d}`, was = seen.get(k); if (!was) seen.set(k, { item, does: d, how: how ?? (d === 'on' ? 'pulse' : 'fade'), pace: length(e), wait: delay(e) / 1000, at: [at], ...(way ? { way } : {}) }); else if (part) { if (!was.at.includes(at)) was.at.push(at); } else if (d !== 'in') lost = true; }
      }
    }
  }
  const turns = [...new Set([...seen.values()].map((x) => x.at[0]!))].sort((a, b) => a - b);
  for (const { item, does: d, how, pace, at, wait, way } of seen.values()) {
    const [h, turn, self, p, w] = FIELDS[d], put = item as unknown as Record<string, unknown>; put[h] = how; put[turn] = turns.indexOf(at[0]!) + 1; if (selves[at[0]!]) put[self] = 1; const s = Math.min(30, Math.round(pace * 10) / 10); if (s >= 0.1 && s !== PACE[d] && how !== 'appear' && how !== 'dim') put[p] = s;
    if (way) Object.assign(put, way); if (wait >= 0.05) put[w] = Math.min(60, Math.max(0.1, Math.round(wait * 10) / 10));
    if (at.length > 1 && item.kind === 'shape') { item.each = 1; if (at.slice(1).some((n) => selves[n] !== selves[at[0]!])) lost = true; }
  }
  return lost;
}
