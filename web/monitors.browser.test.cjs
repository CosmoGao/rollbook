const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const withService = require('./real-service.cjs');

function assetCreator(page, base, headers) {
  return async (id, name, fields, tags = []) => {
    const res = await page.request.post(base + '/api/assets', {
      headers,
      data: {
        base_rev: 0,
        reason: '盘点',
        object: { id, name, type: id.split(':')[0], fields, tags },
      },
    });
    assert.equal(res.status(), 200, await res.text());
  };
}

test('显示器的具体位置与站点筛选一致，切换站点清空旧位置', () =>
  withService(process.env.ROLLBOOK_MONITOR_SHOTS, async ({ page, base, headers, shot }) => {
    const create = assetCreator(page, base, headers);
    await create('location:site', '示例站点', { kind: '站点' });
    for (const [key, name] of [
      ['a', '甲'],
      ['b', '乙'],
      ['c', '丙'],
    ]) {
      const desk = 'location:' + key;
      await create(desk, '书桌' + name, {
        kind: '桌面',
        parent_id: key === 'c' ? 'location:site' : undefined,
      });
      await create('host:' + key, '屏幕' + name, {
        kind: '显示器',
        location_id: desk,
        model: 'U27',
        monitor: { state: 'idle' },
      });
    }
    await page.goto(base + '/assets');
    for (const [width, height, theme] of [
      [1440, 900, 'light'],
      [390, 844, 'dark'],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate((value) => localStorage.setItem('rollbook.theme', value), theme);
      await page.reload();
      await page.getByRole('tab', { name: /站点/ }).press('ArrowRight');
      await page.getByLabel('设备类别').selectOption('显示器');
      const site = page.getByLabel('站点', { exact: true });
      const location = page.getByLabel('具体位置');
      const options = async () => (await location.locator('option').allTextContents()).sort();
      const rows = page.locator('tbody tr');
      await rows.filter({ hasText: '书桌丙' }).waitFor();
      await site.selectOption({ label: '未归属站点' });
      assert.equal(await rows.count(), 2);
      assert.deepEqual(await options(), ['全部位置', '书桌甲', '书桌乙'].sort());
      await location.selectOption('location:a');
      const only = page.locator('tbody tr:only-child');
      await only.filter({ hasText: '屏幕甲' }).waitFor();
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (width < 768) await only.evaluate((e) => e.scrollIntoView({ block: 'end' }));
      await shot('unassigned-' + theme + '-' + width + 'x' + height);
      await site.selectOption('location:site');
      assert.equal(await location.inputValue(), '');
      assert.deepEqual(await options(), ['全部位置', '示例站点', '书桌丙'].sort());
      await only.filter({ hasText: '屏幕丙' }).waitFor();
    }
  }));

test('没有站点和 IP 时仍可从筛选结果编辑显示器并移位', () =>
  withService(process.env.ROLLBOOK_MONITOR_SHOTS, async ({ page, base, headers, button, shot }) => {
    const create = assetCreator(page, base, headers);
    await create('location:a', '书桌甲', { kind: '桌面' });
    await create('location:b', '书桌乙', { kind: '桌面' });
    await page.goto(base + '/assets');
    const edit = async (id, field, value, reason) => {
      await button('编辑').press('Enter');
      await page.locator('#asset-field-' + field).selectOption(value);
      await page.locator('#asset-field-reason').fill(reason);
      const saved = page.waitForResponse((r) => r.request().method() === 'PATCH');
      await button('保存修改').press('Enter');
      const response = await saved;
      assert.equal(response.status(), 200, await response.text());
      await page.locator('.asset-form').waitFor({ state: 'detached' });
      const current = await page.request.get(base + '/api/assets/' + id);
      const { rev, fields } = await current.json();
      return [rev, fields.location_id, fields.monitor.state, fields.monitor.usb_c_watts];
    };
    for (const [width, height, theme] of [
      [1440, 900, 'light'],
      [390, 844, 'dark'],
    ]) {
      const id = 'host:panel-' + width;
      await create(id, '备用屏幕', {
        kind: '显示器',
        location_id: 'location:a',
        monitor: { state: 'idle', interfaces: ['USB-C'], usb_c_watts: 65 },
      });
      await page.setViewportSize({ width, height });
      await page.evaluate((value) => localStorage.setItem('rollbook.theme', value), theme);
      await page.reload();
      await page.getByRole('tab', { name: /站点/ }).press('ArrowRight');
      await page.getByLabel('设备类别').selectOption('显示器');
      await page.getByLabel('站点', { exact: true }).selectOption({ label: '未归属站点' });
      await page.getByLabel('具体位置').selectOption('location:a');
      await page.locator('tbody tr:only-child').filter({ hasText: '书桌甲' }).press('Enter');
      assert.deepEqual(await edit(id, 'state', 'in_use', '启用屏幕'), [2, 'location:a', 'in_use', 65]);
      await page.getByText('使用中', { exact: true }).first().waitFor();
      await shot('unassigned-save-' + theme + '-' + width + 'x' + height);
      assert.deepEqual(await edit(id, 'location_id', 'location:b', '移到书桌乙'), [
        3,
        'location:b',
        'in_use',
        65,
      ]);
      await page.locator('.detail-breadcrumb').getByText('书桌乙').waitFor();
      await shot('unassigned-move-' + theme + '-' + width + 'x' + height);
    }
  }));

test('独立显示器建档、补录、筛选和审批', { timeout: 120000 }, () =>
  withService(
    process.env.ROLLBOOK_MONITOR_SHOTS,
    async ({ page, base, headers, binary, dir, button, shot }) => {
      const create = assetCreator(page, base, headers);
      const site = 'location:home',
        desk = 'location:desk';
      await create(site, '示例站点', { kind: '站点' });
      await create(desk, '书房', { kind: '房间', parent_id: site });
      const legacy = { kind: '其他设备', location_id: site, model: 'U27' };
      await create('host:old', '原有屏幕', legacy, ['共享']);
      await create('host:agent', '待核实屏幕', legacy);
      const monitor = {
        brand: 'Demo',
        state: 'idle',
        interfaces: ['USB-C'],
        resolution: '3840x2160',
        refresh_hz: 60,
      };
      for (const [name, watts] of [
        ['未知功率', undefined],
        ['低功率', 45],
        ['无供电', 0],
      ]) {
        await create('host:' + name, name, {
          ...legacy,
          kind: '显示器',
          location_id: desk,
          monitor: { ...monitor, usb_c_watts: watts },
        });
      }
      const hosts = async () => {
        await page.goto(base + '/assets');
        await page.getByRole('tab', { name: /站点/ }).press('ArrowRight');
        await page.getByLabel('设备类别').waitFor();
      };
      const form = page.locator('.asset-form');
      const field = (k) => form.locator('#asset-field-' + k);
      const rows = page.locator('tbody tr');
      await hosts();
      await button('新建').press('Enter');
      await field('name').fill('备用屏幕');
      await field('kind').selectOption('显示器');
      await field('brand').fill('Demo');
      await page.keyboard.press('Escape');
      await button('继续编辑').press('Enter');
      assert.equal(await field('brand').inputValue(), 'Demo');
      assert.equal(await field('parent_host_id').count(), 0);
      await field('location_id').selectOption(desk);
      await field('state').selectOption('idle');
      for (const [key, value] of Object.entries({
        model: 'U27',
        brand: 'Demo',
        size_inches: '27.5',
        resolution: '3840 × 2160',
        refresh_hz: '144',
        usb_c_watts: '65',
        date: '2024-02-29',
        amount: '1099.50',
        currency: 'CNY',
        warranty_months: '12',
        replace_on: '2027-03-01',
        replace_reason: '更新面板',
        reason: '登记备用屏幕',
      }))
        await field(key).fill(value);
      await button('创建').press('Enter');
      await form
        .getByRole('alert')
        .filter({ hasText: /正值需选择 USB-C/ })
        .waitFor();
      assert.ok(await field('usb_c_watts').evaluate((e) => document.activeElement === e));
      assert.equal(await field('amount').inputValue(), '1099.50');
      await shot('error');
      await form.getByRole('checkbox', { name: 'USB-C' }).press('Space');
      await form.getByRole('checkbox', { name: 'HDMI', exact: true }).press('Space');
      await button('创建').press('Enter');
      await page.getByText('2025-02-28（推算）').waitFor();
      assert.equal(await button('加服务').count(), 0);
      await hosts();
      await rows.filter({ hasText: '原有屏幕' }).press('Enter');
      await button('编辑').press('Enter');
      await field('kind').selectOption('显示器');
      await field('state').selectOption('in_use');
      await field('reason').fill('保留编号补录');
      await button('保存修改').press('Enter');
      await form.waitFor({ state: 'detached' });
      await page.getByRole('heading', { name: '显示器参数' }).waitFor();
      await page
        .locator('.detail-host-summary')
        .filter({ hasText: /U27.*共享/ })
        .waitFor();
      await button('编辑').press('Enter');
      await field('location_id').selectOption(desk);
      await field('reason').fill('移动到书房');
      await button('保存修改').press('Enter');
      await form.waitFor({ state: 'detached' });
      await page.locator('.detail-breadcrumb').getByText('书房').waitFor();
      const key = await page.request.post(base + '/api/keys', {
        headers,
        data: { name: '盘点助手', level: 'propose' },
      });
      assert.equal(key.status(), 201);
      const env = { ...process.env, HOME: dir, ROLLBOOK_URL: base, ROLLBOOK_KEY: (await key.json()).token };
      const cli = (...args) => JSON.parse(execFileSync(binary, args, { env, encoding: 'utf8' }));
      const old = cli('get', 'host:old');
      assert.deepEqual(
        [old.fields.kind, old.fields.location_id, old.tags[0], old.rev],
        ['显示器', desk, '共享', 3]
      );
      const list = () =>
        cli(
          'monitors',
          '--state',
          'idle',
          '--resolution',
          '4K',
          '--interface',
          'USB-C',
          '--min-usb-c-watts',
          '65'
        );
      assert.deepEqual(
        list().items.map((x) => x.name),
        ['备用屏幕']
      );
      cli(
        'propose',
        'host:agent',
        '--rev',
        '1',
        '--set',
        'kind=monitor',
        '--set',
        'monitor=' +
          JSON.stringify({
            ...monitor,
            usb_c_watts: 90,
            purchase: { amount: '0', currency: 'CNY' },
            replace_reason: '核对供电',
          }),
        '--reason',
        '补充屏幕规格'
      );
      assert.equal(list().items.length, 1);
      await page.goto(base + '/pending');
      await page.locator('.proposal-diff').getByText('核对供电', { exact: true }).waitFor();
      await shot('approval');
      await button('批准').press('Enter');
      await button('批准').waitFor({ state: 'detached' });
      assert.equal(list().items.length, 2);
      await hosts();
      await page.getByLabel('设备类别').selectOption('显示器');
      await rows.filter({ hasText: '未知功率' }).filter({ hasText: '功率未知' }).waitFor();
      await rows.filter({ hasText: '无供电' }).filter({ hasText: '0 W' }).waitFor();
      await button('树').press('Enter');
      await page.locator('.tree-title').filter({ hasText: '备用屏幕' }).waitFor();
      await button('列表').press('Enter');
      await page.getByLabel('USB-C 最低供电（W）').fill('-1');
      await page.getByText('最低供电功率请填写非负整数。').waitFor();
      await page.getByLabel('USB-C 最低供电（W）').fill('120');
      await page.getByText('没有匹配的资产').waitFor();
      await button('清空筛选').press('Enter');
      const checkWidth = async (width) => {
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        assert.ok(
          await page
            .locator('main')
            .first()
            .evaluate((e) => e.scrollWidth <= e.clientWidth + 1)
        );
      };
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
          await hosts();
          await page.getByLabel('设备类别').selectOption('显示器');
          await page.getByLabel('具体位置').selectOption(desk);
          await page.getByLabel('使用状态').selectOption('idle');
          await page.getByLabel('分辨率').selectOption('3840x2160');
          await page.getByLabel('接口', { exact: true }).selectOption('USB-C');
          await page.getByLabel('USB-C 最低供电（W）').fill('65');
          await page.locator('tbody tr:only-child').filter({ hasText: '144 Hz' }).waitFor();
          assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
          const name = theme + '-' + width + 'x' + height;
          await checkWidth(width);
          if (width <= 767) await rows.first().evaluate((e) => e.scrollIntoView({ block: 'end' }));
          await shot('list-' + name);
          await rows.first().press('Enter');
          await page.getByText('2025-02-28（推算）').waitFor();
          await checkWidth(width);
          await shot('detail-' + name);
          await button('编辑').press('Enter');
          await field('usb_c_watts').focus();
          await field('usb_c_watts').evaluate((e) => e.scrollIntoView({ block: 'center' }));
          assert.equal(await field('usb_c_watts').inputValue(), '65');
          assert.ok(await form.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
          await shot('form-' + name);
          await field('reason').focus();
          await field('reason').evaluate((e) => e.scrollIntoView({ block: 'center' }));
          if (height >= 360) {
            const last = await field('reason').boundingBox();
            const save = await button('保存修改').boundingBox();
            assert.ok(last.y + last.height <= save.y, name);
          }
          await page.keyboard.press('Tab');
          await page.keyboard.press('Tab');
          assert.ok(await button('保存修改').evaluate((e) => e === document.activeElement));
          await page.keyboard.press('Escape');
          await form.waitFor({ state: 'detached' });
        }
      }
      await page.evaluate(() => localStorage.setItem('rollbook.language', 'en'));
      await page.goto(base + '/assets');
      await page.getByRole('tab', { name: /Devices/ }).press('Enter');
      await page.getByLabel('Device kind').selectOption({ label: 'Monitor' });
      await rows.filter({ hasText: '未知功率' }).filter({ hasText: 'power unknown' }).waitFor();
    }
  )
);

