const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const withService = require('./real-service.cjs');

test('季度清单 · 工作站扩容与单屏更换', { timeout: 90000 }, () =>
  withService(process.env.ROLLBOOK_PLAN_SHOTS, async ({ page, base, headers, binary, dir, button, shot }) => {
    const send = async (path, data) => {
      const res = await page.request.post(base + '/api/' + path, {
        headers,
        data: { reason: '季度盘点', ...data },
      });
      assert.equal(res.status(), 200, await res.text());
      return res.json();
    };
    const key = await page.request.post(base + '/api/keys', {
      headers,
      data: { name: 'planner', level: 'propose' },
    });
    const env = { ...process.env, HOME: dir, ROLLBOOK_URL: base, ROLLBOOK_KEY: (await key.json()).token };
    const cli = (...args) => JSON.parse(execFileSync(binary, args, { env, encoding: 'utf8' }));
    const asset = (id, name, fields) =>
      send('assets', { base_rev: 0, object: { type: id.split(':')[0], id, name, fields } });
    const host = 'host:workstation';
    const location_id = 'location:lab';
    const path = '/assets?tab=plans&as_of=2026-12-31';
    const plans = () => cli('plans', '--as-of', '2026-12-31');
    await page.goto(base + '/assets');
    await page.getByRole('link', { name: '季度更新清单' }).press('Enter');
    await page.getByText(/请先登记实体设备/).waitFor();
    await asset(location_id, '实验室', { kind: '站点' });
    await asset(host, '工作站', { location_id, kind: '物理机' });
    await asset('service:lab', '示例服务', { host_id: host });
    await asset('host:screen', '设计屏', {
      location_id,
      kind: '显示器',
      model: 'D27',
      monitor: {
        state: 'in_use',
        warranty_until: '2026-12-31',
        replace_on: '2026-12-31',
        replace_reason: '升级分辨率',
        purchase: { amount: '1200', currency: 'CNY' },
      },
    });
    const part = (category, model, specs, amount, quantity = 1) =>
      send('parts', {
        rev: 0,
        change: {
          quantity,
          part: { category, model, specs, state: 'idle', warranty_until: '2027-03-31', storage: '备件柜' },
          purchase: { amount, currency: 'CNY', date: '2025-01-01' },
        },
      });
    const board = await part('motherboard', '旧板', { memory_slots: '2' }, '800');
    const newBoard = await part('motherboard', '四槽新板', { memory_slots: '4' }, '980');
    const spec = { capacity_gb: '32', generation: 'DDR5' };
    const kit = await part('memory', '原套装', spec, '620', 2);
    const ram = cli('parts', kit.purchase_id).items;
    const spare = await part('memory', '调入条', spec, '280');
    await send('parts/moves', {
      change: {
        host_revs: { [host]: 1 },
        moves: [board, ...ram].map((p, i) => ({
          id: p.id,
          rev: p.rev,
          state: 'installed',
          host_id: host,
          slot: ['主板', 'A1', 'B1'][i],
        })),
      },
    });
    const openPlans = () => page.goto(base + path);
    await openPlans();
    const click = (name) => button(name).press('Enter');
    const tab = (name) => page.getByRole('tab', { name }).press('Enter');
    const dlg = page.locator('.plan-dialog');
    const field = (k) => dlg.locator('[name="' + k + '"]');
    const budget = (price) => page.locator('.plan-total').filter({ hasText: price }).waitFor();
    const close = () => dlg.waitFor({ state: 'detached' });
    await page.getByRole('tab', { name: /更新与淘汰计划/ }).focus();
    await page.keyboard.press('ArrowRight');
    await page.getByRole('tab', { name: /未来 90 天/, selected: true }).waitFor();
    await page.getByText(/即将过保 2026-12-31/).waitFor();
    await page
      .getByText(/2027-03-31/)
      .first()
      .waitFor();
    await tab(/可复用备件/);
    await page.getByLabel('筛选备件').fill('64 GB');
    await page.getByLabel('筛选备件').press('Enter');
    await page.getByText(/暂无匹配记录/).waitFor();
    await click('清空筛选');
    await page.getByText('调入条').waitFor();
    await tab(/更新与淘汰计划/);
    await click('新建计划');
    await field('host_id').selectOption(host);
    await field('category').selectOption('memory');
    await field('target_qty').fill('4');
    for (const check of await field('keep').all()) await check.press('Space');
    assert.equal(await dlg.locator('[name=keep]:checked').count(), 2);
    await field('unit_price').fill('350.001');
    await field('currency').fill('CNY');
    await field('reason').fill('64 GB 升至 128 GB');
    await field('reason').press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.locator('#plan-error:focus').waitFor();
    assert.equal(await field('unit_price').getAttribute('aria-invalid'), 'true');
    assert.equal(await field('target_qty').inputValue(), '4');
    await shot('plan-error');
    await field('unit_price').fill('350');
    await click('保存计划');
    await close();
    await budget('CNY 700.00');
    assert.equal(plans().plans[0].shortage, 2);
    await click('预留备件');
    await dlg.getByRole('searchbox').fill('32 GB');
    await dlg.getByRole('searchbox').press('Enter');
    await field('spare').press('Space');
    await click('确认预留');
    assert.equal(await field('confirmed').evaluate((n) => n.matches(':invalid')), true);
    await field('confirmed').press('Space');
    await field('reason').fill('已核对代际和槽位');
    await shot('plan-confirm');
    await click('确认预留');
    await close();
    await budget('CNY 350.00');
    assert.equal(plans().plans[0].shortage, 1);
    await click('取消预留');
    await field('reason').fill('重新核对');
    await click('确认释放');
    await close();
    await budget('CNY 700.00');
    const before = plans();
    const request = cli(
      'change-plan',
      JSON.stringify({
        reason: '调入备用内存',
        change: {
          action: 'reserve',
          id: before.plans[0].id,
          rev: before.plans[0].rev,
          host_id: host,
          host_rev: before.hosts.find((h) => h.id === host).rev,
          part_id: spare.id,
          part_rev: before.spares.find((p) => p.id === spare.id).rev,
        },
      })
    );
    assert.equal(request.state, '待确认');
    assert.equal(plans().totals.CNY, '700.00');
    await page.goto(base + '/pending');
    await page
      .getByText(/调入备用内存/)
      .first()
      .waitFor();
    await page.getByText(/批准前请人工核对/).waitFor();
    await shot('plan-pending');
    await click('批准');
    await button('批准').waitFor({ state: 'detached' });
    await openPlans();
    await budget('CNY 350.00');
    await tab(/本季度更换提醒/);
    await click('安排更换');
    await click('保存计划');
    await close();
    await budget(/待估 1/);
    const screen = page.locator('.plan-row').filter({ hasText: '设计屏' });
    await screen.getByRole('button', { name: '编辑计划' }).press('Enter');
    await field('unit_price').fill('250');
    await field('currency').fill('USD');
    await click('保存计划');
    await close();
    await budget('USD 250.00');
    assert.deepEqual(plans().totals, { CNY: '350.00', USD: '250.00' });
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
        await page.evaluate((v) => localStorage.setItem('rollbook.theme', v), theme);
        await openPlans();
        await budget('CNY 350.00');
        const label = theme + '-' + width + 'x' + height;
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
        assert.ok(
          await page
            .locator('.planning')
            .evaluate(
              (e) => e.scrollWidth <= e.clientWidth + 1 && document.body.scrollWidth <= innerWidth + 1
            ),
          label
        );
        await shot('plan-' + label);
        await page
          .locator('.plan-row')
          .filter({ hasText: '工作站' })
          .getByRole('button', { name: '编辑计划' })
          .press('Enter');
        await field('reason').focus();
        await field('reason').evaluate((e) => e.scrollIntoView({ block: 'center' }));
        if (height < 360) await button('保存计划').scrollIntoViewIfNeeded();
        assert.ok(
          await dlg.evaluate((e) =>
            [e, e.querySelector('.asset-form-fields')].every((n) => n.scrollWidth <= n.clientWidth + 1)
          ),
          label
        );
        const last = await field('reason').boundingBox();
        const save = await button('保存计划').boundingBox();
        assert.ok(
          last.y + last.height <= save.y + 1 && save.y >= 0 && save.y + save.height <= height + 1,
          label + JSON.stringify({ last, save })
        );
        await shot('form-' + label);
        await page.keyboard.press('Escape');
        await close();
        await page.locator('.plan-row button:focus').filter({ hasText: '编辑计划' }).waitFor();
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await click('工作站');
    const move = page.locator('.move-dialog');
    const input = (k) => move.locator('[name="' + k + '"]');
    const saveMove = async (reason) => {
      await input('reason').fill(reason);
      await click('保存去向');
      await move.waitFor({ state: 'detached' });
    };
    await click('更换主板');
    await input('spare').selectOption(newBoard.id);
    await input('new-slot').fill('主板');
    for (const p of [board, ...ram]) {
      const row = move
        .locator('fieldset')
        .filter({ hasText: p.id })
        .filter({ has: page.locator('[name=action]') });
      await row.locator('[name=action]').selectOption(p === board ? 'idle' : 'keep');
      if (p === board) await row.locator('[name=storage]').fill('旧板柜');
      else await row.locator('[name=slot]').fill(p === ram[0] ? 'A2' : 'B2');
    }
    await saveMove('换四槽主板，复核套装');
    await page
      .locator('.host-parts')
      .getByText(/四槽新板/)
      .waitFor();
    const bought = await part('memory', '新购条', spec, '350');
    for (const [p, slot] of [
      [spare, 'A1'],
      [bought, 'B1'],
    ]) {
      await click('装拆配件');
      await input('spare').selectOption(p.id);
      await input('new-slot').fill(slot);
      await saveMove('装入 ' + slot);
      await page.locator('.host-parts').getByText(new RegExp(p.part.model)).waitFor();
    }
    await page.locator('.host-parts').scrollIntoViewIfNeeded();
    await shot('installed');
    const installed = cli('parts', '--host', host).items;
    const modules = installed.filter((p) => p.part.category === 'memory');
    assert.equal(installed.find((p) => p.id === newBoard.id).part.specs.memory_slots, '4');
    assert.deepEqual(modules.map((p) => p.slot).sort(), ['A1', 'A2', 'B1', 'B2']);
    for (const p of modules) {
      const origin = [...ram, spare, bought].find((r) => r.id === p.id);
      assert.equal(p.host_id, host);
      assert.equal(p.purchase_id, origin.purchase_id);
      assert.equal(p.purchase.amount, origin.purchase.amount);
      assert.equal(p.expires, '2027-03-31');
      assert.equal(p.part.specs.capacity_gb, '32');
    }
    assert.equal(cli('parts', '--id', board.id).items[0].part.storage, '旧板柜');
    const service = cli('get', 'service:lab');
    assert.equal((service.object || service).fields.host_id, host);
    const final = plans().plans.find((p) => p.host_id === host);
    assert.equal(final.keep_qty, 2);
    assert.equal(final.reuse_qty, 1);
    assert.equal(final.reservations.filter((u) => u.state === 'fulfilled' && u.move_id).length, 1);
    await openPlans();
    await page.getByText('已兑现', { exact: true }).waitFor();
    await shot('fulfilled');
    await screen.getByRole('button', { name: '取消计划' }).press('Enter');
    await field('reason').fill('推迟显示器采购');
    await click('确认取消计划');
    await close();
    await page.getByText('已取消计划').waitFor();
    assert.deepEqual(plans().totals, { CNY: '350.00' });
    // 关掉接口模拟读取失败，重试仍使用原季度。
    await page.route('**/api/plans?*', (route) =>
      route.fulfill({ status: 503, json: { message: '清单暂不可用' } })
    );
    await openPlans();
    await page.locator('[role=alert]').filter({ hasText: '清单暂不可用' }).waitFor();
    await shot('read-error');
    await page.unroute('**/api/plans?*');
    await click('重试');
    await budget('CNY 350.00');
  })
);

