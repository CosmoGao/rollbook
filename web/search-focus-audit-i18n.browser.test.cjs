const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { installBundle } = require('./browser.bundle.cjs');

const distDir = path.join(__dirname, 'dist');

const auditChangesFixture = [
  {
    id: 'change:verify-1',
    type: 'change',
    name: 'mark_verified',
    created_at: '2026-12-15T10:00:00Z',
    fields: {
      action: 'mark_verified',
      object_type: 'host',
      object_id: 'host:pve',
      actor: 'owner',
      reason: '现场核实通过',
      base_object: { name: 'Proxmox VE 01' },
    },
  },
  {
    id: 'change:note-2',
    type: 'change',
    name: 'record_note',
    created_at: '2026-12-15T09:50:00Z',
    fields: {
      action: 'record_note',
      object_type: 'host',
      object_id: 'host:pve',
      actor: 'owner',
      reason: '补充维护笔记',
      base_object: { name: 'Proxmox VE 01' },
    },
  },
  {
    id: 'change:ctx-3',
    type: 'change',
    name: 'put_context',
    created_at: '2026-12-15T09:40:00Z',
    fields: {
      action: 'put_context',
      object_type: 'context',
      object_id: 'context:ops-runbook',
      actor: 'ops-agent',
      reason: '更新运维上下文',
      base_object: { name: 'ops-runbook' },
    },
  },
  {
    id: 'change:off-4',
    type: 'change',
    name: 'host_offline',
    created_at: '2026-12-15T09:30:00Z',
    fields: {
      action: 'host_offline',
      object_type: 'host',
      object_id: 'host:nas',
      actor: 'owner',
      reason: '停机维护',
      base_object: { name: '群晖 NAS' },
    },
  },
  {
    id: 'change:restore-5',
    type: 'change',
    name: 'host_restore',
    created_at: '2026-12-15T09:20:00Z',
    fields: {
      action: 'host_restore',
      object_type: 'host',
      object_id: 'host:nas',
      actor: 'owner',
      reason: '维护完成恢复',
      base_object: { name: '群晖 NAS' },
    },
  },
  {
    id: 'change:revoke-6',
    type: 'change',
    name: 'revoke_key',
    created_at: '2026-12-15T09:10:00Z',
    fields: {
      action: 'revoke_key',
      object_type: 'api_key',
      object_id: 'key:old',
      actor: 'owner',
      reason: '吊销旧 Key',
      base_object: { name: '旧巡检 Key' },
    },
  },
];

const pendingProposalFixture = [
  {
    id: 'change:conflict-1',
    type: 'change',
    name: '更新主机系统版本',
    created_at: '2026-12-15T10:15:00Z',
    fields: {
      action: 'update',
      object_type: 'host',
      object_id: 'host:pve',
      actor: 'ops-agent',
      reason: '巡检更新系统版本',
      base_rev: 2,
      current_rev: 3,
      conflicts: ['fields.os_version', 'fields.mgmt_url', 'name', 'fields.os_version'],
      base_object: {
        name: 'Proxmox VE 01',
        fields: { os_version: '8.3', mgmt_url: 'https://10.10.0.10:8006' },
      },
      diff_json: JSON.stringify({
        name: 'Proxmox VE 01-new',
        fields: { os_version: '8.4', mgmt_url: 'https://pve.example.invalid:8006' },
      }),
    },
  },
];

const searchHitsFixture = [
  {
    id: 'host:pve',
    type: 'host',
    name: 'Proxmox VE 01',
    status: '在用',
    site_id: 'location:bj',
    site_name: '北京宅机房',
    primary_ip: '10.10.0.10',
    kind: '物理机',
    services: ['Immich'],
  },
];

