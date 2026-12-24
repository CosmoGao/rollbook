const { test } = require('node:test');
const assert = require('node:assert/strict');
const withService = require('./real-service.cjs');

// 以主滚动区的可用宽度为准，排除滚动条槽。只比较兄弟元素会漏掉整页一起偏移。
async function checkColumn(page, selectors) {
  const { left, right, overflow, boxes } = await page.locator('main.content').evaluate((main, selectors) => {
    const css = getComputedStyle(main);
    const width = Math.min(
      parseFloat(css.getPropertyValue('--content-max')),
      main.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
    );
    const left = main.getBoundingClientRect().left + (main.clientWidth - width) / 2;
    const boxes = selectors.map((selector) => {
      const box = main.querySelector(selector)?.getBoundingClientRect();
      if (!box) throw new Error('Missing ' + selector);
      return { selector, left: box.left, right: box.right };
    });
    return { left, right: left + width, overflow: main.scrollWidth - main.clientWidth, boxes };
  }, selectors);
  assert.equal(overflow, 0, page.url());
  for (const box of boxes) {
    assert.ok(Math.abs(box.left - left) < 1, `${box.selector} left ${box.left}, expected ${left}`);
    if (box.selector === '.search-box') {
      assert.ok(box.right <= right + 1);
    } else {
      assert.ok(Math.abs(box.right - right) < 1, `${box.selector} right ${box.right}, expected ${right}`);
    }
  }
}

async function seedAssets(page, base, headers) {
  const name = 'EdgeNode'.repeat(10);
  for (const object of [
    { id: 'location:lab', type: 'location', name: 'SiteNorth'.repeat(8), fields: { kind: '站点' } },
    {
      id: 'host:router',
      type: 'host',
      name,
      fields: { kind: '网络设备', location_id: 'location:lab', model: 'AX6000'.repeat(12) },
    },
  ]) {
    const res = await page.request.post(base + '/api/assets', {
      headers,
      data: { base_rev: 0, reason: '布局回归', object },
    });
    assert.equal(res.status(), 200, await res.text());
  }
  return name;
}

