import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const storeId = '1794899127687';
const screenshots = process.env.QA_SCREENSHOT_DIR;
const admin = { id: 'qa-owner', email: 'owner@example.com', role: 'Owner', environment: 'fixture', csrfToken: 'fixture-only' };
const store = { storeId, handle: 'fixture-store', scope: 'read_products', status: 'installed', installedAt: '2026-11-01T00:00:00Z', updatedAt: '2026-12-07T00:00:00Z', subscription: null, installations: [] };
const campaigns = Array.from({ length: 27 }, (_, index) => ({
  id: `campaign-${index + 1}`, name: `测试活动 ${String(index + 1).padStart(2, '0')}`,
  storeId, shopHandle: store.handle, status: ['draft', 'active', 'expired'][index % 3],
  platformDiscountState: index % 3 === 1 ? 'active' : null,
  revision: index + 1, startsAt: null, endsAt: index % 2 ? '2027-01-01T00:00:00Z' : null,
  updatedAt: '2026-12-07T00:00:00Z', pauseReason: null,
  scope: { kind: index % 2 ? 'collections' : 'products', productIds: ['product-1'], collectionIds: ['collection-1'], excludedProductIds: [] },
  tiers: [{ tierId: 'tier-1', quantity: 2, discountType: 'percentage', discountValue: 1000 }],
}));
let server;
let browser;
let origin;

before(async () => {
  server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  if (screenshots) await mkdir(screenshots, { recursive: true });
});

after(async () => { await browser?.close(); await server?.close(); });

async function fixture(options = {}) {
  const context = await browser.newContext({ viewport: options.viewport || { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  const consoleErrors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource: the server responded with a status of 503/.test(message.text())) consoleErrors.push(message.text()); });
  await page.route('**/admin-api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const respond = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname.endsWith('/feedback-notifications')) return respond({ data: { feedback: 0, comments: 0 } });
    if (url.pathname.endsWith('/auth/me')) return respond({ data: admin });
    if (url.pathname.endsWith(`/stores/${storeId}`)) return respond({ data: store });
    if (url.pathname.endsWith('/stores')) {
      if (options.storesResponse) return options.storesResponse({ url, respond });
      return respond({ data: { total: 2, items: [store, { ...store, storeId: '99', handle: 'other-fixture' }] } });
    }
    if (url.pathname.endsWith('/stores/99')) return respond({ data: { ...store, storeId: '99', handle: 'other-fixture' } });
    if (url.pathname.endsWith('/campaigns')) {
      requests.push(url);
      if (options.campaignResponse) return options.campaignResponse({ url, respond });
      const items = !url.searchParams.has('storeId') || url.searchParams.get('storeId') === storeId ? campaigns : [{ ...campaigns[0], id: 'other-campaign', name: '另一店铺的活动', storeId: '99' }];
      const sortBy = url.searchParams.get('sortBy');
      const sorted = sortBy ? [...items].sort((a, b) => (sortBy === 'revision' ? a.revision - b.revision : String(a[sortBy] || '').localeCompare(String(b[sortBy] || ''))) * (url.searchParams.get('sortDirection') === 'desc' ? -1 : 1)) : items;
      const offset = Number(url.searchParams.get('offset') || 0);
      const limit = Number(url.searchParams.get('limit') || 25);
      return respond({ data: { total: sorted.length, items: sorted.slice(offset, offset + limit) } });
    }
    if (url.pathname.includes('/campaigns/campaign-')) return respond({ data: { campaign: campaigns.find((item) => url.pathname.endsWith(`/${item.id}`)) } });
    return respond({ error: { code: 'UNEXPECTED_FIXTURE_REQUEST' } }, 500);
  });
  await page.goto(`${origin}${options.initialPath || `/stores/${storeId}?return=status%3Dinstalled`}`);
  await page.getByRole('heading', { name: options.initialPath?.startsWith('/campaigns') ? '活动与排障' : options.initialPath?.startsWith('/stores?') || options.initialPath === '/stores' ? 'Stores' : store.handle, exact: true }).waitFor();
  return { page, context, errors, consoleErrors, requests };
}