async function setupRoutes(page) {
  await page.route('http://rollbook.test/**', (route) => {
    const url = new URL(route.request().url());
    const p = decodeURIComponent(url.pathname);
    if (p.startsWith('/assets/')) return route.fallback();
    if (!p.startsWith('/api/')) {
      return route.fulfill({
        contentType: 'text/html',
        body: fs.readFileSync(path.join(distDir, 'index.html')),
      });
    }
    const json = (data, status = 200) => route.fulfill({ status, json: data });
    if (p === '/api/auth/session') return json({ login: 'owner', identity_type: 'local', can_change_password: true });
    if (p === '/api/config') return json({ http_risk: false, login_methods: { local: true } });
    if (p === '/api/version') return json({ version: 'v0.14.0', commit: '054fcb8' });
    if (p === '/api/browse') {
      if (url.searchParams.get('type') === 'location') {
        return json([{ id: 'location:bj', type: 'location', name: '北京宅机房', fields: { kind: '站点' } }]);
      }
      if (url.searchParams.get('type') === 'host') {
        return json([
          {
            id: 'host:pve',
            type: 'host',
            name: 'Proxmox VE 01',
            status: '在用',
            primary_ip: '10.10.0.10',
            fields: { kind: '物理机', location_id: 'location:bj' },
          },
        ]);
      }
      return json([]);
    }
    if (p === '/api/search') return json(searchHitsFixture);
    if (p === '/api/changes') {
      if (url.searchParams.get('state') === '待确认') return json(pendingProposalFixture);
      return json(auditChangesFixture);
    }
    if (p === '/api/assets/host:pve/detail') {
      return json({
        object: {
          id: 'host:pve',
          type: 'host',
          name: 'Proxmox VE 01',
          status: '在用',
          rev: 3,
          fields: { kind: '物理机', os_version: '8.3' },
        },
        notes: [],
        credentials: [],
        changes: auditChangesFixture.slice(0, 5),
        referenced_by: [],
      });
    }
    if (p === '/api/hosts/host:pve/inventory') return json({ hosts: [], services: [], ips: [] });
    if (p === '/api/hosts/host:pve/topology') return json({ nodes: ['host:pve'], details: [{ id: 'host:pve', name: 'Proxmox VE 01', type: 'host' }], edges: [] });
    if (p === '/api/versions/alerts') return json({ enabled: false, format: 'feishu' });
    return json([]);
  });
  await installBundle(page);
}