test('退役提议提交后新增计划和预留，单项及批量批准均一次生效', { timeout: 60000 }, () =>
  withService(process.env.ROLLBOOK_PLAN_SHOTS, async ({ page, base, headers, button, shot }) => {
    const post = async (path, data) => {
      const r = await page.request.post(base + '/api/' + path, {
        headers,
        data: { reason: '季度检查', ...data },
      });
      assert.equal(r.status(), 200, await r.text());
      return r.json();
    };
    const create = (id, name, fields) =>
      post('assets', { base_rev: 0, object: { type: id.split(':')[0], id, name, fields } });
    const location_id = 'location:lab';
    await create(location_id, '实验室', { kind: '站点' });
    const part = await post('parts', {
      rev: 0,
      change: {
        quantity: 1,
        part: { category: 'memory', state: 'idle', model: '备用内存', specs: { capacity_gb: '32' } },
      },
    });
    const key = await page.request.post(base + '/api/keys', {
      headers,
      data: { name: 'planner', level: 'propose' },
    });
    assert.equal(key.status(), 201);
    const auth = { Authorization: 'Bearer ' + (await key.json()).token, 'Content-Type': 'application/json' };
    const planned_on = '2027-01-01';
    const plans = async () => (await page.request.get(base + '/api/plans?as_of=' + planned_on)).json();
    for (const mode of ['single', 'batch']) {
      const host_id = 'host:' + mode;
      await create(host_id, '工作站 ' + mode, { kind: '物理机', location_id });
      const retire = await fetch(base + '/api/parts/moves', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({
          reason: '工作站退役申请',
          change: { retire_host: host_id, host_revs: { [host_id]: 1 }, moves: [] },
        }),
      });
      assert.equal(retire.status, 200);
      const proposal = await retire.json();
      assert.equal(proposal.state, '待确认');
      const plan = await post('plans', {
        change: {
          host_id, host_rev: 1, rev: 0, action: 'save',
          plan: { category: 'memory', planned_on, target_qty: 2, unit_price: '350', currency: 'CNY' },
        },
      });
      await post('plans', {
        reason: '已确认兼容',
        change: {
          host_id, host_rev: 1, rev: 1, action: 'reserve', id: plan.object_id,
          part_id: part.id, part_rev: (await plans()).spares[0].rev,
        },
      });
      const before = await plans();
      assert.equal(before.totals.CNY, '350.00');
      assert.equal(before.spares.length, 0);
      const batch = mode === 'batch';
      if (batch) {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => localStorage.setItem('rollbook.theme', 'dark'));
      }
      await page.goto(base + '/pending');
      const row = page.locator('section').filter({ hasText: '工作站退役申请' }).last();
      await row.getByText(/取消该机当前所有季度计划并释放预留/).waitFor();
      if (batch) {
        await row.getByRole('checkbox').press('Space');
        // 隐藏已选记录后，工具栏仍须提示退役影响。
        await page.getByRole('searchbox', { name: '筛选记录' }).fill('无匹配项');
        await row.waitFor({ state: 'detached' });
        await page.locator('#batch-retirement').filter({ hasText: /取消该机当前所有季度计划并释放预留/ }).waitFor();
      }
      const approve = button(batch ? '批量批准' : '批准');
      await approve.focus();
      const description = await approve.evaluate((el) =>
        document.getElementById(el.getAttribute('aria-describedby'))?.textContent
      );
      assert.match(description, /取消该机当前所有季度计划并释放预留/);
      await shot('retire-' + mode);
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith(batch ? '/changes/batch' : '/approve')),
        approve.press('Enter'),
      ]);
      assert.equal(response.status(), 200);
      if (batch) assert.equal((await response.json()).results[0].ok, true);
      const after = await plans();
      const cancelled = after.plans.find((p) => p.id === plan.object_id);
      assert.equal(after.hosts.find((h) => h.id === host_id).retired, true);
      assert.equal(cancelled.cancelled, true);
      assert.equal(cancelled.reservations[0].state, 'released');
      assert.deepEqual(after.spares.map((p) => p.id), [part.id]);
      assert.deepEqual(after.totals, {});
      assert.equal(await page.getByRole('dialog').count(), 0);
    }
  })
);
