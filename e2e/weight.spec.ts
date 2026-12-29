import { expect, test } from '@playwright/test';

/** Many people pay for each megabyte. What the first page fetches is weighed as it travels; whoever makes it heavier has to decide so here. */
test('the first page is light', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' }), page = await context.newPage(), parts: [number, string][] = [];
  page.on('requestfinished', async (r) => { parts.push([(await r.sizes()).responseBodySize, r.url()]); });
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible(); await page.waitForLoadState('networkidle');
  const all = parts.reduce((n, [x]) => n + x, 0); expect(parts.length).toBeGreaterThan(5); expect(all, parts.sort((a, b) => b[0] - a[0]).slice(0, 5).join('\n')).toBeLessThan(300_000); await context.close();
});