test('搜索框聚焦态高度与垂直居中稳定，离页后顶栏搜索入口恢复占位文案', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    // 1. 桌面（1280px）与窄屏（390px / 320px）下自动聚焦/聚焦态/悬停态/失焦态几何一致性
    for (const { width, minHeight } of [
      { width: 1280, minHeight: 36 },
      { width: 390, minHeight: 44 },
      { width: 320, minHeight: 44 },
    ]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'zh-CN' });
      page.setDefaultTimeout(5000);
      await setupRoutes(page);
      await page.goto('http://rollbook.test/search');
      const input = page.locator(".search-box input[type='search']");
      await input.waitFor({ state: 'visible' });

      const readMetrics = () =>
        page.locator('.search-box').evaluate((form) => {
          const el = form.querySelector("input[type='search']");
          const style = getComputedStyle(el);
          const formRect = form.getBoundingClientRect();
          const inputRect = el.getBoundingClientRect();
          return {
            formHeight: formRect.height,
            formTop: formRect.top,
            formBottom: formRect.bottom,
            height: inputRect.height,
            top: inputRect.top,
            bottom: inputRect.bottom,
            paddingTop: parseFloat(style.paddingTop),
            paddingBottom: parseFloat(style.paddingBottom),
            minHeight: parseFloat(style.minHeight) || 0,
            focusVisible: el.matches(':focus-visible'),
            borderWidth: style.borderTopWidth,
            outlineWidth: style.outlineWidth,
            boxShadow: style.boxShadow,
          };
        });

      await input.fill('10.10');
      await input.focus();
      const focused = await readMetrics();
      assert.ok(focused.height >= minHeight - 0.1, `width=${width} focused height=${focused.height} < ${minHeight}: ${JSON.stringify(focused)}`);
      assert.ok(focused.paddingTop >= 6 && Math.abs(focused.paddingTop - focused.paddingBottom) <= 0.5, `width=${width} padding mismatch: ${JSON.stringify(focused)}`);
      assert.ok(
        Math.abs((focused.top - focused.formTop) - (focused.formBottom - focused.bottom)) <= 1,
        `width=${width} input not vertically centered: ${JSON.stringify(focused)}`
      );
      assert.equal(focused.borderWidth, '0px');
      assert.equal(focused.outlineWidth, '0px');
      assert.equal(focused.boxShadow, 'none');

      await input.evaluate((el) => el.blur());
      const blurred = await readMetrics();
      assert.ok(Math.abs(focused.height - blurred.height) <= 0.5, `width=${width} focus/blur height drift: ${JSON.stringify({ focused, blurred })}`);
      assert.ok(Math.abs(focused.top - blurred.top) <= 0.5, `width=${width} focus/blur top drift: ${JSON.stringify({ focused, blurred })}`);
      assert.ok(Math.abs(focused.paddingTop - blurred.paddingTop) <= 0.5, `width=${width} focus/blur paddingTop drift`);
      assert.ok(Math.abs(focused.paddingBottom - blurred.paddingBottom) <= 0.5, `width=${width} focus/blur paddingBottom drift`);

      // forced-colors 模式下聚焦仍保持单一外框且高度不塌陷
      await page.emulateMedia({ forcedColors: 'active' });
      await input.focus();
      const forced = await readMetrics();
      assert.ok(forced.height >= minHeight - 0.1, `width=${width} forced-colors height=${forced.height} < ${minHeight}`);
      assert.equal(forced.outlineWidth, '0px');
      assert.equal(forced.borderWidth, '0px');
      assert.equal(forced.boxShadow, 'none');

      await page.close();
    }

    // 2. 通过 Command Palette 带词进入 /search 后，切离到其他页面或打开详情页时顶栏恢复占位文案
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
    page.setDefaultTimeout(5000);
    await setupRoutes(page);
    await page.goto('http://rollbook.test/');
    await page.locator('button.top-search').waitFor({ state: 'visible' });

    const openFullSearchWithTerm = async (term) => {
      await page.keyboard.press('Control+k');
      const palette = page.locator('.command-palette');
      await palette.waitFor({ state: 'visible' });
      await palette.locator('.command-palette-input').fill(term);
      await palette.locator('.command-palette-full-search').click();
      await page.waitForURL('**/search');
      await page.locator(".search-box input[type='search']").waitFor({ state: 'visible' });
      assert.equal((await page.locator('.top-search-label').innerText()).trim(), term);
      assert.equal(await page.locator('.top-search-label').evaluate((el) => el.classList.contains('has-term')), true);
    };

    await openFullSearchWithTerm('10.10');
    // 切离至 /changes
    await page.locator('#nav button[data-view="changes"]').click();
    await page.waitForURL('**/changes');
    assert.equal((await page.locator('.top-search-label').innerText()).trim(), '搜索 IP、服务或命令…');
    assert.equal(await page.locator('.top-search-label').evaluate((el) => el.classList.contains('has-term')), false);

    // 再次进入 /search 并切离至 /agent、/overview
    await openFullSearchWithTerm('Proxmox');
    await page.locator('#nav button[data-view="agent"]').click();
    await page.waitForURL('**/agent');
    assert.equal((await page.locator('.top-search-label').innerText()).trim(), '搜索 IP、服务或命令…');
    assert.equal(await page.locator('.top-search-label').evaluate((el) => el.classList.contains('has-term')), false);

    // 再次进入 /search 并点击结果卡片进入资产详情页，顶栏同样清空旧词
    await openFullSearchWithTerm('10.10.0.10');
    await page.locator('.search-answer').first().click();
    await page.locator('.detail-title-row').waitFor({ state: 'visible' });
    assert.equal((await page.locator('.top-search-label').innerText()).trim(), '搜索 IP、服务或命令…');
    assert.equal(await page.locator('.top-search-label').evaluate((el) => el.classList.contains('has-term')), false);

    await page.close();

    // 3. 窄屏（390px）从 /search 切离后，移动端顶栏搜索入口同样恢复占位文案
    const mobilePage = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
    mobilePage.setDefaultTimeout(5000);
    await setupRoutes(mobilePage);
    await mobilePage.goto('http://rollbook.test/');
    await mobilePage.locator('#mobile-search').click();
    const mobilePalette = mobilePage.locator('.command-palette');
    await mobilePalette.waitFor({ state: 'visible' });
    await mobilePalette.locator('.command-palette-input').fill('10.10');
    await mobilePalette.locator('.command-palette-full-search').click();
    await mobilePage.waitForURL('**/search');
    assert.equal((await mobilePage.locator('.mobile-search-label').innerText()).trim(), '10.10');
    await mobilePage.locator('button.mobile-menu').click();
    await mobilePage.locator('.mobile-drawer button[data-view="overview"]').click();
    await mobilePage.waitForURL('http://rollbook.test/');
    assert.equal((await mobilePage.locator('.mobile-search-label').innerText()).trim(), '搜索 IP、服务…');
    assert.equal(await mobilePage.locator('.mobile-search-label').evaluate((el) => el.classList.contains('has-term')), false);
    await mobilePage.close();
  } finally {
    await browser.close();
  }
});

