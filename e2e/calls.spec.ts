import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test, type Browser, type Page } from '@playwright/test';

// The browser has an artificial microphone and camera, and says yes when it is asked for them.
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--auto-select-desktop-capture-source=Entire screen'] } });
/** The artificial microphones of one browser beep at the same moment, and echo cancelling then rightly removes the beep. So everybody hums a steady note instead. It travels like a real voice. */
const voice = () => { const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (what) => { const real = await ask(what); if (!what?.audio) return real; real.getTracks().forEach((x) => x.stop()); const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), out = c.createMediaStreamDestination(); o.frequency.value = 220; g.gain.value = 0.3; o.connect(g).connect(out); o.start(); return out.stream; }; };
async function person(browser: Browser, name: string, options: Parameters<Browser['newContext']>[0] = {}) {
  const context = await browser.newContext(options), page = await context.newPage(); await page.addInitScript(voice); const email = `${name.split(' ')[0]!.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.org`;
  await page.goto('/'); await page.getByRole('button', { name: 'Create an account' }).click(); await page.getByLabel('Your name').fill(name); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill('a long password 1'); await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Blank spreadsheet' })).toBeVisible(); return { page, email, context };
}
async function chat(page: Page, ...emails: string[]) { await page.goto('/teams'); await page.getByRole('button', { name: 'New', exact: true }).click(); await page.getByRole('menuitem', { name: 'Chat or group' }).click(); for (const e of emails) { await page.getByRole('textbox', { name: 'Who do you want' }).fill(e); await page.getByRole('list', { name: 'People' }).getByRole('button').first().click(); } await page.getByRole('button', { name: /^Start the/ }).click(); await expect(page.getByRole('textbox', { name: 'Write a message' })).toBeVisible(); }
/** Pictures really arrive: the film goes on. */
const moves = async (page: Page, label: string) => { const v = page.getByLabel(label, { exact: true }); await expect(v).toBeVisible(); const at = () => v.evaluate((e: HTMLVideoElement) => (e.videoWidth ? e.getVideoPlaybackQuality().totalVideoFrames : 0)); await expect.poll(at).toBeGreaterThan(0); const n = await at(); await expect.poll(at).toBeGreaterThan(n + 3); };
/** Sound really arrives. */
const heard = (page: Page, name: string) => expect(page.locator(`.tile[aria-label="${name}"][data-speaking]`)).toHaveCount(1, { timeout: 15_000 });

test('two people call each other: voice, cameras, a shared screen, and working on a document meanwhile', async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng')]); await chat(a.page, b.email);
  await a.page.getByRole('button', { name: 'Call with camera' }).click(); await expect(a.page.getByText('Calling…')).toBeVisible(); const ring = b.page.getByRole('alertdialog', { name: 'Ama Mensah is calling' }); await ring.getByRole('button', { name: 'With camera' }).click(); await expect(ring).toHaveCount(0);
  await Promise.all([moves(a.page, 'Camera of Kofi Boateng'), moves(b.page, 'Camera of Ama Mensah'), heard(a.page, 'Kofi Boateng'), heard(b.page, 'Ama Mensah')]);
  await b.page.getByRole('button', { name: 'Microphone', exact: true }).click(); await expect(a.page.getByRole('listitem', { name: 'Kofi Boateng' }).getByLabel('Microphone off')).toBeVisible(); await b.page.getByRole('button', { name: 'Camera', exact: true }).click(); await expect(a.page.getByLabel('Camera of Kofi Boateng')).toHaveCount(0);
  await b.page.getByRole('button', { name: 'Show my screen' }).click(); await moves(a.page, 'Screen of Kofi Boateng'); await expect(b.page.getByText('Everyone in this call sees your screen.')).toBeVisible();
  // Small, while writing a letter.
  await a.page.getByRole('button', { name: 'Make small, and go on working' }).click(); await a.page.getByRole('button', { name: 'Home', exact: true }).click(); await a.page.getByRole('button', { name: 'Blank document' }).click(); await a.page.getByRole('textbox', { name: 'Document text' }).pressSequentially('We talk and write.'); await moves(a.page, 'Screen of Kofi Boateng');
  await b.page.getByRole('button', { name: 'Stop', exact: true }).click(); await expect(a.page.getByLabel('Screen of Kofi Boateng')).toHaveCount(0); await a.page.getByRole('button', { name: 'Leave the call' }).click(); await expect(b.page.getByText('The call has ended.')).toBeVisible(); await expect(b.page.getByRole('dialog', { name: /^Call/ })).toHaveCount(0);
  await b.page.goto('/teams'); await expect(b.page.getByRole('link', { name: /Ama Mensah started a call\. It lasted 0:/ })).toBeVisible(); await a.context.close(); await b.context.close();
});

