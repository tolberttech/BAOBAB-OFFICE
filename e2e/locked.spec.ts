import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { importDocx } from '../packages/docs/src/docx/index.ts';
import { plainText } from '../packages/docs/src/index.ts';
import { isLocked, unlock } from '../packages/docs/src/locked.ts';

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
async function register(page: Page) { await page.goto('/'); await page.getByRole('button', { name: 'Create an account' }).click(); await page.getByLabel('Your name').fill('Ama Mensah'); await page.getByLabel('Email').fill(`ama-${crypto.randomUUID().slice(0, 8)}@example.org`); await page.getByLabel('Password').fill('a long password 1'); await page.getByRole('button', { name: 'Create account' }).click(); await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible(); }
async function saveLocked(page: Page, password: string) {
  await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: 'Locked with a password…' }).click(); const box = page.getByRole('dialog'); await box.getByLabel('Password', { exact: true }).fill(password); await box.getByLabel('The same password again').fill(password);
  const [file] = await Promise.all([page.waitForEvent('download'), box.getByRole('button', { name: 'Save the file' }).click()]); await expect(box).toHaveCount(0); return { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile(await file.path())) };
}
async function openFile(page: Page, name: string, bytes: Uint8Array) { await page.goto('/'); const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await chooser.setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) }); }

test('a document is saved with a password, and opens only with it', async ({ page }) => {
  const sent: string[] = []; page.on('request', (r) => { sent.push(`${r.url()} ${r.postData() ?? ''}`); });
  await register(page); await page.getByRole('button', { name: 'Blank document' }).click(); const text = page.getByRole('textbox', { name: 'Document text' }); await text.click(); await page.keyboard.type('Only for Ama'); await expect(text).toContainText('Only for Ama');
  // Two that differ are not taken.
  await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: 'Locked with a password…' }).click(); const box = page.getByRole('dialog'); await box.getByLabel('Password', { exact: true }).fill('Sésame ₦1'); await box.getByLabel('The same password again').fill('Sesame'); await box.getByRole('button', { name: 'Save the file' }).click(); await expect(box.getByText('The two are not the same.')).toBeVisible(); await shot(page, 'lock'); await box.getByRole('button', { name: 'Cancel' }).click(); await expect(box).toHaveCount(0);
  const { name, bytes } = await saveLocked(page, 'Sésame ₦1'); expect(name).toMatch(/\.docx$/); expect(isLocked(bytes)).toBe(true); expect(plainText((await importDocx(await unlock(bytes, 'Sésame ₦1'), name)).doc)).toContain('Only for Ama');
  await openFile(page, name, bytes); await expect(box.getByRole('heading', { name: 'This file is locked with a password' })).toBeVisible(); await box.getByLabel('Password of the file').fill('sesame'); await page.keyboard.press('Enter'); await expect(box.getByText('This password is not right.')).toBeVisible(); await shot(page, 'unlock'); await box.getByLabel('Password of the file').fill('Sésame ₦1'); await page.keyboard.press('Enter');
  await expect(text).toContainText('Only for Ama'); await expect(page.getByText('Here it opens without one')).toBeVisible(); await shot(page, 'unlocked'); expect(sent.some((s) => s.includes('same ₦1') || s.includes(encodeURIComponent('Sésame ₦1')))).toBe(false);
});
test('a spreadsheet and a presentation with a password, and giving up leaves nothing behind', async ({ page }) => {
  await register(page); for (const [kind, end, path] of [['Blank spreadsheet', 'xlsx', 's'], ['Blank presentation', 'pptx', 'p']] as const) {
    await page.goto('/'); await page.getByRole('button', { name: kind }).click(); await expect(page).toHaveURL(new RegExp(`/${path}/`)); const { name, bytes } = await saveLocked(page, 'geheim'); expect(name.endsWith(`.${end}`)).toBe(true); expect(isLocked(bytes)).toBe(true);
    await openFile(page, name, bytes); const box = page.getByRole('dialog'); await box.getByRole('button', { name: 'Cancel' }).click(); await expect(box).toHaveCount(0); await expect(page.locator('.toast')).toHaveCount(0); await expect(page).toHaveURL(/\/$/);
    await openFile(page, name, bytes); await box.getByLabel('Password of the file').fill('geheim'); await box.getByRole('button', { name: 'Open', exact: true }).click(); await expect(page).toHaveURL(new RegExp(`/${path}/`)); await expect(page.getByText('Here it opens without one')).toBeVisible();
  }
});