async function shot(page, name) {
  if (!screenshots) return;
  const screenshotPath = path.join(screenshots, `${name}.png`);
  if (name.includes('reference') && await access(screenshotPath).then(() => true, () => false)) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: screenshotPath, fullPage: true });
}

async function healthy({ page, errors, consoleErrors }) {
  assert.deepEqual(errors, []);
  assert.deepEqual(consoleErrors, []);
  assert.equal(await page.locator('vite-error-overlay').count(), 0);
  assert.ok(await page.title());
}

test('store detail lists every activity status and pages beyond the first 25 records', { timeout: 30000 }, async () => {
  const state = await fixture();
  const { page, context, requests } = state;
  try {
    await shot(page, 'store-detail-reference-1440');
    const section = page.getByRole('region', { name: '店铺活动' });
    await section.getByRole('cell', { name: '测试活动 01', exact: false }).waitFor({ timeout: 5000 });
    assert.equal(await section.locator('tbody tr').count(), 25);
    assert.match(await section.innerText(), /草稿/);
    assert.match(await section.innerText(), /生效/);
    assert.match(await section.innerText(), /已失效/);
    assert.match(await section.innerText(), /共 27 个活动/);
    assert.match(await section.innerText(), /开始时间/);
    assert.match(await section.innerText(), /结束时间/);
    assert.equal(await section.getByRole('button', { name: '上一页', exact: true }).isDisabled(), true);
    await shot(page, 'store-detail-list-1440');
    await section.getByRole('button', { name: '下一页', exact: true }).click();
    await section.getByRole('cell', { name: '测试活动 26', exact: false }).waitFor();
    assert.equal(await section.locator('tbody tr').count(), 2);
    assert.equal(await section.getByRole('button', { name: '下一页', exact: true }).isDisabled(), true);
    assert.equal(new URL(page.url()).searchParams.get('return'), 'status=installed');
    await shot(page, 'store-detail-last-page-1440');
    await section.getByRole('link', { name: '详情' }).first().click();
    assert.equal(new URL(page.url()).pathname, '/campaigns/campaign-26');
    assert.equal(new URL(page.url()).searchParams.get('storeId'), storeId);
    assert.equal(requests.every((url) => url.searchParams.get('storeId') === storeId && !url.searchParams.has('status')), true);
    await healthy(state);
  } finally { await context.close(); }
});

