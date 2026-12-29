/**
 * Calls. Every two browsers in a call have one connection of their own, so voices and pictures do not pass through our server.
 * The one who came later makes the offer, with three lines prepared at once: voice, camera, screen. Turning a camera on or off only changes what
 * goes through its line, so the two never have to agree again, and both can press buttons at the same moment.
 */
import { t } from '../i18n.ts';
import { toast } from '../ui/kit.tsx';
import { share } from './measure.ts';
import type { Call, InCall, TeamStore } from './store.ts';
import type { Backdrop, Dressed } from './backdrop.ts';
import type { Recording, Source } from './record.ts';
import { language } from '../i18n.ts';
import { go } from '../router.ts';

interface Said { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit | null; again?: boolean }
export interface Link { id: string; pc: RTCPeerConnection; offers: boolean; sound: HTMLAudioElement; camera: MediaStream; screen: MediaStream; state: 'connecting' | 'on' | 'lost'; since: number; early: RTCIceCandidateInit[]; busy: Promise<unknown>; speaking: boolean; /** When something was last heard. Short pauses do not count as silence. */ loud: number; ready: boolean }
type Ice = { servers: RTCIceServer[]; only: boolean };
/** What a call needs to know about the place it is made from. */
export type CallHome = Pick<TeamStore, 'me' | 'calls' | 'online' | 'quiet' | 'onRing' | 'chat' | 'nameOf' | 'speak' | 'subscribe' | 'snapshot'> & { waiting?: Map<string, { id: string; name: string }[]> };
/** Everywhere a guest is named, one sees that it is one: anybody can type any name. */
export const withGuests = (c: Call): Call => (c.people.some((p) => p.guest) ? { ...c, people: c.people.map((p) => (p.guest ? { ...p, name: t('{name} (guest)', { name: p.name }) } : p)) } : c);
const RING = 40_000, remember = (key: string) => localStorage.getItem(`baobab-call-${key}`) ?? undefined;