test('合并提议后新增 IP，网页审批拒绝跨出站点且仍可编辑显示器', () =>
  withService(process.env.ROLLBOOK_MONITOR_SHOTS, async ({ page, base, headers, button, shot }) => {
    const create = assetCreator(page, base, headers);
    const api = base + '/api/';
    await create('location:site', '示例站点', { kind: '站点' });
    await create('location:desk', '独立书桌', { kind: '桌面' });
    await create('network:site', '示例网段', { location_id: 'location:site', cidr: '192.0.2.0/24' });
    await create('host:panel', '备用屏幕', {
      kind: '显示器',
      location_id: 'location:site',
      model: 'U27',
      monitor: { state: 'idle' },
    });
    const key = await page.request.post(api + 'keys', {
      headers,
      data: { name: '盘点助手', level: 'propose' },
    });
    assert.equal(key.status(), 201);
    const submit = await fetch(api + 'backup/import', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + (await key.json()).token, 'Content-Type': 'application/yaml' },
      body: `schema_version: 1
kind: merge
objects:
  - id: host:panel
    type: host
    rev: 1
    fields: {location_id: 'location:desk'}
`,
    });
    assert.equal(submit.status, 201);
    const { id } = await submit.json();
    await create('ip:panel', '192.0.2.5', { host_id: 'host:panel', address: '192.0.2.5' });
    await page.goto(base + '/settings');
    await button('备份与恢复').click();
    await button('批准合并').click();
    await page.getByText('批准合并导入', { exact: true }).waitFor();
    const approving = page.waitForResponse(api + 'backup/imports/' + id + '/approve');
    await button('批准合并').last().press('Enter');
    const response = await approving;
    assert.equal(response.status(), 422);
    assert.equal((await response.json()).fields[0].field, 'fields.location_id');
    await page.getByRole('alert').filter({ hasText: '有 IP 的设备必须选择站点内的位置' }).scrollIntoViewIfNeeded();
    await shot('merge-rejected');
    const read = async (id) => (await page.request.get(api + 'assets/' + id)).json();
    const panel = await read('host:panel');
    const ip = await read('ip:panel');
    assert.deepEqual([panel.rev, panel.fields.location_id, ip.fields.network_id], [
      1,
      'location:site',
      'network:site',
    ]);
    const edit = await page.request.patch(api + 'assets/host:panel', {
      headers,
      data: { rev: 1, reason: '核对型号', patch: { fields: { model: 'U27-B' } } },
    });
    assert.equal(edit.status(), 200, await edit.text());
    assert.equal((await read('host:panel')).fields.model, 'U27-B');
  }));