test('a call goes on after a break of the connection, saves data when asked, and lets others join later', async ({ browser }) => {
  const [a, b, c] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng'), person(browser, 'Esi Owusu')]); await chat(a.page, b.email, c.email);
  await a.page.getByRole('button', { name: 'Call with camera' }).click(); await b.page.getByRole('alertdialog').getByRole('button', { name: 'Answer' }).click(); await c.page.getByRole('alertdialog').getByRole('button', { name: 'Not now' }).click(); await expect(c.page.getByRole('alertdialog')).toHaveCount(0); await moves(b.page, 'Camera of Ama Mensah');
  await b.context.setOffline(true); await b.page.waitForTimeout(1200); await b.context.setOffline(false); await moves(b.page, 'Camera of Ama Mensah'); await expect(a.page.getByRole('listitem', { name: 'Kofi Boateng' })).toHaveCount(1); await heard(a.page, 'Kofi Boateng');
  // Kofi saves data: Ama's camera is no longer sent to him.
  await b.page.getByRole('button', { name: 'Devices and data' }).click(); await b.page.getByLabel('Only voices').check(); await expect(b.page.getByLabel('Camera of Ama Mensah')).toHaveCount(0); await b.page.getByLabel('Only voices').uncheck(); await moves(b.page, 'Camera of Ama Mensah');
  // Esi comes later after all, leaves, and is not called again.
  await c.page.goto('/teams'); await c.page.getByRole('link', { name: /A call is going on/ }).click(); await c.page.getByRole('button', { name: 'Join', exact: true }).click(); await Promise.all([moves(c.page, 'Camera of Ama Mensah'), heard(c.page, 'Kofi Boateng'), heard(a.page, 'Esi Owusu')]); await expect(a.page.getByRole('dialog').getByText('3 people')).toBeVisible();
  await c.page.reload(); await expect(a.page.getByRole('dialog').getByText('2 people')).toBeVisible(); await expect(c.page.getByText('A call is going on').first()).toBeVisible(); await expect(c.page.getByRole('alertdialog')).toHaveCount(0); await Promise.all([a, b, c].map((x) => x.context.close()));
});

test('saying no, and nobody there', async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng')]); await chat(a.page, b.email); await a.page.getByRole('button', { name: 'Call', exact: true }).click(); await b.page.getByRole('alertdialog').getByRole('button', { name: 'Not now' }).click();
  await expect(a.page.getByText('Kofi Boateng cannot talk now.')).toBeVisible(); await expect(a.page.locator('.event', { hasText: 'You called. Nobody answered.' })).toBeVisible(); await a.context.close(); await b.context.close();
});