export class Calls {
  readonly store: CallHome; /** In the browser of somebody without an account. */ readonly guest: boolean; /** What a guest at the door waits for. */ waits: '' | 'call' | 'door' = ''; private listeners = new Set<() => void>(); version = 0;
  /** The chat whose call this device is in. */
  chat: string | null = null; me: string | null = null; state: 'none' | 'joining' | 'in' = 'none'; big = true; links = new Map<string, Link>();
  mic = true; cam = false; hand = false; low = remember('low') === '1'; /** What stands behind the person instead of the room. */ behind = (remember('back') ?? '') as Backdrop | ''; private raw: MediaStream | null = null; private dressed: Dressed | null = null; /** The own camera and screen, as others see them. */ camera: MediaStream | null = null; screen: MediaStream | null = null; private voice: MediaStreamTrack | null = null;
  /** `asked` until everyone was told, then `on`. */ rec: 'no' | 'asked' | 'on' = 'no'; private tape: Promise<Recording> | null = null; private warned = '';
  /** Calls that ring here. */
  ringing: string[] = []; private heard = new Set<string>(); private ice: Ice = { servers: [], only: false }; private timers = new Map<string, number>(); private poll = 0; private alone = 0; private quiet: (() => void) | null = null; private awake: WakeLockSentinel | null = null; private turn = 0;
  constructor(store: CallHome, guest = false) { this.store = store; this.guest = guest; addEventListener('pagehide', this.away); addEventListener('online', this.renew); document.addEventListener('visibilitychange', this.stayAwake); }
  stop() { this.leave(); for (const x of this.timers.values()) clearTimeout(x); this.ringing = []; this.ring(); removeEventListener('pagehide', this.away); removeEventListener('online', this.renew); document.removeEventListener('visibilitychange', this.stayAwake); this.listeners.clear(); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.version;
  private tell = () => { this.version++; for (const f of this.listeners) f(); };
  private away = () => { if (this.state !== 'none') this.store.speak({ t: 'leave' }); };
  get call(): Call | undefined { return this.chat ? this.store.calls.get(this.chat) : undefined; }
  get others(): InCall[] { return this.call?.people.filter((p) => p.id !== this.me) ?? []; }

  /** Guests come to this call, or wait for it: then it goes on also when one is alone for a while, unlike a call between two. */
  get open(): boolean { return !!this.chat && (!!this.store.waiting?.has(this.chat) || !!this.call?.were.some((w) => w.startsWith('guest-'))); }

  // ---- Coming and going -------------------------------------------------------------------------------------------------------

  async start(chat: string, camera: boolean) {
    if (this.chat === chat) { this.big = true; this.tell(); return; } if (typeof RTCPeerConnection === 'undefined') { toast(t('This browser cannot make calls.'), { error: true }); return; } if (!this.store.online && !navigator.onLine) { toast(t('Calls work when you are online.'), { error: true }); return; }
    if (this.state !== 'none') this.leave(); const turn = ++this.turn; this.hush(chat); this.chat = chat; this.state = 'joining'; this.asked = false; this.waits = ''; this.big = true; this.mic = true; this.cam = false; this.hand = false; this.tell();
    const voice = await this.ask({ audio: this.voiceWish() }).catch((e) => { this.explain(e, 'mic'); return null; }), picture = camera && turn === this.turn ? await this.ask({ video: this.cameraWish() }).catch((e) => { this.explain(e, 'cam'); return null; }) : null;
    // The person may have pressed Leave while the browser was asking.
    if (turn !== this.turn) { for (const s of [voice, picture]) s?.getTracks().forEach((x) => x.stop()); return; }
    this.voice = voice?.getAudioTracks()[0] ?? null; this.mic = !!this.voice; if (picture) { await this.seen(picture); if (turn !== this.turn) return; } this.cam = !!this.camera; this.tell(); this.asked = true; this.enter();
    // Right after the page opened the connection may still be on its way. `back` goes on from here.
    if (!this.store.online) setTimeout(() => { if (turn === this.turn && this.state === 'joining' && !this.store.online) { toast(t('Calls work when you are online.'), { error: true }); this.end(); } }, 15_000);
  }
  /** Microphone and camera were asked for, so that nothing but the server is waited for. */ private asked = false;
  private enter(was?: string) { if (!this.asked || !this.store.online) return; this.store.speak({ t: 'join', chat: this.chat, mic: this.mic, cam: this.cam, low: this.low, ...(was ? { was } : {}) }); }
  leave = () => {
    this.turn++; if (this.state === 'none') return; this.store.speak({ t: 'leave' }); this.end();
  };
  private end() {
    this.turn++; this.recorded(); for (const l of [...this.links.values()]) this.cut(l); this.voice?.stop(); this.unseen(); this.screen?.getTracks().forEach((x) => x.stop()); clearInterval(this.poll); clearTimeout(this.alone); this.poll = 0; this.alone = 0;
    this.voice = null; this.screen = null; this.chat = null; this.me = null; this.state = 'none'; void this.awake?.release().catch(() => {}); this.awake = null; this.ring(); this.tell();
  }
  /** After the connection to the server came back: the same place, if it is still there. */
  back() { if (this.state !== 'none') this.enter(this.me ?? undefined); }

  // ---- What the server says -----------------------------------------------------------------------------------------------------

  hear(e: { t: string } & Record<string, any>) {
    if (e.t === 'joined') { if (e.chat !== this.chat) { this.store.speak({ t: 'leave' }); return; } const again = this.me === e.me; this.me = e.me; this.ice = e.ice; this.state = 'in'; this.waits = ''; this.store.calls.set(e.chat, withGuests(e.call)); if (!again) { for (const l of [...this.links.values()]) this.cut(l); for (const p of (e.call as Call).people) if (p.id !== this.me) this.link(p.id, true); } else this.say(); this.poll ||= window.setInterval(this.listen, 200); this.stayAwake(); this.changed(e.chat); }
    else if (e.t === 'signal') { if (e.chat === this.chat && this.me) this.answer(e.from, e.data as Said); }
    else if (e.t === 'waiting') { /* Also after a break that was too long: the place in the call is gone, and one waits again. */ for (const l of [...this.links.values()]) this.cut(l); if (this.state === 'none') return; this.me = null; this.state = 'joining'; this.waits = e.going ? 'door' : 'call'; this.tell(); }
    else if (e.t === 'full') toast(t('This call is full. Somebody has to leave before the guest can come in.'), { error: true });
    else if (e.t === 'call-refused') { if (e.chat === this.chat) { toast(e.message, { error: true }); this.end(); } }
    else if (e.t === 'call-moved') { if (e.chat === this.chat) { this.end(); toast(t('You are now in this call on another device.')); } }
    else if (e.t === 'declined') { const c = this.store.chat(e.chat); if (e.chat === this.chat && c?.kind === 'direct' && !this.others.length) { toast(t('{name} cannot talk now.', { name: this.store.nameOf(c) })); this.leave(); } }
  }
  /** Tells the others what is on, for example after a break. */
  private say() { this.store.speak({ t: 'state', mic: this.mic, cam: this.cam, screen: !!this.screen, hand: this.hand, low: this.low, rec: this.rec !== 'no' }); }
  /** A call began, ended, or has other people in it. */
  changed(chat: string) {
    const c = this.store.calls.get(chat), room = this.store.chat(chat);
    if (chat === this.chat && this.state === 'in') {
      if (!c?.people.some((p) => p.id === this.me)) { if (this.store.online) { if (this.guest) toast(t('The call has ended.')); this.end(); } }
      else { for (const l of [...this.links.values()]) if (!c.people.some((p) => p.id === l.id)) this.cut(l); void this.tune(); this.taped(c); clearTimeout(this.alone); this.alone = 0; if (c.people.length === 1 && room?.kind === 'direct' && !this.heard.has(`met ${c.id}`)) this.alone = window.setTimeout(() => { if (this.open) return; toast(t('Nobody answered.')); this.leave(); }, Math.max(1000, RING + 5000 - (Date.now() - +new Date(c.at)))); if (c.people.length > 1) this.heard.add(`met ${c.id}`); else if (room?.kind === 'direct' && !this.open && this.heard.has(`met ${c.id}`)) { toast(t('The call has ended.')); this.leave(); } }
    }
    const mine = !!c?.people.some((p) => p.user === this.store.me.id), left = c ? RING - (Date.now() - +new Date(c.at)) : 0;
    if (c && !mine && !this.guest && !c.were.includes(this.store.me.id) && !this.heard.has(c.id) && !this.refused.includes(c.id) && left > 0 && room && room.kind !== 'channel' && !this.store.quiet && !room.muted && !room.blocked) { this.heard.add(c.id); this.ringing = [...this.ringing.filter((x) => x !== chat), chat]; this.timers.set(chat, window.setTimeout(() => this.hush(chat), left)); this.store.onRing(c, room); }
    else if (!c || mine) this.hush(chat); this.ring(); this.tell();
  }
  /** Somebody asked not to be disturbed: what rings now stops. */
  calm() { for (const c of [...this.ringing]) this.hush(c); }
  private hush(chat: string) { clearTimeout(this.timers.get(chat)); this.timers.delete(chat); if (this.ringing.includes(chat)) { this.ringing = this.ringing.filter((x) => x !== chat); this.ring(); this.tell(); } }
  /** Said no to, also after the page was loaded again. */
  private get refused(): string[] { return (remember('refused') ?? '').split(' ').filter(Boolean); }
  decline(chat: string) { const id = this.store.calls.get(chat)?.id; if (id) localStorage.setItem('baobab-call-refused', [...this.refused.slice(-9), id].join(' ')); this.hush(chat); if (this.store.chat(chat)?.kind === 'direct') this.store.speak({ t: 'decline', chat }); }
  /** Rings for those who are called, more quietly for the one who calls, and not in the middle of another call. */
  private ring() { const kind = this.state === 'none' && this.ringing.length ? 'in' : this.state === 'in' && this.store.chat(this.chat!)?.kind === 'direct' && this.call?.people.length === 1 && !this.open ? 'out' : null; if (!kind) { this.quiet?.(); this.quiet = null; } else this.quiet ??= tone(kind); }

  // ---- Connections -----------------------------------------------------------------------------------------------------------------

  private link(id: string, offers: boolean): Link {
    const pc = new RTCPeerConnection({ iceServers: this.ice.servers, iceTransportPolicy: this.ice.only ? 'relay' : 'all', bundlePolicy: 'max-bundle' }), l: Link = { id, pc, offers, sound: new Audio(), camera: new MediaStream(), screen: new MediaStream(), state: 'connecting', since: Date.now(), early: [], busy: Promise.resolve(), speaking: false, loud: 0, ready: false };
    l.sound.autoplay = true; const out = remember('speaker'); if (out) void (l.sound as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }).setSinkId?.(out).catch(() => {}); this.links.set(id, l); const speak = (data: Said) => this.store.speak({ t: 'signal', to: id, data });
    pc.onicecandidate = (e) => { if (e.candidate) speak({ ice: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { const s = pc.connectionState, before = l.state; l.state = s === 'connected' ? 'on' : s === 'failed' ? 'lost' : 'connecting'; if (before === 'on' && l.state !== 'on') l.since = Date.now(); if (s === 'connected') void this.tune(); if (s === 'failed') this.again(l); this.tell(); };
    if (offers) { for (const kind of ['audio', 'video', 'video']) pc.addTransceiver(kind, { direction: 'sendrecv' }); this.work(l, async () => { this.wire(l); await this.fill(l); await pc.setLocalDescription(); speak({ sdp: pc.localDescription!.toJSON() }); }); }
    return l;
  }
  private work(l: Link, f: () => Promise<unknown>) { l.busy = l.busy.then(async () => { if (this.links.get(l.id) === l) await f(); }).catch((e) => { if (this.links.get(l.id) === l) { console.warn('Call:', e); l.state = 'lost'; this.tell(); } }); }
  /** What comes in on the three lines goes to the loudspeaker and to the two pictures. */
  private wire(l: Link) { if (l.ready) return; l.ready = true; const [a, b, c] = l.pc.getTransceivers(); if (!a || !b || !c) return; l.sound.srcObject = new MediaStream([a.receiver.track]); void l.sound.play().catch(() => {}); l.camera.addTrack(b.receiver.track); l.screen.addTrack(c.receiver.track); this.tell(); }
  private async fill(l: Link) { const s = l.pc.getTransceivers().map((x) => x.sender); await Promise.all([s[0]?.replaceTrack(this.voice), s[1]?.replaceTrack(this.camera?.getVideoTracks()[0] ?? null), s[2]?.replaceTrack(this.screen?.getVideoTracks()[0] ?? null)]); }
  private answer(from: string, d: Said) {
    const old = this.links.get(from), fresh = !old && !!d.sdp && d.sdp.type === 'offer'; if (!old && !fresh) return; const l = old ?? this.link(from, false), pc = l.pc;
    this.work(l, async () => {
      if (d.again && l.offers) await this.offerAgain(l);
      if (d.sdp) { await pc.setRemoteDescription(d.sdp); for (const c of l.early.splice(0)) await pc.addIceCandidate(c).catch(() => {}); if (d.sdp.type === 'offer') { for (const x of pc.getTransceivers()) x.direction = 'sendrecv'; this.wire(l); await this.fill(l); await pc.setLocalDescription(); this.store.speak({ t: 'signal', to: l.id, data: { sdp: pc.localDescription!.toJSON() } }); } void this.tune(); }
      if (d.ice) { if (pc.remoteDescription) await pc.addIceCandidate(d.ice).catch(() => {}); else l.early.push(d.ice); }
    });
  }
  private async offerAgain(l: Link) { if (l.pc.signalingState !== 'stable') return; await l.pc.setLocalDescription(await l.pc.createOffer({ iceRestart: true })); this.store.speak({ t: 'signal', to: l.id, data: { sdp: l.pc.localDescription!.toJSON() } }); }
  /** Looks for another way between the two, for example after changing from Wi-Fi to the phone network. */
  private again(l: Link) { if (l.offers) this.work(l, () => this.offerAgain(l)); else this.store.speak({ t: 'signal', to: l.id, data: { again: true } }); }
  private renew = () => { setTimeout(() => { for (const l of this.links.values()) if (l.pc.connectionState !== 'connected') this.again(l); }, 1500); };
  private cut(l: Link) { this.links.delete(l.id); l.pc.onconnectionstatechange = null; l.pc.onicecandidate = null; l.pc.close(); l.sound.srcObject = null; }
  /** Fits what is sent to the number of people, and sends no camera to someone who saves data. */
  private async tune() {
    const all = this.call?.people ?? [], room = share(all.length);
    for (const l of this.links.values()) { const low = all.find((p) => p.id === l.id)?.low === true, s = l.pc.getTransceivers().map((x) => x.sender); await Promise.all(s.map(async (x, i) => { const p = x.getParameters(), e = p.encodings?.[0]; if (!e) return; if (i === 0) e.maxBitrate = 32_000; else if (i === 1) { e.active = !low; e.maxBitrate = room.bits; e.scaleResolutionDownBy = room.smaller; e.maxFramerate = room.frames; } else { e.maxBitrate = Math.max(250_000, Math.round(1_500_000 / Math.max(1, all.length - 1))); e.maxFramerate = 12; } await x.setParameters(p).catch(() => {}); })); }
  }
  /** Who speaks now, for the frame around their picture. */
  private listen = () => {
    let news = false; for (const l of this.links.values()) { const r = l.pc.getReceivers()[0], loud = r?.getSynchronizationSources?.()[0]?.audioLevel ?? 0, on = loud > 0.015 || Date.now() - l.loud < 800; if (loud > 0.015) l.loud = Date.now(); if (on !== l.speaking) { l.speaking = on; news = true; } if (l.state === 'connecting' && Date.now() - l.since > 20_000) { l.state = 'lost'; news = true; } } if (news) this.tell();
  };

  // ---- Buttons -------------------------------------------------------------------------------------------------------------------------

  private voiceWish(): MediaTrackConstraints { return { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(remember('mic') ? { deviceId: { ideal: remember('mic') } } : {}) }; }
  private cameraWish(): MediaTrackConstraints { return { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 24, max: 30 }, ...(remember('cam') ? { deviceId: { ideal: remember('cam') } } : { facingMode: 'user' }) }; }
  private ask(what: MediaStreamConstraints) { if (!navigator.mediaDevices) return Promise.reject(new DOMException('', 'NotSupportedError')); return navigator.mediaDevices.getUserMedia(what); }
  private explain(e: unknown, what: 'mic' | 'cam') { const name = (e as DOMException)?.name; toast(name === 'NotAllowedError' ? (what === 'mic' ? t('The browser does not let Baobab use the microphone, so nobody can hear you. Allow it beside the address of this page.') : t('The browser does not let Baobab use the camera. Allow it beside the address of this page.')) : name === 'NotFoundError' ? (what === 'mic' ? t('No microphone was found. You can listen, but nobody can hear you.') : t('No camera was found.')) : what === 'mic' ? t('The microphone could not be started. Perhaps another program is using it.') : t('The camera could not be started. Perhaps another program is using it.'), { error: true }); }
  private async seen(s: MediaStream) { this.unseen(); this.raw = s; s.getVideoTracks()[0]!.onended = () => { if (this.raw === s) void this.setCam(false); }; await this.clothe(); }
  private unseen() { this.dressed?.end(); this.dressed = null; this.raw?.getTracks().forEach((x) => x.stop()); this.raw = null; this.camera = null; }
  /** Puts the chosen backdrop behind the person. When that fails the room is not shown: the camera goes off. */
  private async clothe() {
    const raw = this.raw; if (!raw) return; this.dressed?.end(); this.dressed = null; if (!this.behind) { this.camera = raw; return; } this.camera = null;
    const failed = () => { if (this.raw !== raw) return; this.unseen(); this.cam = false; this.refill(); this.done(); toast(t('The room behind you could not be hidden, so your camera is off. Choose “As it is” to show it.'), { error: true }); };
    try { const { dress } = await import('./backdrop.ts'); if (this.raw !== raw || !this.behind) return; const d = await dress(raw, this.behind, failed); if (this.raw !== raw || !this.behind) { d.end(); return; } this.dressed = d; this.camera = d.stream; } catch { failed(); }
  }
  async setBack(kind: Backdrop | '') { this.behind = kind; localStorage.setItem('baobab-call-back', kind); if (kind && this.dressed) await this.dressed.change(kind); else if (this.raw) { await this.clothe(); this.refill(); } this.tell(); }
  private refill() { for (const l of this.links.values()) this.work(l, () => this.fill(l)); void this.tune(); }
  private done() { this.say(); this.tell(); }
  async setMic(on: boolean) { if (on && !this.voice) { const turn = this.turn, s = await this.ask({ audio: this.voiceWish() }).catch((e) => { this.explain(e, 'mic'); return null; }); if (!s || turn !== this.turn) { s?.getTracks().forEach((x) => x.stop()); return; } this.voice = s.getAudioTracks()[0]!; this.refill(); } if (this.voice) this.voice.enabled = on; this.mic = on; this.done(); }
  async setCam(on: boolean) {
    if (on === this.cam) return; if (!on) this.unseen(); else { const turn = this.turn, s = await this.ask({ video: this.cameraWish() }).catch((e) => { this.explain(e, 'cam'); return null; }); if (!s || turn !== this.turn) { s?.getTracks().forEach((x) => x.stop()); return; } await this.seen(s); if (turn !== this.turn || this.raw !== s) return; }
    this.cam = on; this.refill(); this.done();
  }
  get canShare() { return typeof navigator.mediaDevices?.getDisplayMedia === 'function'; }
  async setScreen(on: boolean) {
    if (!on) { this.screen?.getTracks().forEach((x) => x.stop()); this.screen = null; } else { const turn = this.turn, s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 10, max: 15 } }, audio: false }).catch((e: DOMException) => { if (e.name !== 'NotAllowedError') toast(t('The screen could not be shared.'), { error: true }); return null; }); if (!s || turn !== this.turn) { s?.getTracks().forEach((x) => x.stop()); return; } const track = s.getVideoTracks()[0]!; track.contentHint = 'detail'; track.onended = () => { if (this.screen === s) void this.setScreen(false); }; this.screen = s; }
    this.refill(); this.done();
  }
  // ---- Recording -----------------------------------------------------------------------------------------------------------------------

  /** Who records this call, if anybody does. */
  get taper(): InCall | undefined { return this.call?.people.find((p) => p.rec); }
  setRec(on: boolean) { if (!on) { this.recorded(); this.done(); } else if (this.rec === 'no' && !this.taper) { this.rec = 'asked'; this.done(); } }
  /** The server has told everyone who is in the call. Only now does a recording begin here, and others see that one goes on. */
  private taped(c: Call) {
    const by = c.people.find((p) => p.rec), key = by ? `${c.id} ${by.id}` : ''; if (key !== this.warned) { this.warned = key; /* The large window says it by itself, all the time. */ if (by && by.id !== this.me && !this.big) toast(t('{name} is recording this call.', { name: by.name })); }
    if (this.rec === 'asked' && by) { if (by.id !== this.me) { this.rec = 'no'; this.done(); return; } this.rec = 'on'; const room = this.store.chat(c.chat), name = room ? this.store.nameOf(room) : ''; this.tape = import('./record.ts').then((m) => m.record(this.sources, () => this.setRec(false))); addEventListener('beforeunload', this.hold); this.titled = t('Call with {name}, {time}', { name, time: new Date().toLocaleString(language, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }); this.tape.catch((e) => { console.warn('Call:', e); if (this.rec === 'on') { this.rec = 'no'; this.tape = null; removeEventListener('beforeunload', this.hold); this.done(); toast(t('The recording could not be started.'), { error: true }); } }); }
    else if (this.rec === 'on' && !c.people.find((p) => p.id === this.me)?.rec) this.recorded();
  }
  private titled = ''; private hold = (e: BeforeUnloadEvent) => e.preventDefault();
  private sources = (): Source[] => [{ id: 'me', name: this.store.me.name, camera: this.camera, screen: this.screen, voice: this.voice, speaking: false }, ...this.others.map((p): Source => { const l = this.links.get(p.id), on = l?.state === 'on'; return { id: p.id, name: p.name, camera: on && p.cam && !this.low ? l.camera : null, screen: on && p.screen ? l.screen : null, voice: on ? l.pc.getReceivers()[0]?.track ?? null : null, speaking: !!l?.speaking && p.mic }; })];
  /** Ends the recording and puts it among the files of the person, from where it is uploaded, also after a break. */
  private recorded() {
    const tape = this.tape, name = this.titled; this.rec = 'no'; this.tape = null; if (!tape) return;
    void tape.then(async (r) => { const { blob, ending } = await r.stop(); if (!blob.size) throw new Error('empty'); const file = `${name.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 180)}.${ending}`; try { const { upload } = await import('../drive.ts'), [made] = await upload(this.store.me.id, [{ file: new File([blob], file, { type: blob.type }), path: [] }], null); toast(t('The recording is in your files. Only you can see it until you share it.'), { action: { label: t('Open'), run: () => { this.setBig(false); go(`/f/${made!.id}`); } } }); } catch { const { download } = await import('../ui/kit.tsx'); download(blob, file); toast(t('The recording was saved as a download.')); } }).catch((e) => { console.warn('Call:', e); toast(t('The recording could not be kept.'), { error: true }); }).finally(() => removeEventListener('beforeunload', this.hold));
  }
  setHand(on: boolean) { this.hand = on; this.done(); }
  setLow(on: boolean) { this.low = on; localStorage.setItem('baobab-call-low', on ? '1' : ''); this.done(); }
  setBig(on: boolean) { this.big = on; this.tell(); }
  /** Another microphone, camera or loudspeaker, remembered on this device. */
  async use(kind: 'mic' | 'cam' | 'speaker', device: string) {
    localStorage.setItem(`baobab-call-${kind}`, device); if (kind === 'speaker') { for (const l of this.links.values()) void (l.sound as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }).setSinkId?.(device).catch(() => {}); return; }
    if (kind === 'mic' && this.voice) { this.voice.stop(); this.voice = null; await this.setMic(this.mic); } if (kind === 'cam' && this.cam) { await this.setCam(false); await this.setCam(true); }
  }
  /** The screen of a phone does not switch off in the middle of a call. */
  private stayAwake = () => { if (this.state === 'in' && document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((x) => { if (this.state === 'in') this.awake = x; else void x.release(); }).catch(() => {}); };
}

/** Two soft notes, made on the device. A browser stays silent until the person has touched the page once. */
function tone(kind: 'in' | 'out'): () => void {
  let on: AudioContext; try { on = new AudioContext(); } catch { return () => {}; }
  const play = () => { const at = on.currentTime + 0.05, notes = kind === 'in' ? [[523, 0], [659, 0.22], [784, 0.44], [659, 0.66]] : [[440, 0], [440, 0.4]]; for (const [f, d] of notes) { const o = on.createOscillator(), g = on.createGain(); o.frequency.value = f!; g.gain.setValueAtTime(0, at + d!); g.gain.linearRampToValueAtTime(kind === 'in' ? 0.16 : 0.04, at + d! + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + d! + 0.35); o.connect(g).connect(on.destination); o.start(at + d!); o.stop(at + d! + 0.4); } };
  play(); const timer = setInterval(play, kind === 'in' ? 2400 : 3500); return () => { clearInterval(timer); void on.close().catch(() => {}); };
}