test('修改位置和批准网段变更会列出冲突的显示器和 IP，原样备份通过恢复预检', () =>
  withService(process.env.ROLLBOOK_MONITOR_SHOTS, async ({ page, base, headers, button, shot }) => {
    const create = assetCreator(page, base, headers);
    const api = base + '/api/';
    await create('location:site', '示例站点', { kind: '站点' });
    await create('location:desk', '工作桌', { kind: '桌面', parent_id: 'location:site' });
    await create('network:wide', '主网', { location_id: 'location:site', cidr: '192.0.2.0/24' });
    await create('host:screen', '书房显示器', {
      kind: '显示器',
      location_id: 'location:desk',
      monitor: { state: 'in_use' },
    });
    const key = await page.request.post(api + 'keys', {
      headers,
      data: { name: '盘点助手', level: 'propose' },
    });
    assert.equal(key.status(), 201);
    const proposal = await fetch(api + 'changes/proposals', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + (await key.json()).token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create',
        base_rev: 0,
        reason: '细分书房网段',
        object: {
          id: 'network:small',
          type: 'network',
          name: '书房子网',
          fields: { location_id: 'location:site', cidr: '192.0.2.0/25' },
        },
      }),
    });
    assert.equal(proposal.status, 200, await proposal.text());
    await create('ip:screen', '192.0.2.5', { host_id: 'host:screen', address: '192.0.2.5' });

    const checkConflict = async (name) => {
      const alert = page.getByRole('alert').filter({ hasText: '书房显示器' });
      await alert.scrollIntoViewIfNeeded();
      assert.match(await alert.innerText(), /host:screen.*192\.0\.2\.5.*ip:screen/);
      assert.ok(await alert.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await shot(name);
    };
    await page.goto(base + '/assets');
    for (const [width, height, theme] of [
      [1440, 900, 'light'],
      [1440, 900, 'dark'],
      [390, 844, 'light'],
      [390, 844, 'dark'],
      [320, 720, 'light'],
      [320, 720, 'dark'],
    ]) {
      const view = theme + '-' + width + 'x' + height;
      await page.setViewportSize({ width, height });
      await page.evaluate((value) => localStorage.setItem('rollbook.theme', value), theme);
      await page.goto(base + '/assets');
      await page.locator('.asset-location-open').filter({ hasText: '工作桌' }).press('Enter');
      await button('编辑').press('Enter');
      await page.locator('#asset-field-parent_id').selectOption('');
      await page.locator('#asset-field-reason').fill('调整书桌归属');
      const saving = page.waitForResponse((r) => r.request().method() === 'PATCH');
      await button('保存修改').press('Enter');
      assert.equal((await saving).status(), 422);
      await checkConflict('location-conflict-' + view);
      assert.match(await page.locator('#asset-form-error').innerText(), /上级位置/);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'asset-form-error');
      assert.equal(await page.locator('#asset-field-reason').inputValue(), '调整书桌归属');

      await page.goto(base + '/pending');
      const approval = page.waitForResponse((r) => r.url().endsWith('/approve'));
      await button('批准').press('Enter');
      assert.equal((await approval).status(), 422);
      await checkConflict('network-conflict-' + view);
      assert.match(await page.getByRole('alert').innerText(), /CIDR/);
      await page.locator('section .check-row input[type=checkbox]').press('Space');
      const batch = page.waitForResponse(api + 'changes/batch');
      await button('批量批准').press('Enter');
      const { results } = await (await batch).json();
      assert.equal(results[0].status, 422);
      await page.getByRole('alert').filter({ hasText: '失败' }).waitFor();
      await checkConflict('batch-conflict-' + view);
    }

    const desk = await (await page.request.get(api + 'assets/location:desk')).json();
    assert.deepEqual([desk.rev, desk.fields.parent_id], [1, 'location:site']);
    assert.equal((await page.request.get(api + 'assets/network:small')).status(), 404);
    for (const kind of ['catalog', 'full']) {
      const raw = await page.request.get(api + 'backup/export?kind=' + kind, { headers: { Origin: base } });
      assert.equal(raw.status(), 200);
      const submit = await page.request.post(api + 'backup/import', {
        headers: { ...headers, Origin: base, 'Content-Type': 'application/yaml' },
        data: await raw.body(),
      });
      assert.equal(submit.status(), 201);
    }
  }));
