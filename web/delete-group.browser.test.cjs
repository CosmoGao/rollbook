const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { installBundle } = require('./browser.bundle.cjs');

const app = { id: 'service:example', name: '示例应用', type: 'service', status: '停用', rev: 3, fields: {} };
const items = [
  app,
  { id: 'endpoint:web', name: 'Web', type: 'endpoint', parent_id: app.id, status: '停用' },
  { id: 'port:ssh', name: 'SSH', type: 'port', parent_id: app.id, status: '停用' },
];
for (const owner of items.slice()) {
  for (let i = 0; i < 2; i++) {
    items.push({
      id: 'note:' + String(items.length).repeat(32),
      name: '运维笔记',
      type: 'note',
      parent_id: owner.id,
      created_at: '2026-01-15T06:00:00Z',
    });
  }
}

async function open(page, state) {
  page.setDefaultTimeout(5000);
  await installBundle(page);
  await page.route('http://rollbook.test/assets/services', (route) =>
    route.fulfill({ path: path.join(__dirname, 'dist/index.html'), contentType: 'text/html' })
  );
  await page.route('http://rollbook.test/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = decodeURIComponent(url.pathname);
    const reply = (json, status = 200) => route.fulfill({ json, status });
    if (req.method() !== 'GET') state.calls.push([p, req.postDataJSON()]);
    if (p === '/api/auth/session') return reply({ login: 'demo' });
    if (p === '/api/config') return reply({ http_risk: false });
    if (p === '/api/version') return reply({ version: 'dev' });
    if (p === '/api/browse')
      return reply(url.searchParams.get('type') === 'service' && !state.done ? [app] : []);
    if (p.endsWith('/detail')) return reply({ object: app, notes: [], referenced_by: [] });
    if (p === '/api/assets/' + app.id) return reply(app);
    if (p.endsWith('/topology')) return reply({ nodes: [], edges: [] });
    if (p === '/api/services/' + app.id)
      return reply({ service: app, ports: [], endpoints: [], dependencies: [] });
    if (p === '/api/changes/delete-preview') {
      if (state.denied) return reply({ message: 'Forbidden' }, 403);
      if (state.blocked)
        return reply({ items, blockers: [{ type: 'endpoint', id: 'endpoint:other', name: '外部入口' }] });
      return reply({ items: state.items || items, blockers: [], snapshot: 'example-plan' });
    }
    if (p === '/api/changes/delete-confirm') {
      if (state.conflict) return reply({ message: 'Revision conflict' }, 409);
      if (state.wait) await state.wait;
      state.done = true;
      return reply({ deleted: (state.items || items).length });
    }
    return reply([]);
  });
  await page.goto('http://rollbook.test/assets/services');
  await page.locator('.card', { hasText: app.name }).press('Enter');
  await page.locator('.detail-more-trigger').press('Enter');
  await page.getByRole('menuitem').last().press('Enter');
  await page.locator('.delete-group input').fill('已迁移');
}

test('删除服务需确认最新范围，拦截共享引用，冲突后保留原因', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: 'zh-CN' });
    const state = { calls: [], blocked: true, denied: true };
    await open(page, state);
    const dialog = page.getByRole('dialog');
    const button = (name) => dialog.getByRole('button', { name });
    const review = () => button('预览删除范围').click();
    await review();
    await dialog.getByText(/无权执行/).waitFor();
    state.denied = false;
    await review();
    await dialog.getByText(/endpoint:other/).waitFor();
    const confirm = button('永久删除 9 条');
    assert.ok(await confirm.isDisabled());
    assert.equal(state.calls.length, 2);
    state.blocked = false;
    await button('返回修改原因').click();
    await review();
    await dialog.getByText(/含 6 条笔记/).waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent === '取消');
    assert.equal(await dialog.locator('details').count(), 3);
    await dialog.locator('summary').first().press('Enter');
    await dialog.getByText(items[3].id).waitFor();
    state.conflict = true;
    await confirm.click();
    await dialog.getByText(/关联记录已变化/).waitFor();
    assert.equal(await dialog.locator('input').inputValue(), '已迁移');
    assert.equal(await confirm.count(), 0);
    state.conflict = false;
    await review();
    await confirm.press('Enter');
    await dialog.waitFor({ state: 'detached' });
    await page.getByText('已删除 9 条记录').waitFor();
    assert.deepEqual(state.calls.slice(-2), [
      ['/api/changes/delete-preview', { id: app.id, rev: 3 }],
      ['/api/changes/delete-confirm', { id: app.id, rev: 3, snapshot: 'example-plan', reason: '已迁移' }],
    ]);
    assert.equal(state.calls.length, 6);
  } finally {
    await browser.close();
  }
});

