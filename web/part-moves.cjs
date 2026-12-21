const assert = require('node:assert/strict');

// 复用配件用例的真实服务、网页会话和提议级 CLI。
module.exports = async function checkMoves({ t, page, base, headers, post, button, cli, shot, tabTo, confirmDiscard }) {
  const send = async (path, data) => {
    const res = await page.request.post(base + path, { headers, data });
    assert.equal(res.status(), 200, await res.text());
    return res.json();
  };
  for (const [id, name, kind] of [
    ['location:bench', '实验室', '站点'],
    ['host:one', '工作站', '物理机'],
    ['host:two', '备用机', 'NAS'],
    ['host:vm', '实例', '虚拟机'],
  ]) {
    const type = id.split(':')[0];
    const fields = type === 'host' ? { kind, location_id: 'location:bench' } : { kind };
    await send('/api/assets', { object: { id, type, name, fields }, base_rev: 0, reason: '实验设备' });
  }
  const unit = (category, model) =>
    post({ change: { quantity: 1, part: { category, model, state: 'idle', storage: '备件柜' } } });
  const ram = await unit('memory', 'RAM-32');
  const old = await unit('motherboard', 'Board-A');
  const replacement = await unit('motherboard', 'Board-B');
  const cpu = await unit('cpu', 'CPU-A');
  const ssd = await unit('ssd', 'SSD-2T');
  const install = (p, slot) => ({ id: p.id, rev: p.rev, state: 'installed', host_id: 'host:one', slot });
  await send('/api/parts/moves', {
    reason: '组装',
    change: {
      host_revs: { 'host:one': 1 },
      moves: [install(old, '板位'), install(ram, 'A1'), install(cpu, 'CPU1')],
    },
  });
  const gotoPart = async (id) => {
    await page.goto(base + '/assets?tab=parts&id=' + encodeURIComponent(id));
    await page.locator('.parts-detail').waitFor();
  };
  const dialog = page.locator('.move-dialog');
  const input = (key) => dialog.locator('[name="' + key + '"]');
  const row = (model) =>
    dialog
      .locator('fieldset')
      .filter({ hasText: model })
      .filter({ has: page.locator('[name=action]') });
  const action = (model, value) => row(model).locator('[name=action]').selectOption(value);
  const save = async (reason) => {
    await input('reason').fill(reason);
    await button('保存去向').press('Enter');
  };
  const closed = () => dialog.waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const entry of ['单件', '设备']) {
    for (const action of ['继续编辑', 'Escape']) {
      await t.test(entry + '装拆取消放弃后保留光标和选区 · ' + action, async () => {
        if (entry === '单件') {
          await gotoPart(ssd.id);
          await button('装拆与流转').press('Enter');
        } else {
          await page.goto(base + '/assets/hosts');
          await page.locator('.tree-row').filter({ hasText: '工作站' }).getByRole('button', { name: /查看/ }).press('Enter');
          await button('装拆配件').press('Enter');
        }
        const reason = input('reason');
        await tabTo(reason);
        await page.keyboard.type('Rack-A');
        await confirmDiscard(action, '.move-dialog');
        // 确认框消失后直接续写，避免定位器自动恢复焦点。
        await page.keyboard.type('32');
        assert.equal(await reason.inputValue(), 'Rack-A32');
        assert.ok(await reason.evaluate((e) => e === document.activeElement));
        await page.keyboard.press(action === 'Escape' ? 'ArrowLeft' : 'Shift+ArrowLeft');
        await confirmDiscard(action, '.move-dialog');
        await page.keyboard.type('9');
        assert.equal(await reason.inputValue(), action === 'Escape' ? 'Rack-A392' : 'Rack-A39');
      });
    }
  }
  await gotoPart(ssd.id);
  await button('装拆与流转').press('Enter');
  await input('action').waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await page.locator('.part-dialog button:focus').filter({ hasText: '装拆与流转' }).waitFor();
  await page.keyboard.press('Enter');
  await input('action').selectOption('move');
  await input('target').selectOption('host:one');
  assert.doesNotMatch(await input('target').textContent(), /实例/);
  await input('slot').fill(' a1 ');
  await save('安装硬盘');
  await dialog.getByRole('alert').waitFor();
  assert.ok(await dialog.getByRole('alert').evaluate((e) => e === document.activeElement));
  assert.equal(await input('reason').inputValue(), '安装硬盘');
  assert.equal(await input('slot').getAttribute('aria-invalid'), 'true');
  await shot('slot-error');
  await input('slot').fill('M.2');
  await button('保存去向').press('Enter');
  await closed();
  await page.locator('.move-history').getByText('安装硬盘').waitFor();
  await button('工作站').press('Enter');
  const panel = page.locator('.host-parts');
  await panel.getByText(/已装配件 · 4/).waitFor();
  await panel.getByRole('button', { name: /SSD-2T/ }).press('Enter');
  await page.locator('.parts-detail').getByText('SSD-2T', { exact: true }).waitFor();
  const read = (id) => cli('parts', '--id', id).items[0];
  const device = (id) => cli('parts', '--host', id).items;
  assert.equal(device('host:one').length, 4);
  const transfer = cli(
    'move-parts',
    JSON.stringify({
      reason: '迁往备用机',
      change: {
        host_revs: { 'host:one': 3, 'host:two': 1 },
        moves: [{ id: ssd.id, rev: 2, state: 'installed', host_id: 'host:two', slot: 'Bay1' }],
      },
    })
  );
  assert.equal(transfer.state, '待确认');
  await page.goto(base + '/pending');
  await page.getByText('迁往备用机', { exact: false }).first().waitFor();
  await page
    .locator('.proposal-diff')
    .getByText(/host:two.*Bay1/)
    .waitFor();
  await shot('move-pending');
  await button('批准').press('Enter');
  await button('批准').waitFor({ state: 'detached' });
  assert.equal(device('host:two')[0].id, ssd.id);
  assert.equal(read(ssd.id).history[0].from.slot, 'M.2');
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
      const name = theme + '-' + width + 'x' + height;
      await page.evaluate((value) => localStorage.setItem('rollbook.theme', value), theme);
      await gotoPart(ram.id);
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
      await button('工作站').press('Enter');
      await panel.getByText(/已装配件 · 3/).waitFor();
      await panel.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      assert.ok(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), name);
      await shot('installed-' + name);
      await button('更换主板').press('Enter');
      await input('spare').selectOption(replacement.id);
      assert.equal(await input('action').count(), 3);
      assert.equal(await dialog.locator('select:invalid').count(), 3);
      await action('Board-A', 'idle');
      await input('storage').fill('备件柜 2');
      await action('RAM-32', 'keep');
      await row('RAM-32').locator('[name=slot]').fill('B2');
      await action('CPU-A', 'keep');
      await row('CPU-A').locator('[name=slot]').fill('CPU1');
      await input('reason').fill('换板保留原机');
      await input('reason').focus();
      await input('reason').evaluate((e) => e.scrollIntoView({ block: 'center' }));
      if (height < 360) await button('保存去向').scrollIntoViewIfNeeded();
      const last = await input('reason').boundingBox();
      const submit = await button('保存去向').boundingBox();
      assert.ok(
        last.y + last.height <= submit.y && submit.y >= 0 && submit.y + submit.height <= height,
        name + JSON.stringify({ last, submit })
      );
      assert.ok(
        await dialog.evaluate((e) =>
          [e, e.querySelector('.asset-form-fields')].every((n) => n.scrollWidth <= n.clientWidth + 1)
        ),
        name
      );
      await shot('board-' + name);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await button('保存去向').press('Enter');
  await closed();
  await panel.getByRole('button', { name: /Board-B/ }).waitFor();
  assert.equal(read(ram.id).slot, 'B2');
  assert.equal(read(old.id).part.storage, '备件柜 2');
  await button('整机退役').press('Enter');
  await input('action').first().waitFor();
  assert.equal(await dialog.locator('select:invalid').count(), 3);
  await action('Board-B', 'repair');
  await row('Board-B').locator('[name=storage]').fill('送修点');
  await action('RAM-32', 'move');
  await input('target').selectOption('host:two');
  await input('slot').fill('A1');
  await action('CPU-A', 'idle');
  await row('CPU-A').locator('[name=storage]').fill('储物柜');
  await input('reason').fill('主机退役，分开处理');
  await shot('retire-check');
  await button('核对并退役').press('Enter');
  await button('确认退役').press('Enter');
  await closed();
  await panel.getByText(/设备已退役/).waitFor();
  assert.equal(device('host:one').length, 0);
  assert.equal(read(ram.id).host_id, 'host:two');
  assert.equal(read(replacement.id).part.state, 'repair');
  assert.equal(read(cpu.id).part.state, 'idle');
  await gotoPart(ram.id);
  assert.equal(await page.locator('.move-history').count(), 3);
  await page.locator('.move-history').last().scrollIntoViewIfNeeded();
  await shot('history');
  await page.goto(base + '/assets/hosts');
  await page.locator('.tree-row').filter({ hasText: '工作站' }).getByText('已退役', { exact: true }).waitFor();
  await shot('retired-tree');
  await button('列表').press('Enter');
  await page.locator('tr').filter({ hasText: '工作站' }).getByText('已退役', { exact: true }).waitFor();
  await shot('retired-list');
  // 双电源仅替换 PSU1，PSU2 无新历史、无版本变化。
  const psu1 = await unit('psu', 'PSU-A');
  const psu2 = await unit('psu', 'PSU-B');
  const next = await unit('psu', 'PSU-C');
  await send('/api/parts/moves', {
    reason: '安装冗余电源',
    change: {
      host_revs: { 'host:two': read(ssd.id).host_rev },
      moves: [psu1, psu2].map((p, i) => ({ ...install(p, 'PSU' + (i + 1)), host_id: 'host:two' })),
    },
  });
  await gotoPart(psu1.id);
  await button('备用机').press('Enter');
  await button('装拆配件').press('Enter');
  await input('spare').selectOption(next.id);
  await input('new-slot').fill('PSU1');
  await action('PSU-A', 'repair');
  await save('换掉第一路电源');
  await closed();
  await panel.getByRole('button', { name: /PSU-C/ }).waitFor();
  await shot('psu');
  assert.equal(read(psu1.id).part.state, 'repair');
  assert.equal(read(next.id).slot, 'PSU1');
  const untouched = read(psu2.id);
  assert.equal(untouched.slot, 'PSU2');
  assert.equal(untouched.rev, 2);
  assert.equal(untouched.history.length, 1);
};