test('资产卡片和 Agent 指南保留读屏内容，主栏到底后整页不能继续滚动', () =>
  withService(process.env.ROLLBOOK_LAYOUT_SHOTS, async ({ page, base, headers, button, shot }) => {
    await seedAssets(page, base, headers);
    await page.goto(base + '/healthz');
    await page.evaluate(() => localStorage.setItem('rollbook.language', 'zh-CN'));
    for (const [route, width, height] of [
      ['/assets/hosts', 320, 225], ['/assets/hosts', 320, 640],
      ['/agent', 390, 844], ['/agent', 1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(base + route);
      if (route === '/agent') {
        await page.locator('.agent-tab-panel').waitFor();
        assert.equal(await page.locator('.agent-guide').getByRole('status').count(), 1);
      } else {
        await button('列表').press('Enter');
        await page.locator('tr.card').first().waitFor();
        assert.ok(await page.getByRole('columnheader').count() > 0);
      }
      const scroll = await page.locator('main.content').evaluate((main) => {
        main.scrollTop = main.scrollHeight;
        // 直接尝试滚动外层，避免依赖滚轮事件的异步合成时机。
        window.scrollTo(0, document.documentElement.scrollHeight);
        return {
          scrolled: main.scrollTop > 0,
          outer: window.scrollY,
          header: document.querySelector('header.topbar').getBoundingClientRect().top,
          sidebar: document.querySelector('.sidebar').getBoundingClientRect().top,
        };
      });
      const key = route.slice(1).replace('/', '-') + '-' + width + 'x' + height;
      await shot(key);
      assert.deepEqual(scroll, { scrolled: true, outer: 0, header: 0, sidebar: 0 }, key);
    }
  }));

test('平板和矮视口的资产页按 End 后末项标签和键盘焦点完整可见', () =>
  withService(process.env.ROLLBOOK_LAYOUT_SHOTS, async ({ page, base, shot }) => {
    await page.goto(base + '/healthz');
    for (const [lang, width, height, theme] of [
      ['en', 768, 1024, 'light'], ['en', 768, 1024, 'dark'],
      ['zh-CN', 320, 225, 'light'], ['zh-CN', 320, 225, 'dark'],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(({ lang, theme }) => {
        localStorage.setItem('rollbook.language', lang);
        localStorage.setItem('rollbook.theme', theme);
      }, { lang, theme });
      await page.goto(base + '/assets/hosts');
      await page.locator('.asset-type-bar .tab-count').nth(3).waitFor();
      await page.getByRole('tab', { selected: true }).press('End');
      await page.locator('.parts-list').waitFor();
      const tab = page.getByRole('tab', { name: lang === 'en' ? 'Hardware parts' : '硬件配件', selected: true });
      const key = 'asset-end-' + width + 'x' + height + '-' + theme;
      await shot(key);
      const visibility = await tab.evaluate((el) => {
        const tabs = el.closest('[role=tablist]');
        const area = tabs.getBoundingClientRect();
        const main = el.closest('main').getBoundingClientRect();
        const button = el.getBoundingClientRect();
        const label = el.querySelector('span').getBoundingClientRect();
        const css = getComputedStyle(el);
        const focusExtent = parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
        const select = document.querySelector('.asset-type-select').getBoundingClientRect();
        return {
          focused: el.matches(':focus-visible') && focusExtent > 0,
          labelFits: label.left >= area.left && label.right <= area.right,
          inView: button.top - focusExtent >= main.top && button.bottom + focusExtent <= main.bottom,
          outlineFits: getComputedStyle(tabs).overflow === 'visible' || (
            button.left - focusExtent >= area.left && button.right + focusExtent <= area.right
            && button.top - focusExtent >= area.top && button.bottom + focusExtent <= area.bottom
          ),
          clearOfSelect: button.right + focusExtent <= select.left || button.bottom + focusExtent <= select.top,
        };
      });
      assert.deepEqual(visibility, {
        focused: true, labelFits: true, inView: true, outlineFits: true, clearOfSelect: true,
      }, key);
    }
  }));

test('宽屏资产、待处理、审计与搜索共用内容边界，窄屏长名称不溢出', () =>
  withService(process.env.ROLLBOOK_LAYOUT_SHOTS, async ({ page, base, headers, button, shot }) => {
    const name = await seedAssets(page, base, headers);
    await page.goto(base + '/healthz');
    for (const [theme, lang] of [['light', 'zh-CN'], ['dark', 'en']]) {
      await page.evaluate(({ theme, lang }) => {
        localStorage.setItem('rollbook.theme', theme);
        localStorage.setItem('rollbook.language', lang);
      }, { theme, lang });
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(base + '/');
      await page.locator('.overview-site-name').waitFor();
      await checkColumn(page, ['.hero', '.overview-layout']);
      await page.goto(base + '/assets/hosts');
      await button(lang === 'en' ? 'List' : '列表').press('Enter');
      const row = page.locator('tr.card').filter({ hasText: name });
      await row.waitFor();
      const list = ['.hero', '.asset-type-bar', '.asset-toolbar', '.table-scroll'];
      await checkColumn(page, list);
      await page.setViewportSize({ width: 2194, height: 1067 });
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
      await checkColumn(page, list);
      await row.press('Enter');
      const summaries = page.locator('.audit-details > summary');
      await summaries.first().waitFor();
      assert.equal(await summaries.count(), 2);
      for (const summary of await summaries.all()) await summary.press('Enter');
      const detail = [
        '.detail-hero', '.detail-first-screen', '.host-parts', '.audit-details', '.audit-details .section',
        '.audit-details:last-of-type', '.audit-details:last-of-type .section',
      ];
      await checkColumn(page, detail);
      const colors = await page.locator('.audit-details .kv').first().evaluate((row) =>
        [row, row.firstElementChild, row.querySelector('.field-value > span')].map((el) => getComputedStyle(el).color)
      );
      assert.equal(colors[2], colors[0]);
      assert.notEqual(colors[1], colors[0]);
      await page.locator('.host-parts').evaluate((el) => el.scrollIntoView());
      await shot('detail-' + theme);
      await page.setViewportSize({ width: 320, height: 640 });
      await checkColumn(page, detail);
      await page.setViewportSize({ width: 320, height: 225 });
      await page.locator('.detail-actions button').first().press('Enter');
      const reason = page.locator('#asset-field-reason');
      await reason.focus();
      await reason.scrollIntoViewIfNeeded();
      assert.ok(await reason.evaluate((field) => {
        const rect = field.getBoundingClientRect();
        const fields = field.closest('.asset-form-fields').getBoundingClientRect();
        return rect.top >= fields.top && rect.bottom <= fields.bottom;
      }));
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      assert.ok(await page.locator('.asset-form button[type=submit]').evaluate((el) =>
        el === document.activeElement && el.getBoundingClientRect().bottom <= innerHeight
      ));
      await page.keyboard.press('Escape');
      await page.locator('.asset-form').waitFor({ state: 'detached' });
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(base + '/pending?tab=unverified');
      await page.locator('.row').filter({ hasText: name }).waitFor();
      const pending = ['.hero', '.catalog-tabs', '.pending-toolbar', '.row'];
      await checkColumn(page, pending);
      assert.ok(await page.locator('.catalog-tabs').evaluate((tabs) => tabs.scrollWidth <= tabs.clientWidth));
      await page.setViewportSize({ width: 1920, height: 1080 });
      await checkColumn(page, pending);
      for (const [path, selectors] of [
        ['/assets?tab=parts', ['.asset-type-bar', '.parts-filter', '.parts-list']],
        ['/changes', ['.catalog-tabs', '.filter-bar', '.audit-list-card']],
        ['/contexts', ['.catalog-tabs', '.audit-context-bar']],
        ['/search', ['.search-box']],
      ]) {
        await page.goto(base + path);
        await page.locator(selectors.at(-1)).waitFor();
        await checkColumn(page, ['.hero', ...selectors]);
      }
    }
  }));