test('原地双击预览只读取清单，另点永久删除才提交一次', async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, height] of [
      [640, 360],
      [320, 240],
      [390, 320],
      [1280, 320],
      [1440, 900],
    ]) {
      const page = await browser.newPage({ locale: 'zh-CN', viewport: { width, height } });
      const state = { calls: [] };
      await open(page, state);
      const preview = page.getByRole('button', { name: '预览删除范围' });
      const confirm = page.getByRole('button', { name: '永久删除 9 条' });
      const before = await preview.boundingBox();
      const cancel = await page.getByRole('dialog').getByRole('button', { name: '取消' }).boundingBox();
      await preview.dblclick({ delay: 120 });
      await confirm.waitFor();
      const after = await confirm.boundingBox();
      assert.ok(
        before.x + before.width <= after.x && after.x + after.width <= cancel.x,
        JSON.stringify({ width, height, before, after, cancel })
      );
      // 即使连击的第二次点击落到危险按钮上，也必须等待独立确认。
      await confirm.dispatchEvent('click', { detail: 2 });
      assert.deepEqual(state.calls.map(([path]) => path), ['/api/changes/delete-preview']);
      await confirm.click();
      await page.getByText('已删除 9 条记录').waitFor();
      assert.deepEqual(state.calls.map(([path]) => path), [
        '/api/changes/delete-preview',
        '/api/changes/delete-confirm',
      ]);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('删除预览在浅深主题与窄屏可操作，取消不写入', async () => {
  const browser = await chromium.launch();
  try {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ locale: 'zh-CN', reducedMotion: 'reduce' });
      await page.addInitScript((theme) => localStorage.setItem('rollbook.theme', theme), theme);
      const state = { calls: [] };
      await open(page, state);
      await page.locator('.delete-group input').press('Enter');
      const confirm = page.getByRole('button', { name: '永久删除 9 条' });
      const title = page.getByRole('dialog').locator('h2');
      await confirm.waitFor();
      for (const [width, height] of [
        [1440, 900],
        [1024, 768],
        [768, 1024],
        [390, 844],
        [320, 640],
        [720, 450],
        [640, 360],
        [320, 240],
      ]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        );
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
        const box = await confirm.boundingBox();
        assert.ok(
          box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height,
          JSON.stringify(box)
        );
        assert.ok(box.height >= (width < 768 ? 44 : 36));
        assert.ok(
          await title.evaluate((el) => el.clientHeight >= parseFloat(getComputedStyle(el).lineHeight)),
          `${theme} ${width}x${height} 标题不足一行`
        );
        assert.ok(
          await page.locator('.delete-content').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
        );
        if (process.env.ROLLBOOK_SCREENSHOT_DIR) {
          await page.screenshot({
            path: path.join(process.env.ROLLBOOK_SCREENSHOT_DIR, `delete-${theme}-${width}x${height}.png`),
          });
        }
      }
      const titleBox = await title.boundingBox();
      const confirmBox = await confirm.boundingBox();
      await page.locator('summary').last().click();
      const scrolled = await page.locator('.delete-content').evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop;
      });
      assert.ok(scrolled > 0);
      assert.deepEqual(await title.boundingBox(), titleBox);
      assert.deepEqual(await confirm.boundingBox(), confirmBox);
      assert.ok(await page.locator('.delete-content').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.activeElement?.classList.contains('detail-more-trigger'));
      assert.equal(state.calls.length, 1);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('single service deletion waits for the response and ignores repeated submissions', async () => {
  const browser = await chromium.launch();
  const { promise, resolve } = Promise.withResolvers();
  try {
    const page = await browser.newPage({
      locale: 'en-US',
      viewport: { width: 320, height: 640 },
      hasTouch: true,
    });
    const state = { calls: [], items: [app], wait: promise };
    await open(page, state);
    assert.equal(await page.getByRole('dialog').locator('h2').textContent(), 'Delete ' + app.name);
    const input = page.locator('.delete-group input');
    await input.fill('   ');
    await input.press('Enter');
    assert.equal(state.calls.length, 0);
    await input.fill('Moved');
    await page.getByRole('button', { name: 'Preview deletion' }).click();
    const confirm = page.getByRole('button', { name: 'Permanently delete 1' });
    await confirm.click();
    assert.ok(await confirm.isDisabled());
    await confirm.evaluate((button) => button.click());
    await page.keyboard.press('Escape');
    assert.ok(await page.getByRole('dialog').isVisible());
    resolve();
    await page.getByText('Deleted 1 record').waitFor();
    assert.equal(state.calls.length, 2);
  } finally {
    resolve();
    await browser.close();
  }
});
