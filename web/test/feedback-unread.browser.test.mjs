import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const root = fileURLToPath(new URL('../../', import.meta.url));
const screenshots = process.env.QA_SCREENSHOT_DIR;
let server, browser, origin;
before(async () => {
  server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  if (screenshots) await mkdir(screenshots, { recursive: true });
});
after(async () => { await browser?.close(); await server?.close(); });
async function shot(page, name) {
  if (!screenshots) return;
  const file = path.join(screenshots, name + '.png');
  if (name.includes('reference') && await access(file).then(() => true, () => false)) return;
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled' });
}
const base = { id: 'request-1', storeId: 'store-1', handle: 'fixture-shop', isAnonymous: false, title: '支持更多组合', excerpt: '建议内容', content: '建议内容', status: 'approved', displayStatus: 'approved', hiddenReason: null, voteCount: 0, commentCount: 1, createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', hasOfficialReply: false, hiddenAt: null, hiddenBy: null, statusHistory: [], replies: [] };
const comment = { id: 'comment-1', feedbackId: base.id, feedbackTitle: base.title, feedbackStatus: 'approved', storeId: 'store-1', authorHandle: 'fixture-shop', isAnonymous: false, content: '这是一条新评论', createdAt: base.createdAt, isDeleted: false, deletedAt: null, deletedBy: null, deletionReason: null };
async function fixture({ failDetail = false, failRead = false, concurrent = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage(); const errors = []; const posts = []; const deletions = [];
  page.on('pageerror', e => errors.push(e.message));
  let feedbackNew = true, commentNew = true, laterNew = false, deleted = false;
  await page.route('**/admin-api/v1/**', async route => {
    const url = new URL(route.request().url()); const p = url.pathname.replace('/admin-api/v1', '');
    const send = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(status === 200 ? { data } : { error: { code: 'SOURCE_UNAVAILABLE' } }) });
    if (p === '/auth/me') return send({ id: 'owner', email: 'owner@example.com', role: 'Owner', environment: 'fixture', csrfToken: 'fixture-only' });
    if (p === '/feedback-notifications') return send({ feedback: Number(feedbackNew), comments: Number(commentNew) + Number(laterNew) });
    if (p === '/feedback') return send({ items: [{ ...base, isNew: feedbackNew }], total: 1, offset: 0 });
    if (p === '/feedback-comments') return send({ items: [{ ...comment, isNew: commentNew && !deleted, isDeleted: deleted }], total: 1, offset: 0 });
    if (p === '/feedback/request-1/comments/comment-1' && route.request().method() === 'DELETE') {
      deletions.push(route.request().postDataJSON()); deleted = true; return send({ deleted: true });
    }
    if (p === '/feedback/request-1') return failDetail ? send(null, 503) : send({ ...base, isNew: feedbackNew, comments: [{ ...comment, isNew: commentNew }] });
    if (p === '/feedback/request-1/read') {
      posts.push(route.request().postDataJSON());
      if (failRead) return send(null, 503);
      feedbackNew = false; commentNew = false; laterNew = concurrent;
      return send({ read: true });
    }
    return send(null, 503);
  });
  await page.goto(origin + '/feedback'); await page.locator('tbody tr').waitFor();
  return { page, context, errors, posts, deletions, fixRead: () => { failRead = false; } };
}
test('list marks new items; successful preview persists read state and leaves concurrently arriving comments new', async () => {
  const { page, context, errors, posts } = await fixture();
  try {
    await shot(page, 'feedback-reference-1440');
    await page.locator('nav a[href="/feedback"].has-new').waitFor({ timeout: 2000 });
    assert.equal(await page.locator('tbody .new-marker').count(), 1);
    assert.equal(posts.length, 0);
    await shot(page, 'feedback-new-1440');
    await page.locator('tbody').getByRole('link', { name: '详情' }).click();
    await page.waitForFunction(() => !document.querySelector('nav a[href="/feedback"].has-new'));
    assert.deepEqual(posts, [{ commentIds: ['comment-1'] }]);
    assert.equal(await page.locator('nav a[href="/feedback-comments"].has-new').count(), 1);
    await page.getByRole('link', { name: '返回需求与建议' }).click();
    await page.locator('tbody tr').waitFor(); assert.equal(await page.locator('tbody .new-marker').count(), 0);
    await page.reload(); await page.locator('tbody tr').waitFor();
    assert.equal(await page.locator('tbody .new-marker').count(), 0);
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /评论管理/ }).click(); await page.locator('tbody tr').waitFor();
    await page.getByRole('heading', { name: '评论管理', exact: true }).waitFor();
    await page.locator('tbody').getByText(comment.content, { exact: true }).waitFor();
    await shot(page, 'comment-link-reference-1440');
    const commentLink = page.locator('tbody').getByRole('link', { name: comment.content, exact: true });
    assert.equal(await commentLink.count(), 1);
    const target = new URL(await commentLink.getAttribute('href'), origin);
    assert.equal(target.pathname, '/feedback/request-1');
    assert.equal(target.searchParams.get('from'), 'comments');
    await shot(page, 'comment-link-1440');
    await commentLink.click();
    await page.getByRole('heading', { name: base.title, exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/feedback/request-1');
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /评论管理/ }).click(); await page.locator('tbody tr').waitFor();
    await page.setViewportSize({ width: 390, height: 844 }); await page.getByRole('button', { name: '打开导航' }).click();
    await shot(page, 'comments-new-mobile-390');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []); assert.equal(await page.locator('vite-error-overlay').count(), 0); assert.ok(await page.title());
  } finally { await context.close(); }
});
test('failed preview does not clear unread state or issue acknowledgement', async () => {
  const { page, context, posts } = await fixture({ failDetail: true });
  try {
    await page.locator('tbody').getByRole('link', { name: '详情' }).click();
    await page.getByRole('alert').waitFor();
    assert.equal(posts.length, 0); assert.equal(await page.locator('nav a[href="/feedback"].has-new').count(), 1);
  } finally { await context.close(); }
});
test('failed read persistence retains markers and offers a retry', async () => {
  const { page, context, fixRead } = await fixture({ failRead: true });
  try {
    await page.locator('tbody').getByRole('link', { name: '详情' }).click();
    await page.getByRole('button', { name: '重试标记已读' }).waitFor();
    assert.equal(await page.locator('nav a[href="/feedback"].has-new').count(), 1);
    await shot(page, 'feedback-read-retry-1440'); fixRead();
    await page.getByRole('button', { name: '重试标记已读' }).click();
    await page.waitForFunction(() => !document.querySelector('nav a[href="/feedback"].has-new'));
  } finally { await context.close(); }
});