const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 360, height: 700 }]] as const) test(`accessibility rules in calls: ${name}`, async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah', { viewport, reducedMotion: 'reduce' }), person(browser, 'Kofi Boateng')]), p = a.page;
  const scan = async (screen: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/call-${name}-${screen}.png` }); await p.evaluate(axe); expect(await p.evaluate(async () => (await (window as unknown as { axe: { run(d: Document, o: object): Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], rules: { 'video-caption': { enabled: false } } })).violations
    // The initials on the account button are a picture hidden from screen readers; this experimental rule reads them as the button's words.
    .map((v) => ({ ...v, nodes: v.nodes.filter((n) => !(v.id === 'label-content-name-mismatch' && document.querySelector(`${n.target.join(' ')} > .avatar[aria-hidden]`))) })).filter((v) => v.nodes.length).map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)), screen).toEqual([]); expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), screen).toBe(true); };
  await chat(b.page, a.email); await b.page.getByRole('button', { name: 'Call with camera' }).click(); await expect(p.getByRole('alertdialog')).toBeVisible(); await scan('ringing'); await p.getByRole('alertdialog').getByRole('button', { name: 'Answer' }).click(); await moves(p, 'Camera of Kofi Boateng'); await scan('large');
  // One row of buttons, also on a small phone.
  expect(await p.locator('.call-buttons > *').evaluateAll((all) => new Set(all.map((e) => Math.round(e.getBoundingClientRect().bottom))).size)).toBe(1);
  await p.getByRole('button', { name: 'Devices and data' }).click(); await expect(p.getByLabel('Only voices')).toBeInViewport({ ratio: 1 }); await scan('devices'); await p.keyboard.press('Escape'); await b.page.getByRole('button', { name: 'Show my screen' }).click(); await moves(p, 'Screen of Kofi Boateng'); await scan('screen'); await p.getByRole('button', { name: 'Make small, and go on working' }).click(); await scan('small'); await a.context.close(); await b.context.close();
});

test('a status follows calls and the calendar by itself, and stops when asked', async ({ browser }) => {
  const [a, b, c] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng'), person(browser, 'Esi Owusu')]); await chat(c.page, a.email); await chat(a.page, b.email); const bar = c.page.locator('.talk-bar'); await expect(bar.getByText('Online', { exact: true })).toBeVisible();
  await expect(a.page.locator('.talk-bar').getByRole('heading', { name: 'Kofi Boateng' })).toBeVisible(); await a.page.getByRole('button', { name: 'Call', exact: true }).click(); await b.page.getByRole('alertdialog').getByRole('button', { name: 'Answer' }).click(); await expect(bar.getByText('In a call', { exact: true })).toBeVisible(); await expect(c.page.getByRole('link', { name: /Ama Mensah/ }).getByRole('img', { name: 'In a call' })).toBeVisible();
  await a.page.getByRole('button', { name: 'Leave the call' }).click(); await expect(bar.getByText('Online', { exact: true })).toBeVisible();
  // An event that goes on now, for somebody of the same team.
  await a.page.evaluate(async (email) => { const send = async (method: string, path: string, body?: object) => { const r = await fetch(`/api${path}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }); if (!r.ok) throw new Error(await r.text()); return r.json(); }, at = (ms: number) => new Date(Date.now() + ms).toISOString().slice(0, 16), own = (await send('GET', '/calendars')).calendars[0].id;
    await send('PUT', `/teams/${crypto.randomUUID()}`, { name: 'Farm', people: [email] }); await send('PUT', '/calendars/busy', { on: true }); await send('PUT', `/calendars/${own}/events/${crypto.randomUUID()}`, { title: 'Secret', place: '', notes: '', allDay: false, start: at(-3_600_000), end: at(3_600_000), zone: 'UTC', rule: null, changes: {}, remind: [], busy: true, chat: null }); }, c.email);
  await expect(a.page.getByRole('button', { name: 'My status: In an event' })).toBeVisible(); await c.page.reload(); await expect(bar.getByText(/^In an event until \d/)).toBeVisible(); if (process.env.SHOTS) await c.page.screenshot({ path: `${process.env.SHOTS}/doing1.png` });
  await a.page.getByRole('button', { name: 'My status: In an event' }).click(); const follow = a.page.getByRole('checkbox', { name: /Follow my calls and my calendar/ }); await expect(follow).toBeChecked(); if (process.env.SHOTS) await a.page.screenshot({ path: `${process.env.SHOTS}/doing2.png` }); await follow.uncheck(); await expect(a.page.getByRole('button', { name: 'My status: Free to talk' })).toBeVisible(); await c.page.reload(); await expect(bar.getByText('Online', { exact: true })).toBeVisible();
  await Promise.all([a, b, c].map((x) => x.context.close()));
});
