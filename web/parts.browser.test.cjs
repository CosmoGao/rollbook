const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { chromium } = require('playwright');

test('硬件配件真实服务：键盘建档、套装分件、提议审批与浅深主题', { timeout: 120000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rollbook-parts-'));
  const binary = path.join(dir, 'rollbook');
  const shots = process.env.ROLLBOOK_PART_SHOTS;
  const password = randomBytes(20).toString('hex') + '!Z';
  let app, browser, page;
  try {
    execFileSync(process.env.GO_BINARY || 'go', ['build', '-o', binary, './cmd/rollbook']);
    const probe = net.createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const host = '127.0.0.1:' + probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    const base = 'http://' + host;
    app = spawn(binary, ['serve'], {
      env: {
        ...process.env,
        ROLLBOOK_LISTEN_ADDR: host,
        ROLLBOOK_DB_PATH: path.join(dir, 'test.db'),
        ROLLBOOK_BACKUP_DIR: dir,
        ROLLBOOK_AUTH_PEPPER: randomBytes(32).toString('hex'),
        ROLLBOOK_BOOTSTRAP_USER: 'owner',
        ROLLBOOK_BOOTSTRAP_PASSWORD: password,
        ROLLBOOK_ALLOW_INSECURE_HTTP: 'true',
      },
      stdio: 'ignore',
    });
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(base + '/healthz')).ok) break;
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    browser = await chromium.launch();
    page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const shot = async (name) => {
      if (shots) await page.screenshot({ path: path.join(shots, name + '.png') });
    };
    const button = (name) => page.getByRole('button', { name, exact: true });
    const field = (name) => page.locator('.part-dialog [name="' + name + '"]');
    const auth = await page.request.post(base + '/api/auth/login', { data: { login: 'owner', password } });
    assert.equal(auth.status(), 200);
    const headers = {
      'X-CSRF-Token': (await page.context().cookies()).find((c) => c.name === 'rollbook_csrf').value,
    };
    const post = async (data) => {
      const response = await page.request.post(base + '/api/parts', {
        headers,
        data: { rev: 0, reason: '库存盘点', ...data },
      });
      assert.equal(response.status(), 200);
      return response.json();
    };
    const assertFocusedTab = async (name) => {
      const tab = page.getByRole('tab', { name, selected: true });
      await tab.waitFor();
      assert.ok(await tab.evaluate((node) => node === document.activeElement), String(name));
    };
    await t.test('从站点连续按 End 和左方向键，焦点随选中页签移动', async () => {
      await page.goto(base + '/assets');
      await page.getByRole('tab', { name: /站点/ }).focus();
      await page.keyboard.press('End');
      await assertFocusedTab('硬件配件');
      await page.keyboard.press('ArrowLeft');
      await assertFocusedTab(/服务/);
    });
    await t.test('从配件按 Home 回到站点，仍可继续用键盘切换', async () => {
      await page.goto(base + '/assets?tab=parts');
      await page.getByRole('tab', { name: '硬件配件' }).focus();
      await page.keyboard.press('Home');
      await assertFocusedTab(/站点/);
      await page.keyboard.press('End');
      await assertFocusedTab('硬件配件');
    });
    await page.getByText(/暂无配件/).waitFor();
    await button('新建配件').press('Enter');
    await field('category').selectOption('memory');
    for (const [k, v] of Object.entries({
      quantity: '2',
      brand: '示例',
      model: 'M32-Kit',
      storage: '备件柜 B2',
      capacity_gb: '32',
      generation: 'DDR5',
      speed_mts: '5600',
      form: 'DIMM',
      buffer: 'UDIMM',
      date: '2024-02-29',
      amount: '489.999',
      currency: 'CNY',
      warranty_months: '36',
      reason: '登记套装',
    }))
      await field(k).fill(v);
    await field('ecc').selectOption('no');
    await field('reason').press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), '确认建档');
    await page.keyboard.press('Enter');
    await page.locator('#part-error:focus').waitFor();
    assert.equal(await field('amount').getAttribute('aria-invalid'), 'true');
    assert.equal(await field('model').inputValue(), 'M32-Kit');
    await shot('error-1440');
    await field('amount').fill('489.90');
    await button('确认建档').press('Enter');
    await page.getByText('2027-02-28（推算）').waitFor();
    await page.keyboard.press('Escape');
    const list = page.locator('.parts-list');
    await list.getByText(/CNY 489.90/).waitFor();
    await page.locator('button:focus').filter({ hasText: '新建配件' }).waitFor();
    const ids = await list.locator('.mono').allTextContents();
    assert.equal(ids.length, 2);
    assert.notEqual(ids[0], ids[1]);
    await button('示例 M32-Kit').last().press('Enter');
    await button('编辑配件').press('Enter');
    await field('state').selectOption('repair');
    await field('serial').fill('EXAMPLE-02');
    await field('reason').fill('寄回检测');
    await button('保存修改').press('Enter');
    await page.locator('.parts-detail').getByText('EXAMPLE-02').waitFor();
    await button('返回列表').click();
    await list.getByText('送修', { exact: true }).waitFor();
    await page.getByLabel('搜索配件').fill('DDR5');
    await page.getByLabel('实物状态').selectOption('idle');
    await page.getByLabel('搜索配件').press('Enter');
    await list.getByText(/1 件/).waitFor();
    assert.deepEqual(await list.locator('.mono').allTextContents(), [ids[0]]);
    await page.getByLabel('搜索配件').fill('missing');
    await page.getByLabel('搜索配件').press('Enter');
    await page.getByText(/没有匹配的配件/).waitFor();
    await button('清空筛选').click();
    const keyResult = await page.request.post(base + '/api/keys', {
      headers,
      data: { name: 'inventory', level: 'propose' },
    });
    assert.equal(keyResult.status(), 201);
    const cliEnv = {
      ...process.env,
      HOME: dir,
      ROLLBOOK_URL: base,
      ROLLBOOK_KEY: (await keyResult.json()).token,
    };
    const cli = (...args) => JSON.parse(execFileSync(binary, args, { env: cliEnv, encoding: 'utf8' }));
    const proposal = cli(
      'save-part',
      JSON.stringify({
        rev: 0,
        reason: '登记旧电源',
        change: {
          quantity: 1,
          part: {
            category: 'psu',
            state: 'idle',
            model: 'P550',
            storage: '工具箱',
            specs: { watts: '550', form: 'ATX', redundant: 'no' },
          },
        },
      })
    );
    assert.equal(proposal.state, '待确认');
    assert.equal(cli('parts', 'P550').items.length, 0);
    await page.goto(base + '/pending');
    await page.getByText(/登记配件 P550/).waitFor();
    await page.locator('.proposal-diff').getByText('550', { exact: true }).waitFor();
    await button('批准').click();
    await page.getByText(/登记配件 P550/).waitFor({ state: 'detached' });
    assert.equal(cli('parts', 'P550').items[0].id, proposal.object_id);
    await page.keyboard.press('Control+k');
    await page.getByLabel('搜索资产或命令').fill(ids[1]);
    await page.getByRole('option').filter({ hasText: ids[1] }).waitFor();
    await page.keyboard.press('Enter');
    await page.locator('.parts-detail').getByText('EXAMPLE-02').waitFor();
    await page.keyboard.press('Escape');
    await t.test('搜索结果点击和按一次 Enter 均保留目标配件详情和 URL 编号', async () => {
      for (const action of ['click', 'Enter']) {
        await page.goto(base + '/search');
        await page.getByLabel('搜索服务和资产').fill(ids[1]);
        const result = page.locator('article.search-answer').filter({ hasText: ids[1] });
        if (action === 'click') await result.click();
        else await result.press('Enter');
        await page.locator('.parts-detail').getByText('EXAMPLE-02').waitFor();
        await page.locator('.part-dialog h2:focus').waitFor();
        const url = new URL(page.url());
        assert.equal(url.pathname, '/assets');
        assert.equal(url.searchParams.get('tab'), 'parts');
        assert.equal(url.searchParams.get('id'), ids[1]);
        await page.keyboard.press('Escape');
        await page.locator('.part-dialog').waitFor({ state: 'detached' });
      }
    });
    const tabTo = async (target) => {
      await target.waitFor();
      for (let i = 0; i < 50; i++) {
        if (await target.evaluate((node) => node === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      assert.fail('无法用 Tab 到达 ' + target);
    };
    const waitForActiveDialog = async (selector) => {
      await page.waitForFunction((selector) => {
        const dialog = document.querySelector(selector + ':focus-within');
        return dialog && getComputedStyle(dialog).pointerEvents === 'auto';
      }, selector);
      // Radix 在渲染后切换 Esc 监听器。仅在按键前等弹窗完成绘制，关闭后直接输入。
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      );
    };
    const confirmDiscard = async (action, selector = '.part-dialog') => {
      await waitForActiveDialog(selector);
      await page.keyboard.press('Escape');
      await waitForActiveDialog('.confirm-dialog');
      if (action === 'Escape') await page.keyboard.press('Escape');
      else {
        await tabTo(button(action));
        await page.keyboard.press('Enter');
      }
      await page.locator('.confirm-dialog').waitFor({ state: 'detached' });
    };
    for (const mode of ['新建', '编辑']) {
      for (const action of ['继续编辑', 'Escape', '放弃修改']) {
        await t.test(mode + '配件按 Esc 后选择' + action + '，键盘焦点正确', async () => {
          const creating = mode === '新建';
          await page.goto(base + '/assets?tab=parts');
          await tabTo(button(creating ? '新建配件' : 'P550'));
          await page.keyboard.press('Enter');
          if (!creating) {
            await tabTo(button('编辑配件'));
            await page.keyboard.press('Enter');
          }
          const model = field('model');
          await tabTo(model);
          await page.keyboard.press('Control+a');
          await page.keyboard.type('Demo-X');
          await confirmDiscard(action);
          if (action === '放弃修改') {
            if (creating) {
              await page.locator('.part-dialog').waitFor({ state: 'detached' });
              await page.locator('button:focus').filter({ hasText: '新建配件' }).waitFor();
            } else {
              await page.locator('.part-dialog h2:focus').waitFor();
              await page.locator('.parts-detail').getByText('P550').waitFor();
            }
            return;
          }
          // 确认框消失后直接续写，不借助定位器重新聚焦。
          await page.keyboard.type('32');
          assert.equal(await model.inputValue(), 'Demo-X32');
          assert.ok(await model.evaluate((node) => node === document.activeElement));
          await page.keyboard.press(action === 'Escape' ? 'ArrowLeft' : 'Shift+ArrowLeft');
          await confirmDiscard(action);
          await page.keyboard.type('9');
          assert.equal(await model.inputValue(), action === 'Escape' ? 'Demo-X392' : 'Demo-X39');
        });
      }
    }
    await post({
      change: {
        quantity: 2,
        part: {
          category: 'hdd',
          state: 'idle',
          model: 'Archive 8T',
          storage: '备件柜 A1',
          specs: { capacity_gb: '8000', interface: 'SATA', size: '3.5″' },
        },
        purchase: { amount: '1200', currency: 'CNY' },
      },
    });
    for (const [width, height] of [
      [1440, 900],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [320, 720],
      [720, 450],
      [320, 225],
    ]) {
      await page.setViewportSize({ width, height });
      for (const theme of ['light', 'dark']) {
        await page.evaluate((value) => localStorage.setItem('rollbook.theme', value), theme);
        await page.goto(base + '/assets?tab=parts');
        await button('P550').waitFor();
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        const label = theme + '-' + width + 'x' + height;
        await shot('list-' + label);
        await button('P550').press('Enter');
        await page.locator('.parts-detail').waitFor();
        await shot('detail-' + label);
        await button('编辑配件').press('Enter');
        await field('watts').waitFor();
        await shot('edit-' + label);
        await field('reason').focus();
        await field('reason').evaluate((node) => node.scrollIntoView({ block: 'center' }));
        if (height <= 360) await button('保存修改').scrollIntoViewIfNeeded();
        const last = await field('reason').boundingBox();
        const save = await button('保存修改').boundingBox();
        assert.ok(
          last.y + last.height <= save.y && save.y >= 0 && save.y + save.height <= height,
          label + ' ' + JSON.stringify({ last, save })
        );
        await page.keyboard.press('Escape');
        await page.locator('.parts-detail').waitFor();
        await page.keyboard.press('Escape');
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await post({
      change: {
        quantity: 21,
        part: { category: 'other', model: 'A'.repeat(110), state: 'idle', storage: '备件箱'.repeat(25) },
      },
    });
    await page.goto(base + '/assets?tab=parts');
    await list.getByText(/26 件/).waitFor();
    assert.equal(await list.locator('tbody tr').count(), 20);
    assert.ok(await list.evaluate((node) => node.scrollWidth <= node.clientWidth));
    await button('下一页').click();
    assert.equal(await list.locator('tbody tr').count(), 6);
    await page.route('**/api/parts?**', (route) =>
      route.fulfill({ status: 403, json: { message: '权限不足' } })
    );
    await page.reload();
    await page.getByText(/权限不足/).waitFor();
    await page.unroute('**/api/parts?**');
    await button('重试').click();
    await list.getByText(/26 件/).waitFor();
    await t.test('按数值规格筛选只显示完整匹配的实物和采购金额', async () => {
      for (const gb of ['4', '48', '64']) {
        await post({
          change: {
            quantity: 1,
            part: { category: 'memory', state: 'idle', model: 'Demo-' + gb, specs: { capacity_gb: gb } },
            purchase: { amount: gb, currency: 'CNY' },
          },
        });
      }
      await page.goto(base + '/assets?tab=parts');
      await page.getByLabel('类别', { exact: true }).selectOption('memory');
      for (const q of ['4 GB', 'capacity_gb=4']) {
        const response = page.waitForResponse((r) => {
          const url = new URL(r.url());
          return url.pathname === '/api/parts' && url.searchParams.get('q') === q;
        });
        const search = page.getByLabel('搜索配件');
        await search.fill(q);
        await search.press('Enter');
        const body = await (await response).json();
        assert.deepEqual(body.items.map((item) => item.part.specs.capacity_gb), ['4']);
        assert.deepEqual(body.totals, { CNY: '4.00' });
        await page.locator('.parts-list[aria-busy=false]').waitFor();
        assert.deepEqual(await list.locator('tbody .mono').allTextContents(), [body.items[0].id]);
        assert.match(await list.getByRole('status').innerText(), /1 件.*CNY 4\.00/);
      }
    });
    await page.evaluate(() => localStorage.setItem('rollbook.language', 'zh-CN'));
    await t.test('装拆、移装审批、换板重核及整机退役', async (t) => {
      await require('./part-moves.cjs')({ t, page, base, headers, post, button, cli, shot, tabTo, confirmDiscard });
    });
    await page.evaluate(() => localStorage.setItem('rollbook.language', 'en'));
    await page.goto(base + '/assets?tab=parts&id=' + encodeURIComponent(ids[1]));
    await page.locator('.parts-detail').getByText('In repair', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } catch (err) {
    if (page && shots) await page.screenshot({ path: path.join(shots, 'failure.png') });
    throw err;
  } finally {
    await browser?.close();
    if (app && app.exitCode === null) {
      app.kill();
      await once(app, 'exit');
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