test('mobile comments expose new markers and clear both menus after previewing all new items', async () => {
  const { page, context } = await fixture({ concurrent: false });
  try {
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /评论管理/ }).click(); await page.locator('tbody tr').waitFor();
    await shot(page, 'comments-new-1440');
    assert.equal(await page.locator('tbody .new-marker').count(), 1);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.mobile-record .new-marker').waitFor({ timeout: 2000 });
    await shot(page, 'comments-records-390');
    await shot(page, 'comment-link-reference-390');
    const commentLink = page.locator('.mobile-record').getByRole('link', { name: comment.content, exact: true });
    assert.equal(await commentLink.count(), 1);
    await shot(page, 'comment-link-390');
    await commentLink.click();
    await page.getByRole('heading', { name: base.title, exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/feedback/request-1');
    await page.waitForFunction(() => document.querySelectorAll('nav .has-new').length === 0);
    await shot(page, 'feedback-preview-read-390');
  } finally { await context.close(); }
});

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`comment blank area opens details at ${viewport.width}px while delete stays independent`, async () => {
    const { page, context, errors, posts, deletions } = await fixture({ concurrent: false });
    try {
      await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /评论管理/ }).click();
      await page.getByRole('heading', { name: '评论管理', exact: true }).waitFor();
      await page.locator('tbody').getByText(comment.content, { exact: true }).waitFor();
      await page.setViewportSize(viewport);
      await shot(page, `comment-row-reference-${viewport.width}`);
      const record = viewport.width > 600 ? page.locator('tbody tr') : page.locator('.mobile-record');
      const blankArea = viewport.width > 600 ? record.locator('td').nth(1) : record;
      await blankArea.click({ position: { x: 8, y: 8 } });
      await page.waitForURL(/\/feedback\/request-1(?:\?|$)/, { timeout: 1500 });
      await page.getByRole('heading', { name: base.title, exact: true }).waitFor();
      await page.waitForFunction(() => document.querySelectorAll('nav .has-new').length === 0);
      assert.deepEqual(posts, [{ commentIds: ['comment-1'] }]);
      if (viewport.width < 600) await page.getByRole('button', { name: '打开导航' }).click();
      await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /评论管理/ }).click();
      await record.getByRole('link', { name: comment.content, exact: true }).waitFor();
      await shot(page, `comment-row-${viewport.width}`);
      page.once('dialog', dialog => dialog.accept());
      await record.getByRole('button', { name: '删除评论' }).click();
      await record.getByText('已删除', { exact: viewport.width > 600 }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/feedback-comments');
      assert.deepEqual(deletions, [{ reason: '开发者后台删除' }]);
      assert.deepEqual(errors, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    } finally { await context.close(); }
  });
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`suggestion blank area opens details and returns to its filtered list at ${viewport.width}px`, async () => {
    const { page, context, errors } = await fixture({ concurrent: false });
    const filters = new URLSearchParams({ status: 'approved', query: '组合', sort: 'votes', store: 'fixture-shop', offset: '25' });
    try {
      await page.goto(`${origin}/feedback?${filters}`);
      await page.locator('tbody').getByText(base.title, { exact: true }).waitFor();
      await page.setViewportSize(viewport);
      await shot(page, `suggestion-row-reference-${viewport.width}`);
      const record = viewport.width > 600 ? page.locator('tbody tr').locator('td').nth(1) : page.locator('.mobile-record');
      await record.click({ position: { x: 8, y: 8 } });
      await page.waitForURL(/\/feedback\/request-1(?:\?|$)/, { timeout: 1500 });
      await page.getByRole('heading', { name: base.title, exact: true }).waitFor();
      const back = page.getByRole('link', { name: '返回需求与建议', exact: true });
      assert.equal(new URL(await back.getAttribute('href'), origin).searchParams.toString(), filters.toString());
      await shot(page, `suggestion-detail-${viewport.width}`);
      await back.click(); await page.getByRole('heading', { name: '需求与建议', exact: true }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/feedback');
      assert.equal(new URL(page.url()).searchParams.toString(), filters.toString());
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });

  test(`return from comments preserves origin and filters after detail reload at ${viewport.width}px`, async () => {
    const { page, context, errors } = await fixture({ concurrent: false });
    const filters = new URLSearchParams({ query: '评论', store: 'fixture-shop', from: '2026-12-01', to: '2026-12-16', offset: '25' });
    try {
      for (const entry of ['row', 'body', 'source']) {
        await page.setViewportSize(viewport);
        await page.goto(`${origin}/feedback-comments?${filters}`);
        const record = viewport.width > 600 ? page.locator('tbody tr') : page.locator('.mobile-record');
        await record.getByText(comment.content, { exact: true }).waitFor();
        if (entry === 'row') {
          const blank = viewport.width > 600 ? record.locator('td').nth(1) : record;
          await blank.click({ position: { x: 8, y: 8 } });
        } else {
          await record.getByRole('link', { name: entry === 'body' ? comment.content : base.title, exact: true }).click();
        }
        await page.getByRole('heading', { name: base.title, exact: true }).waitFor();
        const back = page.getByRole('link', { name: '返回评论管理', exact: true });
        assert.equal(await back.count(), 1);
        assert.equal(new URL(page.url()).searchParams.get('from'), 'comments');
        if (entry === 'row') {
          await page.reload(); await page.getByRole('heading', { name: base.title, exact: true }).waitFor();
          await shot(page, `comment-return-${viewport.width}`);
        }
        const target = new URL(await back.getAttribute('href'), origin);
        assert.equal(target.pathname, '/feedback-comments');
        assert.equal(target.searchParams.toString(), filters.toString());
        await back.click(); await page.getByRole('heading', { name: '评论管理', exact: true }).waitFor();
        assert.equal(new URL(page.url()).pathname, '/feedback-comments');
        assert.equal(new URL(page.url()).searchParams.toString(), filters.toString());
      }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}