test('mobile shows labelled activity summaries without horizontal page overflow', { timeout: 30000 }, async () => {
  const state = await fixture({ viewport: { width: 390, height: 844 } });
  const { page, context } = state;
  try {
    const section = page.getByRole('region', { name: '店铺活动' });
    await section.locator('.mobile-record').first().waitFor({ timeout: 5000 });
    const record = section.locator('.mobile-record').first();
    assert.equal(await section.getByText('共 27 个活动 · 全部状态', { exact: true }).isVisible(), true);
    assert.match(await record.innerText(), /适用范围/);
    assert.match(await record.innerText(), /开始时间/);
    assert.match(await record.innerText(), /结束时间/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await shot(page, 'store-detail-list-390');
    await section.getByRole('button', { name: '下一页', exact: true }).click();
    await section.locator('.mobile-record').filter({ hasText: '测试活动 26' }).waitFor();
    assert.equal(await section.locator('.mobile-record').count(), 2);
    await shot(page, 'store-detail-last-page-390');
    await healthy(state);
  } finally { await context.close(); }
});

test('activity failures retry independently while store information stays visible', { timeout: 30000 }, async () => {
  let failed = true;
  const state = await fixture({ campaignResponse: ({ respond }) => failed
    ? respond({ error: { code: 'SOURCE_UNAVAILABLE' } }, 503)
    : respond({ data: { total: 0, items: [] } }) });
  const { page, context } = state;
  try {
    const section = page.getByRole('region', { name: '店铺活动' });
    await section.getByRole('alert').waitFor({ timeout: 5000 });
    assert.equal(await page.getByRole('heading', { name: '订阅信息', exact: true }).isVisible(), true);
    assert.equal(await page.getByRole('heading', { name: '店铺身份', exact: true }).isVisible(), true);
    await shot(page, 'store-detail-error-1440');
    failed = false;
    await section.getByRole('button', { name: '重试', exact: true }).click();
    await section.getByText('该店铺暂无活动', { exact: true }).waitFor();
    assert.match(await section.innerText(), /共 0 个活动/);
    assert.equal(await section.getByRole('alert').count(), 0);
    await healthy(state);
  } finally { await context.close(); }
});

test('changing stores discards a late response from the previous store', { timeout: 30000 }, async () => {
  let release;
  let holdResponse = false;
  const oldResponse = new Promise((resolve) => { release = resolve; });
  const state = await fixture({ campaignResponse: async ({ url, respond }) => {
    if (url.searchParams.get('storeId') === storeId) {
      if (holdResponse) await oldResponse;
      return respond({ data: { total: campaigns.length, items: campaigns.slice(0, 25) } });
    }
    return respond({ data: { total: 1, items: [{ ...campaigns[0], name: '另一店铺的活动', storeId: '99' }] } });
  } });
  const { page, context, requests } = state;
  try {
    const section = page.getByRole('region', { name: '店铺活动' });
    await section.getByRole('cell', { name: '测试活动 01', exact: false }).waitFor({ timeout: 5000 });
    holdResponse = true;
    await Promise.all([
      page.waitForRequest((request) => new URL(request.url()).pathname.endsWith('/campaigns')),
      section.getByRole('button', { name: '刷新', exact: true }).click(),
    ]);
    await page.getByRole('link', { name: '返回 Stores' }).click();
    await page.locator('tbody tr').filter({ hasText: 'other-fixture' }).getByRole('link', { name: '详情' }).click();
    await page.getByRole('heading', { name: 'other-fixture', exact: true }).waitFor();
    await section.getByRole('cell', { name: '另一店铺的活动', exact: false }).waitFor();
    await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).searchParams.get('storeId') === storeId),
      Promise.resolve().then(() => release()),
    ]);
    assert.equal(await section.getByText('测试活动 01', { exact: true }).count(), 0);
    assert.equal(requests.at(-1).searchParams.get('storeId'), '99');
    await healthy(state);
  } finally { release(); await context.close(); }
});

test('refreshing a shortened list recovers from an out-of-range page without losing return filters', { timeout: 30000 }, async () => {
  let rows = campaigns;
  const state = await fixture({ campaignResponse: ({ url, respond }) => {
    const offset = Number(url.searchParams.get('offset') || 0);
    return respond({ data: { total: rows.length, items: rows.slice(offset, offset + 25) } });
  } });
  const { page, context } = state;
  try {
    const section = page.getByRole('region', { name: '店铺活动' });
    await section.getByRole('cell', { name: '测试活动 01', exact: false }).waitFor();
    await section.getByRole('button', { name: '下一页', exact: true }).click();
    await section.getByRole('cell', { name: '测试活动 26', exact: false }).waitFor();
    rows = campaigns.slice(0, 1);
    await section.getByRole('button', { name: '刷新', exact: true }).click();
    await section.getByRole('cell', { name: '测试活动 01', exact: false }).waitFor();
    assert.equal(await section.locator('tbody tr').count(), 1);
    assert.match(await section.innerText(), /共 1 个活动/);
    assert.equal(new URL(page.url()).searchParams.has('campaignOffset'), false);
    assert.equal(new URL(page.url()).searchParams.get('return'), 'status=installed');
    await page.reload();
    await section.getByRole('cell', { name: '测试活动 01', exact: false }).waitFor();
    assert.equal(await section.getByRole('button', { name: '下一页', exact: true }).isDisabled(), true);
    await healthy(state);
  } finally { await context.close(); }
});