test('总览、审计列表、详情变更记录与待处理冲突字段在中英文下完整本地化且无裸露后端键', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const rawActions = ['mark_verified', 'record_note', 'put_context', 'host_offline', 'host_restore', 'revoke_key'];
    const expectations = [
      {
        locale: 'zh-CN',
        badges: [
          { text: '标记核实', toneClass: 'ui-badge-success' },
          { text: '添加笔记', toneClass: 'ui-badge-info' },
          { text: '更新上下文', toneClass: 'ui-badge-info' },
          { text: '停用主机', toneClass: 'ui-badge-danger' },
          { text: '恢复主机', toneClass: 'ui-badge-success' },
          { text: '吊销 Key', toneClass: 'ui-badge-danger' },
        ],
        conflictLine: '冲突字段：系统版本、管理地址、名称',
      },
      {
        locale: 'en-US',
        badges: [
          { text: 'Verified', toneClass: 'ui-badge-success' },
          { text: 'Note added', toneClass: 'ui-badge-info' },
          { text: 'Update context', toneClass: 'ui-badge-info' },
          { text: 'Host deactivated', toneClass: 'ui-badge-danger' },
          { text: 'Host restored', toneClass: 'ui-badge-success' },
          { text: 'Key revoked', toneClass: 'ui-badge-danger' },
        ],
        conflictLine: 'Conflicts: OS version, Management URL, Name',
      },
    ];

    for (const { locale, badges, conflictLine } of expectations) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale });
      page.setDefaultTimeout(5000);
      await setupRoutes(page);

      // 1. 总览「最近变更」
      await page.goto('http://rollbook.test/');
      await page.locator('.overview-change').first().waitFor({ state: 'visible' });
      const overviewBadges = await page.locator('.overview-change .ui-badge').evaluateAll((els) =>
        els.map((el) => ({ text: el.textContent.trim(), cls: el.className }))
      );
      assert.equal(overviewBadges.length, badges.length, `overview badges count (${locale}): ${JSON.stringify(overviewBadges)}`);
      for (let i = 0; i < badges.length; i++) {
        assert.equal(overviewBadges[i].text, badges[i].text, `overview badge[${i}] text (${locale})`);
        assert.ok(overviewBadges[i].cls.includes(badges[i].toneClass), `overview badge[${i}] tone (${locale}): ${overviewBadges[i].cls}`);
      }
      const overviewText = await page.locator('#content').innerText();
      for (const raw of rawActions) {
        assert.equal(overviewText.includes(raw), false, `overview leaked raw action ${raw} (${locale})`);
      }

      // 2. /changes 审计列表
      await page.locator('#nav button[data-view="changes"]').click();
      await page.locator('.audit-change-row').first().waitFor({ state: 'visible' });
      const auditBadges = await page.locator('.audit-change-row .ui-badge').evaluateAll((els) =>
        els.map((el) => ({ text: el.textContent.trim(), cls: el.className }))
      );
      assert.equal(auditBadges.length, badges.length, `audit badges count (${locale}): ${JSON.stringify(auditBadges)}`);
      for (let i = 0; i < badges.length; i++) {
        assert.equal(auditBadges[i].text, badges[i].text, `audit badge[${i}] text (${locale})`);
        assert.ok(auditBadges[i].cls.includes(badges[i].toneClass), `audit badge[${i}] tone (${locale}): ${auditBadges[i].cls}`);
      }
      const auditText = await page.locator('#content').innerText();
      for (const raw of rawActions) {
        assert.equal(auditText.includes(raw), false, `/changes leaked raw action ${raw} (${locale})`);
      }
      assert.equal(auditText.includes('api_key'), false, `/changes leaked raw object_type api_key (${locale})`);

      // 3. 资产详情页「变更记录」
      await page.locator('.audit-change-row button.overview-action-link').first().click();
      const details = page.locator('.audit-details').last();
      await details.waitFor({ state: 'visible' });
      await details.locator('summary').click();
      const detailBadges = await details.locator('.detail-change-meta .ui-badge').evaluateAll((els) =>
        els.map((el) => ({ text: el.textContent.trim(), cls: el.className }))
      );
      assert.equal(detailBadges.length, 5, `detail badges count (${locale})`);
      for (let i = 0; i < 5; i++) {
        assert.equal(detailBadges[i].text, badges[i].text, `detail badge[${i}] text (${locale})`);
        assert.ok(detailBadges[i].cls.includes(badges[i].toneClass), `detail badge[${i}] tone (${locale}): ${detailBadges[i].cls}`);
      }
      const detailChangesText = await details.innerText();
      for (const raw of rawActions) {
        assert.equal(detailChangesText.includes(raw), false, `detail changes leaked raw action ${raw} (${locale}): ${detailChangesText}`);
      }

      // 4. /pending 提案冲突字段翻译
      await page.locator('#nav button[data-view="pendingHub"]').click();
      const conflictEl = page.locator('.section p.error').first();
      await conflictEl.waitFor({ state: 'visible' });
      const conflictText = (await conflictEl.innerText()).trim();
      assert.equal(conflictText, conflictLine, `conflict line mismatch (${locale}): ${conflictText}`);
      assert.equal(conflictText.includes('fields.'), false, `conflict line leaked fields. prefix (${locale}): ${conflictText}`);
      assert.equal(conflictText.includes('os_version'), false, `conflict line leaked os_version (${locale}): ${conflictText}`);
      assert.equal(conflictText.includes('mgmt_url'), false, `conflict line leaked mgmt_url (${locale}): ${conflictText}`);

      // 下方 diff 行仍正确标记冲突徽标
      assert.equal(await page.locator('.proposal-diff-row.is-conflict').count(), 3);

      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('证据核实显示脱敏来源、时间、比对项与版本，保留人工核实标签', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const change = {
      id: 'change:evidence', type: 'change', name: 'verify_evidence',
      created_at: '2026-12-15T10:05:00Z',
      fields: {
        action: 'verify_evidence', object_id: 'service:demo', object_type: 'service',
        actor_key_name: 'inventory-agent', reason: '独立来源与清册关键事实一致', base_rev: 12,
        diff_json: JSON.stringify({
          source_ref: 'inventory:7:42', observed_at: '2026-12-15T10:04:00Z',
          matched_fields: ['name', 'status', 'host_id'], rev: 13,
        }),
      },
    };
    for (const [locale, theme] of [['zh-CN', 'light'], ['zh-CN', 'dark'], ['en-US', 'light']]) {
      const page = await browser.newPage({ locale, timezoneId: 'UTC' });
      page.setDefaultTimeout(5000);
      await page.addInitScript(value => localStorage.setItem('rollbook.theme', value), theme);
      await setupRoutes(page);
      await page.route('http://rollbook.test/api/changes*', route =>
        route.fulfill({ json: [change, ...auditChangesFixture] })
      );
      await page.goto('http://rollbook.test/changes');
      const row = page.locator('.audit-change-row').first();
      const en = locale === 'en-US';
      const text = await row.innerText();
      for (const label of ['inventory-agent', 'inventory:7:42', '12 → 13', '2026-12-15 10:04',
        en ? 'Agent evidence check' : 'Agent 证据核实',
        en ? 'Name, Status, Hosting device or instance' : '名称、状态、承载设备/实例']) {
        assert.ok(text.includes(label), label);
      }
      assert.equal(await page.locator('.audit-change-row .ui-badge').nth(1).innerText(), en ? 'Verified' : '标记核实');
      await row.getByRole('button').focus();
      assert.ok(await row.getByRole('button').evaluate(el => el === document.activeElement));
      for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024], [390, 844], [320, 844]]) {
        await page.setViewportSize({ width, height });
        assert.equal(await row.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
        if (!en && process.env.ROLLBOOK_EVIDENCE_SCREENSHOTS) {
          await page.screenshot({ path: path.join(process.env.ROLLBOOK_EVIDENCE_SCREENSHOTS, theme + '-' + width + '.png') });
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