test('Stores column headers toggle sorting across pages and use the store ID label', { timeout: 30000 }, async () => {
  const rows = Array.from({ length: 27 }, (_, index) => ({ ...store, storeId: String(index + 1), handle: `shop-${String(27 - index).padStart(2, '0')}`, campaignCount: index === 0 ? 2 : index === 1 ? 10 : 0 }));
  const state = await fixture({ initialPath: '/stores?status=installed', storesResponse: ({ url, respond }) => {
    const sortBy = url.searchParams.get('sortBy');
    const sorted = [...rows].sort((a, b) => (sortBy === 'handle' ? a.handle.localeCompare(b.handle) : sortBy === 'campaignCount' ? a.campaignCount - b.campaignCount : Number(a.storeId) - Number(b.storeId)) * (url.searchParams.get('sortDirection') === 'desc' ? -1 : 1));
    const offset = Number(url.searchParams.get('offset') || 0);
    return respond({ data: { total: rows.length, items: sorted.slice(offset, offset + 25) } });
  } });
  const { page, context } = state;
  try {
    await page.locator('tbody tr').first().waitFor();
    await shot(page, 'stores-sort-reference-1440');
    assert.equal(await page.getByRole('columnheader', { name: '店铺 ID' }).count(), 1);
    assert.equal(await page.getByRole('columnheader', { name: '活动数量' }).count(), 1);
    assert.equal(await page.locator('thead button').count(), 10);
    await page.getByRole('button', { name: '下一页', exact: true }).click();
    await page.waitForURL(/offset=25/);
    await page.getByRole('button', { name: '店铺：升序排序', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('tbody tr td')?.textContent === 'shop-01');
    assert.equal(new URL(page.url()).searchParams.has('offset'), false);
    assert.equal(new URL(page.url()).searchParams.get('status'), 'installed');
    assert.equal(await page.locator('th[aria-sort="ascending"]').count(), 1);
    await page.getByRole('button', { name: '店铺：降序排序', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('tbody tr td')?.textContent === 'shop-27');
    await page.getByRole('button', { name: '活动数量：升序排序', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('tbody tr td:nth-child(3)')?.textContent === '0');
    await page.getByRole('button', { name: '活动数量：降序排序', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('tbody tr td:nth-child(3)')?.textContent === '10');
    await shot(page, 'stores-sorted-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.mobile-table-sort').getByRole('combobox').selectOption('storeId');
    await page.waitForURL(/sortBy=storeId/);
    await page.locator('.mobile-record').filter({ hasText: 'shop-27' }).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await shot(page, 'stores-sorted-390');
    await healthy(state);
  } finally { await context.close(); }
});

test('campaign headers sort activity names and numeric versions while retaining filters and pagination', { timeout: 30000 }, async () => {
  const state = await fixture({ initialPath: '/campaigns?storeId=1794899127687&status=active', campaignResponse: ({ url, respond }) => {
    const sorted = campaigns.map(row => ({ ...row, status: 'active', platformDiscountState: 'active' })).sort((a, b) => (url.searchParams.get('sortBy') === 'revision' ? a.revision - b.revision : a.name.localeCompare(b.name)) * (url.searchParams.get('sortDirection') === 'desc' ? -1 : 1));
    const offset = Number(url.searchParams.get('offset') || 0);
    return respond({ data: { total: sorted.length, items: sorted.slice(offset, offset + 25) } });
  } });
  const { page, context } = state;
  try {
    await page.locator('tbody tr').first().waitFor();
    await shot(page, 'campaigns-sort-reference-1440');
    assert.equal(await page.locator('thead button').count(), 8);
    await page.getByRole('button', { name: '活动：升序排序', exact: true }).click();
    await page.waitForURL(/sortBy=name/);
    await page.getByRole('button', { name: '活动：降序排序', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('tbody tr td')?.textContent.includes('测试活动 27'));
    await page.getByRole('button', { name: '版本：升序排序', exact: true }).click();
    await page.waitForURL(/sortBy=revision/);
    await page.getByRole('button', { name: '版本：降序排序', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('tbody tr')?.textContent.includes('r27'));
    await page.getByRole('button', { name: '下一页', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('tbody tr')?.textContent.includes('r2'));
    assert.equal(new URL(page.url()).searchParams.get('status'), 'active');
    assert.equal(new URL(page.url()).searchParams.get('storeId'), storeId);
    assert.equal(new URL(page.url()).searchParams.get('sortDirection'), 'desc');
    await shot(page, 'campaigns-sorted-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.mobile-table-sort').getByRole('combobox').selectOption('name');
    await page.waitForURL(/sortBy=name/);
    await page.getByRole('button', { name: '升序', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.mobile-record strong')?.textContent === '测试活动 27');
    assert.ok((await page.locator('.mobile-table-sort select').boundingBox()).height >= 36);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await shot(page, 'campaigns-sorted-390');
    await healthy(state);
  } finally { await context.close(); }
});
